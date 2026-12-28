const express = require("express");
const RoomLog = require("./models/RoomLog");
const Chat = require("./models/Chat");
const CodeRunLog = require("./models/CodeRunLog");
require("dotenv").config();
const http = require("http");
const { Server } = require("socket.io");
const Actions = require("./src/Actions");
const mongoose = require("mongoose");
const connectToMongo = require("./config/db");
const User = require("./models/User");
const fetchUser = require("./middleware/fetchUser");
const runLimit = require("./middleware/runLimit");
connectToMongo();


const port = process.env.PORT || 5000;
const app = express();
const server = http.createServer(app);
const io = new Server(server,{
  cors: {
    origin: process.env.REACT_APP_FRONTEND_URL, 
    methods: ["GET", "POST"],
    allowedHeaders: ["Content-Type", "auth-token"]
  }
});

const userSocketMap = {};
const cors = require("cors");
const axios = require("axios");
app.use(express.json());

app.use(cors({
  origin: process.env.REACT_APP_FRONTEND_URL,
  methods: ["GET", "POST", "PUT", "DELETE"],
  allowedHeaders: ["Content-Type", "auth-token"],
  credentials: true
}));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/analytics', require('./routes/analytics'));

//run code api
app.post("/run", fetchUser, runLimit, async (req, res) => {
  const { code, language, input ,roomId, username } = req.body || {};

  try {
    // Map your frontend language to JDoodle format
    const languageMap = {
      javascript: { language: "nodejs", versionIndex: "4" },
      typescript: { language: "nodejs", versionIndex: "4" },
      python: { language: "python3", versionIndex: "3" },
      java: { language: "java", versionIndex: "4" },
      cpp: { language: "cpp17", versionIndex: "0" },
      c: { language: "c", versionIndex: "5" },
      php: { language: "php", versionIndex: "4" },
      html: null,
  css: null,
  json: null,
  xml: null,
  sql: null,
    };

    const selected = languageMap[language];

    if (!selected) {
 return res.status(400).json({ 
    error: `${language.toUpperCase()} cannot be executed.`
  });    }

      if (roomId && username) {
      // Who ran the code comes from the login token, not from the request body
      const user = await User.findById(req.user.id).select("email");

      await CodeRunLog.create({
        roomId,
        userId: req.user.id,
        username,
        email: user?.email,
        language
      });
    }




    const response = await axios.post(
      "https://api.jdoodle.com/v1/execute",
      {
        clientId: process.env.JDOODLE_CLIENT_ID,
        clientSecret: process.env.JDOODLE_CLIENT_SECRET,
        script: code,
        stdin: input || "",
        language: selected.language,
        versionIndex: selected.versionIndex,
      }
    );

    res.json(response.data);

  } catch (error) {
    console.log("🔥 JDoodle ERROR 🔥");
    console.log(error.response?.data || error.message);

    res.status(500).json({
      error: error.response?.data || "Execution failed",
    });
  }
});



function getAllConnectedClients(roomId) {
  return Array.from(io.sockets.adapter.rooms.get(roomId) || []).map(
    (socketId) => ({
      socketId,
      username: userSocketMap[socketId],
    })
  );
}
const isText = (value) => typeof value === "string" && value.trim() !== "";

// An invalid userId is dropped so that the log entry can still be saved
const toUserId = (id) => (mongoose.isObjectIdOrHexString(id) ? id : undefined);

    // socket connection happend here
io.on("connection", (socket) => {
  console.log("socket connected:", socket.id);

  // An error thrown inside a socket handler would stop the whole server,
  // so register every handler through this instead of socket.on
  const on = (event, handler) => {
    socket.on(event, async (payload) => {
      try {
        await handler(payload ?? {});
      } catch (error) {
        console.error(`Socket event "${event}" failed:`, error.message);
      }
    });
  };

  //event emitted when user join the room
  on(Actions.JOIN,async ({ roomId, username ,userId, email}) => {
    if (!isText(roomId) || !isText(username)) return;

    userSocketMap[socket.id] = username;
    socket.join(roomId);

    const clients = getAllConnectedClients(roomId);

    clients.forEach(({ socketId }) => {
      io.to(socketId).emit(Actions.JOINED, {
        clients,
        username,
        socketId: socket.id,
      });
    });

    // Logged last so that a slow or failing database can't stop people joining
    await RoomLog.create({
      roomId,
      userId: toUserId(userId),
      username,
      email
    });
  });

    // Check username availability
      on(Actions.CHECK_USERNAME, async ({ roomId, username }) => {
    const clients = getAllConnectedClients(roomId);
    const isUsernameTaken = clients.some(client => client.username === username);

    if (isUsernameTaken) {
      socket.emit("username-error", "Username already taken in this room");
    } else {
      socket.emit("username-ok");
    }
  });




  // that event emmited when user changes the code and other user receive the code here
  on(Actions.CODE_CHANGE, ({ roomId, code }) => {
    socket.in(roomId).emit(Actions.CODE_CHANGE, { 
      code,
      username: userSocketMap[socket.id], // ⭐ Include username in the broadcast


     });
  });

  //event emmited when user join the room and the code is sent to them here
  on(Actions.SYNC_CODE, ({ socketId, code }) => {
    io.to(socketId).emit(Actions.SYNC_CODE, { code });
  });

    // LANGUAGE CHANGE BROADCAST
  on(Actions.LANGUAGE_CHANGE, ({ roomId, language }) => {
    socket.in(roomId).emit(Actions.LANGUAGE_CHANGE, { 
      language ,
      username: userSocketMap[socket.id], 

    });
  });

  //  LANGUAGE SYNC FOR NEW USER
  on(Actions.SYNC_LANGUAGE, ({ socketId, language }) => {
    io.to(socketId).emit(Actions.SYNC_LANGUAGE, { language });
  });

  // Handle chat messages
  on(Actions.SEND_MESSAGE, async ({ roomId, message, username, userId, email }) => {
  if (!isText(roomId) || !isText(message)) return;

  io.in(roomId).emit(Actions.RECEIVE_MESSAGE, {
    message,
    username:userSocketMap[socket.id],
    time: new Date().toLocaleTimeString(),
  });

   await Chat.create({
    roomId,
    userId: toUserId(userId),
    username,
    email,
    message
  });
});

// 🔹 INPUT change
on(Actions.INPUT_CHANGE, ({ roomId, input }) => {
  socket.in(roomId).emit(Actions.INPUT_CHANGE, { input,
    username: userSocketMap[socket.id],
   });
});

// 🔹 OUTPUT change
on(Actions.OUTPUT_UPDATE, ({ roomId, output }) => {
  socket.in(roomId).emit(Actions.OUTPUT_UPDATE, { output });
});

// 🔹 RUN STATE change
on(Actions.RUN_STATE_CHANGE, ({ roomId, isRunning }) => {
  socket.in(roomId).emit(Actions.RUN_STATE_CHANGE, { isRunning
    ,username: userSocketMap[socket.id], 
  });
});

// 🔹 INPUT SYNC for new user
on(Actions.INPUT_SYNC, ({ socketId, input }) => {
  io.to(socketId).emit(Actions.INPUT_SYNC, { input });
});

// 🔹 CURSOR POSITION
on(Actions.CURSOR_POSITION, ({ roomId, cursor }) => {
  socket.in(roomId).emit(Actions.CURSOR_POSITION, {
    cursor,
    username: userSocketMap[socket.id],
    socketId: socket.id,
  });
});




  socket.on("disconnecting", () => {
    const rooms = [...socket.rooms];

    rooms.forEach((roomId) => {
      socket.to(roomId).emit(Actions.DISCONNECTED, {
        socketId: socket.id,
        username: userSocketMap[socket.id],
      });
    });

    delete userSocketMap[socket.id];
  });
});

server.listen(port, () => {
  console.log(`Server running on port ${port}`);
});