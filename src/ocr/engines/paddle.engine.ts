/**
 * Engine PaddleOCR via service HTTP terpisah (Python).
 *
 * INPUT: path gambar + kode bahasa.
 * OUTPUT: RawOcrOutput dengan baris berurut atas ke bawah.
 * DEPENDENSI EKSTERNAL: service di PADDLE_OCR_URL (GET /health, POST /ocr).
 * KEPUTUSAN DESAIN: tidak ada failover otomatis ke Tesseract saat runtime.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import type { OcrEngine, OcrLine, RawOcrOutput } from "./ocr-engine.interface.ts";
import { OcrEngineError } from "../ocr-errors.ts";

const SERVICE_URL = (process.env.PADDLE_OCR_URL ?? "http://localhost:8001").replace(/\/+$/, "");
const TIMEOUT_MS  = parseInt(process.env.PADDLE_OCR_TIMEOUT_MS ?? "15000", 10);

interface PaddleResponse {
  lines: Array<{
    text:       string;
    confidence: number;
    bbox?:      { x: number; y: number; width: number; height: number };
  }>;
}

function mimeFromPath(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".png")  return "image/png";
  if (ext === ".webp") return "image/webp";
  return "image/jpeg";
}

export class PaddleOcrEngine implements OcrEngine {
  readonly name = "paddleocr";

  async initialize(): Promise<void> {
    let res: Response;
    try {
      res = await fetch(`${SERVICE_URL}/health`, { signal: AbortSignal.timeout(5000) });
    } catch (err) {
      throw new OcrEngineError(
        `Service PaddleOCR tidak bisa dihubungi di ${SERVICE_URL}`,
        { engine: this.name, cause: (err as Error).message }
      );
    }

    if (!res.ok) {
      throw new OcrEngineError(`Service PaddleOCR belum siap: HTTP ${res.status}`, {
        engine: this.name, httpStatus: res.status,
      });
    }

    const body = (await res.json().catch(() => null)) as { model_loaded?: boolean } | null;
    if (!body?.model_loaded) {
      throw new OcrEngineError("Model PaddleOCR belum dimuat.", { engine: this.name });
    }
  }

  async recognize(filePath: string, language: string): Promise<RawOcrOutput> {
    const startedAt = Date.now();

    const form = new FormData();
    form.append(
      "image",
      new Blob([await readFile(filePath)], { type: mimeFromPath(filePath) }),
      path.basename(filePath)
    );
    form.append("lang", language);

    let res: Response;
    try {
      res = await fetch(`${SERVICE_URL}/ocr`, {
        method: "POST",
        body:   form,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (err) {
      throw new OcrEngineError(`Request ke PaddleOCR gagal: ${(err as Error).message}`, {
        engine: this.name,
      });
    }

    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      throw new OcrEngineError(`PaddleOCR service error: HTTP ${res.status}`, {
        engine: this.name, httpStatus: res.status, errorCode: body?.error,
      });
    }

    const data = (await res.json().catch(() => null)) as PaddleResponse | null;
    if (!data || !Array.isArray(data.lines)) {
      throw new OcrEngineError("Response PaddleOCR tidak sesuai kontrak (lines hilang).", {
        engine: this.name,
      });
    }

    const lines: OcrLine[] = data.lines
      .filter((l) => typeof l.text === "string" && l.text.trim().length > 0)
      .map((l) => ({ text: l.text.trim(), confidence: l.confidence, boundingBox: l.bbox }));

    const pageConfidence = lines.length
      ? lines.reduce((sum, l) => sum + l.confidence, 0) / lines.length
      : 0;

    return {
      fullText:         lines.map((l) => l.text).join("\n"),
      pageConfidence,
      lines,
      processingTimeMs: Date.now() - startedAt,
    };
  }
}