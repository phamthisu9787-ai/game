import { io, Socket } from 'socket.io-client';
import { getAuthToken } from './authToken';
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
  role: OnlineRole | null;
  memberId: string | null;
  room: OnlineRoomState | null;
  publicRooms: PublicRoomSummary[];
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
};

class OnlineClientService {
  private socket: Socket | null = null;
  private state: OnlineConnectionSnapshot = {
    connected: false,
    reconnecting: false,
    pingMs: null,
    role: null,
    memberId: null,
    room: null,
    publicRooms: [],
    error: null,
  };
  private playerToken: string | null = null;
  private lastSnapshotCache: NetBattleSnapshot | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private stateListeners = new Set<(s: OnlineConnectionSnapshot) => void>();

  private emitState(): void {
    const snap = { ...this.state };
    for (const cb of this.stateListeners) {
      cb(snap);
    }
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
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 500,
      reconnectionDelayMax: 3000,
      auth: (cb: (data: Record<string, unknown>) => void) => {
        const token = getAuthToken();
        cb(token ? { token } : {});
      },
    };

    const socket = io(socketOptions);
    this.socket = socket;

    socket.on('connect', () => {
      const wasInRoom = Boolean(this.state.room?.code && this.playerToken);
      this.state.connected = true;
      this.state.reconnecting = false;
      this.state.error = null;
      this.emitState();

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
      if (this.state.memberId) {
        this.state.role = this.resolveRoleFromRoom(room);
      }
      this.emitState();
    });

    socket.on('battle:snapshot', (snap: NetBattleSnapshot) => {
      this.lastSnapshotCache = snap;
    });

    socket.on('room:closed', () => {
      this.clearSession();
    });

    if (!this.pingTimer) {
      this.pingTimer = setInterval(() => {
        if (!this.socket?.connected) return;
        const sentAt = performance.now();
        this.socket.emit('net:ping', Date.now(), () => {
          this.state.pingMs = Math.max(1, Math.round(performance.now() - sentAt));
          this.emitState();
        });
      }, 3000);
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
          this.state.error = null;
          this.lastSnapshotCache = res.lastSnapshot || null;
          this.emitState();

          if (
            res.room.status === 'playing' &&
            ((res.room.teamRed?.length && res.room.teamBlue?.length) || res.room.guest)
          ) {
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
