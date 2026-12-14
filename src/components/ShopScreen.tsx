import React, { useState } from 'react';
import { ArrowLeft, ArrowUpCircle, Coins, Check, ShoppingBag, Shield } from 'lucide-react';
import { CHARACTERS } from '../game/characters';
import {
  ACCESSORIES,
  formatAccessoryBonuses,
  getAccessoryUpgradeCost,
  MAX_ACCESSORY_LEVEL,
} from '../game/shopData';
import { soundEngine } from '../game/audio';
import { CanvasCharacterPreview } from './CanvasCharacterPreview';

interface ShopScreenProps {
  coins: number;
  unlockedCharacters: string[];
  unlockedAccessories: string[];
  accessoryLevels: Record<string, number>;
  equippedP1: string[];
  equippedP2: string[];
  onBuyCharacter: (charId: string, price: number) => void;
  onBuyAccessory: (accId: string, price: number) => void;
  onUpgradeAccessory: (accId: string) => void;
  onToggleEquipAccessory: (player: 0 | 1, accId: string) => void;
  onBack: () => void;
}

export const ShopScreen: React.FC<ShopScreenProps> = ({
  coins,
  unlockedCharacters,
  unlockedAccessories,
  accessoryLevels,
  equippedP1,
  equippedP2,
  onBuyCharacter,
  onBuyAccessory,
  onUpgradeAccessory,
  onToggleEquipAccessory,
  onBack,
}) => {
  const [tab, setTab] = useState<'characters' | 'accessories'>('characters');
  const [equipTarget, setEquipTarget] = useState<0 | 1>(0);

  const shopCharacters = CHARACTERS.filter((c) => c.category === 'shop');

  return (
    <div className="min-h-screen bg-[#0B0D14] text-slate-100 p-6 md:p-8 flex flex-col max-w-7xl mx-auto">
      <header className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-slate-800">
        <div className="flex items-center gap-4">
          <button
            onClick={() => {
              soundEngine.playSfx('click');
              onBack();
            }}
            className="flex items-center gap-2 px-4 py-2 bg-[#141824] hover:bg-[#1E2436] border border-slate-700 rounded-lg text-sm font-medium transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>
          <div>
            <h1 className="font-display text-3xl font-bold uppercase tracking-wide text-white">
              Chaos Shop
            </h1>
            <p className="text-xs text-slate-400">
              Mở khóa {shopCharacters.length} chiến binh độc đáo và nâng cấp phụ kiện tối đa cấp 10
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1 p-1 bg-[#141824] border border-slate-800 rounded-lg">
            <button
              onClick={() => {
                soundEngine.playSfx('click');
                setTab('characters');
              }}
              className={`px-4 py-2 text-sm font-semibold rounded-md transition-colors flex items-center gap-2 ${
                tab === 'characters'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <ShoppingBag className="w-4 h-4" />
              Characters ({shopCharacters.length})
            </button>
            <button
              onClick={() => {
                soundEngine.playSfx('click');
                setTab('accessories');
              }}
              className={`px-4 py-2 text-sm font-semibold rounded-md transition-colors flex items-center gap-2 ${
                tab === 'accessories'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Shield className="w-4 h-4" />
              Accessories (8)
            </button>
          </div>

          <div className="flex items-center gap-2 px-4 py-2.5 bg-[#141824] border border-slate-800 rounded-lg">
            <Coins className="w-4 h-4 text-amber-400" />
            <span className="font-mono-num text-base font-bold text-amber-300">
              {coins.toLocaleString()}
            </span>
          </div>
        </div>
      </header>

      {tab === 'characters' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 pt-6">
          {shopCharacters.map((char) => {
            const owned = unlockedCharacters.includes(char.id);
            const canAfford = coins >= char.price;

            return (
              <div
                key={char.id}
                className="bg-[#141824] border border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="flex gap-4">
                  <div className="bg-[#0B0D14] border border-slate-800 rounded-lg p-2 shrink-0">
                    <CanvasCharacterPreview charId={char.id} width={92} height={92} />
                  </div>
                  <div className="space-y-1 min-w-0">
                    <div className="text-xs text-slate-400">{char.archetype}</div>
                    <h2 className="font-display text-2xl font-bold uppercase text-white truncate">
                      {char.name}
                    </h2>
                    <div className="text-xs text-amber-400 font-medium">{char.title}</div>
                    <div className="text-[11px] text-slate-400 pt-1 font-mono-num">
                      HP {char.stats.hp} · DMG {char.stats.damage} · SPD {char.stats.speed}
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
                </div>

                {owned ? (
                  <div className="flex items-center justify-center gap-2 py-2.5 bg-emerald-500/15 border border-emerald-500/40 rounded-lg text-emerald-400 text-sm font-semibold">
                    <Check className="w-4 h-4" />
                    Đã sở hữu
                  </div>
                ) : (
                  <button
                    disabled={!canAfford}
                    onClick={() => {
                      soundEngine.playSfx('buy');
                      onBuyCharacter(char.id, char.price);
                    }}
                    className={`w-full py-2.5 rounded-lg font-semibold text-sm flex items-center justify-center gap-2 transition-colors ${
                      canAfford
                        ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                        : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    <Coins className="w-4 h-4" />
                    Mua nhân vật · {char.price} Coins
                  </button>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="pt-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 bg-[#141824] border border-slate-800 rounded-xl p-4">
            <div className="text-sm text-slate-300">
              Mỗi đấu sĩ mang tối đa <span className="font-bold text-white">2 phụ kiện</span>. Nâng cấp tối đa{' '}
              <span className="font-bold text-amber-400">Lv.{MAX_ACCESSORY_LEVEL}</span> (giá nâng cấp tăng cấp số nhân 1.25x).
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-400">Trang bị cho:</span>
              <button
                onClick={() => setEquipTarget(0)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  equipTarget === 0
                    ? 'bg-red-600 text-white'
                    : 'bg-slate-800 text-slate-300'
                }`}
              >
                Player 1 ({equippedP1.length}/2)
              </button>
              <button
                onClick={() => setEquipTarget(1)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  equipTarget === 1
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-800 text-slate-300'
                }`}
              >
                Player 2 / Bot ({equippedP2.length}/2)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {ACCESSORIES.map((acc) => {
              const owned = unlockedAccessories.includes(acc.id);
              const level = Math.max(1, Math.min(MAX_ACCESSORY_LEVEL, accessoryLevels[acc.id] || 1));
              const isMaxLevel = level >= MAX_ACCESSORY_LEVEL;
              const upgradeCost = getAccessoryUpgradeCost(acc, level);
              const canAfford = coins >= acc.price;
              const canUpgrade = owned && !isMaxLevel && coins >= upgradeCost;
              const currentList = equipTarget === 0 ? equippedP1 : equippedP2;
              const isEquipped = currentList.includes(acc.id);

              return (
                <div
                  key={acc.id}
                  className="bg-[#141824] border border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-4"
                >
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
                        className={`w-full py-2 rounded-lg text-sm font-semibold transition-colors ${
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
                        <div className="w-full py-2 rounded-lg text-xs font-semibold text-center bg-amber-500/15 border border-amber-500/40 text-amber-300">
                          Tối Đa Lv.{MAX_ACCESSORY_LEVEL}
                        </div>
                      ) : (
                        <button
                          disabled={!canUpgrade}
                          onClick={() => {
                            soundEngine.playSfx('buy');
                            onUpgradeAccessory(acc.id);
                          }}
                          className={`w-full py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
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
                      className={`w-full py-2.5 rounded-lg text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors ${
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
