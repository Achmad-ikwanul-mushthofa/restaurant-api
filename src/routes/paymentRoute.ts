import { Router } from "express";

import {
  createPayment,
  createSnapPayment,
  checkSnapPaymentStatus,
} from "../controllers/paymentController";

import { handleMidtransNotification } from "../controllers/midtransWebhookController";
import { authenticateToken } from "../middlewares/auth.middleware";

const router = Router();

// ======================================================
// CUSTOMER — MIDTRANS SNAP
// ======================================================

// Membuat transaksi pembayaran Midtrans.
router.post("/snap", createSnapPayment);

// Memeriksa status pembayaran langsung dari Midtrans.
// Customer wajib mengirim header x-session-token.
router.get("/snap/status/:orderId", checkSnapPaymentStatus);

// ======================================================
// MIDTRANS — PAYMENT NOTIFICATION
// ======================================================

// Webhook untuk menerima notifikasi pembayaran dari Midtrans.
// Tidak menggunakan JWT admin/staff.
router.post("/midtrans/notification", handleMidtransNotification);

// ======================================================
// ADMIN / STAFF — PEMBAYARAN MANUAL
// ======================================================

router.post("/", authenticateToken, createPayment);

export default router;
