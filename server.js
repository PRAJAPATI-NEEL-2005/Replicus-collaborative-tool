require("dotenv").config();
const http = require("http");
const connectToMongo = require("./config/db");
const app = require("./app");
const startSockets = require("./sockets");
const liveDocs = require("./services/liveDocs");

const port = process.env.PORT || 5000;
const server = http.createServer(app);
const io = startSockets(server, process.env.REACT_APP_FRONTEND_URL);

connectToMongo();

server.listen(port, () => {
  console.log(`Server running on port ${port}`);
});

// Render sends SIGTERM before it restarts or replaces the server. Save everyone's work first.
let stopping = false;
const stop = async () => {
  if (stopping) return;
  stopping = true;
  setTimeout(() => process.exit(1), 20 * 1000).unref();
  await liveDocs.flushAll();
  io.disconnectSockets(true);
  await liveDocs.flushAll();
  process.exit(0);
};
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
