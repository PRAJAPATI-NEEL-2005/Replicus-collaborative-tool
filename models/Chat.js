const mongoose = require("mongoose");

const ChatSchema = new mongoose.Schema({
  roomId: String,
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User"
  },
  username: String,
  message: String,
  time: {
    type: Date,
    default: Date.now
  }
});

ChatSchema.index({ roomId: 1, _id: -1 });

module.exports = mongoose.model("Chat", ChatSchema);
