const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const { start, stop, api, makeUser, mail } = require("./helpers");
const User = require("../models/User");

before(start);
after(stop);

const auth = (path, body) => api("POST", `/api/auth/${path}`, null, body);
const lastCode = () => mail.at(-1).otp;
const signUp = async (email, password = "secret123") => {
  await auth("signup", { name: "T", email, password });
  await auth("verify-otp", { email, otp: lastCode() });
};

test("signing up needs the emailed code, and stores a hashed password", async () => {
  const email = "new@example.test";
  assert.equal((await auth("signup", { name: "T", email, password: "secret123" })).status, 200);
  assert.match((await User.findOne({ email })).password, /^\$2/);
  assert.equal((await auth("login", { email, password: "secret123" })).status, 403);
  assert.equal((await auth("verify-otp", { email, otp: "nope00" })).status, 400);
  assert.equal((await auth("verify-otp", { email, otp: lastCode() })).status, 200);

  const login = await auth("login", { email, password: "secret123" });
  assert.equal(login.status, 200);
  assert.ok(jwt.decode(login.token).exp, "the login expires");
});

test("signing up can't take over an existing account", async () => {
  await signUp("taken@example.test");
  assert.equal((await auth("signup", { name: "x", email: "taken@example.test", password: "hijack1" })).status, 400);

  await User.create({ name: "Admin", email: "admin@example.test", password: await bcrypt.hash("adminpw1", 4), role: "admin" });
  assert.equal((await auth("signup", { name: "x", email: "admin@example.test", password: "hijack1" })).status, 400);
  assert.equal((await auth("login", { email: "admin@example.test", password: "adminpw1" })).status, 200);
});

test("resetting a password needs a valid, unused code", async () => {
  const email = "reset@example.test";
  await signUp(email);
  assert.equal((await auth("reset-password", { email, newPassword: "attacker1" })).status, 400);
  assert.equal((await auth("reset-password", { email, otp: null, newPassword: "attacker1" })).status, 400);

  await auth("forgot-password", { email });
  const otp = lastCode();
  assert.equal((await auth("reset-password", { email, otp: "zzzzzz", newPassword: "attacker1" })).status, 400);
  assert.equal((await auth("verify-reset-otp", { email, otp })).status, 200);
  assert.equal((await auth("reset-password", { email, otp, newPassword: "newpass1" })).status, 200);
  assert.equal((await auth("reset-password", { email, otp, newPassword: "again111" })).status, 400);
  assert.equal((await auth("login", { email, password: "secret123" })).status, 400);
  assert.equal((await auth("login", { email, password: "newpass1" })).status, 200);
});

test("codes stop working after too many guesses, or when expired", async () => {
  const email = "guess@example.test";
  await signUp(email);
  await auth("forgot-password", { email });
  const otp = lastCode();
  await Promise.all(Array.from({ length: 12 }, () => auth("verify-reset-otp", { email, otp: "bad000" })));
  assert.equal((await auth("verify-reset-otp", { email, otp })).status, 400);

  await User.updateOne({ email }, { otp: "abc123", otpExpiry: new Date(Date.now() - 1000), otpAttempts: 0 });
  assert.equal((await auth("verify-reset-otp", { email, otp: "abc123" })).status, 400);
});

test("database query objects are refused", async () => {
  assert.equal((await auth("forgot-password", { email: { $ne: null } })).status, 400);
  assert.equal((await auth("login", { email: { $ne: null }, password: "x" })).status, 400);
});

test("old plain-text passwords still work once and are then hashed", async () => {
  await User.collection.insertOne({ name: "Old", email: "old@example.test", password: "plainpw1", role: "user", isVerified: true });
  assert.equal((await auth("login", { email: "old@example.test", password: "plainpw1" })).status, 200);
  assert.match((await User.findOne({ email: "old@example.test" })).password, /^\$2/);
  assert.equal((await auth("login", { email: "old@example.test", password: "plainpw1" })).status, 200);
});

test("analytics is only for admins, whatever the token says", async () => {
  const user = await makeUser("Normal");
  const admin = await makeUser("Boss", { role: "admin" });
  const forged = jwt.sign({ user: { id: user.id, role: "admin" } }, process.env.JWT_SECRET);
  for (const path of ["overview", "rooms/joins", "rooms/volume", "rooms/x/user-activity", "rooms/code-runs", "rooms/x/code-activity", "recent-sessions"]) {
    const status = async (token) => (await api("GET", `/api/analytics/${path}`, token)).status;
    assert.deepEqual([await status(null), await status(user.token), await status(forged), await status(admin.token)], [401, 403, 403, 200], path);
  }
});

test("an account can only be tried a limited number of times", async () => {
  // AUTH_LIMIT is 1000 in tests, so this uses its own app with the normal limit
  delete process.env.AUTH_LIMIT;
  delete require.cache[require.resolve("../app")];
  const server = require("http").createServer(require("../app"));
  await new Promise((r) => server.listen(0, r));
  const login = async (email) => (await fetch(`http://localhost:${server.address().port}/api/auth/login`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: "wrong1" }),
  })).status;
  const results = await Promise.all(Array.from({ length: 35 }, () => login("Victim@example.test")));
  assert.equal(results.filter((s) => s === 429).length, 5);
  assert.equal(await login("other@example.test"), 400);
  server.closeAllConnections();
  server.close();
});
