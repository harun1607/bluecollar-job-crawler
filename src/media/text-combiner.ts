/**
 * Text Combiner
 * Menggabungkan teks pesan Telegram dengan teks hasil OCR.
 * Ref: rencana_perbaikan_crawler_dan_ocr.md Section 5.1, 9.1
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ExtractionSource = "telegram_text" | "ocr" | "combined";

export interface CombinedText {
  /** Teks gabungan yang akan dikirim ke extractor */
  text:   string;
  /** Asal teks untuk keterlacakan */
  source: ExtractionSource;
}

// ---------------------------------------------------------------------------
// Combiner
// ---------------------------------------------------------------------------

/**
 * Gabungkan teks Telegram dan teks OCR menjadi satu teks untuk ekstraksi.
 *
 * KENAPA: Extractor hanya butuh satu string teks. Tapi sumber teks harus
 * dicatat agar hasil ekstraksi bisa ditelusuri ke pesan atau gambar.
 * Ref: Section 5.1 — "sistem menyimpan asal teks".
 *
 * KAPAN: Panggil setelah OCR selesai (atau skip), sebelum extractJobInfo().
 * Selalu gunakan fungsi ini — jangan langsung gabung string di index.ts.
 *
 * Aturan penggabungan:
 * - Teks Telegram adalah sumber utama (Section 5.1).
 * - OCR adalah sumber tambahan, bukan pengganti.
 * - Jika keduanya ada, gabung dengan separator agar extractor bisa baca.
 * - Jika hanya salah satu ada, pakai yang ada.
 * - Jika keduanya kosong, return null.
 */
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

  // Keduanya ada — gabung dengan separator yang jelas
  const combined = [
    telegramText!.trim(),
    "--- [OCR] ---",
    ocrText!.trim(),
  ].join("\n\n");

  return { text: combined, source: "combined" };
}