/**
 * Engine Tesseract.js (fallback).
 *
 * TUJUAN: jalankan OCR dengan worker yang didaur ulang berkala.
 * KEPUTUSAN DESAIN: pemakaian ulang worker tanpa batas terbukti membuat
 *         proses mati (Fatal process out of memory: Zone) pada gambar kedua.
 *         Worker dibuat ulang setiap OCR_TESSERACT_RECYCLE_EVERY gambar.
 *         Default 1 (paling aman). Naikkan hanya setelah diuji.
 * BATAS: crash native V8 tidak bisa ditangkap try/catch.
 */

import Tesseract from "tesseract.js";
import type { OcrEngine, OcrLine, RawOcrOutput } from "./ocr-engine.interface.ts";
import { OcrEngineError } from "../ocr-errors.ts";

type TesseractWorker = Awaited<ReturnType<typeof Tesseract.createWorker>>;

interface LooseLine {
  text?:       string;
  confidence?: number;
  bbox?:       { x0: number; y0: number; x1: number; y1: number };
}

/** Tesseract.js versi baru menaruh baris di blocks, versi lama di lines. */
function extractLines(data: unknown): LooseLine[] {
  const d = data as {
    lines?:  LooseLine[];
    blocks?: Array<{ paragraphs?: Array<{ lines?: LooseLine[] }> }> | null;
  };
  if (Array.isArray(d.lines) && d.lines.length > 0) return d.lines;

  const out: LooseLine[] = [];
  for (const block of d.blocks ?? []) {
    for (const para of block.paragraphs ?? []) {
      out.push(...(para.lines ?? []));
    }
  }
  return out;
}

export class TesseractOcrEngine implements OcrEngine {
  readonly name = "tesseract.js";

  private worker: TesseractWorker | null = null;
  private usedCount = 0;
  private readonly recycleEvery: number;

  constructor(private readonly language: string = process.env.OCR_LANGUAGE ?? "ind+eng") {
    const n = parseInt(process.env.OCR_TESSERACT_RECYCLE_EVERY ?? "1", 10);
    this.recycleEvery = Number.isFinite(n) && n >= 1 ? n : 1;
  }

  async initialize(): Promise<void> {
    await this.createWorker();
  }

  private async createWorker(): Promise<void> {
    this.worker = await Tesseract.createWorker(this.language, 1, { logger: () => {} });
    this.usedCount = 0;
  }

  private async recycleIfNeeded(): Promise<void> {
    if (this.worker && this.usedCount < this.recycleEvery) return;
    if (this.worker) {
      await this.worker.terminate().catch(() => {});
      this.worker = null;
    }
    await this.createWorker();
  }

  async recognize(filePath: string): Promise<RawOcrOutput> {
    const startedAt = Date.now();

    try {
      await this.recycleIfNeeded();
      if (!this.worker) {
        throw new OcrEngineError("Worker Tesseract tidak tersedia.", { engine: this.name });
      }

      this.usedCount++;
      const { data } = await this.worker.recognize(filePath, {}, { blocks: true, text: true });

      const pageConfidence = data.confidence ?? 0;
      let lines: OcrLine[] = extractLines(data)
        .map((l) => ({
          text:        (l.text ?? "").trim(),
          confidence:  l.confidence ?? 0,
          boundingBox: l.bbox
            ? { x: l.bbox.x0, y: l.bbox.y0, width: l.bbox.x1 - l.bbox.x0, height: l.bbox.y1 - l.bbox.y0 }
            : undefined,
        }))
        .filter((l) => l.text.length > 0);

      // Cadangan jika versi library tidak memberi baris: pakai confidence halaman.
      if (lines.length === 0 && data.text?.trim()) {
        lines = data.text
          .split("\n")
          .map((t) => t.trim())
          .filter(Boolean)
          .map((text) => ({ text, confidence: pageConfidence }));
      }

      return {
        fullText:         lines.map((l) => l.text).join("\n"),
        pageConfidence,
        lines,
        processingTimeMs: Date.now() - startedAt,
      };
    } catch (err) {
      // Worker yang error dianggap rusak. Buat ulang di panggilan berikutnya.
      this.usedCount = this.recycleEvery;
      if (err instanceof OcrEngineError) throw err;
      throw new OcrEngineError(`Tesseract gagal: ${(err as Error).message}`, { engine: this.name });
    }
  }

  async dispose(): Promise<void> {
    await this.worker?.terminate().catch(() => {});
    this.worker = null;
  }
}