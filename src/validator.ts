/**
 * Validator
 * Memeriksa kelengkapan dan format data hasil normalisasi.
 * Menentukan status akhir: accepted / review / rejected.
 *
 * Prinsip utama (dari SLS):
 * - accepted  : field wajib lengkap, data relevan.
 * - review    : ada indikasi lowongan tapi belum lengkap.
 * - rejected  : tidak relevan sama sekali.
 */

import type { NormalizedJob } from "./normalizer.ts";
import type { Category } from "./job-posting.ts";
import { findPositionList, isBrandOnlyTitle } from "./posting-signals.ts";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ProcessingStatus = "accepted" | "review" | "rejected";

export interface ValidationResult {
  status:   ProcessingStatus;
  /** Alasan singkat untuk log dan audit. */
  reasons:  string[];
  /** true jika lolos semua field wajib. */
  isValid:  boolean;
}

// ---------------------------------------------------------------------------
// Keyword penanda pesan bukan lowongan
// ---------------------------------------------------------------------------

const REJECTION_KEYWORDS: string[] = [
  // Berita / info umum
  "breaking news", "berita terkini", "info cuaca",
  // Promosi produk
  "diskon", "promo", "flash sale", "jual ", "dijual",
  "beli sekarang", "order sekarang", "cod tersedia",
  // Konten tidak relevan
  "cek link bio", "join channel", "subscribe",
  "forward pesan ini", "sebarkan", "viral",
  // Lowongan fiktif / scam
  "kerja dari rumah modal hp", "penghasilan jutaan per hari",
  "tanpa pengalaman langsung diterima", "daftar bayar",
];

// ---------------------------------------------------------------------------
// Validator utama
// ---------------------------------------------------------------------------

export function validateJob(
  job: NormalizedJob,
  rawText: string
): ValidationResult {
  const reasons: string[] = [];

  // ── 1. Cek relevansi dulu ────────────────────────────────────────────────
  if (isRejected(rawText, job)) {
    return {
      status:  "rejected",
      reasons: ["Pesan tidak mengandung informasi lowongan yang relevan."],
      isValid: false,
    };
  }

 // ── 2. Cek field wajib ───────────────────────────────────────────────────
// rawText adalah parameter terpisah (teks asli dari Telegram).
// NormalizedJob menyimpan versi yang sudah dibersihkan sebagai normalizedText.
// Ref: SLS Section 4.4.1 & data-dictionary.md kolom raw_text.
  if (!rawText || rawText.trim().length === 0) {
    reasons.push("raw_text kosong.");
}

  if (!job.jobTitle) {
    reasons.push("job_title tidak ditemukan.");
  }

  if (!job.category) {
    reasons.push("category tidak dapat ditentukan.");
  }

  // Judul yang identik dengan nama perusahaan berarti ekstraktor menangkap
  // brand, bukan posisi. Posting seperti ini wajib dikurasi manual.
  if (job.jobTitle && job.companyName && isSameText(job.jobTitle, job.companyName)) {
    reasons.push("job_title identik dengan company_name — kemungkinan bukan nama posisi.");
  }

  // Judul berupa nama brand tetap lolos di atas saat company_name kosong.
  // Contoh nyata run 28 Des: judul "Dadar Beredar" (nama brand), posisi
  // sebenarnya "Crew Outlet" ada di baris berikutnya.
  if (job.jobTitle && isBrandOnlyTitle(rawText, job.jobTitle)) {
    reasons.push("job_title berisi nama brand, bukan nama posisi.");
  }

  // Poster yang menawarkan beberapa posisi: judul hasil ekstraksi hanya
  // memuat satu, jadi kurator perlu melihat semua pilihan.
  if (job.jobTitle && findPositionList(rawText).length > 1) {
    reasons.push("job_title multi-posisi (lebih dari satu posisi dalam poster) — kurator harus memilih satu posisi.");
  }

  // ── 3. Cek format field opsional yang sudah terisi ───────────────────────
  if (job.salaryMin !== null && job.salaryMax !== null) {
    if (job.salaryMin > job.salaryMax) {
      reasons.push(
        `salary_min (${job.salaryMin}) lebih besar dari salary_max (${job.salaryMax}).`
      );
      // Swap otomatis daripada buang data
      [job.salaryMin, job.salaryMax] = [job.salaryMax, job.salaryMin];
    }
  }

  if (job.applyContact !== null) {
    if (!isValidContact(job.applyContact)) {
      reasons.push(`apply_contact format tidak dikenali: "${job.applyContact}".`);
      // Jangan hapus — biarkan untuk review manual
    }
  }

  // ── 4. Tentukan status ───────────────────────────────────────────────────
  const missingRequired = reasons.some(
    (r) =>
      r.includes("job_title") ||
      r.includes("category") ||
      r.includes("raw_text")
  );

  if (missingRequired) {
    return {
      status:  "review",
      reasons,
      isValid: false,
    };
  }

  if (reasons.length > 0) {
    // Ada masalah format tapi field wajib lengkap — tetap accepted
    // dengan catatan di reasons untuk audit
    return {
      status:  "accepted",
      reasons,
      isValid: true,
    };
  }

  return {
    status:  "accepted",
    reasons: [],
    isValid: true,
  };
}

// ---------------------------------------------------------------------------
// Relevansi checker
// ---------------------------------------------------------------------------

function isRejected(rawText: string, job: NormalizedJob): boolean {
  const lower = rawText.toLowerCase();

  // Cek keyword penolakan
  for (const kw of REJECTION_KEYWORDS) {
    if (lower.includes(kw)) return true;
  }

  // Terlalu pendek — bukan lowongan lengkap
  if (rawText.trim().length < 30) return true;

  // Tidak ada indikasi lowongan sama sekali
  const hasJobIndicator = hasJobRelatedContent(lower);
  if (!hasJobIndicator) return true;

  return false;
}

function hasJobRelatedContent(lowerText: string): boolean {
  const indicators = [
    // Kata kerja rekrutmen
    "dibutuhkan", "dicari", "lowongan", "vacancy",
    "open recruitment", "hiring", "rekrutmen",
    "kami membutuhkan", "bergabung",
    // Label field lowongan
    "posisi", "jabatan", "kualifikasi", "persyaratan",
    "gaji", "salary", "penempatan", "lokasi kerja",
    // Kata kunci kontak rekrutmen
    "kirim cv", "send cv", "lamar", "daftar sekarang",
    "hubungi kami", "wa kami",
  ];

  return indicators.some((kw) => lowerText.includes(kw));
}

// ---------------------------------------------------------------------------
// Format validators
// ---------------------------------------------------------------------------

/** Bandingkan dua nilai teks: huruf kecil, tanpa tanda baca dan spasi berlebih. */
function isSameText(a: string, b: string): boolean {
  const normalize = (value: string): string =>
    value
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .replace(/\s+/g, " ")
      .trim();

  return normalize(a) === normalize(b);
}

function isValidContact(contact: string): boolean {
  // URL
  if (/^https?:\/\//i.test(contact)) return true;

  // Nomor telepon (sudah dinormalisasi ke +62xxx)
  if (/^\+62\d{8,13}$/.test(contact.replace(/\s/g, ""))) return true;

  // Email
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact)) return true;

  return false;
}

// ---------------------------------------------------------------------------
// Helper: cek apakah kategori termasuk blue-collar
// ---------------------------------------------------------------------------

const BLUE_COLLAR_CATEGORIES: Category[] = [
  "driver", "kurir", "gudang", "security", "kebersihan",
  "produksi", "retail", "fnb", "konstruksi", "teknisi", "lainnya",
];

export function isBlueCollar(category: Category | null): boolean {
  if (!category) return false;
  return BLUE_COLLAR_CATEGORIES.includes(category);
}

// ---------------------------------------------------------------------------
// Helper: ringkasan status untuk log
// ---------------------------------------------------------------------------

export function statusLabel(status: ProcessingStatus): string {
  const labels: Record<ProcessingStatus, string> = {
    accepted: "✅ accepted",
    review:   "🔍 review",
    rejected: "❌ rejected",
  };
  return labels[status];
}