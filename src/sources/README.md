# Crawler per sumber

Satu file per sumber, misalnya `telegram.ts`. Setiap file mengekspor objek `Crawler` (lihat `src/index.ts`):

```ts
import type { Crawler } from "../index.ts";
import { dedupeHash, type JobPosting } from "../job-posting.ts";

export const telegramCrawler: Crawler = {
  name: "telegram",
  async crawl(): Promise<JobPosting[]> {
    // 1. ambil postingan dari sumber
    // 2. ubah tiap postingan menjadi JobPosting, isi dedupe_hash dengan dedupeHash(...)
    return [];
  },
};
```

Lalu daftarkan di array `crawlers` pada `src/index.ts`.

Aturan:
- Semua crawler menghasilkan `JobPosting` yang sama, jadi data dari sumber mana pun formatnya sama.
- Simpan teks asli di `raw_text`. Parsing gaji, lokasi, dan kategori boleh belum sempurna; kurasinya lewat CMS.
- Ikuti [docs/aturan-crawling.md](../../docs/aturan-crawling.md).
