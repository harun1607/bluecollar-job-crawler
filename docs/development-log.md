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

#### P8 - Gemini Vision: TDD diperbarui + pipeline dibuat jalan nyata

Tanggal: 2026-12-22/23. Status: selesai, belum di-commit (disimpan oleh penulis repo).

**Dokumen (TDD-Bluecollar-Gemini-Vision-v1.0.md):**
- Header: status `Proposed Design` -> `Implemented (Phase 1-5)`.
- 17.4 diisi angka benchmark nyata (`data/benchmark/benchmark-2026-12-22T07-00-49.json`, mode shadow, model `gemini-3.5-flash-lite`, 12 item): akurasi per field, 16 nilai tanpa evidence ditolak di 10/12 item, konflik di 7/12 item.
- 23.1: ADR-02 -> terverifikasi; ADR-04 -> konflik hanya menaikkan status di mode `active`; ADR-14/15/16 ditambahkan.
- 24: checklist 29/33 tercentang. Sisa 4: logging terstruktur di `src/ai/`, scheduler (ADR-10), runbook lengkap, entri audit AI di `docs/data-dictionary.md`.

**Bug yang ketahuan dari run nyata:**
1. `src/index.ts` + `src/ocr/ocr-service.ts`: service PaddleOCR mati -> run fatal exit 1. Sekarang degradas (semua media `ocrStatus="failed"`, Gemini tetap membaca gambar asli, sesuai TDD 6.5).
2. Mode `shadow` menaikkan status posting ke `review` karena konflik AI -> hasil final != baseline (garansi shadow dilanggar). Diperbaiki dengan `aiConflictsAffectStatus()` di `src/extraction/apply-ai-result.ts`; hanya mode `active` yang boleh mengubah status.

**Fasilitas baru:**
- `scripts/preflight.ts` + `npm run preflight`: cek env wajib, session Telegram, channel aktif, key/model Gemini, health service OCR. Exit 1 + daftar perbaikan kalau ada prasyarat fatal.
- `.env.example` lengkap (Telegram, storage, OCR, DB, logging) + `GEMINI_MODEL=gemini-3.5-flash-lite`.
- `README.md`: bagian prasyarat (start service OCR, generate session) + tabel "Kalau ada masalah".
- Test circuit breaker (DoD item yang kosong). `npm run test:gemini`: 42 lulus, 0 gagal.

**Verifikasi:** `tsc --noEmit` OK; 3 run nyata ke Telegram (baseline vs shadow: accepted/review/rejected identik, CSV shadow tidak berubah); `git diff --check` bersih.

**Belum dikerjakan / langkah berikutnya:**
- 1 run kecil mode `active` + review manual (Active mode belum pernah dipakai sungguhan; selalu shadow).
- 4 checklist §24 yang tersisa; Phase 6 (scheduler, runbook, retensi audit, alert) belum mulai.
- `extraction_ai_runs` (ADR-08) ditunda ke Phase 3 PostgreSQL = ranah mentor; `src/db/schema.sql` sengaja tidak disentuh.
- `data/media/` belum di-gitignore -> file gambar hasil download muncul untracked (dibiarkan, jangan commit).

---

#### P9 — Logging terstruktur di `src/ai/`

Tanggal: 2026-12-23. Status: selesai.

**Masalah:** Modul AI (`src/ai/`) tidak memakai logger terstruktur milik crawler.
 Kegagalan provider, retry, cache hit, dan quota guard hanya terlihat lewat
 audit JSONL — tidak bisa dicari lewat `logs/crawler-*.log` seperti lapisan
 crawler lain (TDD §24 masih `[ ]`).

**Tindakan:**
- Tambah antarmuka `AiLogger` di `src/ai/gemini-types.ts` (structural, bukan
  class `Logger`) supaya `src/ai/` tidak terikat implementasi logger dan bisa
  diuji dengan stub.
- `src/ai/gemini-service.ts`: constructor menerima logger opsional. Event yang
  dicatat — request terkirim, cache hit, quota guard (per-run/per-hari),
  circuit breaker terbuka, respons tidak valid, percobaan ulang, sukses
  (termasuk token usage), dan kegagalan (kategori error).
- `src/ai/gemini-client.ts`: catat request yang dikirim dan kegagalan provider.
  Pesan error yang masuk log sudah melewati `sanitizeMessage`, jadi API key
  tidak ikut terbawa.
- `src/index.ts`:(logger dari `createLogger` diteruskan ke client dan service.
- `scripts/test-gemini-pipeline.ts`: 6 test baru (48 lulus total) — success,
  failure, circuit breaker, cache hit, client, dan pipeline tanpa logger.

**Verifikasi:** `npm run typecheck` OK; `npm run test:gemini` 48 lulus, 0 gagal;
`git diff --check` bersih.

**Catatan:** logger bersifat opsional — modul AI tetap bisa dipakai tanpa
logger (dipakai benchmark dan unit test). Tidak ada perubahan skema database
maupun perilaku pipeline: mode `shadow` dan `active` tidak berubah.

**Belum dikerjakan:** runbook pemulihan, entri audit AI di
`docs/data-dictionary.md`, scheduler (ADR-10), dan `extraction_ai_runs`
(ADR-08) masih kosong.
