"""
Service OCR berbasis PaddleOCR.

KONTRAK
  GET  /health -> {"status": "ok", "model_loaded": true, "lang": "id"}
  POST /ocr    -> multipart: image (file), lang (opsional, diabaikan)
                  {"lines": [{"text", "confidence" (0-100), "bbox": {x, y, width, height}}]}
  Error        -> {"error": "<kode>"} dengan status HTTP yang sesuai.

KEPUTUSAN DESAIN
  - Model dimuat sekali saat startup. Bahasa ditentukan PADDLE_LANG (default "id").
  - PaddleOCR tidak thread-safe, jadi prediksi diserialkan dengan lock.
  - Bind ke 127.0.0.1 secara default. Jangan buka ke jaringan tanpa autentikasi.
  - Ukuran upload dan tipe file dibatasi.
"""

import logging
import os
import threading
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
ALLOWED_TYPES = {"image/jpeg", "image/png", "image/webp"}

state: dict = {"ocr": None}
predict_lock = threading.Lock()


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


app = FastAPI(title="ocr-service", lifespan=lifespan)


def _error(status: int, code: str) -> JSONResponse:
    return JSONResponse(status_code=status, content={"error": code})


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
    return {"status": "ok", "model_loaded": state["ocr"] is not None, "lang": PADDLE_LANG, "profile": MODEL_PROFILE}


@app.post("/ocr")
def run_ocr(image: UploadFile = File(...), lang: str = Form(default="")):
    if state["ocr"] is None:
        return _error(503, "model_not_loaded")
    if image.content_type not in ALLOWED_TYPES:
        return _error(415, "unsupported_media_type")

    data = image.file.read(MAX_UPLOAD_BYTES + 1)
    if not data:
        return _error(400, "empty_file")
    if len(data) > MAX_UPLOAD_BYTES:
        return _error(413, "file_too_large")

    # imdecode menghasilkan BGR, format yang diharapkan PaddleOCR.
    img = cv2.imdecode(np.frombuffer(data, dtype=np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        return _error(400, "invalid_image")

    log.debug("Permintaan lang=%r diabaikan, model memakai %s", lang, PADDLE_LANG)

    try:
        with predict_lock:
            results = state["ocr"].predict(img)
        return {"lines": _to_lines(results)}
    except Exception:
        log.exception("Prediksi gagal")
        return _error(500, "ocr_failed")