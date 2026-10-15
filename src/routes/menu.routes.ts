import { Router } from "express";

import {
  getMenus,
  getPopularMenus,
  getPOSMenus,
  createMenu,
  updateMenu,
  deleteMenu,
} from "../controllers/menu.controller";

import { authenticateToken } from "../middlewares/auth.middleware";

const router = Router();

// PUBLIC
router.get("/", getMenus);

router.get("/popular", getPopularMenus);

router.get("/pos", getPOSMenus);

// ADMIN / STAFF
router.post(
  "/",
  authenticateToken,
  createMenu,
);

router.put(
  "/:id",
  authenticateToken,
  updateMenu,
);

router.delete(
  "/:id",
  authenticateToken,
  deleteMenu,
);

export default router;