import React, { useState } from 'react';
import { ArrowLeft, Calendar, CalendarRange, Check, Coins, Gift, Ticket, Zap } from 'lucide-react';
import {
  getDailyMissions,
  getWeeklyMissions,
  MISSION_TYPE_POOL,
  syncMissionPeriods,
} from '../game/missions';
import { soundEngine } from '../game/audio';
import { MissionFrequency, MissionState } from '../game/types';

interface MissionsScreenProps {
  coins: number;
  skinTickets: number;
  missions: MissionState;
  unlockedCharacters?: string[];
  x2CoinBoost?: boolean;
  onClaimMission: (missionId: string, frequency: MissionFrequency) => void;
  onClaimAll: (frequency: MissionFrequency) => void;
  onBack: () => void;
}

type MissionFilter = 'all' | 'claimable' | 'active' | 'claimed';

function formatMissionProgressValue(missionId: string, val: number): string {
  if (missionId.startsWith('wk_playtime_')) {
    const mins = Math.floor(val / 60);
    return `${mins} phút`;
  }
  return val.toLocaleString();
}

export const MissionsScreen: React.FC<MissionsScreenProps> = ({
  coins,
  skinTickets,
  missions,
  unlockedCharacters,
  x2CoinBoost = false,
  onClaimMission,
  onClaimAll,
  onBack,
}) => {
  const coinMult = x2CoinBoost ? 2 : 1;
  const [tab, setTab] = useState<MissionFrequency>('daily');
  const [filter, setFilter] = useState<MissionFilter>('all');
  const synced = syncMissionPeriods(missions);

  const dailyList = getDailyMissions(synced.dailyPeriodKey, unlockedCharacters);
  const weeklyList = getWeeklyMissions(synced.weeklyPeriodKey, unlockedCharacters);

  const list = tab === 'daily' ? dailyList : weeklyList;
  const progressMap = tab === 'daily' ? synced.dailyProgress : synced.weeklyProgress;
  const claimedList = tab === 'daily' ? synced.dailyClaimed : synced.weeklyClaimed;

  const claimableInTab = list.filter(
    (m) => (progressMap[m.id] || 0) >= m.target && !claimedList.includes(m.id)
  );
  const completedCountInTab = list.filter((m) => claimedList.includes(m.id)).length;

  const dailyClaimableCount = dailyList.filter(
    (m) => (synced.dailyProgress[m.id] || 0) >= m.target && !synced.dailyClaimed.includes(m.id)
  ).length;
  const weeklyClaimableCount = weeklyList.filter(
    (m) => (synced.weeklyProgress[m.id] || 0) >= m.target && !synced.weeklyClaimed.includes(m.id)
  ).length;

  // Sort: claimable first, then in-progress sorted by %, then claimed
  const filteredList = list
    .filter((m) => {
      const curr = Math.min(m.target, progressMap[m.id] || 0);
      const isDone = curr >= m.target;
      const isClaimed = claimedList.includes(m.id);
      if (filter === 'claimable') return isDone && !isClaimed;
      if (filter === 'active') return !isDone;
      if (filter === 'claimed') return isClaimed;
      return true;
    })
    .sort((a, b) => {
      const aClaimed = claimedList.includes(a.id) ? 1 : 0;
      const bClaimed = claimedList.includes(b.id) ? 1 : 0;
      if (aClaimed !== bClaimed) return aClaimed - bClaimed;
      const aDone = (progressMap[a.id] || 0) >= a.target ? 1 : 0;
      const bDone = (progressMap[b.id] || 0) >= b.target ? 1 : 0;
      if (aDone !== bDone) return bDone - aDone;
      const aPct = (progressMap[a.id] || 0) / a.target;
      const bPct = (progressMap[b.id] || 0) / b.target;
      return bPct - aPct;
    });

  return (
    <div className="min-h-[100dvh] bg-[#0B0D14] text-slate-100 p-3.5 sm:p-6 md:p-8 pb-[max(1rem,env(safe-area-inset-bottom))] max-w-6xl mx-auto flex flex-col gap-4 sm:gap-5">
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
              Missions ({dailyList.length + weeklyList.length})
            </h1>
            <p className="text-[11px] sm:text-xs text-slate-400 truncate">
              Xoay vòng thông minh từ {MISSION_TYPE_POOL.length} nhiệm vụ · Thưởng tuần x1.3 Xu & Vé Gacha
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {x2CoinBoost && (
            <div className="flex items-center gap-1 px-3 min-h-[44px] bg-emerald-500/15 border border-emerald-400/50 rounded-lg text-emerald-300 text-xs font-mono-num font-bold">
              <Zap className="w-3.5 h-3.5" />
              x2 COIN BOOST
            </div>
          )}
          <div className="flex items-center gap-1.5 px-3 min-h-[44px] bg-fuchsia-950/50 border border-fuchsia-500/40 rounded-lg shrink-0">
            <Ticket className="w-4 h-4 text-fuchsia-300" />
            <span className="font-mono-num text-sm sm:text-base font-bold text-fuchsia-200">
              {skinTickets}
            </span>
          </div>
          <div className="flex items-center gap-2 px-3.5 min-h-[44px] bg-[#141824] border border-slate-800 rounded-lg shrink-0">
            <Coins className="w-4 h-4 text-amber-400" />
            <span className="font-mono-num text-sm sm:text-base font-bold text-amber-300">
              {coins.toLocaleString()}
            </span>
          </div>
        </div>
      </header>

      {/* Tabs + Filters + Claim All */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full lg:w-auto">
          <div className="grid grid-cols-2 sm:flex items-center gap-1 p-1 bg-[#141824] border border-slate-800 rounded-lg w-full sm:w-auto">
            <button
              onClick={() => {
                soundEngine.playSfx('click');
                setTab('daily');
              }}
              className={`px-3 sm:px-4 min-h-[40px] text-xs sm:text-sm font-semibold rounded-md transition-colors flex items-center justify-center gap-1.5 sm:gap-2 ${
                tab === 'daily'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Calendar className="w-4 h-4 shrink-0" />
              Hàng Ngày ({dailyList.length})
              {dailyClaimableCount > 0 && (
                <span className="font-mono-num text-xs font-bold px-1.5 py-0.5 rounded bg-red-600 text-white">
                  {dailyClaimableCount}
                </span>
              )}
            </button>
            <button
              onClick={() => {
                soundEngine.playSfx('click');
                setTab('weekly');
              }}
              className={`px-3 sm:px-4 min-h-[40px] text-xs sm:text-sm font-semibold rounded-md transition-colors flex items-center justify-center gap-1.5 sm:gap-2 ${
                tab === 'weekly'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <CalendarRange className="w-4 h-4 shrink-0" />
              Hàng Tuần ({weeklyList.length})
              {weeklyClaimableCount > 0 && (
                <span className="font-mono-num text-xs font-bold px-1.5 py-0.5 rounded bg-red-600 text-white">
                  {weeklyClaimableCount}
                </span>
              )}
            </button>
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#141824] border border-slate-800 rounded-lg text-xs overflow-x-auto no-scrollbar w-full sm:w-auto">
            {(
              [
                ['all', 'Tất cả'],
                ['claimable', 'Chờ nhận'],
                ['active', 'Đang làm'],
                ['claimed', 'Đã nhận'],
              ] as [MissionFilter, string][]
            ).map(([val, label]) => (
              <button
                key={val}
                onClick={() => {
                  soundEngine.playSfx('click');
                  setFilter(val);
                }}
                className={`flex-1 sm:flex-none whitespace-nowrap px-3 min-h-[36px] rounded font-semibold transition-colors ${
                  filter === val
                    ? 'bg-slate-700 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-3 w-full lg:w-auto">
          <span className="text-xs text-slate-400 font-mono-num">
            {completedCountInTab}/{list.length} đã nhận ·{' '}
            {tab === 'daily' ? synced.dailyPeriodKey : synced.weeklyPeriodKey}
          </span>
          {claimableInTab.length > 0 && (
            <button
              onClick={() => {
                soundEngine.playSfx('buy');
                onClaimAll(tab);
              }}
              className="flex items-center gap-2 px-4 min-h-[42px] bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs sm:text-sm rounded-lg transition-colors shrink-0"
            >
              <Gift className="w-4 h-4" />
              Nhận Tất Cả ({claimableInTab.length})
            </button>
          )}
        </div>
      </div>

      {/* Mission Cards Grid */}
      {filteredList.length === 0 ? (
        <div className="bg-[#141824] border border-slate-800 rounded-xl p-10 text-center text-sm text-slate-400">
          Không có nhiệm vụ nào trong mục lọc này.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filteredList.map((mission) => {
            const current = Math.min(mission.target, progressMap[mission.id] || 0);
            const isCompleted = current >= mission.target;
            const isClaimed = claimedList.includes(mission.id);
            const pct = Math.round((current / mission.target) * 100);

            return (
              <div
                key={mission.id}
                className={`bg-[#141824] border rounded-xl p-4 flex flex-col justify-between gap-3 ${
                  isClaimed
                    ? 'border-slate-800/70 opacity-70'
                    : isCompleted
                      ? 'border-emerald-500/60 bg-emerald-950/10'
                      : 'border-slate-800'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="font-display text-lg font-bold text-white leading-tight">
                        {mission.title}
                      </h2>
                      <p className="text-xs text-slate-400 mt-0.5">{mission.description}</p>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <div className="flex items-center gap-1 font-mono-num text-sm font-bold text-amber-400 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded">
                        <Coins className="w-3.5 h-3.5" />
                        +{mission.reward * coinMult}
                        {x2CoinBoost && (
                          <span className="text-[10px] text-emerald-400 ml-0.5">(x2)</span>
                        )}
                      </div>
                      {mission.ticketReward && mission.ticketReward > 0 && (
                        <div className="flex items-center gap-1 font-mono-num text-[11px] font-bold text-fuchsia-300 bg-fuchsia-500/15 border border-fuchsia-500/35 px-2 py-0.5 rounded">
                          <Ticket className="w-3 h-3" />+{mission.ticketReward} Vé Skin
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] font-mono-num">
                      <span className="text-slate-400">Tiến độ</span>
                      <span className={isCompleted ? 'text-emerald-400 font-bold' : 'text-slate-200'}>
                        {formatMissionProgressValue(mission.id, current)} / {formatMissionProgressValue(mission.id, mission.target)} ({pct}%)
                      </span>
                    </div>
                    <div className="h-1.5 bg-slate-900 rounded-full overflow-hidden border border-slate-800">
                      <div
                        className={`h-full transition-all ${
                          isClaimed
                            ? 'bg-slate-600'
                            : isCompleted
                              ? 'bg-emerald-500'
                              : 'bg-amber-500'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div>
                  {isClaimed ? (
                    <div className="w-full min-h-[40px] px-3 rounded-lg bg-slate-800/80 border border-slate-700 text-slate-400 text-xs font-semibold flex items-center justify-center gap-1.5">
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      Đã nhận thưởng
                    </div>
                  ) : isCompleted ? (
                    <button
                      onClick={() => {
                        soundEngine.playSfx('buy');
                        onClaimMission(mission.id, mission.frequency);
                      }}
                      className="w-full min-h-[42px] px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors active:scale-95"
                    >
                      <Gift className="w-3.5 h-3.5" />
                      Nhận +{mission.reward * coinMult} Xu
                      {mission.ticketReward && mission.ticketReward > 0
                        ? ` & +${mission.ticketReward} Vé Skin`
                        : ''}
                    </button>
                  ) : (
                    <div className="w-full min-h-[40px] px-3 rounded-lg bg-[#0F131F] border border-slate-800 text-slate-500 text-xs font-semibold flex items-center justify-center">
                      Chưa hoàn thành
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
