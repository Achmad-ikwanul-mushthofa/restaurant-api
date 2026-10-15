"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const table_controller_1 = require("../controllers/table.controller");
const auth_middleware_1 = require("../middlewares/auth.middleware");
const router = (0, express_1.Router)();
// ==========================================
// PUBLIC
// ==========================================
// Customer menggunakan endpoint ini
// setelah scan QR meja.
router.get("/:tableToken", table_controller_1.validateTable);
// ==========================================
// ADMIN / STAFF
// ==========================================
// Ambil semua meja
router.get("/", auth_middleware_1.authenticateToken, table_controller_1.getTables);
// Tambah meja
router.post("/", auth_middleware_1.authenticateToken, table_controller_1.createTable);
// Ubah status aktif / nonaktif meja
router.patch("/:id/status", auth_middleware_1.authenticateToken, table_controller_1.updateTableStatus);
// Hapus meja
router.delete("/:id", auth_middleware_1.authenticateToken, table_controller_1.deleteTable);
exports.default = router;
