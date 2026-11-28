// src/controllers/authController.js
// Controller autentikasi: Register, Login, dan GetMe (contoh endpoint terproteksi).

const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const prisma = require('../config/prisma'); // instance PrismaClient (singleton)

// Jumlah "salt rounds" bcrypt. Makin besar makin aman tapi makin lambat.
// 10 adalah nilai standar yang seimbang untuk kebanyakan aplikasi web.
const SALT_ROUNDS = 10;

// Regex sederhana untuk memeriksa format email.
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Helper: membuat JWT untuk seorang user.
 * Payload hanya berisi id user (jangan simpan password atau data sensitif di token,
 * karena isi JWT bisa dibaca siapa saja, hanya saja tidak bisa dipalsukan).
 */
const generateToken = (userId) => {
  return jwt.sign({ id: userId }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '1d', // masa berlaku token
  });
};

/**
 * REGISTER
 * POST /api/auth/register
 * Body: { nama, email, password }
 *
 * Alur:
 * 1. Validasi input dasar
 * 2. Pastikan email belum terdaftar
 * 3. Hash password dengan bcrypt
 * 4. Simpan user ke database
 * 5. Kembalikan data user (TANPA password)
 */
const register = async (req, res) => {
  try {
    const { nama, email, password } = req.body;

    // 1. Validasi input
    if (!nama || !email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Nama, email, dan password wajib diisi.',
      });
    }

    if (!EMAIL_REGEX.test(email)) {
      return res.status(400).json({
        success: false,
        message: 'Format email tidak valid.',
      });
    }

    if (password.length < 8) {
      return res.status(400).json({
        success: false,
        message: 'Password minimal 8 karakter.',
      });
    }

    // Normalisasi email supaya "Budi@Mail.com" dan "budi@mail.com" dianggap sama.
    const normalizedEmail = email.trim().toLowerCase();

    // 2. Cek apakah email sudah dipakai
    const existingUser = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: 'Email sudah terdaftar.',
      });
    }

    // 3. Hash password. Hash inilah yang disimpan, bukan password aslinya.
    const hashedPassword = await bcrypt.hash(password, SALT_ROUNDS);

    // 4. Simpan user baru.
    // `select` dipakai agar field password tidak ikut dikembalikan.
    const newUser = await prisma.user.create({
      data: {
        nama: nama.trim(),
        email: normalizedEmail,
        password: hashedPassword,
      },
      select: {
        id: true,
        nama: true,
        email: true,
        createdAt: true,
      },
    });

    // 5. Response sukses (201 Created)
    return res.status(201).json({
      success: true,
      message: 'Registrasi berhasil.',
      data: newUser,
    });
  } catch (error) {
    console.error('Register error:', error);
    return res.status(500).json({
      success: false,
      message: 'Terjadi kesalahan pada server.',
    });
  }
};

/**
 * LOGIN
 * POST /api/auth/login
 * Body: { email, password }
 *
 * Alur:
 * 1. Validasi input
 * 2. Cari user berdasarkan email
 * 3. Bandingkan password dengan hash di database
 * 4. Jika cocok, buat JWT dan kirim ke client
 */
const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    // 1. Validasi input
    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Email dan password wajib diisi.',
      });
    }

    // 2. Cari user berdasarkan email
    const user = await prisma.user.findUnique({
      where: { email: email.trim().toLowerCase() },
    });

    // Pesan error sengaja dibuat SAMA untuk "email tidak ditemukan" dan
    // "password salah", supaya penyerang tidak bisa menebak email mana yang terdaftar.
    const invalidCredentialsResponse = {
      success: false,
      message: 'Email atau password salah.',
    };

    if (!user) {
      return res.status(401).json(invalidCredentialsResponse);
    }

    // 3. Bandingkan password input dengan hash yang tersimpan
    const isPasswordValid = await bcrypt.compare(password, user.password);

    if (!isPasswordValid) {
      return res.status(401).json(invalidCredentialsResponse);
    }

    // 4. Buat token JWT
    const token = generateToken(user.id);

    return res.status(200).json({
      success: true,
      message: 'Login berhasil.',
      data: {
        token,
        user: {
          id: user.id,
          nama: user.nama,
          email: user.email,
        },
      },
    });
  } catch (error) {
    console.error('Login error:', error);
    return res.status(500).json({
      success: false,
      message: 'Terjadi kesalahan pada server.',
    });
  }
};

/**
 * GET ME
 * GET /api/auth/me   (terproteksi, butuh token)
 *
 * Mengembalikan profil user yang sedang login. Endpoint ini berguna untuk
 * menguji authMiddleware, dan nanti dipakai frontend untuk mengecek sesi login.
 * `req.user` diisi oleh authMiddleware.
 */
const getMe = async (req, res) => {
  return res.status(200).json({
    success: true,
    data: req.user,
  });
};

module.exports = { register, login, getMe };
