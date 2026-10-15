import { getIO } from "./socket";

export const emitPaymentCreated = (payment: unknown): void => {
  const io = getIO();

  io.emit("payment:created", payment);
};

export const emitPaymentUpdated = (payment: unknown): void => {
  const io = getIO();

  io.emit("payment:updated", payment);
};
