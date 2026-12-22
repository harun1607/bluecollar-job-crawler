/**
 * Kontrak data lintas modul untuk tahap ekstraksi.
 */

import type { OcrStatus } from "../ocr/ocr-types.ts";
import type { GeminiExtraction } from "../ai/gemini-types.ts";
import type { ExtractedJob } from "../extractor.ts";

/**
 * Hasil pemrosesan media untuk satu pesan.
 * Path gambar wajib ikut dikembalikan — Gemini membutuhkan file asli,
 * bukan hanya teks OCR.
 */
export interface ProcessedMedia {
  messageId:     number;
  mediaId:       string;
  filePath:      string;
  mimeType:      string;
  ocrText:       string | null;
  ocrStatus:     OcrStatus;
  ocrConfidence: number | null;
  ocrEngine:     string;
  failureReason?: string;
}

export interface QualitySignals {
  hasValidImage:     boolean;
  ocrFailed:         boolean;
  ocrEmpty:          boolean;
  ocrLowConfidence:  boolean;
  missingCoreFields: string[];
  textTooShort:      boolean;
  sourceConflict:    boolean;
}

export interface QualityAssessment {
  needed:  boolean;
  reasons: string[];
  signals: QualitySignals;
}

export interface ReconciliationResult {
  job:            ExtractedJob;
  conflicts:      string[];
  appliedFields:  string[];
  agreedFields:   string[];
}
