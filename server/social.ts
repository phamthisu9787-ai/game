import crypto from 'crypto';
import type { Server, Socket } from 'socket.io';
import {
  evaluateAllCharsMaxLevelAchievement,
  evaluateCollectionAchievements,
  evaluateOnlineAchievements,
} from '../src/game/achievementEvaluator';
import { mergeBossDaily, sanitizeBossDaily } from '../src/game/bossDaily';
import {
  canClimbTowerToday,
  consumeTowerAttempt,
  mergeTowerDaily,
  sanitizeTowerDaily,
  TOWER_DAILY_LIMIT,
} from '../src/game/towerDaily';
import { formatClearTimeMs } from '../src/game/weeklyChallenge';
import { CHARACTERS } from '../src/game/characters';
import { trimClipToNearKo } from '../src/game/comboHighlight';
import {
  COSMETICS_CATALOG,
  isExclusiveCosmetic,
  sanitizeEquippedCosmetic,
  sanitizeOwnedCosmetics,
} from '../src/game/cosmetics';
import { applyMatchToMissions, syncMissionPeriods } from '../src/game/missions';
import {
  RANK_BALANCE,
  TITLES_CATALOG,
  getBossLossRankPoints,
  getBossWinRankPoints,
  getBotLossRankPoints,
  getBotWinRankPoints,
} from '../src/game/ranks';
import {
  ACCESSORIES,
  ACHIEVEMENTS,
  DEFAULT_ACCESSORY_SLOTS,
  MAX_ACCESSORY_LEVEL,
  MAX_CHARACTER_LEVEL,
  sanitizeAccessorySlots,
} from '../src/game/shopData';
import {
  clampSkinBuffValue,
  computeBestEquippedSkins,
  getDuplicateRefundCoins,
  getGachaCoinCost,
  getResolvedSkinBuffs,
  rollSkinGachaServer,
  sanitizeEquippedSkins,
  sanitizeShowcaseSkins,
  CHARACTER_SKINS,
  SKIN_BY_ID,
} from '../src/game/skins';
import { STARTER_CHARACTER_IDS } from '../src/game/storage';
import { TOWER_ENTRY_FEE_COINS } from '../src/game/tower';
import type {
  ActiveBoostsState,
  CharacterSkinDef,
  ComboHighlightClip,
  BossDailyState,
  TowerDailyState,
  DailyShopItemId,
  DailyShopState,
  DailyWheelState,
  GachaBragPayload,
  LeaderboardCategory,
  LeaderboardEntry,
  LeaderboardPeriod,
  MissionState,
  PlayerStats,
  ProfileVisibility,
  PublicPlayerProfile,
  SeasonConfig,
  SeasonPublicState,
  WhatsNewPayload,
} from '../src/game/types';
import type { RankThresholdsConfig } from '../src/game/ranks';
import {
  authLockoutGuard,
  formatLockoutDuration,
  LOGIN_SECURITY_POLICY,
} from './security';
import {
  executeSeasonReset,
  getSeasonState,
  shouldAutoResetSeason,
  syncSeasonRewardThresholds,
  updateSeasonConfig,
} from './season';
import {
  appendDirectMessage,
  buyDailyShopItem,
  consumeMatchVerificationToken,
  createSession,
  createUser,
  DbDirectMessage,
  DbEventsState,
  DbGiftCode,
  DbStorageInfo,
  DbUser,
  deleteGiftCode,
  deleteSessionByToken,
  ensureUserPeriodKeys,
  exportDbSnapshotJson,
  findSessionByToken,
  getAccountCount,
  getAdminCustomWhatsNewDraft,
  getAdminUserId,
  getAllGiftCodes,
  getAllUsers,
  getDailyShopState,
  restockDailyShop,
  getDbStorageInfo,
  getDirectMessages,
  getDirectMessageSummary,
  getEventsState,
  getGiftCode,
  getLeaderboardEntries,
  getMatchComboClip,
  getRankThresholdsState,
  getUserById,
  getUserByUsername,
  getWhatsNewState,
  incrementGiftCodeUsage,
  issueMatchVerificationToken,
  markConversationRead,
  restoreDbSnapshotFromJson,
  sanitizeDailyWheel,
  sanitizeUserStats,
  saveMatchComboClip,
  scheduleSave,
  setAdminUserId,
  setCustomWhatsNewEnabled,
  setRankThresholdsState,
  setWhatsNewState,
  setX2CoinBoost,
  toPublicPlayerProfile,
  upsertGiftCode,
  userHasRecentMatch,
  verifyPassword,
  getBountyEntries,
  placeBountyOnUser,
  chargeTowerEntryFee,
  grantTowerClearedReward,
  getWeeklyChallengeState,
  submitWeeklyChallengeRun,
} from './db';

export type FriendPresenceStatus = 'offline' | 'online' | 'in_lobby' | 'playing';

export interface RoomInfo {
  code: string;
  roomName: string;
  status: 'waiting' | 'countdown' | 'playing' | 'ended';
  memberCount: number;
  maxPlayers: number;
}

export interface AdminRoomSummary {
  code: string;
  roomName: string;
  hostName: string;
  variant: string;
  mapId: string;
  visibility: string;
  status: 'waiting' | 'countdown' | 'playing' | 'ended';
  memberCount: number;
  maxPlayers: number;
  createdAt: number;
}

export interface AdminAuditEntry {
  id: string;
  ts: number;
  action: string;
  target: string;
  detail: string;
}

export interface SetupSocialDeps {
  getRoomInfo: (socketId: string) => RoomInfo | null;
  getAllRooms?: () => AdminRoomSummary[];
  closeRoom?: (code: string, reason: string) => boolean;
}

interface SocialStatePayload {
  friends: { id: string; username: string; status: FriendPresenceStatus; pingMs?: number | null }[];
  incoming: { id: string; username: string }[];
  outgoing: { id: string; username: string }[];
}

export interface AdminUserSummary {
  id: string;
  username: string;
  createdAt: number;
  friendsCount: number;
  status: FriendPresenceStatus;
  coins: number;
  rankPoints: number;
  skinTickets: number;
  wins: number;
  losses: number;
  highestCombo: number;
  matchesPlayed: number;
  totalKills: number;
  totalDamageDealt: number;
  totalCrits: number;
  totalCoinsEarned: number;
  expertWins: number;
  bossExpertWins: number;
  achievementsCount: number;
  fastestRaidMs: number | null;
  unlockedCharacters: string[];
  characterLevels: Record<string, number>;
  unlockedAccessoriesCount: number;
  ownedSkinsCount: number;
  ownedCosmeticsCount?: number;
  unlockedTitlesCount?: number;
  isBanned?: boolean;
  banReason?: string;
}

export interface PublicUserDirectoryEntry {
  id: string;
  username: string;
  status: FriendPresenceStatus;
  pingMs?: number | null;
}

export interface CloudProfileSyncData {
  coins: number;
  rankPoints: number;
  profileHidden: boolean;
  profileVisibility?: ProfileVisibility;
  activeBoosts?: ActiveBoostsState;
  equippedTitle: string;
  unlockedTitles: string[];
  ownedSkins: string[];
  equippedSkins: Record<string, string>;
  skinTickets: number;
  skinGachaPity: number;
  skinGachaLegendaryPity: number;
  skinGachaMythicalPity?: number;
  unlockedAchievements: string[];
  fastestRaidMs: number | null;
  highestCombo: number;
  wins: number;
  losses: number;
  unlockedCharacters: string[];
  characterLevels: Record<string, number>;
  unlockedAccessories: string[];
  accessoryLevels: Record<string, number>;
  accessorySlots?: number;
  equippedP1Accessories: string[];
  equippedP2Accessories: string[];
  ownedCosmetics?: string[];
  equippedProfileFrame?: string | null;
  equippedNameplate?: string | null;
  equippedVictoryEffect?: string | null;
  equippedModelSwap?: string | null;
  favoriteCharacters: string[];
  showcaseSkins?: string[];
  stats: PlayerStats;
  missions: MissionState;
  redeemedCodes: string[];
  dailyWheel: DailyWheelState;
  bossDaily: BossDailyState;
  towerDaily: TowerDailyState;
  charStats: Record<string, { matches: number; wins: number }>;
  recentMatches: DbUser['recentMatches'];
}

interface AckResult {
  ok: boolean;
  error?: string;
  message?: string;
  token?: string;
  matchToken?: string;
  user?: { id: string; username: string };
  online?: number;
  accounts?: number;
  events?: DbEventsState;
  whatsNew?: WhatsNewPayload;
  adminWhatsNewDraft?: WhatsNewPayload;
  giftCode?: DbGiftCode;
  giftCodes?: DbGiftCode[];
  users?: AdminUserSummary[];
  directory?: PublicUserDirectoryEntry[];
  friendId?: string;
  messages?: DbDirectMessage[];
  dmMessage?: DbDirectMessage;
  cloudProfile?: CloudProfileSyncData;
  publicProfile?: PublicPlayerProfile;
  entries?: LeaderboardEntry[];
  bounties?: Array<{ userId: string; username: string; bountyCoins: number; onlineWinStreak: number; rankPoints: number }>;
  coins?: number;
  targetBounty?: number;
  reward?: { coins: number; skinTickets: number; rankPoints: number };
  gachaResults?: { skin: CharacterSkinDef; isNew: boolean; duplicateCoins: number }[];
  coinCost?: number;
  totalRefundCoins?: number;
  skinTickets?: number;
  ownedSkins?: string[];
  equippedSkins?: Record<string, string>;
  changedCount?: number;
  rankDelta?: number;
  matchId?: string;
  comboClip?: ComboHighlightClip | null;
  storageInfo?: DbStorageInfo;
  rooms?: AdminRoomSummary[];
  auditLogs?: AdminAuditEntry[];
  season?: SeasonPublicState;
  dailyShop?: DailyShopState;
  rankThresholds?: RankThresholdsConfig;
  banned?: boolean;
  rewardedCount?: number;
  adminUnlocked?: boolean;
  adminUserId?: string | null;
  json?: string;
  filename?: string;
}

const USERNAME_REGEX = /^[A-Za-z0-9_]{3,16}$/;
const GIFTCODE_REGEX = /^[A-Za-z0-9_-]{3,32}$/;
// Server-side SHA-256 digest of the admin panel unlock code.
const ADMIN_UNLOCK_CODE_SHA256 = '53e647307f58430695f91d4c2813b693265a79a5395c7226f4f80c352cd77aa6';
const adminAuditLogs: AdminAuditEntry[] = [];

function pushAdminAudit(action: string, target: string, detail: string): void {
  adminAuditLogs.unshift({
    id: crypto.randomUUID().slice(0, 8),
    ts: Date.now(),
    action: action.slice(0, 40),
    target: target.slice(0, 60),
    detail: detail.slice(0, 140),
  });
  if (adminAuditLogs.length > 50) {
    adminAuditLogs.length = 50;
  }
}

function isValidAdminUnlockCode(input: string): boolean {
  if (!input) return false;
  const inputHash = crypto.createHash('sha256').update(input, 'utf8').digest();
  const expectedHash = Buffer.from(ADMIN_UNLOCK_CODE_SHA256, 'hex');
  if (inputHash.length !== expectedHash.length) return false;
  return crypto.timingSafeEqual(inputHash, expectedHash);
}
const RESERVED_CODES = new Set([
  'MINHANCOMCHA',
  'MINHDZ',
  'LINXJXCV1NMJLMNT',
  'TAMBIETTITANVAMRBIT',
  'UPDATE7VUIVE',
  'UDP6',
]);
const MAX_FRIENDS = 100;
const MAX_PENDING_REQUESTS = 50;
const INVITE_COOLDOWN_MS = 8000;
const PRESENCE_DEBOUNCE_MS = 800;

const connectedSockets = new Set<string>();
const adminSockets = new Set<string>();
const userSockets = new Map<string, Set<string>>();
const socketToUserId = new Map<string, string>();
const socketToRawToken = new Map<string, string>();
const socketPingMs = new Map<string, number>();

const rateBuckets = new Map<string, number[]>();
const inviteCooldowns = new Map<string, number>();

let presenceTimer: ReturnType<typeof setTimeout> | null = null;

export function updateSocketPing(socketId: string, pingMs: number | null): void {
  if (typeof pingMs === 'number' && Number.isFinite(pingMs) && pingMs > 0 && pingMs < 9999) {
    socketPingMs.set(socketId, Math.round(pingMs));
  } else {
    socketPingMs.delete(socketId);
  }
}

function checkSlidingLimit(key: string, maxCount: number, windowMs: number): boolean {
  const now = Date.now();
  const prev = rateBuckets.get(key) || [];
  const active = prev.filter((ts) => now - ts < windowMs);
  if (active.length >= maxCount) {
    rateBuckets.set(key, active);
    return false;
  }
  active.push(now);
  rateBuckets.set(key, active);
  return true;
}

function getClientIp(socket: Socket): string {
  const fwd = socket.handshake.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim().length > 0) {
    return fwd.split(',')[0].trim();
  }
  if (Array.isArray(fwd) && fwd.length > 0) {
    return fwd[0].trim();
  }
  return socket.handshake.address || socket.id;
}

export function getPresenceStats(): { online: number; accounts: number } {
  return {
    online: connectedSockets.size,
    accounts: getAccountCount(),
  };
}

export function getAuthenticatedUserBySocketId(socketId: string): DbUser | null {
  const uid = socketToUserId.get(socketId);
  if (!uid) return null;
  return getUserById(uid);
}

const VALID_CHAR_IDS = new Set(CHARACTERS.map((c) => c.id));
const VALID_ACC_IDS = new Set(ACCESSORIES.map((a) => a.id));
let activeSocialIo: Server | null = null;

export function emitCloudProfileToUser(userId: string): void {
  if (!activeSocialIo) return;
  const user = getUserById(userId);
  if (!user) return;
  const sockets = userSockets.get(userId);
  if (!sockets || sockets.size === 0) return;
  const cloudProfile = toCloudProfileSyncData(user);
  for (const sid of sockets) {
    activeSocialIo.to(sid).emit('profile:cloud_update', { cloudProfile });
  }
}

export function toCloudProfileSyncData(user: DbUser): CloudProfileSyncData {
  return {
    coins: user.coins,
    rankPoints: user.rankPoints,
    profileHidden: user.profileHidden,
    profileVisibility:
      user.profileVisibility === 'public' ||
      user.profileVisibility === 'friends' ||
      user.profileVisibility === 'private'
        ? user.profileVisibility
        : user.profileHidden
          ? 'private'
          : 'public',
    activeBoosts: {
      luckUntil: Number.isFinite(user.activeBoosts?.luckUntil) ? Number(user.activeBoosts?.luckUntil) : 0,
      coinUntil: Number.isFinite(user.activeBoosts?.coinUntil) ? Number(user.activeBoosts?.coinUntil) : 0,
      damageUntil: Number.isFinite(user.activeBoosts?.damageUntil) ? Number(user.activeBoosts?.damageUntil) : 0,
      regenUntil: Number.isFinite(user.activeBoosts?.regenUntil) ? Number(user.activeBoosts?.regenUntil) : 0,
    },
    equippedTitle: user.equippedTitle,
    unlockedTitles: [...user.unlockedTitles],
    ownedSkins: [...user.ownedSkins],
    equippedSkins: sanitizeEquippedSkins(user.equippedSkins, user.ownedSkins),
    skinTickets: user.skinTickets,
    skinGachaPity: user.skinGachaPity,
    skinGachaLegendaryPity: user.skinGachaLegendaryPity,
    skinGachaMythicalPity: user.skinGachaMythicalPity || 0,
    unlockedAchievements: [...user.unlockedAchievements],
    fastestRaidMs: user.fastestRaidMs,
    highestCombo: user.highestCombo,
    wins: user.wins,
    losses: user.losses,
    unlockedCharacters: [...user.unlockedCharacters],
    characterLevels: { ...user.characterLevels },
    unlockedAccessories: [...user.unlockedAccessories],
    accessoryLevels: { ...user.accessoryLevels },
    accessorySlots: sanitizeAccessorySlots(user.accessorySlots),
    equippedP1Accessories: [...user.equippedP1Accessories],
    equippedP2Accessories: [...user.equippedP2Accessories],
    ownedCosmetics: sanitizeOwnedCosmetics(user.ownedCosmetics),
    equippedProfileFrame: user.equippedProfileFrame ?? null,
    equippedNameplate: user.equippedNameplate ?? null,
    equippedVictoryEffect: user.equippedVictoryEffect ?? null,
    equippedModelSwap: user.equippedModelSwap ?? null,
    favoriteCharacters: [...(user.favoriteCharacters || [])].slice(-1),
    showcaseSkins: sanitizeShowcaseSkins(user.showcaseSkins, user.ownedSkins),
    stats: sanitizeUserStats(
      user.stats,
      user.wins,
      user.losses,
      user.highestCombo,
      user.unlockedAchievements
    ),
    missions: syncMissionPeriods(user.missions),
    redeemedCodes: [...user.redeemedCodes],
    dailyWheel: sanitizeDailyWheel(user.dailyWheel),
    bossDaily: sanitizeBossDaily(user.bossDaily),
    towerDaily: sanitizeTowerDaily(user.towerDaily),
    charStats: { ...user.charStats },
    recentMatches: [...user.recentMatches],
  };
}

export interface ServerValidatedMatchInput {
  mode: string;
  botDifficulty?: string;
  totalRounds?: number;
  charId: string;
  oppCharId: string;
  won: boolean;
  durationSec: number;
  maxCombo: number;
  isRaid?: boolean;
  raidClearTimeMs?: number;
  p1MinHpPct?: number;
  p1WasHit?: boolean;
  roundPerfectExpert?: boolean;
  roundWonAtLowHp3?: boolean;
  bossNoHpLost?: boolean;
  raidNoDeaths?: boolean;
  coinsAwarded?: number;
  ticketsAwarded?: number;
  matchId?: string;
  queueMode?: 'ranked' | 'unranked';
  opponentRankPoints?: number;
  damageDealt?: number;
  blocksLanded?: number;
}

function applyServerAchievementEval(
  user: DbUser,
  evalResult: ReturnType<typeof evaluateCollectionAchievements>
): { newlyUnlockedAch: string[]; newlyUnlockedTitles: string[]; changed: boolean } {
  const newlyUnlockedAch: string[] = [];
  const newlyUnlockedTitles: string[] = [];
  let changed = false;

  if (evalResult.newlyUnlocked.length > 0) {
    changed = true;
    for (const id of evalResult.newlyUnlocked) {
      if (!user.unlockedAchievements.includes(id)) {
        user.unlockedAchievements.push(id);
        user.periodStats.week.achievements += 1;
        user.periodStats.season.achievements += 1;
        newlyUnlockedAch.push(id);
      }
    }
    if (evalResult.coinsReward > 0) {
      user.coins = Math.min(9999999, user.coins + evalResult.coinsReward);
      user.stats.totalCoinsEarned = Math.min(
        99999999,
        (user.stats.totalCoinsEarned || 0) + evalResult.coinsReward
      );
    }
    if (evalResult.ticketsReward > 0) {
      user.skinTickets = Math.min(999, (user.skinTickets || 0) + evalResult.ticketsReward);
    }
    user.stats.unlockedAchievements = Array.from(
      new Set([...(user.stats.unlockedAchievements || []), ...user.unlockedAchievements])
    );
  }
  for (const tid of evalResult.titleRewards) {
    if (!user.unlockedTitles.includes(tid)) {
      user.unlockedTitles.push(tid);
      newlyUnlockedTitles.push(tid);
      changed = true;
    }
  }
  const ownedCos = new Set(sanitizeOwnedCosmetics(user.ownedCosmetics));
  for (const cid of evalResult.cosmeticRewards) {
    if (!ownedCos.has(cid)) {
      ownedCos.add(cid);
      changed = true;
    }
  }
  if (changed) {
    user.ownedCosmetics = Array.from(ownedCos);
  }
  return { newlyUnlockedAch, newlyUnlockedTitles, changed };
}

function applyCollectionAchievementsToUser(user: DbUser): boolean {
  const evalRes = evaluateCollectionAchievements(
    user.ownedSkins,
    user.ownedCosmetics,
    user.unlockedAchievements
  );
  const changed1 = applyServerAchievementEval(user, evalRes).changed;
  const maxLvEval = evaluateAllCharsMaxLevelAchievement(
    CHARACTERS.map((c) => c.id),
    user.characterLevels,
    MAX_CHARACTER_LEVEL,
    user.unlockedAchievements
  );
  const changed2 = applyServerAchievementEval(user, maxLvEval).changed;
  return changed1 || changed2;
}

export function recordServerValidatedMatchResult(
  user: DbUser,
  input: ServerValidatedMatchInput
): { rankDelta: number; unlockedTitles: string[]; unlockedAchievements: string[]; matchId: string } {
  const now = Date.now();
  ensureUserPeriodKeys(user, now);

  const safeCombo = Math.max(0, Math.min(250, Math.floor(input.maxCombo || 0)));
  const safeDuration = Math.max(1, Math.min(3600, Math.floor(input.durationSec || 0)));
  const validModes = new Set(['vs_bot', 'boss', 'online_host', 'online_guest', 'local_1v1']);
  const mode = validModes.has(input.mode) ? input.mode : 'vs_bot';

  // Stats for logged-in user
  const prevChar = user.charStats[input.charId] || { matches: 0, wins: 0 };
  user.charStats[input.charId] = {
    matches: prevChar.matches + 1,
    wins: prevChar.wins + (input.won ? 1 : 0),
  };

  if (mode !== 'local_1v1') {
    if (input.won) {
      user.wins += 1;
      user.periodStats.week.wins += 1;
      user.periodStats.season.wins += 1;
    } else {
      user.losses += 1;
    }
  }

  if (safeCombo > user.highestCombo) user.highestCombo = safeCombo;
  if (safeCombo > user.periodStats.week.highestCombo) user.periodStats.week.highestCombo = safeCombo;
  if (safeCombo > user.periodStats.season.highestCombo) user.periodStats.season.highestCombo = safeCombo;

  // Raid speed record
  if (input.isRaid && input.won && typeof input.raidClearTimeMs === 'number' && input.raidClearTimeMs >= 3000) {
    const clearMs = Math.floor(input.raidClearTimeMs);
    if (!user.fastestRaidMs || clearMs < user.fastestRaidMs) user.fastestRaidMs = clearMs;
    if (!user.periodStats.week.fastestRaidMs || clearMs < user.periodStats.week.fastestRaidMs) {
      user.periodStats.week.fastestRaidMs = clearMs;
    }
    if (!user.periodStats.season.fastestRaidMs || clearMs < user.periodStats.season.fastestRaidMs) {
      user.periodStats.season.fastestRaidMs = clearMs;
    }
  }

  // Rank Point Calculation (Ranked Online PvP, Co-op Raid Boss, Boss/Bot Normal+)
  let rankDelta = 0;
  if (input.isRaid) {
    rankDelta = input.won ? RANK_BALANCE.COOP_RAID_CLEAR_POINTS : -6;
  } else if (mode === 'online_host' || mode === 'online_guest') {
    if (input.queueMode === 'ranked') {
      // Dynamic fair RP scaling based on opponent RP difference (clamped)
      const oppRp =
        typeof input.opponentRankPoints === 'number' && Number.isFinite(input.opponentRankPoints)
          ? input.opponentRankPoints
          : user.rankPoints;
      const diffBonus = Math.max(-10, Math.min(12, Math.round((oppRp - user.rankPoints) / 150)));
      rankDelta = input.won
        ? Math.max(12, RANK_BALANCE.ONLINE_WIN_POINTS + diffBonus)
        : Math.min(-6, RANK_BALANCE.ONLINE_LOSS_POINTS + Math.round(diffBonus * 0.5));
    } else {
      // Unranked matches do NOT affect RP
      rankDelta = 0;
    }
  } else if (mode === 'boss') {
    rankDelta = input.won
      ? getBossWinRankPoints(input.botDifficulty, Boolean(input.bossNoHpLost))
      : getBossLossRankPoints(input.botDifficulty, input.totalRounds);
  } else if (mode === 'vs_bot' && input.botDifficulty && input.botDifficulty !== 'easy') {
    rankDelta = input.won
      ? getBotWinRankPoints(input.botDifficulty, input.totalRounds)
      : getBotLossRankPoints(input.botDifficulty, input.totalRounds);
  }
  if (rankDelta !== 0) {
    user.rankPoints = Math.max(0, user.rankPoints + rankDelta);
    if (rankDelta > 0) {
      user.periodStats.week.rankPoints = Math.max(0, user.periodStats.week.rankPoints + rankDelta);
      user.periodStats.season.rankPoints = Math.max(0, user.periodStats.season.rankPoints + rankDelta);
    }
  }

  // Server-side Achievement & Title validation
  const diff = input.botDifficulty;
  const isExpertBotOrBoss = (mode === 'vs_bot' || mode === 'boss') && diff === 'expert';
  const newlyUnlockedAch: string[] = [];
  const newlyUnlockedTitles: string[] = [];
  const grantAch = (id: string, cond: boolean) => {
    if (!cond || user.unlockedAchievements.includes(id)) return;
    const def = ACHIEVEMENTS.find((a) => a.id === id);
    if (!def) return;
    user.unlockedAchievements.push(id);
    if (def.ticketReward && def.ticketReward > 0) {
      user.skinTickets = Math.min(999, (user.skinTickets || 0) + def.ticketReward);
    }
    user.periodStats.week.achievements += 1;
    user.periodStats.season.achievements += 1;
    newlyUnlockedAch.push(id);
    if (def.titleRewardId && !user.unlockedTitles.includes(def.titleRewardId)) {
      user.unlockedTitles.push(def.titleRewardId);
      newlyUnlockedTitles.push(def.titleRewardId);
    }
  };

  grantAch('ach_exp_round_no_hit', isExpertBotOrBoss && Boolean(input.roundPerfectExpert));
  grantAch('ach_exp_match_no_hit', isExpertBotOrBoss && input.won && input.p1WasHit === false);
  grantAch('ach_exp_boss_no_hp', mode === 'boss' && diff === 'expert' && input.won && Boolean(input.bossNoHpLost));
  grantAch('ach_raid_team_no_death', Boolean(input.isRaid && input.won && input.raidNoDeaths));
  grantAch('ach_exp_lowhp_5', isExpertBotOrBoss && input.won && typeof input.p1MinHpPct === 'number' && input.p1MinHpPct <= 0.05);
  grantAch('ach_exp_round_lowhp_3', isExpertBotOrBoss && Boolean(input.roundWonAtLowHp3));
  grantAch(
    'ach_boss_lowhp_10',
    mode === 'boss' && (diff === 'hard' || diff === 'expert') && input.won && typeof input.p1MinHpPct === 'number' && input.p1MinHpPct <= 0.1
  );

  // Also grant rank milestone titles automatically
  if (user.wins >= 1 && !user.unlockedTitles.includes('title_rookie')) {
    user.unlockedTitles.push('title_rookie');
  }
  if (user.rankPoints >= getRankThresholdsState().huyen_thoai && !user.unlockedTitles.includes('title_legend')) {
    user.unlockedTitles.push('title_legend');
    newlyUnlockedTitles.push('title_legend');
  }
  if (input.isRaid && input.won && !user.unlockedTitles.includes('title_boss_slayer')) {
    user.unlockedTitles.push('title_boss_slayer');
    newlyUnlockedTitles.push('title_boss_slayer');
  }

  // Track online match counters & evaluate Online mode achievements (rewards Gacha Tickets)
  const isOnlineMode = mode === 'online_host' || mode === 'online_guest' || Boolean(input.isRaid);
  if (isOnlineMode) {
    user.stats.onlineMatchesPlayed = (user.stats.onlineMatchesPlayed || 0) + 1;
    if (input.won) {
      user.stats.onlineWins = (user.stats.onlineWins || 0) + 1;
      const nextStreak = (user.stats.onlineWinStreak || 0) + 1;
      user.stats.onlineWinStreak = nextStreak;
      user.stats.onlineBestWinStreak = Math.max(user.stats.onlineBestWinStreak || 0, nextStreak);
    } else {
      user.stats.onlineWinStreak = 0;
    }
    const onlineEval = evaluateOnlineAchievements(user.stats, user.unlockedAchievements);
    const applied = applyServerAchievementEval(user, onlineEval);
    newlyUnlockedAch.push(...applied.newlyUnlockedAch);
    newlyUnlockedTitles.push(...applied.newlyUnlockedTitles);

    // Server-authoritative mission progression for Online PvP & Co-op Raid matches
    user.missions = applyMatchToMissions(
      syncMissionPeriods(user.missions),
      {
        winner: input.won ? 'p1' : 'p2',
        p1CharId: input.charId,
        p2CharId: input.oppCharId,
        p1Rounds: input.won ? 1 : 0,
        p2Rounds: input.won ? 0 : 1,
        mode: mode as 'online_host' | 'online_guest',
        onlineVariant: input.isRaid ? 'raid_boss' : 'standard',
        botDifficulty: (input.botDifficulty as 'easy' | 'normal' | 'hard' | 'expert') || 'normal',
        durationSeconds: safeDuration,
        p1Stats: {
          damageDealt: Math.max(0, Math.min(500000, Number(input.damageDealt || 0))),
          maxCombo: safeCombo,
          critsLanded: 0,
          kills: input.won ? 1 : 0,
          skillsUsed: 0,
          blocksLanded: Math.max(0, Math.min(5000, Number(input.blocksLanded || 0))),
        },
        p2Stats: {
          damageDealt: 0,
          maxCombo: 0,
          critsLanded: 0,
          kills: 0,
          skillsUsed: 0,
        },
        coinsEarned: 0,
        coinBreakdown: [],
        unlockedAchievements: [],
      },
      user.unlockedCharacters
    );
  }

  // Record Recent Match
  const matchRecordId =
    typeof input.matchId === 'string' && input.matchId.trim().length > 0
      ? input.matchId.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32)
      : crypto.randomUUID().slice(0, 10);
  user.recentMatches.unshift({
    id: matchRecordId,
    mode,
    charId: input.charId,
    oppCharId: input.oppCharId,
    won: input.won,
    durationSec: safeDuration,
    maxCombo: safeCombo,
    timestamp: now,
    isRaid: Boolean(input.isRaid),
  });
  if (user.recentMatches.length > 20) {
    user.recentMatches.length = 20;
  }

  if (typeof input.coinsAwarded === 'number' && input.coinsAwarded > 0) {
    const maxAwardCap = mode === 'boss' || input.isRaid ? 4000 : 2500;
    const coinBoostActive = Number(user.activeBoosts?.coinUntil || 0) > Date.now();
    const boostedBase = coinBoostActive
      ? Math.round(input.coinsAwarded * 1.25)
      : Math.floor(input.coinsAwarded);
    const awarded = Math.min(maxAwardCap, boostedBase);
    user.coins = Math.min(9999999, user.coins + awarded);
    user.stats.totalCoinsEarned = Math.min(99999999, (user.stats.totalCoinsEarned || 0) + awarded);
  }
  const bossTicketBonus =
    typeof input.ticketsAwarded === 'number' && input.ticketsAwarded > 0
      ? Math.min(20, Math.floor(input.ticketsAwarded))
      : mode === 'boss' && input.won
        ? diff === 'expert'
          ? 10
          : diff === 'hard'
            ? 5
            : 0
        : 0;
  if (bossTicketBonus > 0) {
    user.skinTickets = Math.min(999, (user.skinTickets || 0) + bossTicketBonus);
  }
  user.stats.highestCombo = Math.max(user.stats.highestCombo || 0, user.highestCombo);
  user.stats.unlockedAchievements = Array.from(new Set([...(user.stats.unlockedAchievements || []), ...user.unlockedAchievements]));
  user.stats.matchesWon = Math.max(user.stats.matchesWon || 0, user.wins);
  user.stats.matchesPlayed = Math.max(user.stats.matchesPlayed || 0, user.wins + user.losses);

  scheduleSave();
  return {
    rankDelta,
    unlockedTitles: newlyUnlockedTitles,
    unlockedAchievements: newlyUnlockedAch,
    matchId: matchRecordId,
  };
}

export function setupSocial(io: Server, deps: SetupSocialDeps): void {
  activeSocialIo = io;
  const broadcastPresenceDebounced = () => {
    if (presenceTimer) return;
    presenceTimer = setTimeout(() => {
      presenceTimer = null;
      io.emit('presence:count', getPresenceStats());
    }, PRESENCE_DEBOUNCE_MS);
  };

  const getUserPresenceStatus = (userId: string): FriendPresenceStatus => {
    const sockets = userSockets.get(userId);
    if (!sockets || sockets.size === 0) return 'offline';

    let status: FriendPresenceStatus = 'online';
    for (const sid of sockets) {
      const info = deps.getRoomInfo(sid);
      if (!info) continue;
      if (info.status === 'playing' || info.status === 'countdown') {
        return 'playing';
      }
      status = 'in_lobby';
    }
    return status;
  };

  const getUserPingMs = (userId: string): number | null => {
    const sockets = userSockets.get(userId);
    if (!sockets || sockets.size === 0) return null;
    let best: number | null = null;
    for (const sid of sockets) {
      const p = socketPingMs.get(sid);
      if (typeof p === 'number' && Number.isFinite(p)) {
        if (best === null || p < best) best = p;
      }
    }
    return best;
  };

  const buildSocialState = (user: DbUser): SocialStatePayload => {
    const friends: SocialStatePayload['friends'] = [];
    for (const fid of user.friends) {
      const fUser = getUserById(fid);
      if (!fUser) continue;
      friends.push({
        id: fUser.id,
        username: fUser.username,
        status: getUserPresenceStatus(fUser.id),
        pingMs: getUserPingMs(fUser.id),
      });
    }

    const incoming: SocialStatePayload['incoming'] = [];
    for (const rid of user.incomingRequests) {
      const rUser = getUserById(rid);
      if (!rUser) continue;
      incoming.push({ id: rUser.id, username: rUser.username });
    }

    const outgoing: SocialStatePayload['outgoing'] = [];
    for (const oid of user.outgoingRequests) {
      const oUser = getUserById(oid);
      if (!oUser) continue;
      outgoing.push({ id: oUser.id, username: oUser.username });
    }

    return { friends, incoming, outgoing };
  };

  const emitSocialStateToUser = (userId: string) => {
    const user = getUserById(userId);
    if (!user) return;
    const sockets = userSockets.get(userId);
    if (!sockets || sockets.size === 0) return;
    const payload = buildSocialState(user);
    for (const sid of sockets) {
      io.to(sid).emit('social:state', payload);
    }
  };

  const emitNoticeToUser = (userId: string, type: 'info' | 'success' | 'warn' | 'error', text: string) => {
    const sockets = userSockets.get(userId);
    if (!sockets || sockets.size === 0) return;
    for (const sid of sockets) {
      io.to(sid).emit('social:notice', { type, text });
    }
  };

  const notifyFriendsOfUser = (userId: string) => {
    const user = getUserById(userId);
    if (!user) return;
    for (const fid of user.friends) {
      emitSocialStateToUser(fid);
    }
  };

  const bindSocketUser = (socket: Socket, user: DbUser, rawToken?: string) => {
    const prevUserId = socketToUserId.get(socket.id);
    if (prevUserId && prevUserId !== user.id) {
      unbindSocketUser(socket);
    }
    socketToUserId.set(socket.id, user.id);
    if (rawToken) {
      socketToRawToken.set(socket.id, rawToken);
    }
    let set = userSockets.get(user.id);
    if (!set) {
      set = new Set<string>();
      userSockets.set(user.id, set);
    }
    const wasOffline = set.size === 0;
    set.add(socket.id);

    const emitDmSummaryToUser = (userId: string) => {
      const sockets = userSockets.get(userId);
      if (!sockets || sockets.size === 0) return;
      const summary = getDirectMessageSummary(userId);
      for (const sid of sockets) {
        io.to(sid).emit('dm:summary', summary);
      }
    };

    const soleAdminId = getAdminUserId();
    socket.emit('auth:state', {
      user: {
        id: user.id,
        username: user.username,
        isSoleAdmin: Boolean(soleAdminId && soleAdminId === user.id),
      },
      cloudProfile: toCloudProfileSyncData(user),
    });
    socket.emit('social:state', buildSocialState(user));
    socket.emit('dm:summary', getDirectMessageSummary(user.id));
    if (Array.isArray(user.pendingGachaBrags) && user.pendingGachaBrags.length > 0) {
      const queued = [...user.pendingGachaBrags];
      user.pendingGachaBrags = [];
      scheduleSave();
      for (const brag of queued) {
        socket.emit('social:gacha_brag', brag);
      }
    }
    if (wasOffline) {
      notifyFriendsOfUser(user.id);
    }
    void emitDmSummaryToUser;
  };

  const unbindSocketUser = (socket: Socket) => {
    const prevUserId = socketToUserId.get(socket.id);
    socketToUserId.delete(socket.id);
    socketToRawToken.delete(socket.id);
    adminSockets.delete(socket.id);
    if (!prevUserId) return;

    const set = userSockets.get(prevUserId);
    if (set) {
      set.delete(socket.id);
      if (set.size === 0) {
        userSockets.delete(prevUserId);
        notifyFriendsOfUser(prevUserId);
      }
    }
  };

  const getAuthedUser = (socket: Socket): DbUser | null => {
    const uid = socketToUserId.get(socket.id);
    if (!uid) return null;
    return getUserById(uid);
  };

  const buildAdminUsers = (): AdminUserSummary[] => {
    return getAllUsers().map((u) => ({
      id: u.id,
      username: u.username,
      createdAt: u.createdAt,
      friendsCount: u.friends.length,
      status: getUserPresenceStatus(u.id),
      coins: u.coins,
      rankPoints: u.rankPoints,
      skinTickets: u.skinTickets || 0,
      wins: u.wins,
      losses: u.losses,
      highestCombo: u.highestCombo,
      matchesPlayed: u.stats?.matchesPlayed ?? 0,
      totalKills: u.stats?.totalKills ?? 0,
      totalDamageDealt: u.stats?.totalDamageDealt ?? 0,
      totalCrits: u.stats?.totalCrits ?? 0,
      totalCoinsEarned: u.stats?.totalCoinsEarned ?? 0,
      expertWins: u.stats?.expertWins ?? 0,
      bossExpertWins: u.stats?.bossExpertWins ?? 0,
      achievementsCount: u.unlockedAchievements.length,
      fastestRaidMs: u.fastestRaidMs ?? null,
      unlockedCharacters: [...u.unlockedCharacters],
      characterLevels: { ...u.characterLevels },
      unlockedAccessoriesCount: u.unlockedAccessories.length,
      ownedSkinsCount: u.ownedSkins.length,
      ownedCosmeticsCount: sanitizeOwnedCosmetics(u.ownedCosmetics).length,
      unlockedTitlesCount: (u.unlockedTitles || []).length,
      isBanned: Boolean(u.isBanned),
      banReason: u.banReason || '',
    }));
  };

  const buildAdminSnapshotPayload = () => ({
    users: buildAdminUsers(),
    giftCodes: getAllGiftCodes(),
    events: getEventsState(),
    whatsNew: getWhatsNewState(),
    adminWhatsNewDraft: getAdminCustomWhatsNewDraft(),
    storageInfo: getDbStorageInfo(),
    rooms: deps.getAllRooms ? deps.getAllRooms() : [],
    auditLogs: adminAuditLogs.slice(0, 40),
    season: getSeasonState(),
    adminUserId: getAdminUserId(),
    rankThresholds: getRankThresholdsState(),
    dailyShop: getDailyShopState(),
  });

  const emitAdminStateToAdmins = () => {
    if (adminSockets.size === 0) return;
    const payload = buildAdminSnapshotPayload();
    for (const sid of adminSockets) {
      io.to(sid).emit('admin:state', payload);
    }
  };

  // Automatic periodic season check (every 60s)
  setInterval(() => {
    if (!shouldAutoResetSeason()) return;
    const res = executeSeasonReset(getAllUsers());
    scheduleSave();
    io.emit('season:state', res.season);
    io.emit('social:notice', {
      type: 'success',
      text: `🏆 ${res.historyEntry.name} đã kết thúc! Đã phát thưởng cho ${res.rewardedCount} người chơi và bắt đầu ${res.season.name}.`,
    });
    for (const uid of userSockets.keys()) {
      emitCloudProfileToUser(uid);
    }
    emitAdminStateToAdmins();
  }, 60_000);

  io.on('connection', (socket) => {
    connectedSockets.add(socket.id);
    socket.emit('presence:count', getPresenceStats());
    socket.emit('events:state', getEventsState());
    socket.emit('whatsnew:state', getWhatsNewState());
    socket.emit('season:state', getSeasonState());
    socket.emit('ranks:thresholds', getRankThresholdsState());
    socket.emit('daily_shop:state', getDailyShopState());
    broadcastPresenceDebounced();

    // Handshake token auto-login
    const handshakeToken =
      socket.handshake.auth && typeof socket.handshake.auth.token === 'string'
        ? socket.handshake.auth.token.trim()
        : '';

    if (handshakeToken) {
      const matched = findSessionByToken(handshakeToken);
      if (matched) {
        if (matched.user.isBanned) {
          deleteSessionByToken(handshakeToken);
          const banMsg = matched.user.banReason
            ? `Tài khoản của bạn đã bị khóa (BAN). Lý do: ${matched.user.banReason}`
            : 'Tài khoản của bạn đã bị khóa (BAN) bởi Quản trị viên.';
          socket.emit('auth:banned', { reason: matched.user.banReason || '', message: banMsg });
          socket.emit('auth:state', { user: null, invalidToken: true, banned: true, banMessage: banMsg });
        } else {
          bindSocketUser(socket, matched.user, handshakeToken);
        }
      } else {
        socket.emit('auth:state', { user: null, invalidToken: true });
      }
    } else {
      socket.emit('auth:state', { user: null });
    }

    socket.on('presence:get', (_payload: unknown, ack?: (res: AckResult) => void) => {
      const stats = getPresenceStats();
      ack?.({ ok: true, ...stats });
      socket.emit('presence:count', stats);
    });

    socket.on('auth:register', async (payload: unknown, ack?: (res: AckResult) => void) => {
      const ip = getClientIp(socket);
      if (!checkSlidingLimit(`reg_ip:${ip}`, 10, 60 * 60 * 1000)) {
        ack?.({
          ok: false,
          error: 'Bạn đã đăng ký quá nhiều lần. Vui lòng thử lại sau 1 giờ.',
        });
        return;
      }

      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const username = typeof p.username === 'string' ? p.username.trim() : '';
      const password = typeof p.password === 'string' ? p.password : '';

      if (!USERNAME_REGEX.test(username)) {
        ack?.({
          ok: false,
          error: 'Tên đăng nhập phải từ 3–16 ký tự và chỉ gồm chữ, số, dấu gạch dưới (_).',
        });
        return;
      }
      if (password.length < 6 || password.length > 64) {
        ack?.({ ok: false, error: 'Mật khẩu phải có độ dài từ 6–64 ký tự.' });
        return;
      }
      if (getUserByUsername(username)) {
        ack?.({ ok: false, error: 'Tên đăng nhập này đã được sử dụng.' });
        return;
      }

      try {
        const user = await createUser(username, password);
        const { rawToken } = createSession(user.id);
        bindSocketUser(socket, user, rawToken);
        broadcastPresenceDebounced();
        ack?.({
          ok: true,
          token: rawToken,
          user: { id: user.id, username: user.username },
          message: 'Đăng ký tài khoản thành công!',
        });
      } catch {
        ack?.({ ok: false, error: 'Không thể tạo tài khoản lúc này. Vui lòng thử lại.' });
      }
    });

    socket.on('auth:login', async (payload: unknown, ack?: (res: AckResult) => void) => {
      const ip = getClientIp(socket);
      const ipLock = authLockoutGuard.check(
        `login_ip:${ip}`,
        LOGIN_SECURITY_POLICY.IP_MAX_FAILURES,
        LOGIN_SECURITY_POLICY.IP_WINDOW_MS
      );
      if (!ipLock.allowed) {
        ack?.({
          ok: false,
          error: `Thiết bị tạm bị khóa đăng nhập do thử sai quá nhiều lần. Vui lòng thử lại sau ${formatLockoutDuration(ipLock.retryAfterSec)}.`,
        });
        return;
      }

      if (!checkSlidingLimit(`login_ip_rate:${ip}`, 15, 60 * 1000)) {
        ack?.({ ok: false, error: 'Thao tác đăng nhập quá nhanh. Vui lòng đợi 1 phút.' });
        return;
      }

      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const username = typeof p.username === 'string' ? p.username.trim() : '';
      const password = typeof p.password === 'string' ? p.password : '';

      if (!USERNAME_REGEX.test(username) || password.length < 1 || password.length > 64) {
        ack?.({ ok: false, error: 'Sai tên đăng nhập hoặc mật khẩu' });
        return;
      }

      const userKey = `login_user:${username.toLowerCase()}`;
      const userLock = authLockoutGuard.check(
        userKey,
        LOGIN_SECURITY_POLICY.USER_MAX_FAILURES,
        LOGIN_SECURITY_POLICY.USER_WINDOW_MS
      );
      if (!userLock.allowed) {
        ack?.({
          ok: false,
          error: `Tài khoản tạm bị khóa đăng nhập do nhập sai mật khẩu quá nhiều lần. Vui lòng thử lại sau ${formatLockoutDuration(userLock.retryAfterSec)}.`,
        });
        return;
      }

      const registerFail = () => {
        const uFail = authLockoutGuard.recordFailure(
          userKey,
          LOGIN_SECURITY_POLICY.USER_MAX_FAILURES,
          LOGIN_SECURITY_POLICY.USER_WINDOW_MS,
          LOGIN_SECURITY_POLICY.USER_BASE_LOCKOUT_MS,
          LOGIN_SECURITY_POLICY.USER_MAX_LOCKOUT_MS
        );
        authLockoutGuard.recordFailure(
          `login_ip:${ip}`,
          LOGIN_SECURITY_POLICY.IP_MAX_FAILURES,
          LOGIN_SECURITY_POLICY.IP_WINDOW_MS,
          LOGIN_SECURITY_POLICY.IP_BASE_LOCKOUT_MS,
          LOGIN_SECURITY_POLICY.IP_MAX_LOCKOUT_MS
        );
        if (uFail.lockedNow) {
          ack?.({
            ok: false,
            error: `Bạn đã nhập sai mật khẩu quá ${LOGIN_SECURITY_POLICY.USER_MAX_FAILURES} lần! Tài khoản tạm bị khóa trong ${formatLockoutDuration(uFail.retryAfterSec)}.`,
          });
        } else {
          ack?.({
            ok: false,
            error: `Sai tên đăng nhập hoặc mật khẩu (còn ${uFail.remainingAttempts} lần thử trước khi tạm khóa).`,
          });
        }
      };

      const user = getUserByUsername(username);
      if (!user) {
        registerFail();
        return;
      }

      const valid = await verifyPassword(password, user.passwordHash);
      if (!valid) {
        registerFail();
        return;
      }

      if (user.isBanned) {
        const banMsg = user.banReason
          ? `Tài khoản của bạn đã bị khóa (BAN). Lý do: ${user.banReason}`
          : 'Tài khoản của bạn đã bị khóa (BAN) bởi Quản trị viên.';
        socket.emit('auth:banned', { reason: user.banReason || '', message: banMsg });
        ack?.({ ok: false, error: banMsg });
        return;
      }

      // Clear failed-attempt counters immediately upon valid authentication
      authLockoutGuard.clear(userKey);
      authLockoutGuard.clear(`login_ip:${ip}`);

      const { rawToken } = createSession(user.id);
      bindSocketUser(socket, user, rawToken);
      ack?.({
        ok: true,
        token: rawToken,
        user: { id: user.id, username: user.username },
        message: `Chào mừng ${user.username} quay lại!`,
      });
    });

    socket.on('auth:logout', (_payload: unknown, ack?: (res: AckResult) => void) => {
      const rawToken = socketToRawToken.get(socket.id);
      if (rawToken) {
        deleteSessionByToken(rawToken);
      }
      unbindSocketUser(socket);
      socket.emit('auth:state', { user: null });
      socket.emit('social:state', { friends: [], incoming: [], outgoing: [] });
      ack?.({ ok: true, message: 'Đã đăng xuất.' });
    });

    socket.on('social:sync', (_payload: unknown, ack?: (res: AckResult) => void) => {
      const user = getAuthedUser(socket);
      if (!user) {
        ack?.({ ok: false, error: 'Bạn chưa đăng nhập.' });
        return;
      }
      socket.emit('social:state', buildSocialState(user));
      socket.emit('dm:summary', getDirectMessageSummary(user.id));
      ack?.({ ok: true });
    });

    const emitDmSummaryForUser = (userId: string) => {
      const sockets = userSockets.get(userId);
      if (!sockets || sockets.size === 0) return;
      const summary = getDirectMessageSummary(userId);
      for (const sid of sockets) {
        io.to(sid).emit('dm:summary', summary);
      }
    };

    socket.on('dm:history', (payload: unknown, ack?: (res: AckResult) => void) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: 'Vui lòng đăng nhập để xem tin nhắn.' });
        return;
      }
      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const friendId = typeof p.friendId === 'string' ? p.friendId.trim() : '';
      if (!friendId || !me.friends.includes(friendId)) {
        ack?.({ ok: false, error: 'Chỉ có thể nhắn tin riêng với bạn bè.' });
        return;
      }
      const changed = markConversationRead(me.id, friendId);
      if (changed) {
        emitDmSummaryForUser(me.id);
      }
      const messages = getDirectMessages(me.id, friendId);
      ack?.({ ok: true, friendId, messages });
    });

    socket.on('dm:mark_read', (payload: unknown, ack?: (res: AckResult) => void) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: 'Vui lòng đăng nhập.' });
        return;
      }
      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const friendId = typeof p.friendId === 'string' ? p.friendId.trim() : '';
      if (!friendId || !me.friends.includes(friendId)) {
        ack?.({ ok: false, error: 'Không tìm thấy bạn bè.' });
        return;
      }
      if (markConversationRead(me.id, friendId)) {
        emitDmSummaryForUser(me.id);
      }
      ack?.({ ok: true });
    });

    socket.on('dm:send', (payload: unknown, ack?: (res: AckResult) => void) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: 'Vui lòng đăng nhập để nhắn tin.' });
        return;
      }
      if (!checkSlidingLimit(`dm:${me.id}`, 25, 10 * 1000)) {
        ack?.({ ok: false, error: 'Bạn nhắn tin quá nhanh, vui lòng đợi vài giây.' });
        return;
      }

      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const friendId = typeof p.friendId === 'string' ? p.friendId.trim() : '';
      if (!friendId || !me.friends.includes(friendId)) {
        ack?.({ ok: false, error: 'Bạn chỉ có thể nhắn tin với người đã kết bạn.' });
        return;
      }
      const friend = getUserById(friendId);
      if (!friend) {
        ack?.({ ok: false, error: 'Tài khoản người nhận không tồn tại.' });
        return;
      }

      const rawText = typeof p.text === 'string' ? p.text : '';
      const cleanText = rawText.replace(/[\x00-\x1F\x7F]/g, '').trim().slice(0, 300);
      if (!cleanText) {
        ack?.({ ok: false, error: 'Tin nhắn không được để trống.' });
        return;
      }

      const msg = appendDirectMessage(me.id, friendId, cleanText);

      const mySockets = userSockets.get(me.id);
      if (mySockets) {
        for (const sid of mySockets) {
          io.to(sid).emit('dm:message', { message: msg });
        }
      }
      const friendSockets = userSockets.get(friendId);
      if (friendSockets) {
        for (const sid of friendSockets) {
          io.to(sid).emit('dm:message', { message: msg });
        }
      }

      emitDmSummaryForUser(me.id);
      emitDmSummaryForUser(friendId);
      ack?.({ ok: true, dmMessage: msg });
    });

    socket.on('users:list', (payload: unknown, ack?: (res: AckResult) => void) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: 'Vui lòng đăng nhập để xem danh sách người chơi.' });
        return;
      }
      if (!checkSlidingLimit(`users_list:${me.id}`, 30, 10 * 1000)) {
        ack?.({ ok: false, error: 'Bạn tải danh sách quá nhanh, vui lòng đợi vài giây.' });
        return;
      }

      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const q = typeof p.query === 'string' ? p.query.trim().toLowerCase().slice(0, 32) : '';

      const rank: Record<FriendPresenceStatus, number> = {
        playing: 0,
        in_lobby: 1,
        online: 2,
        offline: 3,
      };

      const directory: PublicUserDirectoryEntry[] = [];
      for (const u of getAllUsers()) {
        if (u.id === me.id) continue;
        if (q && !u.usernameLower.includes(q)) continue;
        directory.push({
          id: u.id,
          username: u.username,
          status: getUserPresenceStatus(u.id),
          pingMs: getUserPingMs(u.id),
        });
      }

      directory.sort((a, b) => {
        const diff = rank[a.status] - rank[b.status];
        if (diff !== 0) return diff;
        return a.username.localeCompare(b.username);
      });

      ack?.({ ok: true, directory: directory.slice(0, 300) });
    });

    socket.on('friends:request', (payload: unknown, ack?: (res: AckResult) => void) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: 'Vui lòng đăng nhập để kết bạn.' });
        return;
      }
      if (!checkSlidingLimit(`freq:${me.id}`, 10, 60 * 1000)) {
        ack?.({ ok: false, error: 'Bạn gửi lời mời quá nhanh. Vui lòng đợi ít phút.' });
        return;
      }

      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const targetName = typeof p.username === 'string' ? p.username.trim() : '';
      if (!USERNAME_REGEX.test(targetName)) {
        ack?.({ ok: false, error: 'Tên người dùng không hợp lệ.' });
        return;
      }

      const target = getUserByUsername(targetName);
      if (!target) {
        ack?.({ ok: false, error: 'Không tìm thấy tài khoản này.' });
        return;
      }
      if (target.id === me.id) {
        ack?.({ ok: false, error: 'Không thể tự gửi lời mời kết bạn cho chính mình.' });
        return;
      }
      if (me.friends.includes(target.id)) {
        ack?.({ ok: false, error: `Bạn và ${target.username} đã là bạn bè.` });
        return;
      }
      if (me.outgoingRequests.includes(target.id)) {
        ack?.({ ok: false, error: `Bạn đã gửi lời mời kết bạn tới ${target.username} rồi.` });
        return;
      }

      // If B already sent a request to A, accept automatically!
      if (me.incomingRequests.includes(target.id)) {
        if (me.friends.length >= MAX_FRIENDS || target.friends.length >= MAX_FRIENDS) {
          ack?.({ ok: false, error: 'Danh sách bạn bè đã đạt giới hạn tối đa (100).' });
          return;
        }
        me.incomingRequests = me.incomingRequests.filter((id) => id !== target.id);
        target.outgoingRequests = target.outgoingRequests.filter((id) => id !== me.id);
        if (!me.friends.includes(target.id)) me.friends.push(target.id);
        if (!target.friends.includes(me.id)) target.friends.push(me.id);
        scheduleSave();

        emitSocialStateToUser(me.id);
        emitSocialStateToUser(target.id);
        emitNoticeToUser(me.id, 'success', `Bạn và ${target.username} đã trở thành bạn bè!`);
        emitNoticeToUser(target.id, 'success', `${me.username} đã trở thành bạn bè của bạn!`);
        ack?.({ ok: true, message: `Đã trở thành bạn bè với ${target.username}!` });
        return;
      }

      if (me.friends.length >= MAX_FRIENDS || target.friends.length >= MAX_FRIENDS) {
        ack?.({ ok: false, error: 'Danh sách bạn bè đã đạt giới hạn tối đa (100).' });
        return;
      }
      if (me.outgoingRequests.length >= MAX_PENDING_REQUESTS) {
        ack?.({ ok: false, error: 'Bạn đã đạt giới hạn 50 lời mời đang chờ.' });
        return;
      }
      if (target.incomingRequests.length >= MAX_PENDING_REQUESTS) {
        ack?.({ ok: false, error: `${target.username} đang có quá nhiều lời mời chờ.` });
        return;
      }

      me.outgoingRequests.push(target.id);
      target.incomingRequests.push(me.id);
      scheduleSave();

      emitSocialStateToUser(me.id);
      emitSocialStateToUser(target.id);
      emitNoticeToUser(target.id, 'info', `${me.username} đã gửi lời mời kết bạn cho bạn!`);
      ack?.({ ok: true, message: `Đã gửi lời mời kết bạn tới ${target.username}.` });
    });

    socket.on('friends:respond', (payload: unknown, ack?: (res: AckResult) => void) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: 'Vui lòng đăng nhập.' });
        return;
      }
      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const senderId = typeof p.userId === 'string' ? p.userId.trim() : '';
      const accept = Boolean(p.accept);

      if (!senderId || !me.incomingRequests.includes(senderId)) {
        ack?.({ ok: false, error: 'Lời mời kết bạn không còn tồn tại.' });
        return;
      }

      const sender = getUserById(senderId);
      me.incomingRequests = me.incomingRequests.filter((id) => id !== senderId);
      if (sender) {
        sender.outgoingRequests = sender.outgoingRequests.filter((id) => id !== me.id);
      }

      if (accept) {
        if (!sender) {
          scheduleSave();
          emitSocialStateToUser(me.id);
          ack?.({ ok: false, error: 'Tài khoản gửi lời mời không tồn tại.' });
          return;
        }
        if (me.friends.length >= MAX_FRIENDS || sender.friends.length >= MAX_FRIENDS) {
          scheduleSave();
          emitSocialStateToUser(me.id);
          emitSocialStateToUser(sender.id);
          ack?.({ ok: false, error: 'Danh sách bạn bè đã đạt giới hạn tối đa (100).' });
          return;
        }
        if (!me.friends.includes(sender.id)) me.friends.push(sender.id);
        if (!sender.friends.includes(me.id)) sender.friends.push(me.id);
        scheduleSave();

        emitSocialStateToUser(me.id);
        emitSocialStateToUser(sender.id);
        emitNoticeToUser(me.id, 'success', `Đã kết bạn với ${sender.username}!`);
        emitNoticeToUser(sender.id, 'success', `${me.username} đã chấp nhận lời mời kết bạn!`);
        ack?.({ ok: true, message: `Đã kết bạn với ${sender.username}!` });
      } else {
        scheduleSave();
        emitSocialStateToUser(me.id);
        if (sender) emitSocialStateToUser(sender.id);
        ack?.({ ok: true, message: 'Đã từ chối lời mời kết bạn.' });
      }
    });

    socket.on('friends:cancel', (payload: unknown, ack?: (res: AckResult) => void) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: 'Vui lòng đăng nhập.' });
        return;
      }
      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const targetId = typeof p.userId === 'string' ? p.userId.trim() : '';
      if (!targetId || !me.outgoingRequests.includes(targetId)) {
        ack?.({ ok: false, error: 'Lời mời đã gửi không còn tồn tại.' });
        return;
      }

      me.outgoingRequests = me.outgoingRequests.filter((id) => id !== targetId);
      const target = getUserById(targetId);
      if (target) {
        target.incomingRequests = target.incomingRequests.filter((id) => id !== me.id);
      }
      scheduleSave();

      emitSocialStateToUser(me.id);
      if (target) emitSocialStateToUser(target.id);
      ack?.({ ok: true, message: 'Đã hủy lời mời kết bạn.' });
    });

    socket.on('friends:remove', (payload: unknown, ack?: (res: AckResult) => void) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: 'Vui lòng đăng nhập.' });
        return;
      }
      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const friendId = typeof p.userId === 'string' ? p.userId.trim() : '';
      if (!friendId || !me.friends.includes(friendId)) {
        ack?.({ ok: false, error: 'Người này không nằm trong danh sách bạn bè.' });
        return;
      }

      me.friends = me.friends.filter((id) => id !== friendId);
      const friend = getUserById(friendId);
      if (friend) {
        friend.friends = friend.friends.filter((id) => id !== me.id);
      }
      scheduleSave();

      emitSocialStateToUser(me.id);
      if (friend) emitSocialStateToUser(friend.id);
      ack?.({ ok: true, message: friend ? `Đã xóa bạn với ${friend.username}.` : 'Đã xóa bạn.' });
    });

    socket.on('friends:invite', (payload: unknown, ack?: (res: AckResult) => void) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: 'Vui lòng đăng nhập để mời bạn.' });
        return;
      }
      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const friendId = typeof p.friendId === 'string' ? p.friendId.trim() : '';
      if (!friendId || !me.friends.includes(friendId)) {
        ack?.({ ok: false, error: 'Người chơi này không phải bạn bè của bạn.' });
        return;
      }

      const friend = getUserById(friendId);
      const friendSockets = userSockets.get(friendId);
      if (!friend || !friendSockets || friendSockets.size === 0) {
        ack?.({ ok: false, error: 'Bạn bè hiện đang ngoại tuyến.' });
        return;
      }

      const roomInfo = deps.getRoomInfo(socket.id);
      if (!roomInfo) {
        ack?.({ ok: false, error: 'Bạn cần tạo hoặc vào một phòng Online trước khi mời.' });
        return;
      }
      if (roomInfo.status !== 'waiting' && roomInfo.status !== 'ended') {
        ack?.({ ok: false, error: 'Chỉ có thể mời bạn khi phòng đang chờ hoặc vừa kết thúc.' });
        return;
      }
      if (roomInfo.memberCount >= roomInfo.maxPlayers) {
        ack?.({ ok: false, error: 'Phòng hiện tại đã đầy.' });
        return;
      }

      const pairKey = `${me.id}->${friendId}`;
      const now = Date.now();
      const lastInviteAt = inviteCooldowns.get(pairKey) || 0;
      if (now - lastInviteAt < INVITE_COOLDOWN_MS) {
        const waitSec = Math.ceil((INVITE_COOLDOWN_MS - (now - lastInviteAt)) / 1000);
        ack?.({ ok: false, error: `Vui lòng đợi ${waitSec} giây trước khi mời lại.` });
        return;
      }
      inviteCooldowns.set(pairKey, now);

      const invitePayload = {
        id: crypto.randomUUID(),
        fromId: me.id,
        fromName: me.username,
        code: roomInfo.code,
        roomName: roomInfo.roomName,
      };
      for (const sid of friendSockets) {
        io.to(sid).emit('invite:received', invitePayload);
      }
      ack?.({ ok: true, message: `Đã gửi lời mời vào phòng cho ${friend.username}!` });
    });

    socket.on('events:get', (_payload: unknown, ack?: (res: AckResult) => void) => {
      const events = getEventsState();
      ack?.({ ok: true, events });
      socket.emit('events:state', events);
    });

    socket.on('giftcode:redeem', (payload: unknown, ack?: (res: AckResult) => void) => {
      const ip = getClientIp(socket);
      if (!checkSlidingLimit(`redeem_ip:${ip}`, 25, 60 * 1000)) {
        ack?.({ ok: false, error: 'Bạn nhập mã quá nhanh, vui lòng thử lại sau ít phút.' });
        return;
      }
      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const rawCode = typeof p.code === 'string' ? p.code.trim() : '';
      if (isValidAdminUnlockCode(rawCode)) {
        const adminLockKey = `admin_unlock_lock:${ip}`;
        const adminLock = authLockoutGuard.check(
          adminLockKey,
          LOGIN_SECURITY_POLICY.ADMIN_MAX_FAILURES,
          LOGIN_SECURITY_POLICY.ADMIN_WINDOW_MS
        );
        if (!adminLock.allowed) {
          ack?.({
            ok: false,
            error: `Tạm khóa xác thực Admin. Vui lòng thử lại sau ${formatLockoutDuration(adminLock.retryAfterSec)}.`,
          });
          return;
        }
        const configuredAdminId = getAdminUserId();
        const socketUid = socketToUserId.get(socket.id);
        if (configuredAdminId && (!socketUid || socketUid !== configuredAdminId)) {
          ack?.({
            ok: false,
            error: socketUid
              ? 'Chỉ tài khoản Admin duy nhất đã được chỉ định mới có quyền mở tab Admin.'
              : 'Vui lòng đăng nhập đúng tài khoản Admin duy nhất để mở tab Admin.',
          });
          return;
        }
        authLockoutGuard.clear(adminLockKey);
        adminSockets.add(socket.id);
        pushAdminAudit('unlock', socketUid ? socketUid.slice(0, 8) : socket.id.slice(0, 6), 'Mở khóa bảng điều khiển Admin');
        ack?.({
          ok: true,
          adminUnlocked: true,
          ...buildAdminSnapshotPayload(),
        });
        return;
      }
      const code = rawCode.toUpperCase();
      if (!GIFTCODE_REGEX.test(code)) {
        ack?.({ ok: false, error: 'Mã không đúng!' });
        return;
      }
      const entry = getGiftCode(code);
      if (!entry) {
        ack?.({ ok: false, error: 'Mã không đúng!' });
        return;
      }
      if (entry.maxUses > 0 && entry.usedCount >= entry.maxUses) {
        ack?.({ ok: false, error: 'Mã này đã hết lượt sử dụng!' });
        return;
      }
      const updated = incrementGiftCodeUsage(code) || entry;
      emitAdminStateToAdmins();
      ack?.({
        ok: true,
        giftCode: updated,
        message: 'Nhập mã thành công!',
      });
    });

    socket.on('admin:unlock', (payload: unknown, ack?: (res: AckResult) => void) => {
      const ip = getClientIp(socket);
      const adminLockKey = `admin_unlock_lock:${ip}`;
      const adminLock = authLockoutGuard.check(
        adminLockKey,
        LOGIN_SECURITY_POLICY.ADMIN_MAX_FAILURES,
        LOGIN_SECURITY_POLICY.ADMIN_WINDOW_MS
      );
      if (!adminLock.allowed) {
        ack?.({
          ok: false,
          error: `Tạm khóa xác thực Admin do thử sai nhiều lần. Vui lòng thử lại sau ${formatLockoutDuration(adminLock.retryAfterSec)}.`,
        });
        return;
      }
      if (!checkSlidingLimit(`admin_unlock:${ip}`, 15, 10 * 60 * 1000)) {
        ack?.({ ok: false, error: 'Thử quá nhiều lần, vui lòng đợi vài phút.' });
        return;
      }
      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const input =
        typeof p.code === 'string'
          ? p.code.trim()
          : typeof p.secret === 'string'
            ? p.secret.trim()
            : '';
      if (!isValidAdminUnlockCode(input)) {
        const fail = authLockoutGuard.recordFailure(
          adminLockKey,
          LOGIN_SECURITY_POLICY.ADMIN_MAX_FAILURES,
          LOGIN_SECURITY_POLICY.ADMIN_WINDOW_MS,
          LOGIN_SECURITY_POLICY.ADMIN_BASE_LOCKOUT_MS,
          LOGIN_SECURITY_POLICY.ADMIN_MAX_LOCKOUT_MS
        );
        ack?.({
          ok: false,
          error: fail.lockedNow
            ? `Nhập sai quá ${LOGIN_SECURITY_POLICY.ADMIN_MAX_FAILURES} lần! Tạm khóa trong ${formatLockoutDuration(fail.retryAfterSec)}.`
            : `Mã mở khóa không hợp lệ (còn ${fail.remainingAttempts} lần thử).`,
        });
        return;
      }
      const configuredAdminId = getAdminUserId();
      const socketUid = socketToUserId.get(socket.id);
      if (configuredAdminId && (!socketUid || socketUid !== configuredAdminId)) {
        ack?.({
          ok: false,
          error: socketUid
            ? 'Chỉ tài khoản Admin duy nhất đã được chỉ định mới có quyền mở tab Admin.'
            : 'Vui lòng đăng nhập đúng tài khoản Admin duy nhất để mở tab Admin.',
        });
        return;
      }
      authLockoutGuard.clear(adminLockKey);
      adminSockets.add(socket.id);
      pushAdminAudit('unlock', socketUid ? socketUid.slice(0, 8) : socket.id.slice(0, 6), 'Mở khóa bảng điều khiển Admin');
      ack?.({
        ok: true,
        ...buildAdminSnapshotPayload(),
      });
    });

    socket.on('admin:open_direct', (_payload: unknown, ack?: (res: AckResult) => void) => {
      const configuredAdminId = getAdminUserId();
      const socketUid = socketToUserId.get(socket.id);
      if (!configuredAdminId || !socketUid || socketUid !== configuredAdminId) {
        ack?.({
          ok: false,
          error: 'Chỉ tài khoản Admin duy nhất đã đăng nhập mới có thể mở nhanh menu Admin.',
        });
        return;
      }
      adminSockets.add(socket.id);
      ack?.({
        ok: true,
        ...buildAdminSnapshotPayload(),
      });
    });

    socket.on('admin:set_admin_user', (payload: unknown, ack?: (res: AckResult) => void) => {
      if (!adminSockets.has(socket.id)) {
        ack?.({ ok: false, error: 'Chưa xác thực quyền Admin.' });
        return;
      }
      const currentAdminId = getAdminUserId();
      if (currentAdminId) {
        ack?.({
          ok: false,
          error: 'Admin duy nhất đã được khóa vĩnh viễn và không thể thay đổi hoặc gỡ bỏ.',
        });
        return;
      }
      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const nextRaw = typeof p.userId === 'string' ? p.userId.trim() : '';
      if (!nextRaw) {
        ack?.({ ok: false, error: 'Vui lòng chọn một tài khoản hợp lệ để khóa làm Admin duy nhất.' });
        return;
      }
      const targetUser = getUserById(nextRaw);
      if (!targetUser) {
        ack?.({ ok: false, error: `Không tìm thấy tài khoản với ID "${nextRaw}".` });
        return;
      }
      setAdminUserId(targetUser.id);
      // Revoke any currently open admin sockets that don't belong to the newly designated Admin user.
      for (const sid of Array.from(adminSockets)) {
        if (socketToUserId.get(sid) !== targetUser.id) {
          adminSockets.delete(sid);
        }
      }
      // Notify connected sockets immediately so the sole admin shortcut button appears right away.
      for (const [sid, uid] of socketToUserId.entries()) {
        io.to(sid).emit('admin:role_update', { isSoleAdmin: uid === targetUser.id });
      }
      pushAdminAudit('set_admin', targetUser.username, `Khóa vĩnh viễn Admin duy nhất (${targetUser.id})`);
      emitAdminStateToAdmins();
      ack?.({
        ok: true,
        message: `Đã khóa vĩnh viễn ${targetUser.username} (${targetUser.id}) làm Admin duy nhất!`,
        ...buildAdminSnapshotPayload(),
      });
    });

    socket.on('admin:state', (_payload: unknown, ack?: (res: AckResult) => void) => {
      if (!adminSockets.has(socket.id)) {
        ack?.({ ok: false, error: 'Chưa xác thực quyền Admin.' });
        return;
      }
      ack?.({
        ok: true,
        ...buildAdminSnapshotPayload(),
      });
    });

    socket.on('admin:export_db', (_payload: unknown, ack?: (res: AckResult) => void) => {
      if (!adminSockets.has(socket.id)) {
        ack?.({ ok: false, error: 'Chưa xác thực quyền Admin.' });
        return;
      }
      if (!checkSlidingLimit(`admin_export:${socket.id}`, 10, 60 * 1000)) {
        ack?.({ ok: false, error: 'Thao tác quá nhanh, vui lòng đợi chút.' });
        return;
      }
      const json = exportDbSnapshotJson();
      const stamp = new Date().toISOString().slice(0, 10);
      ack?.({
        ok: true,
        json,
        filename: `frx-arena-backup-${stamp}.json`,
        storageInfo: getDbStorageInfo(),
      });
    });

    socket.on('admin:import_db', (payload: unknown, ack?: (res: AckResult) => void) => {
      if (!adminSockets.has(socket.id)) {
        ack?.({ ok: false, error: 'Chưa xác thực quyền Admin.' });
        return;
      }
      if (!checkSlidingLimit(`admin_import:${socket.id}`, 5, 60 * 1000)) {
        ack?.({ ok: false, error: 'Khôi phục quá nhanh, vui lòng đợi chút.' });
        return;
      }
      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const rawJson = typeof p.json === 'string' ? p.json : '';
      const result = restoreDbSnapshotFromJson(rawJson);
      if (!result.ok) {
        ack?.({ ok: false, error: result.error });
        return;
      }

      io.emit('events:state', getEventsState());
      io.emit('whatsnew:state', getWhatsNewState());
      for (const uid of userSockets.keys()) {
        emitCloudProfileToUser(uid);
        emitSocialStateToUser(uid);
      }
      broadcastPresenceDebounced();
      emitAdminStateToAdmins();

      ack?.({
        ok: true,
        message: `Đã khôi phục ${result.usersRestored} tài khoản và ${result.giftCodesRestored} Giftcode!`,
        users: buildAdminUsers(),
        giftCodes: getAllGiftCodes(),
        events: getEventsState(),
        whatsNew: getWhatsNewState(),
        adminWhatsNewDraft: getAdminCustomWhatsNewDraft(),
        storageInfo: getDbStorageInfo(),
      });
    });

    socket.on('admin:create_code', (payload: unknown, ack?: (res: AckResult) => void) => {
      if (!adminSockets.has(socket.id)) {
        ack?.({ ok: false, error: 'Chưa xác thực quyền Admin.' });
        return;
      }
      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const code = typeof p.code === 'string' ? p.code.trim().toUpperCase() : '';
      if (!GIFTCODE_REGEX.test(code)) {
        ack?.({
          ok: false,
          error: 'Mã code phải từ 3–32 ký tự (chữ, số, gạch ngang - hoặc _).',
        });
        return;
      }
      if (RESERVED_CODES.has(code)) {
        ack?.({ ok: false, error: 'Mã này trùng với mã hệ thống mặc định.' });
        return;
      }

      const coinsRaw = Number(p.coins ?? 0);
      const coins = Number.isFinite(coinsRaw)
        ? Math.max(0, Math.min(1000000, Math.floor(coinsRaw)))
        : 0;
      const unlockCharacters = Array.isArray(p.unlockCharacters)
        ? Array.from(
            new Set(
              p.unlockCharacters
                .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
                .map((x) => x.trim())
            )
          ).slice(0, 60)
        : [];
      const unlockAccessories = Array.isArray(p.unlockAccessories)
        ? Array.from(
            new Set(
              p.unlockAccessories
                .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
                .map((x) => x.trim())
            )
          ).slice(0, 60)
        : [];
      const maxUsesRaw = Number(p.maxUses ?? 0);
      const maxUses = Number.isFinite(maxUsesRaw)
        ? Math.max(0, Math.min(100000, Math.floor(maxUsesRaw)))
        : 0;

      if (coins <= 0 && unlockCharacters.length === 0 && unlockAccessories.length === 0) {
        ack?.({
          ok: false,
          error: 'Code phải có ít nhất 1 phần thưởng (Xu, Nhân vật hoặc Phụ kiện).',
        });
        return;
      }

      const created = upsertGiftCode({
        code,
        coins,
        unlockCharacters,
        unlockAccessories,
        maxUses,
      });
      const giftCodes = getAllGiftCodes();
      emitAdminStateToAdmins();
      ack?.({
        ok: true,
        giftCode: created,
        giftCodes,
        message: `Đã tạo mã ${created.code}!`,
      });
    });

    socket.on('admin:delete_code', (payload: unknown, ack?: (res: AckResult) => void) => {
      if (!adminSockets.has(socket.id)) {
        ack?.({ ok: false, error: 'Chưa xác thực quyền Admin.' });
        return;
      }
      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const code = typeof p.code === 'string' ? p.code.trim().toUpperCase() : '';
      if (!code || !deleteGiftCode(code)) {
        ack?.({ ok: false, error: 'Không tìm thấy mã cần xóa.' });
        return;
      }
      const giftCodes = getAllGiftCodes();
      emitAdminStateToAdmins();
      ack?.({ ok: true, giftCodes, message: `Đã xóa mã ${code}.` });
    });

    socket.on('admin:toggle_x2_coins', (payload: unknown, ack?: (res: AckResult) => void) => {
      if (!adminSockets.has(socket.id)) {
        ack?.({ ok: false, error: 'Chưa xác thực quyền Admin.' });
        return;
      }
      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const enabled = Boolean(p.enabled);
      const events = setX2CoinBoost(enabled);
      io.emit('events:state', events);
      io.emit('social:notice', {
        type: enabled ? 'success' : 'info',
        text: enabled
          ? '⚡ Sự kiện x2 Coin Boost đã BẬT cho toàn máy chủ!'
          : 'Sự kiện x2 Coin Boost đã tạm tắt.',
      });
      emitAdminStateToAdmins();
      ack?.({
        ok: true,
        events,
        message: enabled ? 'Đã BẬT sự kiện x2 Coin Boost!' : 'Đã TẮT sự kiện x2 Coin Boost.',
      });
    });

    // Season System (public fetch + Admin edit/toggle/reset)
    socket.on('season:get', (_payload: unknown, ack?: (res: AckResult) => void) => {
      ack?.({ ok: true, season: getSeasonState() });
    });

    socket.on('admin:update_season', (payload: unknown, ack?: (res: AckResult) => void) => {
      if (!adminSockets.has(socket.id)) {
        ack?.({ ok: false, error: 'Chưa xác thực quyền Admin.' });
        return;
      }
      const p = payload && typeof payload === 'object' ? (payload as Partial<SeasonConfig>) : {};
      const season = updateSeasonConfig(p);
      pushAdminAudit(
        'season_update',
        `Mùa ${season.seasonNumber}`,
        `enabled=${season.enabled}, autoReset=${season.autoReset}, ratio=${season.softResetRatio}`
      );
      io.emit('season:state', season);
      emitAdminStateToAdmins();
      ack?.({
        ok: true,
        season,
        message: `Đã lưu cấu hình ${season.name}.`,
      });
    });

    socket.on('admin:reset_season', (payload: unknown, ack?: (res: AckResult) => void) => {
      if (!adminSockets.has(socket.id)) {
        ack?.({ ok: false, error: 'Chưa xác thực quyền Admin.' });
        return;
      }
      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const nextName = typeof p.nextName === 'string' ? p.nextName : undefined;
      const nextDurationDays =
        p.nextDurationDays !== undefined ? Number(p.nextDurationDays) : undefined;
      const res = executeSeasonReset(getAllUsers(), { nextName, nextDurationDays });
      scheduleSave();
      pushAdminAudit(
        'season_reset',
        `Mùa ${res.historyEntry.seasonNumber} → ${res.season.seasonNumber}`,
        `Phát thưởng cho ${res.rewardedCount} người chơi`
      );
      io.emit('season:state', res.season);
      io.emit('social:notice', {
        type: 'success',
        text: `🏆 ${res.historyEntry.name} đã tổng kết! Đã phát thưởng cho ${res.rewardedCount} người chơi và khởi động ${res.season.name}!`,
      });
      for (const uid of userSockets.keys()) {
        emitCloudProfileToUser(uid);
      }
      emitAdminStateToAdmins();
      ack?.({
        ok: true,
        ...buildAdminSnapshotPayload(),
        rewardedCount: res.rewardedCount,
        message: `Đã kết thúc ${res.historyEntry.name}, phát thưởng cho ${res.rewardedCount} người chơi và mở ${res.season.name}!`,
      });
    });

    // Live "Có gì mới?" fetch & Admin Editor
    socket.on('whatsnew:get', (_payload: unknown, ack?: (res: AckResult) => void) => {
      const wn = getWhatsNewState();
      ack?.({ ok: true, whatsNew: wn });
    });

    socket.on('admin:update_whats_new', (payload: unknown, ack?: (res: AckResult) => void) => {
      if (!adminSockets.has(socket.id)) {
        ack?.({ ok: false, error: 'Chưa xác thực quyền Admin.' });
        return;
      }
      if (!checkRateLimitFallback(socket.id, 'admin_wn', 12, 60000)) {
        ack?.({ ok: false, error: 'Thao tác quá nhanh.' });
        return;
      }
      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const version = typeof p.version === 'string' ? p.version.trim().slice(0, 60) : '';
      const subtitle = typeof p.subtitle === 'string' ? p.subtitle.trim().slice(0, 120) : '';
      const rawSections = Array.isArray(p.sections) ? p.sections : [];
      if (!version || rawSections.length === 0) {
        ack?.({ ok: false, error: 'Vui lòng nhập tiêu đề phiên bản và ít nhất 1 mục.' });
        return;
      }
      const cleanSections = rawSections.slice(0, 10).map((s) => {
        const sec = s && typeof s === 'object' ? (s as Record<string, unknown>) : {};
        const bc = sec.badgeColor;
        const badgeColor: 'amber' | 'sky' | 'emerald' | 'rose' =
          bc === 'amber' || bc === 'sky' || bc === 'emerald' || bc === 'rose' ? bc : 'amber';
        return {
          badge: typeof sec.badge === 'string' ? sec.badge.trim().slice(0, 20) || 'MỚI' : 'MỚI',
          badgeColor,
          title: typeof sec.title === 'string' ? sec.title.trim().slice(0, 80) || 'Cập nhật mới' : 'Cập nhật mới',
          items: Array.isArray(sec.items)
            ? sec.items
                .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
                .map((x) => x.trim().slice(0, 220))
                .slice(0, 8)
            : [],
        };
      });
      const giftTitle =
        typeof p.giftTitle === 'string' && p.giftTitle.trim()
          ? p.giftTitle.trim().slice(0, 80)
          : undefined;
      const giftSubtitle =
        typeof p.giftSubtitle === 'string' && p.giftSubtitle.trim()
          ? p.giftSubtitle.trim().slice(0, 140)
          : undefined;
      const cleanGiftCodes = Array.isArray(p.giftCodes)
        ? p.giftCodes
            .map((g) => {
              const obj = g && typeof g === 'object' ? (g as Record<string, unknown>) : {};
              const code =
                typeof obj.code === 'string'
                  ? obj.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32)
                  : '';
              const reward =
                typeof obj.reward === 'string' && obj.reward.trim()
                  ? obj.reward.trim().slice(0, 60)
                  : 'Quà tặng';
              return code ? { code, reward } : null;
            })
            .filter((x): x is { code: string; reward: string } => Boolean(x))
            .slice(0, 12)
        : undefined;

      const updated = setWhatsNewState({
        version,
        subtitle: subtitle || 'Cập nhật trực tiếp từ Quản trị viên',
        updatedAt: Date.now(),
        sections: cleanSections,
        ...(giftTitle ? { giftTitle } : {}),
        ...(giftSubtitle ? { giftSubtitle } : {}),
        ...(cleanGiftCodes !== undefined ? { giftCodes: cleanGiftCodes } : {}),
      });
      io.emit('whatsnew:state', updated);
      emitAdminStateToAdmins();
      ack?.({
        ok: true,
        whatsNew: updated,
        adminWhatsNewDraft: getAdminCustomWhatsNewDraft(),
        message: updated.customEnabled
          ? 'Đã lưu & áp dụng bảng tin Custom!'
          : 'Đã lưu nháp bảng tin Custom (hiện đang TẮT — bật Custom để hiển thị cho người chơi).',
      });
    });

    socket.on('admin:toggle_custom_whats_new', (payload: unknown, ack?: (res: AckResult) => void) => {
      if (!adminSockets.has(socket.id)) {
        ack?.({ ok: false, error: 'Chưa xác thực quyền Admin.' });
        return;
      }
      if (!checkRateLimitFallback(socket.id, 'admin_wn_toggle', 15, 60000)) {
        ack?.({ ok: false, error: 'Thao tác quá nhanh.' });
        return;
      }
      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const enabled = Boolean(p.enabled);
      const updated = setCustomWhatsNewEnabled(enabled);
      io.emit('whatsnew:state', updated);
      emitAdminStateToAdmins();
      ack?.({
        ok: true,
        whatsNew: updated,
        adminWhatsNewDraft: getAdminCustomWhatsNewDraft(),
        message: enabled
          ? 'Đã BẬT bảng tin Custom "Có gì mới?" cho toàn server!'
          : 'Đã TẮT bảng tin Custom — hiển thị bảng tin mặc định của game.',
      });
    });

    socket.on('admin:send_alert', (payload: unknown, ack?: (res: AckResult) => void) => {
      if (!adminSockets.has(socket.id)) {
        ack?.({ ok: false, error: 'Chưa xác thực quyền Admin.' });
        return;
      }
      if (!checkRateLimitFallback(socket.id, 'admin_alert', 12, 60000)) {
        ack?.({ ok: false, error: 'Gửi Alert quá nhanh, vui lòng đợi.' });
        return;
      }
      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const message = typeof p.message === 'string' ? p.message.replace(/[\x00-\x1F\x7F]/g, '').trim().slice(0, 180) : '';
      if (!message) {
        ack?.({ ok: false, error: 'Vui lòng nhập nội dung Alert!' });
        return;
      }
      const alertPayload = {
        id: crypto.randomUUID().slice(0, 8),
        message,
        senderName: 'Quản trị viên',
        durationMs: 4000,
        timestamp: Date.now(),
      };
      io.emit('server:alert', alertPayload);
      pushAdminAudit('alert', 'toàn server', message);
      emitAdminStateToAdmins();
      ack?.({ ok: true, message: 'Đã phát thông báo toàn server (4s)!' });
    });

    socket.on('admin:close_room', (payload: unknown, ack?: (res: AckResult) => void) => {
      if (!adminSockets.has(socket.id)) {
        ack?.({ ok: false, error: 'Chưa xác thực quyền Admin.' });
        return;
      }
      if (!checkSlidingLimit(`admin_close_room:${socket.id}`, 30, 60 * 1000)) {
        ack?.({ ok: false, error: 'Thao tác quá nhanh.' });
        return;
      }
      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const code = typeof p.code === 'string' ? p.code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12) : '';
      const reason = typeof p.reason === 'string' ? p.reason.replace(/[\x00-\x1F\x7F]/g, '').trim().slice(0, 120) : '';
      if (!code || !deps.closeRoom) {
        ack?.({ ok: false, error: 'Mã phòng không hợp lệ.' });
        return;
      }
      const closed = deps.closeRoom(code, reason || 'Phòng đã bị Quản trị viên đóng.');
      if (!closed) {
        ack?.({ ok: false, error: `Không tìm thấy phòng ${code}.` });
        return;
      }
      pushAdminAudit('close_room', code, reason || 'Đóng phòng cưỡng chế');
      emitAdminStateToAdmins();
      ack?.({ ok: true, message: `Đã đóng phòng ${code}!`, ...buildAdminSnapshotPayload() });
    });

    socket.on('admin:update_user', (payload: unknown, ack?: (res: AckResult) => void) => {
      if (!adminSockets.has(socket.id)) {
        ack?.({ ok: false, error: 'Chưa xác thực quyền Admin.' });
        return;
      }
      if (!checkSlidingLimit(`admin_update_user:${socket.id}`, 45, 60 * 1000)) {
        ack?.({ ok: false, error: 'Thao tác quá nhanh, vui lòng đợi.' });
        return;
      }
      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const userId = typeof p.userId === 'string' ? p.userId.trim() : '';
      const action = typeof p.action === 'string' ? p.action.trim() : '';
      const rawAmount = Number(p.amount ?? 0);
      const safeAmount = Number.isFinite(rawAmount) ? Math.floor(rawAmount) : 0;

      const target = userId ? getUserById(userId) : undefined;
      if (!target) {
        ack?.({ ok: false, error: 'Không tìm thấy người chơi này.' });
        return;
      }

      let detail = '';
      switch (action) {
        case 'add_coins': {
          const delta = Math.max(-1_000_000, Math.min(1_000_000, safeAmount));
          target.coins = Math.max(0, Math.min(100_000_000, target.coins + delta));
          detail = `${delta >= 0 ? '+' : ''}${delta.toLocaleString()} xu (còn ${target.coins.toLocaleString()})`;
          if (delta > 0) emitNoticeToUser(target.id, 'success', `Admin vừa tặng bạn +${delta.toLocaleString()} xu!`);
          break;
        }
        case 'set_coins': {
          target.coins = Math.max(0, Math.min(100_000_000, safeAmount));
          detail = `Đặt xu = ${target.coins.toLocaleString()}`;
          break;
        }
        case 'add_tickets': {
          const delta = Math.max(-10_000, Math.min(10_000, safeAmount));
          target.skinTickets = Math.max(0, Math.min(100_000, (target.skinTickets || 0) + delta));
          detail = `${delta >= 0 ? '+' : ''}${delta} vé quay skin (còn ${target.skinTickets})`;
          if (delta > 0) emitNoticeToUser(target.id, 'success', `Admin vừa tặng bạn +${delta} vé quay skin!`);
          break;
        }
        case 'set_tickets': {
          target.skinTickets = Math.max(0, Math.min(100_000, safeAmount));
          detail = `Đặt vé skin = ${target.skinTickets}`;
          break;
        }
        case 'add_rp': {
          const delta = Math.max(-5000, Math.min(5000, safeAmount));
          target.rankPoints = Math.max(0, Math.min(50_000, target.rankPoints + delta));
          detail = `${delta >= 0 ? '+' : ''}${delta} RP (còn ${target.rankPoints})`;
          break;
        }
        case 'set_rp': {
          target.rankPoints = Math.max(0, Math.min(50_000, safeAmount));
          detail = `Đặt RP = ${target.rankPoints}`;
          break;
        }
        case 'unlock_all_chars': {
          target.unlockedCharacters = CHARACTERS.map((c) => c.id);
          for (const c of CHARACTERS) {
            target.characterLevels[c.id] = Math.max(1, target.characterLevels[c.id] || 1);
          }
          detail = `Mở khóa toàn bộ ${CHARACTERS.length} nhân vật`;
          emitNoticeToUser(target.id, 'success', 'Admin đã mở khóa toàn bộ nhân vật cho tài khoản của bạn!');
          break;
        }
        case 'max_all_chars': {
          target.unlockedCharacters = CHARACTERS.map((c) => c.id);
          for (const c of CHARACTERS) {
            target.characterLevels[c.id] = MAX_CHARACTER_LEVEL;
          }
          applyCollectionAchievementsToUser(target);
          detail = `Mở & MAX Lv.${MAX_CHARACTER_LEVEL} toàn bộ ${CHARACTERS.length} nhân vật`;
          emitNoticeToUser(target.id, 'success', `Admin đã nâng MAX Lv.${MAX_CHARACTER_LEVEL} toàn bộ nhân vật cho bạn!`);
          break;
        }
        case 'max_all_accessories': {
          target.unlockedAccessories = ACCESSORIES.map((a) => a.id);
          target.accessorySlots = 4;
          for (const a of ACCESSORIES) {
            target.accessoryLevels[a.id] = MAX_ACCESSORY_LEVEL;
          }
          detail = `Mở & MAX Lv.${MAX_ACCESSORY_LEVEL} toàn bộ phụ kiện (4 ô)`;
          emitNoticeToUser(target.id, 'success', `Admin đã nâng MAX Lv.${MAX_ACCESSORY_LEVEL} toàn bộ phụ kiện cho bạn!`);
          break;
        }
        case 'grant_boosts_1h': {
          const baseNow = Date.now();
          const addMs = 60 * 60 * 1000;
          const prev = target.activeBoosts;
          target.activeBoosts = {
            luckUntil: Math.max(baseNow, Number(prev?.luckUntil || 0)) + addMs,
            coinUntil: Math.max(baseNow, Number(prev?.coinUntil || 0)) + addMs,
            damageUntil: Math.max(baseNow, Number(prev?.damageUntil || 0)) + addMs,
            regenUntil: Math.max(baseNow, Number(prev?.regenUntil || 0)) + addMs,
          };
          detail = 'Tặng +1 giờ toàn bộ 4 Boost (Xu, May mắn, Sát thương, Hồi máu)';
          emitNoticeToUser(target.id, 'success', 'Admin vừa tặng bạn +1 giờ toàn bộ 4 Boost!');
          break;
        }
        case 'unlock_all_accessories': {
          target.unlockedAccessories = ACCESSORIES.map((a) => a.id);
          target.accessorySlots = 4;
          for (const a of ACCESSORIES) {
            target.accessoryLevels[a.id] = Math.max(1, target.accessoryLevels[a.id] || 1);
          }
          detail = `Mở khóa toàn bộ ${ACCESSORIES.length} phụ kiện & 4 ô`;
          emitNoticeToUser(target.id, 'success', 'Admin đã mở khóa toàn bộ phụ kiện & 4 ô trang bị!');
          break;
        }
        case 'unlock_all_skins': {
          target.ownedSkins = CHARACTER_SKINS.map((s) => s.id);
          detail = `Mở khóa toàn bộ ${CHARACTER_SKINS.length} skin`;
          emitNoticeToUser(target.id, 'success', 'Admin đã mở khóa toàn bộ skin cho tài khoản của bạn!');
          break;
        }
        case 'unlock_all_cosmetics': {
          target.ownedCosmetics = COSMETICS_CATALOG.map((c) => c.id);
          detail = `Mở khóa toàn bộ ${COSMETICS_CATALOG.length} trang trí`;
          emitNoticeToUser(target.id, 'success', 'Admin đã mở khóa toàn bộ trang trí & bảng tên!');
          break;
        }
        case 'unlock_all_titles': {
          target.unlockedTitles = TITLES_CATALOG.map((t) => t.id);
          detail = `Mở khóa toàn bộ ${TITLES_CATALOG.length} danh hiệu`;
          emitNoticeToUser(target.id, 'success', 'Admin đã mở khóa toàn bộ danh hiệu!');
          break;
        }
        case 'reset_boss_daily': {
          target.bossDaily = { date: '', count: 0 };
          detail = 'Reset lượt đánh Boss hằng ngày';
          emitNoticeToUser(target.id, 'info', 'Admin đã reset lượt đánh Boss hôm nay của bạn!');
          break;
        }
        case 'reset_stats': {
          target.wins = 0;
          target.losses = 0;
          target.highestCombo = 0;
          target.fastestRaidMs = null;
          target.stats.matchesPlayed = 0;
          target.stats.matchesWon = 0;
          target.stats.totalKills = 0;
          target.stats.highestCombo = 0;
          target.stats.totalDamageDealt = 0;
          target.stats.totalCrits = 0;
          target.stats.onlineWins = 0;
          target.stats.onlineMatchesPlayed = 0;
          target.stats.onlineWinStreak = 0;
          target.stats.onlineBestWinStreak = 0;
          detail = 'Reset toàn bộ chỉ số trận đấu';
          break;
        }
        case 'ban_user': {
          const reason =
            typeof p.reason === 'string' && p.reason.trim()
              ? p.reason.trim().slice(0, 180)
              : 'Vi phạm quy định cộng đồng.';
          target.isBanned = true;
          target.banReason = reason;
          target.bannedAt = Date.now();
          detail = `BAN tài khoản (${reason})`;
          const banMsg = `Tài khoản của bạn đã bị khóa (BAN). Lý do: ${reason}`;
          const activeSids = userSockets.get(target.id);
          if (activeSids) {
            for (const sid of Array.from(activeSids)) {
              const targetSock = io.sockets.sockets.get(sid);
              const rawTok = socketToRawToken.get(sid);
              if (rawTok) deleteSessionByToken(rawTok);
              io.to(sid).emit('auth:banned', { reason, message: banMsg });
              io.to(sid).emit('auth:state', { user: null, invalidToken: true, banned: true, banMessage: banMsg });
              if (targetSock) unbindSocketUser(targetSock);
            }
          }
          break;
        }
        case 'unban_user': {
          target.isBanned = false;
          target.banReason = '';
          target.bannedAt = undefined;
          detail = 'Gỡ BAN tài khoản';
          break;
        }
        default:
          ack?.({ ok: false, error: 'Thao tác không hợp lệ.' });
          return;
      }

      scheduleSave();
      emitCloudProfileToUser(target.id);
      pushAdminAudit(action, target.username, detail);
      emitAdminStateToAdmins();
      ack?.({
        ok: true,
        message: `Đã cập nhật ${target.username}: ${detail}`,
        ...buildAdminSnapshotPayload(),
      });
    });

    socket.on('admin:update_rank_thresholds', (payload: unknown, ack?: (res: AckResult) => void) => {
      if (!adminSockets.has(socket.id)) {
        ack?.({ ok: false, error: 'Chưa xác thực quyền Admin.' });
        return;
      }
      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const rawThresholds =
        p.thresholds && typeof p.thresholds === 'object'
          ? (p.thresholds as Record<string, unknown>)
          : p;
      const next = setRankThresholdsState(rawThresholds);
      const updatedSeason = syncSeasonRewardThresholds(next);
      io.emit('ranks:thresholds', next);
      io.emit('season:state', updatedSeason);
      pushAdminAudit('update_rank_thresholds', 'Hệ thống', `Bạc=${next.bac}, Vàng=${next.vang}, Bạch Kim=${next.bach_kim}, Kim Cương=${next.kim_cuong}, Huyền Thoại=${next.huyen_thoai}`);
      emitAdminStateToAdmins();
      ack?.({
        ok: true,
        message: 'Đã cập nhật mốc RP cho các bậc Rank!',
        ...buildAdminSnapshotPayload(),
        rankThresholds: next,
        season: updatedSeason,
      });
    });

    socket.on('daily_shop:get', (_payload: unknown, ack?: (res: AckResult) => void) => {
      const shop = getDailyShopState();
      ack?.({ ok: true, dailyShop: shop });
      socket.emit('daily_shop:state', shop);
    });

    socket.on('daily_shop:buy', (payload: unknown, ack?: (res: AckResult) => void) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: 'Vui lòng đăng nhập để mua vật phẩm tại Shop Ngày!' });
        return;
      }
      if (!checkSlidingLimit(`dshop_buy:${me.id}`, 15, 60000)) {
        ack?.({ ok: false, error: 'Thao tác mua quá nhanh, vui lòng đợi.' });
        return;
      }
      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const itemId = p.itemId as DailyShopItemId;
      const result = buyDailyShopItem(me, itemId);
      if (!result.ok) {
        ack?.({ ok: false, error: result.error, dailyShop: getDailyShopState() });
        return;
      }
      io.emit('daily_shop:state', result.shop);
      emitCloudProfileToUser(me.id);
      ack?.({
        ok: true,
        message: `Đã mua ${result.item.name}! Còn lại ${result.item.stock} sản phẩm.`,
        dailyShop: result.shop,
        cloudProfile: toCloudProfileSyncData(me),
      });
    });

    socket.on('admin:mass_reward', (payload: unknown, ack?: (res: AckResult) => void) => {
      if (!adminSockets.has(socket.id)) {
        ack?.({ ok: false, error: 'Chưa xác thực quyền Admin.' });
        return;
      }
      if (!checkSlidingLimit(`admin_mass_reward:${socket.id}`, 6, 60 * 1000)) {
        ack?.({ ok: false, error: 'Phát thưởng toàn server quá nhanh, vui lòng đợi.' });
        return;
      }
      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const scope = p.scope === 'online' ? 'online' : 'all';
      const coinsRaw = Number(p.coins ?? 0);
      const ticketsRaw = Number(p.skinTickets ?? 0);
      const coins = Number.isFinite(coinsRaw) ? Math.max(0, Math.min(500_000, Math.floor(coinsRaw))) : 0;
      const skinTickets = Number.isFinite(ticketsRaw) ? Math.max(0, Math.min(500, Math.floor(ticketsRaw))) : 0;
      const note = typeof p.note === 'string' ? p.note.replace(/[\x00-\x1F\x7F]/g, '').trim().slice(0, 120) : '';

      if (coins <= 0 && skinTickets <= 0) {
        ack?.({ ok: false, error: 'Vui lòng nhập ít nhất Xu hoặc Vé quay skin > 0.' });
        return;
      }

      let count = 0;
      const allUsers = getAllUsers();
      for (const u of allUsers) {
        const isOnline = (userSockets.get(u.id)?.size ?? 0) > 0;
        if (scope === 'online' && !isOnline) continue;
        u.coins = Math.max(0, Math.min(100_000_000, u.coins + coins));
        u.skinTickets = Math.max(0, Math.min(100_000, (u.skinTickets || 0) + skinTickets));
        if (isOnline) emitCloudProfileToUser(u.id);
        count += 1;
      }
      scheduleSave();

      const parts: string[] = [];
      if (coins > 0) parts.push(`+${coins.toLocaleString()} xu`);
      if (skinTickets > 0) parts.push(`+${skinTickets} vé`);
      const rewardLabel = parts.join(' & ');
      const scopeLabel = scope === 'online' ? 'người đang online' : 'toàn bộ tài khoản';

      const alertText = note
        ? `🎁 Quà Admin (${rewardLabel}): ${note}`
        : `🎁 Admin vừa phát quà ${rewardLabel} cho ${scopeLabel}!`;
      io.emit('server:alert', {
        id: crypto.randomUUID().slice(0, 8),
        message: alertText.slice(0, 180),
        senderName: 'Quản trị viên',
        durationMs: 4500,
        timestamp: Date.now(),
      });

      pushAdminAudit('mass_reward', scopeLabel, `${rewardLabel} → ${count} tài khoản`);
      emitAdminStateToAdmins();
      ack?.({
        ok: true,
        message: `Đã phát ${rewardLabel} cho ${count} tài khoản (${scopeLabel})!`,
        ...buildAdminSnapshotPayload(),
      });
    });

    socket.on('admin:restock_daily_shop', (_payload: unknown, ack?: (res: AckResult) => void) => {
      if (!adminSockets.has(socket.id)) {
        ack?.({ ok: false, error: 'Chưa xác thực quyền Admin.' });
        return;
      }
      restockDailyShop();
      const refreshed = getDailyShopState();
      io.emit('daily_shop:state', refreshed);
      pushAdminAudit('restock_daily_shop', 'Shop Ngày', 'Làm mới tồn kho 5–10 toàn server');
      emitAdminStateToAdmins();
      ack?.({
        ok: true,
        message: 'Đã restock tồn kho Shop Ngày (5–10 mỗi món) toàn server!',
        ...buildAdminSnapshotPayload(),
      });
    });

    socket.on('admin:reset_all_boss_daily', (_payload: unknown, ack?: (res: AckResult) => void) => {
      if (!adminSockets.has(socket.id)) {
        ack?.({ ok: false, error: 'Chưa xác thực quyền Admin.' });
        return;
      }
      const allUsers = getAllUsers();
      const todayKey = new Date().toISOString().slice(0, 10);
      for (const u of allUsers) {
        u.bossDaily = { date: todayKey, count: 0 };
        if ((userSockets.get(u.id)?.size ?? 0) > 0) {
          emitCloudProfileToUser(u.id);
        }
      }
      scheduleSave();
      io.emit('server:alert', {
        id: crypto.randomUUID().slice(0, 8),
        message: '🔥 Admin đã làm mới toàn bộ lượt đánh Boss hôm nay cho tất cả người chơi!',
        senderName: 'Quản trị viên',
        durationMs: 4200,
        timestamp: Date.now(),
      });
      pushAdminAudit('reset_all_boss_daily', 'Toàn server', `Reset ${allUsers.length} tài khoản`);
      emitAdminStateToAdmins();
      ack?.({
        ok: true,
        message: `Đã reset lượt Boss hôm nay cho ${allUsers.length} tài khoản!`,
        ...buildAdminSnapshotPayload(),
      });
    });

    socket.on('admin:close_all_rooms', (_payload: unknown, ack?: (res: AckResult) => void) => {
      if (!adminSockets.has(socket.id)) {
        ack?.({ ok: false, error: 'Chưa xác thực quyền Admin.' });
        return;
      }
      const allRooms = deps.getAllRooms ? deps.getAllRooms() : [];
      let closed = 0;
      if (deps.closeRoom) {
        for (const r of allRooms) {
          if (deps.closeRoom(r.code, 'Quản trị viên đang bảo trì và đóng tất cả phòng đấu.')) {
            closed += 1;
          }
        }
      }
      pushAdminAudit('close_all_rooms', 'Toàn server', `Đã đóng ${closed} phòng`);
      emitAdminStateToAdmins();
      ack?.({
        ok: true,
        message: closed > 0 ? `Đã đóng toàn bộ ${closed} phòng đang mở!` : 'Không có phòng nào đang mở.',
        ...buildAdminSnapshotPayload(),
      });
    });

    // Public Player Profiles, Cloud Sync & Privacy Settings
    socket.on('profile:sync_pull', (_payload: unknown, ack?: (res: AckResult) => void) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: 'Chưa đăng nhập.' });
        return;
      }
      ensureUserPeriodKeys(me, Date.now());
      if (applyCollectionAchievementsToUser(me)) {
        scheduleSave();
      }
      ack?.({ ok: true, cloudProfile: toCloudProfileSyncData(me) });
    });

    socket.on('profile:sync_push', (payload: unknown, ack?: (res: AckResult) => void) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: 'Chưa đăng nhập.' });
        return;
      }
      if (!checkSlidingLimit(`sync_push:${me.id}`, 80, 60000)) {
        ack?.({ ok: false, error: 'Đồng bộ quá nhanh.' });
        return;
      }
      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};

      if (typeof p.coins === 'number' && Number.isFinite(p.coins)) {
        me.coins = Math.max(0, Math.min(9999999, Math.floor(p.coins)));
      }
      if (Array.isArray(p.unlockedCharacters)) {
        // Hợp nhất (union) với dữ liệu server: client cũ/stale không thể làm mất tướng đã mở.
        me.unlockedCharacters = Array.from(
          new Set([
            ...STARTER_CHARACTER_IDS,
            ...me.unlockedCharacters,
            ...p.unlockedCharacters.filter(
              (id): id is string => typeof id === 'string' && VALID_CHAR_IDS.has(id)
            ),
          ])
        );
      }
      if (p.characterLevels && typeof p.characterLevels === 'object') {
        const nextCharLvls: Record<string, number> = { ...me.characterLevels };
        for (const cid of me.unlockedCharacters) {
          const raw = Number((p.characterLevels as Record<string, unknown>)[cid]);
          if (Number.isFinite(raw)) {
            // Cấp tướng chỉ tăng, không bao giờ bị client stale kéo xuống.
            nextCharLvls[cid] = Math.max(
              nextCharLvls[cid] || 1,
              Math.min(MAX_CHARACTER_LEVEL, Math.max(1, Math.floor(raw)))
            );
          } else {
            nextCharLvls[cid] = Math.max(1, nextCharLvls[cid] || 1);
          }
        }
        me.characterLevels = nextCharLvls;
        applyCollectionAchievementsToUser(me);
      }
      if (Array.isArray(p.unlockedAccessories)) {
        me.unlockedAccessories = Array.from(
          new Set([
            ...me.unlockedAccessories,
            ...p.unlockedAccessories.filter(
              (id): id is string => typeof id === 'string' && VALID_ACC_IDS.has(id)
            ),
          ])
        );
      }
      if (p.accessoryLevels && typeof p.accessoryLevels === 'object') {
        const nextAccLvls: Record<string, number> = { ...me.accessoryLevels };
        for (const aid of me.unlockedAccessories) {
          const raw = Number((p.accessoryLevels as Record<string, unknown>)[aid]);
          if (Number.isFinite(raw)) {
            nextAccLvls[aid] = Math.max(
              nextAccLvls[aid] || 1,
              Math.min(MAX_ACCESSORY_LEVEL, Math.max(1, Math.floor(raw)))
            );
          } else {
            nextAccLvls[aid] = Math.max(1, nextAccLvls[aid] || 1);
          }
        }
        me.accessoryLevels = nextAccLvls;
      }
      if (typeof (p as { accessorySlots?: unknown }).accessorySlots === 'number') {
        const nextSlots = sanitizeAccessorySlots((p as { accessorySlots?: unknown }).accessorySlots);
        me.accessorySlots = Math.max(sanitizeAccessorySlots(me.accessorySlots ?? DEFAULT_ACCESSORY_SLOTS), nextSlots);
      }
      const allowedSlots = sanitizeAccessorySlots(me.accessorySlots);
      if (Array.isArray(p.equippedP1Accessories)) {
        me.equippedP1Accessories = Array.from(
          new Set(
            p.equippedP1Accessories.filter(
              (id): id is string => typeof id === 'string' && me.unlockedAccessories.includes(id)
            )
          )
        ).slice(0, allowedSlots);
      }
      if (Array.isArray(p.equippedP2Accessories)) {
        me.equippedP2Accessories = Array.from(
          new Set(
            p.equippedP2Accessories.filter(
              (id): id is string => typeof id === 'string' && me.unlockedAccessories.includes(id)
            )
          )
        ).slice(0, allowedSlots);
      }
      const rawCos = p as {
        ownedCosmetics?: unknown;
        equippedProfileFrame?: unknown;
        equippedNameplate?: unknown;
        equippedVictoryEffect?: unknown;
        equippedModelSwap?: unknown;
      };
      if (Array.isArray(rawCos.ownedCosmetics)) {
        const existingOwned = sanitizeOwnedCosmetics(me.ownedCosmetics);
        // Never allow clients to self-grant exclusive achievement-only cosmetics
        const incomingNonExclusive = sanitizeOwnedCosmetics(rawCos.ownedCosmetics).filter(
          (id) => !isExclusiveCosmetic(id)
        );
        me.ownedCosmetics = Array.from(new Set([...existingOwned, ...incomingNonExclusive]));
      }
      const ownedCos = sanitizeOwnedCosmetics(me.ownedCosmetics);
      if (rawCos.equippedProfileFrame !== undefined) {
        me.equippedProfileFrame = sanitizeEquippedCosmetic(
          rawCos.equippedProfileFrame,
          ownedCos,
          'profile_frame'
        );
      }
      if (rawCos.equippedNameplate !== undefined) {
        me.equippedNameplate = sanitizeEquippedCosmetic(
          rawCos.equippedNameplate,
          ownedCos,
          'nameplate'
        );
      }
      if (rawCos.equippedVictoryEffect !== undefined) {
        me.equippedVictoryEffect = sanitizeEquippedCosmetic(
          rawCos.equippedVictoryEffect,
          ownedCos,
          'victory_effect'
        );
      }
      if (rawCos.equippedModelSwap !== undefined) {
        me.equippedModelSwap = null;
      }
      if (p.equippedSkins && typeof p.equippedSkins === 'object') {
        me.equippedSkins = sanitizeEquippedSkins(p.equippedSkins, me.ownedSkins);
      }
      if (Array.isArray(p.favoriteCharacters)) {
        me.favoriteCharacters = Array.from(
          new Set(
            p.favoriteCharacters.filter(
              (id): id is string => typeof id === 'string' && VALID_CHAR_IDS.has(id)
            )
          )
        ).slice(-1);
      }
      if (Array.isArray(p.showcaseSkins)) {
        me.showcaseSkins = sanitizeShowcaseSkins(p.showcaseSkins, me.ownedSkins);
      }
      if (p.missions && typeof p.missions === 'object') {
        const serverM = syncMissionPeriods(me.missions);
        const clientM = syncMissionPeriods(p.missions as MissionState);
        const mergeProgress = (
          a: Record<string, number>,
          b: Record<string, number>
        ): Record<string, number> => {
          const out: Record<string, number> = { ...a };
          for (const [k, v] of Object.entries(b || {})) {
            const num = Number(v);
            if (Number.isFinite(num)) {
              out[k] = Math.max(out[k] || 0, Math.max(0, Math.floor(num)));
            }
          }
          return out;
        };
        me.missions = {
          dailyPeriodKey: serverM.dailyPeriodKey,
          weeklyPeriodKey: serverM.weeklyPeriodKey,
          dailyProgress:
            clientM.dailyPeriodKey === serverM.dailyPeriodKey
              ? mergeProgress(serverM.dailyProgress, clientM.dailyProgress)
              : serverM.dailyProgress,
          dailyClaimed:
            clientM.dailyPeriodKey === serverM.dailyPeriodKey
              ? Array.from(new Set([...serverM.dailyClaimed, ...clientM.dailyClaimed]))
              : serverM.dailyClaimed,
          weeklyProgress:
            clientM.weeklyPeriodKey === serverM.weeklyPeriodKey
              ? mergeProgress(serverM.weeklyProgress, clientM.weeklyProgress)
              : serverM.weeklyProgress,
          weeklyClaimed:
            clientM.weeklyPeriodKey === serverM.weeklyPeriodKey
              ? Array.from(new Set([...serverM.weeklyClaimed, ...clientM.weeklyClaimed]))
              : serverM.weeklyClaimed,
        };
      }
      if (Array.isArray(p.redeemedCodes)) {
        me.redeemedCodes = Array.from(
          new Set([
            ...me.redeemedCodes,
            ...p.redeemedCodes
              .filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
              .map((c) => c.trim().slice(0, 64)),
          ])
        ).slice(0, 100);
      }
      if (p.dailyWheel && typeof p.dailyWheel === 'object') {
        me.dailyWheel = sanitizeDailyWheel(p.dailyWheel as Partial<DailyWheelState>);
      }
      if (p.bossDaily && typeof p.bossDaily === 'object') {
        // Không cho client hồi lại lượt Boss trong cùng ngày: giữ số lớn hơn.
        me.bossDaily = mergeBossDaily(me.bossDaily, p.bossDaily as Partial<BossDailyState>);
      }
      if (p.towerDaily && typeof p.towerDaily === 'object') {
        // Không cho client hồi lại lượt Leo Tháp trong cùng ngày: giữ số lớn hơn.
        me.towerDaily = mergeTowerDaily(me.towerDaily, p.towerDaily as Partial<TowerDailyState>);
      }
      if (p.stats && typeof p.stats === 'object') {
        const incomingStats = sanitizeUserStats(
          p.stats as Partial<PlayerStats>,
          me.wins,
          me.losses,
          me.highestCombo,
          me.unlockedAchievements
        );
        // Merge achievements safely (allow non-exclusive general achievements; title/cosmetic/collection/online achievements are server-validated)
        const canClientClaimAch = (id: string) => {
          const def = ACHIEVEMENTS.find((d) => d.id === id);
          if (!def) return false;
          if (
            def.titleRewardId ||
            def.cosmeticRewardId ||
            def.exclusiveReward ||
            def.category === 'collection' ||
            def.category === 'online'
          ) {
            return false;
          }
          return true;
        };
        const mergedAch = new Set(me.unlockedAchievements);
        for (const a of incomingStats.unlockedAchievements) {
          if (canClientClaimAch(a)) {
            mergedAch.add(a);
          }
        }
        me.unlockedAchievements = Array.from(mergedAch);
        incomingStats.unlockedAchievements = [...me.unlockedAchievements];
        // Các bộ đếm tích luỹ chỉ tăng: client stale không được ghi đè số liệu server đã xác thực.
        const prevStats = me.stats;
        if (prevStats) {
          incomingStats.matchesPlayed = Math.max(incomingStats.matchesPlayed, prevStats.matchesPlayed || 0);
          incomingStats.matchesWon = Math.max(incomingStats.matchesWon, prevStats.matchesWon || 0);
          incomingStats.totalKills = Math.max(incomingStats.totalKills, prevStats.totalKills || 0);
          incomingStats.highestCombo = Math.max(incomingStats.highestCombo, prevStats.highestCombo || 0);
          incomingStats.totalDamageDealt = Math.max(incomingStats.totalDamageDealt, prevStats.totalDamageDealt || 0);
          incomingStats.totalCrits = Math.max(incomingStats.totalCrits, prevStats.totalCrits || 0);
          incomingStats.totalCoinsEarned = Math.max(incomingStats.totalCoinsEarned, prevStats.totalCoinsEarned || 0);
          incomingStats.expertWins = Math.max(incomingStats.expertWins ?? 0, prevStats.expertWins || 0);
          incomingStats.bossExpertWins = Math.max(incomingStats.bossExpertWins ?? 0, prevStats.bossExpertWins || 0);
          // Online counters are server-authoritative to prevent ticket farming via sync_push
          incomingStats.onlineMatchesPlayed = prevStats.onlineMatchesPlayed || 0;
          incomingStats.onlineWins = prevStats.onlineWins || 0;
          incomingStats.onlineWinStreak = prevStats.onlineWinStreak || 0;
          incomingStats.onlineBestWinStreak = prevStats.onlineBestWinStreak || 0;
          const mergedExpert: Record<string, number> = { ...(prevStats.expertWinsByChar || {}) };
          for (const [cid, n] of Object.entries(incomingStats.expertWinsByChar || {})) {
            mergedExpert[cid] = Math.max(Number(n) || 0, mergedExpert[cid] || 0);
          }
          incomingStats.expertWinsByChar = mergedExpert;
        }
        me.stats = incomingStats;
        me.highestCombo = Math.max(me.highestCombo, incomingStats.highestCombo);
      }
      if (Array.isArray(p.unlockedAchievements)) {
        for (const a of p.unlockedAchievements) {
          if (typeof a === 'string' && !me.unlockedAchievements.includes(a)) {
            const def = ACHIEVEMENTS.find((d) => d.id === a);
            if (
              def &&
              !def.titleRewardId &&
              !def.cosmeticRewardId &&
              !def.exclusiveReward &&
              def.category !== 'collection' &&
              def.category !== 'online'
            ) {
              me.unlockedAchievements.push(a);
            }
          }
        }
        me.stats.unlockedAchievements = [...me.unlockedAchievements];
      }
      ensureUserPeriodKeys(me, Date.now());
      applyCollectionAchievementsToUser(me);
      scheduleSave();
      ack?.({ ok: true, cloudProfile: toCloudProfileSyncData(me) });
    });

    socket.on('profile:get_public', (payload: unknown, ack?: (res: AckResult) => void) => {
      if (!checkSlidingLimit(`pub_prof:${socket.id}`, 35, 60000)) {
        ack?.({ ok: false, error: 'Thao tác quá nhanh.' });
        return;
      }
      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const targetUserId = typeof p.userId === 'string' ? p.userId.trim() : '';
      const targetUsername = typeof p.username === 'string' ? p.username.trim() : '';
      const target = targetUserId ? getUserById(targetUserId) : targetUsername ? getUserByUsername(targetUsername) : null;
      if (!target) {
        ack?.({ ok: false, error: 'Không tìm thấy hồ sơ người chơi.' });
        return;
      }
      const me = getAuthedUser(socket);
      const isFriend = Boolean(me && target.friends.includes(me.id));
      ack?.({ ok: true, publicProfile: toPublicPlayerProfile(target, me?.id === target.id, isFriend) });
    });

    socket.on('profile:update_settings', (payload: unknown, ack?: (res: AckResult) => void) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: 'Vui lòng đăng nhập để lưu hồ sơ.' });
        return;
      }
      if (!checkSlidingLimit(`prof_upd:${me.id}`, 25, 60000)) {
        ack?.({ ok: false, error: 'Thao tác quá nhanh.' });
        return;
      }
      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      if (
        p.profileVisibility === 'public' ||
        p.profileVisibility === 'friends' ||
        p.profileVisibility === 'private'
      ) {
        me.profileVisibility = p.profileVisibility;
        me.profileHidden = p.profileVisibility !== 'public';
      } else if (typeof p.profileHidden === 'boolean') {
        me.profileHidden = p.profileHidden;
        me.profileVisibility = p.profileHidden ? 'private' : 'public';
      }
      if (typeof p.equippedTitle === 'string') {
        const nextTitle = p.equippedTitle.trim();
        if (nextTitle === '' || me.unlockedTitles.includes(nextTitle)) {
          me.equippedTitle = nextTitle;
        } else {
          ack?.({ ok: false, error: 'Bạn chưa mở khóa danh hiệu này.' });
          return;
        }
      }
      if (Array.isArray(p.showcaseSkins)) {
        me.showcaseSkins = sanitizeShowcaseSkins(p.showcaseSkins, me.ownedSkins);
      }
      scheduleSave();
      ack?.({ ok: true, cloudProfile: toCloudProfileSyncData(me), publicProfile: toPublicPlayerProfile(me, true) });
    });

    // Server-wide Leaderboards (logged-in accounts & verified match records only)
    socket.on('leaderboard:get', (payload: unknown, ack?: (res: AckResult) => void) => {
      if (!checkSlidingLimit(`lb:${socket.id}`, 35, 60000)) {
        ack?.({ ok: false, error: 'Tải bảng xếp hạng quá nhanh.' });
        return;
      }
      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const cat = p.category;
      const per = p.period;
      const category: LeaderboardCategory =
        cat === 'rank' || cat === 'wins' || cat === 'raid_speed' || cat === 'combo' || cat === 'achievements'
          ? cat
          : 'rank';
      const period: LeaderboardPeriod = per === 'week' || per === 'season' || per === 'all' ? per : 'all';
      ack?.({ ok: true, entries: getLeaderboardEntries(category, period) });
    });

    // Truy Nã (Bounty System) & Leo Tháp (Tower Mode) Rewards
    socket.on('bounty:list', (_payload: unknown, ack?: (res: AckResult) => void) => {
      if (!checkSlidingLimit(`bounty_list:${socket.id}`, 35, 60000)) {
        ack?.({ ok: false, error: 'Tải danh sách truy nã quá nhanh.' });
        return;
      }
      ack?.({ ok: true, bounties: getBountyEntries() });
    });

    socket.on('bounty:place', (payload: unknown, ack?: (res: AckResult) => void) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: 'Cần đăng nhập để treo thưởng.' });
        return;
      }
      if (!checkSlidingLimit(`bounty_place:${me.id}`, 15, 60000)) {
        ack?.({ ok: false, error: 'Thao tác quá nhanh.' });
        return;
      }
      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const targetUserId = typeof p.targetUserId === 'string' ? p.targetUserId : '';
      const amount = Number(p.amount ?? 0);
      const res = placeBountyOnUser(me, targetUserId, amount);
      if (!res.ok) {
        ack?.({ ok: false, error: res.error });
        return;
      }
      io.emit('social:notice', {
        type: 'warn',
        text: `${me.username} vừa treo thưởng +${Math.floor(amount)} Xu lên đầu ${res.targetUsername}! (Tổng: ${res.targetBounty} Xu)`,
      });
      ack?.({ ok: true, coins: res.coins, targetBounty: res.targetBounty, cloudProfile: toCloudProfileSyncData(me) });
    });

    socket.on('tower:claim_reward', (payload: unknown, ack?: (res: AckResult) => void) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: 'Cần đăng nhập.' });
        return;
      }
      if (!checkSlidingLimit(`tower_claim:${me.id}`, 6, 60000)) {
        ack?.({ ok: false, error: 'Nhận thưởng quá nhanh.' });
        return;
      }
      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const floor = Math.max(0, Math.min(10, Math.floor(Number(p.highestClearedFloor ?? 0))));
      const rawDiff = p.difficulty;
      const diff: 'easy' | 'normal' | 'hard' | 'expert' =
        rawDiff === 'easy' || rawDiff === 'hard' || rawDiff === 'expert' ? rawDiff : 'normal';
      const reward = grantTowerClearedReward(me, floor, diff);
      ack?.({ ok: true, reward, cloudProfile: toCloudProfileSyncData(me) });
    });

    socket.on('tower:pay_entry', (_payload: unknown, ack?: (res: AckResult) => void) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: 'Cần đăng nhập.' });
        return;
      }
      if (!checkSlidingLimit(`tower_pay:${me.id}`, 8, 60000)) {
        ack?.({ ok: false, error: 'Thao tác quá nhanh, vui lòng thử lại sau.' });
        return;
      }
      if (!canClimbTowerToday(me.towerDaily)) {
        ack?.({
          ok: false,
          error: `Bạn đã hết lượt Leo Tháp hôm nay (${TOWER_DAILY_LIMIT}/${TOWER_DAILY_LIMIT})! Hãy quay lại vào ngày mai.`,
        });
        return;
      }
      const res = chargeTowerEntryFee(me, TOWER_ENTRY_FEE_COINS);
      if (!res.ok) {
        ack?.({
          ok: false,
          error: `Bạn không đủ ${TOWER_ENTRY_FEE_COINS.toLocaleString()} Xu phí tham gia Leo Tháp!`,
        });
        return;
      }
      me.towerDaily = consumeTowerAttempt(me.towerDaily);
      scheduleSave();
      ack?.({ ok: true, coins: res.coins, cloudProfile: toCloudProfileSyncData(me) });
    });

    socket.on('weekly_challenge:get', (_payload: unknown, ack?: (res: AckResult) => void) => {
      if (!checkSlidingLimit(`weekly_get:${socket.id}`, 35, 60000)) {
        ack?.({ ok: false, error: 'Tải bảng thử thách tuần quá nhanh.' });
        return;
      }
      const me = getAuthedUser(socket);
      ack?.({
        ok: true,
        state: getWeeklyChallengeState(me?.id),
      });
    });

    socket.on('weekly_challenge:submit', (payload: unknown, ack?: (res: AckResult) => void) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: 'Đăng nhập để lưu kỷ lục lên bảng xếp hạng Thử thách tuần!' });
        return;
      }
      if (!checkSlidingLimit(`weekly_submit:${me.id}`, 10, 60000)) {
        ack?.({ ok: false, error: 'Gửi kết quả quá nhanh, vui lòng chờ một chút.' });
        return;
      }
      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const weekKey = typeof p.weekKey === 'string' ? p.weekKey.slice(0, 16) : '';
      const challengeId = typeof p.challengeId === 'string' ? p.challengeId.slice(0, 48) : '';
      const charId = typeof p.charId === 'string' ? p.charId.slice(0, 48) : '';
      const mapId = typeof p.mapId === 'string' ? p.mapId.slice(0, 48) : '';
      const clearTimeMs = Number(p.clearTimeMs ?? 0);
      const res = submitWeeklyChallengeRun(me, {
        weekKey,
        challengeId,
        charId,
        mapId,
        clearTimeMs,
      });
      if (!res.ok) {
        ack?.({ ok: false, error: res.error });
        return;
      }
      if (res.isNewTop1) {
        io.emit('social:notice', {
          type: 'success',
          text: `${me.username} vừa lập KỶ LỤC MỚI TOP 1 Thử Thách Tuần (${formatClearTimeMs(clearTimeMs)})!`,
        });
      }
      ack?.({
        ok: true,
        state: res.state,
        isNewBest: res.isNewBest,
        isNewTop1: res.isNewTop1,
        rewardGranted: res.rewardGranted,
        reward: res.reward,
        cloudProfile: toCloudProfileSyncData(me),
      });
    });

    // Mission Vé Gacha Grant + Server-authoritative Skin Gacha & Equip (clamped 1-8%, non-stackable)
    socket.on('mission:grant_ticket', (payload: unknown, ack?: (res: AckResult) => void) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: 'Cần đăng nhập.' });
        return;
      }
      if (!checkSlidingLimit(`ticket_claim:${me.id}`, 12, 60000)) {
        ack?.({ ok: false, error: 'Nhận vé quá nhanh.' });
        return;
      }
      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const amountRaw = Number(p.tickets ?? 1);
      const tickets = Number.isFinite(amountRaw) ? Math.max(1, Math.min(10, Math.floor(amountRaw))) : 1;
      me.skinTickets = Math.min(999, me.skinTickets + tickets);
      scheduleSave();
      ack?.({ ok: true, skinTickets: me.skinTickets, cloudProfile: toCloudProfileSyncData(me) });
    });

    socket.on('gacha:roll_skin', (payload: unknown, ack?: (res: AckResult) => void) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: 'Vui lòng đăng nhập để quay Gacha Skin!' });
        return;
      }
      if (!checkSlidingLimit(`gacha:${me.id}`, 15, 60000)) {
        ack?.({ ok: false, error: 'Quay Gacha quá nhanh, vui lòng đợi.' });
        return;
      }
      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const count: 1 | 5 | 10 = p.count === 10 ? 10 : p.count === 5 ? 5 : 1;
      const currency: 'tickets' | 'coins' = p.currency === 'coins' ? 'coins' : 'tickets';

      let coinCost = 0;
      if (currency === 'coins') {
        coinCost = getGachaCoinCost(count);
        if (me.coins < coinCost) {
          ack?.({
            ok: false,
            error: `Cần ${coinCost.toLocaleString()} Xu để quay x${count} (hiện có ${me.coins.toLocaleString()} Xu).`,
          });
          return;
        }
        me.coins = Math.max(0, me.coins - coinCost);
      } else {
        if (me.skinTickets < count) {
          ack?.({
            ok: false,
            error: `Cần ${count} Vé Gacha Skin (hiện có ${me.skinTickets}). Làm nhiệm vụ hoặc quay bằng Xu!`,
          });
          return;
        }
        me.skinTickets -= count;
      }

      const gachaResults: { skin: CharacterSkinDef; isNew: boolean; duplicateCoins: number }[] = [];
      let totalRefundCoins = 0;
      let hasUncommonPlusInBatch = false;

      const luckBoostActive = Number(me.activeBoosts?.luckUntil || 0) > Date.now();
      const luckBoostPct = luckBoostActive ? 0.10 : 0;

      for (let i = 0; i < count; i++) {
        const forceUncommonPlus = count === 10 && i === count - 1 && !hasUncommonPlusInBatch;
        const res = rollSkinGachaServer(
          me.ownedSkins,
          me.skinGachaPity,
          me.skinGachaLegendaryPity,
          forceUncommonPlus,
          me.skinGachaMythicalPity || 0,
          luckBoostPct
        );
        const safeBuffs = getResolvedSkinBuffs(res.skin);
        const clampedBuff = clampSkinBuffValue(res.skin.buffValue, res.skin.rarity);
        const safeSkin: CharacterSkinDef = {
          ...res.skin,
          buffValue: clampedBuff,
          buffs: safeBuffs,
        };
        if (safeSkin.rarity !== 'common') {
          hasUncommonPlusInBatch = true;
        }
        me.skinGachaPity = res.nextEpicPity;
        me.skinGachaLegendaryPity = res.nextLegendaryPity;
        me.skinGachaMythicalPity = res.nextMythicalPity;
        const isNew = !res.isDuplicate;
        let duplicateCoins = 0;
        if (isNew) {
          me.ownedSkins.push(safeSkin.id);
        } else {
          duplicateCoins = res.refundCoins || getDuplicateRefundCoins(safeSkin.rarity);
          me.coins += duplicateCoins;
          totalRefundCoins += duplicateCoins;
        }
        if (
          (safeSkin.rarity === 'legendary' ||
            safeSkin.rarity === 'mythical' ||
            me.ownedSkins.length >= 5) &&
          !me.unlockedTitles.includes('title_skin_collector')
        ) {
          me.unlockedTitles.push('title_skin_collector');
        }
        gachaResults.push({ skin: safeSkin, isNew, duplicateCoins });
      }
      ensureUserPeriodKeys(me, Date.now());
      applyCollectionAchievementsToUser(me);
      scheduleSave();
      ack?.({
        ok: true,
        gachaResults,
        coinCost,
        totalRefundCoins,
        skinTickets: me.skinTickets,
        ownedSkins: [...me.ownedSkins],
        cloudProfile: toCloudProfileSyncData(me),
      });
    });

    socket.on('gacha:brag_skin', (payload: unknown, ack?: (res: AckResult) => void) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: 'Cần đăng nhập để khoe skin.' });
        return;
      }
      if (!checkSlidingLimit(`gacha_brag:${me.id}`, 10, 60000)) {
        ack?.({ ok: false, error: 'Bạn khoe hơi nhanh, vui lòng đợi chút.' });
        return;
      }
      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const skinId = typeof p.skinId === 'string' ? p.skinId.trim() : '';
      const def = SKIN_BY_ID.get(skinId);
      if (!def || (def.rarity !== 'legendary' && def.rarity !== 'mythical')) {
        ack?.({ ok: false, error: 'Chỉ có thể khoe skin Legend hoặc Mythical.' });
        return;
      }
      if (!me.ownedSkins.includes(skinId)) {
        ack?.({ ok: false, error: 'Bạn chưa sở hữu skin này.' });
        return;
      }
      const bragPayload: GachaBragPayload = {
        id: crypto.randomUUID().slice(0, 12),
        fromUserId: me.id,
        fromUsername: me.username,
        skinId: def.id,
        skinName: def.name,
        charId: def.charId,
        rarity: def.rarity,
        timestamp: Date.now(),
      };
      const rarityLabel = def.rarity === 'mythical' ? 'MYTHICAL ✨' : 'LEGEND ★';
      let sentCount = 0;
      let queuedCount = 0;
      for (const fid of me.friends) {
        const friendSids = userSockets.get(fid);
        if (friendSids && friendSids.size > 0) {
          for (const sid of friendSids) {
            io.to(sid).emit('social:gacha_brag', bragPayload);
            io.to(sid).emit('social:notice', {
              type: 'success',
              text: `${me.username} vừa khoe skin ${rarityLabel}: ${def.name}!`,
            });
          }
          sentCount += 1;
        } else {
          const friendUser = getUserById(fid);
          if (friendUser) {
            const list = Array.isArray(friendUser.pendingGachaBrags)
              ? [...friendUser.pendingGachaBrags]
              : [];
            if (!list.some((b) => b.fromUserId === me.id && b.skinId === def.id)) {
              list.push(bragPayload);
              if (list.length > 20) list.splice(0, list.length - 20);
              friendUser.pendingGachaBrags = list;
              scheduleSave();
            }
            queuedCount += 1;
          }
        }
      }
      ack?.({
        ok: true,
        message:
          sentCount > 0 || queuedCount > 0
            ? `Đã khoe ${def.name} tới ${sentCount} bạn online${queuedCount > 0 ? ` và lưu cho ${queuedCount} bạn offline (sẽ hiện khi họ vào game)` : ''}!`
            : `Chưa có bạn bè để gửi khoe ${def.name}.`,
      });
    });

    socket.on('skin:equip', (payload: unknown, ack?: (res: AckResult) => void) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: 'Cần đăng nhập để đồng bộ trang bị Skin.' });
        return;
      }
      if (!checkSlidingLimit(`skin_equip:${me.id}`, 30, 60000)) {
        ack?.({ ok: false, error: 'Thao tác quá nhanh.' });
        return;
      }
      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const charId = typeof p.charId === 'string' ? p.charId.trim() : '';
      const skinId = typeof p.skinId === 'string' && p.skinId.trim() ? p.skinId.trim() : null;
      if (!charId) {
        ack?.({ ok: false, error: 'Nhân vật không hợp lệ.' });
        return;
      }
      if (skinId === null) {
        delete me.equippedSkins[charId];
      } else {
        const def = SKIN_BY_ID.get(skinId);
        if (!def || def.charId !== charId) {
          ack?.({ ok: false, error: 'Skin không khớp nhân vật.' });
          return;
        }
        if (!me.ownedSkins.includes(skinId)) {
          ack?.({ ok: false, error: 'Bạn chưa sở hữu Skin này!' });
          return;
        }
        me.equippedSkins[charId] = skinId; // Strictly 1 skin per character
      }
      me.equippedSkins = sanitizeEquippedSkins(me.equippedSkins, me.ownedSkins);
      scheduleSave();
      ack?.({ ok: true, equippedSkins: { ...me.equippedSkins }, cloudProfile: toCloudProfileSyncData(me) });
    });

    socket.on('skin:equip_best', (payload: unknown, ack?: (res: AckResult) => void) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: 'Cần đăng nhập để đồng bộ trang bị Skin.' });
        return;
      }
      if (!checkSlidingLimit(`skin_equip:${me.id}`, 30, 60000)) {
        ack?.({ ok: false, error: 'Thao tác quá nhanh.' });
        return;
      }
      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const onlyCharId = typeof p.charId === 'string' && p.charId.trim() ? p.charId.trim() : undefined;
      const result = computeBestEquippedSkins(me.ownedSkins, me.equippedSkins, onlyCharId);
      me.equippedSkins = result.equipped;
      scheduleSave();
      ack?.({
        ok: true,
        equippedSkins: { ...me.equippedSkins },
        changedCount: result.changedCount,
        cloudProfile: toCloudProfileSyncData(me),
      });
    });

    // Match Verification Token & Validated Solo Bot/Boss/Expert Result Submission
    socket.on('match:issue_token', (_payload: unknown, ack?: (res: AckResult) => void) => {
      if (!checkSlidingLimit(`mtok:${socket.id}`, 20, 60000)) {
        ack?.({ ok: false, error: 'Tạo phiên trận quá nhanh.' });
        return;
      }
      const me = getAuthedUser(socket);
      const token = issueMatchVerificationToken(me?.id);
      ack?.({ ok: true, matchToken: token });
    });

    socket.on('match:submit_result', (payload: unknown, ack?: (res: AckResult) => void) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: 'Cần đăng nhập để ghi nhận Bảng Xếp Hạng.' });
        return;
      }
      if (!checkSlidingLimit(`msubmit:${me.id}`, 15, 60000)) {
        ack?.({ ok: false, error: 'Gửi kết quả quá nhanh.' });
        return;
      }
      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const token = typeof p.matchToken === 'string' ? p.matchToken : '';
      if (!consumeMatchVerificationToken(token, me.id)) {
        ack?.({ ok: false, error: 'Mã xác thực trận đấu không hợp lệ hoặc đã sử dụng.' });
        return;
      }
      const durationSeconds = Number(p.durationSeconds ?? 0);
      const maxCombo = Number(p.maxCombo ?? 0);
      if (!Number.isFinite(durationSeconds) || durationSeconds < 2 || durationSeconds > 3600) {
        ack?.({ ok: false, error: 'Thời gian trận không hợp lệ.' });
        return;
      }
      if (!Number.isFinite(maxCombo) || maxCombo < 0 || maxCombo > 250) {
        ack?.({ ok: false, error: 'Dữ liệu combo không hợp lệ.' });
        return;
      }
      const charId = typeof p.p1CharId === 'string' ? p.p1CharId : 'doraemon';
      const oppCharId = typeof p.p2CharId === 'string' ? p.p2CharId : 'doraemon';
      const mode = typeof p.mode === 'string' ? p.mode : 'vs_bot';
      const botDifficulty = typeof p.botDifficulty === 'string' ? p.botDifficulty : 'normal';
      const won = Boolean(p.won);

      const recorded = recordServerValidatedMatchResult(me, {
        mode,
        botDifficulty,
        totalRounds: Number.isFinite(Number(p.totalRounds))
          ? Math.max(1, Math.min(15, Math.floor(Number(p.totalRounds))))
          : 3,
        charId,
        oppCharId,
        won,
        durationSec: durationSeconds,
        maxCombo,
        p1MinHpPct: typeof p.p1MinHpPct === 'number' ? p.p1MinHpPct : undefined,
        p1WasHit: typeof p.p1WasHit === 'boolean' ? p.p1WasHit : undefined,
        roundPerfectExpert: Boolean(p.roundPerfectExpert),
        roundWonAtLowHp3: Boolean(p.roundWonAtLowHp3),
        bossNoHpLost: Boolean(p.bossNoHpLost),
        coinsAwarded: Number.isFinite(Number(p.coinsEarned))
          ? Math.max(0, Math.min(mode === 'boss' ? 4000 : 1200, Math.floor(Number(p.coinsEarned))))
          : 0,
      });

      emitCloudProfileToUser(me.id);
      ack?.({
        ok: true,
        rankDelta: recorded.rankDelta,
        matchId: recorded.matchId,
        cloudProfile: toCloudProfileSyncData(me),
      });
    });

    socket.on('match:upload_combo_clip', (payload: unknown, ack?: (res: AckResult) => void) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: 'Cần đăng nhập để lưu clip combo.' });
        return;
      }
      if (!checkSlidingLimit(`clip_up:${me.id}`, 12, 60000)) {
        ack?.({ ok: false, error: 'Gửi clip quá nhanh.' });
        return;
      }
      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const matchId = typeof p.matchId === 'string' ? p.matchId.trim() : '';
      if (!matchId || !userHasRecentMatch(me, matchId)) {
        ack?.({ ok: false, error: 'Không tìm thấy trận đấu hợp lệ để gắn clip.' });
        return;
      }
      const saved = saveMatchComboClip(matchId, p.clip);
      if (!saved.ok) {
        ack?.({ ok: false, error: 'Dữ liệu clip combo không hợp lệ hoặc quá lớn.' });
        return;
      }
      ack?.({ ok: true, matchId });
    });

    socket.on('match:get_combo_clip', (payload: unknown, ack?: (res: AckResult) => void) => {
      if (!checkSlidingLimit(`clip_get:${socket.id}`, 40, 60000)) {
        ack?.({ ok: false, error: 'Tải clip quá nhanh.' });
        return;
      }
      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const matchId = typeof p.matchId === 'string' ? p.matchId.trim() : '';
      const targetUserId = typeof p.userId === 'string' ? p.userId.trim() : '';
      if (!matchId) {
        ack?.({ ok: false, error: 'Thiếu mã trận đấu.' });
        return;
      }
      if (targetUserId) {
        const target = getUserById(targetUserId);
        const me = getAuthedUser(socket);
        const isFriend = Boolean(me && target?.friends.includes(me.id));
        const vis: ProfileVisibility = target?.profileVisibility || (target?.profileHidden ? 'private' : 'public');
        if (target && me?.id !== target.id && (vis === 'private' || (vis === 'friends' && !isFriend))) {
          ack?.({ ok: false, error: vis === 'friends' ? 'Hồ sơ này chỉ cho phép bạn bè xem.' : 'Người chơi này đang ẩn hồ sơ.' });
          return;
        }
      }
      const clip = getMatchComboClip(matchId);
      if (!clip) {
        ack?.({ ok: false, error: 'Chưa có clip gần K.O. cho trận đấu này.' });
        return;
      }
      // Always trim profile match video playback to the near-K.O. segment
      const nearKoClip = clip.clipKind === 'near_ko' ? clip : trimClipToNearKo(clip);
      ack?.({ ok: true, comboClip: nearKoClip });
    });

    socket.on('disconnect', () => {
      connectedSockets.delete(socket.id);
      adminSockets.delete(socket.id);
      socketPingMs.delete(socket.id);
      unbindSocketUser(socket);
      broadcastPresenceDebounced();
    });
  });

  function checkRateLimitFallback(sid: string, bucket: string, max: number, winMs: number): boolean {
    return checkSlidingLimit(`${sid}:${bucket}`, max, winMs);
  }
}
