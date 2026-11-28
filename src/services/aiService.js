// src/services/aiService.js
// ============================================================
// PLACEHOLDER UNTUK TIM AI (Review CV & Personalisasi CV)
// ============================================================
// File ini adalah TITIK SAMBUNG antara backend (controller) dan skrip AI.
// Tim AI cukup mengganti isi kedua fungsi di bawah dengan implementasi asli
// (panggil model/API AI, dst.), tanpa mengubah controller maupun route.
//
// ATURAN KONTRAK (jangan diubah tanpa kabar ke tim backend):
// 1. Fungsi harus `async` dan mengembalikan objek dengan bentuk persis seperti di JSDoc.
// 2. Jika gagal (API AI down, timeout, dll.), LEMPAR error (`throw new Error(...)`).
//    Controller akan menerjemahkannya menjadi response 502 untuk client.
// 3. Setelah implementasi asli selesai, ubah `IS_MOCK` menjadi `false`.
//    Nilai ini ikut dikirim di `meta.mock` pada response agar frontend tahu
//    apakah hasilnya masih data dummy.
// 4. Jangan menaruh API key di kode. Pakai process.env (mis. process.env.AI_API_KEY).
// 5. Panggilan AI bisa lambat. Pasang timeout yang masuk akal (mis. 30 detik).

const IS_MOCK = true;

/**
 * @typedef {Object} CvPayload  Data CV user yang dikirim ke fungsi AI (sudah dibersihkan, tanpa id/userId).
 * @property {string} judul
 * @property {{namaLengkap: string, email: string, telepon: ?string, alamat: ?string,
 *             linkedinUrl: ?string, portfolioUrl: ?string, ringkasan: ?string}} dataDiri
 * @property {Array<{institusi: string, jenjang: string, jurusan: ?string, ipk: ?number,
 *             tahunMulai: number, tahunSelesai: ?number, deskripsi: ?string}>} pendidikan
 * @property {Array<{perusahaan: string, posisi: string, lokasi: ?string,
 *             tanggalMulai: string, tanggalSelesai: ?string, deskripsi: ?string}>} pengalaman
 *           Tanggal berformat "YYYY-MM-DD". `tanggalSelesai` null = masih bekerja.
 * @property {Array<{nama: string, level: ?string, kategori: ?string}>} skills
 */

/**
 * @typedef {Object} Lowongan  Kriteria lowongan untuk personalisasi CV.
 * @property {string} posisi                 Wajib.
 * @property {?string} perusahaan
 * @property {?string} deskripsi             Teks deskripsi pekerjaan.
 * @property {string[]} kualifikasi          Daftar kualifikasi (bisa kosong).
 * @property {string[]} keterampilan         Daftar skill yang dicari (bisa kosong).
 */

/**
 * REVIEW CV
 * Menilai CV dan memberi saran perbaikan.
 *
 * @param {CvPayload} cv
 * @returns {Promise<{
 *   skor: number,                 // 0 - 100
 *   ringkasan: string,            // kesimpulan singkat
 *   kekuatan: string[],           // hal yang sudah baik
 *   saran: Array<{
 *     bagian: 'umum'|'ringkasan'|'pendidikan'|'pengalaman'|'skills',
 *     prioritas: 'tinggi'|'sedang'|'rendah',
 *     saran: string
 *   }>
 * }>}
 */
async function reviewCv(cv) {
  // TODO (Tim AI): ganti seluruh isi fungsi ini dengan pemanggilan AI yang sebenarnya.
  return {
    skor: 72,
    ringkasan:
      '[DATA DUMMY] Ini hasil review contoh. CV Anda memiliki struktur dasar yang baik, ' +
      'namun deskripsi pengalaman masih bisa dibuat lebih terukur.',
    kekuatan: [
      `[DUMMY] CV memuat ${cv.pendidikan.length} riwayat pendidikan.`,
      `[DUMMY] CV memuat ${cv.skills.length} skill.`,
    ],
    saran: [
      {
        bagian: 'ringkasan',
        prioritas: 'tinggi',
        saran: '[DUMMY] Tulis ringkasan profesional 2-3 kalimat yang menonjolkan keahlian utama Anda.',
      },
      {
        bagian: 'pengalaman',
        prioritas: 'sedang',
        saran: '[DUMMY] Tambahkan angka/hasil terukur pada deskripsi pengalaman (mis. "meningkatkan performa 30%").',
      },
    ],
  };
}

/**
 * PERSONALISASI CV
 * Menyesuaikan CV dengan kriteria sebuah lowongan.
 * Fungsi ini TIDAK menyimpan apa pun ke database, hanya mengembalikan CV versi modifikasi.
 *
 * @param {CvPayload} cv
 * @param {Lowongan} lowongan
 * @returns {Promise<{
 *   cvPersonalisasi: CvPayload,   // bentuk SAMA dengan CvPayload, isinya sudah disesuaikan
 *   perubahan: Array<{ bagian: string, deskripsi: string }>   // daftar ringkas apa saja yang diubah
 * }>}
 */
async function personalizeCv(cv, lowongan) {
  // TODO (Tim AI): ganti seluruh isi fungsi ini dengan pemanggilan AI yang sebenarnya.
  return {
    cvPersonalisasi: {
      ...cv,
      dataDiri: {
        ...cv.dataDiri,
        ringkasan: `[DATA DUMMY] Ringkasan ini akan disesuaikan untuk posisi ${lowongan.posisi}.`,
      },
    },
    perubahan: [
      {
        bagian: 'ringkasan',
        deskripsi: `[DUMMY] Ringkasan disesuaikan dengan posisi ${lowongan.posisi}.`,
      },
    ],
  };
}

module.exports = { IS_MOCK, reviewCv, personalizeCv };
