import { Request, Response } from "express";
import crypto from "crypto";

import { prisma } from "../utils/prisma";
import { getIO } from "../socket/socket";

// ==========================================
// GET SEMUA MEJA
// ==========================================

export const getTables = async (req: Request, res: Response): Promise<void> => {
  try {
    const now = new Date();

    // Tandai session yang sudah expired
    await prisma.customerSession.updateMany({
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

    const tables = await prisma.restaurantTable.findMany({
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

        occupancyStatus:
          table.status !== "ACTIVE"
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
  } catch (error: any) {
    console.error("GET TABLES ERROR:", error);

    res.status(500).json({
      message: "Gagal mengambil data meja",
      error: error.message,
    });
  }
};

// ==========================================
// TAMBAH MEJA
// ==========================================

export const createTable = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { tableNumber } = req.body;

    if (
      tableNumber === undefined ||
      tableNumber === null ||
      tableNumber === ""
    ) {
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

    const existingTable = await prisma.restaurantTable.findUnique({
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

    const tableToken = crypto.randomBytes(32).toString("hex");

    const table = await prisma.restaurantTable.create({
      data: {
        tableNumber: tableNumberInt,
        tableToken,
        status: "ACTIVE",
      },
    });

    try {
      getIO().emit("table:created", {
        id: table.id,
        tableNumber: table.tableNumber,
        status: table.status,
        isOccupied: false,
        occupancyStatus: "AVAILABLE",
      });
    } catch (socketError) {
      console.error("SOCKET TABLE CREATED ERROR:", socketError);
    }

    res.status(201).json({
      message: "Meja berhasil ditambahkan",
      data: table,
    });
  } catch (error: any) {
    console.error("CREATE TABLE ERROR:", error);

    res.status(500).json({
      message: "Gagal menambahkan meja",
      error: error.message,
    });
  }
};

// ==========================================
// UPDATE STATUS MEJA
// ==========================================


export const updateTableStatus = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const id = req.params.id as string;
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

    const table = await prisma.restaurantTable.findUnique({
      where: { id },
    });

    if (!table) {
      res.status(404).json({
        message: "Meja tidak ditemukan",
      });
      return;
    }

    const now = new Date();

    // Cek apakah masih ada sesi pelanggan yang aktif.
    const activeSession = await prisma.customerSession.findFirst({
      where: {
        tableId: id,
        status: "ACTIVE",
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    // Jangan izinkan meja dinonaktifkan saat sedang digunakan.
    if (status === "INACTIVE" && activeSession) {
      res.status(409).json({
        message:
          "Meja tidak bisa dinonaktifkan karena masih digunakan pelanggan.",
        isOccupied: true,
      });
      return;
    }

    const updatedTable = await prisma.restaurantTable.update({
      where: { id },
      data: { status },
    });

    const isOccupied =
      updatedTable.status === "ACTIVE" && activeSession !== null;

    try {
      getIO().emit("table:status-changed", {
        id: updatedTable.id,
        tableId: updatedTable.id,
        tableNumber: updatedTable.tableNumber,
        status: updatedTable.status,
        isOccupied,
        occupancyStatus:
          updatedTable.status === "INACTIVE"
            ? "INACTIVE"
            : isOccupied
              ? "OCCUPIED"
              : "AVAILABLE",
      });
    } catch (socketError) {
      console.error("SOCKET TABLE STATUS ERROR:", socketError);
    }

    res.status(200).json({
      message: "Status meja berhasil diperbarui",
      data: {
        ...updatedTable,
        isOccupied,
        occupancyStatus:
          updatedTable.status === "INACTIVE"
            ? "INACTIVE"
            : isOccupied
              ? "OCCUPIED"
              : "AVAILABLE",
      },
    });
  } catch (error: any) {
    console.error("UPDATE TABLE STATUS ERROR:", error);

    res.status(500).json({
      message: "Gagal mengubah status meja",
      error: error.message,
    });
  }
};


// ==========================================
// HAPUS MEJA
// ==========================================

export const deleteTable = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const id = req.params.id as string;

    if (!id) {
      res.status(400).json({
        message: "ID meja wajib diisi",
      });

      return;
    }

    const table = await prisma.restaurantTable.findUnique({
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

    await prisma.restaurantTable.delete({
      where: {
        id,
      },
    });

    try {
      getIO().emit("table:deleted", {
        id: table.id,
        tableNumber: table.tableNumber,
      });
    } catch (socketError) {
      console.error("SOCKET TABLE DELETE ERROR:", socketError);
    }

    res.status(200).json({
      message: "Meja berhasil dihapus",
    });
  } catch (error: any) {
    console.error("DELETE TABLE ERROR:", error);

    res.status(500).json({
      message: "Gagal menghapus meja",
      error: error.message,
    });
  }
};

// ==========================================
// VALIDASI QR MEJA
// ==========================================

export const validateTable = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const tableToken = req.params.tableToken as string;

    if (!tableToken) {
      res.status(400).json({
        success: false,
        message: "Table token wajib diisi",
      });

      return;
    }

    const table = await prisma.restaurantTable.findUnique({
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
  } catch (error: any) {
    console.error("VALIDATE TABLE ERROR:", error);

    res.status(500).json({
      success: false,
      message: "Gagal memvalidasi QR meja",
      error: error.message,
    });
  }
};
