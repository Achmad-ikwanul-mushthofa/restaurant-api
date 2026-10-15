import { Request, Response } from "express";
import { prisma } from "../utils/prisma";
import { snap } from "../services/midtrans";
import { getIO } from "../socket/socket";

type MidtransTransactionStatus = {
  order_id: string;
  transaction_id?: string;
  transaction_status: string;
  fraud_status?: string;
  gross_amount: string;
  payment_type?: string;
};
type MidtransNotificationClient = {
  transaction: {
    notification: (payload: unknown) => Promise<MidtransTransactionStatus>;
  };
};

function mapMidtransStatus(
  transactionStatus: string,
  fraudStatus?: string,
): "UNPAID" | "PAID" | "FAILED" | "EXPIRED" | "REFUNDED" | null {
  const status = transactionStatus.toLowerCase();
  const fraud = fraudStatus?.toLowerCase();

  if (status === "settlement") {
    return "PAID";
  }

  if (status === "capture") {
    return fraud === "accept" ? "PAID" : null;
  }

  if (status === "pending") {
    return "UNPAID";
  }

  if (status === "expire" || status === "expired") {
    return "EXPIRED";
  }

  if (status === "cancel" || status === "deny") {
    return "FAILED";
  }

  if (status === "refund" || status === "partial_refund") {
    return "REFUNDED";
  }

  // Status yang belum ditangani tidak boleh mengubah database.
  return null;
}

export const handleMidtransNotification = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    if (!req.body || typeof req.body !== "object") {
      res.status(400).json({
        message: "Payload notifikasi Midtrans tidak valid",
      });
      return;
    }

    /*
     * SDK Midtrans memverifikasi notifikasi dengan mengambil
     * status transaksi dari Midtrans. Jangan percaya callback
     * frontend sebagai bukti pembayaran.
     */
  const midtransClient = snap as unknown as MidtransNotificationClient;

  const transaction = await midtransClient.transaction.notification(req.body);
    const midtransOrderId = transaction.order_id;
    const grossAmount = Number(transaction.gross_amount);

    if (!midtransOrderId || !Number.isFinite(grossAmount) || grossAmount <= 0) {
      res.status(400).json({
        message: "Data transaksi Midtrans tidak valid",
      });
      return;
    }

    // Cari catatan pembayaran berdasarkan ID transaksi Midtrans.
    const payment = await prisma.payment.findFirst({
      where: {
        midtransOrderId,
        method: "MIDTRANS",
      },
      include: {
        order: {
          select: {
            id: true,
            orderNumber: true,
            status: true,
            paymentStatus: true,
            totalPrice: true,
          },
        },
      },
    });

    if (!payment) {
      console.error("MIDTRANS PAYMENT NOT FOUND:", midtransOrderId);

      // Data belum ada di database; biarkan Midtrans mencoba lagi.
      res.status(404).json({
        message: "Pembayaran untuk transaksi ini tidak ditemukan",
      });
      return;
    }

    // Cegah transaksi yang nominalnya tidak sesuai dengan tagihan.
    if (Math.round(grossAmount) !== Math.round(Number(payment.amount))) {
      console.error("MIDTRANS AMOUNT MISMATCH:", {
        midtransOrderId,
        expected: payment.amount,
        received: grossAmount,
      });

      res.status(400).json({
        message: "Nominal transaksi tidak cocok",
      });
      return;
    }

    // Pastikan order_id milik Midtrans terhubung ke order yang benar.
    if (payment.order.id.trim() === "") {
      res.status(400).json({
        message: "Order terkait transaksi tidak valid",
      });
      return;
    }

    const nextStatus = mapMidtransStatus(
      transaction.transaction_status,
      transaction.fraud_status,
    );

    if (!nextStatus) {
      // Contoh: capture dengan fraud_status challenge.
      // Tidak boleh dianggap telah dibayar.
      res.status(200).json({
        message: "Notifikasi diterima; status belum mengonfirmasi pembayaran",
      });
      return;
    }

    const result = await prisma.$transaction(async (tx) => {
      const currentPayment = await tx.payment.findUnique({
        where: {
          orderId: payment.orderId,
        },
      });

      if (!currentPayment) {
        throw new Error("PAYMENT_RECORD_NOT_FOUND");
      }

      let finalStatus = nextStatus;

      // Cegah notifikasi lama mengubah PAID kembali menjadi UNPAID,
      // FAILED, atau EXPIRED. Refund tetap boleh mengubah statusnya.
      if (currentPayment.status === "PAID" && nextStatus !== "REFUNDED") {
        finalStatus = "PAID";
      }

      // Pembayaran yang sudah direfund tidak boleh kembali menjadi PAID
      // akibat notifikasi transaksi lama.
      if (currentPayment.status === "REFUNDED") {
        finalStatus = "REFUNDED";
      }

      const paidAt =
        finalStatus === "PAID"
          ? (currentPayment.paidAt ?? new Date())
          : finalStatus === "REFUNDED"
            ? currentPayment.paidAt
            : null;

      const updatedPayment = await tx.payment.update({
        where: {
          orderId: payment.orderId,
        },
        data: {
          status: finalStatus,
          transactionId:
            transaction.transaction_id ?? currentPayment.transactionId,
          paymentType: transaction.payment_type ?? currentPayment.paymentType,
          paidAt,
          ...(finalStatus === "PAID"
            ? {
                payAmount: Number(payment.amount),
                changeAmount: 0,
              }
            : {}),
        },
      });

      const updatedOrder = await tx.order.update({
        where: {
          id: payment.orderId,
        },
        data: {
          paymentStatus: finalStatus,
        },
        select: {
          id: true,
          orderNumber: true,
          status: true,
          paymentStatus: true,
          totalPrice: true,
          updatedAt: true,
        },
      });

      return {
        payment: updatedPayment,
        order: updatedOrder,
      };
    });

    // Event dikirim setelah database berhasil diperbarui.
    // Kegagalan socket tidak boleh membatalkan hasil webhook.
    try {
      getIO().emit("payment:updated", {
        orderId: result.order.id,
        orderNumber: result.order.orderNumber,
        paymentStatus: result.order.paymentStatus,
        orderStatus: result.order.status,
        paymentId: result.payment.id,
        transactionId: result.payment.transactionId,
        paidAt: result.payment.paidAt,
      });
    } catch (socketError) {
      console.error("MIDTRANS SOCKET EMIT ERROR:", socketError);
    }

    res.status(200).json({
      message: "Notifikasi Midtrans berhasil diproses",
    });
  } catch (error: unknown) {
    console.error("MIDTRANS WEBHOOK ERROR:", error);

    res.status(500).json({
      message: "Gagal memproses notifikasi Midtrans",
    });
  }
};
