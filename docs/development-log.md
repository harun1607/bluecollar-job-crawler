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