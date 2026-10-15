"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.updateOrderStatusWithHistorySchema = void 0;
const zod_1 = require("zod");
const client_1 = require("@prisma/client");
exports.updateOrderStatusWithHistorySchema = zod_1.z.object({
    status: zod_1.z.nativeEnum(client_1.OrderStatus),
    note: zod_1.z.string().optional(),
});
