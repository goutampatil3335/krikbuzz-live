// MongoDB collections.
import mongoose from "mongoose";

const { Schema, model } = mongoose;
const id = Schema.Types.ObjectId;

export const User = model("User", new Schema({
  email: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ["fan", "admin"], default: "fan" },
}, { timestamps: true }));

const ballSchema = new Schema({
  matchId: { type: String, required: true },
  seq: { type: Number, required: true },
  game: Number, // the demo loops; each loop is a new game
  innings: Number,
  over: Number, // 1-based
  data: Schema.Types.Mixed, // the full delivery, see engine.js
  commentary: { type: String, default: null },
  commentarySource: { type: String, default: null },
  at: { type: Date, default: Date.now },
}, { versionKey: false });
ballSchema.index({ matchId: 1, seq: 1 }, { unique: true }); // two balls can never share a seq
ballSchema.index({ matchId: 1, game: 1, innings: 1, over: 1 });
// The demo never stops (about 34,000 balls a day), so MongoDB deletes balls after 3 days.
ballSchema.index({ at: 1 }, { expireAfterSeconds: 3 * 24 * 3600 });
export const Ball = model("Ball", ballSchema);

const predictionSchema = new Schema({
  matchId: { type: String, required: true },
  user: { type: id, ref: "User", required: true },
  game: Number,
  innings: Number,
  over: Number,
  bucket: { type: String, enum: ["0-5", "6-10", "11+"], required: true },
  status: { type: String, enum: ["open", "scored", "void"], default: "open" },
  points: { type: Number, default: 0 },
  overRuns: { type: Number, default: null },
}, { timestamps: true });
// The database itself makes a second prediction impossible.
predictionSchema.index({ matchId: 1, user: 1, game: 1, innings: 1, over: 1 }, { unique: true });
predictionSchema.index({ matchId: 1, status: 1 });
export const Prediction = model("Prediction", predictionSchema);

const chatSchema = new Schema({
  matchId: { type: String, required: true, index: true },
  user: { type: id, ref: "User", required: true },
  name: String,
  text: { type: String, required: true, maxlength: 300 },
}, { timestamps: true });
export const ChatMessage = model("ChatMessage", chatSchema);

const summarySchema = new Schema({
  matchId: String, game: Number, innings: Number,
  summary: String, highlights: [String], source: String,
}, { versionKey: false });
summarySchema.index({ matchId: 1, game: -1, innings: -1 }, { unique: true });
export const Summary = model("Summary", summarySchema);

// AI-written commentary lines with {name} slots, kept so they survive restarts.
export const PhraseBank = model("PhraseBank", new Schema({ _id: String, lines: [String] }, { versionKey: false }));

export const isDuplicate = (error) => error?.code === 11000;

export async function connectDb(url) {
  await mongoose.connect(url, { serverSelectionTimeoutMS: 10000 });
  // Unique indexes must exist before the first request.
  await Promise.all([User, Ball, Prediction, ChatMessage, Summary].map((m) => m.init()));
}
export const closeDb = () => mongoose.disconnect();
