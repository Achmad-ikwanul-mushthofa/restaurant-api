import { getIO } from "./socket";

export const emitOrderCreated = (order: unknown): void => {
  const io = getIO();

  io.emit("order:created", order);
};

export const emitOrderUpdated = (order: unknown): void => {
  const io = getIO();

  io.emit("order:updated", order);
};

export const emitOrderStatusChanged = (order: unknown): void => {
  const io = getIO();

  io.emit("order:status", order);
};
