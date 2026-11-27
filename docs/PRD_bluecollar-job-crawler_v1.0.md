# Product Requirements Document (PRD)

## bluecollar-job-crawler

  Atribut   Keterangan
  --------- -----------------------------
  Versi     1.0
  Tanggal   26 November 2026
  Status    Draft baseline untuk review
  Bahasa    Indonesia

------------------------------------------------------------------------

## 1. Ringkasan Produk

`bluecollar-job-crawler` adalah backend crawler berbasis TypeScript yang
mengumpulkan informasi lowongan dari sumber Telegram publik, memproses
pesan menggunakan rule-based extraction, menormalisasi dan memvalidasi
hasil, mendeteksi duplikasi, lalu menyalurkan data yang memenuhi
kriteria ke sistem perusahaan melalui mekanisme integrasi CMS. Sistem
juga menyediakan ekspor CSV.

Produk berjalan otomatis menggunakan Cron Job. Web dashboard tidak
termasuk ruang lingkup versi ini.

## 2. Latar Belakang dan Masalah

Informasi lowongan tersebar di berbagai sumber Telegram dengan format
yang tidak seragam. Pengumpulan dan pemindahan informasi secara manual
berpotensi memerlukan waktu, menghasilkan data tidak konsisten, dan
menyulitkan pelacakan sumber.

Perusahaan membutuhkan backend yang dapat mengumpulkan pesan baru,
menyimpan pesan asli, mengubah pesan menjadi data lowongan terstruktur,
memisahkan data valid/incomplete/tidak relevan, dan menyalurkan hasil
sesuai ERD perusahaan.

## 3. Visi Produk

Menyediakan pipeline pengumpulan dan pemrosesan lowongan yang otomatis,
dapat ditelusuri, modular, dan sesuai struktur data perusahaan.

## 4. Tujuan Produk

1.  Mengurangi proses pengumpulan lowongan secara manual.
2.  Menghasilkan data lowongan terstruktur dari pesan Telegram.
3.  Menjaga keterlacakan hasil ekstraksi ke pesan sumber.
4.  Menghindari pengambilan dan pengiriman data yang sama secara
    berulang.
5.  Mendukung integrasi dengan CMS perusahaan.

### Hasil yang diharapkan

-   Pesan baru dikumpulkan berdasarkan checkpoint per sumber.
-   Hasil ekstraksi mengikuti struktur dan enum perusahaan.
-   Data incomplete dipisahkan untuk review.
-   Pesan tidak relevan tidak diteruskan sebagai lowongan.
-   Kegagalan integrasi dapat dicoba kembali tanpa mengulang seluruh
    pipeline.
-   Hasil crawling dapat diekspor ke CSV.

Target numerik untuk volume, akurasi, dan waktu pemrosesan belum
ditetapkan. Target ditentukan setelah pengujian awal dan penilaian
kapasitas server.

## 5. Pengguna dan Pemangku Kepentingan

  -----------------------------------------------------------------------
  Pihak                               Kebutuhan
  ----------------------------------- -----------------------------------
  Tim engineering                     Backend modular, dapat diuji, dan
                                      mudah dipelihara.

  Operator/maintainer                 Proses otomatis, konfigurasi jelas,
                                      log dan hasil proses dapat
                                      diperiksa.

  Tim pengelola CMS                   Data konsisten dengan ERD dan
                                      aturan CMS.

  Mentor/perusahaan                   Implementasi sesuai arahan
                                      engineering dan kebijakan
                                      perusahaan.
  -----------------------------------------------------------------------

Peran operasional dan hak akses final perlu dikonfirmasi. Web dashboard
tidak termasuk scope versi ini.

## 6. Ruang Lingkup

### 6.1 In Scope

-   Pengambilan pesan dari sumber Telegram publik yang dikonfigurasi.
-   Identifikasi semua jenis pesan sesuai kemampuan akses.
-   Pemrosesan teks dan caption serta penyimpanan metadata media.
-   Incremental crawling dengan checkpoint per sumber.
-   Penyimpanan raw message dan metadata.
-   Text preprocessing.
-   Rule-based extraction.
-   Normalisasi dan validasi.
-   Klasifikasi `Needs Review` dan `Rejected`.
-   Deduplikasi pesan dan kandidat lowongan.
-   CMS adapter untuk integrasi melalui API setelah kontrak
    dikonfirmasi.
-   CSV export.
-   Cron Job, logging, retry, dan pencegahan overlapping.
-   Pengujian dan dokumentasi backend.

### 6.2 Out of Scope

-   Web dashboard/frontend operasional.
-   OCR gambar.
-   Ekstraksi isi PDF, DOC/DOCX, video, dan audio.
-   LLM sebagai mesin ekstraksi utama.
-   Pembuatan atau pengelolaan CMS perusahaan.
-   Perubahan sepihak terhadap ERD perusahaan.
-   Akses langsung database perusahaan sebelum mekanismenya disetujui.

## 7. Prinsip Produk

1.  **Raw data first:** simpan pesan asli sebelum ekstraksi.
2.  **Traceability:** setiap hasil ekstraksi dapat ditelusuri ke sumber.
3.  **No invention:** jangan mengisi informasi yang tidak ditemukan
    dengan asumsi.
4.  **Incremental processing:** proses pesan baru berdasarkan checkpoint
    per sumber.
5.  **Separation of concerns:** pisahkan collector, extraction,
    validation, storage, dan integration.
6.  **CMS schema alignment:** pemetaan data mengikuti ERD perusahaan.
7.  **Recoverability:** kegagalan satu tahap tidak menghilangkan hasil
    tahap sebelumnya.
8.  **No silent data loss:** status pesan dan error harus tercatat.

## 8. Alur Produk Utama

1.  Cron Job memicu crawler.
2.  Orchestrator mencegah proses tumpang tindih.
3.  Sistem membaca daftar sumber aktif.
4.  Sistem mengambil checkpoint per sumber.
5.  Telegram Collector mengambil pesan baru.
6.  Raw Storage menyimpan pesan dan metadata.
7.  Preprocessor menyiapkan teks.
8.  Rule Engine mengekstrak informasi lowongan.
9.  Normalizer memetakan nilai ke format internal.
10. Validator menentukan kelayakan data.
11. Deduplication memeriksa pesan dan kandidat lowongan.
12. Data valid disiapkan untuk CMS.
13. CMS Adapter mengirim data melalui API yang telah disepakati.
14. Data incomplete diberi status `Needs Review`.
15. Pesan tidak relevan diberi status `Rejected`.
16. CSV Exporter menghasilkan file.
17. Logger mencatat ringkasan proses.

Status pengambilan, pemrosesan, dan sinkronisasi CMS dikelola secara
terpisah.

## 9. Kebutuhan Fitur dan Prioritas

Prioritas menggunakan MoSCoW.

  ------------------------------------------------------------------------
  ID                Fitur             Deskripsi          Prioritas
  ----------------- ----------------- ------------------ -----------------
  P-001             Telegram source   Daftar sumber dan  Must
                    management        status aktif.      

  P-002             Telegram          Mengambil pesan    Must
                    collector         dari sumber yang   
                                      dapat diakses.     

  P-003             Incremental       Pesan baru         Must
                    crawling          berdasarkan        
                                      checkpoint per     
                                      sumber.            

  P-004             Raw storage       Menyimpan pesan    Must
                                      asli dan metadata. 

  P-005             Rule extraction   Mengekstrak field  Must
                                      lowongan           
                                      berdasarkan        
                                      aturan.            

  P-006             Normalization     Menyesuaikan       Must
                                      format internal    
                                      dan enum           
                                      perusahaan.        

  P-007             Validation        Memeriksa tipe,    Must
                                      format, dan        
                                      kelengkapan.       

  P-008             Review            Memisahkan data    Must
                    classification    incomplete untuk   
                                      review.            

  P-009             Rejection         Memisahkan pesan   Must
                    classification    tidak relevan.     

  P-010             Deduplication     Mencegah duplikasi Must
                                      pesan dan          
                                      mengidentifikasi   
                                      kandidat lowongan  
                                      duplikat.          

  P-011             CMS adapter       Mengirim data      Must, bergantung
                                      melalui kontrak    konfirmasi API
                                      API yang           
                                      disetujui.         

  P-012             CSV export        Menghasilkan file  Must
                                      CSV.               

  P-013             Cron scheduler    Menjalankan        Must
                                      crawler otomatis.  

  P-014             Logging           Mencatat ringkasan Must
                                      proses dan error.  

  P-015             Retry and         Menangani          Must
                    recovery          kegagalan tanpa    
                                      mengulang semua    
                                      tahap.             

  P-016             Manual execution  Menjalankan        Should
                                      crawler manual     
                                      melalui mekanisme  
                                      backend.           

  P-017             Media             Membaca isi file   Won't for v1
                    OCR/document      media.             
                    parsing                              

  P-018             Web dashboard     Antarmuka visual   Won't for v1
                                      operasional.       
  ------------------------------------------------------------------------

## 10. Data Produk dan Integrasi ERD

ERD perusahaan menjadi acuan struktur data lowongan pada CMS.

  Tabel                       Kegunaan
  --------------------------- ------------------------------
  `companies`                 Master perusahaan.
  `job_categories`            Master kategori pekerjaan.
  `locations`                 Master lokasi.
  `job_posts`                 Data utama lowongan.
  `job_post_requirements`     Persyaratan lowongan.
  `benefits`                  Master benefit.
  `job_post_benefits`         Relasi lowongan dan benefit.
  `job_post_apply_channels`   Kanal pendaftaran lowongan.

Crawler menggunakan mapper agar model hasil ekstraksi tidak terikat
langsung pada struktur database CMS. Pencocokan master company,
category, location, dan benefit harus mengikuti mekanisme yang
disetujui. Crawler tidak boleh membuat master data tanpa aturan
perusahaan.

## 11. Metrik Keberhasilan

Nilai target belum ditetapkan dan perlu diukur melalui pengujian.

  -----------------------------------------------------------------------
  Metrik                              Tujuan
  ----------------------------------- -----------------------------------
  Jumlah pesan terkumpul              Mengukur volume pengambilan.

  Jumlah pesan gagal                  Mengukur reliabilitas collector.

  Persentase pesan berhasil diproses  Mengukur keberhasilan pipeline.

  Persentase `Needs Review`           Mengukur ketidaklengkapan hasil.

  Persentase `Rejected`               Mengukur relevansi sumber dan
                                      klasifikasi.

  Jumlah kandidat duplikat            Mengukur kebutuhan deduplikasi.

  Keberhasilan sinkronisasi CMS       Mengukur integrasi.

  Durasi crawl run                    Mengukur waktu eksekusi.

  CPU, memori, dan storage            Mengukur kecocokan dengan kapasitas
                                      server.
  -----------------------------------------------------------------------

Akurasi ekstraksi dievaluasi menggunakan sampel pesan yang diberi
label/hasil acuan oleh reviewer.

## 12. Risiko dan Mitigasi

  -----------------------------------------------------------------------
  Risiko                              Mitigasi
  ----------------------------------- -----------------------------------
  Telegram rate limit/akses ditolak   Rate limiting, backoff, logging.

  Format pesan berubah                Fixture test dan pemeliharaan rule.

  Checkpoint melewati pesan gagal     Checkpoint aman dan status per
                                      pesan.

  Lowongan duplikat                   Idempotensi pesan dan deduplikasi
                                      kandidat.

  Master data tidak cocok             Lookup dan review, tanpa membuat
                                      master sembarangan.

  CMS API belum tersedia              Konfirmasi kontrak dan adapter
                                      terisolasi.

  Proses terjadwal bertumpuk          Locking/overlap prevention.

  Session Telegram bocor              Secret management dan pengecualian
                                      file session dari Git.
  -----------------------------------------------------------------------

## 13. Rencana Pengembangan

  -----------------------------------------------------------------------
  Fase                    Fokus                   Hasil
  ----------------------- ----------------------- -----------------------
  1                       Repository audit        Audit report dan
                                                  backlog.

  2                       Core architecture       Modul, kontrak data,
                                                  konfigurasi, logging,
                                                  raw storage.

  3                       Telegram integration    Collector, source
                                                  management, checkpoint,
                                                  raw storage.

  4                       Extraction pipeline     Preprocessing,
                                                  extraction,
                                                  normalization,
                                                  validation,
                                                  deduplication.

  5                       Persistence &           CMS mapper/client,
                          integration             retry, idempotensi,
                                                  CSV, review storage.

  6                       Automation              Cron Job, locking,
                                                  recovery.

  7                       Testing & documentation Unit, integration,
                                                  end-to-end, recovery
                                                  test, dokumentasi.
  -----------------------------------------------------------------------

Estimasi durasi ditetapkan setelah audit repository dan konfirmasi
dependensi eksternal.

## 14. Kriteria Rilis Versi Pertama

Versi pertama siap dievaluasi jika: - Collector mengambil pesan baru
berdasarkan checkpoint. - Raw message tersimpan dan dapat ditelusuri. -
Rule extraction menghasilkan struktur data sesuai spesifikasi. - Data
incomplete dan rejected dipisahkan dengan benar. - Deduplikasi dan
idempotensi lolos skenario uji. - Integrasi CMS berjalan menggunakan
mekanisme yang disetujui. - CSV dihasilkan dengan format
terdokumentasi. - Cron Job berjalan tanpa overlapping. - Kegagalan dapat
dicatat dan dipulihkan. - Dokumentasi konfigurasi, penggunaan, dan
pengujian tersedia.

## 15. Dependensi dan Pertanyaan Terbuka

1.  Apakah CMS menyediakan API untuk menerima lowongan?
2.  Apa endpoint, autentikasi, payload, dan response API CMS?
3.  Apakah akses langsung PostgreSQL diizinkan atau integrasi wajib
    melalui CMS API?
4.  Di mana raw message disimpan dan berapa lama retensinya?
5.  Berapa interval Cron Job berdasarkan kapasitas server?
6.  Bagaimana kebijakan pembuatan master company, category, location,
    dan benefit?
7.  Apa aturan minimum agar lowongan dapat dikirim ke CMS?
8.  Bagaimana proses review data incomplete jika tidak ada dashboard?

------------------------------------------------------------------------

## Catatan Status

PRD ini merupakan baseline produk berdasarkan keputusan awal proyek.
Detail CMS API, target performa, retensi data, dan aturan operasional
masih memerlukan konfirmasi mentor/tim perusahaan. Perubahan scope
dicatat pada revisi berikutnya.
