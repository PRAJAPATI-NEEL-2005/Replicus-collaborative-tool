const { Server } = require("socket.io");
const jwt = require("jsonwebtoken");
const Y = require("yjs");
const Actions = require("../src/Actions");
const User = require("../models/User");
const RoomLog = require("../models/RoomLog");
const Chat = require("../models/Chat");
const access = require("../services/access");
const liveDocs = require("../services/liveDocs");
const realtime = require("../services/realtime");
const { HttpError } = require("../services/errors");
const { usePerMinute } = require("../services/limits");

const MAX_MESSAGE = 2000;

module.exports = (server, origin) => {
  const io = new Server(server, { cors: { origin, methods: ["GET", "POST"] }, maxHttpBufferSize: 2e6 });
  realtime.init(io);

  // Who the user is comes from the login token, never from what the browser says
  io.use(async (socket, next) => {
    let id;
    try {
      id = jwt.verify(socket.handshake.auth?.token, process.env.JWT_SECRET).user.id;
    } catch {
      return next(new Error("unauthorized"));
    }
    try {
      const user = await User.findById(id).select("name email");
      if (!user) return next(new Error("unauthorized"));
      socket.data.user = { id: user.id, name: user.name, email: user.email };
      next();
    } catch (error) {
      console.error("Socket sign-in failed:", error.message);
      next(new Error("unavailable"));
    }
  });

  // An edit goes to everyone with the document open, except the person who made it
  liveDocs.setOnEdit((entry, update, origin) => {
    const channel = realtime.docChannel(entry.key);
    (origin?.socket ? origin.socket.to(channel) : io.to(channel)).emit(Actions.DOC_UPDATE, { update });
  });

  io.on("connection", (socket) => {
    const { data } = socket;

    // An error thrown inside a socket handler would stop the whole server,
    // so register every handler through this instead of socket.on
    const on = (event, handler) => {
      socket.on(event, async (payload, reply) => {
        const answer = typeof reply === "function" ? reply : () => {};
        try {
          answer({ ok: true, ...(await handler(payload ?? {})) });
        } catch (error) {
          if (!(error instanceof HttpError)) console.error(`Socket event "${event}" failed:`, error.message);
          answer({ ok: false, status: error.status || 500, error: error instanceof HttpError ? error.message : "Something went wrong. Try again." });
        }
      });
    };

    data.leaveDoc = () => {
      const { entry, clientId } = data;
      if (!entry) return;
      socket.leave(realtime.docChannel(entry.key));
      if (clientId) io.to(realtime.docChannel(entry.key)).emit(Actions.AWARENESS_GONE, { clientId });
      Object.assign(data, { entry: null, owner: null, clientId: null, canEdit: false });
      liveDocs.close(entry).catch((e) => console.error("Closing a document failed:", e.message));
    };

    data.leave = () => {
      const { roomId, user } = data;
      if (!roomId) return;
      data.leaveDoc();
      socket.leave(realtime.roomChannel(roomId));
      data.roomId = null;
      const stillHere = realtime.socketsIn(realtime.roomChannel(roomId)).some((s) => s.data.user.id === user.id);
      if (!stillHere) realtime.toRoom(roomId, Actions.PEER_LEFT, { userId: user.id, name: user.name });
      realtime.syncRoom(roomId).catch((e) => console.error("Room sync failed:", e.message));
    };

    on(Actions.JOIN, async ({ roomId }) => {
      const room = await access.joinRoom(roomId, data.user);
      if (data.roomId !== room.roomId) data.leave();

      const isNew = !realtime.socketsIn(realtime.roomChannel(room.roomId)).some((s) => s.data.user.id === data.user.id);
      if (socket.disconnected) return {};
      data.roomId = room.roomId;
      socket.join(realtime.roomChannel(room.roomId));
      if (isNew) socket.to(realtime.roomChannel(room.roomId)).emit(Actions.PEER_JOINED, { userId: data.user.id, name: data.user.name });
      await realtime.syncRoom(room.roomId);

      if (isNew) {
        RoomLog.create({ roomId: room.roomId, userId: data.user.id, username: data.user.name, email: data.user.email })
          .catch((e) => console.error("Could not log the join:", e.message));
      }
      return { room: await realtime.viewFor(room, data.user.id) };
    });

    on(Actions.DOC_OPEN, async ({ owner = access.SHARED, clientId }) => {
      const turn = (data.openTurn = (data.openTurn || 0) + 1);
      if (!data.roomId || typeof owner !== "string") throw new HttpError(400, "Join the room first.");
      const room = await access.findRoom(data.roomId);
      if (!access.canOpenDoc(room, data.user.id, owner)) throw new HttpError(403, "You can't open this document.");

      const entry = await liveDocs.open(room, owner);
      // They may have left, or opened another document, while this one was loading
      if (socket.disconnected || data.roomId !== room.roomId || data.openTurn !== turn) {
        await liveDocs.close(entry);
        throw new HttpError(409, "Another document was opened.");
      }
      data.leaveDoc();
      Object.assign(data, {
        entry, owner, clientId: Number.isInteger(clientId) ? clientId : null, canEdit: access.canEditDoc(room, data.user.id, owner),
      });
      socket.join(realtime.docChannel(entry.key));
      socket.to(realtime.docChannel(entry.key)).emit(Actions.AWARENESS_ASK);

      return {
        canEdit: data.canEdit,
        update: Y.encodeStateAsUpdate(entry.doc),
        stateVector: Y.encodeStateVector(entry.doc), // tells the client which of its edits are missing here
      };
    });

    // `owner` says which document the edit is for, in case another one was opened in the meantime
    on(Actions.DOC_UPDATE, ({ owner, update }) => {
      if (!data.entry || owner !== data.owner || !Buffer.isBuffer(update)) return;
      try {
        if (!data.canEdit) throw new HttpError(403, "You can only view this document.");
        liveDocs.applyUpdate(data.entry, update, { socket, userName: data.user.name });
      } catch (error) {
        socket.emit(Actions.DOC_REJECTED, { error: error instanceof HttpError ? error.message : "That edit couldn't be saved." });
        if (!(error instanceof HttpError)) throw error;
      }
    });

    // Cursors and selections are only passed on, never stored
    on(Actions.AWARENESS_UPDATE, ({ owner, update }) => {
      if (!data.entry || owner !== data.owner || !Buffer.isBuffer(update) || update.length > 5000) return;
      // `from` comes from the login, so nobody can show their cursor under another name
      socket.to(realtime.docChannel(data.entry.key)).emit(Actions.AWARENESS_UPDATE, { update, from: { id: data.user.id, name: data.user.name } });
    });

    on(Actions.SEND_MESSAGE, async ({ text }) => {
      if (!data.roomId || typeof text !== "string" || !text.trim()) throw new HttpError(400, "Write a message first.");
      if (text.length > MAX_MESSAGE) throw new HttpError(400, `Messages can have up to ${MAX_MESSAGE} characters.`);
      usePerMinute("chat", data.user.id, 60, "You're sending messages too quickly.");

      const { roomId, user } = data;
      const saved = await Chat.create({ roomId, userId: user.id, username: user.name, message: text.trim() });
      realtime.toRoom(roomId, Actions.RECEIVE_MESSAGE, { id: saved.id, userId: user.id, name: user.name, text: saved.message, at: saved.time });
    });

    socket.on("disconnect", () => data.leave());
  });

  return io;
};
