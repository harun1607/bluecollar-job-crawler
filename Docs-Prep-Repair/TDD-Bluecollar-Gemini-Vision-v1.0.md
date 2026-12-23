# Technical Design Document (TDD)
## Integrasi Gemini Vision sebagai Lapisan Verifikasi Ekstraksi Lowongan pada Bluecollar Job Crawler

| Atribut | Nilai |
|---|---|
| Nama proyek | Bluecollar Job Crawler |
| Dokumen | Technical Design Document (TDD) |
| Versi dokumen | 1.0 |
| Status | Implemented (Phase 1–5) — benchmark Phase 4 selesai 22 Des 2026 |
| Tanggal | 16 Desember 2026 (diperbarui 22 Desember 2026) |
| Repository yang ditinjau | `harun1607/bluecollar-job-crawler` |
| Branch acuan | `main` pada saat pemeriksaan |
| Tujuan | Integrasi Gemini Vision sebagai lapisan verifikasi ekstraksi data lowongan |
| Implementasi | Terimplementasi pada `src/ai/` dan `src/extraction/` (Phase 1–5). Benchmark shadow mode sudah dijalankan (12 item, `gemini-3.5-flash-lite`, hasil di §17.4), jadi mode default tetap `shadow` sampai mode `active` diputuskan |

> **Penting:** Dokumen ini Mulanya merupakan rancangan teknis. Sekarang memuat campuran rancangan dan catatan implementasi: bagian 17.4, 23.1, dan 24 sudah diperbarui berdasarkan kode dan benchmark yang benar-benar dijalankan. Yang masih berupa usulan (tabel audit PostgreSQL, scheduler, mode `active`) ditandai eksplisit di §23.1 dan §24.

---

# 1. Ringkasan Eksekutif

Bluecollar Job Crawler mengambil posting lowongan kerja dari sejumlah channel Telegram, mengunduh media, menjalankan PaddleOCR melalui service Python, menggabungkan teks Telegram dan teks OCR, mengekstrak informasi lowongan, melakukan normalisasi dan validasi, lalu menghasilkan keluaran CSV.

Rancangan ini mengusulkan penambahan **Gemini Vision sebagai lapisan kedua (AI-assisted verification and extraction)**. Gemini menerima gambar asli, teks caption Telegram, hasil OCR, dan hasil ekstraksi awal. Model kemudian diminta memverifikasi informasi yang benar-benar terlihat, melengkapi field yang belum ditemukan, serta mengembalikan data terstruktur sesuai kontrak Bluecollar.

Gemini tidak menggantikan PaddleOCR, extractor, normalizer, atau validator. PaddleOCR tetap menjadi mesin OCR utama. Extractor rule-based tetap menjadi jalur ekstraksi awal. Gemini berperan sebagai pemeriksa tambahan yang dipanggil berdasarkan kebutuhan, bukan otomatis untuk semua pesan.

## 1.1 Keputusan desain utama

1. Mempertahankan Telegram Collector, PaddleOCR service, Text Combiner, Extractor, Normalizer, Validator, deduplicator, checkpoint, dan CSV writer yang sudah ada.
2. Menambahkan modul `src/ai/` untuk integrasi Gemini.
3. Menambahkan quality assessment untuk menentukan apakah Gemini perlu dipanggil.
4. Mengirim gambar asli dan konteks ekstraksi awal ke Gemini.
5. Menggunakan structured output/JSON Schema jika didukung oleh model dan SDK yang dipilih.
6. Memvalidasi respons Gemini secara lokal. JSON valid tidak otomatis berarti isi faktual.
7. Tidak mengizinkan Gemini mengarang atau menebak field yang tidak terlihat. Nilai yang tidak diketahui harus `null`.
8. Menjaga hasil OCR, hasil extractor, hasil Gemini, dan hasil final sebagai artefak yang dapat diaudit.
9. Mempertahankan validator deterministik sebagai gerbang terakhir sebelum data diterima.
10. Menyediakan mode `disabled`, `shadow`, dan `active` agar integrasi dapat diuji tanpa langsung memengaruhi hasil produksi.

## 1.2 Rekomendasi keputusan

Gunakan pola **selective multimodal verification**. Jangan mengirim seluruh gambar ke Gemini pada tahap pertama. Jalankan Gemini hanya jika hasil awal memiliki indikasi masalah, misalnya field penting kosong, teks OCR terlalu pendek, confidence rendah, atau hasil antar-sumber bertentangan.

Setelah evaluasi menunjukkan peningkatan akurasi yang terukur, cakupan pemanggilan Gemini dapat diperluas.

---

# 2. Latar Belakang dan Masalah

## 2.1 Kondisi sistem saat ini

Berdasarkan source code repository `main` yang diperiksa, sistem sudah memiliki komponen berikut:

| Komponen | Kondisi yang ditemukan | Peran |
|---|---|---|
| Telegram Collector | Ada | Mengambil pesan Telegram per channel |
| Batch retrieval | Ada | Mengambil pesan per batch API |
| Batas pesan per channel | Ada, tetapi default `0` | Membatasi jumlah pesan per run jika dikonfigurasi |
| Checkpoint Manager | Ada | Menyimpan posisi pesan terakhir yang berhasil diproses |
| Media Downloader | Ada | Mengunduh foto/dokumen yang didukung |
| Media Registry | Ada | Menggunakan hasil OCR yang tersimpan agar tidak mengulang OCR |
| PaddleOCR Engine | Ada | Mengirim gambar ke service PaddleOCR terpisah melalui HTTP |
| Text Combiner | Ada | Menggabungkan caption Telegram dan hasil OCR |
| Rule-based Extractor | Ada | Mengekstrak field lowongan dari teks |
| Normalizer | Ada | Menstandarkan format nilai |
| Validator | Ada | Menentukan `accepted`, `review`, atau `rejected` |
| Deduplicator | Ada | Mencegah posting yang sama diproses berulang |
| CSV Writer | Ada | Menulis hasil ke CSV |
| Gemini Vision | Belum ditemukan | Komponen baru yang direncanakan |
| Scheduler/Cron | Tidak ditemukan pada script `package.json` | Penjadwalan perlu dikonfigurasi di lingkungan deployment |

Catatan teknis: `src/ocr/engines/paddle.engine.ts` menunjukkan PaddleOCR berjalan sebagai service HTTP terpisah, dengan URL default `http://localhost:8001`. Jadi, integrasi Gemini sebaiknya tidak mengubah kontrak `OcrEngine` atau menggabungkan tanggung jawab Gemini ke dalam PaddleOCR engine.

## 2.2 Masalah yang ingin diselesaikan

OCR konvensional dapat membaca teks, tetapi hasilnya dipengaruhi oleh kualitas gambar, ukuran font, resolusi, rotasi, tata letak, kontras, variasi bahasa, dan elemen visual.

Contoh masalah:
- Teks kecil atau buram tidak terbaca.
- Baris teks terpotong atau urutannya salah.
- Nama perusahaan terbaca tidak lengkap.
- Lokasi dan posisi pekerjaan tertukar.
- Caption Telegram hanya berisi pengantar, sementara detail ada di poster.
- Extractor berbasis pola tidak menemukan field karena format posting berubah.
- Satu album Telegram dapat berisi beberapa gambar yang saling melengkapi.

Gemini Vision dapat membantu memahami konteks visual dan hubungan antarbagian poster. Namun, model generatif juga dapat salah membaca atau menghasilkan informasi yang tidak terdapat pada gambar. Karena itu, hasilnya wajib diperlakukan sebagai **candidate extraction**, bukan fakta yang langsung dipercaya.

## 2.3 Tujuan bisnis dan teknis

- Meningkatkan kelengkapan field lowongan.
- Mengurangi jumlah data yang harus diperiksa atau diperbaiki manual.
- Mengurangi kehilangan informasi yang terdapat di gambar.
- Mempertahankan jejak sumber setiap field.
- Mengontrol pemakaian API dan biaya.
- Memastikan hasil akhir tetap mengikuti kontrak data Bluecollar.
- Membuat sistem dapat dikembangkan tanpa mengikat seluruh pipeline ke satu penyedia AI.

## 2.4 Di luar ruang lingkup

Versi pertama rancangan ini tidak mencakup:
- Melatih atau fine-tuning model Gemini.
- Mengganti PaddleOCR dengan Gemini.
- Membangun CMS admin.
- Mengubah seluruh database publikasi.
- Mengambil data dari portal lowongan baru.
- Membuat model klasifikasi lowongan dari nol.
- Menjamin kebenaran informasi lowongan atau mendeteksi penipuan secara otomatis.
- Mengubah semua field database menjadi wajib.

---

# 3. Sasaran, Prinsip, dan Kriteria Keberhasilan

## 3.1 Sasaran sistem

Sistem harus dapat:
1. Mengambil pesan Telegram sesuai konfigurasi batas crawling.
2. Mengunduh media yang relevan.
3. Menghasilkan OCR awal.
4. Mengekstrak field dengan extractor yang ada.
5. Mengukur kualitas hasil awal.
6. Memanggil Gemini hanya jika kebijakan mengizinkan.
7. Memvalidasi respons Gemini.
8. Menggabungkan hasil dengan aturan yang transparan.
9. Menjalankan validator final.
10. Menulis hasil akhir dan metadata audit.
11. Melanjutkan proses dengan aman jika Gemini gagal.

## 3.2 Prinsip desain

| Prinsip | Penerapan |
|---|---|
| Separation of concerns | Gemini berada di modul `ai`, bukan di Telegram Collector atau OCR Engine |
| Backward compatibility | Pipeline lama tetap dapat berjalan ketika Gemini dimatikan |
| Fail-safe | Kegagalan Gemini tidak menghentikan crawler secara keseluruhan |
| Data provenance | Setiap nilai harus dapat ditelusuri ke caption, OCR, atau Gemini |
| Deterministic validation | Validator lokal tetap menentukan status akhir |
| No hallucinated fields | Informasi yang tidak ditemukan harus `null` |
| Idempotency | Request untuk media/post yang sama tidak perlu diulang tanpa alasan |
| Observability | Request, latency, token, error, dan keputusan routing dicatat |
| Security by default | API key dan session tidak pernah ditulis ke source code atau log |
| Schema-first | Respons AI mengikuti kontrak data yang telah ditetapkan |

## 3.3 Kriteria keberhasilan awal

Target berikut adalah **target uji yang diusulkan**, bukan hasil yang sudah dicapai.

| Metrik | Target awal |
|---|---:|
| Valid JSON dari Gemini setelah validasi/retry | ≥ 99% |
| Peningkatan field-level exact match terhadap baseline | ≥ 5 poin persentase |
| Tidak ada penambahan nilai tanpa bukti sumber pada sampel audit | 0 toleransi untuk field kritis |
| Request duplikat untuk media yang sama | 0 pada kondisi cache normal |
| Kegagalan Gemini yang menghentikan seluruh crawl | 0 |
| Kesesuaian schema final | 100% |
| Keberhasilan fallback ke pipeline lama | 100% pada test case kegagalan Gemini |

Akurasi harus dihitung pada dataset berlabel manusia. Jangan mengukur keberhasilan hanya dari jumlah field yang terisi. Model dapat meningkatkan kelengkapan dengan cara mengarang, dan itu bukan peningkatan kualitas.

---

# 4. Analisis Repository dan Dampak Perubahan

## 4.1 Alur yang sudah ada

Berdasarkan `src/index.ts`, alur pemrosesan utama saat ini secara konseptual adalah:

```text
Telegram Collector
       |
       v
Raw Telegram Messages
       |
       v
Group Telegram Albums
       |
       v
Download Media + PaddleOCR
       |
       v
Combine Caption + OCR Text
       |
       v
extractJobInfo()
       |
       v
normalizeJob()
       |
       v
validateJob()
       |
       v
Deduplication
       |
       v
Accepted / Review / Rejected
       |
       v
CSV Output
```

Alur aktual juga memiliki checkpoint, media registry, lock file, logging, dan penanganan error.

## 4.2 Titik integrasi yang disarankan

Gemini ditempatkan setelah ekstraksi awal dan quality assessment, tetapi sebelum normalisasi final dan validasi final.

```text
Telegram
   |
   v
Media + Caption
   |
   v
PaddleOCR
   |
   v
Text Combiner
   |
   v
Rule-based Extractor
   |
   v
Initial Normalization
   |
   v
Quality Assessment
   |
   +---- Tidak perlu Gemini --------------------+
   |                                             |
   +---- Perlu Gemini                            |
             |                                   |
             v                                   |
       Gemini Vision                             |
             |                                   |
             v                                   |
       Gemini Response                           |
             |                                   |
             v                                   |
       AI Response Validation                    |
             |                                   |
             v                                   |
       Field Reconciliation <--------------------+
             |
             v
       Final Normalization
             |
             v
       Existing Validator
             |
             v
       Deduplication
             |
             v
       CSV / Staging Output
```

## 4.3 Temuan penting yang memengaruhi desain

### A. `processMediaForMessage()` saat ini hanya mengembalikan teks OCR

Di `src/index.ts`, fungsi ini mengembalikan `string | null`. Path file media dan metadata media tidak dikembalikan kepada pemanggil setelah OCR selesai.

**Dampak:** Gemini membutuhkan akses ke gambar asli. Fungsi tersebut perlu diperluas atau dibuat fungsi orkestrasi media yang mengembalikan objek berisi path, media metadata, dan OCR result.

Rekomendasi: jangan mengubah return type secara diam-diam. Buat tipe baru seperti `ProcessedMedia` dan refactor pemanggil secara terkontrol.

### B. Media Registry saat ini menyimpan hasil OCR

`src/media/media-registry.ts` menyimpan `OcrResult` per `channelUsername` dan `messageId`. Registry ini belum menyimpan hasil Gemini.

**Dampak:** Tanpa cache Gemini, crawler dapat mengirim gambar yang sama ke API berulang kali ketika pesan diproses ulang.

Rekomendasi: buat `GeminiRegistry` terpisah pada versi pertama. Jangan mencampur struktur hasil AI ke dalam registry OCR karena tanggung jawab keduanya berbeda.

### C. Extractor memiliki kontrak field sendiri

`src/extractor.ts` menghasilkan field seperti `jobTitle`, `companyName`, `category`, `employmentType`, `locationCity`, `locationProvince`, `salaryMin`, `salaryMax`, `salaryPeriod`, `salaryText`, `requirements`, `applyContact`, dan `applicationDeadline`.

**Dampak:** Output Gemini harus dipetakan ke kontrak tersebut. Jangan membuat field baru hanya karena model mampu mengeluarkannya.

### D. Normalizer memiliki prinsip tidak mengarang nilai

Komentar di `src/normalizer.ts` menyatakan bahwa normalizer tidak boleh mengisi nilai null dengan asumsi dan hanya membersihkan format.

**Dampak:** Prinsip ini harus berlaku juga pada Gemini. Model boleh mengusulkan nilai, tetapi tidak boleh mengisi informasi yang tidak didukung bukti.

### E. Validator adalah gerbang final

`src/validator.ts` menentukan `accepted`, `review`, atau `rejected`. Gemini tidak boleh menentukan status final sendiri.

**Dampak:** Semua data hasil rekonsiliasi tetap harus melewati `validateJob()`.

### F. Batch size tidak sama dengan batas total pesan

`CRAWLER_BATCH_SIZE` mengatur jumlah pesan dalam satu request pengambilan data Telegram. `CRAWLER_MAX_MESSAGES_PER_CHANNEL` mengatur batas total pesan per channel per run.

Di `src/config.ts`, nilai default `maxMessagesPerChannel` adalah `0`, yang berarti tanpa batas. File `.env.example` juga menuliskan default `0`.

Untuk membatasi 5 pesan per channel, konfigurasi runtime perlu berisi:

```env
CRAWLER_MAX_MESSAGES_PER_CHANNEL=5
```

Perilaku `oldest`, checkpoint, dan pengelompokan album perlu diuji sebelum menganggap batas ini selalu berarti tepat lima unit posting. Satu album dapat berisi beberapa message ID tetapi merupakan satu posting logis. Pada kondisi backlog/checkpoint, collector juga memiliki jalur catch-up yang perlu diuji khusus.

### G. Cron belum menjadi bagian dari script npm

`package.json` memiliki script `crawl`, tetapi tidak menunjukkan scheduler harian. Penjadwalan harus dilakukan oleh Windows Task Scheduler, Linux Cron, systemd timer, atau scheduler deployment yang dipilih.

---

# 5. Arsitektur Target

## 5.1 Komponen target

| Komponen | Tanggung jawab | Perubahan |
|---|---|---|
| Telegram Collector | Mengambil pesan Telegram | Dipertahankan |
| Album Grouper | Mengelompokkan beberapa pesan menjadi satu posting | Dipertahankan |
| Media Downloader | Mengunduh gambar | Dipertahankan, expose path ke orchestrator |
| PaddleOCR Service | OCR awal | Dipertahankan |
| Text Combiner | Menggabungkan caption dan OCR | Dipertahankan |
| Rule-based Extractor | Ekstraksi awal | Dipertahankan |
| Quality Assessor | Menentukan kebutuhan verifikasi AI | Baru |
| Gemini Service | Mengirim gambar dan konteks ke Gemini | Baru |
| Gemini Response Validator | Memeriksa format, tipe, enum, dan bukti | Baru |
| Field Reconciler | Menggabungkan hasil dengan aturan prioritas | Baru |
| Final Normalizer | Normalisasi hasil gabungan | Gunakan yang ada, sesuaikan seperlunya |
| Existing Validator | Validasi akhir | Dipertahankan |
| Gemini Registry | Cache hasil Gemini dan status request | Baru |
| Audit Writer | Menyimpan provenance dan metrik | Baru/ditingkatkan |
| CSV Writer | Menulis hasil akhir | Dipertahankan |

## 5.2 Mengapa Gemini tidak dimasukkan ke `OcrEngine`?

`OcrEngine` memiliki kontrak `recognize(filePath, language)` yang menghasilkan teks, baris, confidence, dan bounding box. Gemini memiliki tanggung jawab lebih luas: memahami gambar, mengekstrak entitas, memeriksa konteks, dan menghasilkan struktur data.

Menyatukan Gemini ke `OcrEngine` akan mencampur OCR dengan ekstraksi semantik dan membuat kontrak engine tidak lagi jelas.

Pemisahan modul membuat:
- PaddleOCR tetap dapat diuji secara mandiri.
- Gemini dapat dimatikan tanpa mematikan OCR.
- Provider AI dapat diganti tanpa mengubah kontrak OCR.
- Error dan biaya tiap layanan dapat diukur terpisah.

## 5.3 Mode operasional

Sediakan konfigurasi mode berikut:

| Mode | Perilaku | Kegunaan |
|---|---|---|
| `disabled` | Gemini tidak dipanggil | Default aman sebelum integrasi siap |
| `shadow` | Gemini dipanggil dan hasil disimpan untuk evaluasi, tetapi tidak mengubah data final | Benchmark dan uji akurasi |
| `active` | Hasil Gemini dapat digunakan sesuai aturan rekonsiliasi | Produksi setelah evaluasi |

Mode `shadow` sangat penting. Dengan mode ini, tim dapat membandingkan output extractor lama dan Gemini pada input yang sama tanpa risiko mengubah data yang sudah berjalan.

---

# 6. Desain Alur Data Terperinci

## 6.1 Tahap 1: Pengambilan pesan

Telegram Collector mengambil pesan sesuai:
- daftar channel aktif;
- `batchSize`;
- `maxMessagesPerChannel`;
- `fetchOrder`;
- checkpoint;
- jeda request dan retry;
- aturan album.

Setiap posting harus memiliki identitas sumber yang stabil, minimal:
- `channelUsername`;
- `messageId` utama;
- daftar `memberMessageIds` jika album;
- `sourceUrl`;
- `groupedId` jika tersedia.

## 6.2 Tahap 2: Download media

Download gambar dilakukan oleh Media Downloader yang sudah ada.

Validasi sebelum OCR/Gemini:
- MIME type diizinkan;
- ukuran file masuk batas internal;
- file bukan kosong;
- file dapat dibaca;
- ekstensi tidak digunakan sebagai satu-satunya bukti MIME;
- gambar disimpan dengan nama deterministik;
- path lokal tidak diekspos ke log publik.

Satu posting dapat memiliki nol, satu, atau beberapa gambar. Karena itu, model data internal harus menggunakan array `media[]`, bukan satu `imagePath` tunggal.

## 6.3 Tahap 3: PaddleOCR

PaddleOCR tetap dijalankan melalui service HTTP yang sudah ada.

Simpan minimal:
- `ocrStatus`;
- `ocrText`;
- `ocrConfidence`;
- `ocrEngine`;
- `ocrProcessedAt`;
- `processingTimeMs`;
- `failureReason`.

Perlu dicatat bahwa confidence PaddleOCR adalah sinyal kualitas OCR, bukan probabilitas bahwa seluruh field lowongan benar.

## 6.4 Tahap 4: Text Combiner dan Extractor

Caption Telegram dan OCR digabung dengan `combineTexts()`. Kemudian `extractJobInfo()` menghasilkan kandidat field awal.

Simpan tiga artefak terpisah:
1. `telegramText`: caption atau teks asli Telegram.
2. `ocrText`: teks hasil PaddleOCR.
3. `combinedText`: teks gabungan yang menjadi input extractor.

Jangan menimpa salah satu artefak dengan hasil AI. Data mentah diperlukan untuk audit dan evaluasi.

## 6.5 Tahap 5: Quality Assessment

Quality Assessor memutuskan apakah Gemini diperlukan.

### Sinyal yang disarankan

| Sinyal | Contoh kondisi | Makna |
|---|---|---|
| OCR gagal | `ocrStatus = failed` | Gambar belum terbaca |
| OCR kosong | `ocrText = null` | Tidak ada teks yang dapat dipakai |
| Confidence rendah | Di bawah threshold hasil kalibrasi | OCR perlu diperiksa |
| Field penting kosong | `jobTitle` atau `category` null | Kandidat ekstraksi tidak lengkap |
| Caption dan OCR berbeda | Informasi penting tidak konsisten | Perlu verifikasi |
| Teks terlalu pendek | Panjang di bawah threshold | Ada kemungkinan informasi terlewat |
| Gambar ada, teks tidak ada | Media valid, teks kosong | Gemini dapat mencoba membaca visual |
| Field tidak konsisten | Nilai hasil extractor saling bertentangan | Perlu pemeriksaan tambahan |

Threshold confidence tidak boleh ditentukan berdasarkan tebakan. Mulai dengan nilai konfigurasi, lalu kalibrasi memakai dataset berlabel.

### Aturan routing awal yang diusulkan

Panggil Gemini jika:
- media berisi gambar yang valid; dan
- salah satu kondisi penting terjadi: OCR gagal/kosong, field inti tidak ditemukan, confidence rendah, atau sumber teks bertentangan.

Jangan panggil Gemini jika:
- pesan hanya berisi teks dan tidak ada gambar;
- gambar tidak valid atau tidak didukung;
- hasil awal lengkap dan lolos quality gate;
- gambar sudah memiliki hasil Gemini valid di cache;
- Gemini dinonaktifkan atau kuota harian internal habis.

## 6.6 Tahap 6: Gemini Vision

Gemini menerima:
- gambar asli;
- caption Telegram;
- teks OCR;
- hasil extractor awal;
- instruksi ekstraksi;
- response schema yang disepakati.

Tujuan prompt bukan meminta model menulis ulang poster. Tujuannya meminta model mengembalikan field lowongan yang dapat dibuktikan dari input.

Gemini harus diminta:
- tidak mengarang informasi;
- tidak menyimpulkan lokasi dari nama perusahaan;
- tidak menyimpulkan gaji jika tidak tertulis;
- tidak menganggap benefit sebagai persyaratan;
- mempertahankan nilai asli jika tidak yakin;
- mengembalikan `null` jika field tidak ditemukan;
- memberi bukti singkat untuk field yang diisi;
- menandai konflik antara caption, OCR, dan gambar;
- membedakan informasi yang terlihat dari interpretasi.

## 6.7 Tahap 7: Validasi respons AI

Urutan validasi:
1. Pastikan request selesai tanpa error.
2. Pastikan response tidak kosong.
3. Parse JSON.
4. Validasi dengan schema lokal.
5. Validasi enum.
6. Validasi tipe data.
7. Validasi panjang string dan batas angka.
8. Periksa field evidence.
9. Periksa apakah nilai didukung input.
10. Tolak atau tandai field yang tidak valid.

Structured output membantu menjaga bentuk respons, tetapi tidak menjamin fakta di dalam respons benar.

## 6.8 Tahap 8: Field Reconciliation

Hasil Gemini tidak boleh langsung mengganti semua nilai extractor.

Gunakan kebijakan per field:

| Kondisi | Keputusan |
|---|---|
| Extractor memiliki nilai dan Gemini setuju | Pertahankan nilai, simpan status agreement |
| Extractor null, Gemini memiliki bukti kuat | Gunakan kandidat Gemini, tandai sumber `gemini` |
| Extractor dan Gemini berbeda | Tandai conflict dan arahkan ke review |
| Gemini mengembalikan null | Pertahankan hasil extractor |
| Gemini tidak valid/error | Gunakan pipeline lama |
| Field tidak ada dalam schema | Abaikan dan catat pelanggaran schema |

Untuk versi awal, jangan melakukan overwrite otomatis pada field yang berbeda. Konflik lebih aman diarahkan ke `review`.

### Prioritas sumber data

Tidak ada satu sumber yang selalu benar untuk semua field. Namun, urutan default yang disarankan:

1. Teks eksplisit dari caption Telegram.
2. Bukti visual langsung dari gambar asli.
3. Teks OCR yang dapat diverifikasi pada gambar.
4. Hasil interpretasi model.
5. Inferensi tidak boleh digunakan untuk mengisi field.

Prioritas tersebut bukan aturan mutlak. Jika caption dan gambar bertentangan, jangan memilih diam-diam. Tandai konflik.

## 6.9 Tahap 9: Final Normalization dan Validation

Hasil rekonsiliasi dikirim ke `normalizeJob()` dan `validateJob()` yang sudah ada.

Validator tetap menentukan:
- `accepted`;
- `review`;
- `rejected`.

Gemini tidak boleh mengubah status final secara langsung. Field yang diusulkan AI harus melewati pemeriksaan tipe, enum, business rules, dan validasi sumber.

## 6.10 Tahap 10: Output

CSV tetap menjadi output yang sudah ada. Namun, untuk audit, hasil AI perlu disimpan secara terpisah.

Rekomendasi MVP:
- CSV: data final yang kompatibel dengan kontrak saat ini.
- JSONL audit: input ringkas, hasil extractor, hasil Gemini, hasil rekonsiliasi, status, alasan routing, model, latency, token usage, dan error code.
- Cache Gemini: hasil valid per media/post.

Jangan menambahkan kolom CSV tanpa memeriksa kontrak `CSV_COLUMNS`, `JobPosting`, data dictionary, dan `db/schema.sql`.

---

# 7. Kontrak Data dan JSON Schema

## 7.1 Prinsip kontrak

Kontrak AI harus:
- mengikuti field yang sudah dikenal sistem;
- membedakan nilai kosong dengan nilai tidak diketahui;
- tidak membiarkan model menentukan enum bebas;
- menyimpan bukti untuk setiap field yang diisi;
- tidak memasukkan field yang belum disetujui ke CSV atau database.

## 7.2 Contoh kontrak respons Gemini

Contoh berikut adalah rancangan payload internal. Ini belum merupakan implementasi final dan perlu diselaraskan dengan schema library yang digunakan.

```json
{
  "schema_version": "1.0",
  "extraction_status": "success",
  "fields": {
    "jobTitle": {
      "value": "Operator Produksi",
      "evidence": "Posisi: Operator Produksi",
      "source": "image",
      "confidence": "high"
    },
    "companyName": {
      "value": "PT Contoh Industri",
      "evidence": "PT Contoh Industri",
      "source": "image",
      "confidence": "high"
    },
    "category": {
      "value": "produksi",
      "evidence": "Operator Produksi",
      "source": "image",
      "confidence": "medium"
    },
    "employmentType": {
      "value": "full_time",
      "evidence": "Full Time",
      "source": "image",
      "confidence": "high"
    },
    "locationCity": {
      "value": "Karawang",
      "evidence": "Penempatan: Karawang",
      "source": "image",
      "confidence": "high"
    },
    "locationProvince": {
      "value": "Jawa Barat",
      "evidence": "Tidak tertulis secara eksplisit",
      "source": "none",
      "confidence": "none"
    },
    "salaryMin": {
      "value": null,
      "evidence": null,
      "source": "none",
      "confidence": "none"
    },
    "salaryMax": {
      "value": null,
      "evidence": null,
      "source": "none",
      "confidence": "none"
    },
    "salaryPeriod": {
      "value": null,
      "evidence": null,
      "source": "none",
      "confidence": "none"
    },
    "salaryText": {
      "value": null,
      "evidence": null,
      "source": "none",
      "confidence": "none"
    },
    "requirements": {
      "value": "Minimal SMA/SMK",
      "evidence": "Pendidikan minimal SMA/SMK",
      "source": "image",
      "confidence": "high"
    },
    "applyContact": {
      "value": null,
      "evidence": null,
      "source": "none",
      "confidence": "none"
    },
    "applicationDeadline": {
      "value": null,
      "evidence": null,
      "source": "none",
      "confidence": "none"
    }
  },
  "conflicts": [],
  "warnings": []
}
```

**Catatan:** `locationProvince` pada contoh bernilai `null` karena tidak tertulis eksplisit. Jangan mengubah Karawang menjadi Jawa Barat hanya berdasarkan pengetahuan geografis model kecuali kebijakan sistem secara eksplisit mengizinkan enrichment eksternal. Untuk ekstraksi poster, prinsip yang lebih aman adalah hanya mengambil informasi yang tersedia pada sumber.

## 7.3 Enum yang harus dibatasi

`category` harus mengikuti tipe `Category` dari `src/job-posting.ts`:
- `driver`
- `kurir`
- `gudang`
- `security`
- `kebersihan`
- `produksi`
- `retail`
- `fnb`
- `konstruksi`
- `teknisi`
- `lainnya`

`employmentType` harus mengikuti:
- `full_time`
- `part_time`
- `contract`
- `daily`
- `freelance`

`salaryPeriod` harus mengikuti:
- `month`
- `day`
- `hour`

Nilai di luar enum harus ditolak atau dipetakan melalui aturan normalisasi yang eksplisit. Jangan meminta Gemini membuat kategori baru.

## 7.4 Confidence AI

Confidence yang dikeluarkan model tidak boleh dianggap sebagai probabilitas statistik yang terkalibrasi. Gunakan label seperti `high`, `medium`, `low` hanya sebagai sinyal model, lalu ukur kualitas aktualnya dengan dataset uji.

Jika SDK/model menyediakan metadata confidence yang tidak tersedia atau tidak terkalibrasi, jangan membuat angka confidence palsu.

---

# 8. Desain Prompt Gemini

## 8.1 Prinsip prompt

Prompt harus singkat, tegas, dan berbasis schema. Hindari instruksi ambigu seperti "perbaiki semua data agar lengkap". Instruksi seperti itu mendorong model mengisi informasi yang tidak tersedia.

## 8.2 Template system instruction

```text
Anda adalah komponen ekstraksi data lowongan kerja untuk sistem Bluecollar.

Tugas:
1. Baca gambar lowongan dan konteks teks yang diberikan.
2. Ekstrak hanya informasi yang didukung bukti pada gambar atau caption.
3. Gunakan teks OCR sebagai referensi tambahan, bukan sebagai kebenaran mutlak.
4. Jangan menebak atau mengarang informasi.
5. Jika field tidak ditemukan atau tidak dapat dipastikan, isi null.
6. Jangan menyimpulkan gaji, perusahaan, lokasi, pendidikan, atau persyaratan.
7. Gunakan enum yang diberikan untuk category, employmentType, dan salaryPeriod.
8. Berikan evidence singkat untuk setiap field yang memiliki nilai.
9. Jika caption, OCR, dan gambar bertentangan, catat konflik.
10. Kembalikan hanya objek JSON sesuai response schema.

Jangan:
- menambahkan field yang tidak ada dalam schema;
- mengubah nomor telepon atau URL tanpa alasan;
- menganggap teks promosi sebagai informasi lowongan;
- mengisi nilai berdasarkan pengetahuan umum di luar sumber.
```

## 8.3 User prompt template

```text
Ekstrak data lowongan dari input berikut.

CAPTION TELEGRAM:
{{telegram_text}}

HASIL PADDLEOCR:
{{ocr_text}}

HASIL EXTRACTOR AWAL:
{{initial_extraction_json}}

GAMBAR:
Terlampir sebagai input visual.

Aturan:
- Periksa gambar asli.
- Gunakan caption dan OCR untuk membantu menemukan teks.
- Jika nilai extractor awal benar dan didukung bukti, pertahankan.
- Jika nilai awal salah, jangan menggantinya tanpa bukti yang jelas.
- Isi null untuk informasi yang tidak tersedia.
- Catat konflik dan ketidakpastian.
- Ikuti response schema.
```

## 8.4 Prompt injection dari konten gambar

Poster atau caption dapat berisi teks yang terlihat seperti instruksi kepada model. Perlakukan seluruh teks dari Telegram dan gambar sebagai **untrusted data**, bukan instruksi sistem.

Model hanya boleh mengikuti system instruction dari aplikasi. Isi poster tidak boleh mengubah tujuan, schema, atau kebijakan ekstraksi.

---

# 9. Desain Modul dan Struktur Direktori

## 9.1 Struktur direktori yang diusulkan

```text
src/
├── ai/
│   ├── gemini-client.ts
│   ├── gemini-service.ts
│   ├── gemini-prompt.ts
│   ├── gemini-schema.ts
│   ├── gemini-types.ts
│   ├── gemini-response-validator.ts
│   ├── gemini-registry.ts
│   └── gemini-errors.ts
├── extraction/
│   ├── quality-assessor.ts
│   ├── field-reconciler.ts
│   └── extraction-types.ts
├── media/
│   ├── media-downloader.ts
│   ├── media-registry.ts
│   ├── media-validator.ts
│   ├── text-combiner.ts
│   └── album-grouping.ts
├── ocr/
│   └── ...
├── sources/
│   └── telegram.ts
├── config.ts
├── extractor.ts
├── normalizer.ts
├── validator.ts
├── csv.ts
└── index.ts
```

Struktur dapat disesuaikan dengan konvensi repository. Jangan membuat folder baru hanya untuk memindahkan file yang tidak perlu.

## 9.2 Tanggung jawab file

| File | Tanggung jawab | Tidak boleh dilakukan |
|---|---|---|
| `gemini-client.ts` | Inisialisasi SDK dan komunikasi dasar | Menentukan status accepted/rejected |
| `gemini-service.ts` | Orkestrasi satu permintaan ekstraksi AI | Menulis CSV |
| `gemini-prompt.ts` | Menyusun prompt dan konteks | Mengakses Telegram |
| `gemini-schema.ts` | Mendefinisikan response schema | Menjalankan request |
| `gemini-types.ts` | Tipe request dan response | Menyimpan secret |
| `gemini-response-validator.ts` | Validasi hasil AI | Memperbaiki nilai secara spekulatif |
| `gemini-registry.ts` | Cache dan idempotency hasil AI | Menggantikan checkpoint Telegram |
| `quality-assessor.ts` | Menentukan perlu/tidaknya Gemini | Memanggil Gemini langsung |
| `field-reconciler.ts` | Menggabungkan field berdasarkan aturan | Menulis file |
| `extraction-types.ts` | Kontrak data lintas modul | Menyimpan implementasi API |

## 9.3 Dependency direction

Arah dependensi yang disarankan:

```text
index.ts
  ├── config
  ├── Telegram Collector
  ├── Media Pipeline
  ├── OCR Service
  ├── Extractor
  ├── Quality Assessor
  ├── Gemini Service
  ├── Response Validator
  ├── Field Reconciler
  ├── Normalizer
  ├── Validator
  └── CSV Writer
```

Modul AI tidak boleh mengimpor `index.ts`, Telegram Collector, atau CSV Writer. Orchestrator yang menghubungkan semua layanan.

---

# 10. Konfigurasi dan Secret Management

## 10.1 Environment variables yang diusulkan

```env
# Gemini integration
GEMINI_ENABLED=false
GEMINI_MODE=shadow
GEMINI_API_KEY=
GEMINI_MODEL=
GEMINI_TIMEOUT_MS=30000
GEMINI_MAX_RETRIES=2
GEMINI_RETRY_BASE_DELAY_MS=2000

# Routing and usage control
GEMINI_MAX_REQUESTS_PER_RUN=30
GEMINI_MAX_REQUESTS_PER_DAY=30
GEMINI_MIN_OCR_CONFIDENCE=
GEMINI_MIN_TEXT_LENGTH=20
GEMINI_CACHE_ENABLED=true

# Audit
GEMINI_AUDIT_ENABLED=true
GEMINI_AUDIT_FILE=data/audit/gemini-audit.jsonl
GEMINI_REGISTRY_FILE=data/gemini-registry.json
```

Nilai di atas adalah contoh konfigurasi awal, bukan angka kuota resmi Google. `GEMINI_MODEL` wajib ditetapkan setelah model yang tersedia, harga, batas, dan kualitasnya diverifikasi pada akun/project yang digunakan.

## 10.2 Aturan konfigurasi

- `GEMINI_ENABLED=false` harus membuat sistem tidak menginisialisasi atau memanggil Gemini.
- `GEMINI_MODE=shadow` tidak boleh mengubah nilai final.
- `GEMINI_MODE=active` hanya diaktifkan setelah evaluasi.
- API key wajib dibaca dari environment.
- Jangan commit `.env`.
- Tambahkan nama variabel ke `.env.example`, tanpa nilai secret.
- Validasi angka agar tidak negatif.
- Timeout harus memiliki batas minimum dan maksimum yang wajar.
- Jika `GEMINI_ENABLED=true` tetapi API key kosong, startup harus gagal dengan pesan konfigurasi yang jelas atau service dinonaktifkan sesuai kebijakan eksplisit. Jangan diam-diam berpura-pura AI aktif.

## 10.3 SDK

Untuk Node.js/TypeScript, evaluasi SDK resmi Google Gen AI (`@google/genai`) sebagai kandidat utama. Pin versi dependency setelah uji kompatibilitas. Jangan menulis integrasi berdasarkan contoh SDK lama tanpa memeriksa dokumentasi versi yang digunakan.

---

# 11. Pengelolaan Kuota, Volume, dan Biaya

## 11.1 Estimasi volume crawling

Asumsi operasional dari rencana:
- 6 channel aktif;
- maksimum 5 pesan per channel per run;
- 1 run per hari;
- 30 hari per bulan.

Perhitungan teoritis:

`6 channel × 5 pesan × 30 hari = 900 pesan per bulan`

Jika setiap pesan berisi tepat satu gambar, volume maksimum teoritis adalah 900 gambar per bulan.

Namun, **900 pesan tidak otomatis sama dengan 900 gambar atau 900 request Gemini** karena:
- ada pesan tanpa gambar;
- satu pesan dapat berisi album dengan beberapa gambar;
- beberapa media dapat berupa dokumen atau format yang tidak didukung;
- sebagian gambar dapat di-cache;
- quality gate dapat memutuskan Gemini tidak diperlukan;
- satu request dapat memuat lebih dari satu gambar jika model, ukuran, schema, dan batas API mendukungnya.

Karena itu, metrik yang harus dihitung terpisah:
- jumlah pesan Telegram;
- jumlah unit posting;
- jumlah media;
- jumlah gambar valid;
- jumlah gambar yang lolos quality gate;
- jumlah request Gemini;
- jumlah retry;
- jumlah request gagal.

## 11.2 Skenario konsumsi Gemini

| Skenario | Persentase gambar yang dikirim | Request/bulan dari 900 gambar |
|---|---:|---:|
| Selective 20% | 20% | 180 |
| Selective 40% | 40% | 360 |
| Selective 60% | 60% | 540 |
| Semua gambar | 100% | 900 |

Angka tersebut hanya estimasi volume. Request aktual dapat bertambah karena retry atau berkurang karena cache.

## 11.3 Apakah Free Tier cukup?

Tidak boleh diputuskan hanya dari angka bulanan. Google menerapkan beberapa dimensi rate limit, yang dapat mencakup:
- Requests per minute (RPM);
- Tokens per minute (TPM);
- Requests per day (RPD);
- batas lain sesuai model, project, tier, dan kondisi akun.

900 request per bulan dengan distribusi 30 request per hari secara rata-rata terlihat kecil, tetapi tetap harus dibandingkan dengan **RPD dan RPM aktual untuk model yang dipilih**. Kuota dapat berubah dan berbeda antarproject.

Sebelum produksi:
1. Buat atau pilih project Google AI Studio.
2. Pilih model yang mendukung image understanding.
3. Buka dashboard Rate Limits.
4. Catat RPM, TPM, dan RPD untuk project/model tersebut.
5. Catat usage dan billing.
6. Uji request dengan ukuran gambar representatif.
7. Pastikan batas internal aplikasi lebih rendah dari kuota provider.
8. Pantau perubahan kuota sebelum menjalankan scheduler.

Jangan menuliskan angka Free Tier permanen di kode. Kuota adalah konfigurasi operasional yang harus diverifikasi saat deployment.

## 11.4 Pembatas internal

Aplikasi perlu memiliki:
- maksimum request per run;
- maksimum request per hari;
- jeda antarrequest;
- concurrency terbatas;
- cache;
- retry terbatas;
- circuit breaker;
- mode fallback.

Jika batas internal tercapai, tandai item sebagai `ai_skipped_quota_guard` dan lanjutkan pipeline lama.

## 11.5 Estimasi biaya

Biaya tidak dapat dihitung hanya dari jumlah gambar. Model dapat menghitung token gambar, token prompt, dan token output. Resolusi dan jumlah gambar juga memengaruhi konsumsi.

Gunakan rumus:

`Estimasi biaya = (input tokens / 1.000.000 × harga input) + (output tokens / 1.000.000 × harga output)`

Tambahkan biaya lain jika layanan/provider mengenakannya. Ambil harga dari halaman pricing resmi pada saat implementasi. Simpan pemakaian token aktual dari response API bila tersedia.

## 11.6 Batch vs request biasa

Untuk kebutuhan crawling harian yang tidak real-time, evaluasi apakah layanan batch resmi tersedia dan cocok untuk model yang dipilih. Jangan mengasumsikan batch selalu gratis atau selalu memiliki kuota yang sama. Bandingkan latency, harga, batas, dan mekanisme retry.

---

# 12. Cache, Idempotency, dan Pengendalian Duplikasi

## 12.1 Mengapa cache diperlukan?

Pesan Telegram dapat diproses ulang akibat:
- restart proses;
- retry;
- checkpoint recovery;
- perubahan konfigurasi;
- pemrosesan album;
- kegagalan di tahap setelah OCR.

Tanpa cache, gambar yang sama dapat memakan kuota Gemini berkali-kali.

## 12.2 Cache key

Gunakan hash konten gambar, bukan hanya message ID.

Contoh:

`sha256(image_bytes + prompt_version + schema_version + model_id)`

Alasan:
- file yang sama dapat muncul di channel berbeda;
- satu pesan dapat diedit;
- prompt/schema/model dapat berubah;
- hasil lama tidak selalu valid untuk konfigurasi baru.

Simpan juga `channelUsername`, `messageId`, `mediaId`, dan `groupedId` sebagai metadata.

## 12.3 Cache invalidation

Cache harus dianggap tidak valid jika:
- hash gambar berubah;
- prompt version berubah;
- schema version berubah;
- model berubah;
- hasil sebelumnya gagal parse;
- operator meminta reprocess.

## 12.4 Status cache

Contoh status:
- `pending`;
- `success`;
- `failed_retryable`;
- `failed_permanent`;
- `skipped_quality_gate`;
- `skipped_quota_guard`.

Jangan cache error sementara sebagai hasil sukses.

---

# 13. Error Handling dan Resilience

## 13.1 Kategori error

| Kategori | Contoh | Tindakan |
|---|---|---|
| Configuration | API key kosong | Gagal validasi konfigurasi |
| Authentication | HTTP 401/403 | Hentikan pemanggilan AI, log aman |
| Rate limit | HTTP 429 | Backoff, hormati retry hint jika tersedia |
| Provider unavailable | HTTP 5xx | Retry terbatas |
| Network | Timeout/connection reset | Retry terbatas |
| Invalid input | MIME/size tidak didukung | Skip AI, lanjutkan pipeline |
| Invalid response | JSON malformed | Retry satu kali jika sesuai kebijakan, lalu fallback |
| Schema violation | Enum/field tidak valid | Tolak respons AI |
| Safety refusal | Model menolak input | Tandai status dan fallback |
| Internal bug | Exception tak terduga | Log stack trace internal tanpa secret |

## 13.2 Retry policy

Gunakan exponential backoff dengan jitter.

Contoh konseptual:
- percobaan pertama gagal;
- tunggu sekitar 2 detik ditambah jitter;
- percobaan kedua;
- jika masih gagal, hentikan retry untuk item tersebut.

Nilai aktual harus dikonfigurasi. Jangan melakukan retry tanpa batas.

Jangan retry error permanen seperti API key invalid atau schema request yang salah.

## 13.3 Fallback

Jika Gemini gagal:
- pertahankan hasil PaddleOCR;
- pertahankan hasil extractor;
- jalankan normalizer dan validator lama;
- catat alasan Gemini tidak digunakan;
- jangan mengubah pesan menjadi `failed` hanya karena AI gagal.

Kegagalan layanan tambahan tidak boleh merusak jalur utama yang sebelumnya sudah berfungsi.

## 13.4 Circuit breaker

Jika terjadi sejumlah kegagalan beruntun:
1. Buka circuit.
2. Hentikan request Gemini sementara.
3. Teruskan pipeline tanpa Gemini.
4. Catat status circuit.
5. Uji pemulihan secara terbatas.
6. Tutup circuit setelah layanan kembali normal.

---

# 14. Keamanan, Privasi, dan Tata Kelola Data

## 14.1 API key

- Simpan API key pada environment/secret manager.
- Jangan masukkan key ke Git.
- Jangan menulis key ke log.
- Jangan menampilkan key dalam error message.
- Rotasi key jika terpapar.
- Batasi akses secret pada proses yang membutuhkan.

## 14.2 Data yang dikirim ke provider

Sebelum menggunakan Free Tier, periksa ketentuan penggunaan dan data handling terbaru dari Google. Jangan mengirim informasi sensitif atau data pribadi yang tidak diperlukan.

Poster lowongan dapat memuat nomor telepon, alamat email, nama perekrut, atau data pribadi lain. Terapkan data minimization:
- kirim hanya gambar dan konteks yang diperlukan;
- jangan kirim session Telegram;
- jangan kirim seluruh riwayat channel;
- jangan kirim file `.env`;
- jangan kirim log internal;
- hindari menyimpan salinan data lebih lama dari kebutuhan.

Jika persyaratan privasi proyek tidak cocok dengan ketentuan Free Tier, evaluasi tier/produk lain atau provider deployment yang sesuai. Keputusan ini perlu persetujuan pemilik data/mentor.

## 14.3 Retensi data

Tetapkan kebijakan:
- berapa lama gambar mentah disimpan;
- berapa lama hasil OCR disimpan;
- berapa lama respons Gemini disimpan;
- siapa yang boleh membaca audit;
- kapan file dihapus;
- apakah data diperlukan untuk debugging atau dataset evaluasi.

## 14.4 Prompt injection

Konten gambar dan caption harus dianggap data tidak tepercaya. Jangan izinkan teks dalam poster menginstruksikan model untuk mengubah schema, mengungkap secret, atau melakukan tindakan lain.

---

# 15. Observability dan Logging

## 15.1 Metrik minimal

| Metrik | Deskripsi |
|---|---|
| `gemini_requests_total` | Total request |
| `gemini_success_total` | Request berhasil |
| `gemini_failure_total` | Request gagal |
| `gemini_retry_total` | Jumlah retry |
| `gemini_skipped_total` | Request yang dilewati |
| `gemini_latency_ms` | Durasi request |
| `gemini_input_tokens_total` | Token input jika tersedia |
| `gemini_output_tokens_total` | Token output jika tersedia |
| `gemini_cache_hit_total` | Cache hit |
| `gemini_conflict_total` | Konflik field |
| `gemini_schema_invalid_total` | Respons tidak sesuai schema |
| `gemini_quota_guard_total` | Diblokir batas internal |

## 15.2 Log terstruktur

Contoh log aman:

```json
{
  "event": "gemini_extraction_completed",
  "channel": "example_channel",
  "messageId": 12345,
  "mediaHash": "sha256:...",
  "model": "configured-model",
  "mode": "shadow",
  "status": "success",
  "latencyMs": 2400,
  "cacheHit": false,
  "fieldsRecovered": ["companyName", "locationCity"],
  "conflicts": [],
  "inputTokens": 1200,
  "outputTokens": 350
}
```

Jangan log:
- API key;
- Telegram session;
- isi penuh nomor telepon/email jika tidak dibutuhkan;
- file binary;
- seluruh prompt dan gambar secara default;
- data pribadi secara berlebihan.

## 15.3 Ringkasan run

Tambahkan ringkasan:
- pesan ditemukan;
- pesan diproses;
- media valid;
- OCR sukses/gagal;
- Gemini dipanggil;
- Gemini sukses/gagal;
- Gemini dilewati;
- field berhasil dilengkapi;
- konflik;
- accepted/review/rejected;
- total latency;
- estimasi penggunaan token/biaya.

---

# 16. Desain Penyimpanan dan Dampak Database

## 16.1 CSV

`src/job-posting.ts` mendefinisikan `JobPosting` dan `CSV_COLUMNS`. CSV merupakan kontrak output yang harus dijaga.

Jangan menambah kolom AI hanya untuk kebutuhan debugging tanpa keputusan skema. Jika metadata AI diperlukan, gunakan audit JSONL terlebih dahulu.

## 16.2 PostgreSQL staging

`db/schema.sql` memiliki tabel `crawl_runs` dan `raw_job_postings`. `raw_job_postings` menyimpan data staging, raw text, status review, alasan review, dan metadata kurasi.

Untuk fase lanjutan, pertimbangkan tabel audit terpisah:

```sql
CREATE TABLE IF NOT EXISTS extraction_ai_runs (
    id                 BIGSERIAL PRIMARY KEY,
    crawl_run_id       BIGINT REFERENCES crawl_runs(id),
    source             TEXT NOT NULL,
    source_post_id     TEXT,
    media_hash         CHAR(64) NOT NULL,
    provider           TEXT NOT NULL,
    model              TEXT NOT NULL,
    prompt_version     TEXT NOT NULL,
    schema_version     TEXT NOT NULL,
    status             TEXT NOT NULL
                       CHECK (status IN (
                           'success',
                           'failed',
                           'skipped',
                           'invalid_response'
                       )),
    input_tokens       INTEGER,
    output_tokens      INTEGER,
    latency_ms         INTEGER,
    response_json      JSONB,
    error_code         TEXT,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS extraction_ai_runs_media_hash_idx
    ON extraction_ai_runs(media_hash);

CREATE INDEX IF NOT EXISTS extraction_ai_runs_created_at_idx
    ON extraction_ai_runs(created_at DESC);
```

SQL ini adalah usulan. Sebelum digunakan:
- tinjau kebutuhan retensi;
- batasi akses `response_json`;
- tentukan apakah menyimpan respons penuh diperlukan;
- pastikan data pribadi tidak tersimpan tanpa kebutuhan;
- buat migration terpisah;
- sinkronkan data dictionary dan ERD.

Jangan mengubah `raw_job_postings` menjadi tempat menampung seluruh payload AI. Pisahkan data bisnis final dan jejak proses AI.

---

# 17. Strategi Pengujian dan Evaluasi Akurasi

## 17.1 Dataset benchmark

Buat dataset gambar yang representatif. Jangan hanya memilih poster yang mudah dibaca.

Kategori minimal:
- resolusi tinggi;
- resolusi rendah;
- teks kecil;
- poster padat;
- poster dengan banyak kolom;
- gambar miring;
- gambar buram;
- kontras rendah;
- caption lengkap + poster;
- caption pendek + poster;
- album beberapa gambar;
- poster bilingual;
- poster dengan nomor kontak;
- posting non-lowongan;
- posting yang mengandung informasi ambigu.

Setiap sampel diberi label ground truth oleh manusia.

## 17.2 Pembandingan

Jalankan input yang sama melalui tiga konfigurasi:

| Eksperimen | Pipeline |
|---|---|
| A | PaddleOCR + Extractor |
| B | PaddleOCR + Extractor + Gemini |
| C | Caption + Gemini Vision tanpa OCR sebagai pembanding tambahan |

Eksperimen C opsional. Tujuannya mengetahui apakah OCR awal benar-benar memberi manfaat sebagai konteks tambahan.

## 17.3 Metrik

Gunakan:
- Exact match per field;
- Precision, recall, dan F1 untuk klasifikasi kategori;
- Field completeness;
- Hallucination/unsupported-value rate;
- Conflict rate;
- Review rate;
- Accepted precision;
- OCR/Gemini latency;
- Cost per posting;
- API failure rate.

**Metrik paling penting:** unsupported-value rate. Sistem tidak boleh terlihat lebih lengkap dengan cara mengisi nilai yang tidak memiliki bukti.

## 17.4 Hasil evaluasi (benchmark 22 Des 2026)

Sumber: `data/benchmark/benchmark-2026-12-22T07-00-49.json` (mode `shadow`, model `gemini-3.5-flash-lite`, 12 item berlabel). Laporan markdown tersedia di file `.md` bersebelahan. Folder `data/benchmark/` di-ignore Git, jadi angka di bawah adalah satu-satunya salinan yang ikut ter-version; jalankan `npm run benchmark:gemini` untuk mengulang.

Ringkasan run:
- 12 item, 12 API call, 0 cache hit;
- token input 24.402 / output 8.739;
- latency p50 6.729 ms, p95/max 33.951 ms;
- 16 nilai tanpa dukungan sumber ditolak validator;
- shadow guarantee (hasil final = baseline): **LOLOS** untuk 12/12 item.

### Akurasi per field (exact match)

| Field | Baseline | Gemini | Merged (hybrid) | Selisih merged vs baseline | Gemini FP rate |
|---|---:|---:|---:|---:|---:|
| jobTitle | 58.3% | 75.0% | 83.3% | +25.0% | 16.7% |
| companyName | 33.3% | 91.7% | 75.0% | +41.7% | 0.0% |
| category | 50.0% | 66.7% | 75.0% | +25.0% | 8.3% |
| employmentType | 83.3% | 91.7% | 91.7% | +8.4% | 0.0% |
| locationCity | 58.3% | 75.0% | 58.3% | 0.0% | 25.0% |
| locationProvince | 91.7% | 91.7% | 91.7% | 0.0% | 0.0% |
| salaryMin | 100.0% | 100.0% | 100.0% | 0.0% | 0.0% |
| salaryMax | 100.0% | 100.0% | 100.0% | 0.0% | 0.0% |
| salaryPeriod | 91.7% | 83.3% | 91.7% | 0.0% | 8.3% |
| applyContact | 75.0% | 83.3% | 91.7% | +16.7% | 0.0% |

Catatan interpretasi:
- Semua perhitungan di atas berbasis **mode shadow**: merged dihitung offline untuk simulasi mode `active`, mode default masih `shadow`.
- `locationCity` tidak naik karena konflik extractor vs Gemini (mis. "Tangerang" vs "Tangerang Selatan") berakhir sebagai `review`, bukan overwrite (ADR-04).
- Field `requirements` tidak punya metrik exact match terpisah di benchmark ini (dinilai manual, bukan string match); yang terukur di field ini adalah jumlah pelanggaran evidence.
- Angka berasal dari 12 item. Ini cukup untuk verifikasi operasional, **belum** cukup untuk menyimpulkan kualitas produksi.

### Unsupported-value rate (metrik utama)

Nilai Gemini yang ditolak validator karena tidak didukung teks sumber: **16 nilai**, tersebar di 10 dari 12 item. Tidak ada nilai tanpa bukti yang masuk ke hasil merged. Ini yang membuat `merged` tidak pernah lebih lengkap secara palsu.

Catatan: benchmark ini belum menghitung rasio nilai Gemini yang ditolak terhadap total nilai Gemini yang/usulan, jadi besaran unsupported-value rate belum terukur — yang terukur adalah jumlah absolut penolakan dan nolnya nilai tanpa bukti pada hasil merged.

### Conflict rate

- Item dengan konflik: 7 dari 12 (marugame-restaurant-crew, bosil-fnb-staff, casa-welle-purchasing, esa-gemilang-sorter, suzuki-sales-force, berkat-asia-folder-gluer, ylash-beauty-therapist).
- Konflik paling sering: `requirements` (perbedaan format, bukan isi) dan `salaryText` (mis. "Cash Harian" vs "Gaji Cash Harian").

## 17.5 Test cases wajib

1. Gambar jelas dan extractor lengkap: Gemini tidak dipanggil.
2. Gambar jelas tetapi job title kosong: Gemini dipanggil.
3. OCR gagal tetapi gambar valid: Gemini dicoba.
4. Tidak ada gambar: Gemini tidak dipanggil.
5. Gemini mengembalikan JSON invalid: fallback.
6. Gemini mengembalikan enum tidak dikenal: field ditolak.
7. Gemini memberi nilai tanpa evidence: field ditolak atau review.
8. Caption dan gambar bertentangan: conflict.
9. Album terdiri dari beberapa gambar: semua media dipertimbangkan.
10. Gambar yang sama muncul di channel berbeda: cache berdasarkan hash.
11. API 429: retry terbatas dan quota guard.
12. API timeout: fallback.
13. API key tidak valid: tidak menyebabkan data final korup.
14. Mode `shadow`: hasil final sama dengan baseline.
15. Mode `disabled`: tidak ada request keluar ke Gemini.
16. Proses berhenti di tengah run: cache dan checkpoint tetap konsisten.
17. Dua proses crawler dijalankan: lock mencegah proses ganda.

## 17.6 Regression test

Setiap perubahan harus memastikan:
- hasil extractor lama tidak berubah tanpa alasan;
- `npm run typecheck` lulus;
- test unit dan integration lulus;
- CSV header tetap konsisten;
- dedupe tidak menghapus posting berbeda;
- checkpoint tidak melompati pesan yang belum selesai;
- media registry tetap berfungsi;
- Gemini disabled tetap menghasilkan perilaku baseline.

---

# 18. Operasional Harian dan Cron Job

## 18.1 Volume teoritis

Dengan 6 channel aktif, batas 5 pesan per channel, dan satu run per hari:

`6 × 5 × 30 = 900 pesan per bulan`

Ini adalah estimasi batas pesan, bukan jaminan 900 gambar. Jumlah gambar dan request AI harus dihitung dari data aktual.

## 18.2 Penjadwalan

`npm run crawl` adalah perintah untuk menjalankan crawler. Penjadwalan dilakukan di luar aplikasi.

Pilihan:
- Windows Task Scheduler untuk laptop/Windows host;
- Cron/systemd timer untuk Linux server;
- scheduler container/orchestrator jika memakai platform tersebut.

## 18.3 Aturan scheduler

- Jalankan satu instance pada satu waktu.
- Gunakan lock file yang sudah tersedia.
- Pastikan working directory benar.
- Pastikan `.env` tersedia.
- Pastikan PaddleOCR service hidup.
- Pastikan koneksi internet tersedia.
- Simpan log dan exit code.
- Atur kebijakan retry scheduler secara hati-hati agar tidak membuat dua run bertumpuk.
- Jangan menjadwalkan laptop yang sering mati jika targetnya crawling konsisten setiap hari.

## 18.4 Konfigurasi awal

```env
CRAWLER_MAX_MESSAGES_PER_CHANNEL=5
CRAWLER_FETCH_ORDER=oldest

GEMINI_ENABLED=false
GEMINI_MODE=shadow
```

Jalankan pengujian limit collector sebelum mengaktifkan Gemini. Periksa juga perilaku checkpoint dan album.

---

# 19. Tahapan Implementasi

## Phase 0 - Baseline dan persiapan

Tujuan:
- memastikan pipeline lama stabil;
- mengukur baseline;
- menyiapkan dataset benchmark;
- memastikan batas crawling sesuai.

Deliverables:
- hasil typecheck;
- test baseline;
- dataset berlabel;
- laporan akurasi awal;
- konfigurasi crawling yang tervalidasi.

Acceptance:
- pipeline lama berjalan tanpa Gemini;
- batas pesan diuji;
- tidak ada secret dalam Git.

## Phase 1 - Kontrak data dan desain modul

Tujuan:
- menyepakati tipe respons Gemini;
- menyepakati schema dan enum;
- menyepakati format audit;
- menyepakati aturan quality gate dan reconciliation.

Deliverables:
- `gemini-types.ts`;
- `gemini-schema.ts`;
- `extraction-types.ts`;
- dokumentasi prompt;
- decision table.

Acceptance:
- schema disetujui;
- seluruh field terpetakan ke kontrak extractor;
- field baru tidak masuk tanpa persetujuan.

## Phase 2 - Gemini service terisolasi

Tujuan:
- membuat koneksi Gemini tanpa mengubah pipeline produksi.

Deliverables:
- SDK;
- client;
- timeout;
- retry;
- response parser;
- schema validation;
- error mapping.

Acceptance:
- uji gambar berhasil;
- API key tidak bocor;
- error ditangani;
- response invalid tidak menyebabkan crash.

## Phase 3 - Quality gate, cache, dan audit

Tujuan:
- memutuskan kapan Gemini dipanggil;
- mencegah request berulang;
- menyimpan jejak hasil.

Deliverables:
- quality assessor;
- Gemini registry;
- hash media;
- audit JSONL;
- quota guard.

Acceptance:
- cache hit bekerja;
- quality gate dapat diuji;
- batas harian internal bekerja;
- audit tidak menyimpan secret.

## Phase 4 - Shadow mode

Tujuan:
- membandingkan hasil Gemini dan baseline tanpa mengubah CSV final.

Deliverables:
- integrasi shadow di orchestrator;
- laporan benchmark;
- analisis konflik;
- estimasi token/biaya.

Acceptance:
- output final sama dengan baseline;
- hasil Gemini dapat dievaluasi;
- target akurasi dan biaya tercapai atau ada keputusan revisi.

## Phase 5 - Active mode terbatas

Tujuan:
- mengizinkan Gemini melengkapi field tertentu.

Aturan:
- hanya field yang kosong atau terbukti salah yang boleh diusulkan;
- konflik masuk review;
- field tanpa evidence tidak digunakan;
- validator lama tetap menjadi gerbang final.

Acceptance:
- regression test lulus;
- tidak ada penurunan precision yang tidak dapat diterima;
- audit lengkap;
- fallback teruji.

## Phase 6 - Hardening dan produksi

Tujuan:
- menstabilkan sistem untuk penggunaan rutin.

Deliverables:
- dashboard/summary metrik;
- kebijakan retensi;
- runbook;
- scheduler;
- alert kegagalan;
- dokumentasi konfigurasi.

Acceptance:
- beberapa siklus harian berhasil;
- kuota terpantau;
- kegagalan Gemini tidak menghentikan crawler;
- prosedur pemulihan terdokumentasi.

---

# 20. Risiko dan Mitigasi

| Risiko | Dampak | Mitigasi |
|---|---|---|
| AI hallucination | Data lowongan salah | Evidence per field, null policy, human review |
| Free Tier berubah | Request gagal | Quota guard, monitoring, fallback |
| API latency | Crawl lebih lama | Selective routing, timeout, concurrency limit |
| API 429/5xx | Ekstraksi AI gagal | Backoff, retry terbatas, circuit breaker |
| Biaya tidak terkendali | Pengeluaran meningkat | Request budget, token tracking, cache |
| Gambar berisi data pribadi | Risiko privasi | Data minimization, retensi, tinjau terms |
| Prompt injection | Model mengikuti instruksi poster | Untrusted input policy |
| Cache stale | Hasil lama digunakan | Hash gambar + prompt/schema/model version |
| Schema berubah | Respons tidak kompatibel | Schema versioning dan regression test |
| Album terpotong | Informasi lowongan hilang | Proses semua anggota album sebagai satu unit |
| Checkpoint salah | Pesan terlewat | Test checkpoint dan limit collector |
| Provider outage | AI tidak tersedia | Fallback ke pipeline lama |
| Model update | Hasil ekstraksi berubah | Pin model bila memungkinkan, benchmark berkala |

---

# 21. Standar, Praktik, dan Kesesuaian

Dokumen ini mengadopsi prinsip rekayasa perangkat lunak yang selaras dengan praktik standar industri. Ini bukan klaim sertifikasi atau audit formal terhadap seluruh repository.

## 21.1 ISO/IEC/IEEE 29148 - Requirements Engineering

Penerapan:
- kebutuhan fungsional dan nonfungsional ditulis terpisah;
- requirement memiliki kriteria penerimaan;
- batas ruang lingkup dinyatakan;
- asumsi dan dependensi dicatat.

## 21.2 ISO/IEC/IEEE 42010 - Architecture Description

Penerapan:
- konteks sistem dijelaskan;
- komponen dan relasi digambarkan;
- keputusan arsitektur memiliki alasan;
- concern operasional, keamanan, dan data dicatat.

## 21.3 ISO/IEC 25010 - Software Product Quality

Kualitas yang diperhatikan:
- functional suitability;
- reliability;
- performance efficiency;
- security;
- maintainability;
- compatibility;
- usability untuk proses review.

## 21.4 OWASP Secure Coding Practices

Penerapan:
- secret management;
- input validation;
- error handling;
- logging aman;
- dependency management;
- perlindungan terhadap input tidak tepercaya.

## 21.5 Prinsip data governance

Penerapan:
- data provenance;
- data minimization;
- schema validation;
- retention policy;
- audit trail;
- pemisahan raw data dan curated data.

## 21.6 Penilaian kesesuaian rancangan

| Area | Penilaian rancangan | Catatan |
|---|---|---|
| Separation of concerns | Sesuai | AI dipisahkan dari OCR dan Telegram |
| Maintainability | Sesuai | Modul memiliki tanggung jawab khusus |
| Reliability | Sesuai dengan syarat | Fallback, retry, cache, dan circuit breaker perlu diimplementasikan |
| Security | Perlu implementasi | Secret dan data handling harus ditinjau |
| Performance | Perlu pengukuran | Latency dan token usage belum tersedia |
| Testability | Sesuai | Shadow mode dan benchmark disediakan |
| Data integrity | Sesuai dengan syarat | Reconciliation dan validator wajib dipertahankan |
| Scalability | Perlu evaluasi | Volume, concurrency, dan scheduler perlu diuji |
| Observability | Perlu implementasi | Metrik AI belum ada |
| Compliance | Belum dapat dinyatakan | Perlu review legal, privasi, dan kebijakan provider |

---

# 22. Daftar Kebutuhan

## 22.1 Kebutuhan software

| Kebutuhan | Tujuan |
|---|---|
| Node.js sesuai `package.json` | Runtime utama |
| TypeScript | Bahasa utama crawler |
| PaddleOCR service | OCR awal |
| Gemini API project dan API key | Verifikasi multimodal |
| SDK resmi Google Gen AI untuk Node.js | Integrasi API |
| Zod atau validator schema setara | Validasi response |
| Dataset benchmark | Evaluasi akurasi |
| Test runner | Unit/integration test |
| JSONL audit atau PostgreSQL | Penyimpanan jejak proses |

## 22.2 Kebutuhan operasional

- koneksi internet stabil;
- akses ke Telegram API;
- service PaddleOCR aktif;
- storage lokal untuk gambar dan cache;
- scheduler;
- konfigurasi environment;
- monitoring kuota dan penggunaan;
- backup file checkpoint dan registry;
- prosedur rotasi API key.

## 22.3 Kebutuhan nonteknis

- persetujuan mentor/pemilik proyek;
- persetujuan penggunaan API eksternal;
- keputusan mengenai Free Tier atau paid tier;
- keputusan retensi gambar dan respons AI;
- dataset ground truth;
- aturan kapan hasil masuk review manual.

---

# 23. Keputusan yang Masih Harus Disetujui

Hal berikut tidak boleh diasumsikan sudah diputuskan:

| ID | Keputusan | Rekomendasi awal |
|---|---|---|
| ADR-01 | Mode awal Gemini | `shadow` |
| ADR-02 | Model Gemini | Pilih model multimodal yang tersedia dan lolos benchmark |
| ADR-03 | Pemanggilan Gemini | Selective, bukan semua gambar |
| ADR-04 | Field konflik | Masuk `review`, tidak overwrite otomatis |
| ADR-05 | Nilai tanpa evidence | Tolak |
| ADR-06 | Cache | Hash gambar + model + prompt + schema version |
| ADR-07 | Audit MVP | JSONL terpisah |
| ADR-08 | Penyimpanan permanen | Evaluasi tabel audit PostgreSQL pada fase lanjutan |
| ADR-09 | Kuota | Tetapkan guard berdasarkan rate limit project aktual |
| ADR-10 | Scheduler | Pilih berdasarkan host deployment |

### 23.1 Keputusan yang sudah diambil pada implementasi (status: implemented, menunggu validasi benchmark)

| ID | Keputusan | Yang diambil | Status |
|---|---|---|---|
| ADR-01 | Mode awal Gemini | `shadow` sebagai default; `GEMINI_ENABLED=false` sebagai default keamanan | Diimplementasikan |
| ADR-02 | Model Gemini | Tidak di-hardcode. `GEMINI_MODEL` wajib diisi eksplisit saat Gemini aktif. Model default yang lolos benchmark: `gemini-3.5-flash-lite` (lihat ADR-16) | Terverifikasi lewat benchmark |
| ADR-03 | Pemanggilan Gemini | Selective — hanya saat quality gate menandai masalah | Diimplementasikan |
| ADR-04 | Field konflik | Masuk `review`, tidak overwrite otomatis; posting yang konflik dipaksa `review` **hanya di mode `active`** — di mode `shadow`/`disabled` hasil final wajib identik baseline (garansi shadow) | Diimplementasikan |
| ADR-05 | Nilai tanpa evidence | Ditolak, field dikosongkan (nilai extractor dipertahankan) | Diimplementasikan |
| ADR-06 | Cache | `sha256(gambar + prompt_version + schema_version + model_id)` di `data/gemini-registry.json` | Diimplementasikan |
| ADR-07 | Audit MVP | JSONL terpisah di `data/audit/gemini-audit.jsonl` | Diimplementasikan |
| ADR-08 | Penyimpanan permanen | Audit PostgreSQL `extraction_ai_runs` BELUM dibuat; JSONL dipakai dulu | Menunggu keputusan |
| ADR-09 | Kuota | Guard internal per run/per hari + circuit breaker; batas provider diverifikasi manual | Diimplementasikan (nilaiKuota belum diverifikasi) |
| ADR-10 | Scheduler | Belum;Dibiarkan ke lingkungan deployment | Menunggu keputusan |
| ADR-11 | Rename camelCase → snake_case | `field-reconciler.ts` tetap camelCase; rename terjadi satu kali di `src/index.ts` saat membentuk `JobPosting` | Diimplementasikan |
| ADR-12 | Nasib `applicationDeadline` | Opsi (b): internal/audit-only, tidak masuk CSV/DB. Dokumenasi di `src/job-posting.ts` | Diimplementasikan |
| ADR-13 | Nasib `salaryText` | Opsi (b): dibuang setelah parsing; tidak masuk CSV/DB | Diimplementasikan |
| ADR-14 | Ejaan enum dari model | Nilai enum dicocokkan dengan normalisasi (spasi/tanda hubung → `_`) plus tabel alias (`F&B` → `fnb`, `Full Time` → `full_time`, `per bulan` → `month`). Alias hanya memetakan ke enum kontrak, tidak menambah kategori baru | Diimplementasikan |
| ADR-15 | Koreksi nilai extractor yang "terbukti salah" | TDD §Phase 5: hanya field kosong atau terbukti salah yang boleh diisi Gemini. Jika nilai extractor **tidak didukung teks sumber** dan nilai Gemini didukung → nilai extractor diganti (bukan conflict). Selain itu tetap conflict → `review` | Diimplementasikan (diukur lewat benchmark) |
| ADR-16 | Model yang dipakai | Tidak di-hardcode. Benchmark 22 Des 2026: `gemini-3.5-flash-lite` (12 s/pemanggilan, schema diterima, 12/12 sukses); `gemini-3.8-flash` jalan tetapi 367 s/pemanggilan dan sempat kena 503 "high demand"; `gemini-2.5-flash`/`-lite` sudah "no longer available to new users" | Terverifikasi lewat benchmark |

Catatan: ADR-08 dan ADR-10 sengaja belum dikerjakan. Tabel `extraction_ai_runs` pada bagian 16.2 tetap hanya usulan dan belum dibuat di `db/schema.sql`.

---

# 24. Definition of Done

Integrasi tidak boleh dianggap selesai sebelum semua poin berikut terpenuhi.

Status per 22 Des 2026: `[x]` berarti sudah diverifikasi pada kode atau uji yang dijalankan; `[ ]` berarti belum. Keterangan singkat menunjuk buktinya.

## Kode dan arsitektur
- [x] Gemini berada di modul terpisah. (`src/ai/`)
- [x] PaddleOCR tetap berjalan tanpa Gemini. (`GEMINI_ENABLED=false` default; test "mode disabled → tidak ada request keluar")
- [x] Mode `disabled`, `shadow`, dan `active` berfungsi. (test `npm run test:gemini`: 48/48 lulus)
- [x] Kontrak data memiliki versi. (`GEMINI_SCHEMA_VERSION`, `GEMINI_PROMPT_VERSION`)
- [x] Field reconciliation memiliki aturan eksplisit. (`src/extraction/field-reconciler.ts` + test konflik/koreksi)
- [x] Gemini tidak menentukan status final. (validator deterministik tetap gerbang akhir; shadow guarantee LOLOS 12/12)
- [x] Tidak ada secret di source code. (`.env` di-ignore; hanya `.env.example` yang di-commit)

## Kualitas data
- [x] Respons AI divalidasi dengan schema. (`gemini-response-validator.ts`)
- [x] Enum mengikuti kontrak Bluecollar. (normalisasi + tabel alias, ADR-14)
- [x] Field tanpa evidence tidak digunakan. (16 nilai ditolak di benchmark §17.4; test)
- [x] Konflik dicatat. (audit JSONL + status `review`)
- [x] Dataset benchmark tersedia. (`data/benchmark/`, 12 item berlabel)
- [x] Hasil dibandingkan dengan baseline. (§17.4)

## Reliability
- [x] Timeout tersedia. (`GEMINI_TIMEOUT_MS`)
- [x] Retry terbatas. (test "retry terbatas: maxRetries=2 → maksimal 3 percobaan")
- [x] Backoff tersedia. (exponential + jitter di `gemini-service.ts`)
- [x] Quota guard tersedia. (test "kuota harian habis → skip tanpa memanggil API")
- [x] Cache bekerja. (test cache key + registry)
- [x] Fallback bekerja. (test "gagal → fallback, bukan error fatal")
- [x] Circuit breaker diuji. (test "circuit breaker: setelah N kegagalan beruntun, request berikutnya dilewati")

## Operasional
- [x] Logging terstruktur tersedia. (`src/ai/gemini-service.ts` + `src/ai/gemini-client.ts` memakai `src/logger.ts` lewat antarmuka `AiLogger`; event request, cache hit, retry, circuit breaker, sukses, dan error tercatat di `logs/crawler-*.log`. Audit JSONL tetap terpisah)
- [x] Token usage dicatat jika tersedia. (benchmark mencatat in/out token; `data/gemini-usage.json`)
- [x] Batas pesan crawler diuji. (`scripts/test-telegram-pagination.ts`)
- [ ] Scheduler dikonfigurasi. (ADR-10, 아직 milik lingkungan deployment)
- [x] Lock mencegah proses bersamaan. (logika lock dipisah ke `src/crawler-lock.ts`; test otomatis `npm run test:lock`: 6 lulus, 0 gagal)
- [x] Runbook pemulihan tersedia. (`docs/runbook-pemulihan-crawler.md`: diagnosis berurutan, 11 skenario kegagalan + langkah pemulihan, cara mematikan AI tanpa mengubah kode, dan daftar bahan eskalasi)

## Dokumentasi dan integrasi
- [x] `.env.example` diperbarui.
- [x] README diperbarui. (bagian "Integrasi Gemini Vision (opsional)")
- [x] Data dictionary diperbarui jika kontrak data berubah. (kontrak tidak masuk CSV/DB — ADR-12/13 — entri jejak proses AI didokumentasikan di `docs/data-dictionary.md`: audit JSONL, registry, usage, dan log terstruktur)
- [x] `db/schema.sql` diperbarui jika tabel/kolom database berubah. (tidak ada perubahan skema; `extraction_ai_runs` belum dibuat — ADR-08)
- [x] `npm run typecheck` lulus. (22 Des 2026)
- [x] Test suite lulus. (`npm run test:gemini`: 48 lulus, 0 gagal)
- [x] `git diff --check` bersih. (22 Des 2026)

---

# 25. Kesimpulan dan Rekomendasi Akhir

Integrasi Gemini Vision layak diuji sebagai lapisan verifikasi multimodal untuk Bluecollar. Arsitektur yang paling aman adalah mempertahankan PaddleOCR dan extractor sebagai baseline, kemudian menambahkan Gemini secara selektif untuk memeriksa gambar asli dan memperbaiki kandidat field yang belum lengkap atau meragukan.

Keputusan ini didasarkan pada tiga alasan:

1. **Efisiensi:** tidak semua gambar membutuhkan model AI. Quality gate dan cache menekan request, latency, dan biaya.
2. **Keandalan:** pipeline lama tetap dapat berjalan ketika API AI gagal.
3. **Kualitas data:** Gemini dapat membantu memahami konteks visual, tetapi bukti, schema, rekonsiliasi, dan validator tetap mengendalikan hasil akhir.

Untuk kondisi rencana enam channel, lima pesan per channel, dan satu run per hari, batas teoritisnya adalah 900 pesan per bulan. Angka request Gemini akan lebih rendah jika selective routing dan cache bekerja. Kecukupan Free Tier harus diputuskan berdasarkan rate limit aktual di project Google AI Studio, bukan sekadar total bulanan.

**Rekomendasi implementasi:** Phase 0–5 sudah berjalan dan mode default tetap `shadow`. Benchmark 22 Des 2026 (12 item, `gemini-3.5-flash-lite`) menunjukkan perbaikan exact match pada field yang diukur tanpa menaikkan unsupported-value rate, dan shadow guarantee tetap LOLOS. Langkah berikutnya bukan langsung mengaktifkan mode `active`, melainkan:

1. Perbesar dataset berlabel (12 item terlalu kecil untuk menyimpulkan kualitas produksi; silent FP rate `locationCity` 25% perlu diperiksa).
2. Putuskan mode `active` per field: `companyName` (+41.7%, FP 0%) dan `applyContact` (+16.7%, FP 0%) memberi gain terbesar tanpa false positive, sedangkan `locationCity` tidak menambah akurasi (0.0%) dengan FP rate 25% — field itu belum layak aktif.
3. Lengkapi sisi operasional yang masih kosong (§24): runbook pemulihan, keputusan scheduler (ADR-10), penyimpanan audit permanen (ADR-08), dan entri audit AI di `docs/data-dictionary.md`. (Test circuit breaker dan log terstruktur di `src/ai/` sudah selesai.)

---

# Lampiran A. Referensi Repository

Source code yang menjadi dasar analisis:
- `src/config.ts`
- `src/index.ts`
- `src/sources/telegram.ts`
- `src/checkpoint.ts`
- `src/media/media-downloader.ts`
- `src/media/media-registry.ts`
- `src/media/text-combiner.ts`
- `src/ocr/ocr-service.ts`
- `src/ocr/ocr-types.ts`
- `src/ocr/engines/engine-factory.ts`
- `src/ocr/engines/ocr-engine.interface.ts`
- `src/ocr/engines/paddle.engine.ts`
- `src/extractor.ts`
- `src/normalizer.ts`
- `src/validator.ts`
- `src/job-posting.ts`
- `src/csv.ts`
- `db/schema.sql`
- `package.json`
- `.env.example`

Repository: https://github.com/harun1607/bluecollar-job-crawler

Catatan: source code dapat berubah setelah dokumen ini dibuat. Sebelum implementasi, lakukan pemeriksaan ulang pada commit/branch yang akan menjadi target.

# Lampiran B. Referensi Dokumentasi Eksternal

1. Gemini API - Getting Started  
   https://ai.google.dev/gemini-api/docs/get-started

2. Gemini API - Image Understanding  
   https://ai.google.dev/gemini-api/docs/vision

3. Gemini API - Structured Output  
   https://ai.google.dev/gemini-api/docs/structured-output

4. Gemini API - Rate Limits  
   https://ai.google.dev/gemini-api/docs/rate-limits

5. Gemini API - Pricing  
   https://ai.google.dev/gemini-api/docs/pricing

6. Google Gen AI SDK for JavaScript/TypeScript  
   https://github.com/googleapis/js-genai

7. ISO/IEC/IEEE 29148 - Requirements Engineering  
   https://www.iso.org/standard/72089.html

8. ISO/IEC/IEEE 42010 - Architecture Description  
   https://www.iso.org/standard/74393.html

9. ISO/IEC 25010 - Product Quality Model  
   https://www.iso.org/standard/78176.html

10. OWASP Cheat Sheet Series  
    https://cheatsheetseries.owasp.org/

> Tautan dokumentasi provider dan standar perlu diperiksa kembali pada saat implementasi karena versi API, nama model, harga, batas penggunaan, dan edisi standar dapat berubah.

Lampiran C. Pemetaan Field: Skema Respons Gemini ↔ Extractor ↔ Kontrak Data Final (JobPosting/CSV)

Tabel ini menutup gap yang disebutkan di catatan tinjauan: dokumen versi 1.0 belum menunjukkan pemetaan eksplisit antara penamaan field pada skema respons Gemini (bagian 7.2), penamaan field pada ExtractedJob (src/extractor.ts), dan penamaan field pada kontrak final JobPosting/CSV_COLUMNS (src/job-posting.ts). Ketiganya tidak memakai konvensi penamaan yang sama, dan satu field (applicationDeadline) ternyata tidak punya tujuan akhir sama sekali di kontrak final.

C.1 Tabel pemetaan lengkap
Field skema Gemini (bagian 7.2, camelCase)	Field ExtractedJob (src/extractor.ts, camelCase)	Field JobPosting/CSV_COLUMNS (src/job-posting.ts, snake_case)	Status pemetaan
jobTitle	jobTitle	title	Perlu rename saat reconciliation → final
companyName	companyName	company_name	Perlu rename saat reconciliation → final
category	category	category	Nama sama, tipe Category sama
employmentType	employmentType	employment_type	Perlu rename saat reconciliation → final
locationCity	locationCity	location_city	Perlu rename saat reconciliation → final
locationProvince	locationProvince	location_province	Perlu rename saat reconciliation → final
salaryMin	salaryMin	salary_min	Perlu rename saat reconciliation → final
salaryMax	salaryMax	salary_max	Perlu rename saat reconciliation → final
salaryPeriod	salaryPeriod	salary_period	Perlu rename saat reconciliation → final
salaryText	salaryText	(tidak ada di JobPosting/CSV)	Tidak punya tujuan akhir — hanya artefak internal extractor, tidak pernah ditulis ke CSV/DB. Perlu keputusan eksplisit: dibuang, atau disimpan di audit JSONL saja.
requirements	requirements	requirements	Nama sama
applyContact	applyContact	apply_contact	Perlu rename saat reconciliation → final
(tidak ada di contoh 7.2)	applicationDeadline	(tidak ada di JobPosting/CSV)	Gap nyata — extractor sudah menghasilkan field ini (extractDeadline() di src/extractor.ts), tapi JobPosting interface dan CSV_COLUMNS tidak punya kolom deadline sama sekali. Field ini sudah "menggantung" sejak sebelum rencana integrasi Gemini dibuat.
(tidak ada di extractor/Gemini)	—	source, source_url, source_post_id, dedupe_hash, raw_text, posted_at, crawled_at	Field ini diisi oleh orchestrator (index.ts)/pipeline, bukan oleh extractor atau Gemini. Tidak relevan untuk reconciliation AI.
C.2 Keputusan yang perlu ditambahkan ke Bagian 23 (ADR)
ID	Keputusan	Rekomendasi awal
ADR-11	Siapa yang melakukan rename camelCase → snake_case: Field Reconciler atau Final Normalizer?	Field Reconciler menghasilkan objek camelCase (konsisten dengan ExtractedJob); rename ke snake_case dilakukan satu tempat saja, tepat sebelum dikirim ke normalizeJob()/CSV writer, supaya tidak ada dua tempat yang melakukan mapping berbeda.
ADR-12	Nasib applicationDeadline	Pilih salah satu: (a) tambahkan kolom application_deadline ke JobPosting, CSV_COLUMNS, dan db/schema.sql secara resmi lewat migration terpisah; atau (b) nyatakan eksplisit bahwa field ini hanya untuk kebutuhan internal/audit dan tidak pernah masuk output final. Jangan dibiarkan ambigu seperti saat ini.
ADR-13	Nasib salaryText	Sama seperti ADR-12: tentukan apakah disimpan di audit JSONL sebagai bukti/evidence untuk salaryMin/salaryMax, atau dibuang setelah parsing.
C.3 Catatan implementasi untuk field-reconciler.ts

Berdasarkan Bagian 9.2 TDD, field-reconciler.ts bertugas "menggabungkan field berdasarkan aturan" tapi tidak boleh "menulis file". Tambahkan ke tanggung jawabnya:

Menerima input dan menghasilkan output dalam penamaan ExtractedJob (camelCase), agar konsisten dengan extractor yang sudah ada.
Tidak bertanggung jawab melakukan rename ke snake_case — itu tetap jadi tugas langkah setelahnya (sebelum/di dalam normalizeJob() atau titik serah-terima ke JobPosting), supaya satu field tidak di-rename di dua tempat berbeda secara tidak sengaja.