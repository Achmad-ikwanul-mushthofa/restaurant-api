import { Server as HttpServer } from "http";
import { Server } from "socket.io";

import { allowedOrigins } from "../utils/allowedOrigins";

let io: Server;

export const initSocket = (server: HttpServer): Server => {
  io = new Server(server, {
    cors: {
      // Sama dengan CORS Express, diatur lewat CORS_ORIGINS.
      origin: allowedOrigins,
      methods: ["GET", "POST", "PUT", "DELETE", "PATCH"],
      credentials: true,
    },
  });

  io.on("connection", (socket) => {
    console.log(`Socket terhubung: ${socket.id}`);

    socket.on("disconnect", () => {
      console.log(`Socket terputus: ${socket.id}`);
    });
  });

  console.log("Socket.IO berhasil diaktifkan");

  return io;
};

export const getIO = (): Server => {
  if (!io) {
    throw new Error("Socket.IO belum diinisialisasi");
  }

  return io;
};
