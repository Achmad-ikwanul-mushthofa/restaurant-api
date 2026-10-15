"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createPaymentSchema = void 0;
const zod_1 = require("zod");
exports.createPaymentSchema = zod_1.z.object({
    orderId: zod_1.z.string().trim().min(1, "ID order wajib diisi"),
    amount: zod_1.z
        .number({
        error: "Nominal pembayaran harus berupa angka",
    })
        .finite("Nominal pembayaran harus berupa angka yang valid")
        .positive("Nominal pembayaran harus lebih dari 0"),
    method: zod_1.z.enum(["CASH", "QRIS", "TRANSFER", "MIDTRANS"], {
        error: "Metode pembayaran tidak valid",
    }),
});
