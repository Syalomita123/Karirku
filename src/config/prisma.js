// src/config/prisma.js
// Satu instance PrismaClient untuk seluruh aplikasi (singleton).
// Semua controller dan middleware memakai file ini lewat require('../config/prisma').
// Node menyimpan hasil require di cache, jadi file ini hanya dieksekusi sekali.
//
// Jangan membuat `new PrismaClient()` di tempat lain: setiap instance membuka
// kumpulan koneksi database sendiri, dan jumlah koneksi PostgreSQL itu terbatas.

const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient({
  log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
});

module.exports = prisma;
