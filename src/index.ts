import "dotenv/config";
// Harus sebelum import lain: merapikan spasi/Tab di nilai env.
import "./utils/trimEnv";

import express, { type ErrorRequestHandler } from "express";
import http from "node:http";
import cors from "cors";

import { initSocket } from "./socket/socket";
import { allowedOrigins } from "./utils/allowedOrigins";

import authRoutes from "./routes/auth.routes";
import menuRoutes from "./routes/menu.routes";
import orderRoutes from "./routes/orderRoutes";
import paymentRoutes from "./routes/paymentRoute";
import customerRoutes from "./routes/customerRoutes";
import customerSessionRoutes from "./routes/customerSession.routes";
import reportRoute from "./routes/reportRoute";
import reportsRoute from "./routes/reportadminCotrol";
import tableRoutes from "./routes/table.routes";

// ==========================================
// INISIALISASI SERVER
// ==========================================

const app = express();

const PORT = Number(process.env.PORT) || 3000;

// ==========================================
// VALIDASI ENVIRONMENT
// ==========================================

const jwtSecret = process.env.JWT_SECRET;

if (!jwtSecret) {
  throw new Error(
    "JWT_SECRET wajib diisi di file .env sebelum backend dijalankan.",
  );
}

// ==========================================
// CORS
// ==========================================

// Daftar origin diambil dari CORS_ORIGINS (lihat utils/allowedOrigins.ts).

app.disable("x-powered-by");

app.use(
  cors({
    origin(origin, callback) {
      // Izinkan request tanpa Origin, misalnya dari curl.
      if (!origin) {
        callback(null, true);
        return;
      }

      const normalizedOrigin = origin.replace(/\/+$/, "");

      if (allowedOrigins.includes(normalizedOrigin)) {
        callback(null, true);
        return;
      }

      callback(new Error("Origin tidak diizinkan oleh kebijakan CORS."));
    },

    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],

    allowedHeaders: ["Content-Type", "Authorization", "x-session-token"],

    credentials: true,
  }),
);

// ==========================================
// BODY PARSER
// ==========================================

// Foto Base64 berukuran 2 MB bisa menjadi sekitar 2,7 MB
// setelah dikonversi menjadi string Base64.
// Batas 5 MB memberi ruang untuk payload tersebut.
app.use(express.json({ limit: "5mb" }));

app.use(
  express.urlencoded({
    extended: true,
    limit: "5mb",
  }),
);

// ==========================================
// TEST ENDPOINT
// GET /api/test
// ==========================================

app.get("/api/test", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "Backend berhasil diakses",
  });
});

// ==========================================
// API ROUTES
// ==========================================

app.use("/api/auth", authRoutes);

app.use("/api/menu", menuRoutes);

app.use("/api/orders", orderRoutes);

app.use("/api/payments", paymentRoutes);

app.use("/api/customers", customerRoutes);

app.use("/api/customer-sessions", customerSessionRoutes);

app.use("/api/reports", reportRoute);

app.use("/api/reports", reportsRoute);

app.use("/api/tables", tableRoutes);

// ==========================================
// 404 - ENDPOINT TIDAK DITEMUKAN
// ==========================================

app.use((_req, res) => {
  res.status(404).json({
    success: false,
    message: "Endpoint tidak ditemukan.",
  });
});

// ==========================================
// GLOBAL ERROR HANDLER
// Harus ditempatkan setelah semua routes.
// ==========================================

const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  // Error CORS
  if (err instanceof Error && err.message.includes("kebijakan CORS")) {
    res.status(403).json({
      success: false,
      message: err.message,
    });
    return;
  }

  // JSON tidak valid
  if (err instanceof SyntaxError && "body" in err) {
    res.status(400).json({
      success: false,
      message: "Format JSON request tidak valid.",
    });
    return;
  }

  // Payload terlalu besar
  if (
    typeof err === "object" &&
    err !== null &&
    "type" in err &&
    err.type === "entity.too.large"
  ) {
    res.status(413).json({
      success: false,
      message: "Ukuran data terlalu besar. Coba gunakan foto yang lebih kecil.",
    });
    return;
  }

  // Error lainnya
  console.error("Unhandled API error:", err);

  res.status(500).json({
    success: false,
    message: "Terjadi kesalahan pada server.",
  });
};

app.use(errorHandler);

// ==========================================
// SOCKET.IO DAN START SERVER
// Di Vercel (env VERCEL terisi) aplikasi diekspor dan dijalankan
// sebagai Vercel Function, jadi server dan Socket.IO tidak dinyalakan.
// Frontend lalu memakai refresh berkala (VITE_USE_SOCKET=false).
// ==========================================

if (!process.env.VERCEL) {
  const server = http.createServer(app);

  initSocket(server);

  server.listen(PORT, () => {
    console.log("----------------------------------------");
    console.log(" RestoInnApp Backend");
    console.log("----------------------------------------");
    console.log(`Backend berjalan di port ${PORT}`);
    console.log(`API      : http://localhost:${PORT}`);
    console.log(`Socket.IO: http://localhost:${PORT}`);
    console.log(`CORS aktif untuk: ${allowedOrigins.join(", ")}`);
    console.log("----------------------------------------");
  });
}

export default app;
