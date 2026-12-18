import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Coins,
  Copy,
  Gift,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { soundEngine } from '../game/audio';
import { CHARACTERS } from '../game/characters';
import { ACCESSORIES } from '../game/shopData';
import {
  AdminSnapshot,
  FriendPresenceStatus,
  GiftCodeEntry,
  socialClient,
} from '../game/socialClient';

interface AdminModalProps {
  onClose: () => void;
}

type AdminTab = 'codes' | 'users';
type UnlockMode = 'none' | 'all' | 'select';

const STATUS_BADGE: Record<FriendPresenceStatus, { label: string; cls: string; dot: string }> = {
  playing: {
    label: 'Đang đấu',
    cls: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    dot: 'bg-rose-400',
  },
  in_lobby: {
    label: 'Trong phòng chờ',
    cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    dot: 'bg-amber-400',
  },
  online: {
    label: 'Online',
    cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    dot: 'bg-emerald-400',
  },
  offline: {
    label: 'Offline',
    cls: 'bg-slate-800 text-slate-400 border-slate-700',
    dot: 'bg-slate-500',
  },
};

export const AdminModal: React.FC<AdminModalProps> = ({ onClose }) => {
  const [admin, setAdmin] = useState<AdminSnapshot | null>(() => socialClient.getAdminState());
  const [tab, setTab] = useState<AdminTab>('codes');
  const [loading, setLoading] = useState(false);
  const [busyToggle, setBusyToggle] = useState(false);
  const [busyCreate, setBusyCreate] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Create gift code state
  const [codeInput, setCodeInput] = useState('');
  const [coinsInput, setCoinsInput] = useState('300');
  const [maxUsesInput, setMaxUsesInput] = useState('0');
  const [charMode, setCharMode] = useState<UnlockMode>('none');
  const [selectedChars, setSelectedChars] = useState<string[]>([]);
  const [accMode, setAccMode] = useState<UnlockMode>('none');
  const [selectedAccs, setSelectedAccs] = useState<string[]>([]);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Users filter state
  const [userSearch, setUserSearch] = useState('');

  useEffect(() => {
    const unsub = socialClient.subscribeAdmin(setAdmin);
    void refreshState();
    return unsub;
  }, []);

  const refreshState = async () => {
    setLoading(true);
    const res = await socialClient.fetchAdminState();
    setLoading(false);
    if (!res.ok && res.error) {
      setFeedback({ ok: false, text: res.error });
    }
  };

  const handleToggleX2 = async () => {
    if (busyToggle) return;
    soundEngine.playSfx('click');
    setBusyToggle(true);
    const nextEnabled = !(admin?.events?.x2CoinBoost ?? false);
    const res = await socialClient.toggleX2CoinBoost(nextEnabled);
    setBusyToggle(false);
    if (res.ok) {
      soundEngine.playSfx('buy');
      setFeedback({ ok: true, text: res.message || 'Đã cập nhật sự kiện!' });
    } else {
      setFeedback({ ok: false, text: res.error || 'Không thể cập nhật sự kiện.' });
    }
  };

  const generateRandomCode = () => {
    soundEngine.playSfx('click');
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let out = 'FRX_';
    for (let i = 0; i < 6; i++) {
      out += chars[Math.floor(Math.random() * chars.length)];
    }
    setCodeInput(out);
  };

  const toggleChar = (id: string) => {
    soundEngine.playSfx('click');
    setSelectedChars((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleAcc = (id: string) => {
    soundEngine.playSfx('click');
    setSelectedAccs((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleCreateCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busyCreate) return;
    soundEngine.playSfx('click');
    const code = codeInput.trim().toUpperCase();
    const coins = Math.max(0, Math.floor(Number(coinsInput) || 0));
    const maxUses = Math.max(0, Math.floor(Number(maxUsesInput) || 0));
    const unlockCharacters =
      charMode === 'all' ? ['all'] : charMode === 'select' ? selectedChars : [];
    const unlockAccessories =
      accMode === 'all' ? ['all'] : accMode === 'select' ? selectedAccs : [];

    setBusyCreate(true);
    const res = await socialClient.createAdminCode({
      code,
      coins,
      unlockCharacters,
      unlockAccessories,
      maxUses,
    });
    setBusyCreate(false);

    if (res.ok) {
      soundEngine.playSfx('buy');
      setCodeInput('');
      setFeedback({ ok: true, text: res.message || `Đã tạo code ${code}!` });
    } else {
      setFeedback({ ok: false, text: res.error || 'Tạo code thất bại.' });
    }
  };

  const handleDeleteCode = async (code: string) => {
    soundEngine.playSfx('click');
    const res = await socialClient.deleteAdminCode(code);
    if (res.ok) {
      setFeedback({ ok: true, text: res.message || `Đã xóa ${code}.` });
    } else {
      setFeedback({ ok: false, text: res.error || 'Không thể xóa mã.' });
    }
  };

  const handleCopyCode = async (code: string) => {
    soundEngine.playSfx('click');
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode((prev) => (prev === code ? null : prev)), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const x2Active = admin?.events?.x2CoinBoost ?? false;
  const giftCodes = admin?.giftCodes ?? [];
  const users = admin?.users ?? [];

  const onlineUserCount = useMemo(
    () => users.filter((u) => u.status !== 'offline').length,
    [users]
  );
  const playingUserCount = useMemo(
    () => users.filter((u) => u.status === 'playing').length,
    [users]
  );

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    const list = q ? users.filter((u) => u.username.toLowerCase().includes(q)) : users;
    const rank: Record<FriendPresenceStatus, number> = {
      playing: 0,
      in_lobby: 1,
      online: 2,
      offline: 3,
    };
    return [...list].sort((a, b) => rank[a.status] - rank[b.status] || b.createdAt - a.createdAt);
  }, [users, userSearch]);

  const describeGiftRewards = (gc: GiftCodeEntry) => {
    const parts: string[] = [];
    if (gc.coins > 0) parts.push(`+${gc.coins.toLocaleString()} Xu`);
    if (gc.unlockCharacters.includes('all')) {
      parts.push('Mở khóa TẤT CẢ Nhân vật');
    } else if (gc.unlockCharacters.length > 0) {
      const names = gc.unlockCharacters
        .map((id) => CHARACTERS.find((c) => c.id === id)?.name || id)
        .slice(0, 3);
      const extra =
        gc.unlockCharacters.length > 3 ? ` +${gc.unlockCharacters.length - 3}` : '';
      parts.push(`NV: ${names.join(', ')}${extra}`);
    }
    if (gc.unlockAccessories.includes('all')) {
      parts.push('Mở khóa TẤT CẢ Phụ kiện');
    } else if (gc.unlockAccessories.length > 0) {
      const names = gc.unlockAccessories
        .map((id) => ACCESSORIES.find((a) => a.id === id)?.name || id)
        .slice(0, 3);
      const extra =
        gc.unlockAccessories.length > 3 ? ` +${gc.unlockAccessories.length - 3}` : '';
      parts.push(`PK: ${names.join(', ')}${extra}`);
    }
    return parts;
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          soundEngine.playSfx('click');
          onClose();
        }
      }}
    >
      <div className="bg-[#101421] border border-amber-500/40 rounded-2xl w-full max-w-5xl max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden text-slate-100">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-4 border-b border-slate-800 bg-[#0B0E18]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-amber-500/15 border border-amber-400/40 flex items-center justify-center text-amber-300 shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-2xl sm:text-3xl font-bold uppercase tracking-wide text-white leading-none truncate">
                Trang Quản Trị Admin
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-400 mt-1">
                Tạo Giftcode · Theo dõi User · Bật/Tắt Sự kiện x2 Coin Boost
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                soundEngine.playSfx('click');
                void refreshState();
              }}
              className="min-w-[44px] min-h-[44px] px-3 rounded-lg bg-[#141824] hover:bg-[#1E2436] border border-slate-700 text-slate-200 flex items-center justify-center gap-1.5 text-xs font-semibold transition-colors"
              title="Làm mới dữ liệu"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Làm mới</span>
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.playSfx('click');
                onClose();
              }}
              className="w-11 h-11 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center transition-colors"
              aria-label="Đóng"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Event Banner + Tabs */}
        <div className="p-4 sm:px-6 border-b border-slate-800 bg-[#141824] space-y-3">
          <div
            className={`rounded-xl border p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3 transition-colors ${
              x2Active
                ? 'bg-emerald-950/35 border-emerald-500/50'
                : 'bg-[#0F131F] border-slate-800'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 border ${
                  x2Active
                    ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                    : 'bg-slate-800 border-slate-700 text-slate-400'
                }`}
              >
                <Zap className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-display text-lg sm:text-xl font-bold uppercase text-white">
                    Sự kiện x2 Coin Boost
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-mono-num font-bold ${
                      x2Active
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-slate-700 text-slate-300'
                    }`}
                  >
                    {x2Active ? 'ĐANG BẬT (x2 XU)' : 'ĐANG TẮT'}
                  </span>
                </div>
                <p className="text-xs text-slate-400">
                  Nhân đôi Xu thưởng từ Trận đấu, Nhiệm vụ và Vòng quay may mắn cho tất cả người chơi.
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={busyToggle}
              onClick={handleToggleX2}
              className={`px-4 min-h-[44px] rounded-lg font-bold text-xs sm:text-sm transition-colors shrink-0 disabled:opacity-50 ${
                x2Active
                  ? 'bg-rose-600 hover:bg-rose-500 text-white'
                  : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
              }`}
            >
              {busyToggle
                ? 'Đang xử lý...'
                : x2Active
                  ? 'Tắt x2 Coin Boost'
                  : 'Bật x2 Coin Boost'}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="grid grid-cols-2 sm:flex items-center gap-1 p-1 bg-[#0B0E18] border border-slate-800 rounded-lg w-full sm:w-auto">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playSfx('click');
                  setTab('codes');
                }}
                className={`px-4 min-h-[42px] rounded-md text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors ${
                  tab === 'codes'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Gift className="w-4 h-4" />
                Quản lý Giftcode ({giftCodes.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playSfx('click');
                  setTab('users');
                }}
                className={`px-4 min-h-[42px] rounded-md text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors ${
                  tab === 'users'
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Users className="w-4 h-4" />
                Danh sách User ({users.length})
              </button>
            </div>

            {feedback && (
              <div
                className={`text-xs font-semibold px-3 py-2 rounded-lg border ${
                  feedback.ok
                    ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300'
                    : 'bg-rose-950/40 border-rose-500/40 text-rose-300'
                }`}
              >
                {feedback.text}
              </div>
            )}
          </div>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-5">
          {tab === 'codes' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Create Gift Code Form */}
              <form
                onSubmit={handleCreateCode}
                className="lg:col-span-6 bg-[#141824] border border-slate-800 rounded-xl p-4 space-y-4"
              >
                <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                  <h3 className="font-display text-xl font-bold uppercase text-amber-400 flex items-center gap-2">
                    <Plus className="w-4 h-4" />
                    Tạo / Cập nhật Giftcode
                  </h3>
                  <button
                    type="button"
                    onClick={generateRandomCode}
                    className="px-2.5 min-h-[34px] rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-200 font-semibold transition-colors"
                  >
                    Tạo mã ngẫu nhiên
                  </button>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-300">
                    Mã Code (3–32 ký tự, tự động viết hoa)
                  </label>
                  <input
                    type="text"
                    value={codeInput}
                    onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                    placeholder="VD: QUATANG500"
                    className="w-full min-h-[44px] px-3 rounded-lg bg-[#0B0D14] border border-slate-700 focus:border-amber-400 focus:outline-none text-sm font-mono-num text-white placeholder:text-slate-500"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                      <Coins className="w-3.5 h-3.5 text-amber-400" />
                      Xu thưởng (Coins)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={1000000}
                      value={coinsInput}
                      onChange={(e) => setCoinsInput(e.target.value)}
                      className="w-full min-h-[42px] px-3 rounded-lg bg-[#0B0D14] border border-slate-700 focus:border-amber-400 focus:outline-none text-sm font-mono-num text-white"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {['0', '300', '1000', '5000'].map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setCoinsInput(val)}
                          className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] font-mono-num text-amber-300"
                        >
                          {Number(val).toLocaleString()}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-300">
                      Giới hạn lượt nhập (0 = Vô hạn)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100000}
                      value={maxUsesInput}
                      onChange={(e) => setMaxUsesInput(e.target.value)}
                      className="w-full min-h-[42px] px-3 rounded-lg bg-[#0B0D14] border border-slate-700 focus:border-amber-400 focus:outline-none text-sm font-mono-num text-white"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {['0', '10', '50', '100'].map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setMaxUsesInput(val)}
                          className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] font-mono-num text-slate-300"
                        >
                          {val === '0' ? 'Vô hạn' : val}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Unlock Characters */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-300">Mở khóa Nhân vật</span>
                    <div className="flex gap-1">
                      {(
                        [
                          ['none', 'Không'],
                          ['all', 'Tất cả'],
                          ['select', `Chọn (${selectedChars.length})`],
                        ] as [UnlockMode, string][]
                      ).map(([m, label]) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => {
                            soundEngine.playSfx('click');
                            setCharMode(m);
                          }}
                          className={`px-2.5 py-1 rounded text-[11px] font-semibold border transition-colors ${
                            charMode === m
                              ? 'bg-sky-500 text-slate-950 border-sky-400'
                              : 'bg-[#0B0D14] text-slate-300 border-slate-700 hover:border-slate-500'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  {charMode === 'select' && (
                    <div className="max-h-36 overflow-y-auto bg-[#0B0D14] border border-slate-800 rounded-lg p-2 flex flex-wrap gap-1.5">
                      {CHARACTERS.map((c) => {
                        const active = selectedChars.includes(c.id);
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => toggleChar(c.id)}
                            className={`px-2.5 py-1 rounded text-xs font-medium border transition-colors ${
                              active
                                ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                                : 'bg-[#141824] border-slate-800 text-slate-400 hover:text-white'
                            }`}
                          >
                            {c.name}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Unlock Accessories */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-300">Mở khóa Phụ kiện</span>
                    <div className="flex gap-1">
                      {(
                        [
                          ['none', 'Không'],
                          ['all', 'Tất cả'],
                          ['select', `Chọn (${selectedAccs.length})`],
                        ] as [UnlockMode, string][]
                      ).map(([m, label]) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => {
                            soundEngine.playSfx('click');
                            setAccMode(m);
                          }}
                          className={`px-2.5 py-1 rounded text-[11px] font-semibold border transition-colors ${
                            accMode === m
                              ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                              : 'bg-[#0B0D14] text-slate-300 border-slate-700 hover:border-slate-500'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  {accMode === 'select' && (
                    <div className="max-h-36 overflow-y-auto bg-[#0B0D14] border border-slate-800 rounded-lg p-2 flex flex-wrap gap-1.5">
                      {ACCESSORIES.map((a) => {
                        const active = selectedAccs.includes(a.id);
                        return (
                          <button
                            key={a.id}
                            type="button"
                            onClick={() => toggleAcc(a.id)}
                            className={`px-2.5 py-1 rounded text-xs font-medium border transition-colors ${
                              active
                                ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                                : 'bg-[#141824] border-slate-800 text-slate-400 hover:text-white'
                            }`}
                          >
                            {a.name}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={busyCreate}
                  className="w-full min-h-[46px] rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors"
                >
                  <Sparkles className="w-4 h-4" />
                  {busyCreate ? 'Đang lưu...' : 'Tạo / Lưu Giftcode'}
                </button>
              </form>

              {/* Created Gift Codes List */}
              <div className="lg:col-span-6 bg-[#141824] border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                  <h3 className="font-display text-xl font-bold uppercase text-white">
                    Danh sách Code đã tạo
                  </h3>
                  <span className="text-xs font-mono-num text-slate-400">
                    {giftCodes.length} mã
                  </span>
                </div>

                {giftCodes.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-400">
                    Chưa có Giftcode tùy chỉnh nào. Hãy tạo mã đầu tiên bên trái!
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-[440px] overflow-y-auto pr-1">
                    {giftCodes.map((gc) => {
                      const rewards = describeGiftRewards(gc);
                      const isExhausted = gc.maxUses > 0 && gc.usedCount >= gc.maxUses;
                      return (
                        <div
                          key={gc.code}
                          className="bg-[#0B0D14] border border-slate-800 rounded-lg p-3 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="font-mono-num text-sm font-extrabold text-amber-300 tracking-wider truncate">
                                {gc.code}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleCopyCode(gc.code)}
                                className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-200 flex items-center gap-1"
                              >
                                {copiedCode === gc.code ? (
                                  <>
                                    <Check className="w-3 h-3 text-emerald-400" />
                                    Đã chép
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3 h-3" />
                                    Chép
                                  </>
                                )}
                              </button>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <span
                                className={`text-[11px] font-mono-num px-2 py-0.5 rounded border ${
                                  isExhausted
                                    ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                                    : 'bg-slate-800 text-slate-300 border-slate-700'
                                }`}
                              >
                                {gc.usedCount}/{gc.maxUses === 0 ? '∞' : gc.maxUses} lượt
                              </span>
                              <button
                                type="button"
                                onClick={() => handleDeleteCode(gc.code)}
                                className="w-8 h-8 rounded bg-rose-950/50 hover:bg-rose-600 border border-rose-500/30 text-rose-300 hover:text-white flex items-center justify-center transition-colors"
                                title="Xóa mã"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className="flex flex-wrap gap-1.5">
                            {rewards.map((r, i) => (
                              <span
                                key={i}
                                className="px-2 py-0.5 rounded bg-[#141824] border border-slate-700 text-[11px] text-slate-200"
                              >
                                {r}
                              </span>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div className="bg-[#141824] border border-slate-800 rounded-xl p-3">
                  <div className="text-xs text-slate-400">Tổng tài khoản</div>
                  <div className="font-mono-num text-2xl font-bold text-white">{users.length}</div>
                </div>
                <div className="bg-[#141824] border border-slate-800 rounded-xl p-3">
                  <div className="text-xs text-slate-400">Đang online</div>
                  <div className="font-mono-num text-2xl font-bold text-emerald-400">
                    {onlineUserCount}
                  </div>
                </div>
                <div className="bg-[#141824] border border-slate-800 rounded-xl p-3">
                  <div className="text-xs text-slate-400">Đang trong trận</div>
                  <div className="font-mono-num text-2xl font-bold text-rose-400">
                    {playingUserCount}
                  </div>
                </div>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Tìm kiếm tài khoản theo username..."
                  className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-[#141824] border border-slate-800 focus:border-sky-400 focus:outline-none text-sm text-white placeholder:text-slate-500"
                />
              </div>

              {filteredUsers.length === 0 ? (
                <div className="bg-[#141824] border border-slate-800 rounded-xl p-8 text-center text-xs text-slate-400">
                  Không tìm thấy người dùng nào.
                </div>
              ) : (
                <div className="bg-[#141824] border border-slate-800 rounded-xl divide-y divide-slate-800 max-h-[380px] overflow-y-auto">
                  {filteredUsers.map((u) => {
                    const badge = STATUS_BADGE[u.status];
                    const dateStr = u.createdAt
                      ? new Date(u.createdAt).toLocaleDateString('vi-VN')
                      : '—';
                    return (
                      <div
                        key={u.id}
                        className="px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${badge.dot}`} />
                          <div className="min-w-0">
                            <div className="font-semibold text-sm text-white truncate">
                              {u.username}
                            </div>
                            <div className="text-[11px] text-slate-400 font-mono-num">
                              Tạo: {dateStr} · {u.friendsCount} bạn bè
                            </div>
                          </div>
                        </div>

                        <span
                          className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
