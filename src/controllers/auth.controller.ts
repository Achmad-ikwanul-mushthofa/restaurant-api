import { Request, Response } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { Role, Prisma } from "@prisma/client";

import { prisma } from "../utils/prisma";
import { registerSchema, loginSchema } from "../validations/auth.schema";
import { isLockedDemoAccount, LOCKED_DEMO_ACCOUNT_MESSAGE } from "../utils/demoAccounts";

// ==========================================
// REGISTER
// ==========================================

export const register = async (req: Request, res: Response): Promise<void> => {
  try {
    const validatedData = registerSchema.parse(req.body);

    const existingUser = await prisma.user.findUnique({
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

    const hashedPassword = await bcrypt.hash(validatedData.password, 10);

    const newUser = await prisma.user.create({
      data: {
        name: validatedData.name,
        email: validatedData.email,
        passwordHash: hashedPassword,
        role: validatedData.role || Role.STAFF,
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
  } catch (error: any) {
    console.error("DETAILED REGISTER ERROR:", error);

    if (error.name === "ZodError") {
      res.status(400).json({
        message: "Validasi gagal",
        errors: error.errors,
      });
      return;
    }

    if (error instanceof Prisma.PrismaClientKnownRequestError) {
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

// ==========================================
// LOGIN
// ==========================================

export const login = async (req: Request, res: Response): Promise<void> => {
  try {
    const validatedData = loginSchema.parse(req.body);

    const user = await prisma.user.findFirst({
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

    const isPasswordValid = await bcrypt.compare(
      validatedData.password,
      user.passwordHash,
    );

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

    const token = jwt.sign(
      {
        userId: user.id,
        role: user.role,
      },
      secretKey,
      {
        expiresIn: "1d",
      },
    );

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
  } catch (error: any) {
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

// ==========================================
// GET ALL STAFF
// ==========================================

export const getAllStaff = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const staff = await prisma.user.findMany({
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
  } catch (error: any) {
    console.error("DETAILED GET STAFF ERROR:", error);

    res.status(500).json({
      message: "Gagal mengambil data staff",
      error: error?.message || "Unknown server error",
    });
  }
};

// ==========================================
// UPDATE STAFF
// ==========================================

export const updateStaff = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const id = req.params.id as string;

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

    const existingUser = await prisma.user.findUnique({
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

    if (isLockedDemoAccount(existingUser.email)) {
      res.status(403).json({
        message: LOCKED_DEMO_ACCOUNT_MESSAGE,
      });
      return;
    }

    // ==========================================
    // CEK EMAIL
    // ==========================================

    if (email !== undefined && email !== existingUser.email) {
      const emailExists = await prisma.user.findUnique({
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

    const updatedUser = await prisma.user.update({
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
  } catch (error: any) {
    console.error("DETAILED UPDATE STAFF ERROR:", error);

    if (error instanceof Prisma.PrismaClientKnownRequestError) {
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

// ==========================================
// DELETE STAFF
// ==========================================

export const deleteStaff = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const id = req.params.id as string;

    if (!id) {
      res.status(400).json({
        message: "ID staf wajib diisi",
      });
      return;
    }

    // ==========================================
    // CEK USER
    // ==========================================

    const existingUser = await prisma.user.findUnique({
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

    if (isLockedDemoAccount(existingUser.email)) {
      res.status(403).json({
        message: LOCKED_DEMO_ACCOUNT_MESSAGE,
      });
      return;
    }

    // ==========================================
    // DELETE USER
    // ==========================================

    await prisma.user.delete({
      where: {
        id,
      },
    });

    res.status(200).json({
      message: "Staf berhasil dihapus",
    });
  } catch (error: any) {
    console.error("DETAILED DELETE STAFF ERROR:", error);

    if (error instanceof Prisma.PrismaClientKnownRequestError) {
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
