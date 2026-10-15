"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getOrderStatusHistory = exports.updateOrderStatus = exports.getAllOrders = exports.createOrder = void 0;
const prisma_1 = require("../utils/prisma");
const historySchemas_1 = require("../validations/historySchemas");
const orderSchema_1 = require("../validations/orderSchema");
const order_socket_1 = require("../socket/order.socket");
// ======================================================
// CREATE ORDER
// ======================================================
const createOrder = async (req, res) => {
    try {
        // ==================================================
        // VALIDASI REQUEST
        // ==================================================
        const validatedData = orderSchema_1.createOrderSchema.parse(req.body);
        // ==================================================
        // AMBIL USER DARI JWT
        // ==================================================
        const userId = req.user?.userId;
        // ==================================================
        // AMBIL SESSION TOKEN
        // ==================================================
        const headerSessionToken = req.headers["x-session-token"];
        const sessionToken = validatedData.sessionToken ||
            (typeof headerSessionToken === "string" ? headerSessionToken : undefined);
        let customerSessionId;
        let tableId;
        // ==================================================
        // CUSTOMER SESSION
        // ==================================================
        if (sessionToken) {
            const customerSession = await prisma_1.prisma.customerSession.findUnique({
                where: {
                    sessionToken,
                },
                include: {
                    table: true,
                },
            });
            if (!customerSession) {
                res.status(401).json({
                    message: "Customer session tidak valid",
                });
                return;
            }
            // ==============================
            // CEK STATUS SESSION
            // ==============================
            if (customerSession.status !== "ACTIVE") {
                res.status(401).json({
                    message: "Customer session sudah tidak aktif",
                });
                return;
            }
            // ==============================
            // CEK EXPIRED
            // ==============================
            if (customerSession.expiresAt &&
                customerSession.expiresAt.getTime() <= Date.now()) {
                await prisma_1.prisma.customerSession.update({
                    where: {
                        id: customerSession.id,
                    },
                    data: {
                        status: "EXPIRED",
                    },
                });
                res.status(401).json({
                    message: "Customer session sudah kedaluwarsa",
                });
                return;
            }
            // ==============================
            // CEK TABLE
            // ==============================
            if (customerSession.table.status !== "ACTIVE") {
                res.status(400).json({
                    message: "Meja sedang tidak aktif",
                });
                return;
            }
            customerSessionId = customerSession.id;
            tableId = customerSession.tableId;
        }
        // ==================================================
        // VALIDASI SUMBER ORDER
        // ==================================================
        if (!userId && !customerSessionId) {
            res.status(401).json({
                message: "User atau customer session wajib tersedia",
            });
            return;
        }
        // ==================================================
        // VALIDASI USER ADMIN / STAFF
        // ==================================================
        if (userId) {
            const user = await prisma_1.prisma.user.findFirst({
                where: {
                    id: userId,
                    isActive: true,
                },
            });
            if (!user) {
                res.status(401).json({
                    message: "User tidak valid atau tidak aktif",
                });
                return;
            }
        }
        // ==================================================
        // CUSTOMER QR HANYA DINE IN
        // ==================================================
        if (customerSessionId && validatedData.orderType !== "DINE_IN") {
            res.status(400).json({
                message: "Order dari customer session hanya dapat digunakan untuk DINE_IN",
            });
            return;
        }
        // ==================================================
        // ADMIN / STAFF MEMILIH MEJA
        // ==================================================
        if (!customerSessionId &&
            validatedData.tableNumber !== undefined &&
            validatedData.tableNumber !== null) {
            const tableNumber = Number(validatedData.tableNumber);
            if (!Number.isInteger(tableNumber)) {
                res.status(400).json({
                    message: "Nomor meja tidak valid",
                });
                return;
            }
            const table = await prisma_1.prisma.restaurantTable.findFirst({
                where: {
                    tableNumber,
                    status: "ACTIVE",
                },
            });
            if (!table) {
                res.status(400).json({
                    message: "Meja tidak ditemukan atau tidak aktif",
                });
                return;
            }
            tableId = table.id;
        }
        // ==================================================
        // AMBIL MENU
        // ==================================================
        /*
         * Gabungkan menu yang sama.
         *
         * Contoh:
         *
         * Nasi Goreng x2
         * Nasi Goreng x1
         *
         * menjadi:
         *
         * Nasi Goreng x3
         */
        const itemMap = new Map();
        for (const item of validatedData.items) {
            const existing = itemMap.get(item.menuItemId);
            if (existing) {
                existing.quantity += item.quantity;
                if (item.notes) {
                    existing.notes = existing.notes
                        ? `${existing.notes}; ${item.notes}`
                        : item.notes;
                }
            }
            else {
                itemMap.set(item.menuItemId, {
                    menuItemId: item.menuItemId,
                    quantity: item.quantity,
                    notes: item.notes ?? null,
                });
            }
        }
        const orderItemsInput = Array.from(itemMap.values());
        const menuItemIds = orderItemsInput.map((item) => item.menuItemId);
        // ==================================================
        // CARI MENU
        // ==================================================
        const menuItems = await prisma_1.prisma.menuItem.findMany({
            where: {
                id: {
                    in: menuItemIds,
                },
            },
        });
        if (menuItems.length !== menuItemIds.length) {
            res.status(400).json({
                message: "Salah satu atau lebih menu item tidak ditemukan",
            });
            return;
        }
        // ==================================================
        // CEK MENU
        // ==================================================
        for (const item of orderItemsInput) {
            const menuItem = menuItems.find((menu) => menu.id === item.menuItemId);
            if (!menuItem) {
                res.status(400).json({
                    message: "Menu tidak ditemukan",
                });
                return;
            }
            if (!menuItem.isAvailable) {
                res.status(400).json({
                    message: `Menu "${menuItem.name}" sedang tidak tersedia`,
                });
                return;
            }
            if (menuItem.stockQty < item.quantity) {
                res.status(400).json({
                    message: `Stock menu "${menuItem.name}" tidak mencukupi`,
                });
                return;
            }
        }
        // ==================================================
        // HITUNG SUBTOTAL
        // ==================================================
        let subtotal = 0;
        const orderItemsData = orderItemsInput.map((item) => {
            const menuItem = menuItems.find((menu) => menu.id === item.menuItemId);
            if (!menuItem) {
                throw new Error("MENU_NOT_FOUND");
            }
            const price = menuItem.price;
            subtotal += price * item.quantity;
            return {
                menuItemId: item.menuItemId,
                quantity: item.quantity,
                price,
                notes: item.notes,
            };
        });
        // ==================================================
        // DISKON CUSTOMER
        // ==================================================
        let discount = 0;
        // Customer dari QR tidak boleh menentukan customerId
        // sendiri karena identitasnya belum diverifikasi.
        if (customerSessionId && validatedData.customerId) {
            res.status(400).json({
                message: "Diskon membership tidak dapat digunakan melalui QR tanpa verifikasi pelanggan",
            });
            return;
        }
        // Pemilihan customer hanya diperbolehkan untuk
        // pesanan yang dibuat oleh admin atau staf terautentikasi.
        if (userId && validatedData.customerId) {
            const customer = await prisma_1.prisma.customer.findUnique({
                where: {
                    id: validatedData.customerId,
                },
                include: {
                    membership: true,
                },
            });
            if (!customer) {
                res.status(400).json({
                    message: "Customer tidak ditemukan",
                });
                return;
            }
            if (customer.membership?.isActive) {
                discount = Math.floor(subtotal * (customer.membership.discountPercent / 100));
            }
        }
        // ==================================================
        // TOTAL
        // ==================================================
        const tax = 0;
        const serviceCharge = 0;
        const totalPrice = Math.max(0, subtotal - discount + tax + serviceCharge);
        // ==================================================
        // ORDER NUMBER
        // ==================================================
        const now = new Date();
        const date = `${now.getFullYear()}` +
            `${String(now.getMonth() + 1).padStart(2, "0")}` +
            `${String(now.getDate()).padStart(2, "0")}`;
        const randomNumber = Math.floor(100000 + Math.random() * 900000);
        const orderNumber = `ORD-${date}-${randomNumber}`;
        // ==================================================
        // TRANSACTION
        // ==================================================
        const newOrder = await prisma_1.prisma.$transaction(async (tx) => {
            // ============================================
            // STOCK ATOMIC UPDATE
            // ============================================
            for (const item of orderItemsInput) {
                /*
                 * Hanya decrement jika stock
                 * masih mencukupi.
                 *
                 * Ini mencegah stock menjadi
                 * minus karena dua customer
                 * order bersamaan.
                 */
                const stockUpdate = await tx.menuItem.updateMany({
                    where: {
                        id: item.menuItemId,
                        stockQty: {
                            gte: item.quantity,
                        },
                    },
                    data: {
                        stockQty: {
                            decrement: item.quantity,
                        },
                    },
                });
                if (stockUpdate.count !== 1) {
                    throw new Error(`STOCK_NOT_ENOUGH:${item.menuItemId}`);
                }
                // ========================================
                // UPDATE AVAILABLE
                // ========================================
                await tx.menuItem.updateMany({
                    where: {
                        id: item.menuItemId,
                        stockQty: 0,
                    },
                    data: {
                        isAvailable: false,
                    },
                });
            }
            // ============================================
            // CREATE ORDER
            // ============================================
            const order = await tx.order.create({
                data: {
                    orderNumber,
                    orderType: validatedData.orderType,
                    tableId,
                    customerSessionId,
                    customerId: validatedData.customerId ?? undefined,
                    userId: userId ?? undefined,
                    subtotal,
                    tax,
                    serviceCharge,
                    discount,
                    totalPrice,
                    note: validatedData.note ?? null,
                    orderItems: {
                        create: orderItemsData,
                    },
                },
                include: {
                    table: true,
                    customerSession: true,
                    customer: {
                        include: {
                            membership: true,
                        },
                    },
                    user: {
                        select: {
                            id: true,
                            name: true,
                            email: true,
                            role: true,
                        },
                    },
                    orderItems: {
                        include: {
                            menuItem: true,
                        },
                    },
                },
            });
            // ============================================
            // CREATE STATUS HISTORY
            // ============================================
            await tx.orderStatusHistory.create({
                data: {
                    orderId: order.id,
                    status: "PENDING",
                    changedById: userId ?? null,
                    note: "Order dibuat",
                },
            });
            return order;
        });
        // ==================================================
        // SOCKET ORDER CREATED
        // ==================================================
        (0, order_socket_1.emitOrderCreated)(newOrder);
        // ==================================================
        // RESPONSE
        // ==================================================
        res.status(201).json({
            message: "Pesanan berhasil dibuat",
            data: newOrder,
        });
    }
    catch (error) {
        console.error("CREATE ORDER ERROR:", error);
        // ==================================================
        // ZOD ERROR
        // ==================================================
        if (error.name === "ZodError") {
            res.status(400).json({
                message: "Validasi gagal",
                errors: error.errors,
            });
            return;
        }
        // ==================================================
        // STOCK ERROR
        // ==================================================
        if (typeof error.message === "string" &&
            error.message.startsWith("STOCK_NOT_ENOUGH:")) {
            res.status(400).json({
                message: "Stock menu tidak mencukupi. Silakan refresh menu dan coba lagi.",
            });
            return;
        }
        // ==================================================
        // MENU ERROR
        // ==================================================
        if (error.message === "MENU_NOT_FOUND") {
            res.status(400).json({
                message: "Menu tidak ditemukan",
            });
            return;
        }
        // ==================================================
        // INTERNAL ERROR
        // ==================================================
        res.status(500).json({
            message: "Internal Server Error",
            error: error.message,
        });
    }
};
exports.createOrder = createOrder;
// ======================================================
// GET ALL ORDERS
// ======================================================
const getAllOrders = async (req, res) => {
    try {
        const orders = await prisma_1.prisma.order.findMany({
            include: {
                table: true,
                customerSession: true,
                customer: {
                    include: {
                        membership: true,
                    },
                },
                user: {
                    select: {
                        id: true,
                        name: true,
                        email: true,
                        role: true,
                    },
                },
                orderItems: {
                    include: {
                        menuItem: true,
                    },
                },
                payment: true,
                statusHistory: {
                    include: {
                        changedBy: {
                            select: {
                                id: true,
                                name: true,
                                role: true,
                            },
                        },
                    },
                    orderBy: {
                        changedAt: "desc",
                    },
                },
            },
            orderBy: {
                createdAt: "desc",
            },
        });
        res.status(200).json({
            data: orders,
        });
    }
    catch (error) {
        console.error("GET ORDERS ERROR:", error);
        res.status(500).json({
            message: "Gagal mengambil data pesanan",
            error: error.message,
        });
    }
};
exports.getAllOrders = getAllOrders;
// ======================================================
// UPDATE ORDER STATUS
// ======================================================
const updateOrderStatus = async (req, res) => {
    try {
        const id = req.params.id;
        if (!id) {
            res.status(400).json({
                message: "ID pesanan wajib diisi",
            });
            return;
        }
        const validatedData = historySchemas_1.updateOrderStatusWithHistorySchema.parse(req.body);
        const userId = req.user?.userId;
        if (!userId) {
            res.status(401).json({
                message: "User tidak terautentikasi",
            });
            return;
        }
        // ==================================================
        // CEK USER
        // ==================================================
        const user = await prisma_1.prisma.user.findFirst({
            where: {
                id: userId,
                isActive: true,
            },
        });
        if (!user) {
            res.status(401).json({
                message: "User tidak valid atau tidak aktif",
            });
            return;
        }
        // ==================================================
        // CEK ORDER
        // ==================================================
        const order = await prisma_1.prisma.order.findUnique({
            where: {
                id,
            },
        });
        if (!order) {
            res.status(404).json({
                message: "Pesanan tidak ditemukan",
            });
            return;
        }
        // ==================================================
        // UPDATE + HISTORY
        // ==================================================
        const result = await prisma_1.prisma.$transaction(async (tx) => {
            const updatedOrder = await tx.order.update({
                where: {
                    id,
                },
                data: {
                    status: validatedData.status,
                },
            });
            const historyLog = await tx.orderStatusHistory.create({
                data: {
                    orderId: id,
                    status: validatedData.status,
                    changedById: userId,
                    note: validatedData.note ?? null,
                },
            });
            return {
                updatedOrder,
                historyLog,
            };
        });
        // ==================================================
        // SOCKET
        // ==================================================
        (0, order_socket_1.emitOrderStatusChanged)(result.updatedOrder);
        // ==================================================
        // RESPONSE
        // ==================================================
        res.status(200).json({
            message: "Status pesanan berhasil diperbarui",
            data: result,
        });
    }
    catch (error) {
        console.error("UPDATE ORDER STATUS ERROR:", error);
        if (error.name === "ZodError") {
            res.status(400).json({
                message: "Validasi gagal",
                errors: error.errors,
            });
            return;
        }
        res.status(500).json({
            message: "Gagal memperbarui status pesanan",
            error: error.message,
        });
    }
};
exports.updateOrderStatus = updateOrderStatus;
// ======================================================
// GET ORDER HISTORY
// ======================================================
const getOrderStatusHistory = async (req, res) => {
    try {
        const id = req.params.id;
        if (!id) {
            res.status(400).json({
                message: "ID pesanan wajib diisi",
            });
            return;
        }
        const order = await prisma_1.prisma.order.findUnique({
            where: {
                id,
            },
        });
        if (!order) {
            res.status(404).json({
                message: "Pesanan tidak ditemukan",
            });
            return;
        }
        const history = await prisma_1.prisma.orderStatusHistory.findMany({
            where: {
                orderId: id,
            },
            include: {
                changedBy: {
                    select: {
                        id: true,
                        name: true,
                        email: true,
                        role: true,
                    },
                },
            },
            orderBy: {
                changedAt: "desc",
            },
        });
        res.status(200).json({
            data: history,
        });
    }
    catch (error) {
        console.error("GET ORDER HISTORY ERROR:", error);
        res.status(500).json({
            message: "Gagal mengambil histori pesanan",
            error: error.message,
        });
    }
};
exports.getOrderStatusHistory = getOrderStatusHistory;
