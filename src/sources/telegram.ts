/**
 * Telegram Collector
 * Mengambil pesan dari channel publik Telegram menggunakan MTProto (GramJS).
 *
 * Aturan:
 * - Hanya channel publik yang dikonfigurasi di channels.json.
 * - Incremental: hanya ambil pesan baru sejak lastMessageId.
 * - Simpan raw_text apa adanya — jangan ubah isi pesan.
 * - Jeda antar request untuk menghormati rate limit Telegram.
 * - Kegagalan satu channel tidak menghentikan channel lain.
 */

import { TelegramClient } from "telegram";
import { StringSession } from "telegram/sessions/index.js";
import type { Api } from "telegram";
import type { AppConfig, TelegramChannel } from "../config.ts";
import type { CheckpointManager } from "../checkpoint.ts";
import type { Logger } from "../logger.ts";
import {
  dedupeHash,
  type JobPosting,
  type Category,
  type EmploymentType,
} from "../job-posting.ts";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Pesan mentah dari Telegram sebelum diekstrak. */
export interface RawTelegramMessage {
  messageId: number;
  channelUsername: string;
  channelLabel: string;
  messageType: string;
  text: string | null;
  caption: string | null;
  /** Gabungan text + caption untuk ekstraksi. */
  fullText: string | null;
  messageDate: Date;
  editDate: Date | null;
  mediaType: string | null;
  sourceUrl: string;
  apiMessage: Api.Message;
}

// ---------------------------------------------------------------------------
// TelegramCollector
// ---------------------------------------------------------------------------

export class TelegramCollector {
  private client: TelegramClient | null = null;
  private connected = false;

  constructor(
    private readonly config: AppConfig,
    private readonly checkpoint: CheckpointManager,
    private readonly log: Logger
  ) {}

  // ---------------------------------------------------------------------------
  // Connect & Disconnect
  // ---------------------------------------------------------------------------

  async connect(): Promise<void> {
    const { apiId, apiHash, session } = this.config.telegram;

    this.log.info("collector", "Menginisialisasi koneksi Telegram MTProto...");

    try {
      const stringSession = new StringSession(session);

      this.client = new TelegramClient(stringSession, apiId, apiHash, {
        connectionRetries: this.config.crawler.maxRetries,
        // Nonaktifkan log internal GramJS agar tidak campur log kita
        baseLogger: undefined,
      });

      await this.client.connect();
      this.connected = true;

      this.log.info("collector", "Koneksi Telegram berhasil.");
    } catch (err) {
      this.connected = false;
      this.log.fatal("collector", "Gagal konek ke Telegram.", err);
      throw err;
    }
  }

  async disconnect(): Promise<void> {
    if (this.client && this.connected) {
      await this.client.disconnect();
      this.connected = false;
      this.log.info("collector", "Koneksi Telegram ditutup.");
    }
  }

  // ---------------------------------------------------------------------------
  // Collect all active channels
  // ---------------------------------------------------------------------------

  /**
   * Ambil pesan dari semua channel aktif.
   * Kegagalan satu channel dicatat dan dilanjutkan ke channel berikutnya.
   */
  async collectAll(): Promise<RawTelegramMessage[]> {
    this.assertConnected();

    const activeChannels = this.config.channels.filter((ch) => ch.active);

    if (activeChannels.length === 0) {
      this.log.warn("collector", "Tidak ada channel aktif di channels.json.");
      return [];
    }

    this.log.info("collector", `Memproses ${activeChannels.length} channel aktif.`);

    const allMessages: RawTelegramMessage[] = [];

    for (const channel of activeChannels) {
      try {
        const messages = await this.collectChannel(channel);
        allMessages.push(...messages);
      } catch (err) {
        // Catat error tapi lanjut ke channel berikutnya
        this.log
          .forChannel(channel.username)
          .error("collector", "Gagal mengambil pesan dari channel.", err);
      }
    }

    return allMessages;
  }

  // ---------------------------------------------------------------------------
  // Collect single channel
  // ---------------------------------------------------------------------------

  async collectChannel(channel: TelegramChannel): Promise<RawTelegramMessage[]> {
    this.assertConnected();

    const chLog      = this.log.forChannel(channel.username);
    const lastId     = this.checkpoint.getLastMessageId(channel.username);
    const { batchSize, requestDelayMs } = this.config.crawler;

    chLog.info("collector", "Mulai ambil pesan.", {
      lastMessageId: lastId,
      batchSize,
    });

    const messages: RawTelegramMessage[] = [];
    let offsetId = 0; // GramJS: 0 = mulai dari pesan terbaru
    let totalFetched = 0;
    let hasMore = true;

    try {
      while (hasMore) {
        const batch = await this.fetchBatch(channel.username, offsetId, batchSize);

        if (batch.length === 0) {
          hasMore = false;
          break;
        }

        for (const msg of batch) {
          // Hanya ambil pesan yang lebih baru dari checkpoint
          if (msg.id <= lastId) {
            hasMore = false;
            break;
          }

          const raw = this.toRawMessage(msg, channel);
          if (raw) {
            messages.push(raw);
            totalFetched++;
          }

          offsetId = msg.id;
        }

        // Jeda antar batch untuk hormati rate limit
        if (hasMore && batch.length === batchSize) {
          await this.sleep(requestDelayMs);
        } else {
          hasMore = false;
        }
      }
    } catch (err) {
      chLog.error("collector", "Error saat fetch batch.", err, {
        totalFetchedBeforeError: totalFetched,
        lastOffsetId: offsetId,
      });
      throw err;
    }

    // Urutkan dari terlama ke terbaru supaya checkpoint bisa maju urut
    messages.sort((a, b) => a.messageId - b.messageId);

    chLog.info("collector", `Selesai. ${messages.length} pesan baru ditemukan.`, {
      lastMessageId: lastId,
      newestMessageId: messages.at(-1)?.messageId ?? lastId,
    });

    return messages;
  }

  // ---------------------------------------------------------------------------
  // Fetch batch dari Telegram API
  // ---------------------------------------------------------------------------

  private async fetchBatch(
    channelUsername: string,
    offsetId: number,
    limit: number
  ): Promise<Api.Message[]> {
    if (!this.client) throw new Error("Client belum diinisialisasi.");

    const result = await this.withRetry(
      () =>
        this.client!.getMessages(`@${channelUsername}`, {
          limit,
          offsetId: offsetId === 0 ? undefined : offsetId,
          // Ambil dari terbaru ke lama (default GramJS)
        }),
      `fetchBatch:${channelUsername}:offset=${offsetId}`
    );

    // Filter hanya tipe Message (bukan MessageService dll)
    return result.filter(
      (m): m is Api.Message => m.className === "Message"
    );
  }

  // ---------------------------------------------------------------------------
  // Konversi Api.Message → RawTelegramMessage
  // ---------------------------------------------------------------------------

  private toRawMessage(
    msg: Api.Message,
    channel: TelegramChannel
  ): RawTelegramMessage | null {
    // Ambil teks dan caption
    const text    = msg.message?.trim() || null;
    const caption = (msg.media as { caption?: string } | undefined)?.caption?.trim() || null;

    // Gabungkan untuk keperluan ekstraksi
    const parts    = [text, caption].filter(Boolean);
    const fullText = parts.length > 0 ? parts.join("\n\n") : null;

    // Tentukan tipe pesan
    const messageType = this.detectMessageType(msg);

    // Tentukan tipe media
    const mediaType = this.detectMediaType(msg);

    // Build source URL
    const sourceUrl = `https://t.me/${channel.username}/${msg.id}`;

    return {
      messageId:       msg.id,
      channelUsername: channel.username,
      channelLabel:    channel.label,
      messageType,
      text,
      caption,
      fullText,
      messageDate: new Date(msg.date * 1000),
      editDate:    msg.editDate ? new Date(msg.editDate * 1000) : null,
      mediaType,
      sourceUrl,
      apiMessage: msg,
    };
  }

  // ---------------------------------------------------------------------------
  // Helpers deteksi tipe
  // ---------------------------------------------------------------------------

  private detectMessageType(msg: Api.Message): string {
    if (msg.media) {
      const className = (msg.media as { className?: string }).className ?? "";
      if (className === "MessageMediaPhoto")    return "photo";
      if (className === "MessageMediaDocument") return "document";
      if (className === "MessageMediaWebPage")  return "webpage";
      if (className === "MessageMediaPoll")     return "poll";
      return "media";
    }
    if (msg.message) return "text";
    return "unknown";
  }

  private detectMediaType(msg: Api.Message): string | null {
    if (!msg.media) return null;
    const className = (msg.media as { className?: string }).className ?? "";
    const map: Record<string, string> = {
      MessageMediaPhoto:    "photo",
      MessageMediaDocument: "document",
      MessageMediaWebPage:  "webpage",
      MessageMediaPoll:     "poll",
      MessageMediaGeo:      "geo",
      MessageMediaContact:  "contact",
    };
    return map[className] ?? "other";
  }

  // ---------------------------------------------------------------------------
  // Retry dengan exponential backoff
  // ---------------------------------------------------------------------------

  private async withRetry<T>(
    fn: () => Promise<T>,
    operationLabel: string
  ): Promise<T> {
    const { maxRetries, retryBaseDelayMs } = this.config.crawler;
    let lastError: unknown;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await fn();
      } catch (err) {
        lastError = err;
        const isLast = attempt === maxRetries;

        // Cek Telegram FloodWait — harus tunggu sesuai instruksi Telegram
        const floodWait = this.extractFloodWait(err);
        if (floodWait > 0) {
          this.log.warn("collector", `Telegram FloodWait: tunggu ${floodWait}s.`, {
            operation: operationLabel,
            attempt,
          });
          await this.sleep(floodWait * 1000);
          continue;
        }

        if (isLast) break;

        // Exponential backoff: 2s, 4s, 8s, max 30s
        const delay = Math.min(retryBaseDelayMs * Math.pow(2, attempt), 30_000);
        this.log.warn("collector", `Retry ${attempt + 1}/${maxRetries} setelah ${delay}ms.`, {
          operation: operationLabel,
          errorMessage: (err as Error).message,
        });
        await this.sleep(delay);
      }
    }

    throw lastError;
  }

  private extractFloodWait(err: unknown): number {
    if (err instanceof Error && err.message.includes("FLOOD_WAIT_")) {
      const match = err.message.match(/FLOOD_WAIT_(\d+)/);
      if (match) return parseInt(match[1], 10);
    }
    return 0;
  }

  // ---------------------------------------------------------------------------
  // Utilities
  // ---------------------------------------------------------------------------

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  private assertConnected(): void {
    if (!this.client || !this.connected) {
      throw new Error(
        "TelegramCollector belum terhubung. Panggil await collector.connect() dulu."
      );
    }
  }
}

// ---------------------------------------------------------------------------
// Converter: RawTelegramMessage → JobPosting (draft)
// ---------------------------------------------------------------------------

/**
 * Konversi pesan mentah ke draft JobPosting.
 * Hasil ini BELUM melalui extractor/normalizer — field seperti
 * title, category, salary masih kosong dan akan diisi oleh extractor.
 *
 * Fungsi ini hanya mengisi field yang sudah pasti tersedia dari Telegram.
 */
export function rawMessageToDraftPosting(
  raw: RawTelegramMessage
): Omit<JobPosting, "title" | "category" | "dedupe_hash"> & {
  title?: string;
  category?: Category;
  dedupe_hash?: string;
} {
  return {
    source:         "telegram",
    source_url:     raw.sourceUrl,
    source_post_id: String(raw.messageId),
    raw_text:       raw.fullText ?? raw.text ?? raw.caption ?? "",
    posted_at:      raw.messageDate.toISOString(),
    crawled_at:     new Date().toISOString(),
  };
}