/**
 * Sinyal kualitas posting — deteksi phenomena yang tidak terlihat dari
 * field hasil ekstraksi saja.
 *
 * Dua kasus nyata dari run crawler 28 Des 2026 (T-2 dan T-3):
 * - Poster brand-only: judul yang tertangkap adalah nama brand ("Dadar Beredar"),
 *   bukan nama posisi. `company_name` kosong, jadi pemeriksaan lama
 *   (judul == perusahaan) tidak menangkapnya.
 * - Poster multi-posisi: satu poster menawarkan beberapa posisi
 *   ("Server / Cashier / Cook"), judul terambil satu saja sehingga kurator
 *   tidak tahu ada posisi lain.
 *
 * Modul ini murni berbasis teks. Tidak mengubah hasil ekstraksi; dipakai
 * extractor (judul multi) dan validator (alasan review).
 */

/**
 * Kata yang menandai nama posisi. Dipakai dua kali:
 * - mengenali baris daftar posisi ("Server", "Admin Staff"),
 * - membedakan nama brand dari nama posisi.
 *
 * Batas kata dipakai supaya "administrasi" tidak dianggap "admin".
 *
 * "content" sengaja tidak ada: kata itu terlalu umum sehingga bullet syarat
 * berbahasa Inggris ("Develop creative content") ikut terhitung posisi
 * (temuan run 30 Des 2026). Job title "Content Creator" tetap kena lewat
 * kata "creator".
 */
const POSITION_TERM_REGEX =
  /\b(?:staff|staf|admin|operator|crew|helper|asisten|tenaga|petugas|kasir|cashier|server|supervisor|manager|director|sales|canvasser|canvassing|pramuniaga|spg|spb|promotor|driver|sopir|pengemudi|kurir|therapist|terapis|chef|cook|koki|barista|waiter|waitress|security|satpam|cleaning|janitor|teknisi|technician|mekanik|tukang|mandor|host|akuntan|designer|programmer|apoteker|perawat|ahli|creator)\b/i;

/**
 * Kata yang menandai baris syarat/benefit/jadwal — bukan daftar posisi.
 * Tanpa filter ini, baris kualifikasi ikut terhitung sebagai posisi.
 *
 * "pengalaman" ditulis tanpa batas kata di depan supaya "Berpengalaman"
 * (run 30 Des 2026) ikut kena.
 */
const REQUIREMENT_MARKER_REGEX =
  /\b(?:ber)?(?:pengalaman|pendidikan|minimal|minimum|maks|maksimal|max|usia|umur|domisili|gaji|gapok|bonus|benefit|tunjangan|shift|jam\s*kerja|kirim|kirimkan|lamar|hubungi|syarat|kualifikasi|persyaratan|jenis\s*kelamin|pria|wanita|seragam|fasilitas|mampu|memiliki|memahami|menguasai|mahir|terbiasa|disiplin|cekatan|ramah|komunikatif|bertanggung\s*jawab|bersedia)\b/i;

/** Normalisasi nilai untuk perbandingan isi (huruf kecil, tanpa tanda baca). */
function normalizeForCompare(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Buang emoji/marker di awal baris dan bullet list. */
function stripLineMarkers(line: string): string {
  return line
    .replace(/^[^\p{L}\p{N}]+/u, "")
    .replace(/^[\-•*]\s+/, "")
    .trim();
}

/**
 * Apakah baris ini adalah label nama posisi?
 *
 * Syarat: pendek, tanpa kalimat, memuat kata jabatan, dan bukan baris syarat.
 */
function isPositionListLine(line: string): boolean {
  const cleaned = stripLineMarkers(line);
  if (!cleaned) return false;
  if (cleaned.length > 45) return false;
  // Tanda baca menandakan kalimat atau label "Label: Nilai".
  if (/[,:;]/.test(cleaned)) return false;
  // Baris majemuk ("Brand - Posisi - Kota") bukan satu posisi.
  if (/\s[-–—]\s/.test(cleaned)) return false;
  if (cleaned.split(/\s+/).filter(Boolean).length > 4) return false;
  if (!POSITION_TERM_REGEX.test(cleaned)) return false;
  if (REQUIREMENT_MARKER_REGEX.test(cleaned)) return false;
  return true;
}

/**
 * Daftar posisi yang tervalidasi dalam poster, urut kemunculan, unik.
 * Dipakai untuk deteksi multi-posisi dan penggabungan judul.
 */
export function findPositionList(text: string): string[] {
  const seen = new Set<string>();
  const positions: string[] = [];

  for (const line of text.split("\n")) {
    if (!isPositionListLine(line)) continue;
    const cleaned = stripLineMarkers(line);
    const key = normalizeForCompare(cleaned);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    positions.push(cleaned);
  }

  return dropOverlappingPositions(positions);
}

/**
 * Buang posisi yang isinya sudah tercakup posisi lain.
 *
 * Poster yang menulis "Operator" dan "Operator Produksi" di dua baris
 * (OCR sering memotong) terhitung dua posisi, padahal cuma satu.
 */
function dropOverlappingPositions(positions: string[]): string[] {
  const keys = positions.map((p) => normalizeForCompare(p));

  return positions.filter((_, i) => {
    const key = keys[i];
    return !keys.some((other, j) => j !== i && other !== key && other.includes(key));
  });
}
/**
 * Nama brand yang muncul pada pola "Brand - Posisi" di caption.
 * Contoh nyata: "Dadar Beredar - Crew Outlet - Tangerang".
 */
export function findBrandCandidates(text: string): string[] {
  const seen = new Set<string>();
  const candidates: string[] = [];

  for (const line of text.split("\n")) {
    const match = line.match(/^([^\n]{2,60}?)\s+[-–—]\s+(.+)$/);
    if (!match) continue;

    const left  = match[1].replace(/^[^\p{L}\p{N}]+/u, "").trim();
    const right = match[2];
    if (!left || !right) continue;

    // Sisi kiri harus nama (bukan kata jabatan), sisi kanan harus memuat posisi.
    if (POSITION_TERM_REGEX.test(left)) continue;
    if (!POSITION_TERM_REGEX.test(right)) continue;
    if (REQUIREMENT_MARKER_REGEX.test(left)) continue;

    const key = normalizeForCompare(left);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    candidates.push(left);
  }

  return candidates;
}

/**
 * Apakah judul posting sebenarnya nama brand, bukan nama posisi?
 *
 * Berbeda dari pemeriksaan "judul == perusahaan", ini tetap bekerja saat
 * `company_name` kosong — itu justru kasus yang lolos di run 28 Des.
 */
export function isBrandOnlyTitle(text: string, title: string | null): boolean {
  if (!title) return false;
  if (POSITION_TERM_REGEX.test(title)) return false;

  const target = normalizeForCompare(title);
  if (!target) return false;

  return findBrandCandidates(text).some((c) => normalizeForCompare(c) === target);
}

