import { io, Socket } from 'socket.io-client';
import { getAuthToken } from './authToken';
import { soundEngine } from './audio';
import {
  decodeSnapshotBinary,
  encodeInputPacketBinary,
} from './systems/netCodec';
import {
  MatchResult,
  NetBattleMetaPacket,
  NetBattleSnapshot,
  OnlineChatMessage,
  OnlineQueueMode,
  OnlineRole,
  OnlineRoomRules,
  OnlineRoomState,
  OnlineTeamSlot,
  PublicRoomSummary,
  RemoteInputPacket,
  RoomVisibility,
} from './types';

export interface OnlineConnectionSnapshot {
  connected: boolean;
  reconnecting: boolean;
  pingMs: number | null;
  jitterMs: number | null;
  peerPings: Record<string, number>;
  peerJitters: Record<string, number>;
  role: OnlineRole | null;
  memberId: string | null;
  room: OnlineRoomState | null;
  publicRooms: PublicRoomSummary[];
  chatMessages: OnlineChatMessage[];
  unreadChatCount: number;
  latestUnreadPopup: OnlineChatMessage | null;
  error: string | null;
  matchmaking: {
    searching: boolean;
    queueMode: OnlineQueueMode;
    waitingCount: number;
    opponentName?: string;
    opponentRankPoints?: number;
  };
}

export interface PeerDisconnectNotice {
  role: OnlineRole;
  name: string;
  graceSeconds: number;
}

export interface PeerLeftNotice {
  role: OnlineRole;
  wasPlaying: boolean;
  message: string;
}

export interface RoomClosedNotice {
  code: string;
  reason: string;
  message: string;
}

type AckResponse = {
  ok: boolean;
  error?: string;
  role?: OnlineRole;
  memberId?: string;
  playerToken?: string;
  room?: OnlineRoomState;
  rooms?: PublicRoomSummary[];
  lastSnapshot?: NetBattleSnapshot | null;
  chatHistory?: OnlineChatMessage[];
};

class OnlineClientService {
  private socket: Socket | null = null;
  private state: OnlineConnectionSnapshot = {
    connected: false,
    reconnecting: false,
    pingMs: null,
    jitterMs: null,
    peerPings: {},
    peerJitters: {},
    role: null,
    memberId: null,
    room: null,
    publicRooms: [],
    chatMessages: [],
    unreadChatCount: 0,
    latestUnreadPopup: null,
    error: null,
    matchmaking: {
      searching: false,
      queueMode: 'unranked',
      waitingCount: 0,
    },
  };
  private playerToken: string | null = null;
  private lastSnapshotCache: NetBattleSnapshot | null = null;
  private pingTimer: ReturnType<typeof setTimeout> | null = null;
  private chatPopupTimer: ReturnType<typeof setTimeout> | null = null;
  private roomChatVisible = false;
  private pingInFlight = false;
  private pingSamples: number[] = [];
  private lastReportedPingMs: number | null = null;
  private lastReportedJitterMs: number | null = null;
  private stateListeners = new Set<(s: OnlineConnectionSnapshot) => void>();

  private emitState(): void {
    const snap = {
      ...this.state,
      chatMessages: [...this.state.chatMessages],
    };
    for (const cb of this.stateListeners) {
      cb(snap);
    }
  }

  public setRoomChatVisible(visible: boolean): void {
    this.roomChatVisible = visible;
    if (visible && (this.state.unreadChatCount > 0 || this.state.latestUnreadPopup)) {
      this.state.unreadChatCount = 0;
      this.state.latestUnreadPopup = null;
      if (this.chatPopupTimer) {
        clearTimeout(this.chatPopupTimer);
        this.chatPopupTimer = null;
      }
      this.emitState();
    }
  }

  public dismissUnreadChatPopup(): void {
    if (this.chatPopupTimer) {
      clearTimeout(this.chatPopupTimer);
      this.chatPopupTimer = null;
    }
    if (this.state.latestUnreadPopup) {
      this.state.latestUnreadPopup = null;
      this.emitState();
    }
  }

  private appendRoomChat(msg: OnlineChatMessage): void {
    if (!msg || !msg.id) return;
    if (this.state.chatMessages.some((m) => m.id === msg.id)) return;
    this.state.chatMessages = [...this.state.chatMessages.slice(-59), msg];
    const isFromOther = !this.state.memberId || msg.senderId !== this.state.memberId;
    if (isFromOther && !this.roomChatVisible) {
      this.state.unreadChatCount = Math.min(99, this.state.unreadChatCount + 1);
      this.state.latestUnreadPopup = msg;
      soundEngine.playSfx('notify');
      if (this.chatPopupTimer) clearTimeout(this.chatPopupTimer);
      this.chatPopupTimer = setTimeout(() => {
        this.dismissUnreadChatPopup();
      }, 4500);
    }
    this.emitState();
  }

  private resolveRoleFromRoom(room: OnlineRoomState): OnlineRole {
    if (this.state.memberId && room.host.id === this.state.memberId) {
      return 'host';
    }
    if (this.state.memberId) {
      const seated = [...(room.teamRed || []), ...(room.teamBlue || [])];
      if (seated.some((p) => p.id === this.state.memberId)) {
        return 'guest';
      }
      if (room.activeChallengerId === this.state.memberId) {
        return 'guest';
      }
    }
    if (this.state.role === 'host') return 'host';
    return 'spectator';
  }

  public getState(): OnlineConnectionSnapshot {
    return { ...this.state };
  }

  public getLastSnapshot(): NetBattleSnapshot | null {
    return this.lastSnapshotCache;
  }

  public clearSnapshotCache(): void {
    this.lastSnapshotCache = null;
  }

  public subscribeState(cb: (s: OnlineConnectionSnapshot) => void): () => void {
    this.stateListeners.add(cb);
    cb(this.getState());
    return () => {
      this.stateListeners.delete(cb);
    };
  }

  public ensureConnected(): Socket {
    if (this.socket) {
      if (!this.socket.connected) {
        this.socket.connect();
      }
      return this.socket;
    }

    const socketOptions = {
      transports: ['websocket', 'polling'],
      upgrade: true,
      rememberUpgrade: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 400,
      reconnectionDelayMax: 2500,
      timeout: 8000,
      auth: (cb: (data: Record<string, unknown>) => void) => {
        const token = getAuthToken();
        cb(token ? { token } : {});
      },
    };

    const socket = io(socketOptions);
    this.socket = socket;

    const scheduleNextPing = (delayMs?: number) => {
      if (this.pingTimer) {
        clearTimeout(this.pingTimer);
        this.pingTimer = null;
      }
      const fallbackDelay = this.state.room ? 1200 : 2500;
      this.pingTimer = setTimeout(() => {
        this.pingTimer = null;
        measurePing();
      }, delayMs ?? fallbackDelay);
    };

    const measurePing = () => {
      if (!this.socket?.connected) {
        scheduleNextPing(1500);
        return;
      }
      if (this.pingInFlight) {
        scheduleNextPing();
        return;
      }
      if (typeof document !== 'undefined' && document.hidden) {
        scheduleNextPing(2500);
        return;
      }
      this.pingInFlight = true;
      const sentPerf = performance.now();
      const timeoutId = setTimeout(() => {
        this.pingInFlight = false;
      }, 3800);

      this.socket.emit('net:ping', { ts: Date.now() }, () => {
        clearTimeout(timeoutId);
        this.pingInFlight = false;
        if (typeof document !== 'undefined' && document.hidden) {
          scheduleNextPing(2500);
          return;
        }
        const rtt = Math.max(1, Math.round(performance.now() - sentPerf));
        this.pingSamples.push(rtt);
        if (this.pingSamples.length > 5) {
          this.pingSamples.shift();
        }
        const sorted = [...this.pingSamples].sort((a, b) => a - b);
        const trimmed = sorted.length >= 4 ? sorted.slice(0, sorted.length - 1) : sorted;
        const avg = trimmed.reduce((acc, v) => acc + v, 0) / trimmed.length;
        const prev = this.state.pingMs;
        const smoothed =
          prev !== null && Math.abs(avg - prev) < 45
            ? Math.max(1, Math.round(prev * 0.35 + avg * 0.65))
            : Math.max(1, Math.round(avg));

        const meanDev =
          trimmed.length > 1
            ? Math.round(
                trimmed.reduce((acc, v) => acc + Math.abs(v - avg), 0) / trimmed.length
              )
            : 0;

        let changed = false;
        if (this.state.pingMs !== smoothed) {
          this.state.pingMs = smoothed;
          if (this.state.memberId) {
            this.state.peerPings = { ...this.state.peerPings, [this.state.memberId]: smoothed };
          }
          changed = true;
        }
        if (this.state.jitterMs !== meanDev) {
          this.state.jitterMs = meanDev;
          if (this.state.memberId) {
            this.state.peerJitters = { ...this.state.peerJitters, [this.state.memberId]: meanDev };
          }
          changed = true;
        }

        const shouldReport =
          this.lastReportedPingMs === null ||
          Math.abs(smoothed - this.lastReportedPingMs) >= 2 ||
          (this.lastReportedJitterMs === null || Math.abs(meanDev - this.lastReportedJitterMs) >= 3);
        if (shouldReport && this.socket?.connected) {
          this.lastReportedPingMs = smoothed;
          this.lastReportedJitterMs = meanDev;
          this.socket.emit('net:ping_report', { pingMs: smoothed, jitterMs: meanDev });
        }

        if (changed) {
          this.emitState();
        }
        scheduleNextPing(this.pingSamples.length < 2 ? 320 : undefined);
      });
    };

    socket.on('connect', () => {
      const wasInRoom = Boolean(this.state.room?.code && this.playerToken);
      this.pingInFlight = false;
      this.pingSamples = [];
      this.lastReportedPingMs = null;
      this.lastReportedJitterMs = null;
      this.state.connected = true;
      this.state.reconnecting = false;
      this.state.error = null;
      this.emitState();
      measurePing();

      socket.emit('room:list_public', {}, (listRes: AckResponse) => {
        if (listRes?.ok && Array.isArray(listRes.rooms)) {
          this.state.publicRooms = listRes.rooms;
          this.emitState();
        }
      });

      if (wasInRoom && this.state.room?.code && this.playerToken) {
        socket.emit(
          'room:rejoin',
          { code: this.state.room.code, playerToken: this.playerToken },
          (res: AckResponse) => {
            if (res?.ok && res.room) {
              this.state.memberId = res.memberId || this.state.memberId;
              this.state.room = res.room;
              this.state.role = res.role || this.resolveRoleFromRoom(res.room);
              this.state.error = null;
              if (Array.isArray(res.chatHistory)) {
                this.state.chatMessages = res.chatHistory.slice(-60);
              }
              if (res.lastSnapshot) {
                this.lastSnapshotCache = res.lastSnapshot;
              }
              this.emitState();
              if (res.lastSnapshot) {
                this.dispatchCustom('battle:snapshot', res.lastSnapshot);
              }
            } else {
              this.clearSession();
              this.state.error = res?.error || 'Phiên phòng đã hết hạn.';
              this.emitState();
            }
          }
        );
      }
    });

    socket.on('disconnect', () => {
      this.state.connected = false;
      this.state.reconnecting = Boolean(this.state.room);
      this.emitState();
    });

    socket.on('connect_error', () => {
      this.state.connected = false;
      this.state.reconnecting = true;
      this.emitState();
    });

    socket.on('room:public_list', (list: PublicRoomSummary[]) => {
      if (Array.isArray(list)) {
        this.state.publicRooms = list;
        this.emitState();
      }
    });

    socket.on('room:state', (room: OnlineRoomState) => {
      this.state.room = room;
      const mergedPings = { ...this.state.peerPings };
      const mergedJitters = { ...this.state.peerJitters };
      for (const m of [room.host, ...room.members]) {
        if (typeof m.pingMs === 'number') {
          mergedPings[m.id] = m.pingMs;
        }
        if (typeof m.jitterMs === 'number') {
          mergedJitters[m.id] = m.jitterMs;
        }
      }
      if (this.state.memberId && typeof this.state.pingMs === 'number') {
        mergedPings[this.state.memberId] = this.state.pingMs;
      }
      if (this.state.memberId && typeof this.state.jitterMs === 'number') {
        mergedJitters[this.state.memberId] = this.state.jitterMs;
      }
      this.state.peerPings = mergedPings;
      this.state.peerJitters = mergedJitters;
      if (room.status === 'waiting' || room.status === 'countdown') {
        this.lastSnapshotCache = null;
      }
      if (this.state.memberId) {
        this.state.role = this.resolveRoleFromRoom(room);
      }
      this.emitState();
    });

    socket.on(
      'room:pings',
      (
        payload:
          | Record<string, number>
          | { pings?: Record<string, number>; jitters?: Record<string, number> }
      ) => {
        if (!payload || typeof payload !== 'object') return;
        const wrapped = payload as {
          pings?: Record<string, number>;
          jitters?: Record<string, number>;
        };
        const pings =
          wrapped.pings && typeof wrapped.pings === 'object'
            ? wrapped.pings
            : (payload as Record<string, number>);
        const jitters =
          wrapped.jitters && typeof wrapped.jitters === 'object' ? wrapped.jitters : null;

        this.state.peerPings = { ...this.state.peerPings, ...pings };
        if (jitters) {
          this.state.peerJitters = { ...this.state.peerJitters, ...jitters };
        }
        this.emitState();
      }
    );

    socket.on('room:returned_lobby', () => {
      this.lastSnapshotCache = null;
    });

    socket.on('room:match_start', () => {
      this.lastSnapshotCache = null;
    });

    socket.on('room:chat', (msg: OnlineChatMessage) => {
      this.appendRoomChat(msg);
    });

    socket.on('battle:snapshot', (snap: NetBattleSnapshot) => {
      if (snap && !snap.isMatchOver) {
        this.lastSnapshotCache = snap;
      } else {
        this.lastSnapshotCache = null;
      }
    });

    socket.on('battle:bin', (raw: unknown) => {
      const snap = decodeSnapshotBinary(raw);
      if (!snap) return;
      if (!snap.isMatchOver) {
        const prev = this.lastSnapshotCache;
        if (prev && prev.fighters.length === snap.fighters.length) {
          for (let i = 0; i < snap.fighters.length; i++) {
            const p = prev.fighters[i];
            const n = snap.fighters[i];
            if (n.playerName === undefined && p.playerName !== undefined) n.playerName = p.playerName;
            if (n.skinId === undefined && p.skinId !== undefined) n.skinId = p.skinId;
            if (n.modelSwapId === undefined && p.modelSwapId !== undefined) n.modelSwapId = p.modelSwapId;
            if (n.skillMaxCooldowns === undefined && p.skillMaxCooldowns !== undefined) {
              n.skillMaxCooldowns = p.skillMaxCooldowns;
            }
            if (n.roundsWon === undefined && p.roundsWon !== undefined) n.roundsWon = p.roundsWon;
            if (n.damageDealt === undefined && p.damageDealt !== undefined) n.damageDealt = p.damageDealt;
            if (n.maxCombo === undefined && p.maxCombo !== undefined) n.maxCombo = p.maxCombo;
            if (n.critsLanded === undefined && p.critsLanded !== undefined) n.critsLanded = p.critsLanded;
            if (n.kills === undefined && p.kills !== undefined) n.kills = p.kills;
            if (n.skillsUsed === undefined && p.skillsUsed !== undefined) n.skillsUsed = p.skillsUsed;
            if (n.buffs === undefined && p.buffs !== undefined) n.buffs = p.buffs;
            if (n.copyReadySkills === undefined && p.copyReadySkills !== undefined) {
              n.copyReadySkills = p.copyReadySkills;
            }
            if (n.adaptedSkillNames === undefined && p.adaptedSkillNames !== undefined) {
              n.adaptedSkillNames = p.adaptedSkillNames;
            }
          }
        }
        this.lastSnapshotCache = snap;
      } else {
        this.lastSnapshotCache = null;
      }
    });

    socket.on('battle:meta', (meta: NetBattleMetaPacket) => {
      if (!meta || !Array.isArray(meta.fighters) || !this.lastSnapshotCache) return;
      for (const fm of meta.fighters) {
        const target = this.lastSnapshotCache.fighters[fm.index];
        if (!target) continue;
        target.roundsWon = fm.roundsWon;
        target.damageDealt = fm.damageDealt;
        target.maxCombo = fm.maxCombo;
        target.critsLanded = fm.critsLanded;
        target.kills = fm.kills;
        target.skillsUsed = fm.skillsUsed;
        if (fm.playerName !== undefined) target.playerName = fm.playerName;
        if (fm.skinId !== undefined) target.skinId = fm.skinId;
        if (fm.modelSwapId !== undefined) target.modelSwapId = fm.modelSwapId;
        if (fm.skillMaxCooldowns !== undefined) target.skillMaxCooldowns = fm.skillMaxCooldowns;
        target.copyReadySkills = fm.copyReadySkills;
        target.adaptedSkillNames = fm.adaptedSkillNames;
        target.buffs = fm.buffs;
      }
    });

    socket.on('battle:match_over', () => {
      this.lastSnapshotCache = null;
    });

    socket.on('room:closed', () => {
      this.clearSession();
    });

    socket.on(
      'matchmake:status',
      (payload: { searching?: boolean; queueMode?: OnlineQueueMode; waitingCount?: number }) => {
        if (!payload || typeof payload !== 'object') return;
        this.state.matchmaking = {
          ...this.state.matchmaking,
          searching: Boolean(payload.searching),
          queueMode: payload.queueMode === 'ranked' ? 'ranked' : payload.queueMode === 'unranked' ? 'unranked' : this.state.matchmaking.queueMode,
          waitingCount: Number(payload.waitingCount || 0),
        };
        this.emitState();
      }
    );

    socket.on(
      'matchmake:matched',
      (payload: {
        ok?: boolean;
        role?: OnlineRole;
        memberId?: string;
        playerToken?: string;
        room?: OnlineRoomState;
        opponentName?: string;
        opponentRankPoints?: number;
        queueMode?: OnlineQueueMode;
      }) => {
        if (!payload?.ok || !payload.room || !payload.playerToken) return;
        this.playerToken = payload.playerToken;
        this.lastSnapshotCache = null;
        this.state.memberId = payload.memberId || null;
        this.state.role = payload.role || this.resolveRoleFromRoom(payload.room);
        this.state.room = payload.room;
        this.state.matchmaking = {
          searching: false,
          queueMode: payload.queueMode === 'ranked' ? 'ranked' : 'unranked',
          waitingCount: 0,
          opponentName: payload.opponentName,
          opponentRankPoints: payload.opponentRankPoints,
        };
        this.state.error = null;
        this.emitState();
        soundEngine.playSfx('notify');
      }
    );

    if (!this.pingTimer) {
      scheduleNextPing(1200);
    }

    return socket;
  }

  private customListeners = new Map<string, Set<(payload: unknown) => void>>();

  private dispatchCustom(event: string, payload: unknown): void {
    const set = this.customListeners.get(event);
    if (!set) return;
    for (const cb of set) {
      cb(payload);
    }
  }

  public onEvent<T = unknown>(event: string, cb: (payload: T) => void): () => void {
    const socket = this.ensureConnected();
    const wrapped = (payload: T) => cb(payload);
    socket.on(event, wrapped);

    let localSet = this.customListeners.get(event);
    if (!localSet) {
      localSet = new Set();
      this.customListeners.set(event, localSet);
    }
    const customWrapped = wrapped as (payload: unknown) => void;
    localSet.add(customWrapped);

    return () => {
      socket.off(event, wrapped);
      this.customListeners.get(event)?.delete(customWrapped);
    };
  }

  public clearSession(): void {
    this.playerToken = null;
    this.lastSnapshotCache = null;
    this.state.role = null;
    this.state.memberId = null;
    this.state.room = null;
    this.state.peerPings = {};
    this.state.peerJitters = {};
    this.state.chatMessages = [];
    this.state.unreadChatCount = 0;
    this.state.latestUnreadPopup = null;
    this.state.reconnecting = false;
    this.emitState();
  }

  public requestPublicRooms(): void {
    const socket = this.ensureConnected();
    socket.emit('room:list_public', {}, (res: AckResponse) => {
      if (res?.ok && Array.isArray(res.rooms)) {
        this.state.publicRooms = res.rooms;
        this.emitState();
      }
    });
  }

  public async createRoom(payload: {
    name: string;
    roomName?: string;
    visibility?: RoomVisibility;
    maxPlayers?: number;
    autoRotateWinner?: boolean;
    characterId: string;
    characterLevel?: number;
    skinId?: string | null;
    victoryEffectId?: string | null;
    accessories: string[];
    accessoryLevels: Record<string, number>;
    rules?: Partial<OnlineRoomRules>;
  }): Promise<AckResponse> {
    const socket = this.ensureConnected();
    return new Promise((resolve) => {
      socket.emit('room:create', payload, (res: AckResponse) => {
        if (res?.ok && res.room && res.playerToken) {
          this.playerToken = res.playerToken;
          this.lastSnapshotCache = null;
          this.state.memberId = res.memberId || res.room.host.id;
          this.state.role = 'host';
          this.state.room = res.room;
          if (typeof this.state.pingMs === 'number' && this.state.memberId) {
            this.state.peerPings = { ...this.state.peerPings, [this.state.memberId]: this.state.pingMs };
            if (typeof this.state.jitterMs === 'number') {
              this.state.peerJitters = { ...this.state.peerJitters, [this.state.memberId]: this.state.jitterMs };
            }
            socket.emit('net:ping_report', {
              pingMs: this.state.pingMs,
              jitterMs: this.state.jitterMs,
            });
          }
          this.state.chatMessages = Array.isArray(res.chatHistory) ? res.chatHistory.slice(-60) : [];
          this.state.unreadChatCount = 0;
          this.state.latestUnreadPopup = null;
          this.state.error = null;
          this.emitState();
        }
        resolve(res || { ok: false, error: 'Không thể tạo phòng.' });
      });
    });
  }

  public async joinRoom(payload: {
    code: string;
    name: string;
    characterId: string;
    characterLevel?: number;
    skinId?: string | null;
    victoryEffectId?: string | null;
    accessories: string[];
    accessoryLevels: Record<string, number>;
  }): Promise<AckResponse> {
    const socket = this.ensureConnected();
    return new Promise((resolve) => {
      socket.emit('room:join', payload, (res: AckResponse) => {
        if (res?.ok && res.room && res.playerToken) {
          this.playerToken = res.playerToken;
          this.state.memberId = res.memberId || null;
          this.state.role = res.role || this.resolveRoleFromRoom(res.room);
          this.state.room = res.room;
          if (typeof this.state.pingMs === 'number' && this.state.memberId) {
            this.state.peerPings = { ...this.state.peerPings, [this.state.memberId]: this.state.pingMs };
            if (typeof this.state.jitterMs === 'number') {
              this.state.peerJitters = { ...this.state.peerJitters, [this.state.memberId]: this.state.jitterMs };
            }
            socket.emit('net:ping_report', {
              pingMs: this.state.pingMs,
              jitterMs: this.state.jitterMs,
            });
          }
          this.state.chatMessages = Array.isArray(res.chatHistory) ? res.chatHistory.slice(-60) : [];
          this.state.unreadChatCount = 0;
          this.state.latestUnreadPopup = null;
          this.state.error = null;
          this.lastSnapshotCache = res.lastSnapshot || null;
          this.emitState();

          const isPlayable =
            res.room.status === 'playing' &&
            (res.room.rules.variant === 'raid_boss' || res.room.rules.variant === 'tower'
              ? (res.room.teamRed?.length ?? 0) >= 2
              : (res.room.teamRed?.length && res.room.teamBlue?.length) || res.room.guest);
          if (isPlayable) {
            this.dispatchCustom('room:match_start', res.room);
          }
        }
        resolve(res || { ok: false, error: 'Không thể tham gia phòng.' });
      });
    });
  }

  public updateSelection(payload: {
    name?: string;
    characterId?: string;
    characterLevel?: number;
    skinId?: string | null;
    victoryEffectId?: string | null;
    accessories?: string[];
    accessoryLevels?: Record<string, number>;
  }): void {
    this.ensureConnected().emit('room:select', payload);
  }

  public async updateSelectionChecked(payload: {
    name?: string;
    characterId?: string;
    characterLevel?: number;
    skinId?: string | null;
    victoryEffectId?: string | null;
    accessories?: string[];
    accessoryLevels?: Record<string, number>;
  }): Promise<AckResponse> {
    const socket = this.ensureConnected();
    return new Promise((resolve) => {
      socket.emit('room:select', payload, (res: AckResponse) => {
        resolve(res || { ok: true });
      });
    });
  }

  public setReady(ready: boolean): void {
    this.ensureConnected().emit('room:ready', { ready });
  }

  public updateRules(rules: Partial<OnlineRoomRules>): void {
    this.ensureConnected().emit('room:update_rules', rules);
  }

  public updateSettings(settings: {
    visibility?: RoomVisibility;
    roomName?: string;
    maxPlayers?: number;
    autoRotateWinner?: boolean;
  }): void {
    this.ensureConnected().emit('room:update_settings', settings);
  }

  public setChallenger(memberId: string): void {
    this.ensureConnected().emit('room:set_challenger', { memberId });
  }

  public async switchTeam(targetTeam: OnlineTeamSlot): Promise<AckResponse> {
    const socket = this.ensureConnected();
    return new Promise((resolve) => {
      socket.emit('room:switch_team', { targetTeam }, (res: AckResponse) => {
        resolve(res || { ok: false, error: 'Không thể đổi đội.' });
      });
    });
  }

  public sendChat(text: string): void {
    if (!text.trim()) return;
    this.ensureConnected().emit('room:chat', { text: text.trim() });
  }

  public sendEmote(kind: 'emoji' | 'text', value: string): void {
    const clean = value.trim();
    if (!clean) return;
    this.ensureConnected().emit('room:emote', { kind, value: clean });
  }

  public async startMatch(): Promise<{ ok: boolean; error?: string }> {
    const socket = this.ensureConnected();
    return new Promise((resolve) => {
      socket.emit('room:start', {}, (res: { ok: boolean; error?: string }) => {
        resolve(res || { ok: false, error: 'Không thể bắt đầu trận đấu.' });
      });
    });
  }

  public returnToLobby(): void {
    this.ensureConnected().emit('room:return_lobby');
  }

  public leaveRoom(): void {
    if (this.socket) {
      this.socket.emit('room:leave');
    }
    this.clearSession();
  }

  public closeRoom(): void {
    if (this.socket) {
      this.socket.emit('room:close');
    }
    this.clearSession();
  }

  public sendInput(packet: RemoteInputPacket): void {
    if (!this.socket?.connected || (this.state.role !== 'host' && this.state.role !== 'guest')) return;
    const bin = encodeInputPacketBinary(packet);
    if (packet.isHeartbeat) {
      this.socket.volatile.emit('battle:input_bin', bin);
    } else {
      this.socket.emit('battle:input_bin', bin);
    }
  }

  public sendSnapshot(snapshot: NetBattleSnapshot): void {
    if (!this.socket?.connected || this.state.role !== 'host') return;
    const hasUrgentEvents = Array.isArray(snapshot.events) && snapshot.events.length > 0;
    if (hasUrgentEvents || snapshot.isMatchOver) {
      this.socket.emit('battle:snapshot', snapshot);
    } else {
      this.socket.volatile.emit('battle:snapshot', snapshot);
    }
  }

  public sendMatchOver(result: MatchResult): void {
    if (!this.socket?.connected || this.state.role !== 'host') return;
    this.socket.emit('battle:match_over', result);
  }

  public async joinMatchmaking(payload: {
    queueMode: OnlineQueueMode;
    name: string;
    characterId: string;
    characterLevel?: number;
    skinId?: string | null;
    victoryEffectId?: string | null;
    accessories: string[];
    accessoryLevels: Record<string, number>;
  }): Promise<AckResponse> {
    const socket = this.ensureConnected();
    return new Promise((resolve) => {
      socket.emit('matchmake:join', payload, (res: AckResponse) => {
        if (res?.ok) {
          this.state.matchmaking = {
            ...this.state.matchmaking,
            searching: true,
            queueMode: payload.queueMode,
          };
          this.emitState();
        }
        resolve(res || { ok: false, error: 'Không thể bắt đầu tìm trận.' });
      });
    });
  }

  public leaveMatchmaking(): void {
    if (this.socket?.connected) {
      this.socket.emit('matchmake:leave');
    }
    this.state.matchmaking = {
      ...this.state.matchmaking,
      searching: false,
    };
    this.emitState();
  }

  public triggerFinisher(victoryEffectId?: string | null): void {
    if (!this.socket?.connected) return;
    this.socket.emit('battle:trigger_finisher', { victoryEffectId: victoryEffectId ?? undefined });
  }
}

export const onlineClient = new OnlineClientService();
export type { OnlineChatMessage, PublicRoomSummary };
