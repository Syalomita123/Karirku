// src/routes/jobRoutes.js
// Rute lowongan kerja. Di-mount pada prefix /api/jobs.
//
// SEMUA rute di file ini diproteksi oleh middleware `protect` (wajib header
// "Authorization: Bearer <token>"). Tanpa token valid, request ditolak 401.

const express = require('express');
const job = require('../controllers/jobController');
const { protect } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(protect);

// GET /api/jobs/recommendations
//   ?posisi=backend     filter kata kunci posisi (opsional)
//   ?lokasi=jakarta     filter kata kunci lokasi (opsional)
//   ?limit=10           jumlah maksimum hasil, 1-50 (default 10)
router.get('/recommendations', job.getRecommendations);

module.exports = router;

/*
 * CARA MENDAFTARKAN DI app.js:
 *
 *   const jobRoutes = require('./routes/jobRoutes');
 *   app.use('/api/jobs', jobRoutes);
 */
