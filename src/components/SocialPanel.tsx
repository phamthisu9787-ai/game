import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Globe,
  LogIn,
  LogOut,
  Send,
  ShieldAlert,
  Trash2,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { soundEngine } from '../game/audio';
import { onlineClient, OnlineConnectionSnapshot } from '../game/onlineClient';
import {
  FriendPresenceStatus,
  RoomInvitePayload,
  socialClient,
  SocialSnapshot,
} from '../game/socialClient';

interface SocialPanelProps {
  hidden?: boolean;
  onJoinInvite: (code: string) => void;
}

type AuthTab = 'login' | 'register';
type SocialTab = 'friends' | 'requests' | 'add';

const USERNAME_REGEX = /^[A-Za-z0-9_]{3,16}$/;

const STATUS_META: Record<
  FriendPresenceStatus,
  { label: string; dotClass: string; badgeClass: string; order: number }
> = {
  playing: {
    label: 'Đang đấu',
    dotClass: 'bg-rose-400',
    badgeClass: 'bg-rose-500/15 border-rose-500/40 text-rose-300',
    order: 0,
  },
  in_lobby: {
    label: 'Trong phòng chờ',
    dotClass: 'bg-sky-400',
    badgeClass: 'bg-sky-500/15 border-sky-500/40 text-sky-300',
    order: 1,
  },
  online: {
    label: 'Online',
    dotClass: 'bg-emerald-400',
    badgeClass: 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300',
    order: 2,
  },
  offline: {
    label: 'Offline',
    dotClass: 'bg-slate-500',
    badgeClass: 'bg-slate-800/80 border-slate-700 text-slate-400',
    order: 3,
  },
};

export const SocialPanel: React.FC<SocialPanelProps> = ({ hidden = false, onJoinInvite }) => {
  const [social, setSocial] = useState<SocialSnapshot>(() => socialClient.getState());
  const [conn, setConn] = useState<OnlineConnectionSnapshot>(() => onlineClient.getState());
  const [isOpen, setIsOpen] = useState(false);

  // Auth form state
  const [authTab, setAuthTab] = useState<AuthTab>('login');
  const [usernameInput, setUsernameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Social drawer state
  const [socialTab, setSocialTab] = useState<SocialTab>('friends');
  const [addUsername, setAddUsername] = useState('');
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [panelFeedback, setPanelFeedback] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  // Confirm leaving existing room when accepting an invite
  const [pendingInviteConfirm, setPendingInviteConfirm] = useState<RoomInvitePayload | null>(null);
  const [nowTs, setNowTs] = useState(() => Date.now());

  useEffect(() => {
    socialClient.init();
    const unsubSocial = socialClient.subscribe(setSocial);
    const unsubConn = onlineClient.subscribeState(setConn);

    const onOpenEvent = () => {
      setIsOpen(true);
      setAuthError(null);
      setPanelFeedback(null);
    };
    window.addEventListener('frx:open-social', onOpenEvent);

    return () => {
      unsubSocial();
      unsubConn();
      window.removeEventListener('frx:open-social', onOpenEvent);
    };
  }, []);

  // Sync friend presence immediately on open & every 8s while open
  useEffect(() => {
    if (!isOpen || !social.user) return;
    void socialClient.syncSocial();
    const timer = setInterval(() => {
      void socialClient.syncSocial();
    }, 8000);
    return () => clearInterval(timer);
  }, [isOpen, social.user?.id]);

  // Countdown tick for active invite toasts
  useEffect(() => {
    if (social.invites.length === 0) return;
    setNowTs(Date.now());
    const timer = setInterval(() => setNowTs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [social.invites.length]);

  const sortedFriends = useMemo(() => {
    return [...social.friends].sort((a, b) => {
      const orderDiff = STATUS_META[a.status].order - STATUS_META[b.status].order;
      if (orderDiff !== 0) return orderDiff;
      return a.username.localeCompare(b.username);
    });
  }, [social.friends]);

  const room = conn.room;
  const canInviteToRoom = Boolean(
    room &&
      (room.status === 'waiting' || room.status === 'ended') &&
      1 + room.members.length < room.maxPlayers
  );

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = usernameInput.trim();
    if (!USERNAME_REGEX.test(trimmed)) {
      setAuthError('Tên đăng nhập phải từ 3–16 ký tự gồm chữ cái, số hoặc dấu _.');
      return;
    }
    if (passwordInput.length < 6 || passwordInput.length > 64) {
      setAuthError('Mật khẩu phải từ 6–64 ký tự.');
      return;
    }

    soundEngine.playSfx('click');
    setAuthBusy(true);
    setAuthError(null);

    const res =
      authTab === 'login'
        ? await socialClient.login(trimmed, passwordInput)
        : await socialClient.register(trimmed, passwordInput);

    setAuthBusy(false);
    if (!res.ok) {
      setAuthError(res.error || 'Thao tác thất bại, vui lòng thử lại.');
      return;
    }

    setPasswordInput('');
    setPanelFeedback({
      type: 'success',
      text: res.message || (authTab === 'login' ? 'Đăng nhập thành công!' : 'Đăng ký thành công!'),
    });
  };

  const handleLogout = async () => {
    soundEngine.playSfx('click');
    setAuthBusy(true);
    await socialClient.logout();
    setAuthBusy(false);
    setConfirmRemoveId(null);
    setPanelFeedback(null);
  };

  const handleSendFriendRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = addUsername.trim();
    if (!USERNAME_REGEX.test(trimmed)) {
      setPanelFeedback({
        type: 'error',
        text: 'Username không hợp lệ (3–16 ký tự chữ, số hoặc _).',
      });
      return;
    }

    soundEngine.playSfx('click');
    setActionBusyId('add_friend');
    setPanelFeedback(null);
    const res = await socialClient.requestFriend(trimmed);
    setActionBusyId(null);

    if (res.ok) {
      setAddUsername('');
      setPanelFeedback({
        type: 'success',
        text: res.message || `Đã gửi lời mời tới ${trimmed}.`,
      });
    } else {
      setPanelFeedback({
        type: 'error',
        text: res.error || 'Không thể gửi lời mời kết bạn.',
      });
    }
  };

  const handleRespondRequest = async (userId: string, accept: boolean) => {
    soundEngine.playSfx('click');
    setActionBusyId(`resp:${userId}`);
    setPanelFeedback(null);
    const res = await socialClient.respondFriend(userId, accept);
    setActionBusyId(null);
    if (!res.ok) {
      setPanelFeedback({ type: 'error', text: res.error || 'Thao tác thất bại.' });
    } else if (res.message) {
      setPanelFeedback({ type: 'success', text: res.message });
    }
  };

  const handleCancelOutgoing = async (userId: string) => {
    soundEngine.playSfx('click');
    setActionBusyId(`cancel:${userId}`);
    setPanelFeedback(null);
    const res = await socialClient.cancelFriend(userId);
    setActionBusyId(null);
    if (!res.ok) {
      setPanelFeedback({ type: 'error', text: res.error || 'Không thể hủy lời mời.' });
    }
  };

  const handleRemoveFriend = async (userId: string) => {
    if (confirmRemoveId !== userId) {
      setConfirmRemoveId(userId);
      return;
    }
    soundEngine.playSfx('click');
    setActionBusyId(`remove:${userId}`);
    setPanelFeedback(null);
    const res = await socialClient.removeFriend(userId);
    setActionBusyId(null);
    setConfirmRemoveId(null);
    if (!res.ok) {
      setPanelFeedback({ type: 'error', text: res.error || 'Không thể xóa bạn.' });
    } else if (res.message) {
      setPanelFeedback({ type: 'info', text: res.message });
    }
  };

  const handleInviteFriend = async (friendId: string) => {
    soundEngine.playSfx('click');
    setActionBusyId(`invite:${friendId}`);
    setPanelFeedback(null);
    const res = await socialClient.inviteFriend(friendId);
    setActionBusyId(null);
    if (!res.ok) {
      setPanelFeedback({ type: 'error', text: res.error || 'Không thể gửi lời mời phòng.' });
    } else {
      setPanelFeedback({
        type: 'success',
        text: res.message || 'Đã gửi lời mời vào phòng!',
      });
    }
  };

  const handleClickJoinInvite = (invite: RoomInvitePayload) => {
    soundEngine.unlock();
    soundEngine.playSfx('click');
    if (conn.room) {
      if (conn.room.code === invite.code) {
        socialClient.dismissInvite(invite.id);
        setIsOpen(false);
        socialClient.pushNotice('info', `Bạn đang ở trong phòng #${invite.code} rồi.`);
        return;
      }
      setPendingInviteConfirm(invite);
      return;
    }
    socialClient.dismissInvite(invite.id);
    setIsOpen(false);
    onJoinInvite(invite.code);
  };

  const handleConfirmLeaveAndJoin = () => {
    if (!pendingInviteConfirm) return;
    const targetCode = pendingInviteConfirm.code;
    const inviteId = pendingInviteConfirm.id;
    setPendingInviteConfirm(null);
    socialClient.dismissInvite(inviteId);
    setIsOpen(false);
    onJoinInvite(targetCode);
  };

  if (hidden) return null;

  const totalPendingCount = social.incoming.length + social.outgoing.length;

  return (
    <>
      {/* Top-center Room Invites & Social Notices */}
      {(social.invites.length > 0 || social.notices.length > 0) && (
        <div className="fixed top-3 left-1/2 -translate-x-1/2 z-[75] w-[calc(100%-1.5rem)] max-w-md flex flex-col gap-2 pointer-events-none">
          {social.invites.map((invite) => {
            const secsLeft = Math.max(
              0,
              Math.ceil((invite.receivedAt + 60000 - nowTs) / 1000)
            );
            return (
              <div
                key={invite.id}
                className="pointer-events-auto bg-[#141824]/95 backdrop-blur-md border border-amber-400/70 rounded-xl p-3.5 shadow-2xl shadow-black/60 flex flex-col gap-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
                      <span className="text-xs font-bold uppercase tracking-wider text-amber-300">
                        Lời mời vào phòng
                      </span>
                      <span className="text-[11px] font-mono-num text-slate-400 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {secsLeft}s
                      </span>
                    </div>
                    <p className="text-sm text-white mt-1 leading-snug">
                      <strong className="text-amber-300">{invite.fromName}</strong> mời bạn tham gia{' '}
                      <span className="font-semibold text-sky-300">{invite.roomName}</span>{' '}
                      <span className="font-mono-num text-xs text-slate-300">(#{invite.code})</span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => socialClient.dismissInvite(invite.id)}
                    className="p-1 text-slate-400 hover:text-white rounded"
                    aria-label="Đóng thông báo mời"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleClickJoinInvite(invite)}
                    className="flex-1 min-h-[40px] px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs uppercase tracking-wide transition-colors"
                  >
                    Tham gia
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playSfx('click');
                      socialClient.dismissInvite(invite.id);
                    }}
                    className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-semibold text-xs transition-colors"
                  >
                    Bỏ qua
                  </button>
                </div>
              </div>
            );
          })}

          {social.notices.map((n) => (
            <div
              key={n.id}
              className={`pointer-events-auto rounded-lg px-3.5 py-2.5 border shadow-lg flex items-center justify-between gap-2 text-xs font-medium backdrop-blur-md ${
                n.type === 'success'
                  ? 'bg-emerald-950/95 border-emerald-500/60 text-emerald-200'
                  : n.type === 'error'
                    ? 'bg-red-950/95 border-red-500/60 text-red-200'
                    : n.type === 'warn'
                      ? 'bg-amber-950/95 border-amber-500/60 text-amber-200'
                      : 'bg-[#141824]/95 border-sky-500/60 text-sky-200'
              }`}
            >
              <span>{n.text}</span>
              <button
                type="button"
                onClick={() => socialClient.dismissNotice(n.id)}
                className="p-0.5 opacity-75 hover:opacity-100 shrink-0"
                aria-label="Đóng"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Confirm Leave Room Modal before accepting invite */}
      {pendingInviteConfirm && (
        <div className="fixed inset-0 z-[85] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#141824] border border-amber-500/50 rounded-xl max-w-md w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center gap-2.5 text-amber-300">
              <ShieldAlert className="w-5 h-5 shrink-0" />
              <h3 className="font-display text-xl font-bold uppercase text-white">
                Chuyển Sang Phòng Mới?
              </h3>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed">
              {conn.role === 'host' ? (
                <>
                  Bạn đang là <strong className="text-amber-300">Chủ phòng #{conn.room?.code}</strong>. Nếu rời đi để tham gia phòng của{' '}
                  <strong className="text-white">{pendingInviteConfirm.fromName}</strong>, phòng hiện tại sẽ bị{' '}
                  <strong className="text-red-400">đóng</strong>.
                </>
              ) : (
                <>
                  Bạn đang ở trong phòng <strong className="text-sky-300">#{conn.room?.code}</strong>. Bạn có muốn rời phòng này để tham gia phòng của{' '}
                  <strong className="text-white">{pendingInviteConfirm.fromName}</strong>?
                </>
              )}
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setPendingInviteConfirm(null)}
                className="min-h-[44px] px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold uppercase"
              >
                Ở lại phòng
              </button>
              <button
                type="button"
                onClick={handleConfirmLeaveAndJoin}
                className="min-h-[44px] px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold uppercase"
              >
                Rời &amp; Tham gia
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom-right Floating Online & Social Button */}
      <button
        type="button"
        onClick={() => {
          soundEngine.unlock();
          soundEngine.playSfx('click');
          setIsOpen(true);
        }}
        className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-4 z-[60] flex items-center gap-2 px-3.5 min-h-[44px] bg-[#141824]/95 hover:bg-[#1C2233] border border-slate-700 hover:border-emerald-500/60 rounded-lg shadow-xl shadow-black/50 text-xs sm:text-sm font-semibold text-slate-100 transition-colors"
      >
        <span className="text-emerald-400 leading-none text-sm">●</span>
        <span className="font-mono-num">{social.online} online</span>
        {social.user && (
          <span className="hidden sm:inline text-xs text-slate-400 border-l border-slate-700 pl-2">
            {social.user.username}
          </span>
        )}
        {social.incoming.length > 0 && (
          <span className="px-1.5 py-0.5 rounded bg-red-600 text-white font-mono-num text-[10px] font-extrabold">
            {social.incoming.length}
          </span>
        )}
      </button>

      {/* Slide-over Social Drawer */}
      {isOpen && (
        <div
          className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-xs flex justify-end"
          onClick={() => setIsOpen(false)}
        >
          <aside
            className="w-full max-w-md h-full bg-[#101421] border-l border-slate-800 shadow-2xl flex flex-col text-slate-100"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drawer Header */}
            <div className="p-4 border-b border-slate-800 flex items-center justify-between gap-3 bg-[#141824]">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-amber-500/15 border border-amber-400/40 flex items-center justify-center text-amber-400 shrink-0">
                  <Users className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="font-display text-xl font-bold uppercase tracking-wide text-white leading-none truncate">
                    {social.user ? social.user.username : 'Tài Khoản & Bạn Bè'}
                  </h2>
                  <p className="text-[11px] text-slate-400 mt-1 flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                      <Globe className="w-3 h-3" />
                      {social.online} online
                    </span>
                    <span>·</span>
                    <span>{social.accounts} tài khoản</span>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {social.user && (
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={handleLogout}
                    title="Đăng xuất"
                    className="flex items-center gap-1 px-2.5 min-h-[38px] rounded-lg bg-slate-800 hover:bg-red-950/60 border border-slate-700 hover:border-red-500/50 text-xs font-semibold text-slate-300 hover:text-red-200 transition-colors"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Đăng xuất</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white"
                  aria-label="Đóng bảng bạn bè"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Body: Unauthenticated vs Authenticated */}
            {!social.user ? (
              <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
                <div className="grid grid-cols-2 gap-2 bg-[#141824] p-1 rounded-lg border border-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthTab('login');
                      setAuthError(null);
                    }}
                    className={`min-h-[44px] rounded-md text-xs font-bold uppercase tracking-wide transition-colors ${
                      authTab === 'login'
                        ? 'bg-amber-400 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Đăng nhập
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthTab('register');
                      setAuthError(null);
                    }}
                    className={`min-h-[44px] rounded-md text-xs font-bold uppercase tracking-wide transition-colors ${
                      authTab === 'register'
                        ? 'bg-amber-400 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Đăng ký
                  </button>
                </div>

                {authError && (
                  <div className="p-3 rounded-lg bg-red-950/60 border border-red-500/50 text-red-200 text-xs font-medium">
                    {authError}
                  </div>
                )}

                <form onSubmit={handleAuthSubmit} className="space-y-3.5">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold uppercase tracking-wider text-slate-400 block">
                      Tên đăng nhập
                    </label>
                    <input
                      type="text"
                      maxLength={16}
                      value={usernameInput}
                      onChange={(e) => setUsernameInput(e.target.value)}
                      placeholder="VD: ChienBinh_01"
                      autoComplete="username"
                      className="w-full min-h-[44px] px-3.5 py-2 bg-[#141824] border border-slate-700 focus:border-amber-400 rounded-lg text-sm text-white outline-none"
                    />
                    <p className="text-[11px] text-slate-500">
                      3–16 ký tự, chỉ dùng chữ cái, số và dấu gạch dưới (_).
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold uppercase tracking-wider text-slate-400 block">
                      Mật khẩu
                    </label>
                    <input
                      type="password"
                      maxLength={64}
                      value={passwordInput}
                      onChange={(e) => setPasswordInput(e.target.value)}
                      placeholder="Từ 6–64 ký tự"
                      autoComplete={authTab === 'login' ? 'current-password' : 'new-password'}
                      className="w-full min-h-[44px] px-3.5 py-2 bg-[#141824] border border-slate-700 focus:border-amber-400 rounded-lg text-sm text-white outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={authBusy}
                    className="w-full min-h-[46px] rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 font-display text-lg font-bold uppercase tracking-wide flex items-center justify-center gap-2 transition-colors"
                  >
                    {authTab === 'login' ? (
                      <>
                        <LogIn className="w-4 h-4" />
                        {authBusy ? 'Đang đăng nhập...' : 'Đăng Nhập'}
                      </>
                    ) : (
                      <>
                        <UserPlus className="w-4 h-4" />
                        {authBusy ? 'Đang tạo tài khoản...' : 'Tạo Tài Khoản'}
                      </>
                    )}
                  </button>
                </form>

                <div className="p-3.5 rounded-lg bg-[#141824] border border-slate-800 text-xs text-slate-400 space-y-1.5 leading-relaxed">
                  <div className="font-semibold text-slate-200">Lợi ích khi đăng nhập:</div>
                  <p>• Kết bạn theo tên tài khoản và xem trạng thái Online / Đang đấu realtime.</p>
                  <p>• Mời bạn bè vào thẳng phòng Online chỉ với 1 lần nhấn.</p>
                  <p>• Tự động giữ phiên đăng nhập trong 30 ngày.</p>
                </div>
              </div>
            ) : (
              <div className="flex-1 flex flex-col min-h-0">
                {/* Social Sub-tabs */}
                <div className="px-4 pt-3 pb-2 border-b border-slate-800 grid grid-cols-3 gap-1.5 bg-[#101421]">
                  <button
                    type="button"
                    onClick={() => {
                      setSocialTab('friends');
                      setPanelFeedback(null);
                    }}
                    className={`min-h-[40px] px-2 rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-1.5 ${
                      socialTab === 'friends'
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-[#141824] text-slate-300 hover:text-white border border-slate-800'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5 shrink-0" />
                    <span>Bạn bè ({social.friends.length})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setSocialTab('requests');
                      setPanelFeedback(null);
                    }}
                    className={`min-h-[40px] px-2 rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-1.5 ${
                      socialTab === 'requests'
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-[#141824] text-slate-300 hover:text-white border border-slate-800'
                    }`}
                  >
                    <UserCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>Lời mời ({totalPendingCount})</span>
                    {social.incoming.length > 0 && socialTab !== 'requests' && (
                      <span className="px-1.5 py-0.5 rounded bg-red-600 text-white font-mono-num text-[10px]">
                        {social.incoming.length}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setSocialTab('add');
                      setPanelFeedback(null);
                    }}
                    className={`min-h-[40px] px-2 rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-1.5 ${
                      socialTab === 'add'
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-[#141824] text-slate-300 hover:text-white border border-slate-800'
                    }`}
                  >
                    <UserPlus className="w-3.5 h-3.5 shrink-0" />
                    <span>Thêm bạn</span>
                  </button>
                </div>

                {panelFeedback && (
                  <div
                    className={`mx-4 mt-3 px-3 py-2 rounded-lg border text-xs font-medium flex items-center justify-between gap-2 ${
                      panelFeedback.type === 'success'
                        ? 'bg-emerald-950/60 border-emerald-500/50 text-emerald-200'
                        : panelFeedback.type === 'error'
                          ? 'bg-red-950/60 border-red-500/50 text-red-200'
                          : 'bg-sky-950/60 border-sky-500/50 text-sky-200'
                    }`}
                  >
                    <span>{panelFeedback.text}</span>
                    <button
                      type="button"
                      onClick={() => setPanelFeedback(null)}
                      className="opacity-70 hover:opacity-100"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <div className="p-4 overflow-y-auto flex-1 space-y-3">
                  {/* Tab 1: Friends List */}
                  {socialTab === 'friends' && (
                    <>
                      {room && (
                        <div className="p-2.5 rounded-lg bg-[#141824] border border-slate-800 text-[11px] text-slate-300 flex items-center justify-between gap-2">
                          <span>
                            Phòng hiện tại: <strong className="text-amber-300">#{room.code}</strong>
                          </span>
                          <span className="text-slate-400">
                            {canInviteToRoom
                              ? 'Có thể mời bạn đang online'
                              : room.status === 'playing' || room.status === 'countdown'
                                ? 'Trận đang diễn ra'
                                : 'Phòng đã đầy'}
                          </span>
                        </div>
                      )}

                      {sortedFriends.length === 0 ? (
                        <div className="py-12 px-4 rounded-xl border border-dashed border-slate-800 bg-[#141824]/60 text-center space-y-2">
                          <Users className="w-8 h-8 text-slate-600 mx-auto" />
                          <div className="text-sm font-semibold text-slate-300">
                            Chưa có bạn bè nào
                          </div>
                          <p className="text-xs text-slate-500">
                            Chuyển sang mục &ldquo;Thêm bạn&rdquo; để kết bạn bằng username!
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {sortedFriends.map((f) => {
                            const meta = STATUS_META[f.status];
                            const canInviteThisFriend = f.status !== 'offline' && canInviteToRoom;
                            const isConfirmingRemove = confirmRemoveId === f.id;
                            return (
                              <div
                                key={f.id}
                                className="p-3 rounded-lg bg-[#141824] border border-slate-800 flex items-center justify-between gap-2.5"
                              >
                                <div className="min-w-0 flex-1 space-y-1">
                                  <div className="flex items-center gap-2">
                                    <span
                                      className={`w-2 h-2 rounded-full shrink-0 ${meta.dotClass}`}
                                    />
                                    <span className="font-bold text-sm text-white truncate">
                                      {f.username}
                                    </span>
                                  </div>
                                  <span
                                    className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded border ${meta.badgeClass}`}
                                  >
                                    {meta.label}
                                  </span>
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  {canInviteThisFriend && (
                                    <button
                                      type="button"
                                      disabled={actionBusyId === `invite:${f.id}`}
                                      onClick={() => handleInviteFriend(f.id)}
                                      className="min-h-[38px] px-3 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1 transition-colors"
                                    >
                                      <Send className="w-3 h-3" />
                                      Mời
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    disabled={actionBusyId === `remove:${f.id}`}
                                    onClick={() => handleRemoveFriend(f.id)}
                                    onMouseLeave={() => {
                                      if (isConfirmingRemove) setConfirmRemoveId(null);
                                    }}
                                    title={isConfirmingRemove ? 'Nhấn lần nữa để xác nhận xóa' : 'Xóa bạn'}
                                    className={`min-h-[38px] px-2.5 rounded-lg border text-xs font-semibold flex items-center gap-1 transition-colors ${
                                      isConfirmingRemove
                                        ? 'bg-red-600 border-red-500 text-white'
                                        : 'bg-[#101421] hover:bg-red-950/60 border-slate-700 hover:border-red-500/50 text-slate-400 hover:text-red-300'
                                    }`}
                                  >
                                    {isConfirmingRemove ? (
                                      <>
                                        <Trash2 className="w-3.5 h-3.5" />
                                        <span>Xóa?</span>
                                      </>
                                    ) : (
                                      <UserMinus className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </>
                  )}

                  {/* Tab 2: Pending Friend Requests */}
                  {socialTab === 'requests' && (
                    <div className="space-y-5">
                      <div className="space-y-2">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                          Lời mời đến ({social.incoming.length})
                        </h3>
                        {social.incoming.length === 0 ? (
                          <div className="p-3.5 rounded-lg bg-[#141824] border border-slate-800 text-xs text-slate-500">
                            Không có lời mời kết bạn nào đang chờ.
                          </div>
                        ) : (
                          social.incoming.map((req) => (
                            <div
                              key={req.id}
                              className="p-3 rounded-lg bg-[#141824] border border-slate-800 flex items-center justify-between gap-2"
                            >
                              <span className="font-bold text-sm text-white truncate">
                                {req.username}
                              </span>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  disabled={actionBusyId === `resp:${req.id}`}
                                  onClick={() => handleRespondRequest(req.id, true)}
                                  className="min-h-[38px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  Chấp nhận
                                </button>
                                <button
                                  type="button"
                                  disabled={actionBusyId === `resp:${req.id}`}
                                  onClick={() => handleRespondRequest(req.id, false)}
                                  className="min-h-[38px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 text-xs font-semibold"
                                >
                                  Từ chối
                                </button>
                              </div>
                            </div>
                          ))
                        )}
                      </div>

                      <div className="space-y-2">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                          Đã gửi ({social.outgoing.length})
                        </h3>
                        {social.outgoing.length === 0 ? (
                          <div className="p-3.5 rounded-lg bg-[#141824] border border-slate-800 text-xs text-slate-500">
                            Chưa có lời mời nào đang chờ phản hồi.
                          </div>
                        ) : (
                          social.outgoing.map((req) => (
                            <div
                              key={req.id}
                              className="p-3 rounded-lg bg-[#141824] border border-slate-800 flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <div className="font-bold text-sm text-white truncate">
                                  {req.username}
                                </div>
                                <div className="text-[11px] text-slate-400">Đang chờ chấp nhận</div>
                              </div>
                              <button
                                type="button"
                                disabled={actionBusyId === `cancel:${req.id}`}
                                onClick={() => handleCancelOutgoing(req.id)}
                                className="min-h-[38px] px-3 rounded-lg bg-slate-800 hover:bg-red-950/60 border border-slate-700 hover:border-red-500/50 text-slate-300 hover:text-red-200 text-xs font-semibold shrink-0"
                              >
                                Hủy lời mời
                              </button>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}

                  {/* Tab 3: Add Friend */}
                  {socialTab === 'add' && (
                    <form onSubmit={handleSendFriendRequest} className="space-y-3.5">
                      <div className="space-y-1.5">
                        <label className="text-xs font-bold uppercase tracking-wider text-slate-400 block">
                          Nhập chính xác username bạn bè
                        </label>
                        <input
                          type="text"
                          maxLength={16}
                          value={addUsername}
                          onChange={(e) => setAddUsername(e.target.value)}
                          placeholder="VD: NguoiChoi123"
                          className="w-full min-h-[44px] px-3.5 py-2 bg-[#141824] border border-slate-700 focus:border-amber-400 rounded-lg text-sm text-white outline-none"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={actionBusyId === 'add_friend'}
                        className="w-full min-h-[46px] rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 font-display text-lg font-bold uppercase tracking-wide flex items-center justify-center gap-2 transition-colors"
                      >
                        <UserPlus className="w-4 h-4" />
                        {actionBusyId === 'add_friend' ? 'Đang gửi...' : 'Gửi Lời Mời Kết Bạn'}
                      </button>
                      <p className="text-[11px] text-slate-500 leading-relaxed">
                        Nếu đối phương cũng đã gửi lời mời cho bạn, hai người sẽ tự động trở thành bạn bè ngay lập tức. Tối đa 100 bạn bè và 50 lời mời chờ.
                      </p>
                    </form>
                  )}
                </div>
              </div>
            )}
          </aside>
        </div>
      )}
    </>
  );
};
