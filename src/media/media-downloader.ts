/**
 * Media Downloader
 * Mengunduh file gambar dari Telegram ke penyimpanan lokal.
 *
 * INPUT: objek Api.Message dari collector (tanpa fetch ulang).
 * OUTPUT: path file lokal + MediaInfo, atau null jika bukan gambar.
 */

import { mkdir, stat } from "node:fs/promises";
import path from "node:path";
import type { TelegramClient } from "telegram";
import type { Api } from "telegram";
import { isSupportedMimeType } from "./media-validator.ts";
import type { MediaInfo } from "../ocr/ocr-types.ts";

const MEDIA_DIR = process.env.OCR_MEDIA_DIR ?? "data/media";

export class MediaDownloader {
  constructor(private readonly client: TelegramClient) {}

  async downloadPhoto(
    msg: Api.Message,
    channelUsername: string
  ): Promise<{ filePath: string; mediaInfo: MediaInfo } | null> {
    if (!msg.media) return null;

    const className = (msg.media as { className?: string }).className ?? "";
    if (className !== "MessageMediaPhoto" && className !== "MessageMediaDocument") {
      return null;
    }

    const mimeType = this.detectMimeType(msg);
    if (!mimeType || !isSupportedMimeType(mimeType)) return null;

    const channelDir = path.join(MEDIA_DIR, channelUsername);
    await mkdir(channelDir, { recursive: true });

    const ext      = mimeTypeToExt(mimeType);
    const fileName = `msg-${msg.id}${ext}`;
    const filePath = path.join(channelDir, fileName);

    // outputFile berupa path: GramJS menulis file sendiri.
    await this.client.downloadMedia(msg.media, { outputFile: filePath });

    const { size } = await stat(filePath);
    if (size === 0) return null;

    const mediaInfo: MediaInfo = {
      mediaId:   this.extractMediaId(msg),
      messageId: msg.id,
      mimeType,
      fileSize:  size,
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