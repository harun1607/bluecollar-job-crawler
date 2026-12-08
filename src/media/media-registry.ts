/**
 * Media Registry
 *
 * TUJUAN: simpan hasil OCR per pesan agar run berikutnya tidak download
 *         dan OCR ulang gambar yang sama.
 * INPUT: channelUsername + messageId.
 * OUTPUT: entry berisi path file dan OcrResult.
 * KEPUTUSAN DESAIN: hanya hasil OCR "success" disimpan. Yang gagal
 *         dicoba lagi di run berikutnya. File rusak tidak menghentikan
 *         crawler, registry mulai dari kosong.
 */

import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { OcrResult } from "../ocr/ocr-types.ts";

export interface MediaRegistryEntry {
  messageId:       number;
  channelUsername: string;
  filePath:        string;
  ocrResult?:      OcrResult;
  processedAt:     string;
}

export class MediaRegistry {
  private entries = new Map<string, MediaRegistryEntry>();
  private dirty = false;

  constructor(private readonly filePath: string) {}

  get size(): number {
    return this.entries.size;
  }

  async load(): Promise<void> {
    let raw: string;
    try {
      raw = await readFile(this.filePath, "utf8");
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return;
      throw err;
    }

    try {
      const list = JSON.parse(raw) as MediaRegistryEntry[];
      for (const e of list) {
        this.entries.set(this.key(e.channelUsername, e.messageId), e);
      }
    } catch {
      console.warn(`[media-registry] File rusak, mulai dari kosong: ${this.filePath}`);
      this.entries.clear();
    }
  }

  async flush(): Promise<void> {
    if (!this.dirty) return;
    await mkdir(path.dirname(this.filePath), { recursive: true });
    const tmp = `${this.filePath}.tmp`;
    await writeFile(tmp, JSON.stringify([...this.entries.values()]), "utf8");
    await rename(tmp, this.filePath);
    this.dirty = false;
  }

  get(channelUsername: string, messageId: number): MediaRegistryEntry | undefined {
    return this.entries.get(this.key(channelUsername, messageId));
  }

  set(entry: MediaRegistryEntry): void {
    this.entries.set(this.key(entry.channelUsername, entry.messageId), entry);
    this.dirty = true;
  }

  private key(channelUsername: string, messageId: number): string {
    return `${channelUsername}:${messageId}`;
  }
}