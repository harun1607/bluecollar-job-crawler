/**
 * Bangun fixture data produksi untuk tes regresi run 2026-12-28.
 *
 * Fixture berisi raw text NYATA dari run crawler 28 Des 2026
 * (exec-20261228-155612-frd) dan sengaja tidak di-commit.
 *
 * Sumber:
 * - data/output/jobs-20261228.csv    → raw_text lengkap (hanya baris accepted)
 * - data/media-registry.json         → teks OCR poster
 * - logs/crawler-2026-12-28.log      → caption Telegram (textPreview 300 char)
 *
 * Jalankan: npx tsx scripts/build-review-fixture.ts
 */

import { readFileSync, writeFileSync } from "node:fs";
import Papa from "papaparse";

const REGISTRY_FILE = "data/media-registry.json";
const CSV_FILE      = "data/output/jobs-20261228.csv";
const LOG_FILE      = "logs/crawler-2026-12-28.log";
const OUT_FILE      = "scripts/fixtures/raw-2026-12-28.ts";

const registry = JSON.parse(readFileSync(REGISTRY_FILE, "utf8")) as {
  messageId: number;
  ocrResult?: { ocrText?: string | null } | null;
}[];

const ocrOf = (id: number): string => {
  const entry = registry.find((x) => x.messageId === id);
  return entry?.ocrResult?.ocrText ?? "";
};

const csv = Papa.parse(readFileSync(CSV_FILE, "utf8"), { header: true });
const rawOf = (id: string): string => {
  const row = csv.data.find((r) => r.source_post_id === id) as
    | Record<string, string>
    | undefined;
  return row?.raw_text ?? "";
};

const logLines = readFileSync(LOG_FILE, "utf8")
  .split("\n")
  .filter(Boolean)
  .map((line) => JSON.parse(line) as { meta?: { messageId?: number; textPreview?: string } });

const previewOf = (id: number): string => {
  const entry = logLines.find((l) => l.meta?.messageId === id);
  return entry?.meta?.textPreview ?? "";
};

const combined = (id: number): string =>
  `${previewOf(id).trim()}\n\n--- [OCR] ---\n\n${ocrOf(id)}`;

/**
 * Entri fixture:
 * - "14027", "14028": raw_text lengkap dari CSV (baris accepted).
 * - sisanya: caption Telegram + OCR. Caption pada beberapa entri hanya
 *   300 karakter pertama karena logger memotong preview.
 */
const items: [string, string][] = [
  ["14027", rawOf("14027")],
  ["14028", rawOf("14028")],
  ["120330", combined(120330)],
  ["3452",   combined(3452)],
  ["14029",  combined(14029)],
  ["14030",  previewOf(14030)],
  ["14031",  combined(14031)],
];

const header = `/**
 * Raw text nyata dari run crawler 2026-12-28 (exec-20261228-155612-frd).
 *
 * Dibuat oleh: npx tsx scripts/build-review-fixture.ts
 *
 * CATATAN: caption pada beberapa entri hanya 300 karakter pertama.
 * Jangan disunting — fixture harus mewakili data produksi.
 */

export const RAW_20261228: Record<string, string> = {
`;

const body = items
  .map(([id, text]) => `  ${JSON.stringify(id)}: ${JSON.stringify(text)},`)
  .join("\n");

writeFileSync(OUT_FILE, `${header}${body}\n};\n`, "utf8");

console.log(`Fixture ditulis: ${items.length} entri → ${OUT_FILE}`);
