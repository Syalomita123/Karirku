// src/controllers/cvController.js
// Controller CRUD untuk CV beserta data pendidikan, pengalaman, dan skill.
//
// PRINSIP KEAMANAN:
// Semua fungsi di sini dipanggil setelah middleware `protect`, jadi `req.user.id`
// selalu tersedia. Setiap query SELALU memfilter berdasarkan `userId` pemilik,
// sehingga user tidak bisa melihat/mengubah CV milik orang lain. Jika CV bukan milik
// user, API membalas 404 (bukan 403) agar keberadaan data orang lain tidak bocor.

const prisma = require('../config/prisma');

// ============================================================
// BAGIAN 1: HELPER RESPONSE
// ============================================================

/**
 * Response sukses dengan format seragam:
 * { success: true, message: "...", data: ... }
 */
const sendSuccess = (res, status, message, data) => {
  const body = { success: true, message };
  if (data !== undefined) body.data = data;
  return res.status(status).json(body);
};

/**
 * Response gagal dengan format seragam:
 * { success: false, message: "...", errors: [...] }
 * `errors` bersifat opsional (dipakai untuk daftar kesalahan validasi).
 */
const sendError = (res, status, message, errors) => {
  const body = { success: false, message };
  if (errors && errors.length) body.errors = errors;
  return res.status(status).json(body);
};

const sendValidationError = (res, errors) =>
  sendError(res, 400, 'Validasi gagal.', errors);

const sendServerError = (res, context, error) => {
  console.error(`${context}:`, error);
  return sendError(res, 500, 'Terjadi kesalahan pada server.');
};

// ============================================================
// BAGIAN 2: VALIDASI INPUT
// ============================================================
// Setiap field didefinisikan dengan aturan (rule) berisi: label, type, required, dll.
// Hanya field yang tercantum yang akan diproses (whitelist), jadi client tidak bisa
// menyisipkan field berbahaya seperti `userId` atau `id` lewat request body.

const INVALID = Symbol('INVALID'); // penanda nilai tidak valid
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Petunjuk tambahan di pesan error sesuai tipe data.
const TYPE_HINTS = {
  date: ' Gunakan format YYYY-MM-DD.',
  email: ' Contoh: nama@email.com.',
  url: ' Harus diawali http:// atau https://.',
  int: ' Harus berupa bilangan bulat.',
  decimal: ' Harus berupa angka.',
};

/**
 * Mengubah dan memeriksa satu nilai sesuai aturannya.
 * Mengembalikan nilai yang sudah dibersihkan, atau INVALID jika tidak sesuai.
 */
const parseValue = (value, rule) => {
  switch (rule.type) {
    case 'string': {
      if (typeof value !== 'string') return INVALID;
      const text = value.trim();
      if (rule.maxLength && text.length > rule.maxLength) return INVALID;
      if (rule.oneOf && !rule.oneOf.includes(text)) return INVALID;
      return text;
    }

    case 'email': {
      if (typeof value !== 'string') return INVALID;
      const email = value.trim().toLowerCase();
      return EMAIL_REGEX.test(email) ? email : INVALID;
    }

    case 'url': {
      if (typeof value !== 'string') return INVALID;
      try {
        const url = new URL(value.trim());
        return ['http:', 'https:'].includes(url.protocol) ? value.trim() : INVALID;
      } catch (err) {
        return INVALID;
      }
    }

    case 'int':
    case 'decimal': {
      // Terima angka atau string angka ("2020"), tolak null/boolean/array/string kosong.
      const isNumeric =
        typeof value === 'number' || (typeof value === 'string' && value.trim() !== '');
      if (!isNumeric) return INVALID;

      const num = Number(value);
      if (!Number.isFinite(num)) return INVALID;
      if (rule.type === 'int' && !Number.isInteger(num)) return INVALID;
      if (rule.min !== undefined && num < rule.min) return INVALID;
      if (rule.max !== undefined && num > rule.max) return INVALID;

      // Decimal dibulatkan 2 angka di belakang koma (sesuai Decimal(3,2) pada skema).
      return rule.type === 'decimal' ? Math.round(num * 100) / 100 : num;
    }

    case 'date': {
      if (typeof value !== 'string') return INVALID;
      const date = new Date(value);
      return Number.isNaN(date.getTime()) ? INVALID : date;
    }

    default:
      return INVALID;
  }
};

/**
 * Memvalidasi seluruh body terhadap daftar aturan field.
 *
 * @param {object}  body    req.body dari client
 * @param {object}  fields  aturan tiap field
 * @param {boolean} isCreate true = field `required` wajib ada; false (update) = semua field opsional
 * @returns {{ data: object, errors: string[] }}  data bersih yang siap disimpan + daftar error
 *
 * Aturan khusus:
 * - Field tidak dikirim            -> diabaikan (pada update, nilai lama dipertahankan)
 * - Field dikirim null atau ""     -> dikosongkan (null), kecuali field wajib/non-nullable
 */
const validateFields = (body, fields, isCreate) => {
  const data = {};
  const errors = [];
  const input = body || {};

  for (const [name, rule] of Object.entries(fields)) {
    const value = input[name];

    // Field tidak dikirim
    if (value === undefined) {
      if (isCreate && rule.required) errors.push(`${rule.label} wajib diisi.`);
      continue;
    }

    // Field dikirim kosong
    if (value === null || value === '') {
      if (rule.required || rule.nullable === false) {
        errors.push(`${rule.label} tidak boleh kosong.`);
      } else {
        data[name] = null;
      }
      continue;
    }

    // Field dikirim dengan nilai
    const parsed = parseValue(value, rule);
    if (parsed === INVALID) {
      errors.push(`${rule.label} tidak valid.${rule.hint || TYPE_HINTS[rule.type] || ''}`);
    } else {
      data[name] = parsed;
    }
  }

  return { data, errors };
};

// ============================================================
// BAGIAN 3: ATURAN FIELD TIAP ENTITAS
// ============================================================

// Data diri pada CV (tabel cv_data)
const CV_FIELDS = {
  judul: { label: 'Judul CV', type: 'string', maxLength: 100, nullable: false },
  namaLengkap: { label: 'Nama lengkap', type: 'string', required: true, maxLength: 100 },
  email: { label: 'Email', type: 'email', required: true },
  telepon: { label: 'Nomor telepon', type: 'string', maxLength: 30 },
  alamat: { label: 'Alamat', type: 'string', maxLength: 255 },
  linkedinUrl: { label: 'URL LinkedIn', type: 'url' },
  portfolioUrl: { label: 'URL portfolio', type: 'url' },
  ringkasan: { label: 'Ringkasan', type: 'string', maxLength: 2000 },
};

// Konfigurasi untuk entitas anak: pendidikan, pengalaman, skills.
// `model`      : nama model di Prisma Client (prisma.education, dst.)
// `label`      : nama yang tampil di pesan response
// `fields`     : aturan validasi field
// `crossCheck` : validasi antar-field (mis. tanggal selesai tidak boleh sebelum tanggal mulai)
const CHILD_RESOURCES = {
  pendidikan: {
    model: 'education',
    label: 'Data pendidikan',
    fields: {
      institusi: { label: 'Institusi', type: 'string', required: true, maxLength: 150 },
      jenjang: { label: 'Jenjang', type: 'string', required: true, maxLength: 50 },
      jurusan: { label: 'Jurusan', type: 'string', maxLength: 150 },
      ipk: { label: 'IPK', type: 'decimal', min: 0, max: 4, hint: ' Harus antara 0 dan 4.' },
      tahunMulai: { label: 'Tahun mulai', type: 'int', required: true, min: 1950, max: 2100 },
      tahunSelesai: { label: 'Tahun selesai', type: 'int', min: 1950, max: 2100 },
      deskripsi: { label: 'Deskripsi', type: 'string', maxLength: 2000 },
      urutan: { label: 'Urutan', type: 'int', min: 0 },
    },
    crossCheck: (d) =>
      d.tahunMulai != null && d.tahunSelesai != null && d.tahunSelesai < d.tahunMulai
        ? 'Tahun selesai tidak boleh lebih kecil dari tahun mulai.'
        : null,
    orderBy: [{ urutan: 'asc' }, { tahunMulai: 'desc' }],
  },

  pengalaman: {
    model: 'experience',
    label: 'Data pengalaman',
    fields: {
      perusahaan: { label: 'Perusahaan', type: 'string', required: true, maxLength: 150 },
      posisi: { label: 'Posisi', type: 'string', required: true, maxLength: 150 },
      lokasi: { label: 'Lokasi', type: 'string', maxLength: 150 },
      tanggalMulai: { label: 'Tanggal mulai', type: 'date', required: true },
      tanggalSelesai: { label: 'Tanggal selesai', type: 'date' },
      deskripsi: { label: 'Deskripsi', type: 'string', maxLength: 3000 },
      urutan: { label: 'Urutan', type: 'int', min: 0 },
    },
    crossCheck: (d) =>
      d.tanggalMulai && d.tanggalSelesai && d.tanggalSelesai < d.tanggalMulai
        ? 'Tanggal selesai tidak boleh lebih awal dari tanggal mulai.'
        : null,
    orderBy: [{ urutan: 'asc' }, { tanggalMulai: 'desc' }],
  },

  skills: {
    model: 'skill',
    label: 'Skill',
    fields: {
      nama: { label: 'Nama skill', type: 'string', required: true, maxLength: 100 },
      level: {
        label: 'Level',
        type: 'string',
        oneOf: ['Beginner', 'Intermediate', 'Advanced'],
        hint: ' Pilih salah satu: Beginner, Intermediate, Advanced.',
      },
      kategori: { label: 'Kategori', type: 'string', maxLength: 50 },
    },
    crossCheck: () => null,
    orderBy: [{ nama: 'asc' }],
  },
};

// ============================================================
// BAGIAN 4: HELPER KEPEMILIKAN (OWNERSHIP)
// ============================================================

/**
 * Mencari CV berdasarkan id DAN pemiliknya.
 * Mengembalikan null jika CV tidak ada atau bukan milik user tersebut.
 */
const findOwnedCv = (cvId, userId) =>
  prisma.cvData.findFirst({ where: { id: cvId, userId } });

// ============================================================
// BAGIAN 5: CRUD CV UTAMA (data diri)
// ============================================================

/**
 * GET ALL CV
 * GET /api/cv
 * Mengambil daftar semua CV milik user yang login (ringkas, disertai jumlah item).
 */
const getAllCv = async (req, res) => {
  try {
    const cvs = await prisma.cvData.findMany({
      where: { userId: req.user.id },
      select: {
        id: true,
        judul: true,
        namaLengkap: true,
        createdAt: true,
        updatedAt: true,
        _count: { select: { pendidikan: true, pengalaman: true, skills: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });

    return sendSuccess(res, 200, 'Daftar CV berhasil diambil.', cvs);
  } catch (error) {
    return sendServerError(res, 'getAllCv error', error);
  }
};

/**
 * GET CV BY ID
 * GET /api/cv/:cvId
 * Mengambil satu CV lengkap beserta pendidikan, pengalaman, dan skill.
 */
const getCvById = async (req, res) => {
  try {
    const cv = await prisma.cvData.findFirst({
      where: { id: req.params.cvId, userId: req.user.id }, // filter pemilik
      include: {
        pendidikan: { orderBy: CHILD_RESOURCES.pendidikan.orderBy },
        pengalaman: { orderBy: CHILD_RESOURCES.pengalaman.orderBy },
        skills: { orderBy: CHILD_RESOURCES.skills.orderBy },
      },
    });

    if (!cv) return sendError(res, 404, 'CV tidak ditemukan.');

    return sendSuccess(res, 200, 'CV berhasil diambil.', cv);
  } catch (error) {
    return sendServerError(res, 'getCvById error', error);
  }
};

/**
 * CREATE CV
 * POST /api/cv
 * Body: { judul?, namaLengkap?, email?, telepon?, alamat?, linkedinUrl?, portfolioUrl?, ringkasan? }
 *
 * Jika `namaLengkap` dan `email` tidak dikirim, otomatis diisi dari akun user
 * supaya form pembuatan CV lebih singkat.
 */
const createCv = async (req, res) => {
  try {
    const body = {
      namaLengkap: req.user.nama,
      email: req.user.email,
      ...(req.body || {}),
    };

    const { data, errors } = validateFields(body, CV_FIELDS, true);
    if (errors.length) return sendValidationError(res, errors);

    const cv = await prisma.cvData.create({
      data: { ...data, userId: req.user.id }, // userId diambil dari token, bukan dari body
    });

    return sendSuccess(res, 201, 'CV berhasil dibuat.', cv);
  } catch (error) {
    return sendServerError(res, 'createCv error', error);
  }
};

/**
 * UPDATE CV
 * PUT /api/cv/:cvId
 * Memperbarui data diri CV. Cukup kirim field yang ingin diubah (update parsial).
 */
const updateCv = async (req, res) => {
  try {
    const cv = await findOwnedCv(req.params.cvId, req.user.id);
    if (!cv) return sendError(res, 404, 'CV tidak ditemukan.');

    const { data, errors } = validateFields(req.body, CV_FIELDS, false);
    if (errors.length) return sendValidationError(res, errors);

    if (Object.keys(data).length === 0) {
      return sendError(res, 400, 'Tidak ada data yang diperbarui.');
    }

    const updated = await prisma.cvData.update({ where: { id: cv.id }, data });

    return sendSuccess(res, 200, 'CV berhasil diperbarui.', updated);
  } catch (error) {
    return sendServerError(res, 'updateCv error', error);
  }
};

/**
 * DELETE CV
 * DELETE /api/cv/:cvId
 * Menghapus CV beserta seluruh pendidikan, pengalaman, dan skill-nya (cascade).
 * Lamaran kerja yang memakai CV ini tidak ikut terhapus, hanya `cvId`-nya menjadi null.
 */
const deleteCv = async (req, res) => {
  try {
    const cv = await findOwnedCv(req.params.cvId, req.user.id);
    if (!cv) return sendError(res, 404, 'CV tidak ditemukan.');

    await prisma.cvData.delete({ where: { id: cv.id } });

    return sendSuccess(res, 200, 'CV berhasil dihapus.');
  } catch (error) {
    return sendServerError(res, 'deleteCv error', error);
  }
};

// ============================================================
// BAGIAN 6: CRUD ENTITAS ANAK (pendidikan, pengalaman, skills)
// ============================================================
// Ketiga entitas punya pola yang sama, jadi dibuat lewat satu "pabrik" fungsi
// agar tidak menulis kode yang berulang. Perbedaannya hanya pada `config`.

const buildChildHandlers = (config) => {
  /**
   * CREATE item
   * POST /api/cv/:cvId/<resource>
   * Menambah satu item ke CV milik user.
   */
  const create = async (req, res) => {
    try {
      // Pastikan CV tujuan memang milik user yang login
      const cv = await findOwnedCv(req.params.cvId, req.user.id);
      if (!cv) return sendError(res, 404, 'CV tidak ditemukan.');

      const { data, errors } = validateFields(req.body, config.fields, true);
      if (errors.length) return sendValidationError(res, errors);

      const crossError = config.crossCheck(data);
      if (crossError) return sendValidationError(res, [crossError]);

      const item = await prisma[config.model].create({
        data: { ...data, cvId: cv.id },
      });

      return sendSuccess(res, 201, `${config.label} berhasil ditambahkan.`, item);
    } catch (error) {
      return sendServerError(res, `create ${config.model} error`, error);
    }
  };

  /**
   * UPDATE item
   * PUT /api/cv/:cvId/<resource>/:itemId
   * Memperbarui satu item. Cukup kirim field yang ingin diubah.
   */
  const update = async (req, res) => {
    try {
      // Satu query sekaligus memastikan: item ada, milik CV tsb, dan CV milik user ini.
      const existing = await prisma[config.model].findFirst({
        where: {
          id: req.params.itemId,
          cvId: req.params.cvId,
          cv: { userId: req.user.id },
        },
      });
      if (!existing) return sendError(res, 404, `${config.label} tidak ditemukan.`);

      const { data, errors } = validateFields(req.body, config.fields, false);
      if (errors.length) return sendValidationError(res, errors);

      if (Object.keys(data).length === 0) {
        return sendError(res, 400, 'Tidak ada data yang diperbarui.');
      }

      // Validasi antar-field memakai gabungan data lama + data baru,
      // karena client mungkin hanya mengirim sebagian field.
      const crossError = config.crossCheck({ ...existing, ...data });
      if (crossError) return sendValidationError(res, [crossError]);

      const updated = await prisma[config.model].update({
        where: { id: existing.id },
        data,
      });

      return sendSuccess(res, 200, `${config.label} berhasil diperbarui.`, updated);
    } catch (error) {
      return sendServerError(res, `update ${config.model} error`, error);
    }
  };

  /**
   * DELETE item
   * DELETE /api/cv/:cvId/<resource>/:itemId
   */
  const remove = async (req, res) => {
    try {
      const existing = await prisma[config.model].findFirst({
        where: {
          id: req.params.itemId,
          cvId: req.params.cvId,
          cv: { userId: req.user.id },
        },
      });
      if (!existing) return sendError(res, 404, `${config.label} tidak ditemukan.`);

      await prisma[config.model].delete({ where: { id: existing.id } });

      return sendSuccess(res, 200, `${config.label} berhasil dihapus.`);
    } catch (error) {
      return sendServerError(res, `delete ${config.model} error`, error);
    }
  };

  return { create, update, remove };
};

const pendidikan = buildChildHandlers(CHILD_RESOURCES.pendidikan);
const pengalaman = buildChildHandlers(CHILD_RESOURCES.pengalaman);
const skills = buildChildHandlers(CHILD_RESOURCES.skills);

module.exports = {
  // CV utama
  getAllCv,
  getCvById,
  createCv,
  updateCv,
  deleteCv,
  // Pendidikan
  createPendidikan: pendidikan.create,
  updatePendidikan: pendidikan.update,
  deletePendidikan: pendidikan.remove,
  // Pengalaman
  createPengalaman: pengalaman.create,
  updatePengalaman: pengalaman.update,
  deletePengalaman: pengalaman.remove,
  // Skill
  createSkill: skills.create,
  updateSkill: skills.update,
  deleteSkill: skills.remove,
};
