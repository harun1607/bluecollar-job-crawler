/**
 * Benchmark Harness Gemini Vision — TDD Phase 4 (shadow mode).
 *
 * Mengukur, pada dataset berlabel:
 * - akurasi baseline (extractor rule-based) vs Gemini vs hasil rekonsiliasi;
 * - unsupported-value rate (nilai yang tidak ada di sumber);
 * - konflik extractor↔Gemini;
 * - token, latency, dan estimasi biaya per posting.
 *
 * Shadow guarantee yang diverifikasi di sini: hasil final (mode shadow)
 * TIDAK BERBEDA dengan baseline.
 *
 * Jalankan:
 *   npx tsx scripts/benchmark-gemini.ts                 # benchmark penuh
 *   npx tsx scripts/benchmark-gemini.ts --no-api        # baseline saja
 *   npx tsx scripts/benchmark-gemini.ts --limit 3
 *   npx tsx scripts/benchmark-gemini.ts --items marugame-restaurant-crew
 */

import "dotenv/config";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import Papa from "papaparse";

import { extractJobInfo } from "../src/extractor.ts";
import { normalizeJob } from "../src/normalizer.ts";
import { combineTexts } from "../src/media/text-combiner.ts";
import { GeminiClient } from "../src/ai/gemini-client.ts";
import { GeminiRegistry } from "../src/ai/gemini-registry.ts";
import { GeminiService, GeminiUsageTracker } from "../src/ai/gemini-service.ts";
import { reconcileFields } from "../src/extraction/field-reconciler.ts";
import { applyAiResult } from "../src/extraction/apply-ai-result.ts";
import { validateGeminiResponse } from "../src/ai/gemini-response-validator.ts";
import { GEMINI_FIELD_KEYS } from "../src/ai/gemini-types.ts";
import type { GeminiExtraction } from "../src/ai/gemini-types.ts";
import type { ExtractedJob } from "../src/extractor.ts";

import {
  BENCHMARK_DATASET,
  CORE_FIELDS,
  AUDIT_ONLY_FIELDS,
} from "./benchmark-dataset.ts";
import type { BenchmarkField, BenchmarkItem } from "./benchmark-dataset.ts";

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

function arg(name: string): string | undefined {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  if (hit) return hit.split("=").slice(1).join("=");
  return process.argv.includes(`--${name}`) ? "true" : undefined;
}

/**
 * Jumlah item maksimum.
 *
 * Nilai harus berupa angka positif. `--limit 3` (tanpa tanda =) atau nilai
 * tidak valid ditolak dengan pesan jelas — sebelumnya NaN membuat seluruh
 * item terpotong diam-diam dan laporan terlihat "0 item diuji".
 */
function parseLimit(): number {
  const raw = arg("limit");
  if (raw === undefined) return Infinity;
  const parsed = parseInt(raw, 10);
  if (Number.isNaN(parsed) || parsed <= 0) {
    throw new Error(
      `Nilai --limit tidak valid: "${raw}". Gunakan --limit=3 (dengan tanda =).`
    );
  }
  return parsed;
}

const LIMIT       = parseLimit();
const NO_API      = arg("no-api") === "true";
/** Offline = hanya pakai cache registry, tanpa panggilan API sama sekali. */
const OFFLINE     = arg("offline") === "true";
const ONLY_ITEMS  = arg("items")?.split(",").map((s) => s.trim()).filter(Boolean);
const OUT_DIR     = arg("out-dir") ?? "data/benchmark";

// ---------------------------------------------------------------------------
// Sumber data lokal
// ---------------------------------------------------------------------------

interface RegistryEntry {
  messageId: number;
  channelUsername: string;
  filePath: string;
  ocrResult?: {
    ocrStatus: string;
    ocrText?: string;
    ocrConfidence?: number;
    mediaMimeType?: string;
  };
}

function loadRegistry(): RegistryEntry[] {
  const file = process.env.MEDIA_REGISTRY_FILE ?? "data/media-registry.json";
  if (!existsSync(file)) {
    throw new Error(`Media registry tidak ditemukan: ${file}`);
  }
  return JSON.parse(readFileSync(file, "utf8")) as RegistryEntry[];
}

function loadCaptions(): Map<string, string> {
  const dir = process.env.CSV_OUTPUT_DIR ?? "data/output";
  const map = new Map<string, string>();
  if (!existsSync(dir)) return map;

  for (const file of readdirSyncSafe(dir)) {
    if (!file.endsWith(".csv")) continue;
    const parsed = Papa.parse(readFileSync(`${dir}/${file}`, "utf8"), {
      header: true,
      skipEmptyLines: true,
    });
    const fields = parsed.meta.fields ?? [];
    if (!fields.includes("source_post_id") || !fields.includes("source_url")) continue;

    for (const rawRow of parsed.data) {
      const row = rawRow as Record<string, unknown>;
      const url = String(row.source_url ?? "");
      const m = url.match(/t\.me\/([^/]+)\/(\d+)/);
      if (!m) continue;
      const key = `${m[1]}:${m[2]}`;
      const raw = String(row.raw_text ?? "");
      const sep = raw.indexOf("--- [OCR] ---");
      const caption = sep >= 0 ? raw.slice(0, sep).trim() : raw.trim();
      // Simpan caption terpanjang (run terbaru biasanya paling lengkap).
      const prev = map.get(key);
      if (!prev || caption.length > prev.length) map.set(key, caption);
    }
  }
  return map;
}

function readdirSyncSafe(dir: string): string[] {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// Perbandingan
// ---------------------------------------------------------------------------

type Verdict = "tp" | "fn" | "fp" | "partial";

interface FieldStat {
  tp: number;
  fn: number;
  fp: number;
  partial: number;
  details: { key: string; expected: unknown; got: unknown; verdict: Verdict }[];
}

function emptyStat(): FieldStat {
  return { tp: 0, fn: 0, fp: 0, partial: 0, details: [] };
}

function normalizeValue(v: unknown): string {
  if (v === null || v === undefined) return "";
  return String(v)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}+]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Cocokkan nilai prediksi dengan label. */
function judge(
  field: BenchmarkField,
  expected: string | number | null | undefined,
  got: string | number | null | undefined
): Verdict {
  const hasExpected = expected !== null && expected !== undefined && expected !== "";
  const hasGot = got !== null && got !== undefined && got !== "";

  if (!hasExpected && !hasGot) return "tp";      // benar sama-sama kosong
  if (!hasExpected && hasGot) return "fp";      // nilai di luar sumber
  if (hasExpected && !hasGot) return "fn";      // terlewat

  if (typeof expected === "number" || typeof got === "number") {
    return Number(expected) === Number(got) ? "tp" : "fp";
  }

  const e = normalizeValue(expected);
  const g = normalizeValue(got);
  if (e === g) return "tp";

  // Loose match untuk judul yang diekor (mis. "Restaurant Crew Jakarta Pusat").
  if (field === "jobTitle" || field === "companyName" || field === "applyContact") {
    if (e.includes(g) || g.includes(e)) return "partial";
  }
  return "fp";
}

// ---------------------------------------------------------------------------
// Statistik
// ---------------------------------------------------------------------------

interface Stats {
  baseline: Record<string, FieldStat>;
  gemini:   Record<string, FieldStat>;
  merged:   Record<string, FieldStat>;
}

function initStats(fields: BenchmarkField[]): Record<string, FieldStat> {
  const out: Record<string, FieldStat> = {};
  for (const f of fields) out[f] = emptyStat();
  return out;
}

function addStat(
  stat: Record<string, FieldStat>,
  field: BenchmarkField,
  key: string,
  expected: unknown,
  got: unknown
): void {
  const verdict = judge(field, expected as string | number | null, got as string | number | null);
  const s = stat[field];
  s[verdict]++;
  s.details.push({ key, expected, got, verdict });
}

function pct(num: number, den: number): number {
  if (den === 0) return 0;
  return (num / den) * 100;
}

function summarize(stat: FieldStat): {
  tp: number; fn: number; fp: number; partial: number;
  total: number; accuracy: number; coverage: number; precision: number; fpRate: number;
} {
  const total = stat.tp + stat.fn + stat.fp + stat.partial;
  const predicted = stat.tp + stat.fp + stat.partial;
  return {
    tp: stat.tp, fn: stat.fn, fp: stat.fp, partial: stat.partial,
    total,
    accuracy: pct(stat.tp + stat.partial, total),
    coverage: pct(stat.tp + stat.partial, stat.tp + stat.fn + stat.partial),
    precision: pct(stat.tp + stat.partial, predicted),
    fpRate:   pct(stat.fp, total),
  };
}

// ---------------------------------------------------------------------------
// Item runner
// ---------------------------------------------------------------------------

interface ItemResult {
  key: string;
  channel: string;
  messageId: number;
  /** Path gambar poster yang diuji. */
  mediaPath?: string;
  note?: string;
  skipped?: string;
  baseline:  ExtractedJob;
  gemini:    GeminiExtraction | null;
  merged:    ExtractedJob;
  shadowUnchanged: boolean;
  conflicts: string[];
  invalidFields: string[];
  violations: string[];
  latencyMs: number;
  inputTokens?: number;
  outputTokens?: number;
  cacheHit: boolean;
  status: string;
}

function pickField(job: ExtractedJob, field: BenchmarkField): unknown {
  return (job as unknown as Record<string, unknown>)[field];
}

function geminiFieldValue(extraction: GeminiExtraction | null, field: BenchmarkField): unknown {
  if (!extraction) return null;
  const f = extraction.fields[field];
  return f ? f.value : null;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  const apiKey = process.env.GEMINI_API_KEY?.trim() ?? "";
  const model  = process.env.GEMINI_MODEL?.trim() ?? "";

  const registry = loadRegistry();
  const captions = loadCaptions();

  const items: BenchmarkItem[] = BENCHMARK_DATASET
    .filter((i) => !ONLY_ITEMS || ONLY_ITEMS.includes(i.key))
    .slice(0, LIMIT);

  if (!NO_API && !OFFLINE && (!apiKey || !model)) {
    throw new Error(
      "GEMINI_API_KEY / GEMINI_MODEL wajib diisi untuk benchmark API. " +
      "Atau jalankan dengan --no-api (baseline saja) / --offline (hanya cache)."
    );
  }

  // Service dengan file terpisah supaya kuot & cache benchmark tidak
  // menyentuh file produksi.
  const built = NO_API ? null : await buildService(apiKey, model);
  const service = built?.service ?? null;

  const stats: Stats = {
    baseline: initStats([...CORE_FIELDS, ...AUDIT_ONLY_FIELDS]),
    gemini:   initStats([...CORE_FIELDS, ...AUDIT_ONLY_FIELDS]),
    merged:   initStats([...CORE_FIELDS, ...AUDIT_ONLY_FIELDS]),
  };

  const results: ItemResult[] = [];
  let unsupportedRejected = 0;
  let violationsTotal = 0;

  for (const item of items) {
    const entry = registry.find(
      (e) => e.channelUsername === item.channel && e.messageId === item.messageId
    );

    if (!entry) {
      results.push({
        key: item.key, channel: item.channel, messageId: item.messageId,
        skipped: "entri media registry tidak ditemukan",
        baseline: {} as ExtractedJob, gemini: null, merged: {} as ExtractedJob,
        shadowUnchanged: true, conflicts: [], invalidFields: [], violations: [],
        latencyMs: 0, cacheHit: false, status: "skipped",
      });
      console.log(`[skip] ${item.key} — entri registry tidak ada`);
      continue;
    }

    const mediaPath = entry.filePath.replace(/\\/g, "/");
    if (!existsSync(mediaPath)) {
      results.push({
        key: item.key, channel: item.channel, messageId: item.messageId,
        skipped: `file gambar tidak ditemukan: ${mediaPath}`,
        baseline: {} as ExtractedJob, gemini: null, merged: {} as ExtractedJob,
        shadowUnchanged: true, conflicts: [], invalidFields: [], violations: [],
        latencyMs: 0, cacheHit: false, status: "skipped",
      });
      console.log(`[skip] ${item.key} — gambar hilang: ${mediaPath}`);
      continue;
    }

    const ocrText = entry.ocrResult?.ocrText ?? null;
    const caption = captions.get(`${item.channel}:${item.messageId}`) ?? null;

    const combined = combineTexts(caption, ocrText);
    const text = combined?.text ?? "";
    const baselineExtracted = extractJobInfo(text);
    const baselineNormalized = normalizeJob(baselineExtracted, text);

    let extraction: GeminiExtraction | null = null;
    let conflicts: string[] = [];
    let invalidFields: string[] = [];
    let violations: string[] = [];
    let latencyMs = 0;
    let inputTokens: number | undefined;
    let outputTokens: number | undefined;
    let cacheHit = false;
    let status = "baseline_only";

    if (service) {
      let outcome = await service.extract({
        images: [{
          filePath: mediaPath,
          mimeType: entry.ocrResult?.mediaMimeType ?? "image/jpeg",
        }],
        telegramText: caption,
        ocrText,
        combinedText: text,
        initialExtraction: baselineExtracted,
        channelUsername: item.channel,
        messageId: item.messageId,
      });

      // Circuit breaker terbuka karena kegagalan beruntun (mis. 503 provider).
      // Untuk benchmark: reset lalu coba lagi satu kali.
      if (outcome.status === "skipped" && outcome.reason === "ai_skipped_circuit_open") {
        service.resetCircuitBreaker();
        outcome = await service.extract({
          images: [{
            filePath: mediaPath,
            mimeType: entry.ocrResult?.mediaMimeType ?? "image/jpeg",
          }],
          telegramText: caption,
          ocrText,
          combinedText: text,
          initialExtraction: baselineExtracted,
          channelUsername: item.channel,
          messageId: item.messageId,
        });
      }

      status = outcome.status;

      if (outcome.status === "success") {
        extraction = outcome.extraction;
        latencyMs = outcome.latencyMs;
        inputTokens = outcome.inputTokens;
        outputTokens = outcome.outputTokens;
        cacheHit = outcome.cacheHit;
        invalidFields = outcome.invalidFields;
        violations = outcome.violations;
        violationsTotal += outcome.violations.length;
        unsupportedRejected += outcome.violations.filter(
          (v) => v.includes("tidak didukung sumber")
        ).length;
      } else if (outcome.status === "failed") {
        violations = [outcome.errorMessage];
        violationsTotal += 1;
      }
    }

    // Rekonsiliasi (active-mode simulasi) untuk mengukur potensi gain.
    const recon = extraction
      ? reconcileFields(baselineExtracted, extraction, text)
      : { job: baselineExtracted, conflicts: [], appliedFields: [], agreedFields: [] };
    conflicts = recon.conflicts;

    // Verifikasi shadow: hasil final tidak boleh berubah.
    const shadowApplied = applyAiResult({
      extracted: baselineExtracted,
      normalized: baselineNormalized,
      mode: "shadow",
      extraction,
      rawText: text,
    });
    const shadowUnchanged =
      JSON.stringify(shadowApplied.normalized) === JSON.stringify(baselineNormalized);

    // Skor per item.
    for (const field of [...CORE_FIELDS, ...AUDIT_ONLY_FIELDS]) {
      const expected = item.expected[field];
      if (expected === undefined) continue; // field tidak dilabeli item ini
      addStat(stats.baseline, field, item.key, expected, pickField(baselineExtracted, field));
      addStat(stats.gemini, field, item.key, expected, geminiFieldValue(extraction, field));
      addStat(stats.merged, field, item.key, expected, pickField(recon.job, field));
    }

    results.push({
      key: item.key,
      channel: item.channel,
      messageId: item.messageId,
      mediaPath,
      note: item.note,
      baseline: baselineExtracted,
      gemini: extraction,
      merged: recon.job,
      shadowUnchanged,
      conflicts,
      invalidFields,
      violations,
      latencyMs,
      inputTokens,
      outputTokens,
      cacheHit,
      status,
    });

    console.log(
      `[item] ${item.key.padEnd(30)} status=${status.padEnd(12)} ` +
      `latency=${latencyMs}ms conflicts=${conflicts.length} ` +
      `token=${inputTokens ?? 0}/${outputTokens ?? 0} shadowOk=${shadowUnchanged}`
    );
  }

  // ---------------------------------------------------------------------
  // Laporan
  // ---------------------------------------------------------------------

  const latencies = results.map((r) => r.latencyMs).filter((n) => n > 0).sort((a, b) => a - b);
  const totalIn  = results.reduce((s, r) => s + (r.inputTokens ?? 0), 0);
  const totalOut = results.reduce((s, r) => s + (r.outputTokens ?? 0), 0);
  const calls    = results.filter((r) => r.status === "success" && !r.cacheHit).length;
  const cacheHits= results.filter((r) => r.cacheHit).length;

  const priceIn  = Number(process.env.GEMINI_PRICE_INPUT_PER_MILLION  ?? "0");
  const priceOut = Number(process.env.GEMINI_PRICE_OUTPUT_PER_MILLION ?? "0");
  const costUsd  = (totalIn / 1_000_000) * priceIn + (totalOut / 1_000_000) * priceOut;

  const report = {
    generatedAt: new Date().toISOString(),
    model,
    mode: "shadow",
    itemCount: results.length,
    apiCalls: calls,
    cacheHits,
    tokens: { input: totalIn, output: totalOut },
    latencyMs: {
      p50: latencies[Math.floor(latencies.length * 0.5)] ?? 0,
      p95: latencies[Math.floor(latencies.length * 0.95)] ?? 0,
      max: latencies[latencies.length - 1] ?? 0,
    },
    costUsd,
    priceAssumption: { inputPerMillion: priceIn, outputPerMillion: priceOut },
    unsupportedRejected,
    violationsTotal,
    shadowUnchangedAll: results.every((r) => r.shadowUnchanged),
    fields: {
      baseline: stats.baseline,
      gemini:   stats.gemini,
      merged:   stats.merged,
    },
    items: results,
  };

  mkdirSync(OUT_DIR, { recursive: true });

  // PENTING: registry di-flush agar hasil Gemini tersimpan di cache.
  // Tanpa flush, benchmark kedua selalu memanggil API lagi.
  if (built) {
    try {
      await built.registry.flush();
    } catch (err) {
      console.warn("Gagal menyimpan registry benchmark:", err);
    }
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const jsonPath = `${OUT_DIR}/benchmark-${stamp}.json`;
  const mdPath   = `${OUT_DIR}/benchmark-${stamp}.md`;
  writeFileSync(jsonPath, JSON.stringify(report, null, 2), "utf8");
  writeFileSync(mdPath, renderMarkdown(report), "utf8");

  console.log("");
  console.log("  Laporan Benchmark Gemini Vision (Phase 4)");
  console.log(`  JSON : ${jsonPath}`);
  console.log(`  MD   : ${mdPath}`);
  console.log("");
  printTable(stats);
  console.log(
    `  Shadow guarantee (hasil final = baseline): ${report.shadowUnchangedAll ? "LOLOS" : "GAGAL"}`
  );
  console.log(
    `  Token: in=${totalIn} out=${totalOut} | biaya estimasi: $${costUsd.toFixed(4)} ` +
    `| p50=${report.latencyMs.p50}ms p95=${report.latencyMs.p95}ms`
  );
  console.log("");
}

async function buildService(
  apiKey: string,
  model: string
): Promise<{ service: GeminiService; registry: GeminiRegistry }> {
  const registry = new GeminiRegistry(`${OUT_DIR}/gemini-registry.json`);
  await registry.load();
  const usage = new GeminiUsageTracker(`${OUT_DIR}/gemini-usage.json`);
  await usage.load();

  // Mode offline: stub client yang pasti gagal kalau ada cache miss.
  // Registry dicek sebelum client dipanggil, jadi tanpa cache → gagal
  // dengan pesan jelas dan tidak ada jaringan yang tersentuh.
  const client = OFFLINE
    ? ({
        model,
        extract: async () => {
          throw new Error("offline: cache miss, tidak ada panggilan API.");
        },
      } as unknown as GeminiClient)
    : new GeminiClient({
        apiKey,
        model,
        timeoutMs: Number(process.env.GEMINI_TIMEOUT_MS ?? process.env.GEMINI_REQUEST_TIMEOUT_MS ?? 120000),
      });

  const geminiService = new GeminiService({
      enabled:                 true,
      mode:                    "shadow",
      model,
      timeoutMs:               Number(process.env.GEMINI_TIMEOUT_MS ?? process.env.GEMINI_REQUEST_TIMEOUT_MS ?? 120000),
      maxRetries:              Number(process.env.GEMINI_MAX_RETRIES ?? 2),
      retryBaseDelayMs:        Number(process.env.GEMINI_RETRY_BASE_DELAY_MS ?? 2000),
      maxRequestsPerRun:       0,
      maxRequestsPerDay:       Number(process.env.GEMINI_BENCHMARK_MAX_REQUESTS_PER_DAY ?? 200),
      cacheEnabled:            true,
      circuitBreakerThreshold: Number(process.env.GEMINI_CIRCUIT_BREAKER_THRESHOLD ?? 5),
    },
    client,
    registry,
    usage
  );

  return { service: geminiService, registry };
}

// ---------------------------------------------------------------------------
// Render
// ---------------------------------------------------------------------------

function renderMarkdown(report: any): string {
  const lines: string[] = [];
  lines.push(`# Laporan Benchmark Gemini Vision — Phase 4 (shadow)`);
  lines.push("");
  lines.push(`- Dibuat: ${report.generatedAt}`);
  lines.push(`- Model: \`${report.model}\``);
  lines.push(`- Item diuji: ${report.itemCount} (api call: ${report.apiCalls}, cache hit: ${report.cacheHits})`);
  lines.push(`- Token: input ${report.tokens.input} / output ${report.tokens.output}`);
  lines.push(`- Latency: p50 ${report.latencyMs.p50}ms, p95 ${report.latencyMs.p95}ms, max ${report.latencyMs.max}ms`);
  lines.push(`- Biaya estimasi: $${report.costUsd.toFixed(4)} (asumsi harga: input $${report.priceAssumption.inputPerMillion}/1M, output $${report.priceAssumption.outputPerMillion}/1M)`);
  lines.push(`- Nilai tanpa dukungan sumber yang ditolak validator: ${report.unsupportedRejected}`);
  lines.push(`- Shadow guarantee (output final = baseline): ${report.shadowUnchangedAll ? "LOLOS" : "GAGAL"}`);
  lines.push("");

  const fields = [...CORE_FIELDS, ...AUDIT_ONLY_FIELDS];
  lines.push("## Akurasi per field");
  lines.push("");
  lines.push("| Field | Baseline acc | Gemini acc | Merged acc | Gemini FP rate |");
  lines.push("|---|---|---|---|---|");
  for (const f of fields) {
    const b = summarize(report.fields.baseline[f]);
    const g = summarize(report.fields.gemini[f]);
    const m = summarize(report.fields.merged[f]);
    if (b.total === 0 && g.total === 0) continue;
    lines.push(
      `| ${f} | ${b.accuracy.toFixed(1)}% (${b.tp}+${b.partial}/${b.total}) ` +
      `| ${g.accuracy.toFixed(1)}% (${g.tp}+${g.partial}/${g.total}) ` +
      `| ${m.accuracy.toFixed(1)}% (${m.tp}+${m.partial}/${m.total}) ` +
      `| ${g.fpRate.toFixed(1)}% |`
    );
  }
  lines.push("");

  lines.push("## Detail item");
  lines.push("");
  lines.push("| Item | Status | Konflik | Field invalid | Shadow | Catatan |");
  lines.push("|---|---|---|---|---|---|");
  for (const it of report.items) {
    lines.push(
      `| ${it.key} | ${it.status} | ${it.conflicts.length} | ${it.invalidFields.join(", ") || "-"} ` +
      `| ${it.shadowUnchanged ? "ok" : "BERUBAH"} | ${it.note ?? it.skipped ?? "-"} |`
    );
  }
  lines.push("");

  lines.push("## Konflik & pelanggaran per item");
  lines.push("");
  for (const it of report.items) {
    if (!it.conflicts.length && !it.violations.length) continue;
    lines.push(`### ${it.key}`);
    for (const c of it.conflicts) lines.push(`- konflik: ${c}`);
    for (const v of it.violations) lines.push(`- pelanggaran: ${v}`);
    lines.push("");
  }

  return lines.join("\n");
}

function printTable(stats: Stats): void {
  const fields = [...CORE_FIELDS, ...AUDIT_ONLY_FIELDS];
  console.log("  Field                baseline   gemini    merged     FP(gemini)");
  for (const f of fields) {
    const b = summarize(stats.baseline[f]);
    const g = summarize(stats.gemini[f]);
    const m = summarize(stats.merged[f]);
    if (b.total === 0 && g.total === 0) continue;
    console.log(
      `  ${f.padEnd(20)} ${b.accuracy.toFixed(1).padStart(6)}%  ${g.accuracy.toFixed(1).padStart(6)}%  ` +
      `${m.accuracy.toFixed(1).padStart(6)}%   ${g.fpRate.toFixed(1).padStart(5)}%`
    );
  }
}

main().catch((err) => {
  console.error("Benchmark gagal:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
