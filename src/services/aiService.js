// src/services/aiService.js
const IS_MOCK = false;

const API_KEY = process.env.AI_API_KEY;
const MODEL = process.env.AI_MODEL || 'gemini-2.5-flash';
const TIMEOUT_MS = Number(process.env.AI_TIMEOUT_MS) || 30000;

async function callGemini(prompt) {
  if (!API_KEY) {
    throw new Error('AI_API_KEY belum diatur di file .env');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${API_KEY}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`Gemini API error (${response.status}): ${errText}`);
    }

    const data = await response.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      throw new Error('Respons dari Gemini kosong.');
    }

    return JSON.parse(rawText);
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error(`Permintaan AI timeout melebihi ${TIMEOUT_MS}ms`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function reviewCv(cv) {
  const prompt = `Kamu adalah HR Recruiter & ATS Specialist profesional. Evaluasi data CV berikut secara jujur, objektif, dan konstruktif dalam Bahasa Indonesia.

Data CV:
${JSON.stringify(cv, null, 2)}

Balas HANYA dengan satu objek JSON valid tanpa teks tambahan:
{
  "skor": 85,
  "ringkasan": "Ringkasan penilaian keseluruhan CV dalam 2-3 kalimat.",
  "kekuatan": ["Poin kekuatan 1", "Poin kekuatan 2"],
  "saran": ["Saran perbaikan konkret 1", "Saran perbaikan konkret 2"]
}`;

  const text = await callLlm({
    system: 'Kamu adalah evaluator CV ATS profesional. Balas hanya dalam JSON valid.',
    user: prompt,
  });

  const ai = parseJsonAnswer(text);
  const skor = Math.min(100, Math.max(0, Math.round(Number(ai.skor) || 70)));

  return {
    skor,
    ringkasan: isText(ai.ringkasan)
      ? ai.ringkasan.trim()
      : 'CV sudah memiliki struktur dasar yang baik dan dapat ditingkatkan dengan pencapaian terukur.',
    kekuatan: asArray(ai.kekuatan).filter(isText).map((s) => s.trim()),
    saran: asArray(ai.saran).filter(isText).map((s) => s.trim()),
  };
}

async function personalizeCv(cv, lowongan) {
  const prompt = `
Kamu adalah pakar optimasi CV ATS. Sesuaikan data CV kandidat agar relevan dengan lowongan berikut tanpa mengarang pengalaman palsu. Kembalikan HANYA JSON valid dengan struktur persis:
{
  "cvPersonalisasi": ${JSON.stringify(cv)},
  "perubahan": [
    {
      "bagian": "string nama bagian yang diubah",
      "deskripsi": "string penjelasan singkat perubahan"
    }
  ]
}

Kriteria Lowongan:
${JSON.stringify(lowongan, null, 2)}
`;

  return await callGemini(prompt);
}

module.exports = { IS_MOCK, reviewCv, personalizeCv };