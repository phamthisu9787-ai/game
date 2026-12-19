import crypto from 'crypto';
import type { Server, Socket } from 'socket.io';
import { mergeBossDaily, sanitizeBossDaily } from '../src/game/bossDaily';
import { CHARACTERS } from '../src/game/characters';
import { sanitizeEquippedCosmetic, sanitizeOwnedCosmetics } from '../src/game/cosmetics';
import { syncMissionPeriods } from '../src/game/missions';
import { RANK_BALANCE, getBossWinRankPoints, getBotWinRankPoints } from '../src/game/ranks';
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
  getDuplicateRefundCoins,
  getGachaCoinCost,
  getResolvedSkinBuffs,
  rollSkinGachaServer,
  sanitizeEquippedSkins,
  sanitizeShowcaseSkins,
  SKIN_BY_ID,
} from '../src/game/skins';
import { STARTER_CHARACTER_IDS } from '../src/game/storage';
import type {
  CharacterSkinDef,
  ComboHighlightClip,
  BossDailyState,
  DailyWheelState,
  LeaderboardCategory,
  LeaderboardEntry,
  LeaderboardPeriod,
  MissionState,
  PlayerStats,
  PublicPlayerProfile,
  WhatsNewPayload,
} from '../src/game/types';
import {
  appendDirectMessage,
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
  getAllGiftCodes,
  getAllUsers,
  getDbStorageInfo,
  getDirectMessages,
  getDirectMessageSummary,
  getEventsState,
  getGiftCode,
  getLeaderboardEntries,
  getMatchComboClip,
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
  setCustomWhatsNewEnabled,
  setWhatsNewState,
  setX2CoinBoost,
  toPublicPlayerProfile,
  upsertGiftCode,
  userHasRecentMatch,
  verifyPassword,
} from './db';

export type FriendPresenceStatus = 'offline' | 'online' | 'in_lobby' | 'playing';

export interface RoomInfo {
  code: string;
  roomName: string;
  status: 'waiting' | 'countdown' | 'playing' | 'ended';
  memberCount: number;
  maxPlayers: number;
}

export interface SetupSocialDeps {
  getRoomInfo: (socketId: string) => RoomInfo | null;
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
  equippedVictoryEffect?: string | null;
  equippedModelSwap?: string | null;
  favoriteCharacters: string[];
  showcaseSkins?: string[];
  stats: PlayerStats;
  missions: MissionState;
  redeemedCodes: string[];
  dailyWheel: DailyWheelState;
  bossDaily: BossDailyState;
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
  gachaResults?: { skin: CharacterSkinDef; isNew: boolean; duplicateCoins: number }[];
  coinCost?: number;
  totalRefundCoins?: number;
  skinTickets?: number;
  ownedSkins?: string[];
  equippedSkins?: Record<string, string>;
  rankDelta?: number;
  matchId?: string;
  comboClip?: ComboHighlightClip | null;
  storageInfo?: DbStorageInfo;
  json?: string;
  filename?: string;
}

const USERNAME_REGEX = /^[A-Za-z0-9_]{3,16}$/;
const GIFTCODE_REGEX = /^[A-Za-z0-9_-]{3,32}$/;
const ADMIN_SECRET = 'taodz';
const RESERVED_CODES = new Set([
  'TAODZ',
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

  // Rank Point Calculation (PvP Online, Co-op Raid Boss, Boss/Bot Normal+)
  let rankDelta = 0;
  if (input.isRaid) {
    rankDelta = input.won ? RANK_BALANCE.COOP_RAID_CLEAR_POINTS : -6;
  } else if (mode === 'online_host' || mode === 'online_guest') {
    rankDelta = input.won ? RANK_BALANCE.ONLINE_WIN_POINTS : RANK_BALANCE.ONLINE_LOSS_POINTS;
  } else if (mode === 'boss' && input.won) {
    rankDelta = getBossWinRankPoints(input.botDifficulty, Boolean(input.bossNoHpLost));
  } else if (mode === 'vs_bot' && input.won && input.botDifficulty && input.botDifficulty !== 'easy') {
    rankDelta = getBotWinRankPoints(input.botDifficulty, input.totalRounds);
  }
  if (rankDelta !== 0) {
    user.rankPoints = Math.max(0, user.rankPoints + rankDelta);
    user.periodStats.week.rankPoints = Math.max(0, user.periodStats.week.rankPoints + Math.max(0, rankDelta));
    user.periodStats.season.rankPoints = Math.max(0, user.periodStats.season.rankPoints + Math.max(0, rankDelta));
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
  if (user.rankPoints >= 2600 && !user.unlockedTitles.includes('title_legend')) {
    user.unlockedTitles.push('title_legend');
    newlyUnlockedTitles.push('title_legend');
  }
  if (input.isRaid && input.won && !user.unlockedTitles.includes('title_boss_slayer')) {
    user.unlockedTitles.push('title_boss_slayer');
    newlyUnlockedTitles.push('title_boss_slayer');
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
    const awarded = Math.min(maxAwardCap, Math.floor(input.coinsAwarded));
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

    socket.emit('auth:state', {
      user: { id: user.id, username: user.username },
      cloudProfile: toCloudProfileSyncData(user),
    });
    socket.emit('social:state', buildSocialState(user));
    socket.emit('dm:summary', getDirectMessageSummary(user.id));
    if (wasOffline) {
      notifyFriendsOfUser(user.id);
    }
    void emitDmSummaryToUser;
  };

  const unbindSocketUser = (socket: Socket) => {
    const prevUserId = socketToUserId.get(socket.id);
    socketToUserId.delete(socket.id);
    socketToRawToken.delete(socket.id);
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
    }));
  };

  const emitAdminStateToAdmins = () => {
    if (adminSockets.size === 0) return;
    const payload = {
      users: buildAdminUsers(),
      giftCodes: getAllGiftCodes(),
      events: getEventsState(),
      whatsNew: getWhatsNewState(),
      adminWhatsNewDraft: getAdminCustomWhatsNewDraft(),
      storageInfo: getDbStorageInfo(),
    };
    for (const sid of adminSockets) {
      io.to(sid).emit('admin:state', payload);
    }
  };

  io.on('connection', (socket) => {
    connectedSockets.add(socket.id);
    socket.emit('presence:count', getPresenceStats());
    socket.emit('events:state', getEventsState());
    socket.emit('whatsnew:state', getWhatsNewState());
    broadcastPresenceDebounced();

    // Handshake token auto-login
    const handshakeToken =
      socket.handshake.auth && typeof socket.handshake.auth.token === 'string'
        ? socket.handshake.auth.token.trim()
        : '';

    if (handshakeToken) {
      const matched = findSessionByToken(handshakeToken);
      if (matched) {
        bindSocketUser(socket, matched.user, handshakeToken);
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
      if (!checkSlidingLimit(`login_ip:${ip}`, 20, 60 * 1000)) {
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

      const userKey = username.toLowerCase();
      if (!checkSlidingLimit(`login_user:${userKey}`, 8, 10 * 60 * 1000)) {
        ack?.({
          ok: false,
          error: 'Tài khoản tạm bị giới hạn thử đăng nhập. Vui lòng thử lại sau vài phút.',
        });
        return;
      }

      const user = getUserByUsername(username);
      if (!user) {
        ack?.({ ok: false, error: 'Sai tên đăng nhập hoặc mật khẩu' });
        return;
      }

      const valid = await verifyPassword(password, user.passwordHash);
      if (!valid) {
        ack?.({ ok: false, error: 'Sai tên đăng nhập hoặc mật khẩu' });
        return;
      }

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
      const code = typeof p.code === 'string' ? p.code.trim().toUpperCase() : '';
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
      if (!checkSlidingLimit(`admin_unlock:${ip}`, 15, 10 * 60 * 1000)) {
        ack?.({ ok: false, error: 'Thử quá nhiều lần, vui lòng đợi vài phút.' });
        return;
      }
      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const secret = typeof p.secret === 'string' ? p.secret.trim() : '';
      if (secret !== ADMIN_SECRET) {
        ack?.({ ok: false, error: 'Mã bí mật không hợp lệ.' });
        return;
      }
      adminSockets.add(socket.id);
      ack?.({
        ok: true,
        users: buildAdminUsers(),
        giftCodes: getAllGiftCodes(),
        events: getEventsState(),
        whatsNew: getWhatsNewState(),
        adminWhatsNewDraft: getAdminCustomWhatsNewDraft(),
        storageInfo: getDbStorageInfo(),
      });
    });

    socket.on('admin:state', (_payload: unknown, ack?: (res: AckResult) => void) => {
      if (!adminSockets.has(socket.id)) {
        ack?.({ ok: false, error: 'Chưa xác thực quyền Admin.' });
        return;
      }
      ack?.({
        ok: true,
        users: buildAdminUsers(),
        giftCodes: getAllGiftCodes(),
        events: getEventsState(),
        whatsNew: getWhatsNewState(),
        adminWhatsNewDraft: getAdminCustomWhatsNewDraft(),
        storageInfo: getDbStorageInfo(),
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
      ack?.({ ok: true, message: 'Đã phát thông báo toàn server (4s)!' });
    });

    // Public Player Profiles, Cloud Sync & Privacy Settings
    socket.on('profile:sync_pull', (_payload: unknown, ack?: (res: AckResult) => void) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: 'Chưa đăng nhập.' });
        return;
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
        equippedVictoryEffect?: unknown;
        equippedModelSwap?: unknown;
      };
      if (Array.isArray(rawCos.ownedCosmetics)) {
        me.ownedCosmetics = Array.from(
          new Set([...sanitizeOwnedCosmetics(me.ownedCosmetics), ...sanitizeOwnedCosmetics(rawCos.ownedCosmetics)])
        );
      }
      const ownedCos = sanitizeOwnedCosmetics(me.ownedCosmetics);
      if (rawCos.equippedProfileFrame !== undefined) {
        me.equippedProfileFrame = sanitizeEquippedCosmetic(
          rawCos.equippedProfileFrame,
          ownedCos,
          'profile_frame'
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
        me.equippedModelSwap = sanitizeEquippedCosmetic(
          rawCos.equippedModelSwap,
          ownedCos,
          'model_swap'
        );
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
        me.missions = syncMissionPeriods(p.missions as MissionState);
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
      if (p.stats && typeof p.stats === 'object') {
        const incomingStats = sanitizeUserStats(
          p.stats as Partial<PlayerStats>,
          me.wins,
          me.losses,
          me.highestCombo,
          me.unlockedAchievements
        );
        // Merge achievements safely (allow non-title achievements; title achievements come from server match validation)
        const mergedAch = new Set(me.unlockedAchievements);
        for (const a of incomingStats.unlockedAchievements) {
          const def = ACHIEVEMENTS.find((d) => d.id === a);
          if (def && !def.titleRewardId) {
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
            if (def && !def.titleRewardId) {
              me.unlockedAchievements.push(a);
            }
          }
        }
        me.stats.unlockedAchievements = [...me.unlockedAchievements];
      }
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
      ack?.({ ok: true, publicProfile: toPublicPlayerProfile(target, me?.id === target.id) });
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
      if (typeof p.profileHidden === 'boolean') {
        me.profileHidden = p.profileHidden;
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
      const tickets = Number.isFinite(amountRaw) ? Math.max(1, Math.min(5, Math.floor(amountRaw))) : 1;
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

      for (let i = 0; i < count; i++) {
        const forceUncommonPlus = count === 10 && i === count - 1 && !hasUncommonPlusInBatch;
        const res = rollSkinGachaServer(
          me.ownedSkins,
          me.skinGachaPity,
          me.skinGachaLegendaryPity,
          forceUncommonPlus,
          me.skinGachaMythicalPity || 0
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
            me.ownedSkins.length >= 8) &&
          !me.unlockedTitles.includes('title_skin_collector')
        ) {
          me.unlockedTitles.push('title_skin_collector');
        }
        gachaResults.push({ skin: safeSkin, isNew, duplicateCoins });
      }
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
        if (target && target.profileHidden && me?.id !== target.id) {
          ack?.({ ok: false, error: 'Người chơi này đang ẩn hồ sơ.' });
          return;
        }
      }
      const clip = getMatchComboClip(matchId);
      if (!clip) {
        ack?.({ ok: false, error: 'Chưa có clip Best Combo cho trận đấu này.' });
        return;
      }
      ack?.({ ok: true, comboClip: clip });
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
