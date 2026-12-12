// Nilai yang ditempel ke dashboard hosting kadang membawa spasi/Tab di awal atau akhir,
// misalnya kunci Midtrans atau CUSTOMER_APP_URL. Dirapikan di sini sebelum modul lain membacanya,
// jadi file ini harus di-import paling awal di src/index.ts.
for (const [key, value] of Object.entries(process.env)) {
  if (typeof value === "string" && value !== value.trim()) {
    process.env[key] = value.trim();
  }
}

export {};
