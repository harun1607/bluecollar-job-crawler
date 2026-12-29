/**
 * CAPTURE RAW Gemini responses untuk poster benchmark (12 item).
 * Tphemeral: menyimpan respons mentah supaya validator bisa diuji
 * offline (sebelum/sesudah perubahan) tanpa memanggil API lagi.
 *
 * Jalankan: npx tsx tmp-d1-raw.ts
 */

import "dotenv/config";
import { readFileSync, writeFileSync } from "node:fs";
import { GoogleGenAI } from "@google/genai";
import { SYSTEM_INSTRUCTION, buildUserPrompt } from "./src/ai/gemini-prompt.ts";
import { GEMINI_RESPONSE_SCHEMA } from "./src/ai/gemini-schema.ts";
import { extractJobInfo } from "./src/extractor.ts";
import type { GeminiImageInput } from "./src/ai/gemini-client.ts";

const apiKey = process.env.GEMINI_API_KEY?.trim() ?? "";
const model = process.env.GEMINI_MODEL?.trim() ?? "gemini-3.5-flash-lite";
if (!apiKey) throw new Error("GEMINI_API_KEY kosong");

const samples = JSON.parse(
  readFileSync("scripts/fixtures/benchmark-samples.json", "utf8")
) as { key: string; channel: string; messageId: number; text: string }[];

const registry = JSON.parse(readFileSync("data/media-registry.json", "utf8")) as {
  channelUsername: string;
  messageId: number;
  filePath: string;
  ocrResult?: { ocrText?: string; mediaMimeType?: string };
}[];

const ai = new GoogleGenAI({ apiKey });
const out: Record<string, { raw: string; ocrText: string | null }> = {};

for (const s of samples) {
  const entry = registry.find(
    (e) => e.channelUsername === s.channel && e.messageId === s.messageId
  );
  if (!entry) {
    console.log(`[skip] ${s.key}`);
    continue;
  }
  const bytes = readFileSync(entry.filePath);
  const image: GeminiImageInput = {
    base64: bytes.toString("base64"),
    mimeType: entry.ocrResult?.mediaMimeType ?? "image/jpeg",
  };
  const initialExtraction = extractJobInfo(s.text);
  const res = await ai.models.generateContent({
    model,
    contents: [
      {
        role: "user",
        parts: [
          { text: buildUserPrompt({
            telegramText: null,
            ocrText: s.text,
            initialExtraction,
          }) },
          { inlineData: { data: image.base64, mimeType: image.mimeType } },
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
  const raw = res.text ?? "";
  out[s.key] = { raw, ocrText: s.text };
  console.log(`[ok] ${s.key} len=${raw.length}`);
}

writeFileSync("data/tmp-d1-raw.json", JSON.stringify(out, null, 1), "utf8");
console.log("tersimpan: data/tmp-d1-raw.json");
