// Keeps the documents people are working on in memory, and saves them to MongoDB.
const Y = require("yjs");
const RoomDoc = require("../models/RoomDoc");
const ReplayChunk = require("../models/ReplayChunk");
const RoomVersion = require("../models/RoomVersion");
const Room = require("../models/Room");
const { HttpError } = require("./errors");
const { readFiles, addFile } = require("./roomFiles");
const { starterFiles } = require("../src/shared/languages");

const SAVE_DELAY = 2 * 1000; // after the last edit
const SAVE_AT_LEAST_EVERY = 10 * 1000; // while someone keeps typing
const AUTO_VERSION_EVERY = 5 * 60 * 1000;
const MAX_AUTO_VERSIONS = 30;
const MAX_STATE = 1024 * 1024; // above this, only small edits such as deleting are accepted
const MAX_STATE_EVER = 4 * MAX_STATE; // MongoDB allows 16 MB per document
const SMALL_EDIT = 200;
const MAX_RECORDING = 2 * 1024 * 1024;
const MERGE_WINDOW = 400; // edits by one person this close together are one replay step

const live = new Map(); // key -> entry
let onEdit = () => {};

const keyOf = (roomId, owner) => `${roomId}:${owner}`;

const record = (entry, update, by) => {
  if (entry.recordedBytes >= MAX_RECORDING) return;
  const at = Date.now();
  const last = entry.log[entry.log.length - 1];
  entry.recordedBytes += update.length;
  if (last && last.by === by && at - last.at < MERGE_WINDOW) last.parts.push(update);
  else entry.log.push({ at, by, parts: [update] });
};

const load = async (entry, room, owner) => {
  const saved = await RoomDoc.findOne({ key: entry.key });

  if (saved) {
    Y.applyUpdate(entry.doc, saved.state);
    entry.rev = saved.rev;
    entry.recordedBytes = saved.recordedBytes;
    entry.size = saved.state.length;
  } else {
    const files = owner !== "shared" && room.starter?.length ? room.starter : starterFiles(room.language);
    entry.doc.transact(() => files.forEach((f, i) => addFile(entry.doc, { name: f.name, language: f.language, content: f.content }, i)));
    record(entry, Y.encodeStateAsUpdate(entry.doc), "");
    // Saved before anyone sees it. Otherwise a crash now would create the starting files a second time.
    entry.dirty = true;
    await save(entry);
  }

  entry.doc.on("update", (update, origin) => {
    entry.dirty = true;
    entry.changed = true;
    record(entry, update, origin?.userName || "");
    onEdit(entry, update, origin);
    scheduleSave(entry);
  });
};

const scheduleSave = (entry) => {
  if (entry.dropped) return;
  entry.firstChange ??= Date.now();
  clearTimeout(entry.timer);
  const wait = Math.max(0, Math.min(SAVE_DELAY, entry.firstChange + SAVE_AT_LEAST_EVERY - Date.now()));
  entry.timer = setTimeout(() => flush(entry), wait);
};

const save = async (entry) => {
  if (!entry.dirty || entry.dropped) return;
  const log = entry.log;
  entry.log = [];
  entry.dirty = false;
  entry.firstChange = null;

  try {
    for (;;) {
      const state = Buffer.from(Y.encodeStateAsUpdate(entry.doc));
      entry.size = state.length;
      const set = { roomId: entry.roomId, state, recordedBytes: entry.recordedBytes };

      if (entry.rev === null) {
        try {
          await RoomDoc.create({ key: entry.key, rev: 0, ...set });
          entry.rev = 0;
          break;
        } catch (error) {
          if (error.code !== 11000) throw error;
          // Another server created it first. Use its starting files instead of adding ours to them.
          const other = await RoomDoc.findOne({ key: entry.key });
          if (!other) return;
          entry.doc = new Y.Doc();
          Y.applyUpdate(entry.doc, other.state);
          entry.rev = other.rev;
          return;
        }
      } else {
        const result = await RoomDoc.updateOne({ key: entry.key, rev: entry.rev }, { $set: set, $inc: { rev: 1 } });
        if (result.matchedCount) {
          entry.rev += 1;
          break;
        }
      }

      // Another server saved since we loaded, which happens during a deploy. Merge its copy and try again.
      const other = await RoomDoc.findOne({ key: entry.key });
      if (!other) return; // the room was deleted
      Y.applyUpdate(entry.doc, other.state);
      entry.rev = other.rev;
    }

    if (log.length) {
      await ReplayChunk.create({
        key: entry.key,
        roomId: entry.roomId,
        from: log[0].at,
        events: log.map(({ at, by, parts }) => ({ at, by, update: Buffer.from(parts.length > 1 ? Y.mergeUpdates(parts) : parts[0]) })),
      });
    }
    await Room.updateOne({ roomId: entry.roomId }, { $set: { lastActiveAt: new Date() } });
  } catch (error) {
    entry.log = [...log, ...entry.log];
    entry.dirty = true;
    throw error;
  }
};

// Saves one at a time. If saving fails, the document stays in memory and we try again.
const flush = (entry) => {
  clearTimeout(entry.timer);
  entry.saving = entry.saving.then(async () => {
    try {
      await save(entry);
      if (entry.changed && Date.now() - entry.lastVersion > AUTO_VERSION_EVERY) await addVersion(entry, { auto: true });
      return true;
    } catch (error) {
      console.error(`Saving ${entry.key} failed:`, error.message);
      scheduleSave(entry);
      return false;
    }
  });
  return entry.saving;
};

const addVersion = async (entry, { label, author, auto = false }) => {
  const files = readFiles(entry.doc);
  const latest = await RoomVersion.findOne({ key: entry.key }).sort({ createdAt: -1 });
  const same = latest && JSON.stringify(latest.files.map((f) => [f.id, f.name, f.language, f.content])) === JSON.stringify(files.map((f) => [f.id, f.name, f.language, f.content]));
  entry.changed = false;
  entry.lastVersion = Date.now();
  if (auto && same) return null;

  const version = await RoomVersion.create({ key: entry.key, roomId: entry.roomId, label, author, auto, files });
  if (auto) {
    const old = await RoomVersion.find({ key: entry.key, auto: true }).sort({ createdAt: -1 }).skip(MAX_AUTO_VERSIONS).select("_id");
    if (old.length) await RoomVersion.deleteMany({ _id: { $in: old.map((v) => v._id) } });
  }
  return version;
};

// Every open must be followed by a close
const open = async (room, owner) => {
  const key = keyOf(room.roomId, owner);
  let entry = live.get(key);

  if (!entry) {
    entry = {
      key, roomId: room.roomId, owner, doc: new Y.Doc(), users: 0, rev: null, dirty: false, changed: false,
      log: [], recordedBytes: 0, size: 0, lastVersion: Date.now(), saving: Promise.resolve(),
    };
    live.set(key, entry);
    entry.ready = load(entry, room, owner);
  }

  entry.users += 1;
  try {
    await entry.ready;
  } catch (error) {
    entry.users -= 1;
    if (live.get(key) === entry) live.delete(key);
    throw error;
  }
  return entry;
};

const close = async (entry) => {
  entry.users -= 1;
  if (entry.users > 0 || entry.dropped) return;

  const saved = await flush(entry);
  if (saved && entry.changed) await addVersion(entry, { auto: true }).catch((e) => console.error("Auto version failed:", e.message));

  // Someone may have come back, or typed, while we were saving
  if (saved && entry.users === 0 && !entry.dirty && live.get(entry.key) === entry) {
    live.delete(entry.key);
    entry.doc.destroy();
  } else if (entry.users === 0 && !entry.dropped) {
    setTimeout(() => { entry.users += 1; close(entry); }, SAVE_AT_LEAST_EVERY).unref();
  }
};

// For work outside a socket, such as running tests
const withDoc = async (room, owner, work) => {
  const entry = await open(room, owner);
  try {
    return await work(entry);
  } finally {
    close(entry).catch((e) => console.error("Closing a document failed:", e.message));
  }
};

const applyUpdate = (entry, update, origin) => {
  // Counts edits since the last save too, so a burst can't get past the limit
  if (entry.size > MAX_STATE_EVER || (entry.size + update.length > MAX_STATE && update.length > SMALL_EDIT)) {
    throw new HttpError(413, "This room has reached its size limit. Delete something first.");
  }
  entry.size += update.length;
  Y.applyUpdate(entry.doc, update, origin);
};

// Forget a deleted room without saving it
const dropRoom = (roomId) => {
  for (const [key, entry] of live) {
    if (entry.roomId !== roomId) continue;
    entry.dropped = true;
    clearTimeout(entry.timer);
    live.delete(key);
  }
};

const flushAll = () => Promise.all([...live.values()].map(flush));

module.exports = {
  open, close, withDoc, applyUpdate, addVersion, dropRoom, flush, flushAll, keyOf, live, MAX_RECORDING,
  setOnEdit: (handler) => { onEdit = handler; },
};
