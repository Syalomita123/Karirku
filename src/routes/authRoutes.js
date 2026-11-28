// src/routes/authRoutes.js
// Mengatur rute autentikasi. Di-mount pada prefix /api/auth.

const express = require('express');
const { register, login, getMe } = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');

const router = express.Router();

// POST /api/auth/register
// Publik: siapa saja boleh mendaftar akun baru.
router.post('/register', register);

// POST /api/auth/login
// Publik: login dengan email & password, mengembalikan token JWT.
router.post('/login', login);

// GET /api/auth/me
// Terproteksi: `protect` berjalan lebih dulu untuk memeriksa token,
// baru kemudian `getMe` dijalankan.
router.get('/me', protect, getMe);

module.exports = router;

/*
 * CARA MENDAFTARKAN ROUTE DI app.js:
 *
 *   const express = require('express');
 *   const authRoutes = require('./routes/authRoutes');
 *
 *   const app = express();
 *   app.use(express.json());              // wajib, agar req.body terbaca
 *   app.use('/api/auth', authRoutes);
 *
 * CONTOH MEMPROTEKSI ROUTE LAIN (nanti untuk CV & Job Application):
 *
 *   const { protect } = require('../middleware/authMiddleware');
 *   router.get('/', protect, cvController.getAllCv);
 */
