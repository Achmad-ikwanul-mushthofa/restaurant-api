"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const orderController_1 = require("../controllers/orderController");
const auth_middleware_1 = require("../middlewares/auth.middleware");
const router = (0, express_1.Router)();
// CUSTOMER QR
router.post("/customer", orderController_1.createOrder);
// ADMIN / STAFF
router.use(auth_middleware_1.authenticateToken);
router.post("/", orderController_1.createOrder);
router.get("/", orderController_1.getAllOrders);
router.patch("/:id/status", orderController_1.updateOrderStatus);
router.get("/:id/history", orderController_1.getOrderStatusHistory);
exports.default = router;
