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
  BellRing,
  Megaphone,
  Save,
  Database,
  Download,
  Upload,
  HardDrive,
  ChevronDown,
  ChevronRight,
  BarChart3,
  UserCheck,
} from 'lucide-react';
import type { WhatsNewGiftCodeEntry, WhatsNewSectionPayload } from '../game/types';
import { soundEngine } from '../game/audio';
import { copyTextToClipboard } from '../game/clipboard';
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
  initialTab?: AdminTab;
}

type AdminTab = 'codes' | 'users' | 'broadcast' | 'backup';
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

const BUILT_IN_PUBLIC_CODES = new Set(['TAMBIETTITANVAMRBIT', 'UPDATE7VUIVE', 'UDP6']);

export const AdminModal: React.FC<AdminModalProps> = ({ onClose, initialTab = 'codes' }) => {
  const [admin, setAdmin] = useState<AdminSnapshot | null>(() => socialClient.getAdminState());
  const [tab, setTab] = useState<AdminTab>(initialTab);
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
  // Các khóa đang mở: `u:<id>` (cả tài khoản), `u:<id>:stats|coins|chars` (từng mục)
  const [openKeys, setOpenKeys] = useState<Set<string>>(() => new Set());
  const toggleKey = (key: string) =>
    setOpenKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  // Server Alert broadcast state
  const [alertText, setAlertText] = useState('');
  const [busyAlert, setBusyAlert] = useState(false);

  // WhatsNew live editor state
  const [wnVersion, setWnVersion] = useState('');
  const [wnSubtitle, setWnSubtitle] = useState('');
  const [wnSections, setWnSections] = useState<WhatsNewSectionPayload[]>([]);
  const [wnGiftTitle, setWnGiftTitle] = useState('Giftcode Quà Tặng (Tổng 600 Xu)');
  const [wnGiftSubtitle, setWnGiftSubtitle] = useState(
    'Nhập tại mục Credits để nhận ngay 300 Xu mỗi mã!'
  );
  const [wnGiftCodes, setWnGiftCodes] = useState<WhatsNewGiftCodeEntry[]>([
    { code: 'TAMBIETTITANVAMRBIT', reward: '300 Xu' },
    { code: 'UPDATE7VUIVE', reward: '300 Xu' },
  ]);
  const [quickCoinsByIdx, setQuickCoinsByIdx] = useState<Record<number, string>>({});
  const [activatingCodeIdx, setActivatingCodeIdx] = useState<number | null>(null);
  const [wnSyncedAt, setWnSyncedAt] = useState(0);
  const [busyWhatsNew, setBusyWhatsNew] = useState(false);
  const [busyToggleCustomWn, setBusyToggleCustomWn] = useState(false);

  // Database backup/restore state
  const [busyExportDb, setBusyExportDb] = useState(false);
  const [busyImportDb, setBusyImportDb] = useState(false);
  const [pendingRestoreFile, setPendingRestoreFile] = useState<{
    name: string;
    json: string;
    usersCount: number;
  } | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    const unsub = socialClient.subscribeAdmin((snap) => {
      setAdmin(snap);
      const src = snap?.adminWhatsNewDraft || snap?.whatsNew || socialClient.getState().whatsNew;
      if (src && src.updatedAt !== wnSyncedAt) {
        setWnVersion(src.version || '');
        setWnSubtitle(src.subtitle || '');
        setWnSections(
          Array.isArray(src.sections)
            ? src.sections.map((s) => ({ ...s, items: [...s.items] }))
            : []
        );
        setWnGiftTitle(src.giftTitle || 'Giftcode Quà Tặng');
        setWnGiftSubtitle(
          src.giftSubtitle || 'Nhập tại mục Credits để nhận ngay phần thưởng mỗi mã!'
        );
        setWnGiftCodes(
          Array.isArray(src.giftCodes)
            ? src.giftCodes.map((g) => ({ code: g.code, reward: g.reward }))
            : [
                { code: 'TAMBIETTITANVAMRBIT', reward: '300 Xu' },
                { code: 'UPDATE7VUIVE', reward: '300 Xu' },
              ]
        );
        setWnSyncedAt(src.updatedAt || Date.now());
      }
    });
    void refreshState();
    return unsub;
  }, [wnSyncedAt]);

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
    const copied = await copyTextToClipboard(code);
    if (copied) {
      setCopiedCode(code);
      setTimeout(() => setCopiedCode((prev) => (prev === code ? null : prev)), 1800);
    }
  };

  const handleSendAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = alertText.trim();
    if (!clean || busyAlert) return;
    soundEngine.playSfx('click');
    setBusyAlert(true);
    const res = await socialClient.sendAdminAlert(clean);
    setBusyAlert(false);
    if (res.ok) {
      setAlertText('');
      setFeedback({ ok: true, text: 'Đã phát Alert toàn server (hiển thị 4 giây)!' });
    } else {
      setFeedback({ ok: false, text: res.error || 'Không thể gửi Alert.' });
    }
  };

  const handleAddWnSection = () => {
    soundEngine.playSfx('click');
    if (wnSections.length >= 10) return;
    setWnSections((prev) => [
      ...prev,
      {
        badge: 'CẬP NHẬT MỚI',
        badgeColor: 'amber',
        title: 'Tiêu đề mục mới',
        items: ['Chi tiết cập nhật 1'],
      },
    ]);
  };

  const handleRemoveWnSection = (idx: number) => {
    soundEngine.playSfx('click');
    setWnSections((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleAddWnGiftCode = () => {
    soundEngine.playSfx('click');
    if (wnGiftCodes.length >= 12) return;
    setWnGiftCodes((prev) => [...prev, { code: '', reward: '300 Xu' }]);
  };

  const handleRemoveWnGiftCode = (idx: number) => {
    soundEngine.playSfx('click');
    setWnGiftCodes((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleInsertExistingCode = (gc: GiftCodeEntry) => {
    soundEngine.playSfx('click');
    const clean = gc.code.trim().toUpperCase();
    if (!clean) return;
    if (wnGiftCodes.some((item) => item.code.trim().toUpperCase() === clean)) {
      setFeedback({ ok: true, text: `Mã ${clean} đã có sẵn trong danh sách Có gì mới.` });
      return;
    }
    const summary = describeGiftRewards(gc).join(' · ') || 'Quà tặng';
    setWnGiftCodes((prev) => [...prev, { code: clean, reward: summary.slice(0, 60) }]);
  };

  const handleActivateWnCode = async (idx: number, rawCode: string) => {
    const clean = rawCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (clean.length < 3) {
      setFeedback({ ok: false, text: 'Mã Code phải có tối thiểu 3 ký tự (A-Z, 0-9, _ hoặc -).' });
      return;
    }
    const rawCoins = Number(quickCoinsByIdx[idx] ?? '300');
    const coins = Number.isFinite(rawCoins) ? Math.max(0, Math.min(1000000, Math.floor(rawCoins))) : 300;
    soundEngine.playSfx('click');
    setActivatingCodeIdx(idx);
    const res = await socialClient.createAdminCode({
      code: clean,
      coins,
      unlockCharacters: [],
      unlockAccessories: [],
      maxUses: 0,
    });
    setActivatingCodeIdx(null);
    if (res.ok) {
      soundEngine.playSfx('buy');
      setWnGiftCodes((prev) =>
        prev.map((item, i) =>
          i === idx
            ? {
                code: clean,
                reward: item.reward.trim() || `${coins.toLocaleString()} Xu`,
              }
            : item
        )
      );
      setFeedback({
        ok: true,
        text: `Đã kích hoạt mã ${clean} (+${coins.toLocaleString()} Xu) trên server!`,
      });
    } else {
      setFeedback({ ok: false, text: res.error || 'Không thể kích hoạt mã trên server.' });
    }
  };

  const customWhatsNewEnabled = Boolean(
    admin?.customWhatsNewEnabled ?? admin?.whatsNew?.customEnabled
  );

  const handleToggleCustomWhatsNew = async () => {
    if (busyToggleCustomWn) return;
    soundEngine.playSfx('click');
    setBusyToggleCustomWn(true);
    const nextEnabled = !customWhatsNewEnabled;
    const res = await socialClient.toggleCustomWhatsNew(nextEnabled);
    setBusyToggleCustomWn(false);
    if (res.ok) {
      soundEngine.playSfx('buy');
      setFeedback({
        ok: true,
        text: nextEnabled
          ? 'Đã BẬT Bảng Tin Custom — người chơi đang xem nội dung bạn chỉnh sửa.'
          : 'Đã TẮT Bảng Tin Custom — đang hiển thị Bảng Tin Mặc Định của game (kèm Event 10K Xu).',
      });
    } else {
      setFeedback({ ok: false, text: res.error || 'Không thể bật/tắt bảng tin Custom.' });
    }
  };

  const handleSaveWhatsNew = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busyWhatsNew) return;
    soundEngine.playSfx('click');
    const cleanedSections = wnSections
      .map((s) => ({
        badge: s.badge.trim() || 'CẬP NHẬT',
        badgeColor: s.badgeColor || 'amber',
        title: s.title.trim(),
        items: s.items.map((it) => it.trim()).filter(Boolean),
      }))
      .filter((s) => s.title.length > 0 && s.items.length > 0);

    const cleanedGiftCodes: WhatsNewGiftCodeEntry[] = [];
    const seenCodes = new Set<string>();
    for (const entry of wnGiftCodes) {
      const code = entry.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32);
      if (!code || seenCodes.has(code)) continue;
      seenCodes.add(code);
      cleanedGiftCodes.push({
        code,
        reward: entry.reward.trim().slice(0, 60) || 'Quà tặng',
      });
      if (cleanedGiftCodes.length >= 12) break;
    }

    setBusyWhatsNew(true);
    const res = await socialClient.updateAdminWhatsNew({
      version: wnVersion.trim() || 'UPDATE MỚI',
      subtitle: wnSubtitle.trim() || 'FRX ARENA',
      sections: cleanedSections,
      giftTitle: wnGiftTitle.trim() || 'Giftcode Quà Tặng',
      giftSubtitle: wnGiftSubtitle.trim() || 'Nhập tại mục Credits để nhận phần thưởng mỗi mã!',
      giftCodes: cleanedGiftCodes,
    });
    setBusyWhatsNew(false);
    if (res.ok) {
      soundEngine.playSfx('buy');
      setFeedback({
        ok: true,
        text: customWhatsNewEnabled
          ? 'Đã lưu & cập nhật Bảng Tin Custom + Giftcode cho toàn server!'
          : 'Đã lưu bản nháp Bảng Tin Custom! Hãy BẬT chế độ Custom để hiển thị cho người chơi.',
      });
    } else {
      setFeedback({ ok: false, text: res.error || 'Không thể lưu nội dung Có gì mới.' });
    }
  };

  const handleExportDb = async () => {
    if (busyExportDb) return;
    soundEngine.playSfx('click');
    setBusyExportDb(true);
    const res = await socialClient.exportAdminDatabase();
    setBusyExportDb(false);
    if (!res.ok || !res.json) {
      setFeedback({ ok: false, text: res.error || 'Không thể tải bản sao lưu.' });
      return;
    }
    try {
      const blob = new Blob([res.json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.filename || `frx-arena-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      soundEngine.playSfx('buy');
      setFeedback({ ok: true, text: `Đã tải xuống ${a.download}!` });
    } catch {
      setFeedback({ ok: false, text: 'Trình duyệt không thể tải file xuống.' });
    }
  };

  const handleSelectRestoreFile = (file: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      try {
        const parsed = JSON.parse(text) as { users?: unknown };
        if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.users)) {
          setFeedback({ ok: false, text: 'File JSON không hợp lệ (thiếu danh sách users).' });
          setPendingRestoreFile(null);
          return;
        }
        setPendingRestoreFile({
          name: file.name,
          json: text,
          usersCount: parsed.users.length,
        });
        setFeedback({
          ok: true,
          text: `Đã đọc file ${file.name} (${parsed.users.length} tài khoản). Bấm Xác nhận khôi phục để áp dụng.`,
        });
      } catch {
        setFeedback({ ok: false, text: 'Không thể đọc file JSON backup.' });
        setPendingRestoreFile(null);
      }
    };
    reader.readAsText(file, 'utf8');
  };

  const handleConfirmRestoreDb = async () => {
    if (!pendingRestoreFile || busyImportDb) return;
    soundEngine.playSfx('click');
    setBusyImportDb(true);
    const res = await socialClient.importAdminDatabase(pendingRestoreFile.json);
    setBusyImportDb(false);
    if (res.ok) {
      soundEngine.playSfx('buy');
      setPendingRestoreFile(null);
      setFeedback({ ok: true, text: res.message || 'Đã khôi phục dữ liệu thành công!' });
    } else {
      setFeedback({ ok: false, text: res.error || 'Khôi phục dữ liệu thất bại.' });
    }
  };

  const x2Active = admin?.events?.x2CoinBoost ?? false;
  const giftCodes = admin?.giftCodes ?? [];
  const users = admin?.users ?? [];
  const storageInfo = admin?.storageInfo;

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

  const expandAllUsers = () => {
    const next = new Set<string>();
    for (const u of filteredUsers) {
      next.add(`u:${u.id}`);
      next.add(`u:${u.id}:stats`);
      next.add(`u:${u.id}:coins`);
      next.add(`u:${u.id}:chars`);
    }
    setOpenKeys(next);
  };
  const collapseAllUsers = () => setOpenKeys(new Set());

  const fmtNum = (n: number) => Math.round(n || 0).toLocaleString('vi-VN');

  const renderUserSection = (
    key: string,
    title: string,
    icon: React.ReactNode,
    summary: string,
    body: React.ReactNode
  ) => {
    const open = openKeys.has(key);
    return (
      <div className="rounded-lg border border-slate-800 bg-[#0B0D14]">
        <button
          type="button"
          onClick={() => toggleKey(key)}
          aria-expanded={open}
          className="w-full min-h-[40px] px-3 py-2 flex items-center justify-between gap-2 text-left"
        >
          <span className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-200">
            {icon}
            {title}
          </span>
          <span className="flex items-center gap-2 text-[11px] text-slate-400 font-mono-num">
            {!open && <span className="truncate max-w-[180px]">{summary}</span>}
            {open ? (
              <ChevronDown className="w-4 h-4 text-slate-300" />
            ) : (
              <ChevronRight className="w-4 h-4 text-slate-300" />
            )}
          </span>
        </button>
        {open && <div className="px-3 pb-3 pt-1">{body}</div>}
      </div>
    );
  };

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
                className={`px-3 sm:px-4 min-h-[42px] rounded-md text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                  tab === 'codes'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Gift className="w-4 h-4 shrink-0" />
                <span className="truncate">Giftcode ({giftCodes.length})</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playSfx('click');
                  setTab('users');
                }}
                className={`px-3 sm:px-4 min-h-[42px] rounded-md text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                  tab === 'users'
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Users className="w-4 h-4 shrink-0" />
                <span className="truncate">User ({users.length})</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playSfx('click');
                  setTab('broadcast');
                }}
                className={`px-3 sm:px-4 min-h-[42px] rounded-md text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                  tab === 'broadcast'
                    ? 'bg-rose-500 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Megaphone className="w-4 h-4 shrink-0" />
                <span className="truncate">Alert &amp; Tin Mới</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playSfx('click');
                  setTab('backup');
                }}
                className={`px-3 sm:px-4 min-h-[42px] rounded-md text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                  tab === 'backup'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Database className="w-4 h-4 shrink-0" />
                <span className="truncate">Sao lưu DB</span>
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
          ) : tab === 'users' ? (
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

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={expandAllUsers}
                  className="px-3 min-h-[36px] rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 flex items-center gap-1"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                  Mở rộng tất cả
                </button>
                <button
                  type="button"
                  onClick={collapseAllUsers}
                  className="px-3 min-h-[36px] rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 flex items-center gap-1"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                  Thu gọn tất cả
                </button>
              </div>

              {filteredUsers.length === 0 ? (
                <div className="bg-[#141824] border border-slate-800 rounded-xl p-8 text-center text-xs text-slate-400">
                  Không tìm thấy người dùng nào.
                </div>
              ) : (
                <div className="bg-[#141824] border border-slate-800 rounded-xl divide-y divide-slate-800 max-h-[560px] overflow-y-auto">
                  {filteredUsers.map((u) => {
                    const badge = STATUS_BADGE[u.status];
                    const dateStr = u.createdAt
                      ? new Date(u.createdAt).toLocaleDateString('vi-VN')
                      : '—';
                    const userOpen = openKeys.has(`u:${u.id}`);
                    const total = u.wins + u.losses;
                    const winRate = total > 0 ? Math.round((u.wins / total) * 100) : 0;
                    const unlockedIds = u.unlockedCharacters || [];
                    const unlockedDefs = unlockedIds
                      .map((cid) => CHARACTERS.find((c) => c.id === cid))
                      .filter((c): c is (typeof CHARACTERS)[number] => Boolean(c));
                    const statRows: [string, string][] = [
                      ['Rank Points (RP)', fmtNum(u.rankPoints)],
                      ['Trận đã chơi', fmtNum(u.matchesPlayed)],
                      ['Thắng / Thua', `${fmtNum(u.wins)} / ${fmtNum(u.losses)} (${winRate}%)`],
                      ['Combo cao nhất', fmtNum(u.highestCombo)],
                      ['Tổng hạ gục', fmtNum(u.totalKills)],
                      ['Tổng sát thương', fmtNum(u.totalDamageDealt)],
                      ['Chí mạng', fmtNum(u.totalCrits)],
                      ['Thắng Expert', fmtNum(u.expertWins)],
                      ['Thắng Boss Expert', fmtNum(u.bossExpertWins)],
                      ['Thành tích', fmtNum(u.achievementsCount)],
                      [
                        'Raid nhanh nhất',
                        u.fastestRaidMs ? `${(u.fastestRaidMs / 1000).toFixed(1)}s` : '—',
                      ],
                    ];
                    const coinRows: [string, string][] = [
                      ['Xu hiện có', fmtNum(u.coins)],
                      ['Tổng xu đã kiếm', fmtNum(u.totalCoinsEarned)],
                      ['Vé Gacha Skin', fmtNum(u.skinTickets)],
                      ['Skin đang sở hữu', fmtNum(u.ownedSkinsCount)],
                      ['Phụ kiện đã mở', fmtNum(u.unlockedAccessoriesCount)],
                    ];
                    const gridOf = (rows: [string, string][]) => (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
                        {rows.map(([k, v]) => (
                          <div key={k} className="flex items-center justify-between gap-3 text-xs">
                            <span className="text-slate-400">{k}</span>
                            <span className="font-mono-num font-bold text-white">{v}</span>
                          </div>
                        ))}
                      </div>
                    );
                    return (
                      <div key={u.id} className="px-4 py-3 space-y-2.5">
                        <button
                          type="button"
                          onClick={() => toggleKey(`u:${u.id}`)}
                          aria-expanded={userOpen}
                          className="w-full flex flex-wrap items-center justify-between gap-3 text-left"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            {userOpen ? (
                              <ChevronDown className="w-4 h-4 text-slate-300 shrink-0" />
                            ) : (
                              <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
                            )}
                            <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${badge.dot}`} />
                            <div className="min-w-0">
                              <div className="font-semibold text-sm text-white truncate">
                                {u.username}
                              </div>
                              <div className="text-[11px] text-slate-400 font-mono-num">
                                Tạo: {dateStr} · {u.friendsCount} bạn bè · {fmtNum(u.coins)} xu ·{' '}
                                {unlockedIds.length} nhân vật
                              </div>
                            </div>
                          </div>
                          <span
                            className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                        </button>

                        {userOpen && (
                          <div className="space-y-2 pl-0 sm:pl-7">
                            {renderUserSection(
                              `u:${u.id}:stats`,
                              'Stats',
                              <BarChart3 className="w-3.5 h-3.5 text-sky-400" />,
                              `${fmtNum(u.matchesPlayed)} trận · ${winRate}% thắng`,
                              gridOf(statRows)
                            )}
                            {renderUserSection(
                              `u:${u.id}:coins`,
                              'Coin & Tài sản',
                              <Coins className="w-3.5 h-3.5 text-amber-400" />,
                              `${fmtNum(u.coins)} xu`,
                              gridOf(coinRows)
                            )}
                            {renderUserSection(
                              `u:${u.id}:chars`,
                              `Nhân vật đã mở khóa (${unlockedDefs.length}/${CHARACTERS.length})`,
                              <UserCheck className="w-3.5 h-3.5 text-emerald-400" />,
                              `${unlockedDefs.length}/${CHARACTERS.length}`,
                              unlockedDefs.length === 0 ? (
                                <div className="text-xs text-slate-500">Chưa mở khóa nhân vật nào.</div>
                              ) : (
                                <div className="flex flex-wrap gap-1.5">
                                  {unlockedDefs.map((c) => (
                                    <span
                                      key={c.id}
                                      className="px-2 py-1 rounded-md border border-slate-700 bg-[#141824] text-[11px] text-slate-200"
                                    >
                                      {c.name}
                                      <span className="ml-1 font-mono-num text-amber-300">
                                        Lv.{u.characterLevels?.[c.id] ?? 1}
                                      </span>
                                    </span>
                                  ))}
                                </div>
                              )
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : tab === 'broadcast' ? (
            <div className="space-y-5">
              {/* Server Alert Broadcast (4s popup) */}
              <form
                onSubmit={handleSendAlert}
                className="bg-[#141824] border border-rose-500/40 rounded-xl p-4 space-y-3"
              >
                <div className="flex items-center gap-2 border-b border-slate-800 pb-2">
                  <BellRing className="w-4 h-4 text-rose-400" />
                  <h3 className="font-display text-xl font-bold uppercase text-rose-300">
                    Alert Toàn Server (Pop-up 4 Giây)
                  </h3>
                </div>
                <p className="text-xs text-slate-400">
                  Nhập thông báo khẩn và nhấn <strong className="text-white">Báo!</strong> — toàn bộ người chơi đang mở game sẽ thấy pop-up nổi trong 4 giây kèm âm thanh thông báo.
                </p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    maxLength={220}
                    value={alertText}
                    onChange={(e) => setAlertText(e.target.value)}
                    placeholder="VD: Bảo trì nâng cấp server sau 5 phút, nhớ lưu trận nhé!"
                    className="flex-1 min-h-[44px] px-3.5 rounded-lg bg-[#0B0D14] border border-slate-700 focus:border-rose-400 focus:outline-none text-sm text-white placeholder:text-slate-500"
                  />
                  <button
                    type="submit"
                    disabled={!alertText.trim() || busyAlert}
                    className="min-h-[44px] px-6 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white font-display text-lg font-extrabold uppercase tracking-wide flex items-center justify-center gap-2 shrink-0 transition-colors"
                  >
                    <Megaphone className="w-4 h-4" />
                    {busyAlert ? 'Đang gửi...' : 'Báo!'}
                  </button>
                </div>
              </form>

              {/* Edit WhatsNew Content Live */}
              <form
                onSubmit={handleSaveWhatsNew}
                className="bg-[#141824] border border-amber-500/35 rounded-xl p-4 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-amber-400" />
                    <h3 className="font-display text-xl font-bold uppercase text-amber-300">
                      Sửa Nội Dung &ldquo;Có gì mới?&rdquo;
                    </h3>
                  </div>
                  <button
                    type="button"
                    disabled={wnSections.length >= 10}
                    onClick={handleAddWnSection}
                    className="px-3 min-h-[36px] rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 border border-slate-700 text-xs font-bold text-slate-200 flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Thêm mục mới
                  </button>
                </div>

                {/* Custom News Board On/Off Switch */}
                <div
                  className={`rounded-xl border p-3.5 flex flex-wrap items-center justify-between gap-3 ${
                    customWhatsNewEnabled
                      ? 'bg-emerald-950/30 border-emerald-500/45'
                      : 'bg-[#0B0D14] border-slate-700/80'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold uppercase text-white">
                        Chế độ Bảng Tin Custom
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase border ${
                          customWhatsNewEnabled
                            ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                            : 'bg-slate-800 border-slate-600 text-slate-300'
                        }`}
                      >
                        {customWhatsNewEnabled ? 'ĐANG BẬT (Custom)' : 'ĐANG TẮT (Mặc định)'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400">
                      {customWhatsNewEnabled
                        ? 'Người chơi đang thấy nội dung bảng tin Custom bạn chỉnh sửa bên dưới.'
                        : 'Đang hiển thị Bảng tin Mặc định của game (Event 10.000 Xu & các mục cập nhật). Bật lên nếu bạn muốn ghi đè bằng bảng tin riêng.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busyToggleCustomWn}
                    onClick={() => void handleToggleCustomWhatsNew()}
                    className={`min-h-[40px] px-4 rounded-lg text-xs font-bold uppercase shrink-0 transition-colors disabled:opacity-50 ${
                      customWhatsNewEnabled
                        ? 'bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200'
                        : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                    }`}
                  >
                    {busyToggleCustomWn
                      ? 'Đang đổi...'
                      : customWhatsNewEnabled
                        ? 'Tắt Custom (Về Mặc Định)'
                        : 'Bật Bảng Tin Custom'}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-300">Phiên bản</label>
                    <input
                      type="text"
                      maxLength={40}
                      value={wnVersion}
                      onChange={(e) => setWnVersion(e.target.value)}
                      placeholder="VD: UPDATE 8 · BOSS & RAID"
                      className="w-full min-h-[40px] px-3 rounded-lg bg-[#0B0D14] border border-slate-700 focus:border-amber-400 focus:outline-none text-sm text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-300">Phụ đề</label>
                    <input
                      type="text"
                      maxLength={80}
                      value={wnSubtitle}
                      onChange={(e) => setWnSubtitle(e.target.value)}
                      placeholder="VD: BẢN CẬP NHẬT CO-OP RAID · FRX ARENA"
                      className="w-full min-h-[40px] px-3 rounded-lg bg-[#0B0D14] border border-slate-700 focus:border-amber-400 focus:outline-none text-sm text-white"
                    />
                  </div>
                </div>

                <div className="space-y-3">
                  {wnSections.map((sec, idx) => (
                    <div
                      key={idx}
                      className="bg-[#0B0D14] border border-slate-800 rounded-xl p-3 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          maxLength={40}
                          value={sec.badge}
                          onChange={(e) => {
                            const val = e.target.value;
                            setWnSections((prev) =>
                              prev.map((s, i) => (i === idx ? { ...s, badge: val } : s))
                            );
                          }}
                          placeholder="Nhãn (VD: CHẾ ĐỘ MỚI)"
                          className="w-40 min-h-[36px] px-2.5 rounded-lg bg-[#141824] border border-slate-700 text-xs font-bold text-amber-300 outline-none"
                        />
                        <select
                          value={sec.badgeColor}
                          onChange={(e) => {
                            const val = e.target.value as WhatsNewSectionPayload['badgeColor'];
                            setWnSections((prev) =>
                              prev.map((s, i) => (i === idx ? { ...s, badgeColor: val } : s))
                            );
                          }}
                          className="min-h-[36px] px-2 rounded-lg bg-[#141824] border border-slate-700 text-xs text-slate-200 outline-none"
                        >
                          <option value="amber">Cam / Vàng</option>
                          <option value="rose">Đỏ / Hồng</option>
                          <option value="sky">Xanh dương</option>
                          <option value="emerald">Xanh ngọc</option>
                        </select>
                        <input
                          type="text"
                          maxLength={80}
                          value={sec.title}
                          onChange={(e) => {
                            const val = e.target.value;
                            setWnSections((prev) =>
                              prev.map((s, i) => (i === idx ? { ...s, title: val } : s))
                            );
                          }}
                          placeholder="Tiêu đề mục..."
                          className="flex-1 min-w-[180px] min-h-[36px] px-2.5 rounded-lg bg-[#141824] border border-slate-700 text-xs font-bold text-white outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveWnSection(idx)}
                          className="w-9 h-9 rounded-lg bg-rose-950/60 hover:bg-rose-600 border border-rose-500/40 text-rose-300 hover:text-white flex items-center justify-center shrink-0"
                          title="Xóa mục này"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <textarea
                        rows={3}
                        value={sec.items.join('\n')}
                        onChange={(e) => {
                          const lines = e.target.value.split('\n');
                          setWnSections((prev) =>
                            prev.map((s, i) => (i === idx ? { ...s, items: lines } : s))
                          );
                        }}
                        placeholder="Mỗi dòng là một gạch đầu dòng chi tiết..."
                        className="w-full p-2.5 rounded-lg bg-[#141824] border border-slate-700 focus:border-amber-400 text-xs text-slate-200 outline-none leading-relaxed"
                      />
                    </div>
                  ))}
                </div>

                {/* Editable Giftcodes inside "Có gì mới?" */}
                <div className="bg-[#0B0D14] border border-amber-500/35 rounded-xl p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
                    <div className="flex items-center gap-2">
                      <Gift className="w-4 h-4 text-amber-400" />
                      <h4 className="font-display text-lg font-bold uppercase text-amber-300">
                        Sửa Giftcode Trong Bảng &ldquo;Có Gì Mới?&rdquo;
                      </h4>
                    </div>
                    <button
                      type="button"
                      disabled={wnGiftCodes.length >= 12}
                      onClick={handleAddWnGiftCode}
                      className="px-3 min-h-[34px] rounded-lg bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-40 border border-amber-400/50 text-xs font-bold text-amber-200 flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Thêm Code
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-slate-300">
                        Tiêu đề khung Giftcode
                      </label>
                      <input
                        type="text"
                        maxLength={80}
                        value={wnGiftTitle}
                        onChange={(e) => setWnGiftTitle(e.target.value)}
                        placeholder="VD: Giftcode Quà Tặng (Tổng 1,000 Xu)"
                        className="w-full min-h-[38px] px-3 rounded-lg bg-[#141824] border border-slate-700 focus:border-amber-400 focus:outline-none text-xs text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-slate-300">
                        Mô tả hướng dẫn
                      </label>
                      <input
                        type="text"
                        maxLength={140}
                        value={wnGiftSubtitle}
                        onChange={(e) => setWnGiftSubtitle(e.target.value)}
                        placeholder="VD: Nhập tại mục Credits để nhận ngay phần thưởng!"
                        className="w-full min-h-[38px] px-3 rounded-lg bg-[#141824] border border-slate-700 focus:border-amber-400 focus:outline-none text-xs text-white"
                      />
                    </div>
                  </div>

                  {giftCodes.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="text-slate-400 font-semibold">Chèn nhanh code đã tạo:</span>
                      {giftCodes.slice(0, 8).map((gc) => {
                        const alreadyInList = wnGiftCodes.some(
                          (item) => item.code.trim().toUpperCase() === gc.code
                        );
                        return (
                          <button
                            key={`quick_${gc.code}`}
                            type="button"
                            disabled={alreadyInList}
                            onClick={() => handleInsertExistingCode(gc)}
                            className={`px-2 py-1 rounded border font-mono-num transition-colors ${
                              alreadyInList
                                ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300 cursor-default'
                                : 'bg-[#141824] hover:bg-slate-800 border-slate-700 text-amber-300'
                            }`}
                          >
                            {alreadyInList ? `✓ ${gc.code}` : `+ ${gc.code}`}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {wnGiftCodes.length === 0 ? (
                    <div className="py-4 text-center text-xs text-slate-400 border border-dashed border-slate-800 rounded-lg">
                      Đang ẩn khung Giftcode trong &ldquo;Có gì mới?&rdquo;. Bấm <strong>Thêm Code</strong> để hiển thị lại.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {wnGiftCodes.map((entry, idx) => {
                        const cleanCode = entry.code.trim().toUpperCase();
                        const serverMatch = giftCodes.find((g) => g.code === cleanCode);
                        const isBuiltIn = BUILT_IN_PUBLIC_CODES.has(cleanCode);
                        const isRedeemable = Boolean(serverMatch || isBuiltIn);

                        return (
                          <div
                            key={`wn_gc_${idx}`}
                            className="bg-[#141824] border border-slate-800 rounded-lg p-2.5 space-y-2"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                type="text"
                                maxLength={32}
                                value={entry.code}
                                onChange={(e) => {
                                  const val = e.target.value
                                    .toUpperCase()
                                    .replace(/[^A-Z0-9_-]/g, '');
                                  setWnGiftCodes((prev) =>
                                    prev.map((item, i) =>
                                      i === idx ? { ...item, code: val } : item
                                    )
                                  );
                                }}
                                placeholder="MÃ CODE (VD: UPDATE8VIP)"
                                className="flex-1 min-w-[150px] min-h-[38px] px-2.5 rounded-lg bg-[#0B0D14] border border-slate-700 focus:border-amber-400 font-mono-num text-xs font-bold text-amber-300 outline-none"
                              />
                              <input
                                type="text"
                                maxLength={60}
                                value={entry.reward}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setWnGiftCodes((prev) =>
                                    prev.map((item, i) =>
                                      i === idx ? { ...item, reward: val } : item
                                    )
                                  );
                                }}
                                placeholder="Phần thưởng (VD: 500 Xu)"
                                className="flex-1 min-w-[150px] min-h-[38px] px-2.5 rounded-lg bg-[#0B0D14] border border-slate-700 focus:border-amber-400 text-xs text-white outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => handleRemoveWnGiftCode(idx)}
                                className="w-9 h-9 rounded-lg bg-rose-950/60 hover:bg-rose-600 border border-rose-500/40 text-rose-300 hover:text-white flex items-center justify-center shrink-0"
                                title="Xóa dòng code này"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                              {!cleanCode ? (
                                <span className="text-slate-400">Nhập mã code hợp lệ (ít nhất 3 ký tự).</span>
                              ) : isRedeemable ? (
                                <span className="text-emerald-300 font-semibold">
                                  ✓ Đã sẵn sàng nhập tại Credits
                                  {serverMatch ? ` (${describeGiftRewards(serverMatch).join(' · ')})` : ' (Mã mặc định)'}
                                </span>
                              ) : (
                                <div className="flex flex-wrap items-center gap-2 w-full justify-between">
                                  <span className="text-amber-300">
                                    Mã mới chưa có trên server — kích hoạt để người chơi nhập được:
                                  </span>
                                  <div className="flex items-center gap-1.5">
                                    <input
                                      type="number"
                                      min={0}
                                      max={1000000}
                                      value={quickCoinsByIdx[idx] ?? '300'}
                                      onChange={(e) =>
                                        setQuickCoinsByIdx((prev) => ({
                                          ...prev,
                                          [idx]: e.target.value,
                                        }))
                                      }
                                      className="w-24 min-h-[30px] px-2 rounded bg-[#0B0D14] border border-slate-700 text-xs font-mono-num text-amber-300 outline-none"
                                      aria-label="Số Xu thưởng"
                                    />
                                    <span className="text-slate-400">Xu</span>
                                    <button
                                      type="button"
                                      disabled={activatingCodeIdx === idx}
                                      onClick={() => void handleActivateWnCode(idx, cleanCode)}
                                      className="px-2.5 min-h-[30px] rounded bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-bold whitespace-nowrap"
                                    >
                                      {activatingCodeIdx === idx ? 'Đang tạo...' : 'Kích hoạt trên Server'}
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={busyWhatsNew}
                  className="w-full min-h-[44px] rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors"
                >
                  <Save className="w-4 h-4" />
                  {busyWhatsNew ? 'Đang lưu...' : 'Lưu & Cập Nhật "Có gì mới?"'}
                </button>
              </form>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Export & Restore card */}
                <div className="bg-[#141824] border border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
                  <div className="flex items-center gap-2.5 border-b border-slate-800 pb-3">
                    <Database className="w-5 h-5 text-emerald-400 shrink-0" />
                    <div>
                      <h3 className="font-display text-xl font-bold uppercase text-white">
                        Sao lưu &amp; Khôi phục Dữ liệu
                      </h3>
                      <p className="text-xs text-slate-400">
                        Tải toàn bộ tài khoản, Xu, Skin, Rank, Giftcode ra file .json trước khi update server.
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={busyExportDb}
                    onClick={() => void handleExportDb()}
                    className="w-full min-h-[46px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors"
                  >
                    <Download className="w-4 h-4" />
                    {busyExportDb ? 'Đang đóng gói...' : 'Tải Backup Dữ Liệu (.json)'}
                  </button>

                  <div className="pt-2 border-t border-slate-800 space-y-3">
                    <label className="block">
                      <span className="text-xs font-semibold text-slate-300 block mb-2">
                        Khôi phục từ file Backup (.json):
                      </span>
                      <input
                        type="file"
                        accept=".json,application/json"
                        onChange={(e) => {
                          const file = e.target.files?.[0] ?? null;
                          handleSelectRestoreFile(file);
                          e.target.value = '';
                        }}
                        className="block w-full text-xs text-slate-300 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border file:border-slate-700 file:text-xs file:font-semibold file:bg-[#0B0D14] file:text-sky-300 hover:file:bg-slate-800 cursor-pointer"
                      />
                    </label>

                    {pendingRestoreFile && (
                      <div className="bg-amber-950/30 border border-amber-500/40 rounded-lg p-3 space-y-2.5">
                        <div className="text-xs text-amber-200">
                          Sẵn sàng khôi phục từ <strong>{pendingRestoreFile.name}</strong> ({pendingRestoreFile.usersCount} tài khoản). Server sẽ tự lưu bản dự phòng trước khi ghi đè.
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busyImportDb}
                            onClick={() => void handleConfirmRestoreDb()}
                            className="flex-1 min-h-[40px] px-3 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5"
                          >
                            <Upload className="w-3.5 h-3.5" />
                            {busyImportDb ? 'Đang khôi phục...' : 'Xác nhận Khôi phục ngay'}
                          </button>
                          <button
                            type="button"
                            disabled={busyImportDb}
                            onClick={() => setPendingRestoreFile(null)}
                            className="min-h-[40px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
                          >
                            Hủy
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Storage diagnostics & update guide */}
                <div className="bg-[#141824] border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3.5">
                  <div className="flex items-center gap-2.5 border-b border-slate-800 pb-3">
                    <HardDrive className="w-5 h-5 text-sky-400 shrink-0" />
                    <div>
                      <h3 className="font-display text-xl font-bold uppercase text-white">
                        Vị trí Lưu trữ &amp; Cách Giữ Dữ liệu
                      </h3>
                      <p className="text-xs text-slate-400">
                        Trạng thái ổ đĩa thực tế trên server hiện tại
                      </p>
                    </div>
                  </div>

                  {storageInfo ? (
                    <div className="bg-[#0B0D14] border border-slate-800 rounded-lg p-3 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-400">File DB:</span>
                        <span className="font-mono-num text-sky-300 truncate max-w-[70%]" title={storageInfo.dbPath}>
                          {storageInfo.dbPath}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-400">Biến DATA_DIR riêng:</span>
                        <span className={`font-semibold ${storageInfo.usingCustomDataDir ? 'text-emerald-400' : 'text-amber-300'}`}>
                          {storageInfo.usingCustomDataDir ? 'Đang dùng thư mục cố định' : 'Mặc định (./data trong thư mục chạy)'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-400">Dung lượng / Bản auto-backup:</span>
                        <span className="font-mono-num text-slate-200">
                          {(storageInfo.dbSizeBytes / 1024).toFixed(1)} KB · {storageInfo.backupCount} bản dự phòng
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="text-xs text-slate-400">Nhấn Làm mới để xem đường dẫn lưu trữ.</div>
                  )}

                  <div className="bg-sky-950/20 border border-sky-500/30 rounded-lg p-3 text-xs text-slate-300 space-y-1.5 leading-relaxed">
                    <div className="font-bold text-sky-300">Mẹo không bao giờ mất dữ liệu khi Update:</div>
                    <p>
                      1. <strong>Khi build bản host:</strong> Script <code className="text-amber-300">pack:host</code> đã được sửa để giữ nguyên thư mục <code className="text-amber-300">host/data</code>, không xóa <code className="text-amber-300">db.json</code> khi đóng gói lại.
                    </p>
                    <p>
                      2. <strong>Trên VPS / Host Panel:</strong> Đặt biến môi trường <code className="text-amber-300">DATA_DIR=/duong/dan/co_dinh</code> (nằm ngoài thư mục code) hoặc giữ lại thư mục <code className="text-amber-300">data/</code> khi giải nén bản mới.
                    </p>
                    <p>
                      3. <strong>Trên Cloud / AI Studio rebuild toàn container:</strong> Dùng nút <strong>Tải Backup (.json)</strong> ở bên trái trước khi update, rồi bấm <strong>Khôi phục</strong> sau khi lên bản mới.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
