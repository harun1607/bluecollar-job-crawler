/**
 * Koneksi PostgreSQL dan fungsi insert ke raw_job_postings.
 */

import { Pool } from "pg";
import type { JobPosting } from "./job-posting.ts";

// ── Pool koneksi ─────────────────────────────────────────────────────────────

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

pool.on("error", (err) => {
  console.error("[db] Unexpected error on idle client:", err.message);
});

// ── Fungsi utama ─────────────────────────────────────────────────────────────

/**
 * Insert satu JobPosting ke tabel raw_job_postings.
 * Kalau dedupe_hash sudah ada, lewati (ON CONFLICT DO NOTHING).
 * Return true kalau berhasil insert, false kalau duplikat.
 */
export async function insertJobPosting(job: JobPosting): Promise<boolean> {
  const query = `
    INSERT INTO raw_job_postings (
      source,
      source_url,
      source_post_id,
      dedupe_hash,
      title,
      company_name,
      category,
      employment_type,
      location_city,
      location_province,
      salary_min,
      salary_max,
      salary_period,
      requirements,
      apply_contact,
      raw_text,
      posted_at,
      crawled_at
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7, $8,
      $9, $10, $11, $12, $13, $14, $15,
      $16, $17, $18
    )
    ON CONFLICT (dedupe_hash) DO NOTHING
    RETURNING id;
  `;

  const values = [
    job.source,
    job.source_url,
    job.source_post_id   ?? null,
    job.dedupe_hash,
    job.title,
    job.company_name     ?? null,
    job.category,
    job.employment_type  ?? null,
    job.location_city    ?? null,
    job.location_province ?? null,
    job.salary_min       ?? null,
    job.salary_max       ?? null,
    job.salary_period    ?? null,
    job.requirements     ?? null,
    job.apply_contact    ?? null,
    job.raw_text,
    job.posted_at        ?? null,
    job.crawled_at,
  ];

  const result = await pool.query(query, values);
  return (result.rowCount ?? 0) > 0;
}

/**
 * Insert banyak JobPosting sekaligus.
 * Return jumlah yang berhasil diinsert (duplikat tidak dihitung).
 */
export async function insertJobPostings(jobs: JobPosting[]): Promise<number> {
  if (jobs.length === 0) return 0;

  let inserted = 0;
  for (const job of jobs) {
    const ok = await insertJobPosting(job);
    if (ok) inserted++;
  }
  return inserted;
}

/**
 * Tutup semua koneksi pool — panggil saat proses selesai.
 */
export async function closeDb(): Promise<void> {
  await pool.end();
}