import crypto from 'crypto';
import type { Server, Socket } from 'socket.io';
import {
  createSession,
  createUser,
  DbEventsState,
  DbGiftCode,
  DbUser,
  deleteGiftCode,
  deleteSessionByToken,
  findSessionByToken,
  getAccountCount,
  getAllGiftCodes,
  getAllUsers,
  getEventsState,
  getGiftCode,
  getUserById,
  getUserByUsername,
  incrementGiftCodeUsage,
  scheduleSave,
  setX2CoinBoost,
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

interface AckResult {
  ok: boolean;
  error?: string;
  message?: string;
  token?: string;
  user?: { id: string; username: string };
  online?: number;
  accounts?: number;
  events?: DbEventsState;
  giftCode?: DbGiftCode;
  giftCodes?: DbGiftCode[];
  users?: AdminUserSummary[];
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

export function setupSocial(io: Server, deps: SetupSocialDeps): void {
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

    socket.emit('auth:state', {
      user: { id: user.id, username: user.username },
    });
    socket.emit('social:state', buildSocialState(user));
    if (wasOffline) {
      notifyFriendsOfUser(user.id);
    }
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
    };
    for (const sid of adminSockets) {
      io.to(sid).emit('admin:state', payload);
    }
  };

  io.on('connection', (socket) => {
    connectedSockets.add(socket.id);
    socket.emit('presence:count', getPresenceStats());
    socket.emit('events:state', getEventsState());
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
      ack?.({ ok: true });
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

    socket.on('disconnect', () => {
      connectedSockets.delete(socket.id);
      adminSockets.delete(socket.id);
      unbindSocketUser(socket);
      broadcastPresenceDebounced();
    });
  });
}
