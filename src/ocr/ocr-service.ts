/**
 * OCR Service
 * Menjalankan Tesseract OCR pada file gambar dan mengembalikan teks.
 * Ref: rencana_perbaikan_crawler_dan_ocr.md Section 6.3, 6.4, 6.6, 6.7
 */

import Tesseract from "tesseract.js";
import type { OcrResult, MediaInfo } from "./ocr-types.ts";

// ---------------------------------------------------------------------------
// Konfigurasi
// ---------------------------------------------------------------------------

/**
 * Bahasa OCR — ind+eng karena poster lowongan sering campur keduanya.
 * Ref: Section 6.3 catatan teknis & Section 15 poin 3.
 */
const OCR_LANGUAGE =
  process.env.OCR_LANGUAGE ?? "ind+eng";

const OCR_ENGINE = "tesseract.js";

// ---------------------------------------------------------------------------
// OCR Service
// ---------------------------------------------------------------------------

/**
 * Jalankan OCR pada satu file gambar.
 *
 * KENAPA: Tesseract dipakai karena gratis, offline, dan support Bahasa
 * Indonesia — sesuai constraint Section 6.3 (tidak pakai API berbayar).
 *
 * KAPAN: Panggil setelah file gambar lolos validateMediaFile().
 * JANGAN panggil langsung dari telegram.ts — selalu lewat index.ts.
 *
 * Kegagalan OCR TIDAK menghentikan proses — return OcrResult dengan
 * status "failed" agar pipeline tetap lanjut (Section 6.7).
 */
export async function runOcr(
  filePath:  string,
  mediaInfo: MediaInfo
): Promise<OcrResult> {
  const startedAt = new Date().toISOString();

  try {
    const result = await Tesseract.recognize(filePath, OCR_LANGUAGE, {
      // Nonaktifkan log internal Tesseract agar tidak campur log kita
      logger: () => {},
    });

    const ocrText       = result.data.text?.trim() ?? null;
    const ocrConfidence = result.data.confidence ?? null;

    return {
      mediaId:        mediaInfo.mediaId,
      messageId:      mediaInfo.messageId,
      mediaPath:      filePath,
      mediaMimeType:  mediaInfo.mimeType,
      ocrStatus:      "success",
      ocrText:        ocrText && ocrText.length > 0 ? ocrText : null,
      ocrLanguage:    OCR_LANGUAGE,
      ocrEngine:      OCR_ENGINE,
      ocrConfidence,
      ocrProcessedAt: startedAt,
    };

  } catch (err) {
    // Kegagalan OCR dicatat tapi TIDAK melempar error ke atas
    // Ref: Section 6.7 — kegagalan OCR tidak boleh hentikan crawling
    return {
      mediaId:        mediaInfo.mediaId,
      messageId:      mediaInfo.messageId,
      mediaPath:      filePath,
      mediaMimeType:  mediaInfo.mimeType,
      ocrStatus:      "failed",
      ocrText:        null,
      ocrLanguage:    OCR_LANGUAGE,
      ocrEngine:      OCR_ENGINE,
      ocrConfidence:  null,
      ocrProcessedAt: startedAt,
      failureReason:  (err as Error).message,
    };
  }
}

/**
 * Skip OCR — untuk file yang tidak lolos validasi.
 *
 * KENAPA: Memastikan setiap media punya OcrResult agar bisa ditelusuri,
 * meskipun tidak diproses. Ref: Section 6.6 field ocr_status = "skipped".
 *
 * KAPAN: Panggil ketika validateMediaFile() return valid: false.
 */
export function skipOcr(
  mediaInfo: MediaInfo,
  reason: string
): OcrResult {
  return {
    mediaId:        mediaInfo.mediaId,
    messageId:      mediaInfo.messageId,
    mediaPath:      "",
    mediaMimeType:  mediaInfo.mimeType,
    ocrStatus:      "skipped",
    ocrText:        null,
    ocrLanguage:    OCR_LANGUAGE,
    ocrEngine:      OCR_ENGINE,
    ocrConfidence:  null,
    ocrProcessedAt: new Date().toISOString(),
    failureReason:  reason,
  };
}