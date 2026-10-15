"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const menu_controller_1 = require("../controllers/menu.controller");
const auth_middleware_1 = require("../middlewares/auth.middleware");
const router = (0, express_1.Router)();
// PUBLIC
router.get("/", menu_controller_1.getMenus);
router.get("/popular", menu_controller_1.getPopularMenus);
router.get("/pos", menu_controller_1.getPOSMenus);
// ADMIN / STAFF
router.post("/", auth_middleware_1.authenticateToken, menu_controller_1.createMenu);
router.put("/:id", auth_middleware_1.authenticateToken, menu_controller_1.updateMenu);
router.delete("/:id", auth_middleware_1.authenticateToken, menu_controller_1.deleteMenu);
exports.default = router;
