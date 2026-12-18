import express from 'express';
import http from 'http';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Server } from 'socket.io';
import type { Socket } from 'socket.io';
import { loadDb } from './server/db';
import { getPresenceStats, setupSocial } from './server/social';

type WeatherType =
  | 'sunny'
  | 'rain'
  | 'thunderstorm'
  | 'snow'
  | 'blizzard'
  | 'fog'
  | 'sandstorm'
  | 'heatwave';

type OnlineVariant = 'standard';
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
  | 'rage';

interface RoomPlayerInternal {
  id: string;
  role: OnlineRole;
  team: OnlineTeamSlot;
  socketId: string;
  token: string;
  name: string;
  characterId: string;
  characterLevel: number;
  accessories: string[];
  accessoryLevels: Record<string, number>;
  ready: boolean;
  connected: boolean;
  wins: number;
  disconnectTimer: ReturnType<typeof setTimeout> | null;
}

interface RoomRules {
  variant: OnlineVariant;
  teamSize: OnlineTeamSize;
  mapId: string;
  roundTime: number;
  totalRounds: number;
  weather: WeatherType | 'random';
  dynamicWeather: boolean;
  rageEnabled: boolean;
  weatherEffectsEnabled: boolean;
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
}

const PORT = Number(process.env.PORT || process.env.SERVER_PORT) || 25600;
const ROOM_IDLE_TTL_MS = 15 * 60 * 1000;
const RECONNECT_GRACE_MS = 20 * 1000;

const ALLOWED_CHARS = new Set([
  'doraemon',
  'baoc',
  'ninja',
  'bo_chien_binh',
  'mahoraga',
  'pyra',
  'glacius',
  'volt',
  'seraphina',
  'graviton',
  'boomer',
  'chronos',
  'kensei',
  'chef_bun_bo',
  'steve',
  'gojo',
  'sukuna',
  'megumi',
  'xi_beo',
  'goat',
  'banana_guy',
  'binh_tubi',
  'chou',
  'goku',
]);

const ALLOWED_ACCESSORIES = new Set([
  'acc_gauntlet',
  'acc_boots',
  'acc_armor',
  'acc_ring',
  'acc_charm',
  'acc_bloodgem',
  'acc_rageorb',
  'acc_scarf',
  'acc_vampiric_fang',
  'acc_feather',
  'acc_thorn_cloak',
  'acc_crit_crown',
  'acc_spirit_core',
  'acc_cursed_seal',
  'acc_armor_breaker',
  'acc_assassin_dagger',
  'acc_arcane_orb',
  'acc_war_horn',
]);

const ALLOWED_MAPS = new Set([
  'city',
  'colosseum',
  'forest',
  'factory',
  'space',
  'volcano',
  'snowpeak',
]);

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
];

const rooms = new Map<string, RoomInternal>();
const socketToRoom = new Map<string, { code: string; memberId: string }>();
const rateBuckets = new Map<string, number[]>();

function checkRateLimit(socketId: string, bucket: string, maxCount: number, windowMs: number): boolean {
  const key = `${socketId}:${bucket}`;
  const now = Date.now();
  const list = rateBuckets.get(key) || [];
  const filtered = list.filter((t) => now - t < windowMs);
  if (filtered.length >= maxCount) {
    rateBuckets.set(key, filtered);
    return false;
  }
  filtered.push(now);
  rateBuckets.set(key, filtered);
  return true;
}

function clearSocketRates(socketId: string): void {
  for (const key of rateBuckets.keys()) {
    if (key.startsWith(`${socketId}:`)) {
      rateBuckets.delete(key);
    }
  }
}

function sanitizeName(raw: unknown, fallback: string, maxLen = 20): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[<>"'`\x00-\x1F\x7F]/g, '').trim().slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : fallback;
}

function sanitizeCharId(raw: unknown): string {
  return typeof raw === 'string' && ALLOWED_CHARS.has(raw) ? raw : 'doraemon';
}

function sanitizeCharLevel(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.min(3, Math.floor(n)));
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
      if (out.length >= 2) break;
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
  const teamSize = sanitizeTeamSize(r.teamSize, base.teamSize);
  const mapId = typeof r.mapId === 'string' && ALLOWED_MAPS.has(r.mapId) ? r.mapId : base.mapId;
  const roundTime = [0, 60, 90, 120, 180].includes(Number(r.roundTime))
    ? Number(r.roundTime)
    : base.roundTime;
  const parsedRounds = Math.floor(Number(r.totalRounds));
  const totalRounds =
    Number.isFinite(parsedRounds) && parsedRounds >= 1 && parsedRounds <= 15
      ? parsedRounds
      : base.totalRounds;
  const weather =
    typeof r.weather === 'string' && ALLOWED_WEATHERS.has(r.weather)
      ? (r.weather as WeatherType | 'random')
      : base.weather;

  return {
    variant,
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
  const cap = room.rules.teamSize;

  if (room.host.team !== 0 && room.host.team !== 1) {
    room.host.team = 0;
  }

  const allPlayers = [room.host, ...room.members];
  for (const p of allPlayers) {
    if (p.team === 0 && teamRed.length < cap) {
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
  if (room.rules.teamSize === 1 && room.members.length > 0) {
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
    room.host.team === 0 ? teamBlue[0] || null : teamRed[0] || null;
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
    role: p.role,
    team: p.team,
    name: p.name,
    characterId: p.characterId,
    characterLevel: p.characterLevel,
    accessories: p.accessories,
    accessoryLevels: p.accessoryLevels,
    ready: p.ready,
    connected: p.connected,
    wins: p.wins,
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
      status: room.status,
      memberCount: 1 + room.members.length,
      maxPlayers: room.maxPlayers,
      teamSize: room.rules.teamSize,
      variant: room.rules.variant,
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

function destroyRoom(io: Server, room: RoomInternal, reason: string, message: string): void {
  cancelCountdown(room);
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
    if (wasPlaying && (teamRed.length === 0 || teamBlue.length === 0)) {
      room.status = 'waiting';
    }
    touchRoom(room);
    io.to(room.code).emit('room:peer_left', {
      role: 'guest',
      wasPlaying: wasPlaying && (teamRed.length === 0 || teamBlue.length === 0),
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
  const io = new Server(httpServer, {
    cors: { origin: true, credentials: true },
    pingInterval: 10000,
    pingTimeout: 8000,
    maxHttpBufferSize: 512 * 1024,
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

  io.on('connection', (socket) => {
    socket.on('net:ping', (clientTs: number, ack?: (serverTs: number, clientEcho: number) => void) => {
      if (typeof ack === 'function') {
        ack(Date.now(), typeof clientTs === 'number' ? clientTs : Date.now());
      }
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
      const maxPlayers = Math.max(rules.teamSize * 2, sanitizeMaxPlayers(p.maxPlayers, Math.max(6, rules.teamSize * 2)));
      const roomName = sanitizeName(p.roomName, `Phòng của ${hostName}`, 28);
      const now = Date.now();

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
          role: 'host',
          team: 0,
          socketId: socket.id,
          token,
          name: hostName,
          characterId: sanitizeCharId(p.characterId),
          characterLevel: sanitizeCharLevel(p.characterLevel),
          accessories: sanitizeAccessories(p.accessories),
          accessoryLevels: sanitizeAccLevels(p.accessoryLevels),
          ready: true,
          connected: true,
          wins: 0,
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
      };

      rooms.set(code, room);
      socketToRoom.set(socket.id, { code, memberId });
      socket.join(code);

      const state = toPublicRoom(room);
      ack?.({ ok: true, role: 'host', memberId, playerToken: token, room: state });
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

      leavePreviousMembership(io, socket);

      const token = crypto.randomUUID();
      const memberId = crypto.randomUUID().slice(0, 10);
      const { teamRed, teamBlue } = getTeams(room);
      const cap = room.rules.teamSize;

      let assignedTeam: OnlineTeamSlot = 'spectator';
      if (room.status === 'waiting' || room.status === 'ended') {
        if (teamBlue.length < cap && teamBlue.length <= teamRed.length) {
          assignedTeam = 1;
        } else if (teamRed.length < cap) {
          assignedTeam = 0;
        } else if (teamBlue.length < cap) {
          assignedTeam = 1;
        }
      }

      const member: RoomPlayerInternal = {
        id: memberId,
        role: assignedTeam === 'spectator' ? 'spectator' : 'guest',
        team: assignedTeam,
        socketId: socket.id,
        token,
        name: sanitizeName(p.name, `Người chơi ${room.members.length + 2}`),
        characterId: sanitizeCharId(p.characterId),
        characterLevel: sanitizeCharLevel(p.characterLevel),
        accessories: sanitizeAccessories(p.accessories),
        accessoryLevels: sanitizeAccLevels(p.accessoryLevels),
        ready: false,
        connected: true,
        wins: 0,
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
    socket.on('room:select', (payload: unknown) => {
      if (!checkRateLimit(socket.id, 'lobby_update', 20, 5000)) return;
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room || (room.status !== 'waiting' && room.status !== 'ended')) return;

      const player = findPlayerInRoom(room, membership.memberId);
      if (!player) return;
      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};

      if (p.characterId !== undefined) player.characterId = sanitizeCharId(p.characterId);
      if (p.characterLevel !== undefined) player.characterLevel = sanitizeCharLevel(p.characterLevel);
      if (p.accessories !== undefined) player.accessories = sanitizeAccessories(p.accessories);
      if (p.accessoryLevels !== undefined) player.accessoryLevels = sanitizeAccLevels(p.accessoryLevels);
      if (p.name !== undefined) player.name = sanitizeName(p.name, player.name);

      touchRoom(room);
      io.to(room.code).emit('room:state', toPublicRoom(room));
      if (player.role === 'host' && p.name !== undefined) {
        broadcastPublicRooms(io);
      }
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

      const { teamRed, teamBlue } = getTeams(room);
      const cap = room.rules.teamSize;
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

      const prevSize = room.rules.teamSize;
      room.rules = sanitizeRules(payload, room.rules);
      room.maxPlayers = Math.max(room.maxPlayers, room.rules.teamSize * 2);

      if (room.rules.teamSize !== prevSize) {
        cancelCountdown(room);
        // Auto-seat spectators if team size grew so players jump right into open slots
        if (room.rules.teamSize > prevSize) {
          for (const m of room.members) {
            if (m.team !== 'spectator') continue;
            const { teamRed, teamBlue } = getTeams(room);
            if (teamBlue.length < room.rules.teamSize && teamBlue.length <= teamRed.length) {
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

    // 6d. Lobby & Spectator Chat
    socket.on('room:chat', (payload: unknown) => {
      if (!checkRateLimit(socket.id, 'room_chat', 10, 8000)) return;
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room) return;
      const player = findPlayerInRoom(room, membership.memberId);
      if (!player) return;

      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const text = sanitizeName(p.text, '', 140);
      if (!text) return;

      touchRoom(room);
      io.to(room.code).emit('room:chat', {
        id: crypto.randomUUID().slice(0, 8),
        senderName: player.name,
        senderRole: player.role,
        text,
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
          touchRoom(room);
          const pub = toPublicRoom(room);
          io.to(room.code).emit('room:state', pub);
          io.to(room.code).emit('room:match_start', pub);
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

    // 10. Any seated non-host player sends battle input -> validated & tagged with authoritative fighterIndex -> forwarded to Host
    socket.on('battle:input', (payload: unknown) => {
      if (!checkRateLimit(socket.id, 'battle_input', 45, 1000)) return;
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room || room.status !== 'playing' || !room.host.connected) return;
      if (membership.memberId === room.host.id) return;

      const { teamRed, teamBlue } = getTeams(room);
      const seatedOrder = [...teamRed, ...teamBlue];
      const fighterIndex = seatedOrder.findIndex((p) => p.id === membership.memberId);
      if (fighterIndex < 0) return;

      if (!payload || typeof payload !== 'object') return;
      const p = payload as Record<string, unknown>;
      const seq = Number(p.seq);
      const prevSeq = room.lastInputSeqByMember.get(membership.memberId) ?? -1;
      if (!Number.isInteger(seq) || seq < 0 || seq <= prevSeq) return;
      if (!p.actions || typeof p.actions !== 'object') return;

      const rawActions = p.actions as Record<string, unknown>;
      const cleanActions = {} as Record<ControlAction, boolean>;
      for (const act of CONTROL_ACTIONS) {
        cleanActions[act] = Boolean(rawActions[act]);
      }
      const dtd = p.doubleTapDashDir === -1 || p.doubleTapDashDir === 1 ? p.doubleTapDashDir : 0;

      room.lastInputSeqByMember.set(membership.memberId, seq);
      room.lastActivityAt = Date.now();
      io.to(room.host.socketId).emit('battle:input', {
        seq,
        actions: cleanActions,
        doubleTapDashDir: dtd,
        fighterIndex,
      });
    });

    // 11. Host sends authoritative battle snapshot (2..8 fighters) -> broadcast to Guests AND Spectators
    socket.on('battle:snapshot', (payload: unknown) => {
      if (!checkRateLimit(socket.id, 'battle_snapshot', 40, 1000)) return;
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room || membership.memberId !== room.host.id || room.status !== 'playing') return;

      if (!payload || typeof payload !== 'object') return;
      const p = payload as Record<string, unknown>;
      const tick = Number(p.tick);
      if (!Number.isInteger(tick) || tick < 0 || tick <= room.lastSnapshotTick) return;
      if (!Array.isArray(p.fighters) || p.fighters.length < 2 || p.fighters.length > 8) return;

      room.lastSnapshotTick = tick;
      room.lastSnapshot = payload;
      room.lastActivityAt = Date.now();
      socket.to(room.code).emit('battle:snapshot', payload);
    });

    // 12. Host sends authoritative Match Over result -> broadcast & credit wins to winning team
    socket.on('battle:match_over', (payload: unknown) => {
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room || membership.memberId !== room.host.id) return;

      const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const { teamRed, teamBlue } = getTeams(room);
      const winTeam =
        p.winnerTeam === 0 || p.winnerTeam === 1
          ? p.winnerTeam
          : p.winner === 'p1'
            ? 0
            : p.winner === 'p2'
              ? 1
              : null;

      if (winTeam === 0) {
        for (const player of teamRed) player.wins += 1;
      } else if (winTeam === 1) {
        for (const player of teamBlue) player.wins += 1;
      }

      room.status = 'ended';
      touchRoom(room);
      socket.to(room.code).emit('battle:match_over', payload);
      io.to(room.code).emit('room:state', toPublicRoom(room));
      broadcastPublicRooms(io);
    });

    // 13. Connection drop -> 20s reconnect grace timer
    socket.on('disconnect', () => {
      clearSocketRates(socket.id);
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
            if (wasPlaying && (teamRed.length === 0 || teamBlue.length === 0)) {
              currentRoom.status = 'waiting';
            }
            touchRoom(currentRoom);
            io.to(currentRoom.code).emit('room:peer_left', {
              role: 'guest',
              wasPlaying: wasPlaying && (teamRed.length === 0 || teamBlue.length === 0),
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
