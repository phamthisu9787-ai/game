import React, { useState } from 'react';
import { ArrowLeft, Trophy, CheckCircle2, CloudRain, Coins, Users, ExternalLink } from 'lucide-react';
import { ACHIEVEMENTS } from '../game/shopData';
import { WEATHER_CATALOG } from '../game/weather';
import { soundEngine } from '../game/audio';
import { PlayerStats, WeatherType } from '../game/types';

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

      <div className="space-y-3">
        <h2 className="font-display text-2xl font-bold uppercase text-white flex items-center gap-2">
          <Trophy className="w-5 h-5 text-amber-400" />
          Thành Tích Đấu Trường
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {ACHIEVEMENTS.map((ach) => {
            const done = stats.unlockedAchievements.includes(ach.id);
            return (
              <div
                key={ach.id}
                className={`p-4 rounded-xl border flex items-center justify-between gap-4 ${
                  done
                    ? 'bg-emerald-950/20 border-emerald-500/40'
                    : 'bg-[#141824] border-slate-800'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-white">{ach.title}</span>
                    {done && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                  </div>
                  <p className="text-xs text-slate-400">{ach.description}</p>
                </div>
                <div className="font-mono-num text-sm font-bold text-amber-400 shrink-0">
                  +{ach.reward} Coins
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

interface CreditsScreenProps {
  coins: number;
  redeemedCodes: string[];
  onAddCoins: (amount: number) => void;
  onRedeemCode: (code: string, reward: number) => void;
  onBack: () => void;
}

export const CreditsScreen: React.FC<CreditsScreenProps> = ({
  coins,
  redeemedCodes,
  onAddCoins,
  onRedeemCode,
  onBack,
}) => {
  const [codeInput, setCodeInput] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const handleSubmitCode = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = codeInput.trim();
    const upper = raw.toUpperCase();
    if (raw === 'minhdz') {
      soundEngine.unlock();
      soundEngine.playSfx('buy');
      onAddCoins(10000);
      setCodeInput('');
      setFeedback({ ok: true, text: '+10,000 Coins!' });
    } else if (upper === 'UPDATE 5') {
      soundEngine.unlock();
      if (redeemedCodes.includes('UPDATE 5')) {
        soundEngine.playSfx('click');
        setFeedback({ ok: false, text: 'Mã UPDATE 5 đã được sử dụng!' });
        return;
      }
      soundEngine.playSfx('buy');
      onRedeemCode('UPDATE 5', 300);
      setCodeInput('');
      setFeedback({ ok: true, text: '+300 Xu (UPDATE 5)!' });
    } else {
      soundEngine.playSfx('click');
      setFeedback({ ok: false, text: 'Mã không đúng!' });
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
            Cộng đồng Frx Arena!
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
            placeholder="Nhập mã (vd: UPDATE 5)..."
            className="flex-1 sm:flex-none sm:w-52 min-h-[42px] px-3 py-1.5 rounded-lg bg-[#0B0D14] border border-slate-700 focus:border-amber-400 focus:outline-none text-base sm:text-xs text-white placeholder:text-slate-500"
          />
          <button
            type="submit"
            className="px-4 min-h-[42px] rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs transition-colors"
          >
            Nhận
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
    </div>
  );
};
