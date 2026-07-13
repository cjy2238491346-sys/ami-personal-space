"""Generate the original ambient loops used by the site.

The output is synthesized from oscillators and deterministic noise. It contains
no sampled or third-party audio, so the project can ship the files without an
external music license or attribution dependency.
"""

from __future__ import annotations

import math
import shutil
import subprocess
import tempfile
from pathlib import Path

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, lfilter, sosfilt


ROOT = Path(__file__).resolve().parents[1]
OUTPUT_DIR = ROOT / "public" / "assets" / "audio"
SAMPLE_RATE = 44_100


def midi(note: float) -> float:
    return 440.0 * 2 ** ((note - 69.0) / 12.0)


def periodic_noise(duration: float, rng: np.random.Generator, color: float = 0.0) -> np.ndarray:
    count = round(duration * SAMPLE_RATE)
    frequencies = np.fft.rfftfreq(count, 1 / SAMPLE_RATE)
    phases = rng.uniform(0, math.tau, frequencies.size)
    amplitudes = np.ones_like(frequencies)
    amplitudes[1:] = 1 / np.maximum(frequencies[1:], 1) ** (color / 2)
    spectrum = amplitudes * np.exp(1j * phases)
    spectrum[0] = 0
    noise = np.fft.irfft(spectrum, count)
    return noise / max(1e-8, np.std(noise))


def add_tone(
    target: np.ndarray,
    start: float,
    duration: float,
    frequency: float,
    level: float,
    *,
    harmonics: tuple[tuple[float, float], ...] = ((1.0, 1.0),),
    attack: float = 0.01,
    release: float = 0.4,
    tremolo: float = 0.0,
) -> None:
    first = max(0, round(start * SAMPLE_RATE))
    last = min(target.size, first + round(duration * SAMPLE_RATE))
    if last <= first:
        return
    time = np.arange(last - first) / SAMPLE_RATE
    envelope = np.ones_like(time)
    attack_samples = min(time.size, max(1, round(attack * SAMPLE_RATE)))
    release_samples = min(time.size, max(1, round(release * SAMPLE_RATE)))
    envelope[:attack_samples] *= np.linspace(0, 1, attack_samples)
    envelope[-release_samples:] *= np.linspace(1, 0, release_samples)
    if tremolo:
        envelope *= 0.86 + 0.14 * np.sin(math.tau * tremolo * time)
    wave = np.zeros_like(time)
    for ratio, weight in harmonics:
        wave += weight * np.sin(math.tau * frequency * ratio * time)
    target[first:last] += wave * envelope * level


def add_epiano(target: np.ndarray, start: float, notes: list[int], duration: float, level: float) -> None:
    for index, note in enumerate(notes):
        add_tone(
            target,
            start + index * 0.006,
            duration,
            midi(note),
            level,
            harmonics=((1.0, 1.0), (2.0, 0.24), (3.0, 0.09), (4.02, 0.04)),
            attack=0.018,
            release=min(1.1, duration * 0.44),
            tremolo=4.7,
        )


def add_bass(target: np.ndarray, start: float, note: int, duration: float, level: float) -> None:
    add_tone(
        target,
        start,
        duration,
        midi(note),
        level,
        harmonics=((1.0, 1.0), (2.0, 0.24), (3.0, 0.08)),
        attack=0.008,
        release=min(0.38, duration * 0.5),
    )


def add_noise_hit(
    target: np.ndarray,
    rng: np.random.Generator,
    start: float,
    duration: float,
    level: float,
    highpass: float,
) -> None:
    first = max(0, round(start * SAMPLE_RATE))
    count = min(round(duration * SAMPLE_RATE), target.size - first)
    if count <= 0:
        return
    noise = rng.standard_normal(count)
    sos = butter(2, highpass, btype="highpass", fs=SAMPLE_RATE, output="sos")
    noise = sosfilt(sos, noise)
    envelope = np.exp(-np.linspace(0, 7, count))
    target[first:first + count] += noise * envelope * level


def normalize(audio: np.ndarray, peak: float = 0.82) -> np.ndarray:
    audio = np.tanh(audio * 1.08)
    maximum = float(np.max(np.abs(audio)))
    return audio if maximum < 1e-8 else audio * (peak / maximum)


def vintage_machine_rumble() -> np.ndarray:
    duration = 48.0
    rng = np.random.default_rng(223849)
    count = round(duration * SAMPLE_RATE)
    time = np.arange(count) / SAMPLE_RATE
    bearing_noise = periodic_noise(duration, rng, 1.5)
    lowpass = butter(3, 320, btype="lowpass", fs=SAMPLE_RATE, output="sos")
    bearing_noise = sosfilt(lowpass, bearing_noise)
    bearing_noise /= max(1e-8, np.std(bearing_noise))

    motor_cycle = 0.76 + 0.24 * np.sin(math.tau * 1.75 * time)
    slow_load = 0.88 + 0.12 * np.sin(math.tau * 0.125 * time)
    audio = bearing_noise * 0.024 * motor_cycle
    audio += np.sin(math.tau * 29 * time) * 0.072 * slow_load
    audio += np.sin(math.tau * 43 * time + np.sin(math.tau * 0.25 * time) * 0.18) * 0.048
    audio += np.sin(math.tau * 58 * time) * 0.026 * motor_cycle
    audio += np.sin(math.tau * 86 * time) * 0.012

    for start in np.arange(0.25, duration, 0.8):
        first = round(start * SAMPLE_RATE)
        length = min(round(0.16 * SAMPLE_RATE), count - first)
        if length <= 0:
            continue
        local = np.arange(length) / SAMPLE_RATE
        knock = np.sin(math.tau * (74 - 24 * local) * local)
        envelope = np.exp(-local * 31)
        audio[first:first + length] += knock * envelope * 0.022

    return normalize(audio, 0.66)


def future_roomtone() -> np.ndarray:
    duration = 48.0
    rng = np.random.default_rng(223850)
    count = round(duration * SAMPLE_RATE)
    time = np.arange(count) / SAMPLE_RATE
    blue_noise = periodic_noise(duration, rng, -0.4)
    soft_noise = periodic_noise(duration, rng, 1.6)
    audio = blue_noise * 0.025 + soft_noise * 0.034

    for frequency, level, drift in ((43.0, 0.055, 0.09), (64.0, 0.027, 0.13), (86.0, 0.015, 0.19)):
        phase = math.tau * frequency * time + np.sin(math.tau * drift * time) * 0.46
        audio += np.sin(phase) * level

    pulse = (0.5 + 0.5 * np.sin(math.tau * 0.25 * time)) ** 7
    audio += np.sin(math.tau * 512 * time + np.sin(math.tau * 0.5 * time)) * pulse * 0.005
    for start in np.arange(2.0, duration, 6.0):
        first = round(start * SAMPLE_RATE)
        length = min(round(0.42 * SAMPLE_RATE), count - first)
        local = np.arange(length) / SAMPLE_RATE
        chirp = np.sin(math.tau * (820 * local + 560 * local**2))
        audio[first:first + length] += chirp * np.sin(np.pi * local / max(local[-1], 1e-6)) * 0.012

    return normalize(audio, 0.68)


JAZZ_SPECS = [
    (
        "jazz-blue-hour",
        74,
        901,
        [
            [50, 53, 57, 60, 64], [55, 59, 62, 65, 69], [48, 52, 55, 59, 62],
            [45, 49, 55, 58, 62], [50, 53, 57, 60, 64], [52, 55, 59, 62, 66],
            [53, 57, 60, 64, 67], [57, 61, 64, 67, 70], [50, 53, 57, 60, 64],
            [55, 59, 62, 65, 69], [48, 52, 55, 59, 62], [45, 49, 55, 58, 62],
        ],
    ),
    (
        "jazz-rain-window",
        68,
        902,
        [
            [51, 55, 58, 62, 65], [50, 54, 58, 61, 65], [48, 51, 55, 58, 62],
            [53, 57, 60, 63, 67], [46, 50, 53, 57, 60], [48, 51, 55, 58, 62],
            [43, 46, 50, 53, 57], [50, 54, 57, 60, 63], [51, 55, 58, 62, 65],
            [50, 54, 58, 61, 65], [48, 51, 55, 58, 62], [53, 57, 60, 63, 67],
        ],
    ),
    (
        "jazz-last-train",
        78,
        903,
        [
            [46, 50, 53, 57, 60], [43, 46, 50, 53, 57], [48, 51, 55, 58, 62],
            [53, 57, 60, 63, 67], [46, 50, 53, 57, 60], [51, 55, 58, 62, 65],
            [48, 51, 55, 58, 62], [53, 57, 60, 63, 67], [50, 53, 57, 60, 64],
            [43, 46, 50, 53, 57], [48, 51, 55, 58, 62], [53, 57, 60, 63, 67],
        ],
    ),
]


def jazz_track(bpm: int, seed: int, chords: list[list[int]]) -> np.ndarray:
    rng = np.random.default_rng(seed)
    beat = 60 / bpm
    bar = beat * 4
    duration = bar * len(chords)
    count = round(duration * SAMPLE_RATE)
    audio = np.zeros(count, dtype=np.float64)
    brush_bed = periodic_noise(duration, rng, 0.45)
    brush_envelope = np.zeros(count)

    for bar_index, chord in enumerate(chords):
        bar_start = bar_index * bar
        add_epiano(audio, bar_start, chord, bar * 0.96, 0.026)
        add_epiano(audio, bar_start + beat * 2, chord[1:], beat * 1.78, 0.012)

        bass_steps = [chord[0] - 12, chord[2] - 12, chord[1] - 12, chord[3] - 12]
        for beat_index, note in enumerate(bass_steps):
            add_bass(audio, bar_start + beat_index * beat, note, beat * 0.88, 0.078)

        melody_pool = [note + 12 for note in chord[1:]]
        for beat_index in range(4):
            if rng.random() < 0.34:
                continue
            note = int(rng.choice(melody_pool))
            start = bar_start + beat_index * beat + rng.uniform(-0.025, 0.035)
            add_tone(
                audio,
                start,
                beat * rng.choice([0.42, 0.72, 1.15]),
                midi(note),
                0.014,
                harmonics=((1.0, 1.0), (2.0, 0.16), (3.0, 0.04)),
                attack=0.025,
                release=0.26,
                tremolo=5.2,
            )

        for beat_index in range(4):
            hit_start = bar_start + beat_index * beat
            first = round(hit_start * SAMPLE_RATE)
            length = min(round(beat * 0.72 * SAMPLE_RATE), count - first)
            if length > 0:
                brush_envelope[first:first + length] += np.exp(-np.linspace(0, 3.6, length)) * (0.018 if beat_index in (0, 2) else 0.013)
            if beat_index in (1, 3):
                add_noise_hit(audio, rng, hit_start, 0.085, 0.009, 5_400)

    audio += brush_bed * brush_envelope
    room = periodic_noise(duration, rng, 1.1)
    audio += room * 0.0065
    return normalize(audio, 0.8)


def encode_mp3(audio: np.ndarray, name: str, title: str) -> Path:
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise RuntimeError("ffmpeg is required to encode the generated audio")

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    destination = OUTPUT_DIR / f"{name}.mp3"
    with tempfile.TemporaryDirectory(prefix="ami-audio-") as temp_dir:
        wav_path = Path(temp_dir) / f"{name}.wav"
        wavfile.write(wav_path, SAMPLE_RATE, np.int16(np.clip(audio, -1, 1) * 32767))
        subprocess.run(
            [
                ffmpeg,
                "-y",
                "-loglevel",
                "error",
                "-i",
                str(wav_path),
                "-codec:a",
                "libmp3lame",
                "-b:a",
                "64k",
                "-ar",
                str(SAMPLE_RATE),
                "-ac",
                "1",
                "-metadata",
                f"title={title}",
                "-metadata",
                "artist=Ami Personal Space / procedural original",
                "-metadata",
                "copyright=Original procedural audio; cleared for this project",
                str(destination),
            ],
            check=True,
        )
    return destination


def main() -> None:
    jobs = [
        (vintage_machine_rumble(), "vintage-machine-rumble", "Vintage Machine Rumble"),
        (future_roomtone(), "future-roomtone", "Future Roomtone"),
    ]
    for name, bpm, seed, chords in JAZZ_SPECS:
        title = name.removeprefix("jazz-").replace("-", " ").title()
        jobs.append((jazz_track(bpm, seed, chords), name, title))

    for audio, name, title in jobs:
        path = encode_mp3(audio, name, title)
        print(f"generated {path.relative_to(ROOT)} ({path.stat().st_size / 1024:.1f} KiB)")


if __name__ == "__main__":
    main()
