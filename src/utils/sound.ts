/**
 * Local Web Audio playback engine for VS AI:
 *  - Round BGM: original 20s 100-BPM indie/game-cafe instrumental bundled as a local MP3 asset
 *    and preloaded into a cached AudioBuffer (zero network/external tracks, zero runtime song loops).
 *  - SFX: local Web Audio synth cues (countdown, round start, time-up, victory, loss) preserved as-is.
 * Gracefully no-ops if Web Audio or decoding is unavailable and honors localStorage mute state.
 */

import bgmAssetUrl from '../assets/bgm-cafe.mp3';

const MUTE_STORAGE_KEY = 'vsai_sound_muted';

export const BGM_ASSET_URL = bgmAssetUrl;
export const BGM_DURATION_SEC = 20;
export const BGM_BUS_GAIN = 0.16;
export const BGM_ENTRANCE_FADE_SEC = 0.35;
export const BGM_TAIL_FADE_SEC = 0.6;

let audioCtx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let bgmGain: GainNode | null = null;
let bgmSource: AudioBufferSourceNode | null = null;
let outcomeGain: GainNode | null = null;
let bgmFadeTimeoutId: number | null = null;
let bgmSessionId = 0;
let mutedState = readMutedPreference();

// Cached local BGM asset bytes and decoded AudioBuffer
let bgmBytesPromise: Promise<ArrayBuffer | null> | null = null;
let decodedBgmBuffer: AudioBuffer | null = null;
let decodedBgmCtx: AudioContext | null = null;
let decodeBgmPromise: Promise<AudioBuffer | null> | null = null;

export function readMutedPreference(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeMutedPreference(muted: boolean) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(MUTE_STORAGE_KEY, muted ? '1' : '0');
    }
  } catch {
    // Ignore storage errors in sandboxed/private browsing
  }
}

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const win = window as Window & {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

function ensureAudioGraph(): { ctx: AudioContext; master: GainNode } | null {
  try {
    const Ctor = getAudioContextCtor();
    if (!Ctor) return null;

    if (!audioCtx || audioCtx.state === 'closed') {
      audioCtx = new Ctor();
      masterGain = audioCtx.createGain();
      masterGain.gain.value = mutedState ? 0 : 1;
      masterGain.connect(audioCtx.destination);
      decodedBgmBuffer = null;
      decodedBgmCtx = null;
      decodeBgmPromise = null;
    }

    if (!masterGain) {
      masterGain = audioCtx.createGain();
      masterGain.gain.value = mutedState ? 0 : 1;
      masterGain.connect(audioCtx.destination);
    }

    return { ctx: audioCtx, master: masterGain };
  } catch {
    return null;
  }
}

function fetchBgmBytes(): Promise<ArrayBuffer | null> {
  if (bgmBytesPromise) return bgmBytesPromise;
  if (typeof fetch !== 'function') {
    bgmBytesPromise = Promise.resolve(null);
    return bgmBytesPromise;
  }
  bgmBytesPromise = fetch(bgmAssetUrl)
    .then((res) => (res.ok ? res.arrayBuffer() : null))
    .catch(() => null);
  return bgmBytesPromise;
}

function preloadBgmBuffer(ctx: AudioContext): Promise<AudioBuffer | null> {
  if (decodedBgmBuffer && decodedBgmCtx === ctx) {
    return Promise.resolve(decodedBgmBuffer);
  }
  if (decodeBgmPromise && decodedBgmCtx === ctx) {
    return decodeBgmPromise;
  }

  decodedBgmCtx = ctx;
  decodeBgmPromise = fetchBgmBytes()
    .then(async (bytes) => {
      if (!bytes || audioCtx !== ctx || ctx.state === 'closed') return null;
      // Copy ArrayBuffer before decodeAudioData because Web Audio detaches the transferred buffer
      const buffer = await ctx.decodeAudioData(bytes.slice(0));
      if (audioCtx === ctx) {
        decodedBgmBuffer = buffer;
      }
      return buffer;
    })
    .catch(() => null);

  return decodeBgmPromise;
}

/**
 * Synchronously initialize/resume AudioContext and begin preloading the bundled BGM
 * AudioBuffer from a direct user gesture (start, rematch, or sound toggle).
 * Safe no-op if Web Audio is unavailable.
 */
export function unlockAudio(): void {
  const graph = ensureAudioGraph();
  if (!graph) return;
  try {
    if (graph.ctx.state === 'suspended') {
      void graph.ctx.resume().catch(() => {});
    }
    void preloadBgmBuffer(graph.ctx);
  } catch {
    // Ignore unlock failures
  }
}

export function isSoundMuted(): boolean {
  return mutedState;
}

export function cancelOutcomeAudio(): void {
  const prev = outcomeGain;
  outcomeGain = null;
  if (!prev) return;
  try {
    if (audioCtx) {
      const now = audioCtx.currentTime;
      prev.gain.cancelScheduledValues(now);
      prev.gain.setValueAtTime(0, now);
    }
    prev.disconnect();
  } catch {
    // Ignore disconnect errors
  }
}

export function setSoundMuted(muted: boolean): void {
  mutedState = muted;
  writeMutedPreference(muted);

  if (muted) {
    stopBgm(false);
    cancelOutcomeAudio();
  }

  if (audioCtx && masterGain) {
    try {
      const now = audioCtx.currentTime;
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setTargetAtTime(muted ? 0 : 1, now, 0.02);
    } catch {
      // Ignore gain update errors
    }
  }
}

function clearBgmRefsIfMatch(source: AudioBufferSourceNode, gain: GainNode) {
  if (bgmSource === source) bgmSource = null;
  if (bgmGain === gain) bgmGain = null;
}

function detachActiveBgm(fadeOut: boolean): void {
  if (bgmFadeTimeoutId !== null) {
    window.clearTimeout(bgmFadeTimeoutId);
    bgmFadeTimeoutId = null;
  }

  const activeSource = bgmSource;
  const activeGain = bgmGain;
  bgmSource = null;
  bgmGain = null;
  if (!activeGain && !activeSource) return;

  try {
    const now = audioCtx?.currentTime ?? 0;
    if (activeGain && audioCtx) {
      activeGain.gain.cancelScheduledValues(now);
      if (fadeOut) {
        activeGain.gain.setValueAtTime(Math.max(0.0001, activeGain.gain.value), now);
        activeGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
      } else {
        activeGain.gain.setValueAtTime(0, now);
      }
    }

    if (fadeOut) {
      bgmFadeTimeoutId = window.setTimeout(() => {
        bgmFadeTimeoutId = null;
        try {
          activeSource?.stop();
        } catch {
          // Ignore stop-after-end errors
        }
        try {
          activeSource?.disconnect();
          activeGain?.disconnect();
        } catch {
          // Ignore disconnect errors
        }
      }, 210);
    } else {
      try {
        activeSource?.stop(now);
      } catch {
        // Ignore stop-after-end errors
      }
      try {
        activeSource?.disconnect();
        activeGain?.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    }
  } catch {
    // Ignore cleanup errors
  }
}

function launchBufferedBgm(
  ctx: AudioContext,
  master: GainNode,
  buffer: AudioBuffer,
  elapsedSec: number,
  sessionId: number,
): void {
  if (sessionId !== bgmSessionId || mutedState || audioCtx !== ctx || ctx.state === 'closed') {
    return;
  }

  const trackEndSec = Math.min(BGM_DURATION_SEC, buffer.duration || BGM_DURATION_SEC);
  const offsetSec = Math.max(0, elapsedSec);
  const remainingSec = trackEndSec - offsetSec;
  if (remainingSec <= 0.12) return;

  detachActiveBgm(false);

  try {
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const source = ctx.createBufferSource();
    const loopGain = ctx.createGain();
    source.buffer = buffer;
    source.loop = false;

    const startAudioTime = ctx.currentTime + 0.02;
    const endAudioTime = startAudioTime + remainingSec;
    const fadeOutStartAudioTime = Math.max(startAudioTime, endAudioTime - BGM_TAIL_FADE_SEC);
    const fadeInDur =
      offsetSec < 0.1 ? BGM_ENTRANCE_FADE_SEC : Math.min(0.14, remainingSec * 0.35);
    const fadeInEndAudioTime = Math.min(fadeOutStartAudioTime, startAudioTime + fadeInDur);

    const targetGain =
      startAudioTime >= fadeOutStartAudioTime
        ? BGM_BUS_GAIN * Math.max(0.05, remainingSec / BGM_TAIL_FADE_SEC)
        : BGM_BUS_GAIN;

    loopGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    loopGain.gain.setValueAtTime(0.0001, startAudioTime);
    if (fadeInEndAudioTime > startAudioTime + 0.01) {
      loopGain.gain.linearRampToValueAtTime(targetGain, fadeInEndAudioTime);
    } else {
      loopGain.gain.setValueAtTime(targetGain, startAudioTime);
    }
    if (fadeOutStartAudioTime > fadeInEndAudioTime) {
      loopGain.gain.setValueAtTime(targetGain, fadeOutStartAudioTime);
    }
    loopGain.gain.linearRampToValueAtTime(0.0001, endAudioTime);

    source.connect(loopGain);
    loopGain.connect(master);

    source.onended = () => {
      clearBgmRefsIfMatch(source, loopGain);
      try {
        source.disconnect();
        loopGain.disconnect();
      } catch {
        // Ignore cleanup errors
      }
    };

    bgmSource = source;
    bgmGain = loopGain;
    source.start(startAudioTime, offsetSec, remainingSec);
  } catch {
    detachActiveBgm(false);
  }
}

/**
 * Play the preloaded 20-second round BGM AudioBuffer strictly during active play.
 * Honors mid-round unmute via `initialElapsedMs` without duplicating or restarting
 * the 20-second composition, and fades out cleanly at round end.
 */
export function startBgm(initialElapsedMs = 0): void {
  stopBgm(false);
  if (mutedState) return;

  const elapsedSec = Math.max(0, initialElapsedMs / 1000);
  if (elapsedSec >= BGM_DURATION_SEC - 0.12) return;

  const graph = ensureAudioGraph();
  if (!graph) return;

  const { ctx, master } = graph;
  const sessionId = ++bgmSessionId;

  if (decodedBgmBuffer && decodedBgmCtx === ctx) {
    launchBufferedBgm(ctx, master, decodedBgmBuffer, elapsedSec, sessionId);
    return;
  }

  const roundAnchorWallMs = Date.now() - initialElapsedMs;
  void preloadBgmBuffer(ctx).then((buffer) => {
    if (!buffer || sessionId !== bgmSessionId || mutedState) return;
    const actualElapsedSec = Math.max(0, (Date.now() - roundAnchorWallMs) / 1000);
    launchBufferedBgm(ctx, master, buffer, actualElapsedSec, sessionId);
  });
}

/**
 * Stop (and optionally quick-fade) active BGM playback and cancel any pending preload start.
 */
export function stopBgm(fadeOut = true): void {
  bgmSessionId++;
  detachActiveBgm(fadeOut);
}

function schedulePluck(
  ctx: AudioContext,
  destination: AudioNode,
  freq: number,
  when: number,
  duration: number,
  peakGain: number,
  type: OscillatorType = 'triangle',
  cutoffHz = 2400,
  attackSec = 0.007,
) {
  try {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, when);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoffHz, when);
    filter.Q.setValueAtTime(0.8, when);

    const safeAttack = Math.min(attackSec, duration * 0.45);
    env.gain.setValueAtTime(0.0001, when);
    env.gain.linearRampToValueAtTime(peakGain, when + safeAttack);
    env.gain.exponentialRampToValueAtTime(0.0001, when + duration);

    osc.connect(filter);
    filter.connect(env);
    env.connect(destination);

    osc.start(when);
    osc.stop(when + duration + 0.02);
    osc.onended = () => {
      try {
        osc.disconnect();
        filter.disconnect();
        env.disconnect();
      } catch {
        // Ignore cleanup errors
      }
    };
  } catch {
    // Ignore oscillator scheduling errors
  }
}

export function playCountdownTick(step: number): void {
  if (mutedState) return;
  const graph = ensureAudioGraph();
  if (!graph) return;
  const { ctx, master } = graph;
  const freqs: Record<number, number> = { 3: 440, 2: 493.88, 1: 523.25 };
  const freq = freqs[step] ?? 440;
  schedulePluck(ctx, master, freq, ctx.currentTime + 0.005, 0.08, 0.065, 'sine', 2400);
}

export function playRoundStart(): void {
  if (mutedState) return;
  const graph = ensureAudioGraph();
  if (!graph) return;
  const { ctx, master } = graph;
  const now = ctx.currentTime + 0.005;
  schedulePluck(ctx, master, 523.25, now, 0.11, 0.075, 'triangle', 3000);
  schedulePluck(ctx, master, 783.99, now + 0.065, 0.18, 0.085, 'triangle', 3400);
}

export function playTimeUp(): void {
  if (mutedState) return;
  const graph = ensureAudioGraph();
  if (!graph) return;
  const { ctx, master } = graph;
  const now = ctx.currentTime + 0.005;
  schedulePluck(ctx, master, 587.33, now, 0.14, 0.08, 'triangle', 2600);
  schedulePluck(ctx, master, 440.0, now + 0.1, 0.22, 0.08, 'sine', 2200);
}

function createOutcomeBus(ctx: AudioContext, master: GainNode): GainNode {
  cancelOutcomeAudio();
  const bus = ctx.createGain();
  bus.gain.setValueAtTime(1, ctx.currentTime);
  bus.connect(master);
  outcomeGain = bus;
  return bus;
}

/**
 * Two-hit bright arcade victory fanfare ("빠-밤~", ~0.66s total, soft attack):
 * short bright setup chord then slightly higher resolved full chord with longer decay.
 */
export function playVictory(delaySec = 0): void {
  if (mutedState) return;
  const graph = ensureAudioGraph();
  if (!graph) return;
  const { ctx, master } = graph;
  const bus = createOutcomeBus(ctx, master);
  const t0 = ctx.currentTime + Math.max(0.01, delaySec);

  // Hit 1 ("빠-"): short bright G-major triad (G4-B4-D5)
  const hit1Notes = [392.0, 493.88, 587.33];
  hit1Notes.forEach((freq, idx) => {
    const gain = idx === 2 ? 0.052 : 0.042;
    schedulePluck(ctx, bus, freq, t0, 0.145, gain, 'triangle', 3200, 0.016);
  });

  // Hit 2 ("밤~"): resolved higher full C-major chord (C5-E5-G5-C6) with warm decay
  const t1 = t0 + 0.16;
  const hit2Notes = [523.25, 659.25, 783.99, 1046.5];
  hit2Notes.forEach((freq, idx) => {
    const gain = idx === 0 || idx === 3 ? 0.056 : 0.044;
    schedulePluck(ctx, bus, freq, t1, 0.49, gain, 'triangle', 3600, 0.018);
  });
  schedulePluck(ctx, bus, 1046.5, t1, 0.42, 0.022, 'sine', 4200, 0.02);
}

/**
 * Gentle lower three-note descending pluck for loss only (~0.52s total, soft & non-harsh).
 */
export function playLoss(delaySec = 0): void {
  if (mutedState) return;
  const graph = ensureAudioGraph();
  if (!graph) return;
  const { ctx, master } = graph;
  const bus = createOutcomeBus(ctx, master);
  const t0 = ctx.currentTime + Math.max(0.01, delaySec);

  const notes: Array<{ freq: number; offset: number; dur: number; peak: number }> = [
    { freq: 329.63, offset: 0, dur: 0.16, peak: 0.056 }, // E4
    { freq: 293.66, offset: 0.14, dur: 0.16, peak: 0.052 }, // D4
    { freq: 261.63, offset: 0.28, dur: 0.24, peak: 0.048 }, // C4
  ];

  notes.forEach(({ freq, offset, dur, peak }) => {
    schedulePluck(ctx, bus, freq, t0 + offset, dur, peak, 'triangle', 1500, 0.015);
    schedulePluck(ctx, bus, freq * 0.5, t0 + offset, dur * 0.95, peak * 0.35, 'sine', 900, 0.018);
  });
}
