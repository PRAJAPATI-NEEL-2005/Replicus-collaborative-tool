const mongoose = require("mongoose");

const RoomVersionSchema = new mongoose.Schema({
  key: { type: String, required: true },
  roomId: { type: String, required: true, index: true },
  label: String,
  auto: { type: Boolean, default: false },
  author: String,
  files: [{ _id: false, id: String, name: String, language: String, content: String }],
  createdAt: { type: Date, default: Date.now },
});

RoomVersionSchema.index({ key: 1, createdAt: -1 });

module.exports = mongoose.model("RoomVersion", RoomVersionSchema);
