// src/app.js
// Konfigurasi aplikasi Express: middleware, route, handler 404, dan error global.
// File ini sengaja TIDAK memanggil `listen()` (itu tugas server.js), sehingga mudah diuji.

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

const authRoutes = require('./routes/authRoutes');
const cvRoutes = require('./routes/cvRoutes');
const trackerRoutes = require('./routes/trackerRoutes');
const aiRoutes = require('./routes/aiRoutes');
const jobRoutes = require('./routes/jobRoutes');

const app = express();

// Jika aplikasi berjalan di belakang proxy/hosting (Nginx, Railway, Render, dll.),
// set TRUST_PROXY=true di .env agar rate limiter membaca IP asli pengguna.
if (process.env.TRUST_PROXY === 'true') app.set('trust proxy', 1);

// ============================================================
// 1. MIDDLEWARE KEAMANAN & PARSING
// ============================================================

// Helmet: menambahkan header HTTP keamanan standar.
app.use(helmet());

// CORS: izinkan hanya alamat frontend yang terdaftar di CORS_ORIGIN
// (pisahkan dengan koma untuk lebih dari satu alamat).
// `Authorization` WAJIB ada di allowedHeaders, kalau tidak browser akan memblokir
// request ber-token pada tahap preflight.
const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: allowedOrigins,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

// Batasi ukuran body agar server tidak dibebani request raksasa.
app.use(express.json({ limit: '100kb' }));

// Pengaman lintas versi Express: pada Express 5, `req.body` bernilai undefined jika
// request tidak membawa body. Dengan ini controller selalu menerima objek, sehingga
// request kosong dijawab 400 (validasi), bukan 500.
app.use((req, res, next) => {
  if (req.body === undefined) req.body = {};
  next();
});

// ============================================================
// 2. PEMBATAS LAJU (RATE LIMITING)
// ============================================================

/** Membuat rate limiter yang menjawab dengan JSON seragam (429). */
const createLimiter = (message, limit, windowMs) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => process.env.NODE_ENV === 'test', // dimatikan saat menjalankan tes otomatis
    handler: (req, res) => res.status(429).json({ success: false, message }),
  });

// Login & register: cegah tebak-tebakan password.
const authLimiter = createLimiter('Terlalu banyak percobaan. Coba lagi dalam 15 menit.', 20, 15 * 60 * 1000);
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);

// Endpoint AI: panggilan berbiaya dan lambat.
const aiLimiter = createLimiter('Terlalu banyak permintaan AI. Coba lagi dalam 1 jam.', 30, 60 * 60 * 1000);
app.use('/api/ai', aiLimiter);

// ============================================================
// 3. ROUTE
// ============================================================

// Health check: untuk memastikan server hidup (tanpa login).
app.get('/api/health', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Server berjalan.',
    data: { status: 'ok', timestamp: new Date().toISOString() },
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/cv', cvRoutes);
app.use('/api/tracker', trackerRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/jobs', jobRoutes);

// ============================================================
// 4. HANDLER 404 & ERROR GLOBAL (harus di paling akhir)
// ============================================================

// URL yang tidak cocok dengan route mana pun.
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `Endpoint ${req.method} ${req.originalUrl} tidak ditemukan.`,
  });
});

// Error yang lolos dari controller, termasuk error dari parser body.
// Express mengenali error handler dari jumlah parameternya (harus 4).
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);

  // JSON pada body rusak, mis. kurang tanda kutip.
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ success: false, message: 'Format JSON pada body request tidak valid.' });
  }

  // Body melebihi batas ukuran.
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ success: false, message: 'Ukuran body request terlalu besar.' });
  }

  // Selain itu: error tak terduga. Detail hanya ke log, tidak dikirim ke client.
  console.error('Unhandled error:', err);
  return res.status(500).json({ success: false, message: 'Terjadi kesalahan pada server.' });
});

module.exports = app;
