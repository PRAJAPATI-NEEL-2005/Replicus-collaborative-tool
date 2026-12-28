const mongoose = require("mongoose");

// Daily counters for limits. Stored, so that restarting the server doesn't reset them.
const UsageSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true }, // "<kind>:<user id or all>:<day>"
  count: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true, expires: 0 },
});

module.exports = mongoose.model("Usage", UsageSchema);
