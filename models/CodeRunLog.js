const mongoose = require("mongoose");

const CodeRunLogSchema = new mongoose.Schema({
  roomId: { type: String, required: true, index: true },
  docKey: String,
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  username: { type: String, required: true },
  email: { type: String },
  language: { type: String, required: true },
  // Set when the tests were run rather than the program
  tests: { passed: Number, total: Number },
  timestamp: { type: Date, default: Date.now }
});

module.exports = mongoose.model("CodeRunLog", CodeRunLogSchema);
