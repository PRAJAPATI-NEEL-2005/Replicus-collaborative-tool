const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const Anthropic = require("@anthropic-ai/sdk").default;
const { start, stop, makeUser, makeRoom, connect, until, wait, runner, Actions, Y, api } = require("./helpers");
const Usage = require("../models/Usage");

let ann, ben, cat;
before(async () => {
  await start();
  [ann, ben, cat] = await Promise.all(["Ann", "Ben", "Cat"].map((n) => makeUser(n)));
});
after(stop);

const setText = (tab, content) => { const t = tab.text(); t.delete(0, t.length); t.insert(0, content); };

test("running code uses the saved file and input, and shows everyone the result", async () => {
  const roomId = await makeRoom(ann);
  const [a, b] = [await connect(ann, roomId), await connect(ben, roomId)];
  setText(a, "print(1)");
  a.doc.getText("stdin").insert(0, "hello");
  await wait(100);
  const run = await ben.call("POST", `/api/rooms/${roomId}/docs/shared/run`, { fileId: b.fileId() });
  assert.equal(run.output, "HELLO\n");
  assert.equal(runner.calls.at(-1).script, "print(1)");
  assert.ok(await until(() => a.seen(Actions.RUN_RESULT)[0]?.name === "Ben"));
  assert.deepEqual(a.seen(Actions.RUN_STATE).map((s) => s.running), [true, false]);

  assert.equal((await cat.call("POST", `/api/rooms/${roomId}/docs/shared/run`, { fileId: b.fileId() })).status, 403);
  assert.equal((await api("POST", `/api/rooms/${roomId}/docs/shared/run`, null, {})).status, 401);

  runner.fail = true;
  assert.equal((await ann.call("POST", `/api/rooms/${roomId}/docs/shared/run`, { fileId: b.fileId() })).status, 502);
  runner.fail = false;
  assert.equal(a.seen(Actions.RUN_STATE).at(-1).running, false, "it doesn't stay stuck on running");
});

test("a program that takes too long gets a helpful message", async () => {
  const roomId = await makeRoom(ann);
  const a = await connect(ann, roomId);
  runner.output = "\n\n JDoodle - Timeout \nIf your program reads input, please enter the inputs in the STDIN box above";
  const run = await ann.call("POST", `/api/rooms/${roomId}/docs/shared/run`, { fileId: a.fileId() });
  runner.output = null;
  assert.match(run.output, /took too long.*input can't be empty/);
  assert.equal(run.failed, true);
});

test("TypeScript is converted, and its errors are shown", async () => {
  const roomId = await makeRoom(ann, { language: "typescript" });
  const a = await connect(ann, roomId);
  setText(a, "const n: number = 1;");
  await wait(100);
  await ann.call("POST", `/api/rooms/${roomId}/docs/shared/run`, { fileId: a.fileId() });
  assert.ok(!runner.calls.at(-1).script.includes(": number"));
  setText(a, "const = ;");
  await wait(100);
  assert.match((await ann.call("POST", `/api/rooms/${roomId}/docs/shared/run`, { fileId: a.fileId() })).output, /TypeScript error/);
});

test("runs are limited per minute and per day", async () => {
  const user = await makeUser("Runner");
  const roomId = await makeRoom(user);
  const tab = await connect(user, roomId);
  const run = () => user.call("POST", `/api/rooms/${roomId}/docs/shared/run`, { fileId: tab.fileId() });
  const results = await Promise.all(Array.from({ length: 14 }, run));
  assert.deepEqual([200, 429].map((s) => results.filter((r) => r.status === s).length), [10, 4]);

  const other = await makeUser("Heavy");
  const room2 = await makeRoom(other);
  const tab2 = await connect(other, room2);
  await Usage.create({ key: `run:${other.id}:${new Date().toISOString().slice(0, 10)}`, count: 49, expiresAt: new Date(Date.now() + 1e6) });
  const runTwo = () => other.call("POST", `/api/rooms/${room2}/docs/shared/run`, { fileId: tab2.fileId() });
  assert.deepEqual([(await runTwo()).status, (await runTwo()).status], [200, 429]);
});

test("tests report passes, and hidden tests stay hidden", async () => {
  const roomId = await makeRoom(ann, { mode: "interview" });
  const [, b] = [await connect(ann, roomId), await connect(ben, roomId)];
  const tests = [
    { name: "Works", input: "abc", expected: "ABC  \n\n" },
    { name: "Fails", input: "abc", expected: "nope" },
    { name: "Secret", input: "s3cret", expected: "S3CRET", hidden: true },
  ];
  assert.equal((await ben.call("PUT", `/api/rooms/${roomId}/tests`, { tests })).status, 403);
  await ann.call("PUT", `/api/rooms/${roomId}/tests`, { tests });
  await ann.call("PATCH", `/api/rooms/${roomId}`, { brief: { title: "Q1", text: "Make capitals" } });
  await wait(100);
  assert.deepEqual([b.room.tests.length, b.room.brief.text], [0, ""], "nothing is shown before the start");
  assert.equal((await ben.call("POST", `/api/rooms/${roomId}/docs/shared/tests/run`, { fileId: b.fileId() })).status, 403);

  await ann.call("POST", `/api/rooms/${roomId}/interview/start`);
  assert.ok(await until(() => b.room.brief.text === "Make capitals"));
  assert.ok(!JSON.stringify(b.room).toLowerCase().includes("s3cret"));

  const mine = await ben.call("POST", `/api/rooms/${roomId}/docs/shared/tests/run`, { fileId: b.fileId() });
  assert.deepEqual([mine.passed, mine.total, mine.results.map((r) => r.passed)], [2, 3, [true, false, true]]);
  assert.ok(!JSON.stringify([mine, b.events]).toLowerCase().includes("s3cret"));
});

test("an interview runs from start to report, and its private parts stay private", async () => {
  const roomId = await makeRoom(ann, { mode: "interview", name: "Backend" });
  const [a, b] = [await connect(ann, roomId), await connect(ben, roomId)];
  await ann.call("PATCH", `/api/rooms/${roomId}/interview`, { minutes: 30 });
  for (const [method, path] of [["POST", "interview/start"], ["GET", "notes"], ["PUT", "notes"], ["GET", "report"], ["GET", "docs/shared/replay"], ["GET", "docs/shared/versions"]]) {
    assert.equal((await ben.call(method, `/api/rooms/${roomId}/${path}`, method === "PUT" ? { text: "x" } : undefined)).status, 403, path);
  }
  assert.equal((await ann.call("POST", `/api/rooms/${roomId}/interview/end`)).status, 400);
  await ann.call("POST", `/api/rooms/${roomId}/interview/start`);
  assert.equal((await ann.call("POST", `/api/rooms/${roomId}/interview/start`)).status, 400);

  setText(b, "candidate answer");
  await ann.call("PUT", `/api/rooms/${roomId}/notes`, { text: "Clear thinking", rating: 4, decision: "yes" });
  await ann.call("PUT", `/api/rooms/${roomId}/notes`, { text: "Clear thinking!", rating: 5, decision: "yes" });
  await wait(100);
  assert.equal(b.seen(Actions.NOTES_CHANGED).length, 0);
  await ann.call("POST", `/api/rooms/${roomId}/interview/end`);
  assert.ok(await until(() => b.canEdit === false), "the candidate can't edit after the end");
  assert.equal(a.canEdit, true);

  setText(a, "changed later by the interviewer");
  await wait(100);
  const report = await ann.call("GET", `/api/rooms/${roomId}/report`);
  assert.equal(report.files[0].content, "candidate answer");
  assert.deepEqual(report.notes.map((n) => [n.name, n.text, n.rating, n.decision]), [["Ann", "Clear thinking!", 5, "yes"]]);
  assert.equal(report.interview.state, "ended");
  assert.ok(!JSON.stringify(report).includes("@example.test"));
});

test("versions can be saved, compared and restored", async () => {
  const roomId = await makeRoom(ann);
  const [a, b] = [await connect(ann, roomId), await connect(ben, roomId)];
  const path = `/api/rooms/${roomId}/docs/shared/versions`;
  setText(a, "one\ntwo\nthree");
  await wait(100);
  assert.equal((await ann.call("POST", path, { label: "First" })).status, 201);
  setText(a, "one\nCHANGED\nthree\nfour");
  await wait(100);

  const [first] = (await ann.call("GET", path)).versions;
  const detail = await ann.call("GET", `${path}/${first.id}`);
  assert.deepEqual([detail.files[0].content, detail.current[0].content], ["one\ntwo\nthree", "one\nCHANGED\nthree\nfour"]);
  assert.equal((await ann.call("POST", `${path}/${first.id}/restore`)).status, 200);
  assert.ok(await until(() => b.text().toString() === "one\ntwo\nthree"));
  assert.equal((await ann.call("GET", path)).versions[0].label, "Before restoring");

  const otherRoom = await makeRoom(cat);
  await connect(cat, otherRoom);
  assert.equal((await cat.call("GET", `/api/rooms/${otherRoom}/docs/shared/versions/${first.id}`)).status, 404, "not through another room");
});

test("replay rebuilds the document and says who typed", async () => {
  const roomId = await makeRoom(ann);
  const [a, b] = [await connect(ann, roomId), await connect(ben, roomId)];
  a.text().insert(0, "from ann ");
  await wait(50);
  b.text().insert(0, "from ben ");
  await wait(100);
  const replay = await ben.call("GET", `/api/rooms/${roomId}/docs/shared/replay`);
  assert.equal(replay.complete, true);
  assert.deepEqual([...new Set(replay.events.map((e) => e.by))].sort(), ["", "Ann", "Ben"]);
  const doc = new Y.Doc();
  replay.events.forEach((e) => Y.applyUpdate(doc, Buffer.from(e.update, "base64")));
  assert.equal(doc.getMap("files").get(a.fileId()).get("text").toString(), a.text().toString());
});

test("comments: anyone in the room can write, only the author or a host can delete", async () => {
  const roomId = await makeRoom(ann);
  const a = await connect(ann, roomId);
  await connect(ben, roomId);
  await connect(cat, roomId);
  const path = `/api/rooms/${roomId}/docs/shared/comments`;
  const { comment } = await ben.call("POST", path, { fileId: a.fileId(), anchor: "AAA", quote: "line", text: "Why?" });
  assert.ok(await until(() => a.seen(Actions.COMMENTS_CHANGED).length));
  await cat.call("POST", `${path}/${comment.id}/replies`, { text: "Because" });
  await cat.call("PATCH", `${path}/${comment.id}`, { resolved: true });
  const [found] = (await ann.call("GET", path)).comments;
  assert.deepEqual([found.author.name, found.replies[0].name, found.resolved], ["Ben", "Cat", true]);
  assert.equal((await cat.call("DELETE", `${path}/${comment.id}`)).status, 403);
  assert.equal((await ann.call("DELETE", `${path}/${comment.id}`)).status, 200);
});

test("in a classroom each student has their own editor, and only the teacher sees them all", async () => {
  const roomId = await makeRoom(ann, { mode: "classroom", language: "python" });
  const teacher = await connect(ann, roomId);
  setText(teacher, "# starter");
  await wait(100);
  assert.equal((await ann.call("PUT", `/api/rooms/${roomId}/starter`)).room.hasStarter, true);
  setText(teacher, "# the answer");

  const b = await connect(ben, roomId);
  assert.deepEqual([b.opened.ok, b.canEdit], [true, false], "the board is read only for students");
  const bOwn = await connect(ben, roomId, ben.id);
  assert.deepEqual([bOwn.canEdit, bOwn.text().toString()], [true, "# starter"]);
  assert.equal((await connect(cat, roomId, ben.id)).opened.status, 403);
  assert.equal((await cat.call("GET", `/api/rooms/${roomId}/docs/${ben.id}/comments`)).status, 403);

  const help = await connect(ann, roomId, ben.id);
  help.text().insert(0, "tip ");
  assert.ok(await until(() => bOwn.text().toString() === "tip # starter"));

  await ben.call("PATCH", `/api/rooms/${roomId}/status`, { status: "help" });
  await ann.call("PUT", `/api/rooms/${roomId}/tests`, { tests: [{ name: "t", input: "a", expected: "A" }] });
  await ben.call("POST", `/api/rooms/${roomId}/docs/${ben.id}/tests/run`, { fileId: bOwn.fileId() });
  const row = (room) => room.members.find((m) => m.userId === ben.id);
  assert.ok(await until(() => row(teacher.room).status === "help" && row(teacher.room).lastTest?.passed === 1));
  const catTab = await connect(cat, roomId);
  assert.equal(row(catTab.room).status, undefined, "students don't see each other's progress");
});

test("the AI helper follows the room's rules and limits", async (t) => {
  const asked = [];
  let answer = { text: "Line 1 is fine.", stop_reason: "end_turn" };
  t.mock.method(Anthropic.Beta.Messages.prototype, "stream", (params) => {
    asked.push(params);
    let onText;
    return {
      on: (event, fn) => { onText = fn; }, abort() {},
      finalMessage: async () => { if (answer.error) throw answer.error; onText(answer.text); return answer; },
    };
  });
  const roomId = await makeRoom(ann);
  const a = await connect(ann, roomId);
  setText(a, "let x = 1");
  await wait(100);
  const ask = (user, room, tab, body = {}) => user.call("POST", `/api/ai/rooms/${room}/docs/shared`, { task: "review", fileId: tab.fileId(), ...body });

  assert.equal((await ask(ann, roomId, a)).text, "Line 1 is fine.");
  assert.ok(asked[0].messages[0].content.includes("1: let x = 1"));
  assert.equal((await ask(cat, roomId, a)).status, 403);
  assert.equal((await ask(ann, roomId, a, { task: "ask" })).status, 400);

  answer = { text: "", stop_reason: "refusal" };
  assert.match((await ask(ann, roomId, a)).text, /can't help/);
  answer = { error: new Anthropic.RateLimitError(429, {}, "busy", new Headers()) };
  assert.match((await ask(ann, roomId, a)).error, /busy/);
  answer = { text: "ok", stop_reason: "end_turn" };

  await ann.call("PATCH", `/api/rooms/${roomId}`, { aiEnabled: false });
  assert.equal((await ask(ann, roomId, a)).status, 403);

  const interview = await makeRoom(ann, { mode: "interview" });
  const b = await connect(ben, interview);
  await ann.call("PATCH", `/api/rooms/${interview}`, { aiEnabled: true });
  assert.equal((await ask(ben, interview, b)).status, 403, "candidates can't use it");

  const user = await makeUser("Curious");
  const room2 = await makeRoom(user);
  const tab = await connect(user, room2);
  await Usage.create({ key: `ai:${user.id}:${new Date().toISOString().slice(0, 10)}`, count: 20, expiresAt: new Date(Date.now() + 1e6) });
  assert.equal((await ask(user, room2, tab)).status, 429);
});
