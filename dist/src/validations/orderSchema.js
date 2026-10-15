"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createOrderSchema = void 0;
const zod_1 = require("zod");
exports.createOrderSchema = zod_1.z.object({
    items: zod_1.z
        .array(zod_1.z.object({
        menuItemId: zod_1.z.string().trim().min(1, "ID menu wajib diisi"),
        quantity: zod_1.z
            .number()
            .int("Jumlah pesanan harus berupa bilangan bulat")
            .positive("Jumlah pesanan harus lebih dari 0"),
        notes: zod_1.z
            .string()
            .trim()
            .max(500, "Catatan maksimal 500 karakter")
            .optional()
            .nullable(),
    }))
        .min(1, "Minimal satu menu harus dipilih")
        .max(100, "Maksimal 100 item menu dalam satu pesanan"),
    customerId: zod_1.z
        .string()
        .trim()
        .min(1, "ID pelanggan tidak valid")
        .optional()
        .nullable(),
    sessionToken: zod_1.z
        .string()
        .trim()
        .min(1, "Token sesi tidak valid")
        .optional()
        .nullable(),
    tableNumber: zod_1.z
        .number()
        .int("Nomor meja harus berupa bilangan bulat")
        .positive("Nomor meja harus lebih dari 0")
        .optional()
        .nullable(),
    orderType: zod_1.z.enum(["DINE_IN", "TAKEAWAY", "DELIVERY"]).default("DINE_IN"),
    note: zod_1.z
        .string()
        .trim()
        .max(1000, "Catatan pesanan maksimal 1000 karakter")
        .optional()
        .nullable(),
});
