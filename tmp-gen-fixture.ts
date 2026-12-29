/**
 * Generator fixture raw-2026-12-28.ts (satu kali pakai, lalu dihapus).
 *
 * Sumber data nyata run exec-20261228-155612-frd:
 * - data/output/jobs-20261228.csv   → raw_text lengkap (accepted)
 * - data/media-registry.json        → OCR poster
 * - logs/crawler-2026-12-28.log     → caption Telegram (textPreview 300 char)
 */

import { readFileSync, writeFileSync } from "node:fs";
import Papa from "papaparse";

const reg = JSON.parse(readFileSync("data/media-registry.json", "utf8")) as any[];
const ocrOf = (id: number): string | null => {
  const e = reg.find((x) => x.messageId === id);
  return e?.ocrResult?.ocrText ?? null;
};

const csv = Papa.parse(readFileSync("data/output/jobs-20261228.csv", "utf8"), { header: true });
const rawOf = (id: string): string => {
  const row = csv.data.find((r: any) => r.source_post_id === id) as any;
  return row?.raw_text ?? "";
};

const log = readFileSync("logs/crawler-2026-12-28.log", "utf8")
  .split("\n").filter(Boolean).map((l) => JSON.parse(l));
const previewOf = (id: number): string | null => {
  const e = log.find((l) => l.meta?.messageId === id);
  return e?.meta?.textPreview ?? null;
};

const combined = (id: number, caption: string): string =>
  caption.trim() + "\n\n--- [OCR] ---\n\n" + (ocrOf(id) ?? "");

const items: [string, string][] = [
  ["14027", rawOf("14027")],
  ["14028", rawOf("14028")],
  ["120330", combined(120330, previewOf(120330) ?? "")],
  ["3452", combined(3452, previewOf(3452) ?? "")],
  ["14029", combined(14029, previewOf(14029) ?? "")],
  ["14030", previewOf(14030) ?? ""],
  ["14031", combined(14031, previewOf(14031) ?? "")],
];

const header = `/**
 * Raw text nyata dari run crawler 2026-12-28 (exec-20261228-155612-frd).
 *
 * Sumber:
 * - "14027", "14028": raw_text lengkap dari data/output/jobs-20261228.csv.
 * - sisanya: caption Telegram dari textPreview logs/crawler-2026-12-28.log
 *   (logger memotong preview di 300 karakter) + OCR dari data/media-registry.json.
 *
 * CATATAN: caption pada beberapa entri hanya 300 karakter pertama.
 * Jangan disunting — fixture harus mewakili data produksi.
 */

export const RAW_20261228: Record<string, string> = {
`;

const body = items
  .map(([id, text]) => `  ${JSON.stringify(id)}: ${JSON.stringify(text)},`)
  .join("\n");

writeFileSync(
  "scripts/fixtures/raw-2026-12-28.ts",
  header + body + "\n};\n",
  "utf8"
);

console.log("fixture ditulis:", items.length, "entri");
