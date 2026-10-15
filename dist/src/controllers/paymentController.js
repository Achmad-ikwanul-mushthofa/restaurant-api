"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createSnapPayment = exports.createPayment = void 0;
const client_1 = require("@prisma/client");
const prisma_1 = require("../utils/prisma");
const paymentSchema_1 = require("../validations/paymentSchema");
const payment_socket_1 = require("../socket/payment.socket");
const midtrans_1 = require("../services/midtrans");
const createPayment = async (req, res) => {
    try {
        // 1. Validasi input
        const validatedData = paymentSchema_1.createPaymentSchema.parse(req.body);
        const userId = req.user?.userId;
        if (!userId) {
            res.status(401).json({
                message: "User tidak terautentikasi",
            });
            return;
        }
        // 2. Pastikan petugas aktif
        const user = await prisma_1.prisma.user.findFirst({
            where: {
                id: userId,
                isActive: true,
            },
            select: {
                id: true,
                name: true,
                email: true,
                role: true,
            },
        });
        if (!user) {
            res.status(401).json({
                message: "User tidak valid atau tidak aktif",
            });
            return;
        }
        // 3. Ambil order dari database
        const order = await prisma_1.prisma.order.findUnique({
            where: {
                id: validatedData.orderId,
            },
            include: {
                payment: true,
                table: true,
                customerSession: {
                    include: {
                        table: true,
                    },
                },
                customer: {
                    include: {
                        membership: true,
                    },
                },
                orderItems: {
                    include: {
                        menuItem: true,
                    },
                },
            },
        });
        if (!order) {
            res.status(404).json({
                message: "Order tidak ditemukan",
            });
            return;
        }
        // 4. Periksa status order dan pembayaran
        if (order.status === "CANCELLED") {
            res.status(400).json({
                message: "Order yang dibatalkan tidak dapat dibayar",
            });
            return;
        }
        if (order.paymentStatus === "PAID" || order.payment) {
            res.status(409).json({
                message: "Pembayaran untuk order ini sudah tercatat",
            });
            return;
        }
        if (order.paymentStatus === "REFUNDED" ||
            order.paymentStatus === "FAILED" ||
            order.paymentStatus === "EXPIRED") {
            res.status(400).json({
                message: "Status pembayaran order tidak valid untuk pembayaran baru",
            });
            return;
        }
        // 5. MIDTRANS harus melalui integrasi gateway dan webhook
        if (validatedData.method === "MIDTRANS") {
            res.status(400).json({
                message: "Gunakan endpoint integrasi Midtrans. Pembayaran harus dikonfirmasi melalui webhook.",
            });
            return;
        }
        // 6. Hitung tagihan berdasarkan database, bukan frontend
        const totalPrice = Number(order.totalPrice);
        const paymentAmount = Number(validatedData.amount);
        if (!Number.isFinite(totalPrice) || totalPrice <= 0) {
            res.status(400).json({
                message: "Total order tidak valid",
            });
            return;
        }
        if (!Number.isFinite(paymentAmount) || paymentAmount <= 0) {
            res.status(400).json({
                message: "Nominal pembayaran tidak valid",
            });
            return;
        }
        // Untuk QRIS dan transfer, jangan menerima nominal kurang
        // atau menganggap uang kembalian seperti pembayaran tunai.
        if (paymentAmount < totalPrice) {
            res.status(400).json({
                message: "Nominal pembayaran kurang",
                data: {
                    totalPrice,
                    paymentAmount,
                    remainingAmount: totalPrice - paymentAmount,
                },
            });
            return;
        }
        if (validatedData.method !== "CASH" && paymentAmount !== totalPrice) {
            res.status(400).json({
                message: "Nominal QRIS atau transfer harus sama dengan total tagihan",
                data: {
                    totalPrice,
                    paymentAmount,
                },
            });
            return;
        }
        const changeAmount = validatedData.method === "CASH" ? paymentAmount - totalPrice : 0;
        // Catatan:
        // Endpoint ini hanya untuk pembayaran yang sudah diverifikasi
        // secara manual oleh petugas. Jangan gunakan untuk mengklaim
        // QRIS atau transfer otomatis sudah berhasil.
        const result = await prisma_1.prisma.$transaction(async (tx) => {
            // Klaim order yang belum dibayar secara atomik.
            // Request kedua tidak bisa memproses order yang sama.
            const claimedOrder = await tx.order.updateMany({
                where: {
                    id: order.id,
                    paymentStatus: "UNPAID",
                    status: {
                        not: "CANCELLED",
                    },
                },
                data: {
                    paymentStatus: "PAID",
                },
            });
            if (claimedOrder.count !== 1) {
                throw new Error("PAYMENT_CONFLICT");
            }
            // Buat catatan pembayaran
            const payment = await tx.payment.create({
                data: {
                    orderId: order.id,
                    amount: totalPrice,
                    payAmount: paymentAmount,
                    changeAmount,
                    method: validatedData.method,
                    status: "PAID",
                    receivedById: user.id,
                    paidAt: new Date(),
                },
            });
            // Ambil order terbaru.
            // Status operasional tidak otomatis diubah menjadi COMPLETED.
            const updatedOrder = await tx.order.findUniqueOrThrow({
                where: {
                    id: order.id,
                },
                include: {
                    table: true,
                    customerSession: {
                        include: {
                            table: true,
                        },
                    },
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
                },
            });
            // Poin membership diberikan hanya dalam transaksi yang sama.
            let earnedPoints = 0;
            if (order.customerId) {
                earnedPoints = Math.floor(totalPrice / 10000);
                if (earnedPoints > 0) {
                    await tx.customer.update({
                        where: {
                            id: order.customerId,
                        },
                        data: {
                            points: {
                                increment: earnedPoints,
                            },
                        },
                    });
                }
            }
            return {
                payment,
                order: updatedOrder,
                earnedPoints,
            };
        });
        // Kirim notifikasi hanya setelah transaksi database berhasil.
        (0, payment_socket_1.emitPaymentCreated)(result);
        res.status(201).json({
            message: "Pembayaran berhasil dicatat",
            data: result,
        });
    }
    catch (error) {
        console.error("CREATE PAYMENT ERROR:", error);
        if (error instanceof Error && error.message === "PAYMENT_CONFLICT") {
            res.status(409).json({
                message: "Order sudah dibayar, dibatalkan, atau sedang diproses oleh request lain",
            });
            return;
        }
        if (error instanceof client_1.Prisma.PrismaClientKnownRequestError &&
            error.code === "P2002") {
            res.status(409).json({
                message: "Pembayaran untuk order ini sudah tercatat",
            });
            return;
        }
        if (error instanceof client_1.Prisma.PrismaClientKnownRequestError &&
            error.code === "P2025") {
            res.status(404).json({
                message: "Data order atau customer tidak ditemukan",
            });
            return;
        }
        if (typeof error === "object" &&
            error !== null &&
            "name" in error &&
            error.name === "ZodError") {
            res.status(400).json({
                message: "Validasi pembayaran gagal",
                errors: "issues" in error ? error.issues : undefined,
            });
            return;
        }
        res.status(500).json({
            message: "Gagal memproses pembayaran",
        });
    }
};
exports.createPayment = createPayment;
const createSnapPayment = async (req, res) => {
    try {
        const { orderId } = req.body;
        if (!orderId || typeof orderId !== "string" || !orderId.trim()) {
            res.status(400).json({
                message: "Order ID wajib diisi",
            });
            return;
        }
        // Ambil order dan pembayaran yang sudah ada.
        const order = await prisma_1.prisma.order.findUnique({
            where: { id: orderId },
            include: { payment: true },
        });
        if (!order) {
            res.status(404).json({
                message: "Order tidak ditemukan",
            });
            return;
        }
        if (order.status === "CANCELLED") {
            res.status(400).json({
                message: "Order yang dibatalkan tidak dapat dibayar",
            });
            return;
        }
        if (order.paymentStatus === "PAID") {
            res.status(409).json({
                message: "Order ini sudah dibayar",
            });
            return;
        }
        if (order.paymentStatus === "REFUNDED" ||
            order.paymentStatus === "FAILED" ||
            order.paymentStatus === "EXPIRED") {
            res.status(400).json({
                message: "Status pembayaran order tidak valid",
            });
            return;
        }
        // Ambil nominal langsung dari database.
        const amount = Number(order.totalPrice);
        if (!Number.isFinite(amount) || amount <= 0) {
            res.status(400).json({
                message: "Total pembayaran tidak valid",
            });
            return;
        }
        // Gunakan ID order yang stabil agar transaksi dapat diverifikasi.
        const midtransOrderId = `ORDER-${order.id}`;
        // Buat transaksi Snap.
        const snapTransaction = await (0, midtrans_1.createSnapTransaction)(midtransOrderId, amount);
        // Simpan atau perbarui catatan pembayaran.
        const payment = await prisma_1.prisma.payment.upsert({
            where: { orderId: order.id },
            create: {
                orderId: order.id,
                amount,
                payAmount: 0,
                changeAmount: 0,
                method: "MIDTRANS",
                status: "UNPAID",
                midtransOrderId,
                midtransToken: snapTransaction.token,
            },
            update: {
                midtransOrderId,
                midtransToken: snapTransaction.token,
                method: "MIDTRANS",
                amount,
                status: "UNPAID",
            },
        });
        res.status(200).json({
            message: "Transaksi Midtrans berhasil dibuat",
            data: {
                orderId: order.id,
                paymentId: payment.id,
                token: snapTransaction.token,
                redirect_url: snapTransaction.redirect_url,
                amount,
            },
        });
    }
    catch (error) {
        console.error("CREATE SNAP PAYMENT ERROR:", error);
        res.status(500).json({
            message: "Gagal membuat transaksi Midtrans",
        });
    }
};
exports.createSnapPayment = createSnapPayment;
