-- Skema PostgreSQL untuk data lowongan blue-collar.
-- Sumber kebenaran skema dipakai bersama oleh crawler dan bluecollar-job-cms.
--
-- Dua lapis:
--   1. Lapis publikasi (ERD Loker Blue Collar): lowongan yang sudah dikurasi dan siap ditampilkan.
--      companies, job_categories, locations, benefits, job_posts, job_post_requirements,
--      job_post_benefits, job_post_apply_channels.
--   2. Lapis staging (hasil crawling mentah): crawl_runs, raw_job_postings.
--      Diisi crawler, dikurasi di CMS, lalu dipublikasikan ke job_posts.
--   Ditambah akun CMS (cms_users) untuk login tim kurator.
--
-- File ini aman dijalankan berulang kali.

-- ---------------------------------------------------------------------------
-- Lapis publikasi (ERD Loker Blue Collar)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS companies (
    id         BIGSERIAL PRIMARY KEY,
    name       TEXT        NOT NULL,
    slug       TEXT        NOT NULL UNIQUE,
    logo_url   TEXT,
    industry   TEXT,
    address    TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS job_categories (
    id   BIGSERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS locations (
    id       BIGSERIAL PRIMARY KEY,
    province TEXT NOT NULL,
    city     TEXT NOT NULL,
    -- Kawasan, kecamatan, atau gedung.
    area     TEXT,
    -- Satu lokasi hanya dicatat sekali. NULLS NOT DISTINCT (PostgreSQL 15+) membuat
    -- dua baris tanpa area tetap dianggap sama.
    CONSTRAINT locations_province_city_area_key UNIQUE NULLS NOT DISTINCT (province, city, area)
);

CREATE TABLE IF NOT EXISTS benefits (
    id   BIGSERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS job_posts (
    id                     BIGSERIAL PRIMARY KEY,
    company_id             BIGINT      NOT NULL REFERENCES companies (id),
    category_id            BIGINT      NOT NULL REFERENCES job_categories (id),
    location_id            BIGINT      NOT NULL REFERENCES locations (id),
    title                  TEXT        NOT NULL,
    slug                   TEXT        NOT NULL UNIQUE,
    -- Uraian tugas.
    description            TEXT,
    employment_type        TEXT        CHECK (employment_type IN ('tetap', 'kontrak', 'harian', 'mitra', 'magang')),
    contract_months        INTEGER,
    quota                  INTEGER,
    gender                 TEXT        CHECK (gender IN ('pria', 'wanita', 'semua')),
    min_age                INTEGER,
    max_age                INTEGER,
    min_education          TEXT        CHECK (min_education IN ('tidak_ada', 'sd', 'smp', 'sma_smk', 'd3', 's1')),
    min_height_cm          INTEGER,
    fresh_graduate_welcome BOOLEAN,
    shift_work             BOOLEAN,
    salary_type            TEXT        CHECK (salary_type IN ('umk', 'tetap', 'rentang', 'pokok_plus_insentif', 'nego')),
    salary_min             INTEGER,
    salary_max             INTEGER,
    salary_note            TEXT,
    is_free_of_charge      BOOLEAN,
    status                 TEXT        NOT NULL DEFAULT 'draft'
                           CHECK (status IN ('draft', 'published', 'closed', 'archived')),
    published_at           TIMESTAMPTZ,
    expires_at             TIMESTAMPTZ,
    -- Soft delete.
    deleted_at             TIMESTAMPTZ,
    created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT job_posts_salary_range_check CHECK (salary_min <= salary_max),
    CONSTRAINT job_posts_age_range_check    CHECK (min_age <= max_age)
);

CREATE TABLE IF NOT EXISTS job_post_requirements (
    id           BIGSERIAL PRIMARY KEY,
    job_post_id  BIGINT  NOT NULL REFERENCES job_posts (id) ON DELETE CASCADE,
    type         TEXT    NOT NULL
                 CHECK (type IN ('umum', 'fisik', 'sim', 'sertifikat', 'aset', 'dokumen', 'keahlian')),
    description  TEXT    NOT NULL,
    -- false berarti "diutamakan".
    is_mandatory BOOLEAN NOT NULL DEFAULT true,
    sort_order   INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS job_post_benefits (
    job_post_id BIGINT NOT NULL REFERENCES job_posts (id) ON DELETE CASCADE,
    benefit_id  BIGINT NOT NULL REFERENCES benefits (id),
    note        TEXT,
    PRIMARY KEY (job_post_id, benefit_id)
);

CREATE TABLE IF NOT EXISTS job_post_apply_channels (
    id            BIGSERIAL PRIMARY KEY,
    job_post_id   BIGINT  NOT NULL REFERENCES job_posts (id) ON DELETE CASCADE,
    channel       TEXT    NOT NULL
                  CHECK (channel IN ('whatsapp', 'form', 'email', 'walk_in', 'aplikasi')),
    -- Nomor WA, URL, email, atau alamat. Data pribadi: jangan ditulis ke log.
    value         TEXT    NOT NULL,
    schedule_note TEXT,
    sort_order    INTEGER NOT NULL DEFAULT 0
);

-- Untuk database dari versi skema sebelumnya: tambahkan kolom dan aturan yang baru.
-- Baris lama mendapat created_at/updated_at = waktu skrip ini dijalankan.
-- Kalau sudah ada lokasi ganda atau rentang terbalik, perbaiki datanya dulu; skrip akan berhenti dengan error.
ALTER TABLE job_posts ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE job_posts ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'locations_province_city_area_key') THEN
        ALTER TABLE locations ADD CONSTRAINT locations_province_city_area_key
            UNIQUE NULLS NOT DISTINCT (province, city, area);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'job_posts_salary_range_check') THEN
        ALTER TABLE job_posts ADD CONSTRAINT job_posts_salary_range_check CHECK (salary_min <= salary_max);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'job_posts_age_range_check') THEN
        ALTER TABLE job_posts ADD CONSTRAINT job_posts_age_range_check CHECK (min_age <= max_age);
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS job_posts_company_idx            ON job_posts (company_id);
CREATE INDEX IF NOT EXISTS job_posts_category_idx           ON job_posts (category_id);
CREATE INDEX IF NOT EXISTS job_posts_location_idx           ON job_posts (location_id);
CREATE INDEX IF NOT EXISTS job_posts_status_published_idx   ON job_posts (status, published_at DESC);
CREATE INDEX IF NOT EXISTS job_post_requirements_post_idx   ON job_post_requirements (job_post_id);
CREATE INDEX IF NOT EXISTS job_post_apply_channels_post_idx ON job_post_apply_channels (job_post_id);

-- Kategori awal, sama dengan nilai kolom raw_job_postings.category (docs/data-dictionary.md).
INSERT INTO job_categories (name, slug) VALUES
    ('Driver', 'driver'),
    ('Kurir', 'kurir'),
    ('Gudang', 'gudang'),
    ('Security', 'security'),
    ('Kebersihan', 'kebersihan'),
    ('Produksi', 'produksi'),
    ('Retail', 'retail'),
    ('F&B', 'fnb'),
    ('Konstruksi', 'konstruksi'),
    ('Teknisi', 'teknisi'),
    ('Lainnya', 'lainnya')
ON CONFLICT (slug) DO NOTHING;

-- ---------------------------------------------------------------------------
-- Lapis staging (hasil crawling mentah)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS crawl_runs (
    id              BIGSERIAL PRIMARY KEY,
    source          TEXT        NOT NULL,
    started_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at     TIMESTAMPTZ,
    status          TEXT        NOT NULL DEFAULT 'running'
                    CHECK (status IN ('running', 'success', 'failed')),
    items_found     INTEGER     NOT NULL DEFAULT 0,
    items_new       INTEGER     NOT NULL DEFAULT 0,
    items_duplicate INTEGER     NOT NULL DEFAULT 0,
    error_message   TEXT
);

-- Untuk database dari versi skema sebelumnya: tabel staging dulu bernama job_postings.
-- Ganti nama tabel, sequence, constraint, dan index-nya tanpa menyentuh datanya.
DO $$
DECLARE r record;
BEGIN
    IF to_regclass('job_postings') IS NOT NULL AND to_regclass('raw_job_postings') IS NULL THEN
        ALTER TABLE job_postings RENAME TO raw_job_postings;
        ALTER SEQUENCE IF EXISTS job_postings_id_seq RENAME TO raw_job_postings_id_seq;
        FOR r IN SELECT conname FROM pg_constraint
                 WHERE conrelid = 'raw_job_postings'::regclass AND conname LIKE 'job\_postings\_%' LOOP
            EXECUTE format('ALTER TABLE raw_job_postings RENAME CONSTRAINT %I TO %I', r.conname, 'raw_' || r.conname);
        END LOOP;
        FOR r IN SELECT c.relname FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
                 WHERE i.indrelid = 'raw_job_postings'::regclass AND c.relname LIKE 'job\_postings\_%' LOOP
            EXECUTE format('ALTER INDEX %I RENAME TO %I', r.relname, 'raw_' || r.relname);
        END LOOP;
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS raw_job_postings (
    id                BIGSERIAL PRIMARY KEY,
    crawl_run_id      BIGINT      REFERENCES crawl_runs (id),
    source            TEXT        NOT NULL,
    source_url        TEXT        NOT NULL,
    source_post_id    TEXT,
    dedupe_hash       CHAR(64)    NOT NULL UNIQUE,
    title             TEXT        NOT NULL,
    company_name      TEXT,
    category          TEXT        NOT NULL,
    employment_type   TEXT        CHECK (employment_type IN ('full_time', 'part_time', 'contract', 'daily', 'freelance')),
    location_city     TEXT,
    location_province TEXT,
    salary_min        INTEGER,
    salary_max        INTEGER,
    salary_period     TEXT        CHECK (salary_period IN ('month', 'day', 'hour')),
    requirements      TEXT,
    apply_contact     TEXT,
    raw_text          TEXT        NOT NULL,
    posted_at         TIMESTAMPTZ,
    crawled_at        TIMESTAMPTZ NOT NULL,
    -- Diisi dari CMS saat data dikurasi.
    review_status     TEXT        NOT NULL DEFAULT 'pending'
                      CHECK (review_status IN ('pending', 'valid', 'duplicate', 'invalid', 'expired')),
    reviewed_at       TIMESTAMPTZ,
    -- Lowongan publikasi yang dibuat dari postingan ini. Beberapa postingan duplikat
    -- dari sumber berbeda boleh menunjuk ke job_post yang sama.
    job_post_id       BIGINT      REFERENCES job_posts (id),
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Untuk database yang dibuat dari versi skema sebelumnya (belum punya job_post_id).
ALTER TABLE raw_job_postings ADD COLUMN IF NOT EXISTS job_post_id BIGINT REFERENCES job_posts (id);

-- Alasan kenapa posting masuk antrean kurasi (dipisi crawler saat menulis baris staging).
-- Dipisah dari review_status supaya status tetap satu kata untuk mesin, sementara
-- alasan disimpan lengkap untuk dibaca kurator.
ALTER TABLE raw_job_postings ADD COLUMN IF NOT EXISTS review_reasons TEXT[];

-- Lapisan staging boleh menyimpan posting yang belum lengkap: inilah gunanya
-- antrean kurasi. Postingan tanpa judul atau tanpa kategori harus tetap tersimpan
-- supaya kurator bisa melengkapinya, bukan hilang.
-- Lapisan publikasi (job_posts) TIDAK ikut dilonggarkan — judul dan kategori tetap wajib di sana.
ALTER TABLE raw_job_postings ALTER COLUMN title    DROP NOT NULL;
ALTER TABLE raw_job_postings ALTER COLUMN category DROP NOT NULL;

CREATE INDEX IF NOT EXISTS raw_job_postings_source_crawled_idx ON raw_job_postings (source, crawled_at DESC);
CREATE INDEX IF NOT EXISTS raw_job_postings_category_idx       ON raw_job_postings (category);
CREATE INDEX IF NOT EXISTS raw_job_postings_city_idx           ON raw_job_postings (location_city);
CREATE INDEX IF NOT EXISTS raw_job_postings_review_status_idx  ON raw_job_postings (review_status);
CREATE INDEX IF NOT EXISTS raw_job_postings_job_post_idx       ON raw_job_postings (job_post_id);
CREATE INDEX IF NOT EXISTS crawl_runs_source_started_idx       ON crawl_runs (source, started_at DESC);

-- ---------------------------------------------------------------------------
-- Akun CMS
-- ---------------------------------------------------------------------------
-- Akun tim yang boleh login ke bluecollar-job-cms. Tidak ada pendaftaran publik:
-- akun dibuat oleh admin. Email dan nama adalah data pribadi, jadi jangan ditulis ke log,
-- dan password_hash tidak boleh dikirim ke browser.

CREATE TABLE IF NOT EXISTS cms_users (
    id                  BIGSERIAL PRIMARY KEY,
    -- Disimpan huruf kecil tanpa spasi di ujung, jadi UNIQUE otomatis tidak membedakan
    -- huruf besar-kecil. Aplikasi menormalkan email sebelum INSERT dan saat login.
    email               TEXT        NOT NULL UNIQUE
                        CHECK (email = lower(btrim(email)) AND email LIKE '_%@_%._%'),
    full_name           TEXT        NOT NULL CHECK (btrim(full_name) <> ''),
    -- Hash scrypt (bawaan nuxt-auth-utils), argon2id, atau bcrypt lengkap dengan parameternya. Password asli tidak pernah disimpan;
    -- CHECK ini menolak nilai yang bukan hash.
    password_hash       TEXT        NOT NULL CHECK (password_hash ~ '^\$(scrypt|argon2id|2[aby])\$'),
    role                TEXT        NOT NULL DEFAULT 'kurator' CHECK (role IN ('admin', 'kurator')),
    -- Akun tidak dihapus supaya jejak siapa mengerjakan apa tetap ada. Akun nonaktif tidak bisa
    -- login, dan session-nya ditolak pada request berikutnya.
    is_active           BOOLEAN     NOT NULL DEFAULT true,
    -- Session yang dibuat sebelum waktu ini ditolak, jadi ganti password mengakhiri semua session lama.
    password_changed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- Batas percobaan login: naik setiap password salah, kembali 0 setelah login berhasil.
    failed_login_count  INTEGER     NOT NULL DEFAULT 0 CHECK (failed_login_count >= 0),
    locked_until        TIMESTAMPTZ,
    last_login_at       TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);