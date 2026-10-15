import { Request, Response } from "express";
import { PaymentStatus, Prisma } from "@prisma/client";

import { prisma } from "../utils/prisma";
import { createPaymentSchema } from "../validations/paymentSchema";
import { emitPaymentCreated } from "../socket/payment.socket";
import { createSnapTransaction, snap } from "../services/midtrans";
import { getIO } from "../socket/socket";

// ======================================================
// TYPES & HELPERS
// ======================================================

type MidtransStatusResponse = {
  order_id: string;
  transaction_status: string;
  gross_amount: string;
  transaction_id?: string;
  payment_type?: string;
  fraud_status?: string;
};

type SnapTransactionClient = {
  transaction: {
    status: (orderId: string) => Promise<MidtransStatusResponse>;
  };
};

function mapMidtransStatus(
  transactionStatus: string,
  fraudStatus?: string,
): PaymentStatus | null {
  const status = transactionStatus.toLowerCase();
  const fraud = fraudStatus?.toLowerCase();

  if (status === "settlement") {
    return PaymentStatus.PAID;
  }

  // Capture hanya dianggap berhasil jika fraud status diterima.
  if (status === "capture" && fraud === "accept") {
    return PaymentStatus.PAID;
  }

  if (status === "pending") {
    return PaymentStatus.UNPAID;
  }

  if (status === "expire") {
    return PaymentStatus.EXPIRED;
  }

  if (status === "cancel" || status === "deny") {
    return PaymentStatus.FAILED;
  }

  if (status === "refund" || status === "partial_refund") {
    return PaymentStatus.REFUNDED;
  }

  // Jangan menebak status yang belum dikenal.
  return null;
}

function emitPaymentUpdated(data: {
  orderId: string;
  orderNumber: string;
  paymentStatus: PaymentStatus;
  orderStatus: string;
  paymentId: string;
  transactionId: string | null;
  paidAt: Date | null;
}) {
  try {
    getIO().emit("payment:updated", data);
  } catch (error) {
    console.error("PAYMENT SOCKET ERROR:", error);
  }
}

// ======================================================
// CREATE MANUAL PAYMENT
// Pembayaran manual oleh petugas/admin
// ======================================================

export const createPayment = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const validatedData = createPaymentSchema.parse(req.body);
    const userId = (req as any).user?.userId;

    if (!userId) {
      res.status(401).json({
        message: "User tidak terautentikasi",
      });
      return;
    }

    const user = await prisma.user.findFirst({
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

    const order = await prisma.order.findUnique({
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

    if (
      order.paymentStatus === "REFUNDED" ||
      order.paymentStatus === "FAILED" ||
      order.paymentStatus === "EXPIRED"
    ) {
      res.status(400).json({
        message: "Status pembayaran order tidak valid untuk pembayaran baru",
      });
      return;
    }

    if (validatedData.method === "MIDTRANS") {
      res.status(400).json({
        message:
          "Gunakan endpoint integrasi Midtrans. Status pembayaran harus diverifikasi terlebih dahulu.",
      });
      return;
    }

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

    const changeAmount =
      validatedData.method === "CASH" ? paymentAmount - totalPrice : 0;

    const result = await prisma.$transaction(async (tx) => {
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

      const payment = await tx.payment.create({
        data: {
          orderId: order.id,
          amount: totalPrice,
          payAmount: paymentAmount,
          changeAmount,
          method: validatedData.method,
          status: PaymentStatus.PAID,
          receivedById: user.id,
          paidAt: new Date(),
        },
      });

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

    emitPaymentCreated(result);

    res.status(201).json({
      message: "Pembayaran berhasil dicatat",
      data: result,
    });
  } catch (error: unknown) {
    console.error("CREATE PAYMENT ERROR:", error);

    if (error instanceof Error && error.message === "PAYMENT_CONFLICT") {
      res.status(409).json({
        message: "Order sudah dibayar, dibatalkan, atau sedang diproses",
      });
      return;
    }

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      res.status(409).json({
        message: "Pembayaran untuk order ini sudah tercatat",
      });
      return;
    }

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2025"
    ) {
      res.status(404).json({
        message: "Data order atau customer tidak ditemukan",
      });
      return;
    }

    if (
      typeof error === "object" &&
      error !== null &&
      "name" in error &&
      error.name === "ZodError"
    ) {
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

// ======================================================
// CREATE MIDTRANS SNAP PAYMENT
// ======================================================

export const createSnapPayment = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const rawOrderId: unknown = req.body?.orderId;

    const orderId = typeof rawOrderId === "string" ? rawOrderId.trim() : "";

    if (!orderId) {
      res.status(400).json({
        message: "Order ID wajib diisi",
      });
      return;
    }

    const order = await prisma.order.findUnique({
      where: {
        id: orderId,
      },
      include: {
        payment: true,
      },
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

    if (
      order.paymentStatus === "PAID" ||
      order.payment?.status === PaymentStatus.PAID
    ) {
      res.status(409).json({
        message: "Order ini sudah dibayar",
      });
      return;
    }

    // Jangan sampai transaksi manual ditimpa oleh Snap.
    if (order.payment && order.payment.method !== "MIDTRANS") {
      res.status(409).json({
        message: "Order sudah memiliki metode pembayaran lain",
      });
      return;
    }

    if (
      order.paymentStatus === "REFUNDED" ||
      order.paymentStatus === "FAILED" ||
      order.paymentStatus === "EXPIRED"
    ) {
      res.status(400).json({
        message: "Status pembayaran order tidak valid",
      });
      return;
    }

    const amount = Number(order.totalPrice);

    if (!Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({
        message: "Total pembayaran tidak valid",
      });
      return;
    }

    const midtransOrderId = `ORDER-${order.id}`;

    const snapTransaction = await createSnapTransaction(
      midtransOrderId,
      Number(order.totalPrice),
      order.id, // ID pesanan database yang dipakai frontend
    );

    const payment = await prisma.payment.upsert({
      where: {
        orderId: order.id,
      },
      create: {
        orderId: order.id,
        amount,
        payAmount: 0,
        changeAmount: 0,
        method: "MIDTRANS",
        status: PaymentStatus.UNPAID,
        midtransOrderId,
        midtransToken: snapTransaction.token,
      },
      update: {
        midtransOrderId,
        midtransToken: snapTransaction.token,
        method: "MIDTRANS",
        amount,
        status: PaymentStatus.UNPAID,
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
  } catch (error: unknown) {
    console.error("CREATE SNAP PAYMENT ERROR:", error);

    res.status(500).json({
      message: "Gagal membuat transaksi Midtrans",
    });
  }
};

// ======================================================
// CHECK SNAP PAYMENT STATUS
// Dipanggil customer setelah kembali dari Midtrans.
// Tidak membutuhkan ngrok.
// ======================================================

export const checkSnapPaymentStatus = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    // Normalisasi parameter agar aman terhadap tipe Express.
    const rawOrderId: unknown = req.params.orderId;
    const orderId = typeof rawOrderId === "string" ? rawOrderId.trim() : "";

    const rawSessionToken = req.headers["x-session-token"];
    const sessionToken =
      typeof rawSessionToken === "string" ? rawSessionToken.trim() : "";

    if (!orderId || !sessionToken) {
      res.status(400).json({
        success: false,
        message: "Order ID dan token sesi wajib diisi",
      });
      return;
    }

    // Pesanan harus benar-benar milik sesi customer yang meminta.
    const order = await prisma.order.findUnique({
      where: {
        id: orderId,
      },
      include: {
        customerSession: true,
        payment: true,
      },
    });

    if (!order) {
      res.status(404).json({
        success: false,
        message: "Pesanan tidak ditemukan",
      });
      return;
    }

    const session = order.customerSession;

    if (
      !session ||
      session.sessionToken !== sessionToken ||
      (session.status !== "ACTIVE" && session.status !== "COMPLETED") ||
      (session.expiresAt !== null && session.expiresAt.getTime() <= Date.now())
    ) {
      res.status(401).json({
        success: false,
        message: "Sesi customer tidak valid atau sudah berakhir",
      });
      return;
    }

    const payment = order.payment;

    if (!payment || payment.method !== "MIDTRANS" || !payment.midtransOrderId) {
      res.status(404).json({
        success: false,
        message: "Transaksi Midtrans untuk pesanan ini tidak ditemukan",
      });
      return;
    }

    // Jika sudah PAID di kedua tempat, kembalikan status tanpa
    // memanggil Midtrans lagi.
    if (
      order.paymentStatus === PaymentStatus.PAID &&
      payment.status === PaymentStatus.PAID
    ) {
      res.status(200).json({
        success: true,
        data: {
          orderId: order.id,
          paymentStatus: PaymentStatus.PAID,
          orderStatus: order.status,
          transactionStatus: "settlement",
        },
      });
      return;
    }

    // Minta status transaksi langsung dari Midtrans.
    const midtransClient = snap as unknown as SnapTransactionClient;

    let transaction: MidtransStatusResponse;

    try {
      transaction = await midtransClient.transaction.status(
        payment.midtransOrderId,
      );
    } catch (midtransError: unknown) {
      // Jangan pura-pura berhasil jika Midtrans belum bisa diverifikasi.
      console.error("MIDTRANS STATUS CHECK ERROR:", midtransError);

      res.status(502).json({
        success: false,
        message:
          "Belum dapat mengambil status transaksi dari Midtrans. Silakan coba kembali.",
      });
      return;
    }

    // Pastikan ID transaksi dan nominal cocok dengan data tersimpan.
    if (
      transaction.order_id !== payment.midtransOrderId ||
      !Number.isFinite(Number(transaction.gross_amount)) ||
      Math.round(Number(transaction.gross_amount)) !==
        Math.round(Number(payment.amount))
    ) {
      console.error("MIDTRANS TRANSACTION MISMATCH:", {
        expectedOrderId: payment.midtransOrderId,
        receivedOrderId: transaction.order_id,
        expectedAmount: payment.amount,
        receivedAmount: transaction.gross_amount,
      });

      res.status(400).json({
        success: false,
        message: "Data transaksi Midtrans tidak cocok",
      });
      return;
    }

    const midtransStatus = transaction.transaction_status.toLowerCase();

    const nextStatus = mapMidtransStatus(
      midtransStatus,
      transaction.fraud_status,
    );

    if (!nextStatus) {
      // Misalnya capture dengan fraud status challenge.
      // Tidak boleh dianggap sebagai pembayaran berhasil.
      res.status(200).json({
        success: true,
        message: "Pembayaran masih menunggu konfirmasi",
        data: {
          orderId: order.id,
          paymentStatus: order.paymentStatus,
          orderStatus: order.status,
          transactionStatus: midtransStatus,
        },
      });
      return;
    }

    const result = await prisma.$transaction(async (tx) => {
      const currentPayment = await tx.payment.findUnique({
        where: {
          orderId: order.id,
        },
      });

      if (!currentPayment) {
        throw new Error("PAYMENT_RECORD_NOT_FOUND");
      }

      let finalStatus: PaymentStatus = nextStatus;

      // Jangan biarkan respons status lama menurunkan PAID.
      if (
        currentPayment.status === PaymentStatus.PAID &&
        finalStatus !== PaymentStatus.REFUNDED
      ) {
        finalStatus = PaymentStatus.PAID;
      }

      // Refund tidak boleh berubah kembali menjadi PAID karena
      // pemeriksaan status transaksi yang terlambat.
      if (currentPayment.status === PaymentStatus.REFUNDED) {
        finalStatus = PaymentStatus.REFUNDED;
      }

      const updatedPayment = await tx.payment.update({
        where: {
          orderId: order.id,
        },
        data: {
          status: finalStatus,
          transactionId:
            transaction.transaction_id ?? currentPayment.transactionId,
          paymentType: transaction.payment_type ?? currentPayment.paymentType,
          paidAt:
            finalStatus === PaymentStatus.PAID
              ? (currentPayment.paidAt ?? new Date())
              : currentPayment.paidAt,
          ...(finalStatus === PaymentStatus.PAID
            ? {
                payAmount: Number(currentPayment.amount),
                changeAmount: 0,
              }
            : {}),
        },
      });

      const updatedOrder = await tx.order.update({
        where: {
          id: order.id,
        },
        data: {
          paymentStatus: finalStatus,
        },
        select: {
          id: true,
          orderNumber: true,
          status: true,
          paymentStatus: true,
        },
      });

      return {
        payment: updatedPayment,
        order: updatedOrder,
      };
    });

    // Status database sudah berhasil diperbarui.
    // Event ini dapat digunakan admin/customer yang memasang listener.
    emitPaymentUpdated({
      orderId: result.order.id,
      orderNumber: result.order.orderNumber,
      paymentStatus: result.order.paymentStatus,
      orderStatus: result.order.status,
      paymentId: result.payment.id,
      transactionId: result.payment.transactionId,
      paidAt: result.payment.paidAt,
    });

    res.status(200).json({
      success: true,
      message: "Status pembayaran berhasil diperiksa",
      data: {
        orderId: result.order.id,
        paymentStatus: result.order.paymentStatus,
        orderStatus: result.order.status,
        transactionStatus: midtransStatus,
      },
    });
  } catch (error: unknown) {
    console.error("CHECK SNAP PAYMENT STATUS ERROR:", error);

    res.status(500).json({
      success: false,
      message: "Gagal memeriksa status pembayaran",
    });
  }
};
