/**
 * Rule-Based Extractor
 * Mengekstrak informasi lowongan dari teks pesan Telegram.
 */

import type { Category, EmploymentType, SalaryPeriod } from "./job-posting.ts";
import { findPositionList } from "./posting-signals.ts";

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
    // Posisi penjualan (T-1 run 28 Des). "sales" polos ikut dipakai karena
    // sebagian besar poster penjualan hanya menyebut "sales" ("Sales Executive",
    // "Sales Marketing"). Urutan prioritas di extractCategory yang memastikan
    // kategori blue-collar lain menang saat skornya sama.
    "sales", "sales consultant", "field sales", "sales lapangan",
    "canvasser", "canvassing",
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
  lainnya: [
    // Posisi yang jelas kerja tapi tidak cocok kategori blue-collar lain.
    // "admin" = pekerjaan administrasi/back-office, bukan penjualan.
    // "marketing" ikut dipakai: kata itu memang sering muncul di bagian
    // kualifikasi ("Digital Marketing"), tapi kategori ini adalah fallback
    // terakhir — kategori spesifik menang saat skornya sama.
    "admin", "admin staff", "admin finance",
    "marketing",
    "host live stream", "host live game", "live streaming",
  ],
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

  // Nama perusahaan dihitung lebih dulu: judul kandidat yang identik dengan
  // nama perusahaan berarti ekstraktor capturing brand, bukan posisi.
  const companyName = extractCompanyName(normalized);
  const jobTitle    = pickMultiPositionTitle(
    normalized,
    extractJobTitle(normalized, companyName)
  );

  return {
    jobTitle,
    companyName,
    category:            extractCategory(normalized),
    employmentType:      extractEmploymentType(normalized),
    locationCity:        extractLocationCity(normalized),
    locationProvince:    extractLocationProvince(normalized),
    ...extractSalary(normalized),
    requirements:        extractRequirements(normalized, jobTitle),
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

/**
 * Kata preamble/penanda pengumuman yang bukan bagian dari judul posisi.
 * Semua kata ditulis tanpa tanda baca ("we're" -> "were").
 */
const TITLE_BLACKLIST = new Set([
  "lowongan", "kerja", "loker", "segera", "dicari", "dibutuhkan", "butuh",
  "cari", "rekrutmen", "rekruitmen", "recruitment", "open", "info",
  "pengumuman", "vacancy", "hiring", "now", "perusahaan", "pekerjaan",
  "terbaru", "urgent", "urgently", "needed", "available", "immediately",
  "always", "we", "were", "are", "posisi", "jabatan", "position", "positions",
  "lokasi", "penempatan", "walkin", "interview", "wawancara",
]);

/** Kata sambung/kata tunjuk. Kalau hasil tangkapan diawali kata ini, itu potongan kalimat, bukan judul. */
const TITLE_LEADING_CONNECTORS = new Set([
  "ini", "itu", "yang", "untuk", "dengan", "di", "ke", "dan", "atau",
  "sesuai", "bagi", "adalah", "tersedia", "kami", "anda", "kamu",
  "saat", "tidak", "akan", "kandidat", "karyawan", "pelamar", "calon",
  "beberapa", "masih", "kesempatan", "for", "a", "an", "the", "in", "to",
  "our", "you", "bergabunglah", "bergabung", "bersama", "join",
]);

const LABEL_LINE_REGEX =
  /^(?:posisi|jabatan|lowongan|dibutuhkan|dicari|vacancy|position)\b\s*[:\-]?\s*([^\n,;.]{2,60})/i;

const OPENING_LINE_REGEX =
  /^(?:kami\s+)?(?:membuka|membutuhkan)\s+(?:lowongan\s+)?(?:untuk\s+)?(?:posisi\s+)?([^\n,;.]{2,60})/i;

/** "We're hiring - Judul", "Hiring: Judul", "We Are Always Hiring - Judul" */
const HIRING_LINE_REGEX =
  /^(?:we(?:['’]re|\s+are)\s+)?(?:(?:always|now)\s+)*hiring\b[\s:!\-–—]*([^\n,;]{2,60})/i;

/** "OPEN REKRUTMEN — Judul" */
const OPEN_RECRUIT_LINE_REGEX =
  /^open\s+(?:recruitment|rekrutmen|rekruitmen)\b[\s:!\-–—]*([^\n,;]{2,60})/i;

const QUALIFICATION_LINE_REGEX =
  /\b(?:lulusan|pendidikan|pengalaman|berpengalaman|minimal|min|maksimal|max|usia|umur|memahami|menguasai|mampu|bersedia|diutamakan|memiliki|ijazah|jujur|disiplin|sehat|domisili|gaji|benefit|tunjangan|bpjs|kirim|kirimkan|lamar|hubungi|skck|ktp|teliti|rajin|cekatan|ramah|komunikatif|bertanggung|siap|wajib|menjaga|menyiapkan|melakukan)\b/i;

const CONTACT_LINE_REGEX = /https?:\/\/|wa\.me|@/i;

/** Baris berawalan emoji penanda lokasi/jadwal/kontak/gaji bukan baris judul. */
const LABEL_EMOJI_LINE_REGEX = /^[^\p{L}\p{N}]*[📍📅🗓📆💰📲📩📧📞⏰🕒]/u;

/** Header bagian yang isinya syarat/benefit/tugas, bukan judul posisi. */
const NON_TITLE_SECTION_REGEX =
  /^(?:kualifikasi|persyar\w*|syarat|benefit|fasilitas|tugas|tanggung\s+jawab|jobdesc|job\s+desc|deskripsi|keuntungan|requirements?|dokumen|berkas|(?:penempatan|lokasi|alamat|wilayah|area)\s*:?\s*$)/i;

/** Header yang menandai kembali ke bagian daftar posisi. */
const TITLE_SECTION_REGEX =
  /^(?:posisi|jabatan|lowongan|dibutuhkan|dicari|membuka|membutuhkan|positions?)\b/i;

/** Normalisasi satu kata: huruf kecil, tanpa tanda baca/emoji. */
function normToken(word: string): string {
  return word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

function isTitleBlacklisted(title: string): boolean {
  const words = title.trim().split(/\s+/).map(normToken).filter((w) => w.length > 0);
  if (words.length === 0) return true;
  if (words.every((w) => TITLE_BLACKLIST.has(w))) return true;
  if (words.length > 3 && TITLE_BLACKLIST.has(words[0])) return true;
  return false;
}

function stripTitlePrefix(line: string): string {
  // Hapus prefix seperti "Butuh ", "Dicari ", "Loker ", "Open "
  return line.replace(/^(?:butuh|dicari|dibutuhkan|loker|open|info|cari)\s+/i, "").trim();
}

/**
 * Buang emoji/simbol dan penomoran ("1.", "2)") di awal teks.
 * Memakai properti Unicode (flag u), BUKAN daftar emoji di dalam [...] tanpa flag u.
 * Yang terakhir memecah pasangan surrogate dan menghasilkan karakter rusak (Bug #2).
 */
function stripLeadingMarkers(text: string): string {
  let out = text;
  for (let i = 0; i < 3; i++) {
    out = out.replace(/^[^\p{L}\p{N}]+/u, "").replace(/^\d{1,2}\s*[.)]\s*/, "");
  }
  return out;
}

/** Buang kata-kata preamble di awal ("DIBUTUHKAN SEGERA! HOST LIVE" -> "HOST LIVE"). */
function stripLeadingPreamble(raw: string): string {
  let rest = stripLeadingMarkers(raw);
  while (rest.length > 0) {
    const m = rest.match(/^(\S+)\s*/);
    if (!m) break;
    const token = normToken(m[1]);
    if (token !== "" && !TITLE_BLACKLIST.has(token)) break;
    rest = stripLeadingMarkers(rest.slice(m[0].length));
  }
  return rest;
}

function isNonTitleLine(line: string): boolean {
  // Kualifikasi diuji pada segmen sebelum koma/titik koma saja, supaya baris daftar
  // seperti "1. Operator Produksi (4), butuh yang pengalaman" tidak ikut terbuang.
  const firstSegment = line.split(/[,;]/)[0];
  return (
    QUALIFICATION_LINE_REGEX.test(firstSegment) ||
    CONTACT_LINE_REGEX.test(line) ||
    LABEL_EMOJI_LINE_REGEX.test(line)
  );
}

function matchTitleByLine(
  lines: string[],
  regex: RegExp,
  maxWords = 8,
  companyName: string | null = null
): string | null {
  for (const line of lines) {
    const match = stripLeadingMarkers(line).match(regex);
    if (!match) continue;

    const raw = match[1].trim();
    const firstWord = normToken(raw.split(/\s+/)[0] ?? "");
    if (TITLE_LEADING_CONNECTORS.has(firstWord)) continue;

    const candidate = cleanTitle(raw);
    if (candidate.split(/\s+/).length > maxWords) continue;

    // Kata penghubung yang muncul setelah pembersihan juga berarti potongan
    // kalimat, bukan judul: "Dibutuhkan segera untuk" -> "Untuk".
    const cleanedFirstWord = normToken(candidate.split(/\s+/)[0] ?? "");
    if (TITLE_LEADING_CONNECTORS.has(cleanedFirstWord)) continue;

    if (isAcceptableJobTitle(candidate, raw, companyName)) {
      return candidate;
    }
  }
  return null;
}

function extractJobTitle(text: string, companyName: string | null = null): string | null {
  const lines = text.split("\n").map((l) => l.trim()).filter((l) => l.length > 0);

  // Jalur 1 dan 2: label eksplisit per baris, anchor ke awal baris.
  const byLabel = matchTitleByLine(lines, LABEL_LINE_REGEX, 8, companyName);
  if (byLabel) return byLabel;

  const byOpening = matchTitleByLine(lines, OPENING_LINE_REGEX, 8, companyName);
  if (byOpening) return byOpening;

  // Jalur 3: scan baris.
  let inNonTitleSection = false;
  for (const line of lines) {
    const lineLower = line.toLowerCase();
    const marked = stripLeadingMarkers(line);

    if (NON_TITLE_SECTION_REGEX.test(marked)) {
      inNonTitleSection = true;
      continue;
    }
    if (TITLE_SECTION_REGEX.test(marked)) inNonTitleSection = false;
    if (inNonTitleSection) continue;

    if (isTitleBlacklisted(lineLower)) continue;
    // Filter di level atas loop: berlaku untuk jalur bullet DAN jalur kata kunci kategori.
    if (isNonTitleLine(line)) continue;

    // Baris list: "- Tukang Las" atau "• Driver"
    const listMatch = line.match(/^[\-•*]\s+(.+)/);
    if (listMatch) {
      const raw = listMatch[1].split(/[,;|(]/)[0];
      const candidate = cleanTitle(raw);
      const wordCount = candidate.split(/\s+/).length;
      if (
        wordCount <= 4 &&
        isAcceptableJobTitle(candidate, raw, companyName)
      ) {
        return candidate;
      }
    }

    // Baris pendek yang memuat kata jabatan: kandidat posisi yang sah.
    // Contoh: "🟡 Ahli Gizi", "💼 MARKETING / SALES", "🛵 Sales Motoris (...)".
    const positionCandidate = cleanTitle(
      marked.replace(POSITION_LABEL_PREFIX_REGEX, "")
    );
    if (
      positionCandidate.split(/\s+/).length <= 4 &&
      JOB_WORD_REGEX.test(positionCandidate) &&
      isAcceptableJobTitle(positionCandidate, positionCandidate, companyName)
    ) {
      return positionCandidate;
    }

    for (const [category, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
      if (category === "lainnya") continue;
      for (const kw of keywords) {
        // hasKeyword menghormati batas kata. startsWith tidak boleh dipakai:
        // "lash - nail -brow" ikut cocok dengan kata "las" (konstruksi).
        if (hasKeyword(lineLower, kw)) {
          const raw = stripTitlePrefix(marked).split(/[,;|(]/)[0];
          const candidate = cleanTitle(raw);
          const wordCount = candidate.split(/\s+/).length;
          if (
            wordCount <= 5 &&
            candidate.length <= 60 &&
            isAcceptableJobTitle(candidate, raw, companyName)
          ) {
            return candidate;
          }
        }
      }
    }
  }

  // Jalur 4 (fallback): "Hiring: Judul", "We're hiring - Judul", "Open rekrutmen - Judul".
  // Sengaja paling akhir: teks setelah tanda pisah sering berupa nama brand, bukan judul.
  const byHiring = matchTitleByLine(lines, HIRING_LINE_REGEX, 5, companyName);
  if (byHiring) return byHiring;

  return matchTitleByLine(lines, OPEN_RECRUIT_LINE_REGEX, 5, companyName);
}

/**
 * Kata jabatan: baris yang memuatnya adalah judul posisi, bukan nama usaha.
 * Dipakai juga untuk menilai apakah kandidat judul benar-benar posisi.
 */
const JOB_WORD_REGEX =
  /\b(?:staff|staf|admin|operator|manager|supervisor|officer|crew|helper|asisten|tenaga|petugas|kasir|sales|marketing|engineer|teknisi|driver|kurir|therapist|terapis|chef|cook|barista|waiter|waitress|koki|security|satpam|cleaning|service|host|designer|programmer|akuntan|apoteker|ahli|creator|content|purchasing)\b/i;

/** Label posisi di awal baris, dibuang sebelum kandidat judul dinilai. */
const POSITION_LABEL_PREFIX_REGEX =
  /^(?:posisi|jabatan|lowongan|job\s*desc|jobdesc)\s*[:\-]\s*/i;

/**
 * Kata yang menandai akhir frasa jenis usaha. Kalau kandidat judul berakhir
 * dengan kata ini dan tidak memuat kata jabatan, itu nama brand, bukan posisi
 * (contoh: "Pramusaji Cafe").
 */
const BUSINESS_TYPE_TRAILING_REGEX =
  /\b(?:cafe|café|coffee\s*shop|resto|restaurant|restoran|toko|shop|store|minimarket|supermarket|laundry|hotel|hostel|klinik|clinic|apotek|barbershop|barber|salon|spa|bank|printing|bakery|kafe)\s*$/i;

/** Normalisasi nilai untuk perbandingan isi (tanpa tanda baca, huruf kecil). */
function normalizeForCompare(value: string | null | undefined): string {
  if (!value) return "";
  return value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Kandidat judul hanya dipakai kalau benar-benar menunjukkan posisi.
 *
 * - 4 kata atau lebih tanpa kata jabatan = frasa brand, bukan posisi.
 * - Berakhiran kata jenis usaha dan tanpa kata jabatan = nama brand.
 * - Identik dengan company_name = nama perusahaan, bukan posisi.
 */
function isAcceptableJobTitle(
  candidate: string,
  rawCandidate: string,
  companyName: string | null
): boolean {
  if (!isTitleValid(candidate)) return false;
  if (isTitleBlacklisted(candidate)) return false;

  const wordCount = candidate.split(/\s+/).filter((w) => w.length > 0).length;
  const hasJobWord = JOB_WORD_REGEX.test(candidate) || JOB_WORD_REGEX.test(rawCandidate);

  if (wordCount >= 4 && !hasJobWord) return false;
  if (!hasJobWord && BUSINESS_TYPE_TRAILING_REGEX.test(candidate)) return false;

  if (companyName) {
    if (normalizeForCompare(candidate) === normalizeForCompare(companyName)) return false;
  }

  return true;
}

function isTitleValid(title: string | null): boolean {
  if (!title) return false;
  if (title.length < 3) return false;
  if (/\b20\d{2}\b/.test(title)) return false; // "Desember 2026", "Season 2027"
  if (/^(?:pt|cv|ud)\b\.?\s/i.test(title)) return false; // nama badan usaha bukan judul posisi
  if (/^[\d\s\W]+$/.test(title)) return false;
  if (title.split(/\s+/).length > 8) return false;
  return true;
}

function cleanTitle(raw: string): string {
  return stripLeadingPreamble(raw.replace(/\([^)]*\)?/g, " "))
    // Buang tipe kerja di awal: "FULL-TIME/PART-TIME BARISTA" -> "BARISTA"
    .replace(/^(?:(?:full|part)[\s-]?time\s*\/?\s*)+/i, "")
    // Potong di "/" atau "&", ambil bagian pertama
    .split(/\s*[\/&]\s*/)[0]
    // Potong di tanda pisah berspasi ("Barista - PT Maju", "Cook – Natsuka")
    .split(/\s+[–—-]\s+/)[0]
    // Hapus suffix kata konteks umum
    .replace(/\s+(?:pabrik|segera|urgent|dibutuhkan|dicari)$/i, "")
    // Hapus simbol/emoji di akhir
    .replace(/[^\p{L}\p{N}]+$/u, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\p{L}/u, (c) => c.toUpperCase());
}

/**
 * Memilih judul untuk poster yang menawarkan lebih dari satu posisi (T-3).
 *
 * Poster seperti "Server / Cashier / Cook" sebelumnya menghasilkan satu judul
 * acak yang menutupi posisi lain ("Cook"). Sekarang posisi pertama yang
 * tertulis di poster yang dipakai: deterministik dan sesuai urutan baca.
 *
 * Poster multi-posisi tetap ditandai untuk kurasi manual oleh validator
 * (src/validator.ts) — daftar posisi lengkap ikut dicatat di alasan review.
 */
function pickMultiPositionTitle(text: string, title: string | null): string | null {
  const positions = findPositionList(text);
  if (positions.length < 2) return title;
  // Terlalu banyak hasil = noise, jangan dipaksa jadi judul.
  if (positions.length > 6) return title;

  const first = cleanTitle(positions[0]);
  return isTitleValid(first) ? first : title;
}

// ---------------------------------------------------------------------------
// Company Name
// ---------------------------------------------------------------------------

/** Kata setelah "CV" yang menandakan Curriculum Vitae, bukan badan usaha. */
const CV_INSTRUCTION_FOLLOWUPS = new Set([
  "kirim", "kirimkan", "dan", "ke", "terbaikmu", "pas", "foto", "terbaru",
  "apply", "melalui", "berikut", "via", "dalam", "bentuk", "lengkap",
  "beserta", "dilampiri", "disertai", "anda", "kamu", "atau", "serta",
  "yang", "untuk", "email", "wa", "whatsapp", "lamaran", "data",
  "portofolio",
  // Frasa "CV <kata>" yang jelas bukan badan usaha.
  "terupdate", "terkini", "now", "baru", "resmi", "gratis", "datang",
  "lokasi", "wajib", "bawa", "harus", "serta", "diteruskan",
]);

/**
 * Penanda bahwa nama badan usaha sudah selesai dansisanya kalimat promo.
 * Nama perusahaan sering ditulis langsung diikuti kalimatnya, contoh:
 * "PT Citius Solusi Indonesia Membuka Kesempatan Bergabung".
 */
const COMPANY_NAME_CUT_MARKERS = [
  "tidak pernah",
  "membuka kesempatan",
  "membuka lowongan",
  "bergabung",
  "selamat bekerja",
  "terbuka untuk",
  "adalah badan usaha",
];

/** Kata pembuka yang cukup kuat sebagai penanda baris pengumuman (bukan serpihan OCR seperti "WE"). */
const STRONG_PREAMBLE_WORDS = new Set([
  "dibutuhkan", "dicari", "segera", "recruitment", "rekrutmen", "rekruitmen",
  "hiring", "lowongan", "open", "loker", "urgent", "urgently", "vacancy",
]);

/** Kata yang menandakan potongan kalimat, bukan nama usaha. */
const COMPANY_NAME_REJECT = new Set([
  "kami", "kita", "anda", "kamu", "ini", "itu", "saat", "perusahaan", "lowongan",
  "posisi", "kerja", "lokasi", "we", "you", "tim", "team", "yang", "untuk", "dan",
  "di", "ke", "dari", "kandidat", "karyawan", "pelamar", "calon",
  "looking", "for", "is", "the", "are",
]);

/** "Ayam Bondon membuka lowongan...", "Bika Ambon Sunda Rasa kini membuka...", "Nosh Nosh is opening soon" */
const COMPANY_OPENING_REGEX =
  /^([\p{L}\p{N}][\p{L}\p{N}&.'’-]*(?:\s+[\p{L}\p{N}&.'’()-]+){0,4}?)\s*,?\s+(?:(?:kini|sedang|akan|juga)\s+)*(?:membuka|membutuhkan|mencari|mengadakan|is\s+opening|is\s+hiring)\b/iu;

function hasCategoryKeyword(lower: string): boolean {
  for (const [category, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
    if (category === "lainnya") continue;
    for (const kw of keywords) {
      if (hasKeyword(lower, kw)) return true;
    }
  }
  return false;
}

function companyFromOpeningSentence(text: string): string | null {
  for (const rawLine of text.split("\n")) {
    const line = stripLeadingMarkers(rawLine.trim());
    const m = line.match(COMPANY_OPENING_REGEX);
    if (!m) continue;

    const name = m[1].replace(/[,\s]+$/, "").trim();
    if (name.length < 3) continue;
    // Nama usaha diawali huruf kapital ("Ayam Bondon"), bukan kata kecil dari tengah kalimat.
    if (name[0] !== name[0].toUpperCase()) continue;
    if (name.split(/\s+/).some((w) => COMPANY_NAME_REJECT.has(normToken(w)))) continue;
    if (isTitleBlacklisted(name)) continue;

    return normalizeCompanyName(name);
  }
  return null;
}

function companyFromStandaloneLine(text: string): string | null {
  const lines = text.split("\n").map((l) => l.trim()).filter((l) => l.length > 0);

  for (let i = 1; i < lines.length; i++) {
    const prev = stripLeadingMarkers(lines[i - 1]);
    // Baris sebelumnya HANYA berisi kata pembuka ("OPEN RECRUITMENT", "DIBUTUHKAN SEGERA!")
    const prevWords = prev.split(/\s+/).map(normToken).filter((w) => w.length > 0);
    if (prevWords.length === 0 || !prevWords.every((w) => TITLE_BLACKLIST.has(w))) continue;
    if (!prevWords.some((w) => STRONG_PREAMBLE_WORDS.has(w))) continue;

    const cur = lines[i];
    if (!/^\p{L}/u.test(cur)) continue;          // baris diawali emoji = biasanya judul/label
    if (cur !== cur.toUpperCase()) continue;       // nama usaha di pola ini ditulis KAPITAL
    if (/[:@]/.test(cur)) continue;
    const words = cur.split(/\s+/);
    if (words.length < 2 || words.length > 5) continue;
    if (JOB_WORD_REGEX.test(cur) || hasCategoryKeyword(cur.toLowerCase())) continue;
    if (isNonTitleLine(cur) || LOCATION_VENUE_REGEX.test(cur)) continue;
    if (findKnownCity(cur)) continue;              // "TANGERANG SELATAN" adalah kota, bukan usaha
    const curWords = words.map(normToken);
    if (curWords.some((w) => TITLE_BLACKLIST.has(w) || COMPANY_NAME_REJECT.has(w))) continue;

    return normalizeCompanyName(cur);
  }
  return null;
}

function extractCompanyName(text: string): string | null {
  // Buat regex baru tiap panggilan, hindari state /g dari const EMAIL_REGEX
  const emailRegex = /[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}/g;
  const textNoEmail = text.replace(emailRegex, "");

  const labelMatch = textNoEmail.match(
    /(?:perusahaan|company|nama\s+perusahaan)\s*[:\-]\s*([^\n,;.]{3,60})/i
  );
  if (labelMatch) {
    const candidate = labelMatch[1].trim();
    if (candidate.length >= 3) return normalizeCompanyName(cutCompanyName(candidate));
  }

  const entityRegex = /\b((pt|cv|ud)\.?\s+([A-Za-z][^\n,;.]{2,50}))/gi;
  for (const match of textNoEmail.matchAll(entityRegex)) {
    const prefix = match[2].toLowerCase();
    const firstWord =
      match[3].trim().split(/\s+/)[0]?.toLowerCase().replace(/[!?.,:]/g, "") ?? "";
    // "CV" + kata instruksi lamaran = Curriculum Vitae, bukan badan usaha.
    if (prefix === "cv" && CV_INSTRUCTION_FOLLOWUPS.has(firstWord)) continue;
    return normalizeCompanyName(cutCompanyName(match[1]));
  }

  // Jalur 3: kalimat "<Nama> (sedang) membuka lowongan ..." tanpa awalan PT/CV
  const fromOpening = companyFromOpeningSentence(textNoEmail);
  if (fromOpening) return fromOpening;

  // Jalur 4: nama usaha berdiri sendiri (huruf kapital) tepat setelah baris pembuka
  return companyFromStandaloneLine(textNoEmail);
}

/**
 * Potong nama badan usaha di penanda kalimat promo.
 * "PT. Citius Solusi Indonesia Membuka Kesempatan Bergabun"
 *   → "PT. Citius Solusi Indonesia"
 */
function cutCompanyName(raw: string): string {
  let cut = raw;
  for (const marker of COMPANY_NAME_CUT_MARKERS) {
    const idx = cut.toLowerCase().indexOf(marker);
    if (idx > 0) cut = cut.slice(0, idx);
  }
  return cut.trim();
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

  // Urutan = prioritas. "lainnya" paling akhir karena itu fallback:
  // kategori spesifik harus menang kalau sama-sama cocok.
  const priority: Category[] = [
    "driver", "kurir", "gudang", "security", "kebersihan",
    "produksi", "retail", "fnb", "konstruksi", "teknisi", "lainnya",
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

function resolveCity(raw: string): string {
  const lower = raw.toLowerCase().trim();
  if (CITY_ALIASES[lower]) return CITY_ALIASES[lower];
  for (const entry of CANONICAL_CITIES) {
    if (lower === entry.name) return entry.canonical;
  }
  return raw.trim().replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Baris berlabel lokasi. Anchor ke AWAL baris, jadi kata "area"/"lokasi" di tengah
 * kalimat ("...untuk area Jakarta dan sekitarnya") tidak ikut tertangkap.
 */
const LOCATION_LABEL_REGEX =
  /^(?:lokasi(?:\s+(?:kerja|penempatan|interview|proyek|outlet|tempat))?|penempatan(?:\s+kerja)?|area(?:\s+penempatan)?|wilayah(?:\s+kerja)?|domisili|kota)\b\s*[:\-]?\s*(.*)$/i;

/** "Sales Motoris (Penempatan: Jakarta Barat)" */
const LOCATION_INLINE_REGEX =
  /\(\s*(?:lokasi|penempatan|area|wilayah)\s*:\s*([^)\n]+)\)/i;

/** "Siap ditempatkan di Bintaro" */
const LOCATION_PLACED_AT_REGEX =
  /\b(?:ditempatkan|penempatan(?:\s+kerja)?)\s+di\s+([^\n,;.()]{2,40})(?:\n(\p{Lu}\p{L}{2,15})[ \t]*(?:\n|$))?/iu;

/** Bagian bagian "Kualifikasi" tidak boleh dianggap lokasi kerja (mis. "Domisili Cibubur"). */
const REQUIREMENT_HEADER_REGEX = /^(?:kualifikasi|persyar\w*|syarat|requirements?)\b/i;

/** Wilayah luas atau frasa yang bukan nama tempat. */
const LOCATION_REJECT_WORDS = new Set([
  "jabodetabek", "jabodebek", "jabotabek", "sekitarnya", "sesuai", "terdekat",
  "seluruh", "kebutuhan", "poster", "indonesia", "kantor", "domisili",
  "setiap", "semua", "cabang", "outlet", "toko", "nama", "posisi", "dilamar",
]);

/** Nama gedung/jalan/kawasan, bukan kota. */
const LOCATION_VENUE_REGEX =
  /\b(?:ruko|jl|jalan|gedung|mall|plaza|kawasan|industri|lantai|blok|gg|gang|komplek|kompleks|pasar)\b/i;

/**
 * Area populer di Jabodetabek yang sering ditulis sebagai lokasi penempatan.
 * Hanya dipakai untuk nilai yang sudah berlabel lokasi, BUKAN untuk pencarian di seluruh teks.
 */
const KNOWN_AREAS: { name: string; canonical: string }[] = [
  { name: "gading serpong", canonical: "Gading Serpong" },
  { name: "serpong", canonical: "Serpong" },
  { name: "bsd", canonical: "BSD" },
  { name: "bintaro", canonical: "Bintaro" },
  { name: "alam sutera", canonical: "Alam Sutera" },
  { name: "karawaci", canonical: "Karawaci" },
  { name: "cibubur", canonical: "Cibubur" },
  { name: "kelapa gading", canonical: "Kelapa Gading" },
  { name: "ciputat", canonical: "Ciputat" },
  { name: "pamulang", canonical: "Pamulang" },
  { name: "cipondoh", canonical: "Cipondoh" },
  { name: "sawangan", canonical: "Sawangan" },
];

/**
 * Cari nama yang dikenal di dalam teks. Kalau ada beberapa, ambil yang muncul
 * paling awal (seri: yang lebih panjang), mis. "Cikarang Bekasi" -> Cikarang,
 * "Ciputat - Tangerang Selatan" -> Tangerang Selatan.
 */
function findKnownPlace(text: string, entries: { name: string; canonical: string }[]): string | null {
  const lower = text.toLowerCase();
  let best: { idx: number; len: number; canonical: string } | null = null;

  for (const entry of entries) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${entry.name}(?![\\p{L}\\p{N}])`, "iu");
    const m = re.exec(lower);
    if (!m) continue;
    if (!best || m.index < best.idx || (m.index === best.idx && entry.name.length > best.len)) {
      best = { idx: m.index, len: entry.name.length, canonical: entry.canonical };
    }
  }

  return best ? best.canonical : null;
}

const CITY_ENTRIES: { name: string; canonical: string }[] = [
  ...Object.entries(CITY_ALIASES).map(([name, canonical]) => ({ name, canonical })),
  ...CANONICAL_CITIES,
];

function findKnownCity(text: string): string | null {
  return findKnownPlace(text, CITY_ENTRIES);
}

function findKnownArea(text: string): string | null {
  return findKnownPlace(text, KNOWN_AREAS);
}

/** Nama tempat yang tidak dikenal sebagai kota (kelurahan, area), asal masuk akal. */
function usablePlace(rawPart: string): string | null {
  const cleaned = rawPart
    .replace(/^\p{L}{2,12}:\s*/u, "")              // sub-label: "dikantor: ..."
    .replace(/^(?:di|area)\s+/i, "")
    .split(/\s*[&+\/]\s*|\s+dan\s+|\s+atau\s+/i)[0]
    .replace(/\s*(?:dan\s+sekitar(?:nya)?|\barea\b|\braya\b)\s*$/i, "")
    .trim();

  if (!isValidLocationCandidate(cleaned)) return null;
  if (/[@:.\d]/.test(cleaned)) return null; // email, URL, jam, nomor: bukan nama tempat
  if (LOCATION_VENUE_REGEX.test(cleaned)) return null;
  const words = cleaned.split(/\s+/).map(normToken);
  if (words.some((w) => LOCATION_REJECT_WORDS.has(w))) return null;
  return resolveCity(cleaned);
}

function resolveLocationValue(rawValue: string): string | null {
  const value = stripLeadingMarkers(rawValue.replace(/\s+/g, " ")).replace(/[.!:\s]+$/, "").trim();
  if (!value) return null;

  const parts = value.split(",").map((p) => p.trim()).filter((p) => p.length > 0);
  const first = parts[0] ?? "";

  const knownInFirst = findKnownCity(first);
  if (knownInFirst) return knownInFirst;

  // "Pluit, Jakarta Utara": bagian pertama kelurahan, bagian kedua kotanya.
  if (parts[1]) {
    const knownInSecond = findKnownCity(parts[1]);
    if (knownInSecond) return knownInSecond;
  }

  const area = findKnownArea(first);
  if (area) return area;

  return usablePlace(first);
}

function extractLocationCity(text: string): string | null {
  const rawLines = text.split("\n");
  let inRequirements = false;

  // Jalur 1: label di awal baris (nilai di baris yang sama atau baris berikutnya)
  for (let i = 0; i < rawLines.length; i++) {
    const line = stripLeadingMarkers(rawLines[i].trim());
    if (!line) continue;

    if (REQUIREMENT_HEADER_REGEX.test(line)) {
      inRequirements = true;
      continue;
    }

    const m = line.match(LOCATION_LABEL_REGEX);
    if (!m) continue;

    const isDomicile = /^domisili\b/i.test(line);
    if (isDomicile && inRequirements) continue;
    if (!isDomicile) inRequirements = false;

    if (m[1].trim()) {
      const resolved = resolveLocationValue(m[1]);
      if (resolved) return resolved;
      continue;
    }

    // Nilai ada di baris berikutnya ("Lokasi:\nJakarta Selatan"). Hasil OCR sering menyisipkan
    // baris lain di antaranya, jadi cari di sampai 3 baris tak kosong dan terima HANYA kota
    // atau area yang dikenal. Menerima sembarang teks di sini terbukti menghasilkan sampah.
    const following: string[] = [];
    for (let j = i + 1; j < rawLines.length && following.length < 3; j++) {
      const next = stripLeadingMarkers(rawLines[j].trim());
      if (next) following.push(next);
    }
    for (const next of following) {
      const parts = next.split(",");
      const known = findKnownCity(parts[0] ?? "") ?? findKnownCity(parts[1] ?? "");
      if (known) return known;
    }
    for (const next of following) {
      const area = findKnownArea(next.split(",")[0] ?? "");
      if (area) return area;
    }
  }

  // Jalur 1b: label dalam kurung, atau "ditempatkan di ..."
  const inline = text.match(LOCATION_INLINE_REGEX);
  if (inline) {
    const resolved = resolveLocationValue(inline[1]);
    if (resolved) return resolved;
  }
  const placedAt = text.match(LOCATION_PLACED_AT_REGEX);
  if (placedAt) {
    // OCR kadang memecah "Gading Serpong" ke dua baris; gabung hanya jika baris kedua satu kata kapital.
    const joined = placedAt[2] && !/\s/.test(placedAt[1].trim()) ? `${placedAt[1]} ${placedAt[2]}` : placedAt[1];
    const resolved = resolveLocationValue(joined);
    if (resolved) return resolved;
  }

  const lower = text.toLowerCase();

  // Jalur 2: alias singkat
  for (const [alias, canonical] of Object.entries(CITY_ALIASES)) {
    if (hasKeyword(lower, alias)) return canonical;
  }

  // Jalur 3: nama kota kanonikal — pilih yang paling awal muncul di teks,
  // bukan yang pertama di daftar. Poster yang menyebut dua kota (mis.
  // "Jakarta Timur" lalu "Jakarta Pusat") harus memakai kota pertama.
  let earliestCity: { index: number; canonical: string } | null = null;
  for (const entry of CANONICAL_CITIES) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${entry.name}(?![\\p{L}\\p{N}])`, "iu");
    const match = re.exec(lower);
    if (!match) continue;
    if (!earliestCity || match.index < earliestCity.index) {
      earliestCity = { index: match.index, canonical: entry.canonical };
    }
  }
  if (earliestCity) return earliestCity.canonical;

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

/**
 * Label atribut pada flyer dua kolom: baris label diikuti baris nilainya.
 * Nilainya digabung jadi "Label: nilai" supaya tidak diratakan.
 */
const REQUIREMENT_LABEL_LINES = new Set([
  "usia", "umur", "pendidikan", "pengalaman", "jenis kelamin", "gender",
  "domisili", "bahasa", "sertifikat", "skill", "status", "tipe kerja",
  "shift", "keterangan", "jadwal", "durasi", "gaji", "benefit", "fasilitas",
  "tugas", "tanggung jawab", "dokumen", "berkas", "foto",
]);

/**
 * Label yang isinya data penempatan/alamat, bukan syarat kerja.
 * Isi di bawah label ini dibuang; lokasi sudah punya field sendiri.
 */
const REQUIREMENT_ADDRESS_LINES = new Set([
  "penempatan", "lokasi", "alamat", "wilayah", "area",
]);

/** Baris generik dari flyer dua kolom — bukan syarat. */
const REQUIREMENT_NOISE_LINES = new Set([
  "umum", "program", "onsite", "tidak ada", "n/a", "na", "info", "catatan",
  "aplikasi", "berlaku", "terbuka untuk", "pria & wanita", "pria dan wanita",
  "magang", "internship", "apprenticeship", "berada pada provinsi",
]);

/** Nama posisi satu kata — daftar posisi, bukan syarat. */
const REQUIREMENT_POSITION_WORDS = new Set([
  "staff", "staf", "admin", "operator", "supervisor", "manager", "officer",
  "crew", "helper", "cook", "koki", "barista", "waiter", "waitress", "chef",
  "bar", "service", "kasir", "driver", "sopir", "kurir", "satpam", "security",
  "cleaning", "host", "marketing", "sales", "spg", "spb", "therapist",
  "terapis", "technician", "teknisi", "crew outlet",
]);

/** Header seksi di dalam requirements yang isinya bukan daftar syarat. */
const REQUIREMENT_SECTION_HEADER_REGEX =
  /^(?:kualifikasi|persyar\w*|syarat|requirements?|ketentuan|tugas\s+utama|tanggung\s+jawab|jobdesc|job\s+desc|deskripsi|keuntungan|daftar\s+sekarang|kirim\s+(?:cv|lamaran)|pendaftaran|cara\s+mendaftarkan|media\s+sosial|link|website|hubungi|kontak)\b/i;

/** Normalisasi baris untuk perbandingan: huruf kecil, tanpa tanda baca tepi. */
function normalizeRequirementKey(line: string): string {
  return line
    .toLowerCase()
    .replace(/^[\s(\[{"']+/, "")
    .replace(/[\s)\]}"'.,:;]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Baris berisi satu token kapital tanpa makna ("PENEMPATAN", "8", "B"). */
function isNoiseToken(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length === 0 || trimmed.length > 12) return false;
  return /^[A-Z0-9()[\]/.\-]+$/.test(trimmed);
}

/** Baris berisi tautan, bukan syarat. */
function isUrlLine(line: string): boolean {
  const trimmed = line.trim();
  if (/^https?:\/\//i.test(trimmed)) return true;
  return /^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}\/\S+$/i.test(trimmed);
}

function isRequirementNoise(line: string, jobTitle: string | null): boolean {
  const key = normalizeRequirementKey(line);
  if (key === "") return true;
  if (REQUIREMENT_NOISE_LINES.has(key)) return true;
  if (isNoiseToken(line)) return true;
  if (isUrlLine(line)) return true;
  if (key.split(" ").length === 1 && REQUIREMENT_POSITION_WORDS.has(key)) return true;
  if (jobTitle && key === normalizeRequirementKey(jobTitle)) return true;
  return false;
}

/**
 * Susun daftar syarat dari isi seksi.
 *
 * Flyer dua kolom memecah pasangan label:nilai menjadi dua baris ("Usia" /
 * "17 - 60 tahun"). Pasangan itu digabung jadi "Usia: 17 - 60 tahun".
 */
function buildRequirementEntries(
  lines: string[],
  jobTitle: string | null
): string[] {
  const entries: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line === "") continue;

    const key = normalizeRequirementKey(line);

    // Label alamat: isi di bawahnya bukan syarat, jadi dilewati.
    if (REQUIREMENT_ADDRESS_LINES.has(key)) {
      let skipped = 0;
      while (i + 1 < lines.length && skipped < 3) {
        const nextKey = normalizeRequirementKey(lines[i + 1]);
        if (
          REQUIREMENT_ADDRESS_LINES.has(nextKey) ||
          REQUIREMENT_LABEL_LINES.has(nextKey) ||
          REQUIREMENT_SECTION_HEADER_REGEX.test(lines[i + 1])
        ) break;
        i++;
        skipped++;
      }
      continue;
    }

    // Label atribut: gabung dengan baris nilai berikutnya.
    if (REQUIREMENT_LABEL_LINES.has(key) && i + 1 < lines.length) {
      const value = lines[i + 1].trim();
      const valueKey = normalizeRequirementKey(value);
      const usable =
        value !== "" &&
        !REQUIREMENT_NOISE_LINES.has(valueKey) &&
        !isNoiseToken(value) &&
        !isUrlLine(value) &&
        !REQUIREMENT_ADDRESS_LINES.has(valueKey) &&
        !REQUIREMENT_LABEL_LINES.has(valueKey) &&
        !REQUIREMENT_SECTION_HEADER_REGEX.test(value);

      if (usable) {
        entries.push(`${line.replace(/[:;]+$/, "")}: ${value}`);
        i++;
      }
      continue;
    }

    // Baris lain: dibuang kalau noise.
    if (isRequirementNoise(line, jobTitle)) continue;
    if (REQUIREMENT_SECTION_HEADER_REGEX.test(line)) continue;

    entries.push(line.replace(/[,;]+$/, "").trim());
  }

  return entries;
}

function extractRequirements(text: string, jobTitle: string | null = null): string | null {
  const requirementSection = text.match(
    /(?:kualifikasi|persyaratan|requirements?|syarat|ketentuan)\s*[:\-]?\s*([\s\S]{10,500}?)(?:\n\n|$)/i
  );

  if (!requirementSection) return null;

  const lines = requirementSection[1].trim()
    .split("\n")
    .map((l) => l.replace(/^[\s*•\-–]+/, "").trim())
    .filter((l) => l.length > 0);

  const entries = buildRequirementEntries(lines, jobTitle).slice(0, 10);

  return entries.join("; ").slice(0, 500) || null;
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

    // 3. URL shortener (bit.ly, s.id, dll) — dengan atau tanpa protokol
  const shortUrlMatch = text.match(
    /https?:\/\/(?:bit\.ly|s\.id|tinyurl\.com|rb\.gy|shorturl\.at)\/[^\s<>"')\]]+/i
  );
  if (shortUrlMatch) return shortUrlMatch[0].trim();

  const bareShortUrlMatch = text.match(
    /(?:^|\s)((?:bit\.ly|s\.id|tinyurl\.com|rb\.gy|shorturl\.at)\/[^\s<>"')\]]+)/i
  );
  if (bareShortUrlMatch) {
    // Short URL tanpa skema tidak dikenali validator sebagai kontak —
    // normalkan ke https:// (P1-3).
    return "https://" + bareShortUrlMatch[1].trim().replace(/[.,;:]+$/, "");
  }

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