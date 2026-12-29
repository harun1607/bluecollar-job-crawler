import { extractJobInfo } from "./src/extractor.ts";
import { normalizeJob } from "./src/normalizer.ts";
import { validateJob } from "./src/validator.ts";
import { dedupeHash } from "./src/job-posting.ts";
import { readFileSync } from "node:fs";
import Papa from "papaparse";

import regRaw from "./data/media-registry.json" with { type: "json" };
const reg: any[] = regRaw as any;
const ocr = (id: number): string | null => {
  const e = reg.find(x => x.messageId === id);
  return e?.ocrResult?.ocrText ?? null;
};

// caption dari log 28 des (textPreview dibatasi 300 char)
const previews: Record<string, string> = {
  "120330": "WE ARE HIRING – GEELY!\n\nPosisi: Sales Consultant\n\nKualifikasi:\n\nPengalaman Sales Mobil min. 2 tahun\nDiutamakan memiliki prestasi penjualan\nMemahami Digital Marketing\nDiutamakan eks Sales Geely\nMemiliki SIM A aktif\n\nBenefit: Gaji bulanan, insentif dealer, refund leasing 50% & insentif ATPM.\n\nHubungi:",
  "14029": "PENGUMUMAN BAGI SELURUH ADMIN STAFF DI TANGERANG SELATAN DAN SEKITARNYA!!\n\nRoti Made sedang membuka lowongan pekerjaan bagi teman-teman yang berminat untuk bergabung bersama tim kami dalam industri F&B.\n\nAdmin Staff\n📍 BSD, Tangerang Selatan\n\nDaftarkan diri melalui:\n\nPENDAFTARAN UTAMA: bit.ly/madegr",
  "14030": "WE ARE HIRING – MAJOO!\n\nPosisi: Sales Lapangan (Field Sales/Canvasser)\n\nPenempatan: Tangerang, Banten\n\nKualifikasi:\n\nPria/wanita, usia maks. 35 tahun\nPendidikan min. SMA/SMK\nMemiliki motor pribadi & SIM C aktif\nPengalaman Sales/Canvassing diutamakan\nKomunikatif dan target oriented\nAktif menggunakan ",
  "14031": "Dibuka Lowongan :\n\n👇 Host Live Stream Game\n\nDibutuhkan \n-Wanita\n-Open for fresh graduated \n-Berpenampilan menarik\n-Bisa berbahasa inggris ( tidak harus jago )\n-Bersedia Kerja Shifting ( 6 Jam Kerja/Shift )\n\n💼 Benefit\n•Gapok start from 3jt\n•Bonus\n\n📍Kunciran, Pinang, Tangerang.\n\nBisa hubungi :\nWA 0",
};

const csv = Papa.parse(readFileSync("data/output/jobs-20261228.csv","utf8"),{header:true});
const raw14027 = (csv.data.find(r=>r.source_post_id==="14027") as any).raw_text;
const raw14028 = (csv.data.find(r=>r.source_post_id==="14028") as any).raw_text;

const cases: Record<string,string> = {
  "14027": raw14027,
  "14028": raw14028,
  "120330": previews["120330"] + "\n\n--- [OCR] ---\n\n" + (ocr(120330)??""),
  "3452": previews["120330"] + "\n\n--- [OCR] ---\n\n" + (ocr(3452)??""),
  "14029": previews["14029"] + "\n\n--- [OCR] ---\n\n" + (ocr(14029)??""),
  "14030": previews["14030"],
  "14031": previews["14031"] + "\n\n--- [OCR] ---\n\n" + (ocr(14031)??""),
};

for (const [id, text] of Object.entries(cases)) {
  const ex = extractJobInfo(text);
  const nm = normalizeJob(ex, text);
  const v = validateJob(nm, text);
  console.log("---", id, JSON.stringify({
    title: nm.jobTitle, company: nm.companyName, cat: nm.category,
    city: nm.locationCity, emp: nm.employmentType, contact: nm.applyContact,
    status: v.status, reasons: v.reasons,
    hash: dedupeHash({source:"telegram", title: nm.jobTitle ?? "", company_name: nm.companyName ?? "", location_city: nm.locationCity ?? ""}),
  }));
}
