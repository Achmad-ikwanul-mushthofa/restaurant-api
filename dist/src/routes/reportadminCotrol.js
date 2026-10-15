"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const reportsadminController_1 = require("../controllers/reportsadminController");
const router = (0, express_1.Router)();
router.get("/", reportsadminController_1.getReports);
exports.default = router;
