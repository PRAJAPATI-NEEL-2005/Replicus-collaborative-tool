const mongoose = require("mongoose");
const { ObjectId } = mongoose.Schema.Types;

// One interviewer's private notes about an interview
const InterviewNoteSchema = new mongoose.Schema({
  roomId: { type: String, required: true },
  user: { type: ObjectId, ref: "User", required: true },
  name: String,
  text: { type: String, default: "" },
  rating: { type: Number, min: 1, max: 5 },
  decision: { type: String, enum: ["", "strong_yes", "yes", "no", "strong_no"], default: "" },
}, { timestamps: true });

InterviewNoteSchema.index({ roomId: 1, user: 1 }, { unique: true });

module.exports = mongoose.model("InterviewNote", InterviewNoteSchema);
