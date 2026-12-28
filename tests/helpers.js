// Starts the real server on a free port with its own database. Only email, JDoodle and the AI are faked.
// Needs MongoDB: set TEST_MONGO_URI, or run one on the default port.
const crypto = require("crypto");
const http = require("http");

const uri = process.env.TEST_MONGO_URI || "mongodb://127.0.0.1:27017";
Object.assign(process.env, {
  JWT_SECRET: "test-secret", EMAIL_USER: "x@example.test", EMAIL_PASS: "x", REACT_APP_FRONTEND_URL: "http://localhost:3000",
  JDOODLE_CLIENT_ID: "x", JDOODLE_CLIENT_SECRET: "x", ANTHROPIC_API_KEY: "test", AUTH_LIMIT: "1000",
});

const mail = [];
const mailPath = require.resolve("../utils/sendMail");
require.cache[mailPath] = { id: mailPath, filename: mailPath, loaded: true, exports: async (to, otp, type) => { mail.push({ to, otp, type }); } };

const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const axios = require("axios");
const Y = require("yjs");
const { io } = require("socket.io-client");
const Actions = require("../src/Actions");

// The fake runner prints its input in capitals, or fails when told to
const runner = { calls: [], fail: false, output: null };
axios.post = async (url, body) => {
  runner.calls.push(body);
  if (runner.fail) throw new Error("runner down");
  return { data: { output: runner.output ?? `${body.stdin.toUpperCase()}\n`, cpuTime: "0.01", memory: "100" } };
};

const User = require("../models/User");
const app = require("../app");
const startSockets = require("../sockets");
const liveDocs = require("../services/liveDocs");

const sockets = [];
let server, base, socketServer;

const start = async () => {
  const dbName = `replicus_test_${crypto.randomBytes(5).toString("hex")}`;
  await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 5000 });
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  server = http.createServer(app);
  socketServer = startSockets(server, "*");
  await new Promise((r) => server.listen(0, r));
  base = `http://localhost:${server.address().port}`;
};

const stop = async () => {
  sockets.forEach((s) => s.disconnect());
  socketServer.close();
  await wait(200);
  await liveDocs.flushAll();
  await mongoose.connection.dropDatabase(); // only ever the random database made above
  await mongoose.disconnect();
  setTimeout(() => process.exit(), 200).unref();
};

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (check, ms = 4000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await check()) return true;
    await wait(20);
  }
  return false;
};

const api = async (method, path, token, body) => {
  const res = await fetch(base + path, {
    method, headers: { "Content-Type": "application/json", ...(token ? { "auth-token": token } : {}) }, body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = { text }; }
  return { status: res.status, ...data };
};

const makeUser = async (name, extra = {}) => {
  const user = await User.create({ name, email: `${name}-${crypto.randomBytes(3).toString("hex")}@example.test`.toLowerCase(), password: "$2a$x", isVerified: true, ...extra });
  const token = jwt.sign({ user: { id: user.id, role: user.role } }, process.env.JWT_SECRET);
  return { id: user.id, name, email: user.email, token, call: (method, path, body) => api(method, path, token, body) };
};

const makeRoom = async (user, body = {}) => (await user.call("POST", "/api/rooms", { name: "Room", ...body })).room.roomId;

// A browser tab with a room open, using the same protocol as the real client
const connect = async (user, roomId, owner = "shared") => {
  const socket = io(base, { transports: ["websocket"], forceNew: true, reconnection: false, auth: { token: user.token } });
  sockets.push(socket);
  const tab = { socket, doc: new Y.Doc(), events: [], room: null, canEdit: null, closed: null };
  const ask = (event, payload) => new Promise((resolve) => socket.emit(event, payload, resolve));
  tab.ask = ask;
  socket.onAny((event, payload) => tab.events.push({ event, payload }));
  socket.on(Actions.ROOM_STATE, ({ room, canEdit }) => Object.assign(tab, { room, canEdit }));
  socket.on(Actions.ROOM_CLOSED, ({ message }) => { tab.closed = message; });
  socket.on(Actions.DOC_UPDATE, ({ update }) => Y.applyUpdate(tab.doc, new Uint8Array(update), "remote"));
  tab.doc.on("update", (update, origin) => { if (origin !== "remote" && socket.connected) socket.emit(Actions.DOC_UPDATE, { owner: tab.owner, update }); });

  tab.enter = async (to = owner) => {
    tab.owner = to;
    tab.joined = await ask(Actions.JOIN, { roomId });
    if (!tab.joined.ok) return tab.joined;
    const opened = await ask(Actions.DOC_OPEN, { owner: to });
    if (!opened.ok) return opened;
    Y.applyUpdate(tab.doc, new Uint8Array(opened.update), "remote");
    if (opened.canEdit) socket.emit(Actions.DOC_UPDATE, { owner: to, update: Y.encodeStateAsUpdate(tab.doc, new Uint8Array(opened.stateVector)) });
    tab.canEdit = opened.canEdit;
    return opened;
  };
  tab.fileId = () => [...tab.doc.getMap("files").keys()][0];
  tab.text = (id = tab.fileId()) => tab.doc.getMap("files").get(id).get("text");
  tab.seen = (event) => tab.events.filter((e) => e.event === event).map((e) => e.payload);

  tab.error = await new Promise((resolve) => {
    socket.on("connect", () => resolve(null));
    socket.on("connect_error", (e) => resolve(e.message));
  });
  if (!tab.error) tab.opened = await tab.enter();
  return tab;
};

module.exports = { start, stop, api, makeUser, makeRoom, connect, wait, until, mail, runner, Actions, Y, liveDocs, mongoose, address: () => base };
