import type { NormalizedJob } from "./normalizer.ts";
import { reviewDedupeHash, type StagedPosting } from "./job-posting.ts";

export interface StagingMeta {
  sourceUrl: string;
  messageId: number;
  messageDate: Date;
}

/**
 * Bentuk baris staging untuk postingan berstatus "review" (judul atau kategori belum ditemukan).
 * Semua field yang berhasil diekstrak tetap dibawa supaya kurator tidak mengisi dari nol.
 */
export function buildReviewPosting(
  normalized: NormalizedJob,
  meta: StagingMeta,
  reasons: string[],
): StagedPosting {
  return {
    source:            "telegram",
    source_url:        meta.sourceUrl,
    source_post_id:    String(meta.messageId),
    dedupe_hash:       reviewDedupeHash("telegram", meta.sourceUrl),
    title:             normalized.jobTitle ?? null,
    company_name:      normalized.companyName ?? undefined,
    category:          normalized.category ?? null,
    employment_type:   normalized.employmentType ?? undefined,
    location_city:     normalized.locationCity ?? undefined,
    location_province: normalized.locationProvince ?? undefined,
    salary_min:        normalized.salaryMin ?? undefined,
    salary_max:        normalized.salaryMax ?? undefined,
    salary_period:     normalized.salaryPeriod ?? undefined,
    requirements:      normalized.requirements ?? undefined,
    apply_contact:     normalized.applyContact ?? undefined,
    raw_text:          normalized.normalizedText,
    posted_at:         meta.messageDate.toISOString(),
    crawled_at:        new Date().toISOString(),
    review_reasons:    reasons,
  };
}