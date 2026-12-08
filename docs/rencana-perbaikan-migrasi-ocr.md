# Rencana Pengembangan: Migrasi OCR Engine
## Bluecollar Job Crawler — Tesseract.js → PaddleOCR

**Status:** Draft final untuk pengembangan
**Tanggal:** 8 Desember 2026
**Ruang lingkup:** Penggantian engine OCR pada codebase crawler (TypeScript) dan kontrak API service OCR (Python). Tidak mencakup deployment/infrastruktur VPS, CI/CD, atau monitoring produksi — itu di luar lingkup pengembangan dokumen ini.

---

## 1. Latar Belakang & Keputusan

Audit terhadap `extractor.ts`, `ocr-service.ts`, `media-downloader.ts`, dan `index.ts` menunjukkan:

- **Ekstraksi teks (`extractor.ts`)** sudah matang — keyword mapping kategori, normalisasi lokasi dengan alias kota Indonesia, parsing gaji dengan sanity bound, dan prioritas fallback kontak sudah dirancang baik untuk konteks lowongan blue-collar Indonesia.
- **OCR (`ocr-service.ts` + `media-downloader.ts`)** masih di level dasar, dengan beberapa cacat logika yang berdampak pada kualitas hasil maupun performa crawling.

**Keputusan:** mengganti engine OCR dari Tesseract.js ke PaddleOCR, **tanpa** mengubah `extractor.ts`. Fase Machine Learning/Deep Learning end-to-end (gambar→data terstruktur langsung) **ditunda**, menunggu dataset berlabel yang cukup terkumpul dari CMS mendatang.

---

## 2. Rekap Temuan

| # | Temuan | Lokasi | Dampak | Prioritas |
|---|---|---|---|---|
| 1 | Tesseract worker di-*init ulang* per gambar (`Tesseract.recognize()` one-shot) | `ocr-service.ts` | **Penyebab utama crawling lambat** — overhead loading language data berulang per gambar | 🔴 Kritis |
| 2 | N+1 API call — `getMessages()` dipanggil ulang per foto, padahal data pesan sudah tersedia di pemanggil | `media-downloader.ts` → `downloadPhoto()` | Round-trip network tambahan per gambar, akumulasi latency besar | 🔴 Kritis |
| 3 | Tidak ada idempotency check sebelum download+OCR | `media-downloader.ts` | ±50% file di `data/media/` adalah duplikat re-download antar run; OCR diproses ulang untuk gambar identik | 🟡 Tinggi |
| 4 | Confidence filter di level halaman, bukan per-baris | `ocr-service.ts` → `runOcr()` | Satu bagian buram membuang seluruh teks yang jelas; sebaliknya kesalahan pada field kritis bisa lolos | 🔴 Kritis (kualitas) |
| 5 | Tidak ada koreksi kesalahan karakter OCR umum (O↔0, l↔1, S↔5) | `ocr-service.ts` → `cleanOcrText()` | Field numerik (gaji, kontak) rawan salah meski confidence tinggi | 🟡 Tinggi |
| 6 | Pipeline sepenuhnya sekuensial, tanpa concurrency | `index.ts` → main loop | Waktu proses linear terhadap jumlah pesan | 🟡 Sedang |
| 7 | `mediaInfo.fileSize` selalu di-hardcode `0` | `media-downloader.ts` | Field mati, berpotensi menyesatkan saat debugging | 🟢 Rendah |
| 8 | Kemungkinan double-write file (`downloadMedia({outputFile})` + `writeFile()` manual) | `media-downloader.ts` → `downloadPhoto()` | Redundansi I/O, perlu diverifikasi apakah disengaja | 🟢 Rendah |

---

## 3. Audit Logika Tesseract: Dipertahankan vs Diperbaiki

### 3.1 Logika yang sudah benar — pertahankan konsepnya

| Logika | Kenapa dipertahankan |
|---|---|
| Pemisahan status `OcrResult.ocrStatus` (`success`/`skipped`/`failed`) | Abstraksi *engine-agnostic*, tidak perlu berubah saat ganti engine |
| Fallback ke teks Telegram saat OCR gagal (try-catch di `index.ts`) | Resilient — satu gambar rusak tidak menghentikan seluruh pipeline |
| Filter panjang teks minimum (`OCR_MIN_TEXT_LENGTH`) | Mencegah noise pendek masuk ke extractor, berlaku untuk engine apa pun |

### 3.2 Logika yang cacat — wajib diperbaiki

**a. Confidence filtering per-halaman (cacat utama)**
```ts
// LOGIKA LAMA (cacat):
const ocrConfidence = result.data.confidence ?? null; // rata-rata SATU HALAMAN
if (ocrConfidence < OCR_MIN_CONFIDENCE) { /* buang SEMUA teks */ }
```
Satu field salah baca di tengah teks yang 95%-nya jelas tetap lolos (rata-rata halaman tinggi). Sebaliknya, satu bagian blur bisa membuang seluruh teks meski bagian penting terbaca sempurna. **Perbaikan:** filter per-baris (Bagian 5.4).

**b. Tidak ada koreksi karakter mirip-digit** — berdampak pada field numerik (gaji, kontak), berlaku untuk engine apa pun kalau tidak diperbaiki di layer post-processing.

**c. Regex `cleanOcrText` tidak boleh diasumsikan portable** — didesain untuk pola noise khas Tesseract (page segmentation menebak background sebagai teks). PaddleOCR memakai model deteksi teks yang hanya mengenali area yang benar-benar berisi teks, karakteristik noise-nya kemungkinan berbeda. **Wajib divalidasi ulang** dengan sample output PaddleOCR asli (lihat Bagian 7).

---

## 4. Kontrak API Service OCR (PaddleOCR)

Karena implementasi di sisi TypeScript (`paddle.engine.ts`) bergantung penuh pada bentuk response ini, kontrak berikut **mengikat kedua sisi** (siapa pun yang mengerjakan service Python harus mengikuti ini persis):

### 4.1 `GET /health`

**Tujuan:** dicek sekali saat `initialize()` sebelum crawl dimulai, supaya kegagalan service diketahui di awal, bukan di tengah proses ribuan pesan.

Response sukses:
```json
{ "status": "ok", "model_loaded": true }
```
HTTP 200 jika model sudah siap menerima request. HTTP apa pun selain 200 dianggap belum siap.

### 4.2 `POST /ocr`

**Request:** `multipart/form-data`
| Field | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `image` | file (binary) | ya | jpg/png/webp |
| `lang` | string | ya | `"ind"`, `"eng"`, atau `"ind+eng"` |

**Response sukses (HTTP 200):**
```json
{
  "lines": [
    {
      "text": "Dibutuhkan Driver Pribadi",
      "confidence": 94.2,
      "bbox": { "x": 40, "y": 112, "width": 310, "height": 28 }
    },
    {
      "text": "Gaji 3.500.000/bulan",
      "confidence": 76.8,
      "bbox": { "x": 40, "y": 150, "width": 280, "height": 26 }
    }
  ]
}
```

**Aturan skema:**
- `lines` **harus** diurutkan sesuai posisi vertikal (atas ke bawah) sebagaimana tampak di gambar — ini penting karena `fullText` di sisi TS dibentuk dari `lines.map(l => l.text).join("\n")`, urutan yang salah akan merusak konteks kalimat untuk extractor.
- `confidence` dalam skala **0–100** (bukan 0–1), konsisten dengan skala yang sudah dipakai `OcrResult.ocrConfidence` saat ini — supaya tidak perlu konversi tambahan dan tidak ada risiko salah skala yang lolos tanpa ketahuan.
- `bbox` koordinat piksel absolut relatif terhadap gambar asli (bukan ternormalisasi 0–1).
- Array `lines` boleh kosong (`[]`) jika tidak ada teks terdeteksi — ini kondisi valid, bukan error.

**Response gagal (HTTP 4xx/5xx):**
```json
{ "error": "invalid_image", "message": "File tidak dapat dibaca sebagai gambar." }
```
Kode error yang harus didukung minimal: `invalid_image` (400), `unsupported_language` (400), `processing_timeout` (504), `internal_error` (500). Kode ini dipetakan di sisi TS menjadi `OcrEngineError` dengan `context.httpStatus` — bukan dianggap kegagalan kualitas gambar.

---

## 5. Spesifikasi Teknis Sisi TypeScript

### 5.1 Strategy Pattern untuk Engine OCR

```ts
// src/ocr/engines/ocr-engine.interface.ts

export interface RawOcrOutput {
  fullText: string;
  pageConfidence: number;
  lines: OcrLine[];
  processingTimeMs: number;
}

export interface OcrLine {
  text: string;
  confidence: number;
  boundingBox?: { x: number; y: number; width: number; height: number };
}

export interface OcrEngine {
  readonly name: string;
  recognize(filePath: string, language: string): Promise<RawOcrOutput>;
  initialize?(): Promise<void>;
  dispose?(): Promise<void>;
}
```

### 5.2 Struktur Folder

```
src/ocr/
├── ocr-types.ts                    # Kontrak data publik (OcrResult, MediaInfo) — TIDAK BERUBAH
├── ocr-service.ts                  # Orkestrator: post-processing + filtering (engine-agnostic)
├── engines/
│   ├── ocr-engine.interface.ts
│   ├── tesseract.engine.ts         # Direfactor — jadi fallback
│   ├── paddle.engine.ts            # Implementasi baru
│   └── engine-factory.ts           # Pemilihan engine berdasarkan ENV var
├── post-processing/
│   ├── text-cleaner.ts
│   ├── char-correction.ts
│   └── confidence-filter.ts
└── README.md
```

### 5.3 `paddle.engine.ts`

```ts
import { readFile } from "node:fs/promises";
import type { OcrEngine, RawOcrOutput } from "./ocr-engine.interface.ts";

const PADDLE_SERVICE_URL = process.env.PADDLE_OCR_URL ?? "http://localhost:8001";
const PADDLE_TIMEOUT_MS  = parseInt(process.env.PADDLE_OCR_TIMEOUT_MS ?? "15000", 10);

export class PaddleOcrEngine implements OcrEngine {
  readonly name = "paddleocr";

  async initialize(): Promise<void> {
    const res = await fetch(`${PADDLE_SERVICE_URL}/health`, {
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error(`PaddleOCR service tidak siap: HTTP ${res.status}`);
  }

  async recognize(filePath: string, language: string): Promise<RawOcrOutput> {
    const startedAt = Date.now();

    const form = new FormData();
    form.append("image", new Blob([await readFile(filePath)]));
    form.append("lang", language);

    const res = await fetch(`${PADDLE_SERVICE_URL}/ocr`, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(PADDLE_TIMEOUT_MS),
    });

    if (!res.ok) {
      const body = await res.json().catch(() => null);
      throw new OcrEngineError(
        `PaddleOCR service error: HTTP ${res.status}`,
        { engine: this.name, httpStatus: res.status, errorCode: body?.error }
      );
    }

    const data = await res.json() as PaddleRawResponse;

    return {
      fullText: data.lines.map(l => l.text).join("\n"),
      pageConfidence: average(data.lines.map(l => l.confidence)),
      lines: data.lines.map(l => ({ text: l.text, confidence: l.confidence, boundingBox: l.bbox })),
      processingTimeMs: Date.now() - startedAt,
    };
  }
}

export class OcrEngineError extends Error {
  constructor(message: string, public readonly context: Record<string, unknown>) {
    super(message);
    this.name = "OcrEngineError";
  }
}

function average(nums: number[]): number {
  return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : 0;
}

interface PaddleRawResponse {
  lines: Array<{ text: string; confidence: number; bbox: { x: number; y: number; width: number; height: number } }>;
}
```

### 5.4 Filter Confidence Per-Baris

```ts
// src/ocr/post-processing/confidence-filter.ts

import type { OcrLine } from "../engines/ocr-engine.interface.ts";

const CRITICAL_FIELD_PATTERN = /\d{3,}|rp\.?\s*\d|wa\s*:?\s*\d|hp\s*:?\s*\d/i;

/**
 * Nilai default awal — HARUS disesuaikan setelah uji baseline (Bagian 7).
 * MIN_CONFIDENCE: 40    → setara OCR_MIN_CONFIDENCE lama, untuk teks umum.
 * MIN_CRITICAL_CONFIDENCE: 60 → lebih ketat untuk baris berisi angka gaji/kontak,
 *   karena kesalahan di field ini lebih mahal akibatnya daripada kesalahan di teks deskriptif.
 */
export const DEFAULT_MIN_CONFIDENCE = parseInt(process.env.OCR_MIN_CONFIDENCE ?? "40", 10);
export const DEFAULT_MIN_CRITICAL_CONFIDENCE = parseInt(process.env.OCR_MIN_CRITICAL_CONFIDENCE ?? "60", 10);

export interface FilteredOcrText {
  text: string;
  excludedLineCount: number;
  flaggedCriticalLines: string[];
}

export function filterByLineConfidence(
  lines: OcrLine[],
  minConfidence: number = DEFAULT_MIN_CONFIDENCE,
  minCriticalConfidence: number = DEFAULT_MIN_CRITICAL_CONFIDENCE
): FilteredOcrText {
  const kept: string[] = [];
  const flaggedCritical: string[] = [];
  let excluded = 0;

  for (const line of lines) {
    const isCritical = CRITICAL_FIELD_PATTERN.test(line.text);
    const threshold = isCritical ? minCriticalConfidence : minConfidence;

    if (line.confidence < threshold) {
      excluded++;
      continue;
    }
    if (isCritical && line.confidence < minCriticalConfidence + 15) {
      flaggedCritical.push(line.text);
    }
    kept.push(line.text);
  }

  return { text: kept.join("\n"), excludedLineCount: excluded, flaggedCriticalLines: flaggedCritical };
}
```

### 5.5 Normalisasi Karakter Numerik

```ts
// src/ocr/post-processing/char-correction.ts

const DIGIT_LOOKALIKE_MAP: Record<string, string> = {
  O: "0", o: "0",
  l: "1", I: "1",
  S: "5",
  B: "8",
};

export function correctNumericLine(line: string): string {
  return line.replace(/\d*[OolISB]\d+|\d+[OolISB]\d*/g, (match) =>
    [...match].map(ch => DIGIT_LOOKALIKE_MAP[ch] ?? ch).join("")
  );
}
```

> ⚠️ Fungsi ini adalah titik awal, wajib diuji dengan sample nyata (Bagian 7) sebelum dianggap selesai.

---

## 6. Perbaikan Arsitektur Crawler

### 6.1 Fix N+1 API Call

```ts
// SEBELUM (N+1):
async downloadPhoto(messageId: number, channelUsername: string) {
  const messages = await this.client.getMessages(`@${channelUsername}`, { ids: [messageId] });
  const msg = messages[0];
}

// SESUDAH:
async downloadPhoto(msg: Api.Message, channelUsername: string) {
  if (!msg?.media) return null;
  // sisanya sama, tanpa getMessages()
}
```
`index.ts` diubah agar meneruskan objek `Api.Message` langsung (sudah tersedia dari `collector.collectChannel()`), bukan hanya `messageId`.

### 6.2 Media Registry (Idempotency Store)

Mengikuti pola yang sudah ada di `deduplicator.ts`:

```ts
// src/media/media-registry.ts

interface MediaRegistryEntry {
  messageId: number;
  channelUsername: string;
  filePath: string;
  ocrResult?: OcrResult;
  processedAt: string;
}

export class MediaRegistry {
  private entries = new Map<string, MediaRegistryEntry>();
  private dirty = false;

  constructor(private readonly filePath: string) {}

  async load(): Promise<void> { /* pola sama seperti Deduplicator.load() */ }
  async flush(): Promise<void> { /* pola sama seperti Deduplicator.flush() */ }

  private key(channelUsername: string, messageId: number): string {
    return `${channelUsername}:${messageId}`;
  }

  get(channelUsername: string, messageId: number): MediaRegistryEntry | undefined {
    return this.entries.get(this.key(channelUsername, messageId));
  }

  set(entry: MediaRegistryEntry): void {
    this.entries.set(this.key(entry.channelUsername, entry.messageId), entry);
    this.dirty = true;
  }
}
```

Di `index.ts`, sebelum `downloadPhoto` + OCR dipanggil, cek `MediaRegistry` dulu. Kalau entry dengan `ocrResult` sudah ada, pakai langsung — skip download dan OCR sepenuhnya.

### 6.3 Worker Reuse untuk Tesseract (fallback)

```ts
// src/ocr/engines/tesseract.engine.ts

export class TesseractOcrEngine implements OcrEngine {
  readonly name = "tesseract.js";
  private worker: Tesseract.Worker | null = null;

  async initialize(): Promise<void> {
    this.worker = await Tesseract.createWorker(this.language);
  }

  async recognize(filePath: string): Promise<RawOcrOutput> {
    if (!this.worker) throw new Error("Worker belum di-initialize.");
    const result = await this.worker.recognize(filePath);
    // mapping ke RawOcrOutput
  }

  async dispose(): Promise<void> {
    await this.worker?.terminate();
  }
}
```

### 6.4 Pemilihan Engine & Mekanisme Switch

```ts
// src/ocr/engines/engine-factory.ts

import { PaddleOcrEngine } from "./paddle.engine.ts";
import { TesseractOcrEngine } from "./tesseract.engine.ts";
import type { OcrEngine } from "./ocr-engine.interface.ts";

export function createOcrEngine(): OcrEngine {
  const engineName = process.env.OCR_ENGINE ?? "paddleocr";
  switch (engineName) {
    case "paddleocr": return new PaddleOcrEngine();
    case "tesseract": return new TesseractOcrEngine();
    default: throw new Error(`OCR_ENGINE tidak dikenali: ${engineName}`);
  }
}
```

**Mekanisme berpindah engine:** ganti nilai `OCR_ENGINE` di `.env`, lalu jalankan ulang proses crawl (`npm run crawl`). Tidak ada switching otomatis saat runtime antar engine di dalam satu proses yang sedang berjalan — ini keputusan desain yang disengaja, supaya satu run crawl selalu konsisten pakai satu engine (menghindari satu batch CSV berisi campuran hasil dari dua engine berbeda yang sulit ditelusuri saat debugging kualitas data nanti).

**Penanganan kegagalan service saat runtime:** jika `PaddleOcrEngine.recognize()` melempar `OcrEngineError` di tengah proses (service sempat down), `ocr-service.ts` menangkapnya sebagai `ocrStatus: "failed"` dengan `failureReason` berisi detail error — proses tetap lanjut ke pesan berikutnya (sesuai pola resilient yang sudah ada), **bukan** otomatis failover ke Tesseract di tengah jalan. Kalau service down berkepanjangan, operator menghentikan proses manual dan mengganti `OCR_ENGINE=tesseract` untuk sementara.

### 6.5 Concurrency Terbatas

```ts
import pLimit from "p-limit";

const OCR_CONCURRENCY = parseInt(process.env.OCR_CONCURRENCY ?? "3", 10);
const limit = pLimit(OCR_CONCURRENCY);

const results = await Promise.allSettled(
  rawMessages.map(raw => limit(() => processMessage(raw)))
);
```

---

## 7. Rencana Pengujian (Sebelum & Sesudah Migrasi)

### 7.1 Baseline — dicatat SEBELUM PaddleOCR diimplementasikan

1. Ambil **30 sample gambar** dari `data/media/` yang representatif:
   - 10 gambar dengan teks jelas/kontras baik
   - 10 gambar dengan kualitas sedang (sedikit blur/kompresi WA)
   - 10 gambar dengan kualitas buruk (miring, kontras rendah, background ramai)
2. Untuk tiap sample, catat manual: teks yang **seharusnya** terbaca (ground truth), khususnya field gaji dan nomor kontak.
3. Jalankan Tesseract (kondisi sekarang) pada 30 sample ini, catat hasilnya sebagai baseline.

### 7.2 Kriteria Lulus untuk PaddleOCR

Jalankan PaddleOCR pada 30 sample yang sama, bandingkan terhadap ground truth dan baseline Tesseract:

| Metrik | Cara hitung | Target |
|---|---|---|
| **Akurasi field gaji** | jumlah sample dengan gaji terbaca benar persis ÷ total sample yang punya info gaji | naik dibanding baseline Tesseract |
| **Akurasi field kontak** | jumlah sample dengan nomor kontak terbaca benar persis ÷ total sample yang punya kontak | naik dibanding baseline Tesseract |
| **False discard rate** | jumlah sample yang teksnya jelas tapi dibuang karena confidence filter ÷ total sample jelas | turun dibanding baseline (mengukur efektivitas filter per-baris vs per-halaman) |
| **Waktu proses per gambar** | rata-rata `processingTimeMs` dari `RawOcrOutput` | dicatat untuk pembanding, tidak harus lebih cepat dari Tesseract (trade-off akurasi vs kecepatan diterima) |

Migrasi dianggap berhasil jika akurasi field gaji **dan** field kontak sama-sama naik dibanding baseline. Kalau salah satu turun, threshold di `confidence-filter.ts` (Bagian 5.4) perlu disetel ulang sebelum dianggap selesai.

### 7.3 Siapa yang Validasi

Validasi hasil 30 sample (poin 7.1–7.2) dilakukan sendiri terlebih dahulu sebagai self-check sebelum ditinjau mentor — dokumentasikan hasilnya (tabel baseline vs PaddleOCR) sebagai lampiran saat review.

---

## 8. Dependency Baru yang Diperlukan

Perlu dicek dan ditambahkan ke `package.json` jika belum ada:

| Package | Keperluan | Status perlu dicek |
|---|---|---|
| `p-limit` | Concurrency control di `index.ts` (Bagian 6.5) | Cek apakah sudah ada di `package.json`; jika belum, `npm install p-limit` |
| — | Tidak ada library HTTP client tambahan — `fetch` native Node.js sudah cukup untuk memanggil service PaddleOCR | — |
| `tesseract.js` | **Tetap dipertahankan** sebagai dependency (untuk `TesseractOcrEngine` fallback), jangan dihapus dari `package.json` | Sudah ada, tidak berubah |

---

## 9. Refactor Struktur Kode untuk Maintainability

### 9.1 Ekstraksi Fungsi dari `index.ts`

```
src/
├── index.ts                        # HANYA orkestrasi tingkat tinggi: config, lock, loop channel
├── pipeline/
│   ├── process-message.ts          # Logika per-pesan, diekstrak dari loop index.ts
│   ├── process-media.ts            # download + validate + OCR
│   └── pipeline-result.ts          # Tipe hasil (accepted/review/rejected/duplicate/failed)
```

Setiap fungsi memiliki satu tanggung jawab, bisa diuji terpisah, dan dapat dipakai ulang — misalnya `process-media.ts` bisa langsung dipanggil nanti saat CMS perlu memproses gambar yang di-upload manual.

### 9.2 Standar Dokumentasi per Modul

```ts
/**
 * [Nama Modul]
 *
 * TUJUAN: (satu kalimat, kenapa modul ini ada)
 * INPUT: (apa yang diterima)
 * OUTPUT: (apa yang dikembalikan)
 * DEPENDENSI EKSTERNAL: (service/API luar yang dipanggil, jika ada)
 * KEPUTUSAN DESAIN: (kenapa dibuat seperti ini, bukan cara lain)
 */
```

### 9.3 Architecture Decision Record (ADR)

```markdown
# ADR 0002: Migrasi OCR Engine dari Tesseract ke PaddleOCR

## Status
Diterima

## Konteks
Hasil analisis kualitas OCR saat ini buruk — confidence filtering page-level
tidak bisa menyaring noise lokal, tidak ada koreksi karakter untuk field
numerik, dan proses Tesseract menyebabkan crawling lambat karena worker
diinisialisasi ulang per gambar.

## Keputusan
Mengganti engine OCR ke PaddleOCR via service terpisah, mempertahankan
interface OcrResult yang sudah ada agar extractor.ts dan text-combiner.ts
tidak perlu diubah.

## Konsekuensi
- Positif: confidence per-baris, akurasi lebih baik untuk poster kompleks
- Negatif: menambah komponen service terpisah yang perlu dipelihara
- Mitigasi: Tesseract dipertahankan sebagai engine fallback via engine-factory.ts

## Alternatif yang Dipertimbangkan
1. Tetap Tesseract, perbaiki worker reuse saja — ditolak karena masalah
   akurasi confidence page-level tidak terselesaikan
2. ONNX Runtime Node-native — ditolak karena effort tidak sepadan untuk
   skala project ini saat ini
```

---

## 10. Checklist Definition of Done

- [ ] Kontrak API `/health` dan `/ocr` (Bagian 4) disepakati dan diimplementasikan di service
- [ ] `OcrEngine` interface dibuat dan didokumentasikan
- [ ] `PaddleOcrEngine` diimplementasikan dengan health check + timeout
- [ ] `TesseractOcrEngine` direfactor memakai worker reuse (dipertahankan sebagai fallback)
- [ ] `engine-factory.ts` memilih engine berdasarkan ENV (`OCR_ENGINE=paddleocr|tesseract`)
- [ ] Confidence filtering diubah ke level per-baris, dengan nilai default (40 / 60) sesuai Bagian 5.4
- [ ] Normalisasi karakter numerik ditambahkan dan diuji dengan sample nyata
- [ ] N+1 API call di `media-downloader.ts` diperbaiki (menerima `Api.Message` langsung)
- [ ] `MediaRegistry` dibuat untuk idempotency (skip re-download + re-OCR)
- [ ] `index.ts` direfactor: logika per-pesan diekstrak ke `pipeline/process-message.ts`
- [ ] Concurrency terbatas ditambahkan (`p-limit`, default 3) — cek dependency di `package.json`
- [ ] Baseline 30 sample dicatat SEBELUM migrasi (Bagian 7.1)
- [ ] Hasil PaddleOCR dibandingkan ke baseline sesuai kriteria Bagian 7.2
- [ ] ADR 0002 ditulis dan disimpan di `docs/adr/`
- [ ] `src/ocr/README.md` diperbarui sesuai arsitektur baru

---

## 11. Catatan Dataset (referensi CMS mendatang)

Dari audit `data/media/` sebelumnya (5 channel Telegram): ±3.242 file gambar, dengan ±1.642 pesan unik setelah dedup (hampir separuh adalah duplikat re-download antar run — akan berkurang dengan sendirinya setelah `MediaRegistry` di Bagian 6.2 diterapkan). Jumlah ini cukup sebagai titik awal fine-tuning OCR, namun seluruhnya berasal dari channel dengan gaya visual serupa (Jabodetabek) — perlu keragaman sumber tambahan sebelum dipakai untuk pelatihan model yang lebih general di fase berikutnya.