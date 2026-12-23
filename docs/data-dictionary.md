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

## Jejak proses AI (audit Gemini Vision)

Lapisan Gemini Vision menulis jejak prosesnya sendiri. Data ini **bukan** bagian kontrak lowongan: tidak masuk CSV, tidak masuk `raw_job_postings`, dan tidak ikut ke `job_posts`. Yang masuk ke lowongan hanyalah nilai field yang lolos validasi (punya evidence dan didukung sumber).

Semua file di bawah berada di folder `data/` dan tidak disimpan di Git.

| File | Isi | Digunakan untuk |
|---|---|---|
| `data/audit/gemini-audit.jsonl` | satu baris JSON per kejadian AI | Menelusuri alasan routing, konflik, dan biaya token |
| `data/gemini-registry.json` | cache hasil Gemini per media | Menghindari request ulang untuk gambar yang sama |
| `data/gemini-usage.json` | penghitung kuota harian | Menjaga kuota tetap di bawah rate limit project |
| `logs/crawler-<tanggal>.log` | log terstruktur crawler (JSON per baris) | Monitoring dan penanganan insiden |

### Isi baris audit (`data/audit/gemini-audit.jsonl`)

| Kolom | Wajib | Contoh | Keterangan |
|---|---|---|---|
| `event` | ya | `gemini_extraction_completed` | Jenis kejadian: `gemini_skipped`, `gemini_extraction_completed`, `gemini_failed` |
| `timestamp` | ya | `2026-12-23T02:10:11.500Z` | Waktu kejadian, ISO 8601 |
| `channel` | tidak | `lokerjakarta` | Username channel asal media |
| `messageId` | tidak | `30878` | ID pesan Telegram asal |
| `groupedId` | tidak | `a1b2c3` | ID grup album, kalau media berasal dari album |
| `mediaHash` | tidak | `9f2c...` (64 karakter) | SHA-256 media, boleh dipakai sebagai kunci joins dengan registry |
| `model` | ya | `gemini-3.5-flash-lite` | Model yang dipakai |
| `mode` | ya | `shadow` | Mode yang aktif saat itu: `shadow` atau `active` |
| `status` | ya | `success` | `success`, `skipped`, atau `failed` |
| `reason` | tidak | `ai_skipped_quota_guard` | Alasan skip (kuota habis, circuit breaker terbuka, gambar tidak terbaca) |
| `latencyMs` | tidak | `2410` | Lama permintaan AI |
| `cacheHit` | tidak | `false` | `true` bila hasil diambil dari cache tanpa memanggil API |
| `routingReasons` | tidak | `["ocr_kosong"]` | Alasan quality gate memutuskan AI perlu dipanggil |
| `fieldsRecovered` | tidak | `["companyName"]` | Field yang nilainya diisi atau dikoreksi AI |
| `conflicts` | tidak | `["locationCity"]` | Field yang berbeda antara extractor dan AI — menjadi `review` di mode `active` |
| `invalidFields` | tidak | `["salaryMin"]` | Field yang ditolak karena tidak punya bukti atau tidak didukung sumber |
| `violations` | tidak | `["Field di luar schema diabaikan: namaPemilik."]` | Catatan pelanggaran kontrak respons |
| `inputTokens`, `outputTokens` | tidak | `1200`, `340` | Pemakaian token dari provider (kalau tersedia) |
| `errorCode` | tidak | `rate_limit` | Kategori error: `authentication`, `rate_limit`, `provider_unavailable`, `network`, `invalid_response`, dan sejenisnya |
| `errorMessage` | tidak | `429 too many requests` | Pesan error yang sudah disanitasi (tanpa API key) |

Jejak di `logs/crawler-<tanggal>.log` memakai bentuk yang sama, ditambah field `module` (`ai/gemini-service`, `ai/gemini-client`), `level`, dan `executionId`. Jangan menulis credential, nomor telepon, atau alamat email applicant ke kedua jenis jejak tersebut.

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
