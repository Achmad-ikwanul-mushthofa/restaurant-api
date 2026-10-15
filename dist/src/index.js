"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const express_1 = __importDefault(require("express"));
const http_1 = __importDefault(require("http"));
const cors_1 = __importDefault(require("cors"));
const socket_1 = require("./socket/socket");
const auth_routes_1 = __importDefault(require("./routes/auth.routes"));
const menu_routes_1 = __importDefault(require("./routes/menu.routes"));
const orderRoutes_1 = __importDefault(require("./routes/orderRoutes"));
const paymentRoute_1 = __importDefault(require("./routes/paymentRoute"));
const customerRoutes_1 = __importDefault(require("./routes/customerRoutes"));
const customerSession_routes_1 = __importDefault(require("./routes/customerSession.routes"));
const reportRoute_1 = __importDefault(require("./routes/reportRoute"));
const reportadminCotrol_1 = __importDefault(require("./routes/reportadminCotrol"));
const table_routes_1 = __importDefault(require("./routes/table.routes"));
const app = (0, express_1.default)();
const server = http_1.default.createServer(app);
const PORT = Number(process.env.PORT) || 3000;
if (!process.env.JWT_SECRET) {
    console.warn("WARNING: JWT_SECRET belum dikonfigurasi");
}
else {
    console.log("JWT_SECRET TERBACA: YA");
}
app.use((0, cors_1.default)({
    origin: ["http://localhost:5173", "http://localhost:5174"],
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "x-session-token"],
    credentials: true,
}));
app.use(express_1.default.json());
app.use("/api/auth", auth_routes_1.default);
app.use("/api/menu", menu_routes_1.default);
app.use("/api/orders", orderRoutes_1.default);
app.use("/api/payments", paymentRoute_1.default);
app.use("/api/customers", customerRoutes_1.default);
app.use("/api/customer-sessions", customerSession_routes_1.default);
app.use("/api/reports", reportRoute_1.default);
app.use("/api/reports", reportadminCotrol_1.default);
app.use("/api/tables", table_routes_1.default);
app.get("/api/test", (_req, res) => {
    res.status(200).json({
        success: true,
        message: "Backend berhasil diakses",
    });
});
(0, socket_1.initSocket)(server);
server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
    console.log(`API: http://localhost:${PORT}`);
    console.log(`Socket.IO: http://localhost:${PORT}`);
});
