// src/utils/response.js
// Helper response JSON yang seragam di seluruh API.
//
// Sukses : { success: true,  message, data?, meta? }
// Gagal  : { success: false, message, errors? }

/** Response sukses. `data` dan `meta` bersifat opsional. */
const sendSuccess = (res, status, message, data, meta) => {
  const body = { success: true, message };
  if (data !== undefined) body.data = data;
  if (meta !== undefined) body.meta = meta;
  return res.status(status).json(body);
};

/** Response gagal. `errors` (array teks) dipakai untuk daftar kesalahan validasi. */
const sendError = (res, status, message, errors) => {
  const body = { success: false, message };
  if (errors && errors.length) body.errors = errors;
  return res.status(status).json(body);
};

/** 400: validasi input gagal. */
const sendValidationError = (res, errors) => sendError(res, 400, 'Validasi gagal.', errors);

/** 500: error tak terduga di server. Detail error hanya masuk log, tidak dikirim ke client. */
const sendServerError = (res, context, error) => {
  console.error(`${context}:`, error);
  return sendError(res, 500, 'Terjadi kesalahan pada server.');
};

module.exports = { sendSuccess, sendError, sendValidationError, sendServerError };
