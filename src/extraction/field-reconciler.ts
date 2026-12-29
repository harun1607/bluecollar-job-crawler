/**
 * Field Reconciler — menggabungkan hasil extractor dengan hasil Gemini.
 *
 * Aturan (TDD §6.8, TDD §Phase 5):
 * - Extractor punya nilai, Gemini setuju      → pertahankan nilai extractor.
 * - Extractor null, Gemini punya bukti kuat  → pakai nilai Gemini.
 * - Extractor dan Gemini berbeda             → tandai conflict (tidak overwrite).
 * - Gemini null / tidak valid                → pertahankan hasil extractor.
 *
 * Pengecualian "terbukti salah" (TDD §Phase 5: "hanya field yang kosong
 * atau terbukti salah yang boleh diusulkan"):
 * - Nilai extractor TIDAK didukung teks sumber, sementara nilai Gemini
 *   didukung → nilai extractor dianggap salah, diganti nilai Gemini.
 *   Dicatat di daftar `correctedFields`, BUKAN sebagai conflict.
 * - Selain itu tetap conflict dan tidak ditimpa.
 *
 * Output tetap memakai penamaan ExtractedJob (camelCase). Rename ke
 * snake_case dilakukan satu tempat di orchestrator (ADR-11).
 */

import type { ExtractedJob } from "../extractor.ts";
import type { GeminiExtraction } from "../ai/gemini-types.ts";
import type { ReconciliationResult, ConflictSeverity } from "./extraction-types.ts";
import { isValueSupportedByText } from "../ai/gemini-response-validator.ts";

/** Samakan bentuk nilai sebelum dibandingkan (tanpa tanda baca). */
function normalizeForCompare(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function sameValue(a: unknown, b: unknown): boolean {
  if (a === null || a === undefined) return false;
  if (typeof a === "number" && typeof b === "number") return a === b;
  return normalizeForCompare(a) === normalizeForCompare(b);
}

/**
 * Field inti: selisih pada field ini mengubah isi lowongan yang dipublikasikan,
 * jadi konfliknya blocking (menurunkan status ke review).
 */
const CORE_FIELDS = new Set([
  "jobTitle", "category", "salaryMin", "salaryMax", "locationCity",
]);

/**
 * Apakah satu nilai memuat nilai lain (superset / sub-set)?
 *
 * Dicek pada level kata, bukan karakter: "Kemasan" tidak dianggap memuat
 * "Mask". Contoh konflik kosmetik: judul extractor "Direct Sales" vs Gemini
 * "Direct Sales / Sales Promotor / Sales Marketing".
 */
function containsWords(container: unknown, contained: unknown): boolean {
  const words = (value: unknown): string[] =>
    normalizeForCompare(value).split(" ").filter(Boolean);

  const a = words(container);
  const b = words(contained);
  if (a.length === 0 || b.length === 0) return false;

  const isSubsequence = (small: string[], large: string[]): boolean => {
    let index = 0;
    for (const word of large) {
      if (word === small[index]) index++;
      if (index === small.length) return true;
    }
    return false;
  };

  return isSubsequence(b, a) || isSubsequence(a, b);
}

/** Normalisasi nomor telepon ke format digits Indonesia ("62..."). */
function normalizeContactDigits(value: unknown): string {
  const digits = String(value ?? "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("62")) return digits;
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  return digits;
}

/**
 * Pecah nilai kontak jadi komponennya (email + nomor telepon).
 *
 * Dipakai untuk membedakan "kontak berbeda" (blocking) dari "kontak sama
 * tapi lebih lengkap" (cosmetic). Poster sering mencantumkan email DAN
 * telepon, sementara extractor hanya menangkap salah satunya.
 */
function parseContactComponents(value: unknown): { emails: string[]; phones: string[] } {
  const text = String(value ?? "");
  const emails = (text.match(/[\w.+-]+@[\w-]+\.[\w.-]+/g) ?? [])
    .map((e) => e.toLowerCase());

  // Nomor telepon: rentetan digit minimal 8 karakter.
  const phones = (text.match(/\d[\d\s-]{6,}\d/g) ?? [])
    .map((p) => normalizeContactDigits(p))
    .filter((p) => p !== "");

  return { emails, phones };
}

/**
 * Apakah `subset` tidak menambah komponen baru di luar `superset`.
 *
 * Kumpulan kosong dianggap tidak menambah apa pun: extractor yang hanya punya
 * email, sedangkan Gemini punya email + telepon, bukan kontak yang berbeda.
 */
function addsNothingNew(subset: string[], superset: string[]): boolean {
  return subset.every((item) => superset.includes(item));
}

/**
 * Klasifikasi konflik: blocking atau kosmetik (T-5).
 *
 * - Blocking   : field inti dengan selisih yang bukan 단순 superset, satuan
 *                gaji yang berbeda (bulan vs hari), atau kontak yang berbeda.
 * - Kosmetik   : nomor HP beda format, title superset, dan field non-inti.
 *
 * Hanya konflik blocking yang boleh menurunkan status posting ke review
 * (lihat src/extraction/apply-ai-result.ts).
 */
export function classifyConflictSeverity(
  key: string,
  extractorValue: unknown,
  geminiValue: unknown
): ConflictSeverity {
  if (key === "salaryPeriod") return "blocking";

  if (key === "applyContact") {
    const a = normalizeContactDigits(extractorValue);
    const b = normalizeContactDigits(geminiValue);
    if (a && b && a === b) return "cosmetic";

    // Kontak sama, tapi salah satu pihak lebih lengkap (extractor hanya email,
    // Gemini email + telepon) → bukan konflik blocking.
    const ca = parseContactComponents(extractorValue);
    const cb = parseContactComponents(geminiValue);
    const aAddsNothing = addsNothingNew(ca.emails, cb.emails)
      && addsNothingNew(ca.phones, cb.phones);
    const bAddsNothing = addsNothingNew(cb.emails, ca.emails)
      && addsNothingNew(cb.phones, ca.phones);
    if (aAddsNothing || bAddsNothing) return "cosmetic";

    return "blocking";
  }

  if (!CORE_FIELDS.has(key)) return "cosmetic";

  return containsWords(extractorValue, geminiValue) ? "cosmetic" : "blocking";
}

function display(value: unknown): string {
  if (value === null || value === undefined) return "kosong";
  return String(value);
}

export function reconcileFields(
  extracted: ExtractedJob,
  extraction: GeminiExtraction,
  /** Teks sumber (caption + OCR) — dipakai untuk mendeteksi "terbukti salah". */
  sourceText?: string | null
): ReconciliationResult {
  const job: ExtractedJob = { ...extracted };
  const conflicts: string[] = [];
  const blockingConflicts: string[] = [];
  const cosmeticConflicts: string[] = [];
  const appliedFields: string[] = [];
  const agreedFields: string[] = [];

  const target = job as unknown as Record<string, unknown>;

  for (const [key, field] of Object.entries(extraction.fields)) {
    // Gemini null → pertahankan hasil extractor.
    if (field.value === null || field.value === undefined) continue;

    const current = target[key] ?? null;

    if (current === null || current === undefined) {
      // Extractor kosong, Gemini punya bukti → pakai kandidat Gemini.
      target[key] = field.value;
      appliedFields.push(key);
      continue;
    }

    if (sameValue(current, field.value)) {
      agreedFields.push(key);
      continue;
    }

    // Berbeda. Kalau nilai extractor terbukti salah (tidak ada di sumber)
    // dan nilai Gemini didukung sumber → koreksi, bukan conflict.
    const extractorUnsupported =
      sourceText !== undefined &&
      !isValueSupportedByText(current as string | number | null, sourceText);
    const geminiSupported =
      sourceText === undefined ||
      isValueSupportedByText(field.value as string | number, sourceText);

    if (extractorUnsupported && geminiSupported) {
      target[key] = field.value;
      appliedFields.push(key);
      continue;
    }

    // Berbeda dan tidak bisa dibuktikan salah → conflict, jangan overwrite.
    const message = `${key}: extractor="${display(current)}" vs gemini="${display(field.value)}"`;
    conflicts.push(message);

    const severity = classifyConflictSeverity(key, current, field.value);
    if (severity === "blocking") blockingConflicts.push(message);
    else cosmeticConflicts.push(message);
  }

  return { job, conflicts, blockingConflicts, cosmeticConflicts, appliedFields, agreedFields };
}
