"""
Deterministic offline synthesizer for VS AI's original 20-second round BGM.
Provenance: Original instrumental composed & synthesized offline for this app
using Python 3 standard library DSP + ffmpeg (libmp3lame). Zero external tracks.

Composition:
  - Tempo: 100 BPM (0.600s/beat, 2.400s/bar)
  - Structure: 8 bars (19.2s) + 0.8s resolved Cmaj9 tail = 20.000s total
  - Harmony: Cmaj9 -> Em7 -> Am7 -> Fmaj7 -> Dm9 -> G13 -> Em7/A7 -> Dm7/G7 -> Cmaj9
  - Phrases: Opening (Bars 1-2), Answer (Bars 3-4), Secondary lift (Bars 5-6), Resolution (Bars 7-8+tail)
"""

import math
import os
import random
import struct
import subprocess
import tempfile
import wave

SR = 44100
BPM = 100.0
BEAT_SEC = 60.0 / BPM  # 0.600s
BAR_SEC = BEAT_SEC * 4.0  # 2.400s
DURATION_SEC = 20.0
NUM_SAMPLES = int(SR * DURATION_SEC)


def midi_to_hz(midi: float) -> float:
    return 440.0 * (2.0 ** ((midi - 69.0) / 12.0))


def add_stereo_epiano_note(
    buf_l: list[float],
    buf_r: list[float],
    start_sec: float,
    dur_sec: float,
    midi: float,
    vel: float,
    pan: float = 0.0,
    is_lead: bool = False,
) -> None:
    freq = midi_to_hz(midi)
    w = 2.0 * math.pi * freq
    ring_sec = dur_sec + (0.85 if is_lead else 1.05)
    start_i = max(0, int(start_sec * SR))
    end_i = min(NUM_SAMPLES, int((start_sec + ring_sec) * SR))
    if end_i <= start_i:
        return

    gain_l = math.cos((pan + 1.0) * math.pi * 0.25)
    gain_r = math.sin((pan + 1.0) * math.pi * 0.25)
    attack_s = 0.008 if is_lead else 0.014
    tine_amp = 0.14 if is_lead else 0.055
    body_decay = 2.1 if is_lead else 1.55
    amp = vel * (0.24 if is_lead else 0.088)

    for i in range(start_i, end_i):
        t = (i - start_i) / SR
        if t < attack_s:
            env = (t / attack_s) ** 0.7
        elif t < dur_sec:
            env = math.exp(-(t - attack_s) * body_decay)
        else:
            rel_t = t - dur_sec
            base = math.exp(-max(0.0, dur_sec - attack_s) * body_decay)
            env = base * math.exp(-rel_t * (5.2 if is_lead else 4.2))

        if env < 1e-4:
            continue

        # Warm electric piano: rounded fundamental + warm 2nd/3rd + soft Rhodes tine bell
        fundamental = math.sin(w * t)
        warm2 = 0.24 * math.sin(2.0 * w * t) * math.exp(-t * 3.2)
        warm3 = 0.075 * math.sin(3.0 * w * t) * math.exp(-t * 5.8)
        tine = tine_amp * math.sin(4.0 * w * t + 0.35) * math.exp(-t * 24.0)

        # Gentle stereo autopan / warmth shimmer
        lfo = 1.0 + (0.06 if not is_lead else 0.025) * math.sin(2.0 * math.pi * 3.4 * t)
        lfo_r = 1.0 - (0.06 if not is_lead else 0.025) * math.sin(2.0 * math.pi * 3.4 * t)

        sample = amp * env * (fundamental + warm2 + warm3 + tine)
        buf_l[i] += sample * gain_l * lfo
        buf_r[i] += sample * gain_r * lfo_r


def add_bass_note(
    buf_l: list[float],
    buf_r: list[float],
    start_sec: float,
    dur_sec: float,
    midi: float,
    vel: float,
) -> None:
    freq = midi_to_hz(midi)
    start_i = max(0, int(start_sec * SR))
    end_i = min(NUM_SAMPLES, int((start_sec + dur_sec + 0.22) * SR))
    if end_i <= start_i:
        return

    amp = vel * 0.21
    attack_s = 0.011
    phase = 0.0

    for i in range(start_i, end_i):
        t = (i - start_i) / SR
        if t < attack_s:
            env = t / attack_s
        elif t < dur_sec:
            env = math.exp(-(t - attack_s) * 3.0)
        else:
            base = math.exp(-max(0.0, dur_sec - attack_s) * 3.0)
            env = base * math.exp(-(t - dur_sec) * 14.0)

        if env < 1e-4:
            continue

        # Subtle finger-pluck pitch bloom
        inst_freq = freq * (1.0 + 0.04 * math.exp(-t * 45.0))
        phase += 2.0 * math.pi * inst_freq / SR
        tone = math.sin(phase) + 0.25 * math.sin(2.0 * phase) * math.exp(-t * 6.5)
        s = amp * env * tone
        buf_l[i] += s * 0.707
        buf_r[i] += s * 0.707


def add_soft_kick(buf_l: list[float], buf_r: list[float], start_sec: float, vel: float) -> None:
    start_i = max(0, int(start_sec * SR))
    end_i = min(NUM_SAMPLES, int((start_sec + 0.14) * SR))
    phase = 0.0
    amp = vel * 0.135
    for i in range(start_i, end_i):
        t = (i - start_i) / SR
        freq = 44.0 + 52.0 * math.exp(-t * 36.0)
        phase += 2.0 * math.pi * freq / SR
        env = min(1.0, t / 0.005) * math.exp(-t * 24.0)
        s = amp * env * math.sin(phase)
        buf_l[i] += s * 0.707
        buf_r[i] += s * 0.707


def add_brush_snare(
    buf_l: list[float],
    buf_r: list[float],
    start_sec: float,
    vel: float,
    rng: random.Random,
) -> None:
    start_i = max(0, int(start_sec * SR))
    end_i = min(NUM_SAMPLES, int((start_sec + 0.12) * SR))
    amp = vel * 0.045
    lp1 = 0.0
    lp2 = 0.0
    hp_prev = 0.0
    x_prev = 0.0
    for i in range(start_i, end_i):
        t = (i - start_i) / SR
        w = rng.uniform(-1.0, 1.0)
        # Soft bandpass (~500-1800 Hz)
        hp = 0.92 * (hp_prev + w - x_prev)
        hp_prev = hp
        x_prev = w
        lp1 = 0.78 * lp1 + 0.22 * hp
        lp2 = 0.78 * lp2 + 0.22 * lp1
        env = min(1.0, t / 0.014) * math.exp(-t * 26.0)
        s = amp * env * lp2
        buf_l[i] += s * 0.74
        buf_r[i] += s * 0.67


def add_soft_hat(
    buf_l: list[float],
    buf_r: list[float],
    start_sec: float,
    vel: float,
    rng: random.Random,
) -> None:
    start_i = max(0, int(start_sec * SR))
    end_i = min(NUM_SAMPLES, int((start_sec + 0.065) * SR))
    amp = vel * 0.022
    lp = 0.0
    hp = 0.0
    x_prev = 0.0
    for i in range(start_i, end_i):
        t = (i - start_i) / SR
        w = rng.uniform(-1.0, 1.0)
        hp = 0.80 * (hp + w - x_prev)
        x_prev = w
        lp = 0.52 * lp + 0.48 * hp
        env = min(1.0, t / 0.008) * math.exp(-t * 46.0)
        s = amp * env * lp
        buf_l[i] += s * 0.62
        buf_r[i] += s * 0.78


def apply_warm_room(buf_l: list[float], buf_r: list[float]) -> tuple[list[float], list[float]]:
    """Gentle stereo early reflections + damped tail for cozy game-cafe studio space."""
    taps = [
        (int(0.023 * SR), 0.16, -0.45),
        (int(0.037 * SR), 0.14, 0.45),
        (int(0.059 * SR), 0.11, -0.30),
        (int(0.089 * SR), 0.09, 0.35),
        (int(0.127 * SR), 0.065, -0.25),
        (int(0.173 * SR), 0.045, 0.25),
    ]
    wet_l = [0.0] * NUM_SAMPLES
    wet_r = [0.0] * NUM_SAMPLES
    for delay, gain, pan in taps:
        gl = gain * (0.65 - 0.25 * pan)
        gr = gain * (0.65 + 0.25 * pan)
        for i in range(delay, NUM_SAMPLES):
            src_l = buf_l[i - delay]
            src_r = buf_r[i - delay]
            wet_l[i] += src_l * gl + src_r * (gl * 0.35)
            wet_r[i] += src_r * gr + src_l * (gr * 0.35)

    # Smooth 1-pole lowpass damping on reverb tail (~3.2kHz)
    lp_l = 0.0
    lp_r = 0.0
    out_l = [0.0] * NUM_SAMPLES
    out_r = [0.0] * NUM_SAMPLES
    for i in range(NUM_SAMPLES):
        lp_l = 0.62 * lp_l + 0.38 * wet_l[i]
        lp_r = 0.62 * lp_r + 0.38 * wet_r[i]
        out_l[i] = buf_l[i] + lp_l
        out_r[i] = buf_r[i] + lp_r
    return out_l, out_r


def build_song() -> tuple[list[float], list[float]]:
    rng = random.Random(20261216)

    # Separate melodic/harmonic bus (gets room reverb) and rhythm/bass bus (stays tight)
    mel_l = [0.0] * NUM_SAMPLES
    mel_r = [0.0] * NUM_SAMPLES
    rhy_l = [0.0] * NUM_SAMPLES
    rhy_r = [0.0] * NUM_SAMPLES

    # 1. Harmonic Progression (Bars 1-8 + resolved Cmaj9 tail at beat 32.0 = 19.2s)
    # Format: (beat_start, beat_dur, [midi_notes], vel)
    chords: list[tuple[float, float, list[int], float]] = [
        # Bar 1: Cmaj9
        (0.0, 2.2, [52, 55, 59, 62], 0.68),
        (2.5, 1.3, [52, 55, 59, 62], 0.52),
        # Bar 2: Em7
        (4.0, 2.2, [55, 59, 62, 67], 0.65),
        (6.5, 1.2, [55, 59, 62, 67], 0.48),
        # Bar 3: Am7 / Am9
        (8.0, 2.3, [55, 60, 64, 71], 0.68),
        (10.5, 1.3, [55, 60, 64, 67], 0.52),
        # Bar 4: Fmaj7
        (12.0, 2.2, [53, 57, 60, 64], 0.66),
        (14.5, 1.2, [53, 57, 60, 64], 0.48),
        # Bar 5: Dm9
        (16.0, 2.3, [53, 57, 60, 64], 0.67),
        (18.5, 1.3, [53, 57, 60, 64], 0.52),
        # Bar 6: G13sus4 -> G13
        (20.0, 1.8, [53, 57, 60, 64], 0.66),
        (22.0, 1.8, [53, 57, 59, 64], 0.62),
        # Bar 7: Em7 (beats 24-26) -> A7(9) (beats 26-28)
        (24.0, 1.8, [55, 59, 62, 67], 0.66),
        (26.0, 1.8, [55, 61, 64, 71], 0.68),
        # Bar 8: Dm7 (beats 28-30) -> G13 (beats 30-32)
        (28.0, 1.8, [53, 57, 60, 64], 0.65),
        (30.0, 1.7, [53, 57, 59, 64], 0.64),
        # Beat 32.0 (19.20s): Warm resolved Cmaj9 tail ringing cleanly into 20.0s
        (32.0, 0.75, [52, 55, 59, 62, 67], 0.66),
    ]

    for b_start, b_dur, notes, vel in chords:
        base_t = b_start * BEAT_SEC + rng.uniform(-0.005, 0.005)
        for idx, m in enumerate(notes):
            roll = idx * 0.017 + rng.uniform(-0.003, 0.003)
            pan = -0.28 + (idx / max(1, len(notes) - 1)) * 0.56
            add_stereo_epiano_note(
                mel_l,
                mel_r,
                base_t + roll,
                b_dur * BEAT_SEC,
                m,
                vel * (0.94 + 0.10 * rng.random()),
                pan=pan,
                is_lead=False,
            )

    # 2. Memorable 8-bar Electric Piano Lead Melody (4 distinct 2-bar phrases)
    # Format: (beat_start, beat_dur, midi, vel)
    melody: list[tuple[float, float, int, float]] = [
        # Phrase 1 (Bars 1-2): Opening bright cafe motif (Cmaj7 -> Em7)
        (0.50, 0.45, 76, 0.74),   # E5
        (1.00, 0.70, 79, 0.82),   # G5
        (1.75, 0.70, 76, 0.76),   # E5
        (2.50, 0.48, 74, 0.72),   # D5
        (3.00, 0.90, 71, 0.75),   # B4
        (4.50, 0.45, 74, 0.73),   # D5
        (5.00, 0.45, 71, 0.70),   # B4
        (5.50, 1.45, 67, 0.78),   # G4 (warm hold + rest space)

        # Phrase 2 (Bars 3-4): Answered phrase with distinct pitches & rhythm (Am7 -> Fmaj7)
        (8.00, 0.70, 72, 0.74),   # C5
        (8.75, 0.70, 74, 0.77),   # D5
        (9.50, 0.95, 76, 0.83),   # E5
        (10.50, 0.45, 69, 0.71),  # A4
        (11.00, 0.90, 72, 0.76),  # C5
        (12.00, 0.45, 71, 0.74),  # B4
        (12.50, 0.45, 69, 0.71),  # A4
        (13.00, 0.45, 67, 0.68),  # G4
        (13.50, 1.50, 69, 0.77),  # A4 (warm Fmaj7 hold)

        # Phrase 3 (Bars 5-6): Secondary lifting phrase (Dm7 -> G7)
        (16.50, 0.45, 77, 0.79),  # F5
        (17.00, 0.45, 76, 0.76),  # E5
        (17.50, 0.90, 74, 0.78),  # D5
        (18.50, 0.45, 72, 0.72),  # C5
        (19.00, 0.90, 69, 0.74),  # A4
        (20.50, 0.45, 71, 0.73),  # B4
        (21.00, 0.45, 74, 0.77),  # D5
        (21.50, 0.90, 79, 0.85),  # G5 (bright lift)
        (22.50, 0.45, 77, 0.78),  # F5
        (23.00, 0.85, 76, 0.76),  # E5

        # Phrase 4 (Bars 7-8 + Resolution): Em7/A7 -> Dm7/G7 -> Cmaj9
        (24.00, 0.45, 79, 0.80),  # G5
        (24.50, 0.45, 76, 0.75),  # E5
        (25.00, 0.45, 74, 0.73),  # D5
        (25.50, 0.45, 71, 0.70),  # B4
        (26.00, 0.70, 73, 0.79),  # C#5 (warm A7 sparkle)
        (26.75, 0.70, 76, 0.81),  # E5
        (27.50, 0.45, 79, 0.82),  # G5
        (28.00, 0.70, 77, 0.80),  # F5
        (28.75, 0.70, 74, 0.76),  # D5
        (29.50, 0.45, 72, 0.72),  # C5
        (30.00, 0.90, 71, 0.74),  # B4
        (31.00, 0.85, 74, 0.75),  # D5
        # Final resolved melody note on beat 32.0 (19.20s)
        (32.00, 0.75, 76, 0.76),  # E5 over Cmaj9 tail
    ]

    for b_start, b_dur, midi, vel in melody:
        t = b_start * BEAT_SEC + rng.uniform(-0.006, 0.006)
        v = vel * (0.95 + 0.09 * rng.random())
        add_stereo_epiano_note(
            mel_l,
            mel_r,
            max(0.01, t),
            b_dur * BEAT_SEC,
            midi,
            v,
            pan=0.06,
            is_lead=True,
        )

    # 3. Round Plucked Bass Line (gentle laid-back root-5th movement)
    bass: list[tuple[float, float, int, float]] = [
        # Bar 1 Cmaj7
        (0.0, 1.3, 36, 0.78), (1.5, 0.8, 43, 0.62), (2.5, 1.2, 36, 0.72),
        # Bar 2 Em7
        (4.0, 1.3, 40, 0.76), (5.5, 0.8, 47, 0.60), (6.5, 1.2, 43, 0.68),
        # Bar 3 Am7
        (8.0, 1.3, 45, 0.78), (9.5, 0.8, 40, 0.62), (10.5, 1.2, 45, 0.70),
        # Bar 4 Fmaj7
        (12.0, 1.3, 41, 0.76), (13.5, 0.8, 48, 0.62), (14.5, 1.2, 43, 0.68),
        # Bar 5 Dm7
        (16.0, 1.3, 38, 0.76), (17.5, 0.8, 45, 0.62), (18.5, 1.2, 38, 0.70),
        # Bar 6 G7
        (20.0, 1.3, 43, 0.76), (21.5, 0.8, 50, 0.62), (22.5, 1.2, 43, 0.70),
        # Bar 7 Em7 / A7
        (24.0, 1.3, 40, 0.76), (26.0, 1.3, 45, 0.76), (27.5, 0.45, 43, 0.60),
        # Bar 8 Dm7 / G7
        (28.0, 1.3, 38, 0.75), (30.0, 1.3, 43, 0.75), (31.5, 0.45, 43, 0.62),
        # Final resolved C2
        (32.0, 0.75, 36, 0.72),
    ]
    for b_start, b_dur, midi, vel in bass:
        t = b_start * BEAT_SEC + rng.uniform(-0.004, 0.004)
        add_bass_note(rhy_l, rhy_r, max(0.01, t), b_dur * BEAT_SEC, midi, vel)

    # 4. Very Quiet Studio Brushed Drums (Bars 1-8, stops gently at bar 9 crash-less beat 32)
    for bar in range(8):
        b0 = bar * 4.0
        # Soft kick on 1 and 2.5 (relaxed pocket)
        add_soft_kick(rhy_l, rhy_r, (b0 + 0.0) * BEAT_SEC, 0.72)
        add_soft_kick(rhy_l, rhy_r, (b0 + 2.5) * BEAT_SEC, 0.56)
        # Soft brush snare on 2 and 4
        add_brush_snare(rhy_l, rhy_r, (b0 + 1.0) * BEAT_SEC, 0.62, rng)
        add_brush_snare(rhy_l, rhy_r, (b0 + 3.0) * BEAT_SEC, 0.66, rng)
        # Very quiet brushed 8th shimmer
        for eig in range(8):
            hat_vel = 0.58 if eig % 2 == 0 else 0.36
            if bar == 0 and eig < 2:
                continue  # Smooth bar-1 entrance
            add_soft_hat(rhy_l, rhy_r, (b0 + eig * 0.5) * BEAT_SEC, hat_vel, rng)

    # Soft final kick on resolution beat 32.0
    add_soft_kick(rhy_l, rhy_r, 32.0 * BEAT_SEC, 0.52)

    # Apply warm studio room reverb to electric piano bus only
    wet_mel_l, wet_mel_r = apply_warm_room(mel_l, mel_r)

    out_l = [0.0] * NUM_SAMPLES
    out_r = [0.0] * NUM_SAMPLES
    peak = 1e-6
    for i in range(NUM_SAMPLES):
        l = wet_mel_l[i] + rhy_l[i]
        r = wet_mel_r[i] + rhy_r[i]
        out_l[i] = l
        out_r[i] = r
        ap = max(abs(l), abs(r))
        if ap > peak:
            peak = ap

    # Soft saturation + normalize peak cleanly to ~0.72 (-2.85 dBFS) + gentle entrance/tail fade
    norm = 0.72 / peak
    fade_in_samples = int(0.035 * SR)
    fade_out_start = int(19.42 * SR)
    fade_out_len = max(1, NUM_SAMPLES - fade_out_start)

    for i in range(NUM_SAMPLES):
        l = math.tanh(out_l[i] * norm * 1.1) / math.tanh(1.1)
        r = math.tanh(out_r[i] * norm * 1.1) / math.tanh(1.1)
        env = 1.0
        if i < fade_in_samples:
            env = i / fade_in_samples
        elif i >= fade_out_start:
            u = (i - fade_out_start) / fade_out_len
            env = 0.5 * (1.0 + math.cos(math.pi * min(1.0, u)))
        out_l[i] = max(-0.98, min(0.98, l * env))
        out_r[i] = max(-0.98, min(0.98, r * env))

    return out_l, out_r


def main() -> None:
    out_dir = os.path.join(os.path.dirname(os.path.dirname(__file__)), "src", "assets")
    os.makedirs(out_dir, exist_ok=True)
    mp3_path = os.path.join(out_dir, "bgm-cafe.mp3")

    out_l, out_r = build_song()

    # Pack 16-bit stereo PCM WAV into temp file then encode to MP3 via ffmpeg
    pcm = bytearray(NUM_SAMPLES * 4)
    for i in range(NUM_SAMPLES):
        il = int(round(out_l[i] * 32767.0))
        ir = int(round(out_r[i] * 32767.0))
        struct.pack_into("<hh", pcm, i * 4, il, ir)

    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
        wav_path = tmp.name

    try:
        with wave.open(wav_path, "wb") as wf:
            wf.setnchannels(2)
            wf.setsampwidth(2)
            wf.setframerate(SR)
            wf.writeframes(pcm)

        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-i",
                wav_path,
                "-c:a",
                "libmp3lame",
                "-b:a",
                "160k",
                "-metadata",
                "title=VS AI Sketch Cafe (Original Instrumental)",
                "-metadata",
                "artist=VS AI Studio Synth",
                "-metadata",
                "comment=Original offline-synthesized BGM for VS AI",
                mp3_path,
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
        )
    finally:
        if os.path.exists(wav_path):
            os.remove(wav_path)

    # Print diagnostic summary (duration, RMS, peak, file size)
    sq_sum = sum(l * l + r * r for l, r in zip(out_l, out_r))
    rms = math.sqrt(sq_sum / (2.0 * NUM_SAMPLES))
    rms_db = 20.0 * math.log10(max(1e-9, rms))
    peak_val = max(max(abs(x) for x in out_l), max(abs(x) for x in out_r))
    peak_db = 20.0 * math.log10(max(1e-9, peak_val))
    size_kb = os.path.getsize(mp3_path) / 1024.0
    print(f"Generated {mp3_path}: {size_kb:.1f} KB, duration={DURATION_SEC:.2f}s, rms={rms_db:.1f} dBFS, peak={peak_db:.1f} dBFS")


if __name__ == "__main__":
    main()
