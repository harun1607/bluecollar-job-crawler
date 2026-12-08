/**
 * Filter confidence per baris.
 *
 * TUJUAN: buang hanya baris yang buram, bukan seluruh halaman.
 * KEPUTUSAN DESAIN: baris berisi angka penting (gaji, kontak) memakai
 * ambang lebih ketat. Nilai awal 40 dan 60, setel ulang setelah uji baseline.
 */

import type { OcrLine } from "../engines/ocr-engine.interface.ts";

const CRITICAL_FIELD_PATTERN = /\d{3,}|rp\.?\s*\d|wa\s*:?\s*\d|hp\s*:?\s*\d/i;

function envInt(name: string, fallback: number): number {
  const value = parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(value) ? value : fallback;
}

export interface FilteredOcrText {
  text:                string;
  keptLineCount:       number;
  excludedLineCount:   number;
  flaggedCriticalLines: string[];
}

export function filterByLineConfidence(
  lines: OcrLine[],
  minConfidence: number         = envInt("OCR_MIN_CONFIDENCE", 40),
  minCriticalConfidence: number = envInt("OCR_MIN_CRITICAL_CONFIDENCE", 60)
): FilteredOcrText {
  const kept: string[] = [];
  const flagged: string[] = [];
  let excluded = 0;

  for (const line of lines) {
    const isCritical = CRITICAL_FIELD_PATTERN.test(line.text);
    const threshold  = isCritical ? minCriticalConfidence : minConfidence;

    if (line.confidence < threshold) {
      excluded++;
      continue;
    }
    if (isCritical && line.confidence < minCriticalConfidence + 15) {
      flagged.push(line.text);
    }
    kept.push(line.text);
  }

  return {
    text:                 kept.join("\n"),
    keptLineCount:        kept.length,
    excludedLineCount:    excluded,
    flaggedCriticalLines: flagged,
  };
}