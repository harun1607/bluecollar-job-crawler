/**
 * Uji pipeline Gemini Vision (quality gate, validasi respons, rekonsiliasi,
 * cache, quota guard, dan fallback). Tidak ada panggilan network — client
 * Gemini diganti dengan stub.
 *
 * Jalankan: npx tsx scripts/test-gemini-pipeline.ts
 */

import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { assessQuality } from "../src/extraction/quality-assessor.ts";
import { reconcileFields } from "../src/extraction/field-reconciler.ts";
import { applyAiResult, aiConflictsAffectStatus } from "../src/extraction/apply-ai-result.ts";
import { normalizeJob } from "../src/normalizer.ts";
import { validateGeminiResponse } from "../src/ai/gemini-response-validator.ts";
import {
  buildCacheKey,
  GeminiRegistry,
  hashBytes,
} from "../src/ai/gemini-registry.ts";
import { GeminiService, GeminiUsageTracker, computeBackoffMs } from "../src/ai/gemini-service.ts";
import { classifyError, GeminiError } from "../src/ai/gemini-errors.ts";
import { GEMINI_PROMPT_VERSION, GEMINI_SCHEMA_VERSION } from "../src/ai/gemini-types.ts";
import type { AiLogger } from "../src/ai/gemini-types.ts";
import { GeminiClient } from "../src/ai/gemini-client.ts";
import type { ExtractedJob } from "../src/extractor.ts";

// ---------------------------------------------------------------------------
// Harness
// ---------------------------------------------------------------------------

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void | Promise<void>): Promise<void> {
  return (async () => {
    try {
      await fn();
      console.log(`  [PASS] ${name}`);
      passed++;
    } catch (err) {
      console.log(`  [FAIL] ${name}`);
      console.log(`         ${(err as Error).message}`);
      failed++;
    }
  })();
}

function makeExtracted(overrides: Partial<ExtractedJob> = {}): ExtractedJob {
  return {
    jobTitle: "Operator Produksi",
    companyName: "PT Contoh Industri",
    category: "produksi",
    employmentType: "full_time",
    locationCity: "Karawang",
    locationProvince: null,
    salaryMin: null,
    salaryMax: null,
    salaryPeriod: null,
    salaryText: null,
    requirements: null,
    applyContact: null,
    applicationDeadline: null,
    ...overrides,
  };
}

const IMAGE_MIME = "image/jpeg";

// ---------------------------------------------------------------------------
// Stub logger — menangkap entri log terstruktur dari modul src/ai/
// ---------------------------------------------------------------------------

interface CapturedLog {
  level:   string;
  module:  string;
  message: string;
  meta?:   Record<string, unknown>;
}

function makeLoggerStub(): { entries: CapturedLog[]; logger: AiLogger } {
  const entries: CapturedLog[] = [];
  const push = (level: string) =>
    (module: string, message: string, meta?: Record<string, unknown>) => {
      entries.push({ level, module, message, meta });
    };

  return {
    entries,
    logger: {
      debug: push("DEBUG"),
      info:  push("INFO"),
      warn:  push("WARN"),
      error: (module: string, message: string, _err?: unknown, meta?: Record<string, unknown>) => {
        entries.push({ level: "ERROR", module, message, meta });
      },
    },
  };
}

/** Respons Gemini minimal yang lolos validasi (tanpa field bermasalah). */
const VALID_GEMINI_RESPONSE = JSON.stringify({
  schema_version:    "1.0",
  extraction_status: "success",
  fields:            {},
  conflicts:         [],
  warnings:          [],
});

// ---------------------------------------------------------------------------
// Uji
// ---------------------------------------------------------------------------

async function run(): Promise<void> {
  console.log("\nUji Pipeline Gemini Vision\n");

  // Berkas gambar sementara — dipakai test yang harus sampai ke client.
  const tmpDir = await mkdtemp(path.join(tmpdir(), "gemini-test-"));
  const imagePath = path.join(tmpDir, "poster.jpg");
  await writeFile(imagePath, Buffer.from("fake-image-bytes"));

  // ── Quality gate (TDD §6.5) ─────────────────────────────────────────────

  await test("gambar jelas + extractor lengkap → Gemini tidak dipanggil", () => {
    const result = assessQuality({
      media: [{
        messageId: 1, mediaId: "m1", filePath: "a.jpg", mimeType: IMAGE_MIME,
        ocrText: "Posisi: Operator Produksi\nLokasi: Karawang",
        ocrStatus: "success", ocrConfidence: 92, ocrEngine: "paddle",
      }],
      extracted: makeExtracted(),
      telegramText: null,
      ocrText: "Posisi: Operator Produksi\nLokasi: Karawang",
      minOcrConfidence: 60,
      minTextLength: 20,
    });
    assert.equal(result.needed, false);
    assert.deepEqual(result.reasons, []);
  });

  await test("jobTitle kosong → Gemini dipanggil", () => {
    const result = assessQuality({
      media: [{
        messageId: 1, mediaId: "m1", filePath: "a.jpg", mimeType: IMAGE_MIME,
        ocrText: "Posisi: Operator Produksi\nLokasi: Karawang",
        ocrStatus: "success", ocrConfidence: 92, ocrEngine: "paddle",
      }],
      extracted: makeExtracted({ jobTitle: null }),
      telegramText: null,
      ocrText: "Posisi: Operator Produksi\nLokasi: Karawang",
      minOcrConfidence: 60,
      minTextLength: 20,
    });
    assert.equal(result.needed, true);
    assert.ok(result.reasons.some((r) => r.startsWith("missing_core_fields")));
  });

  await test("OCR gagal tapi gambar valid → Gemini dicoba", () => {
    const result = assessQuality({
      media: [{
        messageId: 1, mediaId: "m1", filePath: "a.jpg", mimeType: IMAGE_MIME,
        ocrText: null, ocrStatus: "failed", ocrConfidence: null, ocrEngine: "paddle",
        failureReason: "timeout",
      }],
      extracted: makeExtracted(),
      telegramText: null,
      ocrText: null,
      minOcrConfidence: 60,
      minTextLength: 20,
    });
    assert.equal(result.needed, true);
    assert.ok(result.reasons.includes("ocr_failed"));
  });

  await test("tidak ada gambar → Gemini tidak dipanggil", () => {
    const result = assessQuality({
      media: [],
      extracted: makeExtracted({ jobTitle: null, category: null }),
      telegramText: "Lowongan kerja",
      ocrText: null,
      minOcrConfidence: 60,
      minTextLength: 20,
    });
    assert.equal(result.needed, false);
  });

  await test("caption dan OCR berbeda kategori → source_conflict", () => {
    const result = assessQuality({
      media: [{
        messageId: 1, mediaId: "m1", filePath: "a.jpg", mimeType: IMAGE_MIME,
        ocrText: "Posisi: Barista\nLokasi: Jakarta",
        ocrStatus: "success", ocrConfidence: 90, ocrEngine: "paddle",
      }],
      extracted: makeExtracted(),
      telegramText: "Posisi: Driver Truk\nLokasi: Bandung",
      ocrText: "Posisi: Barista\nLokasi: Jakarta",
      minOcrConfidence: 60,
      minTextLength: 20,
    });
    assert.equal(result.needed, true);
    assert.ok(result.reasons.includes("source_conflict"));
  });

  await test("judul brand-only → Gemini dipanggil", () => {
    // Poster run 28 Des msg 14027: judul tertangkap sebagai nama brand,
    // posisi sebenarnya ada di baris berikutnya. Ekstraktor tidak bisa
    // memastikan, tapi Gemini Vision bisa membaca posternya.
    const posterText = "Dadar Beredar - Crew Outlet - Tangerang";
    const result = assessQuality({
      media: [{
        messageId: 1, mediaId: "m1", filePath: "a.jpg", mimeType: IMAGE_MIME,
        ocrText: posterText,
        ocrStatus: "success", ocrConfidence: 90, ocrEngine: "paddle",
      }],
      extracted: makeExtracted({ jobTitle: "Dadar Beredar", companyName: null }),
      telegramText: null,
      ocrText: posterText,
      minOcrConfidence: 60,
      minTextLength: 20,
    });
    assert.equal(result.needed, true);
    assert.ok(result.reasons.includes("brand_only_title"));
  });

  await test("poster multi-posisi → Gemini dipanggil", () => {
    // Poster run 28 Des msg 14028: beberapa posisi dalam satu poster.
    const posterText = "Posisi yang dibuka:\nServer\nCashier\nCook\nKirim lamaran ke WA";
    const result = assessQuality({
      media: [{
        messageId: 1, mediaId: "m1", filePath: "a.jpg", mimeType: IMAGE_MIME,
        ocrText: posterText,
        ocrStatus: "success", ocrConfidence: 90, ocrEngine: "paddle",
      }],
      extracted: makeExtracted({ jobTitle: "Server" }),
      telegramText: null,
      ocrText: posterText,
      minOcrConfidence: 60,
      minTextLength: 20,
    });
    assert.equal(result.needed, true);
    assert.ok(result.reasons.includes("multi_position"));
  });

  // ── Validasi respons (TDD §6.7) ─────────────────────────────────────────

  const context = {
    telegramText: null,
    ocrText: "Posisi: Operator Produksi\nLokasi: Karawang\nGaji: Rp 3.000.000 per bulan",
    combinedText: null,
  };

  await test("respons bukan JSON → ditolak", () => {
    const outcome = validateGeminiResponse("bukan json {", context);
    assert.equal(outcome.ok, false);
    assert.ok(outcome.violations.length > 0);
  });

  await test("enum tidak dikenal → field ditolak", () => {
    const outcome = validateGeminiResponse(JSON.stringify({
      schema_version: "1.0",
      extraction_status: "success",
      fields: {
        category: {
          value: "astronaut", evidence: "Posisi: Astronaut",
          source: "image", confidence: "high",
        },
      },
      conflicts: [], warnings: [],
    }), context);

    assert.equal(outcome.ok, true);
    assert.ok(outcome.invalidFields.includes("category"));
  });

  await test("nilai tanpa evidence → field ditolak", () => {
    const outcome = validateGeminiResponse(JSON.stringify({
      schema_version: "1.0",
      extraction_status: "success",
      fields: {
        jobTitle: {
          value: "Solder", evidence: null,
          source: "image", confidence: "high",
        },
      },
      conflicts: [], warnings: [],
    }), context);

    assert.equal(outcome.ok, true);
    assert.ok(outcome.invalidFields.includes("jobTitle"));
  });

  await test("nilai tidak didukung sumber → field ditolak", () => {
    const outcome = validateGeminiResponse(JSON.stringify({
      schema_version: "1.0",
      extraction_status: "success",
      fields: {
        companyName: {
          value: "PT tidak ada di poster", evidence: "PT tidak ada di poster",
          source: "image", confidence: "high",
        },
      },
      conflicts: [], warnings: [],
    }), context);

    assert.equal(outcome.ok, true);
    assert.ok(outcome.invalidFields.includes("companyName"));
  });

  await test("nilai valid dengan evidence → diterima", () => {
    const outcome = validateGeminiResponse(JSON.stringify({
      schema_version: "1.0",
      extraction_status: "success",
      fields: {
        jobTitle: {
          value: "Operator Produksi", evidence: "Posisi: Operator Produksi",
          source: "image", confidence: "high",
        },
        salaryMin: {
          value: 3000000, evidence: "Gaji: Rp 3.000.000",
          source: "image", confidence: "high",
        },
      },
      conflicts: [], warnings: [],
    }), context);

    assert.equal(outcome.ok, true);
    assert.deepEqual(outcome.invalidFields, []);
    assert.equal(outcome.extraction?.fields.jobTitle?.value, "Operator Produksi");
    assert.equal(outcome.extraction?.fields.salaryMin?.value, 3000000);
  });

  await test("field di luar schema diabaikan dan dicatat", () => {
    const outcome = validateGeminiResponse(JSON.stringify({
      schema_version: "1.0",
      extraction_status: "success",
      fields: {
        namaPemilik: { value: "Budi", evidence: "Budi", source: "image", confidence: "low" },
      },
      conflicts: [], warnings: [],
    }), context);

    assert.equal(outcome.ok, true);
    assert.ok(outcome.violations.some((v) => v.includes("namaPemilik")));
    assert.equal(outcome.extraction?.fields.namaPemilik, undefined);
  });

  // ── isSupported toleran (Tahap D1) ───────────────────────────────────────
  // Isi valid tapi ditolak karena urutan/pemisah berbeda dari sumber.

  const posterCtx = {
    telegramText: null,
    ocrText: [
      "Kualifikasi:",
      "Pria / wanita - Berusia maksimal 30 tahun - Pendidikan minimal SMK/Sederajat.",
      "- Memiliki Kendaraan - Jujur, Sopan, & Memiliki Komitmen",
    ].join("\n"),
    combinedText: null,
  };

  await test("nilai inferensi model (evidence dari poster, nilai bukan) → tetap ditolak", () => {
    // Kasus nyata casa-welle: model menyimpulkan kategori "konstruksi" dari
    // poster purchasing. Kutipan evidence-nya memang berasal dari poster,
    // tapi nilainya bukan kutipan sumber — tidak boleh lolos hanya karena
    // evidence-nya cocok fuzzy dengan sumber.
    const outcome = validateGeminiResponse(JSON.stringify({
      schema_version: "1.0",
      extraction_status: "success",
      fields: {
        category: {
          value: "konstruksi",
          evidence: "Purchasing Interior, material interior dan sipil, gambar kerja",
          source: "image", confidence: "high",
        },
      },
      conflicts: [], warnings: [],
    }), {
      telegramText: null,
      ocrText: [
        "Purchasing Interior",
        "Lokasi: Area Gading Serpong",
        "KUALIFIKASI",
        "Lulusan SMK atau S1 Desain Interior,",
        "Bisa membaca gambar kerja dan",
        "memahami material interior",
        "Memahami proses pembelian",
        "material interior dan sipil",
      ].join("\n"),
      combinedText: null,
    });

    assert.equal(outcome.ok, true);
    assert.ok(outcome.invalidFields.includes("category"));
  });

  await test("nilai requirements dengan 1 typo OCR → diterima (token overlap ≥ 60 %)", () => {
    // Kasus nyata run 28 Des: OCR menulis "bengalaman", model menulis "pengalaman".
    // Evidence = nilai penuh (bukan potongan), persis seperti keluaran model.
    const value = "Minimal D3/SMA sederajat, Mempunyai ijazah asli, Usia maksimal 33 tahun, "
                + "Penampilan Rapih dan Sopan, Mempunyai pengalaman 1th dibidang Yang sama, "
                + "Memiliki kendaraan minimal motor";

    const outcome = validateGeminiResponse(JSON.stringify({
      schema_version: "1.0",
      extraction_status: "success",
      fields: {
        requirements: {
          value, evidence: value,
          source: "image", confidence: "high",
        },
      },
      conflicts: [], warnings: [],
    }), {
      telegramText: null,
      ocrText: "Minimal D3/SMA sederajat, Mempunyai ijazah asli, Usia maksimal 33 tahun, "
             + "Penampilan Rapih dan Sopan, Mempunyai bengalaman 1th dibidang Yang sama, "
             + "Memiliki kendaraan minimal motor",
      combinedText: null,
    });

    assert.equal(outcome.ok, true);
    assert.deepEqual(outcome.invalidFields, []);
  });

  await test("nilai requirements dengan pemisah berbeda → diterima (token overlap tinggi)", () => {
    const value = [
      "Pria / wanita; Berusia maksimal 30 tahun; Pendidikan minimal SMK/Sederajat.;",
      "Memiliki Kendaraan; Jujur, Sopan, & Memiliki Komitmen",
    ].join(" ");

    const outcome = validateGeminiResponse(JSON.stringify({
      schema_version: "1.0",
      extraction_status: "success",
      fields: {
        requirements: {
          value, evidence: "Pria / wanita - Berusia maksimal 30 tahun",
          source: "image", confidence: "high",
        },
      },
      conflicts: [], warnings: [],
    }), posterCtx);

    assert.equal(outcome.ok, true);
    assert.deepEqual(outcome.invalidFields, []);
    assert.equal(outcome.extraction?.fields.requirements?.value, value);
  });

  await test("nilai dengan token inti tidak ada di sumber → tetap ditolak", () => {
    const outcome = validateGeminiResponse(JSON.stringify({
      schema_version: "1.0",
      extraction_status: "success",
      fields: {
        jobTitle: {
          value: "Operator Produksi Panel Surya", evidence: "Operator Produksi",
          source: "image", confidence: "high",
        },
      },
      conflicts: [], warnings: [],
    }), posterCtx);

    assert.equal(outcome.ok, true);
    assert.ok(outcome.invalidFields.includes("jobTitle"));
  });

  await test("nilai satu kata yang ada di sumber → diterima", () => {
    const outcome = validateGeminiResponse(JSON.stringify({
      schema_version: "1.0",
      extraction_status: "success",
      fields: {
        locationCity: {
          value: "Karawang", evidence: "Lokasi: Karawang",
          source: "image", confidence: "high",
        },
      },
      conflicts: [], warnings: [],
    }), {
      telegramText: null,
      ocrText: "Posisi: Operator Produksi\nLokasi: Karawang\nGaji: Rp 3.000.000",
      combinedText: null,
    });

    assert.equal(outcome.ok, true);
    assert.deepEqual(outcome.invalidFields, []);
  });

  await test("nilai requirements multi-baris (baris baru di sumber) → diterima", () => {
    const outcome = validateGeminiResponse(JSON.stringify({
      schema_version: "1.0",
      extraction_status: "success",
      fields: {
        requirements: {
          value: "Usia 22 - 30 tahun, Pendidikan Diploma, Tanpa pengalaman bekerja",
          evidence: "Usia 22 - 30 tahun\nPendidikan Diploma\nTanpa pengalaman bekerja",
          source: "image", confidence: "high",
        },
      },
      conflicts: [], warnings: [],
    }), {
      telegramText: null,
      ocrText: "Usia 22 - 30 tahun\nPendidikan Diploma\nTanpa pengalaman bekerja",
      combinedText: null,
    });

    assert.equal(outcome.ok, true);
    assert.deepEqual(outcome.invalidFields, []);
  });

  // ── Rekonsiliasi (TDD §6.8) ─────────────────────────────────────────────

  await test("extractor + Gemini sama → nilai extractor dipertahankan", () => {
    const extraction = {
      schemaVersion: "1.0",
      extractionStatus: "success" as const,
      fields: {
        jobTitle: { value: "Operator Produksi", evidence: "Posisi", source: "image" as const, confidence: "high" as const },
      },
      conflicts: [],
      warnings: [],
    };
    const result = reconcileFields(makeExtracted(), extraction);
    assert.equal(result.job.jobTitle, "Operator Produksi");
    assert.deepEqual(result.appliedFields, []);
    assert.deepEqual(result.conflicts, []);
    assert.deepEqual(result.agreedFields, ["jobTitle"]);
  });

  await test("extractor null + Gemini ada bukti → dipakai", () => {
    const extraction = {
      schemaVersion: "1.0",
      extractionStatus: "success" as const,
      fields: {
        requirements: { value: "Minimal SMA/SMK", evidence: "Pendidikan minimal SMA/SMK", source: "image" as const, confidence: "high" as const },
      },
      conflicts: [],
      warnings: [],
    };
    const result = reconcileFields(makeExtracted({ requirements: null }), extraction);
    assert.equal(result.job.requirements, "Minimal SMA/SMK");
    assert.deepEqual(result.appliedFields, ["requirements"]);
  });

  await test("mode shadow: konflik Gemini tidak mengubah status final", () => {
    // Shadow wajib menjaga hasil final sama dengan baseline (TDD §6.6).
    assert.equal(aiConflictsAffectStatus("shadow", { blockingConflicts: ["jobTitle: a vs b"] }), false);
    assert.equal(aiConflictsAffectStatus("disabled", { blockingConflicts: ["jobTitle: a vs b"] }), false);
  });

  await test("mode active: konflik Gemini memaksa status review", () => {
    assert.equal(aiConflictsAffectStatus("active", { blockingConflicts: ["jobTitle: a vs b"] }), true);
    assert.equal(aiConflictsAffectStatus("active", { blockingConflicts: [] }), false);
  });

  // ── A4: konflik kosmetik vs blocking (T-5) ──────────────────────────────
  // Sumber temuan: 9 konflik run 28 Des, hanya 2 yang benar-benar mengubah
  // isi posting. Konflik kosmetik tidak boleh menjatuhkan status ke review.

  await test("A4: nomor HP beda format → konflik kosmetik, tidak memblokir", () => {
    const extraction = {
      schemaVersion: "1.0",
      extractionStatus: "success" as const,
      fields: {
        applyContact: { value: "085210064550", evidence: "Hubungi 085210064550", source: "image" as const, confidence: "high" as const },
      },
      conflicts: [],
      warnings: [],
    };
    const result = reconcileFields(makeExtracted({ applyContact: "+6285210064550" }), extraction);
    assert.equal(result.conflicts.length, 1);
    assert.deepEqual(result.blockingConflicts, []);
    assert.equal(result.cosmeticConflicts.length, 1);
    assert.equal(aiConflictsAffectStatus("active", result), false);
  });

  await test("A4: kontak superset (email vs email+telepon) → konflik kosmetik", () => {
    // Kasus nyata run 28 Des: poster mencantumkan email + telepon, extractor
    // hanya menangkap email. Kontak sama, bukan kontak yang berbeda.
    const extraction = {
      schemaVersion: "1.0",
      extractionStatus: "success" as const,
      fields: {
        applyContact: { value: "heri.markos@citraasribuana.com / 0812 7608 9090", evidence: "heri.markos@citraasribuana.com / 0812 7608 9090", source: "image" as const, confidence: "high" as const },
      },
      conflicts: [],
      warnings: [],
    };
    const result = reconcileFields(makeExtracted({ applyContact: "heri.markos@citraasribuana.com" }), extraction);
    assert.equal(result.conflicts.length, 1);
    assert.deepEqual(result.blockingConflicts, []);
    assert.equal(result.cosmeticConflicts.length, 1);
  });

  await test("A4: kontak berbeda (email vs telepon lain) → konflik blocking", () => {
    const extraction = {
      schemaVersion: "1.0",
      extractionStatus: "success" as const,
      fields: {
        applyContact: { value: "0812 9999 0000", evidence: "0812 9999 0000", source: "image" as const, confidence: "high" as const },
      },
      conflicts: [],
      warnings: [],
    };
    const result = reconcileFields(makeExtracted({ applyContact: "heri.markos@citraasribuana.com" }), extraction);
    assert.ok(result.blockingConflicts.length > 0);
  });

  await test("A4: judul superset → konflik kosmetik, tidak memblokir", () => {
    const extraction = {
      schemaVersion: "1.0",
      extractionStatus: "success" as const,
      fields: {
        jobTitle: { value: "Direct Sales / Sales Promotor / Sales Marketing", evidence: "Direct Sales", source: "image" as const, confidence: "high" as const },
      },
      conflicts: [],
      warnings: [],
    };
    const result = reconcileFields(makeExtracted({ jobTitle: "Direct Sales" }), extraction);
    assert.equal(result.conflicts.length, 1);
    assert.deepEqual(result.blockingConflicts, []);
    assert.equal(aiConflictsAffectStatus("active", result), false);
  });

  await test("A4: satuan gaji berbeda (month vs day) → konflik blocking", () => {
    const extraction = {
      schemaVersion: "1.0",
      extractionStatus: "success" as const,
      fields: {
        salaryPeriod: { value: "day", evidence: "170.000/hari", source: "image" as const, confidence: "high" as const },
      },
      conflicts: [],
      warnings: [],
    };
    const result = reconcileFields(makeExtracted({ salaryPeriod: "month" }), extraction);
    assert.equal(result.blockingConflicts.length, 1);
    assert.equal(aiConflictsAffectStatus("active", result), true);
  });

  await test("A4: kota berbeda → konflik blocking", () => {
    const extraction = {
      schemaVersion: "1.0",
      extractionStatus: "success" as const,
      fields: {
        locationCity: { value: "Jabodetabek", evidence: "Jabodetabek", source: "image" as const, confidence: "high" as const },
      },
      conflicts: [],
      warnings: [],
    };
    const result = reconcileFields(makeExtracted({ locationCity: "Berbagai Wilayah" }), extraction);
    assert.equal(result.blockingConflicts.length, 1);
    assert.equal(aiConflictsAffectStatus("active", result), true);
  });

  await test("extractor dan Gemini berbeda → conflict, tidak overwrite", () => {
    const extraction = {
      schemaVersion: "1.0",
      extractionStatus: "success" as const,
      fields: {
        locationCity: { value: "Bekasi", evidence: "Penempatan: Bekasi", source: "image" as const, confidence: "high" as const },
      },
      conflicts: [],
      warnings: [],
    };
    const result = reconcileFields(makeExtracted({ locationCity: "Karawang" }), extraction);
    assert.equal(result.job.locationCity, "Karawang");
    assert.equal(result.conflicts.length, 1);
    assert.ok(result.conflicts[0].includes("locationCity"));
  });

  await test("Gemini null → hasil extractor dipertahankan", () => {
    const extraction = {
      schemaVersion: "1.0",
      extractionStatus: "success" as const,
      fields: {
        companyName: { value: null, evidence: null, source: "none" as const, confidence: "none" as const },
      },
      conflicts: [],
      warnings: [],
    };
    const result = reconcileFields(makeExtracted(), extraction);
    assert.equal(result.job.companyName, "PT Contoh Industri");
    assert.deepEqual(result.appliedFields, []);
  });

  // ── Rekonsiliasi: aturan "terbukti salah" (TDD §Phase 5) ───────────────

  await test("nilai extractor terbukti salah (tidak ada di sumber) → dikoreksi Gemini", () => {
    const extraction = {
      schemaVersion: "1.0",
      extractionStatus: "success" as const,
      fields: {
        companyName: { value: "PT Maju Bersama", evidence: "PT Maju Bersama", source: "image" as const, confidence: "high" as const },
      },
      conflicts: [],
      warnings: [],
    };
    // Sumber hanya menyebut "PT Maju Bersama Logistik"; nilai extractor
    // ("PT Contoh Industri") tidak ada di sumber → terbukti salah.
    const source = "Posisi: Driver\nPerusahaan: PT Maju Bersama Logistik";
    const result = reconcileFields(makeExtracted(), extraction, source);
    assert.equal(result.job.companyName, "PT Maju Bersama");
    assert.deepEqual(result.appliedFields, ["companyName"]);
    assert.deepEqual(result.conflicts, []);
  });

  await test("nilai extractor didukung sumber tapi berbeda → tetap conflict", () => {
    const extraction = {
      schemaVersion: "1.0",
      extractionStatus: "success" as const,
      fields: {
        locationCity: { value: "Bekasi", evidence: "Penempatan: Bekasi", source: "image" as const, confidence: "high" as const },
      },
      conflicts: [],
      warnings: [],
    };
    const source = "Penempatan: Karawang\nKantor: Bekasi";
    const result = reconcileFields(makeExtracted({ locationCity: "Karawang" }), extraction, source);
    assert.equal(result.job.locationCity, "Karawang");
    assert.equal(result.conflicts.length, 1);
  });

  await test("nilai Gemini tidak didukung sumber → tidak menimpa nilai extractor", () => {
    const extraction = {
      schemaVersion: "1.0",
      extractionStatus: "success" as const,
      fields: {
        companyName: { value: "PT Karana Jaya", evidence: "PT Karana Jaya", source: "image" as const, confidence: "high" as const },
      },
      conflicts: [],
      warnings: [],
    };
    const source = "Perusahaan: PT Contoh Industri";
    const result = reconcileFields(makeExtracted(), extraction, source);
    assert.equal(result.job.companyName, "PT Contoh Industri");
    assert.equal(result.conflicts.length, 1);
  });

  await test("perbandingan nilai mengabaikan tanda baca → bukan conflict", () => {
    const extraction = {
      schemaVersion: "1.0",
      extractionStatus: "success" as const,
      fields: {
        requirements: { value: "Usia 25 - 35", evidence: "Usia 25 - 35", source: "image" as const, confidence: "high" as const },
      },
      conflicts: [],
      warnings: [],
    };
    const result = reconcileFields(
      makeExtracted({ requirements: "Usia 25-35" }),
      extraction
    );
    assert.deepEqual(result.conflicts, []);
    assert.deepEqual(result.agreedFields, ["requirements"]);
  });

  // ── Enum toleran terhadap ejaan lain (ADR-14) ───────────────────────────

  await test("enum alias: 'F&B' dipetakan ke fnb", () => {
    const outcome = validateGeminiResponse(JSON.stringify({
      schema_version: "1.0",
      extraction_status: "success",
      fields: {
        category: { value: "F&B", evidence: "Restaurant Crew", source: "image", confidence: "high" },
      },
      conflicts: [], warnings: [],
    }), { telegramText: null, ocrText: "Restaurant Crew (Jakarta Pusat)", combinedText: null });

    assert.equal(outcome.extraction?.fields.category?.value, "fnb");
  });

  await test("enum alias: 'Full Time' dipetakan ke full_time", () => {
    const outcome = validateGeminiResponse(JSON.stringify({
      schema_version: "1.0",
      extraction_status: "success",
      fields: {
        employmentType: { value: "Full Time", evidence: "Full-Time", source: "image", confidence: "high" },
      },
      conflicts: [], warnings: [],
    }), { telegramText: null, ocrText: "Status: Full-Time (Onsite)", combinedText: null });

    assert.equal(outcome.extraction?.fields.employmentType?.value, "full_time");
  });

  await test("enum di luar alias tetap ditolak", () => {
    const outcome = validateGeminiResponse(JSON.stringify({
      schema_version: "1.0",
      extraction_status: "success",
      fields: {
        category: { value: "Teknisi Listrik", evidence: "Teknisi Listrik", source: "image", confidence: "high" },
      },
      conflicts: [], warnings: [],
    }), { telegramText: null, ocrText: "Teknisi Listrik", combinedText: null });

    assert.ok(outcome.invalidFields.includes("category"));
  });

  // ── Cache (TDD §12) ─────────────────────────────────────────────────────

  await test("cache key sama untuk gambar & konfigurasi yang sama", () => {
    const a = buildCacheKey({
      mediaHashes: [hashBytes(Buffer.from("gambar-1"))],
      promptVersion: GEMINI_PROMPT_VERSION,
      schemaVersion: GEMINI_SCHEMA_VERSION,
      model: "gemini-test",
    });
    const b = buildCacheKey({
      mediaHashes: [hashBytes(Buffer.from("gambar-1"))],
      promptVersion: GEMINI_PROMPT_VERSION,
      schemaVersion: GEMINI_SCHEMA_VERSION,
      model: "gemini-test",
    });
    assert.equal(a, b);
  });

  await test("cache key berbeda bila gambar atau model berbeda", () => {
    const base = {
      mediaHashes: [hashBytes(Buffer.from("gambar-1"))],
      promptVersion: GEMINI_PROMPT_VERSION,
      schemaVersion: GEMINI_SCHEMA_VERSION,
      model: "gemini-test",
    };
    const otherImage = buildCacheKey({ ...base, mediaHashes: [hashBytes(Buffer.from("gambar-2"))] });
    const otherModel = buildCacheKey({ ...base, model: "gemini-lain" });
    assert.notEqual(buildCacheKey(base), otherImage);
    assert.notEqual(buildCacheKey(base), otherModel);
  });

  await test("registry: simpan, muat, dan ambil ulang", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "gemini-reg-"));
    const file = path.join(dir, "registry.json");
    try {
      const registry = new GeminiRegistry(file);
      await registry.load();
      registry.set({
        cacheKey: "abc", mediaHash: "h", status: "success", model: "m",
        promptVersion: "1.0", schemaVersion: "1.0", createdAt: new Date().toISOString(),
      });
      await registry.flush();

      const reloaded = new GeminiRegistry(file);
      await reloaded.load();
      assert.equal(reloaded.get("abc")?.status, "success");
      assert.equal(reloaded.size, 1);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  // ── Error mapping (TDD §13) ─────────────────────────────────────────────

  await test("HTTP 429 → rate limit dan boleh retry", () => {
    const err = classifyError(Object.assign(new Error("too many requests"), { status: 429 }));
    assert.equal(err.category, "rate_limit");
    assert.equal(err.retryable, true);
  });

  await test("HTTP 401 → authentication, tidak boleh retry", () => {
    const err = classifyError(Object.assign(new Error("unauthorized"), { status: 401 }));
    assert.equal(err.category, "authentication");
    assert.equal(err.retryable, false);
  });

  await test("timeout → network dan boleh retry", () => {
    const err = classifyError(new Error("Request timed out after 30000ms"));
    assert.equal(err.category, "network");
    assert.equal(err.retryable, true);
  });

  await test("pesan error tidak membocorkan API key", () => {
    const err = classifyError(new Error("failed with key AIzaSyABCDEFGHIJKLMNOPQRSTUV"));
    assert.ok(!err.message.includes("AIza"));
    assert.ok(err.message.includes("[REDACTED_API_KEY]"));
  });

  await test("Retry-After dari provider dibaca", () => {
    const err = classifyError(Object.assign(
      new Error('{"error":{"code":429,"details":[{"retryDelay":"27s"}]}}'),
      { status: 429 }
    ));
    assert.equal(err.category, "rate_limit");
    assert.equal(err.retryAfterMs, 27_000);
  });

  await test("Retry-After juga dibaca dari Retry-After header", () => {
    const err = classifyError(Object.assign(
      new Error("Too Many Requests — Retry-After: 12 seconds"),
      { status: 429 }
    ));
    assert.equal(err.retryAfterMs, 12_000);
  });

  await test("429 kuota harian habis → tidak boleh retry", () => {
    const err = classifyError(Object.assign(
      new Error("You exceeded your current quota, please check your plan and billing details."),
      { status: 429 }
    ));
    assert.equal(err.category, "rate_limit");
    assert.equal(err.retryable, false);
  });

  await test("backoff memakai Retry-After, dibatasi batas atas", () => {
    assert.equal(computeBackoffMs(2000, 1, "rate_limit", 30_000), 30_000);
    assert.equal(computeBackoffMs(2000, 1, "rate_limit"), 2000);
    assert.equal(computeBackoffMs(2000, 3, "provider_unavailable"), 10_000);
    assert.equal(computeBackoffMs(2000, 5, "provider_unavailable", 300_000), 60_000);
  });

  // ── Service: mode, quota guard, fallback, cache (TDD §5.3, §11.4, §13.3) ─

  await test("mode disabled → tidak ada request keluar", async () => {
    let called = 0;
    const client = {
      extract: async () => { called++; throw new Error("tidak boleh dipanggil"); },
    } as unknown as GeminiClient;

    const service = new GeminiService(
      {
        enabled: false, mode: "disabled", model: "m", timeoutMs: 1000,
        maxRetries: 0, retryBaseDelayMs: 1, maxRequestsPerRun: 10,
        maxRequestsPerDay: 10, cacheEnabled: false, circuitBreakerThreshold: 5,
      },
      client,
      new GeminiRegistry(path.join(tmpDir, "registry.json")),
      new GeminiUsageTracker(path.join(tmpDir, "usage.json"))
    );

    const outcome = await service.extract({
      images: [{ filePath: imagePath, mimeType: IMAGE_MIME }],
      telegramText: null, ocrText: null, combinedText: null,
      initialExtraction: makeExtracted(),
    });

    assert.equal(outcome.status, "skipped");
    assert.equal(called, 0);
  });

  await test("kuota harian habis → skip tanpa memanggil API", async () => {
    let called = 0;
    const client = {
      extract: async () => { called++; throw new Error("tidak boleh dipanggil"); },
    } as unknown as GeminiClient;

    const usage = new GeminiUsageTracker(path.join(tmpDir, "usage.json"));
    const service = new GeminiService(
      {
        enabled: true, mode: "shadow", model: "m", timeoutMs: 1000,
        maxRetries: 0, retryBaseDelayMs: 1, maxRequestsPerRun: 10,
        maxRequestsPerDay: 1, cacheEnabled: false, circuitBreakerThreshold: 5,
      },
      client,
      new GeminiRegistry(path.join(tmpDir, "registry.json")),
      usage
    );

    // Set usage kehabisan: increment manual sebelum request.
    await usage.increment();

    const outcome = await service.extract({
      images: [{ filePath: imagePath, mimeType: IMAGE_MIME }],
      telegramText: null, ocrText: null, combinedText: null,
      initialExtraction: makeExtracted(),
    });

    assert.equal(outcome.status, "skipped");
    assert.equal(called, 0);
  });

  await test("gagal → fallback, bukan error fatal", async () => {
    const client = {
      extract: async () => {
        throw new GeminiError("provider_unavailable", "service down", true);
      },
    } as unknown as GeminiClient;

    const service = new GeminiService(
      {
        enabled: true, mode: "shadow", model: "m", timeoutMs: 1000,
        maxRetries: 0, retryBaseDelayMs: 1, maxRequestsPerRun: 10,
        maxRequestsPerDay: 10, cacheEnabled: false, circuitBreakerThreshold: 5,
      },
      client,
      new GeminiRegistry(path.join(tmpDir, "registry.json")),
      new GeminiUsageTracker(path.join(tmpDir, "usage.json"))
    );

    const outcome = await service.extract({
      images: [{ filePath: imagePath, mimeType: IMAGE_MIME }],
      telegramText: null, ocrText: null, combinedText: null,
      initialExtraction: makeExtracted(),
    });

    assert.equal(outcome.status, "failed");
    assert.equal(outcome.errorCode, "provider_unavailable");
  });

  await test("retry terbatas: maxRetries=2 → maksimal 3 percobaan", async () => {
    let attempts = 0;
    const client = {
      extract: async () => {
        attempts++;
        throw new GeminiError("rate_limit", "429 too many requests", true);
      },
    } as unknown as GeminiClient;

    const service = new GeminiService(
      {
        enabled: true, mode: "shadow", model: "m", timeoutMs: 1000,
        maxRetries: 2, retryBaseDelayMs: 1, maxRequestsPerRun: 10,
        maxRequestsPerDay: 10, cacheEnabled: false, circuitBreakerThreshold: 5,
      },
      client,
      new GeminiRegistry(path.join(tmpDir, "registry.json")),
      new GeminiUsageTracker(path.join(tmpDir, "usage.json"))
    );

    const outcome = await service.extract({
      images: [{ filePath: imagePath, mimeType: IMAGE_MIME }],
      telegramText: null, ocrText: null, combinedText: null,
      initialExtraction: makeExtracted(),
    });

    assert.equal(outcome.status, "failed");
    assert.equal(outcome.errorCode, "rate_limit");
    assert.equal(attempts, 3);
  });

  await test("circuit breaker: setelah N kegagalan beruntun, request berikutnya dilewati", async () => {
    let attempts = 0;
    const client = {
      extract: async () => {
        attempts++;
        throw new GeminiError("provider_unavailable", "service down", true);
      },
    } as unknown as GeminiClient;

    const service = new GeminiService(
      {
        enabled: true, mode: "shadow", model: "m", timeoutMs: 1000,
        maxRetries: 0, retryBaseDelayMs: 1, maxRequestsPerRun: 10,
        maxRequestsPerDay: 10, cacheEnabled: false, circuitBreakerThreshold: 2,
      },
      client,
      new GeminiRegistry(path.join(tmpDir, "registry.json")),
      new GeminiUsageTracker(path.join(tmpDir, "usage.json"))
    );

    const params = {
      images: [{ filePath: imagePath, mimeType: IMAGE_MIME }],
      telegramText: null, ocrText: null, combinedText: null,
      initialExtraction: makeExtracted(),
    };

    const first  = await service.extract(params);
    const second = await service.extract(params);
    const third  = await service.extract(params);

    assert.equal(first.status, "failed");
    assert.equal(second.status, "failed");
    // Setelah ambang tercapai, breaker terbuka: request ketiga tidak menyentuh API.
    assert.equal(third.status, "skipped");
    assert.equal(third.reason, "ai_skipped_circuit_open");
    assert.equal(attempts, 2);
  });

  await test("error permanen (401) tidak di-retry", async () => {
    let attempts = 0;
    const client = {
      extract: async () => {
        attempts++;
        throw new GeminiError("authentication", "invalid api key", false);
      },
    } as unknown as GeminiClient;

    const service = new GeminiService(
      {
        enabled: true, mode: "shadow", model: "m", timeoutMs: 1000,
        maxRetries: 2, retryBaseDelayMs: 1, maxRequestsPerRun: 10,
        maxRequestsPerDay: 10, cacheEnabled: false, circuitBreakerThreshold: 5,
      },
      client,
      new GeminiRegistry(path.join(tmpDir, "registry.json")),
      new GeminiUsageTracker(path.join(tmpDir, "usage.json"))
    );

    const outcome = await service.extract({
      images: [{ filePath: imagePath, mimeType: IMAGE_MIME }],
      telegramText: null, ocrText: null, combinedText: null,
      initialExtraction: makeExtracted(),
    });

    assert.equal(outcome.status, "failed");
    assert.equal(outcome.errorCode, "authentication");
    assert.equal(attempts, 1);
  });

  await test("gambar tidak terbaca → skip tanpa memanggil API", async () => {
    let called = 0;
    const client = {
      extract: async () => { called++; throw new Error("tidak boleh dipanggil"); },
    } as unknown as GeminiClient;

    const service = new GeminiService(
      {
        enabled: true, mode: "shadow", model: "m", timeoutMs: 1000,
        maxRetries: 0, retryBaseDelayMs: 1, maxRequestsPerRun: 10,
        maxRequestsPerDay: 10, cacheEnabled: false, circuitBreakerThreshold: 5,
      },
      client,
      new GeminiRegistry(path.join(tmpDir, "registry.json")),
      new GeminiUsageTracker(path.join(tmpDir, "usage.json"))
    );

    const outcome = await service.extract({
      images: [{ filePath: path.join(tmpdir(), "tidak-ada.jpg"), mimeType: IMAGE_MIME }],
      telegramText: null, ocrText: null, combinedText: null,
      initialExtraction: makeExtracted(),
    });

    assert.equal(outcome.status, "skipped");
    assert.equal(called, 0);
  });

  // ── Logging terstruktur di src/ai/ (TDD §24) ────────────────────────────

  await test("log terstruktur: request, hasil sukses, dan token tercatat", async () => {
    const { entries, logger } = makeLoggerStub();
    const client = {
      extract: async () => ({
        text: VALID_GEMINI_RESPONSE, model: "gemini-test",
        inputTokens: 120, outputTokens: 30,
      }),
    } as unknown as GeminiClient;

    const service = new GeminiService(
      {
        enabled: true, mode: "shadow", model: "m", timeoutMs: 1000,
        maxRetries: 0, retryBaseDelayMs: 1, maxRequestsPerRun: 10,
        maxRequestsPerDay: 10, cacheEnabled: false, circuitBreakerThreshold: 5,
      },
      client,
      new GeminiRegistry(path.join(tmpDir, "registry.json")),
      new GeminiUsageTracker(path.join(tmpDir, "usage.json")),
      logger
    );

    const outcome = await service.extract({
      images: [{ filePath: imagePath, mimeType: IMAGE_MIME }],
      telegramText: null, ocrText: null, combinedText: null,
      initialExtraction: makeExtracted(),
    });

    assert.equal(outcome.status, "success");

    const request = entries.find((e) => e.message.includes("Mengirim request"));
    assert.ok(request, "event request harus tercatat");
    assert.equal(request!.level, "DEBUG");
    assert.equal(request!.module, "ai/gemini-service");

    const success = entries.find((e) => e.message.includes("Gemini berhasil"));
    assert.ok(success, "event sukses harus tercatat");
    assert.equal(success!.level, "INFO");
    assert.equal(success!.meta?.inputTokens, 120);
    assert.equal(success!.meta?.outputTokens, 30);
  });

  await test("log terstruktur: kegagalan tercatat dengan kategori error", async () => {
    const { entries, logger } = makeLoggerStub();
    const client = {
      extract: async () => {
        throw new GeminiError("provider_unavailable", "service down", false);
      },
    } as unknown as GeminiClient;

    const service = new GeminiService(
      {
        enabled: true, mode: "shadow", model: "m", timeoutMs: 1000,
        maxRetries: 0, retryBaseDelayMs: 1, maxRequestsPerRun: 10,
        maxRequestsPerDay: 10, cacheEnabled: false, circuitBreakerThreshold: 5,
      },
      client,
      new GeminiRegistry(path.join(tmpDir, "registry.json")),
      new GeminiUsageTracker(path.join(tmpDir, "usage.json")),
      logger
    );

    const outcome = await service.extract({
      images: [{ filePath: imagePath, mimeType: IMAGE_MIME }],
      telegramText: null, ocrText: null, combinedText: null,
      initialExtraction: makeExtracted(),
    });

    assert.equal(outcome.status, "failed");

    const failure = entries.find((e) => e.level === "ERROR");
    assert.ok(failure, "event error harus tercatat");
    assert.equal(failure!.module, "ai/gemini-service");
    assert.equal(failure!.meta?.errorCode, "provider_unavailable");
  });

  await test("log terstruktur: percobaan ulang dan circuit breaker tercatat", async () => {
    const { entries, logger } = makeLoggerStub();
    const client = {
      extract: async () => {
        throw new GeminiError("rate_limit", "429 too many requests", true);
      },
    } as unknown as GeminiClient;

    const service = new GeminiService(
      {
        enabled: true, mode: "shadow", model: "m", timeoutMs: 1000,
        maxRetries: 1, retryBaseDelayMs: 1, maxRequestsPerRun: 10,
        maxRequestsPerDay: 10, cacheEnabled: false, circuitBreakerThreshold: 1,
      },
      client,
      new GeminiRegistry(path.join(tmpDir, "registry.json")),
      new GeminiUsageTracker(path.join(tmpDir, "usage.json")),
      logger
    );

    const params = {
      images: [{ filePath: imagePath, mimeType: IMAGE_MIME }],
      telegramText: null, ocrText: null, combinedText: null,
      initialExtraction: makeExtracted(),
    };

    await service.extract(params);
    const breaker = entries.find((e) => e.message.includes("Circuit breaker dibuka"));
    assert.ok(breaker, "event circuit breaker harus tercatat");
    assert.equal(breaker!.level, "ERROR");
  });

  await test("log terstruktur: cache hit tercatat dan request tidak dikirim", async () => {
    const { entries, logger } = makeLoggerStub();
    let calls = 0;
    const client = {
      extract: async () => {
        calls++;
        return { text: VALID_GEMINI_RESPONSE, model: "gemini-test" };
      },
    } as unknown as GeminiClient;

    const service = new GeminiService(
      {
        enabled: true, mode: "shadow", model: "m", timeoutMs: 1000,
        maxRetries: 0, retryBaseDelayMs: 1, maxRequestsPerRun: 10,
        maxRequestsPerDay: 10, cacheEnabled: true, circuitBreakerThreshold: 5,
      },
      client,
      new GeminiRegistry(path.join(tmpDir, "registry-cache.json")),
      new GeminiUsageTracker(path.join(tmpDir, "usage.json")),
      logger
    );

    const params = {
      images: [{ filePath: imagePath, mimeType: IMAGE_MIME }],
      telegramText: null, ocrText: null, combinedText: null,
      initialExtraction: makeExtracted(),
    };

    const first  = await service.extract(params);
    const second = await service.extract(params);

    assert.equal(first.status, "success");
    assert.equal(second.status, "success");
    assert.equal(second.cacheHit, true);
    assert.equal(calls, 1);

    const cacheHit = entries.find((e) => e.message.includes("Cache hit"));
    assert.ok(cacheHit, "event cache hit harus tercatat");
    assert.equal(cacheHit!.level, "INFO");
  });

  await test("tanpa logger, pipeline AI tetap berjalan", async () => {
    const client = {
      extract: async () => ({ text: VALID_GEMINI_RESPONSE, model: "gemini-test" }),
    } as unknown as GeminiClient;

    const service = new GeminiService(
      {
        enabled: true, mode: "shadow", model: "m", timeoutMs: 1000,
        maxRetries: 0, retryBaseDelayMs: 1, maxRequestsPerRun: 10,
        maxRequestsPerDay: 10, cacheEnabled: false, circuitBreakerThreshold: 5,
      },
      client,
      new GeminiRegistry(path.join(tmpDir, "registry.json")),
      new GeminiUsageTracker(path.join(tmpDir, "usage.json"))
    );

    const outcome = await service.extract({
      images: [{ filePath: imagePath, mimeType: IMAGE_MIME }],
      telegramText: null, ocrText: null, combinedText: null,
      initialExtraction: makeExtracted(),
    });

    assert.equal(outcome.status, "success");
  });

  await test("log terstruktur: client mencatat request dan kegagalan provider", async () => {
    const { entries, logger } = makeLoggerStub();
    const client = new GeminiClient({ apiKey: "test-key", model: "gemini-test", timeoutMs: 1000 }, logger);

    // Ganti SDK Google dengan stub supaya tidak ada panggilan network.
    (client as unknown as { ai: unknown }).ai = {
      models: {
        generateContent: async () => {
          throw new Error("503 service unavailable");
        },
      },
    };

    await assert.rejects(
      () => client.extract(
        { telegramText: null, ocrText: null, initialExtraction: makeExtracted() },
        [{ base64: "ZmFrZQ==", mimeType: IMAGE_MIME }]
      )
    );

    const sent = entries.find((e) => e.message.includes("Request Gemini dikirim"));
    assert.ok(sent, "event request client harus tercatat");
    assert.equal(sent!.module, "ai/gemini-client");
    assert.equal(sent!.meta?.imageCount, 1);

    const failed = entries.find((e) => e.message.includes("Permintaan Gemini gagal"));
    assert.ok(failed, "event kegagalan client harus tercatat");
    assert.equal(failed!.level, "WARN");
    assert.equal(failed!.meta?.errorCode, "provider_unavailable");
  });

  await rm(tmpDir, { recursive: true, force: true });

  // ── Penerapan hasil AI (TDD §5.3: shadow tidak mengubah data final) ─────

  await test("mode shadow → hasil final identik baseline", () => {
    const extracted = makeExtracted({ requirements: null });
    const normalized = normalizeJob(extracted, "teks lowongan");
    const extraction = {
      schemaVersion: "1.0",
      extractionStatus: "success" as const,
      fields: {
        requirements: { value: "Minimal SMA/SMK", evidence: "Pendidikan minimal SMA/SMK", source: "image" as const, confidence: "high" as const },
      },
      conflicts: [],
      warnings: [],
    };

    const result = applyAiResult({
      extracted, normalized, mode: "shadow", extraction, rawText: "teks lowongan",
    });

    assert.equal(result.normalized.requirements, null);
    assert.deepEqual(result.normalized, normalized);
    assert.deepEqual(result.appliedFields, ["requirements"]);
  });

  await test("mode active → field kosong diisi dari Gemini", () => {
    const extracted = makeExtracted({ requirements: null });
    const normalized = normalizeJob(extracted, "teks lowongan");
    const extraction = {
      schemaVersion: "1.0",
      extractionStatus: "success" as const,
      fields: {
        requirements: { value: "Minimal SMA/SMK", evidence: "Pendidikan minimal SMA/SMK", source: "image" as const, confidence: "high" as const },
      },
      conflicts: [],
      warnings: [],
    };

    const result = applyAiResult({
      extracted, normalized, mode: "active", extraction, rawText: "teks lowongan",
    });

    assert.equal(result.normalized.requirements, "Minimal SMA/SMK");
  });

  await test("mode active → nilai berbeda ditandai konflik, tidak ditimpa", () => {
    const extracted = makeExtracted({ locationCity: "Karawang" });
    const normalized = normalizeJob(extracted, "teks lowongan");
    const extraction = {
      schemaVersion: "1.0",
      extractionStatus: "success" as const,
      fields: {
        locationCity: { value: "Bekasi", evidence: "Penempatan: Bekasi", source: "image" as const, confidence: "high" as const },
      },
      conflicts: [],
      warnings: [],
    };

    const result = applyAiResult({
      extracted, normalized, mode: "active", extraction, rawText: "teks lowongan",
    });

    assert.equal(result.normalized.locationCity, "Karawang");
    assert.equal(result.conflicts.length, 1);
  });

  await test("tanpa hasil AI → hasil pipeline lama dipertahankan", () => {
    const extracted = makeExtracted();
    const normalized = normalizeJob(extracted, "teks lowongan");

    const result = applyAiResult({
      extracted, normalized, mode: "active", extraction: null, rawText: "teks lowongan",
    });

    assert.deepEqual(result.normalized, normalized);
    assert.deepEqual(result.conflicts, []);
  });

  console.log(`\n  ${passed} lulus, ${failed} gagal\n`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
