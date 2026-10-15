"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getIO = exports.initSocket = void 0;
const socket_io_1 = require("socket.io");
let io;
const initSocket = (server) => {
    io = new socket_io_1.Server(server, {
        cors: {
            origin: ["http://localhost:5173", "http://localhost:5174"],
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
exports.initSocket = initSocket;
const getIO = () => {
    if (!io) {
        throw new Error("Socket.IO belum diinisialisasi");
    }
    return io;
};
exports.getIO = getIO;
