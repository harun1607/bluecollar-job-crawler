# Kamus data

Satu baris = satu lowongan. Kolom di bawah sama dengan kolom tabel staging `raw_job_postings` di [db/schema.sql](../db/schema.sql). Crawler menyimpannya langsung ke tabel itu. Ekspor CSV bersifat opsional dan memakai kolom yang sama, dengan urutan mengikuti `CSV_COLUMNS` di [src/job-posting.ts](../src/job-posting.ts).

Data di database ada dua lapis, ditambah tabel akun CMS:

| Lapis | Tabel | Diisi oleh |
|---|---|---|
| Staging | `crawl_runs`, `raw_job_postings` | Crawler |
| Publikasi (ERD) | `companies`, `job_categories`, `locations`, `benefits`, `job_posts`, `job_post_requirements`, `job_post_benefits`, `job_post_apply_channels` | Kurator di CMS |
| Akun CMS | `cms_users` | Admin, lewat skrip pembuatan akun |

Cara memindahkan data dari staging ke publikasi ada di bagian [Dari staging ke publikasi](#dari-staging-ke-publikasi).

Kalau diekspor ke CSV: UTF-8, pemisah koma, baris pertama header, nilai kosong dibiarkan kosong.

| Kolom | Wajib | Contoh | Keterangan |
|---|---|---|---|
| `source` | ya | `telegram` | Salah satu: `instagram`, `telegram`, `jobstreet`, `glints`, `kalibrr`, `loker_id`, `lainnya` |
| `source_url` | ya | `https://t.me/lokerjakarta/1234` | Link ke postingan asli |
| `source_post_id` | tidak | `1234` | ID postingan di sumbernya, kalau ada |
| `dedupe_hash` | ya | `3f5a...` (64 karakter) | SHA-256 dari `source`, `title`, `company_name`, `location_city` yang sudah dinormalisasi (huruf kecil, spasi dirapikan). Dipakai untuk menolak data ganda. |
| `title` | tidak (staging) | `Driver Pengiriman` | Posisi yang dicari. Di staging boleh kosong supaya posting yang belum lengkap tetap masuk antrean kurasi. Di `job_posts` tetap wajib. |
| `company_name` | tidak | `PT Contoh Logistik` | Kosongkan kalau tidak disebut |
| `category` | tidak (staging) | `driver` | Lihat daftar kategori di bawah. Di staging boleh kosong; di `job_posts` tetap wajib. |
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

Kolom tambahan di tabel staging yang tidak ikut ke CSV lowongan:

| Kolom | Wajib | Keterangan |
|---|---|---|
| `id` | ya | Primary key |
| `crawl_run_id` | tidak | Menunjuk `crawl_runs.id` untuk run yang menghasilkan baris ini. Diisi crawler. |
| `review_status` | ya | Status antrean kurasi: `pending` (menunggu kurator, diisi crawler), `valid` (sudah jadi `job_posts`), `duplicate`, `invalid`, `expired` (diisi CMS). |
| `review_reasons` | tidak | Array teks alasan kenapa posting masuk antrean (misalnya "Judul tidak ditemukan"). Diisi crawler, dibaca kurator. |
| `reviewed_at` | tidak | Waktu posting dikurasi. Diisi CMS. |
| `job_post_id` | tidak | `job_posts.id` hasil kurasi. Diisi CMS. |
| `created_at`, `updated_at` | ya | Default `now()` |

CSV antrean kurasi (`jobs-YYYYMMDD-review.csv`) memakai kolom CSV lowongan ditambah `review_status` dan `review_reasons` (alasan digabung dengan `; `).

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

## Dari staging ke publikasi

Kurator memeriksa postingan di `raw_job_postings` lewat CMS. Kalau postingannya layak, kurator membuat satu `job_posts` beserta tabel pendukungnya dalam **satu transaksi**, lalu menandai postingan staging-nya.

| Staging (`raw_job_postings`) | Publikasi | Cara mengisi |
|---|---|---|
| `company_name` | `companies` → `job_posts.company_id` | Cari perusahaan lewat `slug`. Kalau belum ada, buat baru. |
| `category` | `job_categories` → `job_posts.category_id` | Nilai `category` sama dengan `job_categories.slug` (sudah diisi oleh `schema.sql`). |
| `location_city`, `location_province` | `locations` → `job_posts.location_id` | Cari lokasi yang sama. Kalau belum ada, buat baru. Gabungan `province`, `city`, `area` harus unik. `area` diisi dari teks postingan kalau disebut. |
| `title` | `job_posts.title`, `job_posts.slug` | `slug` dibuat dari judul dan kota, misalnya `driver-pengiriman-jakarta-timur`. Harus unik. |
| `raw_text` | `job_posts.description` | Ditulis ulang oleh kurator sebagai uraian tugas, bukan disalin mentah. |
| `employment_type` | `job_posts.employment_type` | `full_time` → `tetap`, `contract` → `kontrak`, `daily` → `harian`, `freelance` → `mitra`. Untuk `part_time` tidak ada padanannya, jadi kurator memilih sendiri; `magang` juga dipilih kurator. |
| `salary_min`, `salary_max`, `salary_period` | `job_posts.salary_type`, `salary_min`, `salary_max`, `salary_note` | `salary_min` tidak boleh lebih besar dari `salary_max` (begitu juga `min_age` dan `max_age`). `rentang` kalau min ≠ max, `tetap` kalau sama, `umk` / `nego` / `pokok_plus_insentif` kalau teksnya menyebut begitu. Gaji per hari atau per jam ditulis di `salary_note`. |
| `requirements` | `job_post_requirements` | Satu baris per syarat. Pilih `type` (`umum`, `fisik`, `sim`, `sertifikat`, `aset`, `dokumen`, `keahlian`) dan tandai `is_mandatory = false` untuk syarat "diutamakan". |
| `apply_contact` | `job_post_apply_channels` | Satu baris per cara melamar (`whatsapp`, `form`, `email`, `walk_in`, `aplikasi`). Data pribadi: jangan ditulis ke log. |
| (dari `raw_text`) | `gender`, `min_age`, `max_age`, `min_education`, `min_height_cm`, `quota`, `contract_months`, `shift_work`, `fresh_graduate_welcome`, `is_free_of_charge`, `job_post_benefits` | Diisi kurator kalau disebut di postingan. |

Setelah `job_posts` dibuat:
- Isi `raw_job_postings.job_post_id` dengan id lowongan baru, ubah `review_status` menjadi `valid`, dan isi `reviewed_at`.
- Postingan yang sama dari sumber lain: `review_status = 'duplicate'`, dan `job_post_id` menunjuk ke lowongan yang sama.
- `job_posts.status` dimulai dari `draft`. Isi `published_at` saat statusnya diubah menjadi `published`.

## Akun CMS (`cms_users`)

Akun tim yang boleh login ke `bluecollar-job-cms`. Tidak ada halaman daftar: akun dibuat oleh admin. Email dan nama adalah data pribadi, jadi jangan ditulis ke log. `password_hash` tidak boleh dikirim ke browser atau ikut di respons API.

| Kolom | Wajib | Keterangan |
|---|---|---|
| `id` | ya | Primary key |
| `email` | ya | Unik. Disimpan huruf kecil tanpa spasi di ujung; database menolak nilai lain, jadi normalkan dulu sebelum `INSERT` dan saat login. |
| `full_name` | ya | Tidak boleh kosong |
| `password_hash` | ya | Hash scrypt (bawaan `hashPassword` dari nuxt-auth-utils), argon2id, atau bcrypt, diawali `$scrypt$`, `$argon2id$`, atau `$2b$`. Database menolak nilai yang bukan hash, jadi password asli tidak mungkin tersimpan. |
| `role` | ya | `admin` atau `kurator`, default `kurator` |
| `is_active` | ya | `false` berarti tidak bisa login, dan session yang masih ada ditolak pada request berikutnya. Akun tidak dihapus supaya jejak siapa mengerjakan apa tetap ada. |
| `password_changed_at` | ya | Session yang dibuat sebelum waktu ini ditolak. Isi `now()` setiap password diganti. |
| `failed_login_count` | ya | Naik setiap password salah, kembali 0 setelah login berhasil |
| `locked_until` | tidak | Akun tidak bisa login sampai waktu ini, misalnya 15 menit setelah 5 kali password salah |
| `last_login_at` | tidak | Waktu login terakhir yang berhasil |
| `created_at`, `updated_at` | ya | Default `now()` |
