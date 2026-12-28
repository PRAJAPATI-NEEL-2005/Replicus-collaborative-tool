const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { start, stop, makeUser, makeRoom, connect, until, wait, Actions, Y, liveDocs, address } = require("./helpers");
const RoomDoc = require("../models/RoomDoc");
const RoomLog = require("../models/RoomLog");
const { io } = require("socket.io-client");

let ann, ben, cat;
before(async () => {
  await start();
  [ann, ben, cat] = await Promise.all(["Ann", "Ben", "Cat"].map((n) => makeUser(n)));
});
after(stop);

const same = (...tabs) => until(() => tabs.every((t) => t.text().toString() === tabs[0].text().toString()));

test("connecting needs a valid login", async () => {
  assert.equal((await connect({ token: "forged" }, "x")).error, "unauthorized");
  assert.equal((await connect({ token: undefined }, "x")).error, "unauthorized");
});

test("people typing at once lose nothing", async () => {
  const roomId = await makeRoom(ann);
  const tabs = [];
  for (const user of [ann, ben, cat]) tabs.push(await connect(user, roomId));
  const before = tabs[0].text().toString();

  await Promise.all(tabs.map(async (tab, t) => {
    for (let i = 0; i < 80; i++) {
      tab.text().insert(Math.floor(Math.random() * tab.text().length), `${"abc"[t]}`);
      await wait(2);
    }
  }));
  assert.ok(await same(...tabs));
  assert.equal(tabs[0].text().length, before.length + 240);
  assert.equal(tabs[0].seen(Actions.DOC_UPDATE).length, 160, "nobody gets their own edits back");
});

test("a room's code is kept after everyone leaves", async () => {
  const roomId = await makeRoom(ann, { language: "python" });
  const tab = await connect(ann, roomId);
  assert.match(tab.text().toString(), /import sys/);
  tab.text().insert(0, "# kept\n");
  await wait(100);
  tab.socket.disconnect();
  assert.ok(await until(() => !liveDocs.live.has(`${roomId}:shared`)), "it leaves memory");

  const again = await connect(ann, roomId);
  assert.ok(again.text().toString().startsWith("# kept\n"));
  assert.equal([...again.doc.getMap("files").keys()].length, 1, "starting files aren't added twice");
});

test("edits made while disconnected are merged on return, even if the server restarted", async () => {
  const roomId = await makeRoom(ann);
  const [a, b] = [await connect(ann, roomId), await connect(ben, roomId)];
  a.socket.disconnect();
  a.text().insert(0, "OFFLINE ");
  b.text().insert(0, "ONLINE ");
  await wait(100);
  b.socket.disconnect();
  await until(() => !liveDocs.live.has(`${roomId}:shared`));

  a.socket.connect();
  b.socket.connect();
  await until(() => a.socket.connected && b.socket.connected);
  await Promise.all([a.enter(), b.enter()]);
  assert.ok(await until(() => ["OFFLINE ", "ONLINE "].every((w) => a.text().toString().split(w).length === 2 && b.text().toString().split(w).length === 2)));
  assert.ok(await same(a, b));
});

test("two servers saving the same document merge instead of overwriting", async () => {
  const roomId = await makeRoom(ann);
  const tab = await connect(ann, roomId);
  await wait(50);
  const key = `${roomId}:shared`;

  // The other server saves an edit of its own
  const other = new Y.Doc();
  const saved = await RoomDoc.findOne({ key });
  Y.applyUpdate(other, saved.state);
  other.getMap("files").get(tab.fileId()).get("text").insert(0, "OTHER ");
  await RoomDoc.updateOne({ key }, { $set: { state: Buffer.from(Y.encodeStateAsUpdate(other)) }, $inc: { rev: 1 } });

  tab.text().insert(0, "MINE ");
  await wait(100);
  assert.equal(await liveDocs.flush(liveDocs.live.get(key)), true);
  assert.ok(await until(() => tab.text().toString().includes("OTHER ")), "people see the merged result");
  const final = new Y.Doc();
  Y.applyUpdate(final, (await RoomDoc.findOne({ key })).state);
  const text = final.getMap("files").get(tab.fileId()).get("text").toString();
  assert.ok(text.includes("OTHER ") && text.includes("MINE "));
});

test("a failed save is retried and loses nothing", async () => {
  const roomId = await makeRoom(ann);
  const tab = await connect(ann, roomId);
  const entry = liveDocs.live.get(`${roomId}:shared`);
  const real = RoomDoc.updateOne;
  RoomDoc.updateOne = async () => { throw new Error("database down"); };
  tab.text().insert(0, "SAFE ");
  await wait(100);
  assert.equal(await liveDocs.flush(entry), false);
  RoomDoc.updateOne = real;
  assert.equal(entry.dirty, true);
  assert.equal(await liveDocs.flush(entry), true);
  tab.socket.disconnect();
  await until(() => !liveDocs.live.has(entry.key));
  assert.ok((await connect(ann, roomId)).text().toString().startsWith("SAFE "));
});

test("viewers can't edit, and changing a role takes effect at once", async () => {
  const roomId = await makeRoom(ann);
  const [a, b] = [await connect(ann, roomId), await connect(ben, roomId)];
  assert.equal(b.canEdit, true);

  assert.equal((await ben.call("PATCH", `/api/rooms/${roomId}/members/${ann.id}`, { role: "viewer" })).status, 403);
  await ann.call("PATCH", `/api/rooms/${roomId}/members/${ben.id}`, { role: "viewer" });
  assert.ok(await until(() => b.canEdit === false));
  b.text().insert(0, "SNEAKY ");
  assert.ok(await until(() => b.seen(Actions.DOC_REJECTED).length));
  assert.ok(!a.text().toString().includes("SNEAKY"));

  await ann.call("PATCH", `/api/rooms/${roomId}/members/${ben.id}`, { role: "editor" });
  assert.ok(await until(() => b.canEdit === true));
});

test("removing someone closes the room for them, and they can't return until allowed", async () => {
  const roomId = await makeRoom(ann);
  const [a, b] = [await connect(ann, roomId), await connect(ben, roomId)];
  await ann.call("DELETE", `/api/rooms/${roomId}/members/${ben.id}`);
  assert.ok(await until(() => b.closed));
  b.text().insert(0, "AFTER ");
  await wait(100);
  assert.ok(!a.text().toString().includes("AFTER"));
  assert.equal((await connect(ben, roomId)).opened.status, 403);
  assert.equal((await ben.call("GET", `/api/rooms/${roomId}/messages`)).status, 403);

  await ann.call("DELETE", `/api/rooms/${roomId}/banned/${ben.id}`);
  assert.equal((await connect(ben, roomId)).opened.ok, true);
});

test("a locked room keeps its members and refuses new ones", async () => {
  const roomId = await makeRoom(ann);
  await connect(ben, roomId);
  await ann.call("PATCH", `/api/rooms/${roomId}`, { locked: true });
  assert.equal((await connect(cat, roomId)).opened.status, 403);
  assert.equal((await connect(ben, roomId)).opened.ok, true);
});

test("deleting a room closes it and removes its data", async () => {
  const roomId = await makeRoom(ann);
  const b = await connect(ben, roomId);
  assert.equal((await ben.call("DELETE", `/api/rooms/${roomId}`)).status, 403);
  assert.equal((await ann.call("DELETE", `/api/rooms/${roomId}`)).status, 200);
  assert.ok(await until(() => b.closed));
  await wait(200);
  assert.equal(await RoomDoc.countDocuments({ roomId }), 0);
  assert.equal((await connect(ben, roomId)).opened.status, 404);
});

test("two tabs of one person count as one member, joined once", async () => {
  const roomId = await makeRoom(ann);
  const a = await connect(ann, roomId);
  const [b1, b2] = await Promise.all([connect(ben, roomId), connect(ben, roomId)]);
  assert.ok(await until(() => a.room.members.find((m) => m.userId === ben.id)?.online));
  assert.equal(a.room.members.length, 2);
  b1.socket.disconnect();
  await wait(150);
  assert.equal(a.seen(Actions.PEER_LEFT).length, 0);
  b2.socket.disconnect();
  assert.ok(await until(() => a.seen(Actions.PEER_LEFT).length === 1));
  assert.ok(await until(() => a.room.members.find((m) => m.userId === ben.id).online === false));
  assert.ok(await RoomLog.findOne({ roomId, email: ben.email }));
});

test("chat is delivered, stored and loaded in pages", async () => {
  const roomId = await makeRoom(ann);
  const [a, b] = [await connect(ann, roomId), await connect(ben, roomId)];
  assert.equal((await a.ask(Actions.SEND_MESSAGE, { text: "  " })).ok, false);
  await Promise.all(Array.from({ length: 55 }, (_, i) => (i % 2 ? a : b).ask(Actions.SEND_MESSAGE, { text: `m${i}` })));
  assert.ok(await until(() => b.seen(Actions.RECEIVE_MESSAGE).length === 55));
  assert.ok(["Ann", "Ben"].includes(b.seen(Actions.RECEIVE_MESSAGE)[0].name));

  const page = await ben.call("GET", `/api/rooms/${roomId}/messages`);
  assert.deepEqual([page.messages.length, page.more], [50, true]);
  const older = await ben.call("GET", `/api/rooms/${roomId}/messages?before=${page.messages[0].id}`);
  assert.deepEqual([older.messages.length, older.more], [5, false]);
});

test("broken or hostile messages don't stop the server or reach others", async () => {
  const roomId = await makeRoom(ann);
  const [a, c] = [await connect(ann, roomId), await connect(cat, await makeRoom(cat))];
  for (const event of Object.values(Actions)) {
    for (const payload of [undefined, null, 5, "x", [], {}, { roomId: {}, owner: {}, text: {}, update: 2e9 }, { owner: "shared", update: Buffer.from([1, 2, 3]) }, { owner: "shared", update: Buffer.alloc(0) }]) {
      if (event !== Actions.JOIN || typeof payload !== "string") c.socket.emit(event, payload);
    }
  }
  await wait(300);
  a.text().insert(0, "ALIVE ");
  const b = await connect(ben, roomId);
  assert.ok(b.text().toString().startsWith("ALIVE "));
  assert.equal((await c.ask(Actions.DOC_OPEN, { owner: ann.id })).ok, false);

  const outsider = io(address(), { transports: ["websocket"], forceNew: true, auth: { token: cat.token } });
  await new Promise((r) => outsider.on("connect", r));
  assert.equal((await new Promise((r) => outsider.emit(Actions.DOC_OPEN, { owner: "shared" }, r))).ok, false);
  outsider.disconnect();
});

test("the room list shows rooms you own or joined", async () => {
  const user = await makeUser("Lister");
  const mine = await makeRoom(user, { name: "Mine" });
  const joined = await makeRoom(ann, { name: "Joined" });
  await connect(user, joined);
  assert.deepEqual((await user.call("GET", "/api/rooms")).rooms.map((r) => r.name).sort(), ["Joined", "Mine"]);
  await user.call("PATCH", `/api/rooms/${mine}`, { name: "Renamed" });
  assert.equal((await user.call("DELETE", `/api/rooms/${joined}/membership`)).status, 200);
  assert.deepEqual((await user.call("GET", "/api/rooms")).rooms.map((r) => r.name), ["Renamed"]);
  assert.equal((await user.call("POST", "/api/rooms", { name: " " })).status, 400);
  assert.equal((await user.call("PATCH", `/api/rooms/${mine}`, { owner: ann.id, name: "x" })).room.isOwner, true, "unknown fields are ignored");
});

test("an edit never lands in a document opened after it was made", async () => {
  const roomId = await makeRoom(ann, { mode: "classroom" });
  const board = await connect(ann, roomId);
  const own = await connect(ben, roomId, ben.id);
  const teacher = await connect(ann, roomId);
  teacher.socket.emit(Actions.DOC_OPEN, { owner: ben.id });
  const stray = new Y.Doc();
  stray.getMap("files").set("stray", new Y.Map());
  await wait(100);
  teacher.socket.emit(Actions.DOC_UPDATE, { owner: "shared", update: Y.encodeStateAsUpdate(stray) });
  await wait(100);
  assert.equal(own.doc.getMap("files").has("stray"), false);

  // Two quick switches end in the last one
  const [first, last] = await Promise.all([board.ask(Actions.DOC_OPEN, { owner: ben.id }), board.ask(Actions.DOC_OPEN, { owner: "shared" })]);
  assert.deepEqual([first.ok, last.ok], [false, true]);
});

test("nobody can show their cursor under another name", async () => {
  const { Awareness, encodeAwarenessUpdate } = require("y-protocols/awareness");
  const roomId = await makeRoom(ann);
  const [a, b] = [await connect(ann, roomId), await connect(ben, roomId)];
  const fake = new Awareness(b.doc);
  fake.setLocalStateField("user", { id: ann.id, name: "Ann" });
  b.socket.emit(Actions.AWARENESS_UPDATE, { owner: "shared", update: encodeAwarenessUpdate(fake, [b.doc.clientID]) });
  assert.ok(await until(() => a.seen(Actions.AWARENESS_UPDATE).length));
  assert.deepEqual(a.seen(Actions.AWARENESS_UPDATE)[0].from, { id: ben.id, name: "Ben" });
  fake.destroy();
});

test("a full room refuses more text but can still be made smaller", async () => {
  const roomId = await makeRoom(ann);
  const [a, b] = [await connect(ann, roomId), await connect(ben, roomId)];
  a.text().insert(0, "x".repeat(900000));
  assert.ok(await until(() => b.text().length > 900000));
  a.text().insert(0, "y".repeat(300000));
  assert.ok(await until(() => a.seen(Actions.DOC_REJECTED).length));
  assert.ok(!b.text().toString().includes("y".repeat(10)));

  b.text().delete(0, 800000);
  assert.ok(await until(async () => {
    const entry = liveDocs.live.get(`${roomId}:shared`);
    await liveDocs.flush(entry);
    return entry.size < 200000;
  }));
  b.text().insert(0, "z".repeat(5000));
  await wait(100);
  assert.equal(b.seen(Actions.DOC_REJECTED).length, 0);
});
