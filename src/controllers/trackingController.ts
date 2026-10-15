import { Request, Response } from "express";
import { prisma } from "../utils/prisma";

// ==========================================
// HELPER: VALIDASI SESI CUSTOMER
//
// Customer hanya boleh mengakses pesanan selama
// sesi masih ACTIVE dan belum kedaluwarsa.
//
// Sesi COMPLETED atau EXPIRED tidak diperbolehkan
// mengakses tracking, daftar pesanan, atau invoice.
// ==========================================

async function findValidCustomerSession(sessionToken: string) {
  const session = await prisma.customerSession.findUnique({
    where: {
      sessionToken,
    },
    select: {
      id: true,
      status: true,
      expiresAt: true,
    },
  });

  if (!session) {
    return null;
  }

  if (session.status !== "ACTIVE") {
    return null;
  }

  if (session.expiresAt !== null && session.expiresAt.getTime() <= Date.now()) {
    return null;
  }

  return session;
}

// ==========================================
// HELPER: AMBIL TOKEN SESI DARI HEADER
// ==========================================

function getSessionToken(req: Request): string {
  const rawToken = req.headers["x-session-token"];

  return typeof rawToken === "string" ? rawToken.trim() : "";
}

// ==========================================
// CUSTOMER: TRACKING SATU PESANAN
//
// GET /api/orders/customer/:orderId
// Header: x-session-token
//
// Pesanan harus merupakan milik sesi yang
// tokennya sedang digunakan.
// ==========================================

export const getCustomerOrderTracking = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const rawOrderId: unknown = req.params.orderId;

    const orderId = typeof rawOrderId === "string" ? rawOrderId.trim() : "";

    const sessionToken = getSessionToken(req);

    if (!orderId) {
      res.status(400).json({
        success: false,
        message: "Order ID tidak valid",
      });
      return;
    }

    if (!sessionToken) {
      res.status(401).json({
        success: false,
        message: "Token sesi tidak ditemukan. Silakan scan QR kembali.",
      });
      return;
    }

    const session = await findValidCustomerSession(sessionToken);

    if (!session) {
      res.status(401).json({
        success: false,
        message: "Sesi customer sudah berakhir. Silakan scan QR kembali.",
        code: "CUSTOMER_SESSION_ENDED",
      });
      return;
    }

    // PENTING:
    // Filter berdasarkan ID pesanan DAN ID sesi.
    // Jangan mencari pesanan berdasarkan orderId saja.
    const order = await prisma.order.findFirst({
      where: {
        id: orderId,
        customerSessionId: session.id,
      },
      include: {
        orderItems: {
          include: {
            menuItem: {
              select: {
                name: true,
              },
            },
          },
        },
        payment: {
          select: {
            id: true,
            amount: true,
            payAmount: true,
            changeAmount: true,
            method: true,
            status: true,
            paidAt: true,
            transactionId: true,
            paymentType: true,
          },
        },
        statusHistory: {
          orderBy: {
            changedAt: "asc",
          },
          select: {
            status: true,
            changedAt: true,
            note: true,
          },
        },
      },
    });

    if (!order) {
      // Gunakan pesan umum agar tidak membocorkan apakah
      // pesanan milik sesi customer lain memang ada.
      res.status(404).json({
        success: false,
        message: "Pesanan tidak ditemukan atau tidak dapat diakses",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Tracking pesanan berhasil diambil",
      data: {
        id: order.id,
        orderNumber: order.orderNumber,
        orderType: order.orderType,
        status: order.status,
        paymentStatus: order.paymentStatus,
        subtotal: order.subtotal,
        tax: order.tax,
        serviceCharge: order.serviceCharge,
        discount: order.discount,
        totalPrice: order.totalPrice,
        note: order.note,
        createdAt: order.createdAt,
        updatedAt: order.updatedAt,

        orderItems: order.orderItems.map((item) => ({
          id: item.id,
          menuItemId: item.menuItemId,
          name: item.menuItem.name,
          quantity: item.quantity,
          price: item.price,
          notes: item.notes,
          menuItem: {
            name: item.menuItem.name,
          },
        })),

        payment: order.payment,
        statusHistory: order.statusHistory,
      },
    });
  } catch (error: unknown) {
    console.error("TRACKING ORDER ERROR:", error);

    res.status(500).json({
      success: false,
      message: "Gagal mengambil tracking pesanan",
    });
  }
};

// ==========================================
// CUSTOMER: SEMUA PESANAN MILIK SESI
//
// GET /api/orders/customer-session/orders
// Header: x-session-token
//
// Digunakan oleh halaman Pesanan dan Riwayat.
// Hanya pesanan dari sesi aktif yang dikembalikan.
// ==========================================

export const getCustomerSessionOrders = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const sessionToken = getSessionToken(req);

    if (!sessionToken) {
      res.status(401).json({
        success: false,
        message: "Token sesi tidak ditemukan. Silakan scan QR kembali.",
      });
      return;
    }

    const session = await findValidCustomerSession(sessionToken);

    if (!session) {
      res.status(401).json({
        success: false,
        message: "Sesi customer sudah berakhir. Silakan scan QR kembali.",
        code: "CUSTOMER_SESSION_ENDED",
      });
      return;
    }

    // Setiap query hanya mengambil pesanan milik sesi ini.
    const orders = await prisma.order.findMany({
      where: {
        customerSessionId: session.id,
      },
      include: {
        orderItems: {
          include: {
            menuItem: {
              select: {
                name: true,
              },
            },
          },
        },
        payment: {
          select: {
            status: true,
            method: true,
            paidAt: true,
            transactionId: true,
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    res.status(200).json({
      success: true,
      message: "Daftar pesanan customer berhasil diambil",
      data: {
        orders: orders.map((order) => ({
          id: order.id,
          orderNumber: order.orderNumber,
          orderType: order.orderType,
          status: order.status,
          paymentStatus: order.paymentStatus,
          subtotal: order.subtotal,
          tax: order.tax,
          serviceCharge: order.serviceCharge,
          discount: order.discount,
          totalPrice: order.totalPrice,
          note: order.note,
          createdAt: order.createdAt,
          updatedAt: order.updatedAt,

          orderItems: order.orderItems.map((item) => ({
            id: item.id,
            menuItemId: item.menuItemId,
            name: item.menuItem.name,
            quantity: item.quantity,
            price: item.price,
            notes: item.notes,
            menuItem: {
              name: item.menuItem.name,
            },
          })),

          payment: order.payment,
        })),
      },
    });
  } catch (error: unknown) {
    console.error("GET CUSTOMER SESSION ORDERS ERROR:", error);

    res.status(500).json({
      success: false,
      message: "Gagal mengambil daftar pesanan customer",
    });
  }
};
