/**
 * Quality Assessor — menentukan apakah Gemini perlu dipanggil.
 *
 * Tujuannya menekan request: Gemini hanya dipanggil bila ada indikasi
 * masalah pada hasil awal (TDD §6.5). Modul ini TIDAK memanggil Gemini.
 */

import { extractJobInfo } from "../extractor.ts";
import type { ExtractedJob } from "../extractor.ts";
import { combineTexts } from "../media/text-combiner.ts";
import { findPositionList, isBrandOnlyTitle } from "../posting-signals.ts";
import type {
  ProcessedMedia,
  QualityAssessment,
  QualitySignals,
} from "./extraction-types.ts";

export interface QualityInput {
  media:        ProcessedMedia[];
  extracted:    ExtractedJob;
  telegramText: string | null;
  ocrText:      string | null;
  /** Confidence minimal OCR agar dianggap layak. 0 = tidak ada ambang. */
  minOcrConfidence: number;
  /** Panjang teks gabungan minimal. */
  minTextLength: number;
}

/** Field inti lowongan — kalau kosong, hasil awal belum cukup. */
const CORE_FIELDS = ["jobTitle", "category"] as const;

/**
 * Batas atas jumlah posisi yang dianggap daftar posisi nyata.
 * Di atas angka ini hasil `findPositionList` dianggap noise, sama seperti
 * di `pickMultiPositionTitle` (src/extractor.ts).
 */
const MAX_POSITION_LIST = 6;

/**
 * Sinyal konflik sumber: caption dan OCR sama-sama menyebut kategori
 * atau perusahaan yang berbeda.
 */
function detectSourceConflict(
  telegramText: string | null,
  ocrText: string | null
): boolean {
  if (!telegramText?.trim() || !ocrText?.trim()) return false;

  const fromCaption = extractJobInfo(telegramText);
  const fromOcr     = extractJobInfo(ocrText);

  if (fromCaption.category && fromOcr.category &&
      fromCaption.category !== fromOcr.category) {
    return true;
  }

  if (fromCaption.companyName && fromOcr.companyName &&
      fromCaption.companyName.toLowerCase() !== fromOcr.companyName.toLowerCase()) {
    return true;
  }

  return false;
}

export function assessQuality(input: QualityInput): QualityAssessment {
  const { media, extracted, telegramText, ocrText } = input;

  const hasValidImage = media.some(
    (m) => m.ocrStatus !== "skipped" && m.filePath !== "" && m.mimeType.startsWith("image/")
  );

  const ocrFailed = media.length > 0 && media.every((m) => m.ocrStatus === "failed");
  const ocrEmpty  = !ocrText?.trim();

  const confidences = media
    .map((m) => m.ocrConfidence)
    .filter((c): c is number => typeof c === "number");
  const ocrLowConfidence =
    input.minOcrConfidence > 0 &&
    (confidences.length === 0 || confidences.some((c) => c < input.minOcrConfidence));

  const missingCoreFields = CORE_FIELDS.filter((f) => !extracted[f]);
  const combinedLength = (telegramText ?? "").length + (ocrText ?? "").length;
  const textTooShort = combinedLength < input.minTextLength;
  const sourceConflict = detectSourceConflict(telegramText, ocrText);

  // Sinyal dari validator (B3/B4): judul yang tertangkap sebagai nama brand,
  // dan poster yang menawarkan beberapa posisi. Rules ekstraksi tidak bisa
  // memastikan kasus ini, tapi Gemini Vision bisa membaca posternya langsung.
  // Run 28 Des: msg 14027 dan 14028 di-skip quality gate dengan alasan
  // kosong justru karena dua masalah ini tidak masuk sebagai sinyal.
  const fullText = combineTexts(telegramText, ocrText)?.text ?? "";
  const positions = findPositionList(fullText);
  const brandOnlyTitle = isBrandOnlyTitle(fullText, extracted.jobTitle);
  const multiPosition = positions.length > 1 && positions.length <= MAX_POSITION_LIST;

  const signals: QualitySignals = {
    hasValidImage,
    ocrFailed,
    ocrEmpty,
    ocrLowConfidence,
    missingCoreFields,
    textTooShort,
    sourceConflict,
    brandOnlyTitle,
    multiPosition,
  };

  const reasons: string[] = [];
  if (ocrFailed)      reasons.push("ocr_failed");
  if (ocrEmpty)       reasons.push("ocr_empty");
  if (ocrLowConfidence) reasons.push("ocr_low_confidence");
  if (missingCoreFields.length > 0) {
    reasons.push(`missing_core_fields:${missingCoreFields.join(",")}`);
  }
  if (textTooShort)   reasons.push("text_too_short");
  if (sourceConflict) reasons.push("source_conflict");
  if (brandOnlyTitle) reasons.push("brand_only_title");
  if (multiPosition)  reasons.push("multi_position");

  // Syarat mutlak: harus ada gambar valid yang bisa dibaca model.
  const needed = hasValidImage && reasons.length > 0;

  return { needed, reasons, signals };
}
