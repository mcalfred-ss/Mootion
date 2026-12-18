"""Builds the sound layer (music bed + soft effects) for an edit. All sounds are made here, so nothing needs a licence.
The final mix pushes this layer down whenever someone speaks.

    python sfx.py spec.json out.wav
    spec: {"length": 33.2, "music": "none|soft_beat|calm", "track": "path to the customer's own music" or null,
           "music_level": 0-1, "sfx_level": 0-1, "cues": [[time, name, gain, pitch], ...]}
"""
import json
import subprocess
import sys
import wave

import numpy as np

SR = 44100
rng = np.random.default_rng(11)

def t_axis(sec):
    return np.arange(int(sec * SR)) / SR


def env(n, attack=0.005, decay=0.2):
    t = np.arange(n) / SR
    return np.clip(t / max(attack, 1e-6), 0, 1) * np.exp(-t / decay)


def sweep_lowpass(x, k0, k1):
    """One-pole low-pass whose brightness glides from k0 to k1 (smaller = darker)."""
    ks = np.linspace(k0, k1, len(x)); y = np.empty_like(x); acc = 0.0
    for i in range(len(x)):
        acc += ks[i] * (x[i] - acc); y[i] = acc
    return y


def tone(freqs, sec, attack=0.004, decay=0.15):
    """A sine whose pitch moves through `freqs` (list), with a soft envelope."""
    t = t_axis(sec); f = np.interp(t, np.linspace(0, sec, len(freqs)), freqs)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * env(len(t), attack, decay)


# ---- the palette -------------------------------------------------------------------------
def swish():          # soft air movement: dark, short, rounded (the only whoosh, used once)
    n = int(0.38 * SR); x = sweep_lowpass(rng.standard_normal(n), 0.015, 0.06)
    return x * np.sin(np.linspace(0, np.pi, n)) ** 3 * 1.4


def pop(pitch=1.0):   # bubbly pop for things appearing
    return tone([900 * pitch, 260 * pitch], 0.09, 0.002, 0.035) * 0.55


def click():          # tiny UI click
    return tone([3200, 2600], 0.012, 0.0005, 0.003) * 0.35


def blip(freq=1200, level=0.25):
    return tone([freq, freq], 0.07, 0.003, 0.025) * level


def keytap():         # soft keyboard tap, slightly random each time
    n = int(0.02 * SR); x = rng.standard_normal(n)
    x = x - sweep_lowpass(x, 0.35, 0.35)
    return x * env(n, 0.0005, 0.004) * (0.12 + rng.random() * 0.06)


def riser():          # builds up into the Divert reveal
    sec = 1.0; t = t_axis(sec); n = len(t)
    noise = sweep_lowpass(rng.standard_normal(n), 0.01, 0.2) * 0.5
    pitch = np.sin(2 * np.pi * np.cumsum(np.linspace(180, 720, n)) / SR) * 0.12
    return (noise + pitch) * (t / sec) ** 2.2


def impact():         # warm low hit with a sparkle on top (reveal)
    body = tone([110, 45], 0.7, 0.002, 0.22) * 0.9
    sparkle = shimmer()[: len(body)] * 0.5
    return body + np.pad(sparkle, (0, max(0, len(body) - len(sparkle))))[: len(body)]


def shimmer():        # soft bell sparkle
    t = t_axis(1.4)
    parts = [(1318.5, 1), (1975.5, .55), (2637.0, .3), (3951.1, .15)]
    return sum(a * np.sin(2 * np.pi * f * t) * env(len(t), 0.004, 0.5 / (1 + i * .6))
               for i, (f, a) in enumerate(parts)) * 0.13


def glitch():         # short digital stutter, gentle
    n = int(0.22 * SR); x = np.sign(rng.standard_normal(n // 160)).repeat(160)[:n]
    x = np.concatenate([x, np.zeros(n - len(x))])
    gate = (np.arange(n) // int(0.025 * SR)) % 2
    return sweep_lowpass(x * gate, 0.25, 0.25) * env(n, 0.001, 0.09) * 0.16


def tape():           # tape strip sliding in: filtered swipe with a little flutter
    n = int(0.3 * SR); x = sweep_lowpass(rng.standard_normal(n), 0.05, 0.02)
    flutter = 1 + 0.3 * np.sin(2 * np.pi * 28 * np.arange(n) / SR)
    return x * flutter * np.sin(np.linspace(0, np.pi, n)) ** 2 * 0.9


def drop():           # low "stamp" drop with a paper slap
    body = tone([160, 38], 0.55, 0.002, 0.18) * 0.9
    slap_n = int(0.06 * SR); slap = sweep_lowpass(rng.standard_normal(slap_n), 0.3, 0.05) * env(slap_n, 0.0005, 0.02) * 0.6
    body[:slap_n] += slap
    return body


def chime():          # gentle ending: a sparkle, then a softer second note
    first = shimmer(); t = t_axis(1.2)
    second = sum(np.sin(2 * np.pi * f * t) * env(len(t), 0.004, 0.45) * w for f, w in ((1760, .1), (2637, .05)))
    gap = int(0.18 * SR); out = np.zeros(max(len(first), gap + len(second)))
    out[:len(first)] += first; out[gap:gap + len(second)] += second
    return out


# ---- music beds ------------------------------------------------------------------------------
def soft_beat(length):
    """Dark, quiet beat at 100 bpm: kick on each beat, hats on off-beats, a low drone underneath."""
    n = int(length * SR); out = np.zeros(n); beat = 0.6
    t = t_axis(0.45); kick = np.sin(2 * np.pi * np.cumsum(110 * np.exp(-t * 18) + 42) / SR) * env(len(t), 0.002, 0.16)
    h = rng.standard_normal(int(0.05 * SR)); hat = (h - sweep_lowpass(h, 0.3, 0.3)) * env(len(h), 0.001, 0.012) * 0.25
    b = 0.0
    while b < length:
        i = int(b * SR); out[i:i + len(kick)] += kick[:max(0, n - i)] * 0.55
        j = int((b + beat / 2) * SR)
        if j < n: out[j:j + len(hat)] += hat[:n - j]
        b += beat
    t = np.arange(n) / SR
    drone = np.sin(2 * np.pi * 55 * t) + 0.5 * np.sin(2 * np.pi * 82.4 * t) + 0.3 * np.sin(2 * np.pi * 110 * t)
    return (out + drone * 0.06 * (0.7 + 0.3 * np.sin(2 * np.pi * t / (beat * 4)))) * 0.45


def calm(length):
    """Warm slow chords, four seconds each, overlapping."""
    n = int(length * SR); out = np.zeros(n); step = 4.0
    chords = [(130.8, 196.0, 261.6, 329.6), (110.0, 164.8, 261.6, 329.6), (87.3, 174.6, 261.6, 349.2), (98.0, 196.0, 246.9, 293.7)]
    t = t_axis(step + 2.0); shape = np.clip(t / 1.5, 0, 1) * np.clip((step + 2.0 - t) / 2.0, 0, 1)
    for c in range(int(length / step) + 1):
        i = int(c * step * SR)
        if i >= n: break
        s = sum((np.sin(2 * np.pi * f * t) + 0.35 * np.sin(2 * np.pi * f * 2.003 * t)) / (1 + k * .4) for k, f in enumerate(chords[c % 4]))
        out[i:i + len(s)] += (s * shape)[:n - i] * 0.09
    return out


def track(path, length):
    raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-stream_loop", "-1", "-i", path, "-t", str(length), "-vn", "-ac", "1", "-ar", str(SR),
                          "-f", "s16le", "-"], capture_output=True, check=True).stdout
    m = np.frombuffer(raw, dtype="<i2").astype(np.float64) / 32768; n = int(length * SR)
    return np.pad(m, (0, max(0, n - len(m))))[:n] * 0.8


SOUNDS = {
    "pop": pop, "click": lambda p: click(), "blip": lambda p: blip(1175 * p, 0.16), "shimmer": lambda p: shimmer(), "chime": lambda p: chime(),
    "impact": lambda p: impact(), "drop": lambda p: drop(), "tape": lambda p: tape(), "swish": lambda p: swish(), "glitch": lambda p: glitch(),
    "riser": lambda p: riser(), "land": lambda p: tone([330 * p, 90 * p], 0.35, 0.002, 0.12) * 0.55, "low": lambda p: tone([420, 260], 0.18, 0.003, 0.08) * 0.35,
}


def main(spec_path, out_path):
    spec = json.load(open(spec_path, encoding="utf-8")); length = float(spec["length"]); n = int(length * SR)
    if spec.get("track"): bed = track(spec["track"], length)
    elif spec["music"] == "soft_beat": bed = soft_beat(length)
    elif spec["music"] == "calm": bed = calm(length)
    else: bed = np.zeros(n)
    t = np.arange(n) / SR
    bed = bed[:n] * np.clip(t / 0.4, 0, 1) * np.clip((length - t) / 1.2, 0, 1) * spec["music_level"]
    fx = np.zeros(n)
    for at, name, gain, pitch in spec["cues"]:
        i = int(max(0, at) * SR)
        if i >= n: continue
        s = SOUNDS[name](pitch) * gain; fx[i:i + len(s)] += s[:n - i]
    mix = np.tanh(bed + fx * spec["sfx_level"]) * 0.29      # quiet on purpose: this plays under a voice
    pcm = (np.stack([mix, np.roll(mix, 30) * 0.97], axis=1) * 32767).astype("<i2")
    with wave.open(out_path, "wb") as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())


if __name__ == "__main__":
    main(*sys.argv[1:3])
