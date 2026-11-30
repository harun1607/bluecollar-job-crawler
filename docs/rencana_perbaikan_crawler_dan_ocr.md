# Rencana Perbaikan Crawler dan Implementasi OCR

**Proyek:** `bluecollar-job-crawler`\
**Dokumen:** Rencana Perbaikan dan Pengembangan OCR\
**Tanggal penyusunan:** 28 November 2026\
**Target penyelesaian:** 2 Desember 2026\
**Status:** Draft perencanaan untuk ditinjau

------------------------------------------------------------------------

## 1. Latar Belakang

Hasil crawling saat ini menunjukkan bahwa proses pengambilan pesan
Telegram sudah berjalan dan sistem berhasil menghasilkan data dalam
format CSV. Sistem juga menyimpan `raw_text`, sehingga isi pesan masih
dapat diperiksa ketika hasil ekstraksi belum tepat.

Namun, hasil crawling belum cukup bersih untuk langsung digunakan
sebagai dataset. Masalah utama yang ditemukan meliputi:

1.  Ekstraksi `title` dan `company_name` sering mengambil potongan
    kalimat yang salah.
2.  Klasifikasi kategori masih menghasilkan beberapa kategori yang tidak
    sesuai dengan posisi pekerjaan.
3.  Ekstraksi lokasi kadang mengambil nama gedung, merek, atau frasa
    lain sebagai kota.
4.  Ekstraksi gaji belum konsisten membedakan gaji pokok, bonus,
    insentif, dan periode pembayaran.
5.  Sebagian informasi lowongan berada di dalam gambar atau dokumen,
    bukan di teks pesan Telegram.
6.  Sistem belum memiliki proses OCR untuk membaca teks dari gambar.
    Akibatnya, informasi lowongan yang hanya tersedia dalam gambar tidak
    dapat diekstrak.

Dokumen ini menetapkan rencana perbaikan pipeline ekstraksi dan
penambahan OCR. Fokusnya adalah menghasilkan sistem yang cukup stabil,
dapat diuji, dan sesuai dengan waktu pengerjaan proyek magang.

## 2. Tujuan

Rencana ini memiliki tujuan berikut:

-   Meningkatkan ketepatan ekstraksi informasi lowongan dari teks
    Telegram.
-   Menambahkan OCR agar crawler dapat membaca teks dari gambar
    lowongan.
-   Menangani pesan yang berisi teks, gambar, atau gabungan teks dan
    gambar.
-   Mempertahankan sumber asli agar setiap hasil ekstraksi dapat
    ditelusuri.
-   Mengurangi kesalahan klasifikasi dan ekstraksi melalui validasi
    serta pengujian.
-   Menjaga agar hasil tetap dapat disimpan ke CSV dan disiapkan untuk
    PostgreSQL.
-   Menghindari perubahan besar yang tidak realistis untuk tenggat 2
    Desember 2026.

## 3. Ruang Lingkup

### 3.1 Termasuk dalam ruang lingkup

1.  Perbaikan ekstraksi teks Telegram yang sudah tersedia.
2.  Deteksi media pada pesan Telegram.
3.  Pengunduhan gambar yang relevan dengan lowongan.
4.  OCR untuk membaca teks pada gambar.
5.  Penggabungan teks pesan dan teks hasil OCR sebagai bahan ekstraksi.
6.  Penyimpanan metadata sumber dan hasil OCR.
7.  Validasi hasil ekstraksi.
8.  Pengujian dengan contoh pesan teks dan gambar.
9.  Penyesuaian output CSV agar informasi OCR dapat ditelusuri.

### 3.2 Di luar ruang lingkup tahap ini

-   OCR untuk video secara langsung.
-   Analisis visual kompleks untuk memahami desain poster atau objek
    nonteks.
-   Ekstraksi otomatis dari seluruh situs job portal.
-   Penggunaan model AI berbayar sebagai komponen wajib.
-   Sistem human-review berbasis dashboard.
-   Jaminan bahwa semua gambar dengan kualitas rendah dapat dibaca
    sempurna.
-   Penerapan production-scale dengan distributed worker dan antrean
    pesan.

Fitur di luar ruang lingkup dapat menjadi pengembangan berikutnya
setelah kebutuhan inti selesai.

## 4. Temuan Awal dan Prioritas Perbaikan

Berdasarkan pemeriksaan hasil crawling sebanyak 328 baris, beberapa
kolom masih memiliki tingkat keterisian rendah atau hasil yang tidak
akurat.

  -----------------------------------------------------------------------
  Area                    Kondisi yang ditemukan  Prioritas
  ----------------------- ----------------------- -----------------------
  Pengambilan pesan       Sudah menghasilkan data Rendah
  Telegram                dan menyimpan teks asli 

  `title` dan posisi      Beberapa nilai berisi   Sangat tinggi
                          kata seperti "Yang      
                          Dilamar", "SEGERA!",    
                          atau potongan kalimat   

  `company_name`          Sering berisi instruksi Sangat tinggi
                          pengiriman CV atau      
                          potongan isi pesan      

  `category`              Beberapa posisi masuk   Tinggi
                          ke kategori yang tidak  
                          sesuai                  

  Lokasi                  Nama gedung, merek, dan Tinggi
                          frasa umum kadang       
                          dianggap sebagai kota   

  Gaji                    Gaji pokok dan bonus    Menengah
                          belum selalu dibedakan  

  Kontak                  Sebagian pesan tidak    Menengah
                          memiliki kontak yang    
                          dapat diekstrak         

  OCR                     Belum tersedia,         Sangat tinggi
                          sehingga teks dalam     
                          gambar belum diproses   

  Deduplication           Hash tidak menunjukkan  Menengah
                          duplikasi persis pada   
                          sampel, tetapi belum    
                          menjamin deduplikasi    
                          semantik                

  Checkpoint dan output   Perlu pemeriksaan agar  Tinggi
                          pesan gagal tidak       
                          terlewati dan file      
                          harian tidak tertimpa   
  -----------------------------------------------------------------------

Prioritas ditentukan berdasarkan dampak terhadap kelengkapan dan
ketepatan dataset, serta risiko kehilangan data.

## 5. Rancangan Pipeline Setelah Perbaikan

Pipeline yang direncanakan:

``` text
Telegram Source
      |
      v
Collect Messages
      |
      v
Detect Message Content
      |
      +------------------------------+
      |                              |
      v                              v
Extract Telegram Text          Detect Media
      |                              |
      |                              v
      |                         Download Image
      |                              |
      |                              v
      |                         Validate Image
      |                              |
      |                              v
      |                             OCR
      |                              |
      +---------------+--------------+
                      |
                      v
             Combine Text Sources
                      |
                      v
               Job Detection
                      |
                      v
            Position Extraction
                      |
                      v
             Company Extraction
                      |
                      v
          Category Classification
                      |
                      v
              Location Extraction
                      |
                      v
               Salary Extraction
                      |
                      v
               Contact Extraction
                      |
                      v
                  Validation
                      |
          +-----------+-----------+
          |           |           |
          v           v           v
       Accepted     Review      Rejected
          |           |           |
          +-----------+-----------+
                      |
                      v
             CSV / PostgreSQL
```

### 5.1 Prinsip pemrosesan

-   Teks asli Telegram tetap menjadi sumber data utama.
-   OCR menjadi sumber teks tambahan, bukan pengganti `raw_text`.
-   Sistem menyimpan asal teks, sehingga hasil ekstraksi dapat
    ditelusuri ke teks pesan atau teks gambar.
-   OCR tidak otomatis membuat sebuah pesan menjadi lowongan. Hasil OCR
    tetap harus melewati job detection dan validasi.
-   Jika OCR gagal, proses pesan tetap dapat berlanjut menggunakan teks
    Telegram.
-   Jika satu pesan berisi beberapa posisi, sistem perlu mendukung lebih
    dari satu hasil posisi dari satu pesan sumber.

## 6. Rencana Implementasi OCR

### 6.1 Tujuan OCR

OCR (*Optical Character Recognition*) adalah proses membaca karakter
dari gambar dan mengubahnya menjadi teks. Dalam proyek ini, OCR
digunakan untuk membaca poster lowongan kerja, flyer rekrutmen, dan
gambar lain yang menyertakan informasi pekerjaan.

Contoh informasi yang diharapkan dapat dibaca:

-   Nama perusahaan.
-   Posisi yang dibuka.
-   Lokasi penempatan.
-   Kualifikasi.
-   Rentang gaji jika tercantum.
-   Kontak atau instruksi melamar.

OCR hanya menghasilkan teks. OCR tidak otomatis memahami struktur
informasi tersebut. Hasilnya tetap perlu diproses oleh extractor dan
validator.

### 6.2 Jenis media tahap pertama

  -----------------------------------------------------------------------
  Jenis media                         Perlakuan tahap pertama
  ----------------------------------- -----------------------------------
  JPG / JPEG                          Diproses dengan OCR

  PNG                                 Diproses dengan OCR

  WEBP                                Diproses jika library dan proses
                                      konversi mendukung

  PDF                                 Ditunda atau diproses hanya jika
                                      halaman PDF dapat dikonversi
                                      menjadi gambar

  GIF                                 Tidak diproses pada tahap pertama

  Video                               Tidak diproses pada tahap pertama

  Audio                               Tidak diproses pada tahap pertama
  -----------------------------------------------------------------------

Prioritas tahap pertama adalah gambar statis. Dukungan PDF dapat
ditambahkan setelah alur gambar stabil.

### 6.3 Pilihan teknologi

Rekomendasi awal adalah menggunakan **Tesseract OCR melalui
`tesseract.js`** pada proyek TypeScript.

Alasan:

1.  Dapat digunakan dari ekosistem JavaScript/TypeScript.
2.  Dapat dijalankan secara lokal tanpa API OCR berbayar.
3.  Mendukung bahasa Indonesia melalui data bahasa yang sesuai.
4.  Cocok untuk prototipe dan kebutuhan crawling berskala terbatas.
5.  Memungkinkan hasil OCR disimpan dan diuji secara lokal.

Catatan teknis:

-   Pastikan model bahasa Indonesia (`ind`) tersedia pada konfigurasi
    runtime.
-   Uji juga kombinasi `ind+eng` karena poster lowongan sering
    menggunakan istilah bahasa Inggris.
-   Periksa ukuran paket bahasa dan waktu pemrosesan pada mesin target.
-   `tesseract.js` dapat membutuhkan sumber daya cukup besar. Batasi
    ukuran gambar dan jumlah pekerjaan OCR yang berjalan bersamaan.
-   Jangan mengasumsikan OCR akan selalu akurat. Hasilnya bergantung
    pada resolusi, kontras, kemiringan, jenis huruf, dan tata letak
    gambar.

Jika `tesseract.js` tidak memenuhi kebutuhan performa atau akurasi,
alternatifnya adalah menjalankan Tesseract CLI sebagai proses lokal.
Keputusan akhir perlu mengikuti hasil uji pada beberapa gambar nyata
dari sumber Telegram.

### 6.4 Alur OCR

1.  Collector mendeteksi apakah pesan memiliki media gambar.
2.  Sistem mengambil file gambar dari Telegram.
3.  Sistem memeriksa format, ukuran file, dan ukuran dimensi gambar.
4.  Sistem menolak file yang tidak valid atau melewati batas
    konfigurasi.
5.  Sistem menyiapkan gambar untuk OCR jika diperlukan.
6.  OCR membaca teks dengan bahasa Indonesia dan Inggris.
7.  Sistem menyimpan teks hasil OCR dan metadata proses.
8.  Sistem menggabungkan teks Telegram dan OCR untuk proses ekstraksi.
9.  Extractor mengambil informasi lowongan.
10. Validator memeriksa hasilnya dan menentukan status.

### 6.5 Pra-pemrosesan gambar

Pra-pemrosesan dapat meningkatkan hasil OCR, tetapi jangan langsung
menambahkan banyak transformasi sebelum ada hasil pengujian.

Tahap awal yang disarankan:

-   Memastikan gambar dapat dibaca.
-   Mengubah gambar ke format yang didukung.
-   Mengubah ukuran gambar yang terlalu besar dengan tetap menjaga
    rasio.
-   Mengubah gambar ke grayscale jika dibutuhkan.
-   Meningkatkan kontras jika teks terlalu samar.

Transformasi seperti thresholding, deskew, atau denoise dapat
ditambahkan jika hasil pengujian menunjukkan kebutuhan. Setiap
transformasi perlu diuji karena pemrosesan yang berlebihan justru dapat
menghilangkan detail karakter.

### 6.6 Metadata OCR

Simpan metadata minimal berikut:

  -----------------------------------------------------------------------
  Field                               Keterangan
  ----------------------------------- -----------------------------------
  `media_id`                          Identitas media dari sumber

  `message_id`                        Identitas pesan Telegram

  `media_path`                        Lokasi file gambar yang disimpan

  `media_mime_type`                   Tipe file media

  `ocr_status`                        `success`, `failed`, atau `skipped`

  `ocr_text`                          Teks hasil OCR

  `ocr_language`                      Bahasa yang digunakan, misalnya
                                      `ind+eng`

  `ocr_engine`                        Engine OCR yang digunakan

  `ocr_confidence`                    Nilai confidence jika tersedia dan
                                      dapat diinterpretasikan

  `ocr_processed_at`                  Waktu proses OCR
  -----------------------------------------------------------------------

Jangan menganggap nilai confidence dari engine sebagai probabilitas
kebenaran yang pasti. Gunakan sebagai sinyal tambahan untuk menentukan
apakah hasil perlu ditinjau.

### 6.7 Penanganan kegagalan OCR

OCR dapat gagal karena file rusak, gambar terlalu kecil, teks tidak
terbaca, atau proses kehabisan sumber daya.

Aturan yang disarankan:

-   Kegagalan OCR tidak boleh menghentikan seluruh proses crawling.
-   Simpan status kegagalan dan alasan singkatnya.
-   Tetap proses `raw_text` dari Telegram jika tersedia.
-   Jangan mengisi kolom hasil ekstraksi dengan tebakan ketika teks
    tidak terbaca.
-   Tandai pesan sebagai `review` jika gambar kemungkinan berisi
    lowongan tetapi hasil OCR tidak memadai.

## 7. Rencana Perbaikan Ekstraksi

### 7.1 Pemisahan pesan sumber dan lowongan

Satu pesan Telegram dapat memuat beberapa posisi pekerjaan. Karena itu,
model data sebaiknya membedakan:

-   **Raw message:** satu rekaman untuk satu pesan Telegram.
-   **Job posting:** satu rekaman untuk satu posisi atau lowongan yang
    berhasil diekstrak.
-   **Media/OCR result:** satu atau lebih rekaman media yang terkait
    dengan pesan sumber.

Relasi konseptual:

``` text
raw_messages 1 ----- N media_ocr_results
raw_messages 1 ----- N job_postings
```

Dengan struktur ini, satu poster yang memuat beberapa posisi tetap dapat
ditelusuri ke satu pesan sumber.

### 7.2 Perbaikan title dan posisi

Masalah: sistem kadang mengambil kata pembuka atau label umum sebagai
judul pekerjaan.

Rencana:

-   Identifikasi pola pembuka seperti `LOWONGAN`, `DIBUTUHKAN`,
    `SEGERA`, dan `WE ARE HIRING` sebagai penanda, bukan judul.
-   Prioritaskan pola posisi setelah kata seperti `posisi`,
    `dibutuhkan`, atau `lowongan untuk`.
-   Dukung daftar posisi dalam satu pesan.
-   Tolak judul yang hanya berisi kata generik.
-   Simpan teks posisi mentah sebelum normalisasi.

### 7.3 Perbaikan company name

Masalah: instruksi seperti "kirim CV melalui WhatsApp" kadang terbaca
sebagai nama perusahaan.

Rencana:

-   Jangan mengambil nama perusahaan dari pola kontak atau instruksi
    melamar.
-   Prioritaskan pola perusahaan yang didahului `PT`, `CV`, `Tbk`, atau
    frasa pengenal perusahaan.
-   Batasi panjang hasil nama perusahaan.
-   Hindari mengambil satu kalimat penuh sebagai nama perusahaan.
-   Jika tidak ditemukan dengan cukup yakin, isi `company_name` sebagai
    kosong dan tandai untuk review.

### 7.4 Perbaikan category

Rencana:

-   Klasifikasikan berdasarkan nama posisi dan konteks pekerjaan.
-   Gunakan kamus posisi dan sinonim yang eksplisit.
-   Hindari kata ambigu seperti `operator`, `admin`, `sales`, atau
    `staff` sebagai satu-satunya dasar klasifikasi.
-   Tambahkan kategori `lainnya` atau status `review` untuk hasil yang
    tidak pasti.
-   Simpan aturan klasifikasi agar mudah diuji dan diperbarui.

### 7.5 Perbaikan lokasi

Rencana:

-   Pisahkan `location_raw` dari hasil normalisasi.
-   Jangan menganggap setiap teks setelah kata `lokasi` sebagai nama
    kota.
-   Cocokkan kandidat lokasi dengan referensi wilayah administratif
    Indonesia.
-   Simpan kota dan provinsi hanya jika hasil pemetaan cukup yakin.
-   Jika hanya tersedia nama kawasan seperti Jabodetabek, simpan sebagai
    lokasi mentah atau area, bukan kota.

### 7.6 Perbaikan gaji

Rencana:

-   Bedakan gaji pokok dari bonus, komisi, tunjangan, dan insentif.
-   Jangan menganggap nilai bonus sebagai gaji pokok.
-   Dukung rentang seperti `Rp4.000.000-Rp6.000.000`.
-   Bedakan periode bulanan, harian, mingguan, per jam, dan per proyek.
-   Jika teks hanya menyebut "hingga RpX" tanpa konteks yang jelas,
    tandai untuk review.
-   Jangan mengisi `salary_min` dan `salary_max` dengan nilai yang sama
    kecuali teks memang menyatakan satu nominal tetap.

### 7.7 Perbaikan kontak dan persyaratan

-   Ekstrak nomor telepon, email, tautan, dan username sebagai jenis
    kontak yang berbeda jika skema mendukung.
-   Jangan menyamakan instruksi melamar dengan nilai `company_name`.
-   Simpan persyaratan hanya jika ditemukan pada bagian kualifikasi atau
    persyaratan.
-   Kolom kosong dapat diterima jika informasi memang tidak tercantum
    pada sumber.

## 8. Validasi dan Status Data

Setiap hasil ekstraksi perlu melewati validasi sebelum masuk ke dataset
utama.

  -----------------------------------------------------------------------
  Status                  Kriteria umum           Tindakan
  ----------------------- ----------------------- -----------------------
  `accepted`              Teridentifikasi sebagai Masuk ke output utama
                          lowongan dan field      
                          penting cukup masuk     
                          akal                    

  `review`                Kemungkinan lowongan,   Disimpan untuk
                          tetapi ada field        pemeriksaan
                          penting yang meragukan  
                          atau OCR kurang jelas   

  `rejected`              Bukan lowongan atau     Tidak masuk ke output
                          tidak memenuhi ruang    utama, tetapi alasan
                          lingkup                 penolakan dicatat
  -----------------------------------------------------------------------

Validasi minimal:

-   Pesan benar-benar mengandung informasi lowongan.
-   Posisi tidak kosong atau tidak hanya berupa kata generik.
-   Kategori sesuai dengan posisi atau ditandai untuk review.
-   Lokasi tidak berupa nama gedung atau instruksi yang salah dikenali
    sebagai kota.
-   Gaji tidak berasal dari bonus atau insentif yang salah tafsir.
-   Hasil OCR memiliki keterkaitan dengan pesan sumber.
-   Data tidak terduplikasi berdasarkan aturan deduplikasi.

**Catatan ruang lingkup:** keputusan sebelumnya menetapkan bahwa crawler
mengambil semua jenis pesan Telegram. Itu berarti proses pengambilan
pesan bersifat luas. Namun, tidak berarti semua kategori pekerjaan harus
diterima sebagai lowongan blue-collar. Aturan penerimaan perlu mengikuti
definisi ruang lingkup proyek dan ERD yang telah disepakati.

## 9. Perubahan Struktur Data dan Output

Perubahan struktur perlu dilakukan secara bertahap. Jangan mengubah
seluruh skema database hanya demi menampung satu fitur OCR.

### 9.1 Tambahan data yang disarankan

Pada tahap implementasi awal, pertimbangkan penambahan field berikut
pada output staging:

-   `media_count`
-   `ocr_status`
-   `ocr_text`
-   `ocr_language`
-   `extraction_source` dengan nilai seperti `telegram_text`, `ocr`,
    atau `combined`
-   `validation_status`
-   `validation_notes`

Jika satu pesan memiliki beberapa gambar, struktur jangka panjang yang
lebih baik adalah tabel terpisah untuk media dan hasil OCR. Jangan
menyimpan banyak hasil OCR ke satu kolom jika nantinya akan menyulitkan
relasi dan audit.

### 9.2 Prinsip penyimpanan

-   Pertahankan `raw_text` tanpa modifikasi.
-   Simpan `ocr_text` secara terpisah.
-   Simpan file gambar atau referensi path-nya sesuai kebijakan
    penyimpanan proyek.
-   Simpan `source_url` dan `source_post_id`.
-   Jangan menimpa hasil crawling sebelumnya tanpa mekanisme versi atau
    backup.
-   Pastikan CSV dan PostgreSQL menggunakan definisi field yang
    konsisten.

Penambahan field harus diselaraskan dengan SRS, SLS, dan ERD. Jika ERD
saat ini belum memiliki entitas media atau hasil OCR, dokumentasikan
perubahan yang diperlukan sebelum mengubah skema.

## 10. Rencana Pengujian

Pengujian harus menggunakan contoh data nyata yang sudah disimpan, bukan
hanya membuat pesan buatan yang terlalu mudah. Siapkan sampel berlabel
yang berisi hasil yang diharapkan.

### 10.1 Dataset uji minimum

  -----------------------------------------------------------------------
  Jenis sampel                        Target uji
  ----------------------------------- -----------------------------------
  Pesan teks tanpa gambar             Memastikan perilaku lama tetap
                                      berjalan

  Pesan teks dengan satu gambar       Memastikan teks pesan dan OCR
                                      digabung dengan benar

  Pesan gambar tanpa caption          Memastikan OCR dapat menjadi sumber
                                      teks

  Gambar dengan beberapa posisi       Memastikan lebih dari satu posisi
                                      dapat diekstrak

  Gambar dengan teks kecil atau buram Memastikan sistem menangani hasil
                                      OCR yang buruk

  Gambar tanpa informasi lowongan     Memastikan sistem tidak membuat
                                      lowongan palsu

  Pesan dengan rentang gaji           Memastikan nilai minimum dan
                                      maksimum benar

  Pesan dengan bonus/insentif         Memastikan bonus tidak salah
                                      dianggap gaji pokok

  Pesan dengan lokasi kawasan         Memastikan kawasan tidak salah
                                      dianggap kota
  -----------------------------------------------------------------------

### 10.2 Metrik evaluasi

Gunakan pemeriksaan manual pada sampel yang sudah diberi label.

-   **OCR readability:** apakah teks penting terbaca.
-   **Position accuracy:** apakah posisi yang diekstrak sesuai sumber.
-   **Company accuracy:** apakah nama perusahaan sesuai sumber.
-   **Category accuracy:** apakah kategori sesuai posisi.
-   **Location accuracy:** apakah kota dan provinsi benar.
-   **Salary accuracy:** apakah nominal dan periode benar.
-   **False positive:** data yang diterima sebagai lowongan padahal
    bukan.
-   **False negative:** lowongan yang gagal terdeteksi.

Jangan mengklaim persentase akurasi tanpa dataset berlabel dan
perhitungan yang jelas. Jumlah field terisi tidak sama dengan tingkat
akurasi.

### 10.3 Regression test

Setelah perbaikan:

1.  Jalankan pipeline pada sampel yang sama dengan baseline.
2.  Bandingkan hasil lama dan baru.
3.  Pastikan perbaikan tidak merusak pesan teks yang sebelumnya
    berhasil.
4.  Periksa pesan yang berubah dari `accepted` menjadi `review` atau
    sebaliknya.
5.  Simpan hasil pengujian dan contoh kegagalan untuk perbaikan
    berikutnya.

## 11. Rencana Pengerjaan dan Prioritas

Karena target proyek adalah 2 Desember 2026, pengerjaan harus
memprioritaskan fitur inti dan menghindari perluasan ruang lingkup.

  -----------------------------------------------------------------------
  Tanggal                 Fokus                   Hasil yang diharapkan
  ----------------------- ----------------------- -----------------------
  28 November 2026        Review kode dan         Daftar modul yang
                          tetapkan kontrak data   diubah, field OCR, dan
                          OCR                     sampel uji

  29 November 2026        Implementasi deteksi    Gambar Telegram dapat
                          media, unduh gambar,    diproses dan
                          dan OCR dasar           menghasilkan `ocr_text`

  30 November 2026        Integrasi OCR dengan    Teks Telegram dan OCR
                          extractor dan perbaikan dapat digunakan dalam
                          title/company           satu pipeline

  1 Desember 2026         Perbaikan kategori,     Kesalahan utama
                          lokasi, validasi, dan   berkurang dan hasil
                          regression test         dapat dibandingkan

  2 Desember 2026         Stabilitas,             Pipeline dapat
                          dokumentasi, dan demo   dijalankan, hasil
                                                  tersimpan, dan
                                                  keterbatasan
                                                  terdokumentasi
  -----------------------------------------------------------------------

Tanggal tersebut adalah target kerja, bukan jaminan bahwa semua fitur
lanjutan selesai.

### 11.1 Prioritas wajib

1.  OCR gambar JPG/PNG.
2.  Deteksi dan pengunduhan media Telegram.
3.  Penyimpanan `ocr_text` dan status OCR.
4.  Integrasi teks OCR ke proses ekstraksi.
5.  Perbaikan ekstraksi posisi dan perusahaan.
6.  Validasi agar OCR buruk tidak menghasilkan data palsu.
7.  Pengujian terhadap sampel nyata.
8.  Menjaga output CSV yang lama sebagai baseline.

### 11.2 Prioritas jika waktu mencukupi

-   Dukungan WEBP jika belum tersedia secara langsung.
-   Pra-pemrosesan gambar tambahan.
-   Dukungan PDF.
-   Penyempurnaan deduplikasi semantik.
-   Integrasi penuh PostgreSQL jika belum tersambung.
-   Pemrosesan paralel dengan batas concurrency.

### 11.3 Tidak dikerjakan sebelum tenggat

-   OCR video.
-   Dashboard review.
-   Model machine learning khusus.
-   Arsitektur distributed processing.
-   Integrasi banyak job portal.
-   Optimasi skala besar tanpa kebutuhan terukur.

## 12. Rekomendasi Struktur Modul TypeScript

Nama file berikut merupakan usulan. Sesuaikan dengan struktur repo
aktual sebelum membuat file baru agar tidak menduplikasi fungsi yang
sudah ada.

``` text
src/
├── sources/
│   └── telegram.ts
├── media/
│   ├── media-downloader.ts
│   ├── media-validator.ts
│   └── image-preprocessor.ts
├── ocr/
│   ├── ocr-service.ts
│   └── ocr-types.ts
├── extraction/
│   ├── text-combiner.ts
│   ├── job-detector.ts
│   ├── position-extractor.ts
│   ├── company-extractor.ts
│   ├── category-classifier.ts
│   ├── location-extractor.ts
│   └── salary-extractor.ts
├── validation/
│   └── ...
└── index.ts
```

Tanggung jawab modul:

  -----------------------------------------------------------------------
  Modul                               Tanggung jawab
  ----------------------------------- -----------------------------------
  `telegram.ts`                       Mengambil pesan dan metadata media
                                      dari Telegram

  `media-downloader.ts`               Mengunduh media ke penyimpanan
                                      lokal

  `media-validator.ts`                Memeriksa format, ukuran, dan
                                      validitas file

  `image-preprocessor.ts`             Menyiapkan gambar sebelum OCR

  `ocr-service.ts`                    Menjalankan engine OCR

  `text-combiner.ts`                  Menggabungkan teks Telegram dan OCR
                                      tanpa menghilangkan sumber

  `job-detector.ts`                   Menentukan apakah pesan mengandung
                                      lowongan

  `position-extractor.ts`             Mengambil satu atau lebih posisi

  `company-extractor.ts`              Mengambil nama perusahaan

  `category-classifier.ts`            Menentukan kategori berdasarkan
                                      posisi dan aturan

  `location-extractor.ts`             Mengambil dan menormalisasi lokasi

  `salary-extractor.ts`               Mengambil nominal, rentang, dan
                                      periode gaji
  -----------------------------------------------------------------------

Jangan membuat semua modul sekaligus. Mulai dari modul yang belum
tersedia dan pertahankan modul lama yang masih layak digunakan.

## 13. Risiko dan Mitigasi

  -----------------------------------------------------------------------
  Risiko                  Dampak                  Mitigasi
  ----------------------- ----------------------- -----------------------
  Gambar buram atau       OCR menghasilkan teks   Tandai `review`, jangan
  resolusi rendah         tidak lengkap           menebak

  OCR lambat              Durasi crawling         Batasi ukuran gambar
                          meningkat               dan concurrency

  File media rusak        Proses OCR gagal        Validasi file dan
                                                  tangani error per pesan

  Unduhan gagal           Gambar tidak dapat      Simpan status unduhan
                          diproses                dan lanjutkan pesan
                                                  lain

  Teks OCR salah          Field hasil ekstraksi   Simpan `ocr_text`,
                          keliru                  validasi, dan
                                                  regression test

  File media terlalu      Memori dan disk         Terapkan batas ukuran
  besar                   terpakai berlebihan     dan kebijakan retensi

  Perubahan skema tidak   CSV dan PostgreSQL      Tetapkan kontrak data
  sinkron                 berbeda                 sebelum implementasi

  Perbaikan regex merusak Regresi ekstraksi       Gunakan dataset
  hasil lama                                      baseline dan regression
                                                  test

  Checkpoint maju         Pesan tidak diproses    Periksa strategi
  melewati pesan gagal    ulang                   checkpoint dan tandai
                                                  pesan gagal

  Output tertimpa         Data hasil crawl hilang Gunakan penamaan output
                                                  aman dan backup
  -----------------------------------------------------------------------

## 14. Kriteria Selesai

Pekerjaan tahap ini dapat dianggap selesai jika:

-   [ ] Crawler tetap dapat memproses pesan teks tanpa gambar.
-   [ ] Crawler dapat mendeteksi pesan yang memiliki gambar.
-   [ ] Crawler dapat mengunduh gambar yang didukung.
-   [ ] OCR dapat menghasilkan teks dari gambar JPG/PNG yang layak
    dibaca.
-   [ ] Kegagalan OCR tidak menghentikan seluruh crawling.
-   [ ] `ocr_text` dan status OCR dapat ditelusuri ke pesan sumber.
-   [ ] Teks Telegram dan OCR dapat digunakan oleh extractor.
-   [ ] Ekstraksi posisi dan perusahaan sudah diuji pada sampel nyata.
-   [ ] Kategori dan lokasi tidak dipaksakan ketika hasilnya tidak
    yakin.
-   [ ] Data yang meragukan dapat ditandai `review`.
-   [ ] Hasil lama tetap tersedia sebagai baseline.
-   [ ] Regression test menunjukkan perilaku pesan teks lama tidak
    rusak.
-   [ ] Dokumentasi cara menjalankan crawler dan OCR sudah diperbarui.

## 15. Keputusan Teknis yang Perlu Dikunci Sebelum Implementasi

Sebelum mengubah kode, tim perlu mengunci keputusan berikut:

1.  **Penyimpanan file gambar:** apakah gambar disimpan permanen di
    folder data atau hanya sementara selama proses OCR? Rekomendasi
    awal: simpan secara lokal dengan batas retensi yang jelas,
    setidaknya selama tahap pengembangan dan evaluasi.
2.  **Batas ukuran gambar:** tentukan batas maksimum berdasarkan
    kapasitas mesin. File yang melewati batas diberi status `skipped`
    atau `review`.
3.  **Bahasa OCR:** mulai dengan `ind+eng`, lalu ukur hasilnya pada
    sampel aktual.
4.  **Output OCR:** simpan teks OCR terpisah dari `raw_text`.
5.  **Satu pesan dengan banyak posisi:** satu pesan sumber dapat
    menghasilkan beberapa job posting.
6.  **Kebijakan lowongan:** tentukan kategori pekerjaan yang diterima
    sebagai target blue-collar. Mengambil semua pesan tidak berarti
    menerima semua jenis pekerjaan.
7.  **Integrasi database:** pastikan penambahan media dan OCR sesuai ERD
    serta target penyimpanan CSV dan PostgreSQL.

## 16. Penutup

Fokus utama pengembangan adalah memperbaiki kualitas data dari sumber
yang sudah tersedia dan menambahkan kemampuan membaca gambar. OCR akan
menambah cakupan informasi, tetapi tidak otomatis menyelesaikan masalah
ekstraksi. Hasil OCR tetap dapat mengandung kesalahan dan harus melewati
proses ekstraksi serta validasi.

Dengan tenggat 2 Desember 2026, pendekatan yang paling realistis adalah
menyelesaikan OCR dasar untuk JPG/PNG, mengintegrasikannya dengan
pipeline TypeScript, memperbaiki ekstraksi posisi dan perusahaan, lalu
menjalankan pengujian regresi. Fitur lanjutan dapat masuk ke backlog
setelah alur utama stabil.
