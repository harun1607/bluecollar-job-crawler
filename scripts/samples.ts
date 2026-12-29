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
import { RAW_20261224 } from "./fixtures/raw-2026-12-24.ts";

export interface Sample {
  id:   number;
  text: string;
  expected: {
    jobTitle:       string | null;
    category:       Category | null;
    locationCity:   string | null;
    employmentType: EmploymentType | null;
    hasCompany:     boolean;
    hasSalary:      boolean;
    hasContact:     boolean;
  };
}

export const SAMPLES: Sample[] = [
  // ── Sampel 1-10: data buatan untuk baseline ──────────────────────────────
  {
    id: 1,
    text: `LOWONGAN KERJA

Posisi   : Driver Truk
Perusahaan: PT Maju Bersama Logistik
Lokasi   : Bekasi
Gaji     : Rp 5.000.000/bulan
Status   : Full Time

Syarat:
- SIM B2 aktif
- Pengalaman min 2 tahun

Hubungi: 0812-3456-7890`.trim(),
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
    text: `Dibutuhkan segera!!
STAFF GUDANG
PT Sentosa Warehouse
Area: Jakarta Utara
Gaji harian Rp 150.000
WA: 08567891234`.trim(),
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
    text: `📢 LOKER KASIR
Minimarket daerah Tangerang Selatan
Part time / full time
Gaji UMR
Info: wa.me/6281234567890`.trim(),
    expected: {
      jobTitle:       "Kasir",
      category:       "retail",
      locationCity:   "Tangerang Selatan",
      employmentType: null,
      hasCompany:     false,
      hasSalary:      true,
      hasContact:     true,
    },
  },
  {
    id: 4,
    text: `Butuh Kurir Motor
Domisili Bandung
Penghasilan 3-4 juta/bulan
Kirim CV ke: hrd@logistikbdg.com`.trim(),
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
    text: `OPEN REKRUTMEN
Posisi: Security / Satpam
Penempatan: Surabaya & Sidoarjo
Status kontrak 1 tahun
Gaji 4.500.000
Hubungi HRD: 031-5551234`.trim(),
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
    text: `Lowongan Cleaning Service
CV Bersih Jaya
Wilayah: Jakarta Selatan
Gaji 3.200.000/bln
Langsung datang ke kantor atau WA 0878-1234-5678`.trim(),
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
    text: `🔴 DICARI SEGERA
Operator Produksi Pabrik
Lokasi: Cikarang Bekasi
Shift pagi/malam
Gaji pokok + lembur
Syarat: Minimal SMA/SMK
Apply: bit.ly/loker-cikarang`.trim(),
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
    text: `Lowongan Barista
Kafe di daerah Yogyakarta
Pengalaman min 1 tahun
Gaji 2.800.000 - 3.500.000
Info lebih lanjut WA: 0856-7890-1234`.trim(),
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
    text: `Perusahaan konstruksi besar membutuhkan:
- Tukang Las
- Helper Proyek
Lokasi proyek: Medan, Sumatera Utara
Upah harian 200rb-250rb
Hubungi mandor: 0813-9876-5432`.trim(),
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
    text: `Teknisi AC & Elektronik
Freelance / Project Based
Area: Makassar dan sekitarnya
Fee per project 150rb - 500rb
WA: 0822-1111-2222`.trim(),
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

  // ── Sampel 11-50: data nyata dari hasil crawl ─────────────────────────────
  {
    id: 11,
    text: `LOWONGAN KERJA KURIR SHOPEE/SPX RIDER (MITRA & PLUS)

jika berminat bisa info langsung ke nomor ini : wa.me/628985628452
Dengan Subject : Nama Lengkap_Alamat domisili

Area JABODETABEK
Penempatan : Terdekat dengan Domisili

Kualifikasi :
* Usia Max 55 Tahun
* Pendidikan Min Sd/Sederajat
* Menggunakan HP Android Min (RAM 3GB)
* SIM C Aktif /A AKTIF

Dokumen Yang Di Perlukan :
- KTP
- STNK
- SIM C UNTUK RIDER / SIM A UNTUK DRIVER`.trim(),
    expected: {
      jobTitle:       "Kurir Shopee",
      category:       "kurir",
      locationCity:   null,
      employmentType: null,
      hasCompany:     false,
      hasSalary:      false,
      hasContact:     true,
    },
  },
  {
    id: 12,
    text: `DIBUTUHKAN SEGERA! HOST LIVE DANCE 💃🕺

PT. Muke Media Indonesia membuka lowongan untuk posisi Host Live Dance (Pria & Wanita).

📍 Penempatan: Pluit, Jakarta Utara

💰 Benefit:
✅ Gaji Rp4–6 juta/bulan
✅ Bonus target hingga Rp2 juta
✅ Uang absensi Rp800 ribu

📲 Kirim CV/data diri via WhatsApp:
Wa.me/6282315173706`.trim(),
    expected: {
      jobTitle:       "Host Live Dance",
      category:       null,
      locationCity:   "Jakarta Utara",
      employmentType: null,
      hasCompany:     true,
      hasSalary:      true,
      hasContact:     true,
    },
  },
  {
    id: 13,
    text: `☕ WE ARE HIRING!

JUNIOR BARISTA – PT SWEESORE CULINARY INDONESIA
📍 Penempatan: Bintaro

📩 Kirim CV & foto terbaru ke:
sweesoreculinary@gmail.com
Subjek: HIRE_BARISTA_NAMA LENGKAP

✨ Yuk, bergabung bersama tim Sweesore!`.trim(),
    expected: {
      jobTitle:       "Junior Barista",
      category:       "fnb",
      locationCity:   "Bintaro",
      employmentType: null,
      hasCompany:     true,
      hasSalary:      false,
      hasContact:     true,
    },
  },
  {
    id: 14,
    text: `DIBUTUHKAN SEGERA! 🍽️

KOKI | BARISTA | WAITERS
📍 Penempatan sesuai kebutuhan
👤 Pria/Wanita, min. 18 tahun
📌 Diutamakan berpengalaman di bidang terkait

📲 Kirim lamaran via WhatsApp: wa.me/628111899344`.trim(),
    expected: {
      jobTitle:       "Koki",
      category:       "fnb",
      locationCity:   null,
      employmentType: null,
      hasCompany:     false,
      hasSalary:      false,
      hasContact:     true,
    },
  },
  {
    id: 15,
    text: `DIBUTUHKAN SEGERA! 📢

🍜 BEK & BREW – CIRANJANG, JAKARTA SELATAN

FULL TIME:
• Waiter / Waitress
• Cook
• Cook Helper
• Barista

📍 Penempatan: Cilandak/Ciranjang, Jakarta Selatan
📲 Daftar melalui: s.id/RecruitmentBekBrew`.trim(),
    expected: {
      jobTitle:       "Waiter",
      category:       "fnb",
      locationCity:   "Jakarta Selatan",
      employmentType: "full_time",
      hasCompany:     false,
      hasSalary:      false,
      hasContact:     true,
    },
  },
  {
    id: 16,
    text: `🍰 DESSERT BY FIR — WE'RE HIRING! 🍰

📌 1. ADMIN
Kualifikasi:
• Domisili Kalimanggis, Cibubur & sekitarnya
• Cekatan, jujur & bertanggung jawab

📌 2. BAKER
Kualifikasi:
• Memahami teknik dasar baking & menjaga kebersihan dapur
• Pengalaman minimal 6 bulan`.trim(),
    expected: {
      jobTitle:       "Admin",
      category:       null,
      locationCity:   null,
      employmentType: null,
      hasCompany:     false,
      hasSalary:      false,
      hasContact:     false,
    },
  },
  {
    id: 17,
    text: `🚀 WE'RE HIRING! BERGABUNGLAH BERSAMA KAMI! 🚀

Kami sedang mencari kandidat terbaik untuk mengisi posisi Sales Motoris dan Sales TO (Taking Order)!

📌 POSISI & LOKASI KERJA:
🛵 Sales Motoris (Penempatan: Jakarta Barat)
🚚 Sales TO (Penempatan: JABODETABEK)

💰 BENEFIT & FASILITAS:
• Gaji Pokok: Rp 3.000.000 – Rp 6.000.000

📲 Kirim CV: wa.me/6285190061788`.trim(),
    expected: {
      jobTitle:       "Sales Motoris",
      // Posisi penjualan → retail (B1: kata kunci "sales" masuk daftar retail).
      category:       "retail",
      locationCity:   "Jakarta Barat",
      employmentType: null,
      hasCompany:     false,
      hasSalary:      true,
      hasContact:     true,
    },
  },
  {
    id: 18,
    text: `📢 LAGI CARI KERJA? YUK, BERGABUNG BERSAMA KAMI!

PT Sun Karya Indonesia membuka kesempatan Cleaning Service Project dengan kontrak kerja selama 3 bulan.

Kualifikasi:
- Laki-laki, usia 20–40 tahun.
- Memiliki kendaraan bermotor dan SIM C.
- Memiliki pengalaman sebagai cleaning service.

Gaji: Rp 3.000.000/bulan
📲 wa.me/6285953894768`.trim(),
    expected: {
      jobTitle:       "Cleaning Service",
      category:       "kebersihan",
      locationCity:   null,
      employmentType: "contract",
      hasCompany:     true,
      hasSalary:      true,
      hasContact:     true,
    },
  },
  {
    id: 19,
    text: `🔥 OPEN RECRUITMENT

BAKMI GARING AWEI 88

📌 WAITER / WAITRESS
📌 KITCHEN CREW – CENTRAL KITCHEN

📍 Penempatan: Ruko Anniva Junction, Gading Serpong

📲 Kirim CV melalui WhatsApp: wa.me/6289525508831
📧 Email: hr.lyandrasp@gmail.com

Format: Nama_Posisi yang Dilamar`.trim(),
    expected: {
      jobTitle:       "Waiter",
      category:       "fnb",
      locationCity:   null,
      employmentType: null,
      hasCompany:     true,
      hasSalary:      false,
      hasContact:     true,
    },
  },
  {
    id: 20,
    text: `🚨 WE ARE HIRING – WALK-IN INTERVIEW!

💅 Terapis Salon Kecantikan
(Lash, Brow, Nails & Wax)

💼 Guest Relation Officer (GRO) / Customer Service

📅 Jumat, 16 Oktober 2026
📍 Hotel Cordela Senen, Jakarta Pusat

📲 Konfirmasi kehadiran via WhatsApp:
Wa.me/6287778113936 (HRD)`.trim(),
    expected: {
      jobTitle:       "Terapis Salon Kecantikan",
      category:       null,
      locationCity:   "Jakarta Pusat",
      employmentType: null,
      hasCompany:     false,
      hasSalary:      false,
      hasContact:     true,
    },
  },
  {
    id: 21,
    text: `🔥 DIBUTUHKAN SEGERA!

MAYOMI MASSAGE & REFLEXOLOGY

📌 Posisi: Therapist Massage (Ladies Only)

📍 Penempatan:
Gading Serpong & Kebayoran Lama

📩 Kirim CV/Portofolio:
hrdpietragroup@gmail.com

📲 WhatsApp: wa.me/6285892019001

✨ Training disediakan.`.trim(),
    expected: {
      jobTitle:       "Therapist Massage",
      category:       null,
      locationCity:   "Gading Serpong",
      employmentType: null,
      hasCompany:     true,
      hasSalary:      false,
      hasContact:     true,
    },
  },
  {
    id: 22,
    text: `🏢 Nama Perusahaan : PT Sun Karya Indonesia

🟡 Cleaning Service

💰 Gaji:
3.000.000 / bulan

📆 Jam kerja / Durasi:
Senin - Sabtu - Kontrak

📍 Lokasi:
Jakarta

📝 Kualifikasi:
- Pria, usia 20-40 tahun
- Pengalaman di bidang cleaning service`.trim(),
    expected: {
      jobTitle:       "Cleaning Service",
      category:       "kebersihan",
      locationCity:   "Jakarta",
      employmentType: "contract",
      hasCompany:     true,
      hasSalary:      true,
      hasContact:     false,
    },
  },
  {
    id: 23,
    text: `🚨 KAMI MEMBUKA LOWONGAN 🚨

PT. Berkah Energi Bisnis Sejahtera (BEB'S) membuka kesempatan untuk posisi:

🛍️ SPG & SPB LAPANGAN

💰 Gaji pokok: Rp3,8 juta
📍 Penempatan: Tebet, Cipondoh, Bekasi, Bogor, Serang & Bandung

📲 Kirim CV & lamaran via WhatsApp:
Wa.me/628131365500`.trim(),
    expected: {
      jobTitle:       "Spg",
      category:       "retail",
      locationCity:   "Tebet",
      employmentType: null,
      hasCompany:     true,
      hasSalary:      true,
      hasContact:     true,
    },
  },
  {
    id: 24,
    text: `🏢 Nama Perusahaan : Yayasan Harapan Mulia Bersama

🟡 Ahli Gizi

💰 Gaji:
3.500.000 - 6.000.000 / bulan

📆 Jam kerja / Durasi:
Jam 08.00 - 17.00 - Kontrak

📍 Lokasi:
Jakarta Timur

📝 OPEN RECRUITMENT
TENAGA GIZI & QUALITY CONTROL`.trim(),
    expected: {
      jobTitle:       "Ahli Gizi",
      category:       null,
      locationCity:   "Jakarta Timur",
      employmentType: "contract",
      hasCompany:     true,
      hasSalary:      true,
      hasContact:     false,
    },
  },
  {
    id: 25,
    text: `WE'RE HIRING! 🚨

Ayam Bondon membuka lowongan kerja untuk posisi:

🍹 Barista
🍽 Waitress
👨🏻‍🍳 Cook Helper

Kami mencari kamu yang:
✨ Berpengalaman di dunia F&B
✨ Jujur & pekerja keras

Kirimkan CV dan posisi yang ingin dilamar ke:
📲 Wa.me/62817817383`.trim(),
    expected: {
      jobTitle:       "Barista",
      category:       "fnb",
      locationCity:   null,
      employmentType: null,
      hasCompany:     true,
      hasSalary:      false,
      hasContact:     true,
    },
  },
  {
    id: 26,
    text: `🚨 URGENTLY HIRING! JOIN US – AVAILABLE IMMEDIATELY 🚨

Cerita membuka lowongan untuk beberapa posisi berikut:

📌 Posisi:
• Pastry Cook – Natsuka
• Waiter / Barista Allrounder – Semasa Dulu & Natsuka
• Kitchen Staff / Cook / Helper / Steward – Semasa Dulu

📍 Lokasi interview: Cipete, Jakarta Selatan

📲 WhatsApp: wa.me/628211479939
📩 Email: hc@ceritarasa.id`.trim(),
    expected: {
      jobTitle:       "Pastry Cook",
      category:       "fnb",
      locationCity:   "Jakarta Selatan",
      employmentType: null,
      hasCompany:     true,
      hasSalary:      false,
      hasContact:     true,
    },
  },
  {
    id: 27,
    text: `📢 DIBUTUHKAN SEGERA – PENANGGUNG JAWAB GUDANG

PT Selamat Siswanto membuka lowongan kerja untuk posisi Penanggung Jawab Gudang.

📍 Penempatan: Pluit, Jakarta Utara

📩 Kirim surat lamaran, CV, dan ijazah lengkap ke:
📧 Email: hrd.selamatsis@gmail.com`.trim(),
    expected: {
      jobTitle:       "Penanggung Jawab Gudang",
      category:       "gudang",
      locationCity:   "Jakarta Utara",
      employmentType: null,
      hasCompany:     true,
      hasSalary:      false,
      hasContact:     true,
    },
  },
  {
    id: 28,
    text: `🚨 LOWONGAN PEKERJAAN 🚨
Modifikasi Ori sedang membuka kesempatan untuk bergabung di Posisi :
- Mekanik 🔧

📌 Kualifikasi :
- Pria Usia Max 30 tahun
- Memiliki pengalaman kerja minimal 1 Tahun di Bengkel Resmi
- Keahlian kelistrikan dan bore up

📲 wa.me/628132234452`.trim(),
    expected: {
      jobTitle:       "Mekanik",
      category:       "teknisi",
      locationCity:   null,
      employmentType: null,
      hasCompany:     true,
      hasSalary:      false,
      hasContact:     true,
    },
  },
  {
    id: 29,
    text: `DIBUTUHKAN SEGERA! 🚨

💼 MARKETING / SALES
📍 Area Jabodetabek

✨ Benefit:
• Gaji pokok UMK setempat
• Insentif & bonus penjualan
• BPJS Kesehatan & Ketenagakerjaan
• Uang transport Rp300.000/bulan

📩 Kirim CV & Portofolio:
Wa.me/6285183002708 (HR Tiara)

📅 Deadline: 23 Oktober 2026`.trim(),
    expected: {
      jobTitle:       "Marketing",
      // "MARKETING / SALES" → retail (kata kunci "sales" menang saat seri).
      category:       "retail",
      locationCity:   null,
      employmentType: null,
      hasCompany:     false,
      hasSalary:      true,
      hasContact:     true,
    },
  },
  {
    id: 30,
    text: `[WALK IN INTERVIEW]

Bonbu Restoran Korea akan mengadakan walk in interview:
🗓️ Sabtu, 28 November 2026
📍 Bonbu Restoran Korea (Ruko Tabespots G6/2, BSD)

Posisi yang dibuka:
1. Floor Crew
2. Bar Crew
3. Kitchen Crew

Silakan isi form https://bit.ly/infolokerbonbu`.trim(),
    expected: {
      jobTitle:       "Floor Crew",
      category:       "fnb",
      locationCity:   null,
      employmentType: null,
      hasCompany:     true,
      hasSalary:      false,
      hasContact:     true,
    },
  },
  {
    id: 31,
    text: `📢 WE ARE HIRING!

Gudang Handphone sedang membuka lowongan Kurir COD iPhone untuk area Jakarta dan sekitarnya.

💰 Gaji pokok Rp3.000.000 + uang transport Rp20.000/trip + bonus kinerja.

📍 Lokasi: ITC Roxy Mas, Jakarta Pusat.

📲 wa.me/6285182867157`.trim(),
    expected: {
      jobTitle:       "Kurir COD",
      category:       "kurir",
      locationCity:   "Jakarta Pusat",
      employmentType: null,
      hasCompany:     true,
      hasSalary:      true,
      hasContact:     true,
    },
  },
  {
    id: 32,
    text: `Lowongan ini tidak dipungut biaya apapun
PEOPLE SOLUTIONS
wilayah Ciputat - Tangerang Selatan

MAINTENANCE OFFICER
Sebagai Teknisi, Anda akan bertanggung jawab dalam melaksanakan kegiatan pemeliharaan dan perbaikan pada fasilitas bangunan`.trim(),
    expected: {
      jobTitle:       "Maintenance Officer",
      category:       "teknisi",
      locationCity:   "Tangerang Selatan",
      employmentType: null,
      hasCompany:     false,
      hasSalary:      false,
      hasContact:     false,
    },
  },
  {
    id: 33,
    text: `📢 WE ARE HIRING! 📢

Bika Ambon Sunda Rasa kini membuka kesempatan bergabung untuk cabang baru di Gading Serpong, Tangerang!

Posisi yang tersedia:
👤 Kasir
🥐 Bakery
☕ Barista
🍽️ Waiter/Waitress

📍 Penempatan: Gading Serpong, Tangerang`.trim(),
    expected: {
      jobTitle:       "Kasir",
      category:       "retail",
      locationCity:   "Tangerang",
      employmentType: null,
      hasCompany:     true,
      hasSalary:      false,
      hasContact:     false,
    },
  },
  {
    id: 34,
    text: `🚨 DIBUTUHKAN SEGERA!

👩‍🍼 ART MOMONG
📍 Sawangan, Depok
⏰ Full Time (Menginap)
👩 Khusus Wanita

💰 Gaji Rp2.500.000/bulan
✨ THR, bonus & cuti tahunan
✨ Makan ditanggung

📲 Kirim lamaran via WhatsApp:
Wa.me/6282174644620`.trim(),
    expected: {
      jobTitle:       "Art Momong",
      category:       null,
      locationCity:   "Depok",
      employmentType: "full_time",
      hasCompany:     false,
      hasSalary:      true,
      hasContact:     true,
    },
  },
  {
    id: 35,
    text: `WE'RE HIRING — Tenaga Teknis Kefarmasian (TTK)

Penempatan:
• Bintaro, Tangerang Selatan
• Serpong, Tangerang Selatan
• Kuningan, Jakarta Selatan
• Pasar Rebo, Jakarta Timur

Kualifikasi:
• Pendidikan minimal D3 Farmasi
• Wajib memiliki STRTTK aktif
• Pengalaman minimal 1 tahun`.trim(),
    expected: {
      jobTitle:       "Tenaga Teknis Kefarmasian",
      category:       null,
      locationCity:   "Tangerang Selatan",
      employmentType: null,
      hasCompany:     false,
      hasSalary:      false,
      hasContact:     false,
    },
  },
  {
    id: 36,
    text: `WE'RE HIRING – THERAPIST (WANITA)

Terbuka termasuk fresh graduate atau yang belum memiliki pengalaman.

✅ Penempatan: Bogor, Jakarta & Bintaro
✅ Disediakan mess!

📩 Kirim CV dan lamaran ke:
lirisrecruitment@gmail.com`.trim(),
    expected: {
      jobTitle:       "Therapist",
      category:       null,
      locationCity:   "Bogor",
      employmentType: null,
      hasCompany:     false,
      hasSalary:      false,
      hasContact:     true,
    },
  },
  {
    id: 37,
    text: `Saat ini PT JUAH membuka lowongan untuk posisi:

Posisi: Admin Sistem Operasi
https://bit.ly/admin_PTJUAH

Syarat dan ketentuan:
- Perempuan usia 25-40 tahun.
- Paham pengelolaan dokumen administrasi dan laporan keuangan.
- Berpengalaman menjadi Admin minimal 1 tahun.
- Kemampuan komputerisasi (Microsoft, Google Workspace)`.trim(),
    expected: {
      jobTitle:       "Admin Sistem Operasi",
      // Administrasi/back-office → "lainnya" (B1). Dahulu: null.
      category:       "lainnya",
      locationCity:   null,
      employmentType: null,
      hasCompany:     true,
      hasSalary:      false,
      hasContact:     true,
    },
  },
  {
    id: 38,
    text: `❗URGENTLY NEEDED❗
Hiring: Sales Executive B2B

Kualifikasi:
1. Minimal usia 23 tahun
2. Pendidikan minimal SMA/SMK/sederajat
3. Pengalaman di bidang sales/marketing minimal 2 tahun
4. Bersedia mobile untuk melakukan kunjungan ke klien

📩 hrd.ptbsi@gmail.com`.trim(),
    expected: {
      jobTitle:       "Sales Executive B2B",
      // Posisi penjualan → retail (B1). Dahulu: null.
      category:       "retail",
      locationCity:   null,
      employmentType: null,
      hasCompany:     false,
      hasSalary:      false,
      hasContact:     true,
    },
  },
  {
    id: 39,
    text: `NUSANTARA SAKTI (NSS) GROUP

Honda Nusantara Surya Sakti, membuka kesempatan bergabung untuk posisi:

- Counter
- Sales Lapangan
- Koordinator Agen

Alamat Cabang: Honda Nusantara Surya Sakti TANJUNG PRIOK
Penempatan: Jl. Warakas Gg. 8, Warakas, Tj. Priok, Jakarta Utara

Syarat:
1. Laki-Laki / Perempuan
2. Usia maksimal 40 Tahun`.trim(),
    expected: {
      jobTitle:       "Counter",
      category:       "retail",
      locationCity:   "Jakarta Utara",
      employmentType: null,
      hasCompany:     true,
      hasSalary:      false,
      hasContact:     false,
    },
  },
  {
    id: 40,
    text: `We Are Always Hiring - Desk Collection

Kualifikasi:
- Minimal D3/S1 semua jurusan.
- SMA/SMK diperbolehkan dengan pengalaman Desk Collection.
- Memiliki kemampuan komunikasi dan negosiasi yang baik.
- Teliti, disiplin, bertanggung jawab.
- WAJIB memiliki SKCK

📲 wa.me/6282213659601`.trim(),
    expected: {
      jobTitle:       "Desk Collection",
      category:       null,
      locationCity:   null,
      employmentType: null,
      hasCompany:     false,
      hasSalary:      false,
      hasContact:     true,
    },
  },
  {
    id: 41,
    text: `🏢 Nama Perusahaan : PT GLobal Nusa Solutions

🟡 Content Creator Video

💰 Gaji:
4.000.000 - 8.000.000 / bulan

📆 Jam kerja / Durasi:
Weekday start jam 08.00 sampai 18.00 - Paruh Waktu

📍 Lokasi:
Jakarta Selatan`.trim(),
    expected: {
      jobTitle:       "Content Creator Video",
      category:       null,
      locationCity:   "Jakarta Selatan",
      employmentType: "part_time",
      hasCompany:     true,
      hasSalary:      true,
      hasContact:     false,
    },
  },
  {
    id: 42,
    text: `LOWONGAN KERJA (WFO)

Kami membuka kesempatan bergabung untuk posisi Work From Office (WFO)
📍 Penempatan dikantor: Puspiptek Serpong

Posisi yang dibutuhkan:

Sales Marketing (Perempuan)
Kualifikasi:
- Fresh Graduate
- Komunikatif & percaya diri
- Target oriented

Kirim CV ke HRD: Csviavisa@gmail.com`.trim(),
    expected: {
      jobTitle:       "Sales Marketing",
      // Posisi penjualan → retail (B1). Dahulu: null.
      category:       "retail",
      locationCity:   "Serpong",
      employmentType: null,
      hasCompany:     false,
      hasSalary:      false,
      hasContact:     true,
    },
  },
  {
    id: 43,
    text: `PT. Soraya Interindo sedang Open Rekruitment.
Posisi yang dibutuhkan:

1. Operator Produksi (4), butuh yang pengalaman di produksi
2. Operator QC (2), pengalaman minimal 2 tahun, bisa menggunakan alat ukur.
3. QC Leader. Memiliki sertifikasi kalibrasi.

Penempatan: Tangerang`.trim(),
    expected: {
      jobTitle:       "Operator Produksi",
      category:       "produksi",
      locationCity:   "Tangerang",
      employmentType: null,
      hasCompany:     true,
      hasSalary:      false,
      hasContact:     false,
    },
  },
  {
    id: 44,
    text: `Halo Jobseekers👋!! Ada lowongan nih buat kalian yang lagi cari kerja!

Dibutuhkan: Desk Collection

Kualifikasi:
• Perempuan dan laki-laki diperbolehkan
• Usia Max 31 tahun
• Pendidikan Min. SMA/K Sederajat
• Siap ditempatkan di Bintaro

Benefit:
• Gaji pokok + insentif

📲 wa.me/6281511677898`.trim(),
    expected: {
      jobTitle:       "Desk Collection",
      category:       null,
      locationCity:   "Bintaro",
      employmentType: null,
      hasCompany:     false,
      hasSalary:      true,
      hasContact:     true,
    },
  },
  {
    id: 45,
    text: `🍽️ WE'RE HIRING!

Nosh Nosh is opening soon and looking for people to join our team!

Positions available:
- FULL-TIME/PART-TIME BARISTA
- FULL-TIME/PART-TIME BAKER
- CHEF/COOK
- KITCHEN STAFF
- SERVER / WAITER

📩 Send your application to: noshnoshadmin@gmail.com`.trim(),
    expected: {
      jobTitle:       "Barista",
      category:       "fnb",
      locationCity:   null,
      employmentType: null,
      hasCompany:     true,
      hasSalary:      false,
      hasContact:     true,
    },
  },
  {
    id: 46,
    text: `BSD, WALK-IN INTERVIEW HANYA 2 HARI!

Be Well sedang membuka kesempatan bergabung bersama kami!

✨ AVAILABLE POSITION
Cafe Supervisor

📍 Penempatan: BSD Intermoda

📅 Jadwal Walk-In Interview:
6 & 9 November 2026, Pukul 10.00–16.00 WIB

📌 Lokasi Interview:
Ruko Campton Blok C No. 2, BSD`.trim(),
    expected: {
      jobTitle:       "Cafe Supervisor",
      category:       "fnb",
      locationCity:   "BSD",
      employmentType: null,
      hasCompany:     true,
      hasSalary:      false,
      hasContact:     false,
    },
  },
  {
    id: 47,
    text: `📢 WE ARE HIRING!

Posisi: Driver Operasional
Perusahaan: PT Logistik Nusantara
Lokasi: Cikarang, Bekasi
Gaji: Rp 4.500.000/bulan
Status: Kontrak 1 tahun

Syarat:
- Pria, SIM B1 aktif
- Pengalaman min 1 tahun
- Jujur dan disiplin

Hubungi HRD: 0812-9876-5432`.trim(),
    expected: {
      jobTitle:       "Driver Operasional",
      category:       "driver",
      locationCity:   "Cikarang",
      employmentType: "contract",
      hasCompany:     true,
      hasSalary:      true,
      hasContact:     true,
    },
  },
  {
    id: 48,
    text: `OPEN REKRUTMEN — STAF GUDANG

PT Maju Bersama Sejahtera
Lokasi: Kawasan Industri Pulogadung, Jakarta Timur

Jam Kerja: Shift pagi & malam
Gaji: Rp 3.800.000 + lembur
Tipe: Karyawan Tetap

Kualifikasi:
- Pria/Wanita, min SMA
- Bersedia kerja shift
- Pengalaman gudang diutamakan

Info: wa.me/6281234567891`.trim(),
    expected: {
      jobTitle:       "Staf Gudang",
      category:       "gudang",
      locationCity:   "Jakarta Timur",
      employmentType: "full_time",
      hasCompany:     true,
      hasSalary:      true,
      hasContact:     true,
    },
  },
  {
    id: 49,
    text: `DICARI SEGERA

SATPAM / SECURITY
Area penempatan: Surabaya

Gaji: Rp 3.500.000/bulan
Tipe kerja: Harian

Syarat:
- Pria, min SMA
- Memiliki gada pratama
- Siap kerja shift

Kirim lamaran ke: security.rekrut@gmail.com
atau WA: 031-7654321`.trim(),
    expected: {
      jobTitle:       "Satpam",
      category:       "security",
      locationCity:   "Surabaya",
      employmentType: "daily",
      hasCompany:     false,
      hasSalary:      true,
      hasContact:     true,
    },
  },
  {
    id: 50,
    text: `🔧 LOWONGAN TEKNISI AC

CV Sejuk Abadi
Wilayah kerja: Medan dan sekitarnya
Gaji: Rp 3.000.000 – Rp 5.000.000/bulan
Status: Karyawan Tetap

Kualifikasi:
- Pria, pengalaman servis AC min 1 tahun
- Memiliki kendaraan sendiri
- Jujur dan bertanggung jawab

Hubungi: 0822-1234-5678`.trim(),
    expected: {
      jobTitle:       "Teknisi AC",
      category:       "teknisi",
      locationCity:   "Medan",
      employmentType: "full_time",
      hasCompany:     true,
      hasSalary:      true,
      hasContact:     true,
    },
  },

  // ── Sampel 51-52: kasus nyata dari Bug #1a/#1b (post 120183, 120184) ─────
  {    id: 51,
    text: "WE ARE HIRING — Purchasing Interior\n\nCasa Welle Interior Design membuka kesempatan untuk bergabung sebagai Purchasing Interior di area Gading Serpong. Cocok buat kamu yang teliti, komunikatif, dan paham material interior maupun sipil.\n\nKualifikasi:\n* Lulusan SMK atau S1 Desain Interior, Arsitektur, DPIB, atau jurusan terkait\n* Mampu membaca gambar kerja serta memahami material interior\n* Memahami gambar AutoCAD dan model 3D SketchUp\n* Memahami alur pembelian material interior dan sipil\n* Menguasai Excel atau Google Sheets\n* Teliti dan komunikatif\n\nTugas Utama:\n* Menghitung volume pekerjaan dan menyusun RAB\n* Membandingkan penawaran supplier dan memantau proses pembelian\n\nKirimkan CV terbaikmu ke wa.me/6285111236522. Jangan lupa tag atau share ke temanmu yang sesuai dengan posisi ini!\n\n--- [OCR] ---\n\nWE ARE\nG\nCASA WELLE\n-INTERIOR DESIGN\nHIRING\nPurchasing Interior\nLokasi: Area Gading Serpong\nKUALIFIKASI\nLulusan SMK atau S1 Desain Interior,\nArsitektur, DPiB, atau jurusan terkait\nBisa membaca gambar kerja dan\nmemahami material interior\nMemahami gambar AutoCAD dan\nmodel 3D SketchUp\nMemahami proses pembelian\nmaterial interior dan sipil\nMampu menggunakan Excel atau\nGoogle Sheets\nTeliti dan komunikatif\nTUGAS UTAMA\nHitung volume pekerjaan dan susun RAB\nBandingkan penawaran supplier dan\npantau pembelian\nKirim CV ke\n+62 851-1123-6522",
    expected: {
      jobTitle: "Purchasing Interior",
      category: null,
      locationCity: "Gading Serpong",
      employmentType: null,
      hasCompany: true,
      hasSalary: false,
      hasContact: true,
    },
  },
  {
    id: 52,
    text: "Urgently Need!\nPT Transcon Indonesia’s open hiring for :\n1. Warehouse Supervisor\n2. IT Support\n3. Admin Warehouse (PLB)\n4. Operator Forklift (Tallyman)\n5. Dinas Luar (Operasional)\n6. ⁠civil & yard building staff\n\nSend CV to :\nhttps://bit.ly/ApplyTCI2026\n\n#lokerjakarta\n#lokerjabodetabek\n#lokerlogistik\n\n--- [OCR] ---\n\nPUSAT\nLEGISTIK\nBERIKAT\nTRANSCON\nINDONESIA\nWE ARE HIRING\nLETS JOIN OUR TEAM\nWAREHOUSE SUPERVISOR\nADMIN WAREHOUSE (PLB)\nPendidikan min S1 Teknik Industri/Logistic\nPendidikan min S1 Eksakta (Sains)/Logistik\nPengalaman minimal 2 tahun sebagai Warehouse\nBerpengalaman sebagai Admin Gudang Pabeanan\nSupervisor/Koordinator\n(PLB, TPP. TPS) menjadi nilai tambah\nPengalaman mengelola gudang PLB/ sparepart heavy\nMenguasai sistem WMs & Teknologi Al\nequiment dengan jumlah SKU yang tinggi\nTerbiasa menganalisis detail data inventory/stock\nMemahami proses inbound, outbound, put away,\ndengan teliti\npicking, packing, dan stock movement\nMenguasai inventory control, cycle count, stock opname,\nMenguasai Microsoft Excel level mahir/advanced\ndan analisis selisih stok\n(formula lanjutan, pivot table, dil)\nTerbiasa menggunakan Warehouse Management System\nTeliti, disiplin, dan mampu bekerja dengan\n(WMS), Microsoft Excel & Teknologi Al\ntarget/deadline\nMemiliki kemampuan leadership, problem solving,\nMampu bekerja dalam tim maupun individu\nkomunikasi, dan koordinasi yang baik.\nMemahami regulasi kepabeanan menjadi nilai plus\nIT SUPPORT\nOPERATOR FORKLIFT (TALLYMAN)\nPendidikan min S1 Sistem Informatika/Komputer\nPendidikan min SMA/SMK\nPengalaman min 1 tahun di bidang IT Support/Help Desk\nPengalaman min 1 thn sebagai Tallyman/Checker\nMemahami dasar-dasar perangkat keras dan jaringan\nInbound/Outbound Gudang\nTerbiasa melakukan troubleshooting sistem CcTV dan\nMenguasai Inventory Stock Control & Stock Opname\nperangkat IT (Laptop/PC/Printer)\nmenggunakan WMS\nMemahami prinsip keamanan data dan sistem, serta\nTeliti, disiplin, dan mampu bekerja dalam tim maupun\ndokumentasi dan pelaporan insiden secara detail\nindividu\nKemampuan analisis masalah dan problem-solving yang\nsistematis\nMemiliki pengalaman dan terbiasa mengoperasikan\nDisiplin waktu, terorganisir, dan mampu menangani\nCounterbalance dan Reachtruck\nmultiple tickets secara bersamaan\nMemiliki SiO Forklift aktif\nCIVIL & YARD BUILDING STAFF\nDINAS LUAR (OPERASIONAL)\nPendidikan min S1 Teknik Sipil max 35 tahun\nPendidikan min SMA/SMK\nPengalaman min 1 tahun posisi yang sama\nPengalaman min 1 tahun pada posisi yang sama\nMenguasai Basic Technical & Maintenance Administration\nMemiliki pengalaman penarikan Import dan Export Container\n(yard, building, heavy equipment)\ndari/ke TPS di Port Lini 1 & Lini 2\nMemahami proses inbound, outbound, pengecekan fisik\nMemiliki Basic Understanding of Construction & Logistics\nbarang, dan administrasi penarikan barang dari\nOperations\npelabuhan/airport\nMemiliki Basic Microsoft Excel, Al, AutoCAD & SketchUp for\nMemahami dokumen operasional seperti BL, Invoice, Packing\nTechnical Support\nList, SP2, dan port charge\nMemahami tata cara pengawasan project\nSiap bekerja mobile di lapangan, termasuk area pelabuhan,\nMampu berkomunikasi dan berkoordinasi dengan baik\nbandara, dan warehouse\nSEND YOUR CV AND\nPORTOFOLIO AT:\nPENEMPATAN:\nScan QR Barcode/Link Berikut\nJAKARTA\nhttps://bit.ly/ApplyTCi2026\n@transcon.indonesia\nwww.transcon-indonesia.com",
    expected: {
      jobTitle: "Warehouse Supervisor",
      category: "gudang",
      locationCity: "Jakarta",
      employmentType: null,
      hasCompany: true,
      hasSalary: false,
      hasContact: true,
    },
  },

  // ── Sampel 53-57: kasus nyata run 24 Des 2026 (post 14024, 3445, 3446,
  //    3448, 14025). Teks 14024/3445/3446 diambil verbatim dari
  //    data/output/jobs-20261224.csv (lihat fixtures/raw-2026-12-24.ts).
  //    Post 3448 dan 14025 diambil dari logs/crawler-2026-12-24.log (entri
  //    "Masuk review."); pada 3448 baris apply contact disusun ulang dari
  //    alasan validator pada log ("apply_contact format tidak dikenali:
  //    bit.ly/WalkInInterviewZAP").
  {
    id: 53,
    text: RAW_20261224["14024"],
    expected: {
      // Poster menyebut tiga posisi (Cook Helper / Bar / Service); satu baris
      // CSV = satu posisi, jadi posisi pertama yang dipakai.
      jobTitle:       "Cook Helper",
      category:       "fnb",
      locationCity:   "Gading Serpong",
      employmentType: null,
      hasCompany:     true,
      hasSalary:      false,
      hasContact:     true,
    },
  },
  {
    id: 54,
    text: RAW_20261224["3445"],
    expected: {
      // "Posisi: Pramusaji Cafe" — yang tertulis adalah nama brand, bukan
      // posisi. Tidak ada posisi lowongan di pesan ini.
      jobTitle:       null,
      category:       "fnb",
      locationCity:   "Jakarta Barat",
      employmentType: null,
      hasCompany:     false,
      hasSalary:      false,
      hasContact:     true,
    },
  },
  {
    id: 55,
    text: RAW_20261224["3446"],
    expected: {
      jobTitle:       "Apprenticeship",
      category:       "retail",
      locationCity:   "Jakarta Selatan",
      employmentType: null,
      hasCompany:     true,
      hasSalary:      true,
      hasContact:     true,
    },
  },
  {
    id: 56,
    text: `🚨 WALK IN INTERVIEW ZAP GROUP! 🚨

Kesempatan bergabung bersama ZAP Group! Saat ini tersedia posisi:

✨ Facial Therapist
✨ Perawat

📍 Jakarta Timur
ZAP Clinic Travoy Hub

📍 Jakarta Pusat
ZAP Clinic Grand Indonesia

🗓️ Rabu, 16 Desember 2026
⏰ 10.00 WIB – selesai
👔 Dresscode: Professional Look

Silakan isi form bit.ly/WalkInInterviewZAP`,
    expected: {
      jobTitle:       "Facial Therapist",
      category:       null,
      locationCity:   "Jakarta Timur",
      employmentType: null,
      hasCompany:     false,
      hasSalary:      false,
      hasContact:     true,
    },
  },
  {
    id: 57,
    text: `📢 DIBUTUHKAN SEGERA – PART TIME ADMIN LIVE

Dibuka lowongan kerja untuk posisi:

📌 Posisi: Part Time Admin Live
📍 Penempatan: Alam Sutera, Tangerang Selatan

⏰ Jam Kerja: 15.00–21.00 WIB
📅 Hari Kerja: 4 hari dalam seminggu

📩 Kirim CV ke: laurenaprilliawork@gmail.com
Subject: Lamaran Part Time`,
    expected: {
      jobTitle:       "Admin Live",
      // Administrasi/back-office → "lainnya" (B1). Dahulu: null, karena
      // "Admin Live" tidak masuk kategori mana pun pada daftar keyword.
      category:       "lainnya",
      locationCity:   "Tangerang Selatan",
      employmentType: "part_time",
      hasCompany:     false,
      hasSalary:      false,
      hasContact:     true,
    },
  },
];