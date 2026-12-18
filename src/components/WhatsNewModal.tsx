import React, { useEffect, useState } from 'react';
import { X, Sparkles, Gift, Copy, Check, ArrowRight, Pencil } from 'lucide-react';
import { soundEngine } from '../game/audio';
import { copyTextToClipboard } from '../game/clipboard';
import { socialClient } from '../game/socialClient';
import type { WhatsNewGiftCodeEntry, WhatsNewPayload, WhatsNewSectionPayload } from '../game/types';

interface WhatsNewModalProps {
  onClose: () => void;
  onGoToCredits: () => void;
  onOpenAdminEditor?: () => void;
}

const BADGE_COLOR_CLASSES: Record<WhatsNewSectionPayload['badgeColor'], string> = {
  amber: 'bg-orange-500/20 border-orange-400/50 text-orange-300',
  rose: 'bg-rose-500/20 border-rose-400/50 text-rose-300',
  sky: 'bg-sky-500/20 border-sky-400/50 text-sky-300',
  emerald: 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300',
};

const DEFAULT_WHATS_NEW: WhatsNewPayload = {
  version: 'UPDATE 8 · RAID & SKIN GACHA',
  subtitle: 'BẢN CẬP NHẬT HẮC ĐẾ HƯ KHÔNG · FRX ARENA',
  updatedAt: 0,
  sections: [
    {
      badge: 'BOSS RIÊNG · 4 PHA',
      badgeColor: 'rose',
      title: 'Boss Hắc Đế Hư Không & Co-op Raid Boss (2–4 Người)',
      items: [
        'Boss mới Hắc Đế Hư Không với 4 Pha (100% → 75% → 45% → 20% HP) và 12 chiêu thức cảnh báo né đòn riêng biệt.',
        'Chế độ Online Co-op Raid Boss (2–4 người chung Đội Đỏ): phá Trụ Hư Không cùng lúc, đứng chắn đòn Dấu Ấn, cứu đồng đội gục và chạy đua trước khi Boss Enrage.',
        'Phần thưởng Raid Boss chia theo đóng góp (sát thương, cơ chế, hỗ trợ, sống sót), đảm bảo sàn 15% và trần tối đa 60%/người, được máy chủ xác thực.',
      ],
    } as WhatsNewSectionPayload,
    {
      badge: 'XẾP HẠNG & HỒ SƠ',
      badgeColor: 'sky',
      title: 'Bảng Xếp Hạng Toàn Server & Hồ Sơ Công Khai',
      items: [
        'Bảng xếp hạng Rank, Thắng, Tốc độ Clear Raid, Combo Cao Nhất và Thành Tựu (lọc Tuần / Mùa / Mọi thời đại) kèm huy hiệu Rank vẽ Canvas.',
        'Hồ sơ công khai đồng bộ đa thiết bị: xem tướng tủ, tỉ lệ thắng, danh hiệu, chuỗi trận gần nhất, kết bạn hoặc mời phòng nhanh.',
      ],
    },
    {
      badge: 'SKIN GACHA & EXPERT',
      badgeColor: 'amber',
      title: 'Skin Nhân Vật Gacha (1–8% Buff) & Thành Tựu Expert Mới',
      items: [
        'Hoàn thành Nhiệm Vụ để nhận Vé Gacha Skin! Mỗi Skin chỉ có 1 chỉ số chính (1%–8% theo độ hiếm), không cộng dồn và kiểm tra sở hữu trên server.',
        'Thêm hai nhóm Thành Tựu Expert mới: Nhóm Hoàn Hảo (không mất máu / không trúng đòn) và Nhóm Máu Thấp (lật kèo ≤ 3–10% HP) kèm Danh Hiệu độc quyền.',
      ],
    },
  ],
};

const PUBLIC_UPDATE_CODES: WhatsNewGiftCodeEntry[] = [
  { code: 'TAMBIETTITANVAMRBIT', reward: '300 Xu' },
  { code: 'UPDATE7VUIVE', reward: '300 Xu' },
];

export const WhatsNewModal: React.FC<WhatsNewModalProps> = ({
  onClose,
  onGoToCredits,
  onOpenAdminEditor,
}) => {
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [liveContent, setLiveContent] = useState<WhatsNewPayload | null>(
    () => socialClient.getState().whatsNew
  );
  const [isAdminUnlocked, setIsAdminUnlocked] = useState<boolean>(
    () => Boolean(socialClient.getAdminState())
  );

  useEffect(() => {
    const unsub = socialClient.subscribe((snap) => {
      if (snap.whatsNew) {
        setLiveContent(snap.whatsNew);
      }
    });
    const unsubAdmin = socialClient.subscribeAdmin((adminSnap) => {
      setIsAdminUnlocked(Boolean(adminSnap));
    });
    void socialClient.fetchWhatsNew();
    return () => {
      unsub();
      unsubAdmin();
    };
  }, []);

  const display = liveContent && liveContent.sections?.length > 0 ? liveContent : DEFAULT_WHATS_NEW;
  const displayGiftCodes = Array.isArray(display.giftCodes)
    ? display.giftCodes
    : PUBLIC_UPDATE_CODES;
  const displayGiftTitle = display.giftTitle || 'Giftcode Quà Tặng';
  const displayGiftSubtitle =
    display.giftSubtitle || 'Nhập tại mục Credits để nhận ngay phần thưởng mỗi mã!';

  const handleCopy = async (code: string) => {
    soundEngine.playSfx('click');
    const copied = await copyTextToClipboard(code);
    if (copied) {
      setCopiedCode(code);
      setTimeout(() => setCopiedCode((prev) => (prev === code ? null : prev)), 1800);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5">
      <div className="bg-[#141824] border border-slate-700 rounded-2xl w-full max-w-2xl max-h-[90dvh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-800 bg-[#0F131F]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-amber-500/15 border border-amber-400/40 flex items-center justify-center text-amber-300">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-wide text-white leading-none">
                Có gì mới?
              </h2>
              <p className="text-[11px] font-mono-num text-amber-400 font-bold mt-0.5">
                {display.version} · {display.subtitle}
              </p>
            </div>
          </div>
          <button
            onClick={() => {
              soundEngine.playSfx('click');
              onClose();
            }}
            className="w-9 h-9 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center transition-colors"
            aria-label="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Changelog Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-3.5">
          {display.sections.map((item, sIdx) => (
            <div
              key={`${item.title}_${sIdx}`}
              className="bg-[#0F131F] border border-slate-800 rounded-xl p-3.5 sm:p-4 space-y-2"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`px-2 py-0.5 rounded border text-[10px] font-mono-num font-bold uppercase ${
                    BADGE_COLOR_CLASSES[item.badgeColor] || BADGE_COLOR_CLASSES.amber
                  }`}
                >
                  {item.badge}
                </span>
                <h3 className="font-display text-lg sm:text-xl font-bold uppercase text-white">
                  {item.title}
                </h3>
              </div>
              <ul className="space-y-1 text-xs sm:text-[13px] text-slate-300 leading-relaxed list-disc pl-4">
                {item.items.map((line, idx) => (
                  <li key={idx}>{line}</li>
                ))}
              </ul>
            </div>
          ))}

          {/* Giftcode Highlight Card */}
          {displayGiftCodes.length > 0 && (
            <div className="bg-gradient-to-r from-amber-500/15 via-orange-500/10 to-amber-500/15 border border-amber-400/50 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-lg bg-amber-500/20 border border-amber-400/50 flex items-center justify-center text-amber-300 shrink-0">
                    <Gift className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-xs font-bold uppercase text-amber-300">
                      {displayGiftTitle}
                    </div>
                    <div className="text-xs text-slate-300">{displayGiftSubtitle}</div>
                  </div>
                </div>
                <button
                  onClick={() => {
                    soundEngine.playSfx('click');
                    onGoToCredits();
                  }}
                  className="px-3.5 min-h-[36px] rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 shrink-0 whitespace-nowrap"
                >
                  Nhập ngay
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {displayGiftCodes.map((entry) => {
                  const isCopied = copiedCode === entry.code;
                  return (
                    <div
                      key={entry.code}
                      className="flex items-center justify-between gap-2 bg-slate-950/70 border border-amber-400/30 rounded-lg px-3 py-2"
                    >
                      <div className="min-w-0">
                        <div className="font-mono-num text-xs sm:text-sm font-bold text-white truncate">
                          {entry.code}
                        </div>
                        <div className="text-[11px] font-mono-num text-amber-300 font-semibold truncate">
                          {entry.reward.startsWith('+') ? entry.reward : `+${entry.reward}`}
                        </div>
                      </div>
                      <button
                        onClick={() => handleCopy(entry.code)}
                        className="px-2.5 min-h-[34px] rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1 shrink-0 whitespace-nowrap"
                      >
                        {isCopied ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {isCopied ? 'Đã chép' : 'Copy'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-800 bg-[#0F131F] flex flex-wrap items-center justify-between gap-2">
          {isAdminUnlocked && onOpenAdminEditor ? (
            <button
              type="button"
              onClick={() => {
                soundEngine.playSfx('click');
                onOpenAdminEditor();
              }}
              className="px-3.5 min-h-[40px] rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/50 text-amber-300 text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Pencil className="w-3.5 h-3.5" />
              Sửa Bảng &amp; Code (Admin)
            </button>
          ) : (
            <span />
          )}
          <button
            onClick={() => {
              soundEngine.playSfx('click');
              onClose();
            }}
            className="px-6 min-h-[40px] rounded-lg bg-red-600 hover:bg-red-500 text-white font-display text-lg font-bold uppercase tracking-wide transition-colors"
          >
            Đã hiểu, chiến thôi!
          </button>
        </div>
      </div>
    </div>
  );
};
