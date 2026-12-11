# Rencana Perbaikan: Extractor, OCR Worker, dan Bug Terkait

Status: 10 Desember 2026. Dokumen ini dipakai sebagai acuan.

**Cara baca dokumen ini:** tiap bug punya 4 bagian tetap — **Temuan Umum** (ringkas, untuk siapa saja), **Temuan Spesifik** (bukti baris kode + contoh data nyata), **Solusi** (kode siap tempel), dan **Verifikasi** (cara membuktikan perbaikan benar-benar berhasil, bukan cuma "kelihatannya sudah betul").

Setiap temuan diberi label keyakinan:
- **TERBUKTI** — ditelusuri sampai baris kode, didukung contoh nyata dari CSV.
- **DIDUGA KUAT** — pola kode mendukung, perlu satu putaran uji lagi untuk 100% yakin.
- **PERLU INSTRUMENTASI** — belum bisa disimpulkan dari baca kode saja, perlu logging tambahan dulu.

---

## Standar yang Dipakai di Dokumen Ini (berlaku untuk semua perbaikan field extractor ke depan)

Supaya bug serupa tidak terus berulang di field lain (lokasi, gaji, kontak, dll), semua perbaikan di bawah mengikuti 4 aturan ini:

1. **Pola berbasis label (`Posisi:`, `Perusahaan:`, dll) wajib di-anchor ke awal baris** (`^...$` dengan flag `m`), dan dijalankan **per baris**, bukan terhadap seluruh teks sebagai satu string panjang. Alasan: begitu pola dicari di seluruh teks tanpa anchor, kata kunci yang nyasar di tengah kalimat lain akan ikut ter-capture (ini akar dari bug #1).
2. **Separator setelah kata kunci label wajib ada** (`:` atau `-`), tidak boleh opsional. Label asli ("Posisi: Barista") selalu pakai separator; kalimat biasa yang kebetulan mengandung kata itu tidak.
3. **Singkatan ambigu (seperti "CV") wajib punya daftar kata terlarang (stopword list)** untuk kata yang mengikutinya, karena satu singkatan bisa punya 2 arti berbeda tergantung konteks bahasa Indonesia sehari-hari.
4. **Setiap perubahan logika extractor wajib disertai penambahan sampel baru di `scripts/samples.ts`**, lalu dijalankan lewat `npm run validate` sebelum dan sesudah perubahan. Ini sudah jadi tooling bawaan proyek — dipakai, bukan dibuat ulang.

---

## Bug #1a — Regex label judul menangkap kata di tengah kalimat

### Temuan Umum
Saat mencari judul posisi (misalnya "Barista", "Driver"), sistem mencari kata kunci seperti "posisi" atau "lowongan" di **mana saja** dalam seluruh teks pesan — bukan cuma di baris yang memang berformat label. Akibatnya, kalau kata itu muncul secara kebetulan di tengah kalimat biasa, kata-kata setelahnya ikut salah tertangkap sebagai judul.

### Temuan Spesifik
**Lokasi:** `src/extractor.ts`, fungsi `extractJobTitle`, baris berikut:
```ts
const labelPatterns = [
  /(?:posisi|jabatan|lowongan|dibutuhkan|dicari|vacancy|position)\s*[:\-]?\s*([^\n,;.]{2,60})/i,
  /(?:kami\s+)?(?:membuka|membutuhkan)\s+(?:lowongan\s+)?(?:untuk\s+)?(?:posisi\s+)?([^\n,;.]{2,60})/i,
];
...
for (const pattern of labelPatterns) {
  const match = text.match(pattern); // <-- dicari di SELURUH teks, tanpa anchor baris
  ...
}
```
Masalah teknisnya ada dua: (1) separator `[:\-]?` ditandai opsional (`?`), jadi kata kunci tanpa titik dua pun tetap cocok; (2) `text.match()` dijalankan terhadap keseluruhan string multi-baris, bukan per baris, jadi kata kunci bisa "ditemukan" di tengah paragraf manapun.

**Contoh nyata dari `data/output-test/jobs-20261209.csv`:**

| source_post_id | Title salah (sekarang) | Potongan teks asli yang memicu |
|---|---|---|
| 120183 | `Ini!` | `"...sesuai dengan posisi ini!"` — kata **"posisi"** tanpa titik dua memicu capture `"ini!"` |
| 120184 | `Yang Sama` | `"Pengalaman min 1 tahun posisi yang sama"` — **"posisi"** memicu capture `"yang sama"` |
| 13945 | `Ini Membutuhkan` | `"Lowongan ini membutuhkan kandidat/karyawan..."` — **"lowongan"** di awal kalimat memicu capture kalimat penuh |

### Solusi
Ganti seluruh bagian pencarian label pattern di `extractJobTitle` dengan versi yang di-anchor per baris dan separator wajib:

```ts
function extractJobTitle(text: string): string | null {
  const lines = text.split("\n").map((l) => l.trim()).filter((l) => l.length > 0);

  // --- Jalur 1: label eksplisit per baris, separator WAJIB ---
  const labelLineRegex =
    /^(?:posisi|jabatan|lowongan|dibutuhkan|dicari|vacancy|position)\s*[:\-]\s*(.{2,60})$/i;

  for (const line of lines) {
    const match = line.match(labelLineRegex);
    if (match) {
      const candidate = cleanTitle(match[1].trim());
      if (isTitleValid(candidate) && !isTitleBlacklisted(candidate)) {
        return candidate;
      }
    }
  }

  // --- Jalur 2: pola "membuka/membutuhkan posisi ..." tetap per-baris, bukan per-blob ---
  const openingLineRegex =
    /^(?:kami\s+)?(?:membuka|membutuhkan)\s+(?:lowongan\s+)?(?:untuk\s+)?(?:posisi\s+)?(.{2,60})$/i;

  for (const line of lines) {
    const match = line.match(openingLineRegex);
    if (match) {
      const candidate = cleanTitle(match[1].trim());
      if (isTitleValid(candidate) && !isTitleBlacklisted(candidate)) {
        return candidate;
      }
    }
  }

  // --- Jalur 3: scan baris (logika lama, TIDAK berubah) ---
  for (const line of lines) {
    const lineLower = line.toLowerCase();
    if (isTitleBlacklisted(lineLower)) continue;

    const listMatch = line.match(/^[\-•*]\s+(.+)/);
    if (listMatch) {
      const candidate = cleanTitle(listMatch[1].split(/[,;|(]/)[0]);
      if (isTitleValid(candidate) && !isTitleBlacklisted(candidate)) {
        return candidate;
      }
    }

    for (const [category, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
      if (category === "lainnya") continue;
      for (const kw of keywords) {
        if (lineLower.startsWith(kw) || hasKeyword(lineLower, kw)) {
          const stripped = stripTitlePrefix(line);
          const candidate = cleanTitle(stripped.split(/[,;|(]/)[0]);
          if (isTitleValid(candidate) && candidate.length <= 60 && !isTitleBlacklisted(candidate)) {
            return candidate;
          }
        }
      }
    }
  }

  return null;
}
```
**Yang berubah:** `labelPatterns` dengan `text.match()` (cari di seluruh blob) diganti jadi dua regex terpisah yang di-anchor `^...$` dan dijalankan per baris lewat `.match()` di dalam loop `for (const line of lines)`. Separator `[:\-]` di jalur 1 sekarang **wajib** (tidak ada lagi `?`). Jalur 3 (scan kata kunci kategori) tidak diubah sama sekali — itu sudah benar.

### Verifikasi
1. Tambahkan 3 sampel baru ke `scripts/samples.ts` memakai persis teks dari post `120183`, `120184`, dan `13945` (ambil dari `raw_text` di `jobs-20261209.csv`), dengan `expected.jobTitle` diisi jawaban benar ("Purchasing Interior", salah satu posisi warehouse yang relevan, dan judul asli loker di 13945).
2. Jalankan `npm run validate` **sebelum** mengubah kode — catat angka akurasi `jobTitle` sekarang sebagai baseline.
3. Terapkan solusi di atas, jalankan `npm run validate` lagi — pastikan akurasi `jobTitle` naik, dan **tidak ada sampel lama yang sebelumnya benar jadi salah** (lihat bagian "Kegagalan" di laporan).

---

## Bug #1b — "CV" (Curriculum Vitae) disalahartikan sebagai badan usaha (Commanditaire Vennootschap)

### Temuan Umum
Saat mencari nama perusahaan, sistem mendeteksi pola "CV [Nama]" sebagai bentuk badan usaha Indonesia. Masalahnya, di teks lowongan kerja, kata "CV" jauh lebih sering berarti *Curriculum Vitae* ("kirim CV ke...") — dan sistem tidak bisa membedakan kedua arti ini.

### Temuan Spesifik
**Lokasi:** `src/extractor.ts`, fungsi `extractCompanyName`:
```ts
const entityMatch = textNoEmail.match(
  /\b((?:pt|cv|ud)\.?\s+[A-Za-z][^\n,;.]{2,50})/i
);
if (entityMatch) {
  return normalizeCompanyName(entityMatch[1]);
}
```
Begitu "CV" diikuti spasi dan huruf apa pun, langsung dianggap nama perusahaan — tidak peduli kata setelahnya adalah instruksi lamaran ("kirim", "terbaikmu", "dan", dll) atau benar nama badan usaha.

**Contoh nyata:**

| source_post_id | Company name salah | Teks asli |
|---|---|---|
| 120183 | `CV Terbaikmu Ke Wa` | `"Kirimkan CV terbaikmu ke wa.me/..."` |
| 120179 | `CV Dan Apply Melalui WA Berikut: Wa` | `"...kirim CV dan apply melalui WA berikut: wa.me/..."` |

### Solusi
Tambahkan daftar kata terlarang (stopword) khusus untuk kata pertama setelah "CV", dan tolak match kalau kata itu termasuk di dalamnya:

```ts
/** Kata yang menandakan "CV" di sini berarti Curriculum Vitae, bukan badan usaha. */
const CV_INSTRUCTION_FOLLOWUPS = new Set([
  "kirim", "kirimkan", "dan", "ke", "terbaikmu", "pas", "foto",
  "foto terbaru", "terbaru", "apply", "melalui", "berikut", "via",
  "dalam", "bentuk", "lengkap", "beserta", "dilampiri", "disertai",
]);

function extractCompanyName(text: string): string | null {
  const emailRegex = /[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}/g;
  const textNoEmail = text.replace(emailRegex, "");

  const labelMatch = textNoEmail.match(
    /(?:perusahaan|company|nama\s+perusahaan)\s*[:\-]\s*([^\n,;.]{3,60})/i
  );
  if (labelMatch) {
    const candidate = labelMatch[1].trim();
    if (candidate.length >= 3) return normalizeCompanyName(candidate);
  }

  const entityMatch = textNoEmail.match(
    /\b(pt|cv|ud)\.?\s+([A-Za-z][^\n,;.]{2,50})/i
  );
  if (entityMatch) {
    const prefix = entityMatch[1].toLowerCase();
    const rest = entityMatch[2].trim();
    const firstWord = rest.split(/\s+/)[0]?.toLowerCase() ?? "";

    // "CV" + kata instruksi lamaran = Curriculum Vitae, bukan badan usaha. Tolak.
    if (prefix === "cv" && CV_INSTRUCTION_FOLLOWUPS.has(firstWord)) {
      return null;
    }

    return normalizeCompanyName(`${entityMatch[1]} ${rest}`);
  }

  return null;
}
```
**Catatan desain:** daftar `CV_INSTRUCTION_FOLLOWUPS` ini tidak akan pernah lengkap 100% (bahasa itu fleksibel), tapi ini pendekatan yang **aman secara bertahap** — setiap kali ketemu kasus baru yang lolos, tinggal tambah satu kata ke set ini, tanpa perlu mengubah struktur kode. Ini sejalan dengan filosofi *fail-safe*: lebih baik `companyName` jadi `null` (field kosong, kelihatan jelas belum terisi) daripada terisi data yang jelas salah.

### Verifikasi
1. Tambahkan sampel baru ke `scripts/samples.ts` dari post `120183` dan `120179` dengan `expected.hasCompany: false` (karena memang tidak ada nama perusahaan eksplisit di teks itu — atau isi nama perusahaan yang benar kalau ada info lain).
2. Jalankan `npm run validate`, pastikan `hasCompany` tidak turun akurasinya untuk sampel yang memang punya PT/CV/UD asli (misal "PT Transcon Indonesia").

---

## Bug #2 — Karakter rusak `�` di beberapa title

### Temuan Umum
Beberapa judul mengandung karakter aneh `�` di awal (contoh: `"� Sales Retail"`). Ini kemungkinan besar sisa emoji yang rusak saat diproses, tapi saya **tidak akan menyimpulkan penyebabnya tanpa bukti** — berikut yang sudah dan belum diperiksa.

### Temuan Spesifik
Sudah diperiksa dan **bukan** penyebabnya:
- `cleanTitle` di `extractor.ts` hanya menghapus emoji dari daftar terbatas (`🔴🟢✅❌📢📣`) — emoji lain dibiarkan apa adanya, bukan dirusak.
- `.slice(0, 100)` di `normalizer.ts` **berpotensi** memotong di tengah pasangan surrogate UTF-16 (karakter emoji 4-byte), tapi semua title yang kena bug jauh lebih pendek dari batas 100 karakter, jadi slice ini kemungkinan besar bukan penyebabnya pada kasus-kasus yang teramati.

Yang **belum** diperiksa (di luar cakupan file yang sudah dibaca sejauh ini): `src/sources/telegram.ts` (cara teks Telegram diambil) dan `src/media/text-combiner.ts` (cara teks Telegram + OCR digabung).

### Solusi: instrumentasi dulu, baru perbaikan
Karena akar masalah belum pasti, solusinya adalah **menambahkan logging sementara** untuk menangkap bukti, bukan menebak baris mana yang harus diubah. Tempel kode ini sementara di `src/index.ts`, tepat setelah baris `const combined = combineTexts(telegramText, ocrText);`:

```ts
if (combined && /\uFFFD/.test(combined.text)) {
  msgLog.warn("debug-encoding", "Karakter rusak U+FFFD terdeteksi.", {
    messageId: raw.messageId,
    firstBadIndex: combined.text.indexOf("\uFFFD"),
    contextBefore: combined.text.slice(
      Math.max(0, combined.text.indexOf("\uFFFD") - 20),
      combined.text.indexOf("\uFFFD")
    ),
    telegramTextHasIt: telegramText ? /\uFFFD/.test(telegramText) : null,
    ocrTextHasIt:      ocrText ? /\uFFFD/.test(ocrText) : null,
  });
}
```
Kode ini akan memberi tahu **persis**: apakah karakter rusak sudah ada di teks Telegram mentah (berarti masalah di `src/sources/telegram.ts` atau di API Telegram-nya sendiri), atau muncul setelah OCR (berarti masalah di `paddle.engine.ts` / `main.py`), atau baru muncul setelah `combineTexts()` (berarti masalah di `text-combiner.ts`).

### Verifikasi
1. Jalankan crawl kecil (5-10 pesan cukup) dengan logging di atas aktif.
2. Baca `logs/crawler-<tanggal>.log`, cari baris `debug-encoding`.
3. Berdasarkan hasil `telegramTextHasIt` / `ocrTextHasIt`, baru tentukan file mana yang perlu diperbaiki — dan perbaikannya ditulis sebagai item baru di dokumen ini setelah akar masalah pasti.
4. **Hapus logging debug ini setelah akar masalah ditemukan** — jangan dibiarkan permanen di kode produksi.

---

## Bug #3 — "Worker beda tiap gambar" (dugaan awal Anda)

### Temuan Umum
Dugaan: tiap gambar diproses worker OCR berbeda-beda sehingga lambat. **Hasil pemeriksaan kode menunjukkan ini tidak benar** — sudah ada 1 model + 1 worker yang dipakai berulang untuk semua gambar. Variasi waktu proses kemungkinan besar soal kompleksitas gambar, tapi ini masih **dugaan**, bukan kesimpulan final.

### Temuan Spesifik
**Lokasi:** `ocr-service/main.py`:
```python
executor = cf.ThreadPoolExecutor(max_workers=1, thread_name_prefix="paddle")
```
Model PaddleOCR dimuat **satu kali** saat startup (dalam blok `lifespan`), disimpan di `state["ocr"]`, dan dipakai ulang oleh **1 thread pekerja** untuk semua request `/ocr` yang masuk — sesuai desain yang didokumentasikan di komentar file itu sendiri (`"PaddleOCR tidak thread-safe. Semua prediksi berjalan di satu thread pekerja"`). Di sisi Node (`paddle.engine.ts`), tiap gambar dikirim lewat `fetch()` biasa ke endpoint yang sama, tanpa membuat proses atau koneksi baru per gambar.

### Solusi: instrumentasi untuk memastikan penyebab lambat
Tambahkan logging waktu dan ukuran di `ocr-service/main.py`, di dalam fungsi `run_ocr`, sebelum `return`:

```python
log.info(
    "OCR selesai: %d baris terdeteksi, ukuran gambar %dx%d, %d byte, %.0f ms",
    len(lines_result := _to_lines(results)),
    img.shape[1], img.shape[0],
    len(data),
    (future.result.__self__ and 0) or 0,  # placeholder, lihat catatan di bawah
)
```
**Catatan:** contoh di atas perlu disesuaikan supaya waktu proses diukur dengan benar (misalnya bungkus `future = executor.submit(...)` dengan `time.perf_counter()` sebelum dan sesudah `future.result(...)`). Berikut versi yang lebih rapi dan siap pakai:

```python
import time
...
try:
    started = time.perf_counter()
    future = executor.submit(state["ocr"].predict, img)
    results = future.result(timeout=PROCESSING_TIMEOUT_S)
    elapsed_ms = (time.perf_counter() - started) * 1000
    lines_result = _to_lines(results)
    log.info(
        "OCR selesai: %d baris, gambar %dx%d, %d byte, %.0f ms",
        len(lines_result), img.shape[1], img.shape[0], len(data), elapsed_ms,
    )
    return {"lines": lines_result}
except cf.TimeoutError:
    ...
```

### Verifikasi
1. Jalankan ulang uji dengan gambar-gambar yang sama seperti sebelumnya (yang menghasilkan 12,1 / 11,2 / 3,7 / 0,25 / 0,1 detik).
2. Kumpulkan baris log `"OCR selesai: ..."` untuk tiap gambar, lalu bandingkan `elapsed_ms` dengan jumlah baris terdeteksi dan ukuran gambar.
3. **Kalau waktu berkorelasi dengan jumlah baris teks atau ukuran gambar** → bukan bug, murni karakteristik OCR. Tutup sebagai "confirmed: by design", dan opsional: tambahkan langkah resize gambar sebelum dikirim ke OCR (di `media-downloader.ts` atau `media-validator.ts`) kalau ukuran file jadi faktor dominan.
4. **Kalau tidak ada korelasi jelas** → ada faktor lain yang perlu digali lebih lanjut (misalnya cold-start model, memory pressure, dll) — jangan ditutup dulu, lanjutkan investigasi dengan log tambahan di titik tersebut.

---

## Bug #4 — Duplikat lolos deteksi (dampak lanjutan dari Bug #1a)

### Temuan Umum
Dua pesan yang isinya identik persis (lowongan PT Transcon Indonesia, dikirim ke 2 channel berbeda) lolos sebagai 2 baris terpisah di CSV, karena judul yang diekstrak untuk keduanya berbeda akibat Bug #1a.

### Temuan Spesifik
**Lokasi:** `src/job-posting.ts`, fungsi `dedupeHash` — hash dihitung dari kombinasi `title + company_name + location_city`. Karena `title` untuk post `120184` ter-ekstrak jadi `"Yang Sama"` dan untuk post `13900` ter-ekstrak jadi `"Warehouse Supervisor"` (keduanya salah/berbeda akibat Bug #1a), hash yang dihasilkan juga berbeda meski kontennya sama persis.

### Solusi
**Jangan diperbaiki dulu sebagai bug terpisah.** Ini murni akibat Bug #1a — begitu #1a diperbaiki, title untuk kedua post itu akan terekstrak benar dan konsisten (karena kontennya memang identik), sehingga hash-nya otomatis sama dan duplikat akan terdeteksi dengan sendirinya.

### Verifikasi
Setelah Bug #1a diperbaiki, jalankan ulang `extractJobInfo()` terhadap `raw_text` dari post `120184` dan `13900` (lihat cara "uji ulang tanpa crawl ulang" di bagian Lampiran di bawah). Kalau title yang dihasilkan untuk keduanya sudah sama, berarti Bug #4 otomatis selesai — **tidak perlu sentuh `dedupeHash` sama sekali**. Kalau ternyata masih beda (misalnya karena perbedaan kecil format teks di antara 2 channel), baru pertimbangkan menambah field sekunder ke hash (misalnya `applyContact` yang dinormalisasi).

---

## Lampiran: Cara Uji Ulang Tanpa Crawl Ulang dari Telegram

Karena `data/output-test/jobs-20261209.csv` sudah menyimpan `raw_text` lengkap untuk 52 baris, perbaikan di atas bisa divalidasi cepat tanpa perlu akses Telegram lagi. Contoh skrip sekali pakai (`scripts/replay-extractor.ts`):

```ts
import { readFileSync } from "node:fs";
import { parse } from "node:path"; // sesuaikan dengan cara baca CSV yang sudah ada di proyek (cek apakah ada util CSV-reader; kalau belum ada, pakai library ringan seperti papaparse)
import { extractJobInfo } from "../src/extractor.ts";

// TODO: ganti dengan csv parser yang dipakai proyek ini (cek clean-csv.cjs sebagai referensi pola yang sudah ada)
const rows = parseCsv(readFileSync("data/output-test/jobs-20261209.csv", "utf8"));

for (const row of rows) {
  const result = extractJobInfo(row.raw_text);
  if (result.jobTitle !== row.title || result.companyName !== row.company_name) {
    console.log(`[${row.source_post_id}] title: "${row.title}" -> "${result.jobTitle}"`);
    console.log(`[${row.source_post_id}] company: "${row.company_name}" -> "${result.companyName}"`);
  }
}
```
Ini menunjukkan perbandingan hasil **sebelum vs sesudah** perbaikan untuk ke-52 baris itu sekaligus, dalam hitungan detik — cara tercepat untuk membuktikan perbaikan bekerja sebelum menyentuh data produksi lagi.

---

## Urutan Pengerjaan

| # | Item | Jenis | Estimasi dampak |
|---|---|---|---|
| 1 | Perbaiki Bug #1a (regex title per-baris) | Kode siap tempel di atas | Tinggi — akar dari sebagian besar title salah |
| 2 | Perbaiki Bug #1b (stopword "CV") | Kode siap tempel di atas | Tinggi — akar dari sebagian besar company name salah |
| 3 | Tambah sampel baru ke `scripts/samples.ts` untuk #1a & #1b, jalankan `npm run validate` | Verifikasi | Wajib sebelum lanjut |
| 4 | Jalankan skrip replay di Lampiran terhadap 52 baris `jobs-20261209.csv` | Verifikasi | Konfirmasi dampak nyata ke data asli |
| 5 | Cek ulang kasus duplikat Bug #4 (otomatis, tanpa kode tambahan) | Verifikasi | Menutup Bug #4 kalau sudah otomatis selesai |
| 6 | Pasang logging instrumentasi Bug #2 (karakter rusak), jalankan crawl kecil | Investigasi | Menentukan file mana yang perlu diperbaiki selanjutnya |
| 7 | Pasang logging instrumentasi Bug #3 (waktu OCR), jalankan uji ulang gambar yang sama | Investigasi | Menentukan apakah perlu optimasi resize gambar |