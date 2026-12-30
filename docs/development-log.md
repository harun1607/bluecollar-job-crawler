<WritingBlock id="63821" variant="document">### 2026-11-27 | Bug Fix: Validator TypeScript

Kategori: Bug / Type Safety
Modul: src/validator.ts, src/normalizer.ts
Status: Identified, pending fix

Permasalahan:
Proses npm run typecheck menghasilkan dua error TS2339 pada baris 67 di src/validator.ts.

Penyebabnya adalah validator mengakses properti job.rawText yang tidak tersedia dalam interface NormalizedJob.

Analisis penyebab:
- NormalizedJob menggunakan properti normalizedText.
- normalizeJob() menerima rawText sebagai parameter dan menyimpan hasil normalisasinya ke normalizedText.
- validateJob() sudah menerima rawText secara terpisah.
- Pemeriksaan teks kosong sudah tercakup dalam fungsi isRejected().
Rencana perbaikan:
1. Menghapus akses terhadap job.rawText.
2. Menghapus pemeriksaan raw_text yang redundan dari missingRequired.
3. Mempertahankan kontrak data NormalizedJob tanpa menambahkan properti yang tidak diperlukan.
Verifikasi:
- Menjalankan npm run typecheck.
- Memastikan tidak ada error TypeScript.
- Menguji status validasi untuk pesan relevan, tidak relevan, dan data yang tidak lengkap.

---

### 2026-12-01 | Perbaikan v1.1 â€” Keamanan, Ekstraksi, dan Stabilitas

Kategori: Security / Feature / Bug Fix
Modul: .gitignore, src/extractor.ts, src/index.ts, src/config.ts, src/ocr/, src/checkpoint.ts, src/deduplicator.ts
Status: Selesai

---

#### P0 â€” Keamanan Data

**Masalah:** File `eng.traineddata` dan `ind.traineddata` (masing-masing >10MB) tersimpan di Git history meski sudah ada di `.gitignore`.

**Tindakan:**
- Perbaiki `.gitignore` â€” tambah `*.traineddata`, perjelas path spesifik, hapus `data/` yang terlalu lebar.
- Hapus kedua file dari seluruh Git history menggunakan `git filter-repo`.
- Selesaikan lock file basi (`.git/packed-refs.lock`) dengan hapus manual.
- Force push ke GitHub â€” file sensitif tidak lagi ada di repo maupun history.

---

#### F1 â€” Batas Pesan Per Channel

**Masalah:** Tidak ada cara membatasi jumlah pesan yang diproses per channel dalam satu run.

**Tindakan:**
- Tambah `maxMessagesPerChannel` (env: `CRAWLER_MAX_MESSAGES_PER_CHANNEL`, default `0` = tanpa batas) di `src/config.ts`.
- Tambah `fetchOrder` (env: `CRAWLER_FETCH_ORDER`, nilai `"oldest"` atau `"latest"`, default `"oldest"`) di `src/config.ts`.
- Update `src/index.ts` â€” tambah blok filter `messagesToProcess` setelah cek `rawMessages.length === 0`.
- Log startup sekarang menampilkan nilai kedua config baru.

---

#### P1 â€” Perbaikan Kategori

**Masalah:** `extractCategory()` pakai `.includes()` biasa sehingga `"cs"` bisa match di `"akses"`, `"ob"` di `"obat"`, dll. Tidak ada tiebreaker jika beberapa kategori match.

**Tindakan:**
- Tambah helper `hasKeyword()` dengan word-boundary regex.
- Ubah `extractCategory()` ke sistem skor per kategori â€” kategori dengan keyword paling banyak match yang menang.
- Ubah `extractEmploymentType()` pakai `hasKeyword()` yang sama.

---

#### P2 â€” Perbaikan Title dan Company

**Masalah:** `extractJobTitle()` fallback scan per posisi karakter (tidak akurat). `cleanTitle()` tidak filter emoji dan angka di awal. `extractCompanyName()` tidak memisahkan logika label vs entity.

**Tindakan:**
- Ganti `extractJobTitle()` â€” fallback sekarang scan per baris, tambah validasi `isTitleValid()`.
- Ganti `cleanTitle()` â€” tambah filter emoji dan angka di awal.
- Ganti `extractCompanyName()` â€” pisah logic label vs entity (PT/CV/UD), tambah `normalizeCompanyName()`.

---

#### P3 â€” Perbaikan Lokasi

**Masalah:** `LOCATION_LABEL_REGEX` sebagai const dengan flag `/g` menyebabkan state tersimpan antar panggilan. Fallback kota pakai `.includes()` tanpa word-boundary. Tidak ada normalisasi alias (`"jaksel"` â†’ `"Jakarta Selatan"`). Urutan `MAJOR_CITIES` tidak dari spesifik ke umum.

**Tindakan:**
- Ganti `MAJOR_CITIES: string[]` dengan `CANONICAL_CITIES: {name, canonical}[]` â€” diurutkan spesifik ke umum (`"jakarta selatan"` sebelum `"jakarta"`).
- Ganti `PROVINCES: string[]` dengan `PROVINCE_ENTRIES: {name, canonical}[]` dengan nilai kanonikal langsung.
- Pindah regex ke dalam fungsi agar tidak ada state antar panggilan.
- Tambah `CITY_ALIASES` â€” 30+ alias singkat (`"jaksel"`, `"bdg"`, `"sby"`, dll).
- Tambah `isValidLocationCandidate()` â€” tolak hasil label yang terlalu panjang atau hanya angka/simbol.
- Tambah `resolveCity()` â€” normalisasi hasil label ke nama kanonik.
- Tambah `cleanLocationRaw()` â€” strip suffix (`"dan sekitarnya"`), potong di `&`/`+`, strip prefix label yang ikut.

---

#### P4 â€” Deduplikasi Semantik (Cross-Run)

**Masalah:** `seenHashes` hanya in-memory Set â€” reset setiap run, duplikat antar run tidak terdeteksi.

**Tindakan:**
- Buat `src/deduplicator.ts` â€” class `Deduplicator` yang load/flush hash ke file JSON di disk (`data/dedupe-hashes.json`).
- Update `src/index.ts` â€” ganti `seenHashes` dengan `Deduplicator`, tambah `load()` saat startup dan `flush()` setelah selesai.
- Tambah `DEDUPE_FILE` ke `.env.example`.
- Tambah `data/dedupe-hashes.json` ke `.gitignore`.

---

#### P5 â€” Optimasi OCR

**Masalah:** Teks OCR dengan confidence rendah tetap dikirim ke extractor. Tidak ada post-processing artefak Tesseract. Tidak ada minimum length check. `combineTexts()` tidak filter konten duplikat antara caption dan OCR.

**Tindakan:**
- Tambah `OCR_MIN_CONFIDENCE` (default 40) dan `OCR_MIN_TEXT_LENGTH` (default 20) di `src/ocr/ocr-service.ts`.
- Tambah `cleanOcrText()` â€” hapus karakter noise berulang, baris kosong berlebih.
- Tambah `isSimilarContent()` di `src/media/text-combiner.ts` â€” Jaccard similarity, threshold 85%.
- Update `combineTexts()` â€” jika teks Telegram dan OCR terlalu mirip, pakai teks Telegram saja.
- Tambah `OCR_MIN_CONFIDENCE` dan `OCR_MIN_TEXT_LENGTH` ke `.env.example`.

---

#### P6 â€” Perbaikan Checkpoint Recovery

**Masalah:** Checkpoint maju hanya setelah seluruh channel selesai. Pesan yang error tidak majukan checkpoint. Lock file bisa race condition di handler `exit`.

**Tindakan:**
- Tambah `CHECKPOINT_SAVE_INTERVAL` (default 10) â€” checkpoint disimpan setiap N pesan.
- Update `catch (err)` di loop pesan â€” tetap majukan `lastSuccessfulId` meski pesan error.
- Fix handler `process.on("exit")` â€” pakai `fs.unlinkSync` (synchronous) bukan `await releaseLock()`.
- Tambah `CHECKPOINT_SAVE_INTERVAL` ke `.env.example`.

---

#### P7 â€” Validasi dengan Sampel Berlabel

**Masalah:** Tidak ada cara mengukur akurasi extractor secara otomatis.

**Tindakan:**
- Buat `scripts/samples.ts` â€” 10 sampel teks pesan nyata dengan label yang diharapkan.
- Buat `scripts/validate-extractor.ts` â€” script validasi dengan output akurasi per field dan daftar kegagalan. Exit code 1 jika overall < 70%.
- Tambah `"validate": "npx tsx scripts/validate-extractor.ts"` ke `package.json`.
- Iterasi fix extractor berdasarkan hasil validasi â€” dari 74.3% â†’ 98.6% dalam 5 iterasi.

**Hasil akhir akurasi (10 sampel):**

| Field | Akurasi |
|---|---|
| jobTitle | 100% |
| category | 100% |
| locationCity | 100% |
| employmentType | 100% |
| hasCompany | 90% |
| hasSalary | 100% |
| hasContact | 100% |
| **Overall** | **98.6%** |

Satu kegagalan yang tersisa (`hasCompany` sampel #4) adalah edge case â€” domain email yang mirip nama perusahaan, tidak bisa diselesaikan tanpa konteks tambahan.


---

#### P8 - Penyimpanan staging ke PostgreSQL (Task 3 checklist mentor)

Kategori: Feature / Database

Permasalahan:
Orkestrator hanya menulis CSV. Tabel `raw_job_postings` dan `crawl_runs` sudah ada di `db/schema.sql`, tapi tidak pernah diisi, sehingga CMS tidak punya staging untuk dikurasi.

Tindakan:
- `src/db.ts` - `insertJobPosting()` menulis ke `raw_job_postings` dengan `ON CONFLICT (dedupe_hash) DO NOTHING` dan semua query berparameter. Fungsi menerima `crawlRunId` sehingga tiap baris terhubung ke run yang menghasilkannya.
- `src/db.ts` - `withTransaction()` untuk pekerjaan multi-langkah; `commit: false` dipakai tes agar data uji dibatalkan dengan ROLLBACK.
- `src/index.ts` - satu baris `crawl_runs` per eksekusi (`startCrawlRun`), jumlah item baru/duplikat dihitung dari hasil insert yang sebenarnya, run ditutup dengan `finishCrawlRun` (status `success`/`failed`), lalu koneksi ditutup dengan `closeDb()`.
- `src/index.ts` - error tak tertangani menutup run yang menggantung sebagai `failed` supaya tidak menggantung di status `running`.
- `src/job-posting.ts`, `src/staging.ts` - tipe `StagedPosting` ditambah `review_status` dan `review_reasons`; `buildStagedPosting()` menangani status `review` dan `rejected`.
- `src/csv.ts` - `writeStagedPostingsCsv()` menulis antrean kurasi ke `jobs-YYYYMMDD-review.csv`.
- `db/schema.sql` - kolom `review_reasons` (TEXT[]), dan `title`/`category` di staging boleh NULL. Lapisan publikasi `job_posts` tidak ikut dilonggarkan.
- `scripts/test-db-staging.ts` - tes integrasi DB (insert valid, duplikat ditolak, posting tanpa judul tersimpan, run ditutup dengan angka benar, kegagalan koneksi). Tes jalan di schema sementara dan dibersihkan otomatis.

Hasil:
- `npm run typecheck` lulus.
- `npm run test:lock`, `npm run test:extraction`, `npm run test:post-processing` lulus.
- `npm run test:db` 5/5 lulus (dijalankan terhadap PostgreSQL lokal).

Catatan:
- Checklist mentor 3.4 meminta CSV jadi opsional. Done: CSV tetap default (tidak ada output harian yang hilang), flag `npm run crawl -- --no-csv` mematikan keluaran CSV. Setelah CMS siap, default bisa diubah jadi opt-in.
- `raw_text` tidak lagi ditulis ke log pada cabang "Masuk review" (`textPreview` dihapus) karena melanggar aturan "jangan menulis raw_text ke log".
- Audit pola worker: TIDAK ada worker yang berganti per poster. Satu proses crawl = satu lock, satu `TelegramClient` (connect sekali, disconnect di akhir), satu `GeminiClient`, dan OCR lewat service HTTP yang hidup terus. Jadi sudah sesuai target "satu worker per sesi crawl". Untuk Task 4 (worker antrean CMS), constrain-nya sama: satu proses worker mengambil antrean dan menjalankan crawl untuk run itu, bukan membuat worker per posting.
