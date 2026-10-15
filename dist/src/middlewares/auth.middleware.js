"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.authorizeRoles = exports.authenticateToken = void 0;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const authenticateToken = (req, res, next) => {
    const authHeader = req.headers.authorization;
    console.log("AUTH HEADER:", authHeader ? "ADA" : "TIDAK ADA");
    const token = authHeader?.split(" ")[1];
    if (!token) {
        res.status(401).json({
            message: "Akses ditolak, token tidak ditemukan",
        });
        return;
    }
    try {
        const secretKey = process.env.JWT_SECRET;
        console.log("JWT SECRET VERIFY:", secretKey ? "ADA" : "TIDAK ADA");
        if (!secretKey) {
            console.error("JWT_SECRET tidak ditemukan");
            res.status(500).json({
                message: "JWT_SECRET belum dikonfigurasi",
            });
            return;
        }
        console.log("TOKEN LENGTH:", token.length);
        const decoded = jsonwebtoken_1.default.verify(token, secretKey);
        console.log("JWT BERHASIL:", decoded);
        req.user = decoded;
        next();
    }
    catch (error) {
        console.error("JWT VERIFY ERROR:", error?.name);
        console.error("JWT VERIFY MESSAGE:", error?.message);
        res.status(403).json({
            message: "Token tidak valid atau sudah kadaluwarsa",
        });
    }
};
exports.authenticateToken = authenticateToken;
const authorizeRoles = (...roles) => {
    return (req, res, next) => {
        if (!req.user || !roles.includes(req.user.role)) {
            res.status(403).json({
                message: "Akses ditolak: Anda tidak memiliki izin",
            });
            return;
        }
        next();
    };
};
exports.authorizeRoles = authorizeRoles;
