// src/middleware/authMiddleware.js
// Middleware untuk memproteksi endpoint: hanya request dengan JWT valid yang lolos.

const jwt = require('jsonwebtoken');
const prisma = require('../config/prisma');

/**
 * PROTECT
 * Cara pakai: letakkan sebelum controller pada route yang ingin diproteksi.
 *   router.get('/cv', protect, cvController.getAll);
 *
 * Client harus mengirim header:
 *   Authorization: Bearer <token>
 *
 * Alur:
 * 1. Ambil token dari header Authorization
 * 2. Verifikasi tanda tangan & masa berlaku token
 * 3. Pastikan user pemilik token masih ada di database
 * 4. Tempelkan data user ke `req.user`, lalu lanjut ke handler berikutnya
 *
 * Setelah lolos, controller bisa memakai `req.user.id` untuk membatasi data
 * hanya milik user tersebut (misalnya: CV dan lamaran milik sendiri).
 */
const protect = async (req, res, next) => {
  try {
    // 1. Ambil token dari header. Formatnya harus "Bearer <token>".
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        message: 'Akses ditolak. Token tidak ditemukan.',
      });
    }

    const token = authHeader.split(' ')[1];

    // 2. Verifikasi token. Akan melempar error jika token palsu atau kedaluwarsa.
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    // 3. Cek user di database. Ini penting: token masih valid secara teknis
    // meski user-nya sudah dihapus, jadi kita pastikan user-nya masih ada.
    const user = await prisma.user.findUnique({
      where: { id: decoded.id },
      select: {
        id: true,
        nama: true,
        email: true,
        createdAt: true, // password sengaja tidak diambil
      },
    });

    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Akses ditolak. User tidak ditemukan.',
      });
    }

    // 4. Simpan user di request agar bisa dipakai controller berikutnya
    req.user = user;
    return next();
  } catch (error) {
    // Bedakan pesan agar client tahu harus login ulang atau token-nya rusak.
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({
        success: false,
        message: 'Sesi telah berakhir. Silakan login kembali.',
      });
    }

    if (error.name === 'JsonWebTokenError') {
      return res.status(401).json({
        success: false,
        message: 'Token tidak valid.',
      });
    }

    console.error('Auth middleware error:', error);
    return res.status(500).json({
      success: false,
      message: 'Terjadi kesalahan pada server.',
    });
  }
};

module.exports = { protect };
