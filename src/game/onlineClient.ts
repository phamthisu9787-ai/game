import { io, Socket } from 'socket.io-client';
import { getAuthToken } from './authToken';
import { soundEngine } from './audio';
import {
  MatchResult,
  NetBattleSnapshot,
  OnlineChatMessage,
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
  peerPings: Record<string, number>;
  role: OnlineRole | null;
  memberId: string | null;
  room: OnlineRoomState | null;
  publicRooms: PublicRoomSummary[];
  chatMessages: OnlineChatMessage[];
  unreadChatCount: number;
  latestUnreadPopup: OnlineChatMessage | null;
  error: string | null;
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
    peerPings: {},
    role: null,
    memberId: null,
    room: null,
    publicRooms: [],
    chatMessages: [],
    unreadChatCount: 0,
    latestUnreadPopup: null,
    error: null,
  };
  private playerToken: string | null = null;
  private lastSnapshotCache: NetBattleSnapshot | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private chatPopupTimer: ReturnType<typeof setTimeout> | null = null;
  private roomChatVisible = false;
  private pingInFlight = false;
  private pingSamples: number[] = [];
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

    const measurePing = () => {
      if (!this.socket?.connected || this.pingInFlight) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      this.pingInFlight = true;
      const sentPerf = performance.now();
      const timeoutId = setTimeout(() => {
        this.pingInFlight = false;
      }, 4500);

      this.socket.emit(
        'net:ping',
        { ts: Date.now(), pingMs: this.state.pingMs },
        () => {
          clearTimeout(timeoutId);
          this.pingInFlight = false;
          if (typeof document !== 'undefined' && document.hidden) return;
          const rtt = Math.max(1, Math.round(performance.now() - sentPerf));
          this.pingSamples.push(rtt);
          if (this.pingSamples.length > 3) {
            this.pingSamples.shift();
          }
          const sorted = [...this.pingSamples].sort((a, b) => a - b);
          const median = sorted[Math.floor(sorted.length / 2)];
          if (this.state.pingMs !== median) {
            this.state.pingMs = median;
            if (this.state.memberId) {
              this.state.peerPings = { ...this.state.peerPings, [this.state.memberId]: median };
            }
            this.emitState();
          }
        }
      );
    };

    socket.on('connect', () => {
      const wasInRoom = Boolean(this.state.room?.code && this.playerToken);
      this.pingInFlight = false;
      this.pingSamples = [];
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
              if (res.lastSnapshot && (this.state.role === 'guest' || this.state.role === 'spectator')) {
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
      for (const m of [room.host, ...room.members]) {
        if (typeof m.pingMs === 'number') {
          mergedPings[m.id] = m.pingMs;
        }
      }
      this.state.peerPings = mergedPings;
      if (room.status === 'waiting' || room.status === 'countdown') {
        this.lastSnapshotCache = null;
      }
      if (this.state.memberId) {
        this.state.role = this.resolveRoleFromRoom(room);
      }
      this.emitState();
    });

    socket.on('room:pings', (pings: Record<string, number>) => {
      if (pings && typeof pings === 'object') {
        this.state.peerPings = { ...this.state.peerPings, ...pings };
        this.emitState();
      }
    });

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

    socket.on('battle:match_over', () => {
      this.lastSnapshotCache = null;
    });

    socket.on('room:closed', () => {
      this.clearSession();
    });

    if (!this.pingTimer) {
      this.pingTimer = setInterval(measurePing, 2500);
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
          this.state.chatMessages = Array.isArray(res.chatHistory) ? res.chatHistory.slice(-60) : [];
          this.state.unreadChatCount = 0;
          this.state.latestUnreadPopup = null;
          this.state.error = null;
          this.lastSnapshotCache = res.lastSnapshot || null;
          this.emitState();

          const isPlayable =
            res.room.status === 'playing' &&
            (res.room.rules.variant === 'raid_boss'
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
    accessories?: string[];
    accessoryLevels?: Record<string, number>;
  }): void {
    this.ensureConnected().emit('room:select', payload);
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
    if (!this.socket?.connected || this.state.role !== 'guest') return;
    this.socket.emit('battle:input', packet);
  }

  public sendSnapshot(snapshot: NetBattleSnapshot): void {
    if (!this.socket?.connected || this.state.role !== 'host') return;
    this.socket.emit('battle:snapshot', snapshot);
  }

  public sendMatchOver(result: MatchResult): void {
    if (!this.socket?.connected || this.state.role !== 'host') return;
    this.socket.emit('battle:match_over', result);
  }
}

export const onlineClient = new OnlineClientService();
export type { OnlineChatMessage, PublicRoomSummary };
