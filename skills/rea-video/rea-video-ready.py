"""Verified local REA Video runtime preflight; called only by the owner-approved desktop installer."""
from __future__ import annotations
import hashlib
import importlib.metadata
import json
import os
from pathlib import Path
import sys

COMMIT = "3669923645e3953632e7406a57fb883e0ba8a6e0"
PIN = f"https://github.com/JuneYaooo/rea-video/archive/{COMMIT}.zip"

def main() -> None:
    import cv2
    import numpy as np
    import onnxruntime as ort
    import sherpa_onnx
    from rapidocr_onnxruntime import RapidOCR
    from rea_video import stems, speech
    dist = importlib.metadata.distribution("rea-video")
    direct = json.loads(dist.read_text("direct_url.json") or "{}")
    if direct.get("url") != PIN:
        raise RuntimeError("REA Video runtime does not match the reviewed upstream revision")
    root = Path(os.environ["REA_VIDEO_MODELS"]).resolve(strict=False)
    root.mkdir(parents=True, exist_ok=True)
    # Upstream explicitly validates the download SHA-256 and extracts only named ASR files.
    stem = stems.ensure_model()
    asr_model, tokens, vad = speech.ensure_models()
    print("Loading local inference engines", flush=True)
    sess = ort.InferenceSession(str(stem), providers=["CPUExecutionProvider"])
    if not sess.get_inputs():
        raise RuntimeError("Stem model invalid")
    recognizer = sherpa_onnx.OfflineRecognizer.from_sense_voice(model=str(asr_model), tokens=str(tokens), num_threads=2, use_itn=True, language="")
    if recognizer.create_stream() is None:
        raise RuntimeError("ASR model invalid")
    cfg = sherpa_onnx.VadModelConfig()
    cfg.silero_vad.model = str(vad)
    cfg.sample_rate = 16000
    detector = sherpa_onnx.VoiceActivityDetector(cfg, buffer_size_in_seconds=30)
    detector.accept_waveform(np.zeros(512, dtype=np.float32))
    # Verify OCR on a generated test pattern. No user media is created or uploaded.
    frame = np.full((100, 420, 3), 255, dtype=np.uint8)
    cv2.putText(frame, "LIMIX 123", (12, 68), cv2.FONT_HERSHEY_SIMPLEX, 1.6, (0,0,0), 3)
    rows, _ = RapidOCR()(frame)
    if not rows or not any("123" in str(row) for row in rows):
        raise RuntimeError("OCR smoke test failed")
    def record(f: Path) -> dict:
        path = f.resolve(strict=True)
        if not path.is_relative_to(root):
            raise RuntimeError("Model path outside cache")
        with path.open("rb") as stream:
            digest = hashlib.file_digest(stream, "sha256").hexdigest()
        return {"path": path.relative_to(root).as_posix(), "size": path.stat().st_size, "sha256": digest}
    ready = {
        "schema": 1, "commit": COMMIT, "version": dist.version,
        "models": [record(f) for f in (stem, asr_model, tokens, vad)],
        "verified": ["ocr", "asr", "vad", "stems"],
        "languages": ["zh", "en", "ja", "ko", "yue"],
    }
    marker = root.parent / "ready.json"
    temp = marker.with_suffix(".tmp")
    temp.write_text(json.dumps(ready, indent=2) + "\n", encoding="utf-8")
    temp.replace(marker)
    print("REA Video local runtime verified", flush=True)

if __name__ == "__main__":
    main()
