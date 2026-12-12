// Deklarasi tipe dirujuk langsung agar tetap terbaca walau compiler hanya diberi file entry (build Vercel).
/// <reference path="../types/midtrans-client.d.ts" />
import midtransClient from "midtrans-client";

const serverKey = process.env.MIDTRANS_SERVER_KEY;
const clientKey = process.env.MIDTRANS_CLIENT_KEY;

if (!serverKey || !clientKey) {
  throw new Error(
    "MIDTRANS_SERVER_KEY dan MIDTRANS_CLIENT_KEY wajib diisi di .env",
  );
}

export const snap = new midtransClient.Snap({
  isProduction: process.env.MIDTRANS_IS_PRODUCTION === "true",
  serverKey,
  clientKey,
});

const customerAppUrl = (
  process.env.CUSTOMER_APP_URL || "http://localhost:5174"
).replace(/\/$/, "");

const configuredFinishUrl =
  process.env.MIDTRANS_FINISH_URL || `${customerAppUrl}/payment/result`;

function buildFinishUrl(customerOrderId: string): string {
  const url = new URL(configuredFinishUrl);

  // Pastikan ID pesanan ikut terbawa saat kembali dari Midtrans.
  url.searchParams.set("orderId", customerOrderId);

  return url.toString();
}

export async function createSnapTransaction(
  midtransOrderId: string,
  grossAmount: number,
  customerOrderId?: string,
): Promise<{ token: string; redirect_url: string }> {
  if (!midtransOrderId.trim()) {
    throw new Error("Midtrans order ID wajib diisi");
  }

  if (!Number.isFinite(grossAmount) || grossAmount <= 0) {
    throw new Error("Nominal pembayaran tidak valid");
  }

  /*
   * Kompatibel dengan format transaksi yang sudah digunakan:
   * midtransOrderId = ORDER-${order.id}
   *
   * Jika format ID transaksi lu berbeda, kirim customerOrderId
   * secara eksplisit dari paymentController.
   */
  const databaseOrderId =
    customerOrderId?.trim() || midtransOrderId.replace(/^ORDER-/, "");

  if (!databaseOrderId) {
    throw new Error("ID pesanan database wajib diisi");
  }

  const transaction = await snap.createTransaction({
    transaction_details: {
      // ID transaksi di Midtrans tetap sama.
      order_id: midtransOrderId,
      gross_amount: Math.round(grossAmount),
    },
    callbacks: {
      finish: buildFinishUrl(databaseOrderId),
    },
  });

  return {
    token: transaction.token,
    redirect_url: transaction.redirect_url,
  };
}
