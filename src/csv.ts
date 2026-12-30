import { appendFile, mkdir, open, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { CSV_COLUMNS, STAGED_CSV_COLUMNS, type JobPosting, type StagedPosting } from "./job-posting.ts";

function escapeCell(value: unknown): string {
  if (value === undefined || value === null) return "";
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function toLines(rows: JobPosting[]): string {
  return rows.map((row) => CSV_COLUMNS.map((col) => escapeCell(row[col])).join(",")).join("\n") + "\n";
}

/** Alasan kurasi digabung jadi satu sel supaya kolom CSV tetap punya bentuk tetap. */
function stagedCell(row: StagedPosting, col: keyof StagedPosting): unknown {
  if (col === "review_reasons") return (row.review_reasons ?? []).join("; ");
  return row[col];
}

function toStagedLines(rows: StagedPosting[]): string {
  return rows
    .map((row) => STAGED_CSV_COLUMNS.map((col) => escapeCell(stagedCell(row, col))).join(","))
    .join("\n") + "\n";
}

/** Baca baris pertama file (header). Return null kalau file tidak ada. */
async function readFirstLine(path: string): Promise<string | null> {
  let fh;
  try {
    fh = await open(path, "r");
  } catch {
    return null;
  }
  try {
    const buf = Buffer.alloc(4096);
    const { bytesRead } = await fh.read(buf, 0, buf.length, 0);
    return buf.toString("utf8", 0, bytesRead).split(/\r?\n/)[0].replace(/^\uFEFF/, "");
  } finally {
    await fh.close();
  }
}

/**
 * Tulis baris ke CSV tanpa menimpa hasil run sebelumnya.
 * - File belum ada: tulis header + baris.
 * - File sudah ada dan header sama: tambahkan baris saja (tanpa header lagi).
 * - File sudah ada tetapi header beda (kolom berubah): tulis ke file baru dengan akhiran waktu,
 *   supaya data lama tidak rusak dan data baru tidak hilang.
 * Return path file yang benar-benar ditulis.
 */
export async function writeJobPostingsCsv(rows: JobPosting[], path: string): Promise<string> {
  return writeCsv(path, CSV_COLUMNS.join(","), toLines(rows));
}

/**
 * Tulis baris staging (review/rejected) ke CSV terpisah.
 * Bentuk file sama seperti CSV lowongan, ditambah review_status dan review_reasons,
 * supaya jejak posting yang tidak lolos validasi tidak hilang.
 */
export async function writeStagedPostingsCsv(rows: StagedPosting[], path: string): Promise<string> {
  return writeCsv(path, STAGED_CSV_COLUMNS.join(","), toStagedLines(rows));
}

async function writeCsv(path: string, header: string, lines: string): Promise<string> {
  await mkdir(dirname(path), { recursive: true });
  const existingHeader = await readFirstLine(path);

  if (existingHeader === null) {
    await writeFile(path, header + "\n" + lines, "utf8");
    return path;
  }

  if (existingHeader === header) {
    await appendFile(path, lines, "utf8");
    return path;
  }

  const stamp = new Date().toISOString().slice(11, 19).replace(/:/g, "");
  const altPath = path.replace(/\.csv$/i, "") + `-${stamp}.csv`;
  await writeFile(altPath, header + "\n" + lines, "utf8");
  return altPath;
}