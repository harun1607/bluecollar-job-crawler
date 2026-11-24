import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { CSV_COLUMNS, type JobPosting } from "./job-posting.ts";

function escapeCell(value: unknown): string {
  if (value === undefined || value === null) return "";
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export async function writeJobPostingsCsv(rows: JobPosting[], path: string): Promise<void> {
  const lines = [CSV_COLUMNS.join(","), ...rows.map((row) => CSV_COLUMNS.map((col) => escapeCell(row[col])).join(","))];
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, lines.join("\n") + "\n", "utf8");
}
