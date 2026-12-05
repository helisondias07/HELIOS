"""Offline-only stdin adapter for faster-whisper-small."""

import base64
import json
import sys

import numpy as np
from faster_whisper import WhisperModel


def main():
    request = json.load(sys.stdin)
    audio = np.frombuffer(base64.b64decode(request["audio"], validate=True), dtype="<f4")
    if audio.size == 0:
        print(json.dumps({"text": "", "language": "", "skipped": True}))
        return

    model = WhisperModel(
        "Systran/faster-whisper-small",
        device="cpu",
        compute_type="int8",
        local_files_only=True,
    )
    language = request.get("language")
    segments, info = model.transcribe(audio, language=language if language in ("pt", "en") else None)
    text = " ".join(segment.text.strip() for segment in segments).strip()
    print(json.dumps({"text": text, "language": info.language}, ensure_ascii=False))


if __name__ == "__main__":
    main()
