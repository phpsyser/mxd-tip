export const OCR_TINY_RECOGNITION_MODEL = { name: 'PP-OCRv6_tiny_rec' }
const modelBase = `${import.meta.env.BASE_URL}models/`

export function mxdcOcrModels() {
  return {
    detection: { name: 'PP-OCRv6_tiny_det', url: `${modelBase}detection.tar`, sha256: 'ff6ab415b0a6e0c488550f2fb5d5046f1719848df220b2dc21b56402a65bc05d' },
    recognition: { name: 'PP-OCRv6_small_rec', url: `${modelBase}recognition.tar`, sha256: 'd267ab077a44a0eedb1ea8f8c542d263f211de8e9d7a029bf9fcfff7e5a88fb1' },
  }
}
