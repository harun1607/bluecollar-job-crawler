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

Status pekerjaan terkini (apa yang selesai, apa yang tertunda, apa yang menunggu keputusan mentor) disimpan di folder lokal `Catatan-Kerja/` — folder ini tidak masuk repo, jadi tidak ada tautan ke sana di README ini. Isi ringkasan harian, perintah manual, runbook, dan review ada di folder tersebut.

## Menjalankan

Butuh Node.js 22 atau lebih baru.

```bash
npm install
npm run typecheck   # cek tipe TypeScript
npm run preflight   # cek prasyarat (env, session, channel, service OCR)
npm run crawl       # jalankan semua crawler
```

### Prasyarat

1. **`.env`** — salin `.env.example` lalu isi `TELEGRAM_API_ID`, `TELEGRAM_API_HASH`, dan `TELEGRAM_SESSION`.
   Session Telegram berupa **string**, bukan path file. Generate sekali:

   ```bash
   npm run generate-session   #prints: TELEGRAM_SESSION=...
   ```

2. **Service OCR (PaddleOCR, Python)** — dijalankan terpisah di terminal lain:

   ```bash
   cd ocr-service
   .venv\Scripts\python.exe -m uvicorn main:app --port 8001
   ```

   Setara dengan `npm run ocr:start` dari root repo (path ke executable pakai
   backslash karena dijalankan lewat cmd.exe).

   Kalau service ini mati, crawl **tidak** berhenti: semua media ditandai `ocrStatus="failed"` dan teks poster dibaca Gemini Vision (jika aktif). `npm run preflight` menandai ini sebagai peringatan, bukan error.

3. **Gemini Vision** (opsional) — isi `GEMINI_API_KEY` dan `GEMINI_MODEL` (model yang lolos benchmark: `gemini-3.5-flash-lite`), lalu `GEMINI_ENABLED=true`.

`npm run preflight` gagal dengan kode keluar 1 kalau ada prasyarat wajib yang hilang, dan memberi daftar perbaikannya.

Saat ini `npm run crawl` menulis hasil ke **PostgreSQL staging** (tabel `raw_job_postings`) lewat `DATABASE_URL` di `.env`, dan setiap eksekusi dicatat di tabel `crawl_runs`. Kalau `DATABASE_URL` kosong, crawler tetap berjalan dan hanya menulis CSV.

Keluaran CSV:

| File | Isi |
|---|---|
| `data/output/jobs-YYYYMMDD.csv` | Baris yang lolos validasi (`accepted`). |
| `data/output/jobs-YYYYMMDD-review.csv` | Antrean kurasi: baris `review` **dan** `rejected`, dengan kolom `review_status` dan `review_reasons`. |

CSV masih ditulis secara default supaya output harian tidak hilang. Setelah CMS siap, CSV bisa dimatikan per eksekusi:

```bash
npm run crawl -- --no-csv   # hanya PostgreSQL
```

### Penyimpanan database

| Tabel | Isi | Diisi oleh |
|---|---|---|
| `crawl_runs` | Satu baris per eksekusi crawl: status (`running`/`success`/`failed`), jumlah item ditemukan/baru/duplikat, pesan error. | Crawler (otomatis, tiap run) |
| `raw_job_postings` | Baris staging hasil crawl. `title` dan `category` boleh kosong supaya posting yang belum lengkap tetap masuk antrean kurasi. `review_status` menandai status antrean, `review_reasons` menyimpan alasan kenapa posting perlu dikurasi. | Crawler (staging) → CMS (kurasi) |

Semua query memakai parameter PostgreSQL. Deduplikasi lewat `dedupe_hash` dengan `ON CONFLICT DO NOTHING`, jadi posting yang sama tidak masuk dua kali. Lapisan publikasi (`job_posts`) **tidak** ikut dilonggarkan: judul dan kategori tetap wajib di sana.

Skema resmi ada di [db/schema.sql](db/schema.sql). Di VPS, tabel dibuat oleh admin/mentor dari file itu — akun aplikasi tidak punya hak membuat tabel, jadi crawler tidak menjalankan DDL. Di database lokal, jalankan `psql "$DATABASE_URL" -f db/schema.sql`.

Tes integrasi database:

```bash
npm run test:db   # butuh DATABASE_URL; tanpa itu tes dilewati (SKIP)
```

Tes berjalan di schema (namespace) sementara dan dibatalkan dengan `ROLLBACK`, jadi database lokal tidak tertinggal data uji.

Selama belum ada crawler yang terdaftar di `src/index.ts`, hasilnya masih kosong. Contoh data ada di [data/sample/jobs-sample.csv](data/sample/jobs-sample.csv).

## Kalau ada masalah

| Gejala | Penyebab | Perbaikan |
|---|---|---|
| `"Proses lain sedang berjalan (lock file ada)"` | Run sebelumnya mati sebelum melepas lock | Pastikan tidak ada proses crawler lain, lalu hapus `data/.crawler.lock` |
| Crawl berhenti di tengah, ingin ulangi dari awal | Checkpoint sudah maju ke pesan terakhir | Hapus `data/checkpoint.json` (isi ulang pesan dari awal) |
| Posting yang sama muncul lagi | Hash dedupe hilang | `data/dedupe-hashes.json` menyimpan hash lintas run |
| Gemini tidak dipanggil | `GEMINI_ENABLED=false`, mode `disabled`, quality gate lolos, atau kuota harian habis | Cek `data/audit/gemini-audit.jsonl` (alasan routing tercatat) dan `data/gemini-usage.json` |
| Semua media `ocrStatus="failed"` | Service PaddleOCR mati | Jalankan service OCR; crawl tetap jalan tanpa OCR |

Untuk gejala lain (kuota Gemini habis, provider 503, session Telegram invalid, checkpoint rusak, registry cache rusak) ada langkah pemulihan lengkap di [Catatan-Kerja/runbook-pemulihan-crawler.md](Catatan-Kerja/runbook-pemulihan-crawler.md).

## Integrasi Gemini Vision (opsional)

Gemini Vision dipakai sebagai **lapisan verifikasi kedua**: membaca gambar poster lowongan yang tidak terbaca sempurna oleh PaddleOCR. PaddleOCR, extractor, normalizer, dan validator yang ada **tetap dipakai** — Gemini tidak menggantikannya.

Rancangan lengkap: [Docs-Prep-Repair/TDD-Bluecollar-Gemini-Vision-v1.0.md](Docs-Prep-Repair/TDD-Bluecollar-Gemini-Vision-v1.0.md).

**Cara kerja:** extractor berjalan seperti biasa → *quality gate* menilai apakah ada indikasi masalah (OCR kosong/gagal, field inti kosong, confidence rendah, caption vs OCR bertentangan) → kalau perlu, Gemini dipanggil untuk membaca gambar asli → hasilnya divalidasi lokal (evidence + dukungan sumber wajib ada) → direkonsiliasi dengan hasil extractor.

Aturan penting:

- Gemini hanya mengisi field yang masih kosong atau provedibly salah. **Nilai tanpa evidence ditolak.**
- Field yang berbeda antara extractor dan Gemini ditandai **conflict** dan posting-nya diarahkan ke `review`, bukan ditimpa diam-diam.
- Kegagalan Gemini **tidak menghentikan** crawler — pipeline lama jalan terus.
- Konten gambar dan caption diperlakukan sebagai data tidak tepercaya (prompt injection).

**Mode operasi** (`GEMINI_MODE`):

| Mode | Perilaku |
|---|---|
| `disabled` | Gemini tidak dipanggil sama sekali (default aman) |
| `shadow` | Gemini dipanggil, hasilnya disimpan di audit JSONL, **data final tidak berubah** — dipakai untuk benchmark |
| `active` | Hasil Gemini dipakai sesuai aturan rekonsiliasi |

Aktifkan lewat `.env` (lihat `.env.example`):

```env
GEMINI_ENABLED=true
GEMINI_MODE=shadow
GEMINI_API_KEY=<api key Google AI Studio>
GEMINI_MODEL=<model multimodal yang lolos benchmark>
```

Kuota internal (`GEMINI_MAX_REQUESTS_PER_RUN`, `GEMINI_MAX_REQUESTS_PER_DAY`) harus disetel lebih rendah dari rate limit project Google AI Studio kamu.

**Artefak:**

| File | Isi |
|---|---|
| `data/audit/gemini-audit.jsonl` | jejak tiap request: alasan routing, hasil, conflict, latency, token, error |
| `data/gemini-registry.json` | cache hasil Gemini (kunci: hash gambar + versi prompt/schema/model) |
| `data/gemini-usage.json` | penghitung kuota harian |

Event lapisan AI juga masuk ke log terstruktur crawler (`logs/crawler-<tanggal>.log`, module `ai/gemini-service` dan `ai/gemini-client`): request terkirim, cache hit, quota guard, percobaan ulang, circuit breaker, sukses (termasuk token usage), dan kegagalan. Pesan error yang dicatat sudah disanitasi sehingga API key tidak ikut tertulis.

**Menjalankan mode shadow** (untuk mengukur peningkatan akurasi tanpa risiko):

```bash
npm run typecheck
npm run test:gemini   # uji quality gate, validasi respons, rekonsiliasi, cache, fallback
npm run crawl
```

Jangan masukkan mode `active` sebelum hasil shadow mode menunjukkan peningkatan akurasi pada dataset berlabel **tanpa** menaikkan tingkat nilai yang tidak punya bukti.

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
  ai/                   integrasi Gemini Vision (opsional)
    gemini-client.ts    pembungkus SDK Google Gen AI
    gemini-service.ts   orkestrasi request: cache, retry, quota guard, circuit breaker
    gemini-prompt.ts    template prompt
    gemini-schema.ts    response schema (structured output)
    gemini-response-validator.ts  validasi lokal: tipe, enum, evidence, dukungan sumber
    gemini-registry.ts  cache hasil AI per media/post
    audit-writer.ts     jejak proses AI (JSONL)
  extraction/
    quality-assessor.ts keputusan apakah Gemini perlu dipanggil
    field-reconciler.ts gabungan hasil extractor + Gemini
    apply-ai-result.ts  aturan mode shadow vs active terhadap data final
scripts/
  samples.ts           50 sampel berlabel untuk validasi extractor
  validate-extractor.ts  script validasi akurasi per field
  test-gemini-pipeline.ts  uji quality gate, validasi, rekonsiliasi, cache, fallback
db/schema.sql          tabel PostgreSQL: staging dan publikasi
data/sample/           contoh CSV (data fiktif)
data/output/           hasil crawling, tidak di-commit
data/dedupe-hashes.json  hash deduplikasi cross-run, tidak di-commit
docs/                  PRD, SLS, kamus data, aturan crawling (file master mentor)
Catatan-Kerja/        catatan kerja terpisah: ringkasan harian, development log
                      lanjutan, runbook pemulihan, usulan keputusan, kamus jejak AI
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
npm run test:gemini      # uji pipeline Gemini Vision (tanpa panggilan API)
node clean-csv.js <file-input.csv> [file-output.csv] #untuk merubah file csv asli ke bentuk yang sudah di rubah menjadi data jadi
cd ocr-service
.venv\Scripts\python.exe -m uvicorn main:app --port 8001 # untuk menyalakan ocr service

npm run ocr:start     # service OCR (terminal baru, jangan ditutup; Ctrl+C untuk stop)
npm run ocr:health    # cek: {"status":"ok","model_loaded":true,...}
npm run preflight     # cek prasyarat
npm run test          # 54 test (48 gemini + 6 lock), tanpa API
npm run typecheck
npm run validate
```