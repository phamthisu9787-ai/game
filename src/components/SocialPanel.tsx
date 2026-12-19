import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Clock,
  Globe,
  LogIn,
  LogOut,
  MessageSquare,
  RefreshCw,
  Search,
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
  onOpenProfile?: (target: { userId?: string; username: string }) => void;
}

type AuthTab = 'login' | 'register';
type SocialTab = 'friends' | 'chat' | 'requests' | 'add';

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

export const SocialPanel: React.FC<SocialPanelProps> = ({
  hidden = false,
  onJoinInvite,
  onOpenProfile,
}) => {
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
  const [selectedFriendId, setSelectedFriendId] = useState<string | null>(null);
  const [dmInput, setDmInput] = useState('');
  const [dmSending, setDmSending] = useState(false);
  const [dmLoading, setDmLoading] = useState(false);
  const dmEndRef = useRef<HTMLDivElement | null>(null);
  const [addUsername, setAddUsername] = useState('');
  const [directoryQuery, setDirectoryQuery] = useState('');
  const [directoryLoading, setDirectoryLoading] = useState(false);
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

    const onOpenEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<{ tab?: SocialTab; friendId?: string }>).detail;
      setIsOpen(true);
      setAuthError(null);
      setPanelFeedback(null);
      if (detail?.friendId) {
        setSocialTab('chat');
        setSelectedFriendId(detail.friendId);
      } else if (
        detail?.tab === 'friends' ||
        detail?.tab === 'chat' ||
        detail?.tab === 'requests' ||
        detail?.tab === 'add'
      ) {
        setSocialTab(detail.tab);
      }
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

  // Load full registered users directory when opening the Add tab
  useEffect(() => {
    if (!isOpen || !social.user || socialTab !== 'add') return;
    let cancelled = false;
    setDirectoryLoading(true);
    void socialClient.fetchDirectoryUsers().finally(() => {
      if (!cancelled) setDirectoryLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen, social.user?.id, socialTab]);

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

  const chatFriends = useMemo(() => {
    return [...social.friends].sort((a, b) => {
      const unreadDiff = (social.unreadByFriend[b.id] || 0) - (social.unreadByFriend[a.id] || 0);
      if (unreadDiff !== 0) return unreadDiff;
      const lastDiff =
        (social.lastMessages[b.id]?.createdAt || 0) - (social.lastMessages[a.id]?.createdAt || 0);
      if (lastDiff !== 0) return lastDiff;
      const orderDiff = STATUS_META[a.status].order - STATUS_META[b.status].order;
      if (orderDiff !== 0) return orderDiff;
      return a.username.localeCompare(b.username);
    });
  }, [social.friends, social.unreadByFriend, social.lastMessages]);

  const selectedFriend = useMemo(
    () => (selectedFriendId ? social.friends.find((f) => f.id === selectedFriendId) || null : null),
    [selectedFriendId, social.friends]
  );

  const activeConversation = selectedFriend ? social.conversations[selectedFriend.id] || [] : [];

  useEffect(() => {
    if (selectedFriendId && social.user && !social.friends.some((f) => f.id === selectedFriendId)) {
      setSelectedFriendId(null);
    }
  }, [selectedFriendId, social.user, social.friends]);

  useEffect(() => {
    if (!isOpen || !social.user || socialTab !== 'chat' || !selectedFriend) {
      socialClient.setActiveChatFriend(null);
      return;
    }
    const targetId = selectedFriend.id;
    socialClient.setActiveChatFriend(targetId);
    let cancelled = false;
    setDmLoading(true);
    void socialClient.loadConversation(targetId).finally(() => {
      if (!cancelled) setDmLoading(false);
    });
    return () => {
      cancelled = true;
      socialClient.setActiveChatFriend(null);
    };
  }, [isOpen, social.user?.id, socialTab, selectedFriend?.id]);

  useEffect(() => {
    if (isOpen && socialTab === 'chat' && selectedFriend) {
      dmEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [isOpen, socialTab, selectedFriend?.id, activeConversation.length]);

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

  const handleQuickAddUser = async (targetUsername: string, userId: string) => {
    soundEngine.playSfx('click');
    setActionBusyId(`dir_add:${userId}`);
    setPanelFeedback(null);
    const res = await socialClient.requestFriend(targetUsername);
    setActionBusyId(null);
    if (res.ok) {
      setPanelFeedback({
        type: 'success',
        text: res.message || `Đã gửi lời mời kết bạn tới ${targetUsername}.`,
      });
    } else {
      setPanelFeedback({
        type: 'error',
        text: res.error || 'Không thể gửi lời mời kết bạn.',
      });
    }
  };

  const handleRefreshDirectory = async () => {
    soundEngine.playSfx('click');
    setDirectoryLoading(true);
    await socialClient.fetchDirectoryUsers();
    setDirectoryLoading(false);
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

  const openFriendChat = (friendId: string) => {
    soundEngine.playSfx('click');
    setPanelFeedback(null);
    setSelectedFriendId(friendId);
    setSocialTab('chat');
  };

  const handleSendDm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFriend || dmSending) return;
    const clean = dmInput.trim();
    if (!clean) return;
    soundEngine.playSfx('click');
    setDmSending(true);
    setPanelFeedback(null);
    const res = await socialClient.sendDirectMessage(selectedFriend.id, clean);
    setDmSending(false);
    if (!res.ok) {
      setPanelFeedback({ type: 'error', text: res.error || 'Không thể gửi tin nhắn.' });
      return;
    }
    setDmInput('');
  };

  const formatTimeShort = (ts: number) => {
    try {
      return new Date(ts).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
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
        {social.totalUnreadDm > 0 && (
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-600 text-white font-mono-num text-[10px] font-extrabold">
            <MessageSquare className="w-2.5 h-2.5" />
            {social.totalUnreadDm > 99 ? '99+' : social.totalUnreadDm}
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
                <div className="px-3 pt-3 pb-2 border-b border-slate-800 grid grid-cols-4 gap-1.5 bg-[#101421]">
                  <button
                    type="button"
                    onClick={() => {
                      setSocialTab('friends');
                      setPanelFeedback(null);
                    }}
                    className={`min-h-[40px] px-1.5 rounded-lg text-[11px] font-bold transition-colors flex items-center justify-center gap-1 ${
                      socialTab === 'friends'
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-[#141824] text-slate-300 hover:text-white border border-slate-800'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">Bạn ({social.friends.length})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setSocialTab('chat');
                      setPanelFeedback(null);
                    }}
                    className={`min-h-[40px] px-1.5 rounded-lg text-[11px] font-bold transition-colors flex items-center justify-center gap-1 ${
                      socialTab === 'chat'
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-[#141824] text-slate-300 hover:text-white border border-slate-800'
                    }`}
                  >
                    <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                    <span>Chat</span>
                    {social.totalUnreadDm > 0 && (
                      <span
                        className={`px-1.5 py-0.5 rounded font-mono-num text-[10px] ${
                          socialTab === 'chat'
                            ? 'bg-slate-950 text-amber-300'
                            : 'bg-sky-600 text-white'
                        }`}
                      >
                        {social.totalUnreadDm > 99 ? '99+' : social.totalUnreadDm}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setSocialTab('requests');
                      setPanelFeedback(null);
                    }}
                    className={`min-h-[40px] px-1.5 rounded-lg text-[11px] font-bold transition-colors flex items-center justify-center gap-1 ${
                      socialTab === 'requests'
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-[#141824] text-slate-300 hover:text-white border border-slate-800'
                    }`}
                  >
                    <UserCheck className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">Mời ({totalPendingCount})</span>
                    {social.incoming.length > 0 && socialTab !== 'requests' && (
                      <span className="px-1 py-0.5 rounded bg-red-600 text-white font-mono-num text-[10px]">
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
                    className={`min-h-[40px] px-1.5 rounded-lg text-[11px] font-bold transition-colors flex items-center justify-center gap-1 ${
                      socialTab === 'add'
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-[#141824] text-slate-300 hover:text-white border border-slate-800'
                    }`}
                  >
                    <UserPlus className="w-3.5 h-3.5 shrink-0" />
                    <span>Thêm</span>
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

                <div className="p-4 overflow-y-auto flex-1 flex flex-col gap-3 min-h-0">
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
                            Chuyển sang mục &ldquo;Thêm&rdquo; để kết bạn bằng username!
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {sortedFriends.map((f) => {
                            const meta = STATUS_META[f.status];
                            const canInviteThisFriend = f.status !== 'offline' && canInviteToRoom;
                            const isConfirmingRemove = confirmRemoveId === f.id;
                            const unreadCount = social.unreadByFriend[f.id] || 0;
                            return (
                              <div
                                key={f.id}
                                className="p-3 rounded-lg bg-[#141824] border border-slate-800 flex items-center justify-between gap-2.5"
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    soundEngine.playSfx('click');
                                    onOpenProfile?.({ userId: f.id, username: f.username });
                                  }}
                                  className="min-w-0 flex-1 space-y-1 text-left group"
                                  title={`Xem hồ sơ của ${f.username}`}
                                >
                                  <div className="flex items-center gap-2">
                                    <span
                                      className={`w-2 h-2 rounded-full shrink-0 ${meta.dotClass}`}
                                    />
                                    <span className="font-bold text-sm text-white group-hover:text-amber-300 truncate transition-colors">
                                      {f.username}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span
                                      className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded border ${meta.badgeClass}`}
                                    >
                                      {meta.label}
                                    </span>
                                    {f.status !== 'offline' && typeof f.pingMs === 'number' && (
                                      <span
                                        className={`inline-block font-mono-num text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                                          f.pingMs <= 80
                                            ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300'
                                            : f.pingMs <= 150
                                              ? 'bg-amber-950/60 border-amber-500/40 text-amber-300'
                                              : 'bg-rose-950/60 border-rose-500/40 text-rose-300'
                                        }`}
                                      >
                                        {f.pingMs}ms
                                      </span>
                                    )}
                                  </div>
                                </button>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => openFriendChat(f.id)}
                                    title={`Nhắn tin với ${f.username}`}
                                    className="relative min-h-[38px] px-2.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/45 text-emerald-200 text-xs font-bold flex items-center gap-1 transition-colors"
                                  >
                                    <MessageSquare className="w-3.5 h-3.5" />
                                    <span className="hidden sm:inline">Chat</span>
                                    {unreadCount > 0 && (
                                      <span className="px-1.5 py-0.5 rounded-full bg-red-600 text-white font-mono-num text-[9px] font-extrabold">
                                        {unreadCount > 9 ? '9+' : unreadCount}
                                      </span>
                                    )}
                                  </button>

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

                  {/* Tab 2: Private Direct Chat with Friends */}
                  {socialTab === 'chat' && (
                    <div className="flex-1 flex flex-col min-h-0 gap-3">
                      {!selectedFriend ? (
                        chatFriends.length === 0 ? (
                          <div className="py-12 px-4 rounded-xl border border-dashed border-slate-800 bg-[#141824]/60 text-center space-y-3">
                            <MessageSquare className="w-8 h-8 text-slate-600 mx-auto" />
                            <div className="text-sm font-semibold text-slate-300">
                              Chưa có bạn bè để nhắn tin riêng
                            </div>
                            <p className="text-xs text-slate-500">
                              Kết bạn với người chơi khác để nhắn tin trực tiếp realtime và rủ đấu!
                            </p>
                            <button
                              type="button"
                              onClick={() => setSocialTab('add')}
                              className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold uppercase"
                            >
                              Thêm bạn ngay
                            </button>
                          </div>
                        ) : (
                          <div className="space-y-2">
                            <div className="text-[11px] uppercase font-bold tracking-wider text-slate-400">
                              Chọn bạn bè để trò chuyện ({chatFriends.length})
                            </div>
                            {chatFriends.map((f) => {
                              const meta = STATUS_META[f.status];
                              const preview = social.lastMessages[f.id];
                              const unread = social.unreadByFriend[f.id] || 0;
                              return (
                                <button
                                  key={f.id}
                                  type="button"
                                  onClick={() => openFriendChat(f.id)}
                                  className={`w-full text-left p-3 rounded-lg border transition-colors flex items-center justify-between gap-2.5 ${
                                    unread > 0
                                      ? 'bg-[#172033] border-sky-500/50 hover:border-sky-400'
                                      : 'bg-[#141824] border-slate-800 hover:border-slate-700'
                                  }`}
                                >
                                  <div className="min-w-0 flex-1 space-y-1">
                                    <div className="flex items-center justify-between gap-2">
                                      <div className="flex items-center gap-2 min-w-0">
                                        <span className={`w-2 h-2 rounded-full shrink-0 ${meta.dotClass}`} />
                                        <span className="font-bold text-sm text-white truncate">
                                          {f.username}
                                        </span>
                                        <span className="text-[10px] text-slate-400 shrink-0">
                                          · {meta.label}
                                        </span>
                                      </div>
                                      {preview && (
                                        <span className="font-mono-num text-[10px] text-slate-500 shrink-0">
                                          {formatTimeShort(preview.createdAt)}
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-xs text-slate-400 truncate">
                                      {preview
                                        ? `${preview.fromId === social.user?.id ? 'Bạn: ' : ''}${preview.text}`
                                        : 'Nhấn để bắt đầu cuộc trò chuyện riêng...'}
                                    </div>
                                  </div>
                                  {unread > 0 && (
                                    <span className="px-2 py-0.5 rounded-full bg-sky-600 text-white font-mono-num text-[11px] font-extrabold shrink-0">
                                      {unread > 99 ? '99+' : unread}
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )
                      ) : (
                        <>
                          {/* Active 1-on-1 Chat Header */}
                          <div className="p-2.5 rounded-lg bg-[#141824] border border-slate-800 flex items-center justify-between gap-2 shrink-0">
                            <div className="flex items-center gap-2 min-w-0">
                              <button
                                type="button"
                                onClick={() => setSelectedFriendId(null)}
                                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 shrink-0"
                                title="Danh sách trò chuyện"
                              >
                                <ArrowLeft className="w-4 h-4" />
                              </button>
                              <span
                                className={`w-2.5 h-2.5 rounded-full shrink-0 ${STATUS_META[selectedFriend.status].dotClass}`}
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  soundEngine.playSfx('click');
                                  onOpenProfile?.({
                                    userId: selectedFriend.id,
                                    username: selectedFriend.username,
                                  });
                                }}
                                className="min-w-0 text-left group"
                                title="Xem hồ sơ công khai"
                              >
                                <div className="font-bold text-sm text-white group-hover:text-amber-300 truncate transition-colors">
                                  {selectedFriend.username}
                                </div>
                                <div className="text-[10px] text-slate-400">
                                  {STATUS_META[selectedFriend.status].label} · Nhấn để xem hồ sơ
                                </div>
                              </button>
                            </div>

                            {selectedFriend.status !== 'offline' && canInviteToRoom && (
                              <button
                                type="button"
                                disabled={actionBusyId === `invite:${selectedFriend.id}`}
                                onClick={() => handleInviteFriend(selectedFriend.id)}
                                className="px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-[11px] font-bold flex items-center gap-1 shrink-0"
                              >
                                <Send className="w-3 h-3" />
                                Mời đấu
                              </button>
                            )}
                          </div>

                          {/* Discord-style Messages Thread */}
                          <div className="flex-1 min-h-[220px] overflow-y-auto bg-[#1E212B] border border-slate-800 rounded-xl py-2.5 px-1.5 space-y-0.5">
                            {dmLoading && activeConversation.length === 0 ? (
                              <div className="text-xs text-slate-500 text-center py-10">
                                Đang tải tin nhắn...
                              </div>
                            ) : activeConversation.length === 0 ? (
                              <div className="text-xs text-slate-500 italic text-center py-10 px-3">
                                Chưa có tin nhắn nào với {selectedFriend.username}. Hãy gửi lời chào!
                              </div>
                            ) : (
                              activeConversation.map((msg, idx) => {
                                const isMine = msg.fromId === social.user?.id;
                                const prev = idx > 0 ? activeConversation[idx - 1] : null;
                                const sameSender =
                                  prev &&
                                  prev.fromId === msg.fromId &&
                                  msg.createdAt - prev.createdAt < 180000;
                                const senderName = isMine
                                  ? social.user?.username || 'Bạn'
                                  : selectedFriend.username;
                                const initial = senderName.charAt(0).toUpperCase() || '?';

                                if (sameSender) {
                                  return (
                                    <div
                                      key={msg.id}
                                      className="group flex items-baseline gap-2.5 pl-[46px] pr-2.5 py-0.5 rounded hover:bg-[#262A36] transition-colors"
                                    >
                                      <span className="text-[13px] text-slate-100 leading-snug break-words flex-1">
                                        {msg.text}
                                      </span>
                                      <span className="opacity-0 group-hover:opacity-100 font-mono-num text-[9px] text-slate-500 shrink-0">
                                        {formatTimeShort(msg.createdAt)}
                                      </span>
                                    </div>
                                  );
                                }

                                return (
                                  <div
                                    key={msg.id}
                                    className={`flex items-start gap-2.5 px-2.5 py-1 rounded hover:bg-[#262A36] transition-colors ${
                                      idx > 0 ? 'mt-2.5' : ''
                                    }`}
                                  >
                                    <div
                                      className={`w-8 h-8 rounded-full font-display font-bold text-sm text-white flex items-center justify-center shrink-0 mt-0.5 shadow ${
                                        isMine ? 'bg-amber-500 text-slate-950' : 'bg-sky-600'
                                      }`}
                                    >
                                      {initial}
                                    </div>
                                    <div className="min-w-0 flex-1">
                                      <div className="flex items-baseline gap-2 leading-none mb-0.5">
                                        <span
                                          className={`font-bold text-xs ${
                                            isMine ? 'text-amber-300' : 'text-sky-300'
                                          }`}
                                        >
                                          {senderName}
                                        </span>
                                        <span className="font-mono-num text-[10px] text-slate-500">
                                          {formatTimeShort(msg.createdAt)}
                                        </span>
                                      </div>
                                      <div className="text-[13px] text-slate-100 leading-snug break-words">
                                        {msg.text}
                                      </div>
                                    </div>
                                  </div>
                                );
                              })
                            )}
                            <div ref={dmEndRef} />
                          </div>

                          {/* Send Message Form */}
                          <form onSubmit={handleSendDm} className="flex items-center gap-2 shrink-0">
                            <input
                              type="text"
                              maxLength={300}
                              value={dmInput}
                              onChange={(e) => setDmInput(e.target.value)}
                              placeholder={`Nhắn tin tới ${selectedFriend.username}...`}
                              className="flex-1 min-h-[42px] px-3 py-2 bg-[#141824] border border-slate-700 focus:border-emerald-500 rounded-lg text-sm sm:text-xs text-white outline-none"
                            />
                            <button
                              type="submit"
                              disabled={!dmInput.trim() || dmSending}
                              className="px-4 min-h-[42px] bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shrink-0"
                            >
                              <Send className="w-3.5 h-3.5" />
                              Gửi
                            </button>
                          </form>
                        </>
                      )}
                    </div>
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

                  {/* Tab 4: Add Friend & All Registered Users Directory */}
                  {socialTab === 'add' && (
                    <div className="space-y-4 flex-1 flex flex-col min-h-0">
                      <form onSubmit={handleSendFriendRequest} className="space-y-2.5 shrink-0">
                        <label className="text-xs font-bold uppercase tracking-wider text-slate-400 block">
                          Kết bạn nhanh theo username
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            maxLength={16}
                            value={addUsername}
                            onChange={(e) => setAddUsername(e.target.value)}
                            placeholder="Nhập username (VD: NguoiChoi123)"
                            className="flex-1 min-h-[42px] px-3 py-2 bg-[#141824] border border-slate-700 focus:border-amber-400 rounded-lg text-sm sm:text-xs text-white outline-none"
                          />
                          <button
                            type="submit"
                            disabled={actionBusyId === 'add_friend'}
                            className="min-h-[42px] px-3.5 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 font-display text-sm font-bold uppercase tracking-wide flex items-center justify-center gap-1.5 shrink-0 transition-colors"
                          >
                            <UserPlus className="w-4 h-4" />
                            <span>{actionBusyId === 'add_friend' ? 'Đang gửi' : 'Kết bạn'}</span>
                          </button>
                        </div>
                      </form>

                      {/* All Users Directory */}
                      <div className="pt-3 border-t border-slate-800 flex-1 flex flex-col min-h-0 gap-2.5">
                        <div className="flex items-center justify-between gap-2 shrink-0">
                          <div className="flex items-center gap-2">
                            <Users className="w-4 h-4 text-sky-400" />
                            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
                              Tất cả người chơi ({social.directoryUsers.length})
                            </h3>
                          </div>
                          <button
                            type="button"
                            onClick={handleRefreshDirectory}
                            disabled={directoryLoading}
                            className="px-2.5 py-1 rounded-lg bg-[#141824] hover:bg-slate-800 border border-slate-700 text-[11px] font-semibold text-slate-300 flex items-center gap-1 disabled:opacity-50"
                          >
                            <RefreshCw className={`w-3 h-3 ${directoryLoading ? 'animate-spin' : ''}`} />
                            Làm mới
                          </button>
                        </div>

                        <div className="relative shrink-0">
                          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            maxLength={20}
                            value={directoryQuery}
                            onChange={(e) => setDirectoryQuery(e.target.value)}
                            placeholder="Tìm kiếm username trong máy chủ..."
                            className="w-full min-h-[38px] pl-8 pr-3 py-1.5 bg-[#141824] border border-slate-800 focus:border-sky-500 rounded-lg text-sm sm:text-xs text-white outline-none"
                          />
                        </div>

                        <div className="flex-1 min-h-[180px] overflow-y-auto space-y-2 pr-0.5">
                          {(() => {
                            const q = directoryQuery.trim().toLowerCase();
                            const filtered = q
                              ? social.directoryUsers.filter((u) => u.username.toLowerCase().includes(q))
                              : social.directoryUsers;

                            if (directoryLoading && social.directoryUsers.length === 0) {
                              return (
                                <div className="py-8 text-center text-xs text-slate-500">
                                  Đang tải danh sách người chơi...
                                </div>
                              );
                            }

                            if (filtered.length === 0) {
                              return (
                                <div className="py-8 px-3 rounded-xl border border-dashed border-slate-800 bg-[#141824]/50 text-center text-xs text-slate-500">
                                  {q
                                    ? `Không tìm thấy người chơi nào khớp "${directoryQuery.trim()}".`
                                    : 'Chưa có người chơi nào khác đăng ký tài khoản.'}
                                </div>
                              );
                            }

                            const friendIds = new Set(social.friends.map((f) => f.id));
                            const incomingIds = new Set(social.incoming.map((r) => r.id));
                            const outgoingIds = new Set(social.outgoing.map((r) => r.id));

                            return filtered.map((u) => {
                              const meta = STATUS_META[u.status];
                              const isFriend = friendIds.has(u.id);
                              const isIncoming = incomingIds.has(u.id);
                              const isOutgoing = outgoingIds.has(u.id);
                              const busyDir =
                                actionBusyId === `dir_add:${u.id}` ||
                                actionBusyId === `resp:${u.id}` ||
                                actionBusyId === `cancel:${u.id}`;

                              return (
                                <div
                                  key={u.id}
                                  className="p-2.5 rounded-lg bg-[#141824] border border-slate-800 flex items-center justify-between gap-2"
                                >
                                  <div className="min-w-0 flex-1 space-y-0.5">
                                    <div className="flex items-center gap-2">
                                      <span className={`w-2 h-2 rounded-full shrink-0 ${meta.dotClass}`} />
                                      <span className="font-bold text-sm text-white truncate">
                                        {u.username}
                                      </span>
                                    </div>
                                    <div className="text-[10px] text-slate-400 pl-4 flex items-center gap-2">
                                      <span>{meta.label}</span>
                                      {u.status !== 'offline' && typeof u.pingMs === 'number' && (
                                        <span
                                          className={`font-mono-num font-bold ${
                                            u.pingMs <= 80
                                              ? 'text-emerald-300'
                                              : u.pingMs <= 150
                                                ? 'text-amber-300'
                                                : 'text-rose-300'
                                          }`}
                                        >
                                          · {u.pingMs}ms
                                        </span>
                                      )}
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-1.5 shrink-0">
                                    {isFriend ? (
                                      <>
                                        <span className="px-2 py-1 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[11px] font-bold">
                                          Bạn bè
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() => openFriendChat(u.id)}
                                          title={`Nhắn tin với ${u.username}`}
                                          className="min-h-[34px] px-2.5 rounded-lg bg-sky-600/25 hover:bg-sky-600/40 border border-sky-500/40 text-sky-200 text-xs font-bold flex items-center gap-1"
                                        >
                                          <MessageSquare className="w-3.5 h-3.5" />
                                        </button>
                                      </>
                                    ) : isIncoming ? (
                                      <button
                                        type="button"
                                        disabled={busyDir}
                                        onClick={() => handleRespondRequest(u.id, true)}
                                        className="min-h-[34px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1"
                                      >
                                        <Check className="w-3.5 h-3.5" />
                                        Chấp nhận
                                      </button>
                                    ) : isOutgoing ? (
                                      <button
                                        type="button"
                                        disabled={busyDir}
                                        onClick={() => handleCancelOutgoing(u.id)}
                                        className="min-h-[34px] px-2.5 rounded-lg bg-slate-800 hover:bg-red-950/60 border border-slate-700 hover:border-red-500/50 text-slate-300 hover:text-red-200 text-[11px] font-semibold"
                                      >
                                        Đã gửi · Hủy
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        disabled={busyDir}
                                        onClick={() => handleQuickAddUser(u.username, u.id)}
                                        className="min-h-[34px] px-3 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 text-xs font-bold flex items-center gap-1 transition-colors"
                                      >
                                        <UserPlus className="w-3.5 h-3.5" />
                                        Kết bạn
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            });
                          })()}
                        </div>
                      </div>
                    </div>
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
