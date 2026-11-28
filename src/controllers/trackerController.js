// src/controllers/trackerController.js
// Controller CRUD untuk fitur Pelacak Lamaran Kerja (tabel job_applications).
//
// PRINSIP KEAMANAN:
// Semua fungsi dipanggil setelah middleware `protect`, sehingga `req.user.id` selalu ada.
// Setiap query SELALU memfilter berdasarkan `userId`, jadi user hanya bisa melihat dan
// mengubah lamaran miliknya sendiri. Jika data bukan milik user, API membalas 404
// (bukan 403) agar keberadaan data orang lain tidak bocor.

const prisma = require('../config/prisma');

// ============================================================
// BAGIAN 1: STATUS LAMARAN
// ============================================================

// Nilai di sisi kiri = enum `ApplicationStatus` di schema.prisma (yang disimpan di database).
// Nilai di sisi kanan = label bahasa Indonesia yang ditampilkan ke user.
const STATUS_LABELS = {
  WISHLIST: 'Wishlist',
  APPLIED: 'Dikirim',
  SCREENING: 'Seleksi',
  INTERVIEW: 'Wawancara',
  OFFER: 'Penawaran',
  ACCEPTED: 'Diterima',
  REJECTED: 'Ditolak',
  WITHDRAWN: 'Dibatalkan',
};

const VALID_STATUSES = Object.keys(STATUS_LABELS);

// Peta alias (huruf kecil) -> enum, supaya client boleh mengirim "wawancara", "Dikirim",
// maupun "INTERVIEW". Terdiri dari label Indonesia, nama enum, dan beberapa sinonim.
const STATUS_ALIASES = {};
for (const [key, label] of Object.entries(STATUS_LABELS)) {
  STATUS_ALIASES[key.toLowerCase()] = key;
  STATUS_ALIASES[label.toLowerCase()] = key;
}
Object.assign(STATUS_ALIASES, { tawaran: 'OFFER', interview: 'INTERVIEW', batal: 'WITHDRAWN' });

/**
 * Mengubah input status dari client menjadi nilai enum yang valid.
 * Mengembalikan null jika tidak dikenali.
 */
const normalizeStatus = (value) => {
  if (typeof value !== 'string') return null;
  return STATUS_ALIASES[value.trim().toLowerCase()] || null;
};

/**
 * Menambahkan `statusLabel` (mis. "Wawancara") pada data lamaran agar frontend
 * tidak perlu menerjemahkan enum sendiri.
 */
const present = (application) =>
  application ? { ...application, statusLabel: STATUS_LABELS[application.status] } : application;

// ============================================================
// BAGIAN 2: HELPER RESPONSE
// ============================================================

/** Response sukses: { success: true, message, data?, meta? } */
const sendSuccess = (res, status, message, data, meta) => {
  const body = { success: true, message };
  if (data !== undefined) body.data = data;
  if (meta !== undefined) body.meta = meta;
  return res.status(status).json(body);
};

/** Response gagal: { success: false, message, errors? } */
const sendError = (res, status, message, errors) => {
  const body = { success: false, message };
  if (errors && errors.length) body.errors = errors;
  return res.status(status).json(body);
};

const sendValidationError = (res, errors) => sendError(res, 400, 'Validasi gagal.', errors);

const sendServerError = (res, context, error) => {
  console.error(`${context}:`, error);
  return sendError(res, 500, 'Terjadi kesalahan pada server.');
};

// ============================================================
// BAGIAN 3: HELPER VALIDASI
// ============================================================

const DATE_FORMAT_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Mengubah string "YYYY-MM-DD" menjadi Date (UTC tengah malam).
 * Mengembalikan null jika formatnya salah atau tanggalnya tidak ada (mis. 2025-02-31).
 * Kolom `tanggalLamar` bertipe @db.Date, jadi hanya bagian tanggal yang disimpan.
 */
const parseDateOnly = (value) => {
  if (typeof value !== 'string' || !DATE_FORMAT_REGEX.test(value.trim())) return null;
  const text = value.trim();
  const date = new Date(`${text}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10) === text ? date : null;
};

/** Tanggal hari ini (bagian tanggal saja), dipakai sebagai default `tanggalLamar`. */
const todayDate = () => {
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
};

const isValidHttpUrl = (value) => {
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol);
  } catch (err) {
    return false;
  }
};

/**
 * Memvalidasi body untuk membuat/mengubah lamaran.
 *
 * @param {object}  body     req.body dari client
 * @param {boolean} isCreate true = field wajib harus ada; false (update) = semua field opsional
 * @returns {{ data: object, errors: string[] }}  data bersih + daftar error
 *
 * Hanya field yang tercantum di sini yang diproses (whitelist), jadi client tidak bisa
 * menyisipkan `userId`, `id`, atau `createdAt` lewat body.
 * Mengirim `null` atau "" pada field opsional akan mengosongkannya.
 */
const validateApplicationBody = (body, isCreate) => {
  const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const data = {};
  const errors = [];

  // Field teks: [nama field, label, wajib?, panjang maksimum]
  const textFields = [
    ['namaPerusahaan', 'Nama perusahaan', true, 150],
    ['posisi', 'Posisi', true, 150],
    ['catatan', 'Catatan', false, 3000],
  ];

  for (const [name, label, required, maxLength] of textFields) {
    const value = input[name];

    if (value === undefined) {
      if (isCreate && required) errors.push(`${label} wajib diisi.`);
      continue;
    }

    if (value === null || (typeof value === 'string' && value.trim() === '')) {
      if (required) errors.push(`${label} tidak boleh kosong.`);
      else data[name] = null;
      continue;
    }

    if (typeof value !== 'string' || value.trim().length > maxLength) {
      errors.push(`${label} tidak valid. Harus berupa teks maksimal ${maxLength} karakter.`);
      continue;
    }

    data[name] = value.trim();
  }

  // Link lowongan (opsional, harus URL http/https)
  if (input.linkLowongan !== undefined) {
    const link = input.linkLowongan;
    if (link === null || (typeof link === 'string' && link.trim() === '')) {
      data.linkLowongan = null;
    } else if (typeof link !== 'string' || link.trim().length > 500 || !isValidHttpUrl(link.trim())) {
      errors.push('Link lowongan tidak valid. Harus diawali http:// atau https://.');
    } else {
      data.linkLowongan = link.trim();
    }
  }

  // Status (boleh enum atau label Indonesia). Default APPLIED diatur oleh database.
  if (input.status !== undefined) {
    const status = normalizeStatus(input.status);
    if (!status) {
      errors.push(
        `Status tidak valid. Pilih salah satu: ${VALID_STATUSES.map(
          (s) => `${s} (${STATUS_LABELS[s]})`
        ).join(', ')}.`
      );
    } else {
      data.status = status;
    }
  }

  // Tanggal lamar. Jika tidak dikirim saat membuat lamaran, dipakai tanggal hari ini.
  if (input.tanggalLamar !== undefined && input.tanggalLamar !== null && input.tanggalLamar !== '') {
    const date = parseDateOnly(input.tanggalLamar);
    if (!date) errors.push('Tanggal lamar tidak valid. Gunakan format YYYY-MM-DD.');
    else data.tanggalLamar = date;
  } else if (input.tanggalLamar === null || input.tanggalLamar === '') {
    errors.push('Tanggal lamar tidak boleh kosong.');
  } else if (isCreate) {
    data.tanggalLamar = todayDate();
  }

  // CV yang dipakai melamar (opsional). Kepemilikannya diperiksa terpisah di `checkCvOwnership`.
  if (input.cvId !== undefined) {
    if (input.cvId === null || input.cvId === '') {
      data.cvId = null;
    } else if (typeof input.cvId !== 'string') {
      errors.push('CV tidak valid.');
    } else {
      data.cvId = input.cvId.trim();
    }
  }

  return { data, errors };
};

/**
 * Jika lamaran dikaitkan dengan sebuah CV, pastikan CV itu milik user yang login.
 * Tanpa pemeriksaan ini, user bisa menautkan lamarannya ke CV milik orang lain.
 * Mengembalikan pesan error, atau null jika aman.
 */
const checkCvOwnership = async (cvId, userId) => {
  if (!cvId) return null;
  const cv = await prisma.cvData.findFirst({ where: { id: cvId, userId } });
  return cv ? null : 'CV tidak ditemukan atau bukan milik Anda.';
};

// Relasi yang disertakan pada hasil: hanya info ringkas CV, tanpa data pribadi lengkap.
const CV_SUMMARY_INCLUDE = { cv: { select: { id: true, judul: true } } };

// ============================================================
// BAGIAN 4: HELPER QUERY (FILTER, URUTAN, PAGINASI)
// ============================================================

// Kolom yang boleh dipakai untuk mengurutkan (whitelist).
const SORTABLE_FIELDS = ['tanggalLamar', 'createdAt', 'updatedAt', 'namaPerusahaan', 'posisi'];

// Arah urutan. Boleh "desc"/"asc", atau "terbaru"/"terlama".
const ORDER_ALIASES = { desc: 'desc', terbaru: 'desc', asc: 'asc', terlama: 'asc' };

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 100;

/** Mengambil query string sebagai teks. Jika dikirim berulang (?a=1&a=2), digabung dengan koma. */
const queryString = (value) => {
  if (Array.isArray(value)) return value.join(',');
  return typeof value === 'string' ? value.trim() : undefined;
};

/** Mengubah query string menjadi bilangan bulat positif, atau null jika tidak valid. */
const parsePositiveInt = (value) => {
  if (!/^\d+$/.test(value)) return null;
  const number = Number(value);
  return number >= 1 ? number : null;
};

/**
 * Membaca dan memvalidasi query string untuk daftar lamaran.
 *
 * Parameter yang didukung:
 *   status  : satu atau beberapa status dipisah koma, mis. ?status=interview,offer
 *   q       : cari di nama perusahaan atau posisi (tidak peka huruf besar/kecil)
 *   dari    : tanggal lamar mulai (YYYY-MM-DD), inklusif
 *   sampai  : tanggal lamar sampai (YYYY-MM-DD), inklusif
 *   sortBy  : tanggalLamar (default) | createdAt | updatedAt | namaPerusahaan | posisi
 *   order   : desc / terbaru (default) | asc / terlama
 *   page    : halaman, mulai dari 1 (default 1)
 *   limit   : jumlah data per halaman (default 10, maksimal 100)
 *
 * @returns {{ where: object, orderBy: object[], page: number, limit: number, errors: string[] }}
 */
const buildListQuery = (query, userId) => {
  const errors = [];
  const where = { userId }; // filter pemilik: SELALU ada

  // --- Filter status ---
  const statusParam = queryString(query.status);
  if (statusParam) {
    const statuses = statusParam
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => ({ raw: s, value: normalizeStatus(s) }));

    const invalid = statuses.filter((s) => !s.value).map((s) => s.raw);
    if (invalid.length) {
      errors.push(`Status tidak dikenali: ${invalid.join(', ')}.`);
    } else if (statuses.length) {
      where.status = { in: [...new Set(statuses.map((s) => s.value))] };
    }
  }

  // --- Pencarian teks ---
  const q = queryString(query.q);
  if (q) {
    where.OR = [
      { namaPerusahaan: { contains: q, mode: 'insensitive' } },
      { posisi: { contains: q, mode: 'insensitive' } },
    ];
  }

  // --- Rentang tanggal lamar ---
  const dari = queryString(query.dari);
  const sampai = queryString(query.sampai);
  const dariDate = dari ? parseDateOnly(dari) : null;
  const sampaiDate = sampai ? parseDateOnly(sampai) : null;

  if (dari && !dariDate) errors.push('Parameter "dari" tidak valid. Gunakan format YYYY-MM-DD.');
  if (sampai && !sampaiDate) errors.push('Parameter "sampai" tidak valid. Gunakan format YYYY-MM-DD.');
  if (dariDate && sampaiDate && dariDate > sampaiDate) {
    errors.push('Parameter "dari" tidak boleh lebih besar dari "sampai".');
  }
  if (dariDate || sampaiDate) {
    where.tanggalLamar = {};
    if (dariDate) where.tanggalLamar.gte = dariDate;
    if (sampaiDate) where.tanggalLamar.lte = sampaiDate;
  }

  // --- Pengurutan (default: tanggal lamar terbaru di atas) ---
  const sortBy = queryString(query.sortBy) || 'tanggalLamar';
  if (!SORTABLE_FIELDS.includes(sortBy)) {
    errors.push(`sortBy tidak valid. Pilih salah satu: ${SORTABLE_FIELDS.join(', ')}.`);
  }

  const orderParam = (queryString(query.order) || 'desc').toLowerCase();
  const order = ORDER_ALIASES[orderParam];
  if (!order) errors.push('order tidak valid. Gunakan desc/terbaru atau asc/terlama.');

  const orderBy = [{ [sortBy]: order || 'desc' }];
  // Penentu urutan kedua: jika tanggal lamar sama, yang dibuat lebih akhir tampil lebih dulu.
  if (sortBy !== 'createdAt') orderBy.push({ createdAt: 'desc' });

  // --- Paginasi ---
  let page = 1;
  let limit = DEFAULT_LIMIT;

  const pageParam = queryString(query.page);
  if (pageParam !== undefined && pageParam !== '') {
    page = parsePositiveInt(pageParam);
    if (!page) errors.push('page harus berupa bilangan bulat minimal 1.');
  }

  const limitParam = queryString(query.limit);
  if (limitParam !== undefined && limitParam !== '') {
    limit = parsePositiveInt(limitParam);
    if (!limit || limit > MAX_LIMIT) {
      errors.push(`limit harus berupa bilangan bulat antara 1 dan ${MAX_LIMIT}.`);
    }
  }

  return { where, orderBy, page, limit, errors };
};

/** Mencari satu lamaran berdasarkan id DAN pemiliknya. Null jika tidak ada / bukan milik user. */
const findOwnedApplication = (id, userId, include) =>
  prisma.jobApplication.findFirst({ where: { id, userId }, include });

// ============================================================
// BAGIAN 5: HANDLER CRUD
// ============================================================

/**
 * GET ALL (dengan filter, urutan, dan paginasi)
 * GET /api/tracker
 * Contoh: GET /api/tracker?status=interview,offer&sortBy=tanggalLamar&order=terbaru&page=1&limit=10
 *
 * Tanpa parameter, hasilnya diurutkan dari tanggal lamar terbaru.
 * Response memuat `meta` berisi total data dan jumlah halaman.
 */
const getApplications = async (req, res) => {
  try {
    const { where, orderBy, page, limit, errors } = buildListQuery(req.query || {}, req.user.id);
    if (errors.length) return sendValidationError(res, errors);

    const [applications, total] = await Promise.all([
      prisma.jobApplication.findMany({
        where,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
        include: CV_SUMMARY_INCLUDE,
      }),
      prisma.jobApplication.count({ where }),
    ]);

    return sendSuccess(
      res,
      200,
      'Daftar lamaran berhasil diambil.',
      applications.map(present),
      { page, limit, total, totalPages: Math.ceil(total / limit) }
    );
  } catch (error) {
    return sendServerError(res, 'getApplications error', error);
  }
};

/**
 * GET STATS
 * GET /api/tracker/stats
 * Ringkasan jumlah lamaran per status milik user (berguna untuk dashboard).
 * Semua status selalu muncul, yang belum ada datanya bernilai 0.
 */
const getStats = async (req, res) => {
  try {
    const groups = await prisma.jobApplication.groupBy({
      by: ['status'],
      where: { userId: req.user.id },
      _count: { _all: true },
    });

    const counts = Object.fromEntries(groups.map((g) => [g.status, g._count._all]));

    const perStatus = VALID_STATUSES.map((status) => ({
      status,
      label: STATUS_LABELS[status],
      jumlah: counts[status] || 0,
    }));

    const total = perStatus.reduce((sum, item) => sum + item.jumlah, 0);

    return sendSuccess(res, 200, 'Statistik lamaran berhasil diambil.', { total, perStatus });
  } catch (error) {
    return sendServerError(res, 'getStats error', error);
  }
};

/**
 * GET BY ID
 * GET /api/tracker/:id
 * Mengambil detail satu lamaran milik user.
 */
const getApplicationById = async (req, res) => {
  try {
    const application = await findOwnedApplication(req.params.id, req.user.id, CV_SUMMARY_INCLUDE);
    if (!application) return sendError(res, 404, 'Lamaran tidak ditemukan.');

    return sendSuccess(res, 200, 'Lamaran berhasil diambil.', present(application));
  } catch (error) {
    return sendServerError(res, 'getApplicationById error', error);
  }
};

/**
 * CREATE
 * POST /api/tracker
 * Body: { namaPerusahaan, posisi, status?, tanggalLamar?, linkLowongan?, catatan?, cvId? }
 *
 * Wajib: namaPerusahaan dan posisi.
 * Default: status = APPLIED (Dikirim), tanggalLamar = hari ini.
 */
const createApplication = async (req, res) => {
  try {
    const { data, errors } = validateApplicationBody(req.body, true);

    const cvError = await checkCvOwnership(data.cvId, req.user.id);
    if (cvError) errors.push(cvError);

    if (errors.length) return sendValidationError(res, errors);

    const application = await prisma.jobApplication.create({
      data: { ...data, userId: req.user.id }, // userId dari token, bukan dari body
      include: CV_SUMMARY_INCLUDE,
    });

    return sendSuccess(res, 201, 'Lamaran berhasil ditambahkan.', present(application));
  } catch (error) {
    return sendServerError(res, 'createApplication error', error);
  }
};

/**
 * UPDATE
 * PUT atau PATCH /api/tracker/:id
 * Memperbarui data lamaran. Cukup kirim field yang ingin diubah (update parsial).
 */
const updateApplication = async (req, res) => {
  try {
    const existing = await findOwnedApplication(req.params.id, req.user.id);
    if (!existing) return sendError(res, 404, 'Lamaran tidak ditemukan.');

    const { data, errors } = validateApplicationBody(req.body, false);

    const cvError = await checkCvOwnership(data.cvId, req.user.id);
    if (cvError) errors.push(cvError);

    if (errors.length) return sendValidationError(res, errors);

    if (Object.keys(data).length === 0) {
      return sendError(res, 400, 'Tidak ada data yang diperbarui.');
    }

    const updated = await prisma.jobApplication.update({
      where: { id: existing.id },
      data,
      include: CV_SUMMARY_INCLUDE,
    });

    return sendSuccess(res, 200, 'Lamaran berhasil diperbarui.', present(updated));
  } catch (error) {
    return sendServerError(res, 'updateApplication error', error);
  }
};

/**
 * UPDATE STATUS
 * PATCH /api/tracker/:id/status
 * Body: { status, catatan? }
 *
 * Jalan pintas untuk memindahkan lamaran antar tahap, mis. "Dikirim" -> "Wawancara".
 * `status` boleh berupa enum (INTERVIEW) atau label Indonesia (Wawancara).
 * `catatan` opsional, berguna untuk mencatat jadwal atau hasil tahap tersebut.
 */
const updateStatus = async (req, res) => {
  try {
    const existing = await findOwnedApplication(req.params.id, req.user.id);
    if (!existing) return sendError(res, 404, 'Lamaran tidak ditemukan.');

    const body = req.body && typeof req.body === 'object' ? req.body : {};

    if (body.status === undefined || body.status === null || body.status === '') {
      return sendValidationError(res, ['Status wajib diisi.']);
    }

    // Validasi memakai fungsi yang sama, tapi hanya field status dan catatan yang diambil.
    const { data, errors } = validateApplicationBody(
      { status: body.status, catatan: body.catatan },
      false
    );
    if (errors.length) return sendValidationError(res, errors);

    const updated = await prisma.jobApplication.update({
      where: { id: existing.id },
      data,
      include: CV_SUMMARY_INCLUDE,
    });

    const message =
      existing.status === updated.status
        ? `Status lamaran tetap ${STATUS_LABELS[updated.status]}.`
        : `Status lamaran diubah dari ${STATUS_LABELS[existing.status]} menjadi ${STATUS_LABELS[updated.status]}.`;

    return sendSuccess(res, 200, message, present(updated));
  } catch (error) {
    return sendServerError(res, 'updateStatus error', error);
  }
};

/**
 * DELETE
 * DELETE /api/tracker/:id
 * Menghapus satu lamaran milik user.
 */
const deleteApplication = async (req, res) => {
  try {
    const existing = await findOwnedApplication(req.params.id, req.user.id);
    if (!existing) return sendError(res, 404, 'Lamaran tidak ditemukan.');

    await prisma.jobApplication.delete({ where: { id: existing.id } });

    return sendSuccess(res, 200, 'Lamaran berhasil dihapus.');
  } catch (error) {
    return sendServerError(res, 'deleteApplication error', error);
  }
};

module.exports = {
  getApplications,
  getStats,
  getApplicationById,
  createApplication,
  updateApplication,
  updateStatus,
  deleteApplication,
};
