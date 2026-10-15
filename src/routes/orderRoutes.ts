import { Router } from "express";

import {
  createOrder,
  getAllOrders,
  getOrderStatusHistory,
  updateOrderStatus,
} from "../controllers/orderController";

import {
  getCustomerOrderTracking,
  getCustomerSessionOrders,
} from "../controllers/trackingController";

import { authenticateToken } from "../middlewares/auth.middleware";

const router = Router();

// ======================================================
// CUSTOMER — QR ORDER
// ======================================================

// Membuat pesanan dari halaman customer.
router.post("/customer", createOrder);

// ======================================================
// CUSTOMER — TRACKING & RIWAYAT
// Tidak menggunakan JWT admin/staff.
// Menggunakan header x-session-token.
// ======================================================

// Mengambil semua pesanan milik sesi customer.
// Dipakai halaman Pesanan dan Riwayat.
router.get("/customer-session/orders", getCustomerSessionOrders);

// Mengambil detail satu pesanan untuk tracking dan invoice.
router.get("/customer/:orderId", getCustomerOrderTracking);

// ======================================================
// ADMIN / STAFF
// Semua route di bawah wajib menggunakan JWT.
// ======================================================

router.use(authenticateToken);

// Membuat pesanan dari web admin/staff.
router.post("/", createOrder);

// Mengambil seluruh pesanan untuk admin/staff.
router.get("/", getAllOrders);

// Mengubah status operasional pesanan.
router.patch("/:id/status", updateOrderStatus);

// Mengambil riwayat perubahan status satu pesanan.
router.get("/:id/history", getOrderStatusHistory);

export default router;
