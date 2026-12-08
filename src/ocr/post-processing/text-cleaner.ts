/**
 * Pembersih teks OCR.
 *
 * CATATAN: regex ini awalnya dibuat untuk noise Tesseract.
 * Validasi ulang dengan output PaddleOCR asli (dokumen Bagian 7).
 */
export function cleanOcrText(raw: string): string {
  return raw
    .replace(/([^\w\s])\1{2,}/g, "")
    .replace(/^[\s\-_=|~*#.]{3,}$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}