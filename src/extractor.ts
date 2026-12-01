/**
 * Rule-Based Extractor
 * Mengekstrak informasi lowongan dari teks pesan Telegram.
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

/** Kata-kata preamble yang bukan bagian dari judul posisi. */
const TITLE_BLACKLIST = new Set([
  "lowongan", "kerja", "loker", "segera", "dicari", "dibutuhkan",
  "butuh", "rekrutmen", "open", "info", "pengumuman", "vacancy",
  "hiring", "now", "perusahaan", "!!!", "!!", "!",
]);

function isTitleBlacklisted(title: string): boolean {
  const words = title.toLowerCase().trim().split(/\s+/);
  // Blacklist jika SEMUA kata adalah kata preamble
  if (words.every((w) => TITLE_BLACKLIST.has(w.replace(/[!?.,]/g, "")))) return true;
  // Blacklist jika lebih dari 5 kata DAN mengandung kata preamble di awal
  const firstWord = words[0]?.replace(/[!?.,]/g, "") ?? "";
  if (words.length > 5 && TITLE_BLACKLIST.has(firstWord)) return true;
  return false;
}

function stripTitlePrefix(line: string): string {
  // Hapus prefix seperti "Butuh ", "Dicari ", "Loker ", "Open "
  return line.replace(/^(?:butuh|dicari|dibutuhkan|loker|open|info|cari)\s+/i, "").trim();
}

function extractJobTitle(text: string): string | null {
  const labelPatterns = [
    /(?:posisi|jabatan|lowongan|dibutuhkan|dicari|vacancy|position)\s*[:\-]?\s*([^\n,;.]{2,60})/i,
    /(?:kami\s+)?(?:membuka|membutuhkan)\s+(?:lowongan\s+)?(?:untuk\s+)?(?:posisi\s+)?([^\n,;.]{2,60})/i,
  ];

  for (const pattern of labelPatterns) {
    const match = text.match(pattern);
    if (match) {
      const candidate = cleanTitle(match[1].trim());
      if (isTitleValid(candidate) && !isTitleBlacklisted(candidate)) {
        return candidate;
      }
    }
  }

  const lines = text.split("\n").map((l) => l.trim()).filter((l) => l.length > 0);

  for (const line of lines) {
    const lineLower = line.toLowerCase();

    // Skip baris preamble
    if (isTitleBlacklisted(lineLower)) continue;

    // Deteksi baris list: "- Tukang Las" atau "• Driver"
    const listMatch = line.match(/^[\-•*]\s+(.+)/);
    if (listMatch) {
      const candidate = cleanTitle(listMatch[1].split(/[,;|(]/)[0]);
      if (isTitleValid(candidate) && !isTitleBlacklisted(candidate)) {
        return candidate;
      }
    }

    for (const [category, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
      if (category === "lainnya") continue;
      for (const kw of keywords) {
        if (lineLower.startsWith(kw) || hasKeyword(lineLower, kw)) {
          const stripped = stripTitlePrefix(line);
          const candidate = cleanTitle(stripped.split(/[,;|(]/)[0]);
          if (isTitleValid(candidate) && candidate.length <= 60 && !isTitleBlacklisted(candidate)) {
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
    // Hapus prefix simbol, emoji, angka di awal
    .replace(/^[\s\-:*•#🔴🟢✅❌📢📣\d.]+/, "")
    // Hapus prefix label "Posisi :", "Jabatan :" yang ikut terbawa
    .replace(/^(?:posisi|jabatan|lowongan|vacancy|position)\s*[:\-]\s*/i, "")
    // Hapus prefix "Loker ", "Butuh ", dll
    .replace(/^(?:loker|butuh|dicari|dibutuhkan|open|info|cari)\s+/i, "")
    // Potong di "/" atau "&" — ambil bagian pertama
    .split(/\s*[\/&]\s*/)[0]
    // Hapus suffix kata konteks umum
    .replace(/\s+(?:pabrik|segera|urgent|dibutuhkan|dicari)$/i, "")
    // Hapus suffix simbol
    .replace(/[\s\-:*•#]+$/, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\w/, (c) => c.toUpperCase());
}

// ---------------------------------------------------------------------------
// Company Name
// ---------------------------------------------------------------------------

// SESUDAH
function extractCompanyName(text: string): string | null {
  // Buat regex baru tiap panggilan — hindari state /g dari const EMAIL_REGEX
  const emailRegex = /[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}/g;
  const textNoEmail = text.replace(emailRegex, "");

  const labelMatch = textNoEmail.match(
    /(?:perusahaan|company|nama\s+perusahaan)\s*[:\-]\s*([^\n,;.]{3,60})/i
  );
  if (labelMatch) {
    const candidate = labelMatch[1].trim();
    if (candidate.length >= 3) return normalizeCompanyName(candidate);
  }

  const entityMatch = textNoEmail.match(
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
  const matched: EmploymentType[] = [];

  for (const [type, keywords] of Object.entries(EMPLOYMENT_TYPE_KEYWORDS)) {
    for (const kw of keywords) {
      if (lower.includes(kw)) {
        matched.push(type as EmploymentType);
        break;
      }
    }
  }

  // Jika lebih dari satu tipe terdeteksi, tidak bisa ditentukan
  if (matched.length !== 1) return null;
  return matched[0];
}

// ---------------------------------------------------------------------------
// Location
// ---------------------------------------------------------------------------

const CITY_ALIASES: Record<string, string> = {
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
  "bdg":        "Bandung",
  "ckrng":      "Cikarang",
  "krwng":      "Karawang",
  "smg":        "Semarang",
  "solo":       "Solo",
  "yk":         "Yogyakarta",
  "jogja":      "Yogyakarta",
  "yogya":      "Yogyakarta",
  "pwt":        "Purwokerto",
  "sby":        "Surabaya",
  "mlg":        "Malang",
  "sdj":        "Sidoarjo",
  "gsk":        "Gresik",
  "mdn":        "Medan",
  "pkb":        "Pekanbaru",
  "plg":        "Palembang",
  "pdg":        "Padang",
  "blp":        "Balikpapan",
  "smr":        "Samarinda",
  "bjm":        "Banjarmasin",
  "ptk":        "Pontianak",
  "mks":        "Makassar",
  "mnd":        "Manado",
  "dps":        "Denpasar",
  "mtm":        "Mataram",
};

const CANONICAL_CITIES: { name: string; canonical: string }[] = [
  { name: "jakarta pusat",     canonical: "Jakarta Pusat" },
  { name: "jakarta selatan",   canonical: "Jakarta Selatan" },
  { name: "jakarta utara",     canonical: "Jakarta Utara" },
  { name: "jakarta timur",     canonical: "Jakarta Timur" },
  { name: "jakarta barat",     canonical: "Jakarta Barat" },
  { name: "jakarta",           canonical: "Jakarta" },
  { name: "tangerang selatan", canonical: "Tangerang Selatan" },
  { name: "tangerang",         canonical: "Tangerang" },
  { name: "depok",             canonical: "Depok" },
  { name: "bekasi",            canonical: "Bekasi" },
  { name: "bogor",             canonical: "Bogor" },
  { name: "bandung",           canonical: "Bandung" },
  { name: "cimahi",            canonical: "Cimahi" },
  { name: "cikarang",          canonical: "Cikarang" },
  { name: "karawang",          canonical: "Karawang" },
  { name: "serang",            canonical: "Serang" },
  { name: "cilegon",           canonical: "Cilegon" },
  { name: "sukabumi",          canonical: "Sukabumi" },
  { name: "cirebon",           canonical: "Cirebon" },
  { name: "tasikmalaya",       canonical: "Tasikmalaya" },
  { name: "semarang",          canonical: "Semarang" },
  { name: "surakarta",         canonical: "Solo" },
  { name: "yogyakarta",        canonical: "Yogyakarta" },
  { name: "purwokerto",        canonical: "Purwokerto" },
  { name: "madiun",            canonical: "Madiun" },
  { name: "kediri",            canonical: "Kediri" },
  { name: "surabaya",          canonical: "Surabaya" },
  { name: "malang",            canonical: "Malang" },
  { name: "sidoarjo",          canonical: "Sidoarjo" },
  { name: "gresik",            canonical: "Gresik" },
  { name: "mojokerto",         canonical: "Mojokerto" },
  { name: "pasuruan",          canonical: "Pasuruan" },
  { name: "jember",            canonical: "Jember" },
  { name: "banyuwangi",        canonical: "Banyuwangi" },
  { name: "probolinggo",       canonical: "Probolinggo" },
  { name: "medan",             canonical: "Medan" },
  { name: "pekanbaru",         canonical: "Pekanbaru" },
  { name: "palembang",         canonical: "Palembang" },
  { name: "padang",            canonical: "Padang" },
  { name: "batam",             canonical: "Batam" },
  { name: "balikpapan",        canonical: "Balikpapan" },
  { name: "samarinda",         canonical: "Samarinda" },
  { name: "banjarmasin",       canonical: "Banjarmasin" },
  { name: "pontianak",         canonical: "Pontianak" },
  { name: "makassar",          canonical: "Makassar" },
  { name: "manado",            canonical: "Manado" },
  { name: "denpasar",          canonical: "Denpasar" },
  { name: "mataram",           canonical: "Mataram" },
];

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

function isValidLocationCandidate(raw: string): boolean {
  if (!raw || raw.length < 3 || raw.length > 50) return false;
  if (/^[\d\s\W]+$/.test(raw)) return false;
  if (raw.trim().split(/\s+/).length > 4) return false;
  return true;
}

// SESUDAH
function cleanLocationRaw(raw: string): string {
  let result = raw
    .replace(/\s*(?:dan\s+sekitar(?:nya)?|&\s*sekitar(?:nya)?|\barea\b|\braya\b)\s*$/i, "")
    .split(/\s*[&+\/]\s*|\s+dan\s+|\s+atau\s+/i)[0]
    .replace(/^(?:proyek|lokasi\s+proyek|penempatan)\s*:\s*/i, "")
    .trim();

  const words = result.split(/\s+/);
  if (words.length === 2) {
    const secondWord = words[1].toLowerCase();
    const secondIsCity = CANONICAL_CITIES.some((e) => e.name === secondWord);
    const firstWord    = words[0].toLowerCase();
    const firstIsCity  = CANONICAL_CITIES.some((e) => e.name === firstWord);
    if (firstIsCity && secondIsCity) {
      result = words[0];
    }
  }

  return result;
}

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

  // Jalur 1: label eksplisit
  const labelRegex =
    /(?:lokasi|penempatan|area|wilayah|domisili|kota)\s*[:\-]?\s*([^\n,;.]{3,60})/gi;

  let labelMatch = labelRegex.exec(text);
  while (labelMatch) {
    const raw = cleanLocationRaw(labelMatch[1].split(/[,;]/)[0]);
    if (isValidLocationCandidate(raw)) {
      return resolveCity(raw);
    }
    labelMatch = labelRegex.exec(text);
  }

  // Jalur 2: alias singkat
  for (const [alias, canonical] of Object.entries(CITY_ALIASES)) {
    if (hasKeyword(lower, alias)) return canonical;
  }

  // Jalur 3: nama kota kanonikal (spesifik → umum)
  for (const entry of CANONICAL_CITIES) {
    if (hasKeyword(lower, entry.name)) return entry.canonical;
  }

  return null;
}

function extractLocationProvince(text: string): string | null {
  const lower = text.toLowerCase();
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
    /(?:gaji|salary|upah|penghasilan|income|take\s+home|fee|honor(?:arium)?)\s*[:\-]?\s*([^\n]{3,80})/gi;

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
  const results: number[] = [];

  const numberRegex =
    /(\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{1,2})?|\d+)\s*(juta|jt|ribu|rb|k)?/gi;

  let match: RegExpExecArray | null;
  while ((match = numberRegex.exec(text)) !== null) {
    let value = parseFloat(match[1].replace(/\./g, "").replace(",", "."));
    const unit = (match[2] ?? "").toLowerCase();

    if (unit === "juta" || unit === "jt")                        value *= 1_000_000;
    else if (unit === "ribu" || unit === "rb" || unit === "k")   value *= 1_000;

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

  const lines = requirementSection[1].trim()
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
  // 1. Link apply eksplisit
  const applyLinkRegex =
    /(?:daftar|apply|lamar|kirim\s+cv|send\s+cv|form|pendaftaran)\s*(?:di|ke|via|melalui|:)?\s*(https?:\/\/[^\s<>"')\]]+)/gi;
  const applyMatch = applyLinkRegex.exec(text);
  if (applyMatch) return applyMatch[1].trim();

  // 2. WhatsApp link
  const waMatch = text.match(/https?:\/\/(?:wa\.me|api\.whatsapp\.com)\/[^\s<>"')\]]+/i);
  if (waMatch) return waMatch[0].trim();

  // 3. URL shortener (bit.ly, s.id, dll)
  const shortUrlMatch = text.match(
    /https?:\/\/(?:bit\.ly|s\.id|tinyurl\.com|rb\.gy|shorturl\.at)\/[^\s<>"')\]]+/i
  );
  // Tambah setelah cek shortUrlMatch — URL tanpa protokol (bit.ly/xxx, s.id/xxx)
  const bareShortUrlMatch = text.match(
    /(?:^|\s)(?:bit\.ly|s\.id|tinyurl\.com|rb\.gy)\/[^\s<>"')\]]+/i
  );
  if (bareShortUrlMatch) return bareShortUrlMatch[0].trim();

  // 4. Nomor telepon dengan label
  const contactLabelRegex =
    /(?:hubungi|contact|wa|whatsapp|telepon|telp|hp)\s*[:\-]?\s*((?:\+62|62|0)[\s-]?8[\d\s-]{8,13})/i;
  const labelPhone = text.match(contactLabelRegex);
  if (labelPhone) return cleanPhone(labelPhone[1]);

    // 4b. Nomor telepon format kota: 021-, 031-, 022-, dll
  const cityPhoneMatch = text.match(
    /(?:hubungi|contact|telepon|telp|hrd|call)\s*[:\-]?\s*(0\d{2,3}[\s\-]\d{4,8})/i
  );
  if (cityPhoneMatch) return cityPhoneMatch[1].trim();

  // 5. Email dengan label
  const contactAreaRegex =
    /(?:hubungi|contact|kirim|send|email|e-mail)\s*[:\-]?\s*([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/i;
  const emailMatch = text.match(contactAreaRegex);
  if (emailMatch) return emailMatch[1].trim();

  // 6. Email tanpa label (fallback)
  const emails = text.match(EMAIL_REGEX);
  if (emails && emails.length > 0) return emails[0].trim();

  // 7. Nomor telepon pertama (fallback terakhir)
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