import { clearAuthToken, setAuthToken } from './authToken';
import { onlineClient } from './onlineClient';

export type FriendPresenceStatus = 'offline' | 'online' | 'in_lobby' | 'playing';

export interface AuthUser {
  id: string;
  username: string;
}

export interface FriendEntry {
  id: string;
  username: string;
  status: FriendPresenceStatus;
}

export interface PendingUserEntry {
  id: string;
  username: string;
}

export interface RoomInvitePayload {
  id: string;
  fromId: string;
  fromName: string;
  code: string;
  roomName: string;
  receivedAt: number;
}

export interface SocialNoticeItem {
  id: string;
  type: 'info' | 'success' | 'warn' | 'error';
  text: string;
}

export interface EventsState {
  x2CoinBoost: boolean;
  updatedAt: number;
}

export interface GiftCodeEntry {
  code: string;
  coins: number;
  unlockCharacters: string[];
  unlockAccessories: string[];
  maxUses: number;
  usedCount: number;
  createdAt: number;
}

export interface AdminUserEntry {
  id: string;
  username: string;
  status: FriendPresenceStatus;
  friendsCount: number;
  createdAt: number;
}

export interface AdminSnapshot {
  users: AdminUserEntry[];
  giftCodes: GiftCodeEntry[];
  events: EventsState;
}

export interface SocialSnapshot {
  user: AuthUser | null;
  authChecked: boolean;
  online: number;
  accounts: number;
  friends: FriendEntry[];
  incoming: PendingUserEntry[];
  outgoing: PendingUserEntry[];
  invites: RoomInvitePayload[];
  notices: SocialNoticeItem[];
  events: EventsState;
}

export interface SocialAck {
  ok: boolean;
  error?: string;
  message?: string;
  token?: string;
  user?: AuthUser;
}

class SocialClientService {
  private initialized = false;
  private listeners = new Set<(snap: SocialSnapshot) => void>();
  private adminListeners = new Set<(snap: AdminSnapshot | null) => void>();
  private inviteTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private noticeTimers = new Map<string, ReturnType<typeof setTimeout>>();

  private state: SocialSnapshot = {
    user: null,
    authChecked: false,
    online: 0,
    accounts: 0,
    friends: [],
    incoming: [],
    outgoing: [],
    invites: [],
    notices: [],
    events: { x2CoinBoost: false, updatedAt: 0 },
  };

  private adminState: AdminSnapshot | null = null;

  private emit(): void {
    const copy: SocialSnapshot = {
      ...this.state,
      friends: [...this.state.friends],
      incoming: [...this.state.incoming],
      outgoing: [...this.state.outgoing],
      invites: [...this.state.invites],
      notices: [...this.state.notices],
      events: { ...this.state.events },
    };
    for (const cb of this.listeners) {
      cb(copy);
    }
  }

  private emitAdmin(): void {
    const copy = this.getAdminState();
    for (const cb of this.adminListeners) {
      cb(copy);
    }
  }

  public getState(): SocialSnapshot {
    return {
      ...this.state,
      friends: [...this.state.friends],
      incoming: [...this.state.incoming],
      outgoing: [...this.state.outgoing],
      invites: [...this.state.invites],
      notices: [...this.state.notices],
      events: { ...this.state.events },
    };
  }

  public getAdminState(): AdminSnapshot | null {
    if (!this.adminState) return null;
    return {
      users: [...this.adminState.users],
      giftCodes: [...this.adminState.giftCodes],
      events: { ...this.adminState.events },
    };
  }

  public subscribe(cb: (snap: SocialSnapshot) => void): () => void {
    this.listeners.add(cb);
    cb(this.getState());
    return () => {
      this.listeners.delete(cb);
    };
  }

  public subscribeAdmin(cb: (snap: AdminSnapshot | null) => void): () => void {
    this.adminListeners.add(cb);
    cb(this.getAdminState());
    return () => {
      this.adminListeners.delete(cb);
    };
  }

  public init(): void {
    if (this.initialized) return;
    this.initialized = true;

    const socket = onlineClient.ensureConnected();

    socket.on('connect', () => {
      socket.emit('presence:get', {}, (res: SocialAck & { online?: number; accounts?: number }) => {
        if (res?.ok && typeof res.online === 'number') {
          this.state.online = res.online;
          this.state.accounts = res.accounts ?? this.state.accounts;
          this.emit();
        }
      });
      socket.emit('events:get', {}, (res: SocialAck & { events?: EventsState }) => {
        if (res?.ok && res.events) {
          this.state.events = {
            x2CoinBoost: Boolean(res.events.x2CoinBoost),
            updatedAt: Number(res.events.updatedAt || 0),
          };
          this.emit();
        }
      });
    });

    socket.on('auth:state', (payload: { user: AuthUser | null; invalidToken?: boolean }) => {
      if (payload?.invalidToken) {
        clearAuthToken();
      }
      this.state.user = payload?.user ?? null;
      this.state.authChecked = true;
      if (!this.state.user) {
        this.state.friends = [];
        this.state.incoming = [];
        this.state.outgoing = [];
      }
      this.emit();
    });

    socket.on('presence:count', (payload: { online?: number; accounts?: number }) => {
      if (typeof payload?.online === 'number') {
        this.state.online = payload.online;
      }
      if (typeof payload?.accounts === 'number') {
        this.state.accounts = payload.accounts;
      }
      this.emit();
    });

    socket.on('events:state', (payload: EventsState) => {
      if (!payload || typeof payload !== 'object') return;
      this.state.events = {
        x2CoinBoost: Boolean(payload.x2CoinBoost),
        updatedAt: Number(payload.updatedAt || 0),
      };
      if (this.adminState) {
        this.adminState = { ...this.adminState, events: { ...this.state.events } };
        this.emitAdmin();
      }
      this.emit();
    });

    socket.on('admin:state', (payload: AdminSnapshot) => {
      if (!payload || typeof payload !== 'object') return;
      this.adminState = {
        users: Array.isArray(payload.users) ? payload.users : [],
        giftCodes: Array.isArray(payload.giftCodes) ? payload.giftCodes : [],
        events: payload.events || { ...this.state.events },
      };
      if (payload.events) {
        this.state.events = {
          x2CoinBoost: Boolean(payload.events.x2CoinBoost),
          updatedAt: Number(payload.events.updatedAt || 0),
        };
        this.emit();
      }
      this.emitAdmin();
    });

    socket.on(
      'social:state',
      (payload: {
        friends?: FriendEntry[];
        incoming?: PendingUserEntry[];
        outgoing?: PendingUserEntry[];
      }) => {
        this.state.friends = Array.isArray(payload?.friends) ? payload.friends : [];
        this.state.incoming = Array.isArray(payload?.incoming) ? payload.incoming : [];
        this.state.outgoing = Array.isArray(payload?.outgoing) ? payload.outgoing : [];
        this.emit();
      }
    );

    socket.on(
      'invite:received',
      (payload: { id?: string; fromId: string; fromName: string; code: string; roomName: string }) => {
        if (!payload?.code || !payload?.fromName) return;
        const inviteId = payload.id || `${payload.fromId}_${payload.code}_${Date.now()}`;
        const invite: RoomInvitePayload = {
          id: inviteId,
          fromId: payload.fromId,
          fromName: payload.fromName,
          code: payload.code,
          roomName: payload.roomName || `Phòng của ${payload.fromName}`,
          receivedAt: Date.now(),
        };

        // Replace older invite from the same sender/room to keep toasts clean
        const existingSame = this.state.invites.find(
          (i) => i.fromId === invite.fromId && i.code === invite.code
        );
        if (existingSame) {
          const oldTimer = this.inviteTimers.get(existingSame.id);
          if (oldTimer) clearTimeout(oldTimer);
          this.inviteTimers.delete(existingSame.id);
        }

        this.state.invites = [
          invite,
          ...this.state.invites.filter((i) => !(i.fromId === invite.fromId && i.code === invite.code)),
        ].slice(0, 3);
        this.emit();

        const timer = setTimeout(() => {
          this.dismissInvite(inviteId);
        }, 60000);
        this.inviteTimers.set(inviteId, timer);
      }
    );

    socket.on(
      'social:notice',
      (payload: { type?: 'info' | 'success' | 'warn' | 'error'; text?: string }) => {
        if (!payload?.text) return;
        this.pushNotice(payload.type || 'info', payload.text);
      }
    );
  }

  public pushNotice(type: 'info' | 'success' | 'warn' | 'error', text: string): void {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    this.state.notices = [{ id, type, text }, ...this.state.notices].slice(0, 3);
    this.emit();
    const timer = setTimeout(() => {
      this.dismissNotice(id);
    }, 5500);
    this.noticeTimers.set(id, timer);
  }

  public dismissInvite(id: string): void {
    const timer = this.inviteTimers.get(id);
    if (timer) {
      clearTimeout(timer);
      this.inviteTimers.delete(id);
    }
    const next = this.state.invites.filter((i) => i.id !== id);
    if (next.length !== this.state.invites.length) {
      this.state.invites = next;
      this.emit();
    }
  }

  public dismissNotice(id: string): void {
    const timer = this.noticeTimers.get(id);
    if (timer) {
      clearTimeout(timer);
      this.noticeTimers.delete(id);
    }
    const next = this.state.notices.filter((n) => n.id !== id);
    if (next.length !== this.state.notices.length) {
      this.state.notices = next;
      this.emit();
    }
  }

  private emitWithAck<T extends SocialAck = SocialAck>(
    event: string,
    payload?: unknown
  ): Promise<T> {
    this.init();
    const socket = onlineClient.ensureConnected();
    return new Promise((resolve) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve({ ok: false, error: 'Kết nối máy chủ quá lâu, vui lòng thử lại.' } as T);
        }
      }, 10000);

      socket.emit(event, payload ?? {}, (res: T) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(res || ({ ok: false, error: 'Phản hồi không hợp lệ.' } as T));
      });
    });
  }

  public async register(username: string, password: string): Promise<SocialAck> {
    const res = await this.emitWithAck('auth:register', { username, password });
    if (res.ok && res.token && res.user) {
      setAuthToken(res.token);
      this.state.user = res.user;
      this.state.authChecked = true;
      this.emit();
      void this.syncSocial();
    }
    return res;
  }

  public async login(username: string, password: string): Promise<SocialAck> {
    const res = await this.emitWithAck('auth:login', { username, password });
    if (res.ok && res.token && res.user) {
      setAuthToken(res.token);
      this.state.user = res.user;
      this.state.authChecked = true;
      this.emit();
      void this.syncSocial();
    }
    return res;
  }

  public async logout(): Promise<SocialAck> {
    const res = await this.emitWithAck('auth:logout', {});
    clearAuthToken();
    this.state.user = null;
    this.state.friends = [];
    this.state.incoming = [];
    this.state.outgoing = [];
    this.emit();
    return res;
  }

  public async syncSocial(): Promise<SocialAck> {
    if (!this.state.user) return { ok: false, error: 'Chưa đăng nhập.' };
    return this.emitWithAck('social:sync', {});
  }

  public async requestFriend(username: string): Promise<SocialAck> {
    return this.emitWithAck('friends:request', { username });
  }

  public async respondFriend(userId: string, accept: boolean): Promise<SocialAck> {
    return this.emitWithAck('friends:respond', { userId, accept });
  }

  public async cancelFriend(userId: string): Promise<SocialAck> {
    return this.emitWithAck('friends:cancel', { userId });
  }

  public async removeFriend(userId: string): Promise<SocialAck> {
    return this.emitWithAck('friends:remove', { userId });
  }

  public async inviteFriend(friendId: string): Promise<SocialAck> {
    return this.emitWithAck('friends:invite', { friendId });
  }

  public async redeemGiftCode(code: string): Promise<SocialAck & { giftCode?: GiftCodeEntry }> {
    return this.emitWithAck<SocialAck & { giftCode?: GiftCodeEntry }>('giftcode:redeem', { code });
  }

  public async unlockAdmin(secret: string): Promise<SocialAck & Partial<AdminSnapshot>> {
    const res = await this.emitWithAck<SocialAck & Partial<AdminSnapshot>>('admin:unlock', {
      secret,
    });
    if (res.ok && res.users && res.giftCodes && res.events) {
      this.adminState = {
        users: res.users,
        giftCodes: res.giftCodes,
        events: res.events,
      };
      this.state.events = { ...res.events };
      this.emit();
      this.emitAdmin();
    }
    return res;
  }

  public async fetchAdminState(): Promise<SocialAck & Partial<AdminSnapshot>> {
    const res = await this.emitWithAck<SocialAck & Partial<AdminSnapshot>>('admin:state', {});
    if (res.ok && res.users && res.giftCodes && res.events) {
      this.adminState = {
        users: res.users,
        giftCodes: res.giftCodes,
        events: res.events,
      };
      this.state.events = { ...res.events };
      this.emit();
      this.emitAdmin();
    }
    return res;
  }

  public async createAdminCode(input: {
    code: string;
    coins: number;
    unlockCharacters: string[];
    unlockAccessories: string[];
    maxUses: number;
  }): Promise<SocialAck & { giftCode?: GiftCodeEntry; giftCodes?: GiftCodeEntry[] }> {
    const res = await this.emitWithAck<
      SocialAck & { giftCode?: GiftCodeEntry; giftCodes?: GiftCodeEntry[] }
    >('admin:create_code', input);
    if (res.ok && res.giftCodes && this.adminState) {
      this.adminState = { ...this.adminState, giftCodes: res.giftCodes };
      this.emitAdmin();
    }
    return res;
  }

  public async deleteAdminCode(
    code: string
  ): Promise<SocialAck & { giftCodes?: GiftCodeEntry[] }> {
    const res = await this.emitWithAck<SocialAck & { giftCodes?: GiftCodeEntry[] }>(
      'admin:delete_code',
      { code }
    );
    if (res.ok && res.giftCodes && this.adminState) {
      this.adminState = { ...this.adminState, giftCodes: res.giftCodes };
      this.emitAdmin();
    }
    return res;
  }

  public async toggleX2CoinBoost(
    enabled: boolean
  ): Promise<SocialAck & { events?: EventsState }> {
    const res = await this.emitWithAck<SocialAck & { events?: EventsState }>(
      'admin:toggle_x2_coins',
      { enabled }
    );
    if (res.ok && res.events) {
      this.state.events = { ...res.events };
      if (this.adminState) {
        this.adminState = { ...this.adminState, events: { ...res.events } };
        this.emitAdmin();
      }
      this.emit();
    }
    return res;
  }
}

export const socialClient = new SocialClientService();
