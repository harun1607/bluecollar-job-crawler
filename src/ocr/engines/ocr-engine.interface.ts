/**
 * Kontrak engine OCR.
 *
 * TUJUAN: semua engine (Tesseract, PaddleOCR) mengembalikan bentuk data yang sama.
 * KEPUTUSAN DESAIN: confidence selalu skala 0 sampai 100, bbox dalam piksel absolut.
 */

export interface OcrLine {
  text:        string;
  /** Skala 0 sampai 100. */
  confidence:  number;
  boundingBox?: { x: number; y: number; width: number; height: number };
}

export interface RawOcrOutput {
  fullText:         string;
  pageConfidence:   number;
  lines:            OcrLine[];
  processingTimeMs: number;
}

export interface OcrEngine {
  readonly name: string;
  initialize?(): Promise<void>;
  recognize(filePath: string, language: string): Promise<RawOcrOutput>;
  dispose?(): Promise<void>;
}