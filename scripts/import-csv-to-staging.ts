/**
 * Impor hasil crawl lama (CSV) ke tabel staging `raw_job_postings`.
 *
 * Dipakai untuk memindahkan hasil crawl yang sudah pernah dijalankan ke
 * database, tanpa menjalankan crawl lagi.
 *
 * Syarat:
 * - CSV harus punya kolom sesuai `CSV_COLUMNS` di src/job-posting.ts.
 * - Baris yang field wajibnya kosong (dedupe_hash, source_url, raw_text) TIDAK
 *   bisa masuk ke database — kolomnya NOT NULL; baris seperti itu dilewati
 *   dan dilaporkan, bukan dipaksa.
 * - Baris yang judulnya atau kategorinya kosong TIDAK dilewati: kolom `title`
 *   dan `category` di staging boleh NULL supaya posting yang belum lengkap
 *   tetap masuk antrean kurasi. Kalau server masih memakai NOT NULL,
 *   `insertJobPosting()` menolak baris itu dan-import melaporkannya.
 * - `dedupe_hash` dari CSV dipakai apa adanya, jadi impor bisa diulang
 *   tanpa membuat baris ganda (ON CONFLICT DO NOTHING).
 *
 * Jalankan:
 *   npx tsx scripts/import-csv-to-staging.ts --dry-run <file.csv> [...]
 *   npx tsx scripts/import-csv-to-staging.ts <file.csv> [...]
 *
 * Flag:
 *   --dry-run   hanya baca CSV dan laporkan, tidak menulis ke database.
 */

import { readFile } from "node:fs/promises";
import { statSync } from "node:fs";
import Papa from "papaparse";
import "dotenv/config";

import {
  closeDb,
  finishCrawlRun,
  insertJobPosting,
  isDbEnabled,
  startCrawlRun,
} from "../src/db.ts";
import { CSV_COLUMNS } from "../src/job-posting.ts";
import type { Category, StagedPosting } from "../src/job-posting.ts";

/** Header CSV yang diharapkan — dipakai untuk memvalidasi file sebelum impor. */
const EXPECTED_HEADER = CSV_COLUMNS.join(",");

const CATEGORIES: Category[] = [
  "driver", "kurir", "gudang", "security", "kebersihan", "produksi",
  "retail", "fnb", "konstruksi", "teknisi", "lainnya",
];

const EMPLOYMENT_TYPES = ["full_time", "part_time", "contract", "daily", "freelance"];
const SALARY_PERIODS = ["month", "day", "hour"];

interface CsvRow {
  [key: string]: string | undefined;
}

function parseArgs(argv: string[]): { dryRun: boolean; files: string[] } {
  const files: string[] = [];
  let dryRun = false;
  for (const arg of argv) {
    if (arg === "--dry-run") dryRun = true;
    else if (arg.startsWith("--")) throw new Error(`Flag tidak dikenal: ${arg}`);
    else files.push(arg);
  }
  return { dryRun, files };
}

function readCsv(text: string): CsvRow[] {
  const result = Papa.parse(text, { header: true, skipEmptyLines: true });
  if (result.errors.length > 0) {
    const first = result.errors[0];
    throw new Error(`CSV rusak: baris ${first.row ?? "?"} — ${first.message}`);
  }
  const fields = result.meta.fields ?? [];
  const headerCsv = fields.join(",");
  if (headerCsv !== EXPECTED_HEADER) {
    throw new Error(
      `Header CSV tidak sesuai kontrak. Ekspektasi: ${EXPECTED_HEADER}\n` +
      `Ditemukan   : ${headerCsv}`,
    );
  }
  return result.data as CsvRow[];
}

function toInt(value: string | undefined): number | undefined {
  if (value === undefined || value.trim() === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

/**
 * Ubah baris CSV menjadi baris staging.
 * Return `null` kalau baris tidak layak masuk database (alasannya dikembalikan
 * lewat `alasan` supaya bisa dilaporkan).
 */
function toStagedRow(row: CsvRow): { row: StagedPosting | null; alasan: string | null } {
  const title = (row.title ?? "").trim();
  const category = (row.category ?? "").trim();
  const rawText = (row.raw_text ?? "").trim();
  const dedupeHash = (row.dedupe_hash ?? "").trim();
  const sourceUrl = (row.source_url ?? "").trim();

  if (!dedupeHash) return { row: null, alasan: "dedupe_hash kosong" };
  if (!/^[0-9a-f]{64}$/i.test(dedupeHash)) {
    return { row: null, alasan: `dedupe_hash bukan sha256 hex: "${dedupeHash.slice(0, 16)}…"` };
  }
  if (!sourceUrl) return { row: null, alasan: "source_url kosong" };
  if (!rawText) return { row: null, alasan: "raw_text kosong" };
  // Kategori di luar kosakata data dictionary tidak boleh masuk staging,
  // karena CMS memfilter lewat kategori yang sama. Judul/kategori kosong
  // boleh: staging menerima NULL supaya posting-nya masuk antrean kurasi.
  if (category && !CATEGORIES.includes(category as Category)) {
    return { row: null, alasan: `category tidak dikenal: "${category}"` };
  }

  const employmentType = (row.employment_type ?? "").trim();
  const salaryPeriod = (row.salary_period ?? "").trim();

  const reasons: string[] = [];
  if (!title) reasons.push("judul kosong saat impor CSV — perlu dilengkapi kurator");
  if (!category) reasons.push("kategori kosong saat impor CSV — perlu dilengkapi kurator");

  return {
    alasan: null,
    row: {
      source:           (row.source ?? "telegram").trim() as StagedPosting["source"],
      source_url:       sourceUrl,
      source_post_id:   (row.source_post_id ?? "").trim() || undefined,
      dedupe_hash:      dedupeHash,
      title:            title || null,
      company_name:     (row.company_name ?? "").trim() || undefined,
      category:         (category || null) as StagedPosting["category"],
      employment_type:  (EMPLOYMENT_TYPES.includes(employmentType)
        ? employmentType
        : undefined) as StagedPosting["employment_type"],
      location_city:    (row.location_city ?? "").trim() || undefined,
      location_province:(row.location_province ?? "").trim() || undefined,
      salary_min:       toInt(row.salary_min),
      salary_max:       toInt(row.salary_max),
      salary_period:    (SALARY_PERIODS.includes(salaryPeriod)
        ? salaryPeriod
        : undefined) as StagedPosting["salary_period"],
      requirements:     (row.requirements ?? "").trim() || undefined,
      apply_contact:    (row.apply_contact ?? "").trim() || undefined,
      raw_text:         rawText,
      posted_at:        (row.posted_at ?? "").trim() || undefined,
      crawled_at:       (row.crawled_at ?? "").trim() || new Date().toISOString(),
      review_status:    "pending",
      // Alasan kurasi: baris CSV sudah lolos validasi, jadi kosong —
      // kecuali kalau ada field yang masih perlu dilengkapi kurator.
      review_reasons:   reasons,
    },
  };
}

const { dryRun, files } = parseArgs(process.argv.slice(2));

if (files.length === 0) {
  console.error("Pakai: npx tsx scripts/import-csv-to-staging.ts [--dry-run] <file.csv> [...]");
  process.exit(1);
}

if (!dryRun && !isDbEnabled()) {
  console.error("DATABASE_URL belum diisi — impor dibatalkan. Gunakan --dry-run untuk memeriksa CSV saja.");
  process.exit(1);
}

let totalRead = 0;
let totalInserted = 0;
let totalDuplicate = 0;
const skipped: string[] = [];

let crawlRunId: number | null = null;

try {
  if (!dryRun) {
    // `started_at` memakai waktu crawl asli (baris paling tua), supaya
    // riwayat run di CMS mencerminkan kapan data itu benar-benar dikumpulkan.
    const startedAt = new Date(
      files.map((f) => statSync(f).mtimeMs).reduce((a, b) => Math.min(a, b), Date.now()),
    );
    crawlRunId = await startCrawlRun("telegram", undefined, startedAt);
    console.log(`crawl_run dibuat: #${crawlRunId} (source=telegram, import CSV)`);
  }

  for (const file of files) {
    const text = await readFile(file, "utf8");
    const rows = readCsv(text);
    totalRead += rows.length;

    let inserted = 0;
    let duplicate = 0;
    let skipHere = 0;

    for (const row of rows) {
      const { row: staged, alasan } = toStagedRow(row);
      if (!staged) {
        skipHere++;
        if (skipped.length < 20) {
          skipped.push(`${file}: ${alasan} (${(row.source_url ?? "").slice(0, 80)})`);
        }
        continue;
      }

      if (dryRun) { inserted++; continue; }

      try {
        if (await insertJobPosting(staged, crawlRunId)) inserted++;
        else duplicate++;
      } catch (err) {
        const e = err as { code?: string; message?: string };
        skipHere++;
        console.error(`  GAGAL simpan (${e.code ?? "error"}): ${e.message} — ${staged.source_url}`);
      }
    }

    totalInserted += inserted;
    totalDuplicate += duplicate;

    console.log(
      `${file}\n   baris=${rows.length} baru=${inserted} duplikat=${duplicate} dilewati=${skipHere}`,
    );
  }

  if (!dryRun && crawlRunId !== null) {
    await finishCrawlRun(crawlRunId, {
      status:         "success",
      itemsFound:     totalRead,
      itemsNew:       totalInserted,
      itemsDuplicate: totalDuplicate,
    });
    console.log(`crawl_run #${crawlRunId} ditutup: success, ${totalInserted} baris baru`);
  }

  console.log("\nRINGKASAN");
  console.log(`  dibaca     : ${totalRead}`);
  console.log(`  ${dryRun ? "layak masuk (dry-run)" : "tersimpan"}: ${totalInserted}`);
  console.log(`  duplikat   : ${totalDuplicate}`);
  console.log(`  dilewati   : ${skipped.length}${skipped.length >= 20 ? "+" : ""}`);

  if (skipped.length > 0) {
    console.log("\nContoh baris yang dilewati:");
    for (const s of skipped) console.log(`  - ${s}`);
  }
} catch (err) {
  console.error("Import gagal:", (err as Error).message);
  process.exitCode = 1;
} finally {
  await closeDb().catch(() => undefined);
}
