import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Trophy, CheckCircle2, CloudRain, Coins, Users, ExternalLink, Award, ShieldCheck, Flame, Sparkles, PartyPopper, Ticket, Swords, Crown } from 'lucide-react';
import { getCosmeticById } from '../game/cosmetics';
import { getTitleById } from '../game/ranks';
import { ACHIEVEMENTS } from '../game/shopData';
import { WEATHER_CATALOG } from '../game/weather';
import { soundEngine } from '../game/audio';
import { GiftCodeEntry, socialClient } from '../game/socialClient';
import { AchievementDef, PlayerStats, WeatherType } from '../game/types';

interface StatsScreenProps {
  stats: PlayerStats;
  onBack: () => void;
}

export const StatisticsScreen: React.FC<StatsScreenProps> = ({ stats, onBack }) => {
  const winRate =
    stats.matchesPlayed > 0
      ? Math.round((stats.matchesWon / stats.matchesPlayed) * 100)
      : 0;

  return (
    <div className="min-h-[100dvh] bg-[#0B0D14] text-slate-100 p-3.5 sm:p-6 md:p-8 pb-[max(1rem,env(safe-area-inset-bottom))] max-w-6xl mx-auto flex flex-col gap-4 sm:gap-6">
      <header className="flex items-center gap-3 sm:gap-4 pb-4 sm:pb-5 border-b border-slate-800">
        <button
          onClick={() => {
            soundEngine.playSfx('click');
            onBack();
          }}
          className="flex items-center gap-2 px-3.5 sm:px-4 min-h-[44px] bg-[#141824] hover:bg-[#1E2436] border border-slate-700 rounded-lg text-sm font-medium transition-colors shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>
        <div className="min-w-0">
          <h1 className="font-display text-2xl sm:text-3xl font-bold uppercase tracking-wide text-white truncate">
            Statistics & Achievements
          </h1>
          <p className="text-[11px] sm:text-xs text-slate-400">Hồ sơ chiến đấu tích lũy của bạn</p>
        </div>
      </header>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4">
        {[
          { label: 'Trận đã đấu', val: stats.matchesPlayed },
          { label: 'Chiến thắng', val: stats.matchesWon },
          { label: 'Tỷ lệ thắng', val: `${winRate}%` },
          { label: 'Tổng Kills', val: stats.totalKills },
          { label: 'Combo cao nhất', val: `${stats.highestCombo} Hits` },
          { label: 'Tổng Crits', val: stats.totalCrits },
        ].map((item) => (
          <div
            key={item.label}
            className="bg-[#141824] border border-slate-800 rounded-xl p-4 space-y-1"
          >
            <div className="text-xs text-slate-400">{item.label}</div>
            <div className="font-mono-num text-2xl font-bold text-white">{item.val}</div>
          </div>
        ))}
      </div>

      <div className="space-y-6">
        {(
          [
            {
              key: 'collection',
              label: 'Bộ Sưu Tập, Gacha & Trang Trí',
              icon: <Crown className="w-5 h-5 text-fuchsia-400" />,
              accent: 'text-fuchsia-300',
              list: ACHIEVEMENTS.filter((a) => a.category === 'collection'),
            },
            {
              key: 'online',
              label: 'Chế Độ Online (Thưởng Vé Gacha)',
              icon: <Swords className="w-5 h-5 text-emerald-400" />,
              accent: 'text-emerald-300',
              list: ACHIEVEMENTS.filter((a) => a.category === 'online'),
            },
            {
              key: 'expert_perfect',
              label: 'Nhóm Hoàn Hảo (Expert & Raid)',
              icon: <ShieldCheck className="w-5 h-5 text-sky-400" />,
              accent: 'text-sky-300',
              list: ACHIEVEMENTS.filter((a) => a.category === 'expert_perfect'),
            },
            {
              key: 'expert_lowhp',
              label: 'Nhóm Máu Thấp Lật Kèo (Expert)',
              icon: <Flame className="w-5 h-5 text-rose-400" />,
              accent: 'text-rose-300',
              list: ACHIEVEMENTS.filter((a) => a.category === 'expert_lowhp'),
            },
            {
              key: 'general',
              label: 'Thành Tích Đấu Trường',
              icon: <Trophy className="w-5 h-5 text-amber-400" />,
              accent: 'text-amber-300',
              list: ACHIEVEMENTS.filter((a) => !a.category || a.category === 'general'),
            },
          ] as {
            key: string;
            label: string;
            icon: React.ReactNode;
            accent: string;
            list: AchievementDef[];
          }[]
        ).map((group) => (
          <div key={group.key} className="space-y-3">
            <h2 className={`font-display text-2xl font-bold uppercase flex items-center gap-2 ${group.accent}`}>
              {group.icon}
              {group.label}
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {group.list.map((ach) => {
                const done = stats.unlockedAchievements.includes(ach.id);
                const titleReward = ach.titleRewardId ? getTitleById(ach.titleRewardId) : null;
                const cosmeticReward = ach.cosmeticRewardId ? getCosmeticById(ach.cosmeticRewardId) : null;
                return (
                  <div
                    key={ach.id}
                    className={`p-4 rounded-xl border flex items-center justify-between gap-4 ${
                      done
                        ? ach.exclusiveReward
                          ? 'bg-gradient-to-r from-amber-950/40 via-rose-950/30 to-purple-950/40 border-amber-400/60 shadow-[0_0_20px_rgba(250,204,21,0.16)]'
                          : 'bg-emerald-950/20 border-emerald-500/40'
                        : ach.exclusiveReward
                          ? 'bg-gradient-to-r from-[#1D162B] to-[#141824] border-amber-500/45'
                          : 'bg-[#141824] border-slate-800'
                    }`}
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`font-semibold ${ach.exclusiveReward ? 'text-amber-200' : 'text-white'}`}>
                          {ach.title}
                        </span>
                        {ach.exclusiveReward && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-300/50 text-[9.5px] font-extrabold uppercase tracking-wider text-amber-200">
                            Độc Quyền
                          </span>
                        )}
                        {done && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}
                      </div>
                      <p className="text-xs text-slate-400">{ach.description}</p>
                      {(titleReward || cosmeticReward) && (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {titleReward && (
                            <span
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-bold"
                              style={{
                                color: titleReward.color,
                                borderColor: `${titleReward.color}55`,
                                backgroundColor: `${titleReward.color}18`,
                              }}
                            >
                              <Award className="w-3 h-3" />
                              Bảng tên: {titleReward.name}
                            </span>
                          )}
                          {cosmeticReward && (
                            <span
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-bold"
                              style={{
                                color: cosmeticReward.primaryColor,
                                borderColor: `${cosmeticReward.primaryColor}55`,
                                backgroundColor: `${cosmeticReward.primaryColor}18`,
                              }}
                            >
                              <Sparkles className="w-3 h-3" />
                              {cosmeticReward.name}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      {ach.reward > 0 && (
                        <div className="font-mono-num text-sm font-bold text-amber-400">
                          +{ach.reward.toLocaleString('vi-VN')} Xu
                        </div>
                      )}
                      {ach.ticketReward && ach.ticketReward > 0 && (
                        <div className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-purple-500/20 border border-purple-400/40 font-mono-num text-[11px] font-bold text-purple-200">
                          <Ticket className="w-3 h-3 text-purple-300" />
                          +{ach.ticketReward} Vé
                        </div>
                      )}
                      {ach.exclusiveReward && (
                        <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-950/70 border border-emerald-400/40 text-[10px] font-bold uppercase tracking-wider text-emerald-200">
                          <Sparkles className="w-3 h-3 text-yellow-200" />
                          Vật Phẩm Độc Quyền
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

interface CreditsScreenProps {
  coins: number;
  redeemedCodes: string[];
  onAddCoins: (amount: number) => void;
  onRedeemCode: (code: string, reward: number) => void;
  onUnlockAllCharacters?: (code: string) => void;
  onOpenAdmin?: () => void;
  onRedeemCustomGiftCode?: (gift: GiftCodeEntry) => void;
  onBack: () => void;
}

const CUSTOM_CODE_REGEX = /^[A-Z0-9_-]{3,32}$/;

export const CreditsScreen: React.FC<CreditsScreenProps> = ({
  coins,
  redeemedCodes,
  onAddCoins,
  onRedeemCode,
  onUnlockAllCharacters,
  onOpenAdmin,
  onRedeemCustomGiftCode,
  onBack,
}) => {
  const [codeInput, setCodeInput] = useState('');
  const [submittingCode, setSubmittingCode] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [celebration, setCelebration] = useState<{
    key: number;
    code: string;
    rewardText: string;
  } | null>(null);
  const confettiCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!celebration) return;
    const canvas = confettiCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const colors = ['#FBBF24', '#34D399', '#38BDF8', '#F472B6', '#A78BFA', '#F87171', '#FDE047'];
    const cx = canvas.width * 0.5;
    const cy = canvas.height * 0.42;
    const particles = Array.from({ length: 84 }, (_, idx) => {
      const angle = (Math.PI * 2 * idx) / 84 + (Math.random() - 0.5) * 0.55;
      const speed = 260 + Math.random() * 520;
      return {
        x: cx + (Math.random() - 0.5) * 60,
        y: cy + (Math.random() - 0.5) * 40,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 180,
        w: 6 + Math.random() * 8,
        h: 4 + Math.random() * 6,
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 14,
        color: colors[idx % colors.length],
        life: 1,
      };
    });

    let rafId = 0;
    let lastTs = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.004, (now - lastTs) / 1000));
      lastTs = now;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      let aliveCount = 0;
      for (const p of particles) {
        p.vy += 680 * dt;
        p.vx *= 0.992;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        p.life -= dt * 0.28;
        if (p.life <= 0 || p.y > canvas.height + 40) continue;
        aliveCount += 1;
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w * 0.5, -p.h * 0.5, p.w, p.h);
        ctx.restore();
      }
      if (aliveCount > 0) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
    const autoCloseTimer = window.setTimeout(() => {
      setCelebration((prev) => (prev?.key === celebration.key ? null : prev));
    }, 4400);

    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(autoCloseTimer);
      window.removeEventListener('resize', resize);
    };
  }, [celebration]);

  const triggerCodeCelebration = (code: string, rewardText: string) => {
    soundEngine.playSfx('buy');
    soundEngine.playSfx('victory');
    setCelebration({ key: Date.now(), code, rewardText });
  };

  const handleSubmitCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingCode) return;
    const raw = codeInput.trim();
    const upper = raw.toUpperCase();
    if (!raw) return;

    if (raw === 'LInXJXcV1NMJlMnT') {
      soundEngine.unlock();
      if (redeemedCodes.includes('LInXJXcV1NMJlMnT')) {
        soundEngine.playSfx('click');
        setFeedback({ ok: false, text: 'Mã này đã được sử dụng!' });
        return;
      }
      onUnlockAllCharacters?.('LInXJXcV1NMJlMnT');
      setCodeInput('');
      const msg = 'Mở khóa toàn bộ nhân vật!';
      setFeedback({ ok: true, text: msg });
      triggerCodeCelebration('LInXJXcV1NMJlMnT', msg);
    } else if (raw === 'minhdz') {
      soundEngine.unlock();
      onAddCoins(10000);
      setCodeInput('');
      const msg = '+10,000 Coins!';
      setFeedback({ ok: true, text: msg });
      triggerCodeCelebration('minhdz', msg);
    } else if (upper === 'TAMBIETTITANVAMRBIT' || upper === 'UPDATE7VUIVE') {
      soundEngine.unlock();
      if (redeemedCodes.includes(upper)) {
        soundEngine.playSfx('click');
        setFeedback({ ok: false, text: `Mã ${upper} đã được sử dụng!` });
        return;
      }
      onRedeemCode(upper, 300);
      setCodeInput('');
      const msg = `+300 Xu (${upper})!`;
      setFeedback({ ok: true, text: msg });
      triggerCodeCelebration(upper, '+300 Xu');
    } else if (upper === 'UDP6') {
      soundEngine.unlock();
      if (redeemedCodes.includes('UDP6')) {
        soundEngine.playSfx('click');
        setFeedback({ ok: false, text: 'Mã UDP6 đã được sử dụng!' });
        return;
      }
      onRedeemCode('UDP6', 300);
      setCodeInput('');
      const msg = '+300 Xu (UDP6)!';
      setFeedback({ ok: true, text: msg });
      triggerCodeCelebration('UDP6', '+300 Xu');
    } else {
      soundEngine.unlock();
      if (!CUSTOM_CODE_REGEX.test(upper)) {
        soundEngine.playSfx('click');
        setFeedback({ ok: false, text: 'Mã không đúng!' });
        return;
      }
      if (redeemedCodes.includes(upper)) {
        soundEngine.playSfx('click');
        setFeedback({ ok: false, text: `Mã ${upper} đã được sử dụng!` });
        return;
      }
      setSubmittingCode(true);
      const res = await socialClient.redeemGiftCode(raw);
      setSubmittingCode(false);
      if (res.ok && res.adminUnlocked) {
        soundEngine.playSfx('buy');
        setCodeInput('');
        setFeedback({ ok: true, text: 'Đã mở khóa Trang Quản Trị Admin!' });
        onOpenAdmin?.();
      } else if (res.ok && res.giftCode) {
        onRedeemCustomGiftCode?.(res.giftCode);
        setCodeInput('');
        const parts: string[] = [];
        if (res.giftCode.coins > 0) parts.push(`+${res.giftCode.coins.toLocaleString()} Xu`);
        if (res.giftCode.unlockCharacters.includes('all')) {
          parts.push('Mở khóa toàn bộ nhân vật');
        } else if (res.giftCode.unlockCharacters.length > 0) {
          parts.push(`Mở khóa ${res.giftCode.unlockCharacters.length} nhân vật`);
        }
        if (res.giftCode.unlockAccessories.includes('all')) {
          parts.push('Mở khóa toàn bộ phụ kiện');
        } else if (res.giftCode.unlockAccessories.length > 0) {
          parts.push(`Mở khóa ${res.giftCode.unlockAccessories.length} phụ kiện`);
        }
        const rewardText = parts.length > 0 ? `${parts.join(' · ')}!` : 'Nhận mã thành công!';
        setFeedback({ ok: true, text: rewardText });
        triggerCodeCelebration(upper, rewardText);
      } else {
        soundEngine.playSfx('click');
        setFeedback({ ok: false, text: res.error || 'Mã không đúng!' });
      }
    }
  };

  return (
    <div className="min-h-[100dvh] bg-[#0B0D14] text-slate-100 p-3.5 sm:p-6 md:p-8 pb-[max(1rem,env(safe-area-inset-bottom))] max-w-5xl mx-auto flex flex-col gap-4 sm:gap-6">
      <header className="flex flex-wrap items-center justify-between gap-3 sm:gap-4 pb-4 sm:pb-5 border-b border-slate-800">
        <div className="flex items-center gap-3 sm:gap-4 min-w-0 flex-1">
          <button
            onClick={() => {
              soundEngine.playSfx('click');
              onBack();
            }}
            className="flex items-center gap-2 px-3.5 sm:px-4 min-h-[44px] bg-[#141824] hover:bg-[#1E2436] border border-slate-700 rounded-lg text-sm font-medium transition-colors shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>
          <div className="min-w-0">
            <h1 className="font-display text-2xl sm:text-3xl font-bold uppercase tracking-wide text-white truncate">
              Credits & Combat Guide
            </h1>
            <p className="text-[11px] sm:text-xs text-slate-400 truncate">
              Cơ chế Combo, Rage Mode và Thời tiết động
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 px-3.5 min-h-[44px] bg-[#141824] border border-slate-800 rounded-lg shrink-0">
          <Coins className="w-4 h-4 text-amber-400" />
          <span className="font-mono-num text-sm font-bold text-amber-300">
            {coins.toLocaleString()}
          </span>
          <span className="text-xs text-slate-400">Coins</span>
        </div>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
        <div className="bg-[#141824] border border-slate-800 rounded-xl p-5 space-y-3">
          <h2 className="font-display text-xl font-bold uppercase text-amber-400">
            Hệ thống Combo & Skill Cancel
          </h2>
          <p className="text-sm text-slate-300 leading-relaxed">
            Mỗi đấu sĩ sở hữu chuỗi 3 đòn đánh thường gây <strong>Choáng (Stun)</strong> lên đối thủ không đỡ đòn. Nhấn <strong>Lên + Đấm</strong> hoặc đòn thứ 3 sẽ <strong>Hất tung</strong> đối thủ lên không. Bạn có thể ngắt hoạt ảnh đánh thường ngay lập tức bằng <strong>Skill 1 / 2 / 3</strong> hoặc <strong>Dash</strong> để nối chuỗi liên hoàn!
          </p>
          <ul className="text-xs text-slate-400 space-y-1.5 list-disc pl-4">
            <li>Ví dụ Combo: Đấm → Đấm → Hất tung → Nhảy → Kỹ năng 1 → Kỹ năng 2.</li>
            <li>Nhấn đúp Trái/Phải hoặc phím Dash để lướt nhanh kèm khung hình bất tử.</li>
            <li>Khi thanh Nộ đạt 100%, nhấn phím Rage để hồi 40% máu hiện tại và cường hóa toàn bộ 3 kỹ năng!</li>
          </ul>
        </div>

        <div className="bg-[#141824] border border-slate-800 rounded-xl p-5 space-y-3">
          <h2 className="font-display text-xl font-bold uppercase text-sky-400 flex items-center gap-2">
            <CloudRain className="w-5 h-5" />
            Tương tác Thời tiết
          </h2>
          <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
            {(Object.keys(WEATHER_CATALOG) as WeatherType[]).map((w) => {
              const meta = WEATHER_CATALOG[w];
              return (
                <div key={w} className="text-xs border-b border-slate-800 pb-2">
                  <span className="font-semibold" style={{ color: meta.color }}>
                    {meta.name}:{' '}
                  </span>
                  <span className="text-slate-300">{meta.effectSummary}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Community CTA Card */}
      <div className="bg-gradient-to-r from-sky-950/70 via-[#141824] to-indigo-950/60 border border-sky-500/40 rounded-xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="font-display text-xl font-bold uppercase text-sky-300 flex items-center gap-2">
            <Users className="w-5 h-5" />
            Cộng đồng Frx Battlegrounds
          </div>
          <p className="text-xs sm:text-sm text-slate-300">
            Giao lưu, tìm kèo đấu Online, góp ý cập nhật và săn code mới cùng mọi người.
          </p>
        </div>
        <a
          href="https://zalo.me/g/qjvpzw0wjx7imjhcjkov"
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => soundEngine.playSfx('click')}
          className="inline-flex items-center justify-center gap-2 px-5 min-h-[44px] rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-sm transition-colors shadow-lg shadow-sky-500/20 shrink-0"
        >
          <Users className="w-4 h-4" />
          Tham gia nhóm cộng đồng ngay!
          <ExternalLink className="w-4 h-4" />
        </a>
      </div>

      <div className="bg-[#141824] border border-slate-800 rounded-xl p-4 sm:p-5 text-sm text-slate-300 flex flex-wrap items-center justify-between gap-4">
        <span>Made by minh.taybe</span>

        <form onSubmit={handleSubmitCode} className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <input
            type="text"
            value={codeInput}
            onChange={(e) => {
              setCodeInput(e.target.value);
              if (feedback) setFeedback(null);
            }}
            placeholder="Nhập mã (vd: UPDATE7VUIVE)..."
            className="flex-1 sm:flex-none sm:w-52 min-h-[42px] px-3 py-1.5 rounded-lg bg-[#0B0D14] border border-slate-700 focus:border-amber-400 focus:outline-none text-base sm:text-xs text-white placeholder:text-slate-500"
          />
          <button
            type="submit"
            disabled={submittingCode}
            className="px-4 min-h-[42px] rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 font-semibold text-xs transition-colors"
          >
            {submittingCode ? '...' : 'Nhận'}
          </button>
          {feedback && (
            <span
              className={`text-xs font-mono-num font-bold ${
                feedback.ok ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {feedback.text}
            </span>
          )}
        </form>
      </div>

      {celebration && (
        <div
          onClick={() => setCelebration(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-200"
        >
          <canvas
            ref={confettiCanvasRef}
            className="fixed inset-0 w-full h-full pointer-events-none"
          />
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative z-10 w-full max-w-md rounded-2xl border-2 border-amber-400/80 bg-gradient-to-b from-[#1A2136] via-[#131826] to-[#0D101B] p-6 text-center shadow-2xl shadow-amber-500/30 animate-in zoom-in-90 duration-300"
          >
            <div className="mx-auto w-16 h-16 rounded-2xl bg-amber-500/20 border border-amber-400/60 flex items-center justify-center mb-4 animate-bounce">
              <PartyPopper className="w-8 h-8 text-amber-300" />
            </div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[11px] font-bold uppercase tracking-wider mb-2">
              <Sparkles className="w-3.5 h-3.5" />
              Nhập Giftcode Thành Công
            </div>
            <h3 className="font-display text-3xl font-extrabold uppercase text-white tracking-wide">
              Chúc Mừng!
            </h3>
            <p className="font-mono-num text-xs text-slate-400 mt-1">
              Mã: <span className="text-amber-300 font-bold">{celebration.code}</span>
            </p>
            <div className="mt-4 rounded-xl bg-amber-500/10 border border-amber-400/40 px-4 py-3 text-base sm:text-lg font-extrabold text-amber-300 animate-pulse">
              {celebration.rewardText}
            </div>
            <button
              type="button"
              onClick={() => {
                soundEngine.playSfx('click');
                setCelebration(null);
              }}
              className="mt-5 w-full min-h-[44px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm transition-transform active:scale-95"
            >
              Tuyệt vời!
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
