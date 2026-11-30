/**
 * Media Downloader
 * Mengunduh file gambar dari Telegram ke penyimpanan lokal.
 * Ref: rencana_perbaikan_crawler_dan_ocr.md Section 6.4, 13, 15
 */

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { TelegramClient } from "telegram";
import type { Api } from "telegram";
import { isSupportedMimeType } from "./media-validator.ts";
import type { MediaInfo } from "../ocr/ocr-types.ts";

// ---------------------------------------------------------------------------
// Konfigurasi
// ---------------------------------------------------------------------------

/** Direktori penyimpanan gambar lokal */
const MEDIA_DIR =
  process.env.OCR_MEDIA_DIR ?? "data/media";

// ---------------------------------------------------------------------------
// MediaDownloader
// ---------------------------------------------------------------------------

export class MediaDownloader {
  constructor(private readonly client: TelegramClient) {}

  /**
   * Unduh gambar dari pesan Telegram ke disk lokal.
   *
   * KENAPA: OCR membutuhkan file fisik di disk — tidak bisa proses
   * langsung dari stream Telegram. Menyimpan lokal juga memungkinkan
   * audit dan retry tanpa re-download.
   *
   * KAPAN: Panggil setelah detectMedia() mengembalikan media yang valid,
   * sebelum memanggil ocr-service.
   *
   * @returns Path file yang disimpan, atau null jika gagal/tidak didukung
   */
  async downloadPhoto(
    msg: Api.Message,
    messageId: number,
    channelUsername: string
  ): Promise<{ filePath: string; mediaInfo: MediaInfo } | null> {

    if (!msg.media) return null;

    // Hanya proses foto dan dokumen gambar
    const className = (msg.media as { className?: string }).className ?? "";
    if (className !== "MessageMediaPhoto" && className !== "MessageMediaDocument") {
      return null;
    }

    // Deteksi mime type
    const mimeType = this.detectMimeType(msg);
    if (!mimeType || !isSupportedMimeType(mimeType)) {
      return null;
    }

    // Buat direktori jika belum ada
    const channelDir = path.join(MEDIA_DIR, channelUsername);
    await mkdir(channelDir, { recursive: true });

    // Nama file unik
    const ext      = mimeTypeToExt(mimeType);
    const fileName = `msg-${messageId}-${Date.now()}${ext}`;
    const filePath = path.join(channelDir, fileName);

    // Download via GramJS
    const buffer = await this.client.downloadMedia(msg.media, {
      outputFile: filePath,
    });

    // GramJS kadang return Buffer, kadang tulis langsung ke file
    if (Buffer.isBuffer(buffer) && buffer.length > 0) {
      await writeFile(filePath, buffer);
    }

    // Ambil metadata ukuran
    const mediaId = this.extractMediaId(msg);

    const mediaInfo: MediaInfo = {
      mediaId,
      messageId,
      mimeType,
      fileSize:  0, // akan diisi validator saat stat file
      width:     this.extractWidth(msg),
      height:    this.extractHeight(msg),
    };

    return { filePath, mediaInfo };
  }

  // ---------------------------------------------------------------------------
  // Helpers deteksi metadata
  // ---------------------------------------------------------------------------

  private detectMimeType(msg: Api.Message): string | null {
    const media = msg.media as Record<string, unknown> | undefined;
    if (!media) return null;

    // Foto Telegram selalu JPEG
    if (media["className"] === "MessageMediaPhoto") return "image/jpeg";

    // Dokumen: ambil dari mimeType field
    const doc = media["document"] as Record<string, unknown> | undefined;
    if (doc?.["mimeType"]) return String(doc["mimeType"]);

    return null;
  }

  private extractMediaId(msg: Api.Message): string {
    const media = msg.media as Record<string, unknown> | undefined;
    const photo = media?.["photo"] as Record<string, unknown> | undefined;
    const doc   = media?.["document"] as Record<string, unknown> | undefined;
    return String(photo?.["id"] ?? doc?.["id"] ?? `msg-${msg.id}`);
  }

  private extractWidth(msg: Api.Message): number | undefined {
    const media = msg.media as Record<string, unknown> | undefined;
    const photo = media?.["photo"] as Record<string, unknown> | undefined;
    const sizes = photo?.["sizes"] as Array<Record<string, unknown>> | undefined;
    return sizes ? Number(sizes.at(-1)?.["w"]) : undefined;
  }

  private extractHeight(msg: Api.Message): number | undefined {
    const media = msg.media as Record<string, unknown> | undefined;
    const photo = media?.["photo"] as Record<string, unknown> | undefined;
    const sizes = photo?.["sizes"] as Array<Record<string, unknown>> | undefined;
    return sizes ? Number(sizes.at(-1)?.["h"]) : undefined;
  }
}

// ---------------------------------------------------------------------------
// Helper
// ---------------------------------------------------------------------------

function mimeTypeToExt(mimeType: string): string {
  const map: Record<string, string> = {
    "image/jpeg": ".jpg",
    "image/jpg":  ".jpg",
    "image/png":  ".png",
    "image/webp": ".webp",
  };
  return map[mimeType] ?? ".jpg";
}