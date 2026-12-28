const Usage = require("../models/Usage");
const { HttpError } = require("./errors");

const DAY = 24 * 60 * 60 * 1000;

// Adds to a daily counter, or refuses if that would go over the limit
const useDaily = async (kind, id, max, message, amount = 1) => {
  const key = `${kind}:${id}:${new Date().toISOString().slice(0, 10)}`;
  const usage = await Usage.findOneAndUpdate(
    { key },
    { $inc: { count: amount }, $setOnInsert: { expiresAt: new Date(Date.now() + 2 * DAY) } },
    { upsert: true, returnDocument: "after" }
  );
  if (usage.count > max) {
    await Usage.updateOne({ key }, { $inc: { count: -amount } });
    throw new HttpError(429, message);
  }
  return max - usage.count;
};

const recent = new Map(); // "<kind>:<id>" -> times in the last minute

setInterval(() => {
  for (const [key, times] of recent) if (Date.now() - times[times.length - 1] > 60000) recent.delete(key);
}, 5 * 60000).unref();

const usePerMinute = (kind, id, max, message) => {
  const key = `${kind}:${id}`;
  const times = (recent.get(key) || []).filter((t) => Date.now() - t < 60000);
  if (times.length >= max) throw new HttpError(429, message);
  times.push(Date.now());
  recent.set(key, times);
};

module.exports = { useDaily, usePerMinute };
