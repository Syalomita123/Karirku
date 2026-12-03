// src/controllers/aiController.js
// Controller fitur AI: Review CV dan Personalisasi CV.
//
// Controller ini TIDAK berisi logika AI. Tugasnya hanya:
//   1. memvalidasi request,
//   2. mengambil data CV milik user dari database (kepemilikan dicek),
//   3. memanggil fungsi di `services/aiService.js` (diisi oleh tim AI),
//   4. memeriksa bentuk hasilnya, lalu mengirim response yang rapi.

const prisma = require('../config/prisma');
const aiService = require('../services/aiService');
const { sendSuccess, sendError, sendValidationError, sendServerError } = require('../utils/response');

// ============================================================
// BAGIAN 1: MENYIAPKAN DATA CV UNTUK AI
// ============================================================

/** Date -> "YYYY-MM-DD" (atau null). */
const toDateString = (date) => (date ? date.toISOString().slice(0, 10) : null);

/**
 * Mengubah hasil query Prisma menjadi `CvPayload` (kontrak dengan tim AI, lihat aiService.js).
 * Id, userId, dan timestamp dibuang karena tidak dibutuhkan AI, dan tipe data disederhanakan
 * (Decimal -> number, Date -> string) agar mudah dipakai skrip AI.
 */
const toCvPayload = (cv) => ({
  judul: cv.judul,
  dataDiri: {
    namaLengkap: cv.namaLengkap,
    email: cv.email,
    telepon: cv.telepon,
    alamat: cv.alamat,
    linkedinUrl: cv.linkedinUrl,
    portfolioUrl: cv.portfolioUrl,
    ringkasan: cv.ringkasan,
  },
  pendidikan: cv.pendidikan.map((e) => ({
    institusi: e.institusi,
    jenjang: e.jenjang,
    jurusan: e.jurusan,
    ipk: e.ipk === null || e.ipk === undefined ? null : Number(e.ipk),
    tahunMulai: e.tahunMulai,
    tahunSelesai: e.tahunSelesai,
    deskripsi: e.deskripsi,
  })),
  pengalaman: cv.pengalaman.map((x) => ({
    perusahaan: x.perusahaan,
    posisi: x.posisi,
    lokasi: x.lokasi,
    tanggalMulai: toDateString(x.tanggalMulai),
    tanggalSelesai: toDateString(x.tanggalSelesai),
    deskripsi: x.deskripsi,
  })),
  skills: cv.skills.map((s) => ({ nama: s.nama, level: s.level, kategori: s.kategori })),
});

/**
 * Mengambil CV lengkap berdasarkan id DAN pemiliknya.
 * Mengembalikan null jika CV tidak ada atau bukan milik user.
 */
const findOwnedCvWithDetails = (cvId, userId) =>
  prisma.cvData.findFirst({
    where: { id: cvId, userId },
    include: {
      pendidikan: { orderBy: [{ urutan: 'asc' }, { tahunMulai: 'desc' }] },
      pengalaman: { orderBy: [{ urutan: 'asc' }, { tanggalMulai: 'desc' }] },
      skills: { orderBy: [{ nama: 'asc' }] },
    },
  });

// ============================================================
// BAGIAN 2: VALIDASI INPUT
// ============================================================

const isNonEmptyString = (value) => typeof value === 'string' && value.trim() !== '';

/** Memvalidasi `cvId` dari body. Mengembalikan { cvId, error }. */
const readCvId = (body) => {
  const cvId = body && body.cvId;
  if (!isNonEmptyString(cvId)) return { error: 'cvId wajib diisi.' };
  return { cvId: cvId.trim() };
};

/** Memvalidasi daftar teks (mis. kualifikasi). Kosong/undefined dianggap array kosong. */
const readStringList = (value, label, errors, maxItems = 50, maxLength = 300) => {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    errors.push(`${label} harus berupa daftar (array) teks.`);
    return [];
  }
  if (value.length > maxItems) {
    errors.push(`${label} maksimal ${maxItems} item.`);
    return [];
  }
  if (!value.every((item) => typeof item === 'string' && item.trim() !== '' && item.trim().length <= maxLength)) {
    errors.push(`Setiap item ${label} harus berupa teks tidak kosong, maksimal ${maxLength} karakter.`);
    return [];
  }
  return value.map((item) => item.trim());
};

/** Membaca teks opsional dengan batas panjang. */
const readOptionalText = (value, label, maxLength, errors) => {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || value.trim().length > maxLength) {
    errors.push(`${label} harus berupa teks maksimal ${maxLength} karakter.`);
    return null;
  }
  return value.trim();
};

/**
 * Memvalidasi objek `lowongan` (kriteria lowongan) untuk personalisasi CV.
 * Hanya field yang dikenal yang diteruskan ke AI.
 */
const validateLowongan = (input) => {
  const errors = [];

  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { errors: ['lowongan wajib diisi berupa objek.'] };
  }

  if (!isNonEmptyString(input.posisi) || input.posisi.trim().length > 150) {
    errors.push('lowongan.posisi wajib diisi (teks, maksimal 150 karakter).');
  }

  const lowongan = {
    posisi: isNonEmptyString(input.posisi) ? input.posisi.trim() : '',
    perusahaan: readOptionalText(input.perusahaan, 'lowongan.perusahaan', 150, errors),
    deskripsi: readOptionalText(input.deskripsi, 'lowongan.deskripsi', 10000, errors),
    kualifikasi: readStringList(input.kualifikasi, 'lowongan.kualifikasi', errors),
    keterampilan: readStringList(input.keterampilan, 'lowongan.keterampilan', errors),
  };

  return { lowongan, errors };
};

// ============================================================
// BAGIAN 3: PEMERIKSAAN HASIL DARI SERVICE
// ============================================================
// Pemeriksaan ringan agar jika tim AI mengubah bentuk output tanpa memberi kabar,
// kesalahannya langsung terlihat jelas (502) dan tidak membuat frontend error diam-diam.

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

const isValidReview = (result) =>
  isObject(result) &&
  typeof result.skor === 'number' &&
  result.skor >= 0 &&
  result.skor <= 100 &&
  Array.isArray(result.saran);

const isValidPersonalization = (result) =>
  isObject(result) && isObject(result.cvPersonalisasi) && Array.isArray(result.perubahan);

const sendAiUnavailable = (res) => sendError(res, 502, 'Layanan AI gagal memproses permintaan. Coba lagi nanti.');
const sendAiInvalidOutput = (res) => sendError(res, 502, 'Layanan AI mengembalikan hasil dengan format yang tidak sesuai.');

// ============================================================
// BAGIAN 4: HANDLER
// ============================================================

/**
 * REVIEW CV
 * POST /api/ai/review-cv
 * Body: { cvId }
 *
 * Mengambil CV milik user, mengirimkannya ke `aiService.reviewCv`, lalu mengembalikan
 * skor dan saran perbaikan. Hasil tidak disimpan ke database.
 */
const reviewCv = async (req, res) => {
  try {
    // 1. Validasi input
    const { cvId, error } = readCvId(req.body);
    if (error) return sendValidationError(res, [error]);

    // 2. Ambil CV milik user (404 jika tidak ada / bukan miliknya)
    const cv = await findOwnedCvWithDetails(cvId, req.user.id);
    if (!cv) return sendError(res, 404, 'CV tidak ditemukan.');

    // 3. Panggil fungsi AI (diisi tim AI)
    let result;
    try {
      result = await aiService.reviewCv(toCvPayload(cv));
    } catch (serviceError) {
      console.error('aiService.reviewCv gagal:', serviceError);
      return sendAiUnavailable(res);
    }

    // 4. Pastikan bentuk hasilnya sesuai kontrak
    if (!isValidReview(result)) {
      console.error('aiService.reviewCv mengembalikan format tidak valid:', result);
      return sendAiInvalidOutput(res);
    }

    return sendSuccess(res, 200, 'Review CV berhasil.', { cvId: cv.id, ...result }, { mock: aiService.IS_MOCK });
  } catch (error) {
    return sendServerError(res, 'reviewCv error', error);
  }
};

/**
 * PERSONALISASI CV
 * POST /api/ai/personalize-cv
 * Body: { cvId, lowongan: { posisi, perusahaan?, deskripsi?, kualifikasi?[], keterampilan?[] } }
 *
 * Mengambil CV milik user, mengirimkannya bersama kriteria lowongan ke
 * `aiService.personalizeCv`, lalu mengembalikan CV versi modifikasi.
 * CV asli di database TIDAK diubah.
 */
const personalizeCv = async (req, res) => {
  try {
    // 1. Validasi input
    const body = req.body || {};
    const { cvId, error } = readCvId(body);
    const { lowongan, errors: lowonganErrors } = validateLowongan(body.lowongan);

    const errors = [...(error ? [error] : []), ...lowonganErrors];
    if (errors.length) return sendValidationError(res, errors);

    // 2. Ambil CV milik user
    const cv = await findOwnedCvWithDetails(cvId, req.user.id);
    if (!cv) return sendError(res, 404, 'CV tidak ditemukan.');

    // 3. Panggil fungsi AI (diisi tim AI)
    let result;
    try {
      result = await aiService.personalizeCv(toCvPayload(cv), lowongan);
    } catch (serviceError) {
      console.error('aiService.personalizeCv gagal:', serviceError);
      return sendAiUnavailable(res);
    }

    // 4. Pastikan bentuk hasilnya sesuai kontrak
    if (!isValidPersonalization(result)) {
      console.error('aiService.personalizeCv mengembalikan format tidak valid:', result);
      return sendAiInvalidOutput(res);
    }

    return sendSuccess(
      res,
      200,
      'CV berhasil dipersonalisasi.',
      { cvId: cv.id, lowongan, ...result },
      { mock: aiService.IS_MOCK }
    );
  } catch (error) {
    return sendServerError(res, 'personalizeCv error', error);
  }
};

module.exports = { reviewCv, personalizeCv };

/**
 * AI HR INTERVIEWER (FR-2)
 * POST /api/ai/interview
 * Body: { messages: [{ role, content }], profilAwal?: {} }
 */
const interviewTurn = async (req, res) => {
  try {
    const body = req.body || {};
    const messages = Array.isArray(body.messages) ? body.messages : [];
    const profilAwal = isObject(body.profilAwal) ? body.profilAwal : {};

    let result;
    try {
      result = await aiService.conductInterviewTurn(messages, profilAwal);
    } catch (serviceError) {
      console.error('aiService.conductInterviewTurn gagal:', serviceError);
      return sendAiUnavailable(res);
    }

    return sendSuccess(res, 200, 'Giliran wawancara berhasil diproses.', result, { mock: aiService.IS_MOCK });
  } catch (error) {
    return sendServerError(res, 'interviewTurn error', error);
  }
};

/**
 * POTENTIAL SYNTHESIS & PEMBUATAN DRAF CV (FR-3 & FR-4)
 * POST /api/ai/synthesize
 * Body: { messages: [{ role, content }], profilAwal?: {} }
 */
const synthesizeCv = async (req, res) => {
  try {
    const body = req.body || {};
    const messages = Array.isArray(body.messages) ? body.messages : [];
    if (messages.length === 0) {
      return sendValidationError(res, ['messages (riwayat wawancara) wajib diisi.']);
    }
    const profilAwal = isObject(body.profilAwal) ? body.profilAwal : {};

    let result;
    try {
      result = await aiService.synthesizePotentialAndCv(messages, profilAwal);
    } catch (serviceError) {
      console.error('aiService.synthesizePotentialAndCv gagal:', serviceError);
      return sendAiUnavailable(res);
    }

    return sendSuccess(res, 200, 'Sintesis potensi dan draf CV berhasil dibuat.', result, { mock: aiService.IS_MOCK });
  } catch (error) {
    return sendServerError(res, 'synthesizeCv error', error);
  }
};

module.exports = { reviewCv, personalizeCv, interviewTurn, synthesizeCv };