import { readFileSync } from "node:fs";
import { validateGeminiResponse } from "./src/ai/gemini-response-validator.ts";
const P = "C:/Users/harun fitrah/.claude/projects/C--Users-harun-fitrah-OneDrive-Dokumen-Folder-magang-MyRobin-bluecollar-job-crawler/de5f7e34-cdb6-44f5-b142-41eae0711f94/tool-results/bq1645x2d.txt";
const txt = readFileSync(P, "utf8");
const arr = JSON.parse(txt.slice(txt.indexOf("__RAW__") + 7)) as { key: string; sourceText: string; raw: string }[];
let req = 0, other = 0;
for (const e of arr) {
  const out = validateGeminiResponse(e.raw, { telegramText: null, ocrText: e.sourceText, combinedText: null });
  if (out.invalidFields.includes("requirements")) req++;
  other += out.invalidFields.filter((f) => f !== "requirements").length;
  console.log(`${e.key}: invalid=[${out.invalidFields.join(",")}]`);
}
console.log(`\nrequirements invalid: ${req}/${arr.length} | invalid field lain: ${other}`);
