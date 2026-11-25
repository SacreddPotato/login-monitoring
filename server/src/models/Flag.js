import mongoose from "mongoose";

const flagSchema = new mongoose.Schema({
  username: { type: String, required: true },
  ip: String,
  failures: { type: Number, required: true },
  blockedUntil: { type: Date, required: true },
  createdAt: { type: Date, default: Date.now },
});

flagSchema.set("toJSON", {
  transform: (doc, ret) => {
    delete ret.__v;
    return ret;
  },
});

export const Flag = mongoose.model("Flag", flagSchema);
