import { Router } from "express";
import { register, login, getAllStaff, updateStaff, deleteStaff  } from "../controllers/auth.controller";
import { authenticateToken, authorizeRoles } from "../middlewares/auth.middleware";

const router = Router();

router.post("/login", login);

// Kelola akun hanya untuk admin yang sudah login.
const adminOnly = [authenticateToken, authorizeRoles("ADMIN")];

router.post("/register", ...adminOnly, register);
router.get("/staff", ...adminOnly, getAllStaff);
router.put("/staff/:id", ...adminOnly, updateStaff);
router.delete("/staff/:id", ...adminOnly, deleteStaff);

export default router;
