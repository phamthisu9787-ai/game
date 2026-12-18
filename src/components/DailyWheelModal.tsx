import React, { useEffect, useRef, useState } from 'react';
import { X, RotateCw, Coins, Gift, Clock, CheckCircle2, Trophy, Zap } from 'lucide-react';
import { soundEngine } from '../game/audio';
import {
  canSpinDailyWheel,
  formatCountdownMs,
  getMsUntilNextDailyReset,
  rollDailyWheelSegment,
  TOTAL_WHEEL_WEIGHT,
  WHEEL_SEGMENTS,
  WheelSegmentDef,
} from '../game/dailyWheel';
import { DailyWheelState } from '../game/types';

export interface DailyWheelOutcome {
  headline: string;
  detail: string;
  isJackpot: boolean;
}

interface DailyWheelModalProps {
  coins: number;
  dailyWheel?: DailyWheelState;
  x2CoinBoost?: boolean;
  onSpinComplete: (segment: WheelSegmentDef) => DailyWheelOutcome;
  onClose: () => void;
}

export const DailyWheelModal: React.FC<DailyWheelModalProps> = ({
  coins,
  dailyWheel,
  x2CoinBoost = false,
  onSpinComplete,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rotationRef = useRef<number>(-Math.PI / 2);
  const pointerKickRef = useRef<number>(0);
  const rafRef = useRef<number>(0);
  const onSpinCompleteRef = useRef(onSpinComplete);
  onSpinCompleteRef.current = onSpinComplete;

  const [isSpinning, setIsSpinning] = useState(false);
  const [outcome, setOutcome] = useState<DailyWheelOutcome | null>(null);
  const [landedIndex, setLandedIndex] = useState<number | null>(null);
  const [countdownMs, setCountdownMs] = useState<number>(() => getMsUntilNextDailyReset());

  const availableToday = canSpinDailyWheel(dailyWheel);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setCountdownMs(getMsUntilNextDailyReset());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const drawWheel = (angle: number, kick: number, highlightIndex: number | null) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const size = 360;
    if (canvas.width !== size * dpr || canvas.height !== size * dpr) {
      canvas.width = size * dpr;
      canvas.height = size * dpr;
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, size, size);

    const cx = size / 2;
    const cy = size / 2;
    const outerRadius = 158;
    const wheelRadius = 144;
    const count = WHEEL_SEGMENTS.length;
    const sliceAngle = (Math.PI * 2) / count;

    // Outer metallic rim
    const rimGrad = ctx.createRadialGradient(cx, cy, wheelRadius - 6, cx, cy, outerRadius);
    rimGrad.addColorStop(0, '#1E293B');
    rimGrad.addColorStop(0.65, '#334155');
    rimGrad.addColorStop(1, '#0F172A');
    ctx.beginPath();
    ctx.arc(cx, cy, outerRadius, 0, Math.PI * 2);
    ctx.fillStyle = rimGrad;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#F59E0B';
    ctx.stroke();

    // Rotating slices
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);

    for (let i = 0; i < count; i++) {
      const seg = WHEEL_SEGMENTS[i];
      const start = i * sliceAngle - sliceAngle / 2;
      const end = start + sliceAngle;
      const isWinner = highlightIndex === i;

      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, wheelRadius, start, end);
      ctx.closePath();
      ctx.fillStyle = seg.sliceColor;
      ctx.fill();

      if (isWinner) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.fill();
      }

      ctx.lineWidth = 2;
      ctx.strokeStyle = isWinner ? '#FDE047' : '#0B0D14';
      ctx.stroke();

      // Colored outer arc strip per wedge
      ctx.beginPath();
      ctx.arc(0, 0, wheelRadius - 5, start + 0.03, end - 0.03);
      ctx.lineWidth = 5;
      ctx.strokeStyle = seg.accentColor;
      ctx.stroke();

      // Wedge label
      ctx.save();
      ctx.rotate(i * sliceAngle);
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = seg.textColor;
      ctx.font = '700 13px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(seg.shortLabel, wheelRadius - 18, -7);

      ctx.fillStyle = seg.accentColor;
      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.fillText(`${Math.round((seg.weight / TOTAL_WHEEL_WEIGHT) * 100)}%`, wheelRadius - 18, 9);
      ctx.restore();
    }

    // Metallic rim pins at wedge borders
    for (let i = 0; i < count; i++) {
      const pinAngle = i * sliceAngle - sliceAngle / 2;
      const px = Math.cos(pinAngle) * (wheelRadius + 6);
      const py = Math.sin(pinAngle) * (wheelRadius + 6);
      ctx.beginPath();
      ctx.arc(px, py, 3.8, 0, Math.PI * 2);
      ctx.fillStyle = '#FBBF24';
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = '#0F172A';
      ctx.stroke();
    }

    ctx.restore();

    // Center hub cap
    ctx.beginPath();
    ctx.arc(cx, cy, 30, 0, Math.PI * 2);
    ctx.fillStyle = '#0F172A';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#F59E0B';
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#FEF3C7';
    ctx.font = '800 13px "Barlow Condensed", sans-serif';
    ctx.fillText('FRX', cx, cy - 5);
    ctx.fillStyle = '#F59E0B';
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.fillText('DAILY', cx, cy + 8);

    // Top stationary pointer (flicks slightly on pin pass)
    ctx.save();
    ctx.translate(cx, cy - outerRadius + 2);
    ctx.rotate(-kick * 0.28);
    ctx.beginPath();
    ctx.moveTo(0, 22);
    ctx.lineTo(-12, -8);
    ctx.lineTo(12, -8);
    ctx.closePath();
    ctx.fillStyle = '#EF4444';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#FEF08A';
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  };

  useEffect(() => {
    drawWheel(rotationRef.current, pointerKickRef.current, landedIndex);
  }, [landedIndex]);

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const handleSpin = () => {
    if (isSpinning || !availableToday) return;
    soundEngine.unlock();
    soundEngine.playSfx('click');

    const { index, segment } = rollDailyWheelSegment();
    const sliceAngle = (Math.PI * 2) / WHEEL_SEGMENTS.length;
    const jitter = (Math.random() - 0.5) * sliceAngle * 0.55;

    // Top pointer sits at -PI/2; segment center i is drawn at rotation + i * sliceAngle
    const desiredMod = ((-Math.PI / 2 - index * sliceAngle + jitter) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
    const startRot = rotationRef.current;
    const startMod = ((startRot % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    let forwardDelta = desiredMod - startMod;
    if (forwardDelta <= 0) forwardDelta += Math.PI * 2;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const fullTurns = prefersReducedMotion ? 1 : 6;
    const durationMs = prefersReducedMotion ? 380 : 4200;
    const targetRot = startRot + fullTurns * Math.PI * 2 + forwardDelta;

    setIsSpinning(true);
    setOutcome(null);
    setLandedIndex(null);

    const startTime = performance.now();
    let lastPinBucket = Math.floor((startRot + sliceAngle / 2) / sliceAngle);

    const step = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - t, 4);
      const currentRot = startRot + (targetRot - startRot) * eased;
      rotationRef.current = currentRot;

      const pinBucket = Math.floor((currentRot + sliceAngle / 2) / sliceAngle);
      if (pinBucket !== lastPinBucket) {
        lastPinBucket = pinBucket;
        pointerKickRef.current = 1;
        if (!prefersReducedMotion) {
          soundEngine.playSfx('click');
        }
      } else {
        pointerKickRef.current *= 0.82;
      }

      drawWheel(currentRot, pointerKickRef.current, t >= 1 ? index : null);

      if (t < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        pointerKickRef.current = 0;
        drawWheel(targetRot, 0, index);
        setLandedIndex(index);
        setIsSpinning(false);
        const applied = onSpinCompleteRef.current(segment);
        setOutcome(applied);
        soundEngine.playSfx(applied.isJackpot ? 'victory' : 'buy');
      }
    };

    rafRef.current = requestAnimationFrame(step);
  };

  const history = dailyWheel?.history || [];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSpinning) {
          soundEngine.playSfx('click');
          onClose();
        }
      }}
    >
      <div className="bg-[#141824] border border-slate-700 rounded-2xl w-full max-w-4xl max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-800 bg-[#0F131F]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-amber-500/15 border border-amber-400/40 flex items-center justify-center text-amber-300 shrink-0">
              <Gift className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-2xl sm:text-3xl font-bold uppercase tracking-wide text-white leading-none truncate">
                Vòng Quay May Mắn
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                1 lượt miễn phí mỗi ngày · Làm mới lúc 00:00
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {x2CoinBoost && (
              <span className="hidden sm:inline-flex items-center gap-1 px-2.5 min-h-[38px] rounded-lg bg-emerald-500/15 border border-emerald-400/50 text-emerald-300 text-xs font-mono-num font-bold">
                <Zap className="w-3.5 h-3.5" />
                x2 COIN
              </span>
            )}
            <div className="flex items-center gap-1.5 px-3 min-h-[38px] bg-[#141824] border border-slate-800 rounded-lg">
              <Coins className="w-4 h-4 text-amber-400" />
              <span className="font-mono-num text-sm font-bold text-amber-300">
                {coins.toLocaleString()}
              </span>
            </div>
            <button
              onClick={() => {
                if (isSpinning) return;
                soundEngine.playSfx('click');
                onClose();
              }}
              disabled={isSpinning}
              className="w-10 h-10 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-300 hover:text-white flex items-center justify-center transition-colors"
              aria-label="Đóng"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Wheel & Primary Spin Action */}
          <div className="lg:col-span-6 flex flex-col items-center gap-4 bg-[#0F131F] border border-slate-800 rounded-xl p-4 sm:p-5">
            <div className="relative flex items-center justify-center w-full max-w-[360px] aspect-square">
              <canvas
                ref={canvasRef}
                className="w-full h-full max-w-[360px] max-h-[360px]"
                aria-label="Vòng quay may mắn 8 ô phần thưởng"
              />
            </div>

            {outcome ? (
              <div className="w-full bg-[#141824] border border-amber-500/45 rounded-xl p-4 text-center space-y-1.5">
                <div className="flex items-center justify-center gap-1.5 text-xs font-semibold text-amber-300">
                  <Trophy className="w-4 h-4" />
                  <span>Phần thưởng hôm nay</span>
                </div>
                <div className="font-display text-2xl font-bold text-white">
                  {outcome.headline}
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">{outcome.detail}</p>
              </div>
            ) : (
              <div className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 bg-[#141824] border border-slate-800 rounded-lg text-xs">
                <span className="text-slate-400">Trạng thái hôm nay</span>
                {availableToday ? (
                  <span className="font-semibold text-emerald-400">Sẵn sàng · 1 lượt miễn phí</span>
                ) : (
                  <span className="font-mono-num text-slate-300 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-amber-400" />
                    Làm mới sau {formatCountdownMs(countdownMs)}
                  </span>
                )}
              </div>
            )}

            <button
              onClick={handleSpin}
              disabled={isSpinning || !availableToday}
              className="w-full min-h-[48px] px-6 py-3 rounded-lg bg-red-600 hover:bg-red-500 disabled:bg-slate-800 disabled:text-slate-500 text-white font-display text-xl font-bold uppercase tracking-wide flex items-center justify-center gap-2 transition-colors active:scale-[0.99]"
            >
              <RotateCw className={`w-5 h-5 ${isSpinning ? 'animate-spin' : ''}`} />
              {isSpinning
                ? 'Đang quay...'
                : availableToday
                  ? 'Quay Miễn Phí'
                  : 'Đã Quay Hôm Nay'}
            </button>
          </div>

          {/* Right: Reward Table & History */}
          <div className="lg:col-span-6 space-y-5">
            <div className="bg-[#0F131F] border border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                <h3 className="font-display text-lg font-bold uppercase text-white">
                  Danh Sách Phần Thưởng
                </h3>
                <span className="text-xs font-mono-num text-slate-400">
                  Tổng lượt đã quay: {dailyWheel?.totalSpins || 0}
                </span>
              </div>

              <div className="divide-y divide-slate-800/80">
                {WHEEL_SEGMENTS.map((seg, i) => {
                  const pct = ((seg.weight / TOTAL_WHEEL_WEIGHT) * 100).toFixed(0);
                  const isHighlighted = landedIndex === i;
                  return (
                    <div
                      key={seg.id}
                      className={`flex items-center justify-between gap-3 py-2 px-2 rounded-md transition-colors ${
                        isHighlighted ? 'bg-amber-500/10' : ''
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-3 h-3 rounded-sm shrink-0 border border-white/20"
                          style={{ backgroundColor: seg.accentColor }}
                        />
                        <span className="text-sm font-medium text-slate-100 truncate">
                          {seg.label}
                          {x2CoinBoost && seg.kind === 'coins' && seg.coins ? (
                            <span className="ml-1.5 text-xs font-mono-num font-bold text-emerald-400">
                              (x2 → +{(seg.coins * 2).toLocaleString()})
                            </span>
                          ) : null}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 shrink-0 text-xs">
                        <span className="text-slate-400">{seg.rarity}</span>
                        <span className="font-mono-num font-bold text-amber-300 w-9 text-right">
                          {pct}%
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed pt-1">
                Ô +1 Thắng Expert hỗ trợ mở khóa nhân vật Shop ngẫu nhiên; ô Phụ Kiện mở khóa miễn phí 1 phụ kiện chưa sở hữu (tự động quy đổi Vàng nếu đã đủ).
              </p>
            </div>

            <div className="bg-[#0F131F] border border-slate-800 rounded-xl p-4 space-y-2.5">
              <h3 className="font-display text-lg font-bold uppercase text-white border-b border-slate-800 pb-2">
                Lịch Sử Quay Gần Đây
              </h3>
              {history.length === 0 ? (
                <p className="text-xs text-slate-400 py-2">
                  Chưa có lượt quay nào. Hãy thử vận may hôm nay!
                </p>
              ) : (
                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                  {history.slice(0, 6).map((item, idx) => (
                    <div
                      key={`${item.date}_${item.rewardId}_${idx}`}
                      className="flex items-center justify-between gap-2 text-xs py-1.5 border-b border-slate-800/60 last:border-b-0"
                    >
                      <div className="flex items-center gap-2 min-w-0 text-slate-200">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span className="truncate font-medium">{item.label}</span>
                      </div>
                      <span className="font-mono-num text-slate-400 shrink-0">{item.date}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
