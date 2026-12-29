/**
 * Checkpoint Manager
 * Menyimpan posisi pesan terakhir yang berhasil diproses per channel.
 * Disimpan sebagai JSON file — ringan, tidak butuh database tambahan.
 *
 * Aturan utama (dari SLS):
 * - Checkpoint TIDAK boleh maju melewati pesan yang belum selesai diproses.
 * - Update menggunakan atomic write (tulis temp file dulu, lalu rename).
 * - Setiap channel punya checkpoint sendiri.
 */

import { readFile, rename, writeFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/**
 * Data checkpoint per channel.
 * lastMessageId: message_id Telegram terakhir yang BERHASIL diproses.
 * updatedAt: waktu checkpoint terakhir diperbarui (ISO 8601).
 */
export interface ChannelCheckpoint {
  lastMessageId: number;
  updatedAt: string;
}

/**
 * Isi file checkpoint.json — key adalah username channel (tanpa @).
 *
 * Contoh:
 * {
 *   "lokerjakarta": { "lastMessageId": 1042, "updatedAt": "2026-11-27T07:00:00.000Z" },
 *   "lowongankerja": { "lastMessageId": 587,  "updatedAt": "2026-11-26T22:00:00.000Z" }
 * }
 */
export type CheckpointStore = Record<string, ChannelCheckpoint>;

// ---------------------------------------------------------------------------
// CheckpointManager
// ---------------------------------------------------------------------------

export class CheckpointManager {
  private readonly filePath: string;
  private store: CheckpointStore = {};
  private loaded = false;

  constructor(filePath: string) {
    this.filePath = resolve(filePath);
  }

  // ---------------------------------------------------------------------------
  // Load
  // ---------------------------------------------------------------------------

  /**
   * Muat checkpoint dari file.
   * Harus dipanggil sekali sebelum get/set.
   * Aman dipanggil ulang — hanya load sekali.
   */
  async load(): Promise<void> {
    if (this.loaded) return;

    try {
      const raw = await readFile(this.filePath, "utf8");
      const parsed: unknown = JSON.parse(raw);

      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        throw new Error(
          `Format checkpoint.json tidak valid. ` +
          `Harus berupa object JSON, bukan ${Array.isArray(parsed) ? "array" : typeof parsed}.`
        );
      }

      // Validasi setiap entry
      const result: CheckpointStore = {};
      for (const [username, entry] of Object.entries(parsed as Record<string, unknown>)) {
        if (
          typeof entry !== "object" ||
          entry === null ||
          typeof (entry as Record<string, unknown>).lastMessageId !== "number" ||
          typeof (entry as Record<string, unknown>).updatedAt !== "string"
        ) {
          // Entry rusak — skip dan catat, jangan crash
          console.warn(
            `[checkpoint] Entry "${username}" tidak valid, dilewati: ${JSON.stringify(entry)}`
          );
          continue;
        }

        const e = entry as Record<string, unknown>;
        result[username] = {
          lastMessageId: e.lastMessageId as number,
          updatedAt:     e.updatedAt as string,
        };
      }

      this.store  = result;
      this.loaded = true;

    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") {
        // File belum ada — normal untuk pertama kali jalan
        this.store  = {};
        this.loaded = true;
        return;
      }

      // File ada tapi rusak — ini bahaya, lempar error
      // Jangan buat checkpoint baru otomatis karena bisa skip pesan
      throw new Error(
        `Gagal membaca checkpoint: ${this.filePath}\n` +
        `Pesan error: ${(err as Error).message}\n` +
        `Periksa atau hapus file tersebut jika memang rusak.`
      );
    }
  }

  // ---------------------------------------------------------------------------
  // Get
  // ---------------------------------------------------------------------------

  /**
   * Ambil checkpoint untuk satu channel.
   * Kembalikan null jika channel belum punya checkpoint
   * (artinya: ambil dari awal / sesuai strategi initial).
   */
  get(channelUsername: string): ChannelCheckpoint | null {
    this.assertLoaded();
    return this.store[channelUsername] ?? null;
  }

  /**
   * Ambil lastMessageId untuk satu channel.
   * Kembalikan 0 jika belum ada checkpoint (mulai dari pesan pertama).
   */
  getLastMessageId(channelUsername: string): number {
    return this.get(channelUsername)?.lastMessageId ?? 0;
  }

  /**
   * Cek apakah channel sudah punya checkpoint.
   */
  has(channelUsername: string): boolean {
    this.assertLoaded();
    return channelUsername in this.store;
  }

  /**
   * Ambil semua channel yang punya checkpoint.
   */
  allChannels(): string[] {
    this.assertLoaded();
    return Object.keys(this.store);
  }

  // ---------------------------------------------------------------------------
  // Set & Save
  // ---------------------------------------------------------------------------

  /**
   * Update checkpoint untuk satu channel di memori.
   * BELUM disimpan ke file — panggil save() setelahnya.
   *
   * Aturan: hanya panggil ini setelah pesan benar-benar
   * selesai diproses dan tersimpan.
   */
  set(channelUsername: string, lastMessageId: number): void {
    this.assertLoaded();

    const existing = this.store[channelUsername];

    // Jangan mundurkan checkpoint
    if (existing && lastMessageId < existing.lastMessageId) {
      console.warn(
        `[checkpoint] Percobaan mundurkan checkpoint "${channelUsername}" ` +
        `dari ${existing.lastMessageId} ke ${lastMessageId} — diabaikan.`
      );
      return;
    }

    this.store[channelUsername] = {
      lastMessageId,
      updatedAt: new Date().toISOString(),
    };
  }

  /**
   * Perbarui timestamp checkpoint tanpa mengubah posisi pesan.
   *
   * Dipakai untuk channel yang tidak punya pesan baru (C4): `lastMessageId`
   * tetap, tapi `updatedAt` mencerminkan kapan channel terakhir dicek.
   * Tanpa ini, `updatedAt` channel sepi tertinggal di tanggal pesan terakhir
   * dan terlihat seperti crawler mati.
   */
  touch(channelUsername: string): void {
    this.assertLoaded();

    const existing = this.store[channelUsername];
    if (!existing) return;

    this.store[channelUsername] = {
      lastMessageId: existing.lastMessageId,
      updatedAt:     new Date().toISOString(),
    };
  }

  /**
   * Simpan semua checkpoint ke file menggunakan atomic write.
   * Tulis ke file sementara dulu (.tmp), lalu rename — cegah korupsi.
   */
  async save(): Promise<void> {
    this.assertLoaded();

    const content  = JSON.stringify(this.store, null, 2) + "\n";
    const tmpPath  = this.filePath + ".tmp";

    try {
      await mkdir(dirname(this.filePath), { recursive: true });
      await writeFile(tmpPath, content, "utf8");
      await rename(tmpPath, this.filePath);
    } catch (err) {
      throw new Error(
        `Gagal menyimpan checkpoint ke: ${this.filePath}\n` +
        `Pesan error: ${(err as Error).message}`
      );
    }
  }

  /**
   * Update checkpoint dan langsung simpan ke file.
   * Shortcut untuk set() + save() dalam satu langkah.
   */
  async commit(channelUsername: string, lastMessageId: number): Promise<void> {
    this.set(channelUsername, lastMessageId);
    await this.save();
  }

  // ---------------------------------------------------------------------------
  // Reset (untuk testing / recovery manual)
  // ---------------------------------------------------------------------------

  /**
   * Hapus checkpoint satu channel dari memori.
   * Panggil save() untuk persist ke file.
   */
  reset(channelUsername: string): void {
    this.assertLoaded();
    delete this.store[channelUsername];
  }

  /**
   * Hapus semua checkpoint dari memori.
   * Panggil save() untuk persist ke file.
   */
  resetAll(): void {
    this.assertLoaded();
    this.store = {};
  }

  // ---------------------------------------------------------------------------
  // Debug
  // ---------------------------------------------------------------------------

  /**
   * Tampilkan ringkasan checkpoint saat ini.
   * Berguna untuk log saat startup.
   */
  summary(): Record<string, number> {
    this.assertLoaded();
    const result: Record<string, number> = {};
    for (const [username, cp] of Object.entries(this.store)) {
      result[username] = cp.lastMessageId;
    }
    return result;
  }

  // ---------------------------------------------------------------------------
  // Internal
  // ---------------------------------------------------------------------------

  private assertLoaded(): void {
    if (!this.loaded) {
      throw new Error(
        `CheckpointManager belum di-load. Panggil await checkpoint.load() dulu.`
      );
    }
  }
}