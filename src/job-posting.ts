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

export const CSV_COLUMNS: (keyof JobPosting)[] = [
  "source", "source_url", "source_post_id", "dedupe_hash", "title", "company_name", "category",
  "employment_type", "location_city", "location_province", "salary_min", "salary_max", "salary_period",
  "requirements", "apply_contact", "raw_text", "posted_at", "crawled_at",
];

const normalize = (value: string | undefined) => (value ?? "").toLowerCase().replace(/\s+/g, " ").trim();

export function dedupeHash(p: Pick<JobPosting, "source" | "title" | "company_name" | "location_city">): string {
  const key = [p.source, p.title, p.company_name, p.location_city].map(normalize).join("|");
  return createHash("sha256").update(key).digest("hex");
}
