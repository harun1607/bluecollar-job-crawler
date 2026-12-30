# Bluecollar Job Platform

## Master Work Checklist dan Urutan Implementasi

> Dokumen ini menjadi acuan utama pengerjaan tugas ClickUp dari mentor.
> Kerjakan berdasarkan urutan dan dependensi. Jangan melompati prasyarat
> hanya karena task berikutnya terlihat lebih menarik.

-   **Proyek:** Bluecollar Job Crawler + Bluecollar CMS
-   **Sumber acuan:** Salinan tugas ClickUp dari mentor
-   **Repository crawler:**
    https://github.com/harun1607/bluecollar-job-crawler
-   **Repository CMS:** gunakan repository CMS yang sudah ditentukan
    mentor
-   **Status dokumen:** Checklist kerja
-   **Aturan status:** `TODO` = belum dikerjakan, `IN PROGRESS` = sedang
    dikerjakan, `BLOCKED` = menunggu prasyarat/mentor, `DONE` = selesai
    dan sudah diuji.

------------------------------------------------------------------------

## 1. Tujuan dan batas tanggung jawab

Platform dibagi menjadi dua aplikasi yang bekerja bersama:

  -----------------------------------------------------------------------
  Komponen                            Tanggung jawab
  ----------------------------------- -----------------------------------
  **Crawler repository**              Mengambil lowongan dari sumber yang
                                      diizinkan, menormalisasi dan
                                      memvalidasi data, menyimpan data
                                      mentah ke PostgreSQL staging, serta
                                      menjalankan antrean crawl melalui
                                      worker.

  **CMS repository**                  Autentikasi admin/kurator,
                                      menampilkan dan mengelola data
                                      staging, menampilkan riwayat crawl,
                                      meminta crawl melalui database, dan
                                      mengekspor lowongan terbit.

  **PostgreSQL**                      Menjadi penghubung kedua aplikasi.
                                      `crawl_runs` menyimpan
                                      riwayat/antrean proses.
                                      `raw_job_postings` menyimpan hasil
                                      crawl mentah. `job_posts` dan tabel
                                      publikasi menyimpan lowongan yang
                                      sudah dikurasi.
  -----------------------------------------------------------------------

**Aturan arsitektur penting:** 1. CMS tidak menjalankan command shell,
`npm run crawl`, `child_process`, atau proses crawler secara langsung.
2. CMS hanya membuat permintaan pada `crawl_runs` dengan status
`queued`. 3. Worker di repository crawler mengambil antrean dan
menjalankan crawl. 4. Crawler hanya menulis ke lapisan staging
(`raw_job_postings`). 5. Kurator memeriksa data dan memindahkannya ke
lapisan publikasi (`job_posts` dan tabel terkait). 6. Jangan membuat
ulang tabel yang sudah tersedia di `db/schema.sql` tanpa koordinasi
dengan mentor.

## 2. Urutan besar pengerjaan

``` text
0. Persiapan repository dan validasi hasil clone
        |
        v
1. Crawler Telegram
        |
        v
2. Riset dan pemetaan sumber lowongan
        |
        v
3. Integrasi penyimpanan PostgreSQL
        |
        v
4. Worker crawler
        |
        +-------------------------------+
        |                               |
        v                               v
5. CMS: Login dan export CSV      7. CMS: Inbox staging
        |                               |
        +---------------+---------------+
                        |
                        v
6. CMS: Tombol crawl dan status run
                        |
                        v
8. Integrasi end-to-end, pengujian,
   dokumentasi, PR, dan review mentor
```

Catatan dependensi: - Task 4 hanya dimulai setelah task 3 selesai dan
perubahan schema antrean (`queued`, `requested_at`, `requested_by`)
sudah diterapkan mentor. - Task 6 hanya dimulai setelah schema antrean
tersedia, task 4 selesai, task 5 selesai, dan halaman `/runs` dasar dari
task ringkasan/riwayat crawl CMS tersedia. - Task 7 membutuhkan tabel
staging yang sudah tersedia dan terisi. Pengerjaan UI/API dapat
disiapkan, tetapi pengujian integrasi menunggu task 3. - Task 5, 7, dan
sebagian fondasi CMS dapat dikerjakan paralel setelah kontrak database
dipastikan. Jangan menganggap dependensi paralel sebagai izin untuk
mengubah schema sendiri.

------------------------------------------------------------------------

# BAGIAN A. PERSIAPAN

## 0. Validasi repository setelah clone/sinkronisasi

**Tujuan:** memastikan branch kerja benar-benar memuat pembaruan mentor
dan tidak ada perubahan lokal yang hilang atau tercampur.

Repository crawler: - \[ \] Pastikan remote `origin` mengarah ke
repository pribadi. - \[ \] Pastikan remote `upstream` mengarah ke
repository mentor. - \[ \] Pastikan branch aktif sesuai rencana kerja. -
\[ \] Periksa `git status`. - \[ \] Periksa commit lokal dibanding
`upstream/main`. - \[ \] Pastikan file schema, data dictionary, aturan
crawling, dan README terbaru tersedia. - \[ \] Pastikan `.env`, session
Telegram, credential, file VPN, hasil crawl, dan data pribadi tidak ikut
ter-commit. - \[ \] Jalankan `npm install` bila dependency berubah. - \[
\] Jalankan `npm run typecheck`. - \[ \] Catat error yang sudah ada
sebelum mulai mengubah kode.

**Validasi selesai:** - \[ \] Tidak ada konflik merge yang tertinggal. -
\[ \] Perubahan lokal penting sudah diamankan. - \[ \] Baseline error
dan hasil typecheck terdokumentasi.

**Catatan:** jangan melakukan `git reset --hard`, force push, atau
menghapus file yang belum dipahami hanya untuk membuat working tree
bersih.

------------------------------------------------------------------------

# BAGIAN B. REPOSITORY CRAWLER

## 1. \[Crawler\] Telegram channel publik

**Tujuan:** mengambil postingan dari channel Telegram publik dan
menghasilkan objek `JobPosting` sesuai `docs/data-dictionary.md`.

**File utama:** - `src/sources/telegram.ts` - `src/index.ts` -
`src/job-posting.ts` - `docs/data-dictionary.md` - `.env.example`

### Checklist implementasi dan verifikasi

-   [ ] Periksa collector Telegram yang sudah ada.
-   [ ] Pastikan sumber yang dipakai adalah channel publik yang
    diizinkan.
-   [ ] Pastikan integrasi menggunakan Telegram API/MTProto sesuai
    aturan mentor.
-   [ ] Pastikan output mengikuti kontrak `JobPosting`.
-   [ ] Pastikan collector didaftarkan di `src/index.ts`.
-   [ ] Pastikan API ID, API hash, session, dan credential dibaca dari
    `.env`.
-   [ ] Pastikan `.env` dan session tidak masuk Git.
-   [ ] Pastikan log tidak mencetak credential atau data pribadi.
-   [ ] Uji channel dengan data terbatas.
-   [ ] Uji pesan teks, pesan gambar, pesan tanpa informasi lowongan,
    dan pesan duplikat.
-   [ ] Jalankan `npm run typecheck`.
-   [ ] Dokumentasikan cara menjalankan crawler.

**Kriteria selesai:** - \[ \] Telegram collector terdaftar dan bisa
dijalankan. - \[ \] Hasilnya sesuai struktur `JobPosting`. - \[ \]
Credential aman. - \[ \] Pengujian dasar berhasil.

**Status awal berdasarkan pemeriksaan repository sebelumnya:**
implementasi collector dan integrasi dasarnya sudah tersedia. Perlakukan
task ini sebagai **verifikasi dan perbaikan**, bukan otomatis mengulang
dari nol.

## 2. \[Riset\] Pemetaan sumber lowongan blue-collar

**Tujuan:** menentukan sumber lowongan yang layak digunakan, metode
pengambilannya, dan batas izin penggunaannya.

**File hasil:** `docs/sumber-data.md`

**Wajib dibaca sebelum riset:** `docs/aturan-crawling.md`.

### Checklist riset

-   [ ] Inventarisasi akun Instagram yang relevan.
-   [ ] Inventarisasi channel/grup Telegram publik yang relevan.
-   [ ] Inventarisasi job portal yang relevan.
-   [ ] Catat nama sumber.
-   [ ] Catat jenis sumber.
-   [ ] Catat URL sumber.
-   [ ] Catat metode pengambilan: API resmi, HTML, atau
    manual/semi-manual.
-   [ ] Periksa `robots.txt` dan Terms of Service untuk job portal.
-   [ ] Catat apakah crawling diperbolehkan.
-   [ ] Catat alasan keputusan boleh/tidak boleh di-crawl.
-   [ ] Catat perkiraan jumlah lowongan per minggu.
-   [ ] Catat PIC atau penanggung jawab.
-   [ ] Tandai sumber yang hanya boleh diproses manual.
-   [ ] Minta konfirmasi mentor jika izin sumber tidak jelas.

### Aturan kepatuhan

-   Utamakan API resmi atau data yang memang dibuka untuk publik.
-   Instagram tetap manual/semi-manual sesuai arahan mentor. Jangan
    membuat crawler login otomatis atau melewati proteksi.
-   Jangan melewati login, CAPTCHA, paywall, atau anti-bot.
-   Terapkan jeda request dan batas jumlah request.
-   Ambil hanya kontak yang memang dicantumkan untuk melamar.
-   Jangan mengambil profil, foto, follower, pelamar, atau komentar
    pengguna.
-   Hasil crawling tidak boleh di-commit ke Git.

**Kriteria selesai:** - \[ \] Tabel `docs/sumber-data.md` terisi dan
dapat dipertanggungjawabkan. - \[ \] Setiap sumber memiliki keputusan
izin dan alasannya. - \[ \] Daftar sumber yang boleh dijalankan worker
jelas. - \[ \] Sumber Instagram ditandai manual/semi-manual.

**Status awal berdasarkan pemeriksaan repository sebelumnya:** file
tersedia, tetapi tabelnya masih kosong. Task ini belum selesai.

## 3. \[Crawler\] Simpan hasil crawl langsung ke PostgreSQL `raw_job_postings`

**Tujuan:** mengganti penyimpanan utama dari CSV menjadi PostgreSQL
staging. CSV menjadi fitur opsional.

**Prasyarat:** - \[ \] Task 1 sudah diverifikasi. - \[ \] Schema
`db/schema.sql` sudah ditinjau. - \[ \] Database lokal tersedia untuk
pengujian. - \[ \] Akses VPN dan credential VPS hanya digunakan setelah
diberikan mentor. Jangan menaruh rahasia di dokumen, chat, log, atau
Git.

**File utama:** - `src/db.ts` - `src/index.ts` - `src/job-posting.ts` -
`db/schema.sql` - `.env.example` - `README.md`

### 3.1 Koneksi database

-   [ ] Gunakan package `pg`.
-   [ ] Baca koneksi dari `DATABASE_URL` di `.env`.
-   [ ] Pastikan aplikasi gagal dengan pesan aman jika konfigurasi
    database tidak tersedia saat mode database diwajibkan.
-   [ ] Gunakan connection pool dengan lifecycle yang jelas.
-   [ ] Tutup koneksi database saat proses selesai atau menerima sinyal
    shutdown.
-   [ ] Jangan mencetak `DATABASE_URL` ke log.
-   [ ] Jangan memasukkan password/VPN ke file dokumentasi yang
    di-commit.

### 3.2 Penyimpanan crawl run

-   [ ] Buat satu baris `crawl_runs` untuk setiap sumber dalam satu
    eksekusi crawl.
-   [ ] Saat mulai, status `running`.
-   [ ] Saat berhasil, status `success`.
-   [ ] Saat gagal, status `failed`.
-   [ ] Isi `started_at`/`finished_at` sesuai lifecycle schema.
-   [ ] Isi `items_found`.
-   [ ] Isi `items_new`.
-   [ ] Isi `items_duplicate`.
-   [ ] Isi `error_message` bila terjadi kegagalan.
-   [ ] Simpan `crawl_run_id` pada setiap baris `raw_job_postings` yang
    terkait.
-   [ ] Pastikan kegagalan satu sumber tidak membuat status run salah
    atau menggantung.

### 3.3 Insert staging

-   [ ] Simpan ke `raw_job_postings`.
-   [ ] Gunakan `ON CONFLICT (dedupe_hash) DO NOTHING`.
-   [ ] Semua query menggunakan parameter PostgreSQL (`$1`, `$2`, dan
    seterusnya).
-   [ ] Pastikan nilai `dedupe_hash` konsisten dengan aturan
    normalisasi.
-   [ ] Pastikan data mengikuti kolom pada `docs/data-dictionary.md`.
-   [ ] Hitung jumlah data baru dan duplikat dari hasil insert yang
    sebenarnya.
-   [ ] Jangan menganggap data diterima hanya karena proses ekstraksi
    berhasil.

### 3.4 CSV opsional

-   [ ] Jadikan penyimpanan PostgreSQL sebagai jalur utama.
-   [ ] CSV hanya dibuat ketika diminta, misalnya
    `npm run crawl -- --csv`.
-   [ ] Pastikan ekspor memakai kolom dan urutan yang sesuai data
    dictionary.
-   [ ] Pastikan kegagalan ekspor CSV tidak merusak transaksi
    penyimpanan database.

### 3.5 Privasi dan logging

-   [ ] Jangan menulis `apply_contact` ke log.
-   [ ] Jangan menulis `raw_text` ke log.
-   [ ] Log cukup memuat ID, sumber, status, dan jumlah item.
-   [ ] Jangan mencetak password, token, session, atau `DATABASE_URL`.

### 3.6 Pengujian lokal

-   [ ] Uji koneksi ke PostgreSQL lokal.
-   [ ] Uji insert satu data valid.
-   [ ] Uji duplikat `dedupe_hash`.
-   [ ] Uji data dengan kolom opsional kosong.
-   [ ] Uji kegagalan koneksi.
-   [ ] Uji status `crawl_runs` ketika sukses.
-   [ ] Uji status `crawl_runs` ketika gagal.
-   [ ] Pastikan `crawl_run_id` terisi benar.
-   [ ] Pastikan CSV tidak dibuat secara default jika spesifikasi final
    mengharuskan database sebagai output utama.
-   [ ] Jalankan `npm run typecheck`.

**Kriteria selesai:** - \[ \] Hasil crawler masuk ke
`raw_job_postings`. - \[ \] Setiap sumber memiliki catatan `crawl_runs`
yang benar. - \[ \] Deduplikasi berjalan. - \[ \] Query aman dengan
parameter. - \[ \] CSV opsional. - \[ \] Pengujian lokal lulus. - \[ \]
README menjelaskan konfigurasi dan cara menjalankan.

**Penting:** mentor menyatakan tabel di VPS dibuat oleh admin/mentor
dari `db/schema.sql`. Akun aplikasi `app_user` tidak memiliki hak
membuat tabel. Jangan mencoba menjalankan migrasi DDL di VPS memakai
akun aplikasi.

**Status awal berdasarkan pemeriksaan repository sebelumnya:**
`src/db.ts` dan schema sudah tersedia, tetapi `src/index.ts` masih
menggunakan writer CSV dan belum memanggil fungsi database
(`startCrawlRun`, `insertJobPosting`, `finishCrawlRun`). Integrasi ini
menjadi pekerjaan utama task 3.

## 4. \[Crawler\] Mode worker: menjalankan crawl dari antrean CMS

**Tujuan:** worker di repository crawler mengambil permintaan `queued`
dari tabel `crawl_runs`, lalu menjalankan crawler untuk sumber yang
diminta.

**Prasyarat wajib:** - \[ \] Task 3 selesai. - \[ \] Mentor sudah
menerapkan perubahan schema `crawl_runs` yang mencakup `queued`,
`requested_at`, dan `requested_by`. - \[ \] Kontrak sumber yang
diizinkan sudah jelas dari `docs/sumber-data.md`. - \[ \] Pengujian
database lokal tersedia.

**File utama:** - `src/worker.ts` (baru) - `src/db.ts` - `src/index.ts`
atau modul crawl yang dapat dipanggil ulang - `package.json` -
`.env.example` - `README.md`

### Checklist worker

-   [ ] Buat script `npm run worker`.
-   [ ] Worker berjalan terus-menerus.
-   [ ] Interval polling dapat diatur lewat `WORKER_POLL_SECONDS`
    (contoh 10 detik).
-   [ ] Worker mengambil satu antrean dengan aman menggunakan transaksi
    dan `FOR UPDATE SKIP LOCKED`.
-   [ ] Worker mengubah status run menjadi `running` dan mengisi
    `started_at`.
-   [ ] Worker menggunakan ID `crawl_runs` yang sama.
-   [ ] Fungsi crawl menerima `crawlRunId`.
-   [ ] Worker tidak membuat baris `crawl_runs` baru untuk pekerjaan
    yang sudah diantrekan.
-   [ ] Setelah selesai, isi `success` atau `failed`.
-   [ ] Isi `finished_at`, `items_found`, `items_new`,
    `items_duplicate`, dan `error_message`.
-   [ ] Hanya jalankan sumber yang masuk daftar izin.
-   [ ] Jika sumber Instagram masuk antrean, ubah menjadi `failed`
    dengan pesan yang jelas karena Instagram tetap manual/semi-manual.
-   [ ] Terapkan batas waktu per run (contoh 15 menit, dapat
    dikonfigurasi).
-   [ ] Saat worker start, deteksi run `running` yang melewati batas
    waktu dan tandai `failed` dengan pesan `worker berhenti`.
-   [ ] Tangani `SIGINT` dan `SIGTERM`.
-   [ ] Saat shutdown, selesaikan atau gagalkan run aktif secara
    konsisten.
-   [ ] Tutup koneksi database saat shutdown.
-   [ ] Jangan log `apply_contact`, `raw_text`, atau `DATABASE_URL`.
-   [ ] Tetap pertahankan `npm run crawl` untuk eksekusi manual dari
    terminal.

### Pengujian worker

-   [ ] Buat satu baris `queued` secara manual di PostgreSQL lokal.
-   [ ] Pastikan worker mengambil dan menjalankan run.
-   [ ] Pastikan hasil akhirnya `success` atau `failed` dengan angka
    yang benar.
-   [ ] Jalankan dua worker bersamaan dan pastikan satu run tidak
    diambil dua kali.
-   [ ] Uji sumber Instagram dan pastikan berakhir `failed`.
-   [ ] Simulasikan run macet, restart worker, dan pastikan run lama
    ditandai `failed`.
-   [ ] Uji Ctrl+C/SIGTERM.
-   [ ] Jalankan `npm run typecheck`.

**Kriteria selesai:** - \[ \] Antrean manual diproses sampai status
terminal. - \[ \] Tidak ada double-claim oleh dua worker. - \[ \]
Instagram ditolak dengan status gagal dan alasan jelas. - \[ \] Run
macet dipulihkan saat worker start. - \[ \] Shutdown aman. - \[ \]
README menjelaskan cara menjalankan worker.

------------------------------------------------------------------------

# BAGIAN C. REPOSITORY CMS

> Task CMS dikerjakan di repository CMS, bukan dengan menambahkan
> halaman Nuxt ke repository crawler. Gunakan dokumen spesifikasi desain
> CMS yang sudah dibuat sebagai acuan UI. Dokumen ini mengatur urutan
> kerja dan kriteria penerimaan dari salinan tugas mentor.

## 5. \[CMS\] Login dan export CSV

**Tujuan:** melindungi semua halaman karena data dapat berisi kontak
perekrut, serta menyediakan export CSV untuk lowongan terbit
(`job_posts`).

**Prasyarat:** - \[ \] Repository CMS sudah disiapkan. - \[ \] Akses ke
PostgreSQL lokal tersedia. - \[ \] Tabel `cms_users` dari schema bersama
tersedia. - \[ \] Kontrak database dan environment CMS sudah dipahami.

### 5.1 Session dan konfigurasi

-   [ ] Gunakan modul `nuxt-auth-utils`.
-   [ ] Simpan session dalam cookie terenkripsi.
-   [ ] Atur `NUXT_SESSION_PASSWORD` minimal 32 karakter di `.env`.
-   [ ] Jangan commit `.env`.
-   [ ] Jangan membuat halaman registrasi publik.

### 5.2 Login dan password

-   [ ] Gunakan `hashPassword` dan `verifyPassword` dari
    `nuxt-auth-utils`.
-   [ ] Hash yang disimpan harus sesuai aturan schema (`scrypt`,
    `argon2id`, atau bcrypt).
-   [ ] Jangan menyimpan password asli.
-   [ ] Buat endpoint login dan logout.
-   [ ] Email dinormalisasi ke huruf kecil.
-   [ ] Akun nonaktif tidak boleh login.
-   [ ] Akun terkunci tidak boleh login.
-   [ ] Pesan kegagalan untuk email tidak terdaftar, password salah,
    akun nonaktif, dan akun terkunci harus sama:
    `Email atau password salah`.

### 5.3 Pembuatan akun

-   [ ] Buat `scripts/create-user.ts`.
-   [ ] Password diminta secara interaktif.
-   [ ] Password tidak diterima melalui argumen command line.
-   [ ] Password tidak muncul di terminal history atau log.
-   [ ] Akun dibuat pada database lokal untuk pengujian.
-   [ ] Penggunaan akun VPS menunggu review mentor.

### 5.4 Proteksi route

-   [ ] Semua halaman memerlukan login.
-   [ ] Halaman tanpa session diarahkan ke `/login`.
-   [ ] Semua `/api/*` mengembalikan 401 tanpa session, kecuali endpoint
    login.
-   [ ] Pada setiap request, user dibaca ulang dari database.
-   [ ] Tolak user dengan `is_active = false`.
-   [ ] Tolak session yang dibuat sebelum `password_changed_at`.
-   [ ] Session hanya menyimpan `id`, `full_name`, dan `role`.
-   [ ] `password_hash` tidak pernah dikirim dalam respons API.

### 5.5 Batas percobaan login

-   [ ] Setiap password salah menaikkan `failed_login_count`.
-   [ ] Setelah 5 kali salah, isi `locked_until = now() + 15 menit`.
-   [ ] Login berhasil mengembalikan hitungan gagal ke 0.
-   [ ] Login berhasil mengisi `last_login_at`.
-   [ ] Ganti password mengakhiri session lama.

### 5.6 Logging dan privasi

-   [ ] Jangan log email, nama, password, hash, atau cookie.
-   [ ] Log hanya ID user dan hasil login.
-   [ ] Pastikan `password_hash` tidak muncul pada respons API atau log.

### 5.7 Export CSV

-   [ ] Buat halaman/endpoint `/export`.
-   [ ] Export hanya untuk user yang sudah login.
-   [ ] Data berasal dari `job_posts` (lowongan terbit), bukan
    `raw_job_postings`.
-   [ ] Terapkan filter sesuai kebutuhan CMS.
-   [ ] Catat ID user, waktu, dan filter yang digunakan di log server.
-   [ ] Beri peringatan bahwa CSV dapat berisi nomor WhatsApp dan kontak
    pribadi.

### Pengujian dan kriteria selesai

-   [ ] Login dan logout berhasil dengan akun `cms_users` di database
    lokal.
-   [ ] Tanpa login, halaman diarahkan ke `/login`.
-   [ ] Tanpa login, semua API terlindungi mengembalikan 401 (uji dengan
    curl).
-   [ ] Akun nonaktif dan terkunci tidak dapat login.
-   [ ] Lima kali password salah mengunci akun selama 15 menit.
-   [ ] Ganti password membatalkan session lama.
-   [ ] Script pembuatan akun tidak membocorkan password.
-   [ ] `/export` mengunduh CSV `job_posts` sesuai filter.
-   [ ] Tidak ada email, password, atau hash di log.
-   [ ] Buat PR, minta review mentor, dan sertakan video uji.

## 6. \[CMS\] Tombol jalankan crawl dan status run

**Tujuan:** user CMS meminta crawl per sumber dan memantau statusnya.
CMS hanya menulis permintaan ke `crawl_runs`; worker crawler yang
menjalankan proses.

**Prasyarat wajib:** - \[ \] Schema `crawl_runs` dengan status `queued`,
`requested_at`, dan `requested_by` sudah diterapkan mentor. - \[ \] Task
5 login dan export selesai. - \[ \] Task 4 worker crawler selesai. - \[
\] Halaman `/runs` dasar dari task ringkasan/riwayat crawl sudah
tersedia. - \[ \] Daftar sumber yang diizinkan sudah disepakati.

### 6.1 API permintaan crawl

-   [ ] Buat `POST /api/runs` di `server/api/`.
-   [ ] Request menerima body `{ source }`.
-   [ ] Tolak request tanpa login dengan HTTP 401.
-   [ ] Validasi `source` terhadap allowlist.
-   [ ] Izinkan hanya Telegram dan job portal yang memang boleh
    di-crawl.
-   [ ] Tolak Instagram dengan HTTP 400 karena tetap manual/semi-manual.
-   [ ] Insert menggunakan query berparameter:
    `INSERT INTO crawl_runs (source, status, requested_at, requested_by) VALUES ($1, 'queued', now(), $2)`.
-   [ ] Jika PostgreSQL mengembalikan kode `23505`, balas HTTP 409
    dengan pesan `Crawl untuk sumber ini masih berjalan`.
-   [ ] Error lain menggunakan pesan umum, jangan mengirim pesan SQL ke
    client.
-   [ ] Jangan log data user sensitif atau `DATABASE_URL`.

### 6.2 Halaman `/runs`

-   [ ] Tampilkan tombol `Jalankan crawl` untuk setiap sumber yang
    diizinkan.
-   [ ] Nonaktifkan tombol ketika sumber memiliki run `queued` atau
    `running`.
-   [ ] Minta konfirmasi sebelum membuat permintaan.
-   [ ] Tampilkan status `queued`, `running`, `success`, dan `failed`.
-   [ ] Tampilkan waktu diminta, mulai, dan selesai.
-   [ ] Tampilkan siapa yang meminta.
-   [ ] Tampilkan jumlah item.
-   [ ] Tampilkan pesan error yang aman jika gagal.
-   [ ] Perbarui status otomatis selama ada run aktif (contoh polling 5
    detik).
-   [ ] Hentikan polling ketika tidak ada run aktif.
-   [ ] Tampilkan pesan yang jelas ketika server membalas 409.

### Aturan implementasi

-   [ ] Nuxt tidak menjalankan `npm run crawl`.
-   [ ] Nuxt tidak menggunakan `child_process` untuk menjalankan
    crawler.
-   [ ] Semua query menggunakan parameter.
-   [ ] Jangan log data user sensitif atau `DATABASE_URL`.

**Kriteria selesai:** - \[ \] Klik tombol membuat satu baris `queued`. -
\[ \] Klik kedua saat run masih aktif ditolak dengan HTTP 409. - \[ \]
Tanpa login, API mengembalikan 401. - \[ \] Status berubah otomatis dari
`queued` ke `running`, lalu `success`/`failed` ketika worker berjalan. -
\[ \] Sertakan screenshot atau video singkat dengan data contoh di PR.

## 7. \[CMS\] Postingan mentah: daftar dan detail staging

**Tujuan:** menyediakan antarmuka bagi kurator untuk mencari dan
memeriksa data mentah hasil crawler sebelum dipublikasikan.

**Prasyarat:** - \[ \] Database CMS terhubung ke PostgreSQL yang
memiliki tabel `raw_job_postings`. - \[ \] Task 3 sudah menyimpan data
ke staging untuk pengujian integrasi. - \[ \] Data dictionary dan schema
sudah disepakati. - \[ \] Proteksi autentikasi dari task 5 diterapkan.

### 7.1 Halaman `/inbox`

-   [ ] Buat halaman daftar staging.
-   [ ] Ambil data dari `raw_job_postings`.
-   [ ] Sediakan pencarian judul.
-   [ ] Sediakan pencarian nama perusahaan.
-   [ ] Sediakan filter sumber.
-   [ ] Sediakan filter kategori.
-   [ ] Sediakan filter kota.
-   [ ] Sediakan filter status review.
-   [ ] Sediakan filter rentang tanggal.
-   [ ] Implementasikan pagination di server.
-   [ ] Gunakan `LIMIT` dan `OFFSET` melalui `server/api`.
-   [ ] Validasi dan batasi nilai page/limit.
-   [ ] Gunakan query berparameter, bukan menyusun SQL dari input
    mentah.
-   [ ] Tampilkan loading, empty state, dan error state.
-   [ ] Pastikan daftar tidak menampilkan data pribadi secara
    berlebihan.

### 7.2 Halaman `/inbox/[id]`

-   [ ] Buat halaman detail berdasarkan ID staging.
-   [ ] Tampilkan seluruh kolom yang relevan dari `raw_job_postings`.
-   [ ] Tampilkan `raw_text` asli untuk kebutuhan pemeriksaan kurator.
-   [ ] Tampilkan link ke postingan sumber.
-   [ ] Tangani ID tidak valid atau data tidak ditemukan.
-   [ ] Pastikan hanya user terautentikasi yang dapat mengakses detail.

### 7.3 Pengujian

-   [ ] Uji pencarian judul dan perusahaan.
-   [ ] Uji setiap filter secara terpisah.
-   [ ] Uji kombinasi beberapa filter.
-   [ ] Uji pagination dan batas halaman.
-   [ ] Uji detail ID valid dan tidak ditemukan.
-   [ ] Uji SQL injection melalui input pencarian/filter.
-   [ ] Pastikan semua query memakai parameter `$1`, `$2`, dan
    seterusnya.

**Kriteria selesai:** - \[ \] `/inbox` menampilkan data staging dengan
pencarian, filter, dan pagination server-side. - \[ \] `/inbox/[id]`
menampilkan detail lengkap, teks asli, dan link sumber. - \[ \] Endpoint
terlindungi autentikasi. - \[ \] Query menggunakan parameter.

------------------------------------------------------------------------

# BAGIAN D. INTEGRASI DAN PENYELESAIAN

## 8. Pengujian end-to-end dua repository

Lakukan setelah task crawler dan CMS yang menjadi dependensi selesai.

### Alur utama

-   [ ] Worker berjalan dan terhubung ke PostgreSQL lokal.
-   [ ] User login ke CMS.
-   [ ] User membuka halaman `/runs`.
-   [ ] User meminta crawl untuk sumber yang diizinkan.
-   [ ] CMS membuat satu baris `queued`.
-   [ ] Worker mengambil antrean tersebut.
-   [ ] Worker mengubah status menjadi `running`.
-   [ ] Crawler mengambil data dari sumber.
-   [ ] Crawler menyimpan hasil ke `raw_job_postings`.
-   [ ] Setiap data staging terhubung ke `crawl_run_id` yang benar.
-   [ ] Worker menyelesaikan run menjadi `success` atau `failed`.
-   [ ] CMS memperbarui status secara otomatis.
-   [ ] Kurator membuka `/inbox`.
-   [ ] Kurator mencari dan membuka detail postingan.
-   [ ] Export `/export` menghasilkan data dari `job_posts`, bukan
    staging.

### Pengujian kegagalan dan keamanan

-   [ ] Database tidak tersedia.
-   [ ] Sumber tidak diizinkan.
-   [ ] Telegram gagal diakses.
-   [ ] Data duplikat.
-   [ ] Worker berhenti ketika run aktif.
-   [ ] Dua worker berjalan bersamaan.
-   [ ] Session tidak valid atau kedaluwarsa.
-   [ ] User nonaktif.
-   [ ] Akun terkunci.
-   [ ] Request API tanpa login.
-   [ ] Input pencarian/filter berbahaya.
-   [ ] Log tidak mengandung password, token, cookie, `DATABASE_URL`,
    `raw_text`, atau `apply_contact`.

## 9. Quality gate sebelum PR

### Kualitas kode

-   [ ] `npm run typecheck` lulus pada repository crawler.
-   [ ] Build/lint/test CMS lulus sesuai script yang tersedia.
-   [ ] Tidak ada error runtime yang diketahui.
-   [ ] Tidak ada query SQL yang menggabungkan input user secara
    langsung.
-   [ ] Error ditangani dengan pesan yang aman dan dapat
    ditindaklanjuti.
-   [ ] Fungsi memiliki tanggung jawab yang jelas.
-   [ ] Tidak ada duplikasi implementasi yang tidak perlu.

### Database

-   [ ] Schema yang digunakan sesuai versi yang disetujui mentor.
-   [ ] Tidak ada perubahan DDL VPS tanpa persetujuan mentor.
-   [ ] Insert staging dan deduplikasi sudah diuji.
-   [ ] Relasi `crawl_run_id` benar.
-   [ ] Data staging dan publikasi tidak tercampur.

### Keamanan dan privasi

-   [ ] `.env` tidak di-commit.
-   [ ] Token/session Telegram tidak di-commit.
-   [ ] File VPN dan credential tidak di-commit.
-   [ ] Hasil crawl dan media pribadi tidak ikut di-commit kecuali
    memang disetujui.
-   [ ] Log tidak memuat rahasia atau data pribadi yang dilarang.
-   [ ] Route CMS terlindungi autentikasi.

### Dokumentasi dan PR

-   [ ] README crawler diperbarui.
-   [ ] README CMS diperbarui jika diperlukan.
-   [ ] `.env.example` hanya berisi nama variabel dan placeholder aman.
-   [ ] Dokumentasikan cara menjalankan crawler manual.
-   [ ] Dokumentasikan cara menjalankan worker.
-   [ ] Dokumentasikan setup database lokal.
-   [ ] Sertakan langkah pengujian.
-   [ ] Sertakan screenshot/video uji sesuai task.
-   [ ] Buat PR terpisah atau sesuai arahan mentor.
-   [ ] Minta review mentor.
-   [ ] Tindak lanjuti seluruh komentar review.
-   [ ] Tandai task selesai hanya setelah kriteria penerimaan terpenuhi.

------------------------------------------------------------------------

## 10. Aturan kerja agar tidak lompat-lompat

1.  Kerjakan satu task aktif pada satu waktu.
2.  Jangan mulai task yang memiliki prasyarat belum selesai.
3.  Sebelum coding, baca file terkait dan periksa implementasi yang
    sudah ada.
4.  Jangan membuat ulang modul yang sudah tersedia tanpa alasan teknis.
5.  Setiap perubahan harus memiliki tujuan, file yang terdampak, dan
    cara pengujian.
6.  Setelah satu subtask selesai, jalankan pemeriksaan yang relevan
    sebelum lanjut.
7.  Update checklist ini setelah ada bukti implementasi dan pengujian.
8.  Jika terblokir oleh schema, akses VPS, VPN, atau keputusan izin
    sumber, catat sebagai `BLOCKED` dan minta keputusan mentor.
9.  Jangan pernah menaruh password, token, session, file VPN, atau data
    sensitif di dokumen ini.
10. Jangan menandai `DONE` hanya karena file sudah dibuat. Harus ada
    bukti fungsi berjalan dan kriteria penerimaan terpenuhi.

## 11. Log progres pengerjaan

Gunakan tabel ini setiap kali menyelesaikan satu task. **Ringkasan harian yang
dirangkum ulang tiap hari disimpan di folder lokal `Catatan-Kerja/`** (folder
pekerjaan, tidak masuk repo) — tabel di bawah berisi riwayatnya.

  -------------------------------------------------------------------------------------
  Tanggal      Task         Status      File/fitur yang   Bukti       Catatan/blocker
                                        berubah           pengujian   
  ------------ ------------ ----------- ----------------- ----------- -----------------
  2026-12-23   Gemini Vision fase 1-5   DONE          `src/ai/`,      `npm run       Sesuai TDD §24; mode
               (quality gate, shadow,                           test:gemini`  default `shadow`
               cache, quota, breaker)                          48 lulus

  2026-12-23   Logging terstruktur      DONE          `src/ai/`,      `npm run       6 test baru
               di `src/ai/`                                `src/logger.ts` test:gemini`

  2026-12-23   Test lock proses         DONE          `src/crawler-   `npm run       Dipisah dari
                                                            lock.ts`       test:lock`    orchestrator

  2026-12-23   Runbook pemulihan        DONE          `Catatan-Kerja/runbook-  Dijaga agar     11 skenario
               + kamus data jejak AI                    pemulihan-      sesuai kode    kegagalan

  2026-12-23   Usulan ADR-08/ADR-10     BLOCKED       `Catatan-Kerja/usulan-   Reviewed mentor Butuh
                                                            keputusan-*.md`  (nanti)    keputusan host

  2026-12-24   Run kecil mode `active`  DONE          `data/output-     `npm run       3 panggilan
               + review manual                        test/active-run/  crawl`        API nyata; 6
                                                            active-live/`    `preflight`   accepted, 3 review
                                                                                      0 gagal

  2026-12-24   Benchmark 12 item        DONE          `data/            `npm run       Shadow guarantee
               (panggilan API nyata)                   benchmark-live-   benchmark:    LOLOS; 12 item,
                                                            2026-12-24/`     gemini`       12 panggilan API

  2026-12-24   Catatan kerja dipisah    DONE          `Catatan-Kerja/`  `git diff`    `docs/` kembali ke
               ke folder `Catatan-Kerja/`                                  cek link      isi mentor, byte-identik

  2026-12-30   Task 3: staging ke        IN PROGRESS   `src/db.ts`,     `npm run      `npm run
               PostgreSQL                            `src/index.ts`,  typecheck`,   test:db` 5/5
               (insert staging, crawl_runs,           `src/staging.ts`, `npm run      lulus di
               dedupe, status run)                     `src/csv.ts`,    test:lock`,   PostgreSQL
                                                       `db/schema.sql`  test:extraction, lokal; tes di
                                                       `scripts/test-   test:post-    schema
                                                       db-staging.ts`   processing`   sementara

  -------------------------------------------------------------------------------------

## 12. Ringkasan status awal

Status berikut adalah **baseline dari pemeriksaan repository crawler
sebelumnya**, bukan hasil pemeriksaan ulang seluruh file pada saat
dokumen ini dibuat. Perbarui setelah melakukan verifikasi lokal.

> **Status terkini tidak disimpan di sini.** Ringkasan harian yang ditulis
> ulang setiap hari disimpan di folder lokal `Catatan-Kerja/` (tidak masuk
> repo) — termasuk apa yang selesai, apa yang tertunda, dan apa yang
> menunggu keputusan mentor. Tabel di bawah tetap dipakai sebagai acuan urutan
> task.

  -----------------------------------------------------------------------
  Task                    Baseline                Tindak lanjut
  ----------------------- ----------------------- -----------------------
  0\. Validasi            Perlu verifikasi lokal  Cek remote, branch,
  clone/sinkronisasi                              status, dan commit

  1\. Telegram crawler    Sebagian besar tersedia Audit dan uji, jangan
                                                  ulang dari nol

  2\. Riset sumber        Belum selesai           Isi
                                                  `docs/sumber-data.md`

  3\. PostgreSQL staging  Integrasi selesai            Menunggu deploy schema di
                          (insert staging, crawl_runs,  VPS oleh mentor
                          dedupe, status run, tes DB)

  4\. Worker              Belum ditemukan         Tunggu task 3 dan
                                                  schema antrean mentor

  5\. CMS login/export    Belum diverifikasi pada Audit implementasi CMS
                          repository CMS          

  6\. CMS trigger/status  Belum diverifikasi      Tunggu worker, login,
                                                  dan halaman `/runs`

  7\. CMS inbox/detail    Belum diverifikasi      Implementasi dan uji
                                                  staging
  -----------------------------------------------------------------------

------------------------------------------------------------------------

## 13. Definisi selesai proyek

Pekerjaan dianggap selesai ketika:

-   Crawler hanya mengambil sumber yang diizinkan.
-   Hasil crawl tersimpan di PostgreSQL staging dengan deduplikasi.
-   Setiap proses crawl tercatat di `crawl_runs`.
-   Worker memproses antrean secara aman dan dapat dipulihkan setelah
    kegagalan.
-   CMS mewajibkan login dan melindungi seluruh API/halaman.
-   Admin/kurator dapat meminta crawl melalui CMS tanpa CMS menjalankan
    shell.
-   Status crawl dapat dipantau.
-   Kurator dapat mencari dan melihat detail postingan staging.
-   Export CSV mengambil lowongan terbit dari `job_posts`.
-   Pengujian, dokumentasi, keamanan, dan review mentor terpenuhi.

**Prinsip akhir:** satu sumber kebenaran untuk kontrak data, satu urutan
implementasi, dan setiap task harus selesai berdasarkan kriteria
penerimaan. Jangan menganggap "sudah ada file" sama dengan "fitur sudah
selesai".
