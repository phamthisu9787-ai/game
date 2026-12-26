import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronRight,
  Coins,
  Flame,
  GraduationCap,
  Shield,
  Sparkles,
  Swords,
  X,
  Zap,
} from 'lucide-react';
import { soundEngine } from '../game/audio';
import { formatKeyCode } from '../game/storage';
import { GameSettings, HudSnapshot, TrainingDummyBehavior } from '../game/types';

export const TUTORIAL_REWARD_COINS = 300;

interface PracticeTutorialHudProps {
  hud: HudSnapshot;
  settings: GameSettings;
  alreadyCompleted: boolean;
  onFillRage: () => void;
  onSetDummyBehavior: (behavior: TrainingDummyBehavior) => void;
  onResetPositions: () => void;
  onComplete: (rewardCoins: number) => void;
  onExitMenu: () => void;
}

type LessonId = 'move' | 'block' | 'combo' | 'rage' | 'burst';

interface LessonMeta {
  id: LessonId;
  step: number;
  shortTitle: string;
  title: string;
  accent: string;
  icon: React.ReactNode;
}

export const PracticeTutorialHud: React.FC<PracticeTutorialHudProps> = ({
  hud,
  settings,
  alreadyCompleted,
  onFillRage,
  onSetDummyBehavior,
  onResetPositions,
  onComplete,
  onExitMenu,
}) => {
  const k = settings.p1Keys;

  const lessons: LessonMeta[] = [
    {
      id: 'move',
      step: 1,
      shortTitle: 'Di chuyển',
      title: 'Di chuyển & Nhảy với Doraemon',
      accent: '#38BDF8',
      icon: <ChevronRight className="w-4 h-4" />,
    },
    {
      id: 'block',
      step: 2,
      shortTitle: 'Đỡ',
      title: 'Giữ khiên Đỡ đòn (Block)',
      accent: '#60A5FA',
      icon: <Shield className="w-4 h-4" />,
    },
    {
      id: 'combo',
      step: 3,
      shortTitle: 'Combo',
      title: 'Đánh Combo 3 đòn lên Dummy',
      accent: '#F59E0B',
      icon: <Swords className="w-4 h-4" />,
    },
    {
      id: 'rage',
      step: 4,
      shortTitle: 'Nộ',
      title: 'Kích hoạt Nộ (Rage)',
      accent: '#F43F5E',
      icon: <Flame className="w-4 h-4" />,
    },
    {
      id: 'burst',
      step: 5,
      shortTitle: 'Burst',
      title: 'Tung Burst phá vây',
      accent: '#C084FC',
      icon: <Zap className="w-4 h-4" />,
    },
  ];

  const [lessonIdx, setLessonIdx] = useState(0);
  const [progress, setProgress] = useState(0); // 0..1
  const [completedAll, setCompletedAll] = useState(false);
  const [rewardGranted, setRewardGranted] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  const startPosRef = useRef<{ x: number; y: number } | null>(null);
  const maxDistRef = useRef(0);
  const blockAccumMsRef = useRef(0);
  const lastCheckAtRef = useRef<number>(Date.now());
  const lastRageFillRef = useRef<number>(0);
  const completingLessonRef = useRef(false);
  const preparedLessonRef = useRef<number>(-1);
  const onFillRageRef = useRef(onFillRage);
  onFillRageRef.current = onFillRage;
  const onSetDummyBehaviorRef = useRef(onSetDummyBehavior);
  onSetDummyBehaviorRef.current = onSetDummyBehavior;
  const onResetPositionsRef = useRef(onResetPositions);
  onResetPositionsRef.current = onResetPositions;
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const current = lessons[lessonIdx];

  // Prepare each lesson inside the real Practice Arena
  useEffect(() => {
    if (completedAll || preparedLessonRef.current === lessonIdx) return;
    preparedLessonRef.current = lessonIdx;
    completingLessonRef.current = false;
    setProgress(0);
    maxDistRef.current = 0;
    blockAccumMsRef.current = 0;
    startPosRef.current = null;
    lastCheckAtRef.current = Date.now();

    if (lessonIdx === 0) {
      onSetDummyBehaviorRef.current('idle');
    } else if (lessonIdx === 1) {
      onSetDummyBehaviorRef.current('attack_spam');
    } else if (lessonIdx === 2) {
      onSetDummyBehaviorRef.current('idle');
      onResetPositionsRef.current();
    } else if (lessonIdx === 3) {
      onSetDummyBehaviorRef.current('idle');
      onFillRageRef.current();
    } else if (lessonIdx === 4) {
      onSetDummyBehaviorRef.current('idle');
      onFillRageRef.current();
    }
  }, [lessonIdx, completedAll]);

  // Real-time progress tracking directly from engine HUD state
  useEffect(() => {
    if (completedAll || completingLessonRef.current) return;
    const p1 = hud.p1;
    const now = Date.now();
    const dtMs = Math.min(250, Math.max(0, now - lastCheckAtRef.current));
    lastCheckAtRef.current = now;

    const finishLesson = () => {
      if (completingLessonRef.current) return;
      completingLessonRef.current = true;
      setProgress(1);
      soundEngine.playSfx('buy');
      window.setTimeout(() => {
        if (lessonIdx < lessons.length - 1) {
          setLessonIdx((i) => i + 1);
        } else {
          setCompletedAll(true);
          onSetDummyBehaviorRef.current('idle');
          if (!alreadyCompleted && !rewardGranted) {
            setRewardGranted(true);
            onCompleteRef.current(TUTORIAL_REWARD_COINS);
          }
        }
      }, 650);
    };

    if (current.id === 'move') {
      const px = p1.x ?? 0;
      const py = p1.y ?? 0;
      if (!startPosRef.current && (px !== 0 || py !== 0)) {
        startPosRef.current = { x: px, y: py };
      }
      if (startPosRef.current) {
        const dx = Math.abs(px - startPosRef.current.x);
        const dy = Math.abs(py - startPosRef.current.y);
        maxDistRef.current = Math.max(maxDistRef.current, dx, dy * 2.2);
        const ratio = Math.min(1, maxDistRef.current / 160);
        setProgress(ratio);
        if (ratio >= 1) finishLesson();
      }
    } else if (current.id === 'block') {
      if (p1.isBlocking) {
        blockAccumMsRef.current += Math.max(dtMs, 35);
        const ratio = Math.min(1, blockAccumMsRef.current / 450);
        setProgress(ratio);
        if (ratio >= 1) finishLesson();
      }
    } else if (current.id === 'combo') {
      const hits = p1.comboCount || 0;
      setProgress((prev) => Math.max(prev, Math.min(1, hits / 3)));
      if (hits >= 3) finishLesson();
    } else if (current.id === 'rage') {
      if (p1.rage < 95 && !p1.isRageActive && now - lastRageFillRef.current > 800) {
        lastRageFillRef.current = now;
        onFillRageRef.current();
      }
      if (p1.isRageActive) {
        finishLesson();
      }
    } else if (current.id === 'burst') {
      if (
        !p1.burstActive &&
        (p1.isRageActive ? p1.rage < 28 : p1.rage < 55) &&
        now - lastRageFillRef.current > 800
      ) {
        lastRageFillRef.current = now;
        onFillRageRef.current();
      }
      if (p1.burstActive) {
        finishLesson();
      }
    }
  }, [hud, current.id, lessonIdx, lessons.length, completedAll, alreadyCompleted, rewardGranted]);

  if (dismissed) return null;

  const instructionText = (() => {
    if (current.id === 'move') {
      return `Nhấn ${formatKeyCode(k.left)} / ${formatKeyCode(k.right)} / ${formatKeyCode(k.up)} hoặc Joystick để điều khiển Doraemon di chuyển.`;
    }
    if (current.id === 'block') {
      return `Giữ ${formatKeyCode(k.block)} (hoặc nút Khiên) để Doraemon đỡ đòn từ Dummy.`;
    }
    if (current.id === 'combo') {
      return `Lại gần Dummy và đánh liên tiếp 3 đòn (${formatKeyCode(k.attack)} hoặc kỹ năng ${formatKeyCode(k.skill1)}/${formatKeyCode(k.skill2)}/${formatKeyCode(k.skill3)}).`;
    }
    if (current.id === 'rage') {
      return `Nộ đã đầy 100%! Nhấn ${formatKeyCode(k.rage)} (hoặc nút Nộ) để kích hoạt trạng thái Nộ.`;
    }
    return `Nhấn ${formatKeyCode(k.burst)} (hoặc nút Burst) để tung sóng đẩy lùi & làm choáng đối thủ!`;
  })();

  if (completedAll) {
    return (
      <div className="pointer-events-auto fixed top-20 sm:top-24 left-1/2 -translate-x-1/2 z-30 w-[92vw] max-w-md rounded-2xl border-2 border-emerald-400/80 bg-[#0F172A]/95 backdrop-blur-md shadow-2xl shadow-emerald-950/60 p-4 text-center space-y-3">
        <div className="flex items-center justify-center gap-2 text-emerald-300 font-display text-2xl font-extrabold uppercase">
          <CheckCircle2 className="w-6 h-6 shrink-0" />
          Hoàn thành hướng dẫn!
        </div>
        <p className="text-xs sm:text-sm text-slate-200 leading-snug">
          Bạn đã làm chủ 5 kỹ năng cơ bản với <strong>Doraemon</strong> ngay trong phòng tập.
        </p>
        {rewardGranted ? (
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/20 border border-amber-400/60 text-amber-200 font-bold text-sm">
            <Sparkles className="w-4 h-4 text-amber-400" />
            +{TUTORIAL_REWARD_COINS} Xu đã được cộng!
          </div>
        ) : (
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 text-xs font-semibold">
            Đã nhận thưởng +300 Xu trước đó.
          </div>
        )}
        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              soundEngine.playSfx('click');
              setDismissed(true);
            }}
            className="flex-1 min-h-[40px] rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs sm:text-sm font-bold"
          >
            Luyện tập tiếp
          </button>
          <button
            type="button"
            onClick={() => {
              soundEngine.playSfx('click');
              onExitMenu();
            }}
            className="flex-1 min-h-[40px] rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-bold uppercase"
          >
            Về Menu
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="pointer-events-auto fixed top-14 sm:top-16 left-1/2 -translate-x-1/2 z-20 w-[94vw] max-w-lg rounded-xl border border-slate-700/90 bg-[#0D1322]/88 backdrop-blur-md shadow-xl px-3 py-2.5 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0"
            style={{
              backgroundColor: `${current.accent}25`,
              color: current.accent,
              border: `1px solid ${current.accent}66`,
            }}
          >
            {current.icon}
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap leading-none">
              <span className="font-display text-sm sm:text-base font-extrabold uppercase text-white truncate">
                Bài {current.step}/5: {current.title}
              </span>
              {!alreadyCompleted && (
                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-amber-300 font-mono-num text-[9px] font-bold shrink-0">
                  <Coins className="w-2.5 h-2.5" />+{TUTORIAL_REWARD_COINS}
                </span>
              )}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 shrink-0"
          title="Ẩn bảng hướng dẫn"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Step pills */}
      <div className="grid grid-cols-5 gap-1">
        {lessons.map((l, idx) => {
          const done = idx < lessonIdx;
          const active = idx === lessonIdx;
          return (
            <button
              key={l.id}
              type="button"
              onClick={() => setLessonIdx(idx)}
              className={`py-1 rounded text-[10px] font-bold truncate border transition-colors ${
                done
                  ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300'
                  : active
                    ? 'bg-sky-500/25 border-sky-400 text-white'
                    : 'bg-[#090D18] border-slate-800 text-slate-500 hover:text-slate-300'
              }`}
            >
              {done ? '✓ ' : ''}
              {l.shortTitle}
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-2 text-xs text-slate-100 leading-snug">
        <GraduationCap className="w-3.5 h-3.5 text-sky-400 shrink-0" />
        <span className="flex-1 min-w-0">{instructionText}</span>
        {current.id === 'combo' && (
          <span className="font-mono-num text-[11px] font-extrabold text-amber-300 shrink-0">
            {Math.min(3, hud.p1.comboCount || 0)}/3
          </span>
        )}
      </div>

      <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-150"
          style={{
            width: `${Math.max(5, Math.round(progress * 100))}%`,
            backgroundColor: current.accent,
          }}
        />
      </div>
    </div>
  );
};
