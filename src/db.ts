/**
 * Koneksi PostgreSQL dan fungsi tulis ke tabel staging (crawl_runs, raw_job_postings).
 * Skema: db/schema.sql.
 */

import { Pool } from "pg";
import type { PoolClient } from "pg";
import type { StagedPosting } from "./job-posting.ts";

/**
 * Sumber query: pool bawaan, atau client transaksi (dipakai tes agar data
 * test bisa dibatalkan dengan ROLLBACK).
 */
export type Queryable = Pick<Pool, "query"> | Pick<PoolClient, "query">;

// -- Pool koneksi (dibuat saat pertama dipakai, jadi urutan import dotenv tidak berpengaruh) --

let pool: Pool | null = null;

function getPool(): Pool {
  if (!pool) {
    if (!process.env.DATABASE_URL?.trim()) {
      throw new Error("DATABASE_URL belum diisi — penyimpanan database tidak diaktifkan.");
    }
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

export async function startCrawlRun(
  source: string,
  client?: Queryable,
  startedAt?: Date,
): Promise<number> {
  const db = client ?? getPool();
  const result = await db.query(
    "INSERT INTO crawl_runs (source, started_at) VALUES ($1, COALESCE($2, now())) RETURNING id",
    [source, startedAt ?? null],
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

export async function finishCrawlRun(
  id: number,
  r: CrawlRunResult,
  client?: Queryable,
): Promise<void> {
  const db = client ?? getPool();
  await db.query(
    `UPDATE crawl_runs
        SET finished_at = now(), status = $2, items_found = $3,
            items_new = $4, items_duplicate = $5, error_message = $6
      WHERE id = $1`,
    [id, r.status, r.itemsFound, r.itemsNew, r.itemsDuplicate, r.errorMessage ?? null],
  );
}

// -- raw_job_postings --

/** Status ketersediaan kolom `review_reasons` di server (dicek sekali per proses). */
let reviewReasonsAvailable: boolean | null = null;

/** Apakah server menerima baris staging tanpa judul/kategori (dicek sekali per proses). */
let allowsIncompleteStaging: boolean | null = null;

type ColumnInfo = { column_name: string; is_nullable: string };

async function getStagingColumns(db: Queryable): Promise<ColumnInfo[]> {
  const res = await db.query<ColumnInfo>(
    `SELECT column_name, is_nullable FROM information_schema.columns
      WHERE table_name = 'raw_job_postings'`,
  );
  return res.rows;
}

/**
 * Cek apakah server sudah punya kolom `review_reasons`.
 *
 * Kolom ini ditambahkan lewat migrasi terpisah (lihat db/schema.sql) dan
 * aplikasi tidak boleh menjalankan DDL di server. Kalau belum ada, crawler
 * tetap menyimpan baris staging tanpa alasan kurasi, dan pengguna
 * diperingatkan supaya admin bisa menjalankan migrasinya.
 */
async function hasReviewReasonsColumn(db: Queryable): Promise<boolean> {
  if (reviewReasonsAvailable !== null) return reviewReasonsAvailable;

  const columns = await getStagingColumns(db);
  reviewReasonsAvailable = columns.some((c) => c.column_name === "review_reasons");

  if (!reviewReasonsAvailable) {
    console.warn(
      "[db] Kolom review_reasons belum ada di server — alasan kurasi tidak disimpan. " +
      "Minta admin menjalankan db/schema.sql terbaru.",
    );
  }
  return reviewReasonsAvailable;
}

/**
 * Cek apakah server menerima baris staging tanpa judul/kategori.
 *
 * Skema terbaru (`db/schema.sql`) membuat `title` dan `category` di staging
 * boleh NULL supaya posting yang belum lengkap tetap masuk antrean kurasi.
 * Server yang belum di-migrate masih memakai NOT NULL.
 */
async function serverAllowsIncompleteStaging(db: Queryable): Promise<boolean> {
  if (allowsIncompleteStaging !== null) return allowsIncompleteStaging;

  const columns = await getStagingColumns(db);
  const title  = columns.find((c) => c.column_name === "title");
  const cat    = columns.find((c) => c.column_name === "category");
  allowsIncompleteStaging = title?.is_nullable === "YES" && cat?.is_nullable === "YES";

  if (!allowsIncompleteStaging) {
    console.warn(
      "[db] Server belum menerima baris staging tanpa judul/kategori (kolom masih NOT NULL). " +
      "Baris review hanya tersimpan di CSV antrean kurasi sampai migrasi dijalankan.",
    );
  }
  return allowsIncompleteStaging;
}

/**
 * Simpan satu baris ke raw_job_postings.
 *
 * `review_status` dan `review_reasons` berasal dari baris yang tadi ditulis,
 * supaya antrean kurator tahu status dan alasannya.
 * Kalau dedupe_hash sudah ada, dilewati (ON CONFLICT DO NOTHING).
 * Return true kalau baris baru tersimpan, false kalau duplikat.
 */
export async function insertJobPosting(
  job: StagedPosting,
  crawlRunId: number | null = null,
  client?: Queryable,
): Promise<boolean> {
  const db = client ?? getPool();

  // Kolom `review_reasons` ditambahkan lewat migrasi terpisah. Kalau server
  // belum di-migrate, crawler tetap bisa menyimpan staging — hanya alasan
  // kurasi yang belum tersimpan. Dicek satu kali per proses.
  const withReasons = await hasReviewReasonsColumn(db);

  // Baris staging boleh tanpa judul/kategori (antrean kurasi). Server lama
  // masih memakai NOT NULL, jadi baris seperti itu belum bisa disimpan.
  if ((job.title === null || job.category === null) && !(await serverAllowsIncompleteStaging(db))) {
    throw new Error(
      "Server belum menerima baris staging tanpa judul/kategori — " +
      "baris ini hanya tersimpan di CSV antrean kurasi.",
    );
  }

  const columns = [
    "crawl_run_id", "source", "source_url", "source_post_id", "dedupe_hash",
    "title", "company_name", "category", "employment_type",
    "location_city", "location_province",
    "salary_min", "salary_max", "salary_period",
    "requirements", "apply_contact", "raw_text",
    "posted_at", "crawled_at", "review_status",
  ];
  const values: unknown[] = [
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
    job.review_status,
  ];

  if (withReasons) {
    columns.push("review_reasons");
    values.push(job.review_reasons ?? []);
  }

  const placeholders = columns.map((_, i) => `$${i + 1}`).join(", ");
  const query =
    `INSERT INTO raw_job_postings (${columns.join(", ")}) ` +
    `VALUES (${placeholders}) ` +
    `ON CONFLICT (dedupe_hash) DO NOTHING ` +
    `RETURNING id;`;

  const result = await db.query(query, values);
  return (result.rowCount ?? 0) > 0;
}

/**
 * Jalankan callback di dalam transaksi. Error di dalam callback membuat
 * transaksi dibatalkan (ROLLBACK).
 *
 * `commit: false` dipakai tes: transaksi selalu dibatalkan supaya data uji
 * tidak tertinggal di database lokal.
 */
export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>,
  options?: { commit?: boolean },
): Promise<T> {
  const client = await getPool().connect();
  const shouldCommit = options?.commit !== false;
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    if (shouldCommit) await client.query("COMMIT");
    else await client.query("ROLLBACK");
    return result;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

/** Tutup semua koneksi. Panggil saat proses selesai. */
export async function closeDb(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}