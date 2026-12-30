import { createHash } from "node:crypto";

export type Source = "instagram" | "telegram" | "jobstreet" | "glints" | "kalibrr" | "loker_id" | "lainnya";

export type Category =
  | "driver" | "kurir" | "gudang" | "security" | "kebersihan" | "produksi"
  | "retail" | "fnb" | "konstruksi" | "teknisi" | "lainnya";

export type EmploymentType = "full_time" | "part_time" | "contract" | "daily" | "freelance";
export type SalaryPeriod = "month" | "day" | "hour";

// Kontrak data: field di sini = kolom CSV = kolom tabel raw_job_postings (lihat docs/data-dictionary.md).
export interface JobPosting {
  source: Source;
  source_url: string;
  source_post_id?: string;
  dedupe_hash: string;
  title: string;
  company_name?: string;
  category: Category;
  employment_type?: EmploymentType;
  location_city?: string;
  location_province?: string;
  salary_min?: number;
  salary_max?: number;
  salary_period?: SalaryPeriod;
  requirements?: string;
  apply_contact?: string;
  raw_text: string;
  posted_at?: string;
  crawled_at: string;
}

/**
 * Status antrean kurasi untuk baris staging. Sesuai kolom `review_status`
 * di db/schema.sql. `pending` = menunggu kurator, `invalid` = ditolak validator.
 */
export type ReviewStatus = "pending" | "invalid";

/**
 * Baris untuk tabel staging raw_job_postings. Sama dengan JobPosting, tetapi title dan category
 * boleh kosong (data yang perlu dilengkapi kurator) dan membawa alasan pemeriksaan.
 * JobPosting tetap dipakai untuk CSV karena kontrak CSV mewajibkan keduanya.
 */
export interface StagedPosting extends Omit<JobPosting, "title" | "category"> {
  title: string | null;
  category: Category | null;
  review_status: ReviewStatus;
  review_reasons?: string[];
}

export const CSV_COLUMNS: (keyof JobPosting)[] = [
  "source", "source_url", "source_post_id", "dedupe_hash", "title", "company_name", "category",
  "employment_type", "location_city", "location_province", "salary_min", "salary_max", "salary_period",
  "requirements", "apply_contact", "raw_text", "posted_at", "crawled_at",
];

/**
 * Kolom CSV untuk baris staging. Sama seperti CSV_COLUMNS, ditambah status dan
 * alasan kurasi supaya reviewer bisa tahu kenapa posting masuk antrean.
 */
export const STAGED_CSV_COLUMNS: (keyof StagedPosting)[] = [
  ...CSV_COLUMNS, "review_status", "review_reasons",
];

/**
 * ADR-12 & ADR-13 (TDD Bluecollar-Gemini-Vision v1.0):
 * `applicationDeadline` (dihasilkan extractor) dan `salaryText` TIDAK punya
 * kolom di JobPosting/CSV_COLUMNS maupun di db/schema.sql.
 *
 * Keputusan: keduanya bersifat INTERNAL/AUDIT-ONLY.
 * - `salaryText` disimpan sebagai bukti asal angka gaji di audit JSONL.
 * - `applicationDeadline` hanya boleh masuk CSV/DB lewat perubahan skema
 *   resmi (migration terpisah + kamus data + ERD), bukan diam-diam.
 *
 * Kalau nanti kolom `application_deadline` ditambahkan, ubah interface
 * JobPosting, CSV_COLUMNS, dan db/schema.sql dalam satu perubahan.
 */

const normalize = (value: string | undefined) => (value ?? "").toLowerCase().replace(/\s+/g, " ").trim();

export function dedupeHash(p: Pick<JobPosting, "source" | "title" | "company_name" | "location_city">): string {
  const key = [p.source, p.title, p.company_name, p.location_city].map(normalize).join("|");
  return createHash("sha256").update(key).digest("hex");
}

/**
 * Hash untuk baris yang judulnya belum diketahui. Hash semantik (dedupeHash) tidak bisa dipakai,
 * karena dua postingan berbeda tanpa judul akan menghasilkan hash yang sama dan salah satunya hilang.
 * Di sini kuncinya adalah link postingan aslinya.
 */
export function reviewDedupeHash(source: Source, sourceUrl: string): string {
  return createHash("sha256").update(["review", source, sourceUrl].join("|")).digest("hex");
}