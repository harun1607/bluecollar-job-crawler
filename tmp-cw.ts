import { readFileSync } from "node:fs";
const P = "C:/Users/harun fitrah/.claude/projects/C--Users-harun-fitrah-OneDrive-Dokumen-Folder-magang-MyRobin-bluecollar-job-crawler/de5f7e34-cdb6-44f5-b142-41eae0711f94/tool-results/bq1645x2d.txt";
const t = readFileSync(P, "utf8");
const arr = JSON.parse(t.slice(t.indexOf("__RAW__") + 7)) as { key: string; sourceText: string }[];
const e = arr.find((a) => a.key === "casa-welle-purchasing")!;
console.log(JSON.stringify(e.sourceText));
