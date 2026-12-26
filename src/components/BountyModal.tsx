import React, { useEffect, useState } from 'react';
import { Coins, Crosshair, Flame, RefreshCw, Search, ShieldAlert, X } from 'lucide-react';
import { socialClient } from '../game/socialClient';

export interface BountyEntry {
  userId: string;
  username: string;
  bountyCoins: number;
  onlineWinStreak: number;
  rankPoints: number;
}

interface BountyModalProps {
  myUserId?: string;
  myCoins: number;
  onCoinsChanged?: (newCoins: number) => void;
  onClose: () => void;
}

export const BountyModal: React.FC<BountyModalProps> = ({
  myUserId,
  myCoins,
  onCoinsChanged,
  onClose,
}) => {
  const [entries, setEntries] = useState<BountyEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [targetId, setTargetId] = useState<string>('');
  const [amount, setAmount] = useState<number>(200);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [walletCoins, setWalletCoins] = useState(myCoins);

  const load = async () => {
    setLoading(true);
    try {
      const list = await socialClient.getBounties();
      setEntries(list);
    } catch {
      setEntries([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const filtered = entries.filter((e) =>
    e.username.toLowerCase().includes(search.trim().toLowerCase())
  );

  const handlePlace = async (uid: string) => {
    const safeAmt = Math.floor(Number(amount) || 0);
    if (safeAmt < 50) {
      setMsg({ type: 'err', text: 'Tối thiểu treo thưởng 50 Xu.' });
      return;
    }
    if (safeAmt > walletCoins) {
      setMsg({ type: 'err', text: 'Bạn không đủ Xu để treo thưởng.' });
      return;
    }
    setBusy(true);
    setMsg(null);
    const res = await socialClient.placeBounty(uid, safeAmt);
    setBusy(false);
    if (!res.ok) {
      setMsg({ type: 'err', text: res.error || 'Không thể treo thưởng.' });
      return;
    }
    if (typeof res.coins === 'number') {
      setWalletCoins(res.coins);
      onCoinsChanged?.(res.coins);
    }
    setMsg({ type: 'ok', text: `Đã treo thưởng +${safeAmt} Xu thành công!` });
    void load();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-5">
      <div className="w-full max-w-2xl bg-[#0F131F] border border-rose-500/45 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        <div className="flex items-center justify-between gap-3 px-5 py-4 bg-gradient-to-r from-rose-950/70 via-[#141824] to-amber-950/40 border-b border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-rose-500/20 border border-rose-400/50 flex items-center justify-center text-rose-300">
              <Crosshair className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-xl font-extrabold uppercase tracking-wide text-rose-200 truncate">
                Bảng Truy Nã Online
              </h2>
              <p className="text-[11px] text-slate-300 truncate">
                Chuỗi thắng ≥3 tự động bị truy nã · Hạ mục tiêu ở chế độ Online để hốt toàn bộ tiền thưởng!
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-400/40 text-amber-200 text-xs font-bold">
              <Coins className="w-3.5 h-3.5" />
              {walletCoins.toLocaleString()}
            </div>
            <button
              type="button"
              onClick={load}
              className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300"
              title="Làm mới"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 space-y-3 border-b border-slate-800 bg-[#141824]/60">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[160px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm tên người chơi..."
                className="w-full pl-8 pr-3 py-2 rounded-lg bg-[#0B0D14] border border-slate-700 text-xs text-white focus:border-rose-400 outline-none"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-slate-400">Treo:</span>
              <input
                type="number"
                min={50}
                step={50}
                value={amount}
                onChange={(e) => setAmount(Math.max(50, Math.floor(Number(e.target.value) || 50)))}
                className="w-24 px-2.5 py-2 rounded-lg bg-[#0B0D14] border border-amber-500/40 text-xs text-amber-200 font-bold outline-none"
              />
              <span className="text-[11px] text-amber-300 font-bold">Xu</span>
            </div>
          </div>
          {msg && (
            <div
              className={`text-xs px-3 py-1.5 rounded-lg border ${
                msg.type === 'ok'
                  ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-200'
                  : 'bg-rose-950/50 border-rose-500/40 text-rose-200'
              }`}
            >
              {msg.text}
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {loading ? (
            <div className="text-center py-8 text-xs text-slate-400">Đang tải danh sách truy nã...</div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-8 text-xs text-slate-400 flex flex-col items-center gap-2">
              <ShieldAlert className="w-8 h-8 text-slate-600" />
              Chưa có người chơi nào.
            </div>
          ) : (
            filtered.map((entry) => {
              const isWanted = entry.bountyCoins > 0 || entry.onlineWinStreak >= 3;
              const isSelf = myUserId && entry.userId === myUserId;
              return (
                <div
                  key={entry.userId}
                  onClick={() => setTargetId(entry.userId)}
                  className={`flex items-center justify-between gap-3 p-3 rounded-xl border transition-all cursor-pointer ${
                    targetId === entry.userId
                      ? 'bg-rose-950/35 border-rose-400/60'
                      : isWanted
                        ? 'bg-[#18131E] border-rose-500/35 hover:border-rose-400/50'
                        : 'bg-[#141824] border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-white truncate">{entry.username}</span>
                      {entry.onlineWinStreak >= 3 && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-orange-500/20 border border-orange-400/50 text-orange-300">
                          <Flame className="w-3 h-3" /> Chuỗi {entry.onlineWinStreak}
                        </span>
                      )}
                      {isWanted && (
                        <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-rose-500/25 border border-rose-400/50 text-rose-200">
                          Truy nã
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      RP: {entry.rankPoints.toLocaleString()} · Chuỗi thắng Online: {entry.onlineWinStreak}
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <div className="text-right">
                      <div className="text-xs font-extrabold text-amber-300 flex items-center gap-1 justify-end">
                        <Coins className="w-3.5 h-3.5" />
                        {entry.bountyCoins.toLocaleString()} Xu
                      </div>
                      <div className="text-[9px] text-slate-500 uppercase">Tiền thưởng</div>
                    </div>
                    {!isSelf && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handlePlace(entry.userId);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-[11px] font-bold uppercase"
                      >
                        Treo
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
