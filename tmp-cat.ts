import { validateGeminiResponse } from "./src/ai/gemini-response-validator.ts";
const ocr = "Purchasing Interior, material interior dan sipil, gambar kerja";
const out = validateGeminiResponse(JSON.stringify({
  schema_version: "1.0", extraction_status: "success",
  fields: { category: { value: "konstruksi", evidence: "Purchasing Interior, material interior dan sipil, gambar kerja", source: "image", confidence: "high" } },
  conflicts: [], warnings: [],
}), { telegramText: null, ocrText: ocr, combinedText: null });
console.log("invalid:", out.invalidFields, "violations:", out.violations);
console.log("nilai category diterima:", out.extraction?.fields.category?.value);
