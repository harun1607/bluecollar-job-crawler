/**
 * Koneksi PostgreSQL dan fungsi tulis ke tabel staging (crawl_runs, raw_job_postings).
 * Skema: db/schema.sql.
 */

import { Pool } from "pg";
import type { StagedPosting } from "./job-posting.ts";

// -- Pool koneksi (dibuat saat pertama dipakai, jadi urutan import dotenv tidak berpengaruh) --

let pool: Pool | null = null;

function getPool(): Pool {
  if (!pool) {
    pool = new Pool({ connectionString: process.env.DATABASE_URL });
    pool.on("error", (err: Error) => {
      console.error("[db] Unexpected error on idle client:", err.message);
    });
  }
  return pool;
}

/** Penulisan ke database aktif hanya kalau DATABASE_URL diisi. */
export function isDbEnabled(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

// -- crawl_runs --

export async function startCrawlRun(source: string): Promise<number> {
  const result = await getPool().query(
    "INSERT INTO crawl_runs (source) VALUES ($1) RETURNING id",
    [source],
  );
  return Number(result.rows[0].id);
}

export interface CrawlRunResult {
  status: "success" | "failed";
  itemsFound: number;
  itemsNew: number;
  itemsDuplicate: number;
  errorMessage?: string;
}

export async function finishCrawlRun(id: number, r: CrawlRunResult): Promise<void> {
  await getPool().query(
    `UPDATE crawl_runs
        SET finished_at = now(), status = $2, items_found = $3,
            items_new = $4, items_duplicate = $5, error_message = $6
      WHERE id = $1`,
    [id, r.status, r.itemsFound, r.itemsNew, r.itemsDuplicate, r.errorMessage ?? null],
  );
}

// -- raw_job_postings --

/**
 * Simpan satu baris ke raw_job_postings dengan review_status 'pending'.
 * Kalau dedupe_hash sudah ada, dilewati (ON CONFLICT DO NOTHING).
 * Return true kalau baris baru tersimpan, false kalau duplikat.
 */
export async function insertJobPosting(
  job: StagedPosting,
  crawlRunId: number | null = null,
): Promise<boolean> {
  const query = `
    INSERT INTO raw_job_postings (
      crawl_run_id, source, source_url, source_post_id, dedupe_hash,
      title, company_name, category, employment_type,
      location_city, location_province,
      salary_min, salary_max, salary_period,
      requirements, apply_contact, raw_text,
      posted_at, crawled_at, review_reasons
    ) VALUES (
      $1, $2, $3, $4, $5,
      $6, $7, $8, $9,
      $10, $11,
      $12, $13, $14,
      $15, $16, $17,
      $18, $19, $20
    )
    ON CONFLICT (dedupe_hash) DO NOTHING
    RETURNING id;
  `;

  const values = [
    crawlRunId,
    job.source,
    job.source_url,
    job.source_post_id    ?? null,
    job.dedupe_hash,
    job.title             ?? null,
    job.company_name      ?? null,
    job.category          ?? null,
    job.employment_type   ?? null,
    job.location_city     ?? null,
    job.location_province ?? null,
    job.salary_min        ?? null,
    job.salary_max        ?? null,
    job.salary_period     ?? null,
    job.requirements      ?? null,
    job.apply_contact     ?? null,
    job.raw_text,
    job.posted_at         ?? null,
    job.crawled_at,
    job.review_reasons    ?? [],
  ];

  const result = await getPool().query(query, values);
  return (result.rowCount ?? 0) > 0;
}

/** Tutup semua koneksi. Panggil saat proses selesai. */
export async function closeDb(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}