import { writeJobPostingsCsv } from "./csv.ts";
import type { JobPosting } from "./job-posting.ts";

export interface Crawler {
  name: string;
  crawl(): Promise<JobPosting[]>;
}

// Daftarkan crawler baru di sini, misalnya: import { telegramCrawler } from "./sources/telegram.ts";
const crawlers: Crawler[] = [];

const rows: JobPosting[] = [];
const seen = new Set<string>();

for (const crawler of crawlers) {
  try {
    const found = await crawler.crawl();
    const fresh = found.filter((row) => !seen.has(row.dedupe_hash) && seen.add(row.dedupe_hash));
    rows.push(...fresh);
    console.log(`${crawler.name}: ${found.length} ditemukan, ${fresh.length} baru`);
  } catch (err) {
    console.error(`${crawler.name} gagal: ${(err as Error).message}`);
  }
}

const day = new Date().toISOString().slice(0, 10).replace(/-/g, "");
const output = `data/output/jobs-${day}.csv`;
await writeJobPostingsCsv(rows, output);
console.log(`${rows.length} baris ditulis ke ${output}`);
