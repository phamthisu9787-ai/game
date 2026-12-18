import React, { useEffect, useState } from 'react';
import { ArrowLeft, Award, Clock, Crown, Flame, RefreshCw, ShieldCheck, Swords, Trophy } from 'lucide-react';
import { getCharacterById } from '../game/characters';
import { getRankByPoints, getTitleById } from '../game/ranks';
import { socialClient } from '../game/socialClient';
import { LeaderboardCategory, LeaderboardEntry, LeaderboardPeriod } from '../game/types';
import { RankBadgeCanvas } from './RankBadgeCanvas';

interface LeaderboardScreenProps {
  onBack: () => void;
  onOpenProfile: (target: { userId: string; username: string }) => void;
}

const CATEGORY_TABS: Array<{ id: LeaderboardCategory; label: string; icon: React.ReactNode }> = [
  { id: 'rank', label: 'Điểm Rank', icon: <Crown className="w-4 h-4" /> },
  { id: 'wins', label: 'Trận Thắng', icon: <Swords className="w-4 h-4" /> },
  { id: 'raid_speed', label: 'Raid Nhanh Nhất', icon: <Clock className="w-4 h-4" /> },
  { id: 'combo', label: 'Combo Cao Nhất', icon: <Flame className="w-4 h-4" /> },
  { id: 'achievements', label: 'Thành Tựu', icon: <Trophy className="w-4 h-4" /> },
];

const PERIOD_FILTERS: Array<{ id: LeaderboardPeriod; label: string }> = [
  { id: 'week', label: 'Tuần Này' },
  { id: 'season', label: 'Mùa Giải' },
  { id: 'all', label: 'Mọi Thời Đại' },
];

export const LeaderboardScreen: React.FC<LeaderboardScreenProps> = ({
  onBack,
  onOpenProfile,
}) => {
  const [category, setCategory] = useState<LeaderboardCategory>('rank');
  const [period, setPeriod] = useState<LeaderboardPeriod>('all');
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = async (cat: LeaderboardCategory, per: LeaderboardPeriod) => {
    setLoading(true);
    setError(null);
    const res = await socialClient.getLeaderboard(cat, per);
    setLoading(false);
    if (res.ok && Array.isArray(res.entries)) {
      setEntries(res.entries);
    } else {
      setError(res.error || 'Không tải được bảng xếp hạng.');
    }
  };

  useEffect(() => {
    void loadData(category, period);
  }, [category, period]);

  return (
    <div className="min-h-[100dvh] bg-[#0B0D14] text-slate-100 flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#0B0D14]/90 backdrop-blur-md px-4 sm:px-8 py-4">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              onClick={onBack}
              className="p-2.5 rounded-xl border border-white/10 bg-slate-900 hover:bg-slate-800 active:scale-90 text-slate-200 transition"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-wider text-white flex items-center gap-2">
                <Trophy className="w-6 h-6 text-amber-400" />
                Bảng Xếp Hạng Toàn Server
              </h1>
              <p className="text-xs text-slate-400 flex items-center gap-1.5 mt-0.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                Chỉ ghi nhận người chơi đã đăng nhập & trận đấu được máy chủ xác thực
              </p>
            </div>
          </div>

          <button
            onClick={() => void loadData(category, period)}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-slate-900 hover:bg-slate-800 active:scale-95 px-3.5 py-2 text-xs font-bold text-slate-200 transition"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Làm mới
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-8 py-6 space-y-5">
        {/* Category & Period Controls */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {CATEGORY_TABS.map((tab) => {
              const active = category === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setCategory(tab.id)}
                  className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-bold border transition active:scale-95 ${
                    active
                      ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-lg shadow-amber-500/20'
                      : 'bg-slate-900/80 text-slate-300 border-white/10 hover:bg-slate-800'
                  }`}
                >
                  {tab.icon}
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="inline-flex rounded-xl border border-white/10 bg-slate-900/80 p-1 self-start">
            {PERIOD_FILTERS.map((pf) => (
              <button
                key={pf.id}
                onClick={() => setPeriod(pf.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition active:scale-95 ${
                  period === pf.id
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {pf.label}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200">
            {error}
          </div>
        )}

        {/* Leaderboard Table */}
        <div className="rounded-2xl border border-white/10 bg-[#121624] overflow-hidden shadow-xl">
          {loading ? (
            <div className="p-12 text-center text-sm text-slate-400">
              Đang tải dữ liệu bảng xếp hạng...
            </div>
          ) : entries.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <Award className="w-10 h-10 text-slate-600 mx-auto" />
              <div className="text-sm font-bold text-slate-300">Chưa có dữ liệu xếp hạng trong mục này</div>
              <div className="text-xs text-slate-500">
                Đăng nhập tài khoản và hoàn thành trận đấu hoặc Raid Boss để ghi danh lên bảng vàng!
              </div>
            </div>
          ) : (
            <div className="divide-y divide-white/5">
              {entries.map((row) => {
                const tier = getRankByPoints(row.rankPoints);
                const title = getTitleById(row.equippedTitle);
                const fav = row.favoriteCharId ? getCharacterById(row.favoriteCharId) : null;
                const topColor =
                  row.rank === 1
                    ? 'bg-amber-500/10 border-l-4 border-l-amber-400'
                    : row.rank === 2
                      ? 'bg-slate-400/10 border-l-4 border-l-slate-300'
                      : row.rank === 3
                        ? 'bg-orange-500/10 border-l-4 border-l-orange-400'
                        : 'hover:bg-white/[0.03]';

                return (
                  <button
                    key={row.userId}
                    onClick={() => onOpenProfile({ userId: row.userId, username: row.username })}
                    className={`w-full text-left px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3 transition active:scale-[0.995] ${topColor}`}
                  >
                    <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center font-mono text-sm font-extrabold shrink-0 ${
                          row.rank === 1
                            ? 'bg-amber-400 text-slate-950'
                            : row.rank === 2
                              ? 'bg-slate-300 text-slate-950'
                              : row.rank === 3
                                ? 'bg-orange-400 text-slate-950'
                                : 'bg-slate-800 text-slate-300'
                        }`}
                      >
                        #{row.rank}
                      </div>

                      <RankBadgeCanvas points={row.rankPoints} size={42} />

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-sm sm:text-base text-white truncate">
                            {row.username}
                          </span>
                          <span
                            className="text-[10px] font-bold px-2 py-0.5 rounded-full border"
                            style={{
                              color: title.color,
                              borderColor: `${title.color}44`,
                              backgroundColor: `${title.color}16`,
                            }}
                          >
                            {title.name}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-2.5 mt-0.5">
                          <span style={{ color: tier.color }} className="font-semibold">
                            {tier.name}
                          </span>
                          {!row.profileHidden && fav && (
                            <span className="text-slate-500">· Tướng tủ: {fav.name}</span>
                          )}
                          {!row.profileHidden && (
                            <span className="text-slate-500">· {row.wins} thắng / {row.matchesPlayed} trận</span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="font-mono text-sm sm:text-base font-extrabold text-amber-300">
                        {row.scoreLabel}
                      </div>
                      <div className="text-[10px] text-slate-500">Nhấn để xem hồ sơ</div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
