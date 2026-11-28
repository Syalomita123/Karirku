// src/scripts/refreshJobs.js
// Skrip utilitas untuk mengisi/menyegarkan cache lowongan sebelum demo UAS.
// Jalankan: npm run scrape

const { refreshJobCache } = require('../services/scraperService');

const SEED_KEYWORDS = [null, 'admin', 'marketing', 'finance', 'developer'];

(async () => {
  console.log('Memulai penyegaran cache lowongan (Kalibrr + Dealls)...');
  const start = Date.now();
  try {
    const total = await refreshJobCache(SEED_KEYWORDS);
    console.log(`Selesai dalam ${((Date.now() - start) / 1000).toFixed(1)}s. Total lowongan tersimpan: ${total}`);
  } catch (err) {
    console.error('Penyegaran cache gagal:', err.message);
    process.exit(1);
  }
})();
