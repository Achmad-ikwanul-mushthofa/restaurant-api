import { z } from "zod";

export const createPaymentSchema = z.object({
  orderId: z.string().trim().min(1, "ID order wajib diisi"),

  amount: z
    .number({
      error: "Nominal pembayaran harus berupa angka",
    })
    .finite("Nominal pembayaran harus berupa angka yang valid")
    .positive("Nominal pembayaran harus lebih dari 0"),

  method: z.enum(["CASH", "QRIS", "TRANSFER", "MIDTRANS"], {
    error: "Metode pembayaran tidak valid",
  }),
});

export type CreatePaymentInput = z.infer<typeof createPaymentSchema>;
