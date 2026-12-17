import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { CANVAS_HEIGHT, CANVAS_WIDTH, ROUND_DURATION_MS } from '../data/topics';
import {
  prepareStrokeTimeline,
  renderPartialTimeline,
  type Point,
  type StrokePath,
} from '../utils/strokeMath';

export interface AiRivalCanvasHandle {
  freezeAtElapsed: (elapsedMs: number) => HTMLCanvasElement | null;
}

interface AiRivalCanvasProps {
  strokes: StrokePath[];
  rivalSeed: number;
  isActive: boolean;
  startTimeMs: number | null;
  frozenElapsedMs: number | null;
  compact?: boolean;
}

// Last stroke completes around 19.85s (within 19.8-20.0s) with alternating draw and pause phases
const RIVAL_DRAW_SPAN_MS = ROUND_DURATION_MS - 150;

export const AiRivalCanvas = forwardRef<AiRivalCanvasHandle, AiRivalCanvasProps>(
  function AiRivalCanvas(
    { strokes, rivalSeed, isActive, startTimeMs, frozenElapsedMs, compact = false },
    ref,
  ) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const [tipState, setTipState] = useState<{
      point: Point | null;
      color: string;
      isPaused: boolean;
      progress: number;
    }>({ point: null, color: '#141413', isPaused: false, progress: 0 });

    const timeline = useMemo(
      () => prepareStrokeTimeline(strokes, RIVAL_DRAW_SPAN_MS, rivalSeed),
      [strokes, rivalSeed],
    );

    useImperativeHandle(
      ref,
      () => ({
        freezeAtElapsed(elapsedMs: number) {
          const canvas = canvasRef.current;
          if (!canvas) return null;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            const state = renderPartialTimeline(ctx, timeline, elapsedMs);
            setTipState({
              point: null,
              color: state.tipColor,
              isPaused: false,
              progress: state.progress,
            });
          }
          return canvas;
        },
      }),
      [timeline],
    );

    // Clear canvas when inactive (e.g., during 3-2-1 countdown before start)
    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      if (!isActive && frozenElapsedMs === null) {
        ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
        setTipState({ point: null, color: '#141413', isPaused: false, progress: 0 });
      } else if (frozenElapsedMs !== null) {
        const state = renderPartialTimeline(ctx, timeline, frozenElapsedMs);
        setTipState({
          point: null,
          color: state.tipColor,
          isPaused: false,
          progress: state.progress,
        });
      }
    }, [isActive, frozenElapsedMs, timeline]);

    // Real-time partial path animation loop synchronized to wall-clock startTimeMs
    useEffect(() => {
      if (!isActive || startTimeMs === null || frozenElapsedMs !== null) return;

      let rafId = 0;
      const frame = () => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return;

        const elapsed = Math.max(0, Date.now() - startTimeMs);
        const state = renderPartialTimeline(ctx, timeline, elapsed);
        setTipState({
          point: state.tipPoint,
          color: state.tipColor,
          isPaused: state.isPaused,
          progress: state.progress,
        });

        if (!state.isComplete) {
          rafId = window.requestAnimationFrame(frame);
        }
      };

      rafId = window.requestAnimationFrame(frame);
      return () => window.cancelAnimationFrame(rafId);
    }, [isActive, startTimeMs, frozenElapsedMs, timeline]);

    return (
      <div className="flex flex-col bg-white border border-[var(--divider)] rounded-2xl p-2.5 min-[1000px]:p-3">
        <div className="flex items-center justify-between gap-1.5 pb-2 mb-2 border-b border-[var(--divider)]">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-xs font-semibold text-[var(--ink)] truncate">
              AI 상대
            </span>
            {!compact && isActive && (
              <span className="text-[11px] font-medium text-[var(--ink-muted)]">
                그리는 중
              </span>
            )}
          </div>
        </div>

        <div className="relative w-full aspect-[4/3] bg-white border border-[var(--divider)] rounded-xl overflow-hidden">
          <canvas
            ref={canvasRef}
            width={CANVAS_WIDTH}
            height={CANVAS_HEIGHT}
            aria-label="AI 상대 실시간 드로잉 영역"
            className="w-full h-full block bg-white pointer-events-none select-none"
          />

          {/* Moving / paused-lifted pencil tip synced to traveled path head */}
          {tipState.point && isActive && frozenElapsedMs === null && (
            <div
              aria-hidden="true"
              className={`absolute pointer-events-none transition-transform duration-150 ${
                tipState.isPaused
                  ? '-translate-x-[1px] -translate-y-[27px] scale-105 opacity-90'
                  : '-translate-x-[3px] -translate-y-[21px]'
              }`}
              style={{
                left: `${(tipState.point.x / CANVAS_WIDTH) * 100}%`,
                top: `${(tipState.point.y / CANVAS_HEIGHT) * 100}%`,
              }}
            >
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                <path
                  d="M3 21L5.2 14.2L16.5 2.9C17.3 2.1 18.6 2.1 19.4 2.9L21.1 4.6C21.9 5.4 21.9 6.7 21.1 7.5L9.8 18.8L3 21Z"
                  fill="#FFFFFF"
                  stroke="#141413"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
                <path
                  d="M14.2 5.2L18.8 9.8"
                  stroke="#141413"
                  strokeWidth="1.8"
                />
                <circle cx="3.2" cy="20.8" r="2" fill={tipState.color} />
              </svg>
            </div>
          )}
        </div>
      </div>
    );
  },
);
