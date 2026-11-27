/**
 * Normalizer
 * Menstandardisasi nilai hasil ekstraksi sebelum masuk validasi.
 *
 * Prinsip utama:
 * - Jangan ubah makna informasi asli.
 * - Jangan isi field yang null dengan asumsi.
 * - Hanya bersihkan format — bukan menambah data.
 */

import type { Category, EmploymentType, SalaryPeriod } from "./job-posting.ts";
import type { ExtractedJob } from "./extractor.ts";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface NormalizedJob extends ExtractedJob {
  /** Teks yang sudah dibersihkan untuk disimpan ke CSV. */
  normalizedText: string;
}

// ---------------------------------------------------------------------------
// Alias map — normalisasi variasi penulisan ke nilai standar
// ---------------------------------------------------------------------------

const CATEGORY_ALIASES: Record<string, Category> = {
  // driver
  "sopir":    "driver",
  "supir":    "driver",
  "pengemudi": "driver",
  // kurir
  "courier":  "kurir",
  "delivery": "kurir",
  // gudang
  "warehouse":  "gudang",
  "logistik":   "gudang",
  // security
  "satpam":    "security",
  "penjaga":   "security",
  // kebersihan
  "ob":        "kebersihan",
  "og":        "kebersihan",
  "janitor":   "kebersihan",
  // produksi
  "pabrik":    "produksi",
  "manufaktur": "produksi",
  // retail
  "kasir":     "retail",
  "spg":       "retail",
  "spb":       "retail",
  // fnb
  "koki":      "fnb",
  "chef":      "fnb",
  "barista":   "fnb",
  "waiter":    "fnb",
  "waitress":  "fnb",
  // konstruksi
  "tukang":    "konstruksi",
  "mandor":    "konstruksi",
  // teknisi
  "mekanik":   "teknisi",
  "mechanical": "teknisi",
};

const EMPLOYMENT_TYPE_ALIASES: Record<string, EmploymentType> = {
  "fulltime":    "full_time",
  "full time":   "full_time",
  "tetap":       "full_time",
  "permanen":    "full_time",
  "parttime":    "part_time",
  "part time":   "part_time",
  "paruh waktu": "part_time",
  "kontrak":     "contract",
  "pkwt":        "contract",
  "harian":      "daily",
  "daily":       "daily",
  "lepas":       "freelance",
  "freelance":   "freelance",
};

const PROVINCE_ALIASES: Record<string, string> = {
  "jabar":   "Jawa Barat",
  "jateng":  "Jawa Tengah",
  "jatim":   "Jawa Timur",
  "dki":     "DKI Jakarta",
  "jogja":   "DI Yogyakarta",
  "sumut":   "Sumatera Utara",
  "sumbar":  "Sumatera Barat",
  "sumsel":  "Sumatera Selatan",
  "kalbar":  "Kalimantan Barat",
  "kalteng": "Kalimantan Tengah",
  "kalsel":  "Kalimantan Selatan",
  "kaltim":  "Kalimantan Timur",
  "sulsel":  "Sulawesi Selatan",
  "sulut":   "Sulawesi Utara",
  "ntb":     "Nusa Tenggara Barat",
  "ntt":     "Nusa Tenggara Timur",
};

// ---------------------------------------------------------------------------
// Main normalizer
// ---------------------------------------------------------------------------

export function normalizeJob(
  extracted: ExtractedJob,
  rawText: string
): NormalizedJob {
  return {
    jobTitle:            normalizeTitle(extracted.jobTitle),
    companyName:         normalizeCompany(extracted.companyName),
    category:            normalizeCategory(extracted.category),
    employmentType:      normalizeEmploymentType(extracted.employmentType),
    locationCity:        normalizeCity(extracted.locationCity),
    locationProvince:    normalizeProvince(extracted.locationProvince),
    salaryMin:           extracted.salaryMin,
    salaryMax:           extracted.salaryMax,
    salaryPeriod:        extracted.salaryPeriod,
    salaryText:          extracted.salaryText?.trim() ?? null,
    requirements:        normalizeRequirements(extracted.requirements),
    applyContact:        extracted.applyContact?.trim() ?? null,
    applicationDeadline: extracted.applicationDeadline?.trim() ?? null,
    normalizedText:      normalizeRawText(rawText),
  };
}

// ---------------------------------------------------------------------------
// Per-field normalizers
// ---------------------------------------------------------------------------

function normalizeTitle(title: string | null): string | null {
  if (!title) return null;

  return title
    // Hapus karakter aneh di awal/akhir
    .replace(/^[\s\-:*•#]+/, "")
    .replace(/[\s\-:*•#]+$/, "")
    // Normalisasi spasi
    .replace(/\s+/g, " ")
    .trim()
    // Title case sederhana
    .replace(/\b\w/g, (c) => c.toUpperCase())
    // Hindari hasil terlalu panjang
    .slice(0, 100) || null;
}

function normalizeCompany(company: string | null): string | null {
  if (!company) return null;

  return company
    .replace(/^[\s\-:*•]+/, "")
    .replace(/[\s\-:*•]+$/, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 150) || null;
}

function normalizeCategory(category: Category | null): Category | null {
  if (!category) return null;

  // Sudah dalam format standar dari extractor
  // Tapi cek alias juga untuk jaga-jaga
  const alias = CATEGORY_ALIASES[category.toLowerCase()];
  return alias ?? category;
}

function normalizeEmploymentType(
  type: EmploymentType | null
): EmploymentType | null {
  if (!type) return null;

  const alias = EMPLOYMENT_TYPE_ALIASES[type.toLowerCase()];
  return (alias as EmploymentType) ?? type;
}

function normalizeCity(city: string | null): string | null {
  if (!city) return null;

  return city
    .replace(/\s+/g, " ")
    .trim()
    // Title case
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .slice(0, 100) || null;
}

function normalizeProvince(province: string | null): string | null {
  if (!province) return null;

  const lower = province.toLowerCase().trim();

  // Cek alias singkatan dulu
  const alias = PROVINCE_ALIASES[lower];
  if (alias) return alias;

  // Tidak ada alias — title case biasa
  return province
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .slice(0, 100) || null;
}

function normalizeRequirements(req: string | null): string | null {
  if (!req) return null;

  return req
    // Hapus duplikasi titik koma
    .replace(/;\s*;/g, ";")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 500) || null;
}

function normalizeRawText(text: string): string {
  return text
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}