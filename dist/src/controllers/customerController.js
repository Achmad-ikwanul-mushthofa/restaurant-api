"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getCustomerOrders = exports.getAllCustomers = exports.createCustomer = void 0;
const prisma_1 = require("../utils/prisma");
const customerScemas_1 = require("../validations/customerScemas");
// CREATE CUSTOMER
const createCustomer = async (req, res) => {
    try {
        // VALIDASI DATA
        const validatedData = customerScemas_1.createCustomerSchema.parse(req.body);
        // AMBIL USER DARI JWT
        const userId = req.user?.userId;
        if (!userId) {
            res.status(401).json({
                message: "User tidak terautentikasi",
            });
            return;
        }
        // CEK USER
        const user = await prisma_1.prisma.user.findUnique({
            where: {
                id: userId,
            },
            select: {
                id: true,
                role: true,
                isActive: true,
            },
        });
        if (!user) {
            res.status(401).json({
                message: "User tidak ditemukan",
            });
            return;
        }
        if (!user.isActive) {
            res.status(403).json({
                message: "User tidak aktif",
            });
            return;
        }
        // CEK CUSTOMER BERDASARKAN EMAIL
        if (validatedData.email) {
            const existingCustomer = await prisma_1.prisma.customer.findFirst({
                where: {
                    email: validatedData.email,
                },
            });
            if (existingCustomer) {
                res.status(400).json({
                    message: "Email customer sudah terdaftar",
                });
                return;
            }
        }
        // CEK CUSTOMER BERDASARKAN PHONE
        if (validatedData.phone) {
            const existingCustomer = await prisma_1.prisma.customer.findFirst({
                where: {
                    phone: validatedData.phone,
                },
            });
            if (existingCustomer) {
                res.status(400).json({
                    message: "Nomor telepon customer sudah terdaftar",
                });
                return;
            }
        }
        // GENERATE MEMBER CODE
        let memberCode = "";
        let memberCodeExists = true;
        while (memberCodeExists) {
            memberCode = `MB-${Math.floor(100000 + Math.random() * 900000)}`;
            const existingMembership = await prisma_1.prisma.membership.findUnique({
                where: {
                    memberCode,
                },
            });
            memberCodeExists = !!existingMembership;
        }
        // CREATE CUSTOMER + MEMBERSHIP
        const customer = await prisma_1.prisma.$transaction(async (tx) => {
            const newCustomer = await tx.customer.create({
                data: {
                    name: validatedData.name,
                    phone: validatedData.phone,
                    email: validatedData.email,
                    address: validatedData.address,
                },
            });
            await tx.membership.create({
                data: {
                    customerId: newCustomer.id,
                    memberCode,
                    discountPercent: 10,
                },
            });
            return tx.customer.findUnique({
                where: {
                    id: newCustomer.id,
                },
                include: {
                    membership: true,
                },
            });
        });
        // RESPONSE
        res.status(201).json({
            message: "Member berhasil didaftarkan",
            data: customer,
        });
    }
    catch (error) {
        // ZOD ERROR
        if (error.name === "ZodError") {
            res.status(400).json({
                message: "Validasi gagal",
                errors: error.errors,
            });
            return;
        }
        // ERROR
        console.error("CREATE MEMBER ERROR:", error);
        res.status(500).json({
            message: "Internal Server Error",
            error: error.message,
        });
    }
};
exports.createCustomer = createCustomer;
// GET ALL CUSTOMERS
const getAllCustomers = async (req, res) => {
    try {
        // AMBIL CUSTOMER
        const customers = await prisma_1.prisma.customer.findMany({
            include: {
                membership: true,
            },
            orderBy: {
                createdAt: "desc",
            },
        });
        // RESPONSE
        res.status(200).json({
            data: customers,
        });
    }
    catch (error) {
        console.error("GET CUSTOMERS ERROR:", error);
        res.status(500).json({
            message: "Internal Server Error",
            error: error.message,
        });
    }
};
exports.getAllCustomers = getAllCustomers;
// GET CUSTOMER ORDERS
const getCustomerOrders = async (req, res) => {
    try {
        // AMBIL CUSTOMER ID
        const id = req.params.id;
        if (!id) {
            res.status(400).json({
                message: "ID member wajib diisi",
            });
            return;
        }
        // CEK CUSTOMER
        const customer = await prisma_1.prisma.customer.findUnique({
            where: {
                id,
            },
            include: {
                membership: true,
            },
        });
        if (!customer) {
            res.status(404).json({
                message: "Member tidak ditemukan",
            });
            return;
        }
        // AMBIL ORDER CUSTOMER
        const orders = await prisma_1.prisma.order.findMany({
            where: {
                customerId: customer.id,
            },
            include: {
                payment: true,
                orderItems: {
                    include: {
                        menuItem: true,
                    },
                },
                table: true,
                customerSession: true,
            },
            orderBy: {
                createdAt: "desc",
            },
        });
        // RESPONSE
        res.status(200).json({
            data: orders,
        });
    }
    catch (error) {
        console.error("GET MEMBER ORDERS ERROR:", error);
        res.status(500).json({
            message: "Internal Server Error",
            error: error.message,
        });
    }
};
exports.getCustomerOrders = getCustomerOrders;
