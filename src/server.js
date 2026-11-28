// src/server.js
// Titik masuk aplikasi: memuat .env, memeriksa konfigurasi, lalu menyalakan server.
// Jalankan dengan: node src/server.js  (atau `npm run dev` jika memakai nodemon)

// WAJIB paling atas, agar process.env terisi sebelum modul lain dimuat.
require('dotenv').config();

// ---------- Pemeriksaan konfigurasi ----------
// Lebih baik gagal jelas di awal daripada error membingungkan saat ada request.
const REQUIRED_ENV = ['DATABASE_URL', 'JWT_SECRET'];
const missing = REQUIRED_ENV.filter((key) => !process.env[key]);

if (missing.length) {
  console.error(`Konfigurasi belum lengkap. Isi variabel berikut di file .env: ${missing.join(', ')}`);
  console.error('Petunjuk: salin .env.example menjadi .env, lalu isi nilainya.');
  process.exit(1);
}

if (process.env.JWT_SECRET.length < 32) {
  console.warn('PERINGATAN: JWT_SECRET kurang dari 32 karakter. Gunakan string acak yang lebih panjang.');
}

const app = require('./app');
const prisma = require('./config/prisma');

const PORT = Number(process.env.PORT) || 3000;

const server = app.listen(PORT, () => {
  console.log(`KarirKu API berjalan di http://localhost:${PORT}`);
  console.log(`Cek kesehatan: http://localhost:${PORT}/api/health`);
});

// Port sudah dipakai program lain.
server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} sudah dipakai. Ubah PORT di .env atau hentikan program yang memakainya.`);
  } else {
    console.error('Server gagal berjalan:', error);
  }
  process.exit(1);
});

// ---------- Shutdown yang rapi ----------
// Saat dihentikan (Ctrl+C / platform hosting), selesaikan request yang berjalan
// lalu tutup koneksi database.
const shutdown = (signal) => {
  console.log(`\n${signal} diterima. Menutup server...`);
  server.close(async () => {
    await prisma.$disconnect();
    console.log('Server ditutup.');
    process.exit(0);
  });
  // Pengaman: paksa keluar jika penutupan menggantung lebih dari 10 detik.
  setTimeout(() => process.exit(1), 10000).unref();
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection:', reason);
});
