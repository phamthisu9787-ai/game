import React, { useEffect, useRef, useState } from 'react';
import { Swords, Sparkles } from 'lucide-react';
import { PreloadProgress, runGameAssetPreload } from '../game/preloader';

interface LoadingScreenProps {
  onComplete: () => void;
}

export const LoadingScreen: React.FC<LoadingScreenProps> = ({ onComplete }) => {
  const [progress, setProgress] = useState<PreloadProgress>({
    percent: 4,
    loaded: 0,
    total: 100,
    stageLabel: 'Đang khởi tạo đấu trường...',
    done: false,
  });
  const [fadingOut, setFadingOut] = useState(false);
  const completedRef = useRef(false);
  const finishingRef = useRef(false);
  const signalRef = useRef<{ cancelled: boolean }>({ cancelled: false });
  // Luôn giữ callback mới nhất trong ref: App tạo hàm mới ở mỗi lần render,
  // nếu đưa thẳng vào dependency thì effect bị chạy lại và làm mất timer hoàn tất.
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const timersRef = useRef<{
    hold: ReturnType<typeof setTimeout> | null;
    fade: ReturnType<typeof setTimeout> | null;
    safety: ReturnType<typeof setTimeout> | null;
  }>({ hold: null, fade: null, safety: null });

  const finishWithFade = (fadeDelayMs = 680) => {
    if (finishingRef.current) return;
    finishingRef.current = true;
    setFadingOut(true);
    if (timersRef.current.fade) clearTimeout(timersRef.current.fade);
    timersRef.current.fade = setTimeout(() => {
      onCompleteRef.current();
    }, fadeDelayMs);
  };

  const handleSkip = () => {
    if (finishingRef.current) return;
    completedRef.current = true;
    signalRef.current.cancelled = true;
    if (timersRef.current.hold) {
      clearTimeout(timersRef.current.hold);
      timersRef.current.hold = null;
    }
    finishWithFade(280);
  };

  // Chỉ chạy đúng một lần khi mount.
  useEffect(() => {
    const signal = { cancelled: false };
    signalRef.current = signal;
    completedRef.current = false;
    finishingRef.current = false;
    const startedAt = performance.now();
    const MIN_VISIBLE_MS = 750;
    const SAFETY_TIMEOUT_MS = 6000;

    const scheduleFinish = () => {
      if (completedRef.current) return;
      completedRef.current = true;
      const elapsed = performance.now() - startedAt;
      const remain = Math.max(200, MIN_VISIBLE_MS - elapsed);
      timersRef.current.hold = setTimeout(() => {
        if (signal.cancelled) return;
        finishWithFade(680);
      }, remain);
    };

    // Lưới an toàn: dù preload lỗi/treo thì sau 6 giây vẫn tự vào game.
    timersRef.current.safety = setTimeout(() => {
      if (finishingRef.current) return;
      signal.cancelled = true;
      if (timersRef.current.hold) {
        clearTimeout(timersRef.current.hold);
        timersRef.current.hold = null;
      }
      finishWithFade(280);
    }, SAFETY_TIMEOUT_MS);

    runGameAssetPreload((next) => {
      if (signal.cancelled) return;
      const safePct = Number.isFinite(next.percent)
        ? Math.max(0, Math.min(100, Math.round(next.percent)))
        : 100;
      setProgress({
        ...next,
        percent: safePct,
      });
      if (next.done) scheduleFinish();
    }, signal).catch(() => {
      if (signal.cancelled) return;
      completedRef.current = true;
      finishWithFade(280);
    });

    return () => {
      signal.cancelled = true;
      if (timersRef.current.hold) clearTimeout(timersRef.current.hold);
      if (timersRef.current.fade) clearTimeout(timersRef.current.fade);
      if (timersRef.current.safety) clearTimeout(timersRef.current.safety);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      className={`fixed inset-0 z-[120] bg-[#070910] flex flex-col items-center justify-center p-6 transition-all duration-700 ease-out ${
        fadingOut
          ? 'opacity-0 scale-[1.03] pointer-events-none'
          : 'opacity-100 scale-100'
      }`}
    >
      {/* Ambient Background Glow */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[520px] h-[520px] rounded-full bg-amber-500/10 blur-[110px]" />
        <div className="absolute top-1/3 left-1/3 w-[320px] h-[320px] rounded-full bg-red-600/10 blur-[90px]" />
      </div>

      <div className="relative z-10 w-full max-w-md flex flex-col items-center text-center space-y-7">
        {/* Emblem Crest */}
        <div className="relative">
          <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-amber-500/20 via-red-600/20 to-slate-900 border border-amber-400/50 flex items-center justify-center shadow-2xl shadow-amber-500/15">
            <Swords className="w-10 h-10 text-amber-400" />
          </div>
          <div className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-lg bg-amber-500 text-slate-950 flex items-center justify-center shadow-md">
            <Sparkles className="w-3.5 h-3.5" />
          </div>
        </div>

        {/* Title */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-mono-num font-bold uppercase tracking-[0.28em] text-amber-400/90">
            2D ARENA FIGHTER
          </div>
          <h1 className="font-display text-4xl sm:text-5xl font-extrabold italic uppercase tracking-wider text-white drop-shadow-[0_4px_24px_rgba(245,158,11,0.28)]">
            FRX <span className="text-amber-400">BATTLEGROUNDS</span>
          </h1>
          <p className="text-xs text-slate-400">
            Đang tải sẵn toàn bộ chiến binh, trang phục &amp; hiệu ứng sàn đấu...
          </p>
        </div>

        {/* Smooth Progress Bar */}
        <div className="w-full space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-300 font-medium truncate pr-3">
              {progress.stageLabel}
            </span>
            <span className="font-mono-num font-extrabold text-amber-300 shrink-0">
              {progress.percent}%
            </span>
          </div>

          <div className="w-full h-3 rounded-full bg-[#121624] border border-slate-800 overflow-hidden p-0.5 shadow-inner">
            <div
              className="h-full rounded-full bg-gradient-to-r from-red-500 via-amber-400 to-yellow-300 transition-[width] duration-150 ease-out shadow-[0_0_16px_rgba(251,191,36,0.55)]"
              style={{ width: `${progress.percent}%` }}
            />
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <div className="text-[11px] font-mono-num text-slate-500 text-left">
              {progress.done
                ? 'Sẵn sàng!'
                : `Tài nguyên đã nạp: ${progress.loaded}/${progress.total}`}
            </div>
            {!progress.done && !fadingOut && (
              <button
                type="button"
                onClick={handleSkip}
                className="px-3 py-1.5 rounded-lg bg-slate-800/90 hover:bg-amber-500/20 border border-slate-600 hover:border-amber-400/70 text-[11px] font-bold uppercase tracking-wider text-slate-200 hover:text-amber-300 transition-colors shrink-0 cursor-pointer"
              >
                Bỏ qua →
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
