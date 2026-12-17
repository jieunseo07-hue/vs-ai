import { useCallback, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { ArenaStage, type RoundOutcome } from './components/ArenaStage';
import { ResultStage } from './components/ResultStage';
import {
  drawFromTopicCycle,
  ROUND_DURATION_SECONDS,
  TOPICS,
  type DoodleTopic,
  type TopicId,
} from './data/topics';
import { isSoundMuted, setSoundMuted, unlockAudio } from './utils/sound';

type GamePhase = 'READY' | 'PLAYING' | 'RESULT';

function nextSeed(): number {
  return (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
}

export default function App() {
  const [phase, setPhase] = useState<GamePhase>('READY');
  const topicQueueRef = useRef<TopicId[]>([]);
  const [previousTopicId, setPreviousTopicId] = useState<TopicId | null>(null);
  const [activeTopic, setActiveTopic] = useState<DoodleTopic>(() => TOPICS[0]);
  const [rivalSeed, setRivalSeed] = useState<number>(() => nextSeed());
  const [roundKey, setRoundKey] = useState<number>(1);
  const [outcome, setOutcome] = useState<RoundOutcome | null>(null);
  const [isMuted, setIsMuted] = useState<boolean>(() => isSoundMuted());

  const handleToggleSound = () => {
    unlockAudio();
    const nextMuted = !isMuted;
    setSoundMuted(nextMuted);
    setIsMuted(nextMuted);
  };

  const startNextRound = useCallback((avoidId: TopicId | null) => {
    const { topic: nextTopic, remainingIds } = drawFromTopicCycle(
      topicQueueRef.current,
      avoidId,
    );
    topicQueueRef.current = remainingIds;
    setPreviousTopicId(avoidId);
    setActiveTopic(nextTopic);
    setRivalSeed(nextSeed());
    setOutcome(null);
    setRoundKey((k) => k + 1);
    setPhase('PLAYING');
  }, []);

  const handleStartGame = () => {
    unlockAudio();
    startNextRound(previousTopicId);
  };

  const handleRoundComplete = useCallback((result: RoundOutcome) => {
    setPreviousTopicId(result.topic.id);
    setOutcome(result);
    setPhase('RESULT');
  }, []);

  const handleRematch = useCallback(() => {
    unlockAudio();
    const lastId = outcome?.topic.id ?? activeTopic.id;
    startNextRound(lastId);
  }, [outcome, activeTopic.id, startNextRound]);

  return (
    <div className="min-h-screen flex flex-col bg-white text-[var(--ink)] overflow-x-hidden">
      {/* Clean Single Wordmark Header + Compact Sound Toggle */}
      <header className="w-full border-b border-[var(--divider)] bg-white">
        <div className="w-full max-w-[1280px] mx-auto px-4 sm:px-6 h-14 min-[1000px]:h-14 flex items-center justify-between gap-3">
          <div className="font-display text-2xl sm:text-[26px] font-extrabold tracking-tight leading-none select-none">
            <span className="text-[var(--ink)]">VS </span>
            <span className="rainbow-ai-text">AI</span>
          </div>

          <button
            type="button"
            onClick={handleToggleSound}
            aria-pressed={isMuted}
            aria-label={isMuted ? '소리 켜기' : '음소거'}
            className="btn-transition min-h-[38px] px-3 py-1.5 bg-white hover:bg-zinc-50 border border-[var(--divider)] rounded-xl text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--ink)] flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            {isMuted ? (
              <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{isMuted ? '음소거' : '소리 켜짐'}</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 py-4 sm:py-6 min-[1000px]:py-4 flex flex-col">
        {phase === 'READY' && (
          <section
            aria-label="게임 시작"
            className="flex-1 flex flex-col items-center justify-center text-center py-12 sm:py-24"
          >
            <div className="max-w-xl mx-auto flex flex-col items-center gap-8">
              <h1 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-bold leading-[1.28] text-[var(--ink)] text-balance">
                제시어를 보고 {ROUND_DURATION_SECONDS}초 안에 기준 그림과 가장 닮게 그려보세요.
              </h1>

              <button
                type="button"
                onClick={handleStartGame}
                className="btn-transition min-h-[54px] px-10 py-3.5 bg-[var(--ink)] text-white hover:bg-zinc-800 font-semibold text-base sm:text-lg rounded-xl whitespace-nowrap shrink-0"
              >
                대결 시작
              </button>
            </div>
          </section>
        )}

        {phase === 'PLAYING' && (
          <ArenaStage
            topic={activeTopic}
            rivalSeed={rivalSeed}
            roundKey={roundKey}
            isMuted={isMuted}
            onRoundComplete={handleRoundComplete}
          />
        )}

        {phase === 'RESULT' && outcome && (
          <ResultStage outcome={outcome} roundKey={roundKey} onRematch={handleRematch} />
        )}
      </main>
    </div>
  );
}
