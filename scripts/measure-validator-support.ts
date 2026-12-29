/**
 * Ukur dampak perubahan validator `isSupported` (Tahap D1) tanpa memanggil API.
 *
 * Skrip ini membandingkan dua varian pemeriksaan dukungan sumber:
 *   - strict : substring persis (perilaku sebelum Tahap D1);
 *   - tolerant: substring persis + token overlap ≥ 60 % (perilaku sesudah).
 *
 * Input: respons mentah Gemini, format file JSON:
 *   [ { "key": "...", "sourceText": "...", "raw": "{...json respons Gemini...}" } ]
 * Path-nya lewat --in=<path>.
 *
 * Output: jumlah field yang ditolak per varian, plus daftar field yang
 * berubah status — supaya dampak perubahan bisa diaudit, bukan diasumsikan.
 *
 * Jalankan: npx tsx scripts/measure-validator-support.ts --in=data/tmp-gemini-raw.json
 */

import { readFileSync } from "node:fs";
import { validateGeminiResponse } from "../src/ai/gemini-response-validator.ts";

interface RawEntry {
  key:        string;
  sourceText: string;
  raw:        string;
}

const inputPath = process.argv.find((a) => a.startsWith("--in="))?.slice(5);
if (!inputPath) {
  console.error("Butuh --in=<path> ke file respons mentah Gemini.");
  process.exit(1);
}

const entries = JSON.parse(readFileSync(inputPath, "utf8")) as RawEntry[];

// ── Varian strict: perlakuan sebelum Tahap D1 ───────────────────────────────

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isSupportedStrict(
  value: string | number,
  evidence: string | null,
  sources: string[]
): boolean {
  const hasEvidence = evidence !== null && evidence.trim() !== "";
  for (const source of sources) {
    if (!source) continue;
    const normSource = normalize(source);
    if (normalize(String(value)) && normSource.includes(normalize(String(value)))) {
      return true;
    }
    if (hasEvidence && normSource.includes(normalize(evidence))) return true;
    if (typeof value === "number") {
      const sourceDigits = source.replace(/\D+/g, "");
      const valueDigits = String(value).replace(/\D+/g, "");
      if (valueDigits && sourceDigits.includes(valueDigits)) return true;
    }
  }
  return false;
}

// ── Perbandingan ────────────────────────────────────────────────────────────

const changed: string[] = [];
const rejectedTolerant: string[] = [];
let totalFields = 0;
let rejectedStrict = 0;
let rejectedTolerantCount = 0;

for (const entry of entries) {
  const context = {
    telegramText: null,
    ocrText:      entry.sourceText,
    combinedText: null,
  };
  const outcome = validateGeminiResponse(entry.raw, context);
  const parsed = JSON.parse(entry.raw) as {
    fields: Record<string, { value: string | number | null; evidence: string | null }>;
  };

  for (const [key, field] of Object.entries(parsed.fields)) {
    if (field.value === null || field.value === "") continue;
    totalFields++;

    const strict = isSupportedStrict(field.value, field.evidence, [entry.sourceText]);
    const tolerant = !outcome.invalidFields.includes(key);

    if (!strict) rejectedStrict++;
    if (!tolerant) {
      rejectedTolerantCount++;
      rejectedTolerant.push(`${entry.key}.${key}`);
    }
    if (strict !== tolerant) changed.push(`${entry.key}.${key}`);
  }
}

console.log(`Item diuji        : ${entries.length}`);
console.log(`Field bernilai    : ${totalFields}`);
console.log(`Ditolak (strict)  : ${rejectedStrict}`);
console.log(`Ditolak (tolerant): ${rejectedTolerantCount}`);
console.log(`Perubahan status  : ${changed.length}`);
if (changed.length > 0) console.log(`  ${changed.join(", ")}`);
if (rejectedTolerant.length > 0) {
  console.log("Masih ditolak:");
  for (const item of rejectedTolerant) console.log(`  ${item}`);
}
