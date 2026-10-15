"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createMembershipSchema = exports.createCustomerSchema = void 0;
const zod_1 = require("zod");
exports.createCustomerSchema = zod_1.z.object({
    name: zod_1.z.string().min(2, "Nama minimal 2 karakter"),
    phone: zod_1.z.string().min(8, "Nomor telepon minimal 8 karakter"),
    email: zod_1.z.string().email("Format email tidak valid").optional(),
    address: zod_1.z.string().optional(),
});
exports.createMembershipSchema = zod_1.z.object({
    customerId: zod_1.z.string().min(1, "ID Customer wajib diisi"),
    discountPercent: zod_1.z.number().min(0).max(100).default(10),
});
