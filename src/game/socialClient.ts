import { clearAuthToken, setAuthToken } from './authToken';
import { soundEngine } from './audio';
import { onlineClient } from './onlineClient';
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
  RecentMatchSummary,
  ServerAlertPayload,
  WhatsNewPayload,
} from './types';

export type FriendPresenceStatus = 'offline' | 'online' | 'in_lobby' | 'playing';

export interface AuthUser {
  id: string;
  username: string;
}

export interface FriendEntry {
  id: string;
  username: string;
  status: FriendPresenceStatus;
  pingMs?: number | null;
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

export interface DbStorageInfo {
  dataDir: string;
  dbPath: string;
  backupDir: string;
  backupCount: number;
  latestBackupAt: number | null;
  userCount: number;
  giftCodeCount: number;
  dbSizeBytes: number;
  usingCustomDataDir: boolean;
}

export interface AdminSnapshot {
  users: AdminUserEntry[];
  giftCodes: GiftCodeEntry[];
  events: EventsState;
  whatsNew?: WhatsNewPayload;
  adminWhatsNewDraft?: WhatsNewPayload;
  customWhatsNewEnabled?: boolean;
  storageInfo?: DbStorageInfo;
}

export interface DirectMessage {
  id: string;
  fromId: string;
  toId: string;
  text: string;
  createdAt: number;
  readByRecipient: boolean;
}

export interface DirectMessagePreview {
  text: string;
  fromId: string;
  createdAt: number;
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
  favoriteCharacters?: string[];
  showcaseSkins?: string[];
  stats: PlayerStats;
  missions: MissionState;
  redeemedCodes: string[];
  dailyWheel: DailyWheelState;
  bossDaily?: BossDailyState;
  charStats: Record<string, { matches: number; wins: number }>;
  recentMatches: RecentMatchSummary[];
}

export interface SocialSnapshot {
  user: AuthUser | null;
  authChecked: boolean;
  online: number;
  accounts: number;
  friends: FriendEntry[];
  incoming: PendingUserEntry[];
  outgoing: PendingUserEntry[];
  directoryUsers: FriendEntry[];
  invites: RoomInvitePayload[];
  notices: SocialNoticeItem[];
  events: EventsState;
  whatsNew: WhatsNewPayload | null;
  activeAlert: ServerAlertPayload | null;
  cloudProfile: CloudProfileSyncData | null;
  /** Tăng 1 mỗi lần server gửi cloudProfile mới (để UI biết đây là bản mới, không phải bản clone cũ). */
  cloudProfileSeq: number;
  conversations: Record<string, DirectMessage[]>;
  unreadByFriend: Record<string, number>;
  lastMessages: Record<string, DirectMessagePreview>;
  totalUnreadDm: number;
}

export interface SocialAck {
  ok: boolean;
  error?: string;
  message?: string;
  token?: string;
  matchToken?: string;
  user?: AuthUser;
  cloudProfile?: CloudProfileSyncData;
  publicProfile?: PublicPlayerProfile;
  whatsNew?: WhatsNewPayload;
  adminWhatsNewDraft?: WhatsNewPayload;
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
}

class SocialClientService {
  private initialized = false;
  private listeners = new Set<(snap: SocialSnapshot) => void>();
  private adminListeners = new Set<(snap: AdminSnapshot | null) => void>();
  private inviteTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private noticeTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private alertTimer: ReturnType<typeof setTimeout> | null = null;

  private state: SocialSnapshot = {
    user: null,
    authChecked: false,
    online: 0,
    accounts: 0,
    friends: [],
    incoming: [],
    outgoing: [],
    directoryUsers: [],
    invites: [],
    notices: [],
    events: { x2CoinBoost: false, updatedAt: 0 },
    whatsNew: null,
    activeAlert: null,
    cloudProfile: null,
    cloudProfileSeq: 0,
    conversations: {},
    unreadByFriend: {},
    lastMessages: {},
    totalUnreadDm: 0,
  };

  private adminState: AdminSnapshot | null = null;
  private activeChatFriendId: string | null = null;

  private computeTotalUnread(unread: Record<string, number>): number {
    let total = 0;
    for (const count of Object.values(unread)) {
      total += count;
    }
    return total;
  }

  private emit(): void {
    const copy: SocialSnapshot = {
      ...this.state,
      friends: [...this.state.friends],
      incoming: [...this.state.incoming],
      outgoing: [...this.state.outgoing],
      directoryUsers: [...this.state.directoryUsers],
      invites: [...this.state.invites],
      notices: [...this.state.notices],
      events: { ...this.state.events },
      whatsNew: this.state.whatsNew ? { ...this.state.whatsNew } : null,
      activeAlert: this.state.activeAlert ? { ...this.state.activeAlert } : null,
      cloudProfile: this.state.cloudProfile ? { ...this.state.cloudProfile } : null,
      conversations: { ...this.state.conversations },
      unreadByFriend: { ...this.state.unreadByFriend },
      lastMessages: { ...this.state.lastMessages },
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
      directoryUsers: [...this.state.directoryUsers],
      invites: [...this.state.invites],
      notices: [...this.state.notices],
      events: { ...this.state.events },
      whatsNew: this.state.whatsNew ? { ...this.state.whatsNew } : null,
      activeAlert: this.state.activeAlert ? { ...this.state.activeAlert } : null,
      cloudProfile: this.state.cloudProfile ? { ...this.state.cloudProfile } : null,
      conversations: { ...this.state.conversations },
      unreadByFriend: { ...this.state.unreadByFriend },
      lastMessages: { ...this.state.lastMessages },
    };
  }

  public getAdminState(): AdminSnapshot | null {
    if (!this.adminState) return null;
    return {
      users: [...this.adminState.users],
      giftCodes: [...this.adminState.giftCodes],
      events: { ...this.adminState.events },
      whatsNew: this.adminState.whatsNew ? { ...this.adminState.whatsNew } : undefined,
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
      socket.emit('whatsnew:get', {}, (res: SocialAck) => {
        if (res?.ok && res.whatsNew) {
          this.state.whatsNew = res.whatsNew;
          this.emit();
        }
      });
    });

    socket.on(
      'auth:state',
      (payload: { user: AuthUser | null; invalidToken?: boolean; cloudProfile?: CloudProfileSyncData }) => {
        if (payload?.invalidToken) {
          clearAuthToken();
        }
        this.state.user = payload?.user ?? null;
        this.state.authChecked = true;
        this.state.cloudProfile = payload?.cloudProfile ?? null;
        if (this.state.cloudProfile) this.state.cloudProfileSeq += 1;
        if (!this.state.user) {
          this.state.friends = [];
          this.state.incoming = [];
          this.state.outgoing = [];
          this.state.directoryUsers = [];
          this.state.conversations = {};
          this.state.unreadByFriend = {};
          this.state.lastMessages = {};
          this.state.totalUnreadDm = 0;
          this.state.cloudProfile = null;
        }
        this.emit();
      }
    );

    socket.on(
      'profile:cloud_update',
      (payload: { cloudProfile?: CloudProfileSyncData }) => {
        if (payload?.cloudProfile && this.state.user) {
          this.state.cloudProfile = payload.cloudProfile;
          this.state.cloudProfileSeq += 1;
          this.emit();
        }
      }
    );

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

    socket.on('whatsnew:state', (payload: WhatsNewPayload) => {
      if (!payload || typeof payload !== 'object') return;
      this.state.whatsNew = payload;
      if (this.adminState) {
        this.adminState = { ...this.adminState, whatsNew: payload };
        this.emitAdmin();
      }
      this.emit();
    });

    socket.on('server:alert', (payload: ServerAlertPayload) => {
      if (!payload || typeof payload.message !== 'string') return;
      if (this.alertTimer) {
        clearTimeout(this.alertTimer);
        this.alertTimer = null;
      }
      this.state.activeAlert = payload;
      soundEngine.playSfx('notify');
      this.emit();
      const duration = Math.max(2000, Math.min(8000, Number(payload.durationMs || 4000)));
      this.alertTimer = setTimeout(() => {
        this.dismissAlert();
      }, duration);
    });

    socket.on('admin:state', (payload: AdminSnapshot) => {
      if (!payload || typeof payload !== 'object') return;
      this.adminState = {
        users: Array.isArray(payload.users) ? payload.users : [],
        giftCodes: Array.isArray(payload.giftCodes) ? payload.giftCodes : [],
        events: payload.events || { ...this.state.events },
        whatsNew: payload.whatsNew || this.state.whatsNew || undefined,
        adminWhatsNewDraft: payload.adminWhatsNewDraft || this.adminState?.adminWhatsNewDraft,
        storageInfo: payload.storageInfo || this.adminState?.storageInfo,
      };
      if (payload.events) {
        this.state.events = {
          x2CoinBoost: Boolean(payload.events.x2CoinBoost),
          updatedAt: Number(payload.events.updatedAt || 0),
        };
      }
      if (payload.whatsNew) {
        this.state.whatsNew = payload.whatsNew;
      }
      this.emit();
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
        soundEngine.playSfx('notify');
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

    socket.on(
      'dm:summary',
      (payload: {
        unreadByFriend?: Record<string, number>;
        lastMessages?: Record<string, DirectMessagePreview>;
      }) => {
        if (!payload || typeof payload !== 'object') return;
        const unread =
          payload.unreadByFriend && typeof payload.unreadByFriend === 'object'
            ? { ...payload.unreadByFriend }
            : {};
        if (this.activeChatFriendId && unread[this.activeChatFriendId]) {
          delete unread[this.activeChatFriendId];
        }
        this.state.unreadByFriend = unread;
        this.state.lastMessages =
          payload.lastMessages && typeof payload.lastMessages === 'object'
            ? { ...payload.lastMessages }
            : {};
        this.state.totalUnreadDm = this.computeTotalUnread(unread);
        this.emit();
      }
    );

    socket.on('dm:message', (payload: { message?: DirectMessage }) => {
      const msg = payload?.message;
      const myId = this.state.user?.id;
      if (!msg || !myId) return;
      const friendId = msg.fromId === myId ? msg.toId : msg.fromId;
      const prevList = this.state.conversations[friendId] || [];
      if (prevList.some((m) => m.id === msg.id)) return;

      this.state.conversations = {
        ...this.state.conversations,
        [friendId]: [...prevList.slice(-99), msg],
      };
      this.state.lastMessages = {
        ...this.state.lastMessages,
        [friendId]: {
          text: msg.text,
          fromId: msg.fromId,
          createdAt: msg.createdAt,
        },
      };

      if (msg.fromId === friendId && this.activeChatFriendId === friendId) {
        void this.markConversationRead(friendId);
      } else if (msg.fromId === friendId) {
        const senderName = this.state.friends.find((f) => f.id === friendId)?.username || 'Bạn bè';
        soundEngine.playSfx('notify');
        this.pushNotice(
          'info',
          `${senderName}: ${msg.text.slice(0, 65)}${msg.text.length > 65 ? '…' : ''}`
        );
      }
      this.emit();
    });
  }

  public dismissAlert(): void {
    if (this.alertTimer) {
      clearTimeout(this.alertTimer);
      this.alertTimer = null;
    }
    if (this.state.activeAlert) {
      this.state.activeAlert = null;
      this.emit();
    }
  }

  public pushNotice(type: 'info' | 'success' | 'warn' | 'error', text: string): void {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    this.state.notices = [{ id, type, text }, ...this.state.notices].slice(0, 4);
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
        if (res?.cloudProfile) {
          this.state.cloudProfile = res.cloudProfile;
          this.state.cloudProfileSeq += 1;
          this.emit();
        }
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
      // Luôn kéo hồ sơ riêng của tài khoản này từ server ngay sau khi xác thực.
      await this.syncPullProfile();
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
      // Luôn kéo hồ sơ riêng của tài khoản này từ server ngay sau khi xác thực.
      await this.syncPullProfile();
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
    this.state.directoryUsers = [];
    this.state.conversations = {};
    this.state.unreadByFriend = {};
    this.state.lastMessages = {};
    this.state.totalUnreadDm = 0;
    this.state.cloudProfile = null;
    this.state.cloudProfileSeq = 0;
    this.activeChatFriendId = null;
    this.emit();
    return res;
  }

  public async syncSocial(): Promise<SocialAck> {
    if (!this.state.user) return { ok: false, error: 'Chưa đăng nhập.' };
    return this.emitWithAck('social:sync', {});
  }

  public async syncPullProfile(): Promise<SocialAck> {
    if (!this.state.user) return { ok: false, error: 'Chưa đăng nhập.' };
    return this.emitWithAck('profile:sync_pull', {});
  }

  public async syncPushProfile(payload: {
    coins?: number;
    unlockedCharacters?: string[];
    characterLevels?: Record<string, number>;
    unlockedAccessories?: string[];
    accessoryLevels?: Record<string, number>;
    accessorySlots?: number;
    equippedP1Accessories?: string[];
    equippedP2Accessories?: string[];
    ownedCosmetics?: string[];
    equippedProfileFrame?: string | null;
    equippedVictoryEffect?: string | null;
    equippedModelSwap?: string | null;
    favoriteCharacters?: string[];
    showcaseSkins?: string[];
    unlockedAchievements?: string[];
    equippedSkins?: Record<string, string>;
    stats?: PlayerStats;
    missions?: MissionState;
    redeemedCodes?: string[];
    dailyWheel?: DailyWheelState;
    bossDaily?: BossDailyState;
  }): Promise<SocialAck> {
    if (!this.state.user) return { ok: false, error: 'Chưa đăng nhập.' };
    return this.emitWithAck('profile:sync_push', payload);
  }

  public async getPublicProfile(query: {
    userId?: string;
    username?: string;
  }): Promise<SocialAck> {
    return this.emitWithAck('profile:get_public', query);
  }

  public async updateProfileSettings(payload: {
    profileHidden?: boolean;
    equippedTitle?: string;
    showcaseSkins?: string[];
  }): Promise<SocialAck> {
    return this.emitWithAck('profile:update_settings', payload);
  }

  public async uploadMatchComboClip(
    matchId: string,
    clip: ComboHighlightClip
  ): Promise<SocialAck> {
    if (!this.state.user) return { ok: false, error: 'Chưa đăng nhập.' };
    return this.emitWithAck('match:upload_combo_clip', { matchId, clip });
  }

  public async getMatchComboClip(
    matchId: string,
    userId?: string
  ): Promise<SocialAck> {
    return this.emitWithAck('match:get_combo_clip', { matchId, userId });
  }

  public async getLeaderboard(
    category: LeaderboardCategory,
    period: LeaderboardPeriod
  ): Promise<SocialAck> {
    return this.emitWithAck('leaderboard:get', { category, period });
  }

  public async grantMissionTicket(tickets = 1): Promise<SocialAck> {
    if (!this.state.user) return { ok: false, error: 'Chưa đăng nhập.' };
    return this.emitWithAck('mission:grant_ticket', { tickets });
  }

  public async rollSkinGacha(
    count: 1 | 5 | 10,
    currency: 'tickets' | 'coins' = 'tickets',
    clientCoins?: number
  ): Promise<SocialAck> {
    return this.emitWithAck('gacha:roll_skin', { count, currency, clientCoins });
  }

  public async equipSkin(charId: string, skinId: string | null): Promise<SocialAck> {
    if (!this.state.user) return { ok: false, error: 'Chưa đăng nhập.' };
    return this.emitWithAck('skin:equip', { charId, skinId });
  }

  public async issueMatchToken(): Promise<SocialAck> {
    return this.emitWithAck('match:issue_token', {});
  }

  public async submitVerifiedMatchResult(payload: {
    matchToken: string;
    mode: string;
    botDifficulty?: string;
    totalRounds?: number;
    p1CharId: string;
    p2CharId: string;
    won: boolean;
    durationSeconds: number;
    maxCombo: number;
    p1MinHpPct?: number;
    p1WasHit?: boolean;
    roundPerfectExpert?: boolean;
    roundWonAtLowHp3?: boolean;
    bossNoHpLost?: boolean;
    coinsEarned?: number;
  }): Promise<SocialAck> {
    if (!this.state.user) return { ok: false, error: 'Chưa đăng nhập.' };
    return this.emitWithAck('match:submit_result', payload);
  }

  public async fetchWhatsNew(): Promise<SocialAck> {
    const res = await this.emitWithAck('whatsnew:get', {});
    if (res.ok && res.whatsNew) {
      this.state.whatsNew = res.whatsNew;
      this.emit();
    }
    return res;
  }

  public async fetchDirectoryUsers(
    query?: string
  ): Promise<SocialAck & { directory?: FriendEntry[] }> {
    if (!this.state.user) {
      return { ok: false, error: 'Vui lòng đăng nhập để xem danh sách người chơi.' };
    }
    const res = await this.emitWithAck<SocialAck & { directory?: FriendEntry[] }>('users:list', {
      query: query?.trim() || '',
    });
    if (res.ok && Array.isArray(res.directory)) {
      this.state.directoryUsers = res.directory;
      this.emit();
    }
    return res;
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

  public setActiveChatFriend(friendId: string | null): void {
    this.activeChatFriendId = friendId;
    if (friendId && this.state.unreadByFriend[friendId]) {
      const nextUnread = { ...this.state.unreadByFriend };
      delete nextUnread[friendId];
      this.state.unreadByFriend = nextUnread;
      this.state.totalUnreadDm = this.computeTotalUnread(nextUnread);
      this.emit();
      void this.markConversationRead(friendId);
    }
  }

  public async loadConversation(
    friendId: string
  ): Promise<SocialAck & { messages?: DirectMessage[] }> {
    const res = await this.emitWithAck<SocialAck & { messages?: DirectMessage[] }>('dm:history', {
      friendId,
    });
    if (res.ok && Array.isArray(res.messages)) {
      this.state.conversations = {
        ...this.state.conversations,
        [friendId]: res.messages,
      };
      if (this.state.unreadByFriend[friendId]) {
        const nextUnread = { ...this.state.unreadByFriend };
        delete nextUnread[friendId];
        this.state.unreadByFriend = nextUnread;
        this.state.totalUnreadDm = this.computeTotalUnread(nextUnread);
      }
      this.emit();
    }
    return res;
  }

  public async markConversationRead(friendId: string): Promise<SocialAck> {
    return this.emitWithAck('dm:mark_read', { friendId });
  }

  public async sendDirectMessage(
    friendId: string,
    text: string
  ): Promise<SocialAck & { dmMessage?: DirectMessage }> {
    const res = await this.emitWithAck<SocialAck & { dmMessage?: DirectMessage }>('dm:send', {
      friendId,
      text,
    });
    if (res.ok && res.dmMessage) {
      const msg = res.dmMessage;
      const prevList = this.state.conversations[friendId] || [];
      if (!prevList.some((m) => m.id === msg.id)) {
        this.state.conversations = {
          ...this.state.conversations,
          [friendId]: [...prevList.slice(-99), msg],
        };
      }
      this.state.lastMessages = {
        ...this.state.lastMessages,
        [friendId]: {
          text: msg.text,
          fromId: msg.fromId,
          createdAt: msg.createdAt,
        },
      };
      this.emit();
    }
    return res;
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
        whatsNew: res.whatsNew,
        adminWhatsNewDraft: res.adminWhatsNewDraft,
        storageInfo: res.storageInfo,
      };
      this.state.events = { ...res.events };
      if (res.whatsNew) this.state.whatsNew = res.whatsNew;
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
        whatsNew: res.whatsNew,
        adminWhatsNewDraft: res.adminWhatsNewDraft,
        storageInfo: res.storageInfo,
      };
      this.state.events = { ...res.events };
      if (res.whatsNew) this.state.whatsNew = res.whatsNew;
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

  public async updateAdminWhatsNew(payload: {
    version: string;
    subtitle: string;
    sections: WhatsNewPayload['sections'];
    giftTitle?: string;
    giftSubtitle?: string;
    giftCodes?: WhatsNewPayload['giftCodes'];
  }): Promise<SocialAck> {
    const res = await this.emitWithAck('admin:update_whats_new', payload);
    if (res.ok && res.whatsNew) {
      this.state.whatsNew = res.whatsNew;
      if (this.adminState) {
        this.adminState = {
          ...this.adminState,
          whatsNew: res.whatsNew,
          adminWhatsNewDraft: res.adminWhatsNewDraft || this.adminState.adminWhatsNewDraft,
          customWhatsNewEnabled: Boolean(res.whatsNew.customEnabled),
        };
        this.emitAdmin();
      }
      this.emit();
    }
    return res;
  }

  public async toggleCustomWhatsNew(enabled: boolean): Promise<SocialAck> {
    const res = await this.emitWithAck('admin:toggle_custom_whats_new', { enabled });
    if (res.ok && res.whatsNew) {
      this.state.whatsNew = res.whatsNew;
      if (this.adminState) {
        this.adminState = {
          ...this.adminState,
          whatsNew: res.whatsNew,
          adminWhatsNewDraft: res.adminWhatsNewDraft || this.adminState.adminWhatsNewDraft,
          customWhatsNewEnabled: Boolean(res.whatsNew.customEnabled),
        };
        this.emitAdmin();
      }
      this.emit();
    }
    return res;
  }

  public async sendAdminAlert(message: string): Promise<SocialAck> {
    return this.emitWithAck('admin:send_alert', { message });
  }

  public async exportAdminDatabase(): Promise<
    SocialAck & { json?: string; filename?: string; storageInfo?: DbStorageInfo }
  > {
    const res = await this.emitWithAck<
      SocialAck & { json?: string; filename?: string; storageInfo?: DbStorageInfo }
    >('admin:export_db', {});
    if (res.ok && res.storageInfo && this.adminState) {
      this.adminState = { ...this.adminState, storageInfo: res.storageInfo };
      this.emitAdmin();
    }
    return res;
  }

  public async importAdminDatabase(
    json: string
  ): Promise<SocialAck & Partial<AdminSnapshot>> {
    const res = await this.emitWithAck<SocialAck & Partial<AdminSnapshot>>('admin:import_db', {
      json,
    });
    if (res.ok && res.users && res.giftCodes && res.events) {
      this.adminState = {
        users: res.users,
        giftCodes: res.giftCodes,
        events: res.events,
        whatsNew: res.whatsNew,
        adminWhatsNewDraft: res.adminWhatsNewDraft,
        storageInfo: res.storageInfo,
      };
      this.state.events = { ...res.events };
      if (res.whatsNew) this.state.whatsNew = res.whatsNew;
      this.emit();
      this.emitAdmin();
    }
    return res;
  }
}

export const socialClient = new SocialClientService();
