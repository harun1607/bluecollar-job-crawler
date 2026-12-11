# Aturan crawling

Wajib dibaca sebelum menulis crawler. Kalau ragu sebuah sumber boleh diambil atau tidak, tanya mentor dulu.

## Sumber dan izin

- **Utamakan API resmi atau data yang memang dibuka untuk publik.** Contoh: Telegram Bot API atau MTProto untuk channel publik, feed atau API resmi dari job portal.
- **Instagram:** syarat layanan Meta melarang pengambilan data otomatis tanpa izin. Jangan membuat crawler yang login otomatis, melewati batasan, atau memakai akun palsu. Untuk tahap awal, data Instagram dikumpulkan manual atau semi-manual (salin dari post publik), lalu dimasukkan ke `raw_job_postings` dengan format yang sama (lewat script, atau lewat CSV kalau perlu).
- **Job portal:** baca dulu `robots.txt` dan syarat layanannya. Kalau dilarang, catat di `docs/sumber-data.md` dan jangan di-crawl.
- Jangan pernah melewati login, captcha, paywall, atau proteksi anti-bot.

## Sopan terhadap server

- Beri jeda antar request (minimal 1 detik per domain) dan batasi jumlah request per run.
- Pakai User-Agent yang jujur, jangan menyamar sebagai browser orang lain.
- Simpan cache hasil request saat development agar tidak mengulang request yang sama.

## Data pribadi (UU PDP)

Postingan lowongan sering memuat nama dan nomor HP perekrut. Data ini termasuk data pribadi menurut UU Pelindungan Data Pribadi.

- Ambil hanya kontak yang memang dicantumkan untuk melamar (`apply_contact`). Jangan mengambil profil, foto, atau daftar follower akun.
- Jangan mengambil data pelamar atau komentar orang lain.
- **Hasil crawling tidak boleh di-commit ke Git** dan tidak boleh dibagikan ke luar tim. Folder `data/output/` sudah di-ignore.
- Jangan menampilkan isi data hasil crawling (tabel database maupun CSV) di log, screenshot publik, atau media sosial.

## Rahasia

- Token API, cookie, dan password disimpan di `.env`, tidak pernah di-commit.
- Kalau tidak sengaja ter-commit, segera lapor mentor supaya tokennya diganti.
