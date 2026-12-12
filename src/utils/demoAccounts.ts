// Akun demo yang login-nya ditulis di README dan CV. Akun ini dikunci supaya
// pengunjung demo tidak bisa menghapus atau mengubahnya dan membuat orang
// berikutnya tidak bisa login. Atur lewat DEMO_LOCKED_EMAILS (pisahkan dengan
// koma); isi dengan string kosong untuk mematikan kunci ini.
const lockedEmails = (process.env.DEMO_LOCKED_EMAILS ?? "admin@restaurant.com")
  .split(",")
  .map((email) => email.trim().toLowerCase())
  .filter(Boolean);

export const isLockedDemoAccount = (email: string): boolean =>
  lockedEmails.includes(email.trim().toLowerCase());

export const LOCKED_DEMO_ACCOUNT_MESSAGE =
  "Akun demo ini dikunci agar tetap bisa dipakai untuk mencoba aplikasi. Silakan coba fitur ini pada akun lain.";
