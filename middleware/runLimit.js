// Limits how often each user can run code, to protect the JDoodle credits.
// Use after fetchUser. Counts are kept in memory, so they reset when the server restarts.
const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const MAX_PER_MINUTE = 10;
const MAX_PER_DAY = 50;

const runsByUser = new Map(); // userId -> timestamps of runs in the last 24 hours

setInterval(() => {
  const now = Date.now();
  for (const [userId, runs] of runsByUser) {
    if (now - runs[runs.length - 1] >= DAY) runsByUser.delete(userId);
  }
}, 60 * MINUTE).unref();

module.exports = function (req, res, next) {
  const now = Date.now();
  const runs = (runsByUser.get(req.user.id) || []).filter((time) => now - time < DAY);

  if (runs.length >= MAX_PER_DAY) {
    return res.status(429).json({ error: `Daily limit of ${MAX_PER_DAY} runs reached. Try again later.` });
  }
  if (runs.filter((time) => now - time < MINUTE).length >= MAX_PER_MINUTE) {
    return res.status(429).json({ error: `You can run code ${MAX_PER_MINUTE} times per minute. Wait a moment and try again.` });
  }

  runs.push(now);
  runsByUser.set(req.user.id, runs);
  next();
};
