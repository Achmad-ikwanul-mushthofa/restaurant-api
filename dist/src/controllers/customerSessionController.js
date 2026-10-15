"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.completeCustomerSession = exports.getCustomerSession = exports.createCustomerSession = void 0;
const crypto_1 = __importDefault(require("crypto"));
const prisma_1 = require("../utils/prisma");
const customerSessionSchema_1 = require("../validations/customerSessionSchema");
const socket_1 = require("../socket/socket");
const SESSION_DURATION_HOURS = 4;
const getActiveSession = async (tableId) => {
    const session = await prisma_1.prisma.customerSession.findFirst({
        where: {
            tableId,
            status: "ACTIVE",
            OR: [
                {
                    expiresAt: null,
                },
                {
                    expiresAt: {
                        gt: new Date(),
                    },
                },
            ],
        },
        include: {
            table: true,
        },
        orderBy: {
            createdAt: "desc",
        },
    });
    return session;
};
// CREATE CUSTOMER SESSION
const createCustomerSession = async (req, res) => {
    try {
        const validatedData = customerSessionSchema_1.createCustomerSessionSchema.parse(req.body);
        const table = await prisma_1.prisma.restaurantTable.findUnique({
            where: {
                tableToken: validatedData.tableToken,
            },
        });
        if (!table) {
            res.status(404).json({
                success: false,
                message: "QR meja tidak valid",
            });
            return;
        }
        if (table.status !== "ACTIVE") {
            res.status(400).json({
                success: false,
                message: "Meja sedang tidak aktif",
            });
            return;
        }
        const existingSession = await getActiveSession(table.id);
        if (existingSession) {
            res.status(200).json({
                success: true,
                message: "Meja sedang digunakan",
                data: {
                    sessionId: existingSession.id,
                    sessionToken: existingSession.sessionToken,
                    status: existingSession.status,
                    expiresAt: existingSession.expiresAt,
                    table: {
                        id: existingSession.table.id,
                        tableNumber: existingSession.table.tableNumber,
                    },
                },
            });
            return;
        }
        const sessionToken = crypto_1.default.randomBytes(32).toString("hex");
        const expiresAt = new Date(Date.now() + SESSION_DURATION_HOURS * 60 * 60 * 1000);
        const session = await prisma_1.prisma.customerSession.create({
            data: {
                tableId: table.id,
                sessionToken,
                status: "ACTIVE",
                expiresAt,
            },
            include: {
                table: true,
            },
        });
        try {
            const io = (0, socket_1.getIO)();
            io.emit("table:occupied", {
                tableId: session.table.id,
                tableNumber: session.table.tableNumber,
                sessionId: session.id,
                status: "OCCUPIED",
                expiresAt: session.expiresAt,
            });
        }
        catch (socketError) {
            console.error("SOCKET TABLE OCCUPIED ERROR:", socketError);
        }
        res.status(201).json({
            success: true,
            message: "Customer session berhasil dibuat",
            data: {
                sessionId: session.id,
                sessionToken: session.sessionToken,
                status: session.status,
                expiresAt: session.expiresAt,
                table: {
                    id: session.table.id,
                    tableNumber: session.table.tableNumber,
                },
            },
        });
    }
    catch (error) {
        console.error("CREATE CUSTOMER SESSION ERROR:", error);
        if (error.name === "ZodError") {
            res.status(400).json({
                success: false,
                message: "Validasi gagal",
                errors: error.errors,
            });
            return;
        }
        res.status(500).json({
            success: false,
            message: "Gagal membuat customer session",
            error: error.message,
        });
    }
};
exports.createCustomerSession = createCustomerSession;
// GET CUSTOMER SESSION
const getCustomerSession = async (req, res) => {
    try {
        const sessionToken = req.params.sessionToken;
        if (!sessionToken) {
            res.status(400).json({
                success: false,
                message: "Session token wajib diisi",
            });
            return;
        }
        const session = await prisma_1.prisma.customerSession.findUnique({
            where: {
                sessionToken,
            },
            include: {
                table: true,
            },
        });
        if (!session) {
            res.status(404).json({
                success: false,
                message: "Customer session tidak ditemukan",
            });
            return;
        }
        if (session.status !== "ACTIVE") {
            res.status(400).json({
                success: false,
                message: "Customer session sudah tidak aktif",
            });
            return;
        }
        if (session.expiresAt && session.expiresAt.getTime() <= Date.now()) {
            const expiredSession = await prisma_1.prisma.customerSession.update({
                where: {
                    id: session.id,
                },
                data: {
                    status: "EXPIRED",
                },
                include: {
                    table: true,
                },
            });
            try {
                const io = (0, socket_1.getIO)();
                io.emit("table:available", {
                    tableId: expiredSession.table.id,
                    tableNumber: expiredSession.table.tableNumber,
                    status: "AVAILABLE",
                });
            }
            catch (socketError) {
                console.error("SOCKET TABLE AVAILABLE ERROR:", socketError);
            }
            res.status(400).json({
                success: false,
                message: "Customer session sudah kedaluwarsa",
            });
            return;
        }
        res.status(200).json({
            success: true,
            message: "Customer session aktif",
            data: {
                sessionId: session.id,
                sessionToken: session.sessionToken,
                status: session.status,
                expiresAt: session.expiresAt,
                table: {
                    id: session.table.id,
                    tableNumber: session.table.tableNumber,
                },
            },
        });
    }
    catch (error) {
        console.error("GET CUSTOMER SESSION ERROR:", error);
        res.status(500).json({
            success: false,
            message: "Gagal mengambil customer session",
            error: error.message,
        });
    }
};
exports.getCustomerSession = getCustomerSession;
// COMPLETE CUSTOMER SESSION
const completeCustomerSession = async (req, res) => {
    try {
        const sessionToken = req.params.sessionToken;
        if (!sessionToken) {
            res.status(400).json({
                success: false,
                message: "Session token wajib diisi",
            });
            return;
        }
        const session = await prisma_1.prisma.customerSession.findUnique({
            where: {
                sessionToken,
            },
            include: {
                table: true,
            },
        });
        if (!session) {
            res.status(404).json({
                success: false,
                message: "Customer session tidak ditemukan",
            });
            return;
        }
        if (session.status !== "ACTIVE") {
            res.status(400).json({
                success: false,
                message: "Customer session sudah tidak aktif",
            });
            return;
        }
        const updatedSession = await prisma_1.prisma.customerSession.update({
            where: {
                id: session.id,
            },
            data: {
                status: "COMPLETED",
            },
            include: {
                table: true,
            },
        });
        try {
            const io = (0, socket_1.getIO)();
            io.emit("table:available", {
                tableId: updatedSession.table.id,
                tableNumber: updatedSession.table.tableNumber,
                status: "AVAILABLE",
            });
        }
        catch (socketError) {
            console.error("SOCKET TABLE AVAILABLE ERROR:", socketError);
        }
        res.status(200).json({
            success: true,
            message: "Customer session berhasil diselesaikan",
            data: {
                sessionId: updatedSession.id,
                sessionToken: updatedSession.sessionToken,
                status: updatedSession.status,
                table: {
                    id: updatedSession.table.id,
                    tableNumber: updatedSession.table.tableNumber,
                },
            },
        });
    }
    catch (error) {
        console.error("COMPLETE CUSTOMER SESSION ERROR:", error);
        res.status(500).json({
            success: false,
            message: "Gagal menyelesaikan customer session",
            error: error.message,
        });
    }
};
exports.completeCustomerSession = completeCustomerSession;
