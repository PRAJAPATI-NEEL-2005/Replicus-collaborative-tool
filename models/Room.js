const mongoose = require("mongoose");
const { ObjectId } = mongoose.Schema.Types;

const FileSchema = new mongoose.Schema({ name: String, language: String, content: String }, { _id: false });

const MemberSchema = new mongoose.Schema({
  user: { type: ObjectId, ref: "User", required: true },
  name: { type: String, required: true },
  role: { type: String, enum: ["host", "editor", "viewer"], default: "editor" },
  status: { type: String, enum: ["working", "help", "done"], default: "working" }, // classroom only
  joinedAt: { type: Date, default: Date.now },
}, { _id: false });

const TestSchema = new mongoose.Schema({
  id: { type: String, required: true },
  name: { type: String, required: true },
  input: { type: String, default: "" },
  expected: { type: String, default: "" },
  hidden: { type: Boolean, default: false }, // only hosts see what a hidden test checks
}, { _id: false });

const RoomSchema = new mongoose.Schema({
  roomId: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  mode: { type: String, enum: ["collab", "interview", "classroom"], default: "collab" },
  language: { type: String, default: "javascript" },
  owner: { type: ObjectId, ref: "User", required: true },
  members: [MemberSchema], // the owner is always a member, with the role "host"
  banned: [{ _id: false, user: { type: ObjectId, ref: "User" }, name: String }],
  locked: { type: Boolean, default: false }, // no new members
  defaultRole: { type: String, enum: ["editor", "viewer"], default: "editor" },
  aiEnabled: { type: Boolean, default: true },
  tests: [TestSchema],
  // Interview question or classroom task
  brief: { title: { type: String, default: "" }, text: { type: String, default: "" } },
  starter: { type: [FileSchema], default: undefined }, // what each student starts with
  interview: { minutes: { type: Number, default: 45 }, startedAt: Date, endedAt: Date },
  lastActiveAt: { type: Date, default: Date.now },
}, { timestamps: true });

RoomSchema.index({ "members.user": 1, lastActiveAt: -1 });

module.exports = mongoose.model("Room", RoomSchema);
