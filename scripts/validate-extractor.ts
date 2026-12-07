/**
 * Script validasi akurasi extractor terhadap sampel berlabel.
 *
 * Jalankan: npx tsx scripts/validate-extractor.ts
 * Output  : ringkasan akurasi per field + daftar sampel yang gagal
 */

import { extractJobInfo } from "../src/extractor.ts";
import { SAMPLES } from "./samples.ts";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface FieldResult {
  correct: number;
  total:   number;
}

interface ValidationReport {
  fields:   Record<string, FieldResult>;
  failures: FailureDetail[];
  overall:  { correct: number; total: number };
}

interface FailureDetail {
  id:        number;
  field:     string;
  expected:  unknown;
  got:       unknown;
  textSnippet: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function normalizeForCompare(val: string | null): string | null {
  if (!val) return null;
  return val.toLowerCase().trim();
}

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------

function runValidation(): ValidationReport {
  const fields: Record<string, FieldResult> = {
    jobTitle:       { correct: 0, total: 0 },
    category:       { correct: 0, total: 0 },
    locationCity:   { correct: 0, total: 0 },
    employmentType: { correct: 0, total: 0 },
    hasCompany:     { correct: 0, total: 0 },
    hasSalary:      { correct: 0, total: 0 },
    hasContact:     { correct: 0, total: 0 },
  };

  const failures: FailureDetail[] = [];

  // Skip sampel yang belum diisi
  const activeSamples = SAMPLES.filter((s) => !s.text.startsWith("[TODO"));

  for (const sample of activeSamples) {
    const result = extractJobInfo(sample.text);

    // jobTitle
    fields.jobTitle.total++;
    const titleMatch =
      normalizeForCompare(result.jobTitle) === normalizeForCompare(sample.expected.jobTitle);
    if (titleMatch) {
      fields.jobTitle.correct++;
    } else {
      failures.push({
        id: sample.id, field: "jobTitle",
        expected: sample.expected.jobTitle, got: result.jobTitle,
        textSnippet: sample.text.slice(0, 80),
      });
    }

    // category
    fields.category.total++;
    if (result.category === sample.expected.category) {
      fields.category.correct++;
    } else {
      failures.push({
        id: sample.id, field: "category",
        expected: sample.expected.category, got: result.category,
        textSnippet: sample.text.slice(0, 80),
      });
    }

    // locationCity
    fields.locationCity.total++;
    const cityMatch =
      normalizeForCompare(result.locationCity) === normalizeForCompare(sample.expected.locationCity);
    if (cityMatch) {
      fields.locationCity.correct++;
    } else {
      failures.push({
        id: sample.id, field: "locationCity",
        expected: sample.expected.locationCity, got: result.locationCity,
        textSnippet: sample.text.slice(0, 80),
      });
    }

    // employmentType
    fields.employmentType.total++;
    if (result.employmentType === sample.expected.employmentType) {
      fields.employmentType.correct++;
    } else {
      failures.push({
        id: sample.id, field: "employmentType",
        expected: sample.expected.employmentType, got: result.employmentType,
        textSnippet: sample.text.slice(0, 80),
      });
    }

    // hasCompany
    fields.hasCompany.total++;
    const gotCompany = result.companyName !== null;
    if (gotCompany === sample.expected.hasCompany) {
      fields.hasCompany.correct++;
    } else {
      failures.push({
        id: sample.id, field: "hasCompany",
        expected: sample.expected.hasCompany, got: gotCompany,
        textSnippet: sample.text.slice(0, 80),
      });
    }

    // hasSalary
    fields.hasSalary.total++;
    const gotSalary = result.salaryMin !== null || result.salaryText !== null;
    if (gotSalary === sample.expected.hasSalary) {
      fields.hasSalary.correct++;
    } else {
      failures.push({
        id: sample.id, field: "hasSalary",
        expected: sample.expected.hasSalary, got: gotSalary,
        textSnippet: sample.text.slice(0, 80),
      });
    }

    // hasContact
    fields.hasContact.total++;
    const gotContact = result.applyContact !== null;
    if (gotContact === sample.expected.hasContact) {
      fields.hasContact.correct++;
    } else {
      failures.push({
        id: sample.id, field: "hasContact",
        expected: sample.expected.hasContact, got: gotContact,
        textSnippet: sample.text.slice(0, 80),
      });
    }
  }

  // Overall: hitung berdasarkan total cek semua field
  const totalChecks   = Object.values(fields).reduce((s, f) => s + f.total, 0);
  const correctChecks = Object.values(fields).reduce((s, f) => s + f.correct, 0);

  return { fields, failures, overall: { correct: correctChecks, total: totalChecks } };
}

// ---------------------------------------------------------------------------
// Print report
// ---------------------------------------------------------------------------

function printReport(report: ValidationReport): void {
  console.log("\nâ•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•");
  console.log("  Laporan Validasi Extractor");
  console.log("â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•\n");

  console.log("Akurasi per field:");
  for (const [field, result] of Object.entries(report.fields)) {
    if (result.total === 0) continue;
    const pct = ((result.correct / result.total) * 100).toFixed(1);
    const bar = "â–ˆ".repeat(Math.round(result.correct / result.total * 20))
              + "â–‘".repeat(20 - Math.round(result.correct / result.total * 20));
    console.log(`  ${field.padEnd(16)} [${bar}] ${pct}% (${result.correct}/${result.total})`);
  }

  const overallPct = ((report.overall.correct / report.overall.total) * 100).toFixed(1);
  console.log(`\nOverall accuracy : ${overallPct}% (${report.overall.correct}/${report.overall.total} checks)`);

  if (report.failures.length > 0) {
    console.log(`\nâ”€â”€ Kegagalan (${report.failures.length} total) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€`);
    for (const f of report.failures) {
      console.log(`\n  [#${f.id}] field: ${f.field}`);
      console.log(`    expected : ${JSON.stringify(f.expected)}`);
      console.log(`    got      : ${JSON.stringify(f.got)}`);
      console.log(`    teks     : "${f.textSnippet}..."`);
    }
  }

  console.log("\nâ•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•\n");
}

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------

const report = runValidation();
printReport(report);

// Exit 1 jika overall accuracy di bawah 70%
const overallPct = report.overall.correct / report.overall.total;
if (overallPct < 0.7) {
  console.error("âŒ Accuracy di bawah 70% â€” perlu perbaikan extractor.");
  process.exit(1);
} else {
  console.log("âœ… Accuracy memenuhi threshold minimum (â‰¥70%).");
  process.exit(0);
}
