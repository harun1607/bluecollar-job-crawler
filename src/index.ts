/**
 * Orchestrator utama â€” entry point crawler.
 * Menyatukan semua modul: config, logger, checkpoint,
 * collector, extractor, normalizer, validator, dan CSV writer.
 *
 * Jalankan: npm run crawl
 */

import { loadConfig }          from "./config.ts";
import { createLogger }        from "./logger.ts";
import { CheckpointManager }   from "./checkpoint.ts";
import { TelegramCollector }   from "./sources/telegram.ts";
import { extractJobInfo }      from "./extractor.ts";
import { normalizeJob }        from "./normalizer.ts";
import { validateJob, statusLabel } from "./validator.ts";
import { writeJobPostingsCsv } from "./csv.ts";
import { dedupeHash }          from "./job-posting.ts";
import type { JobPosting }     from "./job-posting.ts";
import type { ExecutionSummary } from "./logger.ts";
import "dotenv/config"; //untuk mengambil env
import { MediaDownloader }   from "./media/media-downloader.ts";
import { validateMediaFile } from "./media/media-validator.ts";
import { runOcr, skipOcr }  from "./ocr/ocr-service.ts";
import { combineTexts }      from "./media/text-combiner.ts";
import { TelegramClient } from "telegram";
import { Deduplicator } from "./deduplicator.ts";

// ---------------------------------------------------------------------------
// Lock â€” cegah dua proses jalan bersamaan
// ---------------------------------------------------------------------------

import { open, unlink } from "node:fs/promises";
import { resolve }      from "node:path";

const LOCK_FILE = resolve("data/.crawler.lock");
/** Simpan checkpoint setiap N pesan berhasil diproses. */
const CHECKPOINT_SAVE_INTERVAL =
  parseInt(process.env.CHECKPOINT_SAVE_INTERVAL ?? "10", 10);

async function acquireLock(): Promise<boolean> {
  try {
    // "wx" = buat file baru, gagal jika sudah ada
    const fh = await open(LOCK_FILE, "wx");
    await fh.writeFile(String(process.pid), "utf8");
    await fh.close();
    return true;
  } catch {
    return false;
  }
}

async function releaseLock(): Promise<void> {
  try {
    await unlink(LOCK_FILE);
  } catch {
    // Tidak apa-apa jika file sudah tidak ada
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  // â”€â”€ Lock â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const locked = await acquireLock();
  if (!locked) {
    console.error(
      "[orchestrator] Proses lain sedang berjalan (lock file ada). " +
      "Jika tidak ada proses lain, hapus data/.crawler.lock secara manual."
    );
    process.exit(1);
  }

  // Pastikan lock selalu dilepas saat keluar
  const cleanup = async () => {
    await releaseLock();
  };
    // "exit" harus synchronous â€” gunakan fs.unlinkSync
  process.on("exit", () => {
    try {
      const { unlinkSync } = require("node:fs");
      unlinkSync(LOCK_FILE);
    } catch { /* sudah tidak ada, tidak masalah */ }
  });
  process.on("SIGINT",  async () => { await cleanup(); process.exit(0); });
  process.on("SIGTERM", async () => { await cleanup(); process.exit(0); });

  const startTime = new Date();

  // â”€â”€ Config â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  let config;
  try {
    config = await loadConfig();
  } catch (err) {
    console.error("[orchestrator] Gagal load config:", (err as Error).message);
    await releaseLock();
    process.exit(1);
  }

  // â”€â”€ Logger â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const log = createLogger({
    logFile:  `logs/crawler-${startTime.toISOString().slice(0, 10)}.log`,
    minLevel: (process.env.LOG_LEVEL as "DEBUG" | "INFO" | undefined) ?? "INFO",
  });

  log.info("orchestrator", "Crawler dimulai.", {
    activeChannels: config.channels.filter((c) => c.active).length,
    totalChannels:  config.channels.length,
  });

  // â”€â”€ Checkpoint â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const checkpoint = new CheckpointManager(config.storage.checkpointFile);
  try {
    await checkpoint.load();
    log.info("orchestrator", "Checkpoint dimuat.", checkpoint.summary());
  } catch (err) {
    log.fatal("orchestrator", "Gagal load checkpoint.", err);
    await releaseLock();
    process.exit(1);
  }

    // â”€â”€ Deduplicator â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const deduplicator = new Deduplicator(
    process.env.DEDUPE_FILE ?? "data/dedupe-hashes.json"
  );
  try {
    await deduplicator.load();
    log.info("orchestrator", "Deduplicator dimuat.", { knownHashes: deduplicator.size });
  } catch (err) {
    log.fatal("orchestrator", "Gagal load deduplicator.", err);
    await releaseLock();
    process.exit(1);
  }

  // â”€â”€ Telegram Collector â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const collector = new TelegramCollector(config, checkpoint, log);
  try {
    await collector.connect();
  } catch {
    log.fatal("orchestrator", "Gagal konek ke Telegram. Proses dihentikan.");
    await releaseLock();
    process.exit(1);
  }
  const mediaDownloader = new MediaDownloader(
  (collector as unknown as { client: TelegramClient }).client!
  );

  // â”€â”€ Counters â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const counters = {
    channelsProcessed: 0,
    messagesRetrieved: 0,
    messagesProcessed: 0,
    accepted:          0,
    review:            0,
    rejected:          0,
    duplicates:        0,
    failed:            0,
  };


  // Tampung hasil accepted untuk ditulis ke CSV
  const acceptedRows: JobPosting[] = [];

  // â”€â”€ Per-channel processing â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const activeChannels = config.channels.filter((c) => c.active);

  for (const channel of activeChannels) {
    const chLog = log.forChannel(channel.username);
    counters.channelsProcessed++;

    // Ambil pesan
    let rawMessages;
    try {
      rawMessages = await collector.collectChannel(channel);
    } catch (err) {
      chLog.error(
        "orchestrator",
        "Gagal ambil pesan dari channel, dilanjutkan ke channel berikutnya.",
        err
      );
      counters.failed++;
      continue;
    }

    counters.messagesRetrieved += rawMessages.length;

    if (rawMessages.length === 0) {
      chLog.info("orchestrator", "Tidak ada pesan baru.");
      continue;
    }

    // Proses pesan satu per satu â€” urut dari terlama ke terbaru
    let lastSuccessfulId = checkpoint.getLastMessageId(channel.username);
    let processedSinceSave = 0;

    for (const raw of rawMessages) {
      const msgLog = chLog.forMessage(raw.messageId);

      try {
        // â”€â”€ Ambil teks Telegram â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
        const telegramText = raw.fullText ?? raw.text ?? raw.caption ?? null;

        // â”€â”€ OCR jika ada media gambar â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
        let ocrText: string | null = null;

        if (raw.mediaType === "photo" || raw.mediaType === "document") {
          try {
            const downloadResult = await mediaDownloader.downloadPhoto(
              raw.messageId,
              raw.channelUsername
            );

            if (downloadResult) {
              const mediaValidation = await validateMediaFile(
                downloadResult.filePath,
                downloadResult.mediaInfo.mimeType
              );

              if (mediaValidation.valid) {
                const ocrResult = await runOcr(
                  downloadResult.filePath,
                  downloadResult.mediaInfo
                );
                ocrText = ocrResult.ocrText;
              } else {
                skipOcr(downloadResult.mediaInfo, mediaValidation.reason ?? "invalid");
              }
            }
          } catch (ocrErr) {
              msgLog.warn("orchestrator", "OCR gagal, lanjut dengan teks Telegram.", {
              error: ocrErr instanceof Error ? ocrErr.message : String(ocrErr),
            });
          }
        }

        // â”€â”€ Gabungkan teks Telegram + OCR â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
        const combined = combineTexts(telegramText, ocrText);

        if (!combined) {
          msgLog.debug("orchestrator", "Pesan tanpa teks, dilewati.");
          lastSuccessfulId = raw.messageId;
          continue;
        }

        const text = combined.text;

        // â”€â”€ Extract â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
        const extracted = extractJobInfo(text);

        // â”€â”€ Normalize â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
        const normalized = normalizeJob(extracted, text);

        // â”€â”€ Validate â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
        const validation = validateJob(normalized, text);

        counters.messagesProcessed++;

        msgLog.debug("orchestrator", `Status: ${statusLabel(validation.status)}`, {
          jobTitle: normalized.jobTitle,
          category: normalized.category,
          reasons:  validation.reasons,
        });

          // â”€â”€ Deduplikasi â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
        if (validation.status === "accepted") {
          if (!normalized.jobTitle || !normalized.category) {
            validation.status = "review" as typeof validation.status;
          } else {
            const hash = dedupeHash({
              source:        "telegram",
              title:         normalized.jobTitle,
              company_name:  normalized.companyName ?? undefined,
              location_city: normalized.locationCity ?? undefined,
            });

            if (deduplicator.has(hash)) {
              msgLog.debug("orchestrator", "Duplikat (cross-run), dilewati.");
              counters.duplicates++;
              lastSuccessfulId = raw.messageId;
              continue;
            }

            deduplicator.add(hash);

            const posting: JobPosting = {
              source:            "telegram",
              source_url:        raw.sourceUrl,
              source_post_id:    String(raw.messageId),
              dedupe_hash:       hash,
              title:             normalized.jobTitle,
              company_name:      normalized.companyName ?? undefined,
              category:          normalized.category,
              employment_type:   normalized.employmentType ?? undefined,
              location_city:     normalized.locationCity ?? undefined,
              location_province: normalized.locationProvince ?? undefined,
              salary_min:        normalized.salaryMin ?? undefined,
              salary_max:        normalized.salaryMax ?? undefined,
              salary_period:     normalized.salaryPeriod ?? undefined,
              requirements:      normalized.requirements ?? undefined,
              apply_contact:     normalized.applyContact ?? undefined,
              raw_text:          normalized.normalizedText,
              posted_at:         raw.messageDate.toISOString(),
              crawled_at:        new Date().toISOString(),
            };

            acceptedRows.push(posting);
            counters.accepted++;
          }
        }

        if (validation.status === "review") {
          counters.review++;
          chLog.info("orchestrator", "Masuk review.", {
            messageId: raw.messageId,
            reasons:   validation.reasons,
          });
        }

        if (validation.status === "rejected") {
          counters.rejected++;
        }

        lastSuccessfulId = raw.messageId;

      } catch (err) {
        counters.failed++;
        msgLog.error(
          "orchestrator",
          "Gagal memproses pesan. Checkpoint tidak maju.",
          err
        );
        // Tetap majukan â€” pesan yang error tidak perlu diulang
        lastSuccessfulId   = raw.messageId;
        processedSinceSave++;
      }

       // â”€â”€ Simpan checkpoint berkala â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
      if (
        processedSinceSave >= CHECKPOINT_SAVE_INTERVAL &&
        lastSuccessfulId > checkpoint.getLastMessageId(channel.username)
      ) {
        try {
          await checkpoint.commit(channel.username, lastSuccessfulId);
          processedSinceSave = 0;
          msgLog.debug("orchestrator", `Checkpoint berkala disimpan: ${lastSuccessfulId}`);
        } catch (cpErr) {
          msgLog.error("orchestrator", "Gagal simpan checkpoint berkala.", cpErr);
          // Lanjut â€” checkpoint akhir channel tetap akan dicoba
        }
      }
    } // end for rawMessages

    // Simpan checkpoint per channel setelah semua pesan selesai
    if (lastSuccessfulId > checkpoint.getLastMessageId(channel.username)) {
      try {
        await checkpoint.commit(channel.username, lastSuccessfulId);
        chLog.info("orchestrator", `Checkpoint disimpan: ${lastSuccessfulId}`);
      } catch (err) {
        chLog.error("orchestrator", "Gagal simpan checkpoint.", err);
        // Data tetap ditulis ke CSV â€” hanya checkpoint yang gagal
      }
    }
  } // end for activeChannels

  // â”€â”€ Disconnect Telegram â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  await collector.disconnect();

  // â”€â”€ Tulis CSV â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  if (acceptedRows.length > 0) {
    const date      = startTime.toISOString().slice(0, 10).replace(/-/g, "");
    const outputPath = `${config.storage.csvOutputDir}/jobs-${date}.csv`;

    try {
      await writeJobPostingsCsv(acceptedRows, outputPath);
      log.info("orchestrator", `CSV ditulis: ${outputPath}`, {
        rowCount: acceptedRows.length,
      });
    } catch (err) {
      log.error("orchestrator", "Gagal tulis CSV.", err);
    }
  } else {
    log.info("orchestrator", "Tidak ada data accepted â€” CSV tidak dibuat.");
  }

    // â”€â”€ Flush deduplicator â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  try {
    await deduplicator.flush();
    log.info("orchestrator", "Deduplicator disimpan.", { totalHashes: deduplicator.size });
  } catch (err) {
    log.error("orchestrator", "Gagal simpan deduplicator.", err);
  }

  // â”€â”€ Summary â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const endTime  = new Date();
  const hasError = counters.failed > 0;

  const summary: ExecutionSummary = {
    executionId:       `exec-${startTime.toISOString()}`,
    startTime:         startTime.toISOString(),
    endTime:           endTime.toISOString(),
    channelsProcessed: counters.channelsProcessed,
    messagesRetrieved: counters.messagesRetrieved,
    messagesProcessed: counters.messagesProcessed,
    accepted:          counters.accepted,
    review:            counters.review,
    rejected:          counters.rejected,
    duplicates:        counters.duplicates,
    failed:            counters.failed,
    status:            hasError ? "completed_with_errors" : "completed",
  };

  log.summary(summary);

  // Print ringkasan ke console agar mudah dibaca
  console.log("\nâ”€â”€ Ringkasan Eksekusi â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€");
  console.log(`  Channel diproses : ${counters.channelsProcessed}`);
  console.log(`  Pesan ditemukan  : ${counters.messagesRetrieved}`);
  console.log(`  Pesan diproses   : ${counters.messagesProcessed}`);
  console.log(`  Accepted         : ${counters.accepted}`);
  console.log(`  Review           : ${counters.review}`);
  console.log(`  Rejected         : ${counters.rejected}`);
  console.log(`  Duplikat         : ${counters.duplicates}`);
  console.log(`  Gagal            : ${counters.failed}`);
  console.log(`  Status           : ${summary.status}`);
  console.log(`  Durasi           : ${endTime.getTime() - startTime.getTime()}ms`);
  console.log("â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€\n");

  await releaseLock();
  process.exit(hasError ? 1 : 0);
}

// â”€â”€ Run â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
main().catch(async (err) => {
  console.error("[orchestrator] Error tidak tertangani:", err);
  await releaseLock();
  process.exit(1);
});
