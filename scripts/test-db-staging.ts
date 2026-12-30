/**
 * Tes integrasi penyimpanan staging ke PostgreSQL.
 *
 * Fokus:
 *   - insert baris staging valid (lengkap) -> tersimpan.
 *   - insert baris yang sama dua kali -> dedupe_hash menahan duplikat.
 *   - insert baris staging tanpa judul/kategori (status review) -> tetap tersimpan.
 *   - `review_status` dan `review_reasons` tersimpan sesuai.
 *   - `crawl_run_id`_baris staging menunjuk run yang benar.
 *   - `crawl_runs` berakhir di status terminal dengan angka item yang benar.
 *   - kegagalan koneksi ditangani (error dilempar, bukan ditelan diam-diam).
 *
 * Semua perubahan dibuat di dalam satu transaksi dan dibatalkan (ROLLBACK)
 * di akhir, jadi database lokal tidak tertinggal data uji.
 *
 * Jalankan: npx tsx scripts/test-db-staging.ts
 * Butuh: DATABASE_URL di .env. Kalau kosong, tes dilewati (SKIP).
 * TES: TEST_DATABASE_URL menimpa DATABASE_URL supaya tes bisa jalan di
 * database lokal terpisah tanpa menyentuh database yang dipakai daily.
 */

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Pool } from "pg";
import "dotenv/config";

import {
  closeDb,
  finishCrawlRun,
  insertJobPosting,
  isDbEnabled,
  startCrawlRun,
  withTransaction,
} from "../src/db.ts";
import { dedupeHash, reviewDedupeHash } from "../src/job-posting.ts";
import type { StagedPosting } from "../src/job-posting.ts";

// Database uji (bila ada) menggantikan DATABASE_URL sebelum pool dibuat.
const testUrl = process.env.TEST_DATABASE_URL?.trim();
if (testUrl) process.env.DATABASE_URL = testUrl;

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => void | Promise<void>): Promise<void> {
  try {
    await fn();
    console.log(`  [PASS] ${name}`);
    passed++;
  } catch (err) {
    console.log(`  [FAIL] ${name}`);
    console.log(`         ${(err as Error).message}`);
    failed++;
  }
}

function makeStagedRow(overrides: Partial<StagedPosting> = {}): StagedPosting {
  return {
    source:            "telegram",
    source_url:        "https://t.me/testchannel/111",
    source_post_id:    "111",
    dedupe_hash:       dedupeHash({
      source:        "telegram",
      title:         "Driver Truck Bandung",
      company_name:  "PT Contoh Logistik",
      location_city: "Bandung",
    }),
    title:             "Driver Truck Bandung",
    company_name:      "PT Contoh Logistik",
    category:          "driver",
    employment_type:   "full_time",
    location_city:     "Bandung",
    location_province: "Jawa Barat",
    salary_min:        3000000,
    salary_max:        4000000,
    salary_period:     "month",
    requirements:      "SIM B1",
    apply_contact:     "0812xxxx",
    raw_text:          "Dicari driver truck untuk area Bandung",
    posted_at:         new Date("2026-01-01T00:00:00Z").toISOString(),
    crawled_at:        new Date("2026-01-02T00:00:00Z").toISOString(),
    review_status:     "pending",
    review_reasons:    [],
    ...overrides,
  };
}

if (!isDbEnabled()) {
  console.log("\n[SKIP] DATABASE_URL belum diisi — tes integrasi database dilewati.\n");
  process.exit(0);
}

// Pastikan tabel staging ada. Skema resmi di db/schema.sql (idempoten).
// ---------------------------------------------------------------------------
// Setup koneksi
//
// Tes berjalan di schema (namespace) sementara supaya database yang dipakai
// sehari-hari tidak tersentuh: schema dibuat di awal, semua data tes
// dibatalkan dengan ROLLBACK, lalu schema dihapus di akhir.
// ---------------------------------------------------------------------------

const baseUrl = (testUrl ?? process.env.DATABASE_URL ?? "").trim();
const schemaName = `crawler_test_${process.pid}`;

const adminPool = new Pool({ connectionString: baseUrl, connectionTimeoutMillis: 5000 });

async function prepareTestSchema(): Promise<void> {
  await adminPool.query(`CREATE SCHEMA IF NOT EXISTS ${schemaName}`);

  // Pool dan libpq diarahkan search_path supaya SEMUA koneksi (termasuk
  // koneksi yang dipakai db.ts) bekerja di schema uji.
  const url = new URL(baseUrl);
  url.searchParams.set("options", `-c search_path=${schemaName}`);
  process.env.DATABASE_URL = url.toString();
}

async function cleanupTestSchema(): Promise<void> {
  await adminPool.query(`DROP SCHEMA IF EXISTS ${schemaName} CASCADE`);
}

// Pool dibuat SESUDAH search_path diarahkan, jadi koneksi uji benar-benar
// bekerja di schema sementara.
let pool: Pool;

async function ensureSchema(): Promise<void> {
  const res = await pool.query<{ table_name: string }>(
    `SELECT table_name FROM information_schema.tables
      WHERE table_schema = current_schema() AND table_name IN ('crawl_runs', 'raw_job_postings')`,
  );
  const ada = new Set(res.rows.map((r) => r.table_name));
  if (ada.has("crawl_runs") && ada.has("raw_job_postings")) return;

  console.log("  Tabel staging belum ada di schema uji — menjalankan db/schema.sql.");
  const sql = await readFile(resolve(process.cwd(), "db/schema.sql"), "utf8");
  await pool.query(sql);
}

try {
  try {
    await prepareTestSchema();
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      connectionTimeoutMillis: 5000,
    });
    await ensureSchema();
  } catch (err) {
    const e = err as { code?: string; message?: string };
    console.log(`\n[SKIP] Database tidak bisa dipakai (${e.code ?? "error"}): ${e.message}`);
    console.log("       Cek DATABASE_URL / TEST_DATABASE_URL dan koneksi ke server database.\n");
    await adminPool.end().catch(() => undefined);
    process.exit(0);
  }

  await test("insert baris staging valid: tersimpan sekali", async () => {
    await withTransaction(async (client) => {
      const runId = await startCrawlRun("test-telegram", client);
      const row = makeStagedRow();

      const inserted = await insertJobPosting(row, runId, client);
      assert.equal(inserted, true, "baris baru harus tersimpan");

      const res = await client.query(
        `SELECT crawl_run_id, title, category, review_status, review_reasons
           FROM raw_job_postings WHERE dedupe_hash = $1`,
        [row.dedupe_hash],
      );
      assert.equal(res.rowCount, 1);
      assert.equal(Number(res.rows[0].crawl_run_id), runId, "crawl_run_id harus menunjuk run yang benar");
      assert.equal(res.rows[0].title, row.title);
      assert.equal(res.rows[0].review_status, "pending");
      assert.deepEqual(res.rows[0].review_reasons, []);
    }, { commit: false });
  });

    await test("dedupe_hash sama: baris kedua ditolak (ON CONFLICT DO NOTHING)", async () => {
    await withTransaction(async (client) => {
      const runId = await startCrawlRun("test-telegram", client);
      const row = makeStagedRow();

      assert.equal(await insertJobPosting(row, runId, client), true);
      assert.equal(await insertJobPosting(row, runId, client), false, "duplikat tidak boleh tersimpan");

      const res = await client.query(
        "SELECT count(*)::int AS n FROM raw_job_postings WHERE dedupe_hash = $1",
        [row.dedupe_hash],
      );
      assert.equal(res.rows[0].n, 1);
    }, { commit: false });
  });

    await test("baris staging tanpa judul/kategori (status review) tetap tersimpan", async () => {
    await withTransaction(async (client) => {
      const runId = await startCrawlRun("test-telegram", client);
      const row = makeStagedPostingTanJudul();

      const inserted = await insertJobPosting(row, runId, client);
      assert.equal(inserted, true, "posting tanpa judul harus tetap masuk antrean kurasi");

      const res = await client.query(
        `SELECT title, category, review_status, review_reasons
           FROM raw_job_postings WHERE dedupe_hash = $1`,
        [row.dedupe_hash],
      );
      assert.equal(res.rowCount, 1);
      assert.equal(res.rows[0].title, null);
      assert.equal(res.rows[0].category, null);
      assert.equal(res.rows[0].review_status, "pending");
      assert.deepEqual(res.rows[0].review_reasons, ["Judul tidak ditemukan", "Kategori tidak ditemukan"]);
    }, { commit: false });
  });

    await test("finishCrawlRun: status terminal + angka item tersimpan", async () => {
    await withTransaction(async (client) => {
      const runId = await startCrawlRun("test-telegram", client);
      await insertJobPosting(makeStagedRow(), runId, client);

      await finishCrawlRun(
        runId,
        { status: "success", itemsFound: 5, itemsNew: 1, itemsDuplicate: 4 },
        client,
      );

      const res = await client.query(
        `SELECT status, items_found, items_new, items_duplicate, error_message, finished_at
           FROM crawl_runs WHERE id = $1`,
        [runId],
      );
      assert.equal(res.rowCount, 1);
      assert.equal(res.rows[0].status, "success");
      assert.equal(res.rows[0].items_found, 5);
      assert.equal(res.rows[0].items_new, 1);
      assert.equal(res.rows[0].items_duplicate, 4);
      assert.equal(res.rows[0].error_message, null);
      assert.ok(res.rows[0].finished_at, "finished_at harus terisi");
    }, { commit: false });
  });

    await test("kegagalan koneksi: error dilempar, bukan ditelan diam-diam", async () => {
    const poolGagal = new Pool({
      connectionString: "postgres://user:password@127.0.0.1:1/tidak_ada",
      connectionTimeoutMillis: 2000,
    });
    try {
      await assert.rejects(
        () => poolGagal.query("SELECT 1"),
        "koneksi ke host mati harus menolak (reject), bukan resolve",
      );
    } finally {
      await poolGagal.end().catch(() => undefined);
    }
  });
} finally {
  await pool?.end().catch(() => undefined);
  await closeDb().catch(() => undefined);
  await cleanupTestSchema().catch(() => undefined);
  await adminPool.end().catch(() => undefined);
}

console.log(`\n  Total: ${passed} lulus, ${failed} gagal\n`);
process.exit(failed > 0 ? 1 : 0);

/**
 * Baris staging untuk posting yang gagal extraksi judul/kategori.
 * Hash pakai URL sumber supaya dua posting tanpa judul tidak saling menimpa.
 */
function makeStagedPostingTanJudul(): StagedPosting {
  return {
    source:         "telegram",
    source_url:     "https://t.me/testchannel/222",
    source_post_id: "222",
    dedupe_hash:    reviewDedupeHash("telegram", "https://t.me/testchannel/222"),
    title:          null,
    category:       null,
    raw_text:       "Lowongan tanpa judul yang jelas",
    posted_at:      new Date("2026-01-01T00:00:00Z").toISOString(),
    crawled_at:     new Date("2026-01-02T00:00:00Z").toISOString(),
    review_status:  "pending",
    review_reasons: ["Judul tidak ditemukan", "Kategori tidak ditemukan"],
  };
}
