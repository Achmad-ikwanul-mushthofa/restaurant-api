"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.deleteStaff = exports.updateStaff = exports.getAllStaff = exports.login = exports.register = void 0;
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const client_1 = require("@prisma/client");
const prisma_1 = require("../utils/prisma");
const auth_schema_1 = require("../validations/auth.schema");
// ==========================================
// REGISTER
// ==========================================
const register = async (req, res) => {
    try {
        const validatedData = auth_schema_1.registerSchema.parse(req.body);
        const existingUser = await prisma_1.prisma.user.findUnique({
            where: {
                email: validatedData.email,
            },
        });
        if (existingUser) {
            res.status(400).json({
                message: "Email sudah terdaftar",
            });
            return;
        }
        const hashedPassword = await bcryptjs_1.default.hash(validatedData.password, 10);
        const newUser = await prisma_1.prisma.user.create({
            data: {
                name: validatedData.name,
                email: validatedData.email,
                passwordHash: hashedPassword,
                role: validatedData.role || client_1.Role.STAFF,
            },
            select: {
                id: true,
                name: true,
                email: true,
                role: true,
                phone: true,
                isActive: true,
                createdAt: true,
            },
        });
        res.status(201).json({
            message: "Registrasi berhasil",
            data: newUser,
        });
    }
    catch (error) {
        console.error("DETAILED REGISTER ERROR:", error);
        if (error.name === "ZodError") {
            res.status(400).json({
                message: "Validasi gagal",
                errors: error.errors,
            });
            return;
        }
        if (error instanceof client_1.Prisma.PrismaClientKnownRequestError) {
            if (error.code === "P2002") {
                res.status(400).json({
                    message: "Email sudah terdaftar",
                });
                return;
            }
        }
        res.status(500).json({
            message: "Internal Server Error",
            error: error.message,
        });
    }
};
exports.register = register;
// ==========================================
// LOGIN
// ==========================================
const login = async (req, res) => {
    try {
        const validatedData = auth_schema_1.loginSchema.parse(req.body);
        const user = await prisma_1.prisma.user.findFirst({
            where: {
                email: validatedData.email,
                isActive: true,
            },
        });
        if (!user) {
            res.status(400).json({
                message: "Email atau password salah",
            });
            return;
        }
        const isPasswordValid = await bcryptjs_1.default.compare(validatedData.password, user.passwordHash);
        if (!isPasswordValid) {
            res.status(400).json({
                message: "Email atau password salah",
            });
            return;
        }
        // ==========================================
        // JWT
        // ==========================================
        const secretKey = process.env.JWT_SECRET;
        if (!secretKey) {
            console.error("JWT_SECRET belum dikonfigurasi");
            res.status(500).json({
                message: "JWT_SECRET belum dikonfigurasi di server",
            });
            return;
        }
        const token = jsonwebtoken_1.default.sign({
            userId: user.id,
            role: user.role,
        }, secretKey, {
            expiresIn: "1d",
        });
        // ==========================================
        // RESPONSE
        // ==========================================
        res.status(200).json({
            message: "Login berhasil",
            token,
            user: {
                id: user.id,
                name: user.name,
                email: user.email,
                role: user.role,
                isActive: user.isActive,
            },
        });
    }
    catch (error) {
        console.error("DETAILED LOGIN ERROR:", error);
        if (error.name === "ZodError") {
            res.status(400).json({
                message: "Email/password tidak valid",
                errors: error.errors,
            });
            return;
        }
        res.status(500).json({
            message: "Internal Server Error",
            error: error.message,
        });
    }
};
exports.login = login;
// ==========================================
// GET ALL STAFF
// ==========================================
const getAllStaff = async (req, res) => {
    try {
        const staff = await prisma_1.prisma.user.findMany({
            select: {
                id: true,
                name: true,
                email: true,
                role: true,
                phone: true,
                isActive: true,
                createdAt: true,
                updatedAt: true,
            },
            orderBy: {
                createdAt: "desc",
            },
        });
        res.status(200).json({
            message: "Berhasil mengambil data staf",
            data: staff,
        });
    }
    catch (error) {
        console.error("DETAILED GET STAFF ERROR:", error);
        res.status(500).json({
            message: "Gagal mengambil data staff",
            error: error?.message || "Unknown server error",
        });
    }
};
exports.getAllStaff = getAllStaff;
// ==========================================
// UPDATE STAFF
// ==========================================
const updateStaff = async (req, res) => {
    try {
        const id = req.params.id;
        const { name, email, role, phone, isActive } = req.body;
        if (!id) {
            res.status(400).json({
                message: "ID staf wajib diisi",
            });
            return;
        }
        // ==========================================
        // CEK USER
        // ==========================================
        const existingUser = await prisma_1.prisma.user.findUnique({
            where: {
                id,
            },
        });
        if (!existingUser) {
            res.status(404).json({
                message: "Staf tidak ditemukan",
            });
            return;
        }
        // ==========================================
        // CEK EMAIL
        // ==========================================
        if (email !== undefined && email !== existingUser.email) {
            const emailExists = await prisma_1.prisma.user.findUnique({
                where: {
                    email,
                },
            });
            if (emailExists) {
                res.status(400).json({
                    message: "Email sudah digunakan oleh user lain",
                });
                return;
            }
        }
        // ==========================================
        // UPDATE USER
        // ==========================================
        const updatedUser = await prisma_1.prisma.user.update({
            where: {
                id,
            },
            data: {
                ...(name !== undefined && {
                    name,
                }),
                ...(email !== undefined && {
                    email,
                }),
                ...(role !== undefined && {
                    role,
                }),
                ...(phone !== undefined && {
                    phone,
                }),
                ...(isActive !== undefined && {
                    isActive,
                }),
            },
            select: {
                id: true,
                name: true,
                email: true,
                role: true,
                phone: true,
                isActive: true,
                createdAt: true,
                updatedAt: true,
            },
        });
        res.status(200).json({
            message: "Staf berhasil diperbarui",
            data: updatedUser,
        });
    }
    catch (error) {
        console.error("DETAILED UPDATE STAFF ERROR:", error);
        if (error instanceof client_1.Prisma.PrismaClientKnownRequestError) {
            if (error.code === "P2002") {
                res.status(400).json({
                    message: "Email sudah digunakan",
                });
                return;
            }
            if (error.code === "P2025") {
                res.status(404).json({
                    message: "Staf tidak ditemukan",
                });
                return;
            }
        }
        res.status(500).json({
            message: "Gagal memperbarui staf",
            error: error?.message || "Unknown server error",
        });
    }
};
exports.updateStaff = updateStaff;
// ==========================================
// DELETE STAFF
// ==========================================
const deleteStaff = async (req, res) => {
    try {
        const id = req.params.id;
        if (!id) {
            res.status(400).json({
                message: "ID staf wajib diisi",
            });
            return;
        }
        // ==========================================
        // CEK USER
        // ==========================================
        const existingUser = await prisma_1.prisma.user.findUnique({
            where: {
                id,
            },
        });
        if (!existingUser) {
            res.status(404).json({
                message: "Staf tidak ditemukan",
            });
            return;
        }
        // ==========================================
        // DELETE USER
        // ==========================================
        await prisma_1.prisma.user.delete({
            where: {
                id,
            },
        });
        res.status(200).json({
            message: "Staf berhasil dihapus",
        });
    }
    catch (error) {
        console.error("DETAILED DELETE STAFF ERROR:", error);
        if (error instanceof client_1.Prisma.PrismaClientKnownRequestError) {
            if (error.code === "P2025") {
                res.status(404).json({
                    message: "Staf tidak ditemukan",
                });
                return;
            }
        }
        res.status(500).json({
            message: "Gagal menghapus staf",
            error: error?.message || "Unknown server error",
        });
    }
};
exports.deleteStaff = deleteStaff;
