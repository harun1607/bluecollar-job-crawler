/**
 * OCR Types — kontrak data untuk semua modul OCR.
 * Ref: rencana_perbaikan_crawler_dan_ocr.md Section 6.6 & 15
 */

export type OcrStatus = "success" | "failed" | "skipped";

export interface OcrResult {
  /** ID media dari Telegram */
  mediaId:        string;
  /** ID pesan Telegram sumber */
  messageId:      number;
  /** Path file gambar yang disimpan lokal */
  mediaPath:      string;
  /** MIME type file: image/jpeg, image/png, dll */
  mediaMimeType:  string;
  /** Status proses OCR */
  ocrStatus:      OcrStatus;
  /** Teks hasil OCR — null jika gagal atau di-skip */
  ocrText:        string | null;
  /** Bahasa yang digunakan engine OCR */
  ocrLanguage:    string;
  /** Nama engine OCR yang digunakan */
  ocrEngine:      string;
  /** Confidence score dari engine (0-100), null jika tidak tersedia */
  ocrConfidence:  number | null;
  /** Waktu proses OCR selesai */
  ocrProcessedAt: string;
  /** Alasan singkat jika gagal atau di-skip */
  failureReason?:  string;
}

export interface MediaInfo {
  /** ID unik media dari Telegram */
  mediaId:    string;
  /** ID pesan sumber */
  messageId:  number;
  /** MIME type yang terdeteksi */
  mimeType:   string;
  /** Ukuran file dalam bytes */
  fileSize:   number;
  /** Lebar gambar dalam piksel (jika tersedia) */
  width?:     number;
  /** Tinggi gambar dalam piksel (jika tersedia) */
  height?:    number;
}