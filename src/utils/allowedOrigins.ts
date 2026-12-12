// ==========================================
// ALLOWED ORIGINS
// Dipakai bersama oleh CORS Express dan Socket.IO.
// Isi CORS_ORIGINS di .env / dashboard hosting, pisahkan dengan koma.
// Contoh: https://restoin-admin.vercel.app,https://restoin-customer.vercel.app
// ==========================================

export const allowedOrigins = (
  process.env.CORS_ORIGINS ?? "http://localhost:5173,http://localhost:5174"
)
  .split(",")
  .map((origin) => origin.trim().replace(/\/+$/, ""))
  .filter(Boolean);
