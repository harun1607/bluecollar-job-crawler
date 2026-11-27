SOFTWARE REQUIREMENTS SPECIFICATION
bluecollar-job-crawler
Versi 1.0 | 26 November 2026 | Draft baseline untuk review

 Riwayat Dokumen
Atribut	Keterangan
Nama dokumen	Software Requirements Specification (SRS)
Produk	bluecollar-job-crawler
Versi	1.0
Tanggal	26 November 2026
Status	Draft baseline. Detail integrasi CMS dan beberapa aturan operasional masih menunggu konfirmasi.
Bahasa	Indonesia

1. Pendahuluan
1.1 Tujuan
Dokumen ini mendefinisikan kebutuhan fungsional, non-fungsional, data, antarmuka, batasan, dan kriteria penerimaan untuk bluecollar-job-crawler. Dokumen menjadi acuan pengembangan, pengujian, dan evaluasi sistem.
1.2 Ruang Lingkup
bluecollar-job-crawler adalah backend crawler berbasis TypeScript yang mengambil pesan dari sumber Telegram publik, menyimpan raw message dan metadata, mengekstrak informasi lowongan menggunakan rule-based extraction, menormalisasi dan memvalidasi hasil, mendeteksi duplikasi, lalu menyalurkan data yang memenuhi kriteria ke sistem perusahaan melalui mekanisme integrasi CMS. Sistem juga menyediakan ekspor CSV dan berjalan otomatis menggunakan Cron Job.
Web dashboard tidak termasuk ruang lingkup versi ini. Integrasi CMS ditargetkan melalui API, tetapi ketersediaan endpoint dan kontraknya harus dikonfirmasi kepada perusahaan/mentor.
1.3 Tujuan Sistem
•	Mengotomatisasi pengumpulan informasi lowongan dari sumber Telegram publik yang dikonfigurasi.
•	Mengurangi pemindahan data lowongan secara manual.
•	Menghasilkan data terstruktur sesuai acuan ERD perusahaan.
•	Mempertahankan raw message agar hasil ekstraksi dapat ditelusuri.
•	Menyediakan ekspor CSV, riwayat crawling, dan pencatatan kegagalan.
1.4 Istilah
Istilah	Definisi
Source	Channel atau grup Telegram publik yang menjadi sumber data.
Raw message	Pesan asli sebelum preprocessing atau ekstraksi.
Incremental crawling	Pengambilan pesan baru berdasarkan checkpoint proses sebelumnya.
Checkpoint	Penanda posisi pesan per sumber yang telah ditangani.
Rule-based extraction	Ekstraksi menggunakan pola dan aturan yang ditentukan.
Needs Review	Data relevan tetapi belum lengkap atau perlu pemeriksaan.
Rejected	Pesan yang tidak relevan sebagai lowongan.

2. Gambaran Umum
2.1 Perspektif Produk
Produk merupakan backend mandiri dengan pendekatan modular monolith. Backend mengelola scheduler, Telegram Collector, pipeline pemrosesan, raw storage, CSV Exporter, dan CMS Adapter. Frontend dashboard tidak termasuk versi ini.
2.2 Aktor dan Sistem Eksternal
Aktor/Sistem	Interaksi
Operator/maintainer	Mengelola konfigurasi dan menjalankan atau memantau backend melalui mekanisme operasional yang ditetapkan.
Telegram	Menyediakan pesan dan metadata dari sumber publik yang dapat diakses.
CMS perusahaan	Menerima data lowongan melalui API jika endpoint dan kontraknya tersedia serta disetujui.
PostgreSQL perusahaan	Menjadi penyimpanan CMS. Akses langsung crawler tidak diasumsikan.
Filesystem/storage	Menyimpan file CSV dan, sesuai keputusan implementasi, raw data lokal.

2.3 Arsitektur Konseptual
1.	Cron Scheduler memicu proses sesuai jadwal.
2.	Crawler Orchestrator mencegah proses tumpang tindih dan mengatur satu siklus crawling.
3.	Source Manager mengambil daftar sumber Telegram aktif.
4.	Checkpoint Manager membaca posisi pengambilan per sumber.
5.	Telegram Collector mengambil pesan baru dan metadata.
6.	Raw Storage menyimpan pesan asli sebelum ekstraksi.
7.	Processing Pipeline menjalankan preprocessing, extraction, normalization, validation, dan deduplication.
8.	CMS Adapter mengirim data yang memenuhi kriteria melalui API yang telah dikonfirmasi.
9.	CSV Exporter menghasilkan file keluaran.
10.	Logger mencatat ringkasan proses dan error.
2.4 Batasan
•	Sumber versi awal adalah sumber Telegram publik yang dapat diakses secara sah.
•	Ekstraksi utama menggunakan rule-based extraction, bukan LLM.
•	Semua jenis pesan dapat diidentifikasi/dikumpulkan sesuai akses, tetapi isi file media tidak diekstrak pada versi awal.
•	Untuk gambar, PDF, dokumen, video, dan audio, sistem menyimpan metadata yang tersedia. Teks pesan dan caption tetap dapat diproses.
•	OCR dan ekstraksi isi dokumen tidak termasuk versi pertama.
•	Web dashboard tidak termasuk ruang lingkup versi ini.
•	Ketersediaan dan kontrak CMS API masih harus dikonfirmasi.
3. Kebutuhan Fungsional
ID	Fitur	Kebutuhan
FR-001	Manajemen sumber	Sistem mendukung daftar sumber Telegram beserta status aktif/nonaktif.
FR-002	Pengambilan pesan	Sistem mengambil pesan dari sumber aktif yang dapat diakses.
FR-003	Cakupan pesan	Sistem mengidentifikasi pesan teks dan pesan bermedia. Teks/caption dan metadata yang tersedia diproses.
FR-004	Incremental crawling	Sistem mengambil pesan baru berdasarkan checkpoint setiap sumber.
FR-005	Checkpoint aman	Checkpoint tidak boleh maju melewati pesan yang belum ditangani sesuai kebijakan checkpoint.
FR-006	Raw storage	Sistem menyimpan raw message dan metadata sebelum ekstraksi.
FR-007	Idempotensi pesan	Identitas sumber dan identitas pesan Telegram digunakan untuk mencegah raw record duplikat.
FR-008	Preprocessing	Sistem menyiapkan teks untuk ekstraksi tanpa menghilangkan raw text asli.
FR-009	Rule extraction	Sistem mengekstrak field lowongan berdasarkan aturan yang dikonfigurasi.
FR-010	Normalisasi	Sistem menormalisasi nilai mengikuti format dan enum acuan perusahaan.
FR-011	Validasi	Sistem memeriksa tipe, format, dan kelengkapan data.
FR-012	Needs Review	Data relevan tetapi tidak lengkap diberi status Needs Review dan tidak otomatis dikirim sebagai data final.
FR-013	Rejected	Pesan tidak relevan diberi status Rejected dan tidak dikirim ke CMS.
FR-014	Deduplikasi lowongan	Sistem mengidentifikasi kandidat lowongan duplikat.
FR-015	CMS integration	Sistem menyediakan adapter untuk mengirim data melalui CMS API setelah endpoint, autentikasi, dan payload dikonfirmasi.
FR-016	Retry integrasi	Sistem dapat mencoba kembali pengiriman gagal tanpa mengulang pengambilan dan ekstraksi yang sudah berhasil.
FR-017	CSV export	Sistem menghasilkan CSV dengan struktur kolom terdokumentasi.
FR-018	Crawl run logging	Sistem mencatat identitas eksekusi, waktu, status, jumlah pesan, hasil, dan error.
FR-019	Isolasi error	Kegagalan satu pesan tidak menghentikan seluruh proses.
FR-020	Scheduler	Sistem mendukung jadwal otomatis yang dapat dikonfigurasi.
FR-021	Overlap prevention	Sistem mencegah dua siklus crawling berjalan bersamaan pada lingkup eksekusi yang sama.
FR-022	Eksekusi manual	Sistem dapat dijalankan manual melalui mekanisme operasional backend yang ditetapkan.

4. Aturan Bisnis
ID	Aturan
BR-001	Hanya sumber Telegram aktif dan dapat diakses yang diproses.
BR-002	Setiap pesan yang disimpan harus memiliki identitas sumber.
BR-003	Raw message disimpan sebelum ekstraksi.
BR-004	Pesan yang sama tidak boleh menghasilkan raw record duplikat.
BR-005	Sistem tidak boleh mengarang informasi lowongan.
BR-006	Field yang tidak ditemukan bernilai null atau mengikuti default resmi CMS.
BR-007	Data relevan yang tidak lengkap diberi status Needs Review, bukan langsung dibuang.
BR-008	Pesan tidak relevan diberi status Rejected.
BR-009	Hasil ekstraksi harus dapat ditelusuri ke raw message.
BR-010	Satu pesan dapat menghasilkan nol, satu, atau lebih kandidat lowongan jika aturan mendukungnya.
BR-011	Satu lowongan dapat memiliki lebih dari satu sumber pesan.
BR-012	Kegagalan CMS tidak boleh membuat pesan dianggap belum pernah dikumpulkan.
BR-013	Checkpoint dikelola per sumber dan harus aman terhadap pesan gagal.
BR-014	Pembuatan/perubahan master company, category, location, dan benefit mengikuti kebijakan CMS/perusahaan.

5. Kebutuhan Data dan Acuan ERD
ERD perusahaan yang diberikan menjadi acuan struktur data lowongan pada CMS. Dokumen ini tidak mengubah nama tabel, kolom, tipe, enum, atau relasi yang ditetapkan perusahaan.
Tabel	Peran
companies	Master perusahaan.
job_categories	Master kategori pekerjaan.
locations	Master lokasi: provinsi, kota, area.
job_posts	Data utama lowongan dan atribut pekerjaan.
job_post_requirements	Persyaratan lowongan: tipe, deskripsi, mandatory, dan urutan.
benefits	Master benefit.
job_post_benefits	Relasi lowongan dengan benefit dan catatan.
job_post_apply_channels	Kanal pendaftaran, nilai kontak/URL, catatan jadwal, dan urutan.

5.1 Prinsip Pemetaan
•	Hasil ekstraksi internal dipisahkan dari model CMS melalui CMS Data Mapper.
•	Perusahaan, kategori, lokasi, dan benefit dicocokkan dengan master data CMS.
•	Crawler tidak membuat master data baru tanpa izin/aturan perusahaan.
•	Field enum mengikuti nilai yang ditetapkan ERD/CMS.
•	Requirements, benefits, dan apply channels dipetakan ke tabel relasinya.
•	Raw text dan metadata sumber tetap dapat ditelusuri setelah normalisasi.
5.2 Raw Data
Raw storage minimal mempertahankan identitas sumber, identitas pesan, teks asli/caption, waktu publikasi jika tersedia, waktu pengambilan, metadata media, dan status pemrosesan. Teknologi dan skema fisik raw storage ditentukan setelah audit repository dan kebutuhan operasional.
6. Kebutuhan Antarmuka Eksternal
6.1 Telegram
•	Sistem menggunakan Telegram API/library yang dipilih dan disetujui.
•	Sistem memproses sumber publik yang dapat diakses oleh akun/API yang digunakan.
•	Credential dan session Telegram disimpan secara aman dan tidak masuk repository.
•	Sistem memperhatikan rate limit, pembatasan akses, dan ketentuan Telegram.
6.2 CMS API
CMS API merupakan target integrasi, tetapi keberadaan endpoint, autentikasi, kontrak payload, mekanisme lookup master data, dan format response belum dikonfirmasi. Detail tersebut harus disepakati dengan mentor/tim CMS sebelum integrasi final.
•	Kontrak API mendefinisikan request, response sukses/gagal, autentikasi, dan idempotensi.
•	Pengiriman ulang tidak boleh membuat lowongan duplikat.
•	Crawler mencatat hasil integrasi dan menyediakan retry untuk kegagalan sementara.
6.3 CSV
CSV merupakan keluaran tambahan dengan struktur kolom dan format yang terdokumentasi. CSV tidak otomatis menjadi mekanisme import CMS.
7. Kebutuhan Non-Fungsional
ID	Kebutuhan
NFR-001 Reliability	Sistem menangani kegagalan sementara dan melanjutkan proses dari status/checkpoint tersimpan.
NFR-002 Data integrity	Raw message, hasil ekstraksi, dan status integrasi dapat ditelusuri.
NFR-003 Performance	Pengambilan mendukung batch/pagination dan penggunaan memori terkendali.
NFR-004 Rate limiting	Request ke Telegram dan CMS dikendalikan sesuai batas layanan.
NFR-005 Security	Token, session, dan database credential tidak ditulis di source code atau di-commit.
NFR-006 Maintainability	Collector, extraction, normalization, validation, storage, dan integration dipisahkan.
NFR-007 Testability	Aturan ekstraksi dan normalisasi dapat diuji dengan fixture pesan.
NFR-008 Observability	Log terstruktur dan ringkasan setiap crawl run tersedia.
NFR-009 Recoverability	Kegagalan satu pesan atau pengiriman CMS tidak menghilangkan hasil yang telah berhasil disimpan.
NFR-010 Compliance	Pengumpulan dan pemrosesan mengikuti ketentuan akses Telegram, kebijakan perusahaan, dan privasi.

8. Penjadwalan dan Operasional
•	Crawling otomatis dijalankan menggunakan Cron Job.
•	Jadwal/interval dapat dikonfigurasi; frekuensi final ditentukan berdasarkan kapasitas server dan arahan perusahaan.
•	Pengambilan pesan menggunakan incremental crawling dengan checkpoint per sumber.
•	Sistem mencegah overlapping execution.
•	Eksekusi manual tersedia melalui perintah/mekanisme backend yang ditentukan.
•	Status pengambilan, pemrosesan, dan pengiriman CMS dicatat secara terpisah.
9. Status Pemrosesan
Status	Makna	Perlakuan
Collected	Pesan berhasil diambil dan disimpan.	Menunggu pemrosesan.
Processed	Pesan melewati pipeline.	Hasil disimpan.
Needs Review	Kandidat relevan tetapi belum lengkap/perlu pemeriksaan.	Tidak dikirim otomatis sebagai data final.
Rejected	Pesan tidak relevan.	Tidak dikirim ke CMS.
Ready for CMS	Data lolos validasi.	Dikirim melalui CMS Adapter.
CMS Synced	CMS mengonfirmasi penyimpanan.	Simpan referensi/hasil integrasi.
CMS Failed	Pengiriman gagal.	Catat error dan retry sesuai kebijakan.

10. Kriteria Penerimaan
ID	Kriteria
AC-001	Sistem mengambil pesan dari sumber Telegram aktif yang dapat diakses.
AC-002	Pesan yang sama tidak menghasilkan raw record duplikat.
AC-003	Teks asli dan metadata pesan/media yang tersedia tersimpan.
AC-004	Pesan baru diambil berdasarkan checkpoint per sumber.
AC-005	Pesan gagal tidak terlewati akibat checkpoint bergerak terlalu jauh.
AC-006	Rule Engine menghasilkan field sesuai aturan ekstraksi terdokumentasi.
AC-007	Field yang tidak ditemukan tidak diisi dengan asumsi.
AC-008	Data incomplete diberi status Needs Review.
AC-009	Pesan tidak relevan diberi status Rejected.
AC-010	Hasil ekstraksi dapat ditelusuri ke raw message.
AC-011	Data dinormalisasi mengikuti enum dan struktur ERD.
AC-012	Sistem mengidentifikasi kandidat duplikasi lowongan.
AC-013	Kegagalan CMS API tidak menghilangkan data yang telah diproses.
AC-014	CSV dihasilkan dengan format terdokumentasi.
AC-015	Setiap crawl run memiliki ringkasan status dan jumlah data/error.
AC-016	Kegagalan satu pesan tidak menghentikan seluruh crawling.
AC-017	Scheduler mencegah crawl run yang tumpang tindih.

11. Risiko, Asumsi, dan Ketergantungan
11.1 Asumsi
•	Sumber Telegram merupakan sumber publik yang dapat diakses secara sah.
•	Format pesan tidak selalu konsisten dan tidak semua pesan berisi lowongan.
•	Informasi lowongan dapat tidak lengkap.
•	Akurasi rule-based extraction bergantung pada kualitas aturan.
•	Media hanya diproses sebatas metadata pada versi awal.
11.2 Risiko dan Mitigasi
Risiko	Dampak	Mitigasi awal
Telegram rate limit/akses ditolak	Pengambilan tertunda atau gagal.	Rate limiting, backoff, logging.
Format pesan berubah	Akurasi ekstraksi turun.	Fixture test dan pemeliharaan rule.
Pesan gagal diproses	Data berpotensi terlewat.	Status per pesan dan checkpoint aman.
CMS API belum tersedia	Integrasi tertunda.	Konfirmasi kontrak dan adapter terisolasi.
Master data tidak cocok	Data tidak dapat dipetakan.	Lookup dan review; hindari membuat master sembarangan.
Duplikasi lowongan	Data CMS berulang.	Idempotensi pesan dan deduplikasi kandidat.

11.3 Hal yang Menunggu Konfirmasi
•	Ketersediaan CMS API, endpoint, autentikasi, dan payload.
•	Apakah akses langsung PostgreSQL diizinkan atau wajib melalui CMS API.
•	Teknologi dan lokasi raw storage.
•	Interval Cron Job berdasarkan kapasitas server.
•	Kebijakan pembuatan master company, category, location, dan benefit.
•	Kebijakan retensi raw message dan metadata.
•	Batas ukuran dan tipe metadata media.
12. Rencana Pengembangan
Fase	Aktivitas	Output
1. Repository Audit	Audit struktur TypeScript, dependency, modul, test, dan gap SRS.	Audit report dan backlog.
2. Core Architecture	Modul, kontrak data, konfigurasi, logging, raw storage.	Fondasi backend.
3. Telegram Integration	Collector, source management, checkpoint, raw storage.	Collector teruji.
4. Extraction Pipeline	Preprocessing, extraction, normalization, validation, deduplication.	Data lowongan terstruktur.
5. Persistence & Integration	CMS mapper/client, retry, idempotensi, CSV, review storage.	Integrasi dan output.
6. Automation	Cron Job, locking, recovery, konfigurasi jadwal.	Crawler otomatis.
7. Testing & Documentation	Unit, integration, end-to-end, recovery test, dokumentasi.	Sistem siap dievaluasi.

13. Referensi
•	ERD perusahaan yang diberikan dalam pembahasan proyek.
•	Arahan mentor dan ketentuan engineering perusahaan.
•	Repository bluecollar-job-crawler sebagai implementasi TypeScript yang akan diaudit.
•	Crawler Python sebelumnya sebagai referensi konsep dan alur, bukan kode yang harus disalin.
•	Kontrak Telegram API dan CMS API setelah dikonfirmasi.
Akhir Dokumen
