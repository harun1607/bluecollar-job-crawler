"""
Service OCR berbasis PaddleOCR.

KONTRAK (docs/rencana-perbaikan-migrasi-ocr.md, Bagian 4)
  GET  /health -> {"status": "ok", "model_loaded": true, "lang": "id", "profile": "light"}
  POST /ocr    -> multipart: image (file), lang ("ind", "eng", atau "ind+eng")
                  {"lines": [{"text", "confidence" (0-100), "bbox": {x, y, width, height}}]}
  Error        -> {"error": "<kode>", "message": "<penjelasan>"}
                  invalid_image 400, unsupported_language 400,
                  processing_timeout 504, internal_error 500.
                  Tambahan: unsupported_media_type 415, file_too_large 413,
                  model_not_loaded 503.

KEPUTUSAN DESAIN
  - Model dimuat sekali saat startup. PADDLE_MODEL_PROFILE: "light" (default)
    atau "default" (PP-OCRv6 medium untuk lang PADDLE_LANG).
  - enable_mkldnn dimatikan secara default. Jalur oneDNN bawaan gagal pada
    PaddlePaddle 3.4.0 di CPU ini (NotImplementedError ConvertPirAttribute2RuntimeAttribute).
  - PaddleOCR tidak thread-safe. Semua prediksi berjalan di satu thread pekerja,
    jadi permintaan diproses satu per satu.
  - Batas waktu prediksi memutus penantian request (504). Thread pekerja tidak
    bisa dihentikan paksa, jadi permintaan berikutnya antre sampai prediksi itu selesai.
  - Bind ke 127.0.0.1 secara default. Jangan buka ke jaringan tanpa autentikasi.
"""

import concurrent.futures as cf
import logging
import os
from contextlib import asynccontextmanager

import cv2
import numpy as np
from fastapi import FastAPI, File, Form, UploadFile
from fastapi.responses import JSONResponse

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("ocr-service")

PADDLE_LANG = os.environ.get("PADDLE_LANG", "id")
ENABLE_MKLDNN = os.environ.get("PADDLE_ENABLE_MKLDNN", "0") == "1"
MODEL_PROFILE = os.environ.get("PADDLE_MODEL_PROFILE", "light")
MAX_UPLOAD_BYTES = int(os.environ.get("OCR_MAX_UPLOAD_BYTES", str(10 * 1024 * 1024)))
PROCESSING_TIMEOUT_S = float(os.environ.get("OCR_PROCESSING_TIMEOUT_SECONDS", "100"))
ALLOWED_TYPES = {"image/jpeg", "image/png", "image/webp"}
SUPPORTED_LANGS = {"ind", "eng", "ind+eng", "id", "en"}

state: dict = {"ocr": None}
executor = cf.ThreadPoolExecutor(max_workers=1, thread_name_prefix="paddle")


@asynccontextmanager
async def lifespan(_: FastAPI):
    from paddleocr import PaddleOCR

    log.info("Memuat model PaddleOCR (profil=%s). Run pertama mengunduh model.", MODEL_PROFILE)
    common = dict(
        enable_mkldnn=ENABLE_MKLDNN,
        use_doc_orientation_classify=False,
        use_doc_unwarping=False,
        use_textline_orientation=False,
    )
    if MODEL_PROFILE == "light":
        state["ocr"] = PaddleOCR(
            text_detection_model_name="PP-OCRv5_mobile_det",
            text_recognition_model_name="latin_PP-OCRv5_mobile_rec",
            **common,
        )
    else:
        state["ocr"] = PaddleOCR(lang=PADDLE_LANG, **common)
    log.info("Model siap.")
    yield
    state["ocr"] = None
    executor.shutdown(wait=False, cancel_futures=True)


app = FastAPI(title="ocr-service", lifespan=lifespan)


def _error(status: int, code: str, message: str) -> JSONResponse:
    return JSONResponse(status_code=status, content={"error": code, "message": message})


def _reading_order(lines: list[dict]) -> list[dict]:
    """Urut atas ke bawah. Baris yang sejajar diurut kiri ke kanan."""
    lines.sort(key=lambda l: l["bbox"]["y"])
    rows: list[list[dict]] = []
    current: list[dict] = []
    for line in lines:
        b = line["bbox"]
        if current and b["y"] > current[0]["bbox"]["y"] + current[0]["bbox"]["height"] * 0.5:
            rows.append(current)
            current = []
        current.append(line)
    if current:
        rows.append(current)
    return [l for row in rows for l in sorted(row, key=lambda l: l["bbox"]["x"])]


def _to_lines(results) -> list[dict]:
    lines: list[dict] = []
    for res in results:
        for text, score, poly in zip(res["rec_texts"], res["rec_scores"], res["rec_polys"]):
            text = str(text).strip()
            if not text:
                continue
            pts = np.asarray(poly)
            x0, y0 = int(pts[:, 0].min()), int(pts[:, 1].min())
            x1, y1 = int(pts[:, 0].max()), int(pts[:, 1].max())
            lines.append({
                "text": text,
                # PaddleOCR memberi 0 sampai 1. Kontrak kita 0 sampai 100.
                "confidence": round(float(score) * 100, 2),
                "bbox": {"x": x0, "y": y0, "width": x1 - x0, "height": y1 - y0},
            })
    return _reading_order(lines)


@app.get("/health")
def health():
    return {
        "status": "ok",
        "model_loaded": state["ocr"] is not None,
        "lang": PADDLE_LANG,
        "profile": MODEL_PROFILE,
    }


@app.post("/ocr")
def run_ocr(image: UploadFile = File(...), lang: str = Form(default="")):
    if state["ocr"] is None:
        return _error(503, "model_not_loaded", "Model belum dimuat.")

    if lang.strip().lower() not in SUPPORTED_LANGS:
        return _error(
            400,
            "unsupported_language",
            "Field lang wajib diisi dengan salah satu dari: ind, eng, ind+eng.",
        )

    if image.content_type not in ALLOWED_TYPES:
        return _error(415, "unsupported_media_type", "Hanya jpg, png, atau webp.")

    data = image.file.read(MAX_UPLOAD_BYTES + 1)
    if not data:
        return _error(400, "invalid_image", "File kosong.")
    if len(data) > MAX_UPLOAD_BYTES:
        return _error(413, "file_too_large", f"Maksimum {MAX_UPLOAD_BYTES} byte.")

    # imdecode menghasilkan BGR, format yang diharapkan PaddleOCR.
    img = cv2.imdecode(np.frombuffer(data, dtype=np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        return _error(400, "invalid_image", "File tidak dapat dibaca sebagai gambar.")

    try:
        future = executor.submit(state["ocr"].predict, img)
        results = future.result(timeout=PROCESSING_TIMEOUT_S)
        return {"lines": _to_lines(results)}
    except cf.TimeoutError:
        log.error("Prediksi melewati batas %.0f detik.", PROCESSING_TIMEOUT_S)
        return _error(504, "processing_timeout", "Pemrosesan melewati batas waktu.")
    except Exception:
        log.exception("Prediksi gagal")
        return _error(500, "internal_error", "Terjadi kesalahan saat memproses gambar.")