# Spesifikasi Desain dan Rancangan Sistem

## Robin Radar / Blue Collar CMS

**Versi dokumen:** 1.0\
**Sumber utama:** Figma `Blue-Collar-CMS · Desain v1--Copy-`\
**File key Figma:** `z0eNFnuX6Dgo0cdKiGmVPo`\
**Link file Figma duplikat:** https://www.figma.com/design/z0eNFnuX6Dgo0cdKiGmVPo/Blue-Collar-CMS-%C2%B7-Desain-v1--Copy-?node-id=0-1&t=e727xcWXEmea40DR-1\
**Tanggal yang tercantum pada design plan:** 16 Desember 2026\
**Status rancangan:** Draft for review\
**Target implementasi:** Web CMS desktop, Nuxt, repository
`bluecollar-job-cms`

------------------------------------------------------------------------

## 1. Tujuan Dokumen

Dokumen ini menerjemahkan rancangan Figma Robin Radar menjadi
spesifikasi produk, antarmuka, perilaku, data, dan implementasi yang
dapat dipakai sebagai acuan tim desain, frontend, backend, QA, dan
reviewer.

Dokumen mencakup:

1.  Tujuan produk dan ruang lingkup versi pertama.
2.  Peran pengguna dan alur kerja operasional.
3.  Peta halaman dan navigasi.
4.  Design system: warna, tipografi, spacing, radius, shadow, dan ikon.
5.  Komponen UI dan variasinya.
6.  Spesifikasi setiap layar yang tersedia di Figma.
7.  Struktur data yang terlihat atau disebutkan oleh desain.
8.  Aturan validasi, keamanan, privasi, dan status.
9.  Kondisi kosong, pencarian tanpa hasil, proses berjalan, dan error.
10. Kebutuhan implementasi, pengujian, dan hal yang masih harus
    diputuskan.

### 1.1 Prinsip pembacaan spesifikasi

Dokumen ini membedakan tiga jenis informasi:

-   **Tertulis/terlihat di Figma:** informasi yang dinyatakan langsung
    pada halaman Plan, Foundations, Components, Illustrations, Screens,
    atau Alt Reference.
-   **Turunan implementasi:** penjabaran teknis yang diperlukan agar
    elemen desain dapat dibangun dan diuji. Bagian ini tidak boleh
    dianggap sebagai keputusan bisnis baru.
-   **Belum diputuskan:** pertanyaan yang memang masih terbuka di Figma.
    Tim harus menyepakatinya sebelum implementasi final.

Data perusahaan, pesan, nomor kontak, tanggal, dan angka pada layar
Figma merupakan data contoh/fiktif. Jangan menganggapnya sebagai data
produksi.

------------------------------------------------------------------------

# 2. Ringkasan Produk

## 2.1 Nama produk

-   **Nama produk pada rancangan:** Robin Radar.
-   **Nama repository yang dapat dipertahankan:** `bluecollar-job-cms`.
-   **Organisasi/brand:** MyRobin.
-   **Jenis aplikasi:** internal Content Management System (CMS).
-   **Pengguna utama:** admin dan reviewer internal.
-   **Target perangkat:** laptop/desktop.
-   **Target lebar desain:** 1440 px.
-   **Bahasa antarmuka CMS:** English.
-   **Bahasa konten lowongan:** Bahasa Indonesia, karena sumber berasal
    dari grup Telegram Indonesia.

## 2.2 Tujuan utama

Robin Radar menjadi ruang kerja internal untuk mengelola lowongan kerja
blue-collar yang dikumpulkan oleh Telegram crawler.

Sistem mendukung alur berikut:

1.  Crawler mengambil pesan dari sumber Telegram.
2.  Sistem menyimpan pesan sebagai raw post.
3.  Reviewer memeriksa pesan dan informasi lowongan.
4.  Reviewer memutuskan apakah data valid, duplikat, atau ditolak.
5.  Data valid diterbitkan sebagai job post.
6.  Tim dapat melihat riwayat crawl dan kesehatan sumber.
7.  Tim Business Development (BD) dapat menerima data lowongan melalui
    ekspor CSV.

## 2.3 Sasaran operasional

-   Memusatkan hasil crawling pada satu CMS.
-   Memisahkan pesan mentah dari lowongan yang sudah diterbitkan.
-   Mempercepat proses review.
-   Menampilkan konteks sumber dan riwayat setiap raw post.
-   Mencegah pemrosesan crawl yang tumpang tindih.
-   Menyediakan pemantauan kesehatan sumber Telegram.
-   Menyediakan ekspor data yang terkontrol.

## 2.4 Prinsip produk

1.  **Human review remains important.** Crawler mengumpulkan data,
    reviewer menentukan kelayakannya.
2.  **Raw data and published data are separate.** Raw post tidak
    otomatis menjadi lowongan publik.
3.  **Traceability.** Setiap raw post perlu memiliki sumber, message ID,
    crawl run, status, dan riwayat.
4.  **Privacy by design.** Nomor telepon disamarkan pada daftar dan
    formulir.
5.  **Operational visibility.** Status crawl, progress, dan kesehatan
    sumber terlihat oleh tim.
6.  **Consistent design system.** Warna, radius, spacing, dan tipografi
    mengikuti MyRobin Design System.

------------------------------------------------------------------------

# 3. Ruang Lingkup Versi 1

## 3.1 Halaman yang memiliki desain layar

Halaman berikut memiliki frame layar pada halaman Figma `04 · Screens`:

  -----------------------------------------------------------------------
  No.                     Layar                   Ketersediaan desain
  ----------------------- ----------------------- -----------------------
  1                       Login, contoh error     Tersedia

  2                       Overview                Tersedia

  3                       Raw posts               Tersedia

  4                       Review detail           Tersedia

  5                       Crawl history           Tersedia

  6                       Review queue empty      Tersedia

  7                       Raw posts no results    Tersedia

  8                       Crawl history load      Frame tersedia; detail
                          error                   kontennya perlu
                                                  diperiksa kembali
  -----------------------------------------------------------------------

Catatan: design plan menyebut lima sample screens. File Screens saat ini
memuat delapan frame, termasuk state kosong dan error.

## 3.2 Fitur yang disebut dalam peta halaman, tetapi belum memiliki layar final

  -----------------------------------------------------------------------
  Fitur                   Rencana fungsi          Status pada design plan
  ----------------------- ----------------------- -----------------------
  Published Jobs          Daftar, edit, dan       Not yet
                          archive job posts       

  Export CSV              Memilih rentang data    Not yet
                          dan kolom, menampilkan  
                          peringatan data pribadi 

  CMS Accounts            Daftar akun, membuat    Not yet
                          akun, menonaktifkan     
                          akun                    

  Settings                Disebut sebagai halaman Belum dirinci
                          yang perlu ditambahkan  
  -----------------------------------------------------------------------

Fitur tersebut termasuk arah produk, tetapi detail UI, validasi, izin,
dan perilakunya belum boleh diasumsikan final.

## 3.3 Di luar kepastian desain saat ini

Hal-hal berikut belum ditetapkan secara lengkap:

-   OCR poster pada halaman Review versi 1.
-   Jadwal crawl final.
-   Apakah satu crawl mencakup semua sumber atau dijalankan per sumber.
-   Hak akses tombol Run crawl.
-   Detail halaman Published Jobs, Export CSV, CMS Accounts, dan
    Settings.
-   Detail state loading untuk setiap halaman.
-   Detail teknis retry, timeout, dan pemulihan crawl.
-   Detail autentikasi backend, session, dan mekanisme reset password.

------------------------------------------------------------------------

# 4. Pengguna, Peran, dan Hak Akses

## 4.1 Jenis pengguna

Design plan menyebut dua kelompok pengguna:

### Admin

-   Mengelola akun CMS.
-   Membuat akun reviewer.
-   Menonaktifkan akun.
-   Menjadi pihak yang dapat dihubungi ketika pengguna lupa password.
-   Hak akses admin pada CMS Accounts dinyatakan secara eksplisit.

### Reviewer

-   Memantau raw posts.
-   Membuka detail raw post.
-   Memeriksa informasi lowongan.
-   Memutuskan Valid, Duplicate, atau Reject.
-   Melihat riwayat crawl.
-   Menggunakan CMS untuk proses review.

## 4.2 Matriks hak akses awal

Matriks berikut hanya memuat hal yang didukung oleh rancangan. Hak yang
belum jelas ditandai sebagai keputusan terbuka.

  -------------------------------------------------------------------------
  Aktivitas                      Admin             Reviewer Catatan
  --------------- -------------------- -------------------- ---------------
  Login                             Ya                   Ya Akun dibuat
                                                            admin

  Melihat           Perlu dikonfirmasi   Perlu dikonfirmasi Tidak ada
  Overview                                                  pembatasan
                                                            eksplisit di
                                                            desain

  Melihat Raw       Perlu dikonfirmasi   Perlu dikonfirmasi Fungsi utama
  posts                                                     review

  Review raw post   Perlu dikonfirmasi                   Ya Reviewer
                                                            merupakan
                                                            pengguna utama

  Valid /           Perlu dikonfirmasi                   Ya Aksi inti
  Duplicate /                                               review
  Reject                                                    

  Menjalankan         Belum diputuskan     Belum diputuskan Pertanyaan
  crawl                                                     terbuka di Plan

  Melihat Crawl     Perlu dikonfirmasi   Perlu dikonfirmasi Belum ada
  history                                                   matriks izin

  Mengelola CMS                     Ya                Tidak Admin only
  Accounts                                                  

  Export CSV          Belum diputuskan     Belum diputuskan Halaman belum
                                                            dirancang
  -------------------------------------------------------------------------

**Keputusan wajib:** buat matriks role-permission final sebelum backend
authorization dan route middleware dibuat.

------------------------------------------------------------------------

# 5. Alur Kerja Utama

## 5.1 Alur crawling sampai publikasi

1.  Admin/reviewer membuka CMS.
2.  Pengguna login menggunakan akun yang dibuat admin.
3.  Crawler berjalan sesuai mekanisme yang disepakati.
4.  Crawler mengambil pesan dari sumber Telegram.
5.  Sistem mencatat crawl run dan raw post.
6.  Raw post muncul pada halaman Raw posts.
7.  Reviewer membuka raw post yang menunggu keputusan.
8.  Reviewer membaca pesan asli dan memeriksa informasi yang terisi
    otomatis.
9.  Reviewer memeriksa kemungkinan duplikat dan riwayat.
10. Reviewer memilih salah satu keputusan:
    -   Valid: data dipromosikan ke `job_posts`.
    -   Duplicate: data ditandai sebagai duplikat.
    -   Reject: data ditolak.
11. Raw post yang valid menjadi published job.
12. Data published job dapat digunakan oleh proses lanjutan dan nantinya
    diekspor ke CSV.

Catatan: detail transaksi database, aturan update status, dan perilaku
jika proses penyimpanan gagal harus ditentukan pada spesifikasi backend.

## 5.2 Alur review

1.  Reviewer membuka tab Pending atau daftar raw post.
2.  Reviewer membuka satu raw post.
3.  Sistem menampilkan pesan asli, sumber, ID pesan, dan crawl run.
4.  Sistem menampilkan field job details yang telah terisi otomatis.
5.  Reviewer memeriksa dan memperbaiki nilai field.
6.  Reviewer membandingkan similar posts jika tersedia.
7.  Reviewer melihat history.
8.  Reviewer mengambil keputusan Valid, Duplicate, atau Reject.
9.  Sistem menyimpan keputusan dan identitas reviewer.
10. Antrean review berpindah ke item berikutnya atau menampilkan empty
    state jika tidak ada item tersisa.

## 5.3 Alur crawl

1.  Pengguna membuka Crawl history.
2.  Sistem menampilkan riwayat run dan status run aktif.
3.  Jika belum ada run aktif, tombol Run crawl dapat tersedia.
4.  Saat satu run aktif, tombol Run crawl dinonaktifkan.
5.  Banner menampilkan run aktif dan progress.
6.  Run dicatat dengan status queued, running, success, atau failed.
7.  Hasil run ditampilkan pada tabel.

Desain secara eksplisit menyatakan hanya satu run yang dapat aktif pada
satu waktu. Mekanisme lock harus ditegakkan di backend, bukan hanya
dengan menonaktifkan tombol di frontend.

------------------------------------------------------------------------

# 6. Peta Navigasi dan Struktur Aplikasi

## 6.1 Navigasi yang direncanakan

Peta halaman pada Plan mencakup:

1.  Login
2.  Overview
3.  Raw posts
4.  Review
5.  Crawl history
6.  Published jobs
7.  Export CSV
8.  CMS accounts
9.  Settings, disebut dalam next steps

## 6.2 Pola layout utama

-   Aplikasi menggunakan sidebar dan topbar.
-   Konten utama berada pada panel putih dengan latar belakang abu-abu.
-   Sidebar menggunakan kelompok navigasi dan count badge.
-   Item aktif ditampilkan sebagai white pill.
-   Topbar memuat identitas aplikasi/tim dan global search.
-   Tidak menggunakan workspace switcher karena hanya ada satu
    workspace.
-   Shortcut pencarian global menggunakan `Ctrl + K`, bukan `⌘K`, karena
    tim menggunakan Windows.

## 6.3 Global search

Design plan menyebut global search dengan shortcut `Ctrl + K`.

Detail yang belum ditetapkan: - Entitas yang dicari: raw posts,
published jobs, sumber, atau crawl run. - Apakah pencarian global
menampilkan hasil lintas modul. - Apakah pencarian mendukung keyboard
navigation. - Apakah pencarian memiliki recent searches. - Aturan izin
terhadap hasil pencarian.

------------------------------------------------------------------------

# 7. Design System

## 7.1 Prinsip umum

Robin Radar menggunakan MyRobin Design System.

-   Warna, radius, dan spacing menggunakan variables pada collection
    `MyRobin DS`.
-   Tipografi dan shadow menggunakan styles.
-   Ikon menggunakan Jiggicons.
-   Jangan membuat nilai visual baru jika token yang sesuai sudah
    tersedia.
-   Hindari navy dan bright blue.
-   Warna merah hanya untuk Rejected, Failed, dan error.
-   Primary button menggunakan Teal-800 dengan teks putih.

## 7.2 Color palette

### Teal

  Token              Hex         Penggunaan umum
  ------------------ ----------- --------------------------------------
  `color/teal/50`    `#ECFBFA`   Latar teal sangat muda
  `color/teal/100`   `#D2F3F1`   Latar/aksen lembut
  `color/teal/200`   `#A5E6E4`   Aksen
  `color/teal/500`   `#0ABAB5`   Brand teal
  `color/teal/600`   `#0AA39E`   Brand teal lebih gelap
  `color/teal/700`   `#0B9288`   Aksen kuat
  `color/teal/800`   `#0B7D79`   Primary button dan elemen brand kuat

### Yellow

  Token                Hex         Penggunaan umum
  -------------------- ----------- ----------------------------
  `color/yellow/50`    `#FFF9E8`   Latar warning/aksen lembut
  `color/yellow/200`   `#FDE29A`   Aksen
  `color/yellow/500`   `#FEBE10`   Aksen utama
  `color/yellow/600`   `#E0A800`   Aksen lebih gelap

### Neutral

  Token                 Hex         Penggunaan umum
  --------------------- ----------- --------------------
  `color/neutral/0`     `#FFFFFF`   Permukaan putih
  `color/neutral/50`    `#F7F8F8`   Latar aplikasi
  `color/neutral/100`   `#EEF0F0`   Latar sekunder
  `color/neutral/200`   `#E0E3E3`   Border lembut
  `color/neutral/300`   `#C6CBCB`   Border/disabled
  `color/neutral/400`   `#9AA0A0`   Teks sekunder/ikon
  `color/neutral/500`   `#757B7B`   Teks sekunder
  `color/neutral/600`   `#565B5B`   Teks kuat sekunder
  `color/neutral/900`   `#212121`   Teks utama

### Semantic colors

  Token                 Hex         Makna
  --------------------- ----------- --------------------
  `color/success/50`    `#E9F9EF`   Latar success
  `color/success/600`   `#128040`   Teks/ikon success
  `color/warning/50`    `#FFF9E8`   Latar warning
  `color/warning/600`   `#B98A00`   Teks/ikon warning
  `color/danger/50`     `#FDECED`   Latar danger
  `color/danger/500`    `#E5484D`   Danger
  `color/danger/600`    `#C5363B`   Danger lebih gelap

### Aturan penggunaan warna

-   Teal menandakan brand dan keberhasilan.
-   Yellow digunakan untuk status/perhatian yang memerlukan penekanan.
-   Danger red hanya untuk Rejected, Failed, dan error.
-   Grey digunakan untuk status netral, tidak aktif, atau tidak ada data
    baru.
-   Jangan mengandalkan warna saja untuk membedakan status. Sertakan
    label teks dan/atau ikon.
-   Teal-500 dan Teal-600 tidak memenuhi rasio kontras 4.5:1 dengan teks
    putih menurut catatan design plan. Gunakan Teal-800 untuk primary
    button dengan teks putih.

## 7.3 Typography

  Style               Font             Weight     Ukuran / line-height
  ------------------- ---------------- ---------- ----------------------
  Display/H1          Baloo Thambi 2   Bold       32 / 40 px
  Display/H2          Baloo Thambi 2   Bold       24 / 32 px
  Display/H3          Baloo Thambi 2   SemiBold   18 / 26 px
  Body/Lead           Poppins          Regular    15 / 24 px
  Body/Base           Poppins          Regular    14 / 22 px
  Body/Base Medium    Poppins          Medium     14 / 22 px
  Body/Small          Poppins          Regular    12 / 18 px
  Body/Small Medium   Poppins          Medium     12 / 18 px
  Label/Caps          Poppins          SemiBold   11 / 16 px
  Number/KPI          Poppins          SemiBold   28 / 36 px
  Mono/Code           Inter            Medium     12 / 18 px

Aturan: - Heading memakai Baloo Thambi 2. - Body memakai Poppins. - ID,
kode, atau data teknis dapat memakai style Mono/Code. - Jangan mengganti
font secara acak per halaman. - Pastikan font tersedia dan termuat pada
aplikasi sebelum screenshot QA.

## 7.4 Radius

  Token              Nilai
  --------------- --------
  `radius/sm`         8 px
  `radius/md`        12 px
  `radius/lg`        16 px
  `radius/xl`        20 px
  `radius/pill`     999 px

Gunakan token radius sesuai komponen. Hindari radius custom tanpa
alasan.

## 7.5 Spacing

  Token          Nilai
  ------------ -------
  `space/4`       4 px
  `space/8`       8 px
  `space/12`     12 px
  `space/16`     16 px
  `space/20`     20 px
  `space/24`     24 px
  `space/32`     32 px

Gunakan skala spacing ini untuk padding, gap, jarak antarkomponen, dan
layout.

## 7.6 Shadow

Figma mendefinisikan tiga shadow style:

-   `Shadow/xs`
-   `Shadow/sm`
-   `Shadow/md`

Nilai blur, spread, offset, dan opacity tidak dicantumkan dalam metadata
yang berhasil dibaca. Implementasi harus mengambil nilai langsung dari
style Figma, bukan menebaknya.

## 7.7 Iconography

-   Library: Jiggicons.
-   Gaya: outline.
-   Ukuran standar: 24 px.
-   Stroke: 1.5.
-   Ikon status dapat menggunakan bentuk outline maupun solid sesuai
    komponen status.

Ikon UI yang tercantum:

1.  search
2.  bell
3.  document
4.  clipboard-checkmark
5.  briefcase
6.  arrow-sync
7.  people
8.  settings
9.  download
10. play
11. warning
12. sign-out
13. chevron-down
14. grid
15. filter
16. checkmark
17. dismiss
18. clock
19. chart

Catatan: - Enam ikon yang sebelumnya digambar manual, yaitu grid,
filter, checkmark, dismiss, clock, dan chart, telah diganti dengan
geometri Jiggicons. - Jangan menggambar ulang ikon yang sudah
tersedia. - Jangan mencampur library ikon tanpa persetujuan desain.

------------------------------------------------------------------------

# 8. Komponen UI

## 8.1 Button

Variasi: - Primary - Secondary - Accent - Ghost

Aturan: - Primary menggunakan Teal-800 dengan teks putih. - Gunakan
primary untuk aksi utama halaman. - Gunakan secondary untuk aksi
pendamping. - Gunakan accent untuk aksi yang membutuhkan penekanan
khusus sesuai konteks. - Gunakan ghost untuk aksi ringan atau navigasi
sekunder. - Status disabled harus terlihat berbeda dan tidak dapat
dipicu. - Setiap tombol harus memiliki label yang jelas.

## 8.2 Status Pill

Komponen status yang digunakan pada layar utama adalah soft pill dengan
dot.

Status yang direncanakan mencakup delapan status:

**Status review** - Pending - Valid - Duplicate - Rejected

**Status crawl** - Queued - Running - Success - Failed

Aturan: - Gunakan label teks. - Warna harus mengikuti semantic color. -
Red hanya untuk Rejected, Failed, dan error. - Status pill harus
konsisten pada tabel, detail, dan riwayat.

## 8.3 Nav Item

-   Digunakan pada sidebar.
-   Memiliki label navigasi.
-   Mendukung count badge.
-   Item aktif menggunakan white pill.
-   Navigasi dapat dikelompokkan dengan group label.

## 8.4 Stat Card

Variasi warna: - Teal - Yellow - Danger

Elemen visual: - Icon tile. - Nilai KPI. - Label metrik. -
Delta/perubahan bila tersedia.

Kartu statistik harus menggunakan token warna yang sesuai. Danger tidak
boleh dipakai sebagai dekorasi umum.

## 8.5 Search Bar

-   Mendukung global search.
-   Shortcut global: `Ctrl + K`.
-   Tampilkan affordance shortcut secara jelas.
-   Detail pencarian lintas entitas masih perlu diputuskan.

## 8.6 Checkbox

Digunakan untuk: - Seleksi satu baris. - Seleksi beberapa raw post. -
Seleksi seluruh data pada halaman bila didukung.

Bulk action harus menunjukkan jumlah item terpilih dan menonaktifkan
aksi yang tidak relevan.

## 8.7 Avatar

Digunakan untuk identitas pengguna pada shell/topbar atau area yang
relevan. Detail ukuran dan sumber avatar harus mengikuti component
definition di Figma.

## 8.8 Text Field

Variasi: - Default - Focus - Error

Aturan: - Label field harus jelas. - Error state harus menyampaikan
masalah secara spesifik. - Field yang berisi data otomatis harus tetap
dapat diperiksa dan diedit sesuai izin. - Jangan menampilkan nomor
telepon penuh jika tidak dibutuhkan.

## 8.9 Tab

Digunakan untuk filter status dan perpindahan kelompok data. - Tab aktif
harus mudah dibedakan. - Count badge dapat digunakan untuk jumlah
item. - Perubahan tab harus mempertahankan konteks filter lain jika
memang sesuai perilaku produk.

## 8.10 Shell dan Table Row

Shell terdiri dari: - Sidebar - Topbar

Tipe row yang tercantum: - `Row/Raw post` - `Row/Run` - `Row/Source`

Setiap jenis row perlu menjadi komponen reusable agar tampilan tabel
konsisten.

## 8.11 Alternatif Status Badge

Halaman Components memuat empat eksplorasi:

  -----------------------------------------------------------------------
  Alternatif              Bentuk                  Karakter
  ----------------------- ----------------------- -----------------------
  A                       Outline + icon          Chip putih dengan
                                                  border tipis dan ikon
                                                  status

  B                       Halo dot                Pill dengan dot
                                                  bercahaya

  C                       Tinted + solid icon     Latar berwarna lembut,
                                                  ikon solid, radius 6 px

  D                       Inline, no container    Ikon dan label tanpa
                                                  container
  -----------------------------------------------------------------------

Komponen yang dinyatakan sebagai current pada halaman eksplorasi adalah
**soft pill + dot**. Empat alternatif di atas adalah eksplorasi
pembanding, bukan otomatis pengganti komponen utama.

------------------------------------------------------------------------

# 9. Spesifikasi Layar

## 9.1 Login

**Frame:** `01 · Login (error state example)`\
**Tujuan:** mengautentikasi admin dan reviewer.

### Struktur layar

1.  Brand panel.
2.  Identitas `RR` dan `Robin Radar`.
3.  Hero illustration.
4.  Deskripsi produk.
5.  Daftar manfaat:
    -   Raw posts arrive automatically from the crawler.
    -   Mark valid, duplicate, or reject on one screen.
    -   Export published jobs to CSV for the BD team.
6.  Footer internal MyRobin.
7.  Login card.
8.  Form sign-in.
9.  Error banner pada contoh state.

### Elemen form

-   Email.
-   Password.
-   Tombol Sign in.
-   Pesan bantuan password.

### Teks dan perilaku yang terlihat

-   Judul: `Sign in to the CMS`.
-   Deskripsi: akun dibuat oleh admin.
-   Tidak ada self sign-up.
-   Pesan error generik: `Incorrect email or password.`
-   Setelah 5 kali sign-in gagal, akun terkunci selama 15 menit.
-   Pengguna yang lupa password harus menghubungi CMS admin.

### Aturan keamanan

-   Jangan mengungkap apakah email atau password yang salah.
-   Gunakan satu pesan error generik.
-   Terapkan lockout 15 menit setelah 5 kegagalan.
-   Jangan menyediakan registrasi mandiri.
-   Detail reset password belum dirancang. Jangan menambahkan alur reset
    mandiri tanpa persetujuan.

### Hal yang perlu diuji

-   Login berhasil.
-   Email/password salah menampilkan pesan generik.
-   Hitungan kegagalan bertambah sesuai kebijakan.
-   Lockout aktif setelah ambang 5 kegagalan.
-   Login tidak dapat dilakukan selama periode lockout.
-   Tidak ada sign-up publik.

## 9.2 Overview

**Frame:** `02 · Overview`\
**Tujuan:** memberi ringkasan aktivitas raw post, review queue, dan
kesehatan crawler.

### Header

-   Judul: `Overview`.
-   Deskripsi:
    `Track incoming posts, the review queue, and crawler health.`
-   Menggunakan shell sidebar dan topbar.
-   Memiliki aksi halaman pada area header.

### KPI

-   Terdapat 4 KPI cards.
-   Kartu menggunakan komponen Stat Card.
-   Variasi warna yang tersedia: Teal, Yellow, Danger.
-   Pola kartu mencakup icon tile, nilai, label, dan delta jika relevan.

Label dan angka KPI harus mengikuti frame Figma dan binding data final.
Jangan menggunakan angka contoh sebagai nilai tetap produksi.

### Posts per day chart

-   Judul: `Posts per day`.
-   Rentang contoh: 3--16 December 2026.
-   Grafik mengelompokkan data berdasarkan review status.
-   Legend:
    -   Valid
    -   Duplicate
    -   Rejected
    -   Pending
-   Design plan menetapkan solid bars dengan empat series status.
-   Grafik perlu memiliki label waktu dan legend yang terbaca.

### Active crawl

Informasi yang terlihat: - Status crawl aktif. - Run ID, contoh
`#R-0413`. - Waktu mulai dan pengguna peminta. - Progress. - Sumber yang
sedang diproses, contoh source 2 of 4. - Jumlah messages pulled. -
Jumlah new posts. - Next scheduled run, contoh 18:00.

Angka dan nama sumber di atas merupakan data contoh.

### Crawl source health

Tabel menampilkan: - Source - Type - Last run - Posts (7 days) - Last 10
runs - Status

Legenda: - Teal = success. - Grey = no new posts. - Red = failed.

### Data source

Design plan menghubungkan Overview dengan: - `raw_job_postings` -
`job_posts` - `crawl_runs`

### Kebutuhan implementasi

-   KPI harus dihitung dari data aktual.
-   Grafik harus menangani periode tanpa data.
-   Active crawl harus merefleksikan status run aktual.
-   Source health harus menggunakan hasil run per sumber.
-   Status warna harus tetap disertai teks/indikator nonwarna.

## 9.3 Raw Posts

**Frame:** `03 · Raw posts`\
**Tujuan:** menampilkan seluruh pesan yang diambil crawler, sebelum dan
sesudah review.

### Header

-   Judul: `Raw posts`.
-   Deskripsi:
    `Every message the crawler pulled, before and after review.`
-   Rentang contoh: Last 14 days.
-   Terdapat aksi halaman dan toolbar.

### Filter dan tab

-   Status tabs.
-   Source filter.
-   Pencarian/filter.
-   Rentang waktu.

Design plan secara eksplisit menyebut status tabs dan source filter.
Label tab pada komponen utama harus mengikuti frame final.

### Tabel

Kolom yang terlihat: 1. Checkbox. 2. Received. 3. Source. 4. Message
Preview. 5. Contact. 6. Status.

### Row

-   Menggunakan reusable component `Row/Raw post`.
-   Menampilkan informasi ringkas pesan.
-   Kontak harus disamarkan.
-   Status menggunakan status pill.
-   Row dapat dipilih untuk bulk actions.

### Bulk actions

Aksi yang terlihat: - Mark valid. - Duplicate. - Reject.

Contoh state menunjukkan dua post dipilih. Toolbar harus menunjukkan
jumlah item terpilih.

### Pagination

Contoh teks: `Showing 1–10 of 1,191`.

Implementasi harus mendukung: - Halaman data. - Navigasi halaman. -
Jumlah item. - Batas data per halaman sesuai konfigurasi yang
diputuskan.

### Data source

-   `raw_job_postings`
-   Field status: `review_status`

### No-results state

**Frame:** `07 · Raw posts (no results)`.

Teks: - `No posts match your search` - Contoh pencarian:
`forklift karawang`. - Pesan menjelaskan bahwa tidak ada hasil pada 14
hari terakhir. - Saran: - Gunakan kata yang lebih sedikit. - Coba sumber
lain. - Hapus filter.

No-results berbeda dari empty state umum. Data mungkin tersedia, tetapi
filter/pencarian tidak menemukan kecocokan.

## 9.4 Review Detail

**Frame:** `04 · Review (detail)`\
**Tujuan:** memeriksa satu raw post dan memutuskan apakah data valid,
duplikat, atau ditolak.

### Header

-   ID raw post, contoh `Review #RAW-10482`.
-   Status saat ini.
-   Waktu diterima.
-   Sumber Telegram.
-   Posisi item dalam antrean, contoh `1 of 23 pending`.
-   Tombol navigasi/aksi di bagian header.

### Layout tiga kolom

#### Kolom 1: Original message

Menampilkan: - Source. - Message ID. - Crawl run ID. - Raw text. -
Poster attachment jika tersedia. - Status OCR pada poster.

Contoh data: - Source: Telegram · Loker Bekasi Raya. - Message ID:
`tg-88213-10482`. - Crawl: `#R-0412`. - Poster: `Poster attached`. -
OCR: `OCR not run yet`.

Raw text contoh berisi lowongan Operator Produksi. Seluruh teks dan
identitas pada desain adalah fiktif.

#### Kolom 2: Job details

Header: - `Job details`. - Penanda `Auto-filled, please check`.

Field yang terlihat: 1. Position. 2. Company. 3. City. 4. Category. 5.
Age. 6. Education. 7. Application contact. 8. Application deadline.

Perilaku: - Nilai dapat terisi otomatis. - Reviewer harus memeriksa
hasilnya. - Field tertentu menggunakan text field. - Field pilihan
seperti City, Category, dan Education tampak menggunakan dropdown. -
Kontak ditampilkan dengan masking. - Data yang belum tersedia harus
ditangani dengan aturan validasi yang disepakati.

Catatan penting: desain menunjukkan field-field di atas. Daftar ini
tidak otomatis berarti schema database sudah memiliki seluruh kolom
tersebut dengan nama yang sama. Pemetaan ke schema harus diverifikasi.

#### Kolom 3: Decision

Aksi: - Valid. - Duplicate. - Reject.

Keyboard shortcut: - `V` = Valid. - `D` = Duplicate. - `R` = Reject.

Aksi keputusan harus: - Menyimpan keputusan. - Mengaitkan keputusan
dengan reviewer. - Memperbarui status raw post. - Menjaga konsistensi
data jika promosi ke `job_posts` gagal. - Memberikan feedback
sukses/gagal kepada reviewer.

Detail transaksi dan konfirmasi aksi belum dijelaskan di Figma dan harus
ditentukan pada rancangan backend.

### Similar posts

Panel menampilkan kandidat raw post serupa: - Raw post ID. - Persentase
similarity. - Ringkasan posisi dan perusahaan. - Waktu diterima.

Contoh: - `#RAW-10471`, 92% similar. - `#RAW-10388`, 78% similar.

Persentase pada layar adalah contoh. Algoritma similarity, threshold,
dan kriteria pembanding belum dijelaskan. Jangan menganggap persentase
tersebut sebagai hasil model produksi.

### History

Contoh event: - Pulled by crawl `#R-0412`. - Category auto-filled:
Produksi. - Flagged as similar to `#RAW-10471` (92%).

History perlu menyediakan jejak aktivitas yang relevan. Daftar event
final dan retensi history belum ditentukan.

### OCR

Poster ditampilkan sebagai attachment. State yang terlihat adalah
`OCR not run yet`.

Pertanyaan terbuka di Plan: - Apakah poster harus diproses OCR pada
halaman Review di versi pertama?

Dengan demikian, OCR belum boleh diasumsikan sebagai fitur aktif v1
hanya berdasarkan desain ini. Tim perlu memutuskan: - OCR otomatis saat
crawler mengambil poster, atau - OCR saat reviewer membuka/memproses
review, atau - OCR manual melalui aksi khusus.

Jika OCR diterapkan, hasil ekstraksi harus dapat dibedakan dari teks
pesan asli dan nilai yang sudah dikoreksi reviewer.

## 9.5 Review Queue Empty

**Frame:** `06 · Review (queue empty)`\
**Tujuan:** memberi umpan balik saat tidak ada raw post yang menunggu
keputusan.

Teks: - `All caught up!` -
`No posts are waiting for review. Robin will drop new ones here as soon as the crawler spots them.`

Elemen: - Empty state illustration. - Judul. - Deskripsi. - Area actions
dengan maksimal dua tombol sesuai pedoman ilustrasi.

Aturan: - Empty queue bukan error. - Jangan menampilkan error merah. -
Tampilkan tindakan yang relevan jika tersedia, misalnya kembali ke
Overview atau membuka Raw posts. Label final tombol harus mengikuti
desain.

## 9.6 Crawl History

**Frame:** `05 · Crawl history`\
**Tujuan:** memulai crawl dari CMS dan memantau seluruh run.

### Header

-   Judul: `Crawl history`.
-   Deskripsi: `Start a crawl from the CMS and track every run.`
-   Catatan: hanya satu run dapat aktif pada satu waktu.
-   Tombol Run crawl.

### Tombol Run crawl

-   Aktif ketika tidak ada crawl yang berjalan, sesuai aturan final.
-   Disabled ketika ada run aktif.
-   Contoh disabled text: `Wait for run #R-0413 to finish`.

UI disabled bukan pengganti validasi backend. Backend harus menolak
permintaan run baru jika masih ada run aktif.

### Active run banner

Menampilkan: - Run ID. - Status running. - Waktu mulai. - Pengguna yang
meminta. - Jumlah pesan yang sudah ditarik. - Sumber yang sedang
diproses. - Progress. - Aksi yang tersedia sesuai desain.

Contoh:
`Crawl #R-0413 is running, started 09:02 by Review Admin. 37 messages pulled so far (source 2 of 4).`

### Tab status

Status yang direncanakan: - All. - Success. - Failed. - Queued &
running.

### Tabel runs

Kolom: 1. ID. 2. Requested by. 3. Queued. 4. Started. 5. Duration. 6.
Pulled. 7. New. 8. Status. 9. Notes.

Row menggunakan reusable component `Row/Run`.

### Status lifecycle

Status yang disebutkan: - queued - running - success - failed

Desain menampilkan status flow. Transisi valid, kondisi retry,
pembatalan, dan recovery perlu didefinisikan dalam spesifikasi backend.

### Data source

-   `crawl_runs`
-   Field/konsep yang disebut: `requested_by`.

### Aturan operasional

-   Maksimal satu run aktif.
-   Setiap run memiliki identitas unik.
-   Simpan siapa yang meminta run.
-   Simpan waktu antre, mulai, durasi, jumlah pesan ditarik, jumlah data
    baru, status, dan notes.
-   Notes hanya berisi penyebab teknis. Jangan menuliskan isi pesan atau
    nomor kontak.

## 9.7 Crawl History Load Error

**Frame:** `08 · Crawl history (load error)`.

Frame error tersedia pada halaman Screens. Detail teks dan seluruh
komponen state tidak berhasil diperiksa pada pembacaan metadata yang
tersedia. Karena itu, jangan mengarang copy final atau struktur
persisnya.

Kebutuhan minimum implementasi: - Tampilkan bahwa data crawl history
gagal dimuat. - Bedakan error pemuatan halaman dari status run
`failed`. - Jangan menghapus data atau menyimpulkan bahwa tidak ada
crawl. - Sediakan mekanisme retry jika sesuai keputusan produk. -
Tampilkan penyebab teknis yang aman untuk pengguna internal, tanpa
membocorkan message content atau nomor kontak. - Catat detail teknis di
log server, bukan di UI yang dapat menampilkan data pribadi.

## 9.8 Published Jobs

**Status:** belum memiliki desain layar final.

Fungsi yang tercantum: - Daftar `job_posts`. - Edit job. - Archive job.

Pertanyaan yang perlu dijawab: - Field apa yang dapat diedit? - Apakah
perubahan disimpan sebagai audit event? - Apakah archive dapat
dibatalkan? - Apakah job yang expired otomatis diarsipkan? - Bagaimana
pencarian dan filter? - Siapa yang boleh mengedit dan archive?

## 9.9 Export CSV

**Status:** belum memiliki desain layar final.

Fungsi yang tercantum: - Memilih rentang data. - Memilih kolom. -
Menampilkan personal data warning. - Menggunakan data dari `job_posts`.

Hal yang harus ditetapkan: - Format tanggal dan timezone. - Kolom
default. - Kolom yang dilarang diekspor. - Masking atau pengecualian
nomor telepon. - Batas jumlah baris. - Audit siapa yang melakukan
export. - Nama file dan encoding CSV. - Perilaku saat tidak ada data.

## 9.10 CMS Accounts

**Status:** belum memiliki desain layar final.

Fungsi yang tercantum: - Daftar akun. - Membuat akun. - Menonaktifkan
akun. - Admin only.

Hal yang harus ditetapkan: - Field akun. - Role. - Validasi email. -
Mekanisme pembuatan password awal. - Mekanisme reset password. -
Konfirmasi deaktivasi. - Perlakuan akun yang sedang login. - Audit
aktivitas admin.

## 9.11 Settings

Settings disebut dalam daftar next steps, tetapi belum ada spesifikasi
rinci. Jangan membuat pengaturan yang tidak dibutuhkan tanpa persetujuan
product owner.

------------------------------------------------------------------------

# 10. Data dan Domain Model

## 10.1 Entitas yang disebut oleh desain

  Entitas              Peran
  -------------------- ----------------------------------
  `cms_users`          Akun admin dan reviewer
  `raw_job_postings`   Pesan mentah hasil crawler
  `job_posts`          Lowongan yang sudah lolos review
  `crawl_runs`         Riwayat eksekusi crawler

## 10.2 Hubungan data yang digambarkan

-   Login menggunakan `cms_users`.
-   Overview membaca `raw_job_postings`, `job_posts`, dan `crawl_runs`.
-   Raw posts membaca `raw_job_postings`.
-   Review mengubah/menghubungkan `raw_job_postings` ke `job_posts`.
-   `reviewed_by` mengacu ke `cms_users`.
-   Crawl history membaca `crawl_runs`.
-   `requested_by` mengacu ke pengguna yang meminta crawl.
-   Published Jobs dan Export CSV menggunakan `job_posts`.
-   CMS Accounts menggunakan `cms_users`.

## 10.3 Field konseptual raw post

Dari tampilan Review dan Raw posts, data raw post setidaknya perlu
menyediakan informasi konseptual berikut:

-   Identitas raw post.
-   Waktu diterima.
-   Sumber.
-   Message ID sumber.
-   Crawl run terkait.
-   Teks asli.
-   Lampiran poster jika ada.
-   Kontak yang ditemukan, dengan masking pada UI.
-   Review status.
-   Similar post candidates.
-   History.
-   Reviewer yang memproses.
-   Waktu keputusan.

Daftar ini merupakan kebutuhan konseptual UI, bukan definisi final nama
kolom SQL.

## 10.4 Field konseptual job post

Field yang tampak pada formulir Job details: - Position. - Company. -
City. - Category. - Age. - Education. - Application contact. -
Application deadline.

Pemetaan ke database harus mengikuti schema yang disetujui. Jangan
membuat field baru hanya karena label UI terlihat berbeda dari nama
kolom saat ini.

## 10.5 Field konseptual crawl run

Dari tabel Crawl history: - Run ID. - Requested by. - Queued
timestamp. - Started timestamp. - Duration. - Pulled count. - New
count. - Status. - Notes.

Overview juga memerlukan informasi progress run aktif dan sumber yang
sedang diproses.

## 10.6 Integritas data

Rekomendasi implementasi yang perlu disepakati: - Raw post tetap
tersimpan sebagai sumber audit. - Promosi ke `job_posts` harus
idempotent. - Satu raw post tidak boleh menghasilkan published job ganda
akibat klik berulang. - Keputusan review harus tercatat bersama reviewer
dan timestamp. - Similarity hanya membantu reviewer, bukan otomatis
menolak data tanpa aturan yang disetujui. - Semua perubahan data penting
harus dapat ditelusuri.

------------------------------------------------------------------------

# 11. Privasi dan Keamanan

## 11.1 Data contoh

Semua nama perusahaan, kontak, dan sumber pada desain bersifat fiktif
dan menggunakan label contoh. Jangan memasukkan data crawling nyata ke
file desain.

## 11.2 Masking nomor telepon

-   Nomor telepon selalu disamarkan pada list dan form.
-   Desain contoh menampilkan empat digit terakhir.
-   Nomor penuh hanya boleh diungkap saat benar-benar diperlukan.
-   Nomor penuh tidak boleh ditulis ke log.

## 11.3 Login

-   Tidak ada self sign-up.
-   Akun dibuat oleh admin.
-   Pesan error login tunggal: `Incorrect email or password.`
-   Lockout 15 menit setelah 5 sign-in gagal.

## 11.4 Crawl error notes

-   Notes hanya menjelaskan penyebab teknis.
-   Jangan menampilkan isi pesan.
-   Jangan menampilkan nomor telepon.
-   Detail exception dan stack trace disimpan pada log internal yang
    aksesnya dibatasi.

## 11.5 Ekspor data

Export CSV harus menampilkan peringatan data pribadi. Detail kolom dan
masking harus diputuskan sebelum fitur dibuat.

## 11.6 Otorisasi

-   CMS Accounts hanya untuk admin.
-   Hak menjalankan crawl masih terbuka.
-   Hak export dan edit published job belum diputuskan.
-   Frontend hiding/disabled button tidak cukup. Backend wajib
    memvalidasi role dan permission.

------------------------------------------------------------------------

# 12. Ilustrasi dan Brand Mascot

## 12.1 Mascot resmi

-   Ilustrasi menggunakan maskot resmi MyRobin.
-   Sumber yang disebut: `bird-mark.png` dari dokumentasi/template
    MyRobin.
-   Maskot juga digunakan pada recruiter-web.
-   Clear space minimum: 16 px.
-   Lebar minimum: 40 px.
-   Jangan menggambar ulang atau mengubah warna burung.
-   Bangun adegan baru menggunakan komponen Mascot/Robin, shapes,
    tokens, dan Jiggicons.

## 12.2 Arah ilustrasi yang dipakai

Halaman `Robin · Canva set (in use)` menyatakan arah terpilih: -
Ilustrasi Canva AI dibuat menggunakan `bird-mark.png` resmi sebagai
referensi. - Output berupa PNG transparan. - Gunakan pada permukaan
putih atau terang. - Jika ditempatkan di atas Teal-800, letakkan pada
light card.

Aset/tema yang tercantum: 1. Robin/Hello: login, onboarding, welcome. 2.
Robin/Reviewer: review screen dan review tips. 3. Robin/Detective:
search dan no results. 4. Robin/Radar: crawler dan crawl history. 5.
Robin/Caught up: empty review queue dan success. 6. Robin/Courier: new
posts dan notifications. 7. Robin/Signal lost: error atau koneksi
terputus.

## 12.3 Alternatif ilustrasi

Terdapat eksplorasi AI-generated robin dan set Canva alternatif. Catatan
Figma menyatakan eksplorasi tersebut bukan maskot resmi dan memerlukan
persetujuan brand/marketing sebelum digunakan.

Jangan mengganti aset yang dinyatakan in-use dengan alternatif
eksplorasi tanpa persetujuan.

## 12.4 Empty state

Pedoman ilustrasi menyebut tiga varian: - All caught up. - No results. -
Error.

Aturan: - Pasangkan ilustrasi dengan Display/H3. - Gunakan satu kalimat
body text. - Maksimal dua tombol. - Pilih ilustrasi sesuai kondisi,
jangan memakai empty state untuk error.

------------------------------------------------------------------------

# 13. Perilaku Status dan Feedback

## 13.1 Review status

  Status      Makna operasional
  ----------- ----------------------------------
  Pending     Menunggu keputusan reviewer
  Valid       Dinyatakan valid
  Duplicate   Teridentifikasi sebagai duplikat
  Rejected    Ditolak

## 13.2 Crawl status

  Status    Makna operasional
  --------- -------------------
  Queued    Menunggu eksekusi
  Running   Sedang berjalan
  Success   Berhasil selesai
  Failed    Gagal

Makna final, transisi, dan aturan retry harus ditetapkan di backend.

## 13.3 Warna status

-   Red untuk Rejected, Failed, dan error.
-   Teal untuk keberhasilan.
-   Grey untuk kondisi netral atau tidak ada data baru.
-   Yellow untuk warning/perhatian sesuai semantic token.

## 13.4 Feedback aksi

Setiap aksi penting perlu memiliki feedback: - Loading/progress saat
proses berjalan. - Success setelah penyimpanan berhasil. - Error jika
operasi gagal. - Disabled state ketika aksi tidak valid. - Konfirmasi
untuk aksi destruktif jika disetujui dalam spesifikasi produk.

Desain belum menjelaskan semua toast, dialog, atau konfirmasi. Detail
tersebut harus ditetapkan melalui interaction specification.

------------------------------------------------------------------------

# 14. Responsive dan Layout

## 14.1 Target versi pertama

-   Desktop only.
-   Target frame 1440 px.
-   Pengguna bekerja menggunakan laptop.
-   Tidak ada rancangan mobile/tablet pada scope v1.

## 14.2 Aturan layout

-   Sidebar dan topbar menjadi shell konsisten.
-   Panel konten utama berwarna putih.
-   Latar aplikasi abu-abu.
-   Konten tabel dan review menggunakan ruang desktop.
-   Review detail menggunakan tiga kolom.
-   Hindari memaksakan tiga kolom review pada layar sempit tanpa
    rancangan responsive yang disetujui.

## 14.3 Responsive di luar scope

Jika aplikasi perlu digunakan pada tablet/mobile: - Buat breakpoint dan
layout baru. - Tentukan apakah review tiga kolom berubah menjadi
tab/stack. - Tentukan perilaku tabel pada layar sempit. - Jangan sekadar
mengecilkan seluruh desktop UI.

------------------------------------------------------------------------

# 15. Kebutuhan Fungsional

  -----------------------------------------------------------------------
  ID                                  Kebutuhan
  ----------------------------------- -----------------------------------
  FR-001                              Sistem menyediakan login untuk
                                      admin dan reviewer.

  FR-002                              Sistem tidak menyediakan self
                                      sign-up.

  FR-003                              Sistem menampilkan pesan login
                                      error generik.

  FR-004                              Sistem mengunci sign-in selama 15
                                      menit setelah 5 kegagalan.

  FR-005                              Sistem menampilkan Overview dengan
                                      4 KPI.

  FR-006                              Sistem menampilkan chart posts per
                                      day berdasarkan status review.

  FR-007                              Sistem menampilkan active crawl dan
                                      progress.

  FR-008                              Sistem menampilkan source health.

  FR-009                              Sistem menampilkan daftar raw
                                      posts.

  FR-010                              Sistem menyediakan status tabs dan
                                      source filter pada Raw posts.

  FR-011                              Sistem menyediakan bulk action
                                      Valid, Duplicate, dan Reject.

  FR-012                              Sistem menyediakan pagination Raw
                                      posts.

  FR-013                              Sistem menampilkan detail raw post
                                      dan pesan asli.

  FR-014                              Sistem menampilkan job details yang
                                      dapat diperiksa reviewer.

  FR-015                              Sistem menampilkan similar posts
                                      dan history jika data tersedia.

  FR-016                              Sistem menyediakan keputusan Valid,
                                      Duplicate, dan Reject.

  FR-017                              Sistem menyediakan shortcut V, D,
                                      dan R pada Review.

  FR-018                              Sistem menampilkan empty state
                                      ketika antrean review kosong.

  FR-019                              Sistem menyediakan halaman Crawl
                                      history.

  FR-020                              Sistem membatasi satu crawl aktif
                                      pada satu waktu.

  FR-021                              Sistem menonaktifkan Run crawl
                                      ketika run aktif.

  FR-022                              Sistem menampilkan tabel riwayat
                                      crawl.

  FR-023                              Sistem menampilkan status queued,
                                      running, success, dan failed.

  FR-024                              Sistem menyamarkan nomor telepon
                                      pada list dan form.

  FR-025                              Sistem menyediakan Published Jobs
                                      untuk list, edit, dan archive pada
                                      rancangan lanjutan.

  FR-026                              Sistem menyediakan Export CSV
                                      dengan pemilihan range dan kolom
                                      pada rancangan lanjutan.

  FR-027                              Sistem menyediakan CMS Accounts
                                      untuk admin pada rancangan
                                      lanjutan.
  -----------------------------------------------------------------------

FR-025 sampai FR-027 belum memiliki layar final dan perlu spesifikasi
tambahan.

------------------------------------------------------------------------

# 16. Kebutuhan Non-Fungsional

  -----------------------------------------------------------------------
  ID                                  Kebutuhan
  ----------------------------------- -----------------------------------
  NFR-001                             UI konsisten dengan MyRobin Design
                                      System.

  NFR-002                             Target layout desktop 1440 px untuk
                                      v1.

  NFR-003                             Konten pesan dan data lowongan
                                      tetap menggunakan Bahasa Indonesia.

  NFR-004                             UI CMS menggunakan Bahasa Inggris.

  NFR-005                             Nomor telepon dimasking pada list
                                      dan form.

  NFR-006                             Error login tidak membocorkan
                                      apakah email atau password yang
                                      salah.

  NFR-007                             Crawl error notes tidak memuat
                                      konten pesan atau nomor kontak.

  NFR-008                             Satu crawl aktif maksimal pada satu
                                      waktu, ditegakkan di backend.

  NFR-009                             Status dibedakan dengan label/ikon,
                                      tidak hanya warna.

  NFR-010                             Data contoh pada desain tidak
                                      digunakan sebagai data produksi.

  NFR-011                             Akses fitur dibatasi berdasarkan
                                      role/permission.

  NFR-012                             Perubahan review dan crawl harus
                                      dapat ditelusuri.
  -----------------------------------------------------------------------

------------------------------------------------------------------------

# 17. Rekomendasi Struktur Implementasi

Bagian ini merupakan turunan implementasi, bukan struktur kode yang
ditetapkan oleh Figma.

## 17.1 Frontend

Kelompok modul yang disarankan:

-   `auth`
-   `overview`
-   `raw-posts`
-   `review`
-   `crawl-history`
-   `published-jobs` (setelah spesifikasi tersedia)
-   `export` (setelah spesifikasi tersedia)
-   `cms-accounts` (setelah spesifikasi tersedia)
-   `settings` (setelah spesifikasi tersedia)

Komponen reusable: - AppSidebar - AppTopbar - PageHeader - Button -
StatusPill - StatCard - SearchBar - Checkbox - Avatar - TextField -
Tabs - DataTable - Pagination - EmptyState - ErrorState -
CrawlProgress - SourceHealthRow - RawPostRow - CrawlRunRow

## 17.2 Backend/API

Kelompok layanan yang disarankan: - Authentication and session. - User
and role management. - Raw post query/review. - Job post publication. -
Crawl orchestration. - Crawl run monitoring. - Source health
aggregation. - Similarity lookup. - CSV export.

Endpoint dan kontrak payload belum ditetapkan oleh desain. Buat API
contract terpisah sebelum frontend dan backend dikembangkan paralel.

## 17.3 Prinsip pemisahan tanggung jawab

-   UI tidak menjadi sumber kebenaran status.
-   Backend memvalidasi semua keputusan review.
-   Backend menegakkan batas satu crawl aktif.
-   Database menjaga konsistensi promosi raw post menjadi job post.
-   Worker crawler tidak bergantung pada browser yang sedang terbuka.
-   UI mengambil progress dari sumber status backend yang konsisten.
-   Error teknis lengkap disimpan di server log dengan akses terbatas.

------------------------------------------------------------------------

# 18. Rencana Pengujian

## 18.1 Login

-   [ ] Login berhasil dengan akun aktif.
-   [ ] Login gagal menampilkan pesan generik.
-   [ ] Lima kegagalan memicu lockout 15 menit.
-   [ ] Akun nonaktif tidak dapat login.
-   [ ] Tidak ada halaman self sign-up.
-   [ ] Password tidak pernah ditampilkan sebagai teks biasa.

## 18.2 Overview

-   [ ] Empat KPI tampil.
-   [ ] Nilai KPI berasal dari data aktual.
-   [ ] Grafik menampilkan empat status review.
-   [ ] Active crawl menampilkan run yang benar.
-   [ ] Source health membedakan success, no new posts, dan failed.
-   [ ] Kondisi data kosong tidak merusak layout.

## 18.3 Raw Posts

-   [ ] Daftar raw post tampil.
-   [ ] Filter status bekerja.
-   [ ] Filter source bekerja.
-   [ ] Pencarian bekerja.
-   [ ] Pagination bekerja.
-   [ ] Nomor kontak dimasking.
-   [ ] Seleksi satu dan banyak row bekerja.
-   [ ] Bulk action memproses item yang benar.
-   [ ] No-results state muncul ketika tidak ada kecocokan.
-   [ ] Menghapus filter dapat mengembalikan hasil yang relevan.

## 18.4 Review

-   [ ] Raw text tampil utuh sesuai data yang disimpan.
-   [ ] Source, message ID, dan crawl ID benar.
-   [ ] Poster tampil jika tersedia.
-   [ ] OCR state tampil sesuai status pemrosesan.
-   [ ] Job details terisi dengan data yang sesuai.
-   [ ] Reviewer dapat mengoreksi field yang diizinkan.
-   [ ] Similar posts mengarah ke data yang benar.
-   [ ] History menampilkan event yang benar.
-   [ ] Valid mengubah status dan mempromosikan data sesuai aturan.
-   [ ] Duplicate menandai data sesuai aturan.
-   [ ] Reject menandai data sesuai aturan.
-   [ ] Shortcut V/D/R bekerja dan tidak mengganggu input field.
-   [ ] Klik berulang tidak membuat duplikasi data.
-   [ ] Queue empty state tampil saat antrean kosong.

## 18.5 Crawl History

-   [ ] Run baru dapat dimulai ketika tidak ada run aktif.
-   [ ] Run baru ditolak backend ketika run lain aktif.
-   [ ] Tombol Run crawl disabled saat run aktif.
-   [ ] Active run banner menampilkan progress aktual.
-   [ ] Tabel menampilkan semua kolom.
-   [ ] Tab status bekerja.
-   [ ] Status queued/running/success/failed konsisten.
-   [ ] Error load dibedakan dari run failed.
-   [ ] Notes tidak mengandung isi pesan atau nomor telepon.

## 18.6 Privasi dan keamanan

-   [ ] Nomor telepon dimasking pada list dan form.
-   [ ] Nomor penuh tidak masuk ke log aplikasi.
-   [ ] Role admin/reviewer ditegakkan di backend.
-   [ ] CMS Accounts hanya dapat diakses admin.
-   [ ] Data contoh Figma tidak masuk database produksi.
-   [ ] Export CSV menampilkan peringatan data pribadi setelah fiturnya
    dirancang.

## 18.7 Visual QA

-   [ ] Font Baloo Thambi 2, Poppins, dan Inter termuat sesuai style.
-   [ ] Warna memakai token MyRobin DS.
-   [ ] Radius memakai token.
-   [ ] Spacing memakai token.
-   [ ] Shadow memakai style Figma.
-   [ ] Ikon memakai Jiggicons.
-   [ ] Red hanya untuk rejected/failed/error.
-   [ ] Primary button menggunakan kontras yang memadai.
-   [ ] Layout desktop sesuai frame 1440 px.
-   [ ] Empty state, no-results, dan error state tidak tertukar.

------------------------------------------------------------------------

# 19. Keputusan Terbuka dan Risiko

Bagian ini harus dibahas bersama product owner, mentor, designer, dan
engineer sebelum scope dikunci.

## 19.1 Pertanyaan terbuka yang tertulis di Figma Plan

1.  Apakah crawl dijalankan per source atau satu run untuk semua source?
    -   Contoh desain menggunakan satu run untuk semua source.
    -   Source health tetap ditampilkan per source.
2.  Apakah crawl perlu dijadwalkan pada 06:00 dan 18:00, atau hanya
    manual dari CMS?
    -   Contoh layar menunjukkan next scheduled run 18:00.
    -   Ini belum membuktikan jadwal tersebut final.
3.  Siapa yang boleh menekan Run crawl?
    -   Semua reviewer atau admin saja?
    -   Belum diputuskan.
4.  Apakah poster perlu OCR pada halaman Review di v1?
    -   State desain menunjukkan OCR not run yet.
    -   Kebijakan OCR v1 belum diputuskan.

## 19.2 Keputusan yang sudah dinyatakan di Plan

-   Nama produk: Robin Radar.
-   Tanggal keputusan nama: 16 Desember 2026.
-   Repository dapat tetap bernama `bluecollar-job-cms`.
-   Target pengguna admin dan reviewer.
-   Target perangkat laptop, desktop only untuk v1.
-   Target desain 1440 px.
-   UI English, konten lowongan Bahasa Indonesia.
-   Hanya satu workspace.
-   Global search shortcut menggunakan Ctrl+K.

## 19.3 Risiko produk dan teknis

  -----------------------------------------------------------------------
  Risiko                  Dampak                  Tindakan
  ----------------------- ----------------------- -----------------------
  Batas satu crawl hanya  Dua run dapat berjalan  Enforce lock di
  diterapkan di UI        bersamaan               backend/database

  Data raw dan published  Audit dan deduplication Pisahkan
  tercampur               sulit                   raw_job_postings dan
                                                  job_posts

  Keputusan review tidak  Sulit menelusuri siapa  Simpan reviewer,
  tercatat                mengubah data           timestamp, dan history

  Similarity dianggap     Lowongan valid dapat    Jadikan rekomendasi
  keputusan otomatis      salah ditolak           sampai aturan disetujui

  Nomor telepon terbuka   Risiko privasi          Masking dan pembatasan
                                                  akses

  OCR belum diputuskan    Scope dan estimasi      Putuskan trigger,
                          berubah                 provider/model, dan
                                                  review flow

  Halaman lanjutan belum  Implementasi tidak      Selesaikan desain
  dirancang               konsisten               sebelum modul dibangun

  Error crawl tidak       Diagnosis salah         Bedakan run status dan
  terpisah dari error UI                          page load state

  Data contoh dianggap    Dashboard dan laporan   Gunakan seed/mock data
  data produksi           menyesatkan             terpisah
  -----------------------------------------------------------------------

------------------------------------------------------------------------

# 20. Daftar Pekerjaan Lanjutan

## 20.1 Product dan design

-   [ ] Selesaikan keputusan crawl per source vs all sources.
-   [ ] Selesaikan kebijakan jadwal crawl.
-   [ ] Selesaikan role yang boleh menjalankan crawl.
-   [ ] Selesaikan keputusan OCR v1.
-   [ ] Lengkapi desain Published Jobs.
-   [ ] Lengkapi desain Export CSV.
-   [ ] Lengkapi desain CMS Accounts.
-   [ ] Lengkapi desain Settings.
-   [ ] Lengkapi loading state.
-   [ ] Verifikasi detail layar Crawl history load error.
-   [ ] Tetapkan interaksi konfirmasi dan feedback untuk aksi penting.
-   [ ] Tetapkan detail global search.

## 20.2 Engineering

-   [ ] Cocokkan field UI dengan schema database yang disetujui.
-   [ ] Definisikan API contract.
-   [ ] Definisikan role dan permission.
-   [ ] Implementasikan login dan lockout.
-   [ ] Implementasikan raw post list dan filter.
-   [ ] Implementasikan review workflow.
-   [ ] Implementasikan idempotent publication.
-   [ ] Implementasikan crawl orchestration dengan single active run.
-   [ ] Implementasikan progress dan source health.
-   [ ] Implementasikan audit history.
-   [ ] Implementasikan masking nomor kontak.
-   [ ] Implementasikan error handling dan logging aman.

## 20.3 QA dan handover

-   [ ] Buat test case berdasarkan bagian 18.
-   [ ] Verifikasi screenshot implementasi dengan Figma.
-   [ ] Uji semua state status.
-   [ ] Uji akses berdasarkan role.
-   [ ] Uji data kosong dan error.
-   [ ] Uji keamanan data kontak.
-   [ ] Dokumentasikan keputusan terbuka yang telah diselesaikan.

------------------------------------------------------------------------

# 21. Referensi Struktur Figma

File yang digunakan: `Blue-Collar-CMS · Desain v1--Copy-`

**Tautan langsung:** https://www.figma.com/design/z0eNFnuX6Dgo0cdKiGmVPo/Blue-Collar-CMS-%C2%B7-Desain-v1--Copy-?node-id=0-1&t=e727xcWXEmea40DR-1

  -----------------------------------------------------------------------
  Halaman Figma                       Konten
  ----------------------------------- -----------------------------------
  `00 · Plan`                         Goal, design rationale, page map,
                                      data sources, security rules, open
                                      questions, next steps

  `01 · Foundations`                  Color palette, typography, radius,
                                      spacing, shadows, Jiggicons

  `02 · Components`                   Button, Status Pill, Nav Item, Stat
                                      Card, Checkbox, Text Field, Tab,
                                      status badge alternatives

  `03 · Illustrations`                Official mascot, empty state,
                                      illustration alternatives, selected
                                      Canva set

  `04 · Screens`                      Login, Overview, Raw posts, Review,
                                      Crawl history,
                                      empty/no-results/error states

  `05 · Alt · Reference style`        Alternative component and screen
                                      explorations
  -----------------------------------------------------------------------

## 21.1 Catatan tentang halaman alternatif

Halaman `05 · Alt · Reference style` memuat eksplorasi alternatif
komponen dan layar. Halaman tersebut berguna sebagai referensi
perbandingan, tetapi tidak otomatis menggantikan desain utama pada
`04 · Screens`.

Implementasi harus menjadikan: - `01 · Foundations` sebagai sumber token
visual. - `02 · Components` sebagai sumber komponen utama. -
`03 · Illustrations` sebagai sumber ilustrasi yang dipilih. -
`04 · Screens` sebagai sumber layout layar utama. - `00 · Plan` sebagai
sumber tujuan, scope, data mapping, dan keputusan terbuka.

------------------------------------------------------------------------

# 22. Batas Kelengkapan dan Validasi Dokumen

Dokumen ini disusun dari struktur halaman dan metadata Figma yang
berhasil dibaca. Seluruh enam halaman utama telah diidentifikasi.
Struktur layar Login, Overview, Raw posts, Review detail, Review queue
empty, dan Raw posts no results telah diperiksa. Frame Crawl history
load error teridentifikasi, tetapi detail internalnya belum dapat
diverifikasi karena batas pemanggilan Figma MCP pada sesi pemeriksaan.

Beberapa nilai detail visual, seperti konfigurasi numerik shadow, dan
beberapa label/angka di dalam instance komponen, harus diambil langsung
dari Figma saat implementasi. Dokumen ini sengaja tidak mengarang nilai
yang tidak terbaca.

**Dokumen ini adalah spesifikasi desain dan kebutuhan produk turunan
Figma, bukan pengganti PRD, SRS, API contract, database schema, atau
security design yang telah disetujui.** Sebelum coding final, lakukan
review silang dengan schema repository dan keputusan product owner.

------------------------------------------------------------------------

## Riwayat Versi

  -----------------------------------------------------------------------
  Versi                               Perubahan
  ----------------------------------- -----------------------------------
  1.0                                 Penyusunan spesifikasi berdasarkan
                                      file Figma duplikat Robin Radar /
                                      Blue Collar CMS.

  -----------------------------------------------------------------------
