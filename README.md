# bluecollar-job-crawler

Project magang MyRobin Tech Intern: mengumpulkan lowongan kerja **blue-collar** (driver, kurir, staf gudang, security, cleaning service, operator produksi, dan sejenisnya) dari berbagai sumber, lalu menyimpannya langsung ke **PostgreSQL** (database bersama di VPS). Ekspor **CSV** tetap ada sebagai opsi.

Data hasil crawling akan dipantau dan dikurasi lewat CMS di repo [`bluecollar-job-cms`](https://github.com/Myrobin-Tech-Intern/bluecollar-job-cms).

## Tahapan

| Tahap | Isi | Hasil |
|---|---|---|
| 1. Belajar | Vue.js / Nuxt, TypeScript / Node.js, MongoDB / PostgreSQL. Lihat [docs/learning-path.md](docs/learning-path.md). | Catatan belajar + latihan kecil, dibahas bersama mentor |
| 2. Riset sumber | Petakan sumber lowongan: akun Instagram, channel/grup Telegram publik, job portal. Catat apa yang boleh dan tidak boleh diambil. | Daftar sumber di `docs/sumber-data.md` |
| 3. Crawling ke PostgreSQL | Satu crawler per sumber di `src/sources/`, semua menghasilkan `JobPosting` yang sama. Hasilnya disimpan langsung ke tabel staging `raw_job_postings` di [db/schema.sql](db/schema.sql), dengan deduplikasi lewat `dedupe_hash`, dan setiap run dicatat di `crawl_runs`. | Data siap dikurasi di CMS, lalu dipublikasikan ke `job_posts` |
| Opsional: CSV | Ekspor dengan kolom yang sama ([kamus data](docs/data-dictionary.md)), untuk cadangan, contoh, atau saat tidak terhubung ke database. | File CSV di `data/output/` |

Sebelum menulis crawler pertama, baca dulu [docs/aturan-crawling.md](docs/aturan-crawling.md).

## Menjalankan

Butuh Node.js 22 atau lebih baru.

```bash
npm install
npm run typecheck   # cek tipe TypeScript
npm run crawl       # jalankan semua crawler
```

Saat ini `npm run crawl` masih menulis `data/output/jobs-YYYYMMDD.csv`. Penyimpanan langsung ke PostgreSQL adalah task "[Crawler] Simpan hasil crawl langsung ke raw_job_postings". Setelah task itu selesai, `npm run crawl` menulis ke database lewat `DATABASE_URL` di `.env`, dan CSV hanya dibuat kalau diminta (misalnya `npm run crawl -- --csv`).

Selama belum ada crawler yang terdaftar di `src/index.ts`, hasilnya masih kosong. Contoh data ada di [data/sample/jobs-sample.csv](data/sample/jobs-sample.csv).

## Struktur

```
src/
  job-posting.ts      tipe JobPosting dan urutan kolom
  config.ts           semua konfigurasi dari env
  extractor.ts        rule-based extractor (title, kategori, lokasi, gaji, kontak)
  deduplicator.ts     deduplikasi cross-run berbasis file JSON
  csv.ts              penulis CSV (opsional)
  index.ts            orchestrator utama
  checkpoint.ts       checkpoint per channel (recovery antar run)
  normalizer.ts       normalisasi hasil ekstraksi
  validator.ts        validasi kelengkapan field
  ocr/
    ocr-service.ts    Padle OCR dengan confidence filter dan cleaning
    ocr-types.ts      tipe hasil OCR
  media/
    media-validator.ts  cek tipe dan ukuran file media
    text-combiner.ts    gabung teks Telegram + OCR dengan deteksi duplikat
scripts/
  samples.ts           50 sampel berlabel untuk validasi extractor
  validate-extractor.ts  script validasi akurasi per field
db/schema.sql          tabel PostgreSQL: staging dan publikasi
data/sample/           contoh CSV (data fiktif)
data/output/           hasil crawling, tidak di-commit
data/dedupe-hashes.json  hash deduplikasi cross-run, tidak di-commit
docs/                  PRD, SLS, kamus data, aturan crawling, development log
```

## Cara kerja tim

- Satu tugas = satu branch = satu pull request ke `main`. Nama branch: `feat/telegram-crawler`, `fix/salary-parser`, dan seterusnya.
- Minta review mentor sebelum merge.
- **Jangan commit** hasil crawling, file `.env`, token, atau cookie. Folder `data/output/` sudah di-ignore.
- Kalau format kolom berubah, ubah `src/job-posting.ts`, `docs/data-dictionary.md`, dan `db/schema.sql` di PR yang sama.

## Desain data

[db/schema.sql](db/schema.sql) berisi dua lapis, ditambah tabel akun CMS:

| Lapis | Tabel | Diisi oleh |
|---|---|---|
| Publikasi | `companies`, `job_categories`, `locations`, `benefits`, `job_posts`, `job_post_requirements`, `job_post_benefits`, `job_post_apply_channels` | Kurator di CMS |
| Staging | `crawl_runs`, `raw_job_postings` | Crawler |
| Akun CMS | `cms_users` | Admin |

- Kedua lapis tergambar di [ERD Loker Blue Collar v2 (FigJam)](https://www.figma.com/board/vc7BE8dqbrIgU2LdhXUpcR/ERD-Loker-Blue-Collar?node-id=8-517) dan di [docs/erd-loker-blue-collar-v2.drawio](docs/erd-loker-blue-collar-v2.drawio) (gambar: [PNG](docs/erd-loker-blue-collar-v2.png)). Versi draw.io dibuat dari `schema.sql`; kalau schema berubah, perbarui juga file ini.
- Cara memindahkan data dari staging ke publikasi ada di [docs/data-dictionary.md](docs/data-dictionary.md#dari-staging-ke-publikasi).
- `schema.sql` aman dijalankan ulang di database yang sudah ada.
- [db/seed-sample.sql](db/seed-sample.sql) mengisi 5 baris contoh fiktif di setiap tabel, untuk mencoba query dan CMS di database lokal. Jalankan setelah `schema.sql`. Cara menghapusnya ada di bagian bawah file.
- Kalau ERD berubah, ubah `schema.sql` dan kamus data di pull request yang sama, dan diskusikan dulu dengan mentor.

## Menjalankan

Butuh Node.js 22 atau lebih baru.

```bash
npm install
npm run typecheck        # cek tipe TypeScript
npm run crawl            # jalankan semua crawler
npm run validate         # uji akurasi extractor terhadap sampel berlabel
node clean-csv.js <file-input.csv> [file-output.csv] #untuk merubah file csv asli ke bentuk yang sudah di rubah menjadi data jadi
```