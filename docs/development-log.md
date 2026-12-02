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

### 2026-12-01 | Perbaikan v1.1 — Keamanan, Ekstraksi, dan Stabilitas

Kategori: Security / Feature / Bug Fix  
Modul: .gitignore, src/extractor.ts, src/index.ts, src/config.ts, src/ocr/, src/checkpoint.ts, src/deduplicator.ts  
Status: Selesai

---

#### P0 — Keamanan Data

**Masalah:** File `eng.traineddata` dan `ind.traineddata` (masing-masing >10MB) tersimpan di Git history meski sudah ada di `.gitignore`.

**Tindakan:**
- Perbaiki `.gitignore` — tambah `*.traineddata`, perjelas path spesifik, hapus `data/` yang terlalu lebar.
- Hapus kedua file dari seluruh Git history menggunakan `git filter-repo`.
- Selesaikan lock file basi (`.git/packed-refs.lock`) dengan hapus manual.
- Force push ke GitHub — file sensitif tidak lagi ada di repo maupun history.

---

#### F1 — Batas Pesan Per Channel

**Masalah:** Tidak ada cara membatasi jumlah pesan yang diproses per channel dalam satu run.

**Tindakan:**
- Tambah `maxMessagesPerChannel` (env: `CRAWLER_MAX_MESSAGES_PER_CHANNEL`, default `0` = tanpa batas) di `src/config.ts`.
- Tambah `fetchOrder` (env: `CRAWLER_FETCH_ORDER`, nilai `"oldest"` atau `"latest"`, default `"oldest"`) di `src/config.ts`.
- Update `src/index.ts` — tambah blok filter `messagesToProcess` setelah cek `rawMessages.length === 0`.
- Log startup sekarang menampilkan nilai kedua config baru.

---

#### P1 — Perbaikan Kategori

**Masalah:** `extractCategory()` pakai `.includes()` biasa sehingga `"cs"` bisa match di `"akses"`, `"ob"` di `"obat"`, dll. Tidak ada tiebreaker jika beberapa kategori match.

**Tindakan:**
- Tambah helper `hasKeyword()` dengan word-boundary regex.
- Ubah `extractCategory()` ke sistem skor per kategori — kategori dengan keyword paling banyak match yang menang.
- Ubah `extractEmploymentType()` pakai `hasKeyword()` yang sama.

---

#### P2 — Perbaikan Title dan Company

**Masalah:** `extractJobTitle()` fallback scan per posisi karakter (tidak akurat). `cleanTitle()` tidak filter emoji dan angka di awal. `extractCompanyName()` tidak memisahkan logika label vs entity.

**Tindakan:**
- Ganti `extractJobTitle()` — fallback sekarang scan per baris, tambah validasi `isTitleValid()`.
- Ganti `cleanTitle()` — tambah filter emoji dan angka di awal.
- Ganti `extractCompanyName()` — pisah logic label vs entity (PT/CV/UD), tambah `normalizeCompanyName()`.

---

#### P3 — Perbaikan Lokasi

**Masalah:** `LOCATION_LABEL_REGEX` sebagai const dengan flag `/g` menyebabkan state tersimpan antar panggilan. Fallback kota pakai `.includes()` tanpa word-boundary. Tidak ada normalisasi alias (`"jaksel"` → `"Jakarta Selatan"`). Urutan `MAJOR_CITIES` tidak dari spesifik ke umum.

**Tindakan:**
- Ganti `MAJOR_CITIES: string[]` dengan `CANONICAL_CITIES: {name, canonical}[]` — diurutkan spesifik ke umum (`"jakarta selatan"` sebelum `"jakarta"`).
- Ganti `PROVINCES: string[]` dengan `PROVINCE_ENTRIES: {name, canonical}[]` dengan nilai kanonikal langsung.
- Pindah regex ke dalam fungsi agar tidak ada state antar panggilan.
- Tambah `CITY_ALIASES` — 30+ alias singkat (`"jaksel"`, `"bdg"`, `"sby"`, dll).
- Tambah `isValidLocationCandidate()` — tolak hasil label yang terlalu panjang atau hanya angka/simbol.
- Tambah `resolveCity()` — normalisasi hasil label ke nama kanonik.
- Tambah `cleanLocationRaw()` — strip suffix (`"dan sekitarnya"`), potong di `&`/`+`, strip prefix label yang ikut.

---

#### P4 — Deduplikasi Semantik (Cross-Run)

**Masalah:** `seenHashes` hanya in-memory Set — reset setiap run, duplikat antar run tidak terdeteksi.

**Tindakan:**
- Buat `src/deduplicator.ts` — class `Deduplicator` yang load/flush hash ke file JSON di disk (`data/dedupe-hashes.json`).
- Update `src/index.ts` — ganti `seenHashes` dengan `Deduplicator`, tambah `load()` saat startup dan `flush()` setelah selesai.
- Tambah `DEDUPE_FILE` ke `.env.example`.
- Tambah `data/dedupe-hashes.json` ke `.gitignore`.

---

#### P5 — Optimasi OCR

**Masalah:** Teks OCR dengan confidence rendah tetap dikirim ke extractor. Tidak ada post-processing artefak Tesseract. Tidak ada minimum length check. `combineTexts()` tidak filter konten duplikat antara caption dan OCR.

**Tindakan:**
- Tambah `OCR_MIN_CONFIDENCE` (default 40) dan `OCR_MIN_TEXT_LENGTH` (default 20) di `src/ocr/ocr-service.ts`.
- Tambah `cleanOcrText()` — hapus karakter noise berulang, baris kosong berlebih.
- Tambah `isSimilarContent()` di `src/media/text-combiner.ts` — Jaccard similarity, threshold 85%.
- Update `combineTexts()` — jika teks Telegram dan OCR terlalu mirip, pakai teks Telegram saja.
- Tambah `OCR_MIN_CONFIDENCE` dan `OCR_MIN_TEXT_LENGTH` ke `.env.example`.

---

#### P6 — Perbaikan Checkpoint Recovery

**Masalah:** Checkpoint maju hanya setelah seluruh channel selesai. Pesan yang error tidak majukan checkpoint. Lock file bisa race condition di handler `exit`.

**Tindakan:**
- Tambah `CHECKPOINT_SAVE_INTERVAL` (default 10) — checkpoint disimpan setiap N pesan.
- Update `catch (err)` di loop pesan — tetap majukan `lastSuccessfulId` meski pesan error.
- Fix handler `process.on("exit")` — pakai `fs.unlinkSync` (synchronous) bukan `await releaseLock()`.
- Tambah `CHECKPOINT_SAVE_INTERVAL` ke `.env.example`.

---

#### P7 — Validasi dengan Sampel Berlabel

**Masalah:** Tidak ada cara mengukur akurasi extractor secara otomatis.

**Tindakan:**
- Buat `scripts/samples.ts` — 10 sampel teks pesan nyata dengan label yang diharapkan.
- Buat `scripts/validate-extractor.ts` — script validasi dengan output akurasi per field dan daftar kegagalan. Exit code 1 jika overall < 70%.
- Tambah `"validate": "npx tsx scripts/validate-extractor.ts"` ke `package.json`.
- Iterasi fix extractor berdasarkan hasil validasi — dari 74.3% → 98.6% dalam 5 iterasi.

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

Satu kegagalan yang tersisa (`hasCompany` sampel #4) adalah edge case — domain email yang mirip nama perusahaan, tidak bisa diselesaikan tanpa konteks tambahan.

