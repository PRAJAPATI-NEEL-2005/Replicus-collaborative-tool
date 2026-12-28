const mongoose = require("mongoose");

// Part of the recording of how a document was written, in order of `from`
const ReplayChunkSchema = new mongoose.Schema({
  key: { type: String, required: true },
  roomId: { type: String, required: true, index: true },
  from: { type: Number, required: true }, // time of the first event
  events: [{ _id: false, at: Number, by: String, update: Buffer }],
});

ReplayChunkSchema.index({ key: 1, from: 1 });

module.exports = mongoose.model("ReplayChunk", ReplayChunkSchema);
