import { RAW_20261228 } from "./scripts/fixtures/raw-2026-12-28.ts";
import { extractJobInfo } from "./src/extractor.ts";
import { normalizeJob } from "./src/normalizer.ts";
import { validateJob } from "./src/validator.ts";
for (const k of Object.keys(RAW_20261228)) {
  const ex = extractJobInfo(RAW_20261228[k]);
  const nm = normalizeJob(ex, RAW_20261228[k]);
  const v = validateJob(nm, RAW_20261228[k]);
  console.log("=====", k, JSON.stringify({
    title: nm.jobTitle, company: nm.companyName, cat: nm.category,
    city: nm.locationCity, prov: nm.locationProvince, emp: nm.employmentType,
    salMin: nm.salaryMin, salMax: nm.salaryMax, per: nm.salaryPeriod,
    contact: nm.applyContact, status: v.status, reasons: v.reasons,
  }, null, 1));
}
