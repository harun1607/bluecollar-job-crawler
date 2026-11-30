/**
 * Media Validator
 * Memeriksa apakah file gambar layak diproses OCR.
 * Ref: rencana_perbaikan_crawler_dan_ocr.md Section 6.2, 6.4, 13
 */

import { stat } from "node:fs/promises";
import path from "node:path";

// ---------------------------------------------------------------------------
// Konfigurasi batas (dapat dioverride via env)
// ---------------------------------------------------------------------------

/** Format yang didukung di tahap pertama (Section 6.2) */
const SUPPORTED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);

/** Batas ukuran file: default 5 MB (Section 13 — risiko file terlalu besar) */
const MAX_FILE_SIZE_BYTES =
  parseInt(process.env.OCR_MAX_FILE_SIZE_BYTES ?? "5242880", 10);

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface ValidationResult {
  valid:   boolean;
  reason?: string;
}

// ---------------------------------------------------------------------------
// Validator utama
// ---------------------------------------------------------------------------

/**
 * Validasi apakah file layak diproses OCR.
 *
 * KENAPA: Mencegah engine OCR menerima file rusak, format tidak
 * didukung, atau terlalu besar yang bisa crash/lambatkan proses.
 *
 * KAPAN: Panggil setelah file berhasil diunduh dari Telegram,
 * sebelum memanggil ocr-service.
 */
export async function validateMediaFile(
  filePath: string,
  mimeType: string
): Promise<ValidationResult> {

  // 1. Cek format yang didukung
  if (!SUPPORTED_MIME_TYPES.has(mimeType.toLowerCase())) {
    return {
      valid:  false,
      reason: `Format tidak didukung: ${mimeType}. Didukung: jpeg, png, webp.`,
    };
  }

  // 2. Cek ekstensi file cocok dengan mime type
  const ext = path.extname(filePath).toLowerCase();
  if (!isExtensionValid(ext, mimeType)) {
    return {
      valid:  false,
      reason: `Ekstensi file (${ext}) tidak cocok dengan mime type (${mimeType}).`,
    };
  }

  // 3. Cek ukuran file
  try {
    const fileStat = await stat(filePath);
    if (fileStat.size === 0) {
      return { valid: false, reason: "File kosong (0 bytes)." };
    }
    if (fileStat.size > MAX_FILE_SIZE_BYTES) {
      return {
        valid:  false,
        reason: `File terlalu besar: ${fileStat.size} bytes (max: ${MAX_FILE_SIZE_BYTES} bytes).`,
      };
    }
  } catch {
    return { valid: false, reason: "File tidak ditemukan atau tidak dapat dibaca." };
  }

  return { valid: true };
}

/**
 * Cek apakah format mime type termasuk yang didukung untuk OCR.
 *
 * KENAPA: Memisahkan cek mime type agar bisa dipakai sebelum download
 * (hemat bandwidth — tidak perlu download file yang tidak akan diproses).
 *
 * KAPAN: Panggil di media-downloader sebelum memutuskan download.
 */
export function isSupportedMimeType(mimeType: string): boolean {
  return SUPPORTED_MIME_TYPES.has(mimeType.toLowerCase());
}

// ---------------------------------------------------------------------------
// Helper
// ---------------------------------------------------------------------------

function isExtensionValid(ext: string, mimeType: string): boolean {
  const map: Record<string, string[]> = {
    "image/jpeg": [".jpg", ".jpeg"],
    "image/jpg":  [".jpg", ".jpeg"],
    "image/png":  [".png"],
    "image/webp": [".webp"],
  };
  return map[mimeType.toLowerCase()]?.includes(ext) ?? true;
}