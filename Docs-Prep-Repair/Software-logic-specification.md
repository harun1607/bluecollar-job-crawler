# 1. Introduction

## 1.1 Purpose

This Software Logic Specification (SLS) document describes the technical logic and implementation design of the Bluecollar Job Crawler system.

The document serves as a technical reference for developing the crawler using TypeScript, migrating existing and reusable logic from the previous Python-based crawler, and improving components that do not yet meet the system requirements.

This document defines the system workflow, component responsibilities, data processing logic, extraction rules, validation mechanisms, error handling, and CSV staging procedures.

The primary objective is to provide a clear and maintainable technical implementation that satisfies the requirements defined in the Software Requirements Specification (SRS).

## 1.2 Scope

The Bluecollar Job Crawler system focuses on collecting and processing blue-collar job vacancy information from configured public Telegram channels.

The system scope includes:

1. Collecting messages from configured public Telegram channels.
2. Retrieving new messages based on the previously stored crawling checkpoint.
3. Processing message text, captions, and supported media content.
4. Filtering messages that potentially contain relevant job vacancy information.
5. Extracting job-related information using rule-based techniques.
6. Normalizing and validating extracted data.
7. Detecting duplicate messages and job vacancy records.
8. Storing processed data in CSV files as temporary staging storage.
9. Preparing validated CSV data for migration into the company's database according to the provided Entity Relationship Diagram (ERD).
10. Recording crawling activities, processing results, and errors for monitoring and debugging purposes.

The implementation will primarily use TypeScript. Existing logic from the previous Python crawler will be evaluated and categorized for reuse, refactoring, or further development.

The system will prioritize a functional Minimum Viable Product (MVP) that can collect, process, validate, and export job vacancy data into CSV staging files.

## 1.3 Intended Audience

This document is intended for:

- Software developers responsible for implementing the crawler.
- Technical mentors and supervisors reviewing the implementation.
- Project stakeholders who need to understand the system's technical workflow.
- Developers responsible for validating and migrating CSV data into the company's database.

## 1.4 References

The development and implementation of this system refer to the following resources:

1. **Software Requirements Specification (SRS):** Defines the functional and non-functional requirements of the Bluecollar Job Crawler.
2. **Entity Relationship Diagram (ERD):** Defines the target data structure and relationships required by the company database.
3. **Previous Python Crawler Repository:** Provides existing crawling, filtering, extraction, and processing logic that may be reused or improved.
4. **Bluecollar Job Crawler Repository:** Serves as the primary TypeScript implementation repository.
5. **Mentor Project Documentation:** Provides development guidelines, project conventions, and implementation references.

# 2. System Architecture

## 2.1 Architectural Overview

The Bluecollar Job Crawler uses a modular architecture implemented with TypeScript. The system separates data collection, message processing, data extraction, validation, and storage into individual components.

The system follows a pipeline-based processing approach:

1. **Configuration:** Loads Telegram credentials, channel configuration, processing rules, and storage settings.
2. **Application Entry Point:** Initializes and coordinates crawler execution.
3. **Telegram Collector:** Connects to configured public Telegram channels and retrieves new messages.
4. **Message Processor:** Prepares retrieved messages, including text and supported media content.
5. **Job Data Extractor:** Identifies and extracts job vacancy information using rule-based techniques.
6. **Data Normalizer and Validator:** Standardizes extracted values and validates required fields.
7. **Deduplication Manager:** Identifies previously processed messages and duplicate job vacancy records.
8. **CSV Storage Manager:** Saves validated records into CSV staging files.
9. **Checkpoint Manager:** Tracks the latest successfully processed messages using a JSON file.
10. **Logger:** Records execution activities, processing results, and errors.

The architecture prioritizes simplicity, modularity, and maintainability to support the MVP development timeline.

## 2.2 Architectural Design Principles

### 2.2.1 Modular Design

Each component has a specific responsibility. Changes to one component should have minimal impact on other components.

For example, changes to extraction rules should not require modifications to the Telegram connection logic.

### 2.2.2 Separation of Concerns

Data collection, processing, extraction, validation, and storage are handled separately.

This separation makes the system easier to test, debug, and improve.

### 2.2.3 Reusability of Existing Logic

Existing logic from the previous Python-based crawler will be evaluated before developing new implementations.

Each existing feature will be classified into one of the following categories:

- **Reuse:** Existing logic can be migrated with minimal changes.
- **Refactor:** Existing logic is functional but requires structural or technical improvements.
- **Develop:** The required functionality does not exist and must be implemented.
- **Defer:** The functionality is not essential for the MVP and can be implemented later.

### 2.2.4 Incremental Data Collection

The crawler retrieves messages based on the last successfully processed checkpoint for each configured channel.

This approach prevents unnecessary retrieval of previously processed messages and allows the crawler to operate at flexible intervals.

### 2.2.5 Data Integrity

The system must preserve processing consistency.

The checkpoint must not advance beyond messages whose processing results have not been safely recorded or explicitly handled.

This prevents messages from being skipped when an execution fails during processing or storage.

## 2.3 System Components

The system consists of the following main components.

| Component | Responsibility |
|---|---|
| Configuration Manager | Loads environment variables, channel settings, and processing configurations. |
| Application Entry Point | Initializes and coordinates crawler execution. |
| Telegram Collector | Connects to Telegram and retrieves messages from configured public channels. |
| Message Processor | Prepares message content for further processing. |
| Job Data Extractor | Extracts job vacancy information using predefined rules. |
| Data Normalizer | Standardizes extracted values into the expected data format. |
| Data Validator | Checks required fields and validates extracted information. |
| Deduplication Manager | Detects duplicate messages and job vacancy records. |
| CSV Storage Manager | Writes validated records into CSV staging files. |
| Checkpoint Manager | Tracks successfully processed Telegram messages using JSON storage. |
| Logger | Records application activities, warnings, and errors. |

Each component should expose a clear interface so that its implementation can be modified without changing the entire system.

### 2.3.1 Configuration Manager

The Configuration Manager provides the configuration required by the crawler.

Its responsibilities include:

- Loading Telegram API credentials from environment variables.
- Loading configured public Telegram channels.
- Loading extraction and validation rules.
- Loading CSV storage paths.
- Loading crawler execution settings.

Sensitive credentials must not be stored directly in source code.

### 2.3.2 Application Entry Point

The Application Entry Point initializes the crawler and coordinates the execution process.

The crawler may be executed manually during development and testing. Scheduled execution can be configured through a cron job or another scheduling mechanism depending on the deployment environment.

The Application Entry Point coordinates component execution but does not directly perform message extraction or data storage.

### 2.3.3 Telegram Collector

The Telegram Collector handles communication with Telegram.

Its responsibilities include:

- Connecting to Telegram using the selected TypeScript-compatible Telegram client.
- Accessing configured public channels.
- Retrieving messages newer than the stored checkpoint.
- Collecting message identifiers, timestamps, channel information, and available content.
- Handling Telegram API errors and connection failures.

The Telegram client library will be selected based on API compatibility, maintenance status, and implementation requirements.

### 2.3.4 Message Processor

The Message Processor prepares retrieved messages for extraction.

Its responsibilities include:

- Reading message text and captions.
- Identifying supported message and media types.
- Preparing content for the extraction process.
- Handling empty or unsupported content.
- Passing prepared content to the Job Data Extractor.

Media processing, including OCR for images, will be treated as an optional capability until its necessity and feasibility for the MVP are confirmed.

### 2.3.5 Job Data Extractor

The Job Data Extractor identifies relevant job vacancy information from processed messages.

The extraction method uses predefined rules, including keyword matching, regular expressions, and other rule-based patterns when necessary.

The extractor identifies available job-related fields based on the agreed data requirements.

The extracted result must follow a consistent internal data structure before entering the validation stage.

### 2.3.6 Data Normalizer and Validator

The Data Normalizer standardizes extracted values into the expected format.

Examples include:

- Standardizing text values.
- Normalizing location names where applicable.
- Cleaning unnecessary whitespace and characters.
- Standardizing date values when they can be identified reliably.

The Data Validator checks whether extracted records satisfy the required data rules.

Records that fail validation must not be treated as valid output records. They should be recorded for review or handled according to the defined validation rules.

### 2.3.7 Deduplication Manager

The Deduplication Manager identifies duplicate messages and job vacancy records.

The system distinguishes between:

- **Message-level deduplication:** Prevents the same Telegram message from being processed repeatedly.
- **Job-level deduplication:** Identifies potentially identical job vacancy records originating from different messages.

The exact matching rules will be defined in the data processing logic.

### 2.3.8 CSV Storage Manager

The CSV Storage Manager saves validated job vacancy records into CSV staging files.

Its responsibilities include:

- Writing records using the agreed CSV structure.
- Maintaining consistent column formats.
- Preventing accidental data loss during file updates.
- Handling file access and write errors.
- Supporting subsequent manual data validation and database migration.

CSV files serve as temporary staging storage. Database migration is a separate process performed after the CSV data has been reviewed and approved.

The final CSV structure must follow the agreed SRS requirements and company ERD.

### 2.3.9 Checkpoint Manager

The Checkpoint Manager stores the latest successfully processed Telegram message position for each configured channel.

The checkpoint data is stored in a JSON file to provide lightweight persistent storage without requiring an additional database service.

Its responsibilities include:

- Reading the previous checkpoint before collection starts.
- Providing the checkpoint to the Telegram Collector.
- Maintaining an independent checkpoint for each configured channel.
- Updating the checkpoint after corresponding processing results have been safely persisted or explicitly handled.
- Preventing messages from being skipped after partial failures.

The checkpoint file remains available between crawler executions. It must not be deleted when a crawling session finishes because the next execution needs the previous processing position.

The system should use an atomic write mechanism when updating the checkpoint file. The updated data is first written to a temporary file and then replaces the previous checkpoint file after the write succeeds.

This reduces the risk of checkpoint file corruption if the application stops unexpectedly during an update.

For the MVP, JSON-based checkpoint storage is intended for a single crawler instance. A centralized storage mechanism may be considered if the system later requires multiple concurrent instances.

### 2.3.10 Logger

The Logger records important crawler activities.

The minimum logging information includes:

- Crawler execution start and completion.
- Telegram connection status.
- Number of retrieved messages.
- Number of relevant messages.
- Number of extracted records.
- Number of valid and rejected records.
- Number of duplicate records.
- CSV storage results.
- Checkpoint update results.
- Errors and warnings.

Logging must provide enough information to investigate failed executions without exposing sensitive credentials.

## 2.4 Data Flow

The crawler processes data through the following sequence:

1. The Application Entry Point loads the required configuration.
2. The Checkpoint Manager retrieves the previous checkpoint for each channel.
3. The Telegram Collector connects to configured public channels.
4. The Telegram Collector retrieves messages newer than the corresponding checkpoint.
5. The Message Processor prepares the retrieved content.
6. The Job Data Extractor identifies and extracts job vacancy information.
7. The Data Normalizer standardizes the extracted values.
8. The Data Validator checks the extracted records.
9. The Deduplication Manager identifies duplicate messages and records.
10. The CSV Storage Manager saves valid records into staging files.
11. The Checkpoint Manager updates the checkpoint after the corresponding processing results have been safely handled.
12. The Logger records the execution summary.

If an error occurs, the system must record the error and avoid advancing the checkpoint past messages whose results have not been safely handled.

## 2.5 Execution Model

The crawler supports two execution modes.

### 2.5.1 Manual Execution

Manual execution is primarily used during development, testing, and debugging.

Developers can start the crawler directly through the Application Entry Point.

### 2.5.2 Scheduled Execution

Scheduled execution allows the crawler to run automatically through a cron job or another scheduling mechanism.

The execution frequency will depend on server capacity, Telegram API limitations, and operational requirements.

The crawler does not assume that execution must occur every day. Instead, it uses incremental retrieval to collect messages accumulated since the previous successful execution.

The system should also prevent overlapping executions for the same crawler instance to avoid concurrent processing and conflicting CSV updates.

## 2.6 Technology and Implementation Constraints

The primary implementation language is TypeScript.

The technology selection must consider the existing repository structure and the requirements of the MVP.

| Area | Current Direction | Status |
|---|---|---|
| Programming Language | TypeScript | Agreed |
| Telegram Integration | TypeScript-compatible Telegram client | To be selected |
| Data Extraction | Rule-based extraction | Agreed |
| Temporary Storage | CSV files | Agreed |
| Checkpoint Storage | JSON file | Agreed |
| Checkpoint Scope | Per Telegram channel | Agreed |
| Checkpoint Update | Atomic file write | Planned |
| Database Integration | Manual migration after CSV validation | Agreed |
| Scheduling | Cron job or equivalent | Preferred |
| Media OCR | Optional capability | Not finalized |
| Logging | Application-level logging | Required |

# 3. System Workflow and Processing Logic

## 3.1 Workflow Overview

The Bluecollar Job Crawler processes Telegram messages through a sequential workflow.

The workflow starts when the crawler is executed manually or through a scheduled task. The system then retrieves new messages, processes their content, extracts job vacancy information, validates the extracted data, and stores valid records in CSV staging files.

The main processing stages are:

1. Application initialization.
2. Configuration loading.
3. Checkpoint retrieval.
4. Telegram message collection.
5. Message content processing.
6. Job vacancy detection and extraction.
7. Data normalization.
8. Data validation.
9. Deduplication.
10. CSV storage.
11. Checkpoint update.
12. Execution summary and logging.

Each stage must complete its required operation before the workflow proceeds to the next dependent stage.

## 3.2 Application Initialization

The crawler starts through the Application Entry Point.

During initialization, the system must:

1. Load the required environment variables.
2. Load the configured Telegram channels.
3. Load processing and extraction configurations.
4. Initialize the Telegram client.
5. Initialize the storage and logging components.
6. Initialize the Checkpoint Manager.

If required configuration values are missing or invalid, the crawler must stop the execution and record the corresponding error.

The system must not start message collection when essential configuration is unavailable.

## 3.3 Checkpoint Retrieval

Before collecting messages, the crawler reads the checkpoint JSON file.

The Checkpoint Manager retrieves the last successfully processed message identifier for each configured channel.

If a channel does not have an existing checkpoint, the system must use the initial collection strategy defined in the crawler configuration.

The checkpoint retrieval process must handle the following conditions:

- Checkpoint file exists and contains valid data.
- Checkpoint file does not exist.
- Checkpoint file contains invalid or corrupted data.
- A configured channel does not have a checkpoint entry.

The system must not silently replace corrupted checkpoint data with an arbitrary value. It must log the issue and apply a defined recovery procedure to avoid unintended duplicate collection or skipped messages.

## 3.4 Telegram Message Collection

The Telegram Collector retrieves messages from configured public channels.

For each channel, the collector uses the stored checkpoint as the reference point for incremental retrieval.

The collection process must:

1. Connect to the configured Telegram channel.
2. Read messages newer than the stored checkpoint.
3. Retrieve available message metadata and content.
4. Preserve the channel identifier and message identifier.
5. Return the retrieved messages in a consistent internal format.

The collected information should include available fields such as:

- Channel identifier.
- Message identifier.
- Message date.
- Message text.
- Message caption, if available.
- Media information, if supported.
- Source message reference or URL, if available.

The exact internal data structure will be defined during implementation.

The collector must also handle connection failures, unavailable channels, and Telegram API limitations.

## 3.5 Message Content Processing

After collection, each message enters the Message Processor.

The processor prepares message content for job vacancy detection and extraction.

The processing logic includes:

1. Checking whether the message contains usable content.
2. Extracting text and captions.
3. Identifying supported media content.
4. Cleaning unnecessary whitespace and characters.
5. Preparing the content for rule-based extraction.

Messages without usable content must be handled according to the supported message type rules.

Image-based text extraction through OCR is not mandatory for the initial MVP unless the requirement is confirmed during implementation.

## 3.6 Job Vacancy Detection and Extraction

The Job Data Extractor identifies messages that potentially contain job vacancy information.

The extraction process uses predefined rules such as:

- Job-related keywords.
- Regular expressions.
- Recognizable field labels.
- Text patterns commonly used in vacancy announcements.

The extractor must identify relevant information based on the agreed data requirements and ERD.

Potential information includes:

- Job title.
- Company name.
- Work location.
- Job description.
- Employment requirements.
- Application information.
- Vacancy deadline.
- Source information.

The final extraction fields must follow the approved data structure. The system must not assume that every message contains all fields.

If a message does not contain sufficient job-related information, the extractor must classify it according to the defined rejection or review rules.

## 3.7 Data Normalization

The extracted data enters the normalization stage.

The Data Normalizer prepares extracted values for consistent storage.

Normalization may include:

1. Removing unnecessary whitespace.
2. Standardizing text formatting.
3. Cleaning unsupported characters.
4. Normalizing date formats when the source value is clear.
5. Standardizing values according to agreed data rules.

The system must avoid generating information that does not exist in the source message.

If a field cannot be extracted reliably, it must remain empty or follow the agreed missing-value rule.

## 3.8 Data Validation

The Data Validator checks whether extracted records satisfy the required data rules.

Validation must distinguish between:

- **Valid records:** Records that satisfy the required validation rules.
- **Rejected records:** Records that fail mandatory validation rules.
- **Incomplete records:** Records that contain relevant information but have missing optional fields.

The validation rules must be based on the approved SRS and target ERD.

Records that fail mandatory validation must not enter the valid CSV output.

The system should record validation results to support debugging and manual review.

## 3.9 Deduplication

Before storing records, the system checks whether the message or extracted job vacancy has already been processed.

Deduplication consists of two levels.

### 3.9.1 Message-Level Deduplication

Message-level deduplication identifies messages that have already been processed.

The system should use the combination of channel identifier and Telegram message identifier as the message identity.

This prevents the same Telegram message from being processed repeatedly.

### 3.9.2 Job-Level Deduplication

Job-level deduplication identifies potentially identical job vacancy records.

The system may compare available attributes such as:

- Company name.
- Job title.
- Work location.
- Application information.
- Source reference.

The final matching rules must be determined based on the available data and the risk of incorrectly merging different vacancies.

Records identified as duplicates must not be inserted again into the valid CSV output unless an update policy is explicitly defined.

## 3.10 CSV Storage

Records that pass validation and deduplication are sent to the CSV Storage Manager.

The storage process must:

1. Map extracted values to the agreed CSV columns.
2. Check whether the target CSV file exists.
3. Create the file with the appropriate header if necessary.
4. Append new valid records.
5. Handle file access and write errors.
6. Record the storage result.

The CSV structure must follow the approved data requirements and company ERD.

CSV files act as staging storage for manual inspection and validation before database migration.

The database migration process is outside the crawler's automatic execution workflow.

## 3.11 Checkpoint Update

The Checkpoint Manager updates the checkpoint after the corresponding messages have been safely processed.

The checkpoint must not advance beyond a message whose processing result has not been safely persisted or explicitly handled.

For example:

- Message 101 is successfully processed and stored.
- Message 102 fails during processing.
- Message 103 is successfully processed and stored.

The system must not simply update the checkpoint to message 103 if doing so would permanently skip message 102.

The implementation must preserve the ability to retry failed messages. One possible approach is to advance the checkpoint only through the highest continuous sequence of successfully handled messages.

The checkpoint update must use atomic file writing to reduce the risk of file corruption.

## 3.12 Error Handling and Recovery

The crawler must handle errors that occur during execution.

The main error categories include:

| Error Category | Expected Handling |
|---|---|
| Invalid configuration | Stop execution and log the error. |
| Telegram connection failure | Log the error and stop or retry according to the configured retry policy. |
| Channel unavailable | Log the affected channel and continue with other channels when possible. |
| Message processing failure | Record the failed message and prevent unsafe checkpoint advancement. |
| Extraction failure | Log the error and classify the affected message for review. |
| Validation failure | Exclude the record from valid CSV output and record the validation result. |
| Duplicate record | Skip duplicate insertion and record the result. |
| CSV write failure | Log the error and do not advance the checkpoint for affected messages. |
| Checkpoint write failure | Log the error and preserve the previous valid checkpoint. |

The system should isolate failures where possible so that one problematic channel or message does not unnecessarily stop the entire crawling process.

However, failures that may cause data loss must prevent the affected checkpoint from advancing.

## 3.13 Execution Summary

At the end of each execution, the crawler records an execution summary.

The summary should include:

- Execution start time.
- Execution completion time.
- Number of channels processed.
- Number of messages retrieved.
- Number of relevant messages.
- Number of extracted records.
- Number of valid records.
- Number of rejected or incomplete records.
- Number of duplicate records.
- Number of failed messages.
- CSV storage status.
- Checkpoint update status.

# 4. Detailed Logic Specification

## 4.1. Purpose

Bab ini menjelaskan spesifikasi logika pemrosesan data pada sistem `bluecollar-job-crawler`, mulai dari pengambilan pesan Telegram hingga menghasilkan data lowongan pekerjaan yang siap disimpan.

Setiap proses harus memiliki aturan yang jelas agar implementasi dapat dilakukan secara konsisten, mudah diuji, dan dapat dikembangkan tanpa mengubah keseluruhan arsitektur sistem.

Spesifikasi ini menjadi acuan implementasi backend crawler menggunakan TypeScript. Beberapa konsep dan alur pemrosesan dari proyek crawler Python sebelumnya dapat digunakan kembali setelah disesuaikan dengan kebutuhan sistem.

## 4.2. Processing Workflow

Sistem menjalankan proses crawling melalui beberapa tahapan yang saling terhubung.

### 4.2.1. Main Processing Flow

Urutan pemrosesan utama adalah sebagai berikut:

1. Scheduler menjalankan crawler berdasarkan jadwal yang telah dikonfigurasi.
2. Sistem menginisialisasi koneksi ke Telegram.
3. Sistem mengambil daftar channel Telegram yang menjadi sumber data.
4. Sistem menentukan posisi pesan terakhir yang berhasil diproses.
5. Sistem mengambil pesan baru dari masing-masing channel.
6. Sistem melakukan preprocessing terhadap pesan.
7. Sistem melakukan pemeriksaan duplikasi.
8. Sistem mengekstraksi informasi lowongan pekerjaan.
9. Sistem melakukan klasifikasi relevansi dan kategori pekerjaan.
10. Sistem melakukan validasi hasil ekstraksi.
11. Sistem menentukan status hasil pemrosesan.
12. Sistem menyimpan hasil pemrosesan ke output CSV dan PostgreSQL sesuai status dan aturan penyimpanan.
13. Sistem mencatat hasil eksekusi crawling.
14. Sistem memperbarui penanda sinkronisasi terakhir setelah proses terkait berhasil diselesaikan.

### 4.2.2. Processing Flow Diagram

```mermaid
flowchart TD
    A[Cron Scheduler] --> B[Initialize Crawler]
    B --> C[Connect to Telegram]
    C --> D[Load Telegram Channels]
    D --> E[Load Last Successful Sync]
    E --> F[Fetch New Messages]
    F --> G[Preprocessing]
    G --> H{Duplicate?}
    H -->|Yes| I[Skip Message]
    H -->|No| J[Extract Job Information]
    J --> K[Classify Job]
    K --> L[Validate Data]
    L --> M{Validation Result}
    M -->|Complete and Relevant| N[Accepted]
    M -->|Incomplete| O[Review]
    M -->|Irrelevant| P[Rejected]
    N --> Q[Save CSV and PostgreSQL]
    O --> R[Save Review Result]
    P --> S[Save Rejection Result]
    Q --> T[Update Sync Marker]
    R --> T
    S --> T
    T --> U[Finish Crawling]
    I --> U
```

Diagram tersebut menggambarkan alur konseptual. Detail transaksi, penanganan kegagalan, dan pembaruan penanda sinkronisasi mengikuti aturan pada subbab berikutnya.

## 4.3. Telegram Data Acquisition Logic

Bagian ini menjelaskan proses pengambilan data dari Telegram sebagai sumber utama informasi lowongan pekerjaan.

### 4.3.1. Telegram Connection

Sistem harus membangun koneksi ke Telegram menggunakan library atau API Telegram yang kompatibel dengan TypeScript.

Ketentuan:

- Sistem menggunakan kredensial Telegram yang telah dikonfigurasi.
- Kredensial disimpan melalui environment variables.
- Sistem tidak boleh menuliskan API credentials, session string, atau informasi autentikasi ke log.
- Sistem harus memeriksa status koneksi sebelum memulai pengambilan pesan.
- Jika koneksi gagal, sistem harus menghentikan proses akuisisi dan mencatat penyebab kegagalan.

**Input:**
- Telegram API ID.
- Telegram API Hash.
- Telegram Session.
- Konfigurasi channel Telegram.

**Process:**
1. Membaca konfigurasi autentikasi.
2. Menginisialisasi client Telegram.
3. Melakukan autentikasi.
4. Memeriksa status koneksi.
5. Mengaktifkan proses pengambilan pesan apabila koneksi berhasil.

**Output:**
- Telegram client yang terhubung.
- Status koneksi.
- Informasi kesalahan apabila koneksi gagal.

### 4.3.2. Telegram Channel Selection

Sistem hanya mengambil data dari channel Telegram publik yang telah ditentukan dalam konfigurasi.

Ketentuan:

- Channel harus dapat diakses oleh akun Telegram yang digunakan.
- Sistem harus mendukung lebih dari satu channel.
- Setiap channel diproses secara terpisah.
- Kegagalan pada satu channel tidak boleh secara otomatis menghentikan seluruh proses crawling apabila channel lainnya masih dapat diproses.
- Informasi identitas channel harus dipertahankan sebagai metadata sumber.

Informasi channel yang diperlukan:

| Field | Description |
|---|---|
| channel_id | Identitas unik channel Telegram |
| channel_name | Nama channel |
| channel_username | Username atau identifier publik |
| channel_url | URL channel jika tersedia |
| channel_status | Status penggunaan channel |

### 4.3.3. Message Retrieval

Sistem mengambil seluruh jenis pesan yang tersedia dari channel publik yang dikonfigurasi.

Jenis pesan yang perlu ditangani meliputi:

- Text message.
- Photo message.
- Video message.
- Document message.
- Audio message.
- Voice message.
- Media message dengan caption.
- Forwarded message.
- Pesan dengan kombinasi teks dan media.
- Jenis pesan lainnya yang dapat diakses melalui Telegram API.

Ketentuan pengambilan:

1. Sistem harus membaca teks utama dan caption apabila tersedia.
2. Sistem harus mengidentifikasi jenis pesan.
3. Sistem harus mengambil metadata pesan yang relevan.
4. Sistem tidak diwajibkan mengunduh file media.
5. Pesan yang tidak memiliki teks tetap dapat diproses untuk pemeriksaan metadata dan penentuan relevansi.
6. Pesan yang tidak dapat diekstraksi menjadi informasi lowongan harus diberikan status sesuai hasil klasifikasi.

Metadata pesan minimal:

| Field | Description |
|---|---|
| message_id | Identitas unik pesan |
| channel_id | Identitas channel asal |
| message_type | Jenis pesan |
| message_text | Teks utama pesan jika tersedia |
| caption | Caption media jika tersedia |
| message_date | Waktu publikasi pesan |
| edit_date | Waktu perubahan pesan jika tersedia |
| media_type | Jenis media jika tersedia |
| media_file_id | Identitas media jika tersedia |
| media_file_name | Nama file jika tersedia |
| views | Jumlah tayangan jika tersedia |
| forwards | Jumlah forward jika tersedia |
| source_url | Referensi pesan jika tersedia |

Field yang tidak tersedia harus disimpan sebagai `null`, bukan diisi dengan nilai buatan.

### 4.3.4. Incremental Message Retrieval

Sistem menggunakan metode incremental crawling untuk mengambil pesan baru sejak proses crawling sebelumnya.

Tujuannya adalah mengurangi pengambilan data berulang dan menyesuaikan beban pemrosesan dengan kapasitas server.

Aturan:

1. Sistem membaca penanda sinkronisasi terakhir yang berhasil untuk setiap channel.
2. Sistem menggunakan penanda tersebut sebagai batas awal pengambilan pesan.
3. Sistem hanya memproses pesan yang lebih baru dari posisi sinkronisasi terakhir.
4. Sistem mengurutkan pesan berdasarkan waktu dan identitas pesan sesuai mekanisme Telegram API.
5. Sistem memproses pesan secara bertahap.
6. Sistem memperbarui penanda sinkronisasi setelah seluruh pesan dalam batch berhasil ditangani sesuai aturan penyimpanan.
7. Jika proses gagal, sistem tidak boleh memajukan penanda sinkronisasi melewati pesan yang belum berhasil ditangani.

Penanda sinkronisasi harus disimpan secara terpisah untuk setiap channel karena setiap channel memiliki urutan pesan masing-masing.

Checkpoint yang digunakan selama proses berlangsung bersifat sementara dan disimpan dalam memori aplikasi. Penanda sinkronisasi terakhir yang berhasil dapat disimpan sebagai metadata kontrol pada PostgreSQL atau mekanisme penyimpanan persisten lain yang disetujui.

Checkpoint tidak memerlukan file JSON permanen.

### 4.3.5. Retrieval Limit and Rate Handling

Pengambilan pesan harus memperhatikan batas akses Telegram dan kapasitas server.

Ketentuan:

- Jumlah pesan per batch harus dapat dikonfigurasi.
- Sistem tidak boleh melakukan request secara berlebihan.
- Sistem harus menangani rate limit dari Telegram.
- Sistem harus menerapkan jeda atau retry apabila terjadi pembatasan akses.
- Sistem harus mencatat jumlah pesan yang berhasil dan gagal diambil.

Apabila terjadi rate limit, sistem harus menunggu sesuai informasi pembatasan yang diberikan Telegram sebelum melanjutkan proses.

## 4.4. Message Preprocessing Logic

Preprocessing merupakan proses persiapan data sebelum sistem melakukan ekstraksi informasi lowongan pekerjaan.

Tujuannya adalah menghasilkan teks yang lebih konsisten tanpa menghilangkan informasi penting dari pesan asli.

### 4.4.1. Text Normalization

Sistem melakukan normalisasi terhadap teks pesan yang diperoleh dari Telegram.

Aturan:

1. Menghapus whitespace berlebihan.
2. Mengubah beberapa baris kosong berurutan menjadi format yang konsisten.
3. Menangani karakter khusus yang mengganggu proses pencocokan.
4. Menormalisasi format teks untuk kebutuhan pencarian keyword dan regex.
5. Mempertahankan angka, simbol, URL, alamat email, dan informasi kontak.
6. Mempertahankan teks asli untuk kebutuhan pemeriksaan dan penelusuran.

Normalisasi tidak boleh menghilangkan informasi penting seperti nomor telepon, rentang gaji, alamat, persyaratan pekerjaan, dan tanggal pendaftaran.

Sistem harus membedakan antara:

- `raw_text`: teks asli dari Telegram.
- `normalized_text`: teks hasil normalisasi.

### 4.4.2. Empty Message Handling

Sistem harus menangani pesan yang tidak memiliki teks atau caption.

Aturan:

- Jika pesan memiliki teks, sistem menggunakan teks tersebut sebagai input ekstraksi.
- Jika pesan tidak memiliki teks tetapi memiliki caption, sistem menggunakan caption.
- Jika pesan memiliki teks dan caption, sistem menggabungkan keduanya untuk kebutuhan analisis dengan tetap mempertahankan sumber masing-masing.
- Jika pesan tidak memiliki teks maupun caption, sistem tidak menjalankan ekstraksi berbasis teks.
- Pesan tersebut tetap dapat dicatat sebagai data sumber untuk pemeriksaan lebih lanjut.

Pesan tanpa teks tidak otomatis dianggap sebagai lowongan pekerjaan.

### 4.4.3. Duplicate Message Detection

Sebelum ekstraksi dilakukan, sistem harus memeriksa apakah pesan sudah pernah diproses.

Identifier utama:

`channel_id + message_id`

Aturan:

1. Sistem memeriksa keberadaan kombinasi identifier tersebut.
2. Jika identifier sudah tersedia, sistem tidak melakukan pemrosesan ulang secara normal.
3. Jika identifier belum tersedia, sistem melanjutkan ke tahap ekstraksi.
4. Jika pesan lama mengalami perubahan, sistem dapat mengenali perubahan melalui metadata seperti `edit_date` untuk menentukan apakah pesan perlu diproses ulang.

Pemeriksaan duplikasi ini bertujuan mencegah pesan yang sama masuk berkali-kali ke dalam hasil crawling.

Pemeriksaan duplikasi pesan tidak sama dengan pemeriksaan duplikasi lowongan pekerjaan. Dua pesan berbeda dapat berisi lowongan pekerjaan yang sama.

## 4.5. Job Information Extraction Logic

Bagian ini menjelaskan proses pengambilan informasi lowongan pekerjaan dari pesan Telegram.

Sistem menggunakan pendekatan rule-based extraction. Pendekatan ini dipilih karena relatif sederhana, dapat dikontrol, dan sesuai dengan kebutuhan MVP.

### 4.5.1. Extraction Method

Ekstraksi dilakukan menggunakan kombinasi:

- Keyword matching.
- Regular Expression (Regex).
- Text pattern matching.
- Rule-based field detection.
- Context-based validation sederhana.

Sistem tidak diwajibkan menggunakan Large Language Model atau machine learning pada tahap implementasi awal.

### 4.5.2. Job Information Fields

Informasi yang dapat diekstraksi meliputi:

| Field | Description |
|---|---|
| job_title | Nama atau posisi pekerjaan |
| company_name | Nama perusahaan |
| job_category | Kategori pekerjaan |
| employment_type | Jenis pekerjaan |
| location | Lokasi pekerjaan |
| salary_min | Batas minimum gaji jika tersedia |
| salary_max | Batas maksimum gaji jika tersedia |
| salary_text | Informasi gaji dalam format asli |
| job_description | Deskripsi pekerjaan |
| requirements | Persyaratan pekerjaan |
| education | Persyaratan pendidikan |
| experience | Persyaratan pengalaman |
| contact_person | Nama kontak jika tersedia |
| contact_number | Nomor telepon atau WhatsApp |
| contact_email | Alamat email |
| application_url | URL pendaftaran |
| application_deadline | Batas waktu pendaftaran |
| raw_text | Teks asli pesan |
| source_channel | Informasi channel asal |
| source_message_id | Identitas pesan sumber |

Daftar field di atas merupakan target informasi ekstraksi. Pemetaan akhir ke tabel PostgreSQL harus mengikuti ERD perusahaan.

Tidak semua field wajib tersedia dalam setiap pesan.

### 4.5.3. Job Title Extraction

Sistem mengidentifikasi posisi pekerjaan berdasarkan keyword dan pola teks yang umum digunakan dalam pengumuman lowongan.

Contoh keyword:

- Driver.
- Kurir.
- Staff Gudang.
- Warehouse Staff.
- Security.
- Cleaning Service.
- Operator Produksi.
- Admin.
- Helper.
- Sales.

Aturan:

1. Sistem mencari keyword posisi pekerjaan dalam teks.
2. Sistem mengidentifikasi konteks keyword.
3. Sistem menghindari penggunaan keyword yang hanya muncul sebagai bagian dari persyaratan atau contoh pekerjaan apabila tidak menunjukkan posisi yang ditawarkan.
4. Sistem menyimpan hasil ekstraksi dalam format yang konsisten.
5. Jika posisi pekerjaan tidak dapat ditentukan, field `job_title` diisi `null`.

### 4.5.4. Company Name Extraction

Sistem mengidentifikasi nama perusahaan melalui pola teks yang umum ditemukan dalam pengumuman lowongan.

Contoh pola:

- PT [Nama Perusahaan].
- CV [Nama Perusahaan].
- Dibutuhkan karyawan untuk [Nama Perusahaan].
- Lowongan kerja di [Nama Perusahaan].
- Recruitment [Nama Perusahaan].

Aturan:

- Sistem tidak boleh menganggap setiap nama yang muncul dalam pesan sebagai nama perusahaan.
- Sistem harus memperhatikan konteks kalimat.
- Jika nama perusahaan tidak ditemukan, field `company_name` diisi `null`.
- Sistem tidak boleh membuat nama perusahaan berdasarkan asumsi.

### 4.5.5. Location Extraction

Sistem mencari informasi lokasi pekerjaan berdasarkan pola alamat dan nama wilayah.

Informasi yang dapat diidentifikasi:

- Provinsi.
- Kota atau kabupaten.
- Kecamatan.
- Alamat lengkap.
- Area penempatan.

Contoh:

`Penempatan: Cikarang, Kabupaten Bekasi, Jawa Barat.`

Aturan:

1. Sistem mencari kata kunci lokasi seperti `Lokasi`, `Penempatan`, `Area`, dan `Alamat`.
2. Sistem mengidentifikasi informasi wilayah setelah kata kunci tersebut.
3. Sistem mempertahankan teks lokasi asli apabila normalisasi wilayah belum tersedia.
4. Jika lokasi tidak ditemukan, field `location` diisi `null`.

### 4.5.6. Salary Extraction

Sistem mengidentifikasi informasi gaji berdasarkan pola angka dan keyword terkait.

Contoh keyword:

- Gaji.
- Salary.
- Upah.
- Per bulan.
- Per hari.
- Harian.
- Bulanan.

Contoh pola:

- Rp4.000.000.
- Rp4 juta.
- 4-5 juta.
- IDR 4,000,000.
- Negotiable.

Aturan:

1. Sistem mencari pola nominal gaji.
2. Sistem mengidentifikasi apakah informasi gaji berupa nominal tetap atau rentang.
3. Sistem mengidentifikasi periode pembayaran jika tersedia.
4. Sistem menyimpan nominal terstruktur apabila dapat dikonversi secara akurat.
5. Sistem tetap mempertahankan teks gaji asli.
6. Jika informasi gaji tidak tersedia, field gaji diisi `null`.

Sistem tidak boleh mengasumsikan nominal gaji berdasarkan jabatan atau lokasi pekerjaan.

### 4.5.7. Contact Information Extraction

Sistem mengekstraksi informasi kontak yang digunakan untuk proses pendaftaran.

Informasi yang dapat diambil:

- Nomor telepon.
- Nomor WhatsApp.
- Email.
- URL pendaftaran.
- Nama contact person.

Aturan:

- Nomor telepon harus diperiksa menggunakan pola angka yang sesuai.
- Email harus mengikuti format alamat email.
- URL harus dipertahankan dalam format aslinya.
- Sistem tidak boleh menganggap setiap nomor yang ditemukan sebagai nomor kontak rekrutmen.
- Jika informasi kontak tidak tersedia, field terkait diisi `null`.

### 4.5.8. Description and Requirements Extraction

Sistem mengidentifikasi bagian deskripsi dan persyaratan pekerjaan.

Contoh keyword:

- Job Description.
- Tanggung Jawab.
- Tugas.
- Requirements.
- Kualifikasi.
- Persyaratan.
- Pendidikan.
- Pengalaman.

Aturan:

1. Sistem mencari bagian teks yang berkaitan dengan deskripsi pekerjaan.
2. Sistem mengidentifikasi bagian teks yang berkaitan dengan persyaratan.
3. Sistem mempertahankan informasi dalam urutan aslinya apabila memungkinkan.
4. Sistem tidak mengubah makna informasi yang diekstraksi.
5. Jika bagian tersebut tidak ditemukan, field terkait diisi `null`.

### 4.5.9. Extraction Result

Hasil ekstraksi harus memiliki struktur data yang konsisten.

Contoh representasi hasil ekstraksi:

```json
{
  "job_title": "Staff Gudang",
  "company_name": "PT Contoh Indonesia",
  "location": "Cikarang, Bekasi",
  "salary_min": 4000000,
  "salary_max": 5000000,
  "salary_text": "Rp4.000.000 - Rp5.000.000",
  "contact_number": "081234567890",
  "application_url": null,
  "job_description": "Melakukan pengelolaan barang di gudang.",
  "requirements": "Pendidikan minimal SMA/SMK.",
  "source_channel": "Contoh Channel",
  "source_message_id": 12345
}
```

Contoh tersebut hanya menggambarkan struktur hasil ekstraksi. Nilai aktual harus berasal dari pesan Telegram.

## 4.6. Job Classification Logic

Setelah informasi diekstraksi, sistem melakukan klasifikasi untuk menentukan relevansi pesan terhadap kebutuhan pengumpulan lowongan pekerjaan blue-collar.

### 4.6.1. Relevance Classification

Sistem menentukan apakah suatu pesan termasuk informasi lowongan pekerjaan yang relevan.

Kategori hasil:

| Status | Description |
|---|---|
| Accepted | Pesan berisi lowongan pekerjaan yang relevan dan memenuhi validasi minimum |
| Review | Pesan berpotensi berisi lowongan pekerjaan, tetapi informasi belum cukup atau ambigu |
| Rejected | Pesan tidak relevan dengan kebutuhan sistem |

### 4.6.2. Classification Rules

**Accepted**

Pesan dapat masuk kategori accepted apabila:

- Mengandung indikasi pembukaan lowongan pekerjaan.
- Memiliki posisi pekerjaan yang dapat diidentifikasi.
- Relevan dengan ruang lingkup pekerjaan blue-collar.
- Memenuhi persyaratan minimum validasi.

**Review**

Pesan masuk kategori review apabila:

- Memiliki indikasi lowongan pekerjaan tetapi posisi belum dapat diidentifikasi.
- Memiliki informasi pekerjaan yang ambigu.
- Memiliki informasi penting yang tidak lengkap.
- Mengandung teks yang berpotensi menjadi lowongan tetapi memerlukan pemeriksaan tambahan.

**Rejected**

Pesan masuk kategori rejected apabila:

- Tidak mengandung informasi lowongan pekerjaan.
- Berisi promosi atau iklan yang tidak relevan.
- Berisi berita atau informasi umum.
- Tidak sesuai dengan kategori pekerjaan yang menjadi ruang lingkup sistem.
- Tidak dapat diidentifikasi sebagai informasi rekrutmen.

### 4.6.3. Job Category Classification

Sistem mengelompokkan pekerjaan berdasarkan kategori yang telah ditentukan.

Contoh kategori awal:

| Category | Example Position |
|---|---|
| Driver | Driver, Supir |
| Courier | Kurir, Delivery Rider |
| Warehouse | Staff Gudang, Picker, Packer |
| Security | Security, Satpam |
| Cleaning Service | Cleaning Service, Cleaner |
| Production | Operator Produksi, Helper Produksi |
| General Worker | Helper, Pekerja Umum |
| Other | Posisi relevan lainnya |

Daftar kategori dapat dikembangkan sesuai kebutuhan perusahaan.

Aturan:

1. Sistem mencocokkan posisi pekerjaan dengan daftar kategori.
2. Sistem menggunakan keyword dan variasi penulisan.
3. Sistem dapat menggunakan lebih dari satu aturan pencocokan.
4. Jika kategori tidak dapat ditentukan secara pasti, sistem memberikan status review.
5. Sistem tidak boleh memaksakan kategori hanya karena terdapat keyword yang mirip.

## 4.7. Data Validation Logic

Validasi dilakukan untuk memastikan bahwa hasil ekstraksi memiliki informasi yang cukup sebelum masuk ke proses penyimpanan.

### 4.7.1. Required Field Validation

Field minimum yang harus diperiksa:

| Field | Validation Rule |
|---|---|
| job_title | Harus tersedia untuk data accepted |
| raw_text | Harus tersedia sebagai sumber informasi |
| source_channel | Harus memiliki identitas sumber |
| source_message_id | Harus memiliki identitas pesan |
| job_category | Harus dapat ditentukan atau masuk review |

Field lain seperti gaji, deskripsi, persyaratan, dan kontak bersifat opsional sesuai ketersediaan informasi sumber.

### 4.7.2. Format Validation

Sistem melakukan pemeriksaan format terhadap field yang berhasil diekstraksi.

Pemeriksaan meliputi:

- Nomor telepon.
- Email.
- URL.
- Format nominal gaji.
- Tanggal pendaftaran.
- Identitas pesan.
- Field wajib.

Jika format tidak sesuai, sistem tidak boleh menyimpan nilai yang tidak valid sebagai informasi terstruktur.

Nilai yang gagal divalidasi dapat dikosongkan dan diberi catatan untuk proses review.

### 4.7.3. Validation Result

Hasil validasi dibagi menjadi tiga kondisi:

1. Valid: informasi memenuhi persyaratan minimum.
2. Incomplete: informasi berpotensi valid tetapi belum memenuhi persyaratan minimum.
3. Invalid: informasi tidak dapat digunakan atau tidak sesuai aturan.

Hasil validasi menjadi salah satu dasar penentuan status akhir data.

## 4.8. Data Deduplication Logic

Deduplication bertujuan mencegah penyimpanan informasi lowongan pekerjaan yang sama secara berulang.

Sistem membedakan dua jenis duplikasi.

### 4.8.1. Message-Level Deduplication

Pemeriksaan dilakukan menggunakan kombinasi:

`channel_id + message_id`

Ketentuan:

- Pesan dengan identifier yang sama dianggap sebagai pesan yang sama.
- Pesan yang sudah diproses tidak diproses ulang tanpa alasan.
- Pesan yang mengalami perubahan dapat diperiksa kembali menggunakan metadata perubahan.

### 4.8.2. Job-Level Deduplication

Pemeriksaan dilakukan untuk mengidentifikasi lowongan pekerjaan yang sama meskipun berasal dari pesan atau channel berbeda.

Kriteria pembanding dapat mencakup:

- Nama perusahaan.
- Posisi pekerjaan.
- Lokasi pekerjaan.
- Informasi kontak.
- Kemiripan teks lowongan.

Aturan:

1. Sistem membandingkan informasi hasil ekstraksi dengan data lowongan yang sudah tersedia.
2. Sistem menggunakan kombinasi field yang relevan sebagai indikator duplikasi.
3. Sistem tidak boleh menganggap dua lowongan sebagai duplikat hanya karena memiliki posisi pekerjaan yang sama.
4. Jika hasil pemeriksaan menunjukkan kemungkinan duplikasi tetapi belum meyakinkan, data dapat masuk proses review.
5. Jika ditemukan duplikasi yang pasti, sistem tidak membuat record lowongan baru.

Identitas pesan sumber tetap harus dipertahankan agar asal informasi dapat ditelusuri.

## 4.9. Data Output and Storage Logic

Sistem menghasilkan data yang telah melalui proses ekstraksi, klasifikasi, dan validasi.

Target penyimpanan terdiri dari CSV dan PostgreSQL.

### 4.9.1. CSV Output

CSV digunakan sebagai output hasil crawling sekaligus media pemeriksaan data sebelum integrasi lebih lanjut.

Ketentuan:

- Data disimpan menggunakan struktur kolom yang konsisten.
- Data harus memiliki identitas sumber.
- Nilai kosong menggunakan representasi yang konsisten.
- Format tanggal dan angka harus mengikuti standar yang ditentukan.
- Data harus dapat dibaca menggunakan aplikasi spreadsheet.
- Sistem harus mencegah penulisan ulang yang menyebabkan duplikasi data.

CSV dapat dipisahkan berdasarkan kebutuhan status data, seperti accepted, review, dan rejected.

Raw message text tetap dipertahankan untuk mendukung pemeriksaan hasil ekstraksi.

### 4.9.2. PostgreSQL Storage

PostgreSQL menjadi target penyimpanan terstruktur untuk data yang telah diproses.

Ketentuan:

1. Struktur tabel harus mengikuti ERD perusahaan.
2. Sistem tidak boleh membuat struktur tabel baru yang bertentangan dengan ERD.
3. Data harus melalui validasi sebelum dimasukkan ke tabel terkait.
4. Identitas pesan sumber harus dipertahankan.
5. Sistem harus mencegah duplikasi berdasarkan identifier yang ditentukan.
6. Proses penyimpanan harus menggunakan mekanisme transaksi apabila melibatkan beberapa tabel yang saling berhubungan.
7. Data review dan rejected harus mengikuti struktur penyimpanan yang ditetapkan dalam ERD atau mekanisme staging yang disepakati.

Pemetaan field hasil ekstraksi ke tabel PostgreSQL harus dilakukan sebelum implementasi final.

### 4.9.3. Storage Priority

Untuk menjaga konsistensi hasil crawling, proses penyimpanan harus memiliki aturan yang jelas.

- Hasil ekstraksi accepted dipersiapkan untuk CSV dan PostgreSQL.
- Hasil review dipertahankan untuk pemeriksaan lebih lanjut.
- Hasil rejected dicatat sesuai kebutuhan audit dan pelacakan.
- Penanda sinkronisasi tidak boleh diperbarui sebelum seluruh pekerjaan penyimpanan yang diwajibkan pada batch tersebut berhasil diselesaikan.

Apabila penyimpanan ke salah satu target gagal, sistem harus mencatat status kegagalan dan memungkinkan proses dilanjutkan tanpa membuat duplikasi pada target yang sebelumnya sudah berhasil.

### 4.9.4. Media Metadata Handling

Sistem tidak diwajibkan mengunduh atau menyimpan file media Telegram.

Informasi media yang disimpan hanya metadata yang diperlukan, seperti:

- Jenis media.
- Media file identifier jika tersedia.
- Nama file jika tersedia.
- Ukuran file jika tersedia.
- Caption.
- Identitas pesan sumber.

Metadata tersebut digunakan sebagai informasi pendukung dan tidak menjadi syarat utama untuk menghasilkan data lowongan pekerjaan.

## 4.10. Error Handling and Recovery Logic

Sistem harus memiliki mekanisme penanganan kesalahan agar proses crawling dapat berjalan secara stabil.

### 4.10.1. Error Categories

| Error | Handling |
|---|---|
| Telegram connection failure | Hentikan akuisisi dan catat error |
| Authentication failure | Hentikan proses dan periksa konfigurasi |
| Channel inaccessible | Catat kegagalan channel dan lanjutkan channel lain |
| Telegram rate limit | Tunggu sesuai batas yang diberikan |
| Message retrieval failure | Catat pesan gagal dan lakukan retry sesuai aturan |
| Extraction failure | Catat error dan tandai untuk pemeriksaan |
| Validation failure | Tentukan status review atau rejected |
| CSV write failure | Catat kegagalan dan jangan anggap output berhasil |
| PostgreSQL connection failure | Catat kegagalan penyimpanan |
| Database transaction failure | Rollback transaksi terkait |
| Duplicate record | Lewati penyimpanan record baru |

### 4.10.2. Retry Mechanism

Sistem dapat melakukan retry untuk kegagalan yang bersifat sementara.

Ketentuan:

- Retry hanya dilakukan untuk error yang dapat dipulihkan.
- Jumlah retry harus memiliki batas.
- Jeda retry dapat menggunakan exponential backoff sederhana.
- Error autentikasi tidak boleh diulang terus-menerus.
- Error validasi tidak perlu diulang karena memerlukan perbaikan data atau aturan.
- Setiap retry harus dicatat.

### 4.10.3. Recovery Mechanism

Apabila proses crawling berhenti sebelum selesai:

1. Sistem mempertahankan penanda sinkronisasi terakhir yang berhasil.
2. Sistem tidak memajukan penanda melewati data yang belum berhasil ditangani.
3. Proses berikutnya membaca kembali posisi sinkronisasi tersebut.
4. Sistem melakukan pemeriksaan duplikasi sebelum menyimpan hasil.
5. Sistem melanjutkan pemrosesan pesan yang belum selesai.

Mekanisme ini bertujuan mengurangi kehilangan data ketika proses crawling mengalami gangguan.

## 4.11. Logging and Monitoring Logic

Sistem harus mencatat aktivitas penting selama proses crawling.

Informasi log minimal:

| Field | Description |
|---|---|
| execution_id | Identitas eksekusi crawler |
| start_time | Waktu mulai crawling |
| end_time | Waktu selesai crawling |
| channel_id | Channel yang diproses |
| total_messages | Total pesan yang ditemukan |
| processed_messages | Jumlah pesan yang diproses |
| accepted_count | Jumlah data accepted |
| review_count | Jumlah data review |
| rejected_count | Jumlah data rejected |
| duplicate_count | Jumlah pesan atau lowongan duplikat |
| failed_count | Jumlah proses yang gagal |
| execution_status | Status eksekusi |
| error_message | Informasi kesalahan jika tersedia |

Status eksekusi dapat berupa:

- Running.
- Completed.
- Completed with Errors.
- Failed.

Log tidak boleh menyimpan kredensial Telegram, session string, atau informasi sensitif lainnya.

## 4.12. Scheduling Logic

Sistem menggunakan Cron Job untuk menjalankan proses crawling secara otomatis.

Ketentuan:

1. Jadwal crawling dapat dikonfigurasi.
2. Sistem tidak diwajibkan melakukan crawling setiap hari.
3. Frekuensi crawling disesuaikan dengan kapasitas server dan kebutuhan pengumpulan data.
4. Sistem harus mencegah dua proses crawling berjalan bersamaan untuk sumber yang sama.
5. Sistem harus mencatat waktu mulai dan selesai setiap eksekusi.
6. Jika proses sebelumnya belum selesai, scheduler tidak boleh menjalankan proses baru yang menyebabkan konflik.
7. Kegagalan satu jadwal tidak boleh menghilangkan kesempatan eksekusi berikutnya.

Frekuensi crawling tidak ditetapkan secara permanen dalam spesifikasi ini karena masih bergantung pada kapasitas infrastruktur.

## 4.13. Business Rules Summary

Tabel berikut merangkum aturan bisnis utama yang harus dipenuhi sistem.

| ID | Business Rule |
|---|---|
| BR-001 | Sistem hanya mengambil pesan dari channel Telegram publik yang dikonfigurasi. |
| BR-002 | Sistem harus mendukung berbagai jenis pesan Telegram. |
| BR-003 | Sistem menggunakan incremental crawling. |
| BR-004 | Sistem tidak boleh memproses ulang pesan yang sama tanpa alasan yang valid. |
| BR-005 | Sistem harus mempertahankan teks asli pesan. |
| BR-006 | Sistem menggunakan rule-based extraction. |
| BR-007 | Sistem tidak boleh mengarang informasi yang tidak ditemukan. |
| BR-008 | Data tidak lengkap harus masuk kategori review. |
| BR-009 | Data yang tidak relevan harus masuk kategori rejected. |
| BR-010 | Sistem harus mengidentifikasi kategori pekerjaan. |
| BR-011 | Sistem harus melakukan validasi sebelum penyimpanan. |
| BR-012 | Sistem harus melakukan deduplication pada tingkat pesan dan lowongan. |
| BR-013 | Hasil crawling harus dapat disimpan dalam CSV. |
| BR-014 | Penyimpanan PostgreSQL harus mengikuti ERD perusahaan. |
| BR-015 | Sistem hanya menyimpan metadata media tanpa kewajiban mengunduh file media. |
| BR-016 | Sistem harus menangani kegagalan dan menyediakan mekanisme recovery. |
| BR-017 | Sistem harus mencatat aktivitas setiap eksekusi crawling. |
| BR-018 | Sistem menggunakan Cron Job dengan frekuensi yang dapat dikonfigurasi. |
| BR-019 | Checkpoint selama pemrosesan bersifat sementara. |
| BR-020 | Penanda sinkronisasi harus diperbarui berdasarkan keberhasilan pemrosesan dan penyimpanan. |

## 4.14. Implementation Constraints

Implementasi logika pada bab ini harus memperhatikan batasan berikut:

1. Seluruh logic utama dikembangkan menggunakan TypeScript.
2. Sistem menggunakan pendekatan modular agar setiap proses dapat diuji secara terpisah.
3. Logic dari proyek Python sebelumnya dapat dijadikan referensi, tetapi implementasi akhir harus mengikuti struktur dan teknologi proyek TypeScript.
4. Sistem tidak membutuhkan dashboard frontend pada tahap MVP.
5. Integrasi CMS API belum menjadi dependensi wajib karena ketersediaan dan kontraknya masih perlu dikonfirmasi.
6. Struktur database harus mengacu pada ERD perusahaan.
7. Sistem tidak diwajibkan menggunakan machine learning atau LLM untuk ekstraksi.
8. Implementasi harus mengutamakan stabilitas, konsistensi data, dan kemudahan pemeliharaan.
9. Fitur tambahan di luar kebutuhan MVP tidak boleh menghambat penyelesaian fungsi utama sebelum deadline proyek.

# 5. Data Specification

## 5.1. Purpose

This chapter defines the data structures, field specifications, and storage requirements used by the `bluecollar-job-crawler` system.

The purpose of this specification is to ensure that data collected from Telegram can be processed, validated, staged, and migrated into the company's PostgreSQL database without changing the existing database structure.

The data specification covers:

1. Internal data structures used by the TypeScript application.
2. Mapping between extracted job information and the company's Entity Relationship Diagram (ERD).
3. CSV staging structure.
4. Telegram message metadata.
5. Raw message storage and traceability.
6. Data relationships and integrity requirements.

The company ERD is the primary reference for the final database structure. The crawler must adapt its output to the existing schema rather than introducing independent database structures.

## 5.2. Data Structure Overview

The system handles several types of data throughout the crawling process.

These data are divided into the following logical groups:

| Data Group | Description |
|---|---|
| Source Data | Original information collected from Telegram |
| Message Metadata | Information describing the Telegram message and its source |
| Extracted Job Data | Structured job information obtained through extraction |
| Classification Data | Results of job relevance and category classification |
| Validation Data | Results of data validation |
| Staging Data | Temporary structured data prepared for CSV output |
| Database Data | Final data mapped to the company's PostgreSQL schema |

### 5.2.1. Data Processing Representation

The data processing sequence is:

1. Telegram messages are collected from configured channels.
2. Original message content and metadata are retained.
3. The message content is normalized.
4. Job information is extracted into structured fields.
5. The extracted information is classified and validated.
6. Valid data is mapped to the company ERD.
7. The mapped data is written into CSV staging files.
8. The staged data is prepared for migration into PostgreSQL.

The original message must remain traceable throughout this process.

## 5.3. Internal Data Structure

The application uses TypeScript interfaces to define consistent data structures between modules.

These interfaces represent the application's internal data contract. They do not automatically represent PostgreSQL table definitions.

### 5.3.1. Telegram Message Structure

The Telegram message structure represents the original message collected from a channel.

```typescript
interface TelegramMessage {
  messageId: number;
  channelId: string;
  channelName?: string;
  channelUsername?: string;
  messageType: string;

  messageText?: string | null;
  caption?: string | null;

  messageDate: Date;
  editDate?: Date | null;

  mediaType?: string | null;
  mediaFileId?: string | null;
  mediaFileName?: string | null;

  sourceUrl?: string | null;
}
```

The structure must preserve the original message information whenever it is available.

Optional fields must use `null` or remain undefined according to the application's data handling convention.

### 5.3.2. Extracted Job Structure

The extracted job structure represents information obtained from a Telegram message.

```typescript
interface ExtractedJob {
  sourceChannelId: string;
  sourceMessageId: number;

  jobTitle: string | null;
  companyName: string | null;
  jobCategory: string | null;
  employmentType: string | null;

  location: string | null;

  salaryMin: number | null;
  salaryMax: number | null;
  salaryNote: string | null;

  jobDescription: string | null;
  requirements: string | null;

  contractMonths: number | null;
  quota: number | null;
  gender: string | null;

  minAge: number | null;
  maxAge: number | null;
  minEducation: string | null;

  contactPerson: string | null;
  contactNumber: string | null;
  contactEmail: string | null;
  applicationUrl: string | null;

  applicationDeadline: Date | null;

  rawText: string;
}
```

The extracted structure is an internal representation of job information.

Some fields are optional because not every Telegram message contains complete job information.

The application must not generate values for fields that cannot be reliably extracted from the source message.

### 5.3.3. Processing Result Structure

The processing result represents the outcome of message classification and validation.

```typescript
type ProcessingStatus =
  | "accepted"
  | "review"
  | "rejected";

interface ProcessingResult {
  sourceChannelId: string;
  sourceMessageId: number;

  status: ProcessingStatus;

  extractedJob: ExtractedJob | null;

  validationErrors: string[];
  classificationReason?: string;

  processedAt: Date;
}
```

The processing status determines how the message proceeds through the remaining pipeline.

| Status | Description |
|---|---|
| accepted | Relevant job information that meets the minimum validation requirements |
| review | Potentially relevant job information that requires further inspection |
| rejected | Information that does not meet the system's relevance requirements |

The processing status is an internal crawler classification. It must not be assumed to be identical to the `status` field in the company's `job_posts` table.

### 5.3.4. Data Type Convention

The following conventions apply to internal data structures:

| Data Type | Usage |
|---|---|
| string | Text, identifiers, and descriptive information |
| number | Numeric values such as salary, quota, and age |
| boolean | True or false conditions |
| Date | Date and time information |
| null | Information that is unavailable or not extracted |
| string[] | Multiple text values, such as requirements |

TypeScript types must be consistent across the collector, extraction, validation, and storage modules.

## 5.4. Database Mapping Based on Company ERD

The crawler must map extracted job information to the existing PostgreSQL database structure.

The company's ERD defines the target entities and relationships.

The crawler must not rename existing tables, modify existing column names, or introduce additional database fields without approval.

### 5.4.1. Target Database Entities

Based on the company ERD, the relevant entities include:

| Table | Description |
|---|---|
| `companies` | Stores company information |
| `job_categories` | Stores job category information |
| `locations` | Stores job location information |
| `job_posts` | Stores the main job posting information |
| `job_post_requirements` | Stores job posting requirements |
| `benefits` | Stores available benefit information |
| `job_post_benefits` | Represents the relationship between job postings and benefits |
| `job_post_apply_channels` | Stores application channels associated with job postings |

These entities represent the target database model.

The crawler must map its extracted information to the corresponding entities while maintaining the relationships defined in the ERD.

### 5.4.2. Job Posts Field Mapping

The `job_posts` table is the primary target for structured job posting information.

The following mapping identifies the extracted fields and their corresponding database columns.

| Database Column | Source Field | Description |
|---|---|---|
| `company_id` | companyName | Company reference obtained through company mapping |
| `category_id` | jobCategory | Category reference obtained through category mapping |
| `location_id` | location | Location reference obtained through location mapping |
| `title` | jobTitle | Job position title |
| `slug` | Generated value | URL-friendly job title identifier |
| `description` | jobDescription | Job description |
| `employment_type` | employmentType | Employment arrangement |
| `contract_months` | contractMonths | Contract duration |
| `quota` | quota | Number of available positions |
| `gender` | gender | Gender requirement |
| `min_age` | minAge | Minimum applicant age |
| `max_age` | maxAge | Maximum applicant age |
| `min_education` | minEducation | Minimum education requirement |
| `min_height_cm` | Extracted value | Minimum height requirement in centimeters |
| `fresh_graduate_welcome` | Extracted value | Indicates whether fresh graduates are accepted |
| `shift_work` | Extracted value | Indicates whether shift work is required |
| `salary_type` | Derived value | Salary payment type |
| `salary_min` | salaryMin | Minimum salary |
| `salary_max` | salaryMax | Maximum salary |
| `salary_note` | salaryNote | Additional salary information |
| `is_free_of_charge` | Extracted or verified value | Indicates whether recruitment is free of charge |
| `status` | Approved status mapping | Job posting status according to company rules |
| `published_at` | Source publication date | Publication timestamp |
| `expires_at` | applicationDeadline | Expiration date when applicable |
| `deleted_at` | Database-managed value | Deletion timestamp |

**Important mapping rules:**

1. Foreign key fields such as `company_id`, `category_id`, and `location_id` must reference existing or properly created records.
2. Company names, categories, and locations must be resolved before the final database insertion.
3. The crawler must not insert descriptive text directly into foreign key fields.
4. Fields that cannot be reliably extracted must follow the nullable rules defined by the target database.
5. Database-managed fields must follow the existing application and database conventions.
6. Fields that do not exist in the extracted data must not be populated with fabricated values.

### 5.4.3. Related Entity Mapping

Some extracted information belongs to related entities rather than the main `job_posts` table.

The mapping is defined as follows:

| Source Information | Target Entity | Purpose |
|---|---|---|
| Company name | `companies` | Resolve company reference |
| Job category | `job_categories` | Resolve category reference |
| Job location | `locations` | Resolve location reference |
| Job requirements | `job_post_requirements` | Store individual requirements |
| Job benefits | `benefits` and `job_post_benefits` | Resolve and associate benefits |
| Application information | `job_post_apply_channels` | Represent available application channels |

The exact columns and relationship keys of these related tables must follow the company ERD and existing database definitions.

The crawler must not create duplicate company, category, location, or benefit records when an existing matching record can be reused.

### 5.4.4. Foreign Key Resolution

Before inserting a job posting, the system must resolve the required references.

The resolution process is:

1. Identify the extracted company name.
2. Search for the corresponding company record.
3. Resolve the job category.
4. Resolve the job location.
5. Obtain the required database identifiers.
6. Prepare the job posting record.
7. Insert the job posting and related records according to the ERD relationships.

If a required reference cannot be resolved, the system must not insert an invalid foreign key.

The record should be held for review or handled according to the company's data management rules.

## 5.5. CSV Column Specification

CSV is used as an intermediate staging format before data migration into PostgreSQL.

The CSV output must represent the target database structure and follow the company's ERD mapping.

CSV staging is temporary and serves as a bridge between crawler processing and database insertion.

### 5.5.1. CSV Structure

The primary job posting CSV should represent the logical fields of the `job_posts` entity.

The CSV must include the business information required for mapping to the company database.

| CSV Column | Data Type | Description |
|---|---|---|
| Company | String | Company name |
| Category | String | Job category |
| Location | String | Job location |
| Title | String | Job title |
| Slug | String | Job posting slug |
| Description | String | Job description |
| Employment Type | String | Employment arrangement |
| Contract Months | Integer | Contract duration |
| Quota | Integer | Available positions |
| Gender | String | Gender requirement |
| Min Age | Integer | Minimum applicant age |
| Max Age | Integer | Maximum applicant age |
| Min Education | String | Minimum education requirement |
| Min Height CM | Integer | Minimum height requirement |
| Fresh Graduate Welcome | Boolean | Fresh graduate eligibility |
| Shift Work | Boolean | Shift work requirement |
| Salary Type | String | Salary payment type |
| Salary Min | Numeric | Minimum salary |
| Salary Max | Numeric | Maximum salary |
| Salary Note | String | Additional salary information |
| Is Free of Charge | Boolean | Recruitment fee information |
| Status | String | Job posting status |
| Published At | Datetime | Publication timestamp |
| Expires At | Datetime | Expiration timestamp |

The column names above are logical CSV labels. The final export header must follow the agreed CSV contract and be mapped consistently to the database column names.

### 5.5.2. CSV Formatting Rules

The following rules apply to all CSV output:

1. The file must use UTF-8 encoding.
2. The delimiter must be consistent across all generated files.
3. The first row must contain column headers.
4. Date values must use a consistent ISO 8601-compatible format.
5. Numeric fields must not contain currency symbols in structured numeric columns.
6. Boolean fields must use consistent `true` and `false` values.
7. Missing values must use an agreed empty-value representation.
8. Text containing delimiters or quotation marks must be escaped correctly.
9. The CSV must follow the same column order for every execution.
10. The CSV must not introduce columns that are incompatible with the target database contract.

### 5.5.3. Related Data in CSV

Information associated with related database entities must preserve the relationships defined in the ERD.

Requirements, benefits, and application channels must not be merged into arbitrary text fields if the database expects separate related records.

Their CSV representation must follow the agreed migration format.

If multiple staging files are required, each file must have a clear mapping to its corresponding database entity or relationship.

### 5.5.4. CSV File Naming

Generated CSV files should use a consistent naming convention.

Example:

```text
data/
└── output/
    ├── job-posts-20261127.csv
    ├── job-requirements-20261127.csv
    ├── job-benefits-20261127.csv
    └── job-apply-channels-20261127.csv
```

The example illustrates a possible staging structure. The actual number of files depends on the migration format agreed with the company.

The system must avoid overwriting previous output unexpectedly.

## 5.6. Telegram Metadata Specification

Metadata describes the origin and characteristics of each collected Telegram message.

Metadata is required to maintain data traceability and support debugging, duplicate detection, and future data verification.

### 5.6.1. Required Metadata

| Field | Description |
|---|---|
| channel_id | Telegram channel identifier |
| channel_name | Telegram channel name |
| channel_username | Public channel username |
| message_id | Telegram message identifier |
| message_type | Type of Telegram message |
| message_date | Original publication date |
| edit_date | Last edit timestamp when available |
| source_url | Original Telegram message reference |
| media_type | Media type when available |
| media_file_id | Telegram media identifier when available |
| collected_at | Time the crawler collected the message |
| processed_at | Time the crawler processed the message |

Metadata must be retained independently from the extracted job fields.

This separation ensures that the system can identify where the information originated even when the extracted job information is incomplete.

### 5.6.2. Metadata Storage Rules

1. Metadata must be associated with the original Telegram message.
2. Source identifiers must remain unchanged.
3. Metadata must not replace the original message content.
4. Missing metadata values must be represented consistently.
5. Metadata must support message-level deduplication.
6. Metadata must support traceability between source messages and extracted job postings.

The system should retain only metadata required by the crawler and project requirements.

## 5.7. Raw Message Specification

Raw message data represents the original Telegram content before preprocessing and extraction.

The raw message serves as the reference source for all extracted job information.

### 5.7.1. Raw Message Structure

The following logical structure represents the raw message record.

```typescript
interface RawMessageRecord {
  channelId: string;
  messageId: number;

  rawText: string | null;
  rawCaption: string | null;

  messageType: string;

  messageDate: Date;
  editDate: Date | null;

  sourceUrl: string | null;

  collectedAt: Date;
}
```

This structure is intended for internal crawler processing and traceability.

It does not imply that a new PostgreSQL table must be created.

### 5.7.2. Raw Message Storage Rules

The following rules apply:

1. The original message text must be preserved before normalization.
2. The original caption must be retained when available.
3. The raw message must be associated with its Telegram source identifiers.
4. The system must not overwrite the original message content with normalized text.
5. Raw message content must remain available for extraction verification.
6. Media files are not required to be downloaded.
7. Media metadata may be retained when relevant.

### 5.7.3. Raw Message and Extracted Data Relationship

A single Telegram message may produce one extracted job posting.

However, a message may also contain multiple job positions.

The system must preserve the source message relationship when multiple job postings are extracted from one message.

Likewise, multiple Telegram messages may refer to the same job posting.

The source message identifiers must therefore remain available independently of the job posting identifier.

## 5.8. Data Integrity and Consistency

Data integrity ensures that the information remains consistent between extraction, CSV staging, and PostgreSQL migration.

### 5.8.1. Data Integrity Rules

| ID | Rule |
|---|---|
| DS-001 | Every extracted job posting must retain its source message reference. |
| DS-002 | Original message content must be preserved. |
| DS-003 | Extracted values must originate from available source information or explicitly defined transformations. |
| DS-004 | Missing information must not be replaced with fabricated values. |
| DS-005 | Foreign key references must resolve to valid database records. |
| DS-006 | CSV columns must follow the agreed database mapping. |
| DS-007 | Duplicate source messages must not create duplicate processing records. |
| DS-008 | Related records must follow the company's ERD relationships. |
| DS-009 | Date and numeric formats must remain consistent across processing and storage. |
| DS-010 | Data changes must not silently alter the original source information. |

### 5.8.2. Data Consistency Between CSV and PostgreSQL

The CSV staging output and PostgreSQL records must represent the same validated job information.

The system must ensure:

- Consistent field mapping.
- Consistent data types.
- Consistent null handling.
- Consistent foreign key resolution.
- Consistent source traceability.

Any transformation performed during database migration must follow documented mapping rules.

### 5.8.3. Data Update Handling

If a Telegram message is edited after its initial collection, the system should identify the change using the available Telegram edit metadata.

The updated content must be processed according to the message update rules.

The system must avoid creating a new job posting automatically when an existing source message is merely edited.

Whether an existing database record should be updated must follow the company's data management rules.

## 5.9. Data Specification Constraints

The following constraints apply to the implementation:

1. TypeScript interfaces must define the internal data contracts.
2. The company's ERD must remain the primary reference for PostgreSQL mapping.
3. Existing database table and column names must not be changed without approval.
4. CSV staging must represent the target database structure.
5. Raw Telegram messages must remain available as supporting source data.
6. Metadata must be stored separately from the extracted business information.
7. Media files do not need to be downloaded.
8. Missing information must be represented consistently.
9. The crawler must support data traceability from the extracted job posting back to its Telegram source.
10. The staging process must support migration into the company's existing PostgreSQL database without introducing unnecessary schema changes.

# 6. Error Handling

## 6.1. Purpose

This chapter defines the error handling mechanisms used by the `bluecollar-job-crawler` system.

The purpose of error handling is to ensure that the crawler can identify, record, and recover from failures that occur during data acquisition, message processing, extraction, validation, and data storage.

Since the crawler operates through scheduled execution, the system must handle temporary failures without requiring constant manual intervention.

The error handling mechanism must support:

1. Error identification and classification.
2. Controlled retry operations.
3. Execution logging.
4. Failed message tracking.
5. Recovery from interrupted processes.
6. Data consistency during failed operations.

The implementation must prioritize reliability and simplicity to support the MVP development timeline.

## 6.2. Error Classification

The system must classify errors based on the component where the failure occurs and whether the failure can be recovered automatically.

### 6.2.1. Error Categories

| Error Category | Description | Example |
|---|---|---|
| Connection Error | Failure when establishing an external connection | Telegram connection failure |
| Authentication Error | Invalid or expired authentication credentials | Telegram session expired |
| Retrieval Error | Failure when retrieving messages | Telegram API request failure |
| Rate Limit Error | Request frequency exceeds the allowed limit | Telegram FloodWait |
| Processing Error | Failure during message processing | Unexpected preprocessing exception |
| Extraction Error | Failure during job information extraction | Invalid extraction pattern |
| Validation Error | Extracted information does not meet validation requirements | Missing required job title |
| Duplicate Error | Existing message or job posting is detected | Duplicate source message |
| Storage Error | Failure during data persistence | CSV write failure |
| Database Error | Failure during PostgreSQL operations | Database connection timeout |
| Configuration Error | Missing or invalid application configuration | Missing API credentials |
| System Error | Unexpected application-level failure | Unhandled runtime exception |

### 6.2.2. Error Severity

Errors must be assigned a severity level to determine the appropriate handling strategy.

| Severity | Description | Handling |
|---|---|---|
| Critical | Prevents the entire crawler from operating | Stop execution and record the error |
| High | Prevents an important component from completing its task | Stop the affected operation and attempt recovery when possible |
| Medium | Affects individual messages or records | Record the failure and continue processing other messages |
| Low | Does not significantly affect the crawling process | Record the event for monitoring |

### 6.2.3. Recoverable and Non-Recoverable Errors

Errors are divided into two main groups.

**Recoverable Errors**

These errors may be resolved by retrying the failed operation.

Examples:

- Temporary network interruption.
- Telegram API timeout.
- PostgreSQL connection interruption.
- Temporary file system access failure.
- Telegram rate limiting.

**Non-Recoverable Errors**

These errors require configuration changes, data correction, or application updates.

Examples:

- Invalid Telegram credentials.
- Missing environment variables.
- Invalid database schema mapping.
- Unsupported data format.
- Programming errors that prevent the operation from completing.

The system must not repeatedly retry non-recoverable errors without an appropriate corrective action.

## 6.3. Retry Mechanism

The retry mechanism allows the crawler to repeat failed operations when the failure is considered temporary.

### 6.3.1. Retry Rules

The following rules apply:

1. Only recoverable errors are eligible for automatic retries.
2. Every retry operation must have a maximum retry limit.
3. Retry attempts must use a configurable delay.
4. The system must record each failed attempt.
5. The system must stop retrying after reaching the maximum retry limit.
6. Failed operations must be recorded for future recovery or inspection.

### 6.3.2. Retry Strategy

The system uses a simple exponential backoff strategy.

The waiting time increases after each failed attempt.

Example:

| Attempt | Waiting Time |
|---|---|
| First retry | 2 seconds |
| Second retry | 4 seconds |
| Third retry | 8 seconds |

The waiting time can be calculated using:

```typescript
const delay = baseDelay * Math.pow(2, retryAttempt);
```

The implementation must apply a maximum delay to prevent excessively long waiting periods.

Random jitter may be added to avoid multiple retry operations occurring simultaneously.

### 6.3.3. Maximum Retry Limit

The initial MVP configuration is:

| Configuration | Initial Value |
|---|---|
| Maximum retries | 3 attempts |
| Base delay | 2 seconds |
| Backoff strategy | Exponential |
| Maximum delay | 30 seconds |
| Retry eligibility | Recoverable errors only |

These values must be configurable through application settings.

Telegram rate limit errors must follow the waiting duration provided by Telegram whenever available. The system must not ignore the required waiting period simply because the configured retry limit has been reached.

### 6.3.4. Retry Scope

Retry operations should be applied to individual operations rather than restarting the entire crawler unnecessarily.

Examples:

- Retry a failed Telegram request.
- Retry a failed PostgreSQL connection.
- Retry a failed CSV write operation.
- Retry an interrupted storage operation when it is safe to repeat.

The system must not repeat successfully completed operations unless required by the recovery process.

## 6.4. Logging Mechanism

Logging is required to record crawler activities, processing results, and errors.

The logging mechanism must help developers identify the source of failures without exposing sensitive application information.

### 6.4.1. Log Levels

The system must support the following log levels:

| Log Level | Purpose |
|---|---|
| DEBUG | Detailed information for development and troubleshooting |
| INFO | Normal application activities |
| WARN | Unexpected conditions that do not stop execution |
| ERROR | Operation failures that affect part of the process |
| FATAL | Critical failures that prevent the crawler from continuing |

### 6.4.2. Required Log Information

Each log entry should contain:

| Field | Description |
|---|---|
| timestamp | Date and time of the log event |
| level | Log severity |
| execution_id | Identifier of the crawler execution |
| module | Component that generated the log |
| channel_id | Telegram channel identifier when applicable |
| message_id | Telegram message identifier when applicable |
| operation | Operation being executed |
| message | Log description |
| error_code | Error identifier when available |
| error_details | Additional technical information when available |

### 6.4.3. Logging Rules

1. Every crawler execution must have an execution identifier.
2. Important processing stages must generate logs.
3. Failed operations must generate error logs.
4. Retry attempts must be recorded.
5. Successful storage operations should be logged.
6. Logs must not contain Telegram API credentials or session strings.
7. Logs must not expose database passwords or other sensitive configuration values.
8. Logs must include sufficient context to identify the affected message or channel.

### 6.4.4. Execution Summary Logging

At the end of each crawler execution, the system must generate an execution summary.

The summary should include:

- Execution ID.
- Start time.
- End time.
- Total channels processed.
- Total messages retrieved.
- Total messages processed.
- Accepted count.
- Review count.
- Rejected count.
- Duplicate count.
- Failed count.
- Total retry attempts.
- Final execution status.

The summary provides an overview of the crawler's performance without requiring developers to inspect every individual log entry.

## 6.5. Failed Processing Management

Failed processing occurs when a message cannot complete one or more processing stages.

The system must distinguish between messages that fail because of technical errors and messages that produce invalid or incomplete business information.

### 6.5.1. Failed Processing Categories

| Category | Description |
|---|---|
| Retrieval Failed | Message could not be retrieved successfully |
| Preprocessing Failed | Message could not be normalized |
| Extraction Failed | Job information could not be extracted because of a processing error |
| Validation Failed | Extracted information does not satisfy validation requirements |
| Storage Failed | Processed information could not be saved |
| Migration Failed | Data could not be migrated into PostgreSQL |

A validation failure is not automatically a technical failure.

For example, a message without a company name may still be a valid candidate for review rather than a failed processing record.

### 6.5.2. Failed Message Tracking

The system must retain enough information to identify messages that fail during processing.

The following information should be recorded:

| Field | Description |
|---|---|
| execution_id | Crawler execution identifier |
| channel_id | Source channel identifier |
| message_id | Source message identifier |
| failed_stage | Processing stage where the failure occurred |
| error_message | Failure description |
| retry_count | Number of retry attempts |
| failed_at | Failure timestamp |
| recovery_status | Current recovery state |

These fields represent the logical failure record.

The MVP does not require a dedicated failed-message database table unless the existing database architecture or implementation requirements demand one.

Failed processing information may initially be managed through application logs and temporary execution records.

### 6.5.3. Processing Continuation

The crawler should continue processing other messages when an individual message fails.

Rules:

1. An individual message failure must not automatically stop the entire execution.
2. The failed message must be recorded.
3. The system must continue with other messages when safe.
4. Critical failures must stop the affected operation.
5. The final execution summary must include all failed messages.

If a failure affects the integrity of the entire processing batch, the system must stop the batch instead of continuing with potentially inconsistent data.

## 6.6. Recovery Mechanism

The recovery mechanism allows the crawler to continue processing after an interrupted or failed execution.

The mechanism must prevent unnecessary data loss and duplicate records.

### 6.6.1. Checkpoint Recovery

The crawler uses incremental crawling with a persistent synchronization marker.

The recovery process follows these rules:

1. Read the last successfully committed synchronization marker.
2. Retrieve messages after the stored position.
3. Process the retrieved messages.
4. Record successfully completed operations.
5. Update the synchronization marker only after the required processing and storage operations are completed.
6. If execution fails, retain the previous committed marker.
7. Resume from the last committed position during the next execution.

Temporary checkpoints used during the current execution may remain in application memory.

They must not replace the persistent synchronization marker.

### 6.6.2. Partial Execution Recovery

If the crawler stops during execution, the system must identify which operations were completed and which remain incomplete.

Examples:

| Failure Scenario | Recovery Action |
|---|---|
| Telegram connection interrupted | Reconnect and continue from the last committed position |
| Message processing interrupted | Reprocess incomplete messages with duplicate checks |
| CSV write failure | Retry the failed output operation |
| PostgreSQL insertion failure | Retry the transaction when safe |
| Application crash | Start a new execution using the last committed synchronization marker |
| Partial batch completion | Preserve completed records and resume incomplete processing |

### 6.6.3. Idempotent Processing

The system must implement idempotent operations wherever possible.

Idempotency ensures that repeating an operation does not create unintended duplicate data.

The following rules apply:

- Source message identifiers must be checked before creating new processing records.
- Database insertion must use appropriate uniqueness constraints or conflict handling.
- CSV output must not append duplicate records during recovery.
- Repeated migration operations must not create duplicate job postings.
- Related entity insertion must reuse existing matching records whenever appropriate.

### 6.6.4. Data Recovery Priority

The recovery process must prioritize data integrity.

The priority order is:

1. Preserve original Telegram source information.
2. Preserve successfully processed records.
3. Identify incomplete operations.
4. Resume incomplete operations.
5. Verify CSV and PostgreSQL consistency.
6. Update the synchronization marker after successful completion.

The system must not discard previously collected information simply because a later processing stage fails.

## 6.7. CSV and PostgreSQL Failure Handling

Since the crawler uses both CSV and PostgreSQL as output targets, the system must handle storage failures independently.

### 6.7.1. CSV Failure Handling

If CSV writing fails:

1. Record the storage error.
2. Identify the affected output file and processing batch.
3. Retry the write operation when the failure is recoverable.
4. Prevent duplicate rows during retry.
5. Preserve the processed data until the output operation succeeds.

The system must not report successful CSV output when the file has not been written successfully.

### 6.7.2. PostgreSQL Failure Handling

If PostgreSQL storage fails:

1. Record the database error.
2. Identify the affected records.
3. Roll back incomplete database transactions.
4. Retry the operation when the failure is recoverable.
5. Avoid duplicate insertion during recovery.
6. Preserve the extracted data for another migration attempt.

The system must not mark database migration as completed when the required transaction has failed.

### 6.7.3. Independent Storage Status

The system should track the result of each storage target independently.

Example:

| Output Target | Status |
|---|---|
| CSV | Success |
| PostgreSQL | Failed |

In this scenario, the system must preserve the successful CSV output and retry the PostgreSQL operation independently.

It must not recreate the entire crawling result unnecessarily.

## 6.8. Error Handling Workflow

The following workflow describes how the system handles an error.

```mermaid
flowchart TD
    A[Operation Started] --> B{Operation Successful?}
    B -->|Yes| C[Continue Processing]
    B -->|No| D[Identify Error]
    D --> E{Recoverable Error?}
    E -->|Yes| F[Check Retry Limit]
    F --> G{Retry Available?}
    G -->|Yes| H[Apply Backoff]
    H --> A
    G -->|No| I[Record Failed Operation]
    E -->|No| I
    I --> J{Critical Failure?}
    J -->|Yes| K[Stop Affected Execution]
    J -->|No| L[Continue Other Operations]
    K --> M[Generate Execution Summary]
    L --> M
    C --> N[Complete Processing]
    N --> M
```

This workflow represents the general error handling process.

Specific recovery behavior depends on the affected module and the type of error.

## 6.9. Error Handling Business Rules

The following rules must be implemented:

| ID | Business Rule |
|---|---|
| EH-001 | Every crawler execution must have a unique execution identifier. |
| EH-002 | All important failures must be recorded. |
| EH-003 | Recoverable errors may be retried automatically. |
| EH-004 | Non-recoverable errors must not be retried indefinitely. |
| EH-005 | Retry operations must have a maximum retry limit. |
| EH-006 | Telegram rate limit handling must follow the required waiting period. |
| EH-007 | Individual message failures should not stop the entire crawler when safe to continue. |
| EH-008 | Critical failures must stop the affected execution. |
| EH-009 | Failed messages must retain their source identifiers. |
| EH-010 | The synchronization marker must not advance past incomplete required operations. |
| EH-011 | Successfully completed storage operations must not be repeated unnecessarily. |
| EH-012 | CSV and PostgreSQL failures must be tracked independently. |
| EH-013 | Database transactions must be rolled back when required operations fail. |
| EH-014 | Recovery operations must prevent unintended duplicate records. |
| EH-015 | Logs must not expose authentication credentials or sensitive configuration values. |
| EH-016 | Every crawler execution must produce an execution summary. |

## 6.10. Implementation Constraints

The following constraints apply to the implementation:

1. Error handling must be implemented using TypeScript exception handling and structured error responses.
2. Retry logic must be reusable across modules.
3. Logging must use a consistent format.
4. The system must distinguish between technical errors and business validation results.
5. Recovery must rely on the last successfully committed synchronization marker.
6. Failed processing information must remain traceable.
7. CSV and PostgreSQL operations must support independent failure handling.
8. The MVP does not require a complex distributed recovery mechanism.
9. Error handling must remain compatible with the existing repository architecture.
10. Implementation must prioritize data integrity, recoverability, and maintainability.

# 7. Scheduling

## 7.1 Purpose

This chapter defines the scheduling mechanism for automated crawler execution.

The scheduling system is responsible for triggering crawler processes at configurable intervals, managing execution availability, and ensuring that each execution follows the incremental crawling mechanism.

The scheduling mechanism must support flexible execution intervals based on server capacity and operational requirements.

## 7.2 Cron Job

The crawler shall use a Cron Job mechanism to trigger automated crawling executions.

The Cron Job is responsible for:

- Triggering the crawler according to the configured schedule.
- Starting the crawling process.
- Checking whether another crawling process is currently running.
- Recording execution status.
- Handling execution failures without interrupting future scheduled runs.

The scheduling implementation may use an application-level scheduler or an external server scheduler, depending on the existing project structure and deployment environment.

The scheduling mechanism must not be tightly coupled to the Telegram collection logic. This separation allows the crawler to be executed manually or through an automated schedule.

### 7.2.1 Execution Lock

The system must prevent multiple crawling processes from running simultaneously.

Before starting a new execution, the scheduler must check whether an active crawling process already exists.

If another process is running:

- The new scheduled execution must be skipped or deferred.
- The active process must continue normally.
- The system must record that the scheduled execution was skipped because another execution was active.

The execution lock must be released after the crawling process finishes, including when an unexpected error occurs.

## 7.3 Crawling Interval

The crawling interval must be configurable.

The system must not assume that crawling runs every day. The execution frequency should depend on available server resources, Telegram API limitations, the number of monitored channels, and the expected volume of messages.

The following examples illustrate possible configurations:

| Interval | Cron Expression | Description |
|---|---|---|
| Every 6 hours | `0 */6 * * *` | Runs four times per day |
| Every 12 hours | `0 */12 * * *` | Runs twice per day |
| Every 24 hours | `0 2 * * *` | Runs once per day at 02:00 |

These examples are not fixed requirements. The final interval must be determined during deployment based on server capacity and operational needs.

The scheduling configuration should support:

- Configurable Cron expression.
- Configurable execution timezone.
- Enable or disable scheduling.
- Manual execution when required.

The system should use a consistent timezone configuration to prevent unexpected execution times.

## 7.4 Incremental Execution

Each scheduled execution must use the incremental crawling mechanism defined in Chapter 4.

The crawler must retrieve only messages newer than the last successfully synchronized message for each monitored Telegram channel.

The incremental execution process follows these steps:

1. The scheduler triggers a new crawling execution.
2. The crawler loads the last successful synchronization marker for each channel.
3. The crawler retrieves newer messages from the corresponding channel.
4. Retrieved messages enter the processing and extraction pipeline.
5. Successfully processed data is written to the configured output destinations.
6. The system updates the synchronization marker after the corresponding processing and storage operations succeed.

Each Telegram channel must maintain its own synchronization marker. This prevents progress in one channel from affecting another channel.

### 7.4.1 Synchronization Marker

The synchronization marker represents the latest message position that the system has successfully processed and committed.

The marker must be stored persistently so that the crawler can resume incremental execution after a restart.

The synchronization marker is different from a temporary runtime checkpoint:

- **Synchronization marker:** Persistent information used to determine the starting point of the next crawling execution.
- **Runtime checkpoint:** Temporary execution state used to track progress during an active crawling process.

The system must not advance the synchronization marker beyond messages that have not completed the required processing and storage operations.

If an execution fails, the next execution must resume from the last successfully committed synchronization marker.

## 7.5 Execution Management

Each crawling execution should have a unique execution identifier.

The system should record the following information:

| Field | Description |
|---|---|
| Execution ID | Unique identifier for each execution |
| Start Time | Time when the execution starts |
| End Time | Time when the execution finishes |
| Execution Status | Running, completed, partially completed, failed, or skipped |
| Channels Processed | Number of Telegram channels processed |
| Messages Retrieved | Total messages retrieved |
| Messages Processed | Total messages processed |
| Messages Failed | Total messages that failed processing |
| Execution Error | Error information when an execution fails |

Execution information must be available through application logs or the project's existing monitoring mechanism.

## 7.6 Scheduling Business Rules

| ID | Business Rule |
|---|---|
| SCH-001 | The crawler must support automated execution through a Cron Job mechanism. |
| SCH-002 | The crawling interval must be configurable. |
| SCH-003 | The system must not require daily execution. |
| SCH-004 | The scheduler must prevent overlapping crawling executions. |
| SCH-005 | Each execution must have a unique execution identifier. |
| SCH-006 | Each Telegram channel must maintain an independent synchronization marker. |
| SCH-007 | The crawler must retrieve only messages newer than the last successful synchronization marker. |
| SCH-008 | The synchronization marker must only advance after the required processing and storage operations succeed. |
| SCH-009 | Failed executions must not cause the system to lose previously committed crawling progress. |
| SCH-010 | The crawler must support manual execution independently of the automated schedule. |
| SCH-011 | The scheduler must record execution status and relevant execution statistics. |
| SCH-012 | A skipped execution must not interfere with an active crawling process. |

## 7.7 Implementation Constraints

The scheduling implementation must follow these constraints:

- Use the existing TypeScript project structure.
- Reuse existing Telegram collection and incremental crawling logic.
- Keep scheduling logic separate from message processing logic.
- Store synchronization markers persistently.
- Avoid unnecessary database operations during scheduling.
- Prevent overlapping executions.
- Keep scheduling configuration external to the core crawling logic.
- Prioritize a simple and reliable implementation for the initial MVP.

The scheduling mechanism should remain lightweight and must not introduce unnecessary infrastructure requirements.

# 8. Testing Specification

## 8.1 Purpose

This chapter defines the testing strategy and acceptance criteria for the Telegram job crawler system.

Testing aims to verify that the system performs Telegram message collection, message processing, rule-based extraction, data validation, deduplication, and data storage correctly.

The testing process must focus on the reliability of the core crawling workflow and the consistency of the generated data.

The initial implementation prioritizes essential test coverage for the Minimum Viable Product (MVP).

## 8.2 Unit Testing

Unit testing verifies individual functions and modules independently.

The following components must be covered by unit tests:

| Component | Test Scope |
|---|---|
| Text Preprocessing | Text normalization, whitespace handling, and empty text detection |
| Rule-Based Extraction | Job title, company, location, salary, contact, and other supported fields |
| Data Validation | Required fields, field formats, and invalid values |
| Deduplication | Duplicate message and duplicate job detection |
| Message Classification | Accepted, review, and rejected classification |
| Checkpoint Management | Synchronization marker updates and recovery conditions |
| CSV Formatter | Column mapping, value formatting, and CSV escaping |

Unit tests should use predefined input and expected output values.

External services such as Telegram and PostgreSQL should be mocked when testing individual modules.

## 8.3 Integration Testing

Integration testing verifies that multiple components work together correctly.

The following integration scenarios must be tested:

### 8.3.1 Telegram Collection

- Verify that the crawler can connect to Telegram using valid credentials.
- Verify that the crawler can access configured public channels.
- Verify that the crawler retrieves supported message types.
- Verify that retrieval failures are handled without crashing the entire execution.

### 8.3.2 Message Processing

- Verify that retrieved messages enter the processing pipeline.
- Verify that text preprocessing produces normalized content.
- Verify that rule-based extraction produces structured job data.
- Verify that incomplete job information receives the appropriate review status.
- Verify that irrelevant messages are rejected.

### 8.3.3 Data Storage

- Verify that valid extracted data can be exported to CSV.
- Verify that valid extracted data can be stored in PostgreSQL.
- Verify that stored data follows the expected database schema and ERD mapping.
- Verify that duplicate records are handled according to the deduplication rules.
- Verify that storage failures are logged and handled appropriately.

### 8.3.4 Incremental Crawling

- Verify that the crawler retrieves messages newer than the last successful synchronization marker.
- Verify that previously processed messages are not unnecessarily processed again.
- Verify that failed executions do not advance the synchronization marker incorrectly.
- Verify that the next execution can resume from the last successfully committed position.

### 8.3.5 Scheduling

- Verify that the Cron Job triggers the crawler according to the configured schedule.
- Verify that overlapping executions are prevented.
- Verify that manual execution works independently of the automated schedule.
- Verify that skipped executions are recorded correctly.

## 8.4 Error and Recovery Testing

The system must be tested under common failure conditions.

| Scenario | Expected Result |
|---|---|
| Telegram connection failure | The system retries according to the configured retry policy and records the error. |
| Invalid Telegram credentials | The system reports an authentication error and stops the affected collection process. |
| Telegram rate limit | The system respects the required waiting period before retrying. |
| Invalid message content | The affected message is handled without stopping unrelated messages. |
| Extraction failure | The system records the failure and continues processing other messages when safe. |
| CSV storage failure | The system records the storage error and preserves recoverable processing data. |
| PostgreSQL connection failure | The system records the database error and follows the recovery strategy. |
| Application restart | The crawler resumes using the last successfully committed synchronization marker. |
| Duplicate execution trigger | The scheduler prevents overlapping crawling processes. |

Testing must verify that a failure in one message does not unnecessarily interrupt the processing of other messages.

## 8.5 Acceptance Criteria

The MVP is considered acceptable when the following criteria are satisfied:

| ID | Acceptance Criteria |
|---|---|
| TC-001 | The crawler can connect to Telegram using valid credentials. |
| TC-002 | The crawler can retrieve messages from configured public channels. |
| TC-003 | The crawler supports the agreed message types and handles unsupported content safely. |
| TC-004 | The system can preprocess message text before extraction. |
| TC-005 | The system can extract supported job information using rule-based logic. |
| TC-006 | The system can classify messages into accepted, review, and rejected results. |
| TC-007 | The system can validate extracted job data before storage. |
| TC-008 | The system can detect duplicate messages and duplicate job records according to defined rules. |
| TC-009 | The system can export processed data to CSV using the agreed column structure. |
| TC-010 | The system can store processed data in PostgreSQL according to the company ERD. |
| TC-011 | The system can retrieve new messages incrementally using persistent synchronization markers. |
| TC-012 | The system can recover from interrupted executions without incorrectly advancing synchronization progress. |
| TC-013 | The system can execute through a configurable Cron Job. |
| TC-014 | The scheduler prevents overlapping crawling executions. |
| TC-015 | The system records execution logs and relevant error information. |
| TC-016 | The system can continue processing unaffected messages when an individual message fails. |

Acceptance testing should use representative Telegram messages, including complete job postings, incomplete job postings, irrelevant messages, duplicate messages, and messages containing supported media types.

## 8.6 Test Environment and Test Data

Testing should use a separate test environment whenever possible.

The test environment should provide:

- Valid Telegram API credentials with access to selected public test channels.
- Representative Telegram message samples.
- A test PostgreSQL database that follows the expected schema.
- A temporary CSV output directory.
- Test configuration that does not overwrite production data.

Test data should cover different message conditions:

| Test Data | Purpose |
|---|---|
| Complete job posting | Verify successful extraction and validation |
| Incomplete job posting | Verify review classification |
| Irrelevant message | Verify rejection classification |
| Duplicate message | Verify message-level deduplication |
| Similar job posting | Verify job-level deduplication |
| Message containing an image | Verify metadata handling and configured OCR behavior |
| Message containing a document | Verify metadata handling and configured document processing behavior |
| Empty or unsupported message | Verify safe handling of unsupported content |

Real Telegram credentials and production database credentials must not be included in test fixtures or committed to the repository.

## 8.7 Testing Constraints

The testing implementation must follow these constraints:

- Prioritize unit tests for critical processing and extraction logic.
- Use mocked dependencies for isolated unit tests.
- Use integration tests for the main Telegram-to-storage workflow.
- Use test data that represents realistic job posting formats.
- Verify database mapping against the company ERD.
- Avoid using production data for destructive testing.
- Focus on critical business logic rather than maximizing test coverage.
- Ensure that tests can run locally within the existing TypeScript project structure.

The initial MVP does not require a complete automated testing infrastructure. However, critical functions and the main end-to-end workflow must be verified before deployment.

# 9. Implementation Priority

## 9.1 Purpose

This chapter defines the implementation priorities for the Telegram job crawler system.

The implementation strategy focuses on reusing existing functionality, refactoring logic that requires improvement, developing missing components, and testing the resulting implementation.

The primary objective is to deliver a functional Minimum Viable Product (MVP) within the project deadline.

The existing Python implementation from the `telegram-job-crawler` project serves as a reference for business logic and processing workflows. The primary implementation target remains TypeScript, following the existing structure of the `bluecollar-job-crawler` repository.

The implementation must avoid unnecessary duplication of work and prioritize components that directly support the main crawling workflow.

## 9.2 Reuse

Existing logic and components should be reused when they already satisfy the agreed system requirements.

The Python implementation should be reviewed to identify reusable business logic and processing rules.

Potential components for reuse include:

- Telegram message retrieval logic.
- Incremental message retrieval strategy.
- Text preprocessing and normalization.
- Rule-based job information extraction.
- Job classification rules.
- Data validation rules.
- Duplicate detection strategies.
- CSV data formatting rules.

Reuse does not necessarily mean copying the original Python implementation directly.

The relevant logic must be translated into TypeScript and adapted to the existing project architecture.

### Reuse Criteria

A component can be considered for reuse when:

- Its behavior matches the agreed requirements.
- Its logic is understandable and maintainable.
- It does not introduce unnecessary dependencies.
- Its output can be integrated with the TypeScript data structure.
- It does not conflict with the company database schema.

## 9.3 Refactor

Existing components must be refactored when their current implementation does not fully satisfy the system requirements or the expected TypeScript architecture.

Refactoring priorities include:

- Separating Telegram collection from message processing.
- Separating extraction logic from validation logic.
- Improving error handling and retry mechanisms.
- Standardizing internal data structures.
- Improving duplicate detection.
- Implementing reliable incremental crawling.
- Improving CSV generation and database integration.
- Organizing configuration and environment variables.
- Improving logging and execution tracking.

Refactoring should preserve existing functionality whenever possible.

The implementation should avoid unnecessary architectural changes that do not directly improve the MVP.

## 9.4 Develop

New components must be developed when the required functionality does not exist or cannot be adequately reused from the existing implementation.

The following components are considered development priorities:

| Component | Description | Priority |
|---|---|---|
| TypeScript Telegram Collector | Collect messages from configured public Telegram channels | Critical |
| Incremental Crawling | Retrieve new messages using persistent synchronization markers | Critical |
| Message Processing Pipeline | Coordinate preprocessing, extraction, validation, and classification | Critical |
| Rule-Based Extraction | Extract structured job information from Telegram messages | Critical |
| Data Validation | Validate extracted information before storage | Critical |
| Deduplication | Prevent duplicate messages and job records | High |
| CSV Exporter | Generate CSV output using the agreed data structure | Critical |
| PostgreSQL Integration | Store structured job data based on the company ERD | Critical |
| Error Handling | Implement retry, logging, and failure recovery | High |
| Cron Job Scheduler | Execute crawling automatically at configurable intervals | High |
| OCR Processing | Extract text from supported image content when included in the MVP scope | Medium |
| Execution Monitoring | Track execution status and processing statistics | Medium |

Priority definitions:

- **Critical:** Required for the main MVP workflow.
- **High:** Important for operational reliability.
- **Medium:** Useful functionality that may be deferred if time or resources are limited.

The priority levels must guide implementation decisions when the available development time is limited.

## 9.5 Testing

Testing must be performed throughout implementation rather than being postponed until all components are completed.

The testing process should cover:

- Unit testing for extraction, validation, preprocessing, and deduplication.
- Integration testing for Telegram collection and message processing.
- CSV export verification.
- PostgreSQL storage verification.
- Incremental crawling and synchronization marker verification.
- Error handling and recovery verification.
- Cron Job execution verification.

Critical components must pass their relevant tests before they are considered complete.

Testing should prioritize correctness of extracted data, storage consistency, and recovery from interrupted executions.

## 9.6 Implementation Sequence

The implementation should follow this sequence to minimize integration risks:

| Phase | Activity | Expected Output |
|---|---|---|
| Phase 1 | Repository review and Python logic assessment | List of reusable, refactorable, and missing components |
| Phase 2 | TypeScript project structure and configuration | Organized modules and validated configuration |
| Phase 3 | Telegram collection and incremental crawling | Messages retrieved from configured public channels |
| Phase 4 | Preprocessing and rule-based extraction | Structured job information |
| Phase 5 | Validation and deduplication | Validated and classified job records |
| Phase 6 | CSV and PostgreSQL integration | Data stored in both destinations |
| Phase 7 | Scheduling and error handling | Automated execution and basic recovery |
| Phase 8 | Testing and final verification | Verified MVP workflow |

The sequence may be adjusted according to existing repository capabilities and integration dependencies.

## 9.7 MVP Completion Criteria

The MVP is considered complete when:

1. The TypeScript application can connect to Telegram using valid credentials.
2. The crawler can retrieve messages from configured public channels.
3. The system can process supported Telegram message types.
4. The system can extract job information using rule-based logic.
5. The system can classify messages into accepted, review, and rejected results.
6. The system can validate extracted data and detect duplicates.
7. The system can export the required data to CSV.
8. The system can store structured data in PostgreSQL according to the company ERD.
9. The system can perform incremental crawling using persistent synchronization markers.
10. The system can handle common errors without losing previously committed progress.
11. The system can execute manually and through a configurable Cron Job.
12. The main workflow passes the required unit and integration tests.

Features that are not essential to the main workflow may be deferred when they threaten the delivery deadline.

## 9.8 Implementation Constraints

The implementation must follow these constraints:

- TypeScript is the primary implementation language.
- The existing `bluecollar-job-crawler` repository structure is the architectural reference.
- The existing Python project is a reference for reusable business logic.
- The company ERD is the reference for PostgreSQL data mapping.
- Existing working functionality should be reused whenever practical.
- Refactoring should focus on correctness, maintainability, and integration.
- New development should prioritize missing MVP functionality.
- Implementation must avoid unnecessary dependencies and infrastructure.
- All critical functionality must be verified before project delivery.

The implementation priority must remain aligned with the project deadline of 2 December 2026.

## 9.9 Final Implementation Principle

The project should prioritize a working and verifiable MVP over an unnecessarily complex implementation.

The development process should follow this principle:

**Reuse what works, refactor what needs improvement, develop what is missing, and test what matters.**
