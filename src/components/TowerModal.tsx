import React from 'react';
import { Award, Check, Flame, Heart, Shield, Shuffle, Skull, Sparkles, Swords, Trophy, X } from 'lucide-react';
import {
  TOWER_DIFFICULTIES,
  TOWER_ENTRY_FEE_COINS,
  TOWER_ROUND_TIME_SEC,
  TOWER_SPAWN_INTERVAL_SEC,
  TOWER_TOTAL_FLOORS,
  TowerAccessoryOffer,
  TowerDifficulty,
  getTowerDifficultyPreset,
  getTowerFloorReward,
  getTowerTotalRewardsForClearedFloor,
  getTowerWaveConfig,
  isTowerBossFloor,
} from '../game/tower';
import { ACCESSORIES } from '../game/shopData';
import { getCharacterById } from '../game/characters';

export interface TowerRunState {
  active: boolean;
  isOnline: boolean;
  characterId: string;
  difficulty: TowerDifficulty;
  currentFloor: number; // 1..10 (next floor to play)
  highestClearedFloor: number;
  hpRatio: number; // 0.1..1
  rage?: number; // 0..100 carried over from previous floor
  pickedAccessories: string[];
  phase: 'pick_map' | 'pick_accessory' | 'victory' | 'defeat';
  accessoryChoices: TowerAccessoryOffer[];
  rewardsClaimed?: boolean;
  entryPaid?: boolean;
}

interface TowerModalProps {
  run: TowerRunState;
  coins?: number;
  towerAttemptsLeft?: number;
  towerAttemptsLimit?: number;
  entryError?: string | null;
  payingEntry?: boolean;
  onChangeDifficulty: (diff: TowerDifficulty) => void;
  onStartFloor: () => void;
  onPickAccessory: (accId: string) => void;
  onCloseAndClaim: () => void;
}

export const TowerModal: React.FC<TowerModalProps> = ({
  run,
  coins,
  towerAttemptsLeft = 2,
  towerAttemptsLimit = 2,
  entryError,
  payingEntry = false,
  onChangeDifficulty,
  onStartFloor,
  onPickAccessory,
  onCloseAndClaim,
}) => {
  const charDef = getCharacterById(run.characterId);
  const diffPreset = getTowerDifficultyPreset(run.difficulty);
  const nextReward = getTowerFloorReward(Math.min(TOWER_TOTAL_FLOORS, run.currentFloor), run.difficulty);
  const totalRewards = getTowerTotalRewardsForClearedFloor(run.highestClearedFloor, run.difficulty);
  const isNextBoss = isTowerBossFloor(run.currentFloor);
  const waveCfg = getTowerWaveConfig(run.currentFloor, run.difficulty);
  const canPickDifficulty = run.highestClearedFloor === 0 && run.currentFloor === 1;
  const needsEntryFee = run.currentFloor === 1 && !run.entryPaid;
  const outOfDailyAttempts = needsEntryFee && towerAttemptsLeft <= 0;
  const notEnoughCoins =
    needsEntryFee && typeof coins === 'number' && coins < TOWER_ENTRY_FEE_COINS;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-5 overflow-y-auto">
      <div className="w-full max-w-4xl bg-[#0F131F] border border-amber-500/40 rounded-2xl shadow-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-4 bg-gradient-to-r from-amber-950/60 via-[#141824] to-emerald-950/50 border-b border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-400/50 flex items-center justify-center text-amber-300 shrink-0">
              <Trophy className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-xl sm:text-2xl font-extrabold uppercase tracking-wide text-amber-200 truncate">
                Leo Tháp 10 Tầng {run.isOnline ? '· Online' : '· Single'}
              </h2>
              <p className="text-xs text-slate-300 truncate">
                Tướng: <span className="font-semibold text-white">{charDef.name}</span> · Đánh quái theo đợt · Bản đồ RANDOM · T5 & T10 Boss Normal
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCloseAndClaim}
            className="p-2 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 border border-slate-700 shrink-0"
            title={run.highestClearedFloor > 0 ? 'Nhận thưởng & rời tháp' : 'Rời tháp'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          {/* 10-Floor Progress Track */}
          <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
            {Array.from({ length: TOWER_TOTAL_FLOORS }, (_, idx) => {
              const f = idx + 1;
              const cleared = f <= run.highestClearedFloor;
              const current = f === run.currentFloor && (run.phase === 'pick_map' || run.phase === 'pick_accessory');
              const boss = isTowerBossFloor(f);
              return (
                <div
                  key={f}
                  className={`relative rounded-lg px-1.5 py-2 text-center border text-xs font-bold transition-all ${
                    cleared
                      ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                      : current
                        ? 'bg-amber-500/25 border-amber-400 text-amber-100 ring-1 ring-amber-400/60'
                        : boss
                          ? 'bg-rose-950/50 border-rose-500/40 text-rose-300'
                          : 'bg-[#141824] border-slate-800 text-slate-500'
                  }`}
                >
                  <div className="flex items-center justify-center gap-0.5">
                    {cleared ? <Check className="w-3 h-3" /> : boss ? <Skull className="w-3 h-3" /> : null}
                    <span>T{f}</span>
                  </div>
                  {boss && <div className="text-[9px] uppercase text-rose-300 font-semibold">Boss</div>}
                </div>
              );
            })}
          </div>

          {/* Status Row */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-[#141824] border border-slate-800 rounded-xl p-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-slate-300">
                <Heart className="w-4 h-4 text-rose-400" />
                <span>HP / Nộ giữ lại</span>
              </div>
              <span className="font-mono text-xs sm:text-sm font-bold text-rose-300">
                {Math.round(run.hpRatio * 100)}% <span className="text-slate-600">·</span>{' '}
                <span className="text-amber-300">{Math.round(run.rage ?? 0)}%</span>
              </span>
            </div>
            <div className="bg-[#141824] border border-slate-800 rounded-xl p-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs text-slate-300">
                <Award className="w-4 h-4 text-amber-400" />
                <span>Thưởng đã đạt</span>
              </div>
              <span className="text-xs font-bold text-amber-200">
                {totalRewards.coins} Xu · {totalRewards.skinTickets} Vé · {totalRewards.rankPoints} RP
              </span>
            </div>
            <div className="bg-[#141824] border border-slate-800 rounded-xl p-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs text-slate-300">
                <Shield className="w-4 h-4 text-cyan-400" />
                <span>Phụ kiện MAX</span>
              </div>
              <span className="text-xs font-bold text-cyan-300">{run.pickedAccessories.length} món (Lv.10)</span>
            </div>
          </div>

          {run.pickedAccessories.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {run.pickedAccessories.map((id, i) => {
                const acc = ACCESSORIES.find((a) => a.id === id);
                return (
                  <span
                    key={`${id}-${i}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-950/60 border border-cyan-500/40 text-cyan-200 text-[11px] font-semibold"
                  >
                    <Sparkles className="w-3 h-3 text-cyan-300" />
                    {acc?.name || id} · MAX
                  </span>
                );
              })}
            </div>
          )}

          {/* Phase: Pick 1 of 3 Random Max-Lv Accessories */}
          {run.phase === 'pick_accessory' && (
            <div className="space-y-3">
              <h3 className="font-display text-lg font-bold uppercase text-emerald-300 flex items-center gap-2">
                <Sparkles className="w-5 h-5" />
                Vượt Tầng {run.highestClearedFloor}! Hồi +30% HP — Chọn 1 phụ kiện MAX Lv.10
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {run.accessoryChoices.map((choice) => (
                  <button
                    key={choice.id}
                    type="button"
                    onClick={() => onPickAccessory(choice.id)}
                    className="group text-left bg-[#141824] hover:bg-emerald-950/40 border border-slate-700 hover:border-emerald-400/70 rounded-xl p-4 transition-all active:scale-[0.98] space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className="font-display text-base font-bold uppercase"
                        style={{ color: choice.color || '#6EE7B7' }}
                      >
                        {choice.name}
                      </span>
                      <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/50 text-emerald-200">
                        MAX LV.{choice.level}
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">{choice.description}</p>
                    <div className="text-[11px] text-emerald-300 font-semibold">+ {choice.strengthText}</div>
                    {choice.weaknessText && (
                      <div className="text-[10px] text-rose-300/90">- {choice.weaknessText}</div>
                    )}
                    <div className="pt-1 text-center text-xs font-bold uppercase text-amber-300 group-hover:text-emerald-200">
                      Chọn món này
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Phase: Ready for Next Floor (Forced Random Map + Difficulty Picker on Floor 1) */}
          {run.phase === 'pick_map' && (
            <div className="space-y-4">
              {canPickDifficulty && (
                <div className="space-y-2">
                  <div className="text-xs font-bold uppercase text-slate-300 tracking-wide">
                    Chọn độ khó Leo Tháp:
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {TOWER_DIFFICULTIES.map((d) => {
                      const active = run.difficulty === d.id;
                      return (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => onChangeDifficulty(d.id)}
                          className={`rounded-xl px-3 py-2.5 border text-left transition-all active:scale-95 ${
                            active
                              ? 'bg-amber-500/25 border-amber-400 text-white'
                              : 'bg-[#141824] border-slate-800 text-slate-300 hover:border-slate-600'
                          }`}
                        >
                          <div className="text-sm font-extrabold uppercase">{d.label}</div>
                          <div className="text-[10px] text-slate-300 mt-0.5">{d.desc}</div>
                          <div className="text-[9.5px] font-semibold text-emerald-300 mt-1 leading-tight">
                            Buff bạn: {d.playerBuff.label}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="rounded-xl bg-[#141824] border border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="font-display text-lg font-bold uppercase text-amber-200 flex items-center gap-2">
                    <Shuffle className="w-5 h-5 text-cyan-400" />
                    Tầng {run.currentFloor}/{TOWER_TOTAL_FLOORS} — Bản đồ RANDOM bắt buộc
                    {isNextBoss && (
                      <span className="px-2 py-0.5 rounded bg-rose-600/30 border border-rose-400/60 text-rose-200 text-xs flex items-center gap-1">
                        <Flame className="w-3.5 h-3.5" /> Boss Normal
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-300">
                    {isNextBoss
                      ? `Khiêu chiến Boss Hắc Đế Hư Không (chế độ Easy) · Thời gian: ${TOWER_ROUND_TIME_SEC}s (3:00).`
                      : `${waveCfg.totalMonsters} tướng (28 nhân vật, 1/2 HP & chỉ số) · Hạ hết đợt hiện tại hoặc sau ${TOWER_SPAWN_INTERVAL_SEC}s quái mới ra tiếp · Thời gian: ${TOWER_ROUND_TIME_SEC}s (3:00).`}
                  </p>
                  <p className="text-[11px] font-semibold text-emerald-300">
                    Buff độ khó của bạn: {diffPreset.playerBuff.label}
                  </p>
                  <p className={`text-[11px] font-semibold ${needsEntryFee ? (outOfDailyAttempts ? 'text-rose-300' : 'text-amber-300') : 'text-cyan-300'}`}>
                    {needsEntryFee
                      ? `Phí tham gia: ${TOWER_ENTRY_FEE_COINS.toLocaleString()} Xu (lên tầng 2–10 miễn phí) · Lượt hôm nay: ${towerAttemptsLeft}/${towerAttemptsLimit}${
                          typeof coins === 'number' ? ` · Bạn có: ${coins.toLocaleString()} Xu` : ''
                        }`
                      : `Phí vào tầng: Miễn phí (đã đóng phí vào tháp) · Lượt hôm nay: ${towerAttemptsLeft}/${towerAttemptsLimit}`}
                  </p>
                </div>
                <div className="text-right text-xs">
                  <div className="text-slate-400">
                    Độ khó: <strong className="text-white">{diffPreset.label}</strong>
                  </div>
                  <div className="font-bold text-amber-300 mt-0.5">
                    Thưởng: {nextReward.coins} Xu
                    {nextReward.skinTickets > 0 ? ` + ${nextReward.skinTickets} Vé` : ''} + {nextReward.rankPoints} RP
                  </div>
                </div>
              </div>

              {(entryError || outOfDailyAttempts || notEnoughCoins) && (
                <div className="rounded-lg bg-rose-950/60 border border-rose-500/50 px-3 py-2 text-xs font-semibold text-rose-200">
                  {entryError ||
                    (outOfDailyAttempts
                      ? `Bạn đã hết lượt Leo Tháp hôm nay (${towerAttemptsLimit}/${towerAttemptsLimit})! Hãy quay lại vào ngày mai.`
                      : `Bạn không đủ ${TOWER_ENTRY_FEE_COINS.toLocaleString()} Xu để tham gia Leo Tháp! (Hiện có: ${(coins ?? 0).toLocaleString()} Xu)`)}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={onCloseAndClaim}
                  className="px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold uppercase text-slate-200"
                >
                  {run.highestClearedFloor > 0 ? 'Dừng & Nhận Thưởng' : 'Thoát'}
                </button>
                <button
                  type="button"
                  disabled={payingEntry || outOfDailyAttempts || notEnoughCoins}
                  onClick={onStartFloor}
                  className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 font-display text-lg font-extrabold uppercase tracking-wide shadow-lg shadow-amber-500/25 active:scale-95"
                >
                  <Swords className="w-5 h-5" />
                  {payingEntry
                    ? 'Đang trừ phí...'
                    : outOfDailyAttempts
                      ? 'Hết Lượt Hôm Nay'
                      : needsEntryFee
                        ? `Trả ${TOWER_ENTRY_FEE_COINS.toLocaleString()} Xu & Đánh Tầng 1`
                        : `Đánh Tầng ${run.currentFloor} (Map Random)`}
                </button>
              </div>
            </div>
          )}

          {/* Phase: Victory / Defeat */}
          {(run.phase === 'victory' || run.phase === 'defeat') && (
            <div className="text-center py-6 space-y-4">
              <div
                className={`font-display text-3xl sm:text-4xl font-extrabold uppercase ${
                  run.phase === 'victory' ? 'text-amber-300' : 'text-rose-400'
                }`}
              >
                {run.phase === 'victory'
                  ? 'CHINH PHỤC ĐỈNH THÁP 10/10!'
                  : `DỪNG BƯỚC TẠI TẦNG ${run.currentFloor}`}
              </div>
              <p className="text-sm text-slate-300">
                Đã vượt <strong className="text-white">{run.highestClearedFloor}/{TOWER_TOTAL_FLOORS}</strong> tầng ({diffPreset.label}) · Tổng phần thưởng:{' '}
                <strong className="text-amber-300">{totalRewards.coins} Xu</strong> ·{' '}
                <strong className="text-emerald-300">{totalRewards.skinTickets} Vé Skin</strong> ·{' '}
                <strong className="text-cyan-300">{totalRewards.rankPoints} RP</strong>
              </p>
              <button
                type="button"
                onClick={onCloseAndClaim}
                className="px-7 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display text-lg font-extrabold uppercase tracking-wide"
              >
                Nhận Thưởng & Đóng
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
