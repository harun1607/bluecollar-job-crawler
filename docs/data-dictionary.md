# Kamus data

Satu baris CSV = satu lowongan. Urutan kolom mengikuti `CSV_COLUMNS` di [src/job-posting.ts](../src/job-posting.ts), dan nama kolomnya sama dengan kolom tabel `job_postings` di [db/schema.sql](../db/schema.sql).

Format CSV: UTF-8, pemisah koma, baris pertama header, nilai kosong dibiarkan kosong.

| Kolom | Wajib | Contoh | Keterangan |
|---|---|---|---|
| `source` | ya | `telegram` | Salah satu: `instagram`, `telegram`, `jobstreet`, `glints`, `kalibrr`, `loker_id`, `lainnya` |
| `source_url` | ya | `https://t.me/lokerjakarta/1234` | Link ke postingan asli |
| `source_post_id` | tidak | `1234` | ID postingan di sumbernya, kalau ada |
| `dedupe_hash` | ya | `3f5a...` (64 karakter) | SHA-256 dari `source`, `title`, `company_name`, `location_city` yang sudah dinormalisasi (huruf kecil, spasi dirapikan). Dipakai untuk menolak data ganda. |
| `title` | ya | `Driver Pengiriman` | Posisi yang dicari |
| `company_name` | tidak | `PT Contoh Logistik` | Kosongkan kalau tidak disebut |
| `category` | ya | `driver` | Lihat daftar kategori di bawah |
| `employment_type` | tidak | `full_time` | `full_time`, `part_time`, `contract`, `daily`, `freelance` |
| `location_city` | tidak | `Jakarta Timur` | Nama kota/kabupaten |
| `location_province` | tidak | `DKI Jakarta` | Nama provinsi |
| `salary_min` | tidak | `4500000` | Angka saja, tanpa titik atau "Rp" |
| `salary_max` | tidak | `5000000` | Sama dengan `salary_min` kalau gajinya satu angka |
| `salary_period` | tidak | `month` | `month`, `day`, `hour` |
| `requirements` | tidak | `SIM C; usia 20-35` | Ringkasan syarat, dipisah titik koma |
| `apply_contact` | tidak | `https://contoh.co.id/karir` | Hanya kontak yang dicantumkan untuk melamar. Lihat [aturan-crawling.md](aturan-crawling.md). |
| `raw_text` | ya | teks asli postingan | Disimpan apa adanya untuk dicek ulang di CMS |
| `posted_at` | tidak | `2026-11-20T08:00:00+07:00` | Waktu posting, ISO 8601 |
| `crawled_at` | ya | `2026-11-24T10:15:00+07:00` | Waktu data diambil, ISO 8601 |

## Kategori blue-collar

| Nilai | Contoh posisi |
|---|---|
| `driver` | Driver mobil, driver truk, sopir pribadi |
| `kurir` | Kurir motor, kurir paket, delivery |
| `gudang` | Staf gudang, helper, picker/packer, admin gudang |
| `security` | Satpam, security |
| `kebersihan` | Cleaning service, office boy/girl |
| `produksi` | Operator produksi, operator mesin, QC lapangan |
| `retail` | SPG/SPB, kasir, pramuniaga |
| `fnb` | Cook helper, barista, waiter, crew outlet |
| `konstruksi` | Tukang, mandor, helper proyek |
| `teknisi` | Teknisi AC, teknisi listrik, mekanik |
| `lainnya` | Belum masuk kategori di atas (catat supaya kategorinya bisa ditambah) |
