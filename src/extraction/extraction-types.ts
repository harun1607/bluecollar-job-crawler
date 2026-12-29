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
  /** Judul posting tertangkap sebagai nama brand, bukan nama posisi. */
  brandOnlyTitle:    boolean;
  /** Poster menawarkan lebih dari satu posisi. */
  multiPosition:     boolean;
}

export interface QualityAssessment {
  needed:  boolean;
  reasons: string[];
  signals: QualitySignals;
}

/**
 * Tingkat dampak konflik antara extractor dan Gemini (T-5).
 * - blocking : konflik mengubah isi posting → menurunkan status ke review.
 * - cosmetic : beda format/superset → hanya dicatat di laporan.
 */
export type ConflictSeverity = "blocking" | "cosmetic";

export interface ReconciliationResult {
  job:            ExtractedJob;
  conflicts:      string[];
  /** Konflik yang benar-benar mengubah isi posting (menurunkan status). */
  blockingConflicts:  string[];
  /** Konflik kosmetik (beda format/superset) — dicatat, tidak memblokir. */
  cosmeticConflicts:  string[];
  appliedFields:  string[];
  agreedFields:   string[];
}
