"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getPOSMenus = exports.deleteMenu = exports.updateMenu = exports.createMenu = exports.getPopularMenus = exports.getMenus = void 0;
const client_1 = require("@prisma/client");
const prisma_1 = require("../utils/prisma");
// GET ALL MENU
const getMenus = async (req, res) => {
    try {
        const page = Math.max(parseInt(req.query.page) || 1, 1);
        const limit = Math.min(Math.max(parseInt(req.query.limit) || 5, 1), 50);
        const skip = (page - 1) * limit;
        const search = (req.query.search || "").trim();
        const category = (req.query.category || "").trim();
        const status = (req.query.status || "").trim();
        const where = {};
        // SEARCH MENU
        if (search) {
            where.name = {
                contains: search,
                mode: "insensitive",
            };
        }
        // FILTER CATEGORY
        if (category &&
            category !== "SEMUA" &&
            Object.values(client_1.MenuCategory).includes(category)) {
            where.category = category;
        }
        // FILTER STATUS
        if (status && status !== "SEMUA") {
            if (status === "AVAILABLE") {
                where.isAvailable = true;
            }
            if (status === "SOLD_OUT") {
                where.isAvailable = false;
            }
        }
        // GET MENU
        const [menus, total] = await Promise.all([
            prisma_1.prisma.menuItem.findMany({
                where,
                orderBy: {
                    createdAt: "desc",
                },
                skip,
                take: limit,
            }),
            prisma_1.prisma.menuItem.count({
                where,
            }),
        ]);
        const totalPages = Math.ceil(total / limit);
        res.status(200).json({
            data: menus,
            pagination: {
                page,
                limit,
                total,
                totalPages,
                hasNextPage: page < totalPages,
                hasPreviousPage: page > 1,
            },
        });
    }
    catch (error) {
        console.error("GET MENUS ERROR:", error);
        res.status(500).json({
            message: "Gagal mengambil data menu",
            error: error.message,
        });
    }
};
exports.getMenus = getMenus;
// GET POPULAR MENUS
const getPopularMenus = async (req, res) => {
    try {
        const orderItems = await prisma_1.prisma.orderItem.findMany({
            where: {
                order: {
                    status: {
                        not: "CANCELLED",
                    },
                },
            },
            include: {
                menuItem: true,
            },
        });
        const menuMap = new Map();
        for (const item of orderItems) {
            const existing = menuMap.get(item.menuItemId);
            if (existing) {
                existing.sold += item.quantity;
            }
            else {
                menuMap.set(item.menuItemId, {
                    id: item.menuItem.id,
                    name: item.menuItem.name,
                    category: item.menuItem.category,
                    sold: item.quantity,
                    price: item.price,
                    imageUrl: item.menuItem.imageUrl,
                });
            }
        }
        const popularMenus = Array.from(menuMap.values())
            .sort((a, b) => b.sold - a.sold)
            .slice(0, 5);
        res.status(200).json({
            data: popularMenus,
        });
    }
    catch (error) {
        console.error("GET POPULAR MENUS ERROR:", error);
        res.status(500).json({
            message: "Gagal mengambil menu terlaris",
            error: error.message,
        });
    }
};
exports.getPopularMenus = getPopularMenus;
// CREATE MENU
const createMenu = async (req, res) => {
    try {
        const { name, description, price, category, imageUrl, isAvailable, stockQty, } = req.body;
        // VALIDASI NAME
        if (!name || String(name).trim() === "") {
            res.status(400).json({
                message: "Nama menu wajib diisi",
            });
            return;
        }
        // VALIDASI PRICE
        const parsedPrice = typeof price === "number" ? price : parseFloat(String(price));
        if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
            res.status(400).json({
                message: "Harga menu tidak valid",
            });
            return;
        }
        // VALIDASI CATEGORY
        const menuCategory = category || client_1.MenuCategory.MAKANAN;
        if (!Object.values(client_1.MenuCategory).includes(menuCategory)) {
            res.status(400).json({
                message: "Kategori menu tidak valid",
            });
            return;
        }
        // VALIDASI STOCK
        const parsedStock = stockQty === undefined || stockQty === null || stockQty === ""
            ? 100
            : typeof stockQty === "number"
                ? stockQty
                : parseInt(String(stockQty));
        if (!Number.isInteger(parsedStock) || parsedStock < 0) {
            res.status(400).json({
                message: "Stock menu tidak valid",
            });
            return;
        }
        // VALIDASI AVAILABILITY
        let available = true;
        if (typeof isAvailable === "boolean") {
            available = isAvailable;
        }
        // CREATE MENU
        const newMenu = await prisma_1.prisma.menuItem.create({
            data: {
                name: String(name).trim(),
                description: description !== undefined && description !== ""
                    ? String(description)
                    : null,
                price: parsedPrice,
                category: menuCategory,
                imageUrl: imageUrl !== undefined && imageUrl !== "" ? String(imageUrl) : null,
                isAvailable: available,
                stockQty: parsedStock,
            },
        });
        res.status(201).json({
            message: "Menu berhasil ditambahkan",
            data: newMenu,
        });
    }
    catch (error) {
        console.error("CREATE MENU ERROR:", error);
        res.status(500).json({
            message: "Gagal menambahkan menu",
            error: error.message,
        });
    }
};
exports.createMenu = createMenu;
// UPDATE MENU
const updateMenu = async (req, res) => {
    try {
        const id = req.params.id;
        if (!id) {
            res.status(400).json({
                message: "ID menu wajib diisi",
            });
            return;
        }
        // CEK MENU
        const existingMenu = await prisma_1.prisma.menuItem.findUnique({
            where: {
                id,
            },
        });
        if (!existingMenu) {
            res.status(404).json({
                message: "Menu tidak ditemukan",
            });
            return;
        }
        const { name, description, price, category, imageUrl, isAvailable, stockQty, } = req.body;
        const updateData = {};
        // UPDATE NAME
        if (name !== undefined) {
            const trimmedName = String(name).trim();
            if (!trimmedName) {
                res.status(400).json({
                    message: "Nama menu tidak boleh kosong",
                });
                return;
            }
            updateData.name = trimmedName;
        }
        // UPDATE DESCRIPTION
        if (description !== undefined) {
            updateData.description = description === "" ? null : String(description);
        }
        // UPDATE PRICE
        if (price !== undefined && price !== "") {
            const parsedPrice = typeof price === "number" ? price : parseFloat(String(price));
            if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
                res.status(400).json({
                    message: "Harga menu tidak valid",
                });
                return;
            }
            updateData.price = parsedPrice;
        }
        // UPDATE CATEGORY
        if (category !== undefined) {
            if (!Object.values(client_1.MenuCategory).includes(category)) {
                res.status(400).json({
                    message: "Kategori menu tidak valid",
                });
                return;
            }
            updateData.category = category;
        }
        // UPDATE IMAGE
        if (imageUrl !== undefined) {
            updateData.imageUrl = imageUrl === "" ? null : String(imageUrl);
        }
        // UPDATE AVAILABILITY
        if (isAvailable !== undefined) {
            if (typeof isAvailable !== "boolean") {
                res.status(400).json({
                    message: "Status ketersediaan menu tidak valid",
                });
                return;
            }
            updateData.isAvailable = isAvailable;
        }
        // UPDATE STOCK
        if (stockQty !== undefined && stockQty !== "") {
            const parsedStock = typeof stockQty === "number" ? stockQty : parseInt(String(stockQty));
            if (!Number.isInteger(parsedStock) || parsedStock < 0) {
                res.status(400).json({
                    message: "Stock menu tidak valid",
                });
                return;
            }
            updateData.stockQty = parsedStock;
            if (parsedStock === 0) {
                updateData.isAvailable = false;
            }
        }
        // UPDATE MENU
        const updatedMenu = await prisma_1.prisma.menuItem.update({
            where: {
                id,
            },
            data: updateData,
        });
        res.status(200).json({
            message: "Menu berhasil diperbarui",
            data: updatedMenu,
        });
    }
    catch (error) {
        console.error("UPDATE MENU ERROR:", error);
        res.status(500).json({
            message: "Gagal memperbarui menu",
            error: error.message,
        });
    }
};
exports.updateMenu = updateMenu;
// DELETE MENU
const deleteMenu = async (req, res) => {
    try {
        const id = req.params.id;
        if (!id) {
            res.status(400).json({
                message: "ID menu wajib diisi",
            });
            return;
        }
        // CEK MENU
        const existingMenu = await prisma_1.prisma.menuItem.findUnique({
            where: {
                id,
            },
            include: {
                _count: {
                    select: {
                        orderItems: true,
                    },
                },
            },
        });
        if (!existingMenu) {
            res.status(404).json({
                message: "Menu tidak ditemukan",
            });
            return;
        }
        // MENU SUDAH PERNAH DIPAKAI ORDER
        if (existingMenu._count.orderItems > 0) {
            const updatedMenu = await prisma_1.prisma.menuItem.update({
                where: {
                    id,
                },
                data: {
                    isAvailable: false,
                    stockQty: 0,
                },
            });
            res.status(200).json({
                message: "Menu sudah pernah digunakan dalam transaksi, sehingga dinonaktifkan agar histori transaksi tetap aman",
                data: updatedMenu,
            });
            return;
        }
        // DELETE MENU
        await prisma_1.prisma.menuItem.delete({
            where: {
                id,
            },
        });
        res.status(200).json({
            message: "Menu berhasil dihapus",
        });
    }
    catch (error) {
        console.error("DELETE MENU ERROR:", error);
        res.status(500).json({
            message: "Gagal menghapus menu",
            error: error.message,
        });
    }
};
exports.deleteMenu = deleteMenu;
// GET POS MENUS
const getPOSMenus = async (req, res) => {
    try {
        const menus = await prisma_1.prisma.menuItem.findMany({
            where: {
                isAvailable: true,
                stockQty: {
                    gt: 0,
                },
            },
            orderBy: [
                {
                    category: "asc",
                },
                {
                    createdAt: "desc",
                },
            ],
        });
        res.status(200).json({
            data: menus,
        });
    }
    catch (error) {
        console.error("GET POS MENUS ERROR:", error);
        res.status(500).json({
            message: "Gagal mengambil menu POS",
            error: error.message,
        });
    }
};
exports.getPOSMenus = getPOSMenus;
