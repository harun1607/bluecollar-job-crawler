/**
 * Tes regresi untuk temuan run crawler 2026-12-28.
 *
 * Sumber temuan:
 * Docs-Prep-Repair/review-hasil-crawler-2026-12-28-dan-rencana-perbaikan.md
 *
 * - A1 (T-2, P0): poster brand-only ("Dadar Beredar") lolos sebagai `accepted`
 *   padahal title-nya nama brand, bukan posisi, dan company_name kosong.
 * - A2 (T-3, P1): poster multi-posisi (Server/Cashier/Cook) dipotong jadi
 *   title "Cook" dan tetap `accepted`.
 * - A3 (T-1, P0): posting sales/admin/marketing tidak punya category sehingga
 *   masuk `review` dengan alasan "category tidak dapat ditentukan".
 * - A4 (T-5, P1): konflik kosmetik (beda format nomor HP, judul superset)
 *   ikut menjatuhkan status ke review.
 * - A5 (T-7, P1): poster identik dari dua channel (ikjofficial + lokerjakarta2027)
 *   tidak dihitung duplikat.
 *
 * Fixture `scripts/fixtures/raw-2026-12-28.ts` berisi data produksi asli dan
 * TIDAK di-commit. Generate ulang dengan:
 *   npx tsx scripts/build-review-fixture.ts
 *
 * Jalankan: npx tsx scripts/test-review-2026-12-28.ts
 */

import assert from "node:assert/strict";
import { extractJobInfo } from "../src/extractor.ts";
import { normalizeJob }   from "../src/normalizer.ts";
import { validateJob }    from "../src/validator.ts";
import { RunDuplicateTracker, postingIdentity } from "../src/duplicate-detector.ts";
import type { NormalizedJob } from "../src/normalizer.ts";

// Fixture data produksi — dimuat dinamis supaya test tetap bisa dijalankan
// (dengan hasil "skip") di repo yang belum punya fixture.
const { RAW_20261228 } = await import("./fixtures/raw-2026-12-28.ts").catch(() => {
  console.log(
    "Fixture scripts/fixtures/raw-2026-12-28.ts belum ada — tes regresi 28 Des dilewati.\n" +
    "Generate dulu: npx tsx scripts/build-review-fixture.ts"
  );
  process.exit(0);
});

// ---------------------------------------------------------------------------
// Helper
// ---------------------------------------------------------------------------

function normalize(text: string): NormalizedJob {
  return normalizeJob(extractJobInfo(text), text);
}

// ---------------------------------------------------------------------------
// A1 — poster brand-only tidak boleh `accepted`
// ---------------------------------------------------------------------------

const brandOnly = normalize(RAW_20261228["14027"]);
const brandOnlyStatus = validateJob(brandOnly, RAW_20261228["14027"]);
assert.equal(
  brandOnlyStatus.status, "review",
  "A1: poster brand-only (Dadar Beredar) harus turun ke review, bukan accepted"
);
assert.ok(
  brandOnlyStatus.reasons.some((r) => /brand|nama (?:brand|usaha)|bukan (?:nama )?posisi/i.test(r)),
  `A1: harus ada alasan eksplisit bahwa title adalah brand (reasons: ${brandOnlyStatus.reasons.join("; ")})`
);

// ---------------------------------------------------------------------------
// A2 — poster multi-posisi tidak boleh dipotong jadi satu posisi
// ---------------------------------------------------------------------------

const multi = normalize(RAW_20261228["14028"]);
const multiStatus = validateJob(multi, RAW_20261228["14028"]);
assert.notEqual(
  multi.jobTitle, "Cook",
  "A2: title multi-posisi tidak boleh hanya 'Cook'"
);
assert.equal(
  multiStatus.status, "review",
  "A2: poster multi-posisi harus turun ke review agar kurator memilih posisi"
);
assert.ok(
  multiStatus.reasons.some((r) => /multi|lebih dari satu posisi/i.test(r)),
  `A2: harus ada alasan multi-posisi (reasons: ${multiStatus.reasons.join("; ")})`
);

// ---------------------------------------------------------------------------
// A3 — kategori harus terisi untuk posisi sales/admin/marketing
// ---------------------------------------------------------------------------

const CATEGORY_CASES: [string, string][] = [
  ["120330", "Sales Consultant"],
  ["14029",  "Admin Staff"],
  ["14030",  "Sales Lapangan"],
  ["14031",  "Host Live Stream"],
];

for (const [id, expectedTitle] of CATEGORY_CASES) {
  const text = RAW_20261228[id];
  const job = normalize(text);
  assert.ok(
    job.category,
    `A3: posting ${id} (${expectedTitle}) harus punya category`
  );
  assert.notEqual(
    validateJob(job, text).reasons.includes("category tidak dapat ditentukan."), true,
    `A3: posting ${id} tidak boleh ditahan hanya karena category kosong`
  );
}

// ---------------------------------------------------------------------------
// A5 — poster identik dari dua channel harus dihitung duplikat
// ---------------------------------------------------------------------------
// 120330 dan 3452 adalah poster GEELY yang sama, di-channel berbeda
// (ikjofficial dan lokerjakarta2027). Run 28 Des memproses keduanya
// dua kali (`duplicates = 0`).

const identityOf = (id: string): string | null => {
  const job = normalize(RAW_20261228[id]);
  return postingIdentity({
    jobTitle:     job.jobTitle,
    companyName:  job.companyName,
    locationCity: job.locationCity,
    applyContact: job.applyContact,
  });
};

const identityA = identityOf("120330");
const identityB = identityOf("3452");

assert.ok(identityA, "A5: identitas posting GEELY harus terhitung");
assert.equal(
  identityA, identityB,
  "A5: poster GEELY dari dua channel harus punya identitas yang sama"
);

const tracker = new RunDuplicateTracker();
assert.equal(
  tracker.register(identityA, "ikjofficial:120330").isDuplicate,
  false,
  "A5: posting pertama bukan duplikat"
);

const second = tracker.register(identityB, "lokerjakarta2027:3452");
assert.equal(second.isDuplicate, true, "A5: poster sama dari channel lain = duplikat");
assert.equal(second.duplicateOf, "ikjofficial:120330");

// Posting berbeda (Roti Made vs Majoo) tidak boleh dianggap duplikat.
const tracker2 = new RunDuplicateTracker();
tracker2.register(identityOf("14029"), "lokerjakarta2027:14029");
assert.equal(
  tracker2.register(identityOf("14030"), "lokerjakarta2027:14030").isDuplicate,
  false,
  "A5: dua posting berbeda tidak boleh dianggap duplikat"
);

console.log("Semua tes regresi 28 Des lulus.");

