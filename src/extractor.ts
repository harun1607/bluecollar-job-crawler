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

/**
 * Peta kategori → keyword yang mengindikasikan kategori tersebut.
 * Tambahkan keyword baru di sini jika ada posisi yang belum tertangkap.
 */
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

/**
 * Cek apakah keyword ada dalam teks dengan word-boundary.
 * Mencegah "cs" cocok di "akses", "ob" cocok di "obat", dll.
 */
function hasKeyword(text: string, keyword: string): boolean {
  // Escape karakter regex dalam keyword
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // Gunakan word boundary \b untuk kata tunggal,
  // atau spasi/awal-akhir untuk frasa multi-kata
  const pattern = keyword.includes(" ")
    ? `(?:^|\\s)${escaped}(?:\\s|$)`
    : `\\b${escaped}\\b`;
  return new RegExp(pattern, "i").test(text);
}

// ---------------------------------------------------------------------------
// Regex patterns
// ---------------------------------------------------------------------------

// Nomor telepon Indonesia: 08xxx, +628xxx, 628xxx
const PHONE_REGEX =
  /(?:\+62|62|0)[\s-]?8[\d][\d\s-]{6,11}\d/g;

// Email standar
const EMAIL_REGEX =
  /[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}/g;

// URL pendaftaran / apply
const URL_REGEX =
  /https?:\/\/[^\s<>"')\]]+/g;

// Nominal gaji: Rp4.000.000 / Rp 4 juta / 4-5 juta / IDR 4,000,000
const SALARY_PATTERN =
  /(?:rp\.?\s*|idr\s*)?(\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{1,2})?|\d+)\s*(?:juta|jt|rb|ribu)?(?:\s*[-–]\s*(?:rp\.?\s*)?(\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{1,2})?|\d+)\s*(?:juta|jt|rb|ribu)?)?/gi;

// Label lokasi umum
const LOCATION_LABEL_REGEX =
  /(?:lokasi|penempatan|area|wilayah|domisili|kota)\s*[:\-]?\s*([^\n,;.]{3,60})/gi;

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
// Normalisasi teks (tanpa hilangkan informasi penting)
// ---------------------------------------------------------------------------

function normalizeText(text: string): string {
  return text
    // Hapus karakter invisible / zero-width
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    // Normalisasi newline
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    // Kompres spasi horizontal (bukan newline)
    .replace(/[ \t]+/g, " ")
    // Kompres newline berlebih (max 2 berturutan)
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// ---------------------------------------------------------------------------
// Job Title
// ---------------------------------------------------------------------------

function extractJobTitle(text: string): string | null {
  const lower = text.toLowerCase();

  // Cari label eksplisit dulu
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

  // Fallback: cari keyword posisi yang muncul di awal baris
  const lines = text.split("\n").map((l) => l.trim()).filter((l) => l.length > 0);

  for (const line of lines) {
    const lineLower = line.toLowerCase();
    for (const [category, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
      if (category === "lainnya") continue;
      for (const kw of keywords) {
        // Hanya ambil jika keyword muncul di awal baris (lebih presisi)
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

/** Validasi apakah title hasil ekstraksi masuk akal. */
function isTitleValid(title: string | null): boolean {
  if (!title) return false;
  // Minimal 3 karakter
  if (title.length < 3) return false;
  // Bukan hanya angka atau simbol
  if (/^[\d\s\W]+$/.test(title)) return false;
  // Tidak terlalu panjang (lebih dari 8 kata kemungkinan kalimat, bukan title)
  if (title.split(/\s+/).length > 8) return false;
  return true;
}

function cleanTitle(raw: string): string {
  return raw
    // Hapus prefix simbol, emoji, angka di awal
    .replace(/^[\s\-:*•#🔴🟢✅❌📢📣\d.]+/, "")
    // Hapus suffix simbol
    .replace(/[\s\-:*•#]+$/, "")
    // Normalisasi spasi
    .replace(/\s+/g, " ")
    .trim()
    // Kapitalisasi kata pertama
    .replace(/^\w/, (c) => c.toUpperCase());
}

// ---------------------------------------------------------------------------
// Company Name
// ---------------------------------------------------------------------------

function extractCompanyName(text: string): string | null {
  // Cari label "perusahaan: ..." atau "company: ..." dulu
  const labelMatch = text.match(
    /(?:perusahaan|company|nama\s+perusahaan)\s*[:\-]\s*([^\n,;.]{3,60})/i
  );
  if (labelMatch) {
    const candidate = labelMatch[1].trim();
    if (candidate.length >= 3) return normalizeCompanyName(candidate);
  }

  // Cari PT / CV / UD diikuti nama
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
    // Title case
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .slice(0, 150);
}

// ---------------------------------------------------------------------------
// Category
// ---------------------------------------------------------------------------

function extractCategory(text: string): Category | null {
  const lower = text.toLowerCase();

  // Hitung skor per kategori — ambil yang paling banyak match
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

  // Ambil kategori dengan skor tertinggi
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
// Location
// ---------------------------------------------------------------------------

/**
 * Daftar provinsi Indonesia — untuk deteksi dari teks bebas.
 */
const PROVINCES: string[] = [
  "aceh", "sumatera utara", "sumut", "sumatera barat", "sumbar",
  "riau", "kepulauan riau", "jambi", "sumatera selatan", "sumsel",
  "bengkulu", "lampung", "bangka belitung", "babel",
  "dki jakarta", "jakarta", "jawa barat", "jabar",
  "jawa tengah", "jateng", "di yogyakarta", "yogyakarta", "jogja",
  "jawa timur", "jatim", "banten", "bali",
  "nusa tenggara barat", "ntb", "nusa tenggara timur", "ntt",
  "kalimantan barat", "kalbar", "kalimantan tengah", "kalteng",
  "kalimantan selatan", "kalsel", "kalimantan timur", "kaltim",
  "kalimantan utara", "kaltara", "sulawesi utara", "sulut",
  "sulawesi tengah", "sulteng", "sulawesi selatan", "sulsel",
  "sulawesi tenggara", "sultra", "gorontalo", "sulawesi barat", "sulbar",
  "maluku", "maluku utara", "papua", "papua barat",
];

/**
 * Kota-kota besar yang sering muncul di lowongan blue-collar.
 */
const MAJOR_CITIES: string[] = [
  "jakarta", "jakarta pusat", "jakarta selatan", "jakarta utara",
  "jakarta timur", "jakarta barat",
  "surabaya", "bandung", "medan", "semarang", "makassar",
  "palembang", "tangerang", "tangerang selatan", "depok",
  "bekasi", "bogor", "malang", "pekanbaru", "batam",
  "balikpapan", "banjarmasin", "pontianak", "manado",
  "samarinda", "padang", "denpasar", "mataram",
  "cimahi", "cikarang", "karawang", "serang", "cilegon",
  "sukabumi", "cirebon", "tasikmalaya", "purwokerto",
  "yogyakarta", "solo", "surakarta", "madiun", "kediri",
  "jember", "banyuwangi", "sidoarjo", "gresik", "mojokerto",
  "pasuruan", "probolinggo",
];

function extractLocationCity(text: string): string | null {
  const lower = text.toLowerCase();

  // Cari label lokasi dulu
  const labelMatches = [...text.matchAll(LOCATION_LABEL_REGEX)];
  if (labelMatches.length > 0) {
    const raw = labelMatches[0][1].trim();
    // Ambil bagian pertama sebelum koma
    return raw.split(/[,;]/)[0].trim();
  }

  // Fallback: cari nama kota dikenal
  for (const city of MAJOR_CITIES) {
    if (lower.includes(city)) {
      // Capitalize setiap kata
      return city.replace(/\b\w/g, (c) => c.toUpperCase());
    }
  }

  return null;
}

function extractLocationProvince(text: string): string | null {
  const lower = text.toLowerCase();

  for (const prov of PROVINCES) {
    if (lower.includes(prov)) {
      return prov.replace(/\b\w/g, (c) => c.toUpperCase());
    }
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

  // Cari konteks gaji terlebih dahulu
  const salaryContextRegex =
    /(?:gaji|salary|upah|penghasilan|income|take\s+home)\s*[:\-]?\s*([^\n]{3,80})/gi;

  const contextMatch = salaryContextRegex.exec(text);
  const salaryText   = contextMatch ? contextMatch[1].trim() : null;

  if (!salaryText) {
    return { salaryMin: null, salaryMax: null, salaryPeriod: null, salaryText: null };
  }

  // Parse angka dari salaryText
  const numbers = parseSalaryNumbers(salaryText);

  // Tentukan periode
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

  // Default: bulanan jika tidak ada keterangan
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

  // Cari pola angka + multiplier (juta/ribu)
  const numberRegex =
    /(\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{1,2})?|\d+)\s*(juta|jt|ribu|rb|k)?/gi;

  let match: RegExpExecArray | null;
  while ((match = numberRegex.exec(text)) !== null) {
    let value = parseFloat(match[1].replace(/\./g, "").replace(",", "."));
    const unit = (match[2] ?? "").toLowerCase();

    if (unit === "juta" || unit === "jt")       value *= 1_000_000;
    else if (unit === "ribu" || unit === "rb" || unit === "k") value *= 1_000;

    // Validasi range gaji yang masuk akal (100rb - 100jt)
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

  // Ambil max 500 karakter, bersihkan
  const lines = raw
    .split("\n")
    .map((l) => l.replace(/^[\s*•\-–]+/, "").trim())
    .filter((l) => l.length > 0)
    .slice(0, 10); // max 10 poin

  return lines.join("; ").slice(0, 500) || null;
}

// ---------------------------------------------------------------------------
// Apply Contact
// ---------------------------------------------------------------------------

function extractApplyContact(text: string): string | null {
  // Prioritas: URL apply/daftar > WhatsApp > email > telepon biasa

  // Cari link apply/daftar/form
  const applyLinkRegex =
    /(?:daftar|apply|lamar|kirim\s+cv|send\s+cv|form|pendaftaran)\s*(?:di|ke|via|melalui|:)?\s*(https?:\/\/[^\s<>"')\]]+)/gi;

  const applyMatch = applyLinkRegex.exec(text);
  if (applyMatch) return applyMatch[1].trim();

  // Cari WhatsApp link
  const waMatch = text.match(/https?:\/\/(?:wa\.me|api\.whatsapp\.com)\/[^\s<>"')\]]+/i);
  if (waMatch) return waMatch[0].trim();

  // Cari label "hubungi/wa/whatsapp" + nomor
  const contactLabelRegex =
    /(?:hubungi|contact|wa|whatsapp|telepon|telp|hp)\s*[:\-]?\s*((?:\+62|62|0)[\s-]?8[\d\s-]{8,13})/i;
  const labelPhone = text.match(contactLabelRegex);
  if (labelPhone) return cleanPhone(labelPhone[1]);

  // Cari email di area kontak
  const contactAreaRegex =
    /(?:hubungi|contact|kirim|send|email|e-mail)\s*[:\-]?\s*([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/i;
  const emailMatch = text.match(contactAreaRegex);
  if (emailMatch) return emailMatch[1].trim();

  // Fallback: nomor telepon pertama yang ditemukan
  const phones = text.match(PHONE_REGEX);
  if (phones && phones.length > 0) return cleanPhone(phones[0]);

  return null;
}

function cleanPhone(raw: string): string {
  // Normalisasi ke format +62xxx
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