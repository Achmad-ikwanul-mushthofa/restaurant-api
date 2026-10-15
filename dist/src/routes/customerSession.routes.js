"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const customerSessionController_1 = require("../controllers/customerSessionController");
const router = (0, express_1.Router)();
// Customer scan QR meja
router.post("/start", customerSessionController_1.createCustomerSession);
// Customer membuka kembali session
router.get("/:sessionToken", customerSessionController_1.getCustomerSession);
// Menyelesaikan session
router.post("/:sessionToken/complete", customerSessionController_1.completeCustomerSession);
exports.default = router;
