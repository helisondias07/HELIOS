"""Generate a deterministic test utterance with the already-cached Kokoro model."""

import os
os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["TRANSFORMERS_OFFLINE"] = "1"
os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"

import wave
from pathlib import Path

import numpy as np
from kokoro import KPipeline


TEXT = "A reunião começa às nove horas. A equipe revisa o orçamento na sexta-feira."
OUTPUT = Path(__file__).resolve().parents[1] / "test" / "fixtures" / "asr" / "pt-br-kokoro-pf-dora.wav"

pipeline = KPipeline(lang_code="p", repo_id="hexgrad/Kokoro-82M", device="cpu")
chunks = [audio for _, _, audio in pipeline(TEXT, voice="pf_dora", split_pattern=r"\n+")]
if not chunks:
    raise SystemExit("Kokoro returned no audio")
audio = np.concatenate([np.asarray(chunk, dtype=np.float32) for chunk in chunks])
pcm = np.clip(audio, -1, 1)
pcm = (pcm * 32767).astype("<i2")
OUTPUT.parent.mkdir(parents=True, exist_ok=True)
with wave.open(str(OUTPUT), "wb") as wav:
    wav.setnchannels(1)
    wav.setsampwidth(2)
    wav.setframerate(24000)
    wav.writeframes(pcm.tobytes())
print(f"Wrote {OUTPUT} ({len(audio) / 24000:.3f}s)")
