"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.emitPaymentUpdated = exports.emitPaymentCreated = void 0;
const socket_1 = require("./socket");
const emitPaymentCreated = (payment) => {
    const io = (0, socket_1.getIO)();
    io.emit("payment:created", payment);
};
exports.emitPaymentCreated = emitPaymentCreated;
const emitPaymentUpdated = (payment) => {
    const io = (0, socket_1.getIO)();
    io.emit("payment:updated", payment);
};
exports.emitPaymentUpdated = emitPaymentUpdated;
