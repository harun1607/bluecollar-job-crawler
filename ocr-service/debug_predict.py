"""Uji PaddleOCR langsung, tanpa FastAPI dan Node. Mengikuti jalur yang sama dengan main.py.

Pakai:
  python debug_predict.py "<gambar>"          -> model default untuk lang=id (PP-OCRv6 medium)
  python debug_predict.py "<gambar>" light    -> model mobile yang lebih ringan
"""
import sys
import time
import traceback

import cv2
from paddleocr import PaddleOCR

if len(sys.argv) < 2:
    print('Pakai: python debug_predict.py "<gambar>" [light]')
    sys.exit(1)

img = cv2.imread(sys.argv[1])
if img is None:
    print("Gambar tidak bisa dibaca:", sys.argv[1])
    sys.exit(1)

light = len(sys.argv) > 2 and sys.argv[2] == "light"

common = dict(
    enable_mkldnn=False,
    use_doc_orientation_classify=False,
    use_doc_unwarping=False,
    use_textline_orientation=False,
)

if light:
    ocr = PaddleOCR(
        text_detection_model_name="PP-OCRv5_mobile_det",
        text_recognition_model_name="latin_PP-OCRv5_mobile_rec",
        **common,
    )
else:
    ocr = PaddleOCR(lang="id", **common)

print("PROFIL:", "light" if light else "default")
print("TINGGI, LEBAR GAMBAR:", img.shape[:2])

try:
    t0 = time.time()
    for res in ocr.predict(img):
        print("WAKTU PREDIKSI: %.1f detik" % (time.time() - t0))
        print("JUMLAH BARIS:", len(res["rec_texts"]))
        for text, score in list(zip(res["rec_texts"], res["rec_scores"]))[:15]:
            print(f"{float(score) * 100:5.1f}  {text}")
except Exception:
    traceback.print_exc()
    sys.exit(1)