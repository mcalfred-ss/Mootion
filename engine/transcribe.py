"""Speech to text with a time for every word.   python transcribe.py audio.wav words.json "names and hints" """
import json
import os
import sys
import types
import wave

import numpy as np

sys.modules["av"] = types.ModuleType("av")      # only needed to open video files; we pass plain samples
from faster_whisper import WhisperModel  # noqa: E402

wav, out, hint = sys.argv[1], sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else ""
model = os.environ.get("SPEECH_MODEL", "small.en")
with wave.open(wav) as w:
    audio = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768
words = []
if len(audio) and np.abs(audio).max() > 0.005:
    segments, _ = WhisperModel(model, device="cpu", compute_type="int8").transcribe(
        audio, word_timestamps=True, vad_filter=True, initial_prompt=hint or None,
        language="en" if model.endswith(".en") else None)
    for s in segments:
        if s.no_speech_prob > 0.8:
            continue
        words += [{"w": w.word.strip(), "s": round(float(w.start), 2), "e": round(float(w.end), 2)} for w in s.words if w.word.strip()]
with open(out, "w", encoding="utf-8") as f:
    json.dump(words, f)
