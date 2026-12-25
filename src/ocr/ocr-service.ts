/**
 * OCR Service (orkestrator)
 *
 * TUJUAN: jalankan engine OCR, lalu post-processing yang sama untuk semua engine.
 * INPUT: path gambar + MediaInfo.
 * OUTPUT: OcrResult (kontrak di ocr-types.ts, tidak berubah).
 * KEPUTUSAN DESAIN: confidence difilter per baris, bukan per halaman.
 *         Koreksi karakter dijalankan sebelum cleaning.
 */

import type { OcrResult, MediaInfo } from "./ocr-types.ts";
import type { OcrEngine } from "./engines/ocr-engine.interface.ts";
import { createOcrEngine } from "./engines/engine-factory.ts";
import { cleanOcrText } from "./post-processing/text-cleaner.ts";
import { correctNumericText, correctCommonWords } from "./post-processing/char-correction.ts";
import { filterByLineConfidence } from "./post-processing/confidence-filter.ts";

const OCR_LANGUAGE        = process.env.OCR_LANGUAGE ?? "ind+eng";
const OCR_MIN_TEXT_LENGTH = parseInt(process.env.OCR_MIN_TEXT_LENGTH ?? "20", 10);

let engine: OcrEngine | null = null;

/** Panggil sekali sebelum crawl. Melempar error jika engine tidak siap. */
export async function initOcr(): Promise<string> {
  engine = createOcrEngine();
  try {
    await engine.initialize?.();
  } catch (err) {
    // Jangan sisakan engine yang belum siap — pemanggil boleh lanjut tanpa OCR.
    engine = null;
    throw err;
  }
  return engine.name;
}

/** Panggil sekali setelah crawl selesai. */
export async function disposeOcr(): Promise<void> {
  await engine?.dispose?.();
  engine = null;
}

function engineName(): string {
  return engine?.name ?? process.env.OCR_ENGINE ?? "unknown";
}

export async function runOcr(
  filePath:  string,
  mediaInfo: MediaInfo
): Promise<OcrResult> {
  const startedAt = new Date().toISOString();

  const base = {
    mediaId:        mediaInfo.mediaId,
    messageId:      mediaInfo.messageId,
    mediaPath:      filePath,
    mediaMimeType:  mediaInfo.mimeType,
    ocrLanguage:    OCR_LANGUAGE,
    ocrEngine:      engineName(),
    ocrProcessedAt: startedAt,
  };

  try {
    if (!engine) throw new Error("Engine OCR belum di-initialize. Panggil initOcr() dulu.");

    const raw = await engine.recognize(filePath, OCR_LANGUAGE);

    // Tidak ada teks terdeteksi: kondisi valid, bukan error.
    if (raw.lines.length === 0) {
      return { ...base, ocrStatus: "success", ocrText: null, ocrConfidence: raw.pageConfidence };
    }

    const filtered = filterByLineConfidence(raw.lines);

    if (filtered.keptLineCount === 0) {
      return {
        ...base,
        ocrStatus:     "skipped",
        ocrText:       null,
        ocrConfidence: raw.pageConfidence,
        failureReason: `Semua ${filtered.excludedLineCount} baris di bawah ambang confidence`,
      };
    }

    const cleaned = cleanOcrText(correctCommonWords(correctNumericText(filtered.text)));
    const ocrText = cleaned.length >= OCR_MIN_TEXT_LENGTH ? cleaned : null;

    return {
      ...base,
      ocrStatus:     "success",
      ocrText,
      ocrConfidence: raw.pageConfidence,
      ...(ocrText
        ? {}
        : { failureReason: `Teks terlalu pendek setelah cleaning (${cleaned.length} karakter, min: ${OCR_MIN_TEXT_LENGTH})` }),
    };
  } catch (err) {
    return {
      ...base,
      ocrStatus:     "failed",
      ocrText:       null,
      ocrConfidence: null,
      failureReason: (err as Error).message,
    };
  }
}

export function skipOcr(mediaInfo: MediaInfo, reason: string): OcrResult {
  return {
    mediaId:        mediaInfo.mediaId,
    messageId:      mediaInfo.messageId,
    mediaPath:      "",
    mediaMimeType:  mediaInfo.mimeType,
    ocrStatus:      "skipped",
    ocrText:        null,
    ocrLanguage:    OCR_LANGUAGE,
    ocrEngine:      engineName(),
    ocrConfidence:  null,
    ocrProcessedAt: new Date().toISOString(),
    failureReason:  reason,
  };
}