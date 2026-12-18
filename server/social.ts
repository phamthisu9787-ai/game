import crypto from 'crypto';
import type { Server, Socket } from 'socket.io';
import { CHARACTERS } from '../src/game/characters';
import { syncMissionPeriods } from '../src/game/missions';
import { RANK_BALANCE } from '../src/game/ranks';
import {
  ACCESSORIES,
  ACHIEVEMENTS,
  MAX_ACCESSORY_LEVEL,
  MAX_CHARACTER_LEVEL,
} from '../src/game/shopData';
import {
  clampSkinBuffValue,
  getDuplicateRefundCoins,
  getGachaCoinCost,
  getResolvedSkinBuffs,
  rollSkinGachaServer,
  sanitizeEquippedSkins,
  SKIN_BY_ID,
} from '../src/game/skins';
import { STARTER_CHARACTER_IDS } from '../src/game/storage';
import type {
  CharacterSkinDef,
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
  DbUser,
  deleteGiftCode,
  deleteSessionByToken,
  ensureUserPeriodKeys,
  findSessionByToken,
  getAccountCount,
  getAllGiftCodes,
  getAllUsers,
  getDirectMessages,
  getDirectMessageSummary,
  getEventsState,
  getGiftCode,
  getLeaderboardEntries,
  getUserById,
  getUserByUsername,
  getWhatsNewState,
  incrementGiftCodeUsage,
  issueMatchVerificationToken,
  markConversationRead,
  sanitizeDailyWheel,
  sanitizeUserStats,
  scheduleSave,
  setWhatsNewState,
  setX2CoinBoost,
  toPublicPlayerProfile,
  upsertGiftCode,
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
  friends: { id: string; username: string; status: FriendPresenceStatus }[];
  incoming: { id: string; username: string }[];
  outgoing: { id: string; username: string }[];
}

export interface AdminUserSummary {
  id: string;
  username: string;
  createdAt: number;
  friendsCount: number;
  status: FriendPresenceStatus;
}

export interface PublicUserDirectoryEntry {
  id: string;
  username: string;
  status: FriendPresenceStatus;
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

const rateBuckets = new Map<string, number[]>();
const inviteCooldowns = new Map<string, number>();

let presenceTimer: ReturnType<typeof setTimeout> | null = null;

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
    unlockedAchievements: [...user.unlockedAchievements],
    fastestRaidMs: user.fastestRaidMs,
    highestCombo: user.highestCombo,
    wins: user.wins,
    losses: user.losses,
    unlockedCharacters: [...user.unlockedCharacters],
    characterLevels: { ...user.characterLevels },
    unlockedAccessories: [...user.unlockedAccessories],
    accessoryLevels: { ...user.accessoryLevels },
    equippedP1Accessories: [...user.equippedP1Accessories],
    equippedP2Accessories: [...user.equippedP2Accessories],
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
    charStats: { ...user.charStats },
    recentMatches: [...user.recentMatches],
  };
}

export interface ServerValidatedMatchInput {
  mode: string;
  botDifficulty?: string;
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
}

export function recordServerValidatedMatchResult(
  user: DbUser,
  input: ServerValidatedMatchInput
): { rankDelta: number; unlockedTitles: string[]; unlockedAchievements: string[] } {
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
    rankDelta = input.botDifficulty === 'expert' ? RANK_BALANCE.EXPERT_BOSS_WIN_POINTS : 16;
  } else if (mode === 'vs_bot' && input.won && input.botDifficulty && input.botDifficulty !== 'easy') {
    rankDelta = input.botDifficulty === 'expert' ? 18 : input.botDifficulty === 'hard' ? 12 : 7;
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
  user.recentMatches.unshift({
    id: crypto.randomUUID().slice(0, 10),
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
    const awarded = Math.min(2500, Math.floor(input.coinsAwarded));
    user.coins = Math.min(9999999, user.coins + awarded);
    user.stats.totalCoinsEarned = Math.min(99999999, (user.stats.totalCoinsEarned || 0) + awarded);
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

  const buildSocialState = (user: DbUser): SocialStatePayload => {
    const friends: SocialStatePayload['friends'] = [];
    for (const fid of user.friends) {
      const fUser = getUserById(fid);
      if (!fUser) continue;
      friends.push({
        id: fUser.id,
        username: fUser.username,
        status: getUserPresenceStatus(fUser.id),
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
    }));
  };

  const emitAdminStateToAdmins = () => {
    if (adminSockets.size === 0) return;
    const payload = {
      users: buildAdminUsers(),
      giftCodes: getAllGiftCodes(),
      events: getEventsState(),
      whatsNew: getWhatsNewState(),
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
      const cleanSections = rawSections.slice(0, 6).map((s) => {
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
      ack?.({ ok: true, whatsNew: updated, message: 'Đã cập nhật bảng Có Gì Mới!' });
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
        me.unlockedCharacters = Array.from(
          new Set([
            ...STARTER_CHARACTER_IDS,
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
            nextCharLvls[cid] = Math.max(1, Math.min(MAX_CHARACTER_LEVEL, Math.floor(raw)));
          } else {
            nextCharLvls[cid] = Math.max(1, nextCharLvls[cid] || 1);
          }
        }
        me.characterLevels = nextCharLvls;
      }
      if (Array.isArray(p.unlockedAccessories)) {
        me.unlockedAccessories = Array.from(
          new Set(
            p.unlockedAccessories.filter(
              (id): id is string => typeof id === 'string' && VALID_ACC_IDS.has(id)
            )
          )
        );
      }
      if (p.accessoryLevels && typeof p.accessoryLevels === 'object') {
        const nextAccLvls: Record<string, number> = { ...me.accessoryLevels };
        for (const aid of me.unlockedAccessories) {
          const raw = Number((p.accessoryLevels as Record<string, unknown>)[aid]);
          if (Number.isFinite(raw)) {
            nextAccLvls[aid] = Math.max(1, Math.min(MAX_ACCESSORY_LEVEL, Math.floor(raw)));
          } else {
            nextAccLvls[aid] = Math.max(1, nextAccLvls[aid] || 1);
          }
        }
        me.accessoryLevels = nextAccLvls;
      }
      if (Array.isArray(p.equippedP1Accessories)) {
        me.equippedP1Accessories = Array.from(
          new Set(
            p.equippedP1Accessories.filter(
              (id): id is string => typeof id === 'string' && me.unlockedAccessories.includes(id)
            )
          )
        ).slice(0, 2);
      }
      if (Array.isArray(p.equippedP2Accessories)) {
        me.equippedP2Accessories = Array.from(
          new Set(
            p.equippedP2Accessories.filter(
              (id): id is string => typeof id === 'string' && me.unlockedAccessories.includes(id)
            )
          )
        ).slice(0, 2);
      }
      if (p.equippedSkins && typeof p.equippedSkins === 'object') {
        me.equippedSkins = sanitizeEquippedSkins(p.equippedSkins, me.ownedSkins);
      }
      if (p.missions && typeof p.missions === 'object') {
        me.missions = syncMissionPeriods(p.missions as MissionState);
      }
      if (Array.isArray(p.redeemedCodes)) {
        me.redeemedCodes = Array.from(
          new Set(
            p.redeemedCodes
              .filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
              .map((c) => c.trim().slice(0, 64))
          )
        ).slice(0, 100);
      }
      if (p.dailyWheel && typeof p.dailyWheel === 'object') {
        me.dailyWheel = sanitizeDailyWheel(p.dailyWheel as Partial<DailyWheelState>);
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
          forceUncommonPlus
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
          (safeSkin.rarity === 'legendary' || me.ownedSkins.length >= 8) &&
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
        coinsAwarded: Number.isFinite(Number(p.coinsEarned)) ? Math.max(0, Math.min(800, Number(p.coinsEarned))) : 0,
      });

      ack?.({
        ok: true,
        rankDelta: recorded.rankDelta,
        cloudProfile: toCloudProfileSyncData(me),
      });
    });

    socket.on('disconnect', () => {
      connectedSockets.delete(socket.id);
      adminSockets.delete(socket.id);
      unbindSocketUser(socket);
      broadcastPresenceDebounced();
    });
  });

  function checkRateLimitFallback(sid: string, bucket: string, max: number, winMs: number): boolean {
    return checkSlidingLimit(`${sid}:${bucket}`, max, winMs);
  }
}
