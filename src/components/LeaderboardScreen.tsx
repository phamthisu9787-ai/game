import React, { useEffect, useState } from 'react';
import { ArrowLeft, Award, Clock, Coins, Crown, Flame, Gift, RefreshCw, ShieldCheck, Swords, Ticket, Trophy } from 'lucide-react';
import { getCharacterById } from '../game/characters';
import { getCosmeticById } from '../game/cosmetics';
import { getRankByPoints, getTitleById, RANK_TIERS } from '../game/ranks';
import { socialClient } from '../game/socialClient';
import { LeaderboardCategory, LeaderboardEntry, LeaderboardPeriod, SeasonPublicState, SeasonRewardTier } from '../game/types';
import { NameplateArt } from './NameplateCard';
import { RankBadgeCanvas } from './RankBadgeCanvas';

const DEFAULT_RANK_REWARDS: SeasonRewardTier[] = [
  { rankId: 'dong', label: 'Đồng', minPoints: 0, coins: 150, skinTickets: 0 },
  { rankId: 'bac', label: 'Bạc', minPoints: 300, coins: 350, skinTickets: 1 },
  { rankId: 'vang', label: 'Vàng', minPoints: 700, coins: 700, skinTickets: 2 },
  { rankId: 'bach_kim', label: 'Bạch Kim', minPoints: 1200, coins: 1200, skinTickets: 3 },
  { rankId: 'kim_cuong', label: 'Kim Cương', minPoints: 1800, coins: 2000, skinTickets: 5 },
  { rankId: 'huyen_thoai', label: 'Huyền Thoại', minPoints: 2600, coins: 3500, skinTickets: 10 },
];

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
  const [season, setSeason] = useState<SeasonPublicState | null>(
    () => socialClient.getState().season ?? null
  );
  const [rankThresholds, setRankThresholds] = useState(
    () => socialClient.getState().rankThresholds
  );

  useEffect(() => {
    return socialClient.subscribe((snap) => {
      setSeason(snap.season ?? null);
      setRankThresholds({ ...snap.rankThresholds });
    });
  }, []);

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

  const rewardsList =
    season?.rewards && season.rewards.length > 0 ? season.rewards : DEFAULT_RANK_REWARDS;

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

        {/* Top 1 - Top 3 Season Podium Rewards */}
        <section className="rounded-2xl border border-amber-400/40 bg-gradient-to-br from-[#1B1624] via-[#141826] to-[#121624] p-3.5 sm:p-5 shadow-xl space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Crown className="w-5 h-5 text-amber-300" />
              <h2 className="font-display text-lg sm:text-xl font-extrabold uppercase tracking-wide text-amber-200">
                Giải Thưởng Top 1 · Top 2 · Top 3 Mùa Giải
              </h2>
            </div>
            <span className="text-[11px] font-semibold text-amber-300/90">
              Cộng thêm vào thưởng bậc Rank + Danh hiệu độc quyền
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3">
            {[
              {
                rank: 'TOP 1',
                label: 'Vô Địch Mùa Giải',
                coins: 5000,
                tickets: 15,
                title: 'Vô Địch Mùa Giải',
                cls: 'border-amber-400/60 bg-amber-500/10',
                badge: 'bg-amber-400 text-slate-950',
                text: 'text-amber-300',
              },
              {
                rank: 'TOP 2',
                label: 'Á Quân Mùa Giải',
                coins: 3000,
                tickets: 10,
                title: 'Á Quân Mùa Giải',
                cls: 'border-slate-300/50 bg-slate-400/10',
                badge: 'bg-slate-200 text-slate-950',
                text: 'text-slate-200',
              },
              {
                rank: 'TOP 3',
                label: 'Quý Quân Mùa Giải',
                coins: 1500,
                tickets: 5,
                title: 'Quý Quân Mùa Giải',
                cls: 'border-orange-400/50 bg-orange-500/10',
                badge: 'bg-orange-400 text-slate-950',
                text: 'text-orange-300',
              },
            ].map((p) => (
              <div
                key={p.rank}
                className={`rounded-xl border p-3 sm:p-3.5 flex flex-col gap-1.5 ${p.cls}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`px-2 py-0.5 rounded font-mono text-[11px] font-black ${p.badge}`}>
                    {p.rank}
                  </span>
                  <span className={`text-xs font-extrabold ${p.text}`}>{p.title}</span>
                </div>
                <div className="flex flex-wrap items-center gap-3 pt-1 text-xs font-bold">
                  <span className="inline-flex items-center gap-1 text-amber-300">
                    <Coins className="w-3.5 h-3.5" />+{p.coins.toLocaleString('vi-VN')} Xu
                  </span>
                  <span className="inline-flex items-center gap-1 text-fuchsia-300">
                    <Ticket className="w-3.5 h-3.5" />+{p.tickets} Vé Skin
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Rank Rewards Section */}
        <section className="rounded-2xl border border-amber-500/25 bg-[#121624] p-4 sm:p-5 shadow-xl space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Gift className="w-5 h-5 text-amber-400" />
              <h2 className="font-display text-lg sm:text-xl font-extrabold uppercase tracking-wide text-white">
                Phần Thưởng Theo Bậc Rank
              </h2>
            </div>
            <div className="text-xs text-slate-400">
              {season?.enabled === false
                ? 'Mùa giải hiện đang tạm tắt'
                : season?.name
                  ? `${season.name}${season.endsAt ? ` · Kết thúc ${new Date(season.endsAt).toLocaleDateString('vi-VN')}` : ''}`
                  : 'Trao thưởng khi kết thúc mỗi mùa giải'}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {RANK_TIERS.map((tier) => {
              const reward = rewardsList.find((r) => r.rankId === tier.id);
              const coins = reward?.coins ?? 0;
              const tickets = reward?.skinTickets ?? 0;
              const minPts = rankThresholds?.[tier.id] ?? tier.minPoints;
              return (
                <div
                  key={tier.id}
                  className="rounded-xl border border-white/10 bg-slate-950/70 p-3 flex flex-col items-center text-center gap-1.5"
                  style={{ borderColor: `${tier.color}44` }}
                >
                  <RankBadgeCanvas points={minPts} size={40} />
                  <div className="text-xs font-extrabold tracking-wide" style={{ color: tier.color }}>
                    {tier.name}
                  </div>
                  <div className="text-[10px] font-mono text-slate-400">
                    ≥ {minPts.toLocaleString('vi-VN')} RP
                  </div>
                  <div className="w-full pt-1.5 mt-0.5 border-t border-white/10 space-y-1 text-[11px] font-bold">
                    <div className="flex items-center justify-center gap-1 text-amber-300">
                      <Coins className="w-3.5 h-3.5 shrink-0" />
                      <span>{coins.toLocaleString('vi-VN')} Xu</span>
                    </div>
                    <div className="flex items-center justify-center gap-1 text-fuchsia-300">
                      <Ticket className="w-3.5 h-3.5 shrink-0" />
                      <span>{tickets} Vé Skin</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="pt-2 border-t border-white/10 space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
              Thưởng thêm cho Top 1 – 3 cuối mùa
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {([
                { rank: 1, label: 'TOP 1 · Vô Địch', border: 'border-amber-400/50', bg: 'bg-amber-500/10', text: 'text-amber-300', fallback: { coins: 5000, skinTickets: 15 } },
                { rank: 2, label: 'TOP 2 · Á Quân', border: 'border-slate-300/45', bg: 'bg-slate-400/10', text: 'text-slate-200', fallback: { coins: 3000, skinTickets: 10 } },
                { rank: 3, label: 'TOP 3 · Quý Quân', border: 'border-orange-400/45', bg: 'bg-orange-500/10', text: 'text-orange-300', fallback: { coins: 1500, skinTickets: 5 } },
              ] as const).map((item) => {
                const p = season?.podiumRewards?.[item.rank - 1] ?? item.fallback;
                return (
                  <div
                    key={item.rank}
                    className={`rounded-xl border ${item.border} ${item.bg} px-3 py-2 flex items-center justify-between gap-2 text-xs`}
                  >
                    <span className={`font-extrabold ${item.text}`}>{item.label}</span>
                    <div className="flex items-center gap-2 font-mono-num font-bold shrink-0">
                      <span className="text-amber-300">+{p.coins.toLocaleString('vi-VN')} Xu</span>
                      <span className="text-fuchsia-300">+{p.skinTickets} Vé</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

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
                const nameplate = getCosmeticById(row.equippedNameplate);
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
                    className={`relative overflow-hidden w-full text-left px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3 transition active:scale-[0.995] ${topColor}`}
                  >
                    {nameplate?.nameplateStyle && (
                      <NameplateArt style={nameplate.nameplateStyle} className="opacity-85" />
                    )}
                    <div className="relative z-[1] flex items-center gap-3 sm:gap-4 min-w-0">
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

                    <div className="relative z-[1] text-right shrink-0 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                      <div className="font-mono text-sm sm:text-base font-extrabold text-amber-300">
                        {row.scoreLabel}
                      </div>
                      <div className="text-[10px] text-slate-300">Nhấn để xem hồ sơ</div>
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
