/**
 * Gemini Registry — cache hasil Gemini per media/post.
 *
 * Terpisah dari MediaRegistry (yang menyimpan OCR) karena tanggung jawab
 * dan bentuk datanya berbeda. Kunci cache memuat hash gambar + versi
 * prompt/schema/model, jadi perubahan konfigurasi otomatis invalidate
 * hasil lama (TDD §12.2, §12.3).
 */

import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { GeminiExtraction } from "./gemini-types.ts";

export type GeminiCacheStatus =
  | "pending"
  | "success"
  | "failed_retryable"
  | "failed_permanent"
  | "skipped_quality_gate"
  | "skipped_quota_guard";

export interface GeminiRegistryEntry {
  cacheKey:        string;
  mediaHash:       string;
  status:          GeminiCacheStatus;
  model:           string;
  promptVersion:   string;
  schemaVersion:   string;
  channelUsername?: string;
  messageId?:      number;
  groupedId?:      string;
  extraction?:     GeminiExtraction;
  errorCode?:      string;
  latencyMs?:      number;
  inputTokens?:    number;
  outputTokens?:   number;
  createdAt:       string;
}

export interface CacheKeyInput {
  /** Hash sha256 tiap gambar (urutan sesuai). */
  mediaHashes:   string[];
  promptVersion: string;
  schemaVersion: string;
  model:         string;
}

/** Kunci cache: isi gambar + versi prompt/schema/model. */
export function buildCacheKey(input: CacheKeyInput): string {
  const payload = [
    ...input.mediaHashes,
    input.promptVersion,
    input.schemaVersion,
    input.model,
  ].join("|");
  return createHash("sha256").update(payload).digest("hex");
}

export function hashBytes(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export class GeminiRegistry {
  private entries = new Map<string, GeminiRegistryEntry>();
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
      const list = JSON.parse(raw) as GeminiRegistryEntry[];
      for (const e of list) {
        if (e?.cacheKey) this.entries.set(e.cacheKey, e);
      }
    } catch {
      console.warn(`[gemini-registry] File rusak, mulai dari kosong: ${this.filePath}`);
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

  get(cacheKey: string): GeminiRegistryEntry | undefined {
    return this.entries.get(cacheKey);
  }

  set(entry: GeminiRegistryEntry): void {
    this.entries.set(entry.cacheKey, entry);
    this.dirty = true;
  }
}
