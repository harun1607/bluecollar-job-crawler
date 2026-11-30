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

const MEDIA_DIR = process.env.OCR_MEDIA_DIR ?? "data/media";

export class MediaDownloader {
  constructor(private readonly client: TelegramClient) {}

  /**
   * Unduh gambar dari pesan Telegram ke disk lokal.
   * Fetch ulang Api.Message dari Telegram pakai messageId,
   * sehingga index.ts tidak perlu menyimpan objek Api.Message.
   */
  async downloadPhoto(
    messageId: number,
    channelUsername: string
  ): Promise<{ filePath: string; mediaInfo: MediaInfo } | null> {

    // Fetch ulang pesan asli dari Telegram
    const messages = await this.client.getMessages(`@${channelUsername}`, {
      ids: [messageId],
    });

    const msg = messages[0] as Api.Message | undefined;
    if (!msg?.media) return null;

    const className = (msg.media as { className?: string }).className ?? "";
    if (className !== "MessageMediaPhoto" && className !== "MessageMediaDocument") {
      return null;
    }

    const mimeType = this.detectMimeType(msg);
    if (!mimeType || !isSupportedMimeType(mimeType)) return null;

    const channelDir = path.join(MEDIA_DIR, channelUsername);
    await mkdir(channelDir, { recursive: true });

    const ext      = mimeTypeToExt(mimeType);
    const fileName = `msg-${messageId}-${Date.now()}${ext}`;
    const filePath = path.join(channelDir, fileName);

    const buffer = await this.client.downloadMedia(msg.media, {
      outputFile: filePath,
    });

    if (Buffer.isBuffer(buffer) && buffer.length > 0) {
      await writeFile(filePath, buffer);
    }

    const mediaInfo: MediaInfo = {
      mediaId:   this.extractMediaId(msg),
      messageId,
      mimeType,
      fileSize:  0,
      width:     this.extractWidth(msg),
      height:    this.extractHeight(msg),
    };

    return { filePath, mediaInfo };
  }

  private detectMimeType(msg: Api.Message): string | null {
    const media = msg.media as Record<string, unknown> | undefined;
    if (!media) return null;
    if (media["className"] === "MessageMediaPhoto") return "image/jpeg";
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

function mimeTypeToExt(mimeType: string): string {
  const map: Record<string, string> = {
    "image/jpeg": ".jpg",
    "image/jpg":  ".jpg",
    "image/png":  ".png",
    "image/webp": ".webp",
  };
  return map[mimeType] ?? ".jpg";
}