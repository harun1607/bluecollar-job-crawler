/**
 * Deteksi duplikat di dalam satu run crawl (T-7).
 *
 * Kasus nyata run 28 Des 2026: poster GEELY yang sama diposting di dua channel
 * (ikjofficial dan lokerjakarta2027) dan diproses dua kali. Penyebabnya dua:
 * - pengecekan duplikat hanya berjalan untuk posting `accepted`, sedangkan
 *   kedua posting tertahan di `review` karena category kosong;
 * - hash lama memakai `source|title|company|city`, jadi channel asal posting
 *   tidak bisa dibedakan dari isi poster.
 *
 * Modul ini menghitung IDENTITAS ISI poster (judul, perusahaan, kota,
 * kontak) — bukan asal channel. Poster yang sama dari channel berbeda
 * karena itu dikenali sebagai duplikat.
 *
 * KEAMANAN DATA: kalau identitasnya terlalu lemah (tidak ada perusahaan dan
 * tidak ada kontak), posting TIDAK dianggap duplikat. Membuang lowongan yang
 * sah lebih berbahaya daripada menyimpan satu baris kembar.
 */

export interface PostingIdentityInput {
  jobTitle:     string | null;
  companyName:  string | null;
  locationCity: string | null;
  applyContact: string | null;
}

/** Normalisasi teks untuk perbandingan isi (huruf kecil, tanpa tanda baca). */
function normalizeText(value: string | null): string {
  if (!value) return "";
  return value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Normalisasi nomor telepon ke digits Indonesia ("62..."). */
function normalizeContactDigits(value: string | null): string {
  if (!value) return "";
  const digits = value.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("62")) return digits;
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  return digits;
}

/**
 * Kunci identitas posting, atau null kalau identitasnya terlalu lemah
 * untuk dipakai menilai duplikat.
 */
export function postingIdentity(posting: PostingIdentityInput): string | null {
  const company = normalizeText(posting.companyName);
  const contact = normalizeContactDigits(posting.applyContact);

  // Sinyal kuat: tanpa ini, dua lowongan berbeda bisa dianggap kembar.
  if (!company && !contact) return null;

  return [
    normalizeText(posting.jobTitle),
    company,
    normalizeText(posting.locationCity),
    contact,
  ].join("|");
}

export interface DuplicateCheckResult {
  isDuplicate: boolean;
  /** Penanda posting yang pertama kali memakai identitas ini. */
  duplicateOf?: string;
}

/**
 * Penyimpan identitas posting yang sudah diproses dalam run ini.
 *
 * Menyimpan ke memori saja: duplikat lintas run ditangani oleh
 * src/deduplicator.ts (hanya untuk posting `accepted`, supaya posting
 * `review` tetap punya kesempatan dinilai ulang di run berikutnya).
 */
export class RunDuplicateTracker {
  private readonly seen = new Map<string, string>();

  register(identity: string | null, marker: string): DuplicateCheckResult {
    if (!identity) return { isDuplicate: false };

    const existing = this.seen.get(identity);
    if (existing !== undefined) {
      return { isDuplicate: true, duplicateOf: existing };
    }

    this.seen.set(identity, marker);
    return { isDuplicate: false };
  }

  get size(): number {
    return this.seen.size;
  }
}
