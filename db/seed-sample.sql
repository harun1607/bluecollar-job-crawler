-- Data contoh: 5 baris untuk setiap tabel, supaya CMS dan query bisa dicoba sebelum ada hasil crawling.
-- job_categories tidak ditambah karena schema.sql sudah mengisi 11 kategori.
--
-- Semua perusahaan, nomor, email, dan link di sini fiktif.
-- Jalankan setelah schema.sql:
--   psql -h <host> -U <user> -d <database> -v ON_ERROR_STOP=1 -1 -f db/seed-sample.sql
-- File ini aman dijalankan berulang kali; baris yang sudah ada tidak ditambah lagi.
-- Cara menghapus semua data contoh ada di bagian paling bawah.

-- ---------------------------------------------------------------------------
-- Lapis publikasi
-- ---------------------------------------------------------------------------

INSERT INTO companies (name, slug, logo_url, industry, address) VALUES
    ('PT Contoh Logistik Nusantara', 'contoh-logistik-nusantara', 'https://example.com/logo/logistik.png', 'Logistik', 'Kawasan Industri Jababeka, Cikarang, Kabupaten Bekasi'),
    ('PT Contoh Kurir Kilat',        'contoh-kurir-kilat',        NULL,                                     'Ekspedisi', 'Cakung, Jakarta Timur'),
    ('PT Contoh Pangan Sejahtera',   'contoh-pangan-sejahtera',   'https://example.com/logo/pangan.png',   'Manufaktur makanan', 'Cikupa, Kabupaten Tangerang'),
    ('PT Contoh Ritel Mandiri',      'contoh-ritel-mandiri',      NULL,                                     'Retail', 'Kota Bandung'),
    ('PT Contoh Jaga Aman',          'contoh-jaga-aman',          NULL,                                     'Jasa keamanan', 'Rungkut, Kota Surabaya')
ON CONFLICT (slug) DO NOTHING;

-- Baris Bandung tanpa area: karena NULLS NOT DISTINCT, baris ini juga tidak bisa tercatat dua kali.
INSERT INTO locations (province, city, area) VALUES
    ('Jawa Barat',  'Kabupaten Bekasi',    'Kawasan Industri Jababeka'),
    ('DKI Jakarta', 'Jakarta Timur',       'Cakung'),
    ('Banten',      'Kabupaten Tangerang', 'Cikupa'),
    ('Jawa Barat',  'Kota Bandung',        NULL),
    ('Jawa Timur',  'Kota Surabaya',       'Rungkut')
ON CONFLICT ON CONSTRAINT locations_province_city_area_key DO NOTHING;

INSERT INTO benefits (name, slug) VALUES
    ('BPJS Ketenagakerjaan', 'bpjs-ketenagakerjaan'),
    ('BPJS Kesehatan',       'bpjs-kesehatan'),
    ('Mess',                 'mess'),
    ('Uang makan',           'uang-makan'),
    ('Lembur',               'lembur')
ON CONFLICT (slug) DO NOTHING;

-- Lima lowongan dengan status berbeda: 3 published, 1 draft, 1 closed.
INSERT INTO job_posts (
    company_id, category_id, location_id, title, slug, description,
    employment_type, contract_months, quota, gender, min_age, max_age, min_education, min_height_cm,
    fresh_graduate_welcome, shift_work, salary_type, salary_min, salary_max, salary_note,
    is_free_of_charge, status, published_at, expires_at
)
SELECT c.id, k.id, l.id, v.title, v.slug, v.description,
       v.employment_type, v.contract_months, v.quota, v.gender, v.min_age, v.max_age, v.min_education, v.min_height_cm,
       v.fresh_graduate_welcome, v.shift_work, v.salary_type, v.salary_min, v.salary_max, v.salary_note,
       v.is_free_of_charge, v.status, v.published_at, v.expires_at
FROM (VALUES
    ('contoh-logistik-nusantara', 'driver', 'Kabupaten Bekasi', 'Kawasan Industri Jababeka',
     'Driver Truk Engkel', 'contoh-driver-truk-engkel-bekasi',
     'Mengantar barang dari gudang Cikarang ke toko di Jabodetabek. Rute dan muatan diatur admin gudang.',
     'kontrak', 12, 5, 'pria', 23, 45, 'sma_smk', NULL::int,
     false, false, 'umk', NULL::int, NULL::int, 'UMK Kabupaten Bekasi',
     true, 'published', timestamptz '2026-11-25 09:00+07', timestamptz '2026-12-25 23:59+07'),
    ('contoh-kurir-kilat', 'kurir', 'Jakarta Timur', 'Cakung',
     'Kurir Motor', 'contoh-kurir-motor-jakarta-timur',
     'Mengantar paket ke pelanggan di wilayah Jakarta Timur. Jam kerja fleksibel.',
     'mitra', NULL, 20, 'semua', 18, 40, 'smp', NULL,
     true, false, 'pokok_plus_insentif', 3000000, 6000000, 'Pokok ditambah insentif per paket terkirim',
     true, 'published', timestamptz '2026-11-27 10:00+07', timestamptz '2026-12-31 23:59+07'),
    ('contoh-pangan-sejahtera', 'produksi', 'Kabupaten Tangerang', 'Cikupa',
     'Operator Produksi', 'contoh-operator-produksi-cikupa',
     'Mengoperasikan mesin pengemasan dan memeriksa kualitas produk di lini produksi.',
     'kontrak', 6, 30, 'wanita', 18, 28, 'sma_smk', 150,
     true, true, 'rentang', 4900000, 5300000, NULL,
     true, 'published', timestamptz '2026-11-28 08:00+07', timestamptz '2026-12-20 23:59+07'),
    ('contoh-ritel-mandiri', 'retail', 'Kota Bandung', NULL,
     'Pramuniaga', 'contoh-pramuniaga-bandung',
     'Melayani pembeli, menata barang di rak, dan membantu kasir saat ramai.',
     'tetap', NULL, 3, 'semua', 18, 30, 'sma_smk', NULL,
     true, true, 'tetap', 3800000, 3800000, NULL,
     true, 'draft', NULL, NULL),
    ('contoh-jaga-aman', 'security', 'Kota Surabaya', 'Rungkut',
     'Satpam Pabrik', 'contoh-satpam-pabrik-surabaya',
     'Menjaga pos masuk pabrik, memeriksa tamu dan kendaraan, serta patroli area.',
     'kontrak', 12, 4, 'pria', 21, 40, 'sma_smk', 165,
     false, true, 'tetap', 4725000, 4725000, NULL,
     true, 'closed', timestamptz '2026-10-01 09:00+07', timestamptz '2026-10-31 23:59+07')
) AS v (company_slug, category_slug, city, area, title, slug, description,
        employment_type, contract_months, quota, gender, min_age, max_age, min_education, min_height_cm,
        fresh_graduate_welcome, shift_work, salary_type, salary_min, salary_max, salary_note,
        is_free_of_charge, status, published_at, expires_at)
JOIN companies c      ON c.slug = v.company_slug
JOIN job_categories k ON k.slug = v.category_slug
JOIN locations l      ON l.city = v.city AND l.area IS NOT DISTINCT FROM v.area
ON CONFLICT (slug) DO NOTHING;

-- Tabel di bawah tidak punya kunci unik selain id, jadi baris yang sudah ada dicek dengan NOT EXISTS.

INSERT INTO job_post_requirements (job_post_id, type, description, is_mandatory, sort_order)
SELECT jp.id, v.type, v.description, v.is_mandatory, v.sort_order
FROM (VALUES
    ('contoh-driver-truk-engkel-bekasi', 'sim',        'SIM B1 Umum masih berlaku',          true,  1),
    ('contoh-kurir-motor-jakarta-timur', 'aset',       'Punya motor dan HP Android sendiri', true,  1),
    ('contoh-operator-produksi-cikupa',  'fisik',      'Tinggi badan minimal 150 cm',        true,  1),
    ('contoh-pramuniaga-bandung',        'keahlian',   'Pernah bekerja sebagai kasir',       false, 1),
    ('contoh-satpam-pabrik-surabaya',    'sertifikat', 'Sertifikat Gada Pratama',            true,  1)
) AS v (post_slug, type, description, is_mandatory, sort_order)
JOIN job_posts jp ON jp.slug = v.post_slug
WHERE NOT EXISTS (
    SELECT 1 FROM job_post_requirements r WHERE r.job_post_id = jp.id AND r.description = v.description
);

INSERT INTO job_post_benefits (job_post_id, benefit_id, note)
SELECT jp.id, b.id, v.note
FROM (VALUES
    ('contoh-driver-truk-engkel-bekasi', 'bpjs-ketenagakerjaan', NULL),
    ('contoh-kurir-motor-jakarta-timur', 'uang-makan',           'Rp25.000 per hari kerja'),
    ('contoh-operator-produksi-cikupa',  'mess',                 'Mess gratis dekat pabrik'),
    ('contoh-pramuniaga-bandung',        'bpjs-kesehatan',       NULL),
    ('contoh-satpam-pabrik-surabaya',    'lembur',               'Dihitung per jam sesuai aturan')
) AS v (post_slug, benefit_slug, note)
JOIN job_posts jp ON jp.slug = v.post_slug
JOIN benefits b   ON b.slug = v.benefit_slug
ON CONFLICT (job_post_id, benefit_id) DO NOTHING;

INSERT INTO job_post_apply_channels (job_post_id, channel, value, schedule_note, sort_order)
SELECT jp.id, v.channel, v.value, v.schedule_note, v.sort_order
FROM (VALUES
    ('contoh-driver-truk-engkel-bekasi', 'whatsapp', '081200000001',                         NULL,                          1),
    ('contoh-kurir-motor-jakarta-timur', 'aplikasi', 'https://example.com/aplikasi-kurir',   NULL,                          1),
    ('contoh-operator-produksi-cikupa',  'form',     'https://example.com/lamar/operator',   NULL,                          1),
    ('contoh-pramuniaga-bandung',        'email',    'hrd@example.com',                      NULL,                          1),
    ('contoh-satpam-pabrik-surabaya',    'walk_in',  'Jl. Contoh Raya No. 1, Rungkut, Surabaya', 'Senin–Jumat, 09.00–14.00', 1)
) AS v (post_slug, channel, value, schedule_note, sort_order)
JOIN job_posts jp ON jp.slug = v.post_slug
WHERE NOT EXISTS (
    SELECT 1 FROM job_post_apply_channels a
    WHERE a.job_post_id = jp.id AND a.channel = v.channel AND a.value = v.value
);

-- ---------------------------------------------------------------------------
-- Lapis staging
-- ---------------------------------------------------------------------------

-- Lima run: 3 success, 1 failed, 1 masih running.
INSERT INTO crawl_runs (source, started_at, finished_at, status, items_found, items_new, items_duplicate, error_message)
SELECT v.source, v.started_at, v.finished_at, v.status, v.items_found, v.items_new, v.items_duplicate, v.error_message
FROM (VALUES
    ('instagram', timestamptz '2026-11-24 07:00+07', timestamptz '2026-11-24 07:12+07', 'success', 12, 10, 2, NULL),
    ('telegram',  timestamptz '2026-11-26 07:00+07', timestamptz '2026-11-26 07:05+07', 'success', 8,  8,  0, NULL),
    ('jobstreet', timestamptz '2026-11-26 07:30+07', timestamptz '2026-11-26 07:31+07', 'failed',  0,  0,  0, 'HTTP 429 Too Many Requests'),
    ('glints',    timestamptz '2026-11-27 07:00+07', timestamptz '2026-11-27 07:20+07', 'success', 25, 21, 4, NULL),
    ('loker_id',  timestamptz '2026-11-28 07:00+07', NULL::timestamptz,                  'running', 3,  3,  0, NULL)
) AS v (source, started_at, finished_at, status, items_found, items_new, items_duplicate, error_message)
WHERE NOT EXISTS (
    SELECT 1 FROM crawl_runs r WHERE r.source = v.source AND r.started_at = v.started_at
);

-- Lima postingan mentah: 3 valid (sudah jadi job_posts), 1 duplicate dari sumber lain, 1 masih pending.
-- dedupe_hash dihitung dengan aturan yang sama seperti dedupeHash() di src/job-posting.ts.
INSERT INTO raw_job_postings (
    crawl_run_id, source, source_url, source_post_id, dedupe_hash, title, company_name, category,
    employment_type, location_city, location_province, salary_min, salary_max, salary_period,
    requirements, apply_contact, raw_text, posted_at, crawled_at, review_status, reviewed_at, job_post_id
)
SELECT cr.id, v.source, v.source_url, v.source_post_id,
       encode(sha256(convert_to(concat_ws('|',
           trim(regexp_replace(lower(v.source), '\s+', ' ', 'g')),
           trim(regexp_replace(lower(v.title), '\s+', ' ', 'g')),
           trim(regexp_replace(lower(coalesce(v.company_name, '')), '\s+', ' ', 'g')),
           trim(regexp_replace(lower(coalesce(v.location_city, '')), '\s+', ' ', 'g'))
       ), 'UTF8')), 'hex'),
       v.title, v.company_name, v.category,
       v.employment_type, v.location_city, v.location_province, v.salary_min, v.salary_max, v.salary_period,
       v.requirements, v.apply_contact, v.raw_text, v.posted_at, v.crawled_at, v.review_status, v.reviewed_at, jp.id
FROM (VALUES
    ('instagram', timestamptz '2026-11-24 07:00+07', 'https://www.instagram.com/p/CONTOH001/', 'CONTOH001',
     'Driver Truk Engkel', 'PT Contoh Logistik Nusantara', 'driver', 'contract', 'Kabupaten Bekasi', 'Jawa Barat',
     NULL::int, NULL::int, NULL, 'SIM B1 Umum, pria 23-45 tahun', '081200000001',
     'LOKER DRIVER ENGKEL Cikarang. Kontrak 1 tahun, gaji UMK. Syarat SIM B1 Umum. Kirim CV ke WA 081200000001',
     timestamptz '2026-11-23 19:30+07', timestamptz '2026-11-24 07:03+07', 'valid', timestamptz '2026-11-25 08:45+07',
     'contoh-driver-truk-engkel-bekasi'),
    ('telegram', timestamptz '2026-11-26 07:00+07', 'https://t.me/contoh_loker/101', '101',
     'Kurir Motor', 'PT Contoh Kurir Kilat', 'kurir', 'freelance', 'Jakarta Timur', 'DKI Jakarta',
     3000000, 6000000, 'month', 'Punya motor dan HP Android', 'https://example.com/aplikasi-kurir',
     'Dicari kurir motor area Jaktim, penghasilan 3-6 juta per bulan. Daftar lewat aplikasi.',
     timestamptz '2026-11-25 12:00+07', timestamptz '2026-11-26 07:02+07', 'valid', timestamptz '2026-11-27 09:30+07',
     'contoh-kurir-motor-jakarta-timur'),
    ('glints', timestamptz '2026-11-27 07:00+07', 'https://glints.com/id/opportunities/jobs/contoh-operator-produksi/0001', 'contoh-0001',
     'Operator Produksi', 'PT Contoh Pangan Sejahtera', 'produksi', 'contract', 'Kabupaten Tangerang', 'Banten',
     4900000, 5300000, 'month', 'Wanita 18-28 tahun, tinggi minimal 150 cm, bersedia shift', 'https://example.com/lamar/operator',
     'Operator Produksi (Wanita) Cikupa. Kontrak 6 bulan, gaji 4,9-5,3 juta. Mess gratis.',
     timestamptz '2026-11-26 15:00+07', timestamptz '2026-11-27 07:08+07', 'valid', timestamptz '2026-11-28 07:50+07',
     'contoh-operator-produksi-cikupa'),
    -- Lowongan yang sama dengan baris instagram di atas, ditemukan lagi di Telegram.
    ('telegram', timestamptz '2026-11-26 07:00+07', 'https://t.me/contoh_loker/102', '102',
     'Driver Engkel Cikarang', 'PT Contoh Logistik Nusantara', 'driver', 'contract', 'Kabupaten Bekasi', 'Jawa Barat',
     NULL, NULL, NULL, 'SIM B1 Umum', '081200000001',
     'Butuh cepat driver engkel Cikarang, UMK, kontrak 1 thn. WA 081200000001',
     timestamptz '2026-11-25 20:10+07', timestamptz '2026-11-26 07:04+07', 'duplicate', timestamptz '2026-11-27 09:40+07',
     'contoh-driver-truk-engkel-bekasi'),
    ('loker_id', timestamptz '2026-11-28 07:00+07', 'https://www.loker.id/contoh-helper-gudang-0001.html', NULL,
     'Helper Gudang', 'CV Contoh Gudang Jaya', 'gudang', 'daily', 'Kota Surabaya', 'Jawa Timur',
     150000, 150000, 'day', 'Pria, kuat angkat barang', 'gudang@example.com',
     'Helper gudang harian Surabaya, Rp150.000/hari. Kirim lamaran ke gudang@example.com',
     timestamptz '2026-11-27 21:00+07', timestamptz '2026-11-28 07:01+07', 'pending', NULL::timestamptz,
     NULL)
) AS v (source, run_started_at, source_url, source_post_id, title, company_name, category,
        employment_type, location_city, location_province, salary_min, salary_max, salary_period,
        requirements, apply_contact, raw_text, posted_at, crawled_at, review_status, reviewed_at, post_slug)
JOIN crawl_runs cr     ON cr.source = v.source AND cr.started_at = v.run_started_at
LEFT JOIN job_posts jp ON jp.slug = v.post_slug
ON CONFLICT (dedupe_hash) DO NOTHING;

-- ---------------------------------------------------------------------------
-- Menghapus data contoh (jalankan manual kalau perlu, urutannya penting):
--
--   CREATE TEMP TABLE sample_runs AS
--       SELECT id FROM crawl_runs WHERE (source, started_at) IN (
--           ('instagram', '2026-11-24 07:00+07'), ('telegram', '2026-11-26 07:00+07'),
--           ('jobstreet', '2026-11-26 07:30+07'), ('glints', '2026-11-27 07:00+07'),
--           ('loker_id', '2026-11-28 07:00+07'));
--   DELETE FROM raw_job_postings WHERE crawl_run_id IN (SELECT id FROM sample_runs);
--   DELETE FROM crawl_runs WHERE id IN (SELECT id FROM sample_runs);
--   DELETE FROM job_posts WHERE slug LIKE 'contoh-%';   -- syarat, benefit, dan cara melamar ikut terhapus (CASCADE)
--   DELETE FROM companies WHERE slug LIKE 'contoh-%';
--
-- locations dan benefits dibiarkan karena isinya data master yang wajar dipakai lowongan asli.
-- ---------------------------------------------------------------------------
