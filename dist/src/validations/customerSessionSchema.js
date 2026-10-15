"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createCustomerSessionSchema = void 0;
const zod_1 = require("zod");
exports.createCustomerSessionSchema = zod_1.z.object({
    tableToken: zod_1.z.string().trim().min(1, "Table token wajib diisi"),
});
