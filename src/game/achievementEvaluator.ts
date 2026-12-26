import { SHOP_COSMETICS } from './cosmetics';
import { ACHIEVEMENTS } from './shopData';
import { CHARACTER_SKINS } from './skins';
import type { PlayerStats } from './types';

export const LEGENDARY_SKIN_IDS: string[] = CHARACTER_SKINS.filter(
  (s) => s.rarity === 'legendary'
).map((s) => s.id);

export const MYTHICAL_SKIN_IDS: string[] = CHARACTER_SKINS.filter(
  (s) => s.rarity === 'mythical'
).map((s) => s.id);

export const SHOP_COSMETIC_IDS: string[] = SHOP_COSMETICS.map((c) => c.id);

export interface AchievementEvalResult {
  newlyUnlocked: string[];
  coinsReward: number;
  ticketsReward: number;
  titleRewards: string[];
  cosmeticRewards: string[];
}

function collectRewards(
  ids: string[],
  existingUnlocked: Set<string>
): AchievementEvalResult {
  const newlyUnlocked: string[] = [];
  let coinsReward = 0;
  let ticketsReward = 0;
  const titleRewards: string[] = [];
  const cosmeticRewards: string[] = [];

  for (const id of ids) {
    if (existingUnlocked.has(id)) continue;
    const def = ACHIEVEMENTS.find((a) => a.id === id);
    if (!def) continue;
    existingUnlocked.add(id);
    newlyUnlocked.push(id);
    coinsReward += Math.max(0, def.reward || 0);
    ticketsReward += Math.max(0, Math.min(8, def.ticketReward || 0));
    if (def.titleRewardId && !titleRewards.includes(def.titleRewardId)) {
      titleRewards.push(def.titleRewardId);
    }
    if (def.cosmeticRewardId && !cosmeticRewards.includes(def.cosmeticRewardId)) {
      cosmeticRewards.push(def.cosmeticRewardId);
    }
  }

  return { newlyUnlocked, coinsReward, ticketsReward, titleRewards, cosmeticRewards };
}

export function evaluateCollectionAchievements(
  ownedSkins: string[] | undefined,
  ownedCosmetics: string[] | undefined,
  currentUnlocked: string[] | undefined
): AchievementEvalResult {
  const skinSet = new Set(Array.isArray(ownedSkins) ? ownedSkins : []);
  const cosmeticSet = new Set(Array.isArray(ownedCosmetics) ? ownedCosmetics : []);
  const unlockedSet = new Set(Array.isArray(currentUnlocked) ? currentUnlocked : []);

  const ownedLegendCount = LEGENDARY_SKIN_IDS.reduce((n, id) => n + (skinSet.has(id) ? 1 : 0), 0);
  const ownedMythicalCount = MYTHICAL_SKIN_IDS.reduce((n, id) => n + (skinSet.has(id) ? 1 : 0), 0);
  const ownedShopCosmeticsCount = SHOP_COSMETIC_IDS.reduce(
    (n, id) => n + (cosmeticSet.has(id) ? 1 : 0),
    0
  );

  const qualified: string[] = [];
  if (ownedLegendCount >= 1) qualified.push('ach_gacha_first_legend');
  if (ownedLegendCount >= 3) qualified.push('ach_gacha_legend_5');
  if (ownedMythicalCount >= 1) qualified.push('ach_gacha_first_mythical');
  if (ownedMythicalCount >= 2) qualified.push('ach_gacha_mythical_5');
  if (ownedMythicalCount >= 3) {
    qualified.push('ach_all_mythical_skins');
  }
  if (ownedShopCosmeticsCount >= 3) qualified.push('ach_cosmetic_5');
  if (ownedShopCosmeticsCount >= 8) qualified.push('ach_cosmetic_15');
  if (ownedShopCosmeticsCount >= Math.min(15, Math.max(1, SHOP_COSMETIC_IDS.length))) {
    qualified.push('ach_all_30_cosmetics');
  }

  return collectRewards(qualified, unlockedSet);
}

export function evaluateOnlineAchievements(
  stats: Partial<PlayerStats> | undefined,
  currentUnlocked: string[] | undefined
): AchievementEvalResult {
  const unlockedSet = new Set(Array.isArray(currentUnlocked) ? currentUnlocked : []);
  const onlineMatches = Math.max(0, Math.floor(Number(stats?.onlineMatchesPlayed || 0)));
  const onlineWins = Math.max(0, Math.floor(Number(stats?.onlineWins || 0)));
  const onlineBestStreak = Math.max(
    0,
    Math.floor(Number(stats?.onlineBestWinStreak || 0)),
    Math.floor(Number(stats?.onlineWinStreak || 0))
  );

  const qualified: string[] = [];
  if (onlineMatches >= 1) qualified.push('ach_online_first_match');
  if (onlineMatches >= 5) qualified.push('ach_online_matches_10');
  if (onlineWins >= 1) qualified.push('ach_online_win_1');
  if (onlineWins >= 3) qualified.push('ach_online_win_5');
  if (onlineWins >= 8) qualified.push('ach_online_win_15');
  if (onlineWins >= 15) qualified.push('ach_online_win_30');
  if (onlineBestStreak >= 2) qualified.push('ach_online_streak_3');

  return collectRewards(qualified, unlockedSet);
}

export function evaluateAllCharsMaxLevelAchievement(
  allCharacterIds: string[],
  characterLevels: Record<string, number> | undefined,
  maxLevel: number,
  currentUnlocked: string[] | undefined
): AchievementEvalResult {
  const unlockedSet = new Set(Array.isArray(currentUnlocked) ? currentUnlocked : []);
  const levels = characterLevels || {};
  const qualified: string[] = [];
  if (
    allCharacterIds.length > 0 &&
    allCharacterIds.every((id) => Math.floor(Number(levels[id] || 1)) >= maxLevel)
  ) {
    qualified.push('ach_all_chars_max_lv');
  }
  return collectRewards(qualified, unlockedSet);
}
