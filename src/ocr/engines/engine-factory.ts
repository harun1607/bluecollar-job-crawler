import type { OcrEngine } from "./ocr-engine.interface.ts";
import { PaddleOcrEngine } from "./paddle.engine.ts";
import { TesseractOcrEngine } from "./tesseract.engine.ts";

/**
 * Pilih engine dari OCR_ENGINE di .env: "tesseract" atau "paddleocr".
 * Default sementara "tesseract" sampai service PaddleOCR siap.
 */
export function createOcrEngine(): OcrEngine {
  const name = (process.env.OCR_ENGINE ?? "tesseract").trim().toLowerCase();
  switch (name) {
    case "paddleocr": return new PaddleOcrEngine();
    case "tesseract": return new TesseractOcrEngine();
    default:
      throw new Error(`OCR_ENGINE tidak dikenali: "${name}". Pilihan: tesseract, paddleocr.`);
  }
}