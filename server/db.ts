import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { CHARACTERS } from '../src/game/characters';
import { createInitialMissionState, syncMissionPeriods } from '../src/game/missions';
import { getTitleById, RANK_BALANCE } from '../src/game/ranks';
import { sanitizeEquippedSkins, sanitizeOwnedSkins } from '../src/game/skins';
import { ACCESSORIES, ACHIEVEMENTS, MAX_ACCESSORY_LEVEL, MAX_CHARACTER_LEVEL } from '../src/game/shopData';
import { STARTER_CHARACTER_IDS } from '../src/game/storage';
import type {
  CharacterMatchSummary,
  CharacterUpgradeProgress,
  DailyWheelHistoryEntry,
  DailyWheelState,
  LeaderboardCategory,
  LeaderboardEntry,
  LeaderboardPeriod,
  MissionState,
  PlayerStats,
  PublicPlayerProfile,
  RecentMatchSummary,
  WhatsNewGiftCodeEntry,
  WhatsNewPayload,
} from '../src/game/types';

export interface DbPeriodBucket {
  wins: number;
  rankPoints: number;
  highestCombo: number;
  fastestRaidMs: number | null;
  achievements: number;
}

export interface DbUserPeriodStats {
  weekKey: string;
  week: DbPeriodBucket;
  seasonKey: string;
  season: DbPeriodBucket;
}

export interface DbUser {
  id: string;
  username: string;
  usernameLower: string;
  passwordHash: string;
  createdAt: number;
  friends: string[];
  incomingRequests: string[];
  outgoingRequests: string[];
  coins: number;
  rankPoints: number;
  profileHidden: boolean;
  equippedTitle: string;
  unlockedTitles: string[];
  ownedSkins: string[];
  equippedSkins: Record<string, string>;
  skinTickets: number;
  skinGachaPity: number;
  skinGachaLegendaryPity: number;
  unlockedAchievements: string[];
  fastestRaidMs: number | null;
  highestCombo: number;
  wins: number;
  losses: number;
  unlockedCharacters: string[];
  characterLevels: Record<string, number>;
  unlockedAccessories: string[];
  accessoryLevels: Record<string, number>;
  equippedP1Accessories: string[];
  equippedP2Accessories: string[];
  stats: PlayerStats;
  missions: MissionState;
  redeemedCodes: string[];
  dailyWheel: DailyWheelState;
  charStats: Record<string, CharacterMatchSummary>;
  recentMatches: RecentMatchSummary[];
  periodStats: DbUserPeriodStats;
}

export interface DbSession {
  tokenHash: string;
  userId: string;
  createdAt: number;
  expiresAt: number;
}

export interface DbGiftCode {
  code: string;
  coins: number;
  unlockCharacters: string[];
  unlockAccessories: string[];
  maxUses: number;
  usedCount: number;
  createdAt: number;
}

export interface DbEventsState {
  x2CoinBoost: boolean;
  updatedAt: number;
}

export interface DbDirectMessage {
  id: string;
  fromId: string;
  toId: string;
  text: string;
  createdAt: number;
  readByRecipient: boolean;
}

interface DbFile {
  version: 1;
  users: DbUser[];
  sessions: DbSession[];
  giftCodes?: DbGiftCode[];
  events?: DbEventsState;
  directMessages?: Record<string, DbDirectMessage[]>;
  whatsNew?: WhatsNewPayload;
}

export const DEFAULT_WHATS_NEW_GIFTCODES: WhatsNewGiftCodeEntry[] = [
  { code: 'TAMBIETTITANVAMRBIT', reward: '300 Xu' },
  { code: 'UPDATE7VUIVE', reward: '300 Xu' },
];

export const DEFAULT_WHATS_NEW: WhatsNewPayload = {
  version: 'UPDATE 8.0 — HẮC ĐẾ RAID',
  subtitle: 'Co-op Raid Boss 4 Phase • Skin Gacha • Rank Canvas • Profile Công Khai',
  updatedAt: 0,
  sections: [
    {
      badge: 'MỚI NHẤT',
      badgeColor: 'rose',
      title: 'Boss Hắc Đế Hư Không (4 Phase) & Co-op Raid Boss 2–4P',
      items: [
        'Boss độc lập Hắc Đế Hư Không sở hữu 4 giai đoạn theo mốc HP (100% / 75% / 45% / 20%) cùng 12 kỹ năng có vùng cảnh báo né đòn.',
        'Co-op Raid Boss 2–4 người online: cơ chế phá Trụ Hư Không, chia sát thương Dấu Ấn Phán Quyết, Cứu Đồng Đội khi gục ngã, tính Aggro & Enrage.',
        'Thưởng Raid chia công bằng theo đóng góp sát thương, cơ chế, hỗ trợ & sống sót (trần tối đa 60%/người, máy chủ xác thực).',
      ],
    },
    {
      badge: 'SKIN & GACHA',
      badgeColor: 'amber',
      title: 'Hệ Thống Skin Nhân Vật & Gacha Vé Nhiệm Vụ',
      items: [
        'Mỗi nhân vật có 4 bộ skin đổi bảng màu (Common 1–2%, Rare 3–4%, Epic 5–6%, Legendary 7–8% buff đơn lẻ, không cộng dồn).',
        'Hoàn thành nhiệm vụ ngày/tuần để nhận Vé Gacha Skin và kiểm tra sở hữu trực tiếp trên server khi vào phòng Online.',
      ],
    },
    {
      badge: 'RANK & PROFILE',
      badgeColor: 'sky',
      title: 'Bảng Xếp Hạng, Huy Hiệu Rank Canvas & Hồ Sơ Công Khai',
      items: [
        '6 bậc Rank (Đồng → Huyền Thoại) vẽ trực tiếp bằng Canvas cùng 5 bảng xếp hạng Tuần / Mùa / Mọi thời đại.',
        'Thành tích Expert Hoàn Hảo & Máu Thấp kèm Danh hiệu độc quyền, đồng bộ hồ sơ đa thiết bị & chế độ ẩn profile.',
      ],
    },
  ],
  giftTitle: 'Giftcode Quà Tặng (Tổng 600 Xu)',
  giftSubtitle: 'Nhập tại mục Credits để nhận ngay 300 Xu mỗi mã!',
  giftCodes: DEFAULT_WHATS_NEW_GIFTCODES.map((g) => ({ ...g })),
};

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const SAVE_DEBOUNCE_MS = 400;
const MAX_SESSIONS_PER_USER = 10;

const MAX_MESSAGES_PER_CONVERSATION = 100;

let dbState: DbFile = {
  version: 1,
  users: [],
  sessions: [],
  giftCodes: [],
  events: { x2CoinBoost: false, updatedAt: 0 },
  directMessages: {},
  whatsNew: DEFAULT_WHATS_NEW,
};

const usersById = new Map<string, DbUser>();
const usersByLower = new Map<string, DbUser>();
const sessionsByHash = new Map<string, DbSession>();
const giftCodesByCode = new Map<string, DbGiftCode>();
const directMessagesByPair = new Map<string, DbDirectMessage[]>();
const issuedMatchTokens = new Map<string, { issuedAt: number; userId?: string; roomCode?: string }>();

export function getCurrentWeekKey(now = Date.now()): string {
  const d = new Date(now);
  const utc = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((utc.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function getCurrentSeasonKey(now = Date.now()): string {
  const d = new Date(now);
  const q = Math.floor(d.getUTCMonth() / 3) + 1;
  return `${d.getUTCFullYear()}-S${q}`;
}

function emptyPeriodBucket(): DbPeriodBucket {
  return { wins: 0, rankPoints: 0, highestCombo: 0, fastestRaidMs: null, achievements: 0 };
}

export function ensureUserPeriodKeys(user: DbUser, now = Date.now()): void {
  const wk = getCurrentWeekKey(now);
  const sk = getCurrentSeasonKey(now);
  if (!user.periodStats || typeof user.periodStats !== 'object') {
    user.periodStats = { weekKey: wk, week: emptyPeriodBucket(), seasonKey: sk, season: emptyPeriodBucket() };
    return;
  }
  if (user.periodStats.weekKey !== wk) {
    user.periodStats.weekKey = wk;
    user.periodStats.week = emptyPeriodBucket();
  }
  if (user.periodStats.seasonKey !== sk) {
    user.periodStats.seasonKey = sk;
    user.periodStats.season = emptyPeriodBucket();
  }
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let dirty = false;
let shutdownHooked = false;

function getDataDir(): string {
  const raw = process.env.DATA_DIR?.trim();
  if (raw) {
    return path.resolve(raw);
  }
  return path.resolve(process.cwd(), 'data');
}

function getDbPath(): string {
  return path.join(getDataDir(), 'db.json');
}

const VALID_CHARACTER_IDS = new Set(CHARACTERS.map((c) => c.id));
const VALID_ACCESSORY_IDS = new Set(ACCESSORIES.map((a) => a.id));

export function sanitizeUserStats(
  rawStats: Partial<PlayerStats> | undefined,
  fallbackWins = 0,
  fallbackLosses = 0,
  fallbackCombo = 0,
  fallbackAchievements: string[] = []
): PlayerStats {
  const safeNum = (v: unknown, fallback = 0) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : fallback;

  const expertWinsByChar: Record<string, number> = {};
  if (rawStats?.expertWinsByChar && typeof rawStats.expertWinsByChar === 'object') {
    for (const [k, v] of Object.entries(rawStats.expertWinsByChar)) {
      const n = Number(v);
      if (typeof k === 'string' && VALID_CHARACTER_IDS.has(k) && Number.isFinite(n) && n > 0) {
        expertWinsByChar[k] = Math.floor(n);
      }
    }
  }

  const characterUpgradeProgress: Record<string, CharacterUpgradeProgress> = {};
  if (rawStats?.characterUpgradeProgress && typeof rawStats.characterUpgradeProgress === 'object') {
    for (const [k, rawEntry] of Object.entries(rawStats.characterUpgradeProgress)) {
      if (typeof k !== 'string' || !VALID_CHARACTER_IDS.has(k) || !rawEntry || typeof rawEntry !== 'object') continue;
      const e = rawEntry as unknown as Record<string, unknown>;
      characterUpgradeProgress[k] = {
        winsNormalPlus: safeNum(e.winsNormalPlus, 0),
        winsHardPlus: safeNum(e.winsHardPlus, 0),
        winsExpert: safeNum(e.winsExpert, 0),
        kills: safeNum(e.kills, 0),
        damageDealt: safeNum(e.damageDealt, 0),
        skillsUsed: safeNum(e.skillsUsed, 0),
        rageUsed: safeNum(e.rageUsed, 0),
        bestCombo: safeNum(e.bestCombo, 0),
        critsLanded: safeNum(e.critsLanded, 0),
        blocksLanded: safeNum(e.blocksLanded, 0),
        flawlessHardPlus: safeNum(e.flawlessHardPlus, 0),
        bossWins: safeNum(e.bossWins, 0),
      };
    }
  }

  const ach = Array.from(
    new Set([
      ...fallbackAchievements,
      ...(Array.isArray(rawStats?.unlockedAchievements)
        ? rawStats.unlockedAchievements.filter((id): id is string => typeof id === 'string')
        : []),
    ])
  );

  return {
    matchesPlayed: Math.max(safeNum(rawStats?.matchesPlayed, 0), fallbackWins + fallbackLosses),
    matchesWon: Math.max(safeNum(rawStats?.matchesWon, 0), fallbackWins),
    totalKills: safeNum(rawStats?.totalKills, 0),
    highestCombo: Math.max(safeNum(rawStats?.highestCombo, 0), fallbackCombo),
    totalDamageDealt: safeNum(rawStats?.totalDamageDealt, 0),
    totalCrits: safeNum(rawStats?.totalCrits, 0),
    totalCoinsEarned: safeNum(rawStats?.totalCoinsEarned, 0),
    unlockedAchievements: ach,
    expertWinsByChar,
    expertWins: safeNum(rawStats?.expertWins, 0),
    bossExpertWins: safeNum(rawStats?.bossExpertWins, 0),
    characterUpgradeProgress,
  };
}

export function sanitizeDailyWheel(rawWheel: Partial<DailyWheelState> | undefined): DailyWheelState {
  const lastSpinDate =
    rawWheel && typeof rawWheel.lastSpinDate === 'string' ? rawWheel.lastSpinDate.slice(0, 20) : '';
  const totalSpins =
    typeof rawWheel?.totalSpins === 'number' && Number.isFinite(rawWheel.totalSpins)
      ? Math.max(0, Math.floor(rawWheel.totalSpins))
      : 0;
  const history = Array.isArray(rawWheel?.history)
    ? rawWheel.history
        .filter(
          (h): h is DailyWheelHistoryEntry =>
            Boolean(h) &&
            typeof h.date === 'string' &&
            typeof h.rewardId === 'string' &&
            typeof h.label === 'string'
        )
        .slice(0, 12)
    : [];
  return { lastSpinDate, totalSpins, history };
}

function getConversationKey(userA: string, userB: string): string {
  return userA < userB ? `${userA}:${userB}` : `${userB}:${userA}`;
}

function rebuildIndexes(): void {
  usersById.clear();
  usersByLower.clear();
  sessionsByHash.clear();
  giftCodesByCode.clear();
  directMessagesByPair.clear();

  const now = Date.now();
  const validUserIds = new Set<string>();

  const cleanUsers: DbUser[] = [];
  for (const rawUser of dbState.users) {
    if (
      !rawUser ||
      typeof rawUser.id !== 'string' ||
      typeof rawUser.username !== 'string' ||
      typeof rawUser.passwordHash !== 'string'
    ) {
      continue;
    }
    const lower = rawUser.username.toLowerCase();
    if (usersById.has(rawUser.id) || usersByLower.has(lower)) {
      continue;
    }
    const sanitizePeriodBucket = (rawB: Partial<DbPeriodBucket> | undefined): DbPeriodBucket => ({
      wins: Number.isFinite(rawB?.wins) ? Math.max(0, Math.floor(Number(rawB?.wins))) : 0,
      rankPoints: Number.isFinite(rawB?.rankPoints) ? Math.max(0, Math.floor(Number(rawB?.rankPoints))) : 0,
      highestCombo: Number.isFinite(rawB?.highestCombo) ? Math.max(0, Math.floor(Number(rawB?.highestCombo))) : 0,
      fastestRaidMs: Number.isFinite(rawB?.fastestRaidMs) && Number(rawB?.fastestRaidMs) > 0 ? Math.floor(Number(rawB?.fastestRaidMs)) : null,
      achievements: Number.isFinite(rawB?.achievements) ? Math.max(0, Math.floor(Number(rawB?.achievements))) : 0,
    });
    const ownedSkins = sanitizeOwnedSkins(rawUser.ownedSkins);
    const cleanRecentMatches: RecentMatchSummary[] = Array.isArray(rawUser.recentMatches)
      ? rawUser.recentMatches
          .filter((m): m is RecentMatchSummary => Boolean(m && typeof m.id === 'string' && typeof m.charId === 'string'))
          .slice(0, 20)
      : [];
    const cleanCharStats: Record<string, CharacterMatchSummary> = {};
    if (rawUser.charStats && typeof rawUser.charStats === 'object') {
      for (const [cid, st] of Object.entries(rawUser.charStats)) {
        if (typeof cid === 'string' && st && typeof st === 'object') {
          cleanCharStats[cid] = {
            matches: Math.max(0, Math.floor(Number(st.matches) || 0)),
            wins: Math.max(0, Math.floor(Number(st.wins) || 0)),
          };
        }
      }
    }
    const unlockedTitles = Array.from(
      new Set([
        'title_rookie',
        ...(Array.isArray(rawUser.unlockedTitles)
          ? rawUser.unlockedTitles.filter((t): t is string => typeof t === 'string' && Boolean(getTitleById(t)))
          : []),
      ])
    );
    const equippedTitle =
      typeof rawUser.equippedTitle === 'string' &&
      (rawUser.equippedTitle === '' || unlockedTitles.includes(rawUser.equippedTitle))
        ? rawUser.equippedTitle
        : 'title_rookie';

    const unlockedCharacters = Array.from(
      new Set([
        ...STARTER_CHARACTER_IDS,
        ...(Array.isArray(rawUser.unlockedCharacters)
          ? rawUser.unlockedCharacters.filter((id): id is string => typeof id === 'string' && VALID_CHARACTER_IDS.has(id))
          : []),
      ])
    );
    const characterLevels: Record<string, number> = {};
    const rawCharLevels =
      rawUser.characterLevels && typeof rawUser.characterLevels === 'object' ? rawUser.characterLevels : {};
    for (const cid of unlockedCharacters) {
      const lvl = Number((rawCharLevels as Record<string, unknown>)[cid]);
      characterLevels[cid] = Number.isFinite(lvl)
        ? Math.max(1, Math.min(MAX_CHARACTER_LEVEL, Math.floor(lvl)))
        : 1;
    }

    const unlockedAccessories = Array.isArray(rawUser.unlockedAccessories)
      ? Array.from(
          new Set(
            rawUser.unlockedAccessories.filter(
              (id): id is string => typeof id === 'string' && VALID_ACCESSORY_IDS.has(id)
            )
          )
        )
      : [];
    const accessoryLevels: Record<string, number> = {};
    const rawAccLevels =
      rawUser.accessoryLevels && typeof rawUser.accessoryLevels === 'object' ? rawUser.accessoryLevels : {};
    for (const aid of unlockedAccessories) {
      const lvl = Number((rawAccLevels as Record<string, unknown>)[aid]);
      accessoryLevels[aid] = Number.isFinite(lvl)
        ? Math.max(1, Math.min(MAX_ACCESSORY_LEVEL, Math.floor(lvl)))
        : 1;
    }
    const equippedP1Accessories = Array.isArray(rawUser.equippedP1Accessories)
      ? Array.from(
          new Set(
            rawUser.equippedP1Accessories.filter(
              (id): id is string => typeof id === 'string' && unlockedAccessories.includes(id)
            )
          )
        ).slice(0, 2)
      : [];
    const equippedP2Accessories = Array.isArray(rawUser.equippedP2Accessories)
      ? Array.from(
          new Set(
            rawUser.equippedP2Accessories.filter(
              (id): id is string => typeof id === 'string' && unlockedAccessories.includes(id)
            )
          )
        ).slice(0, 2)
      : [];

    const wins = Number.isFinite(rawUser.wins) ? Math.max(0, Math.floor(rawUser.wins)) : 0;
    const losses = Number.isFinite(rawUser.losses) ? Math.max(0, Math.floor(rawUser.losses)) : 0;
    const highestCombo = Number.isFinite(rawUser.highestCombo) ? Math.max(0, Math.floor(rawUser.highestCombo)) : 0;
    const unlockedAchievements = Array.isArray(rawUser.unlockedAchievements)
      ? Array.from(new Set(rawUser.unlockedAchievements.filter((a): a is string => typeof a === 'string')))
      : [];
    const sanitizedStats = sanitizeUserStats(
      rawUser.stats,
      wins,
      losses,
      highestCombo,
      unlockedAchievements
    );

    const user: DbUser = {
      id: rawUser.id,
      username: rawUser.username,
      usernameLower: lower,
      passwordHash: rawUser.passwordHash,
      createdAt: Number.isFinite(rawUser.createdAt) ? rawUser.createdAt : now,
      friends: Array.isArray(rawUser.friends)
        ? Array.from(new Set(rawUser.friends.filter((x): x is string => typeof x === 'string')))
        : [],
      incomingRequests: Array.isArray(rawUser.incomingRequests)
        ? Array.from(
            new Set(rawUser.incomingRequests.filter((x): x is string => typeof x === 'string'))
          )
        : [],
      outgoingRequests: Array.isArray(rawUser.outgoingRequests)
        ? Array.from(
            new Set(rawUser.outgoingRequests.filter((x): x is string => typeof x === 'string'))
          )
        : [],
      coins: Number.isFinite(rawUser.coins) ? Math.max(0, Math.floor(rawUser.coins)) : 120,
      rankPoints: Number.isFinite(rawUser.rankPoints) ? Math.max(0, Math.floor(rawUser.rankPoints)) : RANK_BALANCE.INITIAL_POINTS,
      profileHidden: Boolean(rawUser.profileHidden),
      equippedTitle,
      unlockedTitles,
      ownedSkins,
      equippedSkins: sanitizeEquippedSkins(rawUser.equippedSkins, ownedSkins),
      skinTickets: Number.isFinite(rawUser.skinTickets) ? Math.max(0, Math.floor(rawUser.skinTickets)) : 1,
      skinGachaPity: Number.isFinite(rawUser.skinGachaPity) ? Math.max(0, Math.floor(rawUser.skinGachaPity)) : 0,
      skinGachaLegendaryPity: Number.isFinite(rawUser.skinGachaLegendaryPity) ? Math.max(0, Math.floor(rawUser.skinGachaLegendaryPity)) : 0,
      unlockedAchievements: sanitizedStats.unlockedAchievements,
      fastestRaidMs: Number.isFinite(rawUser.fastestRaidMs) && Number(rawUser.fastestRaidMs) > 0 ? Math.floor(Number(rawUser.fastestRaidMs)) : null,
      highestCombo: sanitizedStats.highestCombo,
      wins,
      losses,
      unlockedCharacters,
      characterLevels,
      unlockedAccessories,
      accessoryLevels,
      equippedP1Accessories,
      equippedP2Accessories,
      stats: sanitizedStats,
      missions: syncMissionPeriods(rawUser.missions),
      redeemedCodes: Array.isArray(rawUser.redeemedCodes)
        ? Array.from(new Set(rawUser.redeemedCodes.filter((c): c is string => typeof c === 'string')))
        : [],
      dailyWheel: sanitizeDailyWheel(rawUser.dailyWheel),
      charStats: cleanCharStats,
      recentMatches: cleanRecentMatches,
      periodStats: {
        weekKey: typeof rawUser.periodStats?.weekKey === 'string' ? rawUser.periodStats.weekKey : getCurrentWeekKey(now),
        week: sanitizePeriodBucket(rawUser.periodStats?.week),
        seasonKey: typeof rawUser.periodStats?.seasonKey === 'string' ? rawUser.periodStats.seasonKey : getCurrentSeasonKey(now),
        season: sanitizePeriodBucket(rawUser.periodStats?.season),
      },
    };
    ensureUserPeriodKeys(user, now);
    cleanUsers.push(user);
    usersById.set(user.id, user);
    usersByLower.set(user.usernameLower, user);
    validUserIds.add(user.id);
  }

  const cleanSessions: DbSession[] = [];
  for (const rawSess of dbState.sessions) {
    if (
      !rawSess ||
      typeof rawSess.tokenHash !== 'string' ||
      typeof rawSess.userId !== 'string' ||
      !validUserIds.has(rawSess.userId)
    ) {
      continue;
    }
    if (!Number.isFinite(rawSess.expiresAt) || rawSess.expiresAt <= now) {
      continue;
    }
    const sess: DbSession = {
      tokenHash: rawSess.tokenHash,
      userId: rawSess.userId,
      createdAt: Number.isFinite(rawSess.createdAt) ? rawSess.createdAt : now,
      expiresAt: rawSess.expiresAt,
    };
    cleanSessions.push(sess);
    sessionsByHash.set(sess.tokenHash, sess);
  }

  const cleanGiftCodes: DbGiftCode[] = [];
  for (const rawGift of dbState.giftCodes || []) {
    if (!rawGift || typeof rawGift.code !== 'string') continue;
    const code = rawGift.code.trim().toUpperCase();
    if (!code || giftCodesByCode.has(code)) continue;
    const coins = Number.isFinite(rawGift.coins)
      ? Math.max(0, Math.min(1000000, Math.floor(rawGift.coins)))
      : 0;
    const unlockCharacters = Array.isArray(rawGift.unlockCharacters)
      ? Array.from(
          new Set(rawGift.unlockCharacters.filter((x): x is string => typeof x === 'string'))
        )
      : [];
    const unlockAccessories = Array.isArray(rawGift.unlockAccessories)
      ? Array.from(
          new Set(rawGift.unlockAccessories.filter((x): x is string => typeof x === 'string'))
        )
      : [];
    const maxUses = Number.isFinite(rawGift.maxUses)
      ? Math.max(0, Math.min(100000, Math.floor(rawGift.maxUses)))
      : 0;
    const usedCount = Number.isFinite(rawGift.usedCount)
      ? Math.max(0, Math.floor(rawGift.usedCount))
      : 0;

    const entry: DbGiftCode = {
      code,
      coins,
      unlockCharacters,
      unlockAccessories,
      maxUses,
      usedCount,
      createdAt: Number.isFinite(rawGift.createdAt) ? rawGift.createdAt : now,
    };
    cleanGiftCodes.push(entry);
    giftCodesByCode.set(code, entry);
  }

  const cleanEvents: DbEventsState = {
    x2CoinBoost: Boolean(dbState.events?.x2CoinBoost),
    updatedAt: Number.isFinite(dbState.events?.updatedAt) ? Number(dbState.events?.updatedAt) : 0,
  };

  const cleanDirectMessages: Record<string, DbDirectMessage[]> = {};
  const rawDmObj = dbState.directMessages;
  if (rawDmObj && typeof rawDmObj === 'object') {
    for (const [, rawList] of Object.entries(rawDmObj)) {
      if (!Array.isArray(rawList)) continue;
      for (const rawMsg of rawList) {
        if (
          !rawMsg ||
          typeof rawMsg.id !== 'string' ||
          typeof rawMsg.fromId !== 'string' ||
          typeof rawMsg.toId !== 'string' ||
          typeof rawMsg.text !== 'string'
        ) {
          continue;
        }
        if (!validUserIds.has(rawMsg.fromId) || !validUserIds.has(rawMsg.toId) || rawMsg.fromId === rawMsg.toId) {
          continue;
        }
        const key = getConversationKey(rawMsg.fromId, rawMsg.toId);
        if (!cleanDirectMessages[key]) {
          cleanDirectMessages[key] = [];
        }
        cleanDirectMessages[key].push({
          id: rawMsg.id,
          fromId: rawMsg.fromId,
          toId: rawMsg.toId,
          text: rawMsg.text.slice(0, 300),
          createdAt: Number.isFinite(rawMsg.createdAt) ? rawMsg.createdAt : now,
          readByRecipient: Boolean(rawMsg.readByRecipient),
        });
      }
    }
    for (const [key, list] of Object.entries(cleanDirectMessages)) {
      list.sort((a, b) => a.createdAt - b.createdAt);
      const trimmed = list.slice(-MAX_MESSAGES_PER_CONVERSATION);
      cleanDirectMessages[key] = trimmed;
      directMessagesByPair.set(key, trimmed);
    }
  }

  const rawWn = dbState.whatsNew;
  const sanitizeWnGiftCodes = (rawList: unknown): WhatsNewGiftCodeEntry[] => {
    if (!Array.isArray(rawList)) {
      return DEFAULT_WHATS_NEW_GIFTCODES.map((g) => ({ ...g }));
    }
    const out: WhatsNewGiftCodeEntry[] = [];
    const seen = new Set<string>();
    for (const item of rawList) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const code =
        typeof obj.code === 'string'
          ? obj.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32)
          : '';
      if (!code || seen.has(code)) continue;
      seen.add(code);
      const reward =
        typeof obj.reward === 'string' && obj.reward.trim()
          ? obj.reward.trim().slice(0, 60)
          : 'Quà tặng';
      out.push({ code, reward });
      if (out.length >= 12) break;
    }
    return out;
  };
  const cleanWhatsNew: WhatsNewPayload =
    rawWn && typeof rawWn === 'object' && Array.isArray(rawWn.sections) && rawWn.sections.length > 0
      ? {
          version: typeof rawWn.version === 'string' && rawWn.version.trim() ? rawWn.version.trim().slice(0, 60) : DEFAULT_WHATS_NEW.version,
          subtitle: typeof rawWn.subtitle === 'string' && rawWn.subtitle.trim() ? rawWn.subtitle.trim().slice(0, 120) : DEFAULT_WHATS_NEW.subtitle,
          updatedAt: Number.isFinite(rawWn.updatedAt) ? Number(rawWn.updatedAt) : 0,
          sections: rawWn.sections.slice(0, 6).map((s) => ({
            badge: typeof s.badge === 'string' ? s.badge.slice(0, 20) : 'MỚI',
            badgeColor: s.badgeColor === 'amber' || s.badgeColor === 'sky' || s.badgeColor === 'emerald' || s.badgeColor === 'rose' ? s.badgeColor : 'amber',
            title: typeof s.title === 'string' ? s.title.slice(0, 80) : 'Cập nhật mới',
            items: Array.isArray(s.items) ? s.items.filter((x): x is string => typeof x === 'string').slice(0, 8).map((x) => x.slice(0, 220)) : [],
          })),
          giftTitle:
            typeof rawWn.giftTitle === 'string' && rawWn.giftTitle.trim()
              ? rawWn.giftTitle.trim().slice(0, 80)
              : DEFAULT_WHATS_NEW.giftTitle,
          giftSubtitle:
            typeof rawWn.giftSubtitle === 'string' && rawWn.giftSubtitle.trim()
              ? rawWn.giftSubtitle.trim().slice(0, 140)
              : DEFAULT_WHATS_NEW.giftSubtitle,
          giftCodes: sanitizeWnGiftCodes(rawWn.giftCodes),
        }
      : DEFAULT_WHATS_NEW;

  dbState = {
    version: 1,
    users: cleanUsers,
    sessions: cleanSessions,
    giftCodes: cleanGiftCodes,
    events: cleanEvents,
    directMessages: cleanDirectMessages,
    whatsNew: cleanWhatsNew,
  };
}

export function flushDbSync(): void {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  if (!dirty) return;

  const dataDir = getDataDir();
  const dbPath = getDbPath();
  const tmpPath = `${dbPath}.tmp`;

  try {
    fs.mkdirSync(dataDir, { recursive: true });
    const serialized = JSON.stringify(dbState, null, 2);
    fs.writeFileSync(tmpPath, serialized, 'utf8');
    fs.renameSync(tmpPath, dbPath);
    dirty = false;
  } catch (err) {
    console.error('Failed to write db.json:', err);
  }
}

export function scheduleSave(): void {
  dirty = true;
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    flushDbSync();
  }, SAVE_DEBOUNCE_MS);
}

export function loadDb(): void {
  const dataDir = getDataDir();
  const dbPath = getDbPath();
  fs.mkdirSync(dataDir, { recursive: true });

  if (fs.existsSync(dbPath)) {
    try {
      const raw = fs.readFileSync(dbPath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<DbFile>;
      dbState = {
        version: 1,
        users: Array.isArray(parsed.users) ? parsed.users : [],
        sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
        giftCodes: Array.isArray(parsed.giftCodes) ? parsed.giftCodes : [],
        events:
          parsed.events && typeof parsed.events === 'object'
            ? parsed.events
            : { x2CoinBoost: false, updatedAt: 0 },
        directMessages:
          parsed.directMessages && typeof parsed.directMessages === 'object'
            ? parsed.directMessages
            : {},
        whatsNew:
          parsed.whatsNew && typeof parsed.whatsNew === 'object'
            ? parsed.whatsNew
            : DEFAULT_WHATS_NEW,
      };
    } catch (err) {
      console.error('Could not parse db.json, initializing fresh store:', err);
      dbState = {
        version: 1,
        users: [],
        sessions: [],
        giftCodes: [],
        events: { x2CoinBoost: false, updatedAt: 0 },
        directMessages: {},
        whatsNew: DEFAULT_WHATS_NEW,
      };
    }
  } else {
    dbState = {
      version: 1,
      users: [],
      sessions: [],
      giftCodes: [],
      events: { x2CoinBoost: false, updatedAt: 0 },
      directMessages: {},
      whatsNew: DEFAULT_WHATS_NEW,
    };
    dirty = true;
  }

  rebuildIndexes();
  if (dirty) {
    flushDbSync();
  }

  if (!shutdownHooked) {
    shutdownHooked = true;
    const handleExit = (signal: string) => {
      flushDbSync();
      process.exit(signal === 'SIGINT' ? 130 : 0);
    };
    process.once('SIGINT', () => handleExit('SIGINT'));
    process.once('SIGTERM', () => handleExit('SIGTERM'));
  }
}

export function hashPassword(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(`${salt}:${derivedKey.toString('hex')}`);
    });
  });
}

export function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  return new Promise((resolve) => {
    const parts = storedHash.split(':');
    if (parts.length !== 2) {
      resolve(false);
      return;
    }
    const [salt, expectedHex] = parts;
    if (!salt || !expectedHex) {
      resolve(false);
      return;
    }
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err || derivedKey.length !== expectedBuf.length) {
        resolve(false);
        return;
      }
      try {
        resolve(crypto.timingSafeEqual(derivedKey, expectedBuf));
      } catch {
        resolve(false);
      }
    });
  });
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function getAccountCount(): number {
  return usersById.size;
}

export function getUserById(userId: string): DbUser | null {
  return usersById.get(userId) || null;
}

export function getUserByUsername(username: string): DbUser | null {
  return usersByLower.get(username.toLowerCase()) || null;
}

export async function createUser(username: string, password: string): Promise<DbUser> {
  const passwordHash = await hashPassword(password);
  const now = Date.now();
  const user: DbUser = {
    id: crypto.randomUUID(),
    username,
    usernameLower: username.toLowerCase(),
    passwordHash,
    createdAt: now,
    friends: [],
    incomingRequests: [],
    outgoingRequests: [],
    coins: 120,
    rankPoints: RANK_BALANCE.INITIAL_POINTS,
    profileHidden: false,
    equippedTitle: 'title_rookie',
    unlockedTitles: ['title_rookie'],
    ownedSkins: [],
    equippedSkins: {},
    skinTickets: 1,
    skinGachaPity: 0,
    skinGachaLegendaryPity: 0,
    unlockedAchievements: [],
    fastestRaidMs: null,
    highestCombo: 0,
    wins: 0,
    losses: 0,
    unlockedCharacters: [...STARTER_CHARACTER_IDS],
    characterLevels: {},
    unlockedAccessories: [],
    accessoryLevels: {},
    equippedP1Accessories: [],
    equippedP2Accessories: [],
    stats: {
      matchesPlayed: 0,
      matchesWon: 0,
      totalKills: 0,
      highestCombo: 0,
      totalDamageDealt: 0,
      totalCrits: 0,
      totalCoinsEarned: 0,
      unlockedAchievements: [],
      expertWinsByChar: {},
      expertWins: 0,
      bossExpertWins: 0,
      characterUpgradeProgress: {},
    },
    missions: createInitialMissionState(),
    redeemedCodes: [],
    dailyWheel: { lastSpinDate: '', totalSpins: 0, history: [] },
    charStats: {},
    recentMatches: [],
    periodStats: {
      weekKey: getCurrentWeekKey(now),
      week: emptyPeriodBucket(),
      seasonKey: getCurrentSeasonKey(now),
      season: emptyPeriodBucket(),
    },
  };
  dbState.users.push(user);
  usersById.set(user.id, user);
  usersByLower.set(user.usernameLower, user);
  scheduleSave();
  return user;
}

export function createSession(userId: string): { rawToken: string; session: DbSession } {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(rawToken);
  const now = Date.now();
  const session: DbSession = {
    tokenHash,
    userId,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
  };

  // Prune expired sessions and cap active sessions per user
  dbState.sessions = dbState.sessions.filter((s) => s.expiresAt > now);
  const userSessions = dbState.sessions.filter((s) => s.userId === userId);
  if (userSessions.length >= MAX_SESSIONS_PER_USER) {
    userSessions.sort((a, b) => a.createdAt - b.createdAt);
    const toRemove = new Set(
      userSessions
        .slice(0, userSessions.length - MAX_SESSIONS_PER_USER + 1)
        .map((s) => s.tokenHash)
    );
    dbState.sessions = dbState.sessions.filter((s) => !toRemove.has(s.tokenHash));
    for (const h of toRemove) {
      sessionsByHash.delete(h);
    }
  }

  dbState.sessions.push(session);
  sessionsByHash.set(tokenHash, session);
  scheduleSave();
  return { rawToken, session };
}

export function findSessionByToken(
  rawToken: string
): { session: DbSession; user: DbUser } | null {
  if (!rawToken || typeof rawToken !== 'string') return null;
  const tokenHash = hashSessionToken(rawToken);
  const session = sessionsByHash.get(tokenHash);
  if (!session) return null;

  const now = Date.now();
  if (session.expiresAt <= now) {
    sessionsByHash.delete(tokenHash);
    dbState.sessions = dbState.sessions.filter((s) => s.tokenHash !== tokenHash);
    scheduleSave();
    return null;
  }

  const user = usersById.get(session.userId);
  if (!user) {
    sessionsByHash.delete(tokenHash);
    dbState.sessions = dbState.sessions.filter((s) => s.tokenHash !== tokenHash);
    scheduleSave();
    return null;
  }

  return { session, user };
}

export function deleteSessionByToken(rawToken: string): boolean {
  if (!rawToken || typeof rawToken !== 'string') return false;
  const tokenHash = hashSessionToken(rawToken);
  if (!sessionsByHash.has(tokenHash)) return false;
  sessionsByHash.delete(tokenHash);
  dbState.sessions = dbState.sessions.filter((s) => s.tokenHash !== tokenHash);
  scheduleSave();
  return true;
}

export function getAllUsers(): DbUser[] {
  return [...dbState.users].sort((a, b) => b.createdAt - a.createdAt);
}

export function getEventsState(): DbEventsState {
  if (!dbState.events) {
    dbState.events = { x2CoinBoost: false, updatedAt: 0 };
  }
  return { ...dbState.events };
}

export function setX2CoinBoost(enabled: boolean): DbEventsState {
  dbState.events = {
    x2CoinBoost: Boolean(enabled),
    updatedAt: Date.now(),
  };
  scheduleSave();
  return { ...dbState.events };
}

export function getAllGiftCodes(): DbGiftCode[] {
  const list = dbState.giftCodes || [];
  return [...list]
    .map((g) => ({
      ...g,
      unlockCharacters: [...g.unlockCharacters],
      unlockAccessories: [...g.unlockAccessories],
    }))
    .sort((a, b) => b.createdAt - a.createdAt);
}

export function getGiftCode(rawCode: string): DbGiftCode | null {
  if (!rawCode || typeof rawCode !== 'string') return null;
  const found = giftCodesByCode.get(rawCode.trim().toUpperCase());
  if (!found) return null;
  return {
    ...found,
    unlockCharacters: [...found.unlockCharacters],
    unlockAccessories: [...found.unlockAccessories],
  };
}

export function upsertGiftCode(input: {
  code: string;
  coins: number;
  unlockCharacters: string[];
  unlockAccessories: string[];
  maxUses: number;
}): DbGiftCode {
  const code = input.code.trim().toUpperCase();
  const existing = giftCodesByCode.get(code);
  const entry: DbGiftCode = {
    code,
    coins: Math.max(0, Math.min(1000000, Math.floor(input.coins))),
    unlockCharacters: Array.from(new Set(input.unlockCharacters)),
    unlockAccessories: Array.from(new Set(input.unlockAccessories)),
    maxUses: Math.max(0, Math.min(100000, Math.floor(input.maxUses))),
    usedCount: existing ? existing.usedCount : 0,
    createdAt: existing ? existing.createdAt : Date.now(),
  };
  if (!dbState.giftCodes) {
    dbState.giftCodes = [];
  }
  dbState.giftCodes = [entry, ...dbState.giftCodes.filter((g) => g.code !== code)];
  giftCodesByCode.set(code, entry);
  scheduleSave();
  return {
    ...entry,
    unlockCharacters: [...entry.unlockCharacters],
    unlockAccessories: [...entry.unlockAccessories],
  };
}

export function deleteGiftCode(rawCode: string): boolean {
  if (!rawCode || typeof rawCode !== 'string') return false;
  const code = rawCode.trim().toUpperCase();
  if (!giftCodesByCode.has(code)) return false;
  giftCodesByCode.delete(code);
  dbState.giftCodes = (dbState.giftCodes || []).filter((g) => g.code !== code);
  scheduleSave();
  return true;
}

export function incrementGiftCodeUsage(rawCode: string): DbGiftCode | null {
  if (!rawCode || typeof rawCode !== 'string') return null;
  const code = rawCode.trim().toUpperCase();
  const found = giftCodesByCode.get(code);
  if (!found) return null;
  found.usedCount += 1;
  scheduleSave();
  return {
    ...found,
    unlockCharacters: [...found.unlockCharacters],
    unlockAccessories: [...found.unlockAccessories],
  };
}

export function getDirectMessages(userA: string, userB: string): DbDirectMessage[] {
  const key = getConversationKey(userA, userB);
  const list = directMessagesByPair.get(key) || [];
  return list.map((m) => ({ ...m }));
}

export function appendDirectMessage(
  fromId: string,
  toId: string,
  text: string
): DbDirectMessage {
  const key = getConversationKey(fromId, toId);
  const msg: DbDirectMessage = {
    id: crypto.randomUUID(),
    fromId,
    toId,
    text,
    createdAt: Date.now(),
    readByRecipient: false,
  };
  let list = directMessagesByPair.get(key);
  if (!list) {
    list = [];
    directMessagesByPair.set(key, list);
  }
  list.push(msg);
  if (list.length > MAX_MESSAGES_PER_CONVERSATION) {
    list.splice(0, list.length - MAX_MESSAGES_PER_CONVERSATION);
  }
  if (!dbState.directMessages) {
    dbState.directMessages = {};
  }
  dbState.directMessages[key] = list;
  scheduleSave();
  return { ...msg };
}

export function markConversationRead(readerId: string, friendId: string): boolean {
  const key = getConversationKey(readerId, friendId);
  const list = directMessagesByPair.get(key);
  if (!list || list.length === 0) return false;
  let changed = false;
  for (const m of list) {
    if (m.toId === readerId && m.fromId === friendId && !m.readByRecipient) {
      m.readByRecipient = true;
      changed = true;
    }
  }
  if (changed) {
    scheduleSave();
  }
  return changed;
}

export function getDirectMessageSummary(userId: string): {
  unreadByFriend: Record<string, number>;
  lastMessages: Record<string, { text: string; fromId: string; createdAt: number }>;
} {
  const unreadByFriend: Record<string, number> = {};
  const lastMessages: Record<string, { text: string; fromId: string; createdAt: number }> = {};

  for (const [, list] of directMessagesByPair.entries()) {
    if (list.length === 0) continue;
    const sample = list[0];
    if (sample.fromId !== userId && sample.toId !== userId) continue;
    const friendId = sample.fromId === userId ? sample.toId : sample.fromId;
    const last = list[list.length - 1];
    lastMessages[friendId] = {
      text: last.text,
      fromId: last.fromId,
      createdAt: last.createdAt,
    };
    let unread = 0;
    for (const m of list) {
      if (m.toId === userId && !m.readByRecipient) {
        unread += 1;
      }
    }
    if (unread > 0) {
      unreadByFriend[friendId] = unread;
    }
  }

  return { unreadByFriend, lastMessages };
}

export function getWhatsNewState(): WhatsNewPayload {
  return dbState.whatsNew || DEFAULT_WHATS_NEW;
}

export function setWhatsNewState(next: WhatsNewPayload): WhatsNewPayload {
  const cleanGiftCodes: WhatsNewGiftCodeEntry[] = [];
  if (Array.isArray(next.giftCodes)) {
    const seen = new Set<string>();
    for (const item of next.giftCodes) {
      if (!item || typeof item !== 'object') continue;
      const code =
        typeof item.code === 'string'
          ? item.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32)
          : '';
      if (!code || seen.has(code)) continue;
      seen.add(code);
      const reward =
        typeof item.reward === 'string' && item.reward.trim()
          ? item.reward.trim().slice(0, 60)
          : 'Quà tặng';
      cleanGiftCodes.push({ code, reward });
      if (cleanGiftCodes.length >= 12) break;
    }
  } else {
    cleanGiftCodes.push(...DEFAULT_WHATS_NEW_GIFTCODES.map((g) => ({ ...g })));
  }

  dbState.whatsNew = {
    version: next.version.trim().slice(0, 60) || DEFAULT_WHATS_NEW.version,
    subtitle: next.subtitle.trim().slice(0, 120) || DEFAULT_WHATS_NEW.subtitle,
    updatedAt: Date.now(),
    sections: next.sections.slice(0, 6).map((s) => ({
      badge: s.badge.trim().slice(0, 20) || 'MỚI',
      badgeColor: s.badgeColor,
      title: s.title.trim().slice(0, 80) || 'Cập nhật mới',
      items: s.items.map((i) => i.trim().slice(0, 220)).filter(Boolean).slice(0, 8),
    })),
    giftTitle:
      typeof next.giftTitle === 'string' && next.giftTitle.trim()
        ? next.giftTitle.trim().slice(0, 80)
        : 'Giftcode Quà Tặng',
    giftSubtitle:
      typeof next.giftSubtitle === 'string' && next.giftSubtitle.trim()
        ? next.giftSubtitle.trim().slice(0, 140)
        : 'Nhập tại mục Credits để nhận phần thưởng mỗi mã!',
    giftCodes: cleanGiftCodes,
  };
  scheduleSave();
  return dbState.whatsNew;
}

export function issueMatchVerificationToken(userId?: string, roomCode?: string): string {
  const token = crypto.randomBytes(16).toString('hex');
  const now = Date.now();
  if (issuedMatchTokens.size > 2000) {
    for (const [k, v] of issuedMatchTokens.entries()) {
      if (now - v.issuedAt > 45 * 60 * 1000) issuedMatchTokens.delete(k);
    }
  }
  issuedMatchTokens.set(token, { issuedAt: now, userId, roomCode });
  return token;
}

export function consumeMatchVerificationToken(token: string, userId?: string): boolean {
  if (!token || typeof token !== 'string') return false;
  const entry = issuedMatchTokens.get(token);
  if (!entry) return false;
  if (entry.userId && userId && entry.userId !== userId) return false;
  if (Date.now() - entry.issuedAt > 60 * 60 * 1000) {
    issuedMatchTokens.delete(token);
    return false;
  }
  issuedMatchTokens.delete(token);
  return true;
}

export function getFavoriteCharFromStats(charStats: Record<string, CharacterMatchSummary>): {
  charId: string;
  matches: number;
  wins: number;
  winrate: number;
} | null {
  let best: { charId: string; matches: number; wins: number; winrate: number } | null = null;
  for (const [charId, st] of Object.entries(charStats)) {
    if (!st || st.matches <= 0) continue;
    if (!best || st.matches > best.matches || (st.matches === best.matches && st.wins > best.wins)) {
      best = {
        charId,
        matches: st.matches,
        wins: st.wins,
        winrate: Math.round((st.wins / Math.max(1, st.matches)) * 100),
      };
    }
  }
  return best;
}

export function toPublicPlayerProfile(user: DbUser, isSelf = false): PublicPlayerProfile {
  const total = user.wins + user.losses;
  const winrate = total > 0 ? Math.round((user.wins / total) * 100) : 0;
  if (user.profileHidden && !isSelf) {
    return {
      userId: user.id,
      username: user.username,
      profileHidden: true,
      rankPoints: user.rankPoints,
      equippedTitle: user.equippedTitle,
      wins: 0,
      losses: 0,
      winrate: 0,
      highestCombo: 0,
      fastestRaidMs: null,
      favoriteChar: null,
      unlockedAchievements: [],
      unlockedTitles: [],
      recentMatches: [],
    };
  }
  return {
    userId: user.id,
    username: user.username,
    profileHidden: user.profileHidden,
    rankPoints: user.rankPoints,
    equippedTitle: user.equippedTitle,
    wins: user.wins,
    losses: user.losses,
    winrate,
    highestCombo: user.highestCombo,
    fastestRaidMs: user.fastestRaidMs,
    favoriteChar: getFavoriteCharFromStats(user.charStats),
    unlockedAchievements: [...user.unlockedAchievements],
    unlockedTitles: [...user.unlockedTitles],
    recentMatches: [...user.recentMatches],
  };
}

export function getLeaderboardEntries(
  category: LeaderboardCategory,
  period: LeaderboardPeriod
): LeaderboardEntry[] {
  const now = Date.now();
  const rows: LeaderboardEntry[] = [];

  for (const user of usersById.values()) {
    ensureUserPeriodKeys(user, now);
    const bucket = period === 'week' ? user.periodStats.week : period === 'season' ? user.periodStats.season : null;
    const wins = bucket ? bucket.wins : user.wins;
    const rankPoints = bucket ? bucket.rankPoints : user.rankPoints;
    const combo = bucket ? bucket.highestCombo : user.highestCombo;
    const raidMs = bucket ? bucket.fastestRaidMs : user.fastestRaidMs;
    const achCount = bucket ? bucket.achievements : user.unlockedAchievements.length;

    let score = 0;
    let scoreLabel = '';
    if (category === 'rank') {
      score = rankPoints;
      scoreLabel = `${rankPoints} RP`;
    } else if (category === 'wins') {
      score = wins;
      scoreLabel = `${wins} thắng`;
    } else if (category === 'raid_speed') {
      if (!raidMs || raidMs <= 0) continue;
      score = -raidMs; // smaller time = better rank
      const sec = Math.floor(raidMs / 1000);
      scoreLabel = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
    } else if (category === 'combo') {
      score = combo;
      scoreLabel = `${combo} Hits`;
    } else {
      score = achCount;
      scoreLabel = `${achCount}/${ACHIEVEMENTS.length}`;
    }

    if (category !== 'raid_speed' && score <= 0 && user.wins + user.losses === 0) continue;

    const fav = getFavoriteCharFromStats(user.charStats);
    rows.push({
      rank: 0,
      userId: user.id,
      username: user.username,
      rankPoints: user.rankPoints,
      equippedTitle: user.equippedTitle,
      score,
      scoreLabel,
      wins: user.wins,
      matchesPlayed: user.wins + user.losses,
      favoriteCharId: user.profileHidden ? undefined : fav?.charId,
      profileHidden: user.profileHidden,
    });
  }

  rows.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.rankPoints - a.rankPoints;
  });

  return rows.slice(0, 50).map((entry, idx) => ({
    ...entry,
    rank: idx + 1,
  }));
}


