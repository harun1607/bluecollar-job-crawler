# Usulan keputusan: penyimpanan audit AI (ADR-08) dan scheduler crawl (ADR-10)

Dua keputusan arsitektur masih terbuka dan **menunggu keputusan mentor**. Dokumen ini bukan keputusan — berisi pilihan, dampak, dan rekomendasi supaya keputusan bisa diambil tanpa murky.

Status per 23 Des 2026:
- ADR-08 — Penyimpanan permanen jejak AI. **Belum dikerjakan.** JSONL dipakai sementara.
- ADR-10 — Scheduler crawl. **Belum dikonfigurasi.** Milik lingkungan deployment.

Rujukan: [TDD-Bluecollar-Gemini-Vision-v1.0.md](../Docs-Prep-Repair/TDD-Bluecollar-Gemini-Vision-v1.0.md) §16.2 dan §23.1. Format data AI sudah dijelaskan di [data-dictionary.md](data-dictionary.md).

---

## 1. ADR-08 — Di mana jejak AI disimpan permanen?

### Masalah

Jejak AI sekarang hanya ada di file: `data/audit/gemini-audit.jsonl`, `data/gemini-registry.json`, `data/gemini-usage.json`. File-file ini:

- hilang kalau mesinnya hilang atau file-nya terhapus;
- sulit dicari dan dihitung ulang (mis. "berapa banyak konflik AI minggu lalu");
- tidak punya retensi — file bertambah terus;
- tidak terhubung ke `crawl_runs`, jadi tidak bisa ditelusuri per run di database.

Akibatnya, keputusan penting soal AI (mode `active` vs `shadow`, field mana yang layak diaktifkan) sulit dibuktikan dengan data operasional — hanya ada benchmark offline 12 item.

### Pilihan

| Opsi | Cara kerja | Untung | Rugi |
|---|---|---|---|
| **A. JSONL + retensi file** | Tetap di file, tambahkan rotasi harian/mingguan dan masa simpan (mis. 90 hari) | Nol perubahan skema; kompleksitas paling rendah | Sulit dianalisis; tidak bisa di-join dengan data lowongan; tetap hilang kalau mesin hilang |
| **B. Tabel PostgreSQL `extraction_ai_runs`** | Tabel baru di `db/schema.sql`, ditulis per request AI | Bisa di-query, bisa di-join dengan `crawl_runs` dan staging, retensi lewat DELETE terjadwal | Perlu migrasi + reviewer; data pribadi perlu dipilah; ukuran database bertambah |
| **C. Hibrida** | Ringkasan per run masuk tabel; detail per request tetap JSONL (arsip) | Query cepat untuk laporan tanpa menyimpan payload lengkap | Dua tempat penyimpanan; perlu aturan sinkronisasi |

### Rekomendasi

**Opsi B (tabel PostgreSQL), dengan batasan penyimpanan payload.**

Alasannya:

1. Repositori ini sudah menjadikan PostgreSQL sebagai sumber kebenaran bersama antara crawler dan CMS. Jejak AI yang hanya ada di file lokal tidak bisa dipakai CMS (mis. menampilkan "posting ini diperbaiki AI") — padahal itu kemungkinan besar yang akan ditanyakan mentor nanti.
2. Permintaan mentor dalam konteks proyek ini berbunyi "satu sumber kebenaran untuk kontrak data" ([master checklist](../Master-file-cms-and-crawler/bluecollar-master-work-checklist.md) §13). Opsi A melenceng dari arah itu.
3. Opsi C menambah aturan sinkronisasi tanpa Benefit yang sebanding dengan cukup jelas.

Rekomendasi detail untuk Opsi B:

- Tabel `extraction_ai_runs` **tanpa** menyimpan payload respons lengkap. Yang disimpan: status, model, versi prompt/schema, latensi, token, hash media, id channel/pesan, daftar field yang berubah, dan daftar konflik. Payload penuh tetap di JSONL (arsip lokal) bila memang perlu.
- Satu baris per request AI, dengan `crawl_run_id` yang menunjuk `crawl_runs(id)` — asal-usulnya jelas dan bisa diaudit.
- Retensi: baris tetap (metadata) 1 tahun; payload penuh tidak masuk database sama sekali.
- Kolom `source_post_id`/`channel`/`message_id` adalah penunjuk ke sumber, bukan data pribadi. Kontak kandidat (nomor HP, email) **tidak boleh** masuk tabel ini.

### Yang perlu diputuskan mentor

1. Setuju tabel `extraction_ai_runs` dibuat di `db/schema.sql` sekarang, atau menunggu Phase 3 PostgreSQL?
2. Retensi metadata jejak AI: 90 hari, 1 tahun, atau selamanya?
3. Bolehkah `response_json` disimpan (dengan payload dibersihkan), atau metadata saja yang cukup?
4. Siapa yang reviewed data pribadi yang mungkin muncul di `routingReasons`/`violations`?

### Jika disetujui: langkah implementasi (perkiraan kasar)

1. Tulis migration baru (bukan mengubah `db/schema.sql` langsung) + tabel `extraction_ai_runs` dengan `CHECK` constraint pada `status` dan `mode`.
2. Tambah penulisan audit ke DB di `src/ai/audit-writer.ts` (writer baru, mis. `DbAuditWriter`, ditulis setelah JSONL berhasil).
3. Tambah test: audit tetap ditulis kalau DB tidak tersedia (JSONL tetap jadi sumber cadangan).
4. Sinkronkan `docs/data-dictionary.md` dan ERD.
5. Cleanup: hapus `data/audit/*.jsonl` yang sudah lama sesuai kebijakan retensi.

---

## 2. ADR-10 — Bagaimana crawl dijadwalkan?

### Masalah

Crawl masih dijalankan manual (`npm run crawl`). Tidak ada penjadwalan, tidak ada supervision, dan log bisa membesar tanpa batas._repository crawler juga belum pernah dipakai di server — jalannya masih di mesin lokal.

### Syarat yang harus dipenuhi

- Crawl tidak boleh jalan bersamaan → sudah ditangani `data/.crawler.lock` (lihat `src/crawler-lock.ts`).
- One run per hari sudah cukup untuk volume sekarang (5 channel, handful pesan per channel).
- Secret (session Telegram, API key) tidak boleh masuk repo atau log.
- Kalau environment tidakVariables uptime (mis. laptop yang dimatikan), scheduler di host itu tidak berguna.

### Pilihan

| Opsi | Cocok untuk | Catatan |
|---|---|---|
| **A. Cron + `flock`** | Linux VPS | Paling sederhana; `flock` mencegah dua run bersamaan; log bisa dirotasi `logrotate` |
| **B. systemd timer** | Linux VPS | Lebih rapi dari cron (unit + status + restart), tapi tidak jalan di luar VPS |
| **C. Task Scheduler (Windows)** | Mesin lokal Windows | Yang dipakai selama ini; butuh "run whether user is logged on or not"; ada batas durasi run |
| **D. CI scheduler (GitHub Actions)** | Repo publik + token | **Tidak disarankan**: session Telegram dan API key tidak cocok di CI, dan run bisa dimulai dari internet |

### Rekomendasi

Tergantung di mana crawler akhirnya dijalankan:

- **Kalau targetnya VPS Linux** → opsi A (cron + `flock`), dengan contoh di bawah. Alasannya: satu file konfigurasi, mudah diaudit, tidak perlu service baru.
- **Kalau masih lokal Windows** → opsi C (Task Scheduler), dengan task yang memanggil `npm run crawl` dan mengarahkan output ke `logs/`.

Contoh cron (VPS Linux), conceptually:

```cron
# Crawl harian pukul 02:15 WIB (UTC 19:15 sehari sebelumnya)
15 19 * * * cd /srv/bluecollar-job-crawler && /usr/bin/flock -n /var/lock/bluecollar-crawl.lock /usr/bin/npm run crawl >> logs/cron-crawl.log 2>&1
```

Catatan: jadwal di atas perlu disesuaikan dengan zona waktu mesin. `flock -n` berarti run dilewati kalau crawl sebelumnya masih jalan (bukan antre) — cocok dengan perilaku lock di dalam crawler.

### Yang perlu diputuskan mentor

1. Target deployment: VPS Linux, server internal, atau tetap mesin lokal?
2. Berapa kali crawl per hari cukup (1/hari sudah cukup untuk volume sekarang)?
3. Siapa yang memegang secret di host itu (env file dengan permission ketat, bukan di repo)?
4. Apakah perlu rotasi log (`logrotate`) dan retensi berapa lama?

### Setelah scheduler disepakati

Yang perlu dibuat (belum dikerjakan):

1. Wrapper `scripts/run-scheduled-crawl.sh` (atau `.cmd` untuk Windows) yang: cek prasyarat (`npm run preflight`), jalankan crawl, rotasi log.
2. Konfigurasi scheduler + permission file env.
3. Dokumentasi cara cek hasil run terakhir dan cara menangani kegagalan (sudah ada di [runbook-pemulihan-crawler.md](runbook-pemulihan-crawler.md)).

---

## 3. Ringkasan

| ID | Status | Rekomendasi | Butuh keputusan |
|---|---|---|---|
| ADR-08 | Menunggu | Tabel `extraction_ai_runs` di PostgreSQL, tanpa payload penuh, metadata retensi 1 tahun | Ya — mentor |
| ADR-10 | Menunggu | Cron + `flock` bila deployment Linux; Task Scheduler bila lokal Windows | Ya — mentor (target deployment) |
