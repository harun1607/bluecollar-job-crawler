/**
 * Orchestrator utama — entry point crawler.
 * Menyatukan semua modul: config, logger, checkpoint,
 * collector, extractor, normalizer, validator, dan CSV writer.
 *
 * Jalankan: npm run crawl
 */

import { loadConfig }          from "./config.ts";
import { createLogger }        from "./logger.ts";
import { CheckpointManager }   from "./checkpoint.ts";
import { TelegramCollector }   from "./sources/telegram.ts";
import type { RawTelegramMessage } from "./sources/telegram.ts";
import { extractJobInfo }      from "./extractor.ts";
import { normalizeJob }        from "./normalizer.ts";
import { validateJob, statusLabel } from "./validator.ts";
import { writeJobPostingsCsv, writeStagedPostingsCsv } from "./csv.ts";
import { dedupeHash }          from "./job-posting.ts";
import type { JobPosting }     from "./job-posting.ts";
import type { StagedPosting }  from "./job-posting.ts";
import { buildStagedPosting }  from "./staging.ts";
import { closeDb, finishCrawlRun, insertJobPosting, isDbEnabled, startCrawlRun } from "./db.ts";
import type { ExecutionSummary, MessageLogger } from "./logger.ts";
import "dotenv/config"; //untuk mengambil env
import { MediaDownloader }   from "./media/media-downloader.ts";
import { MediaRegistry }     from "./media/media-registry.ts";
import { validateMediaFile } from "./media/media-validator.ts";
import { runOcr, skipOcr, initOcr, disposeOcr } from "./ocr/ocr-service.ts";
import { combineTexts }      from "./media/text-combiner.ts";
import { groupIntoUnits }    from "./media/album-grouping.ts";
import { GeminiClient }      from "./ai/gemini-client.ts";
import { GeminiRegistry }    from "./ai/gemini-registry.ts";
import { GeminiService, GeminiUsageTracker } from "./ai/gemini-service.ts";
import { AuditWriter }       from "./ai/audit-writer.ts";
import { assessQuality }     from "./extraction/quality-assessor.ts";
import { applyAiResult, aiConflictsAffectStatus } from "./extraction/apply-ai-result.ts";
import type { ProcessedMedia } from "./extraction/extraction-types.ts";
import { TelegramClient } from "telegram";
import { Deduplicator } from "./deduplicator.ts";
import { RunDuplicateTracker, postingIdentity } from "./duplicate-detector.ts";

// ---------------------------------------------------------------------------
// Lock — cegah dua proses jalan bersamaan
// ---------------------------------------------------------------------------

import { unlinkSync }   from "node:fs";
import { acquireLock, releaseLock, DEFAULT_LOCK_FILE } from "./crawler-lock.ts";

const LOCK_FILE = DEFAULT_LOCK_FILE;
/**
 * ID crawl run yang sedang berjalan. Disimpan di level modul supaya handler
 * error tak tertangani bisa menutup run dengan status `failed` — kalau tidak,
 * run menggantung di status `running` sampai worker memulihkannya.
 */
let activeCrawlRunId: number | null = null;
/** Simpan checkpoint setiap N pesan berhasil diproses. */
const CHECKPOINT_SAVE_INTERVAL =
  parseInt(process.env.CHECKPOINT_SAVE_INTERVAL ?? "10", 10);

// ---------------------------------------------------------------------------
// Proses download + OCR untuk SATU pesan (dipakai untuk pesan tunggal
// maupun untuk tiap anggota album — lihat groupIntoUnits()).
//
// Mengembalikan ProcessedMedia: path gambar + hasil OCR. Path gambar wajib
// dikembalikan karena Gemini Vision membaca file asli, bukan teks OCR.
// ---------------------------------------------------------------------------

async function processMediaForMessage(
  raw: RawTelegramMessage,
  mediaRegistry: MediaRegistry,
  mediaDownloader: MediaDownloader,
  msgLog: MessageLogger
): Promise<ProcessedMedia | null> {
  const cached = mediaRegistry.get(raw.channelUsername, raw.messageId);

  if (cached?.ocrResult) {
    msgLog.debug("orchestrator", "OCR dari cache, download dan OCR dilewati.");
    return {
      messageId:     raw.messageId,
      mediaId:       cached.ocrResult.mediaId,
      filePath:      cached.filePath,
      mimeType:      cached.ocrResult.mediaMimeType,
      ocrText:       cached.ocrResult.ocrText,
      ocrStatus:     cached.ocrResult.ocrStatus,
      ocrConfidence: cached.ocrResult.ocrConfidence,
      ocrEngine:     cached.ocrResult.ocrEngine,
    };
  }

  let downloaded: { filePath: string; mimeType: string; mediaId: string } | null = null;

  try {
    const downloadResult = await mediaDownloader.downloadPhoto(
      raw.apiMessage,
      raw.channelUsername
    );

    if (!downloadResult) return null;

    downloaded = {
      filePath: downloadResult.filePath,
      mimeType: downloadResult.mediaInfo.mimeType,
      mediaId:  downloadResult.mediaInfo.mediaId,
    };

    const mediaValidation = await validateMediaFile(
      downloadResult.filePath,
      downloadResult.mediaInfo.mimeType
    );

    if (!mediaValidation.valid) {
      skipOcr(downloadResult.mediaInfo, mediaValidation.reason ?? "invalid");
      return null;
    }

  const ocrResult = await runOcr(downloadResult.filePath, downloadResult.mediaInfo);

    if (ocrResult.ocrStatus !== "success") {
      msgLog.warn("orchestrator", `OCR ${ocrResult.ocrStatus}, entry tidak disimpan ke registry.`, {
        ocrStatus:     ocrResult.ocrStatus,
        ocrConfidence: ocrResult.ocrConfidence,
        failureReason: ocrResult.failureReason,
      });
    }

    if (ocrResult.ocrStatus === "success") {
      mediaRegistry.set({
        messageId:       raw.messageId,
        channelUsername: raw.channelUsername,
        filePath:        downloadResult.filePath,
        ocrResult,
        processedAt:     new Date().toISOString(),
      });
    }

    // Gambar tetap dikembalikan walau OCR gagal — Gemini masih bisa membacanya.
    return {
      messageId:     raw.messageId,
      mediaId:       ocrResult.mediaId,
      filePath:      downloadResult.filePath,
      mimeType:      ocrResult.mediaMimeType,
      ocrText:       ocrResult.ocrText,
      ocrStatus:     ocrResult.ocrStatus,
      ocrConfidence: ocrResult.ocrConfidence,
      ocrEngine:     ocrResult.ocrEngine,
      failureReason: ocrResult.failureReason,
    };

  } catch (ocrErr) {
    msgLog.warn("orchestrator", "OCR gagal, lanjut dengan teks Telegram.", {
      error: ocrErr instanceof Error ? ocrErr.message : String(ocrErr),
    });
    // Gambar tetap dikembalikan — Gemini masih bisa membacanya.
    if (downloaded) {
      return {
        messageId:     raw.messageId,
        mediaId:       downloaded.mediaId,
        filePath:      downloaded.filePath,
        mimeType:      downloaded.mimeType,
        ocrText:       null,
        ocrStatus:     "failed",
        ocrConfidence: null,
        ocrEngine:     "paddle",
        failureReason: ocrErr instanceof Error ? ocrErr.message : String(ocrErr),
      };
    }
    return null;
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

/**
 * Flag CLI untuk keluaran CSV.
 *
 * Default: CSV tetap ditulis (lowongan + antrean kurasi), supaya tidak ada
 * output harian yang hilang. Setelah CMS siap, CSV jadi opsional:
 *   npm run crawl -- --no-csv   -> CSV dimatikan, hanya PostgreSQL
 *   npm run crawl -- --csv      -> CSV dipaksa (perilaku default, eksplisit)
 */
function isCsvEnabled(): boolean {
  if (process.argv.includes("--no-csv")) return false;
  return true;
}

async function main(): Promise<void> {
  //  Lock 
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
    // "exit" harus synchronous — gunakan fs.unlinkSync
  process.on("exit", () => {
    try {
      unlinkSync(LOCK_FILE);
    } catch { /* sudah tidak ada, tidak masalah */ }
  });
  process.on("SIGINT",  async () => { await cleanup(); process.exit(0); });
  process.on("SIGTERM", async () => { await cleanup(); process.exit(0); });

  const startTime = new Date();

  //  Config 
  let config;
  try {
    config = await loadConfig();
  } catch (err) {
    console.error("[orchestrator] Gagal load config:", (err as Error).message);
    await releaseLock();
    process.exit(1);
  }

  //  Logger 
  const log = createLogger({
    logFile:  `logs/crawler-${startTime.toISOString().slice(0, 10)}.log`,
    minLevel: (process.env.LOG_LEVEL as "DEBUG" | "INFO" | undefined) ?? "INFO",
  });

  log.info("orchestrator", "Crawler dimulai.", {
    activeChannels: config.channels.filter((c) => c.active).length,
    totalChannels:  config.channels.length,
  });

  //  Checkpoint 
  const checkpoint = new CheckpointManager(config.storage.checkpointFile);
  try {
    await checkpoint.load();
    log.info("orchestrator", "Checkpoint dimuat.", checkpoint.summary());
  } catch (err) {
    log.fatal("orchestrator", "Gagal load checkpoint.", err);
    await releaseLock();
    process.exit(1);
  }

    //  Deduplicator 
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

  //  Telegram Collector 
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
  const mediaRegistry = new MediaRegistry(
    process.env.MEDIA_REGISTRY_FILE ?? "data/media-registry.json"
  );
  await mediaRegistry.load();
  log.info("orchestrator", "Media registry dimuat.", { entries: mediaRegistry.size });

  try {
    const engineName = await initOcr();
    log.info("orchestrator", "Engine OCR siap.", { engine: engineName });
  } catch (err) {
    // OCR mati bukan kondisi fatal: semua media jadi ocrStatus="failed",
    // tapi Gemini Vision membaca gambar aslinya (TDD §6.5). Crawl tetap jalan.
    log.warn("orchestrator", "Engine OCR gagal diinisialisasi. Lanjut tanpa OCR.", {
      errorCode:    (err as Error).name,
      errorDetails: (err as Error).message,
    });
  }

  //  Gemini Vision (opsional — aktif hanya bila dikonfigurasi)
  const geminiEnabled = config.gemini.enabled && config.gemini.mode !== "disabled";
  let geminiService: GeminiService | null = null;
  let geminiRegistry: GeminiRegistry | null = null;
  const auditWriter = new AuditWriter(config.gemini.auditFile, config.gemini.auditEnabled);

  if (geminiEnabled) {
    geminiRegistry = new GeminiRegistry(config.gemini.registryFile);
    await geminiRegistry.load();

    const usage = new GeminiUsageTracker(config.gemini.usageFile);
    await usage.load();

    const geminiClient = new GeminiClient({
      apiKey:    config.gemini.apiKey,
      model:     config.gemini.model,
      timeoutMs: config.gemini.timeoutMs,
    }, log);

    geminiService = new GeminiService(
      {
        enabled:                 true,
        mode:                    config.gemini.mode,
        model:                   config.gemini.model,
        timeoutMs:               config.gemini.timeoutMs,
        maxRetries:              config.gemini.maxRetries,
        retryBaseDelayMs:        config.gemini.retryBaseDelayMs,
        maxRequestsPerRun:       config.gemini.maxRequestsPerRun,
        maxRequestsPerDay:       config.gemini.maxRequestsPerDay,
        cacheEnabled:            config.gemini.cacheEnabled,
        circuitBreakerThreshold: config.gemini.circuitBreakerThreshold,
      },
      geminiClient,
      geminiRegistry,
      usage,
      log
    );

    log.info("orchestrator", "Gemini Vision siap.", {
      mode:  config.gemini.mode,
      model: config.gemini.model,
    });
  } else {
    log.info("orchestrator", "Gemini Vision nonaktif — pipeline berjalan tanpa AI.");
  }

  //  Counters
  const counters = {
    channelsProcessed: 0,
    messagesRetrieved: 0,
    messagesProcessed: 0,
    accepted:          0,
    review:            0,
    rejected:          0,
    duplicates:        0,
    failed:            0,
    geminiCalled:      0,
    geminiSucceeded:   0,
    geminiFailed:      0,
    geminiSkipped:     0,
    geminiCacheHit:    0,
    geminiConflicts:   0,
    geminiFieldsAdded: 0,
  };


  // Tampung hasil accepted untuk ditulis ke CSV
  const acceptedRows: JobPosting[] = [];

  // Persistensi staging (Tahap E): baris untuk tabel raw_job_postings.
  // acceptedRows -> CSV lowongan, stagedRows -> DB, reviewCsvRows -> CSV antrean kurasi.
  const stagedRows: StagedPosting[] = [];
  const reviewCsvRows: StagedPosting[] = [];

  // Crawl run dicatat di tabel crawl_runs kalau DATABASE_URL diisi.
  const dbEnabled = isDbEnabled();
  let crawlRunId: number | null = null;
  if (dbEnabled) {
    try {
      crawlRunId = await startCrawlRun("telegram");
      activeCrawlRunId = crawlRunId;
      log.info("orchestrator", "Crawl run dicatat di database.", { crawlRunId });
    } catch (err) {
      log.error("orchestrator", "Gagal membuat crawl_run — persistensi DB dilewati, crawl lanjut.", err);
    }
  }

  // Deduplikasi dalam run: poster identik dari channel berbeda dihitung satu
  // kali (T-7). Penyimpanannya di memori, hanya berlaku untuk run ini.
  const runDuplicates = new RunDuplicateTracker();

  //  Per-channel processing 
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

    // Kelompokkan pesan: album (groupedId sama) digabung jadi satu unit,
    // pesan biasa tetap jadi unit sendiri. Lihat album-grouping.ts.
    const units = groupIntoUnits(rawMessages);

    // Proses unit satu per satu — urut dari terlama ke terbaru
    let lastSuccessfulId = checkpoint.getLastMessageId(channel.username);
    let processedSinceSave = 0;

    for (const unit of units) {
      const msgLog = chLog.forMessage(unit.primary.messageId);
      processedSinceSave++;

      if (unit.members.length > 1) {
        msgLog.info("orchestrator", "Album terdeteksi, digabung jadi satu posting.", {
          groupedId: unit.primary.groupedId,
          memberIds: unit.members.map((m) => m.messageId),
        });
      }

      try {
        // Kumpulkan teks Telegram (biasanya cuma satu anggota yang punya
        // caption) dan hasil OCR dari SEMUA anggota album, urut messageId.
        const telegramTextParts: string[] = [];
        const ocrTextParts: string[] = [];
        const mediaList: ProcessedMedia[] = [];

        for (const member of unit.members) {
          const memberText = member.fullText ?? member.text ?? member.caption ?? null;
          if (memberText && !telegramTextParts.includes(memberText)) {
            telegramTextParts.push(memberText);
          }

          if (member.mediaType === "photo" || member.mediaType === "document") {
            const processed = await processMediaForMessage(
              member,
              mediaRegistry,
              mediaDownloader,
              msgLog
            );
            if (processed) {
              mediaList.push(processed);
              if (processed.ocrText) ocrTextParts.push(processed.ocrText);
            }
          }
        }

        const telegramText = telegramTextParts.length > 0 ? telegramTextParts.join("\n\n") : null;
        const ocrText      = ocrTextParts.length > 0 ? ocrTextParts.join("\n\n") : null;

        const combined = combineTexts(telegramText, ocrText);

        if (!combined) {
          msgLog.debug("orchestrator", "Posting tanpa teks, dilewati.");
          lastSuccessfulId = unit.lastMessageId;
          continue;
        }

        const text = combined.text;

        const extracted = extractJobInfo(text);

        let normalized = normalizeJob(extracted, text);

        //  Quality gate + Gemini Vision (bila aktif)
        let aiConflicts: string[] = [];
        let aiBlockingConflicts: string[] = [];

        // Hanya gambar yang dikirim ke Gemini — dokumen/PDF tidak.
        const imageMedia = mediaList.filter((m) => m.mimeType.startsWith("image/"));

        if (geminiService && imageMedia.length > 0) {
          const quality = assessQuality({
            media:           imageMedia,
            extracted,
            telegramText,
            ocrText,
            minOcrConfidence: config.gemini.minOcrConfidence,
            minTextLength:    config.gemini.minTextLength,
          });

          if (!quality.needed) {
            counters.geminiSkipped++;
            await auditWriter.write({
              event:      "gemini_skipped",
              timestamp:  new Date().toISOString(),
              channel:    channel.username,
              messageId:  unit.primary.messageId,
              groupedId:  unit.primary.groupedId ?? undefined,
              model:      config.gemini.model,
              mode:       config.gemini.mode,
              status:     "skipped",
              reason:     "quality_gate",
              routingReasons: quality.reasons,
            });
          } else {
            const outcome = await geminiService.extract({
              images: imageMedia.map((m) => ({
                filePath: m.filePath,
                mimeType: m.mimeType,
              })),
              telegramText,
              ocrText,
              combinedText:      text,
              initialExtraction: extracted,
              channelUsername:   channel.username,
              messageId:         unit.primary.messageId,
              groupedId:         unit.primary.groupedId ?? undefined,
            });

            if (outcome.status === "success") {
              counters.geminiSucceeded++;
              if (outcome.cacheHit) {
                counters.geminiCacheHit++;
              } else {
                counters.geminiCalled++;
              }

              const applied = applyAiResult({
                extracted,
                normalized,
                mode:       config.gemini.mode,
                extraction: outcome.extraction,
                rawText:    text,
              });

              normalized  = applied.normalized;
              aiConflicts = applied.conflicts;
              aiBlockingConflicts = applied.blockingConflicts;
              counters.geminiConflicts   += aiConflicts.length;
              counters.geminiFieldsAdded += applied.appliedFields.length;

              msgLog.debug("orchestrator", "Gemini selesai.", {
                mode:           config.gemini.mode,
                cacheHit:       outcome.cacheHit,
                fieldsRecovered: applied.appliedFields,
                conflicts:      applied.conflicts,
                blockingConflicts: applied.blockingConflicts,
              });

              await auditWriter.write({
                event:      "gemini_extraction_completed",
                timestamp:  new Date().toISOString(),
                channel:    channel.username,
                messageId:  unit.primary.messageId,
                groupedId:  unit.primary.groupedId ?? undefined,
                model:      outcome.model,
                mode:       config.gemini.mode,
                status:     "success",
                mediaHash:  outcome.mediaHash,
                latencyMs:  outcome.latencyMs,
                cacheHit:   outcome.cacheHit,
                routingReasons: quality.reasons,
                fieldsRecovered: applied.appliedFields,
                conflicts:  aiConflicts,
                blockingConflicts: applied.blockingConflicts,
                cosmeticConflicts: applied.cosmeticConflicts,
                invalidFields: outcome.invalidFields,
                violations: outcome.violations,
                inputTokens:  outcome.inputTokens,
                outputTokens: outcome.outputTokens,
              });
            } else if (outcome.status === "skipped") {
              counters.geminiSkipped++;
              await auditWriter.write({
                event:     "gemini_skipped",
                timestamp: new Date().toISOString(),
                channel:   channel.username,
                messageId: unit.primary.messageId,
                model:     config.gemini.model,
                mode:      config.gemini.mode,
                status:    "skipped",
                reason:    outcome.reason,
                routingReasons: quality.reasons,
              });
            } else {
              counters.geminiCalled++;
              counters.geminiFailed++;
              msgLog.warn("orchestrator", "Gemini gagal, lanjut dengan pipeline lama.", {
                errorCode: outcome.errorCode,
                reason:    outcome.errorMessage,
              });
              await auditWriter.write({
                event:        "gemini_extraction_failed",
                timestamp:    new Date().toISOString(),
                channel:      channel.username,
                messageId:    unit.primary.messageId,
                model:        config.gemini.model,
                mode:         config.gemini.mode,
                status:       "failed",
                mediaHash:    outcome.mediaHash,
                latencyMs:    outcome.latencyMs,
                errorCode:    outcome.errorCode,
                errorMessage: outcome.errorMessage,
                routingReasons: quality.reasons,
              });
            }
          }
        }

        //  Validate
        const validation = validateJob(normalized, text);

        // Konflik antara extractor dan Gemini → arahkan ke review.
        // Hanya mode `active`: di shadow/disabled hasil final harus identik baseline.
        // Hanya konflik BLOCKING yang menjatuhkan status; konflik kosmetik
        // (beda format nomor, judul superset) hanya dicatat (T-5).
        if (
          aiConflictsAffectStatus(config.gemini.mode, { blockingConflicts: aiBlockingConflicts }) &&
          validation.status === "accepted"
        ) {
          validation.status = "review";
          validation.reasons = [
            ...validation.reasons,
            `Konflik AI: ${aiBlockingConflicts.join("; ")}`,
          ];
        }

        counters.messagesProcessed++;

        msgLog.debug("orchestrator", `Status: ${statusLabel(validation.status)}`, {
          jobTitle: normalized.jobTitle,
          category: normalized.category,
          reasons:  validation.reasons,
        });

        //  Deduplikasi dalam run (T-7): poster identik dari channel berbeda.
        // Berlaku untuk semua status, bukan hanya `accepted` — posting kembar
        // tidak perlu dua kali masuk antrean kurasi.
        const identity = postingIdentity({
          jobTitle:     normalized.jobTitle,
          companyName:  normalized.companyName,
          locationCity: normalized.locationCity,
          applyContact: normalized.applyContact,
        });
        const duplicate = runDuplicates.register(
          identity,
          `${channel.username}:${unit.primary.messageId}`
        );
        if (duplicate.isDuplicate) {
          msgLog.debug("orchestrator", "Duplikat dalam run, dilewati.", {
            duplicateOf: duplicate.duplicateOf,
          });
          counters.duplicates++;
          lastSuccessfulId = unit.lastMessageId;
          continue;
        }

          //  Deduplikasi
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
              lastSuccessfulId = unit.lastMessageId;
              continue;
            }

            deduplicator.add(hash);

            const posting: JobPosting = {
              source:            "telegram",
              source_url:        unit.primary.sourceUrl,
              source_post_id:    String(unit.primary.messageId),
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
              posted_at:         unit.primary.messageDate.toISOString(),
              crawled_at:        new Date().toISOString(),
            };

            acceptedRows.push(posting);
            counters.accepted++;

            // Baris accepted juga masuk staging: kurator tetap yang memutuskan
            // lowongan mana yang layak tayang.
            stagedRows.push({
              ...posting,
              review_status:  "pending",
              review_reasons: validation.reasons,
            });
          }
        }

        const stagingMeta = {
          sourceUrl:  unit.primary.sourceUrl,
          messageId:  unit.primary.messageId,
          messageDate: unit.primary.messageDate,
        };

        if (validation.status === "review") {
          counters.review++;
          chLog.info("orchestrator", "Masuk review.", {
            messageId: unit.primary.messageId,
            reasons:   validation.reasons,
            // Teks mentah tidak boleh masuk log (aturan privasi).
          });

          const staged = buildStagedPosting(normalized, stagingMeta, "review", validation.reasons);
          stagedRows.push(staged);
          reviewCsvRows.push(staged);
        }

        if (validation.status === "rejected") {
          counters.rejected++;
          // Alasan rejected dicatat di log (E3) supaya posting yang ditolak
          // bisa ditelusuri tanpa harus parses file output.
          chLog.info("orchestrator", "Ditolak validator.", {
            messageId: unit.primary.messageId,
            reasons:   validation.reasons,
          });

          // Rejected tidak masuk database (antrean kurator tidak perlu menampung
          // posting yang sudah ditolak), tapi tetap ditulis ke CSV review.
          reviewCsvRows.push(
            buildStagedPosting(normalized, stagingMeta, "rejected", validation.reasons)
          );
        }

        lastSuccessfulId = unit.lastMessageId;

      } catch (err) {
        counters.failed++;
        msgLog.error(
          "orchestrator",
          "Gagal memproses posting. Checkpoint tetap maju.",
          err
        );
        // Tetap majukan — unit yang error tidak perlu diulang
        lastSuccessfulId   = unit.lastMessageId;
        processedSinceSave++;
      }

       //  Simpan checkpoint berkala 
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
          // Lanjut — checkpoint akhir channel tetap akan dicoba
        }
      }
    } // end for units

    try {
      await mediaRegistry.flush();
    } catch (err) {
      chLog.error("orchestrator", "Gagal simpan media registry.", err);
    }

    // Simpan checkpoint per channel setelah semua unit selesai
    if (lastSuccessfulId > checkpoint.getLastMessageId(channel.username)) {
      try {
        await checkpoint.commit(channel.username, lastSuccessfulId);
        chLog.info("orchestrator", `Checkpoint disimpan: ${lastSuccessfulId}`);
      } catch (err) {
        chLog.error("orchestrator", "Gagal simpan checkpoint.", err);
        // Data tetap ditulis ke CSV — hanya checkpoint yang gagal
      }
    } else if (checkpoint.has(channel.username)) {
      // Channel tanpa pesan baru: perbarui `updatedAt` supaya tidak terlihat
      // tertinggal di tanggal pesan terakhir (C4).
      try {
        checkpoint.touch(channel.username);
        await checkpoint.save();
      } catch (err) {
        chLog.error("orchestrator", "Gagal memperbarui timestamp checkpoint.", err);
      }
    }
  } // end for activeChannels

  //  Disconnect Telegram 
  await collector.disconnect();

  //  Tulis CSV
  const csvEnabled = isCsvEnabled();
  if (!csvEnabled) {
    log.info("orchestrator", "CSV dimatikan (--no-csv) — hasil hanya disimpan ke database.");
  }
  if (csvEnabled && acceptedRows.length > 0) {
    const date      = startTime.toISOString().slice(0, 10).replace(/-/g, "");
    const outputPath = `${config.storage.csvOutputDir}/jobs-${date}.csv`;

    try {
      const writtenPath = await writeJobPostingsCsv(acceptedRows, outputPath);
      log.info("orchestrator", `CSV ditulis: ${writtenPath}`, {
        rowCount: acceptedRows.length,
      });
    } catch (err) {
      log.error("orchestrator", "Gagal tulis CSV.", err);
    }
  } else if (csvEnabled) {
    log.info("orchestrator", "Tidak ada data accepted — CSV tidak dibuat.");
  }

  //  Tulis CSV antrean kurasi (review + rejected)
  if (csvEnabled && reviewCsvRows.length > 0) {
    const date      = startTime.toISOString().slice(0, 10).replace(/-/g, "");
    const reviewPath = `${config.storage.csvOutputDir}/jobs-${date}-review.csv`;

    try {
      const writtenPath = await writeStagedPostingsCsv(reviewCsvRows, reviewPath);
      log.info("orchestrator", `CSV review ditulis: ${writtenPath}`, {
        rowCount: reviewCsvRows.length,
      });
    } catch (err) {
      log.error("orchestrator", "Gagal tulis CSV review.", err);
    }
  }

  //  Simpan staging ke database (Tahap E)
  let itemsNew = 0;
  let itemsDuplicate = 0;
  if (dbEnabled && crawlRunId !== null && stagedRows.length > 0) {
    for (const row of stagedRows) {
      try {
        // `insertJobPosting` mengembalikan false bila dedupe_hash sudah ada,
        // jadi jumlah baru/duplikat dihitung dari hasil insert yang sebenarnya.
        if (await insertJobPosting(row, crawlRunId)) itemsNew++;
        else itemsDuplicate++;
      } catch (err) {
        log.error("orchestrator", "Gagal menyimpan baris staging.", err, {
          sourcePostId: row.source_post_id,
        });
      }
    }
    log.info("orchestrator", "Staging disimpan ke database.", {
      persisted: itemsNew,
      duplicates: itemsDuplicate,
      total: stagedRows.length,
    });
  }

    //  Flush deduplicator
  try {
    await deduplicator.flush();
    log.info("orchestrator", "Deduplicator disimpan.", { totalHashes: deduplicator.size });
  } catch (err) {
    log.error("orchestrator", "Gagal simpan deduplicator.", err);
  }

  //  Flush Gemini registry (cache hasil AI)
  if (geminiRegistry) {
    try {
      await geminiRegistry.flush();
      log.info("orchestrator", "Gemini registry disimpan.", { entries: geminiRegistry.size });
    } catch (err) {
      log.error("orchestrator", "Gagal simpan Gemini registry.", err);
    }
  }

  //  Summary 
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

  //  Tutup crawl run di database (status terminal + angka item)
  if (crawlRunId !== null) {
    try {
      await finishCrawlRun(crawlRunId, {
        status:        hasError ? "failed" : "success",
        itemsFound:    counters.messagesProcessed,
        itemsNew:      itemsNew,
        itemsDuplicate: itemsDuplicate + counters.duplicates,
        // Pesan error ke user tidak boleh membocorkan detail internal,
        // jadi yang disimpan hanya ringkasan jumlah kegagalan.
        errorMessage:  hasError ? `${counters.failed} unit gagal diproses` : undefined,
      });
      log.info("orchestrator", "Crawl run ditutup.", { crawlRunId, status: summary.status });
    } catch (err) {
      log.error("orchestrator", "Gagal menutup crawl_run.", err, { crawlRunId });
    }
  }

  //  Tutup koneksi database sebelum proses keluar
  try {
    await closeDb();
  } catch (err) {
    log.error("orchestrator", "Gagal menutup koneksi database.", err);
  }

  // Print ringkasan ke console agar mudah dibaca
  console.log("\n Ringkasan Eksekusi ");
  console.log(`  Channel diproses : ${counters.channelsProcessed}`);
  console.log(`  Pesan ditemukan  : ${counters.messagesRetrieved}`);
  console.log(`  Pesan diproses   : ${counters.messagesProcessed}`);
  console.log(`  Accepted         : ${counters.accepted}`);
  console.log(`  Review           : ${counters.review}`);
  console.log(`  Rejected         : ${counters.rejected}`);
  console.log(`  Duplikat         : ${counters.duplicates}`);
  console.log(`  Gagal            : ${counters.failed}`);
  console.log(`  Gemini dipanggil : ${counters.geminiCalled}`);
  console.log(`  Gemini sukses    : ${counters.geminiSucceeded} (cache hit: ${counters.geminiCacheHit})`);
  console.log(`  Gemini gagal     : ${counters.geminiFailed}`);
  console.log(`  Gemini dilewati  : ${counters.geminiSkipped}`);
  console.log(`  Konflik AI       : ${counters.geminiConflicts}`);
  console.log(`  Field ditambah AI: ${counters.geminiFieldsAdded}`);
  console.log(`  Status           : ${summary.status}`);
  console.log(`  Durasi           : ${endTime.getTime() - startTime.getTime()}ms`);
  console.log("\n");

  await releaseLock();
  process.exit(hasError ? 1 : 0);
}

//  Run
main().catch(async (err) => {
  console.error("[orchestrator] Error tidak tertangani:", err);

  // Tutup crawl run yang masih menggantung sebagai `failed`.
  if (activeCrawlRunId !== null) {
    try {
      await finishCrawlRun(activeCrawlRunId, {
        status:        "failed",
        itemsFound:    0,
        itemsNew:      0,
        itemsDuplicate: 0,
        errorMessage:  "Proses crawl berhenti karena error tak tertangani.",
      });
    } catch (dbErr) {
      console.error("[orchestrator] Gagal menutup crawl_run:", dbErr);
    }
  }

  try {
    await closeDb();
  } catch (dbErr) {
    console.error("[orchestrator] Gagal menutup koneksi database:", dbErr);
  }

  await releaseLock();
  process.exit(1);
});