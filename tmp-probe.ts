import { readFileSync } from "node:fs";
import { extractJobInfo } from "./src/extractor.ts";

interface Item { key: string; text: string }
const items = JSON.parse(readFileSync("scripts/fixtures/benchmark-samples.json", "utf8")) as Item[];

for (const item of items) {
  if (!item.key.startsWith("ylash")) continue;
  const lines = item.text.split("\n");
  for (const l of lines) {
    const r = extractJobInfo(l);
    if (r.companyName) console.log("COMPANY from line", JSON.stringify(l), "=>", JSON.stringify(r.companyName));
  }
  console.log("full:", JSON.stringify(extractJobInfo(item.text).companyName));
}
