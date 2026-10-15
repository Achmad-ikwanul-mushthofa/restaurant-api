"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.emitOrderStatusChanged = exports.emitOrderUpdated = exports.emitOrderCreated = void 0;
const socket_1 = require("./socket");
const emitOrderCreated = (order) => {
    const io = (0, socket_1.getIO)();
    io.emit("order:created", order);
};
exports.emitOrderCreated = emitOrderCreated;
const emitOrderUpdated = (order) => {
    const io = (0, socket_1.getIO)();
    io.emit("order:updated", order);
};
exports.emitOrderUpdated = emitOrderUpdated;
const emitOrderStatusChanged = (order) => {
    const io = (0, socket_1.getIO)();
    io.emit("order:status", order);
};
exports.emitOrderStatusChanged = emitOrderStatusChanged;
