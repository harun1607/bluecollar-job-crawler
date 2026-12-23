# Runbook pemulihan crawler

Dokumen ini dipakai saat crawl gagal, berhenti di tengah jalan, atau hasilnya mencurigakan. Isi: cara diagnosis, penyebab yang sering muncul, dan langkah pemulihan per skenario.

Rancangan dan batasan integrasi AI ada di [TDD-Bluecollar-Gemini-Vision-v1.0.md](../Docs-Prep-Repair/TDD-Bluecollar-Gemini-Vision-v1.0.md). Artifak data AI dijelaskan di [data-dictionary.md](data-dictionary.md).

---

## 1. Urutan diagnosis

Jalankan berurutan. Jangan skip ke langkah pemulihan sebelum tahu penyebabnya.

```bash
# 1. Prasyarat: env, session Telegram, channel, key Gemini, service OCR
npm run preflight

# 2. Log run terakhir
tail -n 50 logs/crawler-$(date +%F).log

# 3. Ringkasan run (baris "Eksekusi selesai" di log)
grep "Eksekusi selesai" logs/crawler-$(date +%F).log | tail -n 1

# 4. Jejak AI (kalau AI aktif)
tail -n 20 data/audit/gemini-audit.jsonl
```

Cara membaca ringkasan run: field `status` berisi `completed`, `completed_with_errors`, atau `failed`. Field `failed` yang tidak nol berarti ada pesan yang gagal diproses; cari di log module `collector` untuk pesan errornya.

---

## 2. Skenario dan pemulihan

### 2.1 "Proses lain sedang berjalan (lock file ada)"

**Tanda:** proses langsung berhenti dengan exit code 1, tidak ada crawl yang jalan.

**Penyebab:** file `data/.crawler.lock` masih ada. Normalnya dihapus otomatis saat proses berhenti.

**Langkah:**

1. Pastikan memang tidak ada proses crawl lain yang hidup:

   ```bash
   # Linux/macOS
   ps -ef | grep "tsx src/index.ts" | grep -v grep
   # Windows PowerShell
   Get-Process node | Select-Object Id, StartTime
   ```

2. Kalau tidak ada prosesnya, hapus file lock dan jalankan ulang:

   ```bash
   rm data/.crawler.lock
   npm run crawl
   ```

3. Kalau prosesnya masih hidup, **jangan** hapus lock. Tunggu atau hentikan prosesnya dengan benar (`Ctrl+C` / `kill`), supaya checkpoint tersimpan rapi.

> Isi file lock adalah PID proses pemiliknya. Proses yang mati mendadak (kill -9, listrik mati) meninggalkan lock yatim — kasus itulah yang perlu dihapus manual.

### 2.2 Service OCR mati atau tidak bisa dihubungi

**Tanda:** di log ada `Engine OCR gagal diinisialisasi. Lanjut tanpa OCR.` Crawl tetap jalan; semua media dapat `ocrStatus="failed"`.

**Penyebab:** service PaddleOCR (port 8001) tidak berjalan.

**Langkah:**

1. Cek health service:

   ```bash
   curl http://127.0.0.1:8001/health
   ```

2. Jalankan lagi service OCR:

   ```bash
   cd ocr-service
   .venv/Scripts/python -m uvicorn main:app --port 8001
   ```

3. Kalau `ocrStatus="failed"` muncul di banyak media, **pesan-pesan itu tidak akan di-OCR ulang di run berikutnya** — checkpoint tetap maju meski satu unit gagal diproses (lihat [2.9](#29-checkpoint-rusak) dan catatan di bawah). Kalau perlu mengulang prosesnya, hapus checkpoint channel terkait (`data/checkpoint.json`) lalu jalankan ulang dengan `CRAWLER_FETCH_ORDER=oldest`.

**Catatan:** Gemini Vision membaca gambar asli, jadi hasil tetap terbaca walau OCR mati. Yang hilang adalah teks OCR untuk quality gate.

### 2.3 Gemini: API key ditolak (`authentication`)

**Tanda:** di `data/audit/gemini-audit.jsonl` atau log terstruktur ada `errorCode: "authentication"`. Semua request AI gagal tanpa retry.

**Penyebab:** `GEMINI_API_KEY` salah, kedaluwarsa, atau belum punya akses ke model yang dipakai.

**Langkah:**

1. Cek key terisi (jangan print nilainya):

   ```bash
   node -e "console.log(process.env.GEMINI_API_KEY ? 'terisi' : 'kosong')"
   ```

2. Kalau key valid tapi model tidak diizinkan, ganti `GEMINI_MODEL` dengan model yang lolos benchmark (`gemini-3.5-flash-lite`).

3. Fallback: matikan AI dulu supaya crawl tetap menghasilkan data, lalu perbaiki key:

   ```bash
   GEMINI_ENABLED=false npm run crawl
   ```

4. Setelah key diperbaiki, jalankan `npm run preflight` lalu crawl lagi. Key yang bocor (pernah masuk log/git) harus **di-revoke**, bukan hanya diganti.

### 2.4 Gemini: kuota habis (`rate_limit`, `ai_skipped_quota_guard`)

**Tanda:** di audit JSONL banyak `gemini_skipped` dengan `reason: "ai_skipped_quota_guard"`, atau `errorCode: "rate_limit"`.

**Penyebab:** kuota harian provider habis, atau batas internal `GEMINI_MAX_REQUESTS_PER_DAY`/`PER_RUN` tercapai.

**Langkah:**

1. Lihat pemakaian:

   ```bash
   cat data/gemini-usage.json
   ```

2. Kalau limit internal yang terlalu kecil, naikkan di `.env` **hanya kalau** rate limit project Google AI Studio kamu memang lebih besar:

   ```
   GEMINI_MAX_REQUESTS_PER_RUN=30
   GEMINI_MAX_REQUESTS_PER_DAY=30
   ```

3. Kalau kuota provider yang habis: tunggu jendela kuota berikutnya. Counter `data/gemini-usage.json` direset otomatis per tanggal.

4. Selama itu aman: mode `shadow` tidak mengubah data, jadi hasil crawl tetap sama dengan baseline.

### 2.5 Gemini: provider tidak tersedia (`provider_unavailable`, circuit breaker terbuka)

**Tanda:** `errorCode: "provider_unavailable"` (mis. 503 "high demand"), lalu `ai_skipped_circuit_open` untuk request berikutnya.

**Penyebab:** provider sedang sibuk atau error sementara (transient). Circuit breaker terbuka setelah `GEMINI_CIRCUIT_BREAKER_THRESHOLD` kegagalan beruntun (default 5) supaya pipeline tidak membanjiri API.

**Langkah:**

1. Tunggu 10–30 menit, lalu crawl lagi. Breaker direset otomatis di awal proses baru.

2. Kalau gagal terus:
   - turunkan `GEMINI_MAX_REQUESTS_PER_RUN` supaya tidak memicu 503;
   - pertimbangkan model lain (benchmark: `gemini-3.8-flash` sempat kena 503, `gemini-3.5-flash-lite` andal).

3. Gemini yang gagal **tidak menghentikan** crawl: pipeline lama (OCR + extractor + validator) tetap menghasilkan lowongan. Yang hilang hanya perbaikan dari AI.

### 2.6 Gemini: respons tidak valid (`invalid_response`)

**Tanda:** `errorCode: "invalid_response"` atau `violations` berisi "Respons bukan JSON valid."

**Penyebab:** model mengembalikan output yang tidak sesuai kontrak schema, atau jawaban masih terpotong oleh batas output.

**Langkah:**

1. Lihat contoh pelanggaran di audit JSONL (`violations`).

2. Jalankan benchmark untuk membandingkan model:

   ```bash
   npm run benchmark:gemini
   ```

3. Kalau sering muncul di field tertentu, catat di laporan ke mentor — ini memengaruhi keputusan mode `active`.

### 2.7 Registry/cache Gemini rusak

**Tanda:** log `File rusak, mulai dari kosong: data/gemini-registry.json`.

**Penyebab:** file JSON terputus (proses mati saat menulis).

**Langkah:** cache aman dihapus — isinya hanya cache, bukan sumber kebenaran:

```bash
rm data/gemini-registry.json
```

Crawl berikutnya akan meminta ulang ke Gemini (memakai kuota). Kalau file sering rusak, laporkan — seharusnya ditulis dengan write-temp lalu rename.

### 2.8 Sesi Telegram invalid

**Tanda:** `Gagal konek ke Telegram. Proses dihentikan.` atau error otentikasi MTProto.

**Penyebab:** `TELEGRAM_SESSION` kedaluwarsa atau string-nya rusak.

**Langkah:**

```bash
npm run generate-session
```

Lalu salin nilai session ke `.env` (`TELEGRAM_SESSION=...`). Jangan commit hasilnya.

### 2.9 Checkpoint rusak

**Tanda:** `Gagal load checkpoint.` dan proses berhenti.

**Penyebab:** `data/checkpoint.json` bukan JSON object yang valid.

**Langkah:** cek dulu isinya (`cat data/checkpoint.json | head`). Kalau memang rusak, pindahkan aside — crawler mulai dari awal dan pesan lama akan diproses ulang (deduplicator tetap menolak duplikat):

```bash
mv data/checkpoint.json data/checkpoint.json.bak
npm run crawl
```

### 2.10 File CSV output berubah header

**Tanda:** muncul file `jobs-<tanggal>-<waktu>.csv` selain `jobs-<tanggal>.csv`.

**Penyebab:** kontrak kolom CSV berubah. File lama tidak ditimpa; hasil run ini ditulis ke file terpisah supaya data lama tetap utuh.

**Langkah:** tidak perlu tindakan. Pilih file yang mau dipakai kurator secara eksplisit.

### 2.11 Media hilang atau gagal diunduh

**Tanda:** `ocrStatus="failed"` untuk media tertentu, atau media tidak ada di `data/media/<channel>/`.

**Penyebab:** unduhan gagal (timeout, file dihapus di server) atau URL sudah tidak berlaku.

**Langkah:** biarkan saja. Media yang gagal tidak membuat crawl berhenti. Kalau medalocked hilang dan OCR/CTP tidak bisa dibaca, pesan itu tetap tercatat di `raw_text` dan lolos ke CSV sebagai data tanpa OCR — atau diabaikan kalau validator menolaknya.

> **Penting:** checkpoint crawler **tetap maju** walaupun satu unit gagal diproses (lihat log `"Gagal memproses posting. Checkpoint tetap maju."`). Artinya pesan yang gagal **tidak** diulang otomatis di run berikutnya. Kalau ingin memproses ulang area tertentu, hapus `data/checkpoint.json` (lihat [2.9](#29-checkpoint-rusak)) atau jalankan dengan `CRAWLER_FETCH_ORDER=latest` untuk mengambil pesan terbaru saja.

---

## 3. Mematikan AI tanpa mengubah kode

Cocok saat provider bermasalah atau sedang investigasi kualitas data:

```bash
# Semua env, sekali jalan
GEMINI_ENABLED=false npm run crawl

# Atau permanen di .env
GEMINI_ENABLED=false
GEMINI_MODE=disabled
```

Dengan AI mati, pipeline menghasilkan data yang sama seperti sebelum integrasi Gemini (baseline). Ini langkah yang aman untuk rollback.

Untuk memindahkan AI dari `active` ke `shadow` setelah ada hasil mencurigakan:

```
GEMINI_MODE=shadow
```

Pada mode `shadow`, data final dijamin identik dengan baseline — nilai AI hanya disimpan di audit JSONL untuk dibandingkan.

---

## 4. Kalau butuh hasil run yang sama persis

1. `data/gemini-registry.json` — cache hasil AI (hapus = paksa request ulang).
2. `data/gemini-usage.json` — counter kuota harian (hapus = kuota dihitung dari nol).
3. `data/audit/gemini-audit.jsonl` — jejak audit (hapus = riwayat bersih).
4. `data/dedupe-hashes.json` — hash data yang sudah pernah diproses (hapus = data bisa terduplikasi di CSV).
5. `data/checkpoint.json` — posisi crawl terakhir (hapus = mulai dari awal).
6. `logs/crawler-<tanggal>.log` — log run (hapus = riwayat log bersih).

Backup dulu sebelum menghapus apa pun.

---

## 5. Yang perlu dikumpulkan saat eskalasi ke mentor

- Ringkasan run dari `logs/crawler-<tanggal>.log` (baris `Eksekusi selesai`).
- 20 baris terakhir `data/audit/gemini-audit.jsonl` **dengan API key disamarkan**.
- `npm run preflight` output.
- `npm run typecheck` dan `npm run test:gemini` output.
- Catatan: channel mana, pesan mana, dan apakah bisa direproduksi.

Jangan mengirim isi `.env`, `data/media/`, atau session Telegram.
