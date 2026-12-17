import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eraser, RotateCcw, RotateCw, Trash2 } from 'lucide-react';
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  COUNTDOWN_SECONDS,
  INK_COLORS,
  ROUND_DURATION_MS,
  ROUND_DURATION_SECONDS,
  type DoodleTopic,
} from '../data/topics';
import {
  computeSimilarityBreakdown,
  rasterizeCanvasToCanonical,
  type SimilarityBreakdown,
} from '../utils/similarity';
import {
  cancelOutcomeAudio,
  playCountdownTick,
  playLoss,
  playRoundStart,
  playTimeUp,
  playVictory,
  startBgm,
  stopBgm,
} from '../utils/sound';
import { createOffscreenReferenceCanvas, type Point } from '../utils/strokeMath';
import { AiRivalCanvas, type AiRivalCanvasHandle } from './AiRivalCanvas';
import { ReferenceThumb } from './ReferenceThumb';

export interface PlayerStroke {
  tool: 'pen' | 'eraser';
  color: string;
  width: number;
  points: Point[];
}

export interface StrokeHistoryState<T = PlayerStroke> {
  entries: T[][];
  index: number;
}

export function createInitialHistoryState<T = PlayerStroke>(): StrokeHistoryState<T> {
  return { entries: [[]], index: 0 };
}

export function pushHistoryEntry<T>(
  state: StrokeHistoryState<T>,
  nextStrokes: T[],
): StrokeHistoryState<T> {
  const truncated = state.entries.slice(0, state.index + 1);
  const nextEntries = [...truncated, nextStrokes];
  return { entries: nextEntries, index: nextEntries.length - 1 };
}

export function stepHistoryUndo<T>(
  state: StrokeHistoryState<T>,
): StrokeHistoryState<T> {
  if (state.index <= 0) return state;
  return { entries: state.entries, index: state.index - 1 };
}

export function stepHistoryRedo<T>(
  state: StrokeHistoryState<T>,
): StrokeHistoryState<T> {
  if (state.index >= state.entries.length - 1) return state;
  return { entries: state.entries, index: state.index + 1 };
}

export function resolveDrawingShortcut(e: {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  repeat?: boolean;
}): 'undo' | 'redo' | null {
  if (e.repeat) return null;
  const hasPrimaryMod = (e.ctrlKey || e.metaKey) && !e.altKey;
  if (!hasPrimaryMod) return null;
  if (e.key.toLowerCase() !== 'z') return null;
  return e.shiftKey ? 'redo' : 'undo';
}

export interface RoundOutcome {
  topic: DoodleTopic;
  referenceDataUrl: string;
  playerDataUrl: string;
  rivalDataUrl: string;
  playerScore: number;
  rivalScore: number;
  playerBreakdown: SimilarityBreakdown;
  rivalBreakdown: SimilarityBreakdown;
  playerHasInk: boolean;
  elapsedMs: number;
}

interface ArenaStageProps {
  topic: DoodleTopic;
  rivalSeed: number;
  roundKey: number;
  isMuted: boolean;
  onRoundComplete: (outcome: RoundOutcome) => void;
}

const PEN_WIDTH = 8;
const ERASER_WIDTH = 30;

function drawPlayerStroke(ctx: CanvasRenderingContext2D, stroke: PlayerStroke) {
  if (stroke.points.length === 0) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = stroke.width;

  if (stroke.tool === 'eraser') {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.strokeStyle = 'rgba(0,0,0,1)';
    ctx.fillStyle = 'rgba(0,0,0,1)';
  } else {
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = stroke.color;
    ctx.fillStyle = stroke.color;
  }

  const pts = stroke.points;
  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0].x, pts[0].y, stroke.width / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length - 1; i++) {
    const midX = (pts[i].x + pts[i + 1].x) / 2;
    const midY = (pts[i].y + pts[i + 1].y) / 2;
    ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last.x, last.y);
  ctx.stroke();
  ctx.restore();
}

function renderPlayerStrokes(ctx: CanvasRenderingContext2D, strokes: PlayerStroke[]) {
  ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  for (const s of strokes) {
    drawPlayerStroke(ctx, s);
  }
}

export function ArenaStage({
  topic,
  rivalSeed,
  roundKey,
  isMuted,
  onRoundComplete,
}: ArenaStageProps) {
  const playerCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rivalHandleRef = useRef<AiRivalCanvasHandle | null>(null);

  const activePointerIdRef = useRef<number | null>(null);
  const currentStrokeRef = useRef<PlayerStroke | null>(null);
  const completedRef = useRef<boolean>(false);

  const [subPhase, setSubPhase] = useState<'COUNTDOWN' | 'DRAWING' | 'FROZEN'>('COUNTDOWN');
  const [countdownNum, setCountdownNum] = useState<number>(COUNTDOWN_SECONDS);
  const [drawStartTimeMs, setDrawStartTimeMs] = useState<number | null>(null);
  const [frozenElapsedMs, setFrozenElapsedMs] = useState<number | null>(null);
  const [remainingMs, setRemainingMs] = useState<number>(ROUND_DURATION_MS);
  const [isReferenceOpen, setIsReferenceOpen] = useState<boolean>(false);

  const [historyState, setHistoryState] = useState<StrokeHistoryState>(() =>
    createInitialHistoryState(),
  );
  const historyStateRef = useRef<StrokeHistoryState>(historyState);
  const [activeTool, setActiveTool] = useState<'pen' | 'eraser'>('pen');
  const [selectedColor, setSelectedColor] = useState<string>(INK_COLORS[0].hex);

  const rivalStrokes = useMemo(
    () => topic.buildOpponentStrokes(rivalSeed),
    [topic, rivalSeed],
  );

  const currentStrokes = historyState.entries[historyState.index];
  const canUndo = historyState.index > 0;
  const canRedo = historyState.index < historyState.entries.length - 1;

  const applyHistoryState = useCallback((next: StrokeHistoryState) => {
    historyStateRef.current = next;
    setHistoryState(next);
    const canvas = playerCanvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        renderPlayerStrokes(ctx, next.entries[next.index]);
      }
    }
  }, []);

  const freezeAndScore = useCallback(
    (elapsedMs: number) => {
      if (completedRef.current) return;
      completedRef.current = true;
      activePointerIdRef.current = null;
      currentStrokeRef.current = null;

      const clampedElapsed = Math.max(0, Math.min(ROUND_DURATION_MS, elapsedMs));
      setFrozenElapsedMs(clampedElapsed);
      setSubPhase('FROZEN');

      const playerCanvas = playerCanvasRef.current;
      const rivalCanvas = rivalHandleRef.current?.freezeAtElapsed(clampedElapsed) ?? null;
      const referenceCanvas = createOffscreenReferenceCanvas(topic.referenceStrokes);

      const emptyBreakdown: SimilarityBreakdown = {
        total: 0,
        outline: 0,
        placement: 0,
        color: 0,
      };
      const playerBreakdown = playerCanvas
        ? computeSimilarityBreakdown(playerCanvas, referenceCanvas)
        : emptyBreakdown;
      const rivalBreakdown = rivalCanvas
        ? computeSimilarityBreakdown(rivalCanvas, referenceCanvas)
        : emptyBreakdown;

      const playerScore = playerBreakdown.total;
      const rivalScore = rivalBreakdown.total;
      const playerHasInk = playerCanvas
        ? rasterizeCanvasToCanonical(playerCanvas).inkCount > 0
        : false;

      stopBgm(true);
      playTimeUp();
      if (playerScore > rivalScore) {
        playVictory(0.36);
      } else if (playerScore < rivalScore) {
        playLoss(0.36);
      }

      const outcome: RoundOutcome = {
        topic,
        referenceDataUrl: referenceCanvas.toDataURL('image/png'),
        playerDataUrl: playerCanvas ? playerCanvas.toDataURL('image/png') : '',
        rivalDataUrl: rivalCanvas ? rivalCanvas.toDataURL('image/png') : '',
        playerScore,
        rivalScore,
        playerBreakdown,
        rivalBreakdown,
        playerHasInk,
        elapsedMs: clampedElapsed,
      };

      onRoundComplete(outcome);
    },
    [onRoundComplete, topic],
  );

  // Reset round on new roundKey / topic
  useEffect(() => {
    completedRef.current = false;
    activePointerIdRef.current = null;
    currentStrokeRef.current = null;
    stopBgm(false);
    cancelOutcomeAudio();

    setSubPhase('COUNTDOWN');
    setCountdownNum(COUNTDOWN_SECONDS);
    setDrawStartTimeMs(null);
    setFrozenElapsedMs(null);
    setRemainingMs(ROUND_DURATION_MS);
    setIsReferenceOpen(false);
    setActiveTool('pen');
    setSelectedColor(INK_COLORS[0].hex);

    const freshHistory = createInitialHistoryState();
    historyStateRef.current = freshHistory;
    setHistoryState(freshHistory);

    const canvas = playerCanvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx?.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    }

    const countdownStart = Date.now();
    const totalCountdownMs = COUNTDOWN_SECONDS * 1000;
    let lastTick = COUNTDOWN_SECONDS;
    playCountdownTick(COUNTDOWN_SECONDS);

    const timer = window.setInterval(() => {
      const elapsed = Date.now() - countdownStart;
      const leftMs = totalCountdownMs - elapsed;
      if (leftMs <= 0) {
        window.clearInterval(timer);
        const startNow = Date.now();
        setDrawStartTimeMs(startNow);
        setCountdownNum(0);
        setSubPhase('DRAWING');
        playRoundStart();
      } else {
        const nextCount = Math.ceil(leftMs / 1000);
        if (nextCount !== lastTick) {
          lastTick = nextCount;
          playCountdownTick(nextCount);
        }
        setCountdownNum(nextCount);
      }
    }, 60);

    return () => {
      window.clearInterval(timer);
      stopBgm(false);
    };
  }, [roundKey, topic.id]);

  // Play quiet sparse lo-fi BGM strictly during active DRAWING phase when unmuted
  useEffect(() => {
    if (subPhase === 'DRAWING' && !isMuted) {
      const elapsedMs =
        drawStartTimeMs !== null ? Math.max(0, Date.now() - drawStartTimeMs) : 0;
      startBgm(elapsedMs);
      return () => stopBgm(true);
    }
    stopBgm(true);
    return undefined;
  }, [subPhase, isMuted, roundKey, drawStartTimeMs]);

  // Full wall-clock timer during DRAWING
  useEffect(() => {
    if (subPhase !== 'DRAWING' || drawStartTimeMs === null) return;

    const totalMs = ROUND_DURATION_MS;
    const tick = () => {
      if (completedRef.current) return;
      const elapsed = Date.now() - drawStartTimeMs;
      const left = Math.max(0, totalMs - elapsed);
      setRemainingMs(left);

      if (left <= 0) {
        freezeAndScore(totalMs);
      }
    };

    tick();
    const id = window.setInterval(tick, 50);
    return () => window.clearInterval(id);
  }, [subPhase, drawStartTimeMs, freezeAndScore]);

  const handleUndo = useCallback(() => {
    if (subPhase !== 'DRAWING' || completedRef.current) return;
    if (activePointerIdRef.current !== null || currentStrokeRef.current !== null) return;
    const next = stepHistoryUndo(historyStateRef.current);
    if (next !== historyStateRef.current) {
      applyHistoryState(next);
    }
  }, [applyHistoryState, subPhase]);

  const handleRedo = useCallback(() => {
    if (subPhase !== 'DRAWING' || completedRef.current) return;
    if (activePointerIdRef.current !== null || currentStrokeRef.current !== null) return;
    const next = stepHistoryRedo(historyStateRef.current);
    if (next !== historyStateRef.current) {
      applyHistoryState(next);
    }
  }, [applyHistoryState, subPhase]);

  const handleClear = useCallback(() => {
    if (subPhase !== 'DRAWING' || completedRef.current) return;
    if (activePointerIdRef.current !== null || currentStrokeRef.current !== null) return;
    const cur = historyStateRef.current;
    if (cur.entries[cur.index].length === 0) return;
    applyHistoryState(pushHistoryEntry(cur, []));
  }, [applyHistoryState, subPhase]);

  // Desktop Ctrl+Z / Ctrl+Shift+Z (and Cmd equivalents on Mac) during active drawing
  useEffect(() => {
    if (subPhase !== 'DRAWING' || isReferenceOpen) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (completedRef.current) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      const action = resolveDrawingShortcut(e);
      if (!action) return;

      e.preventDefault();
      if (activePointerIdRef.current !== null || currentStrokeRef.current !== null) return;

      if (action === 'redo') {
        handleRedo();
      } else {
        handleUndo();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleRedo, handleUndo, isReferenceOpen, subPhase]);

  const toCanvasPoint = (clientX: number, clientY: number): Point => {
    const canvas = playerCanvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = CANVAS_WIDTH / rect.width;
    const scaleY = CANVAS_HEIGHT / rect.height;
    return {
      x: Math.max(0, Math.min(CANVAS_WIDTH, (clientX - rect.left) * scaleX)),
      y: Math.max(0, Math.min(CANVAS_HEIGHT, (clientY - rect.top) * scaleY)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (subPhase !== 'DRAWING' || completedRef.current) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (activePointerIdRef.current !== null) return;

    const canvas = playerCanvasRef.current;
    if (!canvas) return;

    e.preventDefault();
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unavailable
    }

    activePointerIdRef.current = e.pointerId;
    const pt = toCanvasPoint(e.clientX, e.clientY);
    const stroke: PlayerStroke = {
      tool: activeTool,
      color: selectedColor,
      width: activeTool === 'eraser' ? ERASER_WIDTH : PEN_WIDTH,
      points: [pt],
    };
    currentStrokeRef.current = stroke;

    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (ctx) {
      drawPlayerStroke(ctx, stroke);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (subPhase !== 'DRAWING' || completedRef.current) return;
    if (activePointerIdRef.current !== e.pointerId) return;

    const stroke = currentStrokeRef.current;
    const canvas = playerCanvasRef.current;
    if (!stroke || !canvas) return;

    e.preventDefault();
    const nativeEvt = e.nativeEvent as PointerEvent;
    const coalesced =
      typeof nativeEvt.getCoalescedEvents === 'function'
        ? nativeEvt.getCoalescedEvents()
        : [nativeEvt];
    const events = coalesced.length > 0 ? coalesced : [nativeEvt];

    for (const evt of events) {
      const pt = toCanvasPoint(evt.clientX, evt.clientY);
      const last = stroke.points[stroke.points.length - 1];
      if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 1.5) {
        stroke.points.push(pt);
      }
    }

    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (ctx) {
      const curState = historyStateRef.current;
      renderPlayerStrokes(ctx, [...curState.entries[curState.index], stroke]);
    }
  };

  const finalizeStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    const canvas = playerCanvasRef.current;
    if (canvas) {
      try {
        if (canvas.hasPointerCapture(e.pointerId)) {
          canvas.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore release errors
      }
    }

    activePointerIdRef.current = null;
    const stroke = currentStrokeRef.current;
    currentStrokeRef.current = null;
    if (!stroke || stroke.points.length === 0) return;

    const curState = historyStateRef.current;
    const prevStrokes = curState.entries[curState.index];
    applyHistoryState(pushHistoryEntry(curState, [...prevStrokes, stroke]));
  };

  const secondsLeft =
    subPhase === 'COUNTDOWN'
      ? ROUND_DURATION_SECONDS
      : Math.ceil(remainingMs / 1000);
  const progressPct =
    subPhase === 'COUNTDOWN'
      ? 100
      : Math.max(0, Math.min(100, (remainingMs / ROUND_DURATION_MS) * 100));
  const isUrgent = subPhase === 'DRAWING' && secondsLeft <= 7;

  return (
    <section
      aria-label="실시간 드로잉 대결"
      className="w-full flex flex-col gap-3.5 min-[1000px]:gap-3"
    >
      {/* Top Pacing Bar: Full-width compact heading with topic and prominent 20s timer */}
      <div className="flex flex-col gap-2 min-[1000px]:gap-1.5">
        <div className="flex items-baseline justify-between gap-3">
          <div className="flex items-baseline gap-2.5 min-w-0">
            <span className="text-xs sm:text-sm font-medium text-[var(--ink-muted)] shrink-0">
              제시어
            </span>
            <h2 className="font-display text-3xl sm:text-[34px] font-bold leading-none text-[var(--ink)] truncate">
              {topic.title}
            </h2>
          </div>

          <div
            role="timer"
            aria-live="off"
            aria-label={`남은 시간 ${secondsLeft}초`}
            className="flex items-baseline gap-2 shrink-0"
          >
            <span className="text-xs font-medium text-[var(--ink-muted)]">남은 시간</span>
            <span
              className={`tabular-num font-display text-2xl sm:text-3xl font-bold leading-none ${
                isUrgent ? 'text-rose-600' : 'text-[var(--ink)]'
              }`}
            >
              {String(secondsLeft).padStart(2, '0')}s
            </span>
          </div>
        </div>

        {/* Depleting Timer Bar with Refined Rainbow Gradient Fill */}
        <div
          className="w-full h-2.5 bg-zinc-100 border border-[var(--divider)] rounded-full overflow-hidden"
          aria-hidden="true"
        >
          <div
            className="h-full rainbow-timer-fill rounded-full transition-[width] duration-75 ease-linear"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/*
        Deterministic CSS named-area grid (never unmounts canvas/history across resizes):
        - Mobile (<640px): rival + reference 2-up above full-width player pad
        - Intermediate (640px-999px): reference centered above equal player & rival side-by-side
        - Desktop (>=1000px): slim reference left + equal 4:3 player & rival side-by-side
      */}
      <div className="arena-grid">
        {/* Reference Panel */}
        <div className="arena-reference">
          <ReferenceThumb topic={topic} onOpenChange={setIsReferenceOpen} />
        </div>

        {/* Player Touch Sketch Pad + Reachable Tools + PC Keyboard Hints */}
        <div className="arena-player flex flex-col gap-2.5">
          <div className="sm:bg-white sm:border sm:border-[var(--divider)] sm:rounded-2xl sm:p-2.5 min-[1000px]:p-3">
            <div className="hidden sm:flex items-center justify-between gap-1.5 pb-2 mb-2 border-b border-[var(--divider)]">
              <span className="text-xs font-semibold text-[var(--ink)]">내 그림</span>
            </div>

            <div className="relative w-full aspect-[4/3] bg-white border border-[var(--border-strong)] sm:border-[var(--divider)] rounded-2xl sm:rounded-xl overflow-hidden">
              <canvas
                ref={playerCanvasRef}
                width={CANVAS_WIDTH}
                height={CANVAS_HEIGHT}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={finalizeStroke}
                onPointerCancel={finalizeStroke}
                style={{ touchAction: 'none' }}
                aria-label={`${topic.title} 내 그림판`}
                className={`w-full h-full block bg-white touch-none select-none ${
                  subPhase !== 'DRAWING'
                    ? 'cursor-not-allowed'
                    : activeTool === 'eraser'
                      ? 'cursor-cell'
                      : 'cursor-crosshair'
                }`}
              />

              {/* 3-2-1 Countdown Overlay */}
              {subPhase === 'COUNTDOWN' && (
                <div
                  aria-live="assertive"
                  className="absolute inset-0 bg-white/92 flex flex-col items-center justify-center p-4 text-center z-20"
                >
                  <span className="text-xs font-semibold tracking-wider text-[var(--ink-muted)] mb-2">
                    잠시 후 시작합니다
                  </span>
                  <div className="tabular-num font-display text-6xl sm:text-7xl min-[1000px]:text-8xl font-extrabold leading-none text-[var(--ink)]">
                    {countdownNum}
                  </div>
                  <p className="text-xs sm:text-sm font-medium text-[var(--ink-muted)] mt-3">
                    제시어 <strong className="text-[var(--ink)]">{topic.title}</strong> · 기준 그림을 먼저 살펴보세요
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Reachable Drawing Toolbar */}
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {/* 4 Ink Swatches */}
            <div
              role="group"
              aria-label="잉크 색상"
              className="flex items-center gap-1 p-1 bg-white border border-[var(--divider)] rounded-xl"
            >
              {INK_COLORS.map((swatch) => {
                const isActive = activeTool === 'pen' && selectedColor === swatch.hex;
                return (
                  <button
                    key={swatch.id}
                    type="button"
                    disabled={subPhase !== 'DRAWING'}
                    onClick={() => {
                      setActiveTool('pen');
                      setSelectedColor(swatch.hex);
                    }}
                    aria-label={swatch.label}
                    aria-pressed={isActive}
                    title={swatch.label}
                    className={`min-w-[44px] min-h-[44px] min-[1000px]:min-w-[38px] min-[1000px]:min-h-[38px] flex items-center justify-center rounded-lg border transition-colors ${
                      isActive
                        ? 'border-[var(--ink)] bg-zinc-100'
                        : 'border-transparent hover:bg-zinc-50'
                    }`}
                  >
                    <span
                      className="w-6 h-6 min-[1000px]:w-5 min-[1000px]:h-5 rounded-full border border-black/20 block"
                      style={{ backgroundColor: swatch.hex }}
                    />
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              disabled={subPhase !== 'DRAWING'}
              onClick={() => setActiveTool((prev) => (prev === 'eraser' ? 'pen' : 'eraser'))}
              aria-pressed={activeTool === 'eraser'}
              className={`btn-transition min-h-[44px] min-[1000px]:min-h-[40px] px-3 py-1.5 border rounded-xl font-medium text-xs sm:text-sm flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                activeTool === 'eraser'
                  ? 'bg-[var(--ink)] text-white border-[var(--ink)]'
                  : 'bg-white text-[var(--ink)] border-[var(--border-strong)] hover:bg-zinc-50'
              }`}
            >
              <Eraser className="w-4 h-4" aria-hidden="true" />
              <span>지우개</span>
            </button>

            <button
              type="button"
              disabled={subPhase !== 'DRAWING' || !canUndo}
              onClick={handleUndo}
              aria-keyshortcuts="Control+z Meta+z"
              className="btn-transition min-h-[44px] min-[1000px]:min-h-[40px] px-3 py-1.5 bg-white hover:bg-zinc-50 text-[var(--ink)] disabled:opacity-40 border border-[var(--border-strong)] rounded-xl font-medium text-xs sm:text-sm flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>실행 취소</span>
            </button>

            <button
              type="button"
              disabled={subPhase !== 'DRAWING' || !canRedo}
              onClick={handleRedo}
              aria-keyshortcuts="Control+Shift+z Meta+Shift+z"
              className="btn-transition min-h-[44px] min-[1000px]:min-h-[40px] px-3 py-1.5 bg-white hover:bg-zinc-50 text-[var(--ink)] disabled:opacity-40 border border-[var(--border-strong)] rounded-xl font-medium text-xs sm:text-sm flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <RotateCw className="w-4 h-4" aria-hidden="true" />
              <span>다시 실행</span>
            </button>

            <button
              type="button"
              disabled={subPhase !== 'DRAWING' || currentStrokes.length === 0}
              onClick={handleClear}
              className="btn-transition min-h-[44px] min-[1000px]:min-h-[40px] px-3 py-1.5 bg-white hover:bg-zinc-50 text-[var(--ink)] disabled:opacity-40 border border-[var(--border-strong)] rounded-xl font-medium text-xs sm:text-sm flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
              <span>비우기</span>
            </button>
          </div>
        </div>

        {/* Live AI Rival */}
        <div className="arena-rival">
          <AiRivalCanvas
            ref={rivalHandleRef}
            strokes={rivalStrokes}
            rivalSeed={rivalSeed}
            isActive={subPhase === 'DRAWING'}
            startTimeMs={drawStartTimeMs}
            frozenElapsedMs={frozenElapsedMs}
          />
        </div>
      </div>
    </section>
  );
}
