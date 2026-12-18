import React, { useState } from 'react';
import { ArrowLeft, ArrowUpCircle, CheckCircle2, Coins, Lock, ShoppingBag, Shield } from 'lucide-react';
import { CHARACTERS } from '../game/characters';
import {
  ACCESSORIES,
  formatAccessoryBonuses,
  getAccessoryUpgradeCost,
  getCharacterLevelScale,
  getCharacterUpgradeCost,
  getCharacterUpgradeMissionProgress,
  getExpertWinsForChar,
  hasAffordableAccessory,
  hasAffordableCharacter,
  MAX_ACCESSORY_LEVEL,
  MAX_CHARACTER_LEVEL,
  REQUIRED_EXPERT_WINS_TO_UNLOCK,
} from '../game/shopData';
import { CharacterUpgradeProgress } from '../game/types';
import { soundEngine } from '../game/audio';
import { CanvasCharacterPreview } from './CanvasCharacterPreview';

interface ShopScreenProps {
  coins: number;
  unlockedCharacters: string[];
  characterLevels: Record<string, number>;
  expertWinsByChar: Record<string, number>;
  characterUpgradeProgress: Record<string, CharacterUpgradeProgress>;
  unlockedAccessories: string[];
  accessoryLevels: Record<string, number>;
  equippedP1: string[];
  equippedP2: string[];
  onBuyCharacter: (charId: string, price: number) => void;
  onUpgradeCharacter: (charId: string) => void;
  onBuyAccessory: (accId: string, price: number) => void;
  onUpgradeAccessory: (accId: string) => void;
  onToggleEquipAccessory: (player: 0 | 1, accId: string) => void;
  onBack: () => void;
}

export const ShopScreen: React.FC<ShopScreenProps> = ({
  coins,
  unlockedCharacters,
  characterLevels,
  expertWinsByChar,
  characterUpgradeProgress,
  unlockedAccessories,
  accessoryLevels,
  equippedP1,
  equippedP2,
  onBuyCharacter,
  onUpgradeCharacter,
  onBuyAccessory,
  onUpgradeAccessory,
  onToggleEquipAccessory,
  onBack,
}) => {
  const [tab, setTab] = useState<'characters' | 'accessories'>('characters');
  const [equipTarget, setEquipTarget] = useState<0 | 1>(0);

  const orderedCharacters = [
    ...CHARACTERS.filter((c) => c.category === 'shop'),
    ...CHARACTERS.filter((c) => c.category === 'starter'),
  ];
  const hasAffordableChar = hasAffordableCharacter(
    coins,
    unlockedCharacters,
    CHARACTERS,
    expertWinsByChar
  );
  const hasAffordableAcc = hasAffordableAccessory(coins, unlockedAccessories);

  return (
    <div className="min-h-[100dvh] bg-[#0B0D14] text-slate-100 p-3.5 sm:p-6 md:p-8 pb-[max(1rem,env(safe-area-inset-bottom))] flex flex-col max-w-7xl mx-auto">
      <header className="flex flex-wrap items-center justify-between gap-3 sm:gap-4 pb-4 sm:pb-6 border-b border-slate-800">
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
              Arena Shop
            </h1>
            <p className="text-[11px] sm:text-xs text-slate-400 truncate">
              Nhân vật Lv.{MAX_CHARACTER_LEVEL} &amp; Phụ kiện Lv.{MAX_ACCESSORY_LEVEL}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 px-3.5 min-h-[44px] bg-[#141824] border border-slate-800 rounded-lg shrink-0">
          <Coins className="w-4 h-4 text-amber-400" />
          <span className="font-mono-num text-sm sm:text-base font-bold text-amber-300">
            {coins.toLocaleString()}
          </span>
        </div>

        <div className="w-full sm:w-auto grid grid-cols-2 sm:flex items-center gap-1 p-1 bg-[#141824] border border-slate-800 rounded-lg">
          <button
            onClick={() => {
              soundEngine.playSfx('click');
              setTab('characters');
            }}
            className={`relative px-3 sm:px-4 min-h-[40px] text-xs sm:text-sm font-semibold rounded-md transition-colors flex items-center justify-center gap-1.5 sm:gap-2 ${
              tab === 'characters'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <ShoppingBag className="w-4 h-4 shrink-0" />
            Characters ({orderedCharacters.length})
            {hasAffordableChar && (
              <span
                aria-label="Có nhân vật đủ tiền mua"
                className="w-4 h-4 rounded-full bg-red-600 text-white font-mono-num text-[10px] font-black flex items-center justify-center ring-2 ring-[#141824] animate-pulse shrink-0"
              >
                !
              </span>
            )}
          </button>
          <button
            onClick={() => {
              soundEngine.playSfx('click');
              setTab('accessories');
            }}
            className={`relative px-3 sm:px-4 min-h-[40px] text-xs sm:text-sm font-semibold rounded-md transition-colors flex items-center justify-center gap-1.5 sm:gap-2 ${
              tab === 'accessories'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Shield className="w-4 h-4 shrink-0" />
            Accessories ({ACCESSORIES.length})
            {hasAffordableAcc && (
              <span
                aria-label="Có phụ kiện đủ tiền mua"
                className="w-4 h-4 rounded-full bg-red-600 text-white font-mono-num text-[10px] font-black flex items-center justify-center ring-2 ring-[#141824] animate-pulse shrink-0"
              >
                !
              </span>
            )}
          </button>
        </div>
      </header>

      {tab === 'characters' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5 sm:gap-5 pt-4 sm:pt-6">
          {orderedCharacters.map((char) => {
            const owned = unlockedCharacters.includes(char.id);
            const level = Math.max(1, Math.min(MAX_CHARACTER_LEVEL, characterLevels[char.id] || 1));
            const isMaxLevel = level >= MAX_CHARACTER_LEVEL;
            const upgradeCost = getCharacterUpgradeCost(char, level);
            const scale = getCharacterLevelScale(owned ? level : 1);
            const nextScale = getCharacterLevelScale(Math.min(MAX_CHARACTER_LEVEL, level + 1));
            const expertWins = getExpertWinsForChar(expertWinsByChar, char.id);
            const meetsExpertReq = expertWins >= REQUIRED_EXPERT_WINS_TO_UNLOCK;
            const upgradeMission = getCharacterUpgradeMissionProgress(
              char.id,
              level,
              characterUpgradeProgress[char.id]
            );
            const canAfford = !owned && char.price > 0 && coins >= char.price && meetsExpertReq;
            const canUpgrade =
              owned && !isMaxLevel && coins >= upgradeCost && upgradeMission.completed;

            return (
              <div
                key={char.id}
                className="relative bg-[#141824] border border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                {canAfford && (
                  <span
                    aria-label="Đủ tiền mua nhân vật này"
                    className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-red-600 text-white font-mono-num text-xs font-black flex items-center justify-center shadow-lg shadow-red-600/50 ring-2 ring-[#0B0D14] animate-pulse"
                  >
                    !
                  </span>
                )}
                <div className="flex gap-4">
                  <div className="bg-[#0B0D14] border border-slate-800 rounded-lg p-2 shrink-0">
                    <CanvasCharacterPreview charId={char.id} width={92} height={92} />
                  </div>
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-slate-400 truncate">{char.archetype}</span>
                      {owned && (
                        <span className="font-mono-num text-[11px] font-bold px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300 shrink-0">
                          Lv.{level}/{MAX_CHARACTER_LEVEL}
                        </span>
                      )}
                    </div>
                    <h2 className="font-display text-2xl font-bold uppercase text-white truncate">
                      {char.name}
                    </h2>
                    <div className="text-xs text-amber-400 font-medium">{char.title}</div>
                    <div className="text-[11px] text-slate-300 pt-1 font-mono-num">
                      HP {Math.round(char.stats.hp * scale.hpMult)} · DMG {Math.round(char.stats.damage * scale.dmgMult)} · DEF {Math.round(char.stats.defense * scale.defMult)} · SPD {Math.round(char.stats.speed * scale.spdMult)}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5 border-t border-slate-800 pt-3">
                  <div className="text-xs text-sky-400 font-medium">
                    Nội tại: {char.passiveName}
                  </div>
                  <p className="text-xs text-slate-300 line-clamp-2">{char.passiveDesc}</p>
                  <div className="text-[11px] text-slate-400 pt-1">
                    Skills: {char.skills.map((s) => s.name).join(' · ')}
                  </div>
                  {owned && !isMaxLevel && (
                    <div className="space-y-2 pt-0.5">
                      <div className="text-[11px] font-mono-num text-emerald-300">
                        Lv.{level + 1}: +{Math.round((nextScale.hpMult - 1) * 100)}% HP/DMG · +{Math.round((nextScale.defMult - 1) * 100)}% DEF · +{Math.round((nextScale.spdMult - 1) * 100)}% SPD
                      </div>
                      {upgradeMission.mission && (
                        <div className="bg-[#0B0D14] border border-slate-800 rounded-lg px-2.5 py-2 space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-semibold text-sky-300 truncate">
                              NV lên Lv.{level + 1}: {upgradeMission.mission.title}
                            </span>
                            <span className="text-[10px] font-mono-num text-slate-400 shrink-0">
                              Bot Normal+
                            </span>
                          </div>
                          {upgradeMission.rows.map((row) => (
                            <div key={row.label} className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="flex items-center gap-1.5 text-slate-300 min-w-0 truncate">
                                {row.done ? (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                ) : (
                                  <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                )}
                                <span className="truncate">{row.label}</span>
                              </span>
                              <span
                                className={`font-mono-num font-bold shrink-0 ${
                                  row.done ? 'text-emerald-400' : 'text-amber-300'
                                }`}
                              >
                                {row.current.toLocaleString()}/{row.target.toLocaleString()}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  {!owned && char.price > 0 && (
                    <div className="mt-2 bg-[#0B0D14] border border-slate-800 rounded-lg px-2.5 py-2 space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="flex items-center gap-1.5 text-slate-300 font-medium min-w-0 truncate">
                          {meetsExpertReq ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          ) : (
                            <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          )}
                          <span className="truncate">
                            Thắng {char.name} Bot Expert
                          </span>
                        </span>
                        <span
                          className={`font-mono-num font-bold shrink-0 ${
                            meetsExpertReq ? 'text-emerald-400' : 'text-amber-300'
                          }`}
                        >
                          {Math.min(REQUIRED_EXPERT_WINS_TO_UNLOCK, expertWins)}/{REQUIRED_EXPERT_WINS_TO_UNLOCK}
                        </span>
                      </div>
                      <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full transition-all ${
                            meetsExpertReq ? 'bg-emerald-500' : 'bg-amber-400'
                          }`}
                          style={{
                            width: `${Math.min(
                              100,
                              (expertWins / REQUIRED_EXPERT_WINS_TO_UNLOCK) * 100
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {owned ? (
                  isMaxLevel ? (
                    <div className="flex items-center justify-center gap-2 min-h-[44px] bg-amber-500/15 border border-amber-500/40 rounded-lg text-amber-300 text-sm font-semibold">
                      Tối Đa Lv.{MAX_CHARACTER_LEVEL}
                    </div>
                  ) : (
                    <button
                      disabled={!canUpgrade}
                      onClick={() => {
                        soundEngine.playSfx('buy');
                        onUpgradeCharacter(char.id);
                      }}
                      className={`w-full min-h-[44px] px-3 rounded-lg font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors ${
                        canUpgrade
                          ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                          : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {upgradeMission.completed ? (
                        <>
                          <ArrowUpCircle className="w-4 h-4 shrink-0" />
                          Nâng cấp Lv.{level + 1} · {upgradeCost} Coins
                        </>
                      ) : (
                        <>
                          <Lock className="w-4 h-4 shrink-0" />
                          Hoàn thành NV đặc biệt · {upgradeCost} Coins
                        </>
                      )}
                    </button>
                  )
                ) : (
                  <button
                    disabled={!canAfford}
                    onClick={() => {
                      soundEngine.playSfx('buy');
                      onBuyCharacter(char.id, char.price);
                    }}
                    className={`w-full min-h-[44px] px-3 rounded-lg font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors ${
                      canAfford
                        ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                        : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    {meetsExpertReq ? (
                      <>
                        <Coins className="w-4 h-4 shrink-0" />
                        Mua nhân vật · {char.price} Coins
                      </>
                    ) : (
                      <>
                        <Lock className="w-4 h-4 shrink-0" />
                        Thắng {Math.min(REQUIRED_EXPERT_WINS_TO_UNLOCK, expertWins)}/{REQUIRED_EXPERT_WINS_TO_UNLOCK} Expert · {char.price} Coins
                      </>
                    )}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="pt-4 sm:pt-6 space-y-4 sm:space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#141824] border border-slate-800 rounded-xl p-3.5 sm:p-4">
            <div className="text-xs sm:text-sm text-slate-300">
              Mỗi đấu sĩ mang tối đa <span className="font-bold text-white">2 phụ kiện</span>. Nâng cấp tối đa{' '}
              <span className="font-bold text-amber-400">Lv.{MAX_ACCESSORY_LEVEL}</span> (giá nâng cấp tăng cấp số nhân 1.25x).
            </div>
            <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto shrink-0">
              <span className="hidden sm:inline text-xs text-slate-400">Trang bị cho:</span>
              <button
                onClick={() => setEquipTarget(0)}
                className={`px-3 min-h-[40px] text-xs font-semibold rounded-md transition-colors ${
                  equipTarget === 0
                    ? 'bg-red-600 text-white'
                    : 'bg-slate-800 text-slate-300'
                }`}
              >
                Player 1 ({equippedP1.length}/2)
              </button>
              <button
                onClick={() => setEquipTarget(1)}
                className={`px-3 min-h-[40px] text-xs font-semibold rounded-md transition-colors ${
                  equipTarget === 1
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-800 text-slate-300'
                }`}
              >
                P2 / Bot ({equippedP2.length}/2)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
            {ACCESSORIES.map((acc) => {
              const owned = unlockedAccessories.includes(acc.id);
              const level = Math.max(1, Math.min(MAX_ACCESSORY_LEVEL, accessoryLevels[acc.id] || 1));
              const isMaxLevel = level >= MAX_ACCESSORY_LEVEL;
              const upgradeCost = getAccessoryUpgradeCost(acc, level);
              const canAfford = !owned && coins >= acc.price;
              const canUpgrade = owned && !isMaxLevel && coins >= upgradeCost;
              const currentList = equipTarget === 0 ? equippedP1 : equippedP2;
              const isEquipped = currentList.includes(acc.id);

              return (
                <div
                  key={acc.id}
                  className="relative bg-[#141824] border border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-4"
                >
                  {canAfford && (
                    <span
                      aria-label="Đủ tiền mua phụ kiện này"
                      className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-red-600 text-white font-mono-num text-xs font-black flex items-center justify-center shadow-lg shadow-red-600/50 ring-2 ring-[#0B0D14] animate-pulse"
                    >
                      !
                    </span>
                  )}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span
                        className="w-8 h-8 rounded-lg flex items-center justify-center border border-slate-700"
                        style={{ backgroundColor: `${acc.color}22` }}
                      >
                        <Shield className="w-4 h-4" style={{ color: acc.color }} />
                      </span>
                      <div className="flex items-center gap-2">
                        {owned && (
                          <span className="font-mono-num text-[11px] font-bold px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300">
                            Lv.{level}/{MAX_ACCESSORY_LEVEL}
                          </span>
                        )}
                        <span className="text-xs text-slate-400 capitalize">{acc.category}</span>
                      </div>
                    </div>
                    <h3 className="font-display text-xl font-bold text-white">{acc.name}</h3>
                    <p className="text-xs text-slate-300 leading-relaxed">{acc.description}</p>
                    <div className="text-[11px] font-mono-num font-semibold text-sky-300 bg-[#0B0D14] border border-slate-800 rounded-md px-2.5 py-1.5">
                      Hiệu lực Lv.{owned ? level : 1}: {formatAccessoryBonuses(acc, owned ? level : 1)}
                    </div>
                  </div>

                  {owned ? (
                    <div className="space-y-2">
                      <button
                        onClick={() => {
                          soundEngine.playSfx('click');
                          onToggleEquipAccessory(equipTarget, acc.id);
                        }}
                        className={`w-full min-h-[42px] rounded-lg text-sm font-semibold transition-colors ${
                          isEquipped
                            ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                            : 'bg-slate-800 text-white hover:bg-slate-700'
                        }`}
                      >
                        {isEquipped
                          ? `Đang trang bị (P${equipTarget + 1})`
                          : `Trang bị cho P${equipTarget + 1}`}
                      </button>

                      {isMaxLevel ? (
                        <div className="w-full min-h-[40px] flex items-center justify-center rounded-lg text-xs font-semibold text-center bg-amber-500/15 border border-amber-500/40 text-amber-300">
                          Tối Đa Lv.{MAX_ACCESSORY_LEVEL}
                        </div>
                      ) : (
                        <button
                          disabled={!canUpgrade}
                          onClick={() => {
                            soundEngine.playSfx('buy');
                            onUpgradeAccessory(acc.id);
                          }}
                          className={`w-full min-h-[42px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                            canUpgrade
                              ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                              : 'bg-slate-900 border border-slate-800 text-slate-500 cursor-not-allowed'
                          }`}
                        >
                          <ArrowUpCircle className="w-3.5 h-3.5" />
                          Nâng cấp Lv.{level + 1} · {upgradeCost} Coins
                        </button>
                      )}
                    </div>
                  ) : (
                    <button
                      disabled={!canAfford}
                      onClick={() => {
                        soundEngine.playSfx('buy');
                        onBuyAccessory(acc.id, acc.price);
                      }}
                      className={`w-full min-h-[44px] rounded-lg text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                        canAfford
                          ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                          : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      <Coins className="w-4 h-4" />
                      {acc.price} Coins
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
