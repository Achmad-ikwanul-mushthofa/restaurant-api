import { Request, Response } from "express";
import crypto from "crypto";

import { prisma } from "../utils/prisma";
import { createCustomerSessionSchema } from "../validations/customerSessionSchema";
import { getIO } from "../socket/socket";

const SESSION_DURATION_HOURS = 4;

// ==========================================
// GET SESI AKTIF PADA MEJA
// ==========================================

const getActiveSession = async (tableId: string) => {
  return prisma.customerSession.findFirst({
    where: {
      tableId,
      status: "ACTIVE",
      OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
    },
    include: {
      table: true,
    },
    orderBy: {
      createdAt: "desc",
    },
  });
};

// ==========================================
// SINKRONISASI STATUS PENGGUNAAN MEJA
// ==========================================

const emitTableOccupancy = async (
  tableId: string,
  tableNumber: number,
): Promise<void> => {
  const table = await prisma.restaurantTable.findUnique({
    where: { id: tableId },
    select: {
      id: true,
      tableNumber: true,
      status: true,
    },
  });

  if (!table) return;

  const now = new Date();

  const activeSession = await prisma.customerSession.findFirst({
    where: {
      tableId: table.id,
      status: "ACTIVE",
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    },
    orderBy: {
      createdAt: "desc",
    },
    select: {
      id: true,
      expiresAt: true,
    },
  });

  const isOccupied = table.status === "ACTIVE" && activeSession !== null;

  const occupancyStatus =
    table.status !== "ACTIVE"
      ? "INACTIVE"
      : isOccupied
        ? "OCCUPIED"
        : "AVAILABLE";

  const payload = {
    tableId: table.id,
    tableNumber: table.tableNumber ?? tableNumber,
    isOccupied,
    occupancyStatus,
  };

  try {
    const io = getIO();

    if (isOccupied && activeSession) {
      io.emit("table:occupied", {
        ...payload,
        sessionId: activeSession.id,
        expiresAt: activeSession.expiresAt,
        status: "OCCUPIED",
      });
    } else {
      io.emit("table:available", {
        ...payload,
        status: "AVAILABLE",
      });
    }
  } catch (error) {
    console.error("EMIT TABLE OCCUPANCY ERROR:", error);
  }
};

// ==========================================
// CREATE CUSTOMER SESSION
// ==========================================

export const createCustomerSession = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const validatedData = createCustomerSessionSchema.parse(req.body);

    const table = await prisma.restaurantTable.findUnique({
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

    // Pakai sesi yang sudah aktif jika meja masih digunakan.
    const existingSession = await getActiveSession(table.id);

    if (existingSession) {
      await emitTableOccupancy(
        existingSession.table.id,
        existingSession.table.tableNumber,
      );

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

    // Buat sesi baru dengan masa berlaku empat jam.
    const sessionToken = crypto.randomBytes(32).toString("hex");

    const expiresAt = new Date(
      Date.now() + SESSION_DURATION_HOURS * 60 * 60 * 1000,
    );

    const session = await prisma.customerSession.create({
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

    await emitTableOccupancy(session.table.id, session.table.tableNumber);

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
  } catch (error: any) {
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

// ==========================================
// GET CUSTOMER SESSION
// ==========================================

export const getCustomerSession = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const sessionToken = req.params.sessionToken as string;

    if (!sessionToken) {
      res.status(400).json({
        success: false,
        message: "Session token wajib diisi",
      });
      return;
    }

    const session = await prisma.customerSession.findUnique({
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

    // Tandai sesi sebagai EXPIRED jika batas waktunya terlewati.
    if (session.expiresAt && session.expiresAt.getTime() <= Date.now()) {
      const expiredSession = await prisma.customerSession.update({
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

      await emitTableOccupancy(
        expiredSession.table.id,
        expiredSession.table.tableNumber,
      );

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
  } catch (error: any) {
    console.error("GET CUSTOMER SESSION ERROR:", error);

    res.status(500).json({
      success: false,
      message: "Gagal mengambil customer session",
      error: error.message,
    });
  }
};

// ==========================================
// COMPLETE CUSTOMER SESSION OLEH CUSTOMER
// ==========================================

export const completeCustomerSession = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const sessionToken = req.params.sessionToken as string;

    if (!sessionToken) {
      res.status(400).json({
        success: false,
        message: "Session token wajib diisi",
      });
      return;
    }

    const session = await prisma.customerSession.findUnique({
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
      await prisma.customerSession.update({
        where: {
          id: session.id,
        },
        data: {
          status: "EXPIRED",
        },
      });

      await emitTableOccupancy(session.table.id, session.table.tableNumber);

      res.status(400).json({
        success: false,
        message: "Customer session sudah kedaluwarsa",
      });
      return;
    }

    const updatedSession = await prisma.customerSession.update({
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

    await emitTableOccupancy(
      updatedSession.table.id,
      updatedSession.table.tableNumber,
    );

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
  } catch (error: any) {
    console.error("COMPLETE CUSTOMER SESSION ERROR:", error);

    res.status(500).json({
      success: false,
      message: "Gagal menyelesaikan customer session",
      error: error.message,
    });
  }
};

// ==========================================
// COMPLETE CUSTOMER SESSION OLEH ADMIN
// Menggunakan sessionId, bukan sessionToken customer.
// Route wajib dilindungi autentikasi dan otorisasi admin.
// ==========================================

export const adminCompleteCustomerSession = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const sessionId = req.params.sessionId as string;

    if (!sessionId) {
      res.status(400).json({
        success: false,
        message: "ID sesi wajib diisi",
      });
      return;
    }

    const session = await prisma.customerSession.findUnique({
      where: {
        id: sessionId,
      },
      include: {
        table: true,
      },
    });

    if (!session) {
      res.status(404).json({
        success: false,
        message: "Sesi pelanggan tidak ditemukan",
      });
      return;
    }

    if (session.status !== "ACTIVE") {
      res.status(409).json({
        success: false,
        message: "Sesi pelanggan sudah tidak aktif",
        data: {
          sessionId: session.id,
          status: session.status,
        },
      });
      return;
    }

    // Jika sesi sudah kedaluwarsa, tandai EXPIRED.
    if (session.expiresAt && session.expiresAt.getTime() <= Date.now()) {
      const expiredSession = await prisma.customerSession.update({
        where: {
          id: session.id,
        },
        data: {
          status: "EXPIRED",
        },
      });

      await emitTableOccupancy(session.table.id, session.table.tableNumber);

      res.status(200).json({
        success: true,
        message: "Sesi sudah kedaluwarsa dan meja disinkronkan",
        data: {
          sessionId: expiredSession.id,
          status: expiredSession.status,
          tableId: session.table.id,
          tableNumber: session.table.tableNumber,
        },
      });
      return;
    }

    const updatedSession = await prisma.customerSession.update({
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

    // Meja hanya tersedia jika tidak ada sesi aktif lainnya.
    await emitTableOccupancy(
      updatedSession.table.id,
      updatedSession.table.tableNumber,
    );

    res.status(200).json({
      success: true,
      message: `Sesi meja ${updatedSession.table.tableNumber} berhasil diakhiri`,
      data: {
        sessionId: updatedSession.id,
        status: updatedSession.status,
        tableId: updatedSession.table.id,
        tableNumber: updatedSession.table.tableNumber,
      },
    });
  } catch (error: any) {
    console.error("ADMIN COMPLETE SESSION ERROR:", error);

    res.status(500).json({
      success: false,
      message: "Gagal mengakhiri sesi pelanggan",
      error: error.message,
    });
  }
};
