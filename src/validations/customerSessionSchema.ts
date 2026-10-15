import { z } from "zod";

export const createCustomerSessionSchema = z.object({
  tableToken: z.string().trim().min(1, "Table token wajib diisi"),
});

export type CreateCustomerSessionInput = z.infer<
  typeof createCustomerSessionSchema
>;
