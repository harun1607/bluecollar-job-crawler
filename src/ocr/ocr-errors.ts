/**
 * Error khusus engine OCR.
 * context berisi detail teknis: nama engine, httpStatus, errorCode.
 */
export class OcrEngineError extends Error {
  constructor(message: string, public readonly context: Record<string, unknown> = {}) {
    super(message);
    this.name = "OcrEngineError";
  }
}