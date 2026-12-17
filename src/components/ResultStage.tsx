import type { CSSProperties } from 'react';
import { RotateCcw } from 'lucide-react';
import type { RoundOutcome } from './ArenaStage';

interface ResultStageProps {
  outcome: RoundOutcome;
  roundKey?: number;
  onRematch: () => void;
}

interface ConfettiSpec {
  left: string;
  tx: string;
  ty: string;
  rot: string;
  delay: string;
  w: number;
  h: number;
  color: string;
}

const CONFETTI_PIECES: ConfettiSpec[] = [
  { left: '12%', tx: '-34px', ty: '-44px', rot: '-110deg', delay: '0ms', w: 7, h: 4, color: '#f0485e' },
  { left: '18%', tx: '-22px', ty: '-62px', rot: '95deg', delay: '35ms', w: 5, h: 5, color: '#eab308' },
  { left: '25%', tx: '-18px', ty: '-52px', rot: '-75deg', delay: '60ms', w: 8, h: 4, color: '#3b82f6' },
  { left: '32%', tx: '-10px', ty: '-72px', rot: '130deg', delay: '20ms', w: 6, h: 4, color: '#10b981' },
  { left: '39%', tx: '-8px', ty: '-58px', rot: '-90deg', delay: '80ms', w: 5, h: 5, color: '#f97316' },
  { left: '46%', tx: '-4px', ty: '-76px', rot: '145deg', delay: '15ms', w: 7, h: 4, color: '#8b5cf6' },
  { left: '52%', tx: '6px', ty: '-70px', rot: '-135deg', delay: '45ms', w: 5, h: 5, color: '#f0485e' },
  { left: '58%', tx: '10px', ty: '-60px', rot: '85deg', delay: '90ms', w: 8, h: 4, color: '#eab308' },
  { left: '64%', tx: '14px', ty: '-74px', rot: '-105deg', delay: '25ms', w: 6, h: 4, color: '#10b981' },
  { left: '70%', tx: '20px', ty: '-54px', rot: '115deg', delay: '70ms', w: 5, h: 5, color: '#3b82f6' },
  { left: '76%', tx: '26px', ty: '-66px', rot: '-80deg', delay: '40ms', w: 7, h: 4, color: '#f97316' },
  { left: '82%', tx: '30px', ty: '-48px', rot: '125deg', delay: '10ms', w: 6, h: 4, color: '#8b5cf6' },
  { left: '88%', tx: '36px', ty: '-40px', rot: '-115deg', delay: '55ms', w: 5, h: 5, color: '#111113' },
  { left: '28%', tx: '-26px', ty: '-36px', rot: '70deg', delay: '110ms', w: 6, h: 4, color: '#111113' },
  { left: '50%', tx: '2px', ty: '-50px', rot: '-65deg', delay: '100ms', w: 7, h: 4, color: '#3b82f6' },
  { left: '72%', tx: '28px', ty: '-34px', rot: '95deg', delay: '115ms', w: 6, h: 4, color: '#f0485e' },
];

export function ResultStage({ outcome, roundKey = 0, onRematch }: ResultStageProps) {
  const {
    topic,
    referenceDataUrl,
    playerDataUrl,
    rivalDataUrl,
    playerScore,
    rivalScore,
    playerHasInk,
    elapsedMs,
  } = outcome;

  const isDraw = playerScore === rivalScore;
  const playerWon = playerScore > rivalScore;
  const elapsedSeconds = (elapsedMs / 1000).toFixed(0);

  const headline = isDraw
    ? '무승부!'
    : playerWon
      ? '나의 승리!'
      : 'AI 상대의 승리!';

  return (
    <section aria-label="대결 결과" className="w-full flex flex-col gap-5 sm:gap-6">
      {/* Verdict Banner + Fast Rematch */}
      <div className="p-5 sm:p-6 bg-white border border-[var(--divider)] rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-[var(--ink-muted)] font-medium">
            <span>제시어 {topic.title}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-num">{elapsedSeconds}초</span>
          </div>
          <h2 className="font-display text-3xl sm:text-4xl font-bold text-[var(--ink)]">
            {headline}
          </h2>
          <p className="text-sm sm:text-base text-[var(--ink-muted)]">
            내 유사도 <strong className="tabular-num text-[var(--ink)]">{playerScore}%</strong>
            <span className="mx-2" aria-hidden="true">·</span>
            AI 상대 유사도 <strong className="tabular-num text-[var(--ink)]">{rivalScore}%</strong>
          </p>
        </div>

        <button
          type="button"
          onClick={onRematch}
          className="btn-transition min-h-[50px] px-7 py-3 bg-[var(--ink)] text-white hover:bg-zinc-800 font-semibold text-base rounded-xl flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-4 h-4" aria-hidden="true" />
          <span>다시 대결</span>
        </button>
      </div>

      {/* Three-Card Comparison: Reference + Player + AI Rival */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
        {/* Reference Card */}
        <article className="flex flex-col p-3.5 bg-white border border-[var(--divider)] rounded-2xl">
          <div className="flex items-center justify-between gap-2 pb-2.5 mb-3 border-b border-[var(--divider)]">
            <span className="text-sm font-semibold text-[var(--ink)]">기준 그림</span>
            <span className="tabular-num text-xs font-medium text-[var(--ink-muted)]">
              100% 기준
            </span>
          </div>
          <div className="w-full aspect-[4/3] bg-white border border-[var(--divider)] rounded-xl overflow-hidden">
            <img
              src={referenceDataUrl}
              alt={`${topic.title} 기준 그림`}
              className="w-full h-full object-contain bg-white select-none"
            />
          </div>
        </article>

        {/* Player Card */}
        <article
          data-testid="player-result-card"
          className={`relative flex flex-col p-3.5 bg-white rounded-2xl ${
            playerWon
              ? 'border-2 border-[var(--ink)]'
              : 'border border-[var(--divider)]'
          }`}
        >
          {playerWon && (
            <div
              key={`burst-${roundKey}`}
              data-testid="player-win-confetti"
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 -top-1.5 h-0 z-10 overflow-visible"
            >
              {CONFETTI_PIECES.map((piece, idx) => (
                <span
                  key={idx}
                  className="player-confetti-piece rounded-[2px]"
                  style={
                    {
                      left: piece.left,
                      width: `${piece.w}px`,
                      height: `${piece.h}px`,
                      backgroundColor: piece.color,
                      '--tx': piece.tx,
                      '--ty': piece.ty,
                      '--rot': piece.rot,
                      '--delay': piece.delay,
                    } as CSSProperties
                  }
                />
              ))}
              <div className="player-static-win-accent items-center justify-center gap-1.5 -mt-1">
                <span className="w-1.5 h-1.5 rounded-full bg-[#f0485e]" />
                <span className="w-1.5 h-1.5 rounded-full bg-[#eab308]" />
                <span className="w-1.5 h-1.5 rounded-full bg-[#10b981]" />
                <span className="w-1.5 h-1.5 rounded-full bg-[#3b82f6]" />
                <span className="w-1.5 h-1.5 rounded-full bg-[#8b5cf6]" />
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pb-2.5 mb-3 border-b border-[var(--divider)]">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-sm font-semibold text-[var(--ink)] truncate">내 그림</span>
              {playerWon && (
                <span className="text-xs font-semibold text-[var(--ink)] shrink-0">
                  · 승자
                </span>
              )}
              {isDraw && (
                <span className="text-xs font-medium text-[var(--ink-muted)] shrink-0">
                  · 무승부
                </span>
              )}
            </div>
            <span className="tabular-num text-lg font-bold text-[var(--ink)] shrink-0">
              {playerScore}%
            </span>
          </div>
          <div className="w-full aspect-[4/3] bg-white border border-[var(--divider)] rounded-xl overflow-hidden flex items-center justify-center">
            {!playerHasInk && playerScore === 0 ? (
              <span className="text-xs font-medium text-[var(--ink-muted)]">
                그려진 획 없음 (0%)
              </span>
            ) : (
              <img
                src={playerDataUrl}
                alt={`내가 그린 ${topic.title} 그림`}
                className="w-full h-full object-contain bg-white select-none"
              />
            )}
          </div>
        </article>

        {/* AI Rival Card */}
        <article
          data-testid="rival-result-card"
          className={`flex flex-col p-3.5 bg-white rounded-2xl ${
            !isDraw && !playerWon
              ? 'border-2 border-[var(--ink)]'
              : 'border border-[var(--divider)]'
          }`}
        >
          <div className="flex items-center justify-between gap-2 pb-2.5 mb-3 border-b border-[var(--divider)]">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-sm font-semibold text-[var(--ink)] truncate">AI 상대 그림</span>
              {!isDraw && !playerWon && (
                <span className="text-xs font-semibold text-[var(--ink)] shrink-0">
                  · 승자
                </span>
              )}
              {isDraw && (
                <span className="text-xs font-medium text-[var(--ink-muted)] shrink-0">
                  · 무승부
                </span>
              )}
            </div>
            <span className="tabular-num text-lg font-bold text-[var(--ink)] shrink-0">
              {rivalScore}%
            </span>
          </div>
          <div className="w-full aspect-[4/3] bg-white border border-[var(--divider)] rounded-xl overflow-hidden">
            <img
              src={rivalDataUrl}
              alt={`AI 상대가 그린 ${topic.title} 그림`}
              className="w-full h-full object-contain bg-white select-none"
            />
          </div>
        </article>
      </div>
    </section>
  );
}
