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
  groupedId: string | null;
  apiMessage: Api.Message;
}

/**
 * Subset minimal dari TelegramClient yang dipakai collector untuk
 * mengambil pesan. Dipisahkan sebagai interface supaya bisa diganti
 * dengan client tiruan saat pengujian (lihat `testClient` di konstruktor
 * TelegramCollector). TelegramClient asli otomatis cocok dengan ini.
 */
export interface TelegramMessagesClient {
  getMessages(
    entity: string,
    params: { limit: number; offsetId?: number }
  ): Promise<Api.Message[]>;
}

// ---------------------------------------------------------------------------
// TelegramCollector
// ---------------------------------------------------------------------------

export class TelegramCollector {
  private client: TelegramClient | null = null;
  private connected = false;
  private lastRequestAt = 0;
  
  constructor(
    private readonly config: AppConfig,
    private readonly checkpoint: CheckpointManager,
    private readonly log: Logger,
    /**
     * HANYA untuk pengujian. Jika diisi, dipakai menggantikan client
     * GramJS asli dan `connect()`/`assertConnected()` dilewati. Jangan
     * diisi di kode produksi (index.ts) — biarkan undefined.
     */
    private readonly testClient?: TelegramMessagesClient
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

    const chLog  = this.log.forChannel(channel.username);
    const lastId = this.checkpoint.getLastMessageId(channel.username);
    const { batchSize, requestDelayMs, maxMessagesPerChannel, fetchOrder } =
      this.config.crawler;

    // maxMessagesPerChannel = 0 berarti tanpa batas (default produksi).
    const limitEnabled = maxMessagesPerChannel > 0;
    // "oldest" (default): berhenti di checkpoint, aman untuk produksi.
    // "latest": abaikan checkpoint, ambil N pesan terbaru — untuk
    // sampling/test. CATATAN: jika checkpoint tetap di-commit setelah run
    // "latest", run "oldest" berikutnya bisa melompati pesan di antara
    // checkpoint lama dan jendela sampel ini. Keputusan commit checkpoint
    // ada di index.ts, bukan di sini.
    const respectCheckpoint = fetchOrder === "oldest";
    const catchingUp = respectCheckpoint && lastId > 0;

    chLog.info("collector", "Mulai ambil pesan.", {
      lastMessageId: lastId,
      batchSize,
      fetchOrder,
      maxMessagesPerChannel: limitEnabled ? maxMessagesPerChannel : "tanpa batas",
    });

    const messages: RawTelegramMessage[] = [];
    let offsetId = 0; // GramJS: 0 = mulai dari pesan terbaru
    let totalFetched = 0;
    let hasMore = true;
    let limitReached = false;


    
    try {
      while (hasMore) {
      
        const rawBatch = await this.fetchRawBatch(channel.username, offsetId, batchSize);

        if (rawBatch.length === 0) {
          hasMore = false;
          break;
        }

        // Buang pesan layanan (pin, join, dll) dari HASIL, tapi batch
        // mentah tetap dipakai untuk menentukan offset halaman berikutnya
        // dan apakah halaman ini penuh — lihat catatan di bawah.
        const textMessages = rawBatch.filter((m) => this.isRegularMessage(m));

        for (const msg of textMessages) {
          // Hanya ambil pesan yang lebih baru dari checkpoint
          if (respectCheckpoint && msg.id <= lastId) {
            hasMore = false;
            break;
          }

          const raw = this.toRawMessage(msg, channel);
          if (raw) {
            messages.push(raw);
            totalFetched++;
          }

          if (limitEnabled && !catchingUp && totalFetched >= maxMessagesPerChannel) {
            limitReached = true;
            hasMore = false;
            break;
          }
        }

        // Majukan offset dari pesan MENTAH terakhir di batch (termasuk
        // pesan layanan). Jika ini hanya diambil dari pesan hasil filter,
        // dan akhir batch kebetulan semuanya pesan layanan, offsetId tidak
        // maju dan request berikutnya bisa meminta halaman yang sama lagi.
        const lastRawMessage = rawBatch.at(-1);
        if (lastRawMessage) {
          offsetId = lastRawMessage.id;
        }

        // Jeda antar batch untuk hormati rate limit.
        // PENTING: bandingkan dengan panjang batch MENTAH, bukan hasil
        // filter. Satu pesan layanan di antara `batchSize` pesan tidak
        // boleh dianggap "halaman tidak penuh" — itu membuat paginasi
        // berhenti terlalu dini dan pesan yang lebih lama tidak terambil.
        if (hasMore && rawBatch.length === batchSize) {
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

    let result = messages;

if (catchingUp && limitEnabled && messages.length > maxMessagesPerChannel) {
  let end = maxMessagesPerChannel;
  const groupedId = messages[end - 1].groupedId;
  // Jangan potong album di tengah
  while (groupedId && messages[end]?.groupedId === groupedId) end++;
  result = messages.slice(0, end);
  limitReached = end < messages.length;
}

  chLog.info("collector", `Selesai. ${result.length} pesan akan diproses.`, {
    lastMessageId: lastId,
    newestMessageId: result.at(-1)?.messageId ?? lastId,
    backlog: messages.length - result.length,
    limitReached,
  });
  
  return result;
  }

  private async throttle(): Promise<void> {
    const minGap = Math.max(1000, this.config.crawler.requestDelayMs);
    const wait = this.lastRequestAt + minGap - Date.now();
    if (wait > 0) await this.sleep(wait);
    this.lastRequestAt = Date.now();
  }
  // ---------------------------------------------------------------------------
  // Fetch batch dari Telegram API
  // ---------------------------------------------------------------------------

  /**
   * Ambil satu halaman pesan MENTAH (belum difilter tipe) dari Telegram API.
   * Pemanggil bertanggung jawab memfilter & menentukan offset halaman
   * berikutnya — lihat `collectChannel`.
   */
  private async fetchRawBatch(
    channelUsername: string,
    offsetId: number,
    limit: number
  ): Promise<Api.Message[]> {
    const client = this.testClient ?? this.client;
    if (!client) throw new Error("Client belum diinisialisasi.");

    return this.withRetry(
      async () => {
        await this.throttle();
        return client.getMessages(`@${channelUsername}`, {
          limit,
          offsetId: offsetId === 0 ? undefined : offsetId,
        });
      },
      `fetchBatch:${channelUsername}:offset=${offsetId}`
    );
  }

  private isRegularMessage(msg: Api.Message): boolean {
    return (msg as { className?: string }).className === "Message";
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

    // ID album — beberapa foto yang dikirim sekaligus dalam satu postingan
    // (mis. poster 2-3 halaman) berbagi nilai ini. null = bukan album.
    const groupedId = msg.groupedId != null ? String(msg.groupedId) : null;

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
      groupedId,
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

  /**
   * Deteksi FloodWait dari Telegram.
   *
   * GramJS melempar error dengan pesan seperti
   * "A wait of N seconds is required" dan menyimpan N pada properti
   * `.seconds` milik exception — bukan sebagai teks "FLOOD_WAIT_N".
   * Sebelumnya kode ini hanya mencari teks "FLOOD_WAIT_N" yang tidak
   * pernah cocok, sehingga FloodWait panjang tidak dihormati.
   *
   * Properti `.seconds` dibaca lebih dulu. Parsing teks lama dipertahankan
   * sebagai fallback kalau suatu saat ada error FloodWait tanpa properti
   * `.seconds` (mis. dari library/versi lain).
   */
  private extractFloodWait(err: unknown): number {
    if (err && typeof err === "object") {
      const seconds = (err as { seconds?: unknown }).seconds;
      if (typeof seconds === "number" && seconds > 0) {
        return seconds;
      }
    }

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
    // Client tiruan untuk pengujian tidak butuh connect().
    if (this.testClient) return;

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