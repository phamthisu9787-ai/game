import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpCircle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Coins,
  Crown,
  Eye,
  Flame,
  Lock,
  Palette,
  RotateCcw,
  ShoppingBag,
  Shield,
  Sparkles,
  Ticket,
  X,
  Zap,
} from 'lucide-react';
import { CHARACTERS, getCharacterById } from '../game/characters';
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
import {
  CHARACTER_SKINS,
  formatSkinBuffLabel,
  formatSkinBuffSummary,
  getDuplicateRefundCoins,
  getGachaCoinCost,
  getResolvedSkinBuffs,
  getSkinsForCharacter,
  rollSkinGachaServer,
  SKIN_BALANCE,
} from '../game/skins';
import { CharacterSkinDef, CharacterUpgradeProgress, SkinRarity } from '../game/types';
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
  skinTickets: number;
  ownedSkins: string[];
  equippedSkins: Record<string, string>;
  skinGachaPity: number;
  skinGachaLegendaryPity: number;
  isLoggedIn: boolean;
  onBuyCharacter: (charId: string, price: number) => void;
  onUpgradeCharacter: (charId: string) => void;
  onBuyAccessory: (accId: string, price: number) => void;
  onUpgradeAccessory: (accId: string) => void;
  onToggleEquipAccessory: (player: 0 | 1, accId: string) => void;
  onRollSkinGacha: (
    count: 1 | 5 | 10,
    currency?: 'tickets' | 'coins'
  ) => Promise<{
    ok: boolean;
    error?: string;
    coinCost?: number;
    totalRefundCoins?: number;
    results?: { skin: CharacterSkinDef; isNew: boolean; duplicateCoins: number }[];
  }>;
  onEquipSkin: (charId: string, skinId: string | null) => void;
  onBack: () => void;
}

const RARITY_BADGES: Record<CharacterSkinDef['rarity'], { label: string; cls: string }> = {
  common: { label: 'Thường (1 Buff)', cls: 'bg-slate-700/70 text-slate-200 border-slate-500/40' },
  rare: { label: 'Uncommon (2 Buff)', cls: 'bg-sky-600/25 text-sky-300 border-sky-400/50' },
  epic: { label: 'Rare (3 Buff)', cls: 'bg-purple-600/25 text-purple-300 border-purple-400/50' },
  legendary: { label: 'Legend (5 Buff)', cls: 'bg-amber-500/25 text-amber-300 border-amber-400/60' },
};

const RARITY_RANK: Record<CharacterSkinDef['rarity'], number> = {
  common: 0,
  rare: 1,
  epic: 2,
  legendary: 3,
};

const FEATURED_LEGEND_IDS = [
  'skin_gojo_sixeyes',
  'skin_goku_ui',
  'skin_sukuna_king',
  'skin_doraemon_golden',
  'skin_chou_kokushibo',
  'skin_steve_enchant',
  'skin_kensei_sun',
  'skin_mahoraga_wheel',
];

const FEATURED_LEGEND_SKINS: CharacterSkinDef[] = [
  ...FEATURED_LEGEND_IDS.map((id) => CHARACTER_SKINS.find((s) => s.id === id)).filter(
    (s): s is CharacterSkinDef => Boolean(s)
  ),
  ...CHARACTER_SKINS.filter(
    (s) => s.rarity === 'legendary' && !FEATURED_LEGEND_IDS.includes(s.id)
  ),
];

interface GachaResultItem {
  skin: CharacterSkinDef;
  isNew: boolean;
  duplicateCoins: number;
}

const SPIN_CARD_WIDTH = 116;
const SPIN_CARD_GAP = 10;
const SPIN_STEP = SPIN_CARD_WIDTH + SPIN_CARD_GAP;
const SPIN_TARGET_INDEX = 38;
const SPIN_TOTAL_CARDS = 48;

function getRarityRevealSfx(rarity: SkinRarity) {
  switch (rarity) {
    case 'legendary':
      return 'gacha_reveal_legendary';
    case 'epic':
      return 'gacha_reveal_epic';
    case 'rare':
      return 'gacha_reveal_rare';
    default:
      return 'gacha_reveal_common';
  }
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
  skinTickets,
  ownedSkins,
  equippedSkins,
  skinGachaPity,
  skinGachaLegendaryPity,
  isLoggedIn,
  onBuyCharacter,
  onUpgradeCharacter,
  onBuyAccessory,
  onUpgradeAccessory,
  onToggleEquipAccessory,
  onRollSkinGacha,
  onEquipSkin,
  onBack,
}) => {
  const [tab, setTab] = useState<'characters' | 'accessories' | 'skins'>('characters');
  const [equipTarget, setEquipTarget] = useState<0 | 1>(0);
  const [skinOwnedOnly, setSkinOwnedOnly] = useState(false);
  const [selectedSkinCharId, setSelectedSkinCharId] = useState<string | null>(null);
  const [gachaCurrency, setGachaCurrency] = useState<'tickets' | 'coins'>(() =>
    skinTickets > 0 ? 'tickets' : 'coins'
  );
  const [featuredIdx, setFeaturedIdx] = useState(0);
  const [spotlightHovered, setSpotlightHovered] = useState(false);
  const [rolling, setRolling] = useState(false);
  const [gachaError, setGachaError] = useState<string | null>(null);
  const [gachaResults, setGachaResults] = useState<GachaResultItem[] | null>(null);
  const [gachaResultIsDemo, setGachaResultIsDemo] = useState(false);
  const [revealedCount, setRevealedCount] = useState(0);
  const [spinTensionActive, setSpinTensionActive] = useState(false);
  const [spinSession, setSpinSession] = useState<{
    items: CharacterSkinDef[];
    winner: GachaResultItem;
    allResults: GachaResultItem[];
    isDemo: boolean;
    jitterPx: number;
  } | null>(null);
  const spinViewportRef = useRef<HTMLDivElement | null>(null);
  const spinTrackRef = useRef<HTMLDivElement | null>(null);
  const spinSettledRef = useRef(false);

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

  useEffect(() => {
    if (tab !== 'skins' || spotlightHovered || spinSession || gachaResults) return;
    const id = window.setInterval(() => {
      setFeaturedIdx((prev) => (prev + 1) % FEATURED_LEGEND_SKINS.length);
    }, 4500);
    return () => window.clearInterval(id);
  }, [tab, spotlightHovered, spinSession, gachaResults]);

  useEffect(() => {
    if (!gachaResults || gachaResults.length === 0) {
      setRevealedCount(0);
      return;
    }
    if (gachaResults.length === 1) {
      setRevealedCount(1);
      return;
    }
    setRevealedCount(1);
    const id = window.setInterval(() => {
      setRevealedCount((prev) => {
        if (prev >= gachaResults.length) {
          window.clearInterval(id);
          return prev;
        }
        soundEngine.playSfx('click');
        return prev + 1;
      });
    }, 105);
    return () => window.clearInterval(id);
  }, [gachaResults]);

  const finishSpinAnimation = (results: GachaResultItem[], isDemo = false) => {
    if (spinSettledRef.current) return;
    spinSettledRef.current = true;
    setSpinSession(null);
    setSpinTensionActive(false);
    setRolling(false);
    setGachaResultIsDemo(isDemo);

    const best = [...results].sort(
      (a, b) => RARITY_RANK[b.skin.rarity] - RARITY_RANK[a.skin.rarity]
    )[0];
    if (best) {
      soundEngine.playSfx(getRarityRevealSfx(best.skin.rarity));
    } else {
      soundEngine.playSfx('rage');
    }

    const totalRefund = results.reduce((s, r) => s + (r.duplicateCoins || 0), 0);
    if (totalRefund > 0) {
      window.setTimeout(() => {
        soundEngine.playSfx('gacha_refund');
      }, 360);
    }

    setGachaResults(results);
  };

  useEffect(() => {
    if (!spinSession) return;
    spinSettledRef.current = false;
    setSpinTensionActive(false);
    const viewport = spinViewportRef.current;
    const track = spinTrackRef.current;
    if (!viewport || !track) return;

    const viewWidth = viewport.clientWidth || 560;
    const targetX =
      SPIN_TARGET_INDEX * SPIN_STEP + SPIN_CARD_WIDTH * 0.5 - viewWidth * 0.5 + spinSession.jitterPx;
    const startX = -viewWidth * 0.15;
    const distance = targetX - startX;
    const durationMs = 3600;
    const startTime = performance.now();
    let lastTickStep = -1;
    let tensionSignaled = false;
    let rafId = 0;
    let settleTimer: ReturnType<typeof setTimeout> | null = null;

    const step = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - t, 4);
      const curX = startX + distance * eased;
      track.style.transform = `translate3d(${-curX}px, 0, 0)`;

      if (t >= 0.65 && !tensionSignaled) {
        tensionSignaled = true;
        setSpinTensionActive(true);
      }

      const centerItem = Math.floor((curX + viewWidth * 0.5) / SPIN_STEP);
      if (centerItem !== lastTickStep) {
        lastTickStep = centerItem;
        soundEngine.playSfx('gacha_spin_tick');
      }

      if (t < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        settleTimer = setTimeout(() => {
          finishSpinAnimation(spinSession.allResults, spinSession.isDemo);
        }, 380);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(rafId);
      if (settleTimer) clearTimeout(settleTimer);
    };
  }, [spinSession]);

  const launchSpinReel = (results: GachaResultItem[], isDemo: boolean) => {
    const winner = [...results].sort((a, b) => {
      const rDiff = RARITY_RANK[b.skin.rarity] - RARITY_RANK[a.skin.rarity];
      if (rDiff !== 0) return rDiff;
      return Number(b.isNew) - Number(a.isNew);
    })[0];

    const legendPool = CHARACTER_SKINS.filter((s) => s.rarity === 'legendary');
    const epicPool = CHARACTER_SKINS.filter((s) => s.rarity === 'epic');

    const reelItems: CharacterSkinDef[] = Array.from({ length: SPIN_TOTAL_CARDS }, (_, idx) => {
      if (idx === SPIN_TARGET_INDEX) return winner.skin;
      // Place thrilling high-tier near-misses next to the stop pin
      if (idx === SPIN_TARGET_INDEX - 1 || idx === SPIN_TARGET_INDEX + 1) {
        const teasePool = winner.skin.rarity === 'legendary' ? epicPool : legendPool;
        return teasePool[Math.floor(Math.random() * teasePool.length)];
      }
      return CHARACTER_SKINS[Math.floor(Math.random() * CHARACTER_SKINS.length)];
    });

    setSpinSession({
      items: reelItems,
      winner,
      allResults: results,
      isDemo,
      jitterPx: (Math.random() - 0.5) * 32,
    });
  };

  const handleGacha = async (count: 1 | 5 | 10, currencyOverride?: 'tickets' | 'coins') => {
    const chosenCurrency = currencyOverride ?? gachaCurrency;
    soundEngine.playSfx('click');
    setGachaError(null);
    setGachaResults(null);
    setRolling(true);
    const res = await onRollSkinGacha(count, chosenCurrency);
    if (!res.ok) {
      setRolling(false);
      setGachaError(res.error || 'Không thể quay Gacha Skin.');
      return;
    }
    const results = res.results || [];
    if (results.length === 0) {
      setRolling(false);
      return;
    }
    launchSpinReel(results, false);
  };

  const handleDemoGacha = () => {
    soundEngine.playSfx('gacha_charge');
    setGachaError(null);
    setGachaResults(null);
    setRolling(true);

    const demoOwned = new Set<string>(ownedSkins);
    let epicP = skinGachaPity;
    let legP = skinGachaLegendaryPity;
    let hasUncommonPlus = false;
    const demoResults: GachaResultItem[] = [];

    for (let i = 0; i < 10; i++) {
      const forceUncommonPlus = i === 9 && !hasUncommonPlus;
      const roll = rollSkinGachaServer(Array.from(demoOwned), epicP, legP, forceUncommonPlus);
      if (roll.skin.rarity !== 'common') {
        hasUncommonPlus = true;
      }
      epicP = roll.nextEpicPity;
      legP = roll.nextLegendaryPity;
      const isNew = !demoOwned.has(roll.skin.id);
      if (isNew) demoOwned.add(roll.skin.id);
      demoResults.push({
        skin: roll.skin,
        isNew,
        duplicateCoins: isNew ? 0 : roll.refundCoins,
      });
    }

    launchSpinReel(demoResults, true);
  };

  const displayedSkinChars = skinOwnedOnly
    ? CHARACTERS.filter((ch) => getSkinsForCharacter(ch.id).some((s) => ownedSkins.includes(s.id)))
    : CHARACTERS;

  const modalChar = selectedSkinCharId ? getCharacterById(selectedSkinCharId) : null;
  const modalCharSkins = selectedSkinCharId ? getSkinsForCharacter(selectedSkinCharId) : [];

  return (
    <div className="min-h-[100dvh] bg-[#0B0D14] text-slate-100 p-3.5 sm:p-6 md:p-8 pb-[max(1rem,env(safe-area-inset-bottom))] flex flex-col max-w-7xl mx-auto">
      <header className="flex flex-wrap items-center justify-between gap-3 sm:gap-4 pb-4 sm:pb-6 border-b border-slate-800">
        <div className="flex items-center gap-3 sm:gap-4 min-w-0 flex-1">
          <button
            onClick={() => {
              soundEngine.playSfx('click');
              onBack();
            }}
            className="flex items-center gap-2 px-3.5 sm:px-4 min-h-[44px] bg-[#141824] hover:bg-[#1E2436] active:scale-95 border border-slate-700 rounded-lg text-sm font-medium transition-all shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            Quay Lại
          </button>
          <div className="min-w-0">
            <h1 className="font-display text-2xl sm:text-3xl font-bold uppercase tracking-wide text-white truncate">
              Cửa Hàng Đấu Trường
            </h1>
            <p className="text-[11px] sm:text-xs text-slate-400 truncate">
              Nhân vật Lv.{MAX_CHARACTER_LEVEL} · Phụ kiện Lv.{MAX_ACCESSORY_LEVEL} · Gacha Skin (1–8% Buff)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1.5 px-3 min-h-[44px] bg-[#141824] border border-purple-500/40 rounded-lg">
            <Ticket className="w-4 h-4 text-purple-400" />
            <span className="font-mono-num text-sm font-bold text-purple-300">
              {skinTickets}
            </span>
          </div>
          <div className="flex items-center gap-2 px-3.5 min-h-[44px] bg-[#141824] border border-slate-800 rounded-lg">
            <Coins className="w-4 h-4 text-amber-400" />
            <span className="font-mono-num text-sm sm:text-base font-bold text-amber-300">
              {coins.toLocaleString()}
            </span>
          </div>
        </div>

        <div className="w-full lg:w-auto grid grid-cols-3 sm:flex items-center gap-1 p-1 bg-[#141824] border border-slate-800 rounded-lg">
          <button
            onClick={() => {
              soundEngine.playSfx('click');
              setTab('characters');
            }}
            className={`relative px-2.5 sm:px-4 min-h-[40px] text-xs sm:text-sm font-semibold rounded-md transition-all active:scale-95 flex items-center justify-center gap-1.5 ${
              tab === 'characters'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <ShoppingBag className="w-4 h-4 shrink-0" />
            <span className="truncate">Tướng ({orderedCharacters.length})</span>
            {hasAffordableChar && (
              <span className="w-4 h-4 rounded-full bg-red-600 text-white font-mono-num text-[10px] font-black flex items-center justify-center ring-2 ring-[#141824] animate-pulse shrink-0">
                !
              </span>
            )}
          </button>
          <button
            onClick={() => {
              soundEngine.playSfx('click');
              setTab('accessories');
            }}
            className={`relative px-2.5 sm:px-4 min-h-[40px] text-xs sm:text-sm font-semibold rounded-md transition-all active:scale-95 flex items-center justify-center gap-1.5 ${
              tab === 'accessories'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Shield className="w-4 h-4 shrink-0" />
            <span className="truncate">Phụ Kiện ({ACCESSORIES.length})</span>
            {hasAffordableAcc && (
              <span className="w-4 h-4 rounded-full bg-red-600 text-white font-mono-num text-[10px] font-black flex items-center justify-center ring-2 ring-[#141824] animate-pulse shrink-0">
                !
              </span>
            )}
          </button>
          <button
            onClick={() => {
              soundEngine.playSfx('click');
              setTab('skins');
            }}
            className={`relative px-2.5 sm:px-4 min-h-[40px] text-xs sm:text-sm font-semibold rounded-md transition-all active:scale-95 flex items-center justify-center gap-1.5 ${
              tab === 'skins'
                ? 'bg-purple-500 text-white'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Palette className="w-4 h-4 shrink-0" />
            <span className="truncate">Skin & Gacha</span>
            {skinTickets > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-purple-600 text-white font-mono-num text-[10px] font-black animate-pulse shrink-0">
                {skinTickets}
              </span>
            )}
          </button>
        </div>
      </header>

      {tab === 'characters' && (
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
                  <span className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-red-600 text-white font-mono-num text-xs font-black flex items-center justify-center shadow-lg shadow-red-600/50 ring-2 ring-[#0B0D14] animate-pulse">
                    !
                  </span>
                )}
                <div className="flex gap-4">
                  <div className="bg-[#0B0D14] border border-slate-800 rounded-lg p-2 shrink-0">
                    <CanvasCharacterPreview
                      charId={char.id}
                      skinId={equippedSkins[char.id] || null}
                      width={92}
                      height={92}
                    />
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
                      className={`w-full min-h-[44px] px-3 rounded-lg font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all active:scale-95 ${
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
                    className={`w-full min-h-[44px] px-3 rounded-lg font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all active:scale-95 ${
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
      )}

      {tab === 'accessories' && (
        <div className="pt-4 sm:pt-6 space-y-4 sm:space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#141824] border border-slate-800 rounded-xl p-3.5 sm:p-4">
            <div className="text-xs sm:text-sm text-slate-300">
              Mỗi đấu sĩ mang tối đa <span className="font-bold text-white">2 phụ kiện</span>. Nâng cấp tối đa{' '}
              <span className="font-bold text-amber-400">Lv.{MAX_ACCESSORY_LEVEL}</span>.
            </div>
            <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto shrink-0">
              <span className="hidden sm:inline text-xs text-slate-400">Trang bị cho:</span>
              <button
                onClick={() => setEquipTarget(0)}
                className={`px-3 min-h-[40px] text-xs font-semibold rounded-md transition-all active:scale-95 ${
                  equipTarget === 0
                    ? 'bg-red-600 text-white'
                    : 'bg-slate-800 text-slate-300'
                }`}
              >
                Player 1 ({equippedP1.length}/2)
              </button>
              <button
                onClick={() => setEquipTarget(1)}
                className={`px-3 min-h-[40px] text-xs font-semibold rounded-md transition-all active:scale-95 ${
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
                    <span className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-red-600 text-white font-mono-num text-xs font-black flex items-center justify-center shadow-lg shadow-red-600/50 ring-2 ring-[#0B0D14] animate-pulse">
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
                        className={`w-full min-h-[42px] rounded-lg text-sm font-semibold transition-all active:scale-95 ${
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
                          className={`w-full min-h-[42px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all active:scale-95 ${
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
                      className={`w-full min-h-[44px] rounded-lg text-sm font-semibold flex items-center justify-center gap-1.5 transition-all active:scale-95 ${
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

      {tab === 'skins' && (
        <div className="pt-4 sm:pt-6 space-y-5">
          {/* Gacha Summon Stage + Featured Legend Showcase */}
          {(() => {
            const featuredSkin =
              FEATURED_LEGEND_SKINS[featuredIdx % FEATURED_LEGEND_SKINS.length] ||
              CHARACTER_SKINS[0];
            const featuredChar = getCharacterById(featuredSkin.charId);
            const featuredBuffs = getResolvedSkinBuffs(featuredSkin);
            const epicPct = Math.min(
              100,
              Math.round((skinGachaPity / SKIN_BALANCE.GACHA_EPIC_PITY) * 100)
            );
            const legPct = Math.min(
              100,
              Math.round((skinGachaLegendaryPity / SKIN_BALANCE.GACHA_LEGENDARY_PITY) * 100)
            );
            const epicLeft = Math.max(1, SKIN_BALANCE.GACHA_EPIC_PITY - skinGachaPity);
            const legLeft = Math.max(1, SKIN_BALANCE.GACHA_LEGENDARY_PITY - skinGachaLegendaryPity);

            return (
              <div className="rounded-2xl border border-amber-500/35 bg-gradient-to-br from-[#19142B] via-[#131726] to-[#0D101B] p-4 sm:p-6 shadow-2xl space-y-5">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                  {/* Left: Summon Altar & Pity & Controls */}
                  <div className="lg:col-span-7 flex flex-col justify-between gap-4">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-300">
                          <Crown className="w-4 h-4 text-amber-400" />
                          Triệu Hồi Kho Báu Trang Phục
                        </span>
                        <span className="text-xs font-mono-num text-slate-300">
                          Bộ sưu tập:{' '}
                          <b className="text-white">
                            {ownedSkins.length}/{CHARACTER_SKINS.length}
                          </b>
                        </span>
                      </div>

                      <h2 className="font-display text-2xl sm:text-4xl font-extrabold uppercase tracking-wide text-white leading-tight">
                        Săn Skin Legend &amp; Rare Đa Chỉ Số
                      </h2>
                      <p className="text-xs sm:text-sm text-slate-300 leading-relaxed max-w-2xl">
                        Skin <strong className="text-purple-300">Rare</strong> tăng{' '}
                        <strong className="text-white">3 chỉ số</strong>, Skin{' '}
                        <strong className="text-amber-300">Legend</strong> hội tụ{' '}
                        <strong className="text-white">5 chỉ số toàn diện</strong> (Sát Thương ·
                        Phòng Thủ · Chí Mạng · Tốc Độ · Hồi Máu). Trùng Skin được{' '}
                        <strong className="text-amber-300">hoàn tiền lên đến 1,100 Xu</strong>!
                      </p>
                    </div>

                    {/* Pity Progress Meters */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="rounded-xl bg-[#0B0D14]/85 border border-purple-500/35 p-3 space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-purple-200">
                            Bảo Hiểm Rare+
                          </span>
                          <span className="font-mono-num font-bold text-purple-300">
                            {skinGachaPity}/{SKIN_BALANCE.GACHA_EPIC_PITY} · còn {epicLeft}
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-purple-500 to-fuchsia-400 transition-all duration-300"
                            style={{ width: `${epicPct}%` }}
                          />
                        </div>
                      </div>

                      <div className="rounded-xl bg-[#0B0D14]/85 border border-amber-400/40 p-3 space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-amber-200">
                            Bảo Hiểm Legend
                          </span>
                          <span className="font-mono-num font-bold text-amber-300">
                            {skinGachaLegendaryPity}/{SKIN_BALANCE.GACHA_LEGENDARY_PITY} · còn{' '}
                            {legLeft}
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-amber-500 to-yellow-300 transition-all duration-300"
                            style={{ width: `${legPct}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    {/* Drop Rate & Duplicate Refund Matrix */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                      {(['legendary', 'epic', 'rare', 'common'] as SkinRarity[]).map((r) => {
                        const meta = SKIN_BALANCE.RARITY_META[r];
                        const buffCount =
                          r === 'legendary' ? 5 : r === 'epic' ? 3 : r === 'rare' ? 2 : 1;
                        const refund = getDuplicateRefundCoins(r);
                        return (
                          <div
                            key={r}
                            className={`rounded-lg border px-2.5 py-2 space-y-0.5 ${meta.borderClass}`}
                          >
                            <div className="flex items-center justify-between font-bold">
                              <span>{meta.label}</span>
                              <span className="font-mono-num">{meta.weight}%</span>
                            </div>
                            <div className="text-[11px] opacity-90 font-mono-num">
                              {buffCount} chỉ số · Trùng +{refund.toLocaleString()} Xu
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Dual Currency Switch & Summon Buttons */}
                    <div className="space-y-3 pt-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="inline-flex items-center p-1 rounded-lg bg-[#0B0D14] border border-slate-800">
                          <button
                            type="button"
                            onClick={() => {
                              soundEngine.playSfx('click');
                              setGachaCurrency('tickets');
                            }}
                            className={`px-3 min-h-[36px] rounded-md text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                              gachaCurrency === 'tickets'
                                ? 'bg-purple-600 text-white'
                                : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            <Ticket className="w-3.5 h-3.5" />
                            Quay bằng Vé ({skinTickets})
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              soundEngine.playSfx('click');
                              setGachaCurrency('coins');
                            }}
                            className={`px-3 min-h-[36px] rounded-md text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                              gachaCurrency === 'coins'
                                ? 'bg-amber-500 text-slate-950'
                                : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            <Coins className="w-3.5 h-3.5" />
                            Quay bằng Xu ({coins.toLocaleString()})
                          </button>
                        </div>

                        <span className="text-[11px] text-sky-300 font-semibold">
                          Quay x10 chắc chắn nhận ít nhất 1 Uncommon+!
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5">
                        {([1, 5, 10] as const).map((cnt) => {
                          const coinCost = getGachaCoinCost(cnt);
                          const hasEnough =
                            gachaCurrency === 'tickets'
                              ? skinTickets >= cnt
                              : coins >= coinCost;
                          const isTen = cnt === 10;

                          return (
                            <button
                              key={cnt}
                              type="button"
                              disabled={rolling || !isLoggedIn || !hasEnough}
                              onClick={() => void handleGacha(cnt)}
                              className={`relative inline-flex items-center gap-2 px-4 sm:px-5 min-h-[48px] rounded-xl font-bold text-xs sm:text-sm transition-all active:scale-95 whitespace-nowrap shrink-0 ${
                                isTen
                                  ? 'bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 hover:from-amber-400 hover:to-rose-400 text-slate-950 shadow-lg shadow-amber-500/25'
                                  : gachaCurrency === 'tickets'
                                    ? 'bg-gradient-to-r from-purple-600 to-fuchsia-600 hover:from-purple-500 hover:to-fuchsia-500 text-white shadow-lg shadow-purple-600/20'
                                    : 'bg-gradient-to-r from-amber-600 to-yellow-500 hover:from-amber-500 hover:to-yellow-400 text-slate-950 shadow-lg shadow-amber-500/20'
                              } disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-500 disabled:shadow-none disabled:cursor-not-allowed`}
                            >
                              {isTen ? (
                                <Flame className="w-4 h-4 shrink-0" />
                              ) : (
                                <Sparkles className="w-4 h-4 shrink-0" />
                              )}
                              <span>
                                {rolling
                                  ? 'Đang triệu hồi...'
                                  : gachaCurrency === 'tickets'
                                    ? `Quay x${cnt} · ${cnt} Vé`
                                    : `Quay x${cnt} · ${coinCost.toLocaleString()} Xu`}
                              </span>
                              {isTen && hasEnough && isLoggedIn && (
                                <span className="ml-1 px-1.5 py-0.5 rounded bg-slate-950/80 text-amber-300 text-[10px] font-extrabold">
                                  -10%
                                </span>
                              )}
                            </button>
                          );
                        })}

                        {!isLoggedIn && (
                          <button
                            type="button"
                            disabled={rolling}
                            onClick={handleDemoGacha}
                            className="inline-flex items-center gap-2 px-4 min-h-[48px] rounded-xl font-bold text-xs sm:text-sm bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 text-white shadow-lg active:scale-95 transition-all whitespace-nowrap shrink-0"
                          >
                            <Zap className="w-4 h-4" />
                            Quay Thử x10 (Demo)
                          </button>
                        )}
                      </div>

                      {!isLoggedIn && (
                        <div className="text-xs text-amber-300 font-semibold">
                          Đăng nhập tài khoản (Góc trên bên phải Menu) để quay thật, nhận hoàn tiền Xu &amp; lưu Skin!
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right: Coveted Legend Spotlight Pedestal */}
                  <div
                    onMouseEnter={() => setSpotlightHovered(true)}
                    onMouseLeave={() => setSpotlightHovered(false)}
                    className="lg:col-span-5 rounded-xl border border-amber-400/45 bg-[#0B0D14]/90 p-4 flex flex-col justify-between gap-3 relative overflow-hidden"
                  >
                    <div
                      className="pointer-events-none absolute inset-0 opacity-20"
                      style={{
                        background: `radial-gradient(circle at 50% 35%, ${featuredSkin.auraColor}, transparent 68%)`,
                      }}
                    />

                    <div className="relative z-10 flex items-center justify-between gap-2">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                        <Crown className="w-3.5 h-3.5" />
                        Tiêu Điểm Legend ({featuredIdx + 1}/{FEATURED_LEGEND_SKINS.length})
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setFeaturedIdx(
                              (prev) =>
                                (prev - 1 + FEATURED_LEGEND_SKINS.length) %
                                FEATURED_LEGEND_SKINS.length
                            )
                          }
                          className="w-8 h-8 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-slate-700 flex items-center justify-center text-slate-200"
                          aria-label="Skin Legend trước"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setFeaturedIdx((prev) => (prev + 1) % FEATURED_LEGEND_SKINS.length)
                          }
                          className="w-8 h-8 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-slate-700 flex items-center justify-center text-slate-200"
                          aria-label="Skin Legend tiếp theo"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="relative z-10 flex flex-col sm:flex-row lg:flex-col xl:flex-row items-center gap-4">
                      <div
                        className="rounded-xl border p-2.5 shrink-0 bg-[#090B12]"
                        style={{ borderColor: `${featuredSkin.auraColor}88` }}
                      >
                        <CanvasCharacterPreview
                          charId={featuredSkin.charId}
                          skinId={featuredSkin.id}
                          width={108}
                          height={108}
                        />
                      </div>

                      <div className="min-w-0 flex-1 space-y-2 text-center sm:text-left lg:text-center xl:text-left">
                        <div>
                          <div className="text-[11px] font-semibold text-slate-400">
                            {featuredChar.name} · {featuredChar.archetype}
                          </div>
                          <div className="font-display text-xl font-extrabold uppercase text-amber-300 leading-tight">
                            {featuredSkin.name}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 gap-1 text-[11px] font-mono-num">
                          {featuredBuffs.map((b, i) => (
                            <div
                              key={`${b.stat}_${i}`}
                              className={`flex items-center justify-between gap-2 px-2 py-0.5 rounded ${
                                i === 0
                                  ? 'bg-amber-500/20 text-amber-200 font-bold'
                                  : 'bg-slate-900/90 text-emerald-300 font-semibold'
                              }`}
                            >
                              <span>{formatSkinBuffLabel(b.stat, b.value)}</span>
                              {i === 0 && <span className="text-[10px] text-amber-300">CHÍNH</span>}
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="relative z-10 flex items-center justify-between gap-2 pt-1 border-t border-slate-800/80">
                      <span className="text-[11px] text-slate-400">
                        {ownedSkins.includes(featuredSkin.id)
                          ? 'Bạn đã sở hữu Skin này!'
                          : 'Chưa sở hữu · Săn ngay'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          soundEngine.playSfx('click');
                          setSelectedSkinCharId(featuredSkin.charId);
                        }}
                        className="px-3 min-h-[34px] rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-white whitespace-nowrap shrink-0"
                      >
                        Xem Bộ 4 Skin
                      </button>
                    </div>
                  </div>
                </div>

                {gachaError && (
                  <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-2.5 text-xs font-semibold text-rose-200">
                    {gachaError}
                  </div>
                )}

              </div>
            );
          })()}

          {/* Compact 24-Character Selector Grid (Click Fighter to Expand Skin Popup) */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-[#141824] border border-slate-800 rounded-xl p-3.5">
            <div className="text-xs text-slate-300">
              Bấm vào từng nhân vật để mở cửa sổ xem chi tiết model 4 Skin và trang bị (tối đa <strong>1 Skin / nhân vật</strong>).
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSkinOwnedOnly(false)}
                className={`px-3 min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                  !skinOwnedOnly
                    ? 'bg-purple-500 text-white'
                    : 'bg-[#0B0D14] border border-slate-700 text-slate-300'
                }`}
              >
                Tất cả ({CHARACTERS.length})
              </button>
              <button
                type="button"
                onClick={() => setSkinOwnedOnly(true)}
                className={`px-3 min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                  skinOwnedOnly
                    ? 'bg-emerald-500 text-slate-950 font-bold'
                    : 'bg-[#0B0D14] border border-slate-700 text-slate-300'
                }`}
              >
                Đã có Skin
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
            {displayedSkinChars.map((ch) => {
              const charSkins = getSkinsForCharacter(ch.id);
              const ownedCount = charSkins.filter((s) => ownedSkins.includes(s.id)).length;
              const activeSkinId = equippedSkins[ch.id] || null;
              const activeSkin = activeSkinId
                ? charSkins.find((s) => s.id === activeSkinId) || null
                : null;

              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => {
                    soundEngine.playSfx('click');
                    setSelectedSkinCharId(ch.id);
                  }}
                  className={`group rounded-xl border p-3 flex flex-col items-center text-center gap-2 transition-all active:scale-95 ${
                    activeSkin
                      ? 'bg-[#172133] border-emerald-500/60 hover:border-emerald-400'
                      : ownedCount > 0
                        ? 'bg-[#141824] border-slate-700 hover:border-purple-400/70'
                        : 'bg-[#10131E] border-slate-800 hover:border-slate-600'
                  }`}
                >
                  <div className="w-full flex items-center justify-between text-[10px] font-mono-num">
                    <span className={ownedCount > 0 ? 'text-purple-300 font-bold' : 'text-slate-500'}>
                      {ownedCount}/{charSkins.length}
                    </span>
                    {activeSkin ? (
                      <span className="text-emerald-300 font-bold">Đang đeo</span>
                    ) : (
                      <Eye className="w-3.5 h-3.5 text-slate-500 group-hover:text-slate-300" />
                    )}
                  </div>

                  <div className="rounded-lg bg-[#0B0D14] border border-slate-800 p-1.5">
                    <CanvasCharacterPreview
                      charId={ch.id}
                      skinId={activeSkinId}
                      width={74}
                      height={74}
                    />
                  </div>

                  <div className="w-full space-y-0.5">
                    <div className="font-display text-base font-extrabold uppercase text-white truncate">
                      {ch.name}
                    </div>
                    <div
                      className="text-[10px] text-slate-300 truncate"
                      title={activeSkin ? formatSkinBuffSummary(activeSkin) : undefined}
                    >
                      {activeSkin
                        ? formatSkinBuffSummary(activeSkin)
                        : 'Bấm để xem 4 Skin'}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Fullscreen Blurred Gacha Spin Roulette Overlay */}
      {spinSession && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-lg flex items-center justify-center p-3 sm:p-6">
          <div
            className={`relative w-full max-w-4xl rounded-2xl border bg-[#0E121D]/95 p-4 sm:p-6 space-y-4 shadow-2xl overflow-hidden transition-colors duration-300 ${
              spinTensionActive && spinSession.winner.skin.rarity === 'legendary'
                ? 'border-amber-400 shadow-amber-500/40'
                : spinTensionActive && spinSession.winner.skin.rarity === 'epic'
                  ? 'border-purple-400 shadow-purple-500/35'
                  : 'border-amber-400/50 shadow-black/80'
            }`}
          >
            {/* Dynamic Radial Tension Glow */}
            <div
              className="pointer-events-none absolute inset-0 transition-opacity duration-500"
              style={{
                opacity: spinTensionActive ? 0.3 : 0.12,
                background: `radial-gradient(circle at 50% 45%, ${
                  spinTensionActive
                    ? SKIN_BALANCE.RARITY_META[spinSession.winner.skin.rarity].color
                    : '#F59E0B'
                }, transparent 68%)`,
              }}
            />

            <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <span className="text-xs sm:text-sm font-bold uppercase tracking-wider text-amber-300 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 animate-spin" />
                  {spinSession.isDemo
                    ? 'Đang Quay Thử Demo (10 Lượt)...'
                    : `Đang Triệu Hồi Kho Báu (${spinSession.allResults.length} Lượt)...`}
                </span>
                <p className="text-[11px] sm:text-xs text-slate-400">
                  {spinTensionActive
                    ? 'Khoảnh khắc quyết định đang đến gần!'
                    : 'Vòng quay đang tăng tốc — chờ kim chỉ vào trang phục định mệnh'}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  finishSpinAnimation(spinSession.allResults, spinSession.isDemo)
                }
                className="px-4 min-h-[40px] rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs sm:text-sm font-semibold text-slate-100 whitespace-nowrap shrink-0 transition-colors"
              >
                Bỏ qua
              </button>
            </div>

            <div
              ref={spinViewportRef}
              className="relative z-10 w-full h-[170px] overflow-hidden rounded-xl border border-slate-700 bg-[#080A10] shadow-inner"
            >
              {/* Center Target Indicator Line */}
              <div className="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 z-20 w-[3px] bg-amber-400 shadow-[0_0_18px_rgba(250,204,21,0.95)]" />
              <div className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 z-20 w-0 h-0 border-l-[9px] border-r-[9px] border-t-[11px] border-l-transparent border-r-transparent border-t-amber-400" />
              <div className="pointer-events-none absolute bottom-0 left-1/2 -translate-x-1/2 z-20 w-0 h-0 border-l-[9px] border-r-[9px] border-b-[11px] border-l-transparent border-r-transparent border-b-amber-400" />

              {/* Edge Vignettes */}
              <div className="pointer-events-none absolute inset-y-0 left-0 w-20 z-10 bg-gradient-to-r from-[#080A10] to-transparent" />
              <div className="pointer-events-none absolute inset-y-0 right-0 w-20 z-10 bg-gradient-to-l from-[#080A10] to-transparent" />

              <div
                ref={spinTrackRef}
                className="flex items-center h-full will-change-transform"
                style={{ gap: `${SPIN_CARD_GAP}px` }}
              >
                {spinSession.items.map((sk, idx) => {
                  const meta = SKIN_BALANCE.RARITY_META[sk.rarity];
                  return (
                    <div
                      key={`${sk.id}_reel_${idx}`}
                      style={{ width: `${SPIN_CARD_WIDTH}px` }}
                      className={`shrink-0 h-[136px] rounded-xl border p-2.5 flex flex-col items-center justify-between text-center bg-[#141824] ${
                        sk.rarity === 'legendary'
                          ? 'border-amber-400 shadow-[0_0_20px_rgba(250,204,21,0.3)]'
                          : sk.rarity === 'epic'
                            ? 'border-purple-400 shadow-[0_0_16px_rgba(192,132,252,0.22)]'
                            : sk.rarity === 'rare'
                              ? 'border-sky-400/75'
                              : 'border-slate-700'
                      }`}
                    >
                      <CanvasCharacterPreview
                        charId={sk.charId}
                        skinId={sk.id}
                        width={64}
                        height={64}
                      />
                      <div className="w-full truncate text-[11px] font-bold text-white leading-tight">
                        {sk.name}
                      </div>
                      <span
                        className="text-[10px] font-extrabold uppercase tracking-wide"
                        style={{ color: meta.color }}
                      >
                        {meta.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Grand Gacha Reveal Overlay Modal */}
      {gachaResults && gachaResults.length > 0 && !spinSession && (() => {
        const totalRefund = gachaResults.reduce((s, r) => s + (r.duplicateCoins || 0), 0);
        const newSkinsCount = gachaResults.filter((r) => r.isNew).length;
        const bestRarity = [...gachaResults].sort(
          (a, b) => RARITY_RANK[b.skin.rarity] - RARITY_RANK[a.skin.rarity]
        )[0]?.skin.rarity;
        const allRevealed = revealedCount >= gachaResults.length;
        const isSingle = gachaResults.length === 1;

        return (
          <div
            className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-5"
            onClick={() => {
              if (!allRevealed) {
                setRevealedCount(gachaResults.length);
              }
            }}
          >
            <div
              className={`relative bg-[#111522] border rounded-2xl w-full ${
                isSingle ? 'max-w-md' : 'max-w-5xl'
              } max-h-[92dvh] overflow-y-auto p-4 sm:p-6 space-y-4 shadow-2xl ${
                bestRarity === 'legendary'
                  ? 'border-amber-400/80 shadow-amber-500/25'
                  : bestRarity === 'epic'
                    ? 'border-purple-400/75 shadow-purple-500/20'
                    : 'border-sky-400/50'
              }`}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Radial Spotlight Backdrop */}
              <div
                className="pointer-events-none absolute inset-0 opacity-20 rounded-2xl"
                style={{
                  background: `radial-gradient(circle at 50% 15%, ${SKIN_BALANCE.RARITY_META[bestRarity || 'common'].color}, transparent 65%)`,
                }}
              />

              <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4" />
                    {gachaResultIsDemo
                      ? 'Kết Quả Quay Thử Demo (Chưa Lưu)'
                      : `Triệu Hồi Thành Công (${gachaResults.length} Trang Phục)`}
                  </div>
                  <h2 className="font-display text-2xl sm:text-3xl font-extrabold uppercase text-white">
                    {bestRarity === 'legendary'
                      ? 'Vinh Quang Legend!'
                      : bestRarity === 'epic'
                        ? 'Tuyệt Phẩm Rare!'
                        : 'Kho Báu Mở Ra'}
                  </h2>
                </div>

                <div className="flex items-center gap-2">
                  {!allRevealed && (
                    <button
                      type="button"
                      onClick={() => setRevealedCount(gachaResults.length)}
                      className="px-3 min-h-[40px] rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold whitespace-nowrap shrink-0"
                    >
                      Mở Hết Ngay
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setGachaResults(null)}
                    className="min-w-[40px] min-h-[40px] rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center"
                    aria-label="Đóng kết quả gacha"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Duplicate Coin Refund Celebration Banner */}
              {totalRefund > 0 && (
                <div className="relative z-10 rounded-xl border border-amber-400/50 bg-amber-500/15 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs sm:text-sm font-bold text-amber-200 flex items-center gap-2">
                    <Coins className="w-4 h-4 text-amber-300 shrink-0" />
                    Skin trùng đã tự động quy đổi hoàn tiền vào ví của bạn!
                  </span>
                  <span className="font-mono-num text-sm sm:text-base font-extrabold text-amber-300">
                    +{totalRefund.toLocaleString()} Xu
                  </span>
                </div>
              )}

              {/* Revealed Skin Cards */}
              <div
                className={`relative z-10 grid gap-3 ${
                  isSingle
                    ? 'grid-cols-1'
                    : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-5'
                }`}
              >
                {gachaResults.map((item, idx) => {
                  const ch = getCharacterById(item.skin.charId);
                  const meta = SKIN_BALANCE.RARITY_META[item.skin.rarity];
                  const buffs = getResolvedSkinBuffs(item.skin);
                  const isShown = idx < revealedCount;
                  const isEquippedNow = equippedSkins[item.skin.charId] === item.skin.id;
                  const canQuickEquip =
                    !gachaResultIsDemo &&
                    isLoggedIn &&
                    (item.isNew || ownedSkins.includes(item.skin.id));

                  return (
                    <div
                      key={`${item.skin.id}_${idx}`}
                      style={{
                        transform: isShown ? 'scale(1)' : 'scale(0.92)',
                        opacity: isShown ? 1 : 0.25,
                      }}
                      className={`rounded-xl border p-3 flex flex-col justify-between gap-2.5 transition-all duration-200 ${
                        item.skin.rarity === 'legendary'
                          ? 'bg-gradient-to-b from-[#2A200E] to-[#141824] border-amber-400 shadow-lg shadow-amber-500/20'
                          : item.skin.rarity === 'epic'
                            ? 'bg-gradient-to-b from-[#211533] to-[#141824] border-purple-400/80 shadow-lg shadow-purple-500/15'
                            : item.skin.rarity === 'rare'
                              ? 'bg-gradient-to-b from-[#102235] to-[#141824] border-sky-400/65'
                              : 'bg-[#141824] border-slate-700'
                      }`}
                    >
                      <div className="flex flex-col items-center text-center gap-1.5">
                        <div className="w-full flex items-center justify-between text-[11px] font-mono-num">
                          <span className="font-bold" style={{ color: meta.color }}>
                            {meta.label}
                          </span>
                          <span
                            className={`font-extrabold ${
                              item.isNew ? 'text-amber-300' : 'text-sky-300'
                            }`}
                          >
                            {item.isNew ? 'MỚI!' : `+${item.duplicateCoins} Xu`}
                          </span>
                        </div>

                        <div
                          className="rounded-xl border bg-[#090B11] p-2"
                          style={{ borderColor: `${item.skin.auraColor}66` }}
                        >
                          <CanvasCharacterPreview
                            charId={item.skin.charId}
                            skinId={item.skin.id}
                            width={isSingle ? 96 : 68}
                            height={isSingle ? 96 : 68}
                          />
                        </div>

                        <div className="w-full">
                          <div className="text-xs sm:text-sm font-extrabold text-white truncate">
                            {item.skin.name}
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">{ch.name}</div>
                        </div>

                        {/* Multi-stat buffs list */}
                        <div className="w-full space-y-1 pt-1">
                          {buffs.map((b, bIdx) => (
                            <div
                              key={`${b.stat}_${bIdx}`}
                              className="text-[10px] font-mono-num font-bold text-emerald-300 bg-[#0B0D14]/85 rounded px-2 py-0.5 truncate"
                            >
                              {formatSkinBuffLabel(b.stat, b.value)}
                            </div>
                          ))}
                        </div>
                      </div>

                      {canQuickEquip && (
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.playSfx('click');
                            onEquipSkin(item.skin.charId, isEquippedNow ? null : item.skin.id);
                          }}
                          className={`w-full min-h-[34px] rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition-all active:scale-95 whitespace-nowrap ${
                            isEquippedNow
                              ? 'bg-emerald-500 text-slate-950'
                              : 'bg-slate-800 hover:bg-slate-700 text-white'
                          }`}
                        >
                          {isEquippedNow ? (
                            <>
                              <Check className="w-3.5 h-3.5" /> Đang Đeo
                            </>
                          ) : (
                            'Trang Bị Ngay'
                          )}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Footer Summary & One-Click Re-roll */}
              <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-800">
                <div className="text-xs text-slate-300 font-mono-num flex flex-wrap items-center gap-3">
                  <span>
                    Skin mới: <b className="text-amber-300">{newSkinsCount}</b>
                  </span>
                  <span>·</span>
                  <span>
                    Vé còn: <b className="text-purple-300">{skinTickets}</b>
                  </span>
                  <span>·</span>
                  <span>
                    Xu còn: <b className="text-amber-300">{coins.toLocaleString()}</b>
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {gachaResultIsDemo ? (
                    <button
                      type="button"
                      onClick={() => {
                        setGachaResults(null);
                        handleDemoGacha();
                      }}
                      className="inline-flex items-center gap-1.5 px-4 min-h-[40px] rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Quay Thử Lại
                    </button>
                  ) : (
                    ([1, 5, 10] as const).map((cnt) => {
                      const coinCost = getGachaCoinCost(cnt);
                      const okCur =
                        gachaCurrency === 'tickets' ? skinTickets >= cnt : coins >= coinCost;
                      return (
                        <button
                          key={`again_${cnt}`}
                          type="button"
                          disabled={rolling || !okCur}
                          onClick={() => {
                            setGachaResults(null);
                            void handleGacha(cnt, gachaCurrency);
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-lg bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-bold whitespace-nowrap shrink-0"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          {gachaCurrency === 'tickets'
                            ? `Quay x${cnt} (${cnt} Vé)`
                            : `Quay x${cnt} (${coinCost.toLocaleString()} Xu)`}
                        </button>
                      );
                    })
                  )}
                  <button
                    type="button"
                    onClick={() => setGachaResults(null)}
                    className="px-4 min-h-[40px] rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    Đóng
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Expandable Pop-up Modal for Character Skin Preview & Equip */}
      {modalChar && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
          onClick={() => setSelectedSkinCharId(null)}
        >
          <div
            className="bg-[#141824] border border-slate-700 rounded-2xl w-full max-w-3xl max-h-[90dvh] overflow-y-auto p-4 sm:p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-800">
              <div className="min-w-0">
                <div className="text-xs text-purple-300 font-semibold uppercase tracking-wider">
                  Bộ Sưu Tập Skin · {modalChar.archetype}
                </div>
                <h2 className="font-display text-2xl sm:text-3xl font-extrabold uppercase text-white truncate">
                  {modalChar.name}
                </h2>
                <p className="text-xs text-slate-400">
                  Mỗi nhân vật trang bị tối đa 1 Skin tại một thời điểm. Bậc Rare &amp; Legend cộng nhiều chỉ số đa dạng.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {equippedSkins[modalChar.id] && (
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playSfx('click');
                      onEquipSkin(modalChar.id, null);
                    }}
                    className="px-3 min-h-[40px] rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-semibold text-slate-200 whitespace-nowrap shrink-0"
                  >
                    Gỡ Skin
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedSkinCharId(null)}
                  className="min-w-[44px] min-h-[44px] rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center"
                  aria-label="Đóng xem skin"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {modalCharSkins.map((skin) => {
                const isOwned = ownedSkins.includes(skin.id);
                const isEquipped = equippedSkins[skin.charId] === skin.id;
                const rarityMeta = RARITY_BADGES[skin.rarity];
                const buffs = getResolvedSkinBuffs(skin);

                return (
                  <div
                    key={skin.id}
                    className={`rounded-xl border p-4 flex flex-col justify-between gap-3 transition-all ${
                      isEquipped
                        ? 'bg-[#182235] border-emerald-400 shadow-lg shadow-emerald-500/10'
                        : isOwned
                          ? 'bg-[#0F131F] border-slate-700'
                          : 'bg-[#0B0D14] border-slate-800 opacity-90'
                    }`}
                  >
                    <div className="flex items-start gap-3.5">
                      <div className="rounded-xl border border-slate-800 bg-[#090B11] p-2 shrink-0">
                        <CanvasCharacterPreview
                          charId={skin.charId}
                          skinId={skin.id}
                          width={96}
                          height={96}
                        />
                      </div>
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="font-display text-xl font-extrabold uppercase text-white leading-tight">
                          {skin.name}
                        </div>
                        <span className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded border ${rarityMeta.cls}`}>
                          {rarityMeta.label}
                        </span>
                        <div className="space-y-1 pt-0.5">
                          {buffs.map((b, bIdx) => (
                            <div
                              key={`${b.stat}_${bIdx}`}
                              className={`text-[11px] font-mono-num font-bold ${
                                bIdx === 0 ? 'text-amber-300' : 'text-emerald-300'
                              }`}
                            >
                              {formatSkinBuffLabel(b.stat, b.value)}
                            </div>
                          ))}
                        </div>
                        <div className="flex items-center gap-1.5 pt-0.5">
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-white/30"
                            style={{ backgroundColor: skin.primaryColor }}
                          />
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-white/30"
                            style={{ backgroundColor: skin.secondaryColor }}
                          />
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-white/30"
                            style={{ backgroundColor: skin.accentColor }}
                          />
                        </div>
                      </div>
                    </div>

                    {isOwned ? (
                      <button
                        type="button"
                        onClick={() => {
                          soundEngine.playSfx('click');
                          onEquipSkin(skin.charId, isEquipped ? null : skin.id);
                        }}
                        className={`w-full min-h-[44px] rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all active:scale-95 ${
                          isEquipped
                            ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                            : 'bg-slate-800 text-white hover:bg-slate-700'
                        }`}
                      >
                        {isEquipped ? (
                          <>
                            <Check className="w-4 h-4" /> Đang Trang Bị (1/1)
                          </>
                        ) : (
                          'Trang Bị Skin Này'
                        )}
                      </button>
                    ) : (
                      <div className="w-full min-h-[44px] rounded-lg bg-slate-900 border border-slate-800 text-slate-500 text-xs font-semibold flex items-center justify-center gap-1.5">
                        <Lock className="w-3.5 h-3.5" /> Mở Qua Gacha · Trùng Hoàn {getDuplicateRefundCoins(skin.rarity).toLocaleString()} Xu
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
