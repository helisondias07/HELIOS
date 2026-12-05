"""Reproduce the local faster-whisper-small baseline without network access."""

import json
import os
import platform
import sys
import time
import wave
from pathlib import Path

import numpy as np
import psutil
from faster_whisper import WhisperModel


def main():
    if len(sys.argv) != 2:
        raise SystemExit("Usage: python scripts/benchmark-local-asr.py <wav-file>")
    os.environ["HF_HUB_OFFLINE"] = "1"
    os.environ["TRANSFORMERS_OFFLINE"] = "1"
    audio_path = Path(sys.argv[1])
    with wave.open(str(audio_path), "rb") as wav:
        frames = wav.readframes(wav.getnframes())
        duration = wav.getnframes() / wav.getframerate()
        sample_rate = wav.getframerate()
        channels = wav.getnchannels()
        sample_width = wav.getsampwidth()
    if channels != 1 or sample_width != 2:
        raise SystemExit("Fixture must be mono PCM16 WAV")
    audio = np.frombuffer(frames, dtype="<i2").astype(np.float32) / 32768.0

    process = psutil.Process()
    start = time.perf_counter()
    model = WhisperModel(
        "Systran/faster-whisper-small",
        device="cpu",
        compute_type="int8",
        local_files_only=True,
    )
    load_seconds = time.perf_counter() - start
    start = time.perf_counter()
    segments, info = model.transcribe(audio, language="pt", vad_filter=False)
    text = " ".join(segment.text.strip() for segment in segments).strip()
    inference_seconds = time.perf_counter() - start
    peak_wset = getattr(process.memory_info(), "peak_wset", None)
    print(json.dumps({
        "fixture": str(audio_path),
        "duration_seconds": round(duration, 3),
        "sample_rate_hz": sample_rate,
        "channels": channels,
        "python": platform.python_version(),
        "faster_whisper": "1.2.1",
        "model": "Systran/faster-whisper-small",
        "model_loading": "local_files_only",
        "device": "cpu",
        "compute_type": "int8",
        "load_seconds": round(load_seconds, 3),
        "inference_seconds": round(inference_seconds, 3),
        "rtf": round(inference_seconds / duration, 3),
        "peak_working_set_bytes": peak_wset,
        "language_detected": info.language,
        "text": text,
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
