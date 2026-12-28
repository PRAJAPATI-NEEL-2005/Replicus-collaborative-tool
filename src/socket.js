import { io } from "socket.io-client";

export const connectSocket = (token) =>
  io(process.env.REACT_APP_BACKEND_URL || "http://localhost:5000", {
    auth: { token },
    forceNew: true,
    transports: ["websocket"],
    timeout: 10000,
    reconnectionDelayMax: 5000,
  });
