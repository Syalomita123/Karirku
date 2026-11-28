// src/controllers/jobController.js
// Controller rekomendasi lowongan kerja.
//
// Controller ini TIDAK berisi logika scraping. Tugasnya hanya memvalidasi query,
// memanggil `services/scraperService.js` (diisi tim scraper), memeriksa bentuk hasilnya,
// lalu mengirim response yang rapi.

const scraperService = require('../services/scraperService');
const { sendSuccess, sendError, sendValidationError, sendServerError } = require('../utils/response');

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;

/** Mengambil query string sebagai teks (jika dikirim berulang, ambil yang pertama). */
const queryString = (value) => {
  const text = Array.isArray(value) ? value[0] : value;
  return typeof text === 'string' ? text.trim() : undefined;
};

/**
 * GET REKOMENDASI LOWONGAN
 * GET /api/jobs/recommendations
 *
 * Query (semua opsional):
 *   posisi : kata kunci posisi, mis. ?posisi=backend
 *   lokasi : kata kunci lokasi, mis. ?lokasi=jakarta
 *   limit  : jumlah maksimum hasil, 1-50 (default 10)
 *
 * Saat ini scraper masih berupa data dummy. Lihat `meta.mock` pada response.
 */
const getRecommendations = async (req, res) => {
  try {
    const query = req.query || {};
    const errors = [];

    // 1. Validasi query
    const posisi = queryString(query.posisi) || null;
    const lokasi = queryString(query.lokasi) || null;

    if (posisi && posisi.length > 100) errors.push('posisi maksimal 100 karakter.');
    if (lokasi && lokasi.length > 100) errors.push('lokasi maksimal 100 karakter.');

    let limit = DEFAULT_LIMIT;
    const limitParam = queryString(query.limit);
    if (limitParam !== undefined && limitParam !== '') {
      limit = /^\d+$/.test(limitParam) ? Number(limitParam) : 0;
      if (limit < 1 || limit > MAX_LIMIT) errors.push(`limit harus berupa bilangan bulat antara 1 dan ${MAX_LIMIT}.`);
    }

    if (errors.length) return sendValidationError(res, errors);

    // 2. Panggil fungsi scraper (diisi tim scraper)
    let jobs;
    try {
      jobs = await scraperService.getJobRecommendations({ posisi, lokasi, limit });
    } catch (serviceError) {
      console.error('scraperService.getJobRecommendations gagal:', serviceError);
      return sendError(res, 502, 'Layanan lowongan sedang tidak tersedia. Coba lagi nanti.');
    }

    // 3. Pastikan bentuk hasilnya sesuai kontrak (array)
    if (!Array.isArray(jobs)) {
      console.error('scraperService mengembalikan format tidak valid:', jobs);
      return sendError(res, 502, 'Layanan lowongan mengembalikan hasil dengan format yang tidak sesuai.');
    }

    // Pengaman: jangan pernah mengirim lebih dari `limit`, apa pun yang dikembalikan scraper.
    const data = jobs.slice(0, limit);

    return sendSuccess(res, 200, 'Rekomendasi lowongan berhasil diambil.', data, {
      total: data.length,
      limit,
      mock: scraperService.IS_MOCK,
    });
  } catch (error) {
    return sendServerError(res, 'getRecommendations error', error);
  }
};

module.exports = { getRecommendations };
