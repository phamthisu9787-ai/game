import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Copy,
  Crown,
  Eye,
  Globe,
  Link2,
  Lock,
  LogOut,
  MessageSquare,
  Plus,
  Radio,
  RefreshCw,
  Send,
  ShieldAlert,
  Shuffle,
  Star,
  Swords,
  Trophy,
  UserCheck,
  Users,
  Wifi,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { CHARACTERS, getCharacterById } from '../game/characters';
import { MAPS } from '../game/maps';
import { RAID_BALANCE, RAID_BOSS_DEF } from '../game/raidBoss';
import { ACCESSORIES, DEFAULT_ACCESSORY_SLOTS, sanitizeAccessorySlots } from '../game/shopData';
import { formatSkinBuffSummary, getSkinById } from '../game/skins';
import { TOWER_ENTRY_FEE_COINS, TOWER_ROUND_TIME_SEC } from '../game/tower';
import { WEATHER_CATALOG } from '../game/weather';
import { soundEngine } from '../game/audio';
import {
  onlineClient,
  OnlineConnectionSnapshot,
  PeerDisconnectNotice,
  PeerLeftNotice,
  RoomClosedNotice,
} from '../game/onlineClient';
import { socialClient } from '../game/socialClient';
import { copyTextToClipboard } from '../game/clipboard';
import {
  GameSettings,
  OnlineRoomRules,
  OnlineTeamSize,
  OnlineTeamSlot,
  RoomVisibility,
  WeatherType,
} from '../game/types';
import { CanvasCharacterPreview } from './CanvasCharacterPreview';

interface OnlineLobbyProps {
  unlockedCharacters: string[];
  characterLevels: Record<string, number>;
  unlockedAccessories: string[];
  accessoryLevels: Record<string, number>;
  accessorySlots?: number;
  equippedP1: string[];
  equippedSkins: Record<string, string>;
  equippedVictoryEffect?: string | null;
  rankPoints?: number;
  settings: GameSettings;
  bossAttemptsLeft?: number;
  bossAttemptsLimit?: number;
  towerAttemptsLeft?: number;
  towerAttemptsLimit?: number;
  favoriteCharacters?: string[];
  onToggleFavorite?: (charId: string) => void;
  initialJoinCode?: string | null;
  onClearInitialJoinCode?: () => void;
  onOpenProfile?: (target: { userId?: string; username: string }) => void;
  onOpenBounty?: () => void;
  onStartTowerOnline?: (characterId: string) => void;
  onBack: () => void;
}

const VARIANT_LABELS: { id: OnlineRoomRules['variant']; name: string }[] = [
  { id: 'standard', name: 'Đối Kháng Đội' },
  { id: 'raid_boss', name: 'Co-op Raid Boss (2–4P)' },
  { id: 'tower', name: 'Leo Tháp 10 Tầng (2–4P)' },
];

const TEAM_SIZES: OnlineTeamSize[] = [1, 2, 3, 4];

function pingToneClass(ping: number | null | undefined): string {
  if (ping === null || ping === undefined) return 'text-slate-400 border-slate-700 bg-slate-900/70';
  if (ping <= 80) return 'text-emerald-300 border-emerald-500/40 bg-emerald-950/50';
  if (ping <= 150) return 'text-amber-300 border-amber-500/40 bg-amber-950/50';
  return 'text-rose-300 border-rose-500/40 bg-rose-950/50';
}

export const OnlineLobby: React.FC<OnlineLobbyProps> = ({
  unlockedCharacters,
  characterLevels,
  unlockedAccessories,
  accessoryLevels,
  accessorySlots: accessorySlotsProp = DEFAULT_ACCESSORY_SLOTS,
  equippedP1,
  equippedSkins,
  equippedVictoryEffect = null,
  rankPoints = 100,
  settings,
  bossAttemptsLeft = 3,
  bossAttemptsLimit = 3,
  towerAttemptsLeft = 2,
  towerAttemptsLimit = 2,
  favoriteCharacters = [],
  onToggleFavorite,
  initialJoinCode,
  onClearInitialJoinCode,
  onOpenProfile,
  onOpenBounty,
  onStartTowerOnline,
  onBack,
}) => {
  const [conn, setConn] = useState<OnlineConnectionSnapshot>(() => onlineClient.getState());
  const [playerName, setPlayerName] = useState<string>(() => {
    const authUser = socialClient.getState().user;
    if (authUser?.username) return authUser.username;
    try {
      return localStorage.getItem('frx_online_name') || 'Chiến Binh';
    } catch {
      return 'Chiến Binh';
    }
  });
  const manualNameEditedRef = useRef(false);
  const [roomName, setRoomName] = useState<string>('');
  const [visibility, setVisibility] = useState<RoomVisibility>('public');
  const [createVariant, setCreateVariant] = useState<OnlineRoomRules['variant']>('standard');
  const [createQueueMode, setCreateQueueMode] = useState<'unranked' | 'ranked'>('unranked');
  const [mmQueueMode, setMmQueueMode] = useState<'unranked' | 'ranked'>('unranked');
  const [seasonState, setSeasonState] = useState(() => socialClient.getState().season ?? null);
  const [isAuthed, setIsAuthed] = useState(() => Boolean(socialClient.getState().user));
  const [teamSize, setTeamSize] = useState<OnlineTeamSize>(1);
  const [maxPlayers, setMaxPlayers] = useState<number>(8);
  const [autoRotateWinner, setAutoRotateWinner] = useState<boolean>(true);
  const [joinCode, setJoinCode] = useState<string>((initialJoinCode || '').toUpperCase());

  const [selectedCharId, setSelectedCharId] = useState<string>(() => {
    const existing = onlineClient.getState();
    const meExisting = existing.room
      ? existing.room.host.id === existing.memberId
        ? existing.room.host
        : existing.room.members.find((m) => m.id === existing.memberId) ||
          (existing.role === 'host' ? existing.room.host : existing.room.guest)
      : null;
    if (meExisting && unlockedCharacters.includes(meExisting.characterId)) {
      return meExisting.characterId;
    }
    const favMatch = favoriteCharacters.find((id) => unlockedCharacters.includes(id));
    return favMatch || unlockedCharacters[0] || 'doraemon';
  });
  const [selectedAccessories, setSelectedAccessories] = useState<string[]>(() => {
    const existing = onlineClient.getState();
    const meExisting = existing.room
      ? existing.room.host.id === existing.memberId
        ? existing.room.host
        : existing.room.members.find((m) => m.id === existing.memberId) ||
          (existing.role === 'host' ? existing.room.host : existing.room.guest)
      : null;
    return (meExisting ? meExisting.accessories : equippedP1).slice(0, sanitizeAccessorySlots(accessorySlotsProp));
  });
  const maxAccSlots = sanitizeAccessorySlots(accessorySlotsProp);

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'error' | 'info' | 'warn'; text: string } | null>(null);
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);
  const [copyFallback, setCopyFallback] = useState<{ kind: 'code' | 'link'; value: string } | null>(null);
  const [chatInput, setChatInput] = useState('');
  const autoJoinTriedRef = useRef(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    onlineClient.ensureConnected();
    const unsubState = onlineClient.subscribeState(setConn);
    const unsubSocial = socialClient.subscribe((snap) => {
      setIsAuthed(Boolean(snap.user));
      setSeasonState(snap.season ?? null);
      if (snap.user?.username && !manualNameEditedRef.current && !onlineClient.getState().room) {
        setPlayerName(snap.user.username);
      }
    });

    const unsubPeerDisc = onlineClient.onEvent<PeerDisconnectNotice>(
      'room:peer_disconnected',
      (p) => {
        setNotice({
          type: 'warn',
          text: `${p.name} bị mất kết nối. Đang chờ kết nối lại (${p.graceSeconds}s)...`,
        });
      }
    );

    const unsubPeerReconn = onlineClient.onEvent<{ name: string }>('room:peer_reconnected', (p) => {
      setNotice({ type: 'info', text: `${p.name} đã kết nối lại phòng!` });
    });

    const unsubPeerLeft = onlineClient.onEvent<PeerLeftNotice>('room:peer_left', (p) => {
      setNotice({ type: 'warn', text: p.message });
    });

    const unsubClosed = onlineClient.onEvent<RoomClosedNotice>('room:closed', (c) => {
      setNotice({ type: 'error', text: c.message });
    });

    const unsubRoomErr = onlineClient.onEvent<{ message?: string }>('room:error', (err) => {
      if (err?.message) {
        setNotice({ type: 'error', text: err.message });
      }
    });

    return () => {
      unsubState();
      unsubSocial();
      unsubPeerDisc();
      unsubPeerReconn();
      unsubPeerLeft();
      unsubClosed();
      unsubRoomErr();
    };
  }, []);

  useEffect(() => {
    if (conn.connected && !conn.room) {
      onlineClient.requestPublicRooms();
    }
    onlineClient.setRoomChatVisible(Boolean(conn.room));
    return () => {
      onlineClient.setRoomChatVisible(false);
    };
  }, [conn.connected, conn.room]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [conn.chatMessages.length]);

  // Auto-join once when opened from an ?room=CODE invite link
  useEffect(() => {
    if (
      initialJoinCode &&
      conn.connected &&
      !conn.room &&
      !autoJoinTriedRef.current &&
      !busy
    ) {
      autoJoinTriedRef.current = true;
      void handleJoinRoom(initialJoinCode);
      onClearInitialJoinCode?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialJoinCode, conn.connected, conn.room]);

  const persistName = (name: string) => {
    manualNameEditedRef.current = true;
    setPlayerName(name);
    try {
      localStorage.setItem('frx_online_name', name);
    } catch {
      // ignore storage errors
    }
  };

  const handleCreateRoom = async () => {
    soundEngine.unlock();
    soundEngine.playSfx('click');
    if (createVariant === 'raid_boss' && bossAttemptsLeft <= 0) {
      setNotice({
        type: 'error',
        text: `Bạn đã hết ${bossAttemptsLimit} lượt đánh Boss hôm nay. Hãy quay lại vào ngày mai!`,
      });
      return;
    }
    if (createVariant === 'tower' && towerAttemptsLeft <= 0) {
      setNotice({
        type: 'error',
        text: `Bạn đã hết ${towerAttemptsLimit} lượt Leo Tháp hôm nay. Hãy quay lại vào ngày mai!`,
      });
      return;
    }
    setBusy(true);
    setNotice(null);
    const effectiveTeamSize: OnlineTeamSize =
      createVariant === 'raid_boss' || createVariant === 'tower' ? 4 : teamSize;
    const res = await onlineClient.createRoom({
      name: playerName.trim() || socialClient.getState().user?.username || 'Player 1',
      roomName: roomName.trim() || undefined,
      visibility,
      maxPlayers: Math.max(maxPlayers, effectiveTeamSize * 2),
      autoRotateWinner,
      characterId: selectedCharId,
      characterLevel: Math.max(1, characterLevels[selectedCharId] || 1),
      skinId: equippedSkins?.[selectedCharId] || null,
      victoryEffectId: equippedVictoryEffect,
      accessories: selectedAccessories,
      accessoryLevels,
      rules: {
        variant: createVariant,
        queueMode: createVariant === 'raid_boss' ? 'unranked' : createQueueMode,
        teamSize: effectiveTeamSize,
        mapId: MAPS[0].id,
        roundTime: createVariant === 'tower' ? TOWER_ROUND_TIME_SEC : createVariant === 'raid_boss' ? 0 : 90,
        totalRounds: createVariant === 'raid_boss' ? 1 : 3,
        weather: 'random',
        dynamicWeather: true,
        rageEnabled: settings.rageEnabled,
        weatherEffectsEnabled: settings.weatherEffectsEnabled,
        ...(createVariant === 'tower' ? { towerFloor: 1, towerDifficulty: 'normal' as const } : {}),
      },
    });
    setBusy(false);
    if (!res.ok) {
      setNotice({ type: 'error', text: res.error || 'Không thể tạo phòng.' });
    }
  };

  const handleJoinRoom = async (codeOverride?: string) => {
    const clean = (codeOverride ?? joinCode).trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (clean.length < 4) {
      setNotice({ type: 'error', text: 'Vui lòng nhập mã phòng hợp lệ.' });
      return;
    }
    soundEngine.unlock();
    soundEngine.playSfx('click');
    setBusy(true);
    setNotice(null);
    const res = await onlineClient.joinRoom({
      code: clean,
      name: playerName.trim() || socialClient.getState().user?.username || 'Chiến Binh',
      characterId: selectedCharId,
      characterLevel: Math.max(1, characterLevels[selectedCharId] || 1),
      skinId: equippedSkins?.[selectedCharId] || null,
      victoryEffectId: equippedVictoryEffect,
      accessories: selectedAccessories,
      accessoryLevels,
    });
    setBusy(false);
    if (!res.ok) {
      setNotice({ type: 'error', text: res.error || 'Không thể tham gia phòng.' });
    }
  };

  const handleSelectChar = (charId: string) => {
    if (!unlockedCharacters.includes(charId)) return;
    soundEngine.playSfx('click');
    setSelectedCharId(charId);
    onlineClient.updateSelection({
      characterId: charId,
      characterLevel: Math.max(1, characterLevels[charId] || 1),
      skinId: equippedSkins?.[charId] || null,
      victoryEffectId: equippedVictoryEffect,
    });
  };

  const handleToggleAcc = (accId: string) => {
    if (!unlockedAccessories.includes(accId)) return;
    soundEngine.playSfx('click');
    const next = selectedAccessories.includes(accId)
      ? selectedAccessories.filter((id) => id !== accId)
      : selectedAccessories.length >= maxAccSlots
        ? [...selectedAccessories.slice(selectedAccessories.length - maxAccSlots + 1), accId]
        : [...selectedAccessories, accId];
    setSelectedAccessories(next);
    onlineClient.updateSelection({ accessories: next, accessoryLevels });
  };

  const handleCopy = async (kind: 'code' | 'link', value: string) => {
    soundEngine.playSfx('click');
    const copied = await copyTextToClipboard(value);
    if (copied) {
      setCopyFallback(null);
      setCopiedType(kind);
      setTimeout(() => setCopiedType((prev) => (prev === kind ? null : prev)), 1800);
    } else {
      setCopiedType(null);
      setCopyFallback({ kind, value });
      setNotice({
        type: 'info',
        text: `Trình duyệt chặn tự động sao chép — hãy chọn khung bên dưới để sao chép ${kind === 'code' ? 'Mã phòng' : 'Link mời'}.`,
      });
    }
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = chatInput.trim();
    if (!clean) return;
    onlineClient.sendChat(clean);
    setChatInput('');
  };

  const room = conn.room;
  const isHost = conn.role === 'host';
  const isGuest = conn.role === 'guest';
  const isSpectator = conn.role === 'spectator';
  const me = room
    ? room.host.id === conn.memberId
      ? room.host
      : room.members.find((m) => m.id === conn.memberId) || (isHost ? room.host : room.guest)
    : null;

  // 1. Entry View (Create / Public Browser / Join by Code)
  if (!room) {
    return (
      <div className="min-h-[100dvh] bg-[#0B0D14] text-slate-100 p-3.5 sm:p-5 md:p-8 pb-[max(1rem,env(safe-area-inset-bottom))] max-w-6xl mx-auto flex flex-col gap-4 sm:gap-5">
        <header className="flex flex-wrap items-center justify-between gap-3 pb-3 sm:pb-4 border-b border-slate-800">
          <div className="flex items-center gap-3 sm:gap-4 min-w-0 flex-1">
            <button
              onClick={() => {
                soundEngine.playSfx('click');
                onBack();
              }}
              className="flex items-center gap-2 px-3.5 sm:px-4 min-h-[44px] bg-[#141824] hover:bg-[#1E2436] border border-slate-700 rounded-lg text-sm font-medium shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              Back
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-2xl sm:text-3xl font-bold uppercase tracking-wide text-white truncate">
                Online Arena
              </h1>
              <p className="text-[11px] sm:text-xs text-slate-400 truncate">
                Công khai (Public) hoặc Riêng tư (Private) · 1v1–4v4
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onOpenBounty && (
              <button
                type="button"
                onClick={() => {
                  soundEngine.playSfx('click');
                  onOpenBounty();
                }}
                className="flex items-center gap-1.5 px-3 min-h-[38px] rounded-lg bg-rose-950/70 hover:bg-rose-900/70 border border-rose-500/50 text-rose-200 text-xs font-bold uppercase"
              >
                <Swords className="w-3.5 h-3.5" />
                Truy Nã
              </button>
            )}
            <div
              className={`flex items-center gap-2 px-3 min-h-[38px] rounded-lg border text-xs font-semibold shrink-0 ${
                conn.connected
                  ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300'
                  : 'bg-amber-950/60 border-amber-500/40 text-amber-300'
              }`}
            >
              {conn.connected ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              {conn.connected
                ? `Online${conn.pingMs ? ` (${conn.pingMs}ms)` : ''}`
                : 'Đang kết nối...'}
            </div>
          </div>
        </header>

        {notice && (
          <div
            className={`p-3.5 rounded-xl border text-sm font-medium flex items-center justify-between gap-3 ${
              notice.type === 'error'
                ? 'bg-red-950/50 border-red-500/50 text-red-200'
                : notice.type === 'warn'
                  ? 'bg-amber-950/50 border-amber-500/50 text-amber-200'
                  : 'bg-sky-950/50 border-sky-500/50 text-sky-200'
            }`}
          >
            <span>{notice.text}</span>
            <button onClick={() => setNotice(null)} className="text-xs opacity-75 hover:opacity-100 shrink-0 min-h-[32px] px-2">
              Đóng
            </button>
          </div>
        )}

        <div className="bg-[#141824] border border-slate-800 rounded-xl p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3 sm:gap-4">
          <div className="flex-1 min-w-[200px] space-y-1.5">
            <label className="text-xs uppercase font-bold tracking-wider text-slate-400 block">
              Tên hiển thị của bạn
            </label>
            <input
              type="text"
              maxLength={20}
              value={playerName}
              onChange={(e) => persistName(e.target.value)}
              placeholder="Nhập tên chiến binh..."
              className="w-full max-w-md min-h-[42px] px-3.5 py-2 bg-[#0B0D14] border border-slate-700 focus:border-sky-500 rounded-lg text-white text-base sm:text-sm outline-none"
            />
          </div>
          <div className="text-xs text-slate-400">
            Hỗ trợ <strong className="text-amber-300">1v1 · 2v2 · 3v3 · 4v4</strong> (tới <strong className="text-white">12 người/phòng</strong> kèm khán giả)!
          </div>
        </div>

        {/* Ranked / Unranked Matchmaking Queue */}
        <div className="bg-[#141824] border border-amber-500/35 rounded-xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-[240px]">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-display text-xl font-bold uppercase text-white">
                Ghép Trận Tự Động (1v1)
              </span>
              {seasonState && (
                <span className="px-2 py-0.5 rounded bg-indigo-500/20 border border-indigo-400/40 text-indigo-200 text-[10px] font-bold">
                  {seasonState.name}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400">
              {mmQueueMode === 'ranked'
                ? `Đấu Ranked: Tự động ghép đối thủ cùng rank (${rankPoints} RP). Thắng +RP, thua -RP.`
                : 'Đấu Unranked: Ghép nhanh với mọi người chơi, không cộng/trừ điểm RP.'}
            </p>
            {mmQueueMode === 'ranked' && !isAuthed && (
              <p className="text-[11px] text-amber-300 font-semibold">
                Cần đăng nhập tài khoản để tham gia Ranked.
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex rounded-lg bg-[#0B0D14] border border-slate-700 p-1">
              <button
                type="button"
                disabled={conn.matchmaking.searching}
                onClick={() => setMmQueueMode('unranked')}
                className={`px-3 py-1.5 rounded text-xs font-bold ${
                  mmQueueMode === 'unranked'
                    ? 'bg-sky-600/30 text-sky-200 border border-sky-400/50'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Unranked
              </button>
              <button
                type="button"
                disabled={conn.matchmaking.searching}
                onClick={() => setMmQueueMode('ranked')}
                className={`px-3 py-1.5 rounded text-xs font-bold ${
                  mmQueueMode === 'ranked'
                    ? 'bg-amber-600/30 text-amber-200 border border-amber-400/50'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Ranked
              </button>
            </div>
            {conn.matchmaking.searching ? (
              <button
                type="button"
                onClick={() => onlineClient.leaveMatchmaking()}
                className="px-4 py-2 rounded-lg bg-rose-600/80 hover:bg-rose-500 text-white text-xs font-bold uppercase animate-pulse"
              >
                Đang tìm ({conn.matchmaking.waitingCount}) · Hủy
              </button>
            ) : (
              <button
                type="button"
                disabled={!conn.connected || (mmQueueMode === 'ranked' && !isAuthed)}
                onClick={async () => {
                  soundEngine.playSfx('click');
                  setNotice(null);
                  const res = await onlineClient.joinMatchmaking({
                    queueMode: mmQueueMode,
                    name: playerName.trim() || socialClient.getState().user?.username || 'Chiến Binh',
                    characterId: selectedCharId,
                    characterLevel: Math.max(1, characterLevels[selectedCharId] || 1),
                    skinId: equippedSkins?.[selectedCharId] || null,
                    victoryEffectId: equippedVictoryEffect,
                    accessories: selectedAccessories,
                    accessoryLevels,
                  });
                  if (!res.ok) {
                    setNotice({ type: 'error', text: res.error || 'Không thể tìm trận.' });
                  }
                }}
                className="px-5 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-45 text-slate-950 font-display text-lg font-extrabold uppercase"
              >
                Tìm trận ngay
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
          {/* Left: Create Room with Public/Private & Max Players */}
          <div className="lg:col-span-5 bg-[#141824] border border-slate-800 rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-4 sm:gap-5">
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-red-600/20 border border-red-500/40 flex items-center justify-center text-red-400">
                  <Crown className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-display text-2xl font-bold uppercase text-white leading-none">
                    Tạo Phòng Mới
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">
                    Host chọn bản đồ, chế độ Public/Private & điều phối người đấu
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs uppercase font-bold tracking-wider text-slate-400 block">
                  Tên phòng (Tuỳ chọn)
                </label>
                <input
                  type="text"
                  maxLength={32}
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  placeholder={`${playerName.trim() || 'Chiến Binh'} · Đấu Trường`}
                  className="w-full min-h-[42px] px-3.5 py-2 bg-[#0B0D14] border border-slate-700 focus:border-red-500 rounded-lg text-base sm:text-sm text-white outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs uppercase font-bold tracking-wider text-slate-400 block">
                  Quyền riêng tư phòng
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playSfx('click');
                      setVisibility('public');
                    }}
                    className={`p-3 rounded-lg border text-left transition-all ${
                      visibility === 'public'
                        ? 'bg-emerald-600/20 border-emerald-400 text-white'
                        : 'bg-[#0B0D14] border-slate-800 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-bold text-xs uppercase">
                      <Globe className="w-4 h-4 text-emerald-400" />
                      Công khai (Public)
                    </div>
                    <p className="text-[11px] opacity-80 mt-1">
                      Hiện trong danh sách phòng để mọi người tự do vào đấu & xem.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playSfx('click');
                      setVisibility('private');
                    }}
                    className={`p-3 rounded-lg border text-left transition-all ${
                      visibility === 'private'
                        ? 'bg-amber-600/20 border-amber-400 text-white'
                        : 'bg-[#0B0D14] border-slate-800 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-bold text-xs uppercase">
                      <Lock className="w-4 h-4 text-amber-400" />
                      Riêng tư (Private)
                    </div>
                    <p className="text-[11px] opacity-80 mt-1">
                      Ẩn khỏi danh sách, chỉ ai có mã phòng hoặc link mới vào được.
                    </p>
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs uppercase font-bold tracking-wider text-slate-400 block">
                  Chế độ chơi
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {VARIANT_LABELS.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => {
                        soundEngine.playSfx('click');
                        setCreateVariant(v.id);
                        if (v.id === 'raid_boss' || v.id === 'tower') {
                          setTeamSize(4);
                          setMaxPlayers((prev) => Math.max(prev, 6));
                        }
                      }}
                      className={`py-2.5 px-2 rounded-lg border text-xs font-bold active:scale-95 transition ${
                        createVariant === v.id
                          ? 'bg-red-600/25 border-red-400 text-white'
                          : 'bg-[#0B0D14] border-slate-800 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      {v.name}
                    </button>
                  ))}
                </div>
              </div>

              {createVariant === 'standard' && (
                <div className="space-y-1.5">
                  <label className="text-xs uppercase font-bold tracking-wider text-slate-400 block">
                    Chế độ xếp hạng
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setCreateQueueMode('unranked')}
                      className={`py-2 px-2 rounded-lg border text-xs font-bold ${
                        createQueueMode === 'unranked'
                          ? 'bg-sky-600/25 border-sky-400 text-sky-200'
                          : 'bg-[#0B0D14] border-slate-800 text-slate-400'
                      }`}
                    >
                      Unranked (Giải trí)
                    </button>
                    <button
                      type="button"
                      disabled={!isAuthed}
                      onClick={() => setCreateQueueMode('ranked')}
                      className={`py-2 px-2 rounded-lg border text-xs font-bold disabled:opacity-40 ${
                        createQueueMode === 'ranked'
                          ? 'bg-amber-600/25 border-amber-400 text-amber-200'
                          : 'bg-[#0B0D14] border-slate-800 text-slate-400'
                      }`}
                    >
                      Ranked (+ / - RP)
                    </button>
                  </div>
                </div>
              )}

              {createVariant === 'standard' && (
                <div className="space-y-1.5">
                  <label className="text-xs uppercase font-bold tracking-wider text-slate-400 block">
                    Thể thức đội
                  </label>
                  <div className="grid grid-cols-4 gap-2">
                    {TEAM_SIZES.map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => {
                          soundEngine.playSfx('click');
                          setTeamSize(sz);
                          setMaxPlayers((prev) => Math.max(prev, sz * 2));
                        }}
                        className={`py-2 rounded-lg border text-xs font-bold font-mono-num active:scale-95 ${
                          teamSize === sz
                            ? 'bg-sky-600/25 border-sky-400 text-white'
                            : 'bg-[#0B0D14] border-slate-800 text-slate-400 hover:border-slate-700'
                        }`}
                      >
                        {sz}v{sz}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs uppercase font-bold tracking-wider text-slate-400 block">
                  Số người tối đa trong phòng
                </label>
                <div className="grid grid-cols-5 gap-2">
                  {[2, 4, 6, 8, 10].map((cap) => (
                    <button
                      key={cap}
                      type="button"
                      disabled={cap < teamSize * 2}
                      onClick={() => {
                        soundEngine.playSfx('click');
                        setMaxPlayers(cap);
                      }}
                      className={`py-2 rounded-lg border text-xs font-bold font-mono-num disabled:opacity-35 ${
                        maxPlayers === cap
                          ? 'bg-red-600/25 border-red-400 text-white'
                          : 'bg-[#0B0D14] border-slate-800 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      {cap}
                    </button>
                  ))}
                </div>
              </div>

              {createVariant === 'raid_boss' && (
                <div
                  className={`p-2.5 rounded-lg border text-xs font-semibold flex items-center justify-between gap-2 ${
                    bossAttemptsLeft > 0
                      ? 'bg-purple-950/35 border-purple-500/40 text-purple-200'
                      : 'bg-rose-950/45 border-rose-500/50 text-rose-200'
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    Giới hạn Boss hôm nay:
                  </span>
                  <span className="font-mono-num font-bold">
                    {bossAttemptsLeft}/{bossAttemptsLimit} lượt
                  </span>
                </div>
              )}

              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={autoRotateWinner}
                  onChange={(e) => setAutoRotateWinner(e.target.checked)}
                />
                Tự động luân phiên người thách đấu P2 sau mỗi trận
              </label>
            </div>

            <button
              disabled={!conn.connected || busy || (createVariant === 'raid_boss' && bossAttemptsLeft <= 0)}
              onClick={handleCreateRoom}
              className="w-full py-3.5 bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white font-display text-xl font-bold uppercase rounded-lg flex items-center justify-center gap-2 shadow-lg shadow-red-600/20"
            >
              <Plus className="w-5 h-5" />
              {createVariant === 'raid_boss' && bossAttemptsLeft <= 0
                ? 'Hết Lượt Boss Hôm Nay'
                : visibility === 'public'
                  ? 'Tạo Phòng Công Khai'
                  : 'Tạo Phòng Riêng Tư'}
            </button>
          </div>

          {/* Right: Public Room Browser + Join by Code */}
          <div className="lg:col-span-7 flex flex-col gap-5">
            {/* Public Rooms Browser */}
            <div className="bg-[#141824] border border-slate-800 rounded-xl p-5 flex flex-col gap-4 flex-1">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-lg bg-emerald-600/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
                    <Globe className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="font-display text-xl font-bold uppercase text-white leading-none">
                      Phòng Công Khai ({conn.publicRooms.length})
                    </h2>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Nhấn Vào Phòng để tham chiến hoặc Xem Live nếu trận đang diễn ra
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!conn.connected}
                  onClick={() => {
                    soundEngine.playSfx('click');
                    onlineClient.requestPublicRooms();
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-[#0B0D14] hover:bg-slate-800 border border-slate-700 rounded-lg text-xs font-semibold text-slate-200 disabled:opacity-40"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Làm mới
                </button>
              </div>

              {conn.publicRooms.length === 0 ? (
                <div className="flex-1 min-h-[160px] rounded-xl border border-dashed border-slate-800 bg-[#0B0D14]/60 flex flex-col items-center justify-center text-center p-6 gap-2">
                  <Globe className="w-8 h-8 text-slate-600" />
                  <div className="text-sm font-semibold text-slate-400">
                    Hiện chưa có phòng công khai nào đang mở
                  </div>
                  <div className="text-xs text-slate-500">
                    Hãy tạo một phòng Công khai mới bên trái hoặc nhập mã phòng bên dưới!
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[260px] overflow-y-auto pr-1">
                  {conn.publicRooms.map((r) => {
                    const mapMeta = MAPS.find((m) => m.id === r.mapId);
                    const variantMeta = VARIANT_LABELS.find((v) => v.id === r.variant);
                    const isFull = r.memberCount >= r.maxPlayers;
                    const isLive = r.status === 'playing' || r.status === 'countdown';
                    return (
                      <div
                        key={r.code}
                        className="p-3 rounded-xl bg-[#0B0D14] border border-slate-800 hover:border-slate-700 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-sm text-white truncate">{r.roomName}</span>
                            <span className="font-mono-num text-[11px] px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-500/30 text-sky-300 font-bold">
                              {r.teamSize || 1}v{r.teamSize || 1}
                            </span>
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded border uppercase ${
                                r.queueMode === 'ranked'
                                  ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                                  : 'bg-slate-800/80 border-slate-700 text-slate-300'
                              }`}
                            >
                              {r.queueMode === 'ranked' ? 'Ranked' : 'Unranked'}
                            </span>
                            <span className="font-mono-num text-[11px] px-1.5 py-0.5 rounded bg-slate-800 text-amber-300 font-bold">
                              #{r.code}
                            </span>
                            <span
                              className={`font-mono-num text-[10px] font-bold px-1.5 py-0.5 rounded border ${pingToneClass(r.hostPingMs)}`}
                              title="Ping của Host tới máy chủ"
                            >
                              Host {r.hostPingMs !== null && r.hostPingMs !== undefined ? `${r.hostPingMs}ms` : '--ms'}
                            </span>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase ${
                                isLive
                                  ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                                  : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                              }`}
                            >
                              {isLive ? 'Đang đấu' : 'Đang chờ'}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                            <span>Host: <strong className="text-slate-200">{r.hostName}</strong></span>
                            <span>{variantMeta?.name || r.variant}</span>
                            <span>{mapMeta?.name || r.mapId}</span>
                            <span className="font-mono-num text-sky-300 font-semibold">
                              {r.memberCount}/{r.maxPlayers} người
                            </span>
                          </div>
                        </div>

                        <button
                          disabled={!conn.connected || busy || isFull}
                          onClick={() => handleJoinRoom(r.code)}
                          className={`px-4 py-2 rounded-lg text-xs font-bold uppercase flex items-center gap-1.5 transition-colors ${
                            isFull
                              ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                              : isLive
                                ? 'bg-violet-600 hover:bg-violet-500 text-white'
                                : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                          }`}
                        >
                          {isFull ? (
                            'Đầy'
                          ) : isLive ? (
                            <>
                              <Eye className="w-3.5 h-3.5" />
                              Xem Live
                            </>
                          ) : (
                            <>
                              <Swords className="w-3.5 h-3.5" />
                              Vào Phòng
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Join by Code (Works for Private & Public) */}
            <div className="bg-[#141824] border border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row items-stretch sm:items-end justify-between gap-4">
              <div className="flex-1 space-y-1.5">
                <div className="flex items-center gap-2 text-sky-400">
                  <Lock className="w-4 h-4" />
                  <h2 className="font-display text-lg font-bold uppercase text-white">
                    Vào Phòng Riêng Tư Bằng Mã
                  </h2>
                </div>
                <input
                  type="text"
                  maxLength={8}
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="Nhập mã phòng (VD: AB12CD)"
                  className="w-full px-4 py-2.5 bg-[#0B0D14] border border-slate-700 focus:border-sky-500 rounded-lg font-mono-num text-lg font-bold tracking-[0.22em] text-center text-white uppercase outline-none"
                />
              </div>
              <button
                disabled={!conn.connected || busy || joinCode.trim().length < 4}
                onClick={() => handleJoinRoom()}
                className="px-6 py-3 bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white font-display text-lg font-bold uppercase rounded-lg flex items-center justify-center gap-2 shrink-0"
              >
                <Swords className="w-4 h-4" />
                Vào Phòng Đấu
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 2. Waiting Room / Multi-Player Lobby View
  const isRaidBossRoom = room.rules.variant === 'raid_boss';
  const isTowerRoom = room.rules.variant === 'tower';
  const isCoopRoom = isRaidBossRoom || isTowerRoom;
  const teamRed = room.teamRed && room.teamRed.length > 0 ? room.teamRed : [room.host];
  const teamBlue = room.teamBlue || (room.guest ? [room.guest] : []);
  const teamCap = isCoopRoom ? 4 : room.rules.teamSize || 1;
  const seatedPlayers = isCoopRoom ? teamRed : [...teamRed, ...teamBlue];
  const hostChar = getCharacterById(room.host.characterId);
  const guestChar = room.guest ? getCharacterById(room.guest.characterId) : null;
  const totalInRoom = 1 + room.members.length;
  const allRoomMembers = [room.host, ...room.members];
  const hasDuplicateNamesInRoom = (() => {
    const seen = new Set<string>();
    for (const m of allRoomMembers) {
      const k = m.name.trim().toLowerCase();
      if (!k) continue;
      if (seen.has(k)) return true;
      seen.add(k);
    }
    return false;
  })();
  const inviteUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?room=${room.code}`
      : `?room=${room.code}`;
  const raidBossOutOfAttempts = isRaidBossRoom && bossAttemptsLeft <= 0 && me?.team === 0;
  const towerOutOfAttempts =
    isTowerRoom && (room.rules.towerFloor || 1) === 1 && towerAttemptsLeft <= 0 && me?.team === 0;
  const canStart = isCoopRoom
    ? isHost &&
      !hasDuplicateNamesInRoom &&
      (!isRaidBossRoom || bossAttemptsLeft > 0) &&
      (!isTowerRoom || (room.rules.towerFloor || 1) > 1 || towerAttemptsLeft > 0) &&
      teamRed.length >= 2 &&
      teamRed.length <= 4 &&
      teamRed.every((p) => p.connected && (p.id === room.host.id || p.ready)) &&
      (room.status === 'waiting' || room.status === 'ended')
    : isHost &&
      !hasDuplicateNamesInRoom &&
      teamRed.length >= 1 &&
      teamBlue.length >= 1 &&
      seatedPlayers.every((p) => p.connected && (p.id === room.host.id || p.ready)) &&
      (room.status === 'waiting' || room.status === 'ended');

  const updateRule = (patch: Partial<OnlineRoomRules>) => {
    if (!isHost) return;
    soundEngine.playSfx('click');
    onlineClient.updateRules(patch);
  };

  const handleSwitchTeam = async (target: OnlineTeamSlot) => {
    soundEngine.playSfx('click');
    const res = await onlineClient.switchTeam(target);
    if (!res.ok && res.error) {
      setNotice({ type: 'error', text: res.error });
    }
  };

  return (
    <div className="min-h-[100dvh] bg-[#0B0D14] text-slate-100 p-3.5 sm:p-4 md:p-6 pb-[max(1rem,env(safe-area-inset-bottom))] max-w-7xl mx-auto flex flex-col gap-4 sm:gap-5">
      {/* Room Header */}
      <header className="bg-[#141824] border border-slate-800 rounded-xl p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3 sm:gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="pr-2">
            <div className="font-display text-xl font-bold uppercase text-white leading-tight">
              {room.roomName}
            </div>
            <div className="text-[11px] text-slate-400">
              {totalInRoom}/{room.maxPlayers} thành viên trong phòng
            </div>
          </div>

          <button
            type="button"
            disabled={!isHost}
            onClick={() => {
              if (!isHost) return;
              soundEngine.playSfx('click');
              onlineClient.updateSettings({
                visibility: room.visibility === 'public' ? 'private' : 'public',
              });
            }}
            title={isHost ? 'Nhấn để đổi Công khai / Riêng tư' : undefined}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold uppercase ${
              room.visibility === 'public'
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
            } ${isHost ? 'hover:brightness-110 cursor-pointer' : 'cursor-default'}`}
          >
            {room.visibility === 'public' ? <Globe className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
            {room.visibility === 'public' ? 'Công khai' : 'Riêng tư'}
          </button>

          <div className="px-3 py-1.5 bg-[#0B0D14] border border-amber-500/40 rounded-lg flex items-center gap-2">
            <span className="text-[11px] text-slate-400 uppercase font-semibold">Mã</span>
            <span className="font-mono-num text-base font-extrabold tracking-widest text-amber-300 select-all">
              {room.code}
            </span>
            <button
              type="button"
              onClick={() => handleCopy('code', room.code)}
              className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold flex items-center gap-1"
              title="Sao chép mã phòng"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{copiedType === 'code' ? 'Đã chép!' : 'Chép'}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => handleCopy('link', inviteUrl)}
            className={`flex items-center gap-1.5 px-3 py-1.5 border rounded-lg text-xs font-semibold transition-colors ${
              copiedType === 'link'
                ? 'bg-emerald-600/25 border-emerald-400/60 text-emerald-200'
                : 'bg-sky-600/20 hover:bg-sky-600/30 border-sky-500/40 text-sky-200'
            }`}
          >
            <Link2 className="w-3.5 h-3.5" />
            {copiedType === 'link' ? 'Đã sao chép Link!' : 'Link mời'}
          </button>

          {(() => {
            const hostPing = isHost
              ? conn.pingMs ?? conn.peerPings[room.host.id] ?? room.host.pingMs
              : conn.peerPings[room.host.id] ?? room.host.pingMs;
            const e2ePing =
              !isHost && conn.pingMs != null && hostPing != null ? conn.pingMs + hostPing : null;
            return (
              <div
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold ${
                  conn.connected
                    ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300'
                    : 'bg-red-950/60 border-red-500/40 text-red-300'
                }`}
                title="Ping của bạn và độ trễ ước tính tới Host"
              >
                {conn.connected ? <Radio className="w-3.5 h-3.5" /> : <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                {conn.connected
                  ? `Bạn ${conn.pingMs ?? '--'}ms${conn.jitterMs ? ` ±${conn.jitterMs}` : ''}${
                      e2ePing !== null ? ` · Host↔Bạn ~${e2ePing}ms` : ''
                    }`
                  : 'Đang kết nối lại...'}
              </div>
            );
          })()}
        </div>

        <div className="flex items-center gap-2">
          {isHost ? (
            <button
              onClick={() => {
                soundEngine.playSfx('click');
                onlineClient.closeRoom();
              }}
              className="flex items-center gap-1.5 px-4 py-2 bg-red-600/20 hover:bg-red-600/35 border border-red-500/40 text-red-200 rounded-lg text-xs font-bold uppercase"
            >
              <XCircle className="w-4 h-4" />
              Đóng phòng
            </button>
          ) : (
            <button
              onClick={() => {
                soundEngine.playSfx('click');
                onlineClient.leaveRoom();
              }}
              className="flex items-center gap-1.5 px-4 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 rounded-lg text-xs font-bold uppercase"
            >
              <LogOut className="w-4 h-4" />
              Rời phòng
            </button>
          )}
        </div>
      </header>

      {copyFallback && (
        <div className="p-3 rounded-xl border border-sky-500/40 bg-[#141824] flex flex-wrap items-center gap-2.5">
          <span className="text-xs font-semibold text-sky-300 shrink-0">
            {copyFallback.kind === 'code' ? 'Mã mời:' : 'Link mời:'}
          </span>
          <input
            type="text"
            readOnly
            value={copyFallback.value}
            onFocus={(e) => e.currentTarget.select()}
            onClick={(e) => e.currentTarget.select()}
            className="flex-1 min-w-[200px] px-3 py-1.5 bg-[#0B0D14] border border-slate-700 rounded-lg font-mono-num text-xs text-white select-all outline-none"
          />
          <button
            type="button"
            onClick={() => setCopyFallback(null)}
            className="text-xs text-slate-400 hover:text-white px-2 py-1"
          >
            Đóng
          </button>
        </div>
      )}

      {notice && (
        <div
          className={`p-3 rounded-xl border text-sm font-medium flex items-center justify-between gap-3 ${
            notice.type === 'error'
              ? 'bg-red-950/50 border-red-500/50 text-red-200'
              : notice.type === 'warn'
                ? 'bg-amber-950/50 border-amber-500/50 text-amber-200'
                : 'bg-emerald-950/50 border-emerald-500/50 text-emerald-200'
          }`}
        >
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} className="text-xs opacity-75 hover:opacity-100">
            Đóng
          </button>
        </div>
      )}

      {isSpectator && (
        <div className="p-3 rounded-xl border border-violet-500/40 bg-violet-950/40 text-violet-200 text-xs sm:text-sm flex items-center gap-2.5">
          <Eye className="w-4 h-4 shrink-0 text-violet-300" />
          <span>
            Bạn đang ở vị trí <strong>Khán giả / Hàng chờ P2</strong>. Bạn có thể chọn trước chiến binh, chat cùng mọi người, xem trực tiếp trận đấu và sẽ tự động lên sàn đấu khi Host chọn hoặc luân phiên P2!
          </span>
        </div>
      )}

      {hasDuplicateNamesInRoom && (
        <div className="p-3 rounded-xl border border-rose-500/50 bg-rose-950/45 text-rose-200 text-xs sm:text-sm flex items-center gap-2.5">
          <ShieldAlert className="w-4 h-4 shrink-0 text-rose-300" />
          <span>
            Phát hiện trùng tên người chơi trong phòng — không thể bắt đầu trận đấu cho tới khi không còn tên trùng!
          </span>
        </div>
      )}

      {isRaidBossRoom && bossAttemptsLeft <= 0 && (
        <div className="p-3 rounded-xl border border-rose-500/50 bg-rose-950/45 text-rose-200 text-xs sm:text-sm flex items-center gap-2.5">
          <ShieldAlert className="w-4 h-4 shrink-0 text-rose-300" />
          <span>
            Bạn đã dùng hết <strong>{bossAttemptsLimit} lượt</strong> đánh Boss trong ngày hôm nay! Chỉ có thể xuống Khán giả hoặc đợi sang ngày mai.
          </span>
        </div>
      )}

      {/* Teams Roster Cards: Team Red vs Team Blue */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Đội Đỏ (Team Red) */}
        <div className="bg-[#141824] border-2 border-red-500/60 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-full bg-red-500 inline-block" />
              <h2 className="font-display text-xl font-bold uppercase text-red-400">
                Đội Đỏ ({teamRed.length}/{teamCap})
              </h2>
            </div>
            {me && me.team !== 0 && teamRed.length < teamCap && (room.status === 'waiting' || room.status === 'ended') && (
              <button
                type="button"
                disabled={isRaidBossRoom && bossAttemptsLeft <= 0}
                onClick={() => handleSwitchTeam(0)}
                className="px-3 py-1 rounded-lg bg-red-600/25 hover:bg-red-600/40 disabled:opacity-40 disabled:cursor-not-allowed border border-red-500/50 text-red-200 text-xs font-bold"
              >
                {isRaidBossRoom && bossAttemptsLeft <= 0 ? 'Hết lượt Boss' : 'Vào Đội Đỏ'}
              </button>
            )}
          </div>

          {teamCap === 1 && teamRed.length === 1 ? (
            (() => {
              const p = teamRed[0];
              const pChar = getCharacterById(p.characterId);
              return (
                <div className="flex items-center gap-3 sm:gap-4">
                  <div className="w-20 h-24 sm:w-28 sm:h-32 rounded-lg bg-[#0B0D14] border border-slate-800 flex items-center justify-center shrink-0">
                    <CanvasCharacterPreview charId={pChar.id} skinId={p.skinId || null} width={88} height={102} />
                  </div>
                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {p.id === room.host.id && <Crown className="w-4 h-4 text-amber-400 shrink-0" />}
                        <button
                          type="button"
                          onClick={() => p.userId && onOpenProfile?.({ userId: p.userId, username: p.name })}
                          className={`font-bold text-white truncate text-left ${p.userId ? 'hover:text-amber-300 underline decoration-dotted' : ''}`}
                        >
                          {p.name}
                        </button>
                        {p.id === conn.memberId && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-600/30 text-red-300 font-bold">
                            BẠN
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {(() => {
                          const pingVal =
                            p.id === conn.memberId
                              ? conn.pingMs ?? conn.peerPings[p.id] ?? p.pingMs
                              : conn.peerPings[p.id] ?? p.pingMs;
                          const jitterVal =
                            p.id === conn.memberId
                              ? conn.jitterMs ?? conn.peerJitters[p.id] ?? p.jitterMs
                              : conn.peerJitters[p.id] ?? p.jitterMs;
                          return p.connected ? (
                            <span
                              className={`text-[10px] font-mono-num font-bold px-1.5 py-0.5 rounded border ${pingToneClass(pingVal)}`}
                              title={
                                jitterVal !== null && jitterVal !== undefined
                                  ? `Ping ${pingVal ?? '--'}ms · Dao động ±${jitterVal}ms`
                                  : 'Độ trễ mạng (Ping)'
                              }
                            >
                              {pingVal !== null && pingVal !== undefined
                                ? `${pingVal}ms${jitterVal && jitterVal >= 15 ? ` ±${jitterVal}` : ''}`
                                : '--ms'}
                            </span>
                          ) : null;
                        })()}
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded ${
                            !p.connected
                              ? 'bg-red-500/20 text-red-300'
                              : p.id === room.host.id || p.ready
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-amber-500/20 text-amber-300'
                          }`}
                        >
                          {!p.connected
                            ? 'MẤT KẾT NỐI'
                            : p.id === room.host.id
                              ? 'HOST'
                              : p.ready
                                ? 'SẴN SÀNG'
                                : 'CHỜ'}
                        </span>
                      </div>
                    </div>
                    <div className="font-display text-2xl font-bold uppercase text-red-400">
                      {pChar.name} <span className="font-mono-num text-xs text-amber-300">Lv.{p.characterLevel || 1}</span>
                    </div>
                    <div className="text-xs text-slate-400">
                      {(() => {
                        const eqSkin = p.skinId ? getSkinById(p.skinId) : null;
                        return eqSkin
                          ? `Skin: ${eqSkin.name} (${formatSkinBuffSummary(eqSkin)})`
                          : pChar.title;
                      })()}{' '}
                      · Thắng {p.wins}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {p.accessories.map((accId) => {
                        const acc = ACCESSORIES.find((a) => a.id === accId);
                        return acc ? (
                          <span key={acc.id} className="text-[10px] px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-200">
                            {acc.name} Lv.{p.accessoryLevels[accId] || 1}
                          </span>
                        ) : null;
                      })}
                    </div>
                  </div>
                </div>
              );
            })()
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {Array.from({ length: teamCap }).map((_, slotIdx) => {
                const p = teamRed[slotIdx];
                if (!p) {
                  return (
                    <div
                      key={`red-empty-${slotIdx}`}
                      className="p-3 rounded-lg border border-dashed border-slate-800 bg-[#0B0D14]/60 text-center text-xs text-slate-500 flex items-center justify-center min-h-[78px]"
                    >
                      Chỗ trống Đội Đỏ #{slotIdx + 1}
                    </div>
                  );
                }
                const pChar = getCharacterById(p.characterId);
                return (
                  <div
                    key={p.id}
                    className="p-2.5 rounded-lg bg-[#0B0D14] border border-red-500/35 flex items-center gap-2.5"
                  >
                    <div className="w-14 h-16 rounded bg-[#141824] border border-slate-800 flex items-center justify-center shrink-0">
                      <CanvasCharacterPreview charId={pChar.id} skinId={p.skinId || null} width={54} height={60} />
                    </div>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1 text-xs font-bold text-white truncate">
                        {p.id === room.host.id && <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                        <button
                          type="button"
                          onClick={() => p.userId && onOpenProfile?.({ userId: p.userId, username: p.name })}
                          className={`truncate text-left ${p.userId ? 'hover:text-amber-300 underline decoration-dotted' : ''}`}
                        >
                          {p.name}
                        </button>
                        {p.id === conn.memberId && <span className="text-[10px] text-amber-300">(Bạn)</span>}
                      </div>
                      <div className="font-display text-base font-bold uppercase text-red-400 leading-tight truncate">
                        {pChar.name} · Lv.{p.characterLevel || 1}
                      </div>
                      <div className="flex items-center justify-between text-[10px] gap-1">
                        <span className="text-slate-400 truncate">
                          {p.skinId ? getSkinById(p.skinId)?.name : `Thắng ${p.wins}`}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          {p.connected && (() => {
                            const pingVal =
                              p.id === conn.memberId
                                ? conn.pingMs ?? conn.peerPings[p.id] ?? p.pingMs
                                : conn.peerPings[p.id] ?? p.pingMs;
                            return (
                              <span className={`font-mono-num font-bold px-1 py-0.5 rounded border ${pingToneClass(pingVal)}`}>
                                {pingVal !== null && pingVal !== undefined ? `${pingVal}ms` : '--'}
                              </span>
                            );
                          })()}
                          <span
                            className={`font-bold px-1.5 py-0.5 rounded shrink-0 ${
                              !p.connected
                                ? 'bg-red-500/20 text-red-300'
                                : p.id === room.host.id || p.ready
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : 'bg-amber-500/20 text-amber-300'
                            }`}
                          >
                            {!p.connected ? 'Offline' : p.id === room.host.id ? 'HOST' : p.ready ? 'Sẵn sàng' : 'Chờ'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Đội Xanh (Team Blue) hoặc Boss Raid / Leo Tháp Card */}
        <div
          className={`bg-[#141824] border-2 rounded-xl p-4 space-y-3 ${
            isRaidBossRoom
              ? 'border-purple-500/70'
              : isTowerRoom
                ? 'border-amber-500/70'
                : teamBlue.length > 0
                  ? 'border-blue-500/60'
                  : 'border-dashed border-slate-700'
          }`}
        >
          {isTowerRoom ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-amber-400 inline-block animate-pulse" />
                  <h2 className="font-display text-xl font-bold uppercase text-amber-300">
                    LEO THÁP 10 TẦNG (CO-OP)
                  </h2>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span
                    className={`px-2 py-0.5 rounded border text-[10px] font-mono-num font-bold ${
                      towerAttemptsLeft > 0
                        ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                        : 'bg-rose-500/20 border-rose-500/50 text-rose-300'
                    }`}
                  >
                    Lượt hôm nay: {towerAttemptsLeft}/{towerAttemptsLimit}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-amber-200 text-[10px] font-bold">
                    CẦN 2–4 NGƯỜI CHƠI
                  </span>
                </div>
              </div>
              <div className="space-y-2 text-xs text-slate-300 leading-relaxed">
                <p>
                  • Tất cả người chơi cùng hợp lực tại <strong className="text-red-300">Đội Đỏ</strong> để đánh bại <strong className="text-amber-300">10–20 tướng ngẫu nhiên</strong> (trong 28 nhân vật) spawn dần trên sàn đấu · <strong className="text-white">{TOWER_ROUND_TIME_SEC}s/tầng</strong>.
                </p>
                <p>
                  • Mỗi quái tướng có <strong className="text-white">1/2 máu &amp; 1/2 chỉ số</strong>, thưởng vé tăng theo tầng: <strong className="text-emerald-300">T1 = 1 vé ... T5 = 5 vé (Boss) ... T10 = 10 vé (Boss)</strong>.
                </p>
                <p>
                  • Phí tham gia <strong className="text-amber-300">{TOWER_ENTRY_FEE_COINS.toLocaleString()} Xu</strong> khi bắt đầu Tầng 1 (lên tầng 2–10 <strong className="text-emerald-300">miễn phí</strong>). Giới hạn <strong className="text-rose-300">{towerAttemptsLimit} lượt/ngày</strong>. Bản đồ bắt buộc <strong className="text-cyan-300">RANDOM</strong>.
                </p>
              </div>
            </div>
          ) : isRaidBossRoom ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-purple-500 inline-block animate-pulse" />
                  <h2 className="font-display text-xl font-bold uppercase text-purple-300">
                    RAID BOSS · HẮC ĐẾ HƯ KHÔNG
                  </h2>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span
                    className={`px-2 py-0.5 rounded border text-[10px] font-mono-num font-bold ${
                      bossAttemptsLeft > 0
                        ? 'bg-amber-500/15 border-amber-400/40 text-amber-300'
                        : 'bg-rose-500/20 border-rose-500/50 text-rose-300'
                    }`}
                  >
                    Lượt hôm nay: {bossAttemptsLeft}/{bossAttemptsLimit}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-rose-500/20 border border-rose-500/40 text-rose-300 text-[10px] font-bold">
                    2–4 NGƯỜI HỢP LỰC
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-4">
                <div className="w-24 h-28 rounded-xl bg-[#0B0D14] border border-purple-500/40 flex items-center justify-center shrink-0">
                  <CanvasCharacterPreview charId={RAID_BOSS_DEF.id} width={88} height={96} />
                </div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="font-display text-2xl font-extrabold uppercase text-white">
                    {RAID_BOSS_DEF.name}
                  </div>
                  <div className="text-xs text-purple-300 font-semibold">
                    Scale theo {Math.max(2, teamRed.length)} người: HP x
                    {RAID_BALANCE.COOP_HP_SCALE_BY_PLAYERS[Math.max(2, Math.min(4, teamRed.length))]} · DMG x
                    {RAID_BALANCE.COOP_DMG_SCALE_BY_PLAYERS[Math.max(2, Math.min(4, teamRed.length))]}
                  </div>
                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    4 Giai đoạn chuyển đổi kỹ năng, Trụ Hư Không, Dấu Ấn Phán Quyết chia sát thương, Cứu đồng đội & Cuồng Nộ sau {RAID_BALANCE.ENRAGE_SEC_COOP}s. Thưởng chia theo đóng góp (sàn 15% – trần 60%).
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-blue-500 inline-block" />
                  <h2 className="font-display text-xl font-bold uppercase text-blue-400">
                    Đội Xanh ({teamBlue.length}/{teamCap})
                  </h2>
                </div>
                {me && me.team !== 1 && teamBlue.length < teamCap && (room.status === 'waiting' || room.status === 'ended') && (
                  <button
                    type="button"
                    onClick={() => handleSwitchTeam(1)}
                    className="px-3 py-1 rounded-lg bg-blue-600/25 hover:bg-blue-600/40 border border-blue-500/50 text-blue-200 text-xs font-bold"
                  >
                    Vào Đội Xanh
                  </button>
                )}
              </div>

              {teamCap === 1 && teamBlue.length === 1 ? (
                (() => {
                  const p = teamBlue[0];
                  const pChar = getCharacterById(p.characterId);
                  return (
                    <div className="flex items-center gap-3 sm:gap-4">
                      <div className="w-20 h-24 sm:w-28 sm:h-32 rounded-lg bg-[#0B0D14] border border-slate-800 flex items-center justify-center shrink-0">
                        <CanvasCharacterPreview charId={pChar.id} skinId={p.skinId || null} width={88} height={102} />
                      </div>
                      <div className="flex-1 min-w-0 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            {p.id === room.host.id && <Crown className="w-4 h-4 text-amber-400 shrink-0" />}
                            <button
                              type="button"
                              onClick={() => p.userId && onOpenProfile?.({ userId: p.userId, username: p.name })}
                              className={`font-bold text-white truncate text-left ${p.userId ? 'hover:text-amber-300 underline decoration-dotted' : ''}`}
                            >
                              {p.name}
                            </button>
                            {p.id === conn.memberId && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-600/30 text-blue-300 font-bold">
                                BẠN
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {(() => {
                              const pingVal =
                                p.id === conn.memberId
                                  ? conn.pingMs ?? conn.peerPings[p.id] ?? p.pingMs
                                  : conn.peerPings[p.id] ?? p.pingMs;
                              return p.connected ? (
                                <span
                                  className={`text-[10px] font-mono-num font-bold px-1.5 py-0.5 rounded border ${pingToneClass(pingVal)}`}
                                  title="Độ trễ mạng (Ping)"
                                >
                                  {pingVal !== null && pingVal !== undefined ? `${pingVal}ms` : '--ms'}
                                </span>
                              ) : null;
                            })()}
                            <span
                              className={`text-[11px] font-bold px-2 py-0.5 rounded ${
                                !p.connected
                                  ? 'bg-red-500/20 text-red-300'
                                  : p.id === room.host.id || p.ready
                                    ? 'bg-emerald-500/25 text-emerald-300'
                                    : 'bg-amber-500/20 text-amber-300'
                              }`}
                            >
                              {!p.connected
                                ? 'MẤT KẾT NỐI'
                                : p.id === room.host.id
                                  ? 'HOST'
                                  : p.ready
                                    ? 'SẴN SÀNG'
                                    : 'CHƯA SẴN SÀNG'}
                            </span>
                          </div>
                        </div>
                        <div className="font-display text-2xl font-bold uppercase text-blue-400">
                          {pChar.name} <span className="font-mono-num text-xs text-amber-300">Lv.{p.characterLevel || 1}</span>
                        </div>
                        <div className="text-xs text-slate-400">
                          {p.skinId ? `Skin: ${getSkinById(p.skinId)?.name}` : pChar.title} · Thắng {p.wins}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {p.accessories.map((accId) => {
                            const acc = ACCESSORIES.find((a) => a.id === accId);
                            return acc ? (
                              <span key={acc.id} className="text-[10px] px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-200">
                                {acc.name} Lv.{p.accessoryLevels[accId] || 1}
                              </span>
                            ) : null;
                          })}
                        </div>
                      </div>
                    </div>
                  );
                })()
              ) : teamCap === 1 && teamBlue.length === 0 ? (
                <div className="w-full py-6 text-center space-y-2">
                  <Users className="w-8 h-8 text-slate-600 mx-auto" />
                  <div className="font-display text-xl font-bold uppercase text-slate-400">
                    Đang chờ người chơi Đội Xanh...
                  </div>
                  <div className="text-xs text-slate-500">
                    Mã phòng <strong className="text-amber-300 font-mono-num">{room.code}</strong> · Sức chứa tối đa{' '}
                    <strong className="text-white">{room.maxPlayers} người</strong>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {Array.from({ length: teamCap }).map((_, slotIdx) => {
                    const p = teamBlue[slotIdx];
                    if (!p) {
                      return (
                        <div
                          key={`blue-empty-${slotIdx}`}
                          className="p-3 rounded-lg border border-dashed border-slate-800 bg-[#0B0D14]/60 text-center text-xs text-slate-500 flex items-center justify-center min-h-[78px]"
                        >
                          Chỗ trống Đội Xanh #{slotIdx + 1}
                        </div>
                      );
                    }
                    const pChar = getCharacterById(p.characterId);
                    return (
                      <div
                        key={p.id}
                        className="p-2.5 rounded-lg bg-[#0B0D14] border border-blue-500/35 flex items-center gap-2.5"
                      >
                        <div className="w-14 h-16 rounded bg-[#141824] border border-slate-800 flex items-center justify-center shrink-0">
                          <CanvasCharacterPreview charId={pChar.id} skinId={p.skinId || null} width={54} height={60} />
                        </div>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-1 text-xs font-bold text-white truncate">
                            {p.id === room.host.id && <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                            <button
                              type="button"
                              onClick={() => p.userId && onOpenProfile?.({ userId: p.userId, username: p.name })}
                              className={`truncate text-left ${p.userId ? 'hover:text-amber-300 underline decoration-dotted' : ''}`}
                            >
                              {p.name}
                            </button>
                            {p.id === conn.memberId && <span className="text-[10px] text-amber-300">(Bạn)</span>}
                          </div>
                          <div className="font-display text-base font-bold uppercase text-blue-400 leading-tight truncate">
                            {pChar.name} · Lv.{p.characterLevel || 1}
                          </div>
                          <div className="flex items-center justify-between text-[10px] gap-1">
                            <span className="text-slate-400 truncate">
                              {p.skinId ? getSkinById(p.skinId)?.name : `Thắng ${p.wins}`}
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              {p.connected && (() => {
                                const pingVal =
                                  p.id === conn.memberId
                                    ? conn.pingMs ?? conn.peerPings[p.id] ?? p.pingMs
                                    : conn.peerPings[p.id] ?? p.pingMs;
                                return (
                                  <span className={`font-mono-num font-bold px-1 py-0.5 rounded border ${pingToneClass(pingVal)}`}>
                                    {pingVal !== null && pingVal !== undefined ? `${pingVal}ms` : '--'}
                                  </span>
                                );
                              })()}
                              <span
                                className={`font-bold px-1.5 py-0.5 rounded shrink-0 ${
                                  !p.connected
                                    ? 'bg-red-500/20 text-red-300'
                                    : p.id === room.host.id || p.ready
                                      ? 'bg-emerald-500/20 text-emerald-300'
                                      : 'bg-amber-500/20 text-amber-300'
                                }`}
                              >
                                {!p.connected ? 'Offline' : p.id === room.host.id ? 'HOST' : p.ready ? 'Sẵn sàng' : 'Chờ'}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Multi-player Roster & Room Chat */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Room Members Roster */}
        <div className="lg:col-span-6 bg-[#141824] border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-sky-400" />
              <h2 className="font-display text-lg font-bold uppercase text-white">
                Thành viên phòng ({totalInRoom}/{room.maxPlayers})
              </h2>
            </div>

            <div className="flex items-center gap-2">
              {me && !isHost && me.team !== 'spectator' && (room.status === 'waiting' || room.status === 'ended') && (
                <button
                  type="button"
                  onClick={() => handleSwitchTeam('spectator')}
                  className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-semibold"
                >
                  Xuống Khán Giả
                </button>
              )}
              {isHost && teamCap === 1 && (
                <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={room.autoRotateWinner}
                    onChange={(e) => onlineClient.updateSettings({ autoRotateWinner: e.target.checked })}
                  />
                  Tự luân phiên P2
                </label>
              )}
            </div>
          </div>

          <div className="space-y-2 max-h-[210px] overflow-y-auto pr-1">
            {[room.host, ...room.members].map((m) => {
              const isSelf = m.id === conn.memberId;
              const ch = getCharacterById(m.characterId);
              const canPromote =
                isHost &&
                teamCap === 1 &&
                m.id !== room.host.id &&
                m.team === 'spectator' &&
                m.connected &&
                (room.status === 'waiting' || room.status === 'ended');

              return (
                <div
                  key={m.id}
                  className="px-3 py-2 rounded-lg bg-[#0B0D14] border border-slate-800 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex items-center gap-2.5">
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase shrink-0 ${
                        m.team === 0
                          ? 'bg-red-500/20 text-red-300 border border-red-500/30'
                          : m.team === 1
                            ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                            : 'bg-violet-500/20 text-violet-300 border border-violet-500/30'
                      }`}
                    >
                      {m.team === 0 ? 'ĐỘI ĐỎ' : m.team === 1 ? 'ĐỘI XANH' : 'KHÁN GIẢ'}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate flex items-center gap-1.5">
                        {m.id === room.host.id && <Crown className="w-3 h-3 text-amber-400 shrink-0" />}
                        <button
                          type="button"
                          onClick={() => m.userId && onOpenProfile?.({ userId: m.userId, username: m.name })}
                          className={`truncate text-left ${m.userId ? 'hover:text-amber-300 underline decoration-dotted' : ''}`}
                        >
                          {m.name}
                        </button>
                        {isSelf && <span className="text-[10px] text-amber-300">(Bạn)</span>}
                        {!m.connected && <span className="text-[10px] text-red-400">(Mất kết nối)</span>}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {ch.name} · Thắng {m.wins}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {m.connected && (() => {
                      const pingVal = isSelf
                        ? conn.pingMs ?? conn.peerPings[m.id] ?? m.pingMs
                        : conn.peerPings[m.id] ?? m.pingMs;
                      const jitterVal = isSelf
                        ? conn.jitterMs ?? conn.peerJitters[m.id] ?? m.jitterMs
                        : conn.peerJitters[m.id] ?? m.jitterMs;
                      return (
                        <span
                          className={`text-[10px] font-mono-num font-bold px-1.5 py-0.5 rounded border ${pingToneClass(pingVal)}`}
                          title={
                            jitterVal !== null && jitterVal !== undefined
                              ? `Ping ${pingVal ?? '--'}ms · Dao động ±${jitterVal}ms`
                              : 'Độ trễ mạng (Ping)'
                          }
                        >
                          {pingVal !== null && pingVal !== undefined
                            ? `${pingVal}ms${jitterVal && jitterVal >= 15 ? ` ±${jitterVal}` : ''}`
                            : '--ms'}
                        </span>
                      );
                    })()}
                    {m.team !== 'spectator' && m.id !== room.host.id && (
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                          m.ready ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'
                        }`}
                      >
                        {m.ready ? 'Sẵn sàng' : 'Chờ'}
                      </span>
                    )}
                    {canPromote && (
                      <button
                        type="button"
                        onClick={() => {
                          soundEngine.playSfx('click');
                          onlineClient.setChallenger(m.id);
                        }}
                        className="px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold flex items-center gap-1"
                      >
                        <UserCheck className="w-3 h-3" />
                        Chọn đấu P2
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Live Discord-Style Room Chat */}
        <div className="lg:col-span-6 bg-[#141824] border border-slate-800 rounded-xl p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-emerald-400" />
              <h2 className="font-display text-lg font-bold uppercase text-white"># kênh-phòng-đấu</h2>
            </div>
            <span className="text-[11px] text-slate-400">
              Chat Discord · Nhóm tin nhắn theo người gửi
            </span>
          </div>

          <div className="flex-1 min-h-[160px] max-h-[200px] overflow-y-auto bg-[#0E111A] border border-slate-800 rounded-lg py-2 px-1 space-y-0.5 text-xs">
            {conn.chatMessages.length === 0 ? (
              <div className="text-slate-500 italic text-center py-10">
                Chưa có tin nhắn nào. Hãy gửi lời chào!
              </div>
            ) : (
              conn.chatMessages.map((msg, idx) => {
                const prev = idx > 0 ? conn.chatMessages[idx - 1] : null;
                const grouped =
                  prev &&
                  prev.senderId === msg.senderId &&
                  msg.timestamp - prev.timestamp < 3 * 60 * 1000;
                const timeStr = new Date(msg.timestamp).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                });
                const avatarBg =
                  msg.senderRole === 'host'
                    ? 'bg-amber-500 text-slate-950'
                    : msg.senderTeam === 0
                      ? 'bg-red-500 text-white'
                      : msg.senderTeam === 1
                        ? 'bg-sky-500 text-slate-950'
                        : 'bg-violet-500 text-white';
                const nameColor =
                  msg.senderRole === 'host'
                    ? 'text-amber-300'
                    : msg.senderTeam === 0
                      ? 'text-red-400'
                      : msg.senderTeam === 1
                        ? 'text-sky-400'
                        : 'text-violet-300';

                if (grouped) {
                  return (
                    <div
                      key={msg.id}
                      className="group flex items-baseline gap-3 px-2.5 py-0.5 hover:bg-white/[0.035] rounded"
                    >
                      <span className="w-8 shrink-0 text-[9px] text-slate-600 opacity-0 group-hover:opacity-100 text-right font-mono">
                        {timeStr}
                      </span>
                      <span className="text-slate-200 leading-relaxed break-words flex-1">
                        {msg.text}
                      </span>
                    </div>
                  );
                }

                return (
                  <div
                    key={msg.id}
                    className={`flex items-start gap-2.5 px-2.5 py-1 hover:bg-white/[0.035] rounded ${
                      idx > 0 ? 'mt-2' : ''
                    }`}
                  >
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center font-extrabold text-xs shrink-0 mt-0.5 ${avatarBg}`}
                    >
                      {msg.senderName.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`font-bold ${nameColor}`}>{msg.senderName}</span>
                        <span className="text-[9px] px-1 py-0.2 rounded bg-slate-800 text-slate-400 font-bold uppercase">
                          {msg.senderRole === 'host'
                            ? 'HOST'
                            : msg.senderTeam === 0
                              ? 'ĐỎ'
                              : msg.senderTeam === 1
                                ? 'XANH'
                                : 'XEM'}
                        </span>
                        <span className="text-[10px] text-slate-500 font-mono">{timeStr}</span>
                      </div>
                      <div className="text-slate-200 leading-relaxed break-words mt-0.5">
                        {msg.text}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
            <div ref={chatEndRef} />
          </div>

          <form onSubmit={handleSendChat} className="flex items-center gap-2">
            <input
              type="text"
              maxLength={200}
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Nhắn tới #kênh-phòng-đấu..."
              className="flex-1 min-h-[42px] px-3 py-2 bg-[#0B0D14] border border-slate-700 focus:border-emerald-500 rounded-lg text-base sm:text-xs text-white outline-none"
            />
            <button
              type="submit"
              disabled={!chatInput.trim()}
              className="px-4 min-h-[42px] bg-emerald-600 hover:bg-emerald-500 active:scale-95 disabled:opacity-40 text-white rounded-lg text-xs font-bold flex items-center gap-1 shrink-0 transition"
            >
              <Send className="w-3.5 h-3.5" />
              Gửi
            </button>
          </form>
        </div>
      </div>

      {/* Character & Rule Configuration */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Your Fighter & Accessories Picker */}
        <div className="lg:col-span-7 bg-[#141824] border border-slate-800 rounded-xl p-4 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold uppercase text-white">
              Chọn chiến binh của bạn
            </h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const pool = unlockedCharacters.length > 0 ? unlockedCharacters : ['doraemon'];
                  const pick = pool[Math.floor(Math.random() * pool.length)];
                  handleSelectChar(pick);
                }}
                className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/50 text-amber-300 text-xs font-semibold"
              >
                <Shuffle className="w-3.5 h-3.5" />
                Ngẫu nhiên
              </button>
              <span className="text-xs text-slate-400">{me?.name || playerName}</span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 max-h-[290px] overflow-y-auto pr-1">
            {CHARACTERS.map((ch) => {
              const unlocked = unlockedCharacters.includes(ch.id);
              const selected = selectedCharId === ch.id;
              const isFav = favoriteCharacters.includes(ch.id);
              return (
                <div key={ch.id} className="relative">
                  <button
                    type="button"
                    disabled={!unlocked}
                    onClick={() => handleSelectChar(ch.id)}
                    className={`w-full p-2.5 pr-7 rounded-lg border text-left transition-all ${
                      selected
                        ? 'bg-[#1D2438] border-amber-400'
                        : unlocked
                          ? 'bg-[#0F131F] border-slate-800 hover:border-slate-600'
                          : 'bg-[#0C0F18] border-slate-900 opacity-45 cursor-not-allowed'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold text-white truncate">{ch.name}</span>
                      {unlocked ? (
                        <span className="font-mono-num text-[10px] font-bold text-amber-300 shrink-0">
                          Lv.{Math.max(1, characterLevels[ch.id] || 1)}
                        </span>
                      ) : (
                        <Lock className="w-3 h-3 text-slate-500 shrink-0" />
                      )}
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">{ch.archetype}</div>
                  </button>
                  {unlocked && onToggleFavorite && (
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playSfx('click');
                        onToggleFavorite(ch.id);
                      }}
                      title={isFav ? 'Bỏ yêu thích' : 'Đặt làm tướng yêu thích'}
                      aria-label={isFav ? 'Bỏ yêu thích' : 'Đặt làm tướng yêu thích'}
                      className={`absolute top-1.5 right-1.5 p-0.5 rounded transition-colors ${
                        isFav
                          ? 'text-amber-400 hover:text-amber-300'
                          : 'text-slate-600 hover:text-amber-300'
                      }`}
                    >
                      <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-amber-400' : ''}`} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {unlockedAccessories.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-slate-800">
              <div className="text-xs font-semibold text-slate-400">
                Trang bị phụ kiện ({selectedAccessories.length}/{maxAccSlots} slot)
              </div>
              <div className="flex flex-wrap gap-2">
                {ACCESSORIES.filter((a) => unlockedAccessories.includes(a.id)).map((acc) => {
                  const active = selectedAccessories.includes(acc.id);
                  return (
                    <button
                      key={acc.id}
                      onClick={() => handleToggleAcc(acc.id)}
                      className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold ${
                        active
                          ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                          : 'bg-[#0F131F] border-slate-800 text-slate-300'
                      }`}
                    >
                      {acc.name} Lv.{accessoryLevels[acc.id] || 1}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Room Rules (Host Editable / Others Read-Only) */}
        <div className="lg:col-span-5 bg-[#141824] border border-slate-800 rounded-xl p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold uppercase text-white">
              Thiết lập trận đấu
            </h2>
            <span className="text-[11px] text-slate-400">
              {isHost ? 'Chỉ Host chỉnh sửa' : 'Host đang chọn'}
            </span>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <div className="text-slate-400 mb-1.5 font-semibold">Thể thức đội</div>
              <div className="grid grid-cols-4 gap-1.5">
                {TEAM_SIZES.map((sz) => (
                  <button
                    key={sz}
                    disabled={!isHost}
                    onClick={() => updateRule({ teamSize: sz })}
                    className={`py-2 rounded-lg border font-mono-num font-bold ${
                      teamCap === sz
                        ? 'bg-sky-600/25 border-sky-400 text-white'
                        : 'bg-[#0F131F] border-slate-800 text-slate-400'
                    } disabled:cursor-default`}
                  >
                    {sz}v{sz}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-slate-400 mb-1.5 font-semibold">Thể loại</div>
              <div className="grid grid-cols-2 gap-1.5">
                {VARIANT_LABELS.map((v) => {
                  const lockedByBossLimit =
                    v.id === 'raid_boss' &&
                    bossAttemptsLeft <= 0 &&
                    room.rules.variant !== 'raid_boss';
                  return (
                    <button
                      key={v.id}
                      disabled={!isHost || lockedByBossLimit}
                      onClick={() =>
                        updateRule({
                          variant: v.id,
                          ...(v.id === 'tower'
                            ? {
                                teamSize: 4,
                                roundTime: TOWER_ROUND_TIME_SEC,
                                totalRounds: 1,
                                towerFloor: room.rules.towerFloor || 1,
                                towerDifficulty: room.rules.towerDifficulty || 'normal',
                              }
                            : v.id === 'raid_boss'
                              ? { teamSize: 4, roundTime: 0, totalRounds: 1 }
                              : {}),
                        })
                      }
                      className={`py-2 px-2.5 rounded-lg border font-semibold ${
                        room.rules.variant === v.id
                          ? 'bg-red-600/25 border-red-500 text-white'
                          : 'bg-[#0F131F] border-slate-800 text-slate-400'
                      } disabled:opacity-45 disabled:cursor-default`}
                    >
                      {v.name}
                    </button>
                  );
                })}
              </div>
            </div>

            {room.rules.variant === 'tower' && (
              <div className="space-y-2 rounded-lg border border-amber-500/35 bg-amber-950/20 p-2.5">
                <div className="flex items-center justify-between text-[11px] font-bold">
                  <span className="text-amber-300 uppercase">Tiến độ Leo Tháp</span>
                  <span className="font-mono-num text-white">
                    Tầng {room.rules.towerFloor || 1}/10
                    {(room.rules.towerFloor || 1) === 5 || (room.rules.towerFloor || 1) === 10
                      ? ' · BOSS'
                      : ''}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {(
                    [
                      { id: 'easy', label: 'Dễ' },
                      { id: 'normal', label: 'Thường' },
                      { id: 'hard', label: 'Khó' },
                      { id: 'expert', label: 'Chuyên gia' },
                    ] as const
                  ).map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      disabled={!isHost}
                      onClick={() => updateRule({ towerDifficulty: d.id })}
                      className={`py-1.5 px-1.5 rounded-lg border text-[11px] font-semibold ${
                        (room.rules.towerDifficulty || 'normal') === d.id
                          ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                          : 'bg-[#0F131F] border-slate-800 text-slate-400'
                      } disabled:opacity-45 disabled:cursor-default`}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {room.rules.variant === 'standard' && (
              <div>
                <div className="text-slate-400 mb-1.5 font-semibold">Xếp hạng</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['unranked', 'ranked'] as const).map((qm) => (
                    <button
                      key={qm}
                      disabled={!isHost}
                      onClick={() => updateRule({ queueMode: qm })}
                      className={`py-2 px-2.5 rounded-lg border font-semibold ${
                        (room.rules.queueMode || 'unranked') === qm
                          ? qm === 'ranked'
                            ? 'bg-amber-600/25 border-amber-400 text-amber-200'
                            : 'bg-sky-600/25 border-sky-400 text-sky-200'
                          : 'bg-[#0F131F] border-slate-800 text-slate-400'
                      } disabled:opacity-45 disabled:cursor-default`}
                    >
                      {qm === 'ranked' ? 'Ranked (±RP)' : 'Unranked'}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-slate-400 font-semibold">Bản đồ</span>
                {isHost && (
                  <button
                    type="button"
                    onClick={() => {
                      const pick = MAPS[Math.floor(Math.random() * MAPS.length)];
                      updateRule({ mapId: pick.id });
                    }}
                    className="flex items-center gap-1 px-2 py-0.5 rounded bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/50 text-sky-300 text-[11px] font-semibold"
                  >
                    <Shuffle className="w-3 h-3" />
                    Random Map
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {MAPS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    disabled={!isHost}
                    onClick={() => updateRule({ mapId: m.id })}
                    title={`${m.name} — ${m.subtitle}`}
                    className={`py-1.5 px-2 rounded-lg border font-semibold truncate text-left ${
                      room.rules.mapId === m.id
                        ? 'bg-sky-600/25 border-sky-400 text-white'
                        : 'bg-[#0F131F] border-slate-800 text-slate-400 hover:border-slate-600'
                    } disabled:cursor-default`}
                  >
                    {m.name}
                  </button>
                ))}
              </div>
              {(() => {
                const activeMap = MAPS.find((m) => m.id === room.rules.mapId) || MAPS[0];
                return (
                  <div className="mt-1.5 text-[11px] text-slate-400 leading-snug">
                    <span className="text-sky-300 font-semibold">{activeMap.name}:</span> {activeMap.subtitle}
                  </div>
                );
              })()}
            </div>

            {!isCoopRoom && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-slate-400 font-semibold">Số Round</span>
                    <span className="text-[10px] font-mono-num text-amber-300">
                      Chạm {Math.floor(room.rules.totalRounds / 2) + 1}/{room.rules.totalRounds}
                    </span>
                  </div>
                  <div className="flex gap-1 mb-1.5">
                    {[1, 3, 5, 7].map((r) => (
                      <button
                        key={r}
                        disabled={!isHost}
                        onClick={() => updateRule({ totalRounds: r })}
                        className={`flex-1 py-1.5 rounded border font-mono-num font-bold ${
                          room.rules.totalRounds === r
                            ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                            : 'bg-[#0F131F] border-slate-800 text-slate-400'
                        }`}
                      >
                        BO{r}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="text-[10px] text-slate-400 mr-1">Custom:</span>
                    <button
                      type="button"
                      disabled={!isHost || room.rules.totalRounds <= 1}
                      onClick={() => updateRule({ totalRounds: Math.max(1, room.rules.totalRounds - 1) })}
                      className="w-7 h-7 rounded bg-[#0F131F] border border-slate-700 text-xs font-bold text-slate-200 disabled:opacity-40"
                    >
                      -
                    </button>
                    <input
                      type="number"
                      min={1}
                      max={15}
                      disabled={!isHost}
                      value={room.rules.totalRounds}
                      onChange={(e) => {
                        const n = Math.floor(Number(e.target.value));
                        if (Number.isFinite(n)) {
                          updateRule({ totalRounds: Math.max(1, Math.min(15, n)) });
                        }
                      }}
                      className="w-12 h-8 text-center bg-[#0B0D14] border border-slate-700 rounded text-base sm:text-xs font-mono-num font-bold text-white outline-none disabled:opacity-60"
                    />
                    <button
                      type="button"
                      disabled={!isHost || room.rules.totalRounds >= 15}
                      onClick={() => updateRule({ totalRounds: Math.min(15, room.rules.totalRounds + 1) })}
                      className="w-8 h-8 rounded bg-[#0F131F] border border-slate-700 text-xs font-bold text-slate-200 disabled:opacity-40"
                    >
                      +
                    </button>
                  </div>
                </div>

                <div>
                  <div className="text-slate-400 mb-1 font-semibold">Thời gian</div>
                  <div className="flex gap-1">
                    {[60, 90, 120, 0].map((t) => (
                      <button
                        key={t}
                        disabled={!isHost}
                        onClick={() => updateRule({ roundTime: t })}
                        className={`flex-1 min-h-[36px] rounded border font-mono-num font-bold ${
                          room.rules.roundTime === t
                            ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                            : 'bg-[#0F131F] border-slate-800 text-slate-400'
                        }`}
                      >
                        {t === 0 ? '∞' : `${t}s`}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-slate-400 font-semibold">Thời tiết</span>
              <select
                disabled={!isHost}
                value={room.rules.weather}
                onChange={(e) => updateRule({ weather: e.target.value as WeatherType | 'random' })}
                className="min-h-[40px] bg-[#0F131F] border border-slate-700 rounded-lg px-2.5 py-1.5 text-base sm:text-xs text-white outline-none"
              >
                <option value="random">Ngẫu nhiên</option>
                {Object.entries(WEATHER_CATALOG).map(([k, meta]) => (
                  <option key={k} value={k}>
                    {meta.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
              <label className="flex items-center gap-2 min-h-[38px] text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!isHost}
                  checked={room.rules.rageEnabled}
                  onChange={(e) => updateRule({ rageEnabled: e.target.checked })}
                  className="w-5 h-5 accent-amber-500"
                />
                Nộ (Rage)
              </label>
              <label className="flex items-center gap-2 min-h-[38px] text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!isHost}
                  checked={room.rules.weatherEffectsEnabled}
                  onChange={(e) => updateRule({ weatherEffectsEnabled: e.target.checked })}
                  className="w-5 h-5 accent-sky-500"
                />
                Hiệu ứng Thời tiết
              </label>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Action Bar */}
      <footer className="bg-[#141824] border border-slate-800 rounded-xl p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3 sm:gap-4">
        <div className="text-xs text-slate-400">
          {isSpectator
            ? 'Bạn đang là Khán giả — khi Host bắt đầu trận đấu, màn hình sẽ tự động chuyển vào sàn đấu trực tiếp!'
            : isTowerRoom
              ? 'Leo Tháp Online: Cần 2–4 người Đội Đỏ cùng hạ 10–20 tướng Bot (1/2 HP & chỉ số) trên bản đồ RANDOM.'
              : isRaidBossRoom
                ? 'Co-op Raid Boss: Cần 2–4 người Đội Đỏ cùng hạ Hắc Đế Hư Không! Đứng gần đồng đội gục ngã để cứu.'
                : 'Điều khiển Online: Bạn dùng bộ phím P1 (WASD + Z X C V + Q E R) hoặc nút bấm Mobile ngay trên máy mình.'}
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto sm:ml-auto">
          {isGuest && me && (
            <button
              disabled={raidBossOutOfAttempts || towerOutOfAttempts || hasDuplicateNamesInRoom}
              onClick={() => {
                soundEngine.playSfx('click');
                onlineClient.setReady(!me.ready);
              }}
              className={`w-full sm:w-auto px-6 min-h-[48px] rounded-lg font-display text-xl font-bold uppercase flex items-center justify-center gap-2 transition-all active:scale-95 disabled:opacity-45 disabled:cursor-not-allowed ${
                me.ready
                  ? 'bg-amber-600 hover:bg-amber-500 text-slate-950'
                  : 'bg-emerald-600 hover:bg-emerald-500 text-white'
              }`}
            >
              <CheckCircle2 className="w-5 h-5" />
              {raidBossOutOfAttempts
                ? 'Hết Lượt Boss'
                : towerOutOfAttempts
                  ? 'Hết Lượt Tháp'
                  : me.ready
                    ? 'Hủy Sẵn Sàng'
                    : 'Sẵn Sàng'}
            </button>
          )}

          {isSpectator && (
            <div className="w-full sm:w-auto px-4 min-h-[44px] rounded-lg bg-violet-600/20 border border-violet-500/40 text-violet-200 text-xs font-bold uppercase flex items-center justify-center gap-2">
              <Eye className="w-4 h-4" />
              Chế độ Khán giả · Đang chờ trận đấu
            </div>
          )}

          {isHost && (
            <button
              disabled={!canStart}
              onClick={async () => {
                soundEngine.playSfx('rage');
                const res = await onlineClient.startMatch();
                if (!res.ok && res.error) {
                  setNotice({ type: 'error', text: res.error });
                }
              }}
              className="w-full sm:w-auto px-8 min-h-[48px] bg-red-600 hover:bg-red-500 disabled:opacity-45 disabled:cursor-not-allowed text-white font-display text-2xl font-bold uppercase rounded-lg flex items-center justify-center gap-2 shadow-lg shadow-red-600/20 active:scale-95 transition"
            >
              <Swords className="w-5 h-5" />
              {isTowerRoom
                ? `Bắt Đầu Leo Tháp (${teamRed.length}P)`
                : isRaidBossRoom
                  ? `Bắt Đầu Raid (${teamRed.length}P vs Boss)`
                  : `Bắt Đầu (${teamRed.length}v${teamBlue.length})`}
            </button>
          )}
        </div>
      </footer>

      {/* Synchronized 3-Second Countdown Overlay */}
      {room.status === 'countdown' && (
        <div className="fixed inset-0 z-50 bg-black/80 flex flex-col items-center justify-center gap-4 p-6">
          <div className="text-sm uppercase tracking-[0.3em] text-amber-300 font-bold">
            {isTowerRoom
              ? `Leo Tháp 10 Tầng (${teamRed.length}P) sắp bắt đầu`
              : isRaidBossRoom
                ? `Co-op Raid Boss (${teamRed.length}P) sắp bắt đầu`
                : `Trận đấu ${teamRed.length}v${teamBlue.length} sắp bắt đầu`}
          </div>
          <div className="font-display text-9xl font-extrabold italic text-white drop-shadow-[0_6px_30px_rgba(239,68,68,0.6)]">
            {Math.max(1, room.countdownSeconds)}
          </div>
          <div className="text-sm text-slate-300 text-center max-w-2xl">
            {teamRed.map((p) => `${p.name} (${getCharacterById(p.characterId).name})`).join(' · ')}{' '}
            <span className="text-amber-400 font-bold mx-1">VS</span>{' '}
            {isTowerRoom
              ? 'Đội quân 28 Tướng (1/2 HP & Stats)'
              : isRaidBossRoom
                ? RAID_BOSS_DEF.name
                : teamBlue.map((p) => `${p.name} (${getCharacterById(p.characterId).name})`).join(' · ')}
            {!isCoopRoom && teamCap === 1 && !teamBlue.length ? `${room.host.name} (${hostChar.name}) vs ${room.guest?.name || ''} (${guestChar?.name || ''})` : ''}
          </div>
        </div>
      )}
    </div>
  );
};
