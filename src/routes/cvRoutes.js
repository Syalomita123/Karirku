// src/routes/cvRoutes.js
// Rute CRUD CV. Di-mount pada prefix /api/cv.
//
// SEMUA rute di file ini diproteksi oleh middleware `protect` (wajib header
// "Authorization: Bearer <token>"). Tanpa token valid, request ditolak 401.

const express = require('express');
const cv = require('../controllers/cvController');
const { protect } = require('../middleware/authMiddleware');

const router = express.Router();

// Pasang `protect` sekali di sini agar berlaku untuk semua rute di bawahnya.
router.use(protect);

// ---------- CV utama (data diri) ----------

// GET  /api/cv         -> daftar semua CV milik user
// POST /api/cv         -> buat CV baru
router.route('/').get(cv.getAllCv).post(cv.createCv);

// GET    /api/cv/:cvId -> detail CV lengkap (beserta pendidikan, pengalaman, skill)
// PUT    /api/cv/:cvId -> ubah data diri CV
// DELETE /api/cv/:cvId -> hapus CV
router.route('/:cvId').get(cv.getCvById).put(cv.updateCv).delete(cv.deleteCv);

// ---------- Pendidikan ----------

// POST /api/cv/:cvId/pendidikan -> tambah pendidikan
router.post('/:cvId/pendidikan', cv.createPendidikan);

// PUT    /api/cv/:cvId/pendidikan/:itemId -> ubah pendidikan
// DELETE /api/cv/:cvId/pendidikan/:itemId -> hapus pendidikan
router
  .route('/:cvId/pendidikan/:itemId')
  .put(cv.updatePendidikan)
  .delete(cv.deletePendidikan);

// ---------- Pengalaman ----------

// POST /api/cv/:cvId/pengalaman -> tambah pengalaman
router.post('/:cvId/pengalaman', cv.createPengalaman);

// PUT    /api/cv/:cvId/pengalaman/:itemId -> ubah pengalaman
// DELETE /api/cv/:cvId/pengalaman/:itemId -> hapus pengalaman
router
  .route('/:cvId/pengalaman/:itemId')
  .put(cv.updatePengalaman)
  .delete(cv.deletePengalaman);

// ---------- Skill ----------

// POST /api/cv/:cvId/skills -> tambah skill
router.post('/:cvId/skills', cv.createSkill);

// PUT    /api/cv/:cvId/skills/:itemId -> ubah skill
// DELETE /api/cv/:cvId/skills/:itemId -> hapus skill
router
  .route('/:cvId/skills/:itemId')
  .put(cv.updateSkill)
  .delete(cv.deleteSkill);

module.exports = router;

/*
 * CARA MENDAFTARKAN DI app.js:
 *
 *   const cvRoutes = require('./routes/cvRoutes');
 *   app.use('/api/cv', cvRoutes);
 */
