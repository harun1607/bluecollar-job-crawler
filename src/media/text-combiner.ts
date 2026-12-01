/**
 * Text Combiner
 * Menggabungkan teks pesan Telegram dengan teks hasil OCR.
 */

export type ExtractionSource = "telegram_text" | "ocr" | "combined";

export interface CombinedText {
  text:   string;
  source: ExtractionSource;
}

// ---------------------------------------------------------------------------
// Helper: deteksi apakah dua teks terlalu mirip
// ---------------------------------------------------------------------------

/**
 * Hitung similarity kasar antara dua teks menggunakan overlap kata unik.
 * Tidak butuh library — cukup untuk deteksi duplikasi poster yang sama.
 *
 * KENAPA: Jika gambar berisi teks yang sama dengan caption Telegram,
 * menggabungkan keduanya hanya menambah noise tanpa informasi baru.
 * Threshold 0.85 = 85% kata yang sama → dianggap duplikat.
 */
function isSimilarContent(a: string, b: string, threshold = 0.85): boolean {
  const wordsA = new Set(a.toLowerCase().split(/\s+/).filter((w) => w.length > 2));
  const wordsB = new Set(b.toLowerCase().split(/\s+/).filter((w) => w.length > 2));

  if (wordsA.size === 0 || wordsB.size === 0) return false;

  let overlap = 0;
  for (const w of wordsA) {
    if (wordsB.has(w)) overlap++;
  }

  // Jaccard similarity: irisan / gabungan
  const union = new Set([...wordsA, ...wordsB]).size;
  return overlap / union >= threshold;
}

// ---------------------------------------------------------------------------
// Combiner
// ---------------------------------------------------------------------------

export function combineTexts(
  telegramText: string | null,
  ocrText:      string | null
): CombinedText | null {

  const hasTelegram = telegramText && telegramText.trim().length > 0;
  const hasOcr      = ocrText && ocrText.trim().length > 0;

  if (!hasTelegram && !hasOcr) return null;

  if (hasTelegram && !hasOcr) {
    return { text: telegramText!.trim(), source: "telegram_text" };
  }

  if (!hasTelegram && hasOcr) {
    return { text: ocrText!.trim(), source: "ocr" };
  }

  // Keduanya ada — cek apakah isinya terlalu mirip
  // Jika ya, cukup pakai teks Telegram (lebih bersih, sudah terformat)
  if (isSimilarContent(telegramText!.trim(), ocrText!.trim())) {
    return { text: telegramText!.trim(), source: "telegram_text" };
  }

  // Konten berbeda — gabung dengan separator
  const combined = [
    telegramText!.trim(),
    "--- [OCR] ---",
    ocrText!.trim(),
  ].join("\n\n");

  return { text: combined, source: "combined" };
}