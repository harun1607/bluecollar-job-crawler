/**
 * Deduplicator — Persistent cross-run deduplication.
 *
 * Menyimpan dedupe_hash yang sudah pernah accepted ke file JSON di disk.
 * Tiap run baru, hash lama dimuat dan dipakai untuk filter sebelum tulis CSV.
 *
 * Format file:
 * { "hashes": ["abc123...", "def456...", ...] }
 *
 * Desain:
 * - Load saat startup, flush saat shutdown (atau per channel).
 * - Set in-memory untuk lookup O(1).
 * - File append-safe: selalu merge, tidak overwrite.
 */

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";

interface DedupeStore {
  hashes: string[];
}

export class Deduplicator {
  private seen = new Set<string>();
  private dirty = false;

  constructor(private readonly filePath: string) {}

  async load(): Promise<void> {
    try {
      const raw = await readFile(this.filePath, "utf8");
      const store = JSON.parse(raw) as DedupeStore;
      if (Array.isArray(store.hashes)) {
        for (const h of store.hashes) this.seen.add(h);
      }
    } catch (err) {
      // File belum ada = fresh start, tidak masalah
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    }
  }

  /**
   * Cek apakah hash sudah pernah accepted sebelumnya.
   */
  has(hash: string): boolean {
    return this.seen.has(hash);
  }

  /**
   * Tandai hash sebagai sudah diproses.
   * Belum ditulis ke disk sampai flush() dipanggil.
   */
  add(hash: string): void {
    if (!this.seen.has(hash)) {
      this.seen.add(hash);
      this.dirty = true;
    }
  }

  /**
   * Tulis semua hash ke disk.
   * Aman dipanggil berkali-kali — hanya tulis jika ada yang baru.
   */
  async flush(): Promise<void> {
    if (!this.dirty) return;
    await mkdir(dirname(this.filePath), { recursive: true });
    const store: DedupeStore = { hashes: [...this.seen] };
    await writeFile(this.filePath, JSON.stringify(store, null, 2), "utf8");
    this.dirty = false;
  }

  get size(): number {
    return this.seen.size;
  }
}