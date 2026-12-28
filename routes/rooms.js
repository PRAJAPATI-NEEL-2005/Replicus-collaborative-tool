const express = require("express");
const crypto = require("crypto");
const mongoose = require("mongoose");
const { z } = require("zod");
const Actions = require("../src/Actions");
const { LANGUAGES } = require("../src/shared/languages");
const User = require("../models/User");
const Room = require("../models/Room");
const RoomDoc = require("../models/RoomDoc");
const ReplayChunk = require("../models/ReplayChunk");
const RoomVersion = require("../models/RoomVersion");
const Comment = require("../models/Comment");
const InterviewNote = require("../models/InterviewNote");
const Chat = require("../models/Chat");
const CodeRunLog = require("../models/CodeRunLog");
const fetchUser = require("../middleware/fetchUser");
const validate = require("../middleware/validate");
const access = require("../services/access");
const liveDocs = require("../services/liveDocs");
const realtime = require("../services/realtime");
const { readFiles, replaceFiles } = require("../services/roomFiles");
const { canRun, countRuns, execute, runTests } = require("../services/execute");
const { usePerMinute } = require("../services/limits");
const { HttpError } = require("../services/errors");

const router = express.Router();
const MAX_ROOMS = 200;

// ---------- Loading and permissions ----------

router.use(fetchUser);

router.use(async (req, res, next) => {
  req.me = await User.findById(req.user.id).select("name email");
  if (!req.me) throw new HttpError(401, "Please log in again.");
  next();
});

// Every /:roomId route needs membership. People become members by opening the room.
router.param("roomId", async (req, res, next, roomId) => {
  req.room = await access.findRoom(roomId);
  if (!access.roleOf(req.room, req.me.id)) throw new HttpError(403, "You're not in this room.");
  next();
});

router.param("owner", (req, res, next, owner) => {
  if (!access.canOpenDoc(req.room, req.me.id, owner)) throw new HttpError(403, "You can't open this document.");
  req.key = liveDocs.keyOf(req.room.roomId, owner);
  next();
});

const hostOnly = (req, res, next) => {
  if (!access.isHost(req.room, req.me.id)) throw new HttpError(403, "Only a host can do this.");
  next();
};
const historyOnly = (req, res, next) => {
  if (!access.canSeeHistory(req.room, req.me.id, req.params.owner)) throw new HttpError(403, "Only a host can see the history.");
  next();
};
const editorOnly = (req, res, next) => {
  if (!access.canEditDoc(req.room, req.me.id, req.params.owner)) throw new HttpError(403, "You can only view this document.");
  next();
};
const modeOnly = (mode) => (req, res, next) => {
  if (req.room.mode !== mode) throw new HttpError(400, `This only works in ${mode} rooms.`);
  next();
};

const validId = (id) => {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, "Not found.");
  return id;
};

const text = (max) => z.string().max(max, `Use up to ${max} characters.`);
const title = (max) => text(max).trim().min(1, "This can't be empty.");

const changed = async (req) => {
  await realtime.syncRoom(req.room.roomId);
  return realtime.viewFor(await access.findRoom(req.room.roomId), req.me.id);
};

// ---------- Rooms ----------

// About 60 random bits, without letters and digits that look alike
const newRoomId = () => {
  const letters = "abcdefghjkmnpqrstuvwxyz23456789";
  const chars = Array.from({ length: 12 }, () => letters[crypto.randomInt(letters.length)]).join("");
  return chars.replace(/(.{4})(.{4})(.{4})/, "$1-$2-$3");
};

const summary = (room, userId) => ({
  roomId: room.roomId,
  name: room.name,
  mode: room.mode,
  language: room.language,
  role: access.roleOf(room, userId),
  isOwner: access.isOwner(room, userId),
  ownerName: access.memberOf(room, room.owner)?.name,
  memberCount: room.members.length,
  locked: room.locked,
  interviewState: access.interviewState(room),
  lastActiveAt: room.lastActiveAt,
});

router.get("/", async (req, res) => {
  const rooms = await Room.find({ "members.user": req.me.id }).sort({ lastActiveAt: -1 }).limit(MAX_ROOMS);
  res.json({ rooms: rooms.map((room) => summary(room, req.me.id)) });
});

router.post("/", validate(z.object({
  name: title(80),
  mode: z.enum(["collab", "interview", "classroom"]).default("collab"),
  language: z.enum(Object.keys(LANGUAGES)).default("javascript"),
})), async (req, res) => {
  usePerMinute("create-room", req.me.id, 30, "You're creating rooms too quickly.");
  if (await Room.countDocuments({ owner: req.me.id }) >= MAX_ROOMS) throw new HttpError(400, `You can own up to ${MAX_ROOMS} rooms. Delete one first.`);

  const room = await Room.create({
    ...req.body,
    roomId: newRoomId(),
    owner: req.me.id,
    members: [{ user: req.me.id, name: req.me.name, role: "host" }],
    aiEnabled: req.body.mode !== "interview",
  });
  res.status(201).json({ room: summary(room, req.me.id) });
});

router.patch("/:roomId", hostOnly, validate(z.object({
  name: title(80),
  locked: z.boolean(),
  defaultRole: z.enum(["editor", "viewer"]),
  aiEnabled: z.boolean(),
  brief: z.object({ title: text(120).trim(), text: text(20000) }),
}).partial()), async (req, res) => {
  await Room.updateOne({ roomId: req.room.roomId }, { $set: req.body });
  res.json({ room: await changed(req) });
});

router.delete("/:roomId", async (req, res) => {
  const { roomId } = req.room;
  if (!access.isOwner(req.room, req.me.id)) throw new HttpError(403, "Only the owner can delete this room.");

  await Room.deleteOne({ roomId });
  liveDocs.dropRoom(roomId);
  realtime.closeRoom(roomId, "The owner deleted this room.");
  // Join, chat and run records are kept for the admin analytics
  await Promise.all([RoomDoc, ReplayChunk, RoomVersion, Comment, InterviewNote].map((Model) => Model.deleteMany({ roomId })));
  res.json({ success: true });
});

// ---------- Members ----------

router.delete("/:roomId/membership", async (req, res) => {
  if (access.isOwner(req.room, req.me.id)) throw new HttpError(400, "You own this room. Delete it instead.");
  await Room.updateOne({ roomId: req.room.roomId }, { $pull: { members: { user: req.me.id } } });
  await realtime.syncRoom(req.room.roomId);
  res.json({ success: true });
});

const otherMember = (req, res, next) => {
  req.member = access.memberOf(req.room, req.params.userId);
  if (!req.member) throw new HttpError(404, "They're not in this room.");
  if (access.isOwner(req.room, req.params.userId)) throw new HttpError(400, "The owner's access can't be changed.");
  next();
};

router.patch("/:roomId/members/:userId", hostOnly, otherMember, validate(z.object({ role: z.enum(["host", "editor", "viewer"]) })), async (req, res) => {
  await Room.updateOne({ roomId: req.room.roomId, "members.user": req.member.user }, { $set: { "members.$.role": req.body.role } });
  res.json({ room: await changed(req) });
});

router.delete("/:roomId/members/:userId", hostOnly, otherMember, async (req, res) => {
  await Room.updateOne({ roomId: req.room.roomId }, {
    $pull: { members: { user: req.member.user } },
    $push: { banned: { user: req.member.user, name: req.member.name } },
  });
  res.json({ room: await changed(req) });
});

router.delete("/:roomId/banned/:userId", hostOnly, async (req, res) => {
  await Room.updateOne({ roomId: req.room.roomId }, { $pull: { banned: { user: validId(req.params.userId) } } });
  res.json({ room: await changed(req) });
});

// ---------- Chat history ----------

router.get("/:roomId/messages", async (req, res) => {
  const query = { roomId: req.room.roomId };
  if (req.query.before) query._id = { $lt: validId(String(req.query.before)) };
  const found = await Chat.find(query).sort({ _id: -1 }).limit(51);
  res.json({
    more: found.length > 50,
    messages: found.slice(0, 50).reverse().map((m) => ({ id: m.id, userId: String(m.userId), name: m.username, text: m.message, at: m.time })),
  });
});

// ---------- Running code ----------

const findFile = (entry, fileId) => {
  const file = readFiles(entry.doc).find((f) => f.id === fileId);
  if (!file) throw new HttpError(404, "This file was deleted.");
  if (!canRun(file.language)) throw new HttpError(400, `${LANGUAGES[file.language]?.label || "This"} files can't be run.`);
  if (file.content.length > 200000) throw new HttpError(413, "This file is too long to run.");
  return file;
};

const logRun = (req, file, tests) =>
  CodeRunLog.create({
    roomId: req.room.roomId, docKey: req.key, userId: req.me.id, username: req.me.name, email: req.me.email, language: file.language, tests,
  }).catch((e) => console.error("Could not log the run:", e.message));

const showRunning = async (req, work) => {
  const { roomId } = req.room;
  const { owner } = req.params;
  realtime.toDoc(roomId, owner, Actions.RUN_STATE, { running: true, name: req.me.name });
  try {
    return await work();
  } finally {
    realtime.toDoc(roomId, owner, Actions.RUN_STATE, { running: false });
  }
};

const runBody = validate(z.object({ fileId: z.string().max(100) }));

router.post("/:roomId/docs/:owner/run", editorOnly, runBody, async (req, res) => {
  const { owner } = req.params;
  const { file, stdin } = await liveDocs.withDoc(req.room, owner, (entry) => ({
    file: findFile(entry, req.body.fileId), stdin: entry.doc.getText("stdin").toString(),
  }));
  await countRuns(req.me.id, 1);
  logRun(req, file);

  const result = await showRunning(req, () => execute(file.language, file.content, stdin));
  const shown = { ...result, fileName: file.name, name: req.me.name, at: Date.now() };
  realtime.toDoc(req.room.roomId, owner, Actions.RUN_RESULT, shown);
  res.json(shown);
});

// ---------- Tests ----------

const canManageTests = (req, res, next) => {
  if (!access.canManageTests(req.room, req.me.id)) throw new HttpError(403, "Only a host can change the tests.");
  next();
};

router.put("/:roomId/tests", canManageTests, validate(z.object({
  tests: z.array(z.object({
    id: z.string().max(40).optional(),
    name: title(80),
    input: text(10000).default(""),
    expected: text(10000).default(""),
    hidden: z.boolean().default(false),
  })).max(10, "A room can have up to 10 tests."),
})), async (req, res) => {
  const tests = req.body.tests.map((t) => ({ ...t, id: t.id || crypto.randomUUID() }));
  await Room.updateOne({ roomId: req.room.roomId }, { $set: { tests } });
  res.json({ room: await changed(req) });
});

router.post("/:roomId/docs/:owner/tests/run", editorOnly, runBody, async (req, res) => {
  const { room } = req;
  const { owner } = req.params;
  if (!access.isHost(room, req.me.id) && access.interviewState(room) === "waiting") throw new HttpError(403, "The interview hasn't started.");
  if (!room.tests.length) throw new HttpError(400, "This room has no tests yet.");

  const file = await liveDocs.withDoc(room, owner, (entry) => findFile(entry, req.body.fileId));
  await countRuns(req.me.id, room.tests.length);

  const results = await showRunning(req, () => runTests(file.language, file.content, room.tests));
  const passed = results.filter((r) => r.passed).length;
  const score = { passed, total: results.length };
  logRun(req, file, score);
  await RoomDoc.updateOne({ key: req.key }, { $set: { lastTest: { ...score, at: new Date() } } });

  // What a hidden test checks and printed is only for people who manage the tests
  const shownTo = (userId) => ({
    ...score, fileName: file.name, name: req.me.name, at: Date.now(),
    results: results.map((r) => (r.hidden && !access.canManageTests(room, userId) ? { id: r.id, name: r.name, hidden: true, passed: r.passed } : r)),
  });
  realtime.toDocEach(room.roomId, owner, Actions.TEST_RESULT, shownTo);
  if (room.mode === "classroom") await realtime.syncRoom(room.roomId);
  res.json(shownTo(req.me.id));
});

// ---------- Versions and replay ----------

router.get("/:roomId/docs/:owner/versions", historyOnly, async (req, res) => {
  const versions = await RoomVersion.find({ key: req.key }).sort({ createdAt: -1 }).limit(100).select("label auto author createdAt");
  res.json({ versions: versions.map((v) => ({ id: v.id, label: v.label, auto: v.auto, author: v.author, at: v.createdAt })) });
});

const findVersion = async (req) => {
  const version = await RoomVersion.findOne({ _id: validId(req.params.versionId), key: req.key });
  if (!version) throw new HttpError(404, "This version doesn't exist any more.");
  return version;
};
const plainFiles = (files) => files.map(({ id, name, language, content }) => ({ id, name, language, content: content || "" }));

router.get("/:roomId/docs/:owner/versions/:versionId", historyOnly, async (req, res) => {
  const version = await findVersion(req);
  const current = await liveDocs.withDoc(req.room, req.params.owner, (entry) => readFiles(entry.doc));
  res.json({ files: plainFiles(version.files), current });
});

router.post("/:roomId/docs/:owner/versions", historyOnly, editorOnly, validate(z.object({ label: title(80) })), async (req, res) => {
  usePerMinute("version", req.me.id, 10, "You're saving versions too quickly.");
  if (await RoomVersion.countDocuments({ key: req.key, auto: false }) >= 50) throw new HttpError(400, "A room can keep up to 50 saved versions.");
  await liveDocs.withDoc(req.room, req.params.owner, (entry) => liveDocs.addVersion(entry, { label: req.body.label, author: req.me.name }));
  realtime.toDoc(req.room.roomId, req.params.owner, Actions.VERSIONS_CHANGED);
  res.status(201).json({ success: true });
});

router.post("/:roomId/docs/:owner/versions/:versionId/restore", historyOnly, editorOnly, async (req, res) => {
  const version = await findVersion(req);
  await liveDocs.withDoc(req.room, req.params.owner, async (entry) => {
    // So that restoring can itself be undone
    await liveDocs.addVersion(entry, { label: "Before restoring", author: req.me.name, auto: true });
    replaceFiles(entry.doc, plainFiles(version.files), { userName: req.me.name });
    await liveDocs.flush(entry);
  });
  realtime.toDoc(req.room.roomId, req.params.owner, Actions.VERSIONS_CHANGED);
  res.json({ success: true });
});

router.get("/:roomId/docs/:owner/replay", historyOnly, async (req, res) => {
  await liveDocs.withDoc(req.room, req.params.owner, (entry) => liveDocs.flush(entry));
  const chunks = await ReplayChunk.find({ key: req.key }).sort({ from: 1, _id: 1 });
  const doc = await RoomDoc.findOne({ key: req.key }).select("recordedBytes");
  res.json({
    complete: (doc?.recordedBytes || 0) < liveDocs.MAX_RECORDING,
    events: chunks.flatMap((c) => c.events.map((e) => ({ at: e.at, by: e.by, update: e.update.toString("base64") }))),
  });
});

// ---------- Comments ----------

const commentView = (c) => ({
  id: c.id, fileId: c.fileId, anchor: c.anchor, quote: c.quote, text: c.text, resolved: c.resolved, at: c.createdAt,
  author: { userId: String(c.author.user), name: c.author.name },
  replies: c.replies.map((r) => ({ name: r.name, text: r.text, at: r.at })),
});
const commentsChanged = (req) => realtime.toDoc(req.room.roomId, req.params.owner, Actions.COMMENTS_CHANGED);

router.param("commentId", async (req, res, next, id) => {
  req.comment = await Comment.findOne({ _id: validId(id), key: req.key });
  if (!req.comment) throw new HttpError(404, "This comment was deleted.");
  next();
});

router.get("/:roomId/docs/:owner/comments", async (req, res) => {
  const comments = await Comment.find({ key: req.key }).sort({ createdAt: 1 }).limit(500);
  res.json({ comments: comments.map(commentView) });
});

router.post("/:roomId/docs/:owner/comments", validate(z.object({
  fileId: z.string().min(1).max(100), anchor: z.string().min(1).max(500), quote: text(300).default(""), text: title(2000),
})), async (req, res) => {
  usePerMinute("comment", req.me.id, 30, "You're commenting too quickly.");
  if (await Comment.countDocuments({ key: req.key }) >= 500) throw new HttpError(400, "This room has reached 500 comments. Delete some first.");
  const comment = await Comment.create({ ...req.body, key: req.key, roomId: req.room.roomId, author: { user: req.me.id, name: req.me.name } });
  commentsChanged(req);
  res.status(201).json({ comment: commentView(comment) });
});

router.post("/:roomId/docs/:owner/comments/:commentId/replies", validate(z.object({ text: title(2000) })), async (req, res) => {
  usePerMinute("comment", req.me.id, 30, "You're commenting too quickly.");
  if (req.comment.replies.length >= 100) throw new HttpError(400, "This comment has too many replies.");
  await Comment.updateOne({ _id: req.comment.id }, { $push: { replies: { name: req.me.name, text: req.body.text } } });
  commentsChanged(req);
  res.status(201).json({ success: true });
});

router.patch("/:roomId/docs/:owner/comments/:commentId", validate(z.object({ resolved: z.boolean() })), async (req, res) => {
  await Comment.updateOne({ _id: req.comment.id }, { $set: { resolved: req.body.resolved } });
  commentsChanged(req);
  res.json({ success: true });
});

router.delete("/:roomId/docs/:owner/comments/:commentId", async (req, res) => {
  if (String(req.comment.author.user) !== req.me.id && !access.isHost(req.room, req.me.id)) throw new HttpError(403, "You can only delete your own comments.");
  await Comment.deleteOne({ _id: req.comment.id });
  commentsChanged(req);
  res.json({ success: true });
});

// ---------- Interview ----------

const interviewHost = [modeOnly("interview"), hostOnly];

router.patch("/:roomId/interview", interviewHost, validate(z.object({ minutes: z.number().int().min(5).max(480) })), async (req, res) => {
  await Room.updateOne({ roomId: req.room.roomId }, { $set: { "interview.minutes": req.body.minutes } });
  res.json({ room: await changed(req) });
});

router.post("/:roomId/interview/start", interviewHost, async (req, res) => {
  const { matchedCount } = await Room.updateOne(
    { roomId: req.room.roomId, "interview.startedAt": null }, { $set: { "interview.startedAt": new Date() } }
  );
  if (!matchedCount) throw new HttpError(400, "The interview has already started.");
  res.json({ room: await changed(req) });
});

router.post("/:roomId/interview/end", interviewHost, async (req, res) => {
  const { matchedCount } = await Room.updateOne(
    { roomId: req.room.roomId, "interview.startedAt": { $ne: null }, "interview.endedAt": null }, { $set: { "interview.endedAt": new Date() } }
  );
  if (!matchedCount) throw new HttpError(400, "The interview isn't running.");
  const room = await changed(req);
  await liveDocs.withDoc(req.room, access.SHARED, (entry) => liveDocs.addVersion(entry, { label: "Interview ended", author: req.me.name }));
  res.json({ room });
});

const noteView = (n) => ({ userId: String(n.user), name: n.name, text: n.text, rating: n.rating, decision: n.decision, at: n.updatedAt });

router.get("/:roomId/notes", interviewHost, async (req, res) => {
  const notes = await InterviewNote.find({ roomId: req.room.roomId }).sort({ createdAt: 1 });
  res.json({ notes: notes.map(noteView) });
});

// Each interviewer writes only their own notes
router.put("/:roomId/notes", interviewHost, validate(z.object({
  text: text(20000), rating: z.number().int().min(1).max(5).nullish(), decision: z.enum(["", "strong_yes", "yes", "no", "strong_no"]).default(""),
})), async (req, res) => {
  const { rating, ...rest } = req.body;
  const update = { $set: { ...rest, name: req.me.name, ...(rating ? { rating } : {}) }, ...(rating ? {} : { $unset: { rating: 1 } }) };
  await InterviewNote.updateOne({ roomId: req.room.roomId, user: req.me.id }, update, { upsert: true });
  realtime.toHosts(req.room, Actions.NOTES_CHANGED, { userId: req.me.id });
  res.json({ success: true });
});

router.get("/:roomId/report", interviewHost, async (req, res) => {
  const { room } = req;
  const { roomId } = room;
  const [notes, runs, files] = await Promise.all([
    InterviewNote.find({ roomId }).sort({ createdAt: 1 }),
    CodeRunLog.find({ roomId }).sort({ timestamp: 1 }).limit(500),
    // After the end, hosts can still edit. The report shows the code as the candidate left it.
    room.interview.endedAt
      ? RoomVersion.findOne({ roomId, label: "Interview ended" }).sort({ createdAt: 1 }).then((v) => v && plainFiles(v.files))
      : null,
  ]);
  res.json({
    name: room.name,
    brief: { title: room.brief.title, text: room.brief.text },
    interview: { ...room.interview.toObject?.() ?? room.interview, state: access.interviewState(room) },
    createdAt: room.createdAt,
    people: room.members.map((m) => ({ name: m.name, role: m.role })),
    notes: notes.map(noteView),
    runs: runs.map((r) => ({ name: r.username, language: r.language, at: r.timestamp, tests: r.tests?.total ? { passed: r.tests.passed, total: r.tests.total } : null })),
    files: files || await liveDocs.withDoc(room, access.SHARED, (entry) => readFiles(entry.doc)),
  });
});

// ---------- Classroom ----------

// Students who open their own editor after this start with the teacher's current files
router.put("/:roomId/starter", modeOnly("classroom"), hostOnly, async (req, res) => {
  const files = await liveDocs.withDoc(req.room, access.SHARED, (entry) => readFiles(entry.doc));
  if (files.reduce((sum, f) => sum + f.content.length, 0) > 200000) throw new HttpError(413, "The starting files can have up to 200,000 characters in total.");
  await Room.updateOne({ roomId: req.room.roomId }, { $set: { starter: files.map(({ name, language, content }) => ({ name, language, content })) } });
  res.json({ room: await changed(req) });
});

router.patch("/:roomId/status", modeOnly("classroom"), validate(z.object({ status: z.enum(["working", "help", "done"]) })), async (req, res) => {
  await Room.updateOne({ roomId: req.room.roomId, "members.user": req.me.id }, { $set: { "members.$.status": req.body.status } });
  res.json({ room: await changed(req) });
});

module.exports = router;
