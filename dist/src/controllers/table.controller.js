"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.validateTable = exports.deleteTable = exports.updateTableStatus = exports.createTable = exports.getTables = void 0;
const crypto_1 = __importDefault(require("crypto"));
const prisma_1 = require("../utils/prisma");
const socket_1 = require("../socket/socket");
// ==========================================
// GET SEMUA MEJA
// ==========================================
const getTables = async (req, res) => {
    try {
        const now = new Date();
        // Tandai session yang sudah expired
        await prisma_1.prisma.customerSession.updateMany({
            where: {
                status: "ACTIVE",
                expiresAt: {
                    not: null,
                    lte: now,
                },
            },
            data: {
                status: "EXPIRED",
            },
        });
        const tables = await prisma_1.prisma.restaurantTable.findMany({
            orderBy: {
                tableNumber: "asc",
            },
            include: {
                sessions: {
                    where: {
                        status: "ACTIVE",
                        OR: [
                            {
                                expiresAt: null,
                            },
                            {
                                expiresAt: {
                                    gt: now,
                                },
                            },
                        ],
                    },
                    orderBy: {
                        createdAt: "desc",
                    },
                    take: 1,
                    select: {
                        id: true,
                        sessionToken: true,
                        status: true,
                        expiresAt: true,
                        createdAt: true,
                    },
                },
            },
        });
        const formattedTables = tables.map((table) => {
            const activeSession = table.sessions[0] ?? null;
            const isOccupied = table.status === "ACTIVE" && activeSession !== null;
            return {
                id: table.id,
                tableNumber: table.tableNumber,
                tableToken: table.tableToken,
                // Status meja dari admin
                status: table.status,
                // Status penggunaan meja
                isOccupied,
                occupancyStatus: table.status !== "ACTIVE"
                    ? "INACTIVE"
                    : activeSession
                        ? "OCCUPIED"
                        : "AVAILABLE",
                session: activeSession
                    ? {
                        id: activeSession.id,
                        expiresAt: activeSession.expiresAt,
                        createdAt: activeSession.createdAt,
                    }
                    : null,
                createdAt: table.createdAt,
                updatedAt: table.updatedAt,
            };
        });
        res.status(200).json({
            message: "Berhasil mengambil data meja",
            data: formattedTables,
        });
    }
    catch (error) {
        console.error("GET TABLES ERROR:", error);
        res.status(500).json({
            message: "Gagal mengambil data meja",
            error: error.message,
        });
    }
};
exports.getTables = getTables;
// ==========================================
// TAMBAH MEJA
// ==========================================
const createTable = async (req, res) => {
    try {
        const { tableNumber } = req.body;
        if (tableNumber === undefined ||
            tableNumber === null ||
            tableNumber === "") {
            res.status(400).json({
                message: "Nomor meja wajib diisi",
            });
            return;
        }
        const tableNumberInt = Number(tableNumber);
        if (!Number.isInteger(tableNumberInt) || tableNumberInt <= 0) {
            res.status(400).json({
                message: "Nomor meja harus berupa angka lebih dari 0",
            });
            return;
        }
        const existingTable = await prisma_1.prisma.restaurantTable.findUnique({
            where: {
                tableNumber: tableNumberInt,
            },
        });
        if (existingTable) {
            res.status(400).json({
                message: `Meja nomor ${tableNumberInt} sudah ada`,
            });
            return;
        }
        const tableToken = crypto_1.default.randomBytes(32).toString("hex");
        const table = await prisma_1.prisma.restaurantTable.create({
            data: {
                tableNumber: tableNumberInt,
                tableToken,
                status: "ACTIVE",
            },
        });
        try {
            (0, socket_1.getIO)().emit("table:created", {
                id: table.id,
                tableNumber: table.tableNumber,
                status: table.status,
                isOccupied: false,
                occupancyStatus: "AVAILABLE",
            });
        }
        catch (socketError) {
            console.error("SOCKET TABLE CREATED ERROR:", socketError);
        }
        res.status(201).json({
            message: "Meja berhasil ditambahkan",
            data: table,
        });
    }
    catch (error) {
        console.error("CREATE TABLE ERROR:", error);
        res.status(500).json({
            message: "Gagal menambahkan meja",
            error: error.message,
        });
    }
};
exports.createTable = createTable;
// ==========================================
// UPDATE STATUS MEJA
// ==========================================
const updateTableStatus = async (req, res) => {
    try {
        const id = req.params.id;
        const { status } = req.body;
        if (!id) {
            res.status(400).json({
                message: "ID meja wajib diisi",
            });
            return;
        }
        if (status !== "ACTIVE" && status !== "INACTIVE") {
            res.status(400).json({
                message: "Status meja tidak valid",
            });
            return;
        }
        const table = await prisma_1.prisma.restaurantTable.findUnique({
            where: {
                id,
            },
        });
        if (!table) {
            res.status(404).json({
                message: "Meja tidak ditemukan",
            });
            return;
        }
        const updatedTable = await prisma_1.prisma.restaurantTable.update({
            where: {
                id,
            },
            data: {
                status,
            },
        });
        try {
            (0, socket_1.getIO)().emit("table:status-changed", {
                id: updatedTable.id,
                tableNumber: updatedTable.tableNumber,
                status: updatedTable.status,
                isOccupied: false,
                occupancyStatus: updatedTable.status === "ACTIVE" ? "AVAILABLE" : "INACTIVE",
            });
        }
        catch (socketError) {
            console.error("SOCKET TABLE STATUS ERROR:", socketError);
        }
        res.status(200).json({
            message: "Status meja berhasil diperbarui",
            data: updatedTable,
        });
    }
    catch (error) {
        console.error("UPDATE TABLE STATUS ERROR:", error);
        res.status(500).json({
            message: "Gagal mengubah status meja",
            error: error.message,
        });
    }
};
exports.updateTableStatus = updateTableStatus;
// ==========================================
// HAPUS MEJA
// ==========================================
const deleteTable = async (req, res) => {
    try {
        const id = req.params.id;
        if (!id) {
            res.status(400).json({
                message: "ID meja wajib diisi",
            });
            return;
        }
        const table = await prisma_1.prisma.restaurantTable.findUnique({
            where: {
                id,
            },
        });
        if (!table) {
            res.status(404).json({
                message: "Meja tidak ditemukan",
            });
            return;
        }
        await prisma_1.prisma.restaurantTable.delete({
            where: {
                id,
            },
        });
        try {
            (0, socket_1.getIO)().emit("table:deleted", {
                id: table.id,
                tableNumber: table.tableNumber,
            });
        }
        catch (socketError) {
            console.error("SOCKET TABLE DELETE ERROR:", socketError);
        }
        res.status(200).json({
            message: "Meja berhasil dihapus",
        });
    }
    catch (error) {
        console.error("DELETE TABLE ERROR:", error);
        res.status(500).json({
            message: "Gagal menghapus meja",
            error: error.message,
        });
    }
};
exports.deleteTable = deleteTable;
// ==========================================
// VALIDASI QR MEJA
// ==========================================
const validateTable = async (req, res) => {
    try {
        const tableToken = req.params.tableToken;
        if (!tableToken) {
            res.status(400).json({
                success: false,
                message: "Table token wajib diisi",
            });
            return;
        }
        const table = await prisma_1.prisma.restaurantTable.findUnique({
            where: {
                tableToken,
            },
            select: {
                id: true,
                tableNumber: true,
                status: true,
            },
        });
        if (!table) {
            res.status(404).json({
                success: false,
                message: "QR meja tidak ditemukan",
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
        res.status(200).json({
            success: true,
            message: "QR meja valid",
            data: {
                tableId: table.id,
                tableNumber: table.tableNumber,
            },
        });
    }
    catch (error) {
        console.error("VALIDATE TABLE ERROR:", error);
        res.status(500).json({
            success: false,
            message: "Gagal memvalidasi QR meja",
            error: error.message,
        });
    }
};
exports.validateTable = validateTable;
