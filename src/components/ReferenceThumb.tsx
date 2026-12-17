import { useEffect, useRef, useState } from 'react';
import { Maximize2, X } from 'lucide-react';
import { CANVAS_HEIGHT, CANVAS_WIDTH, type DoodleTopic } from '../data/topics';
import { renderStrokesToCanvas } from '../utils/strokeMath';

interface ReferenceThumbProps {
  topic: DoodleTopic;
  compact?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function ReferenceThumb({ topic, compact = false, onOpenChange }: ReferenceThumbProps) {
  const thumbCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const modalCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isEnlarged, setIsEnlarged] = useState(false);

  const setOpen = (next: boolean) => {
    setIsEnlarged(next);
    onOpenChange?.(next);
  };

  useEffect(() => {
    if (thumbCanvasRef.current) {
      renderStrokesToCanvas(thumbCanvasRef.current, topic.referenceStrokes);
    }
  }, [topic]);

  useEffect(() => {
    if (isEnlarged && modalCanvasRef.current) {
      renderStrokesToCanvas(modalCanvasRef.current, topic.referenceStrokes);
    }
  }, [isEnlarged, topic]);

  useEffect(() => {
    if (!isEnlarged) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsEnlarged(false);
        onOpenChange?.(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isEnlarged, onOpenChange]);

  return (
    <>
      <div className="flex flex-col bg-white border border-[var(--divider)] rounded-2xl p-2.5 sm:p-3">
        <div className="flex items-center justify-between gap-1.5 pb-2 mb-2 border-b border-[var(--divider)]">
          <span className="text-xs font-semibold text-[var(--ink)] truncate">
            기준 그림
          </span>
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label="기준 그림 크게 보기"
            className="min-w-[28px] min-h-[28px] px-1.5 flex items-center gap-1 text-[11px] font-medium text-[var(--ink-muted)] hover:text-[var(--ink)] rounded-md whitespace-nowrap shrink-0"
          >
            <Maximize2 className="w-3 h-3" aria-hidden="true" />
            {!compact && <span>크게 보기</span>}
          </button>
        </div>

        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={`${topic.title} 기준 그림 확대`}
          className="w-full aspect-[4/3] bg-white border border-[var(--divider)] rounded-xl overflow-hidden block hover:border-zinc-300 transition-colors"
        >
          <canvas
            ref={thumbCanvasRef}
            width={CANVAS_WIDTH}
            height={CANVAS_HEIGHT}
            className="w-full h-full block bg-white pointer-events-none select-none"
          />
        </button>
      </div>

      {isEnlarged && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${topic.title} 기준 그림 확대 보기`}
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[620px] bg-white border border-[var(--divider)] rounded-2xl shadow-xl p-4 sm:p-5 flex flex-col gap-3"
          >
            <div className="flex items-center justify-between gap-3 border-b border-[var(--divider)] pb-3">
              <div className="flex items-baseline gap-2">
                <span className="text-xs font-medium text-[var(--ink-muted)]">
                  기준 그림
                </span>
                <h3 className="font-display text-xl sm:text-2xl font-bold text-[var(--ink)]">
                  {topic.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="닫기"
                className="btn-transition min-w-[44px] min-h-[44px] px-3.5 bg-white hover:bg-zinc-50 border border-[var(--border-strong)] rounded-xl flex items-center justify-center gap-1.5 text-sm font-medium text-[var(--ink)]"
              >
                <X className="w-4 h-4" aria-hidden="true" />
                <span>닫기</span>
              </button>
            </div>

            <div className="w-full aspect-[4/3] bg-white border border-[var(--divider)] rounded-xl overflow-hidden">
              <canvas
                ref={modalCanvasRef}
                width={CANVAS_WIDTH}
                height={CANVAS_HEIGHT}
                className="w-full h-full block bg-white select-none"
              />
            </div>

            <p className="text-xs text-[var(--ink-muted)] text-center">
              대결 시간은 계속 흐르고 있어요. 바깥을 누르거나 닫기를 누르면 바로 돌아갑니다.
            </p>
          </div>
        </div>
      )}
    </>
  );
}
