import { z } from "zod";

export const createOrderSchema = z.object({
  items: z
    .array(
      z.object({
        menuItemId: z.string().trim().min(1, "ID menu wajib diisi"),

        quantity: z
          .number()
          .int("Jumlah pesanan harus berupa bilangan bulat")
          .positive("Jumlah pesanan harus lebih dari 0"),

        notes: z
          .string()
          .trim()
          .max(500, "Catatan maksimal 500 karakter")
          .optional()
          .nullable(),
      }),
    )
    .min(1, "Minimal satu menu harus dipilih")
    .max(100, "Maksimal 100 item menu dalam satu pesanan"),

  customerId: z
    .string()
    .trim()
    .min(1, "ID pelanggan tidak valid")
    .optional()
    .nullable(),

  sessionToken: z
    .string()
    .trim()
    .min(1, "Token sesi tidak valid")
    .optional()
    .nullable(),

  tableNumber: z
    .number()
    .int("Nomor meja harus berupa bilangan bulat")
    .positive("Nomor meja harus lebih dari 0")
    .optional()
    .nullable(),

  orderType: z.enum(["DINE_IN", "TAKEAWAY", "DELIVERY"]).default("DINE_IN"),

  note: z
    .string()
    .trim()
    .max(1000, "Catatan pesanan maksimal 1000 karakter")
    .optional()
    .nullable(),
});

export type CreateOrderInput = z.infer<typeof createOrderSchema>;
