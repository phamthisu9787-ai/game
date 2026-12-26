import express from 'express';
import http from 'http';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Server } from 'socket.io';
import type { Socket } from 'socket.io';
import {
  chargeTowerEntryFee,
  consumeMatchVerificationToken,
  getUserById,
  issueMatchVerificationToken,
  loadDb,
  resolveOnlineBountyAfterMatch,
  scheduleSave,
} from './server/db';
import {
  emitCloudProfileToUser,
  getAuthenticatedUserBySocketId,
  getPresenceStats,
  recordServerValidatedMatchResult,
  setupSocial,
  updateSocketPing,
} from './server/social';
import { BOSS_DAILY_LIMIT, canFightBossToday, consumeBossAttempt } from './src/game/bossDaily';
import { TOWER_DAILY_LIMIT, canClimbTowerToday, consumeTowerAttempt } from './src/game/towerDaily';
import { CHARACTERS } from './src/game/characters';
import { GameEngine } from './src/game/engine';
import { MAPS } from './src/game/maps';
import { SKIN_BY_ID } from './src/game/skins';
import { createDefaultSaveWithSettings, DEFAULT_SETTINGS } from './src/game/storage';
import { computeRaidRewardShares, RAID_BALANCE, RAID_BOSS_ID } from './src/game/raidBoss';
import { RANK_BALANCE } from './src/game/ranks';
import { ACCESSORIES, MAX_ACCESSORY_SLOTS } from './src/game/shopData';
import {
  getTowerFloorDifficulty,
  getTowerFloorReward,
  isTowerBossFloor,
  rollRandomTowerMapId,
  TOWER_ENTRY_FEE_COINS,
  TOWER_ROUND_TIME_SEC,
  TOWER_TOTAL_FLOORS,
  type TowerDifficulty,
} from './src/game/tower';
import {
  decodeInputPacketBinary,
  encodeSnapshotBinary,
  encodeSnapshotMetaPacket,
} from './src/game/systems/netCodec';
import type { MatchConfig, MatchResult, NetBattleSnapshot, TeamFighterConfig } from './src/game/types';

type WeatherType =
  | 'sunny'
  | 'rain'
  | 'thunderstorm'
  | 'snow'
  | 'blizzard'
  | 'fog'
  | 'sandstorm'
  | 'heatwave';

type OnlineVariant = 'standard' | 'raid_boss' | 'tower';
type OnlineTeamSize = 1 | 2 | 3 | 4;
type OnlineTeamSlot = 0 | 1 | 'spectator';
type RoomVisibility = 'public' | 'private';
type OnlineRole = 'host' | 'guest' | 'spectator';
type ControlAction =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'attack'
  | 'skill1'
  | 'skill2'
  | 'skill3'
  | 'block'
  | 'dash'
  | 'rage'
  | 'burst';

interface RoomPlayerInternal {
  id: string;
  userId?: string;
  role: OnlineRole;
  team: OnlineTeamSlot;
  socketId: string;
  token: string;
  name: string;
  characterId: string;
  characterLevel: number;
  skinId: string | null;
  victoryEffectId: string | null;
  accessories: string[];
  accessoryLevels: Record<string, number>;
  ready: boolean;
  connected: boolean;
  wins: number;
  pingMs: number | null;
  jitterMs: number | null;
  disconnectTimer: ReturnType<typeof setTimeout> | null;
}

interface RoomRules {
  variant: OnlineVariant;
  queueMode: 'unranked' | 'ranked';
  teamSize: OnlineTeamSize;
  mapId: string;
  roundTime: number;
  totalRounds: number;
  weather: WeatherType | 'random';
  dynamicWeather: boolean;
  rageEnabled: boolean;
  weatherEffectsEnabled: boolean;
  towerFloor?: number;
  towerDifficulty?: TowerDifficulty;
}

interface ServerChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderRole: OnlineRole;
  senderTeam: OnlineTeamSlot;
  text: string;
  timestamp: number;
}

interface RoomInternal {
  code: string;
  roomName: string;
  visibility: RoomVisibility;
  maxPlayers: number;
  autoRotateWinner: boolean;
  status: 'waiting' | 'countdown' | 'playing' | 'ended';
  countdownSeconds: number;
  countdownTimer: ReturnType<typeof setInterval> | null;
  host: RoomPlayerInternal;
  members: RoomPlayerInternal[];
  activeChallengerId: string | null;
  rules: RoomRules;
  expiresAt: number;
  lastActivityAt: number;
  lastInputSeqByMember: Map<string, number>;
  lastSnapshotTick: number;
  lastSnapshot: unknown | null;
  chatHistory: ServerChatMessage[];
  activeMatchToken?: string;
  matchStartedAt?: number;
  lastPingBroadcastAt?: number;
  towerEntryPaid?: boolean;
  towerRageByPlayer?: Record<string, number>;
  simEngine: GameEngine | null;
}

const isDevRuntime = process.argv.includes('--dev');
const PORT = isDevRuntime
  ? Number(process.env.PORT || 3000) || 3000
  : Number(process.env.PORT || process.env.SERVER_PORT || 25571) || 25571;
const ROOM_IDLE_TTL_MS = 15 * 60 * 1000;
const RECONNECT_GRACE_MS = 20 * 1000;

const ALLOWED_CHARS = new Set(CHARACTERS.filter((c) => c.id !== RAID_BOSS_ID).map((c) => c.id));

const ALLOWED_ACCESSORIES = new Set(ACCESSORIES.map((a) => a.id));

const ALLOWED_MAPS = new Set(MAPS.filter((m) => m.id !== 'practice_arena').map((m) => m.id));

const ALLOWED_WEATHERS = new Set([
  'random',
  'sunny',
  'rain',
  'thunderstorm',
  'snow',
  'blizzard',
  'fog',
  'sandstorm',
  'heatwave',
]);

const ALLOWED_VARIANTS = new Set<OnlineVariant>([
  'standard',
  'raid_boss',
  'tower',
]);

const CONTROL_ACTIONS: ControlAction[] = [
  'up',
  'down',
  'left',
  'right',
  'attack',
  'skill1',
  'skill2',
  'skill3',
  'block',
  'dash',
  'rage',
  'burst',
];

interface MatchmakeEntry {
  socketId: string;
  userId?: string;
  name: string;
  queueMode: 'unranked' | 'ranked';
  rankPoints: number;
  characterId: string;
  characterLevel: number;
  skinId: string | null;
  victoryEffectId: string | null;
  accessories: string[];
  accessoryLevels: Record<string, number>;
  joinedAt: number;
}

const rooms = new Map<string, RoomInternal>();
const socketToRoom = new Map<string, { code: string; memberId: string }>();
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
const matchmakingQueue = new Map<string, MatchmakeEntry>();

function checkRateLimit(socketId: string, bucket: string, maxCount: number, windowMs: number): boolean {
  const key = `${socketId}:${bucket}`;
  const now = Date.now();
  const entry = rateBuckets.get(key);
  if (!entry || now >= entry.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxCount) {
    return false;
  }
  entry.count += 1;
  return true;
}

function clearSocketRates(socketId: string): void {
  const prefix = `${socketId}:`;
  for (const key of rateBuckets.keys()) {
    if (key.startsWith(prefix)) {
      rateBuckets.delete(key);
    }
  }
}

function sanitizeName(raw: unknown, fallback: string, maxLen = 20): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[<>"'`\x00-\x1F\x7F]/g, '').trim().slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : fallback;
}

function normalizeNameKey(name: string): string {
  return name.trim().toLowerCase();
}

function hasDuplicateRoomName(
  room: RoomInternal,
  rawName: string,
  excludeMemberId?: string
): boolean {
  const key = normalizeNameKey(rawName);
  if (!key) return false;
  for (const p of [room.host, ...room.members]) {
    if (excludeMemberId && p.id === excludeMemberId) continue;
    if (normalizeNameKey(p.name) === key) {
      return true;
    }
  }
  return false;
}

function sanitizeCharId(raw: unknown): string {
  return typeof raw === 'string' && ALLOWED_CHARS.has(raw) ? raw : 'doraemon';
}

function sanitizeCharLevel(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.min(3, Math.floor(n)));
}

function sanitizeVerifiedSkin(
  socketId: string,
  characterId: string,
  rawSkinId: unknown
): { userId?: string; skinId: string | null } {
  const authed = getAuthenticatedUserBySocketId(socketId);
  if (typeof rawSkinId === 'string' && rawSkinId.trim()) {
    const cleanSkin = rawSkinId.trim();
    const def = SKIN_BY_ID.get(cleanSkin);
    if (def && def.charId === characterId && authed && authed.ownedSkins.includes(cleanSkin)) {
      return { userId: authed.id, skinId: cleanSkin };
    }
  }
  return { userId: authed?.id, skinId: null };
}

function sanitizeVictoryEffect(socketId: string, rawId: unknown): string | null {
  const authed = getAuthenticatedUserBySocketId(socketId);
  if (typeof rawId === 'string' && rawId.trim().startsWith('vic_')) {
    return rawId.trim().slice(0, 48);
  }
  if (authed?.equippedVictoryEffect) {
    return authed.equippedVictoryEffect;
  }
  return null;
}

function sanitizeVisibility(raw: unknown, fallback: RoomVisibility = 'private'): RoomVisibility {
  return raw === 'public' || raw === 'private' ? raw : fallback;
}

function sanitizeMaxPlayers(raw: unknown, fallback = 8): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(2, Math.min(12, Math.floor(n)));
}

function sanitizeTeamSize(raw: unknown, fallback: OnlineTeamSize = 1): OnlineTeamSize {
  const n = Number(raw);
  if (n === 1 || n === 2 || n === 3 || n === 4) return n;
  return fallback;
}

function sanitizeAccessories(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && ALLOWED_ACCESSORIES.has(item) && !out.includes(item)) {
      out.push(item);
      if (out.length >= MAX_ACCESSORY_SLOTS) break;
    }
  }
  return out;
}

function sanitizeAccLevels(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!ALLOWED_ACCESSORIES.has(k)) continue;
    const n = Number(v);
    if (Number.isFinite(n)) {
      out[k] = Math.max(1, Math.min(10, Math.floor(n)));
    }
  }
  return out;
}

function sanitizeRules(raw: unknown, prev?: RoomRules): RoomRules {
  const base: RoomRules = prev || {
    variant: 'standard',
    queueMode: 'unranked',
    teamSize: 1,
    mapId: 'city',
    roundTime: 90,
    totalRounds: 3,
    weather: 'random',
    dynamicWeather: true,
    rageEnabled: true,
    weatherEffectsEnabled: true,
  };
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Record<string, unknown>;
  const variant =
    typeof r.variant === 'string' && ALLOWED_VARIANTS.has(r.variant as OnlineVariant)
      ? (r.variant as OnlineVariant)
      : base.variant;
  const isCoop = variant === 'raid_boss' || variant === 'tower';
  const queueMode: 'unranked' | 'ranked' =
    isCoop
      ? 'unranked'
      : r.queueMode === 'ranked' || r.queueMode === 'unranked'
        ? r.queueMode
        : base.queueMode;
  const teamSize = isCoop ? 4 : sanitizeTeamSize(r.teamSize, base.teamSize);
  const mapId =
    variant === 'tower'
      ? (Array.from(ALLOWED_MAPS)[Math.floor(Math.random() * ALLOWED_MAPS.size)] || 'colosseum')
      : typeof r.mapId === 'string' && ALLOWED_MAPS.has(r.mapId)
        ? r.mapId
        : base.mapId;
  const roundTime =
    variant === 'tower'
      ? TOWER_ROUND_TIME_SEC
      : variant === 'raid_boss'
        ? 0
        : [0, 60, 90, 120, 180, 300].includes(Number(r.roundTime))
          ? Number(r.roundTime)
          : base.roundTime;
  const parsedRounds = Math.floor(Number(r.totalRounds));
  const totalRounds =
    isCoop
      ? 1
      : Number.isFinite(parsedRounds) && parsedRounds >= 1 && parsedRounds <= 15
        ? parsedRounds
        : base.totalRounds;
  const weather =
    typeof r.weather === 'string' && ALLOWED_WEATHERS.has(r.weather)
      ? (r.weather as WeatherType | 'random')
      : base.weather;
  const rawTowerFloor = Math.floor(Number(r.towerFloor));
  const towerFloor =
    variant === 'tower'
      ? Number.isFinite(rawTowerFloor) && rawTowerFloor >= 1 && rawTowerFloor <= TOWER_TOTAL_FLOORS
        ? rawTowerFloor
        : base.towerFloor && base.towerFloor >= 1 && base.towerFloor <= TOWER_TOTAL_FLOORS
          ? base.towerFloor
          : 1
      : undefined;
  const rawTowerDiff = r.towerDifficulty;
  const towerDifficulty: TowerDifficulty | undefined =
    variant === 'tower'
      ? rawTowerDiff === 'easy' ||
        rawTowerDiff === 'normal' ||
        rawTowerDiff === 'hard' ||
        rawTowerDiff === 'expert'
        ? rawTowerDiff
        : base.towerDifficulty || 'normal'
      : undefined;

  return {
    variant,
    queueMode,
    teamSize,
    mapId,
    roundTime,
    totalRounds,
    weather,
    dynamicWeather: typeof r.dynamicWeather === 'boolean' ? r.dynamicWeather : base.dynamicWeather,
    rageEnabled: typeof r.rageEnabled === 'boolean' ? r.rageEnabled : base.rageEnabled,
    weatherEffectsEnabled:
      typeof r.weatherEffectsEnabled === 'boolean'
        ? r.weatherEffectsEnabled
        : base.weatherEffectsEnabled,
    ...(variant === 'tower' ? { towerFloor, towerDifficulty } : {}),
  };
}

function generateRoomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 24; attempt++) {
    let code = '';
    const bytes = crypto.randomBytes(6);
    for (let i = 0; i < 6; i++) {
      code += alphabet[bytes[i] % alphabet.length];
    }
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function getTeams(room: RoomInternal): {
  teamRed: RoomPlayerInternal[];
  teamBlue: RoomPlayerInternal[];
} {
  const teamRed: RoomPlayerInternal[] = [];
  const teamBlue: RoomPlayerInternal[] = [];
  const isRaid = room.rules.variant === 'raid_boss' || room.rules.variant === 'tower';
  const cap = isRaid ? 4 : room.rules.teamSize;

  if (isRaid) {
    room.host.team = 0;
  } else if (room.host.team !== 0 && room.host.team !== 1) {
    room.host.team = 0;
  }

  const allPlayers = [room.host, ...room.members];
  const seenIds = new Set<string>();
  const seenUserIds = new Set<string>();
  for (const p of allPlayers) {
    if (seenIds.has(p.id)) {
      p.team = 'spectator';
      continue;
    }
    if (p.userId && seenUserIds.has(p.userId)) {
      p.team = 'spectator';
      continue;
    }
    seenIds.add(p.id);
    if (p.userId) seenUserIds.add(p.userId);

    if (isRaid) {
      if (p.team === 1) {
        p.team = teamRed.length < cap ? 0 : 'spectator';
      }
      if (p.team === 0 && teamRed.length < cap) {
        teamRed.push(p);
      } else if (p.id === room.host.id) {
        p.team = 0;
        teamRed.push(p);
      } else {
        p.team = 'spectator';
      }
    } else if (p.team === 0 && teamRed.length < cap) {
      teamRed.push(p);
    } else if (p.team === 1 && teamBlue.length < cap) {
      teamBlue.push(p);
    } else if (p.id === room.host.id) {
      if (teamRed.length < cap) {
        p.team = 0;
        teamRed.push(p);
      } else {
        p.team = 1;
        teamBlue.push(p);
      }
    } else {
      p.team = 'spectator';
    }
  }

  return { teamRed, teamBlue };
}

function syncRoles(room: RoomInternal): RoomPlayerInternal | null {
  const isCoopSync = room.rules.variant === 'raid_boss' || room.rules.variant === 'tower';
  if (!isCoopSync && room.rules.teamSize === 1 && room.members.length > 0) {
    const { teamBlue } = getTeams(room);
    if (teamBlue.length === 0) {
      const candidate =
        room.members.find((m) => m.id === room.activeChallengerId && m.team !== 0) ||
        room.members.find((m) => m.connected && m.team !== 0) ||
        room.members.find((m) => m.team !== 0) ||
        null;
      if (candidate) {
        candidate.team = 1;
      }
    }
  }

  const { teamRed, teamBlue } = getTeams(room);
  room.host.role = 'host';
  room.host.ready = true;

  for (const m of room.members) {
    m.role = m.team === 0 || m.team === 1 ? 'guest' : 'spectator';
  }

  const primaryOpponent =
    isCoopSync
      ? teamRed.find((m) => m.id !== room.host.id) || null
      : room.host.team === 0
        ? teamBlue[0] || null
        : teamRed[0] || null;
  room.activeChallengerId = primaryOpponent ? primaryOpponent.id : null;
  return primaryOpponent;
}

function findPlayerInRoom(room: RoomInternal, memberId: string): RoomPlayerInternal | null {
  if (room.host.id === memberId) return room.host;
  return room.members.find((m) => m.id === memberId) || null;
}

function toPublicPlayer(p: RoomPlayerInternal) {
  return {
    id: p.id,
    userId: p.userId,
    role: p.role,
    team: p.team,
    name: p.name,
    characterId: p.characterId,
    characterLevel: p.characterLevel,
    skinId: p.skinId,
    victoryEffectId: p.victoryEffectId,
    accessories: p.accessories,
    accessoryLevels: p.accessoryLevels,
    ready: p.ready,
    connected: p.connected,
    wins: p.wins,
    pingMs: p.pingMs ?? null,
    jitterMs: p.jitterMs ?? null,
  };
}

function toPublicRoom(room: RoomInternal) {
  const activeGuest = syncRoles(room);
  const { teamRed, teamBlue } = getTeams(room);
  return {
    code: room.code,
    roomName: room.roomName,
    visibility: room.visibility,
    maxPlayers: room.maxPlayers,
    status: room.status,
    countdownSeconds: room.countdownSeconds,
    host: toPublicPlayer(room.host),
    guest: activeGuest ? toPublicPlayer(activeGuest) : null,
    teamRed: teamRed.map(toPublicPlayer),
    teamBlue: teamBlue.map(toPublicPlayer),
    members: room.members.map(toPublicPlayer),
    activeChallengerId: room.activeChallengerId,
    autoRotateWinner: room.autoRotateWinner,
    rules: room.rules,
    expiresAt: room.expiresAt,
  };
}

function getPublicRoomList() {
  const now = Date.now();
  const list = [];
  for (const room of rooms.values()) {
    if (room.visibility !== 'public') continue;
    if (now > room.expiresAt) continue;
    list.push({
      code: room.code,
      roomName: room.roomName,
      hostName: room.host.name,
      hostPingMs: room.host.pingMs ?? null,
      hostJitterMs: room.host.jitterMs ?? null,
      status: room.status,
      memberCount: 1 + room.members.length,
      maxPlayers: room.maxPlayers,
      teamSize: room.rules.teamSize,
      variant: room.rules.variant,
      queueMode: room.rules.queueMode,
      mapId: room.rules.mapId,
    });
  }
  list.sort((a, b) => {
    const aWait = a.status === 'waiting' ? 0 : 1;
    const bWait = b.status === 'waiting' ? 0 : 1;
    if (aWait !== bWait) return aWait - bWait;
    return b.memberCount - a.memberCount;
  });
  return list;
}

function broadcastPublicRooms(io: Server): void {
  io.emit('room:public_list', getPublicRoomList());
}

function touchRoom(room: RoomInternal): void {
  const now = Date.now();
  room.lastActivityAt = now;
  room.expiresAt = now + ROOM_IDLE_TTL_MS;
}

function cancelCountdown(room: RoomInternal): void {
  if (room.countdownTimer) {
    clearInterval(room.countdownTimer);
    room.countdownTimer = null;
  }
  if (room.status === 'countdown') {
    room.status = 'waiting';
    room.countdownSeconds = 0;
  }
}

function stopRoomSimulation(room: RoomInternal): void {
  if (room.simEngine) {
    try {
      room.simEngine.destroy();
    } catch {
      // Ignore cleanup errors
    }
    room.simEngine = null;
  }
}

function handleServerMatchOver(io: Server, room: RoomInternal, result: MatchResult): void {
  if (room.status !== 'playing') return;

  const finalEngine = room.simEngine;
  if (finalEngine) {
    try {
      const finalSnap = finalEngine.exportNetSnapshot();
      room.lastSnapshotTick = finalSnap.tick;
      room.lastSnapshot = finalSnap;
      io.to(room.code).emit('battle:bin', encodeSnapshotBinary(finalSnap));
      io.to(room.code).emit('battle:meta', encodeSnapshotMetaPacket(finalSnap));
    } catch {
      // Ignore snapshot export error on shutdown
    }
  }
  stopRoomSimulation(room);

  const { teamRed, teamBlue } = getTeams(room);
  const winTeam =
    result.winnerTeam === 0 || result.winnerTeam === 1
      ? result.winnerTeam
      : result.winner === 'p1'
        ? 0
        : result.winner === 'p2'
          ? 1
          : null;

  if (winTeam === 0) {
    for (const player of teamRed) player.wins += 1;
  } else if (winTeam === 1) {
    for (const player of teamBlue) player.wins += 1;
  }

  const tokenValid = room.activeMatchToken
    ? consumeMatchVerificationToken(room.activeMatchToken)
    : false;
  room.activeMatchToken = undefined;

  const serverDurationMs = Math.max(2000, Date.now() - (room.matchStartedAt || Date.now()));
  const durationSec = Math.max(2, Math.min(3600, Math.round(serverDurationMs / 1000)));
  const isRaid = room.rules.variant === 'raid_boss';
  const sharedMatchId = crypto.randomUUID().slice(0, 10);
  let broadcastPayload: MatchResult = {
    ...result,
    onlineVariant: room.rules.variant,
    matchId: sharedMatchId,
    highlights: undefined,
  };

  if (tokenValid && durationSec >= 3) {
    const fallbackCombo = Number.isFinite(Number(result.p1Stats?.maxCombo))
      ? Math.max(0, Math.min(250, Math.floor(Number(result.p1Stats.maxCombo))))
      : 0;

    if (isRaid) {
      const submittedRaw = Array.isArray(result.raidContributions) ? result.raidContributions : [];
      const raidNoDeaths = Boolean(result.raidNoDeaths);
      let serverShares = undefined;
      if (winTeam === 0 && teamRed.length > 0) {
        const playerCount = Math.max(2, Math.min(4, teamRed.length));
        const basePool =
          RAID_BALANCE.REWARDS.COOP_POOL_BASE +
          (playerCount - 2) * RAID_BALANCE.REWARDS.COOP_POOL_PER_EXTRA_PLAYER;
        const speedBonus = durationSec <= 120 ? 320 : durationSec <= 200 ? 160 : 0;
        const totalPool = Math.min(
          RAID_BALANCE.REWARDS.COOP_POOL_MAX,
          basePool + speedBonus + (raidNoDeaths ? 360 : 0)
        );
        serverShares = computeRaidRewardShares(
          teamRed.map((pl, idx) => {
            const sub = submittedRaw.find((entry) => Number(entry.fighterIndex) === idx);
            return {
              fighterIndex: idx,
              playerName: pl.name,
              userId: pl.userId,
              damageDealt: Math.max(0, Math.min(200000, Number(sub?.damageDealt ?? 0))),
              mechanicScore: Math.max(0, Math.min(20000, Number(sub?.mechanicScore ?? 0))),
              supportScore: Math.max(0, Math.min(20000, Number(sub?.supportScore ?? 0))),
              survived: sub?.survived !== undefined ? Boolean(sub.survived) : true,
            };
          }),
          totalPool,
          RAID_BALANCE.REWARDS.COOP_TICKET_POOL
        );
        broadcastPayload = {
          ...broadcastPayload,
          onlineVariant: 'raid_boss',
          raidContributions: serverShares,
          raidClearTimeMs: serverDurationMs,
        };
      }

      teamRed.forEach((pl, idx) => {
        const authedUser = (pl.userId ? getUserById(pl.userId) : null) || getAuthenticatedUserBySocketId(pl.socketId);
        if (!authedUser) return;
        const shareRow = serverShares?.find((s) => s.fighterIndex === idx);
        recordServerValidatedMatchResult(authedUser, {
          matchId: sharedMatchId,
          mode: pl.id === room.host.id ? 'online_host' : 'online_guest',
          charId: pl.characterId,
          oppCharId: RAID_BOSS_ID,
          won: winTeam === 0,
          durationSec,
          maxCombo: fallbackCombo,
          isRaid: true,
          raidClearTimeMs: winTeam === 0 ? serverDurationMs : undefined,
          raidNoDeaths: winTeam === 0 && raidNoDeaths,
          coinsAwarded: shareRow ? shareRow.coinsAwarded : 0,
          ticketsAwarded: shareRow ? shareRow.ticketsAwarded ?? 0 : 0,
          damageDealt: Number(result.p1Stats?.damageDealt ?? 0),
          blocksLanded: Number(result.p1Stats?.blocksLanded ?? 0),
        });
        emitCloudProfileToUser(authedUser.id);
      });
    } else if (room.rules.variant === 'tower') {
      const currentFloor = Math.max(1, Math.min(TOWER_TOTAL_FLOORS, Math.floor(room.rules.towerFloor || 1)));
      const towerDiff: TowerDifficulty = room.rules.towerDifficulty || 'normal';
      const cleared = winTeam === 0;
      const floorReward = cleared ? getTowerFloorReward(currentFloor, towerDiff) : { coins: 0, skinTickets: 0, rankPoints: 0 };

      teamRed.forEach((pl) => {
        const authedUser = (pl.userId ? getUserById(pl.userId) : null) || getAuthenticatedUserBySocketId(pl.socketId);
        if (!authedUser) return;
        recordServerValidatedMatchResult(authedUser, {
          matchId: sharedMatchId,
          mode: pl.id === room.host.id ? 'online_host' : 'online_guest',
          charId: pl.characterId,
          oppCharId: isTowerBossFloor(currentFloor) ? RAID_BOSS_ID : 'doraemon',
          won: cleared,
          durationSec,
          maxCombo: fallbackCombo,
          queueMode: 'unranked',
          coinsAwarded: cleared ? floorReward.coins : 0,
          ticketsAwarded: cleared ? floorReward.skinTickets : 0,
          damageDealt: Number(result.p1Stats?.damageDealt ?? 0),
          blocksLanded: Number(result.p1Stats?.blocksLanded ?? 0),
        });
        if (cleared && floorReward.rankPoints > 0) {
          authedUser.rankPoints = Math.max(0, (authedUser.rankPoints || 0) + floorReward.rankPoints);
          scheduleSave();
        }
        emitCloudProfileToUser(authedUser.id);
      });

      if (cleared) {
        if (currentFloor >= TOWER_TOTAL_FLOORS) {
          room.rules.towerFloor = 1;
          room.towerEntryPaid = false;
          room.towerRageByPlayer = undefined;
          room.rules.mapId = rollRandomTowerMapId();
          io.to(room.code).emit('social:notice', {
            type: 'success',
            text: `CHINH PHỤC THÁP 10/10! Đội nhận +${floorReward.coins.toLocaleString()} Xu, +${floorReward.skinTickets} Vé, +${floorReward.rankPoints} RP. Tháp đã đặt lại về Tầng 1!`,
          });
        } else {
          const nextFloor = currentFloor + 1;
          const nextRageByPlayer: Record<string, number> = {};
          teamRed.forEach((pl, idx) => {
            const val = result.towerEndRageByTeamIndex?.[idx];
            if (typeof val === 'number' && Number.isFinite(val)) {
              nextRageByPlayer[pl.userId || pl.id] = Math.max(0, Math.min(100, Math.round(val * 10) / 10));
            }
          });
          room.towerRageByPlayer = nextRageByPlayer;
          room.rules.towerFloor = nextFloor;
          room.towerEntryPaid = true;
          room.rules.mapId = rollRandomTowerMapId();
          io.to(room.code).emit('social:notice', {
            type: 'success',
            text: `Vượt Tầng ${currentFloor}/${TOWER_TOTAL_FLOORS}! +${floorReward.coins.toLocaleString()} Xu${floorReward.skinTickets > 0 ? `, +${floorReward.skinTickets} Vé` : ''}, +${floorReward.rankPoints} RP. Tiếp theo: Tầng ${nextFloor}${isTowerBossFloor(nextFloor) ? ' (BOSS!)' : ''} (Miễn phí, giữ nguyên Nộ)!`,
          });
        }
      } else {
        room.towerEntryPaid = false;
        room.towerRageByPlayer = undefined;
        io.to(room.code).emit('social:notice', {
          type: 'warn',
          text: `Thất bại ở Tầng ${currentFloor}/${TOWER_TOTAL_FLOORS}. Đội có thể thử lại trong phòng chờ!`,
        });
      }
      broadcastPayload = {
        ...broadcastPayload,
        onlineVariant: 'tower',
        onlineQueueMode: 'unranked',
        rankDelta: cleared ? floorReward.rankPoints : 0,
      };
    } else {
      const queueMode = room.rules.queueMode || 'unranked';
      const rankDeltas: Record<string, number> = {};
      for (const pl of [...teamRed, ...teamBlue]) {
        const authedUser = (pl.userId ? getUserById(pl.userId) : null) || getAuthenticatedUserBySocketId(pl.socketId);
        if (!authedUser) continue;
        const oppPlayer = pl.team === 0 ? teamBlue[0] : teamRed[0];
        const oppUser = oppPlayer?.userId ? getUserById(oppPlayer.userId) : null;
        const oppCharId = oppPlayer?.characterId || 'doraemon';
        const won = (winTeam === 0 && pl.team === 0) || (winTeam === 1 && pl.team === 1);
        const ticketsAwarded = won ? RANK_BALANCE.ONLINE_WIN_TICKETS : RANK_BALANCE.ONLINE_LOSS_TICKETS;
        const recorded = recordServerValidatedMatchResult(authedUser, {
          matchId: sharedMatchId,
          mode: pl.id === room.host.id ? 'online_host' : 'online_guest',
          charId: pl.characterId,
          oppCharId,
          won,
          durationSec,
          maxCombo: fallbackCombo,
          ticketsAwarded,
          queueMode,
          opponentRankPoints: oppUser?.rankPoints ?? authedUser.rankPoints,
          damageDealt: Number(
            (pl.team === 0 ? result.p1Stats?.damageDealt : result.p2Stats?.damageDealt) ?? 0
          ),
          blocksLanded: Number(
            (pl.team === 0 ? result.p1Stats?.blocksLanded : result.p2Stats?.blocksLanded) ?? 0
          ),
        });
        rankDeltas[pl.id] = recorded.rankDelta;
        if (queueMode === 'ranked' && recorded.rankDelta !== 0) {
          io.to(pl.socketId).emit('social:notice', {
            type: recorded.rankDelta > 0 ? 'success' : 'warn',
            text:
              recorded.rankDelta > 0
                ? `Ranked: +${recorded.rankDelta} RP! (Hiện tại: ${authedUser.rankPoints} RP)`
                : `Ranked: ${recorded.rankDelta} RP. (Hiện tại: ${authedUser.rankPoints} RP)`,
          });
        }
        if (won && oppUser) {
          const bountyRes = resolveOnlineBountyAfterMatch(authedUser, oppUser);
          if (bountyRes.claimedBounty > 0) {
            io.emit('social:notice', {
              type: 'success',
              text: `TRUY NÃ! ${authedUser.username} đã hạ gục ${oppUser.username} và hốt trọn ${bountyRes.claimedBounty.toLocaleString()} Xu tiền thưởng!`,
            });
          }
          if (bountyRes.winnerAutoBounty > 0) {
            io.emit('social:notice', {
              type: 'warn',
              text: `TRUY NÃ! ${authedUser.username} đạt chuỗi thắng ${authedUser.stats?.onlineWinStreak || 3} — tự động bị treo thưởng ${bountyRes.winnerAutoBounty.toLocaleString()} Xu!`,
            });
          }
        }
        emitCloudProfileToUser(authedUser.id);
      }
      broadcastPayload = {
        ...broadcastPayload,
        onlineQueueMode: queueMode,
        rankDelta: rankDeltas[room.host.id] ?? 0,
      };
    }
  }

  room.status = 'ended';
  touchRoom(room);
  io.to(room.code).emit('battle:match_over', broadcastPayload);
  io.to(room.code).emit('room:state', toPublicRoom(room));
  broadcastPublicRooms(io);
}

function startServerRoomSimulation(io: Server, room: RoomInternal): void {
  stopRoomSimulation(room);
  const { teamRed, teamBlue } = getTeams(room);
  const isRaidBoss = room.rules.variant === 'raid_boss';
  const isTowerCoop = room.rules.variant === 'tower';
  const isCoopMode = isRaidBoss || isTowerCoop;
  if (teamRed.length === 0 || (!isCoopMode && teamBlue.length === 0)) return;

  const seatedOrder = isCoopMode ? teamRed : [...teamRed, ...teamBlue];
  const mergedLevels: Record<string, number> = {};
  for (const p of seatedOrder) {
    if (p.accessoryLevels) {
      Object.assign(mergedLevels, p.accessoryLevels);
    }
  }

  const boostCheckNow = Date.now();
  const teamFighters: TeamFighterConfig[] = seatedOrder.map((p, idx) => {
    const dbUser = p.userId ? getUserById(p.userId) : null;
    return {
      memberId: p.id,
      userId: p.userId,
      name: p.name,
      team: (idx < teamRed.length ? 0 : 1) as 0 | 1,
      characterId: p.characterId,
      characterLevel: p.characterLevel || 1,
      skinId: p.skinId || null,
      victoryEffectId: p.victoryEffectId || null,
      accessories: p.accessories,
      accessoryLevels: p.accessoryLevels,
      damageBoostActive: Number(dbUser?.activeBoosts?.damageUntil || 0) > boostCheckNow,
      regenBoostActive: Number(dbUser?.activeBoosts?.regenUntil || 0) > boostCheckNow,
    };
  });

  let raidFriendCount = 0;
  if (isRaidBoss && teamRed.length > 1) {
    const teamUserIds = teamRed.map((p) => p.userId).filter((id): id is string => Boolean(id));
    for (const uid of teamUserIds) {
      const dbUser = getUserById(uid);
      if (!dbUser || !Array.isArray(dbUser.friends)) continue;
      let countForUser = 0;
      for (const otherUid of teamUserIds) {
        if (otherUid !== uid && dbUser.friends.includes(otherUid)) {
          countForUser += 1;
        }
      }
      if (countForUser > raidFriendCount) {
        raidFriendCount = countForUser;
      }
    }
    raidFriendCount = Math.min(3, raidFriendCount);
  }

  const p1Anchor = teamRed[0];
  const p2Anchor = teamBlue[0];
  const towerFloor = isTowerCoop
    ? Math.max(1, Math.min(TOWER_TOTAL_FLOORS, Math.floor(room.rules.towerFloor || 1)))
    : undefined;
  const towerDifficulty: TowerDifficulty | undefined = isTowerCoop
    ? room.rules.towerDifficulty || 'normal'
    : undefined;
  const isTowerBoss = Boolean(isTowerCoop && towerFloor && isTowerBossFloor(towerFloor));
  const simConfig: MatchConfig = {
    mode: 'online_server',
    onlineVariant: room.rules.variant,
    onlineQueueMode: room.rules.queueMode || 'unranked',
    onlineTeamSize: room.rules.teamSize,
    teamFighters,
    raidFriendCount,
    botDifficulty: isRaidBoss
      ? 'expert'
      : isTowerCoop && towerFloor
        ? getTowerFloorDifficulty(towerFloor, towerDifficulty)
        : 'normal',
    towerFloor,
    towerDifficulty,
    startRageByTeamIndex:
      isTowerCoop && towerFloor && towerFloor > 1 && room.towerRageByPlayer
        ? teamRed.map((p) => room.towerRageByPlayer?.[p.userId || p.id] ?? 0)
        : undefined,
    isTowerEasyBoss: isTowerBoss,
    mapId: isTowerCoop ? (room.rules.mapId && ALLOWED_MAPS.has(room.rules.mapId) ? room.rules.mapId : rollRandomTowerMapId()) : room.rules.mapId,
    p1CharacterId: p1Anchor.characterId,
    p2CharacterId: isRaidBoss || isTowerBoss ? RAID_BOSS_ID : p2Anchor?.characterId || 'doraemon',
    p1CharacterLevel: p1Anchor.characterLevel || 1,
    p2CharacterLevel: isCoopMode ? 1 : p2Anchor?.characterLevel || 1,
    p1SkinId: p1Anchor.skinId || null,
    p2SkinId: isCoopMode ? null : p2Anchor?.skinId || null,
    p1VictoryEffect: p1Anchor.victoryEffectId || null,
    p2VictoryEffect: isCoopMode ? null : p2Anchor?.victoryEffectId || null,
    p1Accessories: p1Anchor.accessories,
    p2Accessories: isCoopMode ? [] : p2Anchor?.accessories || [],
    accessoryLevels: mergedLevels,
    roundTime: isTowerCoop ? TOWER_ROUND_TIME_SEC : room.rules.roundTime,
    totalRounds: isCoopMode ? 1 : room.rules.totalRounds,
    weather: room.rules.weather,
    dynamicWeather: room.rules.dynamicWeather,
    rageEnabled: room.rules.rageEnabled,
    weatherEffectsEnabled: room.rules.weatherEffectsEnabled,
  };

  const serverSettings = {
    ...DEFAULT_SETTINGS,
    graphicsQuality: 'medium' as const,
    cameraShake: false,
    screenFlash: false,
  };
  const serverSaveData = createDefaultSaveWithSettings(serverSettings);

  const engine = new GameEngine(
    null,
    simConfig,
    serverSettings,
    serverSaveData,
    () => {},
    (result) => handleServerMatchOver(io, room, result)
  );

  let lastMetaSentAt = 0;
  let lastMetaKeyHash = '';

  const emitSnapshot = (snap: NetBattleSnapshot) => {
    if (!rooms.has(room.code) || room.status !== 'playing' || room.simEngine !== engine) return;
    if (snap.tick <= room.lastSnapshotTick) return;
    const ackSeqs = seatedOrder.map((p) => room.lastInputSeqByMember.get(p.id) ?? -1);
    const enriched: NetBattleSnapshot = { ...snap, ackSeqs };
    const now = Date.now();
    room.lastSnapshotTick = enriched.tick;
    room.lastSnapshot = enriched;
    room.lastActivityAt = now;

    const hasUrgentEvents = Array.isArray(enriched.events) && enriched.events.length > 0;
    const binSnap = encodeSnapshotBinary(enriched);
    if (hasUrgentEvents || enriched.isMatchOver) {
      io.to(room.code).emit('battle:bin', binSnap);
    } else {
      io.to(room.code).volatile.emit('battle:bin', binSnap);
    }

    const keyHash = enriched.fighters
      .map(
        (f) =>
          `${f.roundsWon ?? 0}:${f.kills ?? 0}:${f.playerName ?? ''}:${f.skinId ?? ''}:${f.modelSwapId ?? ''}:${f.buffs?.map((b) => b.id).join(',') ?? ''}:${f.copyReadySkills?.join(',') ?? ''}:${f.adaptedSkillNames?.join(',') ?? ''}`
      )
      .join('|');
    if (keyHash !== lastMetaKeyHash || now - lastMetaSentAt >= 250 || enriched.isMatchOver) {
      lastMetaKeyHash = keyHash;
      lastMetaSentAt = now;
      io.to(room.code).emit('battle:meta', encodeSnapshotMetaPacket(enriched));
    }
  };

  engine.setOnHostSnapshot(emitSnapshot);
  room.simEngine = engine;
  engine.start();
  emitSnapshot(engine.exportNetSnapshot());
}

function destroyRoom(io: Server, room: RoomInternal, reason: string, message: string): void {
  cancelCountdown(room);
  stopRoomSimulation(room);
  if (room.host.disconnectTimer) clearTimeout(room.host.disconnectTimer);
  socketToRoom.delete(room.host.socketId);
  for (const m of room.members) {
    if (m.disconnectTimer) clearTimeout(m.disconnectTimer);
    socketToRoom.delete(m.socketId);
  }

  io.to(room.code).emit('room:closed', { code: room.code, reason, message });
  io.in(room.code).socketsLeave(room.code);
  rooms.delete(room.code);
  broadcastPublicRooms(io);
}

function leavePreviousMembership(io: Server, socket: Socket): void {
  const existing = socketToRoom.get(socket.id);
  if (!existing) return;
  const room = rooms.get(existing.code);
  socketToRoom.delete(socket.id);
  socket.leave(existing.code);
  if (!room) return;

  if (existing.memberId === room.host.id) {
    destroyRoom(io, room, 'host_left', 'Host đã rời phòng và đóng trận đấu.');
    return;
  }

  const idx = room.members.findIndex((m) => m.id === existing.memberId);
  if (idx < 0) return;
  const leaving = room.members[idx];
  if (leaving.disconnectTimer) clearTimeout(leaving.disconnectTimer);

  const wasSeated = leaving.team === 0 || leaving.team === 1;
  const wasPlaying = wasSeated && room.status === 'playing';
  room.members.splice(idx, 1);
  room.lastInputSeqByMember.delete(leaving.id);

  if (wasSeated) {
    cancelCountdown(room);
    if (leaving.id === room.activeChallengerId) {
      room.activeChallengerId = null;
    }
    syncRoles(room);
    const { teamRed, teamBlue } = getTeams(room);
    const matchCollapsed =
      room.rules.variant === 'raid_boss' || room.rules.variant === 'tower'
        ? teamRed.length < 2
        : teamRed.length === 0 || teamBlue.length === 0;
    if (wasPlaying && matchCollapsed) {
      stopRoomSimulation(room);
      room.status = 'waiting';
    }
    touchRoom(room);
    io.to(room.code).emit('room:peer_left', {
      role: 'guest',
      wasPlaying: wasPlaying && matchCollapsed,
      message: wasPlaying
        ? `${leaving.name} đã thoát trận đấu.`
        : `${leaving.name} đã rời đội hình.`,
    });
  } else {
    touchRoom(room);
  }

  io.to(room.code).emit('room:state', toPublicRoom(room));
  broadcastPublicRooms(io);
}

function validateMatchReady(room: RoomInternal): { ok: boolean; error?: string } {
  syncRoles(room);
  const { teamRed, teamBlue } = getTeams(room);
  if (!room.host.connected) {
    return { ok: false, error: 'Host chưa kết nối ổn định.' };
  }
  const isCoopVal = room.rules.variant === 'raid_boss' || room.rules.variant === 'tower';
  const seated = isCoopVal ? teamRed : [...teamRed, ...teamBlue];
  const seenNames = new Set<string>();
  const seenUserIds = new Set<string>();
  for (const p of seated) {
    const key = normalizeNameKey(p.name);
    if (!key || seenNames.has(key)) {
      return {
        ok: false,
        error: `Không thể bắt đầu trận vì có người chơi trùng tên ("${p.name}") trong phòng!`,
      };
    }
    seenNames.add(key);
    if (p.userId) {
      if (seenUserIds.has(p.userId)) {
        return {
          ok: false,
          error: 'Phát hiện tài khoản trùng lặp trong đội hình, vui lòng kiểm tra lại phòng.',
        };
      }
      seenUserIds.add(p.userId);
    }
  }

  if (room.rules.variant === 'tower') {
    if (teamRed.length < 2 || teamRed.length > 4) {
      return {
        ok: false,
        error: 'Cần từ 2 đến 4 người chơi ở Đội Đỏ để bắt đầu Leo Tháp Online!',
      };
    }
    const curFloor = Math.max(1, Math.min(TOWER_TOTAL_FLOORS, Math.floor(room.rules.towerFloor || 1)));
    for (const p of teamRed) {
      if (!p.connected) {
        return { ok: false, error: `${p.name} đang mất kết nối.` };
      }
      if (p.id !== room.host.id && !p.ready) {
        return { ok: false, error: `${p.name} chưa nhấn Sẵn sàng.` };
      }
      if (curFloor === 1 && !room.towerEntryPaid) {
        const u = (p.userId ? getUserById(p.userId) : null) || getAuthenticatedUserBySocketId(p.socketId);
        if (u && !canClimbTowerToday(u.towerDaily)) {
          return {
            ok: false,
            error: `${p.name} đã hết lượt Leo Tháp hôm nay (${TOWER_DAILY_LIMIT}/${TOWER_DAILY_LIMIT})!`,
          };
        }
        if (u && (u.coins || 0) < TOWER_ENTRY_FEE_COINS) {
          return {
            ok: false,
            error: `${p.name} không đủ ${TOWER_ENTRY_FEE_COINS.toLocaleString()} Xu phí tham gia Leo Tháp!`,
          };
        }
      }
    }
    return { ok: true };
  }
  if (room.rules.variant === 'raid_boss') {
    if (teamRed.length < 2 || teamRed.length > 4) {
      return {
        ok: false,
        error: 'Cần từ 2 đến 4 người chơi ở Đội Đỏ để bắt đầu Co-op Raid Boss.',
      };
    }
    for (const p of teamRed) {
      if (!p.connected) {
        return { ok: false, error: `${p.name} đang mất kết nối.` };
      }
      if (p.id !== room.host.id && !p.ready) {
        return { ok: false, error: `${p.name} chưa nhấn Sẵn sàng.` };
      }
      const u = (p.userId ? getUserById(p.userId) : null) || getAuthenticatedUserBySocketId(p.socketId);
      if (u && !canFightBossToday(u.bossDaily)) {
        return {
          ok: false,
          error: `${p.name} đã hết lượt đánh Boss hôm nay (${BOSS_DAILY_LIMIT}/${BOSS_DAILY_LIMIT})!`,
        };
      }
    }
    return { ok: true };
  }
  if (teamRed.length === 0 || teamBlue.length === 0) {
    return {
      ok: false,
      error: 'Cần ít nhất 1 người chơi ở cả Đội Đỏ và Đội Xanh để bắt đầu.',
    };
  }
  for (const p of [...teamRed, ...teamBlue]) {
    if (!p.connected) {
      return { ok: false, error: `${p.name} đang mất kết nối.` };
    }
    if (p.id !== room.host.id && !p.ready) {
      return { ok: false, error: `${p.name} chưa nhấn Sẵn sàng.` };
    }
  }
  return { ok: true };
}

async function startServer() {
  loadDb();

  const app = express();
  app.use(express.json({ limit: '16kb' }));

  const httpServer = http.createServer(app);
  httpServer.on('connection', (tcpSocket) => {
    tcpSocket.setNoDelay(true);
    tcpSocket.setKeepAlive(true, 10000);
  });

  const io = new Server(httpServer, {
    cors: { origin: true, credentials: true },
    transports: ['websocket', 'polling'],
    allowUpgrades: true,
    upgradeTimeout: 5000,
    perMessageDeflate: false,
    httpCompression: false,
    pingInterval: 10000,
    pingTimeout: 8000,
    maxHttpBufferSize: 4 * 1024 * 1024,
  });

  setupSocial(io, {
    getRoomInfo: (socketId) => {
      const membership = socketToRoom.get(socketId);
      if (!membership) return null;
      const room = rooms.get(membership.code);
      if (!room) return null;
      return {
        code: room.code,
        roomName: room.roomName,
        status: room.status,
        memberCount: 1 + room.members.length,
        maxPlayers: room.maxPlayers,
      };
    },
    getAllRooms: () => {
      return Array.from(rooms.values()).map((room) => ({
        code: room.code,
        roomName: room.roomName,
        hostName: room.host.name,
        variant: room.rules.variant,
        mapId: room.rules.mapId,
        visibility: room.visibility,
        status: room.status,
        memberCount: 1 + room.members.length,
        maxPlayers: room.maxPlayers,
        createdAt: room.expiresAt - ROOM_IDLE_TTL_MS,
      }));
    },
    closeRoom: (code, reason) => {
      const normalized = code.trim().toUpperCase();
      const room = rooms.get(normalized);
      if (!room) return false;
      destroyRoom(
        io,
        room,
        'admin_closed',
        reason || 'Phòng đã được Quản trị viên đóng.'
      );
      return true;
    },
  });

  app.get('/api/health', (_req, res) => {
    const stats = getPresenceStats();
    res.json({
      ok: true,
      activeRooms: rooms.size,
      online: stats.online,
      accounts: stats.accounts,
    });
  });

  const latestSocketPing = new Map<string, { pingMs: number; jitterMs: number | null }>();

  const applySocketPingReport = (
    socketId: string,
    rawPing: unknown,
    rawJitter?: unknown
  ): void => {
    if (typeof rawPing !== 'number' || !Number.isFinite(rawPing) || rawPing <= 0 || rawPing >= 9999) {
      return;
    }
    const cleanPing = Math.max(1, Math.min(9999, Math.round(rawPing)));
    const cleanJitter =
      typeof rawJitter === 'number' && Number.isFinite(rawJitter) && rawJitter >= 0 && rawJitter < 9999
        ? Math.round(rawJitter)
        : null;

    latestSocketPing.set(socketId, { pingMs: cleanPing, jitterMs: cleanJitter });
    updateSocketPing(socketId, cleanPing);

    const membership = socketToRoom.get(socketId);
    if (!membership) return;
    const room = rooms.get(membership.code);
    const player = room ? findPlayerInRoom(room, membership.memberId) : null;
    if (!room || !player) return;

    const prevPing = player.pingMs;
    const prevJitter = player.jitterMs;
    const pingChanged = prevPing !== cleanPing;
    const jitterChanged = cleanJitter !== null && prevJitter !== cleanJitter;
    if (!pingChanged && !jitterChanged) return;

    player.pingMs = cleanPing;
    if (cleanJitter !== null) {
      player.jitterMs = cleanJitter;
    }

    const now = Date.now();
    const firstReading = prevPing === null;
    const bigShift = prevPing !== null && Math.abs(prevPing - cleanPing) >= 12;
    const intervalElapsed = now - (room.lastPingBroadcastAt || 0) >= 750;
    if (!firstReading && !bigShift && !intervalElapsed) return;

    room.lastPingBroadcastAt = now;
    const pings: Record<string, number> = {};
    const jitters: Record<string, number> = {};
    for (const m of [room.host, ...room.members]) {
      if (typeof m.pingMs === 'number') {
        pings[m.id] = m.pingMs;
      }
      if (typeof m.jitterMs === 'number') {
        jitters[m.id] = m.jitterMs;
      }
    }
    io.to(room.code).emit('room:pings', { pings, jitters });
  };

  io.on('connection', (socket) => {
    socket.on(
      'net:ping',
      (
        clientPayload: number | { ts?: number; pingMs?: number | null; jitterMs?: number | null },
        ack?: (serverTs: number, clientEcho: number) => void
      ) => {
        const clientTs =
          typeof clientPayload === 'number'
            ? clientPayload
            : typeof clientPayload?.ts === 'number'
              ? clientPayload.ts
              : Date.now();
        if (typeof ack === 'function') {
          ack(Date.now(), clientTs);
        }
        if (clientPayload && typeof clientPayload === 'object' && typeof clientPayload.pingMs === 'number') {
          applySocketPingReport(socket.id, clientPayload.pingMs, clientPayload.jitterMs);
        }
      }
    );

    socket.on('net:ping_report', (payload: unknown) => {
      if (!payload || typeof payload !== 'object') return;
      const p = payload as Record<string, unknown>;
      applySocketPingReport(socket.id, p.pingMs, p.jitterMs);
    });

    // 0. Query live Public Rooms
    socket.on('room:list_public', (_payload: unknown, ack?: (res: unknown) => void) => {
      const list = getPublicRoomList();
      ack?.({ ok: true, rooms: list });
      socket.emit('room:public_list', list);
    });

    // 1. Host creates a Public or Private multi-player room (1v1..4v4)
    socket.on('room:create', (payload: unknown, ack?: (res: unknown) => void) => {
      if (!checkRateLimit(socket.id, 'room_write', 8, 10000)) {
        ack?.({ ok: false, error: 'Bạn thao tác quá nhanh, vui lòng thử lại sau vài giây.' });
        return;
      }
      leavePreviousMembership(io, socket);

      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const code = generateRoomCode();
      const token = crypto.randomUUID();
      const memberId = crypto.randomUUID().slice(0, 10);
      const hostName = sanitizeName(p.name, 'Player 1');
      const visibility = sanitizeVisibility(p.visibility, 'private');
      const rules = sanitizeRules(p.rules);
      if (rules.variant === 'raid_boss') {
        const hostUser = getAuthenticatedUserBySocketId(socket.id);
        if (hostUser && !canFightBossToday(hostUser.bossDaily)) {
          ack?.({
            ok: false,
            error: `Bạn đã hết ${BOSS_DAILY_LIMIT}/${BOSS_DAILY_LIMIT} lượt đánh Boss hôm nay! Hãy quay lại vào ngày mai hoặc tạo phòng Đối Kháng.`,
          });
          return;
        }
      }
      if (rules.variant === 'tower') {
        const hostUser = getAuthenticatedUserBySocketId(socket.id);
        if (hostUser && !canClimbTowerToday(hostUser.towerDaily)) {
          ack?.({
            ok: false,
            error: `Bạn đã hết ${TOWER_DAILY_LIMIT}/${TOWER_DAILY_LIMIT} lượt Leo Tháp hôm nay! Hãy quay lại vào ngày mai.`,
          });
          return;
        }
      }
      const maxPlayers = Math.max(rules.teamSize * 2, sanitizeMaxPlayers(p.maxPlayers, Math.max(6, rules.teamSize * 2)));
      const roomName = sanitizeName(p.roomName, `Phòng của ${hostName}`, 28);
      const now = Date.now();

      const hostCharId = sanitizeCharId(p.characterId);
      const hostSkinCheck = sanitizeVerifiedSkin(socket.id, hostCharId, p.skinId);

      const room: RoomInternal = {
        code,
        roomName,
        visibility,
        maxPlayers,
        autoRotateWinner: Boolean(p.autoRotateWinner),
        status: 'waiting',
        countdownSeconds: 0,
        countdownTimer: null,
        host: {
          id: memberId,
          userId: hostSkinCheck.userId,
          role: 'host',
          team: 0,
          socketId: socket.id,
          token,
          name: hostName,
          characterId: hostCharId,
          characterLevel: sanitizeCharLevel(p.characterLevel),
          skinId: hostSkinCheck.skinId,
          victoryEffectId: sanitizeVictoryEffect(socket.id, p.victoryEffectId),
          accessories: sanitizeAccessories(p.accessories),
          accessoryLevels: sanitizeAccLevels(p.accessoryLevels),
          ready: true,
          connected: true,
          wins: 0,
          pingMs: latestSocketPing.get(socket.id)?.pingMs ?? null,
          jitterMs: latestSocketPing.get(socket.id)?.jitterMs ?? null,
          disconnectTimer: null,
        },
        members: [],
        activeChallengerId: null,
        rules,
        expiresAt: now + ROOM_IDLE_TTL_MS,
        lastActivityAt: now,
        lastInputSeqByMember: new Map(),
        lastSnapshotTick: -1,
        lastSnapshot: null,
        chatHistory: [],
        simEngine: null,
      };

      rooms.set(code, room);
      socketToRoom.set(socket.id, { code, memberId });
      socket.join(code);

      const state = toPublicRoom(room);
      ack?.({ ok: true, role: 'host', memberId, playerToken: token, room: state, chatHistory: [] });
      socket.emit('room:state', state);
      broadcastPublicRooms(io);
    });

    // 2. Player joins a room and automatically seats on Red/Blue if slot open, else Spectator
    socket.on('room:join', (payload: unknown, ack?: (res: unknown) => void) => {
      if (!checkRateLimit(socket.id, 'room_write', 8, 10000)) {
        ack?.({ ok: false, error: 'Bạn thử vào phòng quá nhanh, vui lòng đợi.' });
        return;
      }

      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const code = typeof p.code === 'string' ? p.code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
      if (code.length < 4 || code.length > 8) {
        ack?.({ ok: false, error: 'Mã phòng không hợp lệ.' });
        return;
      }

      const room = rooms.get(code);
      if (!room) {
        ack?.({ ok: false, error: 'Phòng không tồn tại hoặc đã hết hạn.' });
        return;
      }
      if (Date.now() > room.expiresAt) {
        destroyRoom(io, room, 'expired', 'Phòng đã hết hạn do không hoạt động.');
        ack?.({ ok: false, error: 'Phòng đã hết hạn.' });
        return;
      }
      if (1 + room.members.length >= room.maxPlayers) {
        ack?.({ ok: false, error: `Phòng đã đầy (${room.maxPlayers}/${room.maxPlayers} người)!` });
        return;
      }

      const authed = getAuthenticatedUserBySocketId(socket.id);
      const existingMembership = socketToRoom.get(socket.id);
      if (existingMembership && existingMembership.code === room.code) {
        const alreadyPlayer = findPlayerInRoom(room, existingMembership.memberId);
        if (alreadyPlayer) {
          const state = toPublicRoom(room);
          ack?.({
            ok: true,
            role: alreadyPlayer.role,
            memberId: alreadyPlayer.id,
            playerToken: alreadyPlayer.token,
            room: state,
            lastSnapshot: room.status === 'playing' ? room.lastSnapshot : null,
            chatHistory: room.chatHistory,
          });
          return;
        }
      }

      const defaultJoinName = `Người chơi ${room.members.length + 2}`;
      const candidateName = sanitizeName(p.name, defaultJoinName);

      if (authed && room.host.userId === authed.id) {
        ack?.({ ok: false, error: 'Tài khoản của bạn đang là Host của phòng này rồi!' });
        return;
      }

      const existingSameAccount = authed ? room.members.find((m) => m.userId === authed.id) : undefined;
      if (existingSameAccount) {
        if (existingSameAccount.connected) {
          ack?.({ ok: false, error: 'Tài khoản của bạn đã có mặt trong phòng này rồi!' });
          return;
        }
        if (hasDuplicateRoomName(room, candidateName, existingSameAccount.id)) {
          ack?.({
            ok: false,
            error: `Tên "${candidateName}" đang trùng với người chơi khác trong phòng! Vui lòng đổi tên trước khi vào.`,
          });
          return;
        }
        leavePreviousMembership(io, socket);
        if (existingSameAccount.disconnectTimer) {
          clearTimeout(existingSameAccount.disconnectTimer);
          existingSameAccount.disconnectTimer = null;
        }
        socketToRoom.delete(existingSameAccount.socketId);
        const memberCharId = sanitizeCharId(p.characterId);
        const memberSkinCheck = sanitizeVerifiedSkin(socket.id, memberCharId, p.skinId);
        existingSameAccount.socketId = socket.id;
        existingSameAccount.connected = true;
        existingSameAccount.name = candidateName;
        existingSameAccount.characterId = memberCharId;
        existingSameAccount.characterLevel = sanitizeCharLevel(p.characterLevel);
        existingSameAccount.skinId = memberSkinCheck.skinId;
        existingSameAccount.victoryEffectId = sanitizeVictoryEffect(socket.id, p.victoryEffectId);
        existingSameAccount.accessories = sanitizeAccessories(p.accessories);
        existingSameAccount.accessoryLevels = sanitizeAccLevels(p.accessoryLevels);
        existingSameAccount.pingMs = latestSocketPing.get(socket.id)?.pingMs ?? null;
        existingSameAccount.jitterMs = latestSocketPing.get(socket.id)?.jitterMs ?? null;
        syncRoles(room);
        touchRoom(room);
        socketToRoom.set(socket.id, { code, memberId: existingSameAccount.id });
        socket.join(code);
        const state = toPublicRoom(room);
        ack?.({
          ok: true,
          role: existingSameAccount.role,
          memberId: existingSameAccount.id,
          playerToken: existingSameAccount.token,
          room: state,
          lastSnapshot: room.status === 'playing' ? room.lastSnapshot : null,
          chatHistory: room.chatHistory,
        });
        io.to(code).emit('room:state', state);
        broadcastPublicRooms(io);
        return;
      }

      if (hasDuplicateRoomName(room, candidateName)) {
        ack?.({
          ok: false,
          error: `Tên "${candidateName}" đã có người sử dụng trong phòng! Vui lòng đổi tên khác rồi vào lại.`,
        });
        return;
      }

      if (room.rules.variant === 'raid_boss' && authed && !canFightBossToday(authed.bossDaily)) {
        ack?.({
          ok: false,
          error: `Bạn đã hết ${BOSS_DAILY_LIMIT}/${BOSS_DAILY_LIMIT} lượt đánh Boss hôm nay! Không thể vào phòng Raid Boss.`,
        });
        return;
      }
      if (
        room.rules.variant === 'tower' &&
        (room.rules.towerFloor || 1) === 1 &&
        !room.towerEntryPaid &&
        authed &&
        !canClimbTowerToday(authed.towerDaily)
      ) {
        ack?.({
          ok: false,
          error: `Bạn đã hết ${TOWER_DAILY_LIMIT}/${TOWER_DAILY_LIMIT} lượt Leo Tháp hôm nay! Không thể vào phòng Leo Tháp.`,
        });
        return;
      }

      leavePreviousMembership(io, socket);

      const token = crypto.randomUUID();
      const memberId = crypto.randomUUID().slice(0, 10);
      const { teamRed, teamBlue } = getTeams(room);
      const cap = room.rules.teamSize;

      let assignedTeam: OnlineTeamSlot = 'spectator';
      if (room.status === 'waiting' || room.status === 'ended') {
        if (room.rules.variant === 'raid_boss' || room.rules.variant === 'tower') {
          if (teamRed.length < 4) assignedTeam = 0;
        } else if (teamBlue.length < cap && teamBlue.length <= teamRed.length) {
          assignedTeam = 1;
        } else if (teamRed.length < cap) {
          assignedTeam = 0;
        } else if (teamBlue.length < cap) {
          assignedTeam = 1;
        }
      }

      const memberCharId = sanitizeCharId(p.characterId);
      const memberSkinCheck = sanitizeVerifiedSkin(socket.id, memberCharId, p.skinId);

      const member: RoomPlayerInternal = {
        id: memberId,
        userId: memberSkinCheck.userId,
        role: assignedTeam === 'spectator' ? 'spectator' : 'guest',
        team: assignedTeam,
        socketId: socket.id,
        token,
        name: candidateName,
        characterId: memberCharId,
        characterLevel: sanitizeCharLevel(p.characterLevel),
        skinId: memberSkinCheck.skinId,
        victoryEffectId: sanitizeVictoryEffect(socket.id, p.victoryEffectId),
        accessories: sanitizeAccessories(p.accessories),
        accessoryLevels: sanitizeAccLevels(p.accessoryLevels),
        ready: false,
        connected: true,
        wins: 0,
        pingMs: latestSocketPing.get(socket.id)?.pingMs ?? null,
        jitterMs: latestSocketPing.get(socket.id)?.jitterMs ?? null,
        disconnectTimer: null,
      };

      room.members.push(member);
      syncRoles(room);
      touchRoom(room);
      socketToRoom.set(socket.id, { code, memberId: member.id });
      socket.join(code);

      const state = toPublicRoom(room);
      ack?.({
        ok: true,
        role: member.role,
        memberId: member.id,
        playerToken: token,
        room: state,
        lastSnapshot: room.status === 'playing' ? room.lastSnapshot : null,
        chatHistory: room.chatHistory,
      });
      io.to(code).emit('room:state', state);
      broadcastPublicRooms(io);
    });

    // 3. Auto-reconnect rejoin with secret token
    socket.on('room:rejoin', (payload: unknown, ack?: (res: unknown) => void) => {
      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const code = typeof p.code === 'string' ? p.code.trim().toUpperCase() : '';
      const token = typeof p.playerToken === 'string' ? p.playerToken : '';
      const room = rooms.get(code);
      if (!room || !token) {
        ack?.({ ok: false, error: 'Phòng không còn tồn tại.' });
        return;
      }

      let matched: RoomPlayerInternal | null = null;
      if (room.host.token === token) matched = room.host;
      else matched = room.members.find((m) => m.token === token) || null;

      if (!matched) {
        ack?.({ ok: false, error: 'Phiên kết nối không hợp lệ.' });
        return;
      }

      if (matched.disconnectTimer) {
        clearTimeout(matched.disconnectTimer);
        matched.disconnectTimer = null;
      }

      socketToRoom.delete(matched.socketId);
      matched.socketId = socket.id;
      matched.connected = true;
      const cachedPing = latestSocketPing.get(socket.id);
      if (cachedPing) {
        matched.pingMs = cachedPing.pingMs;
        matched.jitterMs = cachedPing.jitterMs;
      }
      socketToRoom.set(socket.id, { code, memberId: matched.id });
      socket.join(code);
      touchRoom(room);

      const state = toPublicRoom(room);
      ack?.({
        ok: true,
        role: matched.role,
        memberId: matched.id,
        room: state,
        lastSnapshot: room.status === 'playing' ? room.lastSnapshot : null,
        chatHistory: room.chatHistory,
      });
      io.to(code).emit('room:state', state);
      if (matched.role !== 'spectator') {
        socket.to(code).emit('room:peer_reconnected', {
          role: matched.role,
          name: matched.name,
        });
      }
    });

    // 4. Lobby selections (Character, Accessories, Name)
    socket.on('room:select', (payload: unknown, ack?: (res: unknown) => void) => {
      if (!checkRateLimit(socket.id, 'lobby_update', 20, 5000)) return;
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room || (room.status !== 'waiting' && room.status !== 'ended')) return;

      const player = findPlayerInRoom(room, membership.memberId);
      if (!player) return;
      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};

      if (p.name !== undefined) {
        const nextName = sanitizeName(p.name, player.name);
        if (hasDuplicateRoomName(room, nextName, player.id)) {
          const errMsg = `Tên "${nextName}" đã có người dùng trong phòng! Vui lòng chọn tên khác.`;
          ack?.({ ok: false, error: errMsg });
          socket.emit('room:error', { message: errMsg });
          return;
        }
        player.name = nextName;
      }

      if (p.characterId !== undefined) {
        player.characterId = sanitizeCharId(p.characterId);
      }
      if (p.skinId !== undefined || p.characterId !== undefined) {
        const verified = sanitizeVerifiedSkin(socket.id, player.characterId, p.skinId !== undefined ? p.skinId : player.skinId);
        player.userId = verified.userId || player.userId;
        player.skinId = verified.skinId;
      }
      if (p.characterLevel !== undefined) player.characterLevel = sanitizeCharLevel(p.characterLevel);
      if (p.victoryEffectId !== undefined) player.victoryEffectId = sanitizeVictoryEffect(socket.id, p.victoryEffectId);
      if (p.accessories !== undefined) player.accessories = sanitizeAccessories(p.accessories);
      if (p.accessoryLevels !== undefined) player.accessoryLevels = sanitizeAccLevels(p.accessoryLevels);

      touchRoom(room);
      const state = toPublicRoom(room);
      io.to(room.code).emit('room:state', state);
      if (player.role === 'host' && p.name !== undefined) {
        broadcastPublicRooms(io);
      }
      ack?.({ ok: true, room: state });
    });

    // 4b. Switch Team Slot (Team Red = 0, Team Blue = 1, or Spectator)
    socket.on('room:switch_team', (payload: unknown, ack?: (res: unknown) => void) => {
      if (!checkRateLimit(socket.id, 'lobby_update', 15, 5000)) return;
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room || (room.status !== 'waiting' && room.status !== 'ended')) {
        ack?.({ ok: false, error: 'Không thể đổi đội khi trận đang diễn ra.' });
        return;
      }

      const player = findPlayerInRoom(room, membership.memberId);
      if (!player) return;

      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const targetTeam: OnlineTeamSlot | null =
        p.targetTeam === 0 || p.targetTeam === 1 || p.targetTeam === 'spectator'
          ? p.targetTeam
          : null;
      if (targetTeam === null) {
        ack?.({ ok: false, error: 'Đội mục tiêu không hợp lệ.' });
        return;
      }

      if (player.id === room.host.id && targetTeam === 'spectator') {
        ack?.({ ok: false, error: 'Host phải ở một trong hai đội thi đấu.' });
        return;
      }

      if (player.team === targetTeam) {
        ack?.({ ok: true, room: toPublicRoom(room) });
        return;
      }

      if ((room.rules.variant === 'raid_boss' || room.rules.variant === 'tower') && targetTeam === 1) {
        ack?.({
          ok: false,
          error:
            room.rules.variant === 'tower'
              ? 'Trong chế độ Leo Tháp Online, tất cả người chơi cùng hợp lực ở Đội Đỏ chống lại đội quân quái!'
              : 'Trong chế độ Raid Boss Co-op, tất cả người chơi cùng chiến đấu ở Đội Đỏ chống Hắc Đế Hư Không.',
        });
        return;
      }

      if (
        room.rules.variant === 'raid_boss' &&
        targetTeam === 0
      ) {
        const targetUser =
          (player.userId ? getUserById(player.userId) : null) ||
          getAuthenticatedUserBySocketId(player.socketId);
        if (targetUser && !canFightBossToday(targetUser.bossDaily)) {
          ack?.({
            ok: false,
            error: `Bạn đã hết ${BOSS_DAILY_LIMIT}/${BOSS_DAILY_LIMIT} lượt đánh Boss hôm nay!`,
          });
          return;
        }
      }
      if (
        room.rules.variant === 'tower' &&
        targetTeam === 0 &&
        (room.rules.towerFloor || 1) === 1 &&
        !room.towerEntryPaid
      ) {
        const targetUser =
          (player.userId ? getUserById(player.userId) : null) ||
          getAuthenticatedUserBySocketId(player.socketId);
        if (targetUser && !canClimbTowerToday(targetUser.towerDaily)) {
          ack?.({
            ok: false,
            error: `Bạn đã hết ${TOWER_DAILY_LIMIT}/${TOWER_DAILY_LIMIT} lượt Leo Tháp hôm nay!`,
          });
          return;
        }
      }

      if (targetTeam !== 'spectator' && hasDuplicateRoomName(room, player.name, player.id)) {
        ack?.({
          ok: false,
          error: `Tên "${player.name}" đang bị trùng trong phòng! Hãy đổi tên trước khi vào đội đấu.`,
        });
        return;
      }

      const { teamRed, teamBlue } = getTeams(room);
      const cap =
        room.rules.variant === 'raid_boss' || room.rules.variant === 'tower'
          ? 4
          : room.rules.teamSize;
      if (targetTeam === 0 && teamRed.length >= cap) {
        ack?.({ ok: false, error: `Đội Đỏ đã đủ ${cap}/${cap} người.` });
        return;
      }
      if (targetTeam === 1 && teamBlue.length >= cap) {
        ack?.({ ok: false, error: `Đội Xanh đã đủ ${cap}/${cap} người.` });
        return;
      }

      cancelCountdown(room);
      player.team = targetTeam;
      if (player.id !== room.host.id) {
        player.ready = false;
      }
      syncRoles(room);
      touchRoom(room);

      const state = toPublicRoom(room);
      io.to(room.code).emit('room:state', state);
      ack?.({ ok: true, room: state });
    });

    // 5. Ready / Unready Toggle (for any seated Guest)
    socket.on('room:ready', (payload: unknown) => {
      if (!checkRateLimit(socket.id, 'lobby_update', 15, 5000)) return;
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room) return;

      const player = findPlayerInRoom(room, membership.memberId);
      if (!player) return;
      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      player.ready = player.id === room.host.id ? true : Boolean(p.ready);

      if (!player.ready && room.status === 'countdown' && (player.team === 0 || player.team === 1)) {
        cancelCountdown(room);
      }

      touchRoom(room);
      io.to(room.code).emit('room:state', toPublicRoom(room));
    });

    // 6. Host updates room rules (Team size, Map, Mode variant, Rounds, Weather, Rage)
    socket.on('room:update_rules', (payload: unknown) => {
      if (!checkRateLimit(socket.id, 'lobby_update', 20, 5000)) return;
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room || membership.memberId !== room.host.id) return;
      if (room.status !== 'waiting' && room.status !== 'ended') return;

      const prevVariant = room.rules.variant;
      const prevSize = room.rules.teamSize;
      room.rules = sanitizeRules(payload, room.rules);
      room.maxPlayers = Math.max(room.maxPlayers, room.rules.teamSize * 2);

      const isNewCoop = room.rules.variant === 'raid_boss' || room.rules.variant === 'tower';
      const wasPrevCoop = prevVariant === 'raid_boss' || prevVariant === 'tower';
      if (isNewCoop && !wasPrevCoop) {
        cancelCountdown(room);
        for (const m of room.members) {
          if (m.team === 1 || m.team === 'spectator') {
            const { teamRed } = getTeams(room);
            if (teamRed.length < 4) {
              m.team = 0;
              m.ready = false;
            }
          }
        }
      } else if (room.rules.teamSize !== prevSize) {
        cancelCountdown(room);
        if (room.rules.teamSize > prevSize) {
          for (const m of room.members) {
            if (m.team !== 'spectator') continue;
            const { teamRed, teamBlue } = getTeams(room);
            if (isNewCoop) {
              if (teamRed.length < 4) {
                m.team = 0;
                m.ready = false;
              }
            } else if (teamBlue.length < room.rules.teamSize && teamBlue.length <= teamRed.length) {
              m.team = 1;
              m.ready = false;
            } else if (teamRed.length < room.rules.teamSize) {
              m.team = 0;
              m.ready = false;
            } else if (teamBlue.length < room.rules.teamSize) {
              m.team = 1;
              m.ready = false;
            }
          }
        }
      }

      syncRoles(room);
      touchRoom(room);
      io.to(room.code).emit('room:state', toPublicRoom(room));
      broadcastPublicRooms(io);
    });

    // 6b. Host updates room visibility (Public / Private), roomName, maxPlayers, autoRotateWinner
    socket.on('room:update_settings', (payload: unknown) => {
      if (!checkRateLimit(socket.id, 'lobby_update', 15, 5000)) return;
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room || membership.memberId !== room.host.id) return;

      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      if (p.visibility !== undefined) room.visibility = sanitizeVisibility(p.visibility, room.visibility);
      if (p.roomName !== undefined) room.roomName = sanitizeName(p.roomName, room.roomName, 28);
      if (p.maxPlayers !== undefined) {
        const minReq = Math.max(1 + room.members.length, room.rules.teamSize * 2);
        room.maxPlayers = Math.max(minReq, sanitizeMaxPlayers(p.maxPlayers, room.maxPlayers));
      }
      if (typeof p.autoRotateWinner === 'boolean') {
        room.autoRotateWinner = p.autoRotateWinner;
      }

      touchRoom(room);
      io.to(room.code).emit('room:state', toPublicRoom(room));
      broadcastPublicRooms(io);
    });

    // 6c. Host promotes/assigns a room member to opponent slot
    socket.on('room:set_challenger', (payload: unknown, ack?: (res: unknown) => void) => {
      if (!checkRateLimit(socket.id, 'lobby_update', 15, 5000)) return;
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room || membership.memberId !== room.host.id) {
        ack?.({ ok: false, error: 'Chỉ Host mới có thể điều chỉnh người đấu.' });
        return;
      }
      if (room.status === 'playing') {
        ack?.({ ok: false, error: 'Không thể đổi người đấu khi trận đang diễn ra.' });
        return;
      }

      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const targetId = typeof p.memberId === 'string' ? p.memberId : '';
      const target = room.members.find((m) => m.id === targetId);
      if (!target) {
        ack?.({ ok: false, error: 'Không tìm thấy thành viên trong phòng.' });
        return;
      }

      cancelCountdown(room);
      const opponentTeam: 0 | 1 = room.host.team === 0 ? 1 : 0;
      const { teamRed, teamBlue } = getTeams(room);
      const oppRoster = opponentTeam === 1 ? teamBlue : teamRed;
      if (oppRoster.length >= room.rules.teamSize && oppRoster.length > 0) {
        const bumped = oppRoster[oppRoster.length - 1];
        if (bumped && bumped.id !== target.id) {
          bumped.team = 'spectator';
          bumped.ready = false;
        }
      }
      target.team = opponentTeam;
      target.ready = false;
      room.activeChallengerId = target.id;
      syncRoles(room);
      touchRoom(room);

      const pub = toPublicRoom(room);
      io.to(room.code).emit('room:state', pub);
      ack?.({ ok: true, room: pub });
    });

    // 6d. Lobby, In-Match & Spectator Chat
    socket.on('room:chat', (payload: unknown) => {
      if (!checkRateLimit(socket.id, 'room_chat', 16, 8000)) return;
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room) return;
      const player = findPlayerInRoom(room, membership.memberId);
      if (!player) return;

      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const rawText = typeof p.text === 'string' ? p.text : '';
      const text = rawText.replace(/[\x00-\x1F\x7F]/g, '').trim().slice(0, 200);
      if (!text) return;

      touchRoom(room);
      const msg: ServerChatMessage = {
        id: crypto.randomUUID().slice(0, 8),
        senderId: player.id,
        senderName: player.name,
        senderRole: player.role,
        senderTeam: player.team,
        text,
        timestamp: Date.now(),
      };
      room.chatHistory.push(msg);
      if (room.chatHistory.length > 50) {
        room.chatHistory.splice(0, room.chatHistory.length - 50);
      }
      io.to(room.code).emit('room:chat', msg);
    });

    // 6e. In-Match Emote (emoji) & Quick Chat broadcast
    socket.on('room:emote', (payload: unknown) => {
      if (!checkRateLimit(socket.id, 'room_emote', 6, 4000)) return;
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room) return;
      const player = findPlayerInRoom(room, membership.memberId);
      if (!player) return;

      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const kind = p.kind === 'emoji' ? 'emoji' : p.kind === 'text' ? 'text' : null;
      if (!kind) return;
      const rawValue = typeof p.value === 'string' ? p.value : '';
      const maxLen = kind === 'emoji' ? 12 : 48;
      const value = rawValue.replace(/[\x00-\x1F\x7F]/g, '').trim().slice(0, maxLen);
      if (!value) return;

      touchRoom(room);
      io.to(room.code).emit('room:emote', {
        id: crypto.randomUUID().slice(0, 8),
        senderId: player.id,
        senderName: player.name,
        senderTeam: player.team,
        kind,
        value,
        timestamp: Date.now(),
      });
    });

    // 7. Host starts 3-second countdown
    socket.on('room:start', (_payload: unknown, ack?: (res: unknown) => void) => {
      if (!checkRateLimit(socket.id, 'room_write', 6, 10000)) return;
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room || membership.memberId !== room.host.id) {
        ack?.({ ok: false, error: 'Chỉ Host mới có quyền bắt đầu trận đấu.' });
        return;
      }
      if (room.status !== 'waiting' && room.status !== 'ended') return;

      const check = validateMatchReady(room);
      if (!check.ok) {
        ack?.({ ok: false, error: check.error });
        return;
      }

      cancelCountdown(room);
      stopRoomSimulation(room);
      room.status = 'countdown';
      room.countdownSeconds = 3;
      room.lastInputSeqByMember.clear();
      room.lastSnapshotTick = -1;
      room.lastSnapshot = null;
      touchRoom(room);
      io.to(room.code).emit('room:state', toPublicRoom(room));
      broadcastPublicRooms(io);
      ack?.({ ok: true });

      room.countdownTimer = setInterval(() => {
        if (!rooms.has(room.code) || room.status !== 'countdown') {
          cancelCountdown(room);
          return;
        }
        const recheck = validateMatchReady(room);
        if (!recheck.ok) {
          cancelCountdown(room);
          io.to(room.code).emit('room:state', toPublicRoom(room));
          broadcastPublicRooms(io);
          return;
        }
        room.countdownSeconds -= 1;
        if (room.countdownSeconds <= 0) {
          cancelCountdown(room);
          room.status = 'playing';
          room.countdownSeconds = 0;
          room.activeMatchToken = issueMatchVerificationToken(room.host.userId, room.code);
          room.matchStartedAt = Date.now();
          if (room.rules.variant === 'tower') {
            const curFloor = Math.max(1, Math.min(TOWER_TOTAL_FLOORS, Math.floor(room.rules.towerFloor || 1)));
            if (curFloor === 1 && !room.towerEntryPaid) {
              const { teamRed } = getTeams(room);
              let chargedAny = false;
              for (const rp of teamRed) {
                const u = (rp.userId ? getUserById(rp.userId) : null) || getAuthenticatedUserBySocketId(rp.socketId);
                if (u) {
                  const res = chargeTowerEntryFee(u, TOWER_ENTRY_FEE_COINS);
                  u.towerDaily = consumeTowerAttempt(u.towerDaily);
                  if (res.ok) {
                    emitCloudProfileToUser(u.id);
                    chargedAny = true;
                  } else {
                    emitCloudProfileToUser(u.id);
                    chargedAny = true;
                  }
                }
              }
              room.towerEntryPaid = true;
              if (chargedAny) {
                scheduleSave();
              }
              io.to(room.code).emit('social:notice', {
                type: 'info',
                text: `Đã thu phí vào tháp ${TOWER_ENTRY_FEE_COINS.toLocaleString()} Xu ở Tầng 1. Các tầng tiếp theo (2–10) hoàn toàn miễn phí!`,
              });
            }
          }
          if (room.rules.variant === 'raid_boss') {
            const { teamRed } = getTeams(room);
            let consumedAny = false;
            for (const rp of teamRed) {
              const u = (rp.userId ? getUserById(rp.userId) : null) || getAuthenticatedUserBySocketId(rp.socketId);
              if (u) {
                u.bossDaily = consumeBossAttempt(u.bossDaily);
                emitCloudProfileToUser(u.id);
                consumedAny = true;
              }
            }
            if (consumedAny) {
              scheduleSave();
            }
          }
          touchRoom(room);
          const pub = toPublicRoom(room);
          io.to(room.code).emit('room:state', pub);
          io.to(room.code).emit('room:match_start', { ...pub, matchToken: room.activeMatchToken });
          startServerRoomSimulation(io, room);
          broadcastPublicRooms(io);
        } else {
          io.to(room.code).emit('room:state', toPublicRoom(room));
        }
      }, 1000);
    });

    // 8. Host returns room to waiting lobby
    socket.on('room:return_lobby', () => {
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room || membership.memberId !== room.host.id) return;

      cancelCountdown(room);
      stopRoomSimulation(room);
      room.status = 'waiting';
      room.lastSnapshot = null;
      room.lastInputSeqByMember.clear();
      room.lastSnapshotTick = -1;

      if (room.autoRotateWinner && room.rules.teamSize === 1 && room.members.length >= 2) {
        const currIdx = room.members.findIndex((m) => m.id === room.activeChallengerId);
        if (currIdx >= 0) {
          const prevMember = room.members[currIdx];
          const nextIdx = (currIdx + 1) % room.members.length;
          const nextMember = room.members[nextIdx];
          if (prevMember && nextMember && prevMember.id !== nextMember.id) {
            prevMember.team = 'spectator';
            nextMember.team = room.host.team === 0 ? 1 : 0;
            room.activeChallengerId = nextMember.id;
          }
        }
      }
      for (const m of room.members) {
        m.ready = false;
      }
      syncRoles(room);

      touchRoom(room);
      const pub = toPublicRoom(room);
      io.to(room.code).emit('room:state', pub);
      io.to(room.code).emit('room:returned_lobby', pub);
      broadcastPublicRooms(io);
    });

    // 9. Explicit Leave / Close Room
    socket.on('room:leave', () => {
      leavePreviousMembership(io, socket);
    });

    socket.on('room:close', () => {
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room || membership.memberId !== room.host.id) return;
      destroyRoom(io, room, 'host_closed', 'Host đã đóng phòng.');
    });

    // 10. Every seated player (Host & Guest equally) sends battle input -> validated & fed straight into server-authoritative GameEngine
    const applyValidatedBattleInput = (
      socketId: string,
      seq: number,
      cleanActions: Record<ControlAction, boolean>,
      dtd: -1 | 0 | 1
    ) => {
      const membership = socketToRoom.get(socketId);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room || room.status !== 'playing' || !room.simEngine) return;

      const { teamRed, teamBlue } = getTeams(room);
      const seatedOrder =
        room.rules.variant === 'raid_boss' || room.rules.variant === 'tower'
          ? teamRed
          : [...teamRed, ...teamBlue];
      const fighterIndex = seatedOrder.findIndex((p) => p.id === membership.memberId);
      if (fighterIndex < 0) return;

      const prevSeq = room.lastInputSeqByMember.get(membership.memberId) ?? -1;
      if (!Number.isInteger(seq) || seq < 0 || seq <= prevSeq) return;

      room.lastInputSeqByMember.set(membership.memberId, seq);
      room.lastActivityAt = Date.now();
      room.simEngine.setRemoteInput({
        seq,
        actions: cleanActions,
        doubleTapDashDir: dtd,
        fighterIndex,
      });
    };

    socket.on('battle:input_bin', (raw: unknown) => {
      if (!checkRateLimit(socket.id, 'battle_input', 160, 1000)) return;
      const decoded = decodeInputPacketBinary(raw);
      if (!decoded) return;
      const cleanActions = {} as Record<ControlAction, boolean>;
      for (const act of CONTROL_ACTIONS) {
        cleanActions[act] = Boolean(decoded.actions[act]);
      }
      const dtd: -1 | 0 | 1 =
        decoded.doubleTapDashDir === -1 || decoded.doubleTapDashDir === 1
          ? decoded.doubleTapDashDir
          : 0;
      applyValidatedBattleInput(socket.id, decoded.seq, cleanActions, dtd);
    });

    socket.on('battle:input', (payload: unknown) => {
      if (!checkRateLimit(socket.id, 'battle_input', 160, 1000)) return;
      if (!payload || typeof payload !== 'object') return;
      const p = payload as Record<string, unknown>;
      const seq = Number(p.seq);
      if (!p.actions || typeof p.actions !== 'object') return;

      const rawActions = p.actions as Record<string, unknown>;
      const cleanActions = {} as Record<ControlAction, boolean>;
      for (const act of CONTROL_ACTIONS) {
        cleanActions[act] = Boolean(rawActions[act]);
      }
      const dtd: -1 | 0 | 1 =
        p.doubleTapDashDir === -1 || p.doubleTapDashDir === 1 ? p.doubleTapDashDir : 0;

      applyValidatedBattleInput(socket.id, seq, cleanActions, dtd);
    });

    // 10b. Online Matchmaking Queue (Ranked matches same rank; Unranked matches anyone)
    socket.on('matchmake:join', (payload: unknown, ack?: (res: unknown) => void) => {
      if (!checkRateLimit(socket.id, 'mm_join', 8, 10000)) {
        ack?.({ ok: false, error: 'Bạn thao tác tìm trận quá nhanh.' });
        return;
      }
      leavePreviousMembership(io, socket);
      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const queueMode: 'unranked' | 'ranked' = p.queueMode === 'ranked' ? 'ranked' : 'unranked';
      const authed = getAuthenticatedUserBySocketId(socket.id);
      if (queueMode === 'ranked' && !authed) {
        ack?.({ ok: false, error: 'Vui lòng đăng nhập tài khoản để tham gia Đấu Ranked!' });
        return;
      }
      const charId = sanitizeCharId(p.characterId);
      const skinCheck = sanitizeVerifiedSkin(socket.id, charId, p.skinId);
      const entry: MatchmakeEntry = {
        socketId: socket.id,
        userId: authed?.id,
        name: sanitizeName(p.name, authed?.username || 'Chiến binh'),
        queueMode,
        rankPoints: authed?.rankPoints ?? RANK_BALANCE.INITIAL_POINTS,
        characterId: charId,
        characterLevel: sanitizeCharLevel(p.characterLevel),
        skinId: skinCheck.skinId,
        victoryEffectId: sanitizeVictoryEffect(socket.id, p.victoryEffectId),
        accessories: sanitizeAccessories(p.accessories),
        accessoryLevels: sanitizeAccLevels(p.accessoryLevels),
        joinedAt: Date.now(),
      };
      matchmakingQueue.set(socket.id, entry);
      ack?.({ ok: true, queueMode, rankPoints: entry.rankPoints, waitingCount: matchmakingQueue.size });
      socket.emit('matchmake:status', {
        searching: true,
        queueMode,
        rankPoints: entry.rankPoints,
        waitingCount: matchmakingQueue.size,
      });
    });

    socket.on('matchmake:leave', () => {
      matchmakingQueue.delete(socket.id);
      socket.emit('matchmake:status', { searching: false, waitingCount: matchmakingQueue.size });
    });

    // 10c. Both winner & loser can trigger their equipped finisher effect in Online mode
    socket.on('battle:trigger_finisher', (payload: unknown) => {
      if (!checkRateLimit(socket.id, 'finisher_fx', 3, 2500)) return;
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room) return;
      const player = findPlayerInRoom(room, membership.memberId);
      if (!player) return;
      if (room.status !== 'playing' && room.status !== 'ended') return;
      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const victoryEffectId = sanitizeVictoryEffect(socket.id, p.victoryEffectId ?? player.victoryEffectId);
      if (!victoryEffectId) return;
      io.to(room.code).emit('battle:finisher', {
        memberId: player.id,
        name: player.name,
        team: player.team,
        victoryEffectId,
        timestamp: Date.now(),
      });
    });

    // 11 & 12. Legacy client snapshot / match_over events are ignored because the server is 100% authoritative.
    socket.on('battle:snapshot', () => {});
    socket.on('battle:match_over', () => {});

    // 13. Connection drop -> 20s reconnect grace timer
    socket.on('disconnect', () => {
      clearSocketRates(socket.id);
      latestSocketPing.delete(socket.id);
      matchmakingQueue.delete(socket.id);
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room) {
        socketToRoom.delete(socket.id);
        return;
      }

      const player = findPlayerInRoom(room, membership.memberId);
      if (!player || player.socketId !== socket.id) return;

      player.connected = false;
      if (player.id === room.host.id || player.team === 0 || player.team === 1) {
        cancelCountdown(room);
        socket.to(room.code).emit('room:peer_disconnected', {
          role: player.role,
          name: player.name,
          graceSeconds: Math.round(RECONNECT_GRACE_MS / 1000),
        });
      }
      io.to(room.code).emit('room:state', toPublicRoom(room));

      if (player.disconnectTimer) clearTimeout(player.disconnectTimer);
      player.disconnectTimer = setTimeout(() => {
        const currentRoom = rooms.get(room.code);
        if (!currentRoom) return;
        const currentPlayer = findPlayerInRoom(currentRoom, membership.memberId);
        if (!currentPlayer || currentPlayer.connected) return;

        if (currentPlayer.id === currentRoom.host.id) {
          destroyRoom(
            io,
            currentRoom,
            'host_disconnected',
            'Host mất kết nối quá lâu, phòng đã đóng.'
          );
        } else {
          socketToRoom.delete(currentPlayer.socketId);
          currentRoom.lastInputSeqByMember.delete(currentPlayer.id);
          const idx = currentRoom.members.findIndex((m) => m.id === currentPlayer.id);
          const wasSeated = currentPlayer.team === 0 || currentPlayer.team === 1;
          const wasPlaying = wasSeated && currentRoom.status === 'playing';
          if (idx >= 0) currentRoom.members.splice(idx, 1);

          if (wasSeated) {
            if (currentPlayer.id === currentRoom.activeChallengerId) {
              currentRoom.activeChallengerId = null;
            }
            syncRoles(currentRoom);
            const { teamRed, teamBlue } = getTeams(currentRoom);
            const collapsed =
              currentRoom.rules.variant === 'raid_boss' || currentRoom.rules.variant === 'tower'
                ? teamRed.length < 2
                : teamRed.length === 0 || teamBlue.length === 0;
            if (wasPlaying && collapsed) {
              stopRoomSimulation(currentRoom);
              currentRoom.status = 'waiting';
            }
            touchRoom(currentRoom);
            io.to(currentRoom.code).emit('room:peer_left', {
              role: 'guest',
              wasPlaying: wasPlaying && collapsed,
              message: wasPlaying
                ? `${currentPlayer.name} mất kết nối quá lâu và đã thoát trận.`
                : `${currentPlayer.name} đã mất kết nối.`,
            });
          } else {
            touchRoom(currentRoom);
          }

          io.to(currentRoom.code).emit('room:state', toPublicRoom(currentRoom));
          broadcastPublicRooms(io);
        }
      }, RECONNECT_GRACE_MS);
    });
  });

  // Periodic Ranked/Unranked Matchmaking Pairer (every 1.5s)
  setInterval(() => {
    if (matchmakingQueue.size < 2) return;
    const now = Date.now();
    const list = Array.from(matchmakingQueue.values()).sort((a, b) => a.joinedAt - b.joinedAt);
    const matched = new Set<string>();

    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (matched.has(a.socketId)) continue;
      const sockA = io.sockets.sockets.get(a.socketId);
      if (!sockA) {
        matchmakingQueue.delete(a.socketId);
        continue;
      }

      const waitSecA = Math.max(0, (now - a.joinedAt) / 1000);
      const tolA = a.queueMode === 'ranked' ? Math.min(1200, 250 + Math.floor(waitSecA / 5) * 150) : Infinity;

      let bestB: MatchmakeEntry | null = null;
      let bestDiff = Infinity;

      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (matched.has(b.socketId)) continue;
        if (b.queueMode !== a.queueMode) continue;
        if (a.userId && b.userId && a.userId === b.userId) continue;
        const sockB = io.sockets.sockets.get(b.socketId);
        if (!sockB) {
          matchmakingQueue.delete(b.socketId);
          continue;
        }
        const diff = Math.abs(a.rankPoints - b.rankPoints);
        const waitSecB = Math.max(0, (now - b.joinedAt) / 1000);
        const tolB = b.queueMode === 'ranked' ? Math.min(1200, 250 + Math.floor(waitSecB / 5) * 150) : Infinity;
        if (diff <= Math.min(tolA, tolB) && diff < bestDiff) {
          bestDiff = diff;
          bestB = b;
        }
      }

      if (!bestB) continue;
      const sockB = io.sockets.sockets.get(bestB.socketId);
      if (!sockB) continue;

      matched.add(a.socketId);
      matched.add(bestB.socketId);
      matchmakingQueue.delete(a.socketId);
      matchmakingQueue.delete(bestB.socketId);

      // Create dedicated 1v1 room & auto-start countdown
      const code = generateRoomCode();
      const hostMemberId = crypto.randomUUID().slice(0, 10);
      const guestMemberId = crypto.randomUUID().slice(0, 10);
      const hostToken = crypto.randomUUID();
      const guestToken = crypto.randomUUID();
      const mapChoices = ['city', 'colosseum', 'forest', 'volcano', 'snowpeak', 'sky_sanctum'];
      const chosenMap = mapChoices[Math.floor(Math.random() * mapChoices.length)];
      const rules: RoomRules = {
        variant: 'standard',
        queueMode: a.queueMode,
        teamSize: 1,
        mapId: chosenMap,
        roundTime: 90,
        totalRounds: 3,
        weather: 'random',
        dynamicWeather: true,
        rageEnabled: true,
        weatherEffectsEnabled: true,
      };
      const room: RoomInternal = {
        code,
        roomName: a.queueMode === 'ranked' ? `Đấu Hạng ${code}` : `Đấu Thường ${code}`,
        visibility: 'private',
        maxPlayers: 2,
        autoRotateWinner: false,
        status: 'waiting',
        countdownSeconds: 0,
        countdownTimer: null,
        host: {
          id: hostMemberId,
          userId: a.userId,
          role: 'host',
          team: 0,
          socketId: a.socketId,
          token: hostToken,
          name: a.name,
          characterId: a.characterId,
          characterLevel: a.characterLevel,
          skinId: a.skinId,
          victoryEffectId: a.victoryEffectId,
          accessories: a.accessories,
          accessoryLevels: a.accessoryLevels,
          ready: true,
          connected: true,
          wins: 0,
          pingMs: latestSocketPing.get(a.socketId)?.pingMs ?? null,
          jitterMs: latestSocketPing.get(a.socketId)?.jitterMs ?? null,
          disconnectTimer: null,
        },
        members: [
          {
            id: guestMemberId,
            userId: bestB.userId,
            role: 'guest',
            team: 1,
            socketId: bestB.socketId,
            token: guestToken,
            name: bestB.name,
            characterId: bestB.characterId,
            characterLevel: bestB.characterLevel,
            skinId: bestB.skinId,
            victoryEffectId: bestB.victoryEffectId,
            accessories: bestB.accessories,
            accessoryLevels: bestB.accessoryLevels,
            ready: true,
            connected: true,
            wins: 0,
            pingMs: latestSocketPing.get(bestB.socketId)?.pingMs ?? null,
            jitterMs: latestSocketPing.get(bestB.socketId)?.jitterMs ?? null,
            disconnectTimer: null,
          },
        ],
        activeChallengerId: guestMemberId,
        rules,
        expiresAt: now + ROOM_IDLE_TTL_MS,
        lastActivityAt: now,
        lastInputSeqByMember: new Map(),
        lastSnapshotTick: -1,
        lastSnapshot: null,
        chatHistory: [],
        simEngine: null,
      };

      rooms.set(code, room);
      socketToRoom.set(a.socketId, { code, memberId: hostMemberId });
      socketToRoom.set(bestB.socketId, { code, memberId: guestMemberId });
      sockA.join(code);
      sockB.join(code);
      const pub = toPublicRoom(room);

      sockA.emit('matchmake:matched', {
        ok: true,
        role: 'host',
        memberId: hostMemberId,
        playerToken: hostToken,
        room: pub,
        opponentName: bestB.name,
        opponentRankPoints: bestB.rankPoints,
        queueMode: a.queueMode,
      });
      sockB.emit('matchmake:matched', {
        ok: true,
        role: 'guest',
        memberId: guestMemberId,
        playerToken: guestToken,
        room: pub,
        opponentName: a.name,
        opponentRankPoints: a.rankPoints,
        queueMode: bestB.queueMode,
      });
      io.to(code).emit('room:state', pub);

      // Auto-start 3s countdown
      room.status = 'countdown';
      room.countdownSeconds = 3;
      io.to(code).emit('room:state', toPublicRoom(room));
      room.countdownTimer = setInterval(() => {
        if (!rooms.has(code) || room.status !== 'countdown') {
          cancelCountdown(room);
          return;
        }
        room.countdownSeconds -= 1;
        if (room.countdownSeconds <= 0) {
          cancelCountdown(room);
          room.status = 'playing';
          room.activeMatchToken = issueMatchVerificationToken(room.host.userId, code);
          room.matchStartedAt = Date.now();
          touchRoom(room);
          const startedPub = toPublicRoom(room);
          io.to(code).emit('room:state', startedPub);
          io.to(code).emit('room:match_start', { ...startedPub, matchToken: room.activeMatchToken });
          startServerRoomSimulation(io, room);
        } else {
          io.to(code).emit('room:state', toPublicRoom(room));
        }
      }, 1000);
    }
  }, 1500);

  // Periodic Room Expiration Sweep (every 30s)
  setInterval(() => {
    const now = Date.now();
    for (const room of rooms.values()) {
      if (now > room.expiresAt) {
        destroyRoom(io, room, 'expired', 'Phòng đã hết hạn do quá thời gian chờ.');
      }
    }
  }, 30000);

  const isDev = process.argv.includes('--dev');
  if (isDev) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.resolve(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Frx Arena! server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
