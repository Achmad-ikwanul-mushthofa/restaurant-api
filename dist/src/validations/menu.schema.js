"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.updateMenuItemSchema = exports.createMenuItemSchema = void 0;
const zod_1 = require("zod");
exports.createMenuItemSchema = zod_1.z.object({
    name: zod_1.z.string().min(2, 'Nama menu minimal 2 karakter'),
    category: zod_1.z.string().min(2, 'Kategori wajib diisi (misal: Makanan, Minuman)'),
    price: zod_1.z.number().positive('Harga harus angka positif'),
    description: zod_1.z.string().optional(),
    isAvailable: zod_1.z.boolean().optional().default(true),
});
exports.updateMenuItemSchema = exports.createMenuItemSchema.partial();
