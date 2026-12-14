/**
 * Album Grouping
 *
 * TUJUAN: Telegram mengirim beberapa foto sekaligus dalam satu "album"
 *         (misal poster lowongan 2-3 halaman). Tiap foto tetap jadi pesan
 *         terpisah dengan message.id sendiri, tapi berbagi nilai groupedId
 *         yang sama. Biasanya hanya satu pesan di antaranya yang membawa
 *         teks/caption.
 *
 *         Tanpa pengelompokan ini, tiap foto dalam album diproses sebagai
 *         JobPosting sendiri-sendiri: OCR foto non-utama (tanpa teks)
 *         menghasilkan baris duplikat atau baris "review" yang sebenarnya
 *         cuma potongan dari poster yang sama.
 *
 * INPUT:  daftar RawTelegramMessage milik SATU channel, terurut messageId
 *         menaik (kontrak dari TelegramCollector.collectChannel()).
 * OUTPUT: daftar ProcessingUnit — satu unit = satu pesan tunggal, atau
 *         satu album (beberapa pesan, groupedId sama) yang akan digabung
 *         jadi satu JobPosting.
 *
 * KEPUTUSAN DESAIN:
 * - Album diasumsikan berupa pesan-pesan dengan messageId BERURUTAN dan
 *   groupedId sama persis — ini perilaku Telegram saat album dikirim
 *   (semua foto di-assign id berurutan dalam satu batch). Karena itu,
 *   pengelompokan cukup memindai run yang groupedId-nya sama pada array
 *   yang sudah terurut, tanpa perlu melihat ke channel lain atau
 *   mengurutkan ulang.
 * - Pesan dengan groupedId null/tidak ada selalu jadi unit sendiri.
 * - "primary" (pesan representatif untuk metadata seperti source_url,
 *   posted_at) adalah anggota dengan messageId TERKECIL dalam grup —
 *   pilihan ini dibuat agar deterministik, bukan karena anggota itu
 *   pasti membawa caption.
 *
 * KETERBATASAN DIKETAHUI (belum ditangani di sini):
 * - Jika CRAWLER_MAX_MESSAGES_PER_CHANNEL memotong tepat di tengah satu
 *   album (sebagian foto masuk batch ini, sisanya baru akan diambil run
 *   berikutnya), fungsi ini tidak tahu bagian itu belum lengkap — bagian
 *   yang terambil tetap diproses sebagai grup "lengkap" versi parsial.
 *   Potongan lanjutannya di run berikutnya tidak akan punya pasangan
 *   (anggota grup sebelumnya sudah lewat checkpoint) dan akan diproses
 *   sebagai unit sendiri. Ini trade-off yang sama dengan batasan
 *   maxMessagesPerChannel/fetchOrder yang sudah didokumentasikan di
 *   telegram.ts — hindari limit kecil pada channel yang sering posting
 *   album jika ingin menghindari ini.
 */

import type { Api } from "telegram";
import type { RawTelegramMessage } from "../sources/telegram.ts";

export interface ProcessingUnit {
  /** Pesan representatif untuk metadata (source_url, posted_at, dll). */
  primary: RawTelegramMessage;
  /** Semua pesan dalam unit ini, terurut messageId menaik. */
  members: RawTelegramMessage[];
  /** messageId tertinggi dalam unit — dipakai untuk memajukan checkpoint. */
  lastMessageId: number;
}

export function groupIntoUnits(messages: RawTelegramMessage[]): ProcessingUnit[] {
  const units: ProcessingUnit[] = [];
  let i = 0;

  while (i < messages.length) {
    const current = messages[i];

    if (!current.groupedId) {
      units.push({ primary: current, members: [current], lastMessageId: current.messageId });
      i++;
      continue;
    }

    const members: RawTelegramMessage[] = [current];
    let j = i + 1;
    while (j < messages.length && messages[j].groupedId === current.groupedId) {
      members.push(messages[j]);
      j++;
    }

    const primary = members.reduce((a, b) => (a.messageId < b.messageId ? a : b));
    const lastMessageId = members.reduce((max, m) => Math.max(max, m.messageId), 0);

    units.push({ primary, members, lastMessageId });
    i = j;
  }

  return units;
}

// Re-export type dari telegram.ts dipakai di atas supaya file ini tidak
// perlu import Api secara langsung — baris di bawah ini sengaja dibiarkan
// tidak dipakai (hanya untuk referensi tipe jika diperlukan pemanggil lain).
export type { Api };