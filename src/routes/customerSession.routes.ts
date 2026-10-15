import { Router } from "express";

import {
  createCustomerSession,
  getCustomerSession,
  completeCustomerSession,
  adminCompleteCustomerSession,
} from "../controllers/customerSessionController";

// Sesuaikan import ini dengan lokasi middleware autentikasi
// yang sudah digunakan pada orderRoutes.ts di project lu.
import { authenticateToken } from "../middlewares/auth.middleware";

const router = Router();

// ==========================================
// CUSTOMER: MEMULAI SESI DENGAN SCAN QR
// POST /api/customer-sessions/start
// ==========================================
router.post("/start", createCustomerSession);

// ==========================================
// ADMIN: MENGAKHIRI SESI MEJA
// PATCH /api/customer-sessions/admin/:sessionId/complete
// ==========================================
router.patch(
  "/admin/:sessionId/complete",
  authenticateToken,
  adminCompleteCustomerSession,
);

// ==========================================
// CUSTOMER: MEMBUKA KEMBALI SESI
// GET /api/customer-sessions/:sessionToken
// ==========================================
router.get("/:sessionToken", getCustomerSession);

// ==========================================
// CUSTOMER: MENYELESAIKAN SESI
// POST /api/customer-sessions/:sessionToken/complete
// ==========================================
router.post("/:sessionToken/complete", completeCustomerSession);

export default router;
