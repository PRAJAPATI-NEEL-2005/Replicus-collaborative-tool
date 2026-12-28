const mongoose = require("mongoose");
const { ObjectId } = mongoose.Schema.Types;

const CommentSchema = new mongoose.Schema({
  key: { type: String, required: true, index: true },
  roomId: { type: String, required: true, index: true },
  fileId: { type: String, required: true },
  anchor: { type: String, required: true }, // Yjs position, so the comment follows its line
  quote: String, // the line as it was when the comment was written
  author: { user: { type: ObjectId, ref: "User" }, name: String },
  text: { type: String, required: true },
  replies: [{ _id: false, name: String, text: String, at: { type: Date, default: Date.now } }],
  resolved: { type: Boolean, default: false },
}, { timestamps: true });

module.exports = mongoose.model("Comment", CommentSchema);
