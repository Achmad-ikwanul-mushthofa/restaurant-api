"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.snap = void 0;
exports.createSnapTransaction = createSnapTransaction;
const midtrans_client_1 = __importDefault(require("midtrans-client"));
const serverKey = process.env.MIDTRANS_SERVER_KEY;
const clientKey = process.env.MIDTRANS_CLIENT_KEY;
if (!serverKey || !clientKey) {
    throw new Error("MIDTRANS_SERVER_KEY dan MIDTRANS_CLIENT_KEY wajib diisi di .env");
}
exports.snap = new midtrans_client_1.default.Snap({
    isProduction: process.env.MIDTRANS_IS_PRODUCTION === "true",
    serverKey,
    clientKey,
});
async function createSnapTransaction(orderId, grossAmount) {
    if (!orderId.trim()) {
        throw new Error("Order ID wajib diisi");
    }
    if (!Number.isFinite(grossAmount) || grossAmount <= 0) {
        throw new Error("Nominal pembayaran tidak valid");
    }
    const transaction = await exports.snap.createTransaction({
        transaction_details: {
            order_id: orderId,
            gross_amount: Math.round(grossAmount),
        },
    });
    return {
        token: transaction.token,
        redirect_url: transaction.redirect_url,
    };
}
