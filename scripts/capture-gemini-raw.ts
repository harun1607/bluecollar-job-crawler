/**
 * Capture respons mentah Gemini untuk poster benchmark — untuk EVALUASI OFFLINE.
 *
 * Latar: validator Gemini membuang field yang dianggap "tidak didukung sumber".
 * Nilai yang dibuang tidak tersimpan di registry, sehingga dampak perubahan
 * validator tidak bisa diukur tanpa memanggil API lagi.
 *
 * Skrip ini menyimpan respons mentah ke file lokal (gitignored) supaya
 * perubahan validator bisa diuji terhadap data yang sama persis.
 *
 * - Resume: entri yang sudah ada di file output dilewati (tidak memanggil API lagi).
 * - Retry: error yang retryable (503 "high demand", 429) dicoba ulang dengan
 *   backoff eksponensial, memakai pemetaan error yang sudah ada di src/ai/.
 *
 * Jalankan: npx tsx scripts/capture-gemini-raw.ts [--out=data/tmp-gemini-raw.json]
 */

import "dotenv/config";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { GoogleGenAI } from "@google/genai";
import { SYSTEM_INSTRUCTION, buildUserPrompt } from "../src/ai/gemini-prompt.ts";
import { GEMINI_RESPONSE_SCHEMA } from "../src/ai/gemini-schema.ts";
import { extractJobInfo } from "../src/extractor.ts";
import { classifyError } from "../src/ai/gemini-errors.ts";

interface RawSample {
  key:      string;
  channel:  string;
  messageId: number;
  /** Teks gabungan caption+OCR yang dipakai saat ekstraksi. */
  text:     string;
}

interface RawEntry {
  key:        string;
  channel:    string;
  messageId:  number;
  /** Teks sumber yang dipakai untuk validasi. */
  sourceText: string;
  /** Respons mentah model (JSON string). */
  raw:        string;
}

const OUT_FILE = process.argv.find((a) => a.startsWith("--out="))?.slice(6)
  ?? "data/tmp-gemini-raw.json";

const MAX_RETRIES   = 3;
const BASE_DELAY_MS = 2000;

const apiKey = process.env.GEMINI_API_KEY?.trim() ?? "";
const model  = process.env.GEMINI_MODEL?.trim() ?? "gemini-3.5-flash-lite";
if (!apiKey) throw new Error("GEMINI_API_KEY kosong — isi di .env lebih dulu.");

const samples = JSON.parse(
  readFileSync("scripts/fixtures/benchmark-samples.json", "utf8")
) as RawSample[];

const registry = JSON.parse(readFileSync("data/media-registry.json", "utf8")) as {
  channelUsername: string;
  messageId:       number;
  filePath:        string;
  ocrResult?: { mediaMimeType?: string };
}[];

/** Entri yang sudah tertangkap dari run sebelumnya (resume). */
const captured = new Map<string, RawEntry>();
if (existsSync(OUT_FILE)) {
  for (const e of JSON.parse(readFileSync(OUT_FILE, "utf8")) as RawEntry[]) {
    captured.set(e.key, e);
  }
}

const ai = new GoogleGenAI({ apiKey });
const out: RawEntry[] = [];

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

for (const s of samples) {
  if (captured.has(s.key)) {
    out.push(captured.get(s.key)!);
    console.log(`[skip] ${s.key} — sudah ada di ${OUT_FILE}`);
    continue;
  }

  const entry = registry.find(
    (e) => e.channelUsername === s.channel && e.messageId === s.messageId
  );
  if (!entry) {
    console.log(`[skip] ${s.key} — entri media registry tidak ada`);
    continue;
  }
  if (!existsSync(entry.filePath)) {
    console.log(`[skip] ${s.key} — gambar hilang: ${entry.filePath}`);
    continue;
  }

  const bytes = readFileSync(entry.filePath);

  let raw = "";
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const res = await ai.models.generateContent({
        model,
        contents: [
          {
            role: "user",
            parts: [
              { text: buildUserPrompt({
                telegramText: null,
                ocrText: s.text,
                initialExtraction: extractJobInfo(s.text),
              }) },
              { inlineData: {
                data: bytes.toString("base64"),
                mimeType: entry.ocrResult?.mediaMimeType ?? "image/jpeg",
              } },
            ],
          },
        ],
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          responseMimeType: "application/json",
          responseSchema: GEMINI_RESPONSE_SCHEMA,
          temperature: 0,
        },
      });
      raw = res.text ?? "";
      break;
    } catch (err) {
      const error = classifyError(err);
      const canRetry = error.retryable && attempt < MAX_RETRIES;
      console.log(
        `[warn] ${s.key} percobaan ${attempt}/${MAX_RETRIES} gagal: ` +
        `${error.category}${error.status ? ` (${error.status})` : ""} — ${error.message}`
      );
      if (!canRetry) {
        console.log(`[fail] ${s.key} — dilewati setelah ${MAX_RETRIES} percobaan`);
        raw = "";
        break;
      }
      await sleep(BASE_DELAY_MS * Math.pow(2, attempt - 1));
    }
  }

  if (raw === "") continue;

  out.push({
    key: s.key, channel: s.channel, messageId: s.messageId,
    sourceText: s.text, raw,
  });
  console.log(`[ok] ${s.key} len=${raw.length}`);

  // Simpan per entri supaya run yang terputus bisa dilanjutkan.
  writeFileSync(OUT_FILE, JSON.stringify(out, null, 1), "utf8");
}

writeFileSync(OUT_FILE, JSON.stringify(out, null, 1), "utf8");
console.log(`tersimpan: ${OUT_FILE} (${out.length} entri)`);
