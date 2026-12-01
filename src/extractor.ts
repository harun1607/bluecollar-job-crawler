/**
 * Rule-Based Extractor
 * Mengekstrak informasi lowongan dari teks pesan Telegram.
 *
 * Prinsip utama (dari SLS):
 * - Jangan mengarang informasi yang tidak ada di teks.
 * - Field yang tidak ditemukan = null, bukan asumsi.
 * - Simpan raw_text apa adanya untuk keterlacakan.
 * - Semua rule berbasis keyword + regex — tanpa LLM.
 */

import type { Category, EmploymentType, SalaryPeriod } from "./job-posting.ts";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface ExtractedJob {
  jobTitle:            string | null;
  companyName:         string | null;
  category:            Category | null;
  employmentType:      EmploymentType | null;
  locationCity:        string | null;
  locationProvince:    string | null;
  salaryMin:           number | null;
  salaryMax:           number | null;
  salaryPeriod:        SalaryPeriod | null;
  salaryText:          string | null;
  requirements:        string | null;
  applyContact:        string | null;
  applicationDeadline: string | null;
}

// ---------------------------------------------------------------------------
// Keyword maps
// ---------------------------------------------------------------------------

const CATEGORY_KEYWORDS: Record<Category, string[]> = {
  driver: [
    "driver", "sopir", "pengemudi", "supir",
    "driver truk", "driver mobil", "driver operasional",
  ],
  kurir: [
    "kurir", "courier", "delivery", "antar paket",
    "ekspedisi", "jne", "jnt", "sicepat", "ninja",
  ],
  gudang: [
    "gudang", "warehouse", "picker", "packer",
    "staf gudang", "staff gudang", "helper gudang",
    "admin gudang", "logistik",
  ],
  security: [
    "security", "satpam", "penjaga", "petugas keamanan",
    "security guard",
  ],
  kebersihan: [
    "cleaning", "cs", "cleaning service", "office boy",
    "office girl", "ob", "og", "kebersihan", "janitor",
  ],
  produksi: [
    "operator produksi", "operator mesin", "qc", "quality control",
    "helper produksi", "line produksi", "pabrik", "manufaktur",
    "operator", "teknisi produksi",
  ],
  retail: [
    "spg", "spb", "kasir", "pramuniaga", "sales promotion",
    "toko", "minimarket", "indomaret", "alfamart",
    "retail", "counter",
  ],
  fnb: [
    "cook", "koki", "barista", "waiter", "waitress",
    "crew", "crew outlet", "dapur", "resto", "restoran",
    "kafe", "cafe", "fnb", "food and beverage",
    "helper dapur", "chef",
  ],
  konstruksi: [
    "tukang", "mandor", "proyek", "konstruksi", "bangunan",
    "helper proyek", "sipil", "beton", "las",
    "welder", "scaffolding",
  ],
  teknisi: [
    "teknisi", "mekanik", "teknik", "listrik", "elektrik",
    "ac", "servis", "maintenance", "mechanical",
    "electrical", "hvac",
  ],
  lainnya: [],
};

const EMPLOYMENT_TYPE_KEYWORDS: Record<EmploymentType, string[]> = {
  full_time:  ["full time", "fulltime", "tetap", "permanen", "karyawan tetap"],
  part_time:  ["part time", "parttime", "paruh waktu"],
  contract:   ["kontrak", "contract", "pkwt", "perjanjian kerja"],
  daily:      ["harian", "daily", "per hari", "lepas harian"],
  freelance:  ["freelance", "lepas", "project based", "berbasis proyek"],
};

const SALARY_PERIOD_KEYWORDS: Record<SalaryPeriod, string[]> = {
  month: ["bulan", "bulanan", "monthly", "/bln", "per bulan", "per bln"],
  day:   ["hari", "harian", "daily", "/hari", "per hari"],
  hour:  ["jam", "per jam", "hourly", "/jam"],
};

function hasKeyword(text: string, keyword: string): boolean {
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = keyword.includes(" ")
    ? `(?:^|\\s)${escaped}(?:\\s|$)`
    : `\\b${escaped}\\b`;
  return new RegExp(pattern, "i").test(text);
}

// ---------------------------------------------------------------------------
// Regex patterns
// ---------------------------------------------------------------------------

const PHONE_REGEX =
  /(?:\+62|62|0)[\s-]?8[\d][\d\s-]{6,11}\d/g;

const EMAIL_REGEX =
  /[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}/g;

const URL_REGEX =
  /https?:\/\/[^\s<>"')\]]+/g;

const SALARY_PATTERN =
  /(?:rp\.?\s*|idr\s*)?(\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{1,2})?|\d+)\s*(?:juta|jt|rb|ribu)?(?:\s*[-–]\s*(?:rp\.?\s*)?(\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{1,2})?|\d+)\s*(?:juta|jt|rb|ribu)?)?/gi;

// Label perusahaan
const COMPANY_LABEL_REGEX =
  /(?:pt\.?\s+|cv\.?\s+|ud\.?\s+|(?:perusahaan|company|nama perusahaan)\s*[:\-]?\s*)([A-Z][^\n,;.]{2,60})/gi;

// Label deadline
const DEADLINE_REGEX =
  /(?:deadline|batas\s+(?:waktu|lamar)|lamar\s+sebelum|tutup\s+(?:lowongan|pendaftaran))\s*[:\-]?\s*([^\n,;]{3,40})/gi;

// ---------------------------------------------------------------------------
// Extractor utama
// ---------------------------------------------------------------------------

export function extractJobInfo(text: string): ExtractedJob {
  const normalized = normalizeText(text);

  return {
    jobTitle:            extractJobTitle(normalized),
    companyName:         extractCompanyName(normalized),
    category:            extractCategory(normalized),
    employmentType:      extractEmploymentType(normalized),
    locationCity:        extractLocationCity(normalized),
    locationProvince:    extractLocationProvince(normalized),
    ...extractSalary(normalized),
    requirements:        extractRequirements(normalized),
    applyContact:        extractApplyContact(normalized),
    applicationDeadline: extractDeadline(normalized),
  };
}

// ---------------------------------------------------------------------------
// Normalisasi teks
// ---------------------------------------------------------------------------

function normalizeText(text: string): string {
  return text
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// ---------------------------------------------------------------------------
// Job Title
// ---------------------------------------------------------------------------

function extractJobTitle(text: string): string | null {
  const labelPatterns = [
    /(?:posisi|jabatan|lowongan|dibutuhkan|dicari|vacancy|position)\s*[:\-]?\s*([^\n,;.]{2,60})/i,
    /(?:kami\s+)?(?:membuka|membutuhkan)\s+(?:lowongan\s+)?(?:untuk\s+)?(?:posisi\s+)?([^\n,;.]{2,60})/i,
  ];

  for (const pattern of labelPatterns) {
    const match = text.match(pattern);
    if (match) {
      const candidate = cleanTitle(match[1].trim());
      if (isTitleValid(candidate)) return candidate;
    }
  }

  const lines = text.split("\n").map((l) => l.trim()).filter((l) => l.length > 0);

  for (const line of lines) {
    const lineLower = line.toLowerCase();
    for (const [category, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
      if (category === "lainnya") continue;
      for (const kw of keywords) {
        if (lineLower.startsWith(kw) || hasKeyword(lineLower, kw)) {
          const candidate = cleanTitle(line.split(/[,;|(]/)[0]);
          if (isTitleValid(candidate) && candidate.length <= 60) {
            return candidate;
          }
        }
      }
    }
  }

  return null;
}

function isTitleValid(title: string | null): boolean {
  if (!title) return false;
  if (title.length < 3) return false;
  if (/^[\d\s\W]+$/.test(title)) return false;
  if (title.split(/\s+/).length > 8) return false;
  return true;
}

function cleanTitle(raw: string): string {
  return raw
    .replace(/^[\s\-:*•#🔴🟢✅❌📢📣\d.]+/, "")
    .replace(/[\s\-:*•#]+$/, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\w/, (c) => c.toUpperCase());
}

// ---------------------------------------------------------------------------
// Company Name
// ---------------------------------------------------------------------------

function extractCompanyName(text: string): string | null {
  const labelMatch = text.match(
    /(?:perusahaan|company|nama\s+perusahaan)\s*[:\-]\s*([^\n,;.]{3,60})/i
  );
  if (labelMatch) {
    const candidate = labelMatch[1].trim();
    if (candidate.length >= 3) return normalizeCompanyName(candidate);
  }

  const entityMatch = text.match(
    /\b((?:pt|cv|ud)\.?\s+[A-Za-z][^\n,;.]{2,50})/i
  );
  if (entityMatch) {
    return normalizeCompanyName(entityMatch[1]);
  }

  return null;
}

function normalizeCompanyName(raw: string): string {
  return raw
    .replace(/^[\s\-:*•]+/, "")
    .replace(/[\s\-:*•]+$/, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .slice(0, 150);
}

// ---------------------------------------------------------------------------
// Category
// ---------------------------------------------------------------------------

function extractCategory(text: string): Category | null {
  const lower = text.toLowerCase();
  const scores: Partial<Record<Category, number>> = {};

  const priority: Category[] = [
    "driver", "kurir", "gudang", "security", "kebersihan",
    "produksi", "retail", "fnb", "konstruksi", "teknisi",
  ];

  for (const cat of priority) {
    let score = 0;
    for (const kw of CATEGORY_KEYWORDS[cat]) {
      if (hasKeyword(lower, kw)) score++;
    }
    if (score > 0) scores[cat] = score;
  }

  if (Object.keys(scores).length === 0) return null;

  const best = (Object.entries(scores) as [Category, number][])
    .sort((a, b) => b[1] - a[1])[0];

  return best[0];
}

// ---------------------------------------------------------------------------
// Employment Type
// ---------------------------------------------------------------------------

function extractEmploymentType(text: string): EmploymentType | null {
  const lower = text.toLowerCase();

  for (const [type, keywords] of Object.entries(EMPLOYMENT_TYPE_KEYWORDS)) {
    for (const kw of keywords) {
      if (lower.includes(kw)) return type as EmploymentType;
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// Location (P3)
// ---------------------------------------------------------------------------

/**
 * Alias singkat yang sering muncul di pesan Telegram.
 * Key = teks di pesan (lowercase), Value = nama kanonik.
 */
const CITY_ALIASES: Record<string, string> = {
  // Jakarta & sekitarnya
  "jkt":        "Jakarta",
  "jaksel":     "Jakarta Selatan",
  "jakpus":     "Jakarta Pusat",
  "jakut":      "Jakarta Utara",
  "jaktim":     "Jakarta Timur",
  "jakbar":     "Jakarta Barat",
  "tangsel":    "Tangerang Selatan",
  "tgsel":      "Tangerang Selatan",
  "tng":        "Tangerang",
  "bks":        "Bekasi",
  "bgr":        "Bogor",
  // Jawa Barat
  "bdg":        "Bandung",
  "ckrng":      "Cikarang",
  "krwng":      "Karawang",
  // Jawa Tengah & DIY
  "smg":        "Semarang",
  "solo":       "Solo",
  "yk":         "Yogyakarta",
  "jogja":      "Yogyakarta",
  "yogya":      "Yogyakarta",
  "pwt":        "Purwokerto",
  // Jawa Timur
  "sby":        "Surabaya",
  "mlg":        "Malang",
  "sdj":        "Sidoarjo",
  "gsk":        "Gresik",
  // Sumatera
  "mdn":        "Medan",
  "pkb":        "Pekanbaru",
  "plg":        "Palembang",
  "pdg":        "Padang",
  // Kalimantan
  "blp":        "Balikpapan",
  "smr":        "Samarinda",
  "bjm":        "Banjarmasin",
  "ptk":        "Pontianak",
  // Sulawesi
  "mks":        "Makassar",
  "mnd":        "Manado",
  // Bali & NTB
  "dps":        "Denpasar",
  "mtm":        "Mataram",
};

/**
 * Daftar kota kanonikal — SPESIFIK ke UMUM.
 * "jakarta selatan" harus dicek sebelum "jakarta".
 */
const CANONICAL_CITIES: { name: string; canonical: string }[] = [
  // Jakarta — sub-kota dulu
  { name: "jakarta pusat",     canonical: "Jakarta Pusat" },
  { name: "jakarta selatan",   canonical: "Jakarta Selatan" },
  { name: "jakarta utara",     canonical: "Jakarta Utara" },
  { name: "jakarta timur",     canonical: "Jakarta Timur" },
  { name: "jakarta barat",     canonical: "Jakarta Barat" },
  { name: "jakarta",           canonical: "Jakarta" },
  // Tangerang
  { name: "tangerang selatan", canonical: "Tangerang Selatan" },
  { name: "tangerang",         canonical: "Tangerang" },
  // Jabodetabek lainnya
  { name: "depok",             canonical: "Depok" },
  { name: "bekasi",            canonical: "Bekasi" },
  { name: "bogor",             canonical: "Bogor" },
  // Jawa Barat
  { name: "bandung",           canonical: "Bandung" },
  { name: "cimahi",            canonical: "Cimahi" },
  { name: "cikarang",          canonical: "Cikarang" },
  { name: "karawang",          canonical: "Karawang" },
  { name: "serang",            canonical: "Serang" },
  { name: "cilegon",           canonical: "Cilegon" },
  { name: "sukabumi",          canonical: "Sukabumi" },
  { name: "cirebon",           canonical: "Cirebon" },
  { name: "tasikmalaya",       canonical: "Tasikmalaya" },
  // Jawa Tengah & DIY
  { name: "semarang",          canonical: "Semarang" },
  { name: "surakarta",         canonical: "Solo" },
  { name: "yogyakarta",        canonical: "Yogyakarta" },
  { name: "purwokerto",        canonical: "Purwokerto" },
  { name: "madiun",            canonical: "Madiun" },
  { name: "kediri",            canonical: "Kediri" },
  // Jawa Timur
  { name: "surabaya",          canonical: "Surabaya" },
  { name: "malang",            canonical: "Malang" },
  { name: "sidoarjo",          canonical: "Sidoarjo" },
  { name: "gresik",            canonical: "Gresik" },
  { name: "mojokerto",         canonical: "Mojokerto" },
  { name: "pasuruan",          canonical: "Pasuruan" },
  { name: "jember",            canonical: "Jember" },
  { name: "banyuwangi",        canonical: "Banyuwangi" },
  { name: "probolinggo",       canonical: "Probolinggo" },
  // Sumatera
  { name: "medan",             canonical: "Medan" },
  { name: "pekanbaru",         canonical: "Pekanbaru" },
  { name: "palembang",         canonical: "Palembang" },
  { name: "padang",            canonical: "Padang" },
  { name: "batam",             canonical: "Batam" },
  // Kalimantan
  { name: "balikpapan",        canonical: "Balikpapan" },
  { name: "samarinda",         canonical: "Samarinda" },
  { name: "banjarmasin",       canonical: "Banjarmasin" },
  { name: "pontianak",         canonical: "Pontianak" },
  // Sulawesi
  { name: "makassar",          canonical: "Makassar" },
  { name: "manado",            canonical: "Manado" },
  // Bali & NTB
  { name: "denpasar",          canonical: "Denpasar" },
  { name: "mataram",           canonical: "Mataram" },
];

/**
 * Daftar provinsi — frasa panjang sebelum alias pendek
 * agar "papua barat" tidak terpotong menjadi "papua".
 */
const PROVINCE_ENTRIES: { name: string; canonical: string }[] = [
  { name: "aceh",                canonical: "Aceh" },
  { name: "sumatera utara",      canonical: "Sumatera Utara" },
  { name: "sumut",               canonical: "Sumatera Utara" },
  { name: "sumatera barat",      canonical: "Sumatera Barat" },
  { name: "sumbar",              canonical: "Sumatera Barat" },
  { name: "riau",                canonical: "Riau" },
  { name: "kepulauan riau",      canonical: "Kepulauan Riau" },
  { name: "jambi",               canonical: "Jambi" },
  { name: "sumatera selatan",    canonical: "Sumatera Selatan" },
  { name: "sumsel",              canonical: "Sumatera Selatan" },
  { name: "bengkulu",            canonical: "Bengkulu" },
  { name: "lampung",             canonical: "Lampung" },
  { name: "bangka belitung",     canonical: "Bangka Belitung" },
  { name: "babel",               canonical: "Bangka Belitung" },
  { name: "dki jakarta",         canonical: "DKI Jakarta" },
  { name: "jawa barat",          canonical: "Jawa Barat" },
  { name: "jabar",               canonical: "Jawa Barat" },
  { name: "jawa tengah",         canonical: "Jawa Tengah" },
  { name: "jateng",              canonical: "Jawa Tengah" },
  { name: "di yogyakarta",       canonical: "DI Yogyakarta" },
  { name: "yogyakarta",          canonical: "DI Yogyakarta" },
  { name: "jogja",               canonical: "DI Yogyakarta" },
  { name: "jawa timur",          canonical: "Jawa Timur" },
  { name: "jatim",               canonical: "Jawa Timur" },
  { name: "banten",              canonical: "Banten" },
  { name: "bali",                canonical: "Bali" },
  { name: "nusa tenggara barat", canonical: "Nusa Tenggara Barat" },
  { name: "ntb",                 canonical: "Nusa Tenggara Barat" },
  { name: "nusa tenggara timur", canonical: "Nusa Tenggara Timur" },
  { name: "ntt",                 canonical: "Nusa Tenggara Timur" },
  { name: "kalimantan barat",    canonical: "Kalimantan Barat" },
  { name: "kalbar",              canonical: "Kalimantan Barat" },
  { name: "kalimantan tengah",   canonical: "Kalimantan Tengah" },
  { name: "kalteng",             canonical: "Kalimantan Tengah" },
  { name: "kalimantan selatan",  canonical: "Kalimantan Selatan" },
  { name: "kalsel",              canonical: "Kalimantan Selatan" },
  { name: "kalimantan timur",    canonical: "Kalimantan Timur" },
  { name: "kaltim",              canonical: "Kalimantan Timur" },
  { name: "kalimantan utara",    canonical: "Kalimantan Utara" },
  { name: "kaltara",             canonical: "Kalimantan Utara" },
  { name: "sulawesi utara",      canonical: "Sulawesi Utara" },
  { name: "sulut",               canonical: "Sulawesi Utara" },
  { name: "sulawesi tengah",     canonical: "Sulawesi Tengah" },
  { name: "sulteng",             canonical: "Sulawesi Tengah" },
  { name: "sulawesi selatan",    canonical: "Sulawesi Selatan" },
  { name: "sulsel",              canonical: "Sulawesi Selatan" },
  { name: "sulawesi tenggara",   canonical: "Sulawesi Tenggara" },
  { name: "sultra",              canonical: "Sulawesi Tenggara" },
  { name: "gorontalo",           canonical: "Gorontalo" },
  { name: "sulawesi barat",      canonical: "Sulawesi Barat" },
  { name: "sulbar",              canonical: "Sulawesi Barat" },
  { name: "maluku utara",        canonical: "Maluku Utara" },
  { name: "maluku",              canonical: "Maluku" },
  { name: "papua barat",         canonical: "Papua Barat" },
  { name: "papua",               canonical: "Papua" },
];

/**
 * Tolak kandidat lokasi dari label jika terlalu panjang
 * atau kemungkinan bukan nama kota (kalimat, angka, dll).
 */
function isValidLocationCandidate(raw: string): boolean {
  if (!raw || raw.length < 3 || raw.length > 50) return false;
  if (/^[\d\s\W]+$/.test(raw)) return false;
  if (raw.trim().split(/\s+/).length > 4) return false;
  return true;
}

/**
 * Normalisasi teks mentah hasil label ke nama kanonik.
 * Jika tidak dikenal, kembalikan title case dari teks asli.
 */
function resolveCity(raw: string): string {
  const lower = raw.toLowerCase().trim();

  if (CITY_ALIASES[lower]) return CITY_ALIASES[lower];

  for (const entry of CANONICAL_CITIES) {
    if (lower === entry.name) return entry.canonical;
  }

  return raw.trim().replace(/\b\w/g, (c) => c.toUpperCase());
}

function extractLocationCity(text: string): string | null {
  const lower = text.toLowerCase();

  // ── Jalur 1: label eksplisit ─────────────────────────────────────────────
  // Regex dibuat di dalam fungsi (bukan const) agar tidak ada state /g antar panggilan
  const labelRegex =
    /(?:lokasi|penempatan|area|wilayah|domisili|kota)\s*[:\-]?\s*([^\n,;.]{3,60})/gi;

  let labelMatch = labelRegex.exec(text);
  while (labelMatch) {
    const raw = labelMatch[1].split(/[,;]/)[0].trim();
    if (isValidLocationCandidate(raw)) {
      return resolveCity(raw);
    }
    labelMatch = labelRegex.exec(text);
  }

  // ── Jalur 2: alias singkat di teks bebas ─────────────────────────────────
  for (const [alias, canonical] of Object.entries(CITY_ALIASES)) {
    if (hasKeyword(lower, alias)) return canonical;
  }

  // ── Jalur 3: nama kota kanonikal (spesifik → umum) ───────────────────────
  for (const entry of CANONICAL_CITIES) {
    if (hasKeyword(lower, entry.name)) return entry.canonical;
  }

  return null;
}

function extractLocationProvince(text: string): string | null {
  const lower = text.toLowerCase();

  // PROVINCE_ENTRIES sudah diurutkan: frasa panjang sebelum alias pendek
  for (const entry of PROVINCE_ENTRIES) {
    if (hasKeyword(lower, entry.name)) return entry.canonical;
  }

  return null;
}

// ---------------------------------------------------------------------------
// Salary
// ---------------------------------------------------------------------------

interface SalaryResult {
  salaryMin:    number | null;
  salaryMax:    number | null;
  salaryPeriod: SalaryPeriod | null;
  salaryText:   string | null;
}

function extractSalary(text: string): SalaryResult {
  const lower = text.toLowerCase();

  const salaryContextRegex =
    /(?:gaji|salary|upah|penghasilan|income|take\s+home)\s*[:\-]?\s*([^\n]{3,80})/gi;

  const contextMatch = salaryContextRegex.exec(text);
  const salaryText   = contextMatch ? contextMatch[1].trim() : null;

  if (!salaryText) {
    return { salaryMin: null, salaryMax: null, salaryPeriod: null, salaryText: null };
  }

  const numbers = parseSalaryNumbers(salaryText);

  let salaryPeriod: SalaryPeriod | null = null;
  for (const [period, keywords] of Object.entries(SALARY_PERIOD_KEYWORDS)) {
    for (const kw of keywords) {
      if (lower.includes(kw)) {
        salaryPeriod = period as SalaryPeriod;
        break;
      }
    }
    if (salaryPeriod) break;
  }

  if (!salaryPeriod && numbers.length > 0) salaryPeriod = "month";

  return {
    salaryMin:    numbers[0] ?? null,
    salaryMax:    numbers[1] ?? numbers[0] ?? null,
    salaryPeriod: salaryPeriod,
    salaryText:   salaryText,
  };
}

function parseSalaryNumbers(text: string): number[] {
  const lower = text.toLowerCase();
  const results: number[] = [];

  const numberRegex =
    /(\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{1,2})?|\d+)\s*(juta|jt|ribu|rb|k)?/gi;

  let match: RegExpExecArray | null;
  while ((match = numberRegex.exec(text)) !== null) {
    let value = parseFloat(match[1].replace(/\./g, "").replace(",", "."));
    const unit = (match[2] ?? "").toLowerCase();

    if (unit === "juta" || unit === "jt")       value *= 1_000_000;
    else if (unit === "ribu" || unit === "rb" || unit === "k") value *= 1_000;

    if (value >= 100_000 && value <= 100_000_000) {
      results.push(Math.round(value));
    }

    if (results.length >= 2) break;
  }

  return results;
}

// ---------------------------------------------------------------------------
// Requirements
// ---------------------------------------------------------------------------

function extractRequirements(text: string): string | null {
  const requirementSection = text.match(
    /(?:kualifikasi|persyaratan|requirements?|syarat|ketentuan)\s*[:\-]?\s*([\s\S]{10,500}?)(?:\n\n|$)/i
  );

  if (!requirementSection) return null;

  const raw = requirementSection[1].trim();

  const lines = raw
    .split("\n")
    .map((l) => l.replace(/^[\s*•\-–]+/, "").trim())
    .filter((l) => l.length > 0)
    .slice(0, 10);

  return lines.join("; ").slice(0, 500) || null;
}

// ---------------------------------------------------------------------------
// Apply Contact
// ---------------------------------------------------------------------------

function extractApplyContact(text: string): string | null {
  const applyLinkRegex =
    /(?:daftar|apply|lamar|kirim\s+cv|send\s+cv|form|pendaftaran)\s*(?:di|ke|via|melalui|:)?\s*(https?:\/\/[^\s<>"')\]]+)/gi;

  const applyMatch = applyLinkRegex.exec(text);
  if (applyMatch) return applyMatch[1].trim();

  const waMatch = text.match(/https?:\/\/(?:wa\.me|api\.whatsapp\.com)\/[^\s<>"')\]]+/i);
  if (waMatch) return waMatch[0].trim();

  const contactLabelRegex =
    /(?:hubungi|contact|wa|whatsapp|telepon|telp|hp)\s*[:\-]?\s*((?:\+62|62|0)[\s-]?8[\d\s-]{8,13})/i;
  const labelPhone = text.match(contactLabelRegex);
  if (labelPhone) return cleanPhone(labelPhone[1]);

  const contactAreaRegex =
    /(?:hubungi|contact|kirim|send|email|e-mail)\s*[:\-]?\s*([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/i;
  const emailMatch = text.match(contactAreaRegex);
  if (emailMatch) return emailMatch[1].trim();

  const phones = text.match(PHONE_REGEX);
  if (phones && phones.length > 0) return cleanPhone(phones[0]);

  return null;
}

function cleanPhone(raw: string): string {
  const digits = raw.replace(/[\s-]/g, "");
  if (digits.startsWith("0")) return "+62" + digits.slice(1);
  if (digits.startsWith("62")) return "+" + digits;
  return digits;
}

// ---------------------------------------------------------------------------
// Deadline
// ---------------------------------------------------------------------------

function extractDeadline(text: string): string | null {
  const matches = [...text.matchAll(DEADLINE_REGEX)];
  if (matches.length === 0) return null;
  return matches[0][1].trim().slice(0, 80) || null;
}