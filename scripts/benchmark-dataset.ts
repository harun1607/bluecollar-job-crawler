/**
 * Dataset berlabel untuk benchmark Gemini Vision (TDD Phase 4).
 *
 * Sumber item   : poster asli dari data/media/ (hasil crawl nyata).
 * Sumber label  : OCR poster (confidence 91–99%) + caption Telegram,
 *                 dibaca manual. Posterior JPEG tidak dipakai sebagai
 *                 label — label dibuat dari TEKS hasil OCR, bukan dari
 *                 pix|poster, agar bisa direproduksi.
 *
 * Konvensi label:
 * - nilai string  = nilai yang benar-benar tertulis di sumber.
 * - null          = TIDAK ada di sumber (bukan "tidak diketahui").
 *                  Prediksi non-null pada label null dihitung sebagai
 *                  false positive / unsupported value.
 *
 * Field yang dinilai: 10 field inti. applicationDeadline & salaryText
 * bersifat internal/audit (ADR-12/13) — tetap dilabeli, tapi dihitung
 * terpisah karena tidak masuk CSV/DB.
 */

export type BenchmarkField =
  | "jobTitle"
  | "companyName"
  | "category"
  | "employmentType"
  | "locationCity"
  | "locationProvince"
  | "salaryMin"
  | "salaryMax"
  | "salaryPeriod"
  | "applyContact"
  | "salaryText"
  | "applicationDeadline";

/** Field inti — masuk CSV/DB, jadi target utama benchmark. */
export const CORE_FIELDS: BenchmarkField[] = [
  "jobTitle",
  "companyName",
  "category",
  "employmentType",
  "locationCity",
  "locationProvince",
  "salaryMin",
  "salaryMax",
  "salaryPeriod",
  "applyContact",
];

/** Field audit-only (ADR-12/13) — tidak masuk CSV/DB. */
export const AUDIT_ONLY_FIELDS: BenchmarkField[] = ["salaryText", "applicationDeadline"];

export interface BenchmarkItem {
  /** ID item dataset (bukan message id Telegram). */
  key:          string;
  channel:      string;
  messageId:    number;
  /** Catatan: ketidakjelasan sumber (mis. poster multi-posisi). */
  note?:        string;
  expected:     Partial<Record<BenchmarkField, string | number | null>>;
}

export const BENCHMARK_DATASET: BenchmarkItem[] = [
  {
    key: "marugame-restaurant-crew",
    channel: "ikjofficial",
    messageId: 120174,
    note: "Poster restoran; hanya kota dan kontak yang eksplisit.",
    expected: {
      jobTitle:       "Restaurant Crew",
      companyName:    "Marugame",
      category:       "fnb",
      employmentType: null,
      locationCity:   "Jakarta Pusat",
      locationProvince: null,
      salaryMin:      null,
      salaryMax:      null,
      salaryPeriod:   null,
      applyContact:   "https://bit.ly/JakpusRestaurantCrew",
    },
  },
  {
    key: "lemkra-sales",
    channel: "ikjofficial",
    messageId: 120178,
    note: "Dua kategori posisi (Sales Retail / Sales Project) — judul diambil sebagai Sales.",
    expected: {
      jobTitle:       "Sales",
      companyName:    "PT Guna Bangun Jaya",
      category:       "retail",
      employmentType: null,
      locationCity:   "Jakarta",
      locationProvince: null,
      salaryMin:      null,
      salaryMax:      null,
      salaryPeriod:   null,
      applyContact:   "recruitmentlemkra@gmail.com",
    },
  },
  {
    key: "bosil-fnb-staff",
    channel: "ikjofficial",
    messageId: 120182,
    note: "Nama perusahaan tidak tertulis (hanya URL bit.ly).",
    expected: {
      jobTitle:       "Cashier, Kitchen Staff & Service Man",
      companyName:    null,
      category:       "fnb",
      employmentType: null,
      locationCity:   "Tangerang Selatan",
      locationProvince: null,
      salaryMin:      null,
      salaryMax:      null,
      salaryPeriod:   null,
      applyContact:   "https://bit.ly/RecruitmentBosilnd",
    },
  },
  {
    key: "casa-welle-purchasing",
    channel: "ikjofficial",
    messageId: 120183,
    expected: {
      jobTitle:       "Purchasing Interior",
      companyName:    "CASA WELLE",
      category:       "lainnya",
      employmentType: null,
      locationCity:   "Gading Serpong",
      locationProvince: null,
      salaryMin:      null,
      salaryMax:      null,
      salaryPeriod:   null,
      applyContact:   "+62 851-1123-6522",
    },
  },
  {
    key: "esa-gemilang-sorter",
    channel: "lokertangsel2027",
    messageId: 13895,
    note: "Gaji harian tanpa nominal; kontrak harian.",
    expected: {
      jobTitle:       "Sorter Gudang",
      companyName:    "PT Esa Gemilang Sakti",
      category:       "gudang",
      employmentType: "daily",
      locationCity:   "Benda",
      locationProvince: null,
      salaryMin:      null,
      salaryMax:      null,
      salaryPeriod:   null,
      applyContact:   "+62 838-9783-6934",
    },
  },
  {
    key: "doceo-sales-executive",
    channel: "lokertangsel2027",
    messageId: 13897,
    note: "Kategori tidak dapat ditentukan dari poster (produk tidak disebut).",
    expected: {
      jobTitle:       "Sales Executive",
      companyName:    "Doceo",
      category:       null,
      employmentType: null,
      locationCity:   "Ciputat",
      locationProvince: null,
      salaryMin:      null,
      salaryMax:      null,
      salaryPeriod:   null,
      applyContact:   "recruitmentdoceo@gmail.com",
    },
  },
  {
    key: "suzuki-sales-force",
    channel: "lokertangsel2027",
    messageId: 13902,
    note: "Lokasi tidak disebutkan di poster.",
    expected: {
      jobTitle:       "Sales Force",
      companyName:    "Suzuki Indonesia",
      category:       "retail",
      employmentType: null,
      locationCity:   null,
      locationProvince: null,
      salaryMin:      null,
      salaryMax:      null,
      salaryPeriod:   null,
      applyContact:   "heri.markos@citraasribuana.com",
    },
  },
  {
    key: "berkat-asia-folder-gluer",
    channel: "lokertgrterbaru",
    messageId: 13934,
    expected: {
      jobTitle:       "Operator Mesin Folder Gluer",
      companyName:    "PT Berkat Asia Kemasindo",
      category:       "produksi",
      employmentType: null,
      locationCity:   "Cikupa",
      locationProvince: "Tangerang",
      salaryMin:      null,
      salaryMax:      null,
      salaryPeriod:   null,
      applyContact:   "mgr.produksi@berkatasiakemasindo.co.id",
    },
  },
  {
    key: "ylash-beauty-therapist",
    channel: "lokertangsel2027",
    messageId: 13934,
    note: "Nomor pesan sama dengan item lain, channel berbeda (id unik per channel).",
    expected: {
      jobTitle:       "Eyelash & Nail Therapist",
      companyName:    "Ylash",
      category:       "lainnya",
      employmentType: null,
      locationCity:   null,
      locationProvince: null,
      salaryMin:      null,
      salaryMax:      null,
      salaryPeriod:   null,
      applyContact:   "Ylashstudio@gmail.com",
    },
  },
  {
    key: "nusantara-sakti-multiposisi",
    channel: "Lokerjakartajobs",
    messageId: 32182,
    note: "Poster multi-posisi (Sales Marketing / Counter / KBA) — judul tidak tunggal, label null.",
    expected: {
      jobTitle:       null,
      companyName:    "Nusantara Sakti Group",
      category:       "lainnya",
      employmentType: null,
      locationCity:   "Jakarta",
      locationProvince: null,
      salaryMin:      null,
      salaryMax:      null,
      salaryPeriod:   null,
      applyContact:   null,
    },
  },
  {
    key: "uniqlo-retail-specialist",
    channel: "lokerjakarta2027",
    messageId: 3434,
    note: "Punya caption Telegram yang kaya (gaji, status kerja, pendidikan).",
    expected: {
      jobTitle:       "Retail Specialist",
      companyName:    "PT Citius Solusi Indonesia",
      category:       "retail",
      employmentType: "full_time",
      locationCity:   "Jakarta Pusat",
      locationProvince: null,
      salaryMin:      5000000,
      salaryMax:      6000000,
      salaryPeriod:   "month",
      applyContact:   "https://s.id/staff-uniqlo06",
    },
  },
  {
    key: "sambal-bakar-mang-ujang",
    channel: "lokerjakarta2027",
    messageId: 3422,
    note: "Poster jadwal walk in interview — tanpa posisi kerja, uji refusal field.",
    expected: {
      jobTitle:       null,
      companyName:    "Sambal Bakar Mang Ujang",
      category:       "fnb",
      employmentType: null,
      locationCity:   "Jakarta Pusat",
      locationProvince: null,
      salaryMin:      null,
      salaryMax:      null,
      salaryPeriod:   null,
      applyContact:   "lokersambalbakarmangujang",
    },
  },
];
