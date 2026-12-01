/**
 * OCR Service
 * Menjalankan Tesseract OCR pada file gambar dan mengembalikan teks.
 */

import Tesseract from "tesseract.js";
import type { OcrResult, MediaInfo } from "./ocr-types.ts";

// ---------------------------------------------------------------------------
// Konfigurasi
// ---------------------------------------------------------------------------

const OCR_LANGUAGE = process.env.OCR_LANGUAGE ?? "ind+eng";
const OCR_ENGINE   = "tesseract.js";

/**
 * Minimum confidence score (0–100) agar hasil OCR dianggap valid.
 * Di bawah threshold ini, ocrText di-set null meski ada teks.
 * Default 40 — cukup longgar untuk poster dengan background berwarna.
 */
const OCR_MIN_CONFIDENCE =
  parseInt(process.env.OCR_MIN_CONFIDENCE ?? "40", 10);

/**
 * Minimum panjang teks (karakter) agar dianggap berguna.
 * Mencegah hasil noise seperti "." atau "I" masuk ke extractor.
 */
const OCR_MIN_TEXT_LENGTH =
  parseInt(process.env.OCR_MIN_TEXT_LENGTH ?? "20", 10);

// ---------------------------------------------------------------------------
// Post-processing teks OCR
// ---------------------------------------------------------------------------

/**
 * Bersihkan artefak umum dari output Tesseract pada poster lowongan.
 *
 * KENAPA: Tesseract sering menghasilkan:
 * - Baris kosong berlebih dari whitespace di gambar
 * - Karakter noise dari background (|, _, ~, dll berulang)
 * - Spasi antar karakter yang seharusnya satu kata
 *
 * TIDAK dihapus: angka, tanda baca umum, karakter Latin/Indonesia valid —
 * karena nomor HP, gaji, dan nama kota penting untuk ekstraksi.
 */
function cleanOcrText(raw: string): string {
  return raw
    // Hapus karakter noise berulang (3+ kali karakter non-alfanumerik yang sama)
    .replace(/([^\w\s])\1{2,}/g, "")
    // Hapus baris yang hanya berisi simbol/angka pendek tanpa konteks
    .replace(/^[\s\-_=|~*#.]{3,}$/gm, "")
    // Kompres baris kosong berlebih
    .replace(/\n{3,}/g, "\n\n")
    // Kompres spasi horizontal
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

// ---------------------------------------------------------------------------
// OCR Service
// ---------------------------------------------------------------------------

export async function runOcr(
  filePath:  string,
  mediaInfo: MediaInfo
): Promise<OcrResult> {
  const startedAt = new Date().toISOString();

  try {
    const result = await Tesseract.recognize(filePath, OCR_LANGUAGE, {
      logger: () => {},
    });

    const rawText       = result.data.text?.trim() ?? null;
    const ocrConfidence = result.data.confidence ?? null;

    // ── Filter confidence ─────────────────────────────────────────────────
    // Jika confidence terlalu rendah, teks tidak bisa dipercaya
    if (
      ocrConfidence !== null &&
      ocrConfidence < OCR_MIN_CONFIDENCE
    ) {
      return {
        mediaId:        mediaInfo.mediaId,
        messageId:      mediaInfo.messageId,
        mediaPath:      filePath,
        mediaMimeType:  mediaInfo.mimeType,
        ocrStatus:      "skipped",
        ocrText:        null,
        ocrLanguage:    OCR_LANGUAGE,
        ocrEngine:      OCR_ENGINE,
        ocrConfidence,
        ocrProcessedAt: startedAt,
        failureReason:  `Confidence terlalu rendah: ${ocrConfidence.toFixed(1)} (min: ${OCR_MIN_CONFIDENCE})`,
      };
    }

    // ── Bersihkan dan validasi panjang ────────────────────────────────────
    const cleaned = rawText ? cleanOcrText(rawText) : null;

    const ocrText =
      cleaned && cleaned.length >= OCR_MIN_TEXT_LENGTH ? cleaned : null;

    return {
      mediaId:        mediaInfo.mediaId,
      messageId:      mediaInfo.messageId,
      mediaPath:      filePath,
      mediaMimeType:  mediaInfo.mimeType,
      ocrStatus:      "success",
      ocrText,
      ocrLanguage:    OCR_LANGUAGE,
      ocrEngine:      OCR_ENGINE,
      ocrConfidence,
      ocrProcessedAt: startedAt,
      // Catat alasan jika teks ada tapi terlalu pendek setelah cleaning
      ...(rawText && !ocrText
        ? { failureReason: `Teks terlalu pendek setelah cleaning (${cleaned?.length ?? 0} karakter, min: ${OCR_MIN_TEXT_LENGTH})` }
        : {}),
    };

  } catch (err) {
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