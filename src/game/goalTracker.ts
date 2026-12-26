import { CHARACTERS } from './characters';
import { COSMETICS_CATALOG } from './cosmetics';
import { getDailyMissions, getWeeklyMissions, syncMissionPeriods } from './missions';
import { getNextRankTier, getRankByPoints, RANK_BALANCE } from './ranks';
import { MatchResult, SaveData } from './types';

export type GoalCategory = 'rank' | 'cosmetic' | 'character' | 'mission';

export interface GoalItem {
  id: string;
  category: GoalCategory;
  badge: string;
  headline: string;
  detail: string;
  progress: number; // 0..1
  accentColor: string;
}

function estimateWinRp(matchResult?: MatchResult | null): number {
  if (!matchResult) return RANK_BALANCE.ONLINE_WIN_POINTS;
  if (matchResult.mode === 'online_host' || matchResult.mode === 'online_guest') {
    return RANK_BALANCE.ONLINE_WIN_POINTS;
  }
  if (matchResult.mode === 'boss') {
    if (matchResult.botDifficulty === 'expert') return 100;
    if (matchResult.botDifficulty === 'hard') return 60;
    return 30;
  }
  if (matchResult.botDifficulty === 'expert') return RANK_BALANCE.EXPERT_BOT_WIN_POINTS;
  if (matchResult.botDifficulty === 'hard') return RANK_BALANCE.HARD_BOT_WIN_POINTS;
  return RANK_BALANCE.NORMAL_BOT_WIN_POINTS;
}

export function computeNearestGoals(
  saveData: SaveData,
  matchResult?: MatchResult | null
): { primary: GoalItem | null; secondary: GoalItem | null } {
  const candidates: Array<GoalItem & { score: number }> = [];

  // 1. Next Rank Tier goal
  const rp = Math.max(0, Math.floor(saveData.rankPoints ?? 0));
  const currentTier = getRankByPoints(rp);
  const nextTier = getNextRankTier(rp);
  if (nextTier) {
    const span = Math.max(1, nextTier.minPoints - currentTier.minPoints);
    const done = Math.max(0, rp - currentTier.minPoints);
    const remainingRp = Math.max(1, nextTier.minPoints - rp);
    const perWin = Math.max(5, estimateWinRp(matchResult));
    const winsNeeded = Math.max(1, Math.ceil(remainingRp / perWin));
    const progress = Math.max(0.05, Math.min(0.99, done / span));
    const isClose = winsNeeded <= 2 || remainingRp <= 60;
    candidates.push({
      id: `rank_${nextTier.id}`,
      category: 'rank',
      badge: 'HẠNG',
      headline:
        winsNeeded <= 1
          ? `Còn 1 trận thắng nữa là lên ${nextTier.name}`
          : `Còn ${remainingRp.toLocaleString()} điểm (${winsNeeded} trận) là lên ${nextTier.name}`,
      detail: `${rp.toLocaleString()} / ${nextTier.minPoints.toLocaleString()} RP`,
      progress,
      accentColor: nextTier.color,
      score: progress + (isClose ? 0.32 : 0.08),
    });
  }

  const coins = Math.max(0, Math.floor(saveData.coins ?? 0));

  // 2. Closest unowned Cosmetic (Frames, Nameplates, Victory Effects)
  const ownedCosmetics = new Set(saveData.ownedCosmetics || []);
  let bestCosmetic: { name: string; price: number; gap: number; progress: number; id: string; color: string } | null = null;
  for (const cos of COSMETICS_CATALOG) {
    if (cos.exclusive || cos.price <= 0 || ownedCosmetics.has(cos.id)) continue;
    const gap = Math.max(0, cos.price - coins);
    const progress = Math.max(0, Math.min(1, coins / cos.price));
    if (
      !bestCosmetic ||
      (gap > 0 && (bestCosmetic.gap === 0 || gap < bestCosmetic.gap)) ||
      (gap === 0 && cos.price > bestCosmetic.price)
    ) {
      bestCosmetic = {
        id: cos.id,
        name: cos.name,
        price: cos.price,
        gap,
        progress,
        color: cos.primaryColor || '#A78BFA',
      };
    }
  }
  if (bestCosmetic) {
    const cleanName = bestCosmetic.name.replace(/^Bảng Tên:\s*/i, '').replace(/^Kết Liễu:\s*/i, '');
    candidates.push({
      id: `cos_${bestCosmetic.id}`,
      category: 'cosmetic',
      badge: 'TRANG TRÍ',
      headline:
        bestCosmetic.gap === 0
          ? `Đã đủ Xu để mở "${cleanName}"!`
          : `Còn ${bestCosmetic.gap.toLocaleString()} Xu là mở "${cleanName}"`,
      detail: `${coins.toLocaleString()} / ${bestCosmetic.price.toLocaleString()} Xu`,
      progress: bestCosmetic.progress,
      accentColor: bestCosmetic.color,
      score:
        bestCosmetic.gap === 0
          ? 0.92
          : bestCosmetic.progress + (bestCosmetic.gap <= 150 ? 0.28 : 0),
    });
  }

  // 3. Closest unowned Character
  const unlockedChars = new Set(saveData.unlockedCharacters || []);
  let bestChar: { id: string; name: string; price: number; gap: number; progress: number; color: string } | null = null;
  for (const ch of CHARACTERS) {
    if (unlockedChars.has(ch.id) || ch.price <= 0) continue;
    const gap = Math.max(0, ch.price - coins);
    const progress = Math.max(0, Math.min(1, coins / ch.price));
    if (!bestChar || (gap > 0 && (bestChar.gap === 0 || gap < bestChar.gap))) {
      bestChar = {
        id: ch.id,
        name: ch.name,
        price: ch.price,
        gap,
        progress,
        color: ch.accentColor || '#F59E0B',
      };
    }
  }
  if (bestChar) {
    candidates.push({
      id: `char_${bestChar.id}`,
      category: 'character',
      badge: 'NHÂN VẬT',
      headline:
        bestChar.gap === 0
          ? `Đã đủ Xu để mở khóa ${bestChar.name}!`
          : `Còn ${bestChar.gap.toLocaleString()} Xu là mở khóa ${bestChar.name}`,
      detail: `${coins.toLocaleString()} / ${bestChar.price.toLocaleString()} Xu`,
      progress: bestChar.progress,
      accentColor: bestChar.color,
      score:
        bestChar.gap === 0
          ? 0.88
          : bestChar.progress + (bestChar.gap <= 200 ? 0.22 : -0.05),
    });
  }

  // 4. Closest unclaimed Daily/Weekly Mission
  const synced = syncMissionPeriods(saveData.missions);
  const dailyList = getDailyMissions(synced.dailyPeriodKey, saveData.unlockedCharacters || []);
  const weeklyList = getWeeklyMissions(synced.weeklyPeriodKey, saveData.unlockedCharacters || []);
  interface BestMission {
    id: string;
    title: string;
    remaining: number;
    current: number;
    target: number;
    reward: number;
    progress: number;
  }
  const pickBestMission = (
    list: typeof dailyList,
    progressMap: Record<string, number>,
    claimedList: string[],
    currentBest: BestMission | null
  ): BestMission | null => {
    let best = currentBest;
    for (const m of list) {
      if (claimedList.includes(m.id)) continue;
      const cur = Math.min(m.target, Math.max(0, progressMap[m.id] || 0));
      const remaining = Math.max(0, m.target - cur);
      const progress = Math.max(0, Math.min(1, cur / Math.max(1, m.target)));
      if (!best || progress > best.progress || (progress === best.progress && remaining < best.remaining)) {
        best = {
          id: m.id,
          title: m.title,
          remaining,
          current: cur,
          target: m.target,
          reward: m.reward,
          progress,
        };
      }
    }
    return best;
  };
  let bestMission = pickBestMission(dailyList, synced.dailyProgress, synced.dailyClaimed, null);
  bestMission = pickBestMission(weeklyList, synced.weeklyProgress, synced.weeklyClaimed, bestMission);
  if (bestMission) {
    candidates.push({
      id: `mission_${bestMission.id}`,
      category: 'mission',
      badge: 'NHIỆM VỤ',
      headline:
        bestMission.remaining === 0
          ? `Xong nhiệm vụ "${bestMission.title}" — nhận +${bestMission.reward} Xu!`
          : `Còn ${bestMission.remaining} bước: ${bestMission.title}`,
      detail: `${bestMission.current}/${bestMission.target} · Thưởng +${bestMission.reward} Xu`,
      progress: bestMission.progress,
      accentColor: '#34D399',
      score: bestMission.remaining === 0 ? 0.98 : bestMission.progress + (bestMission.progress >= 0.6 ? 0.25 : 0),
    });
  }

  candidates.sort((a, b) => b.score - a.score);
  const stripScore = (item: (GoalItem & { score: number }) | undefined): GoalItem | null => {
    if (!item) return null;
    const { score: _ignored, ...rest } = item;
    return rest;
  };
  return {
    primary: stripScore(candidates[0]),
    secondary: stripScore(candidates[1]),
  };
}
