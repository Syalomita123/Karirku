// src/services/scraperService.js
// ============================================================
// WEB SCRAPER & DATA SERVICE (Rekomendasi Lowongan Kerja)
// ============================================================
// Strategi: Hybrid Cache-First (TTL 6 jam) + Stale-Cache Fallback.
// Sumber aktif (diverifikasi ramah HTTP & patuh robots.txt):
//   1. Kalibrr Indonesia (public JSON search endpoint)
//   2. Dealls Indonesia  (public JSON explore endpoint)
//
// Aturan khusus lokasi (FR-10):
//   Lowongan WFH / WFA / Remote tetap disimpan dan TIDAK dibuang
//   saat user memfilter berdasarkan `lokasi` tertentu.

const fs = require('fs');
const path = require('path');

const IS_MOCK = false;

const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 jam
const REQUEST_TIMEOUT_MS = 10_000; // 10 detik per sumber
const getCacheFilePath = () =>
  process.env.SCRAPER_CACHE_PATH || path.join(__dirname, '../../data/jobs-cache.json');

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const REMOTE_REGEX = /\b(wfh|wfa|remote|work\s*from\s*(home|anywhere))\b/i;

// Cache in-memory agar request berulang cepat (<5ms) tanpa baca disk tiap kali.
let memoryCache = null;

// ============================================================
// HELPER FORMAT & NORMALISASI
// ============================================================

const toDateOnly = (isoString) => {
  if (!isoString || typeof isoString !== 'string') return null;
  const date = new Date(isoString);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
};

const formatRupiahShort = (amount) => {
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) return null;
  if (amount >= 1_000_000) {
    const juta = amount / 1_000_000;
    const formatted = Number.isInteger(juta) ? String(juta) : juta.toFixed(1).replace(/\.0$/, '');
    return `${formatted} juta`;
  }
  return amount.toLocaleString('id-ID');
};

const formatSalaryRange = (min, max) => {
  const start = formatRupiahShort(min);
  const end = formatRupiahShort(max);
  if (start && end) {
    if (start === end) return `Rp ${start}`;
    if (start.endsWith('juta') && end.endsWith('juta')) {
      return `Rp ${start.replace(' juta', '')}-${end}`;
    }
    return `Rp ${start} - Rp ${end}`;
  }
  if (start) return `Mulai Rp ${start}`;
  if (end) return `Hingga Rp ${end}`;
  return null;
};

const normalizeEmploymentType = (raw) => {
  if (!raw) return null;
  const text = String(raw).trim().toLowerCase().replace(/[_-]/g, ' ');
  if (text.includes('full')) return 'Full-time';
  if (text.includes('part')) return 'Part-time';
  if (text.includes('intern') || text.includes('magang')) return 'Magang';
  if (text.includes('contract') || text.includes('kontrak')) return 'Kontrak';
  if (text.includes('freelance')) return 'Freelance';
  return String(raw).trim();
};

const isRemoteListing = (job) =>
  Boolean(job._isRemote) ||
  REMOTE_REGEX.test(job.lokasi || '') ||
  REMOTE_REGEX.test(job.posisi || '') ||
  REMOTE_REGEX.test(job.tipe || '');

/** Membuang field internal (`_isRemote`) sebelum dikirim ke controller/client. */
const toPublicLowongan = ({ _isRemote, ...publicJob }) => publicJob;

// ============================================================
// FETCH WITH TIMEOUT
// ============================================================

async function fetchJsonWithTimeout(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
        'Accept-Language': 'id-ID,id;q=0.9,en;q=0.8',
      },
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status} dari ${url}`);
    }

    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

// ============================================================
// SCRAPER SUMBER 1: KALIBRR INDONESIA
// ============================================================

async function fetchKalibrrJobs(posisi) {
  const params = new URLSearchParams({
    limit: '30',
    offset: '0',
    country: 'Indonesia',
  });
  if (posisi) params.set('text', posisi);

  const url = `https://www.kalibrr.com/kjs/job_board/search?${params.toString()}`;
  const payload = await fetchJsonWithTimeout(url);
  const rawJobs = Array.isArray(payload?.jobs) ? payload.jobs : [];

  return rawJobs
    .filter((item) => item && item.id && item.name && item.company_name)
    .map((item) => {
      const addr = item.google_location?.address_components || {};
      const cityRegion = [addr.city, addr.region].filter(Boolean).join(', ');
      const isRemote =
        Boolean(item.is_work_from_home) ||
        REMOTE_REGEX.test(item.name || '') ||
        REMOTE_REGEX.test(cityRegion);

      let lokasi = cityRegion || addr.country || null;
      if (isRemote) {
        lokasi = lokasi ? `${lokasi} (Remote/WFH)` : 'Remote (WFH/WFA)';
      }

      const companyCode = item.company?.code || 'company';
      const slug = item.slug || String(item.id);
      const gaji =
        item.salary_shown === false
          ? null
          : formatSalaryRange(item.base_salary, item.maximum_salary);

      return {
        id: `kalibrr-${item.id}`,
        perusahaan: String(item.company_name).trim(),
        posisi: String(item.name).trim(),
        lokasi,
        tipe: normalizeEmploymentType(item.tenure),
        gaji,
        linkLowongan: `https://www.kalibrr.com/c/${companyCode}/jobs/${item.id}/${slug}`,
        sumber: 'Kalibrr',
        tanggalPosting: toDateOnly(item.activation_date),
        _isRemote: isRemote,
      };
    });
}

// ============================================================
// SCRAPER SUMBER 2: DEALLS INDONESIA
// ============================================================

async function fetchDeallsJobs(posisi) {
  const params = new URLSearchParams({
    page: '1',
    limit: '30',
  });
  if (posisi) params.set('search', posisi);

  const url = `https://api.sejutacita.id/v1/explore-job/job?${params.toString()}`;
  const payload = await fetchJsonWithTimeout(url);
  const rawJobs = Array.isArray(payload?.data?.docs) ? payload.data.docs : [];

  return rawJobs
    .filter((item) => item && item.id && item.role && item.company?.name)
    .map((item) => {
      const workplace = String(item.workplaceType || '').toLowerCase();
      const cityName = item.city?.name || null;
      const isRemote =
        workplace === 'remote' ||
        REMOTE_REGEX.test(item.role || '') ||
        REMOTE_REGEX.test(cityName || '');

      let lokasi = cityName || item.country?.name || null;
      if (isRemote) {
        lokasi =
          lokasi && lokasi.toLowerCase() !== 'indonesia'
            ? `${lokasi} (Remote/WFH)`
            : 'Remote (WFH/WFA)';
      } else if (workplace === 'hybrid' && lokasi) {
        lokasi = `${lokasi} (Hybrid)`;
      }

      const firstType = Array.isArray(item.employmentTypes) ? item.employmentTypes[0] : null;
      const companySlug = item.company?.slug || '';
      const linkLowongan = companySlug
        ? `https://dealls.com/loker/${item.slug}~${companySlug}`
        : `https://dealls.com/loker/${item.slug}`;

      return {
        id: `dealls-${item.id}`,
        perusahaan: String(item.company.name).trim(),
        posisi: String(item.role).trim(),
        lokasi,
        tipe: normalizeEmploymentType(firstType),
        gaji: formatSalaryRange(item.salaryRange?.start, item.salaryRange?.end),
        linkLowongan,
        sumber: 'Dealls',
        tanggalPosting: toDateOnly(item.publishedAt || item.createdAt),
        _isRemote: isRemote,
      };
    });
}

// ============================================================
// CACHE (MEMORY + DISK JSON) & DEDUPLIKASI
// ============================================================

function readCache() {
  if (memoryCache) return memoryCache;

  const cachePath = getCacheFilePath();
  try {
    if (!fs.existsSync(cachePath)) return null;
    const parsed = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
    if (parsed && Array.isArray(parsed.jobs) && typeof parsed.updatedAt === 'number') {
      memoryCache = parsed;
      return memoryCache;
    }
  } catch (err) {
    console.warn('Gagal membaca cache lowongan, akan membuat ulang:', err.message);
  }
  return null;
}

function writeCache(jobs) {
  const payload = { updatedAt: Date.now(), jobs };
  memoryCache = payload;

  const cachePath = getCacheFilePath();
  try {
    fs.mkdirSync(path.dirname(cachePath), { recursive: true });
    fs.writeFileSync(cachePath, JSON.stringify(payload, null, 2), 'utf8');
  } catch (err) {
    // Jika filesystem read-only (mis. serverless), cache in-memory tetap berjalan.
    console.warn('Gagal menulis cache lowongan ke disk:', err.message);
  }
}

function _resetMemoryCache() {
  memoryCache = null;
}

function mergeAndDeduplicate(existingJobs, incomingJobs) {
  const byLink = new Map();
  for (const job of [...existingJobs, ...incomingJobs]) {
    if (!job || !job.linkLowongan) continue;
    const key = job.linkLowongan.trim().toLowerCase();
    byLink.set(key, job);
  }

  return Array.from(byLink.values()).sort((a, b) => {
    const dateA = a.tanggalPosting || '0000-00-00';
    const dateB = b.tanggalPosting || '0000-00-00';
    return dateB.localeCompare(dateA);
  });
}

async function scrapeAllSources(posisi = null) {
  const results = await Promise.allSettled([
    fetchKalibrrJobs(posisi),
    fetchDeallsJobs(posisi),
  ]);

  const collected = [];
  const errors = [];

  for (const res of results) {
    if (res.status === 'fulfilled') collected.push(...res.value);
    else errors.push(res.reason);
  }

  if (collected.length === 0 && errors.length > 0) {
    throw new Error(`Semua sumber lowongan gagal: ${errors.map((e) => e.message).join('; ')}`);
  }

  return collected;
}

// ============================================================
// FILTERING (POSISI, LOKASI, & ATURAN WFH/WFA)
// ============================================================

function filterJobs(jobs, { posisi, lokasi }) {
  const posisiLower = posisi ? posisi.toLowerCase() : null;
  const lokasiLower = lokasi ? lokasi.toLowerCase() : null;
  const userWantsRemote = Boolean(lokasiLower && REMOTE_REGEX.test(lokasiLower));

  return jobs.filter((job) => {
    if (posisiLower) {
      const haystack = `${job.posisi || ''} ${job.perusahaan || ''}`.toLowerCase();
      if (!haystack.includes(posisiLower)) return false;
    }

    if (lokasiLower) {
      const remote = isRemoteListing(job);
      if (userWantsRemote) return remote;
      // Aturan FR-10: lowongan WFH/WFA tetap lolos meskipun `lokasi` spesifik diisi.
      if (remote) return true;
      return (job.lokasi || '').toLowerCase().includes(lokasiLower);
    }

    return true;
  });
}

// ============================================================
// PUBLIC API (KONTRAK DENGAN jobController.js)
// ============================================================

/**
 * Memperbarui cache lowongan secara manual (dipakai skrip `npm run scrape`
 * atau penyegaran cache di background).
 */
async function refreshJobCache(keywords = [null]) {
  const existing = readCache()?.jobs || [];
  let merged = existing;

  for (let i = 0; i < keywords.length; i += 1) {
    const fresh = await scrapeAllSources(keywords[i]);
    merged = mergeAndDeduplicate(merged, fresh);
    // Jeda sopan 1 detik antar query berbeda.
    if (i < keywords.length - 1) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }

  writeCache(merged);
  return merged.length;
}

/**
 * AMBIL REKOMENDASI LOWONGAN
 *
 * @param {Object} filters
 * @param {?string} filters.posisi   Kata kunci posisi (opsional), mis. "backend".
 * @param {?string} filters.lokasi   Kata kunci lokasi (opsional), mis. "jakarta".
 * @param {number}  filters.limit    Jumlah maksimum hasil (1-50), sudah divalidasi controller.
 * @returns {Promise<Lowongan[]>}    Diurutkan dari yang terbaru.
 */
async function getJobRecommendations({ posisi = null, lokasi = null, limit = 10 } = {}) {
  const cache = readCache();
  const isFresh = Boolean(cache && Date.now() - cache.updatedAt < CACHE_TTL_MS);

  // 1. Cache-first: jika cache masih segar dan ada hasil yang cocok, langsung kembalikan.
  if (isFresh) {
    const cachedMatches = filterJobs(cache.jobs, { posisi, lokasi });
    if (cachedMatches.length > 0 || !posisi) {
      return cachedMatches.slice(0, limit).map(toPublicLowongan);
    }
  }

  // 2. Cache expired / kosong / cache miss untuk keyword spesifik -> ambil data live.
  try {
    const freshJobs = await scrapeAllSources(posisi);
    const merged = mergeAndDeduplicate(cache?.jobs || [], freshJobs);
    writeCache(merged);

    return filterJobs(merged, { posisi, lokasi }).slice(0, limit).map(toPublicLowongan);
  } catch (liveError) {
    // 3. Stale-cache fallback: jika scraping live gagal, layani cache lama agar demo tetap hidup.
    if (cache && cache.jobs.length > 0) {
      console.warn('Live scrape gagal, menggunakan stale cache:', liveError.message);
      return filterJobs(cache.jobs, { posisi, lokasi }).slice(0, limit).map(toPublicLowongan);
    }
    throw liveError;
  }
}

module.exports = { IS_MOCK, getJobRecommendations, refreshJobCache, _resetMemoryCache };
