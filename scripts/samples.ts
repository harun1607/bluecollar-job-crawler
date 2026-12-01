/**
 * Sampel berlabel untuk validasi akurasi extractor.
 * 
 * Cara mengisi:
 * 1. Ambil teks pesan nyata dari channel Telegram yang sudah dicrawl.
 * 2. Isi field "expected" sesuai nilai yang SEHARUSNYA diekstrak.
 * 3. Jika field tidak ada di teks, set ke null.
 * 4. Jalankan: npx tsx scripts/validate-extractor.ts
 */

import type { Category, EmploymentType } from "../src/job-posting.ts";

export interface Sample {
  id:   number;
  text: string;
  expected: {
    jobTitle:       string | null;
    category:       Category | null;
    locationCity:   string | null;
    employmentType: EmploymentType | null;
    hasCompany:     boolean;   // true jika ada nama perusahaan
    hasSalary:      boolean;   // true jika ada info gaji
    hasContact:     boolean;   // true jika ada kontak apply
  };
}

export const SAMPLES: Sample[] = [
  // ── Sampel 1-10: isi dengan teks nyata dari channel ──────────────────────
  {
    id: 1,
    text: `
LOWONGAN KERJA

Posisi   : Driver Truk
Perusahaan: PT Maju Bersama Logistik
Lokasi   : Bekasi
Gaji     : Rp 5.000.000/bulan
Status   : Full Time

Syarat:
- SIM B2 aktif
- Pengalaman min 2 tahun

Hubungi: 0812-3456-7890
    `.trim(),
    expected: {
      jobTitle:       "Driver Truk",
      category:       "driver",
      locationCity:   "Bekasi",
      employmentType: "full_time",
      hasCompany:     true,
      hasSalary:      true,
      hasContact:     true,
    },
  },
  {
    id: 2,
    text: `
Dibutuhkan segera!!
STAFF GUDANG
PT Sentosa Warehouse
Area: Jakarta Utara
Gaji harian Rp 150.000
WA: 08567891234
    `.trim(),
    expected: {
      jobTitle:       "Staff Gudang",
      category:       "gudang",
      locationCity:   "Jakarta Utara",
      employmentType: "daily",
      hasCompany:     true,
      hasSalary:      true,
      hasContact:     true,
    },
  },
  {
    id: 3,
    text: `
📢 LOKER KASIR
Minimarket daerah Tangerang Selatan
Part time / full time
Gaji UMR
Info: wa.me/6281234567890
    `.trim(),
    expected: {
      jobTitle:       "Kasir",
      category:       "retail",
      locationCity:   "Tangerang Selatan",
      employmentType: "part_time",
      hasCompany:     false,
      hasSalary:      true,
      hasContact:     true,
    },
  },
  {
    id: 4,
    text: `
Butuh Kurir Motor
Domisili Bandung
Penghasilan 3-4 juta/bulan
Kirim CV ke: hrd@logistikbdg.com
    `.trim(),
    expected: {
      jobTitle:       "Kurir Motor",
      category:       "kurir",
      locationCity:   "Bandung",
      employmentType: null,
      hasCompany:     false,
      hasSalary:      true,
      hasContact:     true,
    },
  },
  {
    id: 5,
    text: `
OPEN REKRUTMEN
Posisi: Security / Satpam
Penempatan: Surabaya & Sidoarjo
Status kontrak 1 tahun
Gaji 4.500.000
Hubungi HRD: 031-5551234
    `.trim(),
    expected: {
      jobTitle:       "Security",
      category:       "security",
      locationCity:   "Surabaya",
      employmentType: "contract",
      hasCompany:     false,
      hasSalary:      true,
      hasContact:     true,
    },
  },
  {
    id: 6,
    text: `
Lowongan Cleaning Service
CV Bersih Jaya
Wilayah: Jakarta Selatan
Gaji 3.200.000/bln
Langsung datang ke kantor atau WA 0878-1234-5678
    `.trim(),
    expected: {
      jobTitle:       "Cleaning Service",
      category:       "kebersihan",
      locationCity:   "Jakarta Selatan",
      employmentType: null,
      hasCompany:     true,
      hasSalary:      true,
      hasContact:     true,
    },
  },
  {
    id: 7,
    text: `
🔴 DICARI SEGERA
Operator Produksi Pabrik
Lokasi: Cikarang Bekasi
Shift pagi/malam
Gaji pokok + lembur
Syarat: Minimal SMA/SMK
Apply: bit.ly/loker-cikarang
    `.trim(),
    expected: {
      jobTitle:       "Operator Produksi",
      category:       "produksi",
      locationCity:   "Cikarang",
      employmentType: null,
      hasCompany:     false,
      hasSalary:      true,
      hasContact:     true,
    },
  },
  {
    id: 8,
    text: `
Lowongan Barista
Kafe di daerah Yogyakarta
Pengalaman min 1 tahun
Gaji 2.800.000 - 3.500.000
Info lebih lanjut WA: 0856-7890-1234
    `.trim(),
    expected: {
      jobTitle:       "Barista",
      category:       "fnb",
      locationCity:   "Yogyakarta",
      employmentType: null,
      hasCompany:     false,
      hasSalary:      true,
      hasContact:     true,
    },
  },
  {
    id: 9,
    text: `
Perusahaan konstruksi besar membutuhkan:
- Tukang Las
- Helper Proyek
Lokasi proyek: Medan, Sumatera Utara
Upah harian 200rb-250rb
Hubungi mandor: 0813-9876-5432
    `.trim(),
    expected: {
      jobTitle:       "Tukang Las",
      category:       "konstruksi",
      locationCity:   "Medan",
      employmentType: "daily",
      hasCompany:     false,
      hasSalary:      true,
      hasContact:     true,
    },
  },
  {
    id: 10,
    text: `
Teknisi AC & Elektronik
Freelance / Project Based
Area: Makassar dan sekitarnya
Fee per project 150rb - 500rb
WA: 0822-1111-2222
    `.trim(),
    expected: {
      jobTitle:       "Teknisi AC",
      category:       "teknisi",
      locationCity:   "Makassar",
      employmentType: "freelance",
      hasCompany:     false,
      hasSalary:      true,
      hasContact:     true,
    },
  },

  // ── Sampel 11-50: ganti text dan expected dengan data nyata ──────────────
  // Salin blok di bawah ini sebanyak yang diperlukan
  ...Array.from({ length: 40 }, (_, i) => ({
    id: i + 11,
    text: `[TODO: isi teks pesan nyata dari channel Telegram #${i + 11}]`,
    expected: {
      jobTitle:       null as string | null,
      category:       null as Category | null,
      locationCity:   null as string | null,
      employmentType: null as EmploymentType | null,
      hasCompany:     false,
      hasSalary:      false,
      hasContact:     false,
    },
  })),
];