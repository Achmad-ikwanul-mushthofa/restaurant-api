import { Request, Response } from "express";
import { prisma } from "../utils/prisma";
import { createCustomerSchema } from "../validations/customerScemas";
// CREATE CUSTOMER
export const createCustomer = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    // VALIDASI DATA
    const validatedData = createCustomerSchema.parse(req.body);
    // AMBIL USER DARI JWT
    const userId = (req as any).user?.userId;

    if (!userId) {
      res.status(401).json({
        message: "User tidak terautentikasi",
      });

      return;
    }
    // CEK USER
    const user = await prisma.user.findUnique({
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
      const existingCustomer = await prisma.customer.findFirst({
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
      const existingCustomer = await prisma.customer.findFirst({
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

      const existingMembership = await prisma.membership.findUnique({
        where: {
          memberCode,
        },
      });

      memberCodeExists = !!existingMembership;
    }
    // CREATE CUSTOMER + MEMBERSHIP
    const customer = await prisma.$transaction(async (tx) => {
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
  } catch (error: any) {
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
// GET ALL CUSTOMERS
export const getAllCustomers = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    // AMBIL CUSTOMER
    const customers = await prisma.customer.findMany({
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
  } catch (error: any) {
    console.error("GET CUSTOMERS ERROR:", error);

    res.status(500).json({
      message: "Internal Server Error",

      error: error.message,
    });
  }
};
// GET CUSTOMER ORDERS
export const getCustomerOrders = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    // AMBIL CUSTOMER ID
    const id = req.params.id as string;

    if (!id) {
      res.status(400).json({
        message: "ID member wajib diisi",
      });

      return;
    }
    // CEK CUSTOMER
    const customer = await prisma.customer.findUnique({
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
    const orders = await prisma.order.findMany({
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
  } catch (error: any) {
    console.error("GET MEMBER ORDERS ERROR:", error);

    res.status(500).json({
      message: "Internal Server Error",

      error: error.message,
    });
  }
};
