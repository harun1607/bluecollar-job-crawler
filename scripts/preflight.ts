/**
 * Preflight — cek prasyarat sebelum crawl nyata.
 *
 * TUJUAN: gagal cepat dengan pesan yang jelas, bukan gagal di tengah run.
 * - fatal: env wajib hilang, session Telegram tidak ada, tidak ada channel aktif.
 * - warn: service OCR mati (crawl tetap jalan, tanpa OCR), Gemini aktif tapi konfigurasi kurang.
 *
 * Jalankan: npm run preflight   (keluar kode 1 kalau ada masalah fatal)
 */

import "dotenv/config";
import { access, readFile } from "node:fs/promises";
import path from "node:path";

const OCR_URL = (process.env.PADDLE_OCR_URL ?? "http://localhost:8001").replace(/\/+$/, "");

interface Check {
  level: "ok" | "warn" | "fatal";
  name: string;
  detail: string;
}

const checks: Check[] = [];

function ok(name: string, detail: string): void {
  checks.push({ level: "ok", name, detail });
}
function warn(name: string, detail: string): void {
  checks.push({ level: "warn", name, detail });
}
function fatal(name: string, detail: string): void {
  checks.push({ level: "fatal", name, detail });
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

// --- Telegram ---
for (const key of ["TELEGRAM_API_ID", "TELEGRAM_API_HASH", "TELEGRAM_SESSION"]) {
  const value = process.env[key]?.trim();
  if (value) ok(key, "terisi");
  else fatal(key, "kosong — isi di .env");
}

// Session Telegram disimpan sebagai string (StringSession), bukan path file.
const sessionValue = process.env.TELEGRAM_SESSION?.trim();
if (sessionValue && /^\.session$|\.session$/i.test(sessionValue)) {
  fatal("TELEGRAM_SESSION", "terlihat seperti path file, tapi yang dipakai adalah string session");
}

// --- Channels ---
const channelsFile = process.env.CHANNELS_FILE ?? "channels.json";
try {
  const raw = JSON.parse(await readFile(channelsFile, "utf8")) as unknown;
  if (!Array.isArray(raw)) {
    fatal("Channels", `${channelsFile} harus berupa array JSON`);
  } else {
    const active = (raw as Array<{ username?: string; active?: boolean }>).filter((c) => c.active);
    if (active.length > 0) {
      ok("Channels", `${active.length} channel aktif di ${channelsFile}`);
    } else {
      fatal("Channels", `tidak ada channel aktif di ${channelsFile}`);
    }
  }
} catch (err) {
  fatal("Channels", `gagal baca ${channelsFile}: ${(err as Error).message}`);
}

// --- Gemini ---
const geminiEnabled = process.env.GEMINI_ENABLED?.trim().toLowerCase() === "true";
const geminiMode = (process.env.GEMINI_MODE ?? "shadow").trim().toLowerCase();

if (!geminiEnabled) {
  ok("Gemini", "nonaktif (GEMINI_ENABLED=false) — crawl jalan tanpa AI");
} else {
  if (geminiMode === "disabled") {
    ok("Gemini", "enabled tapi mode=disabled — tidak ada request ke Gemini");
  } else {
    if (process.env.GEMINI_API_KEY?.trim()) ok("GEMINI_API_KEY", "terisi");
    else fatal("GEMINI_API_KEY", "kosong sementara Gemini aktif");

    const model = process.env.GEMINI_MODEL?.trim();
    if (model) ok("GEMINI_MODEL", model);
    else fatal("GEMINI_MODEL", "kosong — isi model multimodal yang lolos benchmark");
  }
}

// --- Service OCR (opsional) ---
try {
  const res = await fetch(`${OCR_URL}/health`, { signal: AbortSignal.timeout(5000) });
  const body = (await res.json().catch(() => null)) as { model_loaded?: boolean } | null;
  if (res.ok && body?.model_loaded) ok("Service OCR", `siap di ${OCR_URL}`);
  else warn("Service OCR", `siap tapi model belum dimuat (${OCR_URL}) — crawl tetap jalan tanpa OCR`);
} catch {
  warn("Service OCR", `tidak bisa dihubungi di ${OCR_URL} — crawl tetap jalan, semua media jadi ocrStatus="failed"`);
}

// --- Output ---
const outputDir = process.env.CSV_OUTPUT_DIR ?? path.join("data", "output");
if (await fileExists(outputDir)) ok("Folder output", outputDir);
else warn("Folder output", `${outputDir} belum ada — akan dibuat saat menulis CSV`);

// --- Laporan ---
const icon = { ok: "OK  ", warn: "WARN", fatal: "FATAL" };
for (const c of checks) {
  console.log(`${icon[c.level]}  ${c.name}: ${c.detail}`);
}

const fatals = checks.filter((c) => c.level === "fatal").length;
const warns  = checks.filter((c) => c.level === "warn").length;

console.log(`\n${fatals} masalah fatal, ${warns} peringatan.`);
if (fatals > 0) {
  console.log("Crawl tidak bisa dijalankan. Perbaiki yang fatal lalu ulangi.");
  process.exit(1);
}
console.log("Prasyarat terpenuhi — crawler siap dijalankan: npm run crawl");
