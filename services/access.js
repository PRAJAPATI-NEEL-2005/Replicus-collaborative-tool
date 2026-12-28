// Every rule about who may do what in a room is here
const Room = require("../models/Room");
const { HttpError } = require("./errors");

const SHARED = "shared";

const memberOf = (room, userId) => room.members.find((m) => String(m.user) === String(userId));
const roleOf = (room, userId) => memberOf(room, userId)?.role || null;
const isOwner = (room, userId) => String(room.owner) === String(userId);
const isHost = (room, userId) => roleOf(room, userId) === "host";

const interviewState = (room) => {
  if (room.mode !== "interview") return null;
  if (room.interview.endedAt) return "ended";
  return room.interview.startedAt ? "running" : "waiting";
};

// `owner` is "shared", or a student's user id in a classroom
const canOpenDoc = (room, userId, owner) => {
  if (!roleOf(room, userId)) return false;
  if (owner === SHARED) return true;
  if (room.mode !== "classroom" || !memberOf(room, owner)) return false;
  return isHost(room, userId) || String(userId) === String(owner);
};

const canEditDoc = (room, userId, owner) => {
  if (!canOpenDoc(room, userId, owner)) return false;
  const role = roleOf(room, userId);
  if (role === "host") return true;
  if (role === "viewer") return false;
  if (room.mode === "classroom") return owner !== SHARED; // the shared document is the teacher's board
  return interviewState(room) !== "ended";
};

// Outside a collab room, only hosts may see the recording and manage tests
const canManageTests = (room, userId) => isHost(room, userId) || (room.mode === "collab" && roleOf(room, userId) === "editor");
const canSeeHistory = (room, userId, owner) => canOpenDoc(room, userId, owner) && (room.mode !== "interview" || isHost(room, userId));

const findRoom = async (roomId) => {
  const room = typeof roomId === "string" && (await Room.findOne({ roomId }));
  if (!room) throw new HttpError(404, "This room doesn't exist or was deleted.");
  return room;
};

// Adds the user to the room if they aren't in it yet
const joinRoom = async (roomId, user) => {
  const room = await findRoom(roomId);
  if (memberOf(room, user.id)) return room;

  if (room.banned.some((b) => String(b.user) === String(user.id))) throw new HttpError(403, "You were removed from this room.");
  if (room.locked) throw new HttpError(403, "This room is locked. Ask the host to unlock it.");
  if (room.members.length >= 200) throw new HttpError(403, "This room is full.");

  // Repeats the checks in the query, so two tabs joining at once can't add the user twice
  await Room.updateOne(
    { roomId, locked: false, "members.user": { $ne: user.id }, "banned.user": { $ne: user.id } },
    { $push: { members: { user: user.id, name: user.name, role: room.defaultRole } } }
  );
  const joined = await findRoom(roomId);
  if (!memberOf(joined, user.id)) throw new HttpError(403, "You can't join this room.");
  return joined;
};

module.exports = {
  SHARED, memberOf, roleOf, isOwner, isHost, interviewState,
  canOpenDoc, canEditDoc, canManageTests, canSeeHistory, findRoom, joinRoom,
};
