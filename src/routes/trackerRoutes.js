// src/routes/trackerRoutes.js
// Rute Pelacak Lamaran Kerja. Di-mount pada prefix /api/tracker.
//
// SEMUA rute di file ini diproteksi oleh middleware `protect` (wajib header
// "Authorization: Bearer <token>"). Tanpa token valid, request ditolak 401.

const express = require('express');
const tracker = require('../controllers/trackerController');
const { protect } = require('../middleware/authMiddleware');

const router = express.Router();

// Pasang `protect` sekali di sini agar berlaku untuk semua rute di bawahnya.
router.use(protect);

// GET /api/tracker/stats -> jumlah lamaran per status (untuk dashboard)
// PENTING: harus didaftarkan SEBELUM '/:id', kalau tidak "stats" dianggap sebagai id.
router.get('/stats', tracker.getStats);

// GET  /api/tracker -> daftar lamaran milik user, bisa difilter dan diurutkan:
//   ?status=interview,offer     filter status (boleh enum atau label Indonesia)
//   ?q=google                   cari nama perusahaan / posisi
//   ?dari=2026-01-01&sampai=2026-12-31   rentang tanggal lamar
//   ?sortBy=tanggalLamar        tanggalLamar (default) | createdAt | updatedAt | namaPerusahaan | posisi
//   ?order=terbaru              terbaru/desc (default) | terlama/asc
//   ?page=1&limit=10            paginasi (limit maksimal 100)
// POST /api/tracker -> tambah lamaran baru
router.route('/').get(tracker.getApplications).post(tracker.createApplication);

// PATCH /api/tracker/:id/status -> ubah status saja (mis. Dikirim -> Wawancara)
router.patch('/:id/status', tracker.updateStatus);

// GET    /api/tracker/:id -> detail satu lamaran
// PUT    /api/tracker/:id -> ubah data lamaran (parsial, cukup kirim field yang berubah)
// PATCH  /api/tracker/:id -> sama seperti PUT
// DELETE /api/tracker/:id -> hapus lamaran
router
  .route('/:id')
  .get(tracker.getApplicationById)
  .put(tracker.updateApplication)
  .patch(tracker.updateApplication)
  .delete(tracker.deleteApplication);

module.exports = router;

/*
 * CARA MENDAFTARKAN DI app.js:
 *
 *   const trackerRoutes = require('./routes/trackerRoutes');
 *   app.use('/api/tracker', trackerRoutes);
 */
