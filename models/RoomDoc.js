const mongoose = require("mongoose");

// The saved state of one shared document (files and program input)
const RoomDocSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true }, // "<roomId>:shared" or "<roomId>:<userId>"
  roomId: { type: String, required: true, index: true },
  state: { type: Buffer, required: true },
  rev: { type: Number, default: 0 }, // goes up on every save, so two servers can't overwrite each other
  recordedBytes: { type: Number, default: 0 }, // size of the replay recording
  lastTest: { passed: Number, total: Number, at: Date },
}, { timestamps: true });

module.exports = mongoose.model("RoomDoc", RoomDocSchema);
