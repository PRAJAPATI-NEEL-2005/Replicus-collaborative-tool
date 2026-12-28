const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");
const mongoose = require("mongoose");
const { HttpError } = require("./services/errors");

const app = express();

app.set("trust proxy", 1); // Render passes the real address on, which the rate limit needs
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
app.use(cors({
  origin: process.env.REACT_APP_FRONTEND_URL,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
  allowedHeaders: ["Content-Type", "auth-token"],
  credentials: true,
}));
app.use(express.json({ limit: "1mb" }));

app.get("/health", (req, res) => {
  const ready = mongoose.connection.readyState === 1;
  res.status(ready ? 200 : 503).json({ ok: ready });
});

// Slows down guessing passwords and filling inboxes with codes. The limit per account does most of the work.
// The one per address is loose, as many people can share an address.
const authLimit = (limit, options) => rateLimit({
  windowMs: 15 * 60 * 1000, limit, standardHeaders: true, legacyHeaders: false,
  message: { error: "Too many attempts. Wait 15 minutes and try again." }, ...options,
});
const emailOf = (req) => (typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "");
const authLimits = [
  authLimit(500),
  authLimit(Number(process.env.AUTH_LIMIT) || 30, { keyGenerator: (req) => `email:${emailOf(req)}`, skip: (req) => !emailOf(req) }),
];

app.use("/api/auth", authLimits, require("./routes/auth"));
app.use("/api/analytics", require("./routes/analytics"));
app.use("/api/rooms", require("./routes/rooms"));
app.use("/api/ai", require("./routes/ai"));

app.use((req, res) => res.status(404).json({ error: "Not found" }));

// eslint-disable-next-line no-unused-vars
app.use((error, req, res, next) => {
  if (error instanceof HttpError) return res.status(error.status).json({ error: error.message });
  if (error.type === "entity.too.large") return res.status(413).json({ error: "That's too large." });
  if (error.status >= 400 && error.status < 500) return res.status(error.status).json({ error: "Invalid request" });
  console.error(`${req.method} ${req.baseUrl}${req.route?.path || ""} failed:`, error.message);
  res.status(500).json({ error: "Something went wrong. Try again." });
});

module.exports = app;
