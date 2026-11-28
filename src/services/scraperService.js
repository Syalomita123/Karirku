// src/services/scraperService.js
// ============================================================
// PLACEHOLDER UNTUK TIM WEB SCRAPER (Rekomendasi Lowongan)
// ============================================================
// File ini adalah TITIK SAMBUNG antara backend (controller) dan scraper.
// Tim scraper cukup mengganti isi fungsi `getJobRecommendations` dengan
// implementasi asli, tanpa mengubah controller maupun route.
//
// ATURAN KONTRAK (jangan diubah tanpa kabar ke tim backend):
// 1. Fungsi harus `async` dan mengembalikan ARRAY lowongan dengan bentuk seperti di JSDoc.
// 2. Jika scraping gagal (situs sumber down, diblokir, timeout), LEMPAR error.
//    Controller akan menerjemahkannya menjadi response 502 untuk client.
// 3. Setelah implementasi asli selesai, ubah `IS_MOCK` menjadi `false`.
// 4. Scraping itu lambat dan rawan diblokir. Sangat disarankan men-cache hasilnya
//    (mis. disimpan beberapa jam) supaya tidak scraping ulang di setiap request.
// 5. Patuhi robots.txt dan ketentuan situs yang di-scrape.

const IS_MOCK = true;

/**
 * @typedef {Object} Lowongan
 * @property {string} id             ID unik lowongan (boleh berasal dari situs sumber).
 * @property {string} perusahaan
 * @property {string} posisi
 * @property {?string} lokasi
 * @property {?string} tipe          Mis. "Full-time", "Magang", "Kontrak".
 * @property {?string} gaji          Teks rentang gaji jika ada, mis. "Rp 6-9 juta".
 * @property {string} linkLowongan   URL ke halaman lowongan asli.
 * @property {string} sumber         Nama situs sumber, mis. "Glints".
 * @property {?string} tanggalPosting "YYYY-MM-DD"
 */

// Data dummy. Seluruh nama dan link sengaja fiktif.
const MOCK_JOBS = [
  { id: 'mock-1', perusahaan: 'PT Contoh Teknologi Nusantara', posisi: 'Backend Developer', lokasi: 'Jakarta', tipe: 'Full-time', gaji: 'Rp 8-12 juta', linkLowongan: 'https://example.com/lowongan/1', sumber: 'Dummy', tanggalPosting: '2026-11-20' },
  { id: 'mock-2', perusahaan: 'Startup Dummy Indonesia', posisi: 'Node.js Developer', lokasi: 'Bandung', tipe: 'Full-time', gaji: 'Rp 7-10 juta', linkLowongan: 'https://example.com/lowongan/2', sumber: 'Dummy', tanggalPosting: '2026-11-19' },
  { id: 'mock-3', perusahaan: 'CV Percobaan Digital', posisi: 'Frontend Developer', lokasi: 'Yogyakarta', tipe: 'Kontrak', gaji: null, linkLowongan: 'https://example.com/lowongan/3', sumber: 'Dummy', tanggalPosting: '2026-11-18' },
  { id: 'mock-4', perusahaan: 'PT Fiktif Kreasi Mandiri', posisi: 'Data Analyst', lokasi: 'Surabaya', tipe: 'Magang', gaji: 'Rp 2-3 juta', linkLowongan: 'https://example.com/lowongan/4', sumber: 'Dummy', tanggalPosting: '2026-11-15' },
  { id: 'mock-5', perusahaan: 'Contoh Solusi Semarang', posisi: 'Backend Developer', lokasi: 'Semarang', tipe: 'Full-time', gaji: 'Rp 6-9 juta', linkLowongan: 'https://example.com/lowongan/5', sumber: 'Dummy', tanggalPosting: '2026-11-12' },
];

/**
 * AMBIL REKOMENDASI LOWONGAN
 *
 * @param {Object} filters
 * @param {?string} filters.posisi   Kata kunci posisi (opsional), mis. "backend".
 * @param {?string} filters.lokasi   Kata kunci lokasi (opsional), mis. "jakarta".
 * @param {number}  filters.limit    Jumlah maksimum hasil (1-50), sudah divalidasi controller.
 * @returns {Promise<Lowongan[]>}    Urutkan dari yang terbaru.
 */
async function getJobRecommendations({ posisi, lokasi, limit }) {
  // TODO (Tim Scraper): ganti seluruh isi fungsi ini dengan scraper yang sebenarnya.
  const contains = (text, keyword) => (text || '').toLowerCase().includes(keyword.toLowerCase());

  return MOCK_JOBS.filter((job) => (!posisi || contains(job.posisi, posisi)) && (!lokasi || contains(job.lokasi, lokasi))).slice(
    0,
    limit
  );
}

module.exports = { IS_MOCK, getJobRecommendations };
