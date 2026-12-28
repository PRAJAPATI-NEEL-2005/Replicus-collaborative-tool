// Sends changes to the people connected to a room. Set up by sockets/index.js.
const Actions = require("../src/Actions");
const Room = require("../models/Room");
const access = require("./access");
const { keyOf } = require("./liveDocs");
const RoomDoc = require("../models/RoomDoc");

let io;
const roomChannel = (roomId) => `room:${roomId}`;
const docChannel = (key) => `doc:${key}`;

const socketsIn = (channel) =>
  [...(io.sockets.adapter.rooms.get(channel) || [])].map((id) => io.sockets.sockets.get(id)).filter(Boolean);

// What one user may see of a room
const roomView = (room, userId, { online = new Map(), lastTests = new Map() } = {}) => {
  const host = access.isHost(room, userId);
  const state = access.interviewState(room);
  const classroom = room.mode === "classroom";
  const seesBrief = host || state !== "waiting";

  return {
    roomId: room.roomId,
    name: room.name,
    mode: room.mode,
    language: room.language,
    locked: room.locked,
    defaultRole: room.defaultRole,
    aiEnabled: room.aiEnabled,
    role: access.roleOf(room, userId),
    isOwner: access.isOwner(room, userId),
    canManageTests: access.canManageTests(room, userId),
    members: room.members.map((m) => ({
      userId: String(m.user),
      name: m.name,
      role: m.role,
      isOwner: access.isOwner(room, m.user),
      online: online.has(String(m.user)),
      // Only the teacher sees how each student is doing
      ...(classroom && (host || String(m.user) === String(userId))
        ? { status: m.status, lastTest: lastTests.get(String(m.user)) } : {}),
    })),
    banned: host ? room.banned.map((b) => ({ userId: String(b.user), name: b.name })) : [],
    brief: seesBrief ? { title: room.brief.title, text: room.brief.text } : { title: "", text: "" },
    tests: (seesBrief ? room.tests : []).map((t) => (host || access.canManageTests(room, userId) || !t.hidden
      ? { id: t.id, name: t.name, input: t.input, expected: t.expected, hidden: t.hidden }
      : { id: t.id, name: t.name, hidden: true })),
    hasStarter: Boolean(room.starter?.length),
    interview: room.mode === "interview"
      ? { state, minutes: room.interview.minutes, startedAt: room.interview.startedAt, endedAt: room.interview.endedAt } : null,
    now: Date.now(), // so that timers don't depend on each computer's clock
  };
};

const extras = async (room) => {
  const online = new Map(socketsIn(roomChannel(room.roomId)).map((s) => [s.data.user.id, true]));
  const lastTests = new Map();
  if (room.mode === "classroom") {
    const docs = await RoomDoc.find({ roomId: room.roomId, lastTest: { $exists: true } }).select("key lastTest");
    docs.forEach((d) => lastTests.set(d.key.slice(room.roomId.length + 1), d.lastTest));
  }
  return { online, lastTests };
};

const viewFor = async (room, userId) => roomView(room, userId, await extras(room));

// Call after any change to a room. Sends everyone their view of it and applies changed permissions.
const syncRoom = async (roomId) => {
  const sockets = socketsIn(roomChannel(roomId));
  if (!sockets.length) return;
  const room = await Room.findOne({ roomId });
  if (!room) return;
  const more = await extras(room);

  for (const socket of sockets) {
    const userId = socket.data.user.id;
    if (!access.roleOf(room, userId)) {
      closeSocket(socket, "You were removed from this room.");
      continue;
    }
    const { owner } = socket.data;
    if (owner && !access.canOpenDoc(room, userId, owner)) socket.data.leaveDoc();
    socket.data.canEdit = Boolean(owner) && access.canEditDoc(room, userId, owner);
    socket.emit(Actions.ROOM_STATE, { room: roomView(room, userId, more), canEdit: socket.data.canEdit });
  }
};

const closeSocket = (socket, message) => {
  socket.emit(Actions.ROOM_CLOSED, { message });
  socket.data.leave();
};

const closeRoom = (roomId, message) => socketsIn(roomChannel(roomId)).forEach((s) => closeSocket(s, message));

const toDoc = (roomId, owner, event, payload) => io?.to(docChannel(keyOf(roomId, owner))).emit(event, payload);
const toRoom = (roomId, event, payload) => io?.to(roomChannel(roomId)).emit(event, payload);

// Same event, but what is sent depends on the person
const toDocEach = (roomId, owner, event, payloadFor) =>
  socketsIn(docChannel(keyOf(roomId, owner))).forEach((s) => s.emit(event, payloadFor(s.data.user.id)));
const toHosts = (room, event, payload) =>
  socketsIn(roomChannel(room.roomId)).filter((s) => access.isHost(room, s.data.user.id)).forEach((s) => s.emit(event, payload));

module.exports = {
  init: (server) => { io = server; },
  roomChannel, docChannel, socketsIn, viewFor, syncRoom, closeRoom, toDoc, toRoom, toDocEach, toHosts,
};
