import { Router } from "express";

import {
  getTables,
  createTable,
  updateTableStatus,
  deleteTable,
  validateTable,
} from "../controllers/table.controller";

import { authenticateToken } from "../middlewares/auth.middleware";

const router = Router();

// ==========================================
// PUBLIC
// ==========================================

// Customer menggunakan endpoint ini
// setelah scan QR meja.
router.get("/:tableToken", validateTable);

// ==========================================
// ADMIN / STAFF
// ==========================================

// Ambil semua meja
router.get("/", authenticateToken, getTables);

// Tambah meja
router.post("/", authenticateToken, createTable);

// Ubah status aktif / nonaktif meja
router.patch("/:id/status", authenticateToken, updateTableStatus);

// Hapus meja
router.delete("/:id", authenticateToken, deleteTable);

export default router;
