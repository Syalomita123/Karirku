// tests/scraperService.test.js
// Unit test terisolasi untuk src/services/scraperService.js (tanpa network call asli).
// Jalankan: npm test

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const scraperService = require('../src/services/scraperService');

const KALIBRR_FIXTURE = {
  jobs: [
    {
      id: 101,
      name: 'Backend Developer',
      slug: 'backend-developer',
      company_name: 'PT Maju Jaya',
      company: { code: 'majujaya' },
      google_location: { address_components: { city: 'Semarang', region: 'Jawa Tengah', country: 'Indonesia' } },
      is_work_from_home: false,
      tenure: 'Full time',
      base_salary: 8_000_000,
      maximum_salary: 12_000_000,
      salary_shown: true,
      activation_date: '2026-11-27T08:00:00Z',
    },
    {
      id: 102,
      name: 'Customer Support Specialist',
      slug: 'customer-support',
      company_name: 'PT Remote Nusantara',
      company: { code: 'remotenusantara' },
      google_location: { address_components: { city: 'Jakarta', region: 'DKI Jakarta', country: 'Indonesia' } },
      is_work_from_home: true,
      tenure: 'Contract',
      base_salary: 6_000_000,
      maximum_salary: 6_000_000,
      salary_shown: true,
      activation_date: '2026-11-28T05:00:00Z',
    },
    {
      id: 103,
      name: 'Finance Staff',
      slug: 'finance-staff',
      company_name: 'PT Rahasia Gaji',
      company: { code: 'rahasiagaji' },
      google_location: { address_components: { city: 'Jakarta', region: 'DKI Jakarta', country: 'Indonesia' } },
      is_work_from_home: false,
      tenure: 'Full time',
      base_salary: 7_000_000,
      maximum_salary: 9_000_000,
      salary_shown: false,
      activation_date: '2026-11-25T05:00:00Z',
    },
  ],
};

const DEALLS_FIXTURE = {
  data: {
    docs: [
      {
        id: 'd-201',
        slug: 'marketing-intern',
        role: 'Marketing Intern',
        company: { name: 'Startup Kreatif', slug: 'startup-kreatif' },
        city: { name: 'Bandung' },
        country: { name: 'Indonesia' },
        workplaceType: 'onSite',
        employmentTypes: ['internship'],
        salaryRange: { start: 2_500_000, end: 3_500_000 },
        publishedAt: '2026-11-26T10:00:00Z',
      },
      {
        id: 'd-202',
        slug: 'remote-copywriter',
        role: 'Copywriter (WFA)',
        company: { name: 'Agensi Bebas', slug: 'agensi-bebas' },
        city: { name: 'Indonesia' },
        country: { name: 'Indonesia' },
        workplaceType: 'remote',
        employmentTypes: ['fullTime'],
        salaryRange: { start: 5_000_000, end: 7_000_000 },
        publishedAt: '2026-11-28T09:00:00Z',
      },
    ],
  },
};

function makeJsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

describe('scraperService', () => {
  let originalFetch;
  let tempDir;
  let tempCachePath;

  beforeEach(() => {
    originalFetch = global.fetch;
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'karirku-scraper-test-'));
    tempCachePath = path.join(tempDir, 'jobs-cache.json');
    process.env.SCRAPER_CACHE_PATH = tempCachePath;
    scraperService._resetMemoryCache();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    delete process.env.SCRAPER_CACHE_PATH;
    scraperService._resetMemoryCache();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('mengekspor IS_MOCK = false', () => {
    assert.equal(scraperService.IS_MOCK, false);
  });

  it('menormalisasi data Kalibrr & Dealls sesuai kontrak Lowongan dan mengurutkan dari terbaru', async () => {
    global.fetch = async (url) => {
      if (url.includes('kalibrr.com')) return makeJsonResponse(KALIBRR_FIXTURE);
      if (url.includes('sejutacita.id')) return makeJsonResponse(DEALLS_FIXTURE);
      throw new Error(`Unexpected URL: ${url}`);
    };

    const jobs = await scraperService.getJobRecommendations({ limit: 10 });

    assert.equal(jobs.length, 5);
    // Urutan terbaru: 2026-11-28 dulu
    assert.equal(jobs[0].tanggalPosting, '2026-11-28');
    assert.equal(jobs[jobs.length - 1].tanggalPosting, '2026-11-25');

    // Tidak ada field internal yang bocor
    for (const job of jobs) {
      assert.equal('_isRemote' in job, false);
      assert.ok(job.id && job.perusahaan && job.posisi && job.linkLowongan && job.sumber);
    }

    // Cek format gaji & tipe
    const backend = jobs.find((j) => j.id === 'kalibrr-101');
    assert.equal(backend.gaji, 'Rp 8-12 juta');
    assert.equal(backend.tipe, 'Full-time');
    assert.equal(backend.linkLowongan, 'https://www.kalibrr.com/c/majujaya/jobs/101/backend-developer');

    const hiddenSalary = jobs.find((j) => j.id === 'kalibrr-103');
    assert.equal(hiddenSalary.gaji, null);

    const intern = jobs.find((j) => j.id === 'dealls-d-201');
    assert.equal(intern.tipe, 'Magang');
    assert.equal(intern.gaji, 'Rp 2.5-3.5 juta');
    assert.equal(intern.linkLowongan, 'https://dealls.com/loker/marketing-intern~startup-kreatif');
  });

  it('menerapkan aturan FR-10: lowongan WFH/WFA tetap lolos filter lokasi spesifik, onsite kota lain dibuang', async () => {
    global.fetch = async (url) => {
      if (url.includes('kalibrr.com')) return makeJsonResponse(KALIBRR_FIXTURE);
      if (url.includes('sejutacita.id')) return makeJsonResponse(DEALLS_FIXTURE);
      throw new Error(`Unexpected URL: ${url}`);
    };

    const semarangJobs = await scraperService.getJobRecommendations({ lokasi: 'semarang', limit: 10 });
    const ids = semarangJobs.map((j) => j.id);

    assert.ok(ids.includes('kalibrr-101'), 'Onsite Semarang harus masuk');
    assert.ok(ids.includes('kalibrr-102'), 'WFH Kalibrr harus bypass filter lokasi');
    assert.ok(ids.includes('dealls-d-202'), 'WFA Dealls harus bypass filter lokasi');
    assert.equal(ids.includes('kalibrr-103'), false, 'Onsite Jakarta tidak boleh masuk');
    assert.equal(ids.includes('dealls-d-201'), false, 'Onsite Bandung tidak boleh masuk');
  });

  it('mengembalikan hanya lowongan remote jika user mencari lokasi=wfh atau remote', async () => {
    global.fetch = async (url) => {
      if (url.includes('kalibrr.com')) return makeJsonResponse(KALIBRR_FIXTURE);
      if (url.includes('sejutacita.id')) return makeJsonResponse(DEALLS_FIXTURE);
      throw new Error(`Unexpected URL: ${url}`);
    };

    const remoteJobs = await scraperService.getJobRecommendations({ lokasi: 'wfh', limit: 10 });
    assert.deepEqual(
      remoteJobs.map((j) => j.id).sort(),
      ['dealls-d-202', 'kalibrr-102']
    );
  });

  it('melayani request kedua dari cache tanpa memanggil fetch ulang', async () => {
    let fetchCount = 0;
    global.fetch = async (url) => {
      fetchCount += 1;
      if (url.includes('kalibrr.com')) return makeJsonResponse(KALIBRR_FIXTURE);
      if (url.includes('sejutacita.id')) return makeJsonResponse(DEALLS_FIXTURE);
      throw new Error(`Unexpected URL: ${url}`);
    };

    await scraperService.getJobRecommendations({ limit: 5 });
    assert.equal(fetchCount, 2); // 1 Kalibrr + 1 Dealls

    await scraperService.getJobRecommendations({ posisi: 'backend', limit: 5 });
    assert.equal(fetchCount, 2, 'Harus memakai cache tanpa fetch ulang');
  });

  it('tetap mengembalikan hasil jika salah satu sumber gagal (partial failure)', async () => {
    global.fetch = async (url) => {
      if (url.includes('kalibrr.com')) return makeJsonResponse({}, 503);
      if (url.includes('sejutacita.id')) return makeJsonResponse(DEALLS_FIXTURE);
      throw new Error(`Unexpected URL: ${url}`);
    };

    const jobs = await scraperService.getJobRecommendations({ limit: 10 });
    assert.equal(jobs.length, 2);
    assert.ok(jobs.every((j) => j.sumber === 'Dealls'));
  });

  it('memakai stale-cache fallback jika cache kedaluwarsa dan semua sumber live gagal', async () => {
    // Tulis stale cache (12 jam lalu) ke disk
    const stalePayload = {
      updatedAt: Date.now() - 12 * 60 * 60 * 1000,
      jobs: [
        {
          id: 'kalibrr-999',
          perusahaan: 'PT Cadangan Aman',
          posisi: 'Admin Operasional',
          lokasi: 'Yogyakarta',
          tipe: 'Full-time',
          gaji: 'Rp 4-5 juta',
          linkLowongan: 'https://www.kalibrr.com/c/cadangan/jobs/999/admin',
          sumber: 'Kalibrr',
          tanggalPosting: '2026-11-20',
          _isRemote: false,
        },
      ],
    };
    fs.writeFileSync(tempCachePath, JSON.stringify(stalePayload), 'utf8');

    global.fetch = async () => {
      throw new Error('Network offline');
    };

    const jobs = await scraperService.getJobRecommendations({ limit: 5 });
    assert.equal(jobs.length, 1);
    assert.equal(jobs[0].id, 'kalibrr-999');
  });

  it('melempar error jika semua sumber gagal dan cache kosong (agar controller membalas 502)', async () => {
    global.fetch = async () => {
      throw new Error('Network offline');
    };

    await assert.rejects(
      () => scraperService.getJobRecommendations({ limit: 5 }),
      /Semua sumber lowongan gagal/
    );
  });
});
