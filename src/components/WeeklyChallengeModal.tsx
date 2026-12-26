import React, { useEffect, useState } from 'react';
import {
  Award,
  CalendarClock,
  Check,
  Cloud,
  Crown,
  Flame,
  MapPin,
  Medal,
  Play,
  RefreshCw,
  Shield,
  Skull,
  Swords,
  Ticket,
  Timer,
  Trophy,
  X,
} from 'lucide-react';
import { getCharacterById } from '../game/characters';
import { getCosmeticById } from '../game/cosmetics';
import { getMapById } from '../game/maps';
import { socialClient } from '../game/socialClient';
import {
  formatClearTimeMs,
  formatCountdownLabel,
  getCurrentWeeklyChallenge,
  getMsUntilNextWeeklyReset,
  loadLocalWeeklyChallenge,
} from '../game/weeklyChallenge';
import { WEATHER_CATALOG } from '../game/weather';
import type { WeeklyChallengePublicState } from '../game/types';
import { CanvasCharacterPreview } from './CanvasCharacterPreview';
import { NameplateArt } from './NameplateCard';
import { RankBadgeCanvas } from './RankBadgeCanvas';

interface WeeklyChallengeModalProps {
  myUserId?: string;
  equippedSkins?: Record<string, string>;
  onStartChallenge: () => void;
  onOpenProfile?: (target: { userId?: string; username?: string }) => void;
  onClose: () => void;
}

const BOT_DIFF_LABEL: Record<string, string> = {
  easy: 'Easy',
  normal: 'Normal',
  hard: 'Hard',
  expert: 'Expert',
};

export const WeeklyChallengeModal: React.FC<WeeklyChallengeModalProps> = ({
  myUserId,
  equippedSkins,
  onStartChallenge,
  onOpenProfile,
  onClose,
}) => {
  const { weekKey, challenge } = getCurrentWeeklyChallenge();
  const playerDef = getCharacterById(challenge.playerCharId);
  const opponentDef = getCharacterById(challenge.opponentCharId);
  const mapDef = getMapById(challenge.mapId);
  const weatherMeta = WEATHER_CATALOG[challenge.weather];
  const localSave = loadLocalWeeklyChallenge(weekKey);

  const [state, setState] = useState<WeeklyChallengePublicState | null>(null);
  const [loading, setLoading] = useState(true);
  const [remainingMs, setRemainingMs] = useState(() => getMsUntilNextWeeklyReset());

  const loadLeaderboard = async () => {
    setLoading(true);
    try {
      const data = await socialClient.getWeeklyChallenge();
      if (data) setState(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadLeaderboard();
    const timer = window.setInterval(() => {
      setRemainingMs(getMsUntilNextWeeklyReset());
    }, 30000);
    return () => window.clearInterval(timer);
  }, []);

  const myBestMs = myUserId ? state?.myBestMs ?? localSave.bestMs : localSave.bestMs;
  const myRank = state?.myRank ?? null;
  const rewardClaimed = Boolean(myUserId ? state?.rewardClaimed : localSave.rewardClaimed);
  const entries = state?.entries ?? [];
  const playerSkinId = equippedSkins?.[challenge.playerCharId] ?? null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-5 overflow-y-auto">
      <div className="w-full max-w-4xl bg-[#0F131F] border border-cyan-500/40 rounded-2xl shadow-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-4 bg-gradient-to-r from-cyan-950/70 via-[#141824] to-amber-950/60 border-b border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-cyan-500/20 border border-cyan-400/50 flex items-center justify-center text-cyan-300 shrink-0">
              <Timer className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-display text-xl sm:text-2xl font-extrabold uppercase tracking-wide text-white truncate">
                  Thử Thách Tuần
                </h2>
                <span className="px-2 py-0.5 rounded bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 font-mono-num text-[11px] font-bold">
                  {weekKey}
                </span>
              </div>
              <p className="text-xs text-slate-300 flex items-center gap-1.5 mt-0.5">
                <CalendarClock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>
                  Đề mới sau <strong className="text-amber-300">{formatCountdownLabel(remainingMs)}</strong> · Cùng tướng, cùng map, cùng luật — qua nhanh nhất đứng TOP 1!
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 border border-slate-700 shrink-0"
            title="Đóng"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          {/* Featured Challenge Hero Card */}
          <div className="rounded-xl bg-gradient-to-br from-[#161C2E] via-[#131827] to-[#1E1A24] border border-slate-700/80 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 text-[10px] font-extrabold uppercase tracking-wider">
                  <Shield className="w-3 h-3" />
                  CÔNG BẰNG TUYỆT ĐỐI · LV.1 · KHÔNG PHỤ KIỆN · KHÔNG BUFF SKIN
                </div>
                <h3 className="font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-wide text-amber-200">
                  {challenge.title}
                </h3>
                <p className="text-xs sm:text-sm text-slate-300">{challenge.subtitle}</p>
              </div>
              <div className="rounded-xl bg-[#0B0E17] border border-amber-500/40 px-3.5 py-2.5 text-right shrink-0">
                <div className="text-[10px] font-bold uppercase text-amber-400">
                  {rewardClaimed ? 'Đã nhận thưởng tuần' : 'Thưởng lần đầu'}
                </div>
                <div className="flex items-center justify-end gap-2 mt-0.5 font-mono-num text-sm font-extrabold">
                  <span className="text-amber-300">+{challenge.rewardCoins} Xu</span>
                  <span className="text-slate-600">·</span>
                  <span className="inline-flex items-center gap-1 text-fuchsia-300">
                    <Ticket className="w-3.5 h-3.5" />+{challenge.rewardTickets}
                  </span>
                  {rewardClaimed && <Check className="w-4 h-4 text-emerald-400" />}
                </div>
              </div>
            </div>

            {/* Matchup Visual */}
            <div className="grid grid-cols-1 sm:grid-cols-11 gap-3 items-center">
              <div className="sm:col-span-5 rounded-xl bg-[#0C101A] border border-cyan-500/35 p-3 flex items-center gap-3">
                <div className="w-16 h-16 shrink-0 rounded-lg bg-slate-900/80 border border-slate-800 flex items-center justify-center overflow-hidden">
                  <CanvasCharacterPreview
                    charId={playerDef.id}
                    skinId={playerSkinId}
                    width={58}
                    height={58}
                  />
                </div>
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase text-cyan-400">Tướng cố định</div>
                  <div className="font-display text-xl font-extrabold text-white truncate">
                    {playerDef.name}
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">Lv.1 · Không phụ kiện</div>
                </div>
              </div>

              <div className="sm:col-span-1 flex items-center justify-center">
                <div className="w-9 h-9 rounded-full bg-rose-600/20 border border-rose-500/50 flex items-center justify-center font-display font-extrabold text-sm text-rose-300">
                  VS
                </div>
              </div>

              <div className="sm:col-span-5 rounded-xl bg-[#0C101A] border border-rose-500/35 p-3 flex items-center gap-3">
                <div className="w-16 h-16 shrink-0 rounded-lg bg-slate-900/80 border border-slate-800 flex items-center justify-center overflow-hidden">
                  <CanvasCharacterPreview
                    charId={opponentDef.id}
                    width={58}
                    height={58}
                  />
                </div>
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase text-rose-400 flex items-center gap-1">
                    {challenge.opponentType === 'boss' ? (
                      <>
                        <Skull className="w-3 h-3" /> Boss cố định ({BOT_DIFF_LABEL[challenge.botDifficulty]})
                      </>
                    ) : (
                      <>
                        <Flame className="w-3 h-3" /> Đối thủ Bot ({BOT_DIFF_LABEL[challenge.botDifficulty]})
                      </>
                    )}
                  </div>
                  <div className="font-display text-xl font-extrabold text-white truncate">
                    {opponentDef.name}
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">
                    {challenge.rageEnabled ? 'Nộ BẬT' : 'Nộ TẮT'} · Bo1 · Tối đa {challenge.roundTime}s
                  </div>
                </div>
              </div>
            </div>

            {/* Map & Rule Pills + Start Button */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800/80 border border-slate-700 text-slate-200 font-semibold">
                  <MapPin className="w-3.5 h-3.5 text-amber-400" />
                  {mapDef.name}
                </span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800/80 border border-slate-700 text-slate-200 font-semibold">
                  <Cloud className="w-3.5 h-3.5" style={{ color: weatherMeta.color }} />
                  {weatherMeta.name}
                </span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800/80 border border-slate-700 text-slate-300 font-medium">
                  <Swords className="w-3.5 h-3.5 text-cyan-400" />
                  {challenge.ruleSummary}
                </span>
              </div>
              <button
                type="button"
                onClick={onStartChallenge}
                className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-500 hover:from-cyan-400 hover:to-sky-400 text-slate-950 font-display text-lg font-extrabold uppercase tracking-wide shadow-lg shadow-cyan-500/25 active:scale-95 transition-all"
              >
                <Play className="w-4 h-4 fill-slate-950" />
                {myBestMs ? 'Đua Lại Phá Kỷ Lục' : 'Bắt Đầu Thử Thách'}
              </button>
            </div>
          </div>

          {/* Personal Record Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-[#141824] border border-slate-800 rounded-xl p-3 flex items-center justify-between">
              <span className="text-xs text-slate-400 flex items-center gap-1.5">
                <Timer className="w-4 h-4 text-cyan-400" />
                Kỷ lục của bạn
              </span>
              <span className="font-mono-num text-sm font-extrabold text-cyan-300">
                {formatClearTimeMs(myBestMs)}
              </span>
            </div>
            <div className="bg-[#141824] border border-slate-800 rounded-xl p-3 flex items-center justify-between">
              <span className="text-xs text-slate-400 flex items-center gap-1.5">
                <Trophy className="w-4 h-4 text-amber-400" />
                Hạng server tuần này
              </span>
              <span className="font-mono-num text-sm font-extrabold text-amber-300">
                {myRank ? `#${myRank}` : 'Chưa xếp hạng'}
              </span>
            </div>
            <div className="bg-[#141824] border border-slate-800 rounded-xl p-3 flex items-center justify-between">
              <span className="text-xs text-slate-400 flex items-center gap-1.5">
                <Award className="w-4 h-4 text-emerald-400" />
                Số người tham gia
              </span>
              <span className="font-mono-num text-sm font-extrabold text-emerald-300">
                {entries.length}
              </span>
            </div>
          </div>

          {/* Server Speedrun Leaderboard */}
          <div className="rounded-xl bg-[#141824] border border-slate-800 overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 bg-[#101522]">
              <div className="flex items-center gap-2 font-display text-base sm:text-lg font-extrabold uppercase text-amber-200">
                <Trophy className="w-4 h-4 text-amber-400" />
                Bảng Xếp Hạng Tốc Độ — Tuần {weekKey}
              </div>
              <button
                type="button"
                onClick={() => void loadLeaderboard()}
                disabled={loading}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-200 font-semibold disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Làm mới
              </button>
            </div>

            {!myUserId && (
              <div className="px-4 py-2 bg-amber-500/10 border-b border-amber-500/20 text-xs text-amber-200">
                Đăng nhập tài khoản để kỷ lục của bạn được ghi lên Bảng Xếp Hạng server và nhận thưởng tuần!
              </div>
            )}

            {loading && entries.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-400">
                Đang tải bảng xếp hạng tuần...
              </div>
            ) : entries.length === 0 ? (
              <div className="py-10 text-center space-y-1">
                <div className="text-sm font-semibold text-slate-300">
                  Chưa có ai hoàn thành thử thách tuần này!
                </div>
                <div className="text-xs text-slate-500">
                  Hãy là người đầu tiên chiếm ngôi TOP 1 và nhận thông báo toàn server!
                </div>
              </div>
            ) : (
              <div className="divide-y divide-slate-800/80 max-h-[280px] overflow-y-auto">
                {entries.map((entry, idx) => {
                  const rank = idx + 1;
                  const isMe = Boolean(myUserId && entry.userId === myUserId);
                  const npDef = getCosmeticById(entry.equippedNameplate);
                  return (
                    <div
                      key={entry.userId}
                      onClick={() =>
                        onOpenProfile?.({ userId: entry.userId, username: entry.username })
                      }
                      className={`relative overflow-hidden flex items-center justify-between gap-3 px-4 py-2.5 transition-colors ${
                        onOpenProfile ? 'cursor-pointer hover:bg-slate-800/60' : ''
                      } ${isMe ? 'bg-cyan-500/10' : ''}`}
                    >
                      {npDef?.nameplateStyle && (
                        <NameplateArt style={npDef.nameplateStyle} className="opacity-35" />
                      )}
                      <div className="relative z-[1] flex items-center gap-3 min-w-0">
                        <div className="w-8 flex items-center justify-center shrink-0">
                          {rank === 1 ? (
                            <Crown className="w-5 h-5 text-amber-400" />
                          ) : rank === 2 ? (
                            <Medal className="w-5 h-5 text-slate-200" />
                          ) : rank === 3 ? (
                            <Medal className="w-5 h-5 text-amber-600" />
                          ) : (
                            <span className="font-mono-num text-sm font-bold text-slate-400">
                              #{rank}
                            </span>
                          )}
                        </div>
                        <RankBadgeCanvas points={entry.rankPoints} size={26} />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold text-sm text-white truncate">
                              {entry.username}
                            </span>
                            {isMe && (
                              <span className="px-1.5 py-0.5 rounded bg-cyan-500/25 border border-cyan-400/50 text-[9px] font-extrabold text-cyan-200">
                                BẠN
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono-num">
                            {new Date(entry.achievedAt).toLocaleDateString('vi-VN')}
                          </div>
                        </div>
                      </div>
                      <div className="relative z-[1] text-right shrink-0">
                        <div
                          className={`font-mono-num text-sm sm:text-base font-extrabold ${
                            rank === 1
                              ? 'text-amber-300'
                              : rank === 2
                                ? 'text-slate-100'
                                : rank === 3
                                  ? 'text-orange-300'
                                  : 'text-cyan-300'
                          }`}
                        >
                          {formatClearTimeMs(entry.clearTimeMs)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
