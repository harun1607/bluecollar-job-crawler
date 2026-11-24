-- Skema PostgreSQL untuk data lowongan blue-collar.
-- Sumber kebenaran skema dipakai bersama oleh crawler dan bluecollar-job-cms.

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

CREATE TABLE IF NOT EXISTS job_postings (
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
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS job_postings_source_crawled_idx ON job_postings (source, crawled_at DESC);
CREATE INDEX IF NOT EXISTS job_postings_category_idx       ON job_postings (category);
CREATE INDEX IF NOT EXISTS job_postings_city_idx           ON job_postings (location_city);
CREATE INDEX IF NOT EXISTS job_postings_review_status_idx  ON job_postings (review_status);
CREATE INDEX IF NOT EXISTS crawl_runs_source_started_idx   ON crawl_runs (source, started_at DESC);
