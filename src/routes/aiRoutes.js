// src/routes/aiRoutes.js
// Rute fitur AI. Di-mount pada prefix /api/ai.
//
// SEMUA rute di file ini diproteksi oleh middleware `protect` (wajib header
// "Authorization: Bearer <token>"). Tanpa token valid, request ditolak 401.

const express = require('express');
const ai = require('../controllers/aiController');
const { protect } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(protect);

// POST /api/ai/review-cv
// Body: { "cvId": "..." }
// Hasil: skor (0-100), ringkasan, kekuatan[], saran[]
router.post('/review-cv', ai.reviewCv);

// POST /api/ai/personalize-cv
// Body: { "cvId": "...", "lowongan": { "posisi": "...", "perusahaan": "...", "deskripsi": "...",
//                                        "kualifikasi": [], "keterampilan": [] } }
// Hasil: cvPersonalisasi (CV versi modifikasi) dan perubahan[]
router.post('/personalize-cv', ai.personalizeCv);

module.exports = router;

/*
 * CARA MENDAFTARKAN DI app.js:
 *
 *   const aiRoutes = require('./routes/aiRoutes');
 *   app.use('/api/ai', aiRoutes);
 *
 * CATATAN: panggilan AI biasanya berbayar dan lambat. Sebelum dipakai publik, pertimbangkan
 * menambah pembatasan laju (rate limiting), mis. dengan paket `express-rate-limit`.
 */

// POST /api/ai/interview
router.post('/interview', ai.interviewTurn);

// POST /api/ai/synthesize
router.post('/synthesize', ai.synthesizeCv);