import fs from 'fs';
import path from 'path';
import { getRankThresholds, type RankThresholdsConfig, type RankTierId } from '../src/game/ranks';
import type { SeasonConfig, SeasonHistoryEntry, SeasonPodiumReward, SeasonPublicState, SeasonRewardTier } from '../src/game/types';
import type { DbUser } from './db';

const SEASON_FILE = 'season.json';
const DAY_MS = 24 * 60 * 60 * 1000;

export const DEFAULT_SEASON_REWARDS: SeasonRewardTier[] = [
  { rankId: 'dong', label: 'Đồng', minPoints: 0, coins: 150, skinTickets: 0 },
  { rankId: 'bac', label: 'Bạc', minPoints: 300, coins: 350, skinTickets: 1 },
  { rankId: 'vang', label: 'Vàng', minPoints: 700, coins: 700, skinTickets: 2 },
  { rankId: 'bach_kim', label: 'Bạch Kim', minPoints: 1200, coins: 1200, skinTickets: 3 },
  { rankId: 'kim_cuong', label: 'Kim Cương', minPoints: 1800, coins: 2000, skinTickets: 5 },
  { rankId: 'huyen_thoai', label: 'Huyền Thoại', minPoints: 2600, coins: 3500, skinTickets: 10 },
];

export const DEFAULT_PODIUM_REWARDS: [SeasonPodiumReward, SeasonPodiumReward, SeasonPodiumReward] = [
  { coins: 5000, skinTickets: 15 },
  { coins: 3000, skinTickets: 10 },
  { coins: 1500, skinTickets: 5 },
];

interface StoredSeasonData {
  config: SeasonConfig;
  history: SeasonHistoryEntry[];
}

function getSeasonPath(): string {
  const raw = (process.env.DATA_DIR || process.env.FRX_DATA_DIR)?.trim();
  const dir = raw ? path.resolve(raw) : path.resolve(process.cwd(), 'data');
  return path.join(dir, SEASON_FILE);
}

function createDefaultConfig(now = Date.now()): SeasonConfig {
  const durationDays = 30;
  return {
    enabled: true,
    seasonNumber: 1,
    name: 'Mùa 1: Khởi Nguyên Đấu Trường',
    startedAt: now,
    endsAt: now + durationDays * DAY_MS,
    durationDays,
    softResetRatio: 0.5,
    baseResetPoints: 100,
    autoReset: true,
    rewards: DEFAULT_SEASON_REWARDS.map((r) => ({ ...r })),
    podiumRewards: DEFAULT_PODIUM_REWARDS.map((p) => ({ ...p })) as [
      SeasonPodiumReward,
      SeasonPodiumReward,
      SeasonPodiumReward,
    ],
  };
}

let state: StoredSeasonData | null = null;

function overlayLiveThresholds(
  rewards: readonly SeasonRewardTier[],
  thresholds: RankThresholdsConfig = getRankThresholds()
): SeasonRewardTier[] {
  return rewards
    .map((tier) => {
      const key = tier.rankId as RankTierId;
      const liveMin = thresholds[key];
      return {
        ...tier,
        minPoints: Number.isFinite(liveMin) ? liveMin : tier.minPoints,
      };
    })
    .sort((a, b) => a.minPoints - b.minPoints);
}

function sanitizeRewards(raw: unknown): SeasonRewardTier[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return overlayLiveThresholds(DEFAULT_SEASON_REWARDS);
  }
  const byId = new Map<string, SeasonRewardTier>();
  for (const def of DEFAULT_SEASON_REWARDS) {
    byId.set(def.rankId, { ...def });
  }
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const rankId = typeof obj.rankId === 'string' ? obj.rankId : '';
    const existing = byId.get(rankId);
    if (!existing) continue;
    existing.coins = Math.max(0, Math.min(100000, Math.floor(Number(obj.coins ?? existing.coins) || 0)));
    existing.skinTickets = Math.max(
      0,
      Math.min(500, Math.floor(Number(obj.skinTickets ?? existing.skinTickets) || 0))
    );
    if (Number.isFinite(Number(obj.minPoints))) {
      existing.minPoints = Math.max(0, Math.min(50000, Math.floor(Number(obj.minPoints))));
    }
  }
  return overlayLiveThresholds(Array.from(byId.values()));
}

function sanitizePodiumRewards(
  raw: unknown
): [SeasonPodiumReward, SeasonPodiumReward, SeasonPodiumReward] {
  const out = DEFAULT_PODIUM_REWARDS.map((p) => ({ ...p })) as [
    SeasonPodiumReward,
    SeasonPodiumReward,
    SeasonPodiumReward,
  ];
  if (!Array.isArray(raw)) return out;
  for (let i = 0; i < 3; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const rawCoins = Number(obj.coins);
    const rawTickets = Number(obj.skinTickets);
    if (Number.isFinite(rawCoins)) {
      out[i].coins = Math.max(0, Math.min(500000, Math.floor(rawCoins)));
    }
    if (Number.isFinite(rawTickets)) {
      out[i].skinTickets = Math.max(0, Math.min(999, Math.floor(rawTickets)));
    }
  }
  return out;
}

function ensureLoaded(): StoredSeasonData {
  if (state) return state;
  const target = getSeasonPath();
  try {
    if (fs.existsSync(target)) {
      const parsed = JSON.parse(fs.readFileSync(target, 'utf8')) as Partial<StoredSeasonData>;
      if (parsed && parsed.config && typeof parsed.config === 'object') {
        const c = parsed.config as Partial<SeasonConfig>;
        const now = Date.now();
        const durationDays = Math.max(1, Math.min(365, Math.floor(Number(c.durationDays) || 30)));
        const startedAt = Number.isFinite(Number(c.startedAt)) ? Number(c.startedAt) : now;
        const endsAt = Number.isFinite(Number(c.endsAt)) ? Number(c.endsAt) : startedAt + durationDays * DAY_MS;
        state = {
          config: {
            enabled: c.enabled !== undefined ? Boolean(c.enabled) : true,
            seasonNumber: Math.max(1, Math.floor(Number(c.seasonNumber) || 1)),
            name:
              typeof c.name === 'string' && c.name.trim()
                ? c.name.trim().slice(0, 80)
                : 'Mùa 1: Khởi Nguyên Đấu Trường',
            startedAt,
            endsAt,
            durationDays,
            softResetRatio: Math.max(0, Math.min(1, Number.isFinite(Number(c.softResetRatio)) ? Number(c.softResetRatio) : 0.5)),
            baseResetPoints: Math.max(0, Math.min(2000, Math.floor(Number(c.baseResetPoints ?? 100) || 100))),
            autoReset: c.autoReset !== undefined ? Boolean(c.autoReset) : true,
            rewards: sanitizeRewards(c.rewards),
            podiumRewards: sanitizePodiumRewards(c.podiumRewards),
          },
          history: Array.isArray(parsed.history) ? parsed.history.slice(0, 20) : [],
        };
        return state;
      }
    }
  } catch {
    // Fall through to default
  }
  state = {
    config: createDefaultConfig(),
    history: [],
  };
  saveSeasonState();
  return state;
}

function saveSeasonState(): void {
  if (!state) return;
  try {
    const target = getSeasonPath();
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const tmp = `${target}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8');
    fs.renameSync(tmp, target);
  } catch (err) {
    console.error('Failed to persist season.json:', err);
  }
}

export function getSeasonState(): SeasonPublicState {
  const s = ensureLoaded();
  return {
    ...s.config,
    rewards: overlayLiveThresholds(s.config.rewards),
    podiumRewards: sanitizePodiumRewards(s.config.podiumRewards),
    history: s.history.map((h) => ({ ...h, topPlayers: h.topPlayers.map((p) => ({ ...p })) })),
  };
}

export function syncSeasonRewardThresholds(thresholds: RankThresholdsConfig): SeasonPublicState {
  const s = ensureLoaded();
  s.config.rewards = overlayLiveThresholds(s.config.rewards, thresholds);
  saveSeasonState();
  return getSeasonState();
}

export function updateSeasonConfig(patch: Partial<SeasonConfig>): SeasonPublicState {
  const s = ensureLoaded();
  const c = s.config;
  if (typeof patch.enabled === 'boolean') c.enabled = patch.enabled;
  if (typeof patch.autoReset === 'boolean') c.autoReset = patch.autoReset;
  if (typeof patch.name === 'string' && patch.name.trim()) {
    c.name = patch.name.trim().slice(0, 80);
  }
  if (patch.durationDays !== undefined) {
    const d = Math.max(1, Math.min(365, Math.floor(Number(patch.durationDays) || c.durationDays)));
    c.durationDays = d;
    if (patch.endsAt === undefined) {
      c.endsAt = c.startedAt + d * DAY_MS;
    }
  }
  if (patch.endsAt !== undefined && Number.isFinite(Number(patch.endsAt))) {
    c.endsAt = Math.max(Date.now() + 60_000, Math.floor(Number(patch.endsAt)));
  }
  if (patch.softResetRatio !== undefined && Number.isFinite(Number(patch.softResetRatio))) {
    c.softResetRatio = Math.max(0, Math.min(1, Number(patch.softResetRatio)));
  }
  if (patch.baseResetPoints !== undefined && Number.isFinite(Number(patch.baseResetPoints))) {
    c.baseResetPoints = Math.max(0, Math.min(2000, Math.floor(Number(patch.baseResetPoints))));
  }
  if (patch.rewards !== undefined) {
    c.rewards = sanitizeRewards(patch.rewards);
  }
  if (patch.podiumRewards !== undefined) {
    c.podiumRewards = sanitizePodiumRewards(patch.podiumRewards);
  }
  if (patch.seasonNumber !== undefined && Number.isFinite(Number(patch.seasonNumber))) {
    c.seasonNumber = Math.max(1, Math.floor(Number(patch.seasonNumber)));
  }
  saveSeasonState();
  return getSeasonState();
}

export function shouldAutoResetSeason(now = Date.now()): boolean {
  const s = ensureLoaded();
  return s.config.enabled && s.config.autoReset && now >= s.config.endsAt;
}

export function resolveRewardTierForPoints(
  points: number,
  rewards: readonly SeasonRewardTier[]
): SeasonRewardTier {
  const safe = Math.max(0, points);
  let matched = rewards[0] || DEFAULT_SEASON_REWARDS[0];
  for (const tier of rewards) {
    if (safe >= tier.minPoints) matched = tier;
  }
  return matched;
}

/**
 * Ends the current season, awards coins & gacha tickets to all users by tier,
 * soft-resets RP & seasonal period stats, records history, and starts Season N+1.
 */
export function executeSeasonReset(
  users: readonly DbUser[],
  opts?: { nextName?: string; nextDurationDays?: number }
): {
  season: SeasonPublicState;
  historyEntry: SeasonHistoryEntry;
  rewardedCount: number;
} {
  const s = ensureLoaded();
  const prev = s.config;
  const now = Date.now();
  const rankedUsers = [...users].sort((a, b) => (b.rankPoints || 0) - (a.rankPoints || 0));

  const topPlayers: SeasonHistoryEntry['topPlayers'] = [];
  let rewardedCount = 0;

  const liveRewards = overlayLiveThresholds(prev.rewards);
  for (let i = 0; i < rankedUsers.length; i++) {
    const u = rankedUsers[i];
    const oldRp = Math.max(0, Math.floor(Number(u.rankPoints) || 0));
    const tier = resolveRewardTierForPoints(oldRp, liveRewards);

    // Extra podium bonus & exclusive title for Top 1, Top 2, Top 3
    const livePodium = sanitizePodiumRewards(prev.podiumRewards);
    const podiumBonusCoins = i < 3 ? livePodium[i].coins : 0;
    const podiumBonusTickets = i < 3 ? livePodium[i].skinTickets : 0;
    const podiumTitle =
      i === 0 ? 'title_season_top1' : i === 1 ? 'title_season_top2' : i === 2 ? 'title_season_top3' : null;

    const coinsAwarded = tier.coins + podiumBonusCoins;
    const ticketsAwarded = tier.skinTickets + podiumBonusTickets;

    if (coinsAwarded > 0) {
      u.coins = Math.max(0, (u.coins || 0) + coinsAwarded);
      rewardedCount += 1;
    }
    if (ticketsAwarded > 0) {
      u.skinTickets = Math.min(999, (u.skinTickets || 0) + ticketsAwarded);
    }
    if (podiumTitle) {
      const titles = Array.isArray(u.unlockedTitles) ? [...u.unlockedTitles] : [];
      if (!titles.includes(podiumTitle)) {
        titles.push(podiumTitle);
        u.unlockedTitles = titles;
      }
    }

    if (i < 10) {
      topPlayers.push({
        userId: u.id,
        username: u.username,
        rankPoints: oldRp,
        coinsAwarded,
        ticketsAwarded,
      });
    }

    // Soft-reset rank points & seasonal bucket
    const newRp = Math.max(
      0,
      Math.round(prev.baseResetPoints + Math.max(0, oldRp - prev.baseResetPoints) * prev.softResetRatio)
    );
    u.rankPoints = newRp;
    if (u.periodStats?.season) {
      u.periodStats.seasonKey = `${new Date(now).getUTCFullYear()}-S${prev.seasonNumber + 1}`;
      u.periodStats.season = {
        wins: 0,
        rankPoints: 0,
        highestCombo: 0,
        fastestRaidMs: null,
        achievements: 0,
      };
    }
  }

  const historyEntry: SeasonHistoryEntry = {
    seasonNumber: prev.seasonNumber,
    name: prev.name,
    endedAt: now,
    topPlayers,
    totalPlayersRewarded: rewardedCount,
  };

  s.history.unshift(historyEntry);
  if (s.history.length > 20) s.history.length = 20;

  const nextNum = prev.seasonNumber + 1;
  const nextDays = Math.max(
    1,
    Math.min(365, Math.floor(Number(opts?.nextDurationDays || prev.durationDays) || 30))
  );
  s.config = {
    ...prev,
    seasonNumber: nextNum,
    name:
      typeof opts?.nextName === 'string' && opts.nextName.trim()
        ? opts.nextName.trim().slice(0, 80)
        : `Mùa ${nextNum}: Đấu Trường Huyền Thoại`,
    startedAt: now,
    endsAt: now + nextDays * DAY_MS,
    durationDays: nextDays,
  };

  saveSeasonState();
  return {
    season: getSeasonState(),
    historyEntry,
    rewardedCount,
  };
}
