# Rencana Perbaikan v1.1 — bluecollar-job-crawler

Tanggal: 1 Desember 2026 | Target: 2 Desember 2026
Dasar: audit `jobs-20261128.csv` (328 baris, run pertama tanpa OCR) dan pembacaan kode `src/`.

> Catatan: angka di dokumen ini adalah **pola error hasil pemeriksaan**, bukan akurasi terlabel.
> Akurasi baru boleh diklaim setelah ada sampel berlabel (lihat P7).

---

## 1. Ringkasan Masalah

| ID | Masalah | Bukti | Prioritas |
|---|---|---|---|
| P0 | Hasil crawling dan file model OCR ter-commit ke Git | CSV ada di repo; 152 baris berisi nomor HP, 117 berisi email; `eng/ind.traineddata` ±7 MB | Kritis |
| P1 | Kategori `kebersihan` jadi tempat sampah | 116 dari 128 salah; keyword pendek `ob`, `og`, `cs` dicocokkan dengan `includes()` | Tinggi |
| P2 | Title dan company salah ekstrak | ±37% title generik ("SEGERA!"); 96 company berisi "CV via WhatsApp" | Tinggi |
| P3 | Tidak ada filter blue-collar | ±40% accepted terindikasi white-collar (perkiraan kasar) | Tinggi |
| P4 | Dedupe diduga membuang lowongan asli | 1.024 duplikat dari 2.356 pesan; hash memakai title+company+kota yang sering generik/kosong (hipotesis) | Tinggi |
| P5 | OCR lambat dan metadatanya hilang | 13,5 menit menjadi ±3,5 jam; worker Tesseract dibuat per gambar; confidence dan status tidak disimpan | Sedang |
| P6 | Checkpoint bisa melompati pesan gagal | `lastSuccessfulId` maju oleh pesan sukses berikutnya | Sedang |
| P7 | Tidak ada test dan sampel berlabel | tidak ada unit test; `development-log.md` hanya 1 entri | Sedang |
| P8 | Lokasi, gaji, pesan multi-posisi, lowongan basi | 11+ `location_city` salah; 25 dari 54 gaji min=max; ±65 pesan multi-posisi; 10 baris tahun 2025 | Rendah |
| F1 | Fitur baru: batas pesan per channel | `batchSize` hanya per request, loop tanpa batas | Fitur |

---

## 2. Rencana Kerja

### Hari 1 — 1 Desember
1. P0 amankan data (±45 menit)
2. P1 perbaiki kategori
3. P2 perbaiki title dan company
4. F1 batas pesan per channel (agar uji ulang cepat)
5. Uji ulang di data sampel (checkpoint terpisah)

### Hari 2 — 2 Desember
6. P4 logging dan perbaikan dedupe
7. P5 OCR: satu worker dan metadata
8. P6 checkpoint aman
9. P7 sampel berlabel, test, dan development-log
10. Demo dan konfirmasi keputusan ke mentor (bagian 5)

---

## 3. Detail Perbaikan (Langkah, Cara, Logic)

### P0 — Amankan data (kerjakan pertama)
**Kenapa:** `docs/aturan-crawling.md` melarang hasil crawling di-commit dan dibagikan ke luar tim. Kontak perekrut adalah data pribadi (UU PDP).

**Langkah:**
1. Set repo ke **private**.
2. Hapus file dari tracking dan history:
```bash
git rm --cached data/output/jobs-20261128.csv eng.traineddata ind.traineddata
git filter-repo --path data/output --path eng.traineddata --path ind.traineddata --invert-paths
git push --force origin main
```
3. Perbaiki `.gitignore`: tambah `*.traineddata`, dan **hapus** `channels.example.json` dari daftar ignore (itu template, harus ter-commit).
4. Beri tahu mentor bahwa history ditulis ulang. Collaborator harus clone ulang.
5. Untuk analisis berikutnya, pakai sampel dengan nomor HP dan email di-mask.

**Selesai jika:** CSV dan traineddata tidak ada di history; `git ls-files | grep -E "csv|traineddata"` kosong.
**Catatan:** salinan yang sudah sempat di-clone atau di-fork saat repo public tidak bisa ditarik kembali.

### P1 — Kategori
**Penyebab:** `lower.includes(kw)` pada keyword pendek.

**Logic baru:**
- Cocokkan keyword dengan batas kata, bukan substring:
  `(?<![a-z0-9])kw(?![a-z0-9])` (case-insensitive).
- Beri skor per kategori: cocok di **title atau baris posisi = 3 poin**, cocok di body = 1 poin. Ambil skor tertinggi.
- Skor seri atau 0: kategori `lainnya` dan status `review` dengan reason `category_ambiguous`. **Jangan pernah default ke `kebersihan`.**
- Tinjau juga keyword pendek lain (`ac`, `las`, `qc`, `ok`) dengan aturan yang sama.

**Verifikasi:** hitung ulang pada CSV lama; `kebersihan` harus turun dari 128 ke sekitar 14.

### P2 — Title dan company
**Title:**
- Buang awalan urgensi sebelum mengambil title: `segera`, `dibutuhkan`, `dicari`, `lowongan`, `urgent`.
- Title yang tersisa hanya stop-word atau kurang dari 3 huruf (misal "SEGERA!", "Untuk Posisi", "Kerja") dianggap **tidak valid**. Ambil kandidat dari baris setelah `Posisi:` atau baris berikutnya.
- Validator: title generik atau kosong menghasilkan `review`, bukan `accepted`.

**Company:**
- Pola `CV` hanya valid bila diikuti nama berhuruf kapital dan **tidak** didahului `kirim|via|lamar|send` serta tidak diikuti `ke|via|to`.
- Nilai yang mengandung `whatsapp|wa|email|kirim|lamar|hubungi` diubah menjadi kosong.

### P3 — Filter blue-collar (butuh keputusan mentor)
**Logic:** jika title cocok daftar white-collar (`accounting|admin|sales|marketing|finance|hrd|programmer|designer|intern|fresh graduate`) **dan** tidak ada kategori blue-collar dengan skor kuat, maka status `review` dengan reason `non_blue_collar`. Jangan langsung `rejected` agar data tidak hilang sebelum kebijakan jelas.

### P4 — Dedupe
**Logic:**
1. Catat setiap baris yang dibuang: `hash`, `messageId` yang dibuang, `messageId` yang dipertahankan, dan alasannya. Ini membuktikan apakah dugaan false-positive benar.
2. Dua jenis dedupe:
   - **Repost persis:** hash dari `normalizedText`.
   - **Lowongan sama lintas channel:** hash title+company+kota, **hanya jika** title tidak generik dan company terisi.
3. Pesan dengan title generik atau company kosong tidak ikut dedupe semantik.

**Verifikasi:** periksa manual 20 pasangan yang dibuang; target false-positive di bawah 10%.

### P5 — OCR
- **Satu worker per run:** buat `createWorker("ind+eng")` sekali di awal, pakai ulang untuk semua gambar, `terminate()` di akhir (`finally`).
- **Hindari `getMessages` ulang per pesan:** simpan referensi pesan saat koleksi, atau ambil media per batch; tambahkan jeda `requestDelayMs`.
- **Cache OCR** berdasarkan `mediaId` agar gambar yang sama tidak diproses dua kali.
- **Simpan metadata** (`ocr_status`, `ocr_confidence`, `extraction_source`, `ocr_engine`) ke file `ocr-log.jsonl` atau kolom tambahan CSV. Hasil `skipOcr` tidak boleh dibuang.
- **Ambang confidence** (awal: 60, tentukan ulang dari sampel): di bawah ambang, teks OCR tidak digabung ke ekstraksi dan pesan ditandai `review` (`ocr_low_confidence`).

**Verifikasi:** durasi run dengan OCR turun jauh dari ±3,5 jam; ukur ulang dan catat di development-log.

### P6 — Checkpoint aman
**Logic:** proses pesan dalam urutan naik (ascending `messageId`). Simpan `firstFailedId`. Checkpoint hanya maju sampai pesan **sebelum** kegagalan pertama:
`commitId = firstFailedId ? firstFailedId - 1 : lastSuccessfulId`.
Pesan yang gagal otomatis diambil lagi di run berikutnya.

### P8 — Lokasi, gaji, multi-posisi, lowongan basi
- **Lokasi:** panjang maksimal ±30 karakter dan harus cocok daftar kota/provinsi Indonesia. Jika tidak, kosongkan dan beri reason `location_invalid`.
- **Gaji:** angka tunggal disimpan sebagai `salary_min`, `salary_max` dikosongkan (kecuali ada rentang eksplisit: `-`, `s/d`, `sampai`).
- **Multi-posisi:** v1 tandai `multi_position` dan masukkan ke `review`; pemecahan jadi beberapa baris masuk backlog v2.
- **Lowongan basi:** `posted_at` lebih tua dari N hari (usulan 60) ditandai `stale` (keputusan mentor).

### F1 — Batas pesan per channel
**Konfigurasi baru (env):**
- `CRAWLER_MAX_MESSAGES_PER_CHANNEL` (default `0` = tanpa batas)
- `CRAWLER_FETCH_ORDER` = `latest` atau `oldest`

**Logic:**
- `latest`: ambil N terbaru. Untuk sampel uji saja; **jangan commit checkpoint produksi**, karena pesan di bawahnya akan terlewat selamanya.
- `oldest`: ambil N tertua setelah checkpoint (`reverse` + `minId`). Checkpoint maju N per run, aman untuk dicicil.

**Uji tanpa mengganggu data produksi:**
```env
CHECKPOINT_FILE=data/checkpoint-test.json
CSV_OUTPUT_DIR=data/output-test
CRAWLER_MAX_MESSAGES_PER_CHANNEL=5
CRAWLER_FETCH_ORDER=latest
```

### P7 — Test dan dokumentasi
1. Buat **sampel berlabel ±50 pesan** (campur teks dan hasil OCR; kontak di-mask) dengan label: title, company, kategori, kota.
2. Tulis unit test (`node:test` bawaan Node 22) untuk `extractor` dan `validator`: kasus "global/bogor/oktober" tidak jadi `kebersihan`, "DIBUTUHKAN SEGERA!" tidak jadi title, "CV via WhatsApp" tidak jadi company.
3. Laporan metrik per run: kategori benar, title valid, company valid (dari sampel berlabel).
4. Isi `docs/development-log.md`: run pertama, run OCR, temuan audit, dan perbaikan yang dikerjakan.

---

## 4. Target Keberhasilan (usulan, sepakati dengan mentor)

- [ ] Tidak ada file hasil crawling atau model OCR di Git
- [ ] `kebersihan` pada data lama turun ke ±14 dari 128
- [ ] Title generik di accepted di bawah 5%
- [ ] Company berisi "WhatsApp/CV via" = 0
- [ ] Setiap dedupe yang dibuang tercatat; false-positive pada sampel periksa di bawah 10%
- [ ] Durasi run dengan OCR turun signifikan dan tercatat
- [ ] Checkpoint tidak melompati pesan gagal (diuji dengan kegagalan buatan)
- [ ] Unit test lulus; `npm run typecheck` bersih

---

## 5. Keputusan yang Perlu Dikonfirmasi Mentor

1. Kebijakan lowongan non-blue-collar: `review` atau `rejected`?
2. Batas usia lowongan (`stale`), dan berapa hari?
3. Ambang confidence OCR awal.
4. Metode berbagi data untuk analisis (sampel ter-mask), mengingat aturan UU PDP.
5. Pemecahan pesan multi-posisi: v1.1 atau v2?

---

## 6. Risiko

| Risiko | Mitigasi |
|---|---|
| Force push merusak clone collaborator | Informasikan mentor dan minta clone ulang |
| Word-boundary menurunkan recall kategori | Ukur di sampel berlabel; tambah sinonim bila perlu |
| Threshold OCR terlalu ketat | Tentukan dari sampel, bukan tebakan |
| Waktu 1 hari tidak cukup | Kerjakan sesuai urutan prioritas; P8 dan multi-posisi digeser ke backlog |