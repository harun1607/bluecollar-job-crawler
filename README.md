# bluecollar-job-crawler

Project magang MyRobin Tech Intern: mengumpulkan lowongan kerja **blue-collar** (driver, kurir, staf gudang, security, cleaning service, operator produksi, dan sejenisnya) dari berbagai sumber, menyimpannya sebagai **CSV**, lalu menyiapkannya untuk diimpor ke **PostgreSQL**.

Data hasil crawling akan dipantau dan dikurasi lewat CMS di repo [`bluecollar-job-cms`](https://github.com/Myrobin-Tech-Intern/bluecollar-job-cms).

## Tahapan

| Tahap | Isi | Hasil |
|---|---|---|
| 1. Belajar | Vue.js / Nuxt, TypeScript / Node.js, MongoDB / PostgreSQL. Lihat [docs/learning-path.md](docs/learning-path.md). | Catatan belajar + latihan kecil, dibahas bersama mentor |
| 2. Riset sumber | Petakan sumber lowongan: akun Instagram, channel/grup Telegram publik, job portal. Catat apa yang boleh dan tidak boleh diambil. | Daftar sumber di `docs/sumber-data.md` |
| 3. Crawling ke CSV | Satu crawler per sumber di `src/sources/`, semua menghasilkan format yang sama. | File CSV di `data/output/` sesuai [kamus data](docs/data-dictionary.md) |
| 4. Import ke PostgreSQL | Impor CSV ke tabel di [db/schema.sql](db/schema.sql), dengan deduplikasi lewat `dedupe_hash`. | Data siap dipakai CMS |

Sebelum menulis crawler pertama, baca dulu [docs/aturan-crawling.md](docs/aturan-crawling.md).

## Menjalankan

Butuh Node.js 22 atau lebih baru.

```bash
npm install
npm run typecheck   # cek tipe TypeScript
npm run crawl       # jalankan semua crawler, hasil ke data/output/jobs-YYYYMMDD.csv
```

Selama belum ada crawler yang terdaftar di `src/index.ts`, `npm run crawl` hanya menghasilkan CSV berisi header. Contoh isi CSV ada di [data/sample/jobs-sample.csv](data/sample/jobs-sample.csv).

## Struktur

```
src/
  job-posting.ts   tipe JobPosting dan urutan kolom CSV (kontrak data)
  csv.ts           penulis CSV
  index.ts         menjalankan semua crawler, menulis satu CSV per hari
  sources/         satu file per sumber (instagram.ts, telegram.ts, ...)
db/schema.sql      tabel PostgreSQL: job_postings dan crawl_runs (ERD: lihat bagian Desain data)
data/sample/       contoh CSV (data fiktif)
data/output/       hasil crawling, tidak di-commit
docs/              learning path, kamus data, aturan crawling
```

## Cara kerja tim

- Satu tugas = satu branch = satu pull request ke `main`. Nama branch: `feat/telegram-crawler`, `fix/salary-parser`, dan seterusnya.
- Minta review mentor sebelum merge.
- **Jangan commit** hasil crawling, file `.env`, token, atau cookie. Folder `data/output/` sudah di-ignore.
- Kalau format kolom berubah, ubah `src/job-posting.ts`, `docs/data-dictionary.md`, dan `db/schema.sql` di PR yang sama.

## Desain data

- ERD: [ERD Loker Blue Collar (FigJam)](https://www.figma.com/board/vc7BE8dqbrIgU2LdhXUpcR/ERD-Loker-Blue-Collar). ERD ini bentuk akhir data yang sudah dikurasi; tabel di `schema.sql` adalah staging hasil crawling mentah. Penjelasannya ada di [onboarding: Desain data dan ERD](https://github.com/Myrobin-Tech-Intern/onboarding/blob/main/docs/05-desain-data.md).
- Skema yang dipakai kode: [db/schema.sql](db/schema.sql). Kalau ERD dan `schema.sql` berbeda, samakan lewat pull request dan diskusikan dulu dengan mentor.
