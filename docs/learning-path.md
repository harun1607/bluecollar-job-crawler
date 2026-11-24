# Learning path

Arahan mentor: pelajari teknologi yang dipakai di project ini sebelum mulai crawling. Pilih satu dari tiap pasangan sesuai arahan mentor; yang dicetak tebal adalah pilihan default project ini.

| Area | Pilihan | Dipakai di |
|---|---|---|
| Frontend | React.js atau **Next.js** | CMS monitoring (`bluecollar-job-cms`) |
| Bahasa & runtime | **TypeScript** di atas **Node.js** | Crawler dan CMS |
| Database | MongoDB atau **PostgreSQL** | Tujuan akhir data adalah PostgreSQL |

## Urutan yang disarankan

1. **TypeScript dan Node.js**
   - Tipe dasar, `interface`/`type`, union, generics sederhana.
   - `async`/`await`, `fetch`, membaca dan menulis file (`node:fs/promises`).
   - Latihan: script yang mengambil satu halaman web publik lalu menyimpan judulnya ke file.
   - Referensi: https://www.typescriptlang.org/docs/handbook/intro.html, https://nodejs.org/en/learn

2. **PostgreSQL**
   - `CREATE TABLE`, tipe data, primary key, `UNIQUE`, index.
   - `INSERT ... ON CONFLICT DO NOTHING` (dipakai untuk deduplikasi).
   - `GROUP BY` dan agregasi (dipakai untuk dashboard CMS).
   - Latihan: jalankan [db/schema.sql](../db/schema.sql) di database lokal lalu impor [data/sample/jobs-sample.csv](../data/sample/jobs-sample.csv):
     ```bash
     psql "$DATABASE_URL" -f db/schema.sql
     psql "$DATABASE_URL" -c "\copy job_postings (source,source_url,source_post_id,dedupe_hash,title,company_name,category,employment_type,location_city,location_province,salary_min,salary_max,salary_period,requirements,apply_contact,raw_text,posted_at,crawled_at) FROM 'data/sample/jobs-sample.csv' WITH (FORMAT csv, HEADER true)"
     ```
   - Referensi: https://www.postgresql.org/docs/current/tutorial.html

3. **MongoDB (pengenalan)**
   - Bedanya dokumen dengan tabel, kapan memilih yang mana.
   - Backend MyRobin memakai MongoDB, jadi cukup paham konsepnya.
   - Referensi: https://www.mongodb.com/docs/manual/introduction/

4. **React.js lalu Next.js**
   - Komponen, props, state, menampilkan list dan form.
   - Next.js App Router: routing, server component, route handler, mengambil data dari PostgreSQL.
   - Latihan: halaman yang menampilkan isi CSV contoh sebagai tabel.
   - Referensi: https://react.dev/learn, https://nextjs.org/learn

5. **Crawling**
   - Bedanya API resmi, halaman HTML statis, dan halaman yang dirender JavaScript.
   - Parsing HTML (misalnya `cheerio`), dan bila perlu browser otomatis (misalnya Playwright).
   - Baca [aturan-crawling.md](aturan-crawling.md) sebelum mulai.

## Output tiap tahap

Tulis ringkasan singkat yang sudah dipelajari dan kendalanya di pull request atau catatan mingguan, lalu bahas bersama mentor.
