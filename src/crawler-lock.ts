/**
 * Lock proses crawler — cegah dua crawl berjalan bersamaan.
 *
 * Dipisah dari orchestrator (`src/index.ts`) supaya perilakunya bisa diuji
 * otomatis tanpa menjalankan crawl sungguhan.
 *
 * Aturan: file lock dibuat dengan flag "wx" — gagal bila file sudah ada.
 * Isi file adalah PID proses pemilik lock supaya bisa ditelusuri manual.
 */

import { open, readFile, unlink } from "node:fs/promises";
import { resolve } from "node:path";

/** Lokasi default file lock. */
export const DEFAULT_LOCK_FILE = resolve("data/.crawler.lock");

/**
 * Ambil lock proses.
 *
 * Return true bila lock berhasil diambil, false bila ada proses lain yang
 * sedang memegang lock.
 */
export async function acquireLock(
  lockFile: string = DEFAULT_LOCK_FILE
): Promise<boolean> {
  try {
    // "wx" = buat file baru, gagal jika sudah ada
    const fh = await open(lockFile, "wx");
    await fh.writeFile(String(process.pid), "utf8");
    await fh.close();
    return true;
  } catch {
    return false;
  }
}

/**
 * Lepas lock proses.
 *
 * Tidak error bila file sudah tidak ada — pemanggilan berulang aman.
 */
export async function releaseLock(
  lockFile: string = DEFAULT_LOCK_FILE
): Promise<void> {
  try {
    await unlink(lockFile);
  } catch {
    // Tidak apa-apa jika file sudah tidak ada
  }
}

/**
 * Baca PID pemilik lock.
 *
 * Return null bila file tidak ada atau isinya bukan angka.
 */
export async function readLockPid(
  lockFile: string = DEFAULT_LOCK_FILE
): Promise<number | null> {
  try {
    const raw = (await readFile(lockFile, "utf8")).trim();
    const pid = parseInt(raw, 10);
    return Number.isNaN(pid) ? null : pid;
  } catch {
    return null;
  }
}
