import React, { useState } from 'react';
import { X, Sparkles, Gift, Copy, Check, ArrowRight } from 'lucide-react';
import { soundEngine } from '../game/audio';

interface WhatsNewModalProps {
  onClose: () => void;
  onGoToCredits: () => void;
}

const UPDATE_ITEMS = [
  {
    badge: 'ĐẤU SĨ MỚI · UPDATE 7',
    badgeClass: 'bg-orange-500/20 border-orange-400/50 text-orange-300',
    title: 'Son Goku · Gỡ Bỏ Titan & Mít Tơ Bít',
    details: [
      'Son Goku (Mới): Nội tại tăng sát thương theo máu đã mất; dạng thường có 3 chiêu Tốc Biến Đấm Lén (phá Block), Kamehameha (Choáng) và Liên Hoàn Tốc Biến 3 bước (Choáng xuyên suốt).',
      'Nộ Son Goku: Hóa Khỉ Đột Khổng Lồ to gấp 3 lần đấu sĩ thường với 3 kỹ năng: Nhảy lên trời đập xuống đất, Nhổ & ném Platform vào đối thủ, và Lao tới đập nát mặt đất.',
      'Loại bỏ hoàn toàn đấu sĩ Titan và Mít Tơ Bít khỏi trò chơi.',
    ],
  },
  {
    badge: 'NHÂN VẬT MỚI & LÀM LẠI',
    badgeClass: 'bg-rose-500/20 border-rose-400/50 text-rose-300',
    title: 'Làm Lại Tanjiro (Từ Kensei) & Thêm Đấu Sĩ Chou',
    details: [
      'Tanjiro (Làm lại từ Kensei): Nội tại Nhịp Đập Cuối Cùng; bộ chiêu Hơi Thở Của Nước (Thủy Trảm, Long Hải rồng nước lao tới gây sát thương, Sinh Sinh Lưu Chuyển) và Nộ Hơi Thở Mặt Trời (Huyễn Nhật Hồng, Viêm Vũ, Luyện Ngục).',
      'Chou (Mới): Nguyệt Trảm, Thường Dạ Cô Nguyệt Vô Gian bắn 16 trảm 8 hướng + 32 trăng khuyết mini, Vạn Nguyệt Trảm và Nộ biến dạng Quái Vật kéo dài kiếm.',
    ],
  },
  {
    badge: 'CÂN BẰNG & CƠ CHẾ TƯỚNG CŨ',
    badgeClass: 'bg-sky-500/20 border-sky-400/50 text-sky-300',
    title: 'Cập Nhật Gojo, Sukuna, Uraume, Kashimo & Hana',
    details: [
      'Gojo: Hồi lại Vô Hạ Hạn khi máu hồi vượt 40% và toàn bộ chiêu thường lẫn Nộ đều phá Block.',
      'Sukuna & Uraume: Cân bằng lại sát thương ở dạng Nộ (riêng Thiên Thạch Băng của Uraume rơi ngẫu nhiên trên map và giảm dần sát thương theo khoảng cách).',
      'Kashimo: Tích đủ 10 đòn thường thì đòn thứ 11 nổ sét gây Choáng.',
      'Hana: Bị choáng khi đang bay sẽ mất bay và bị cấm bay trong 6 giây.',
    ],
  },
  {
    badge: 'BẢN ĐỒ, MỞ KHÓA & THÀNH TỰU',
    badgeClass: 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300',
    title: 'Platform Độc Quyền Full Map, Mặc Định Ngẫu Nhiên & Expert',
    details: [
      'Bản đồ: Thêm 3 bản đồ đặc biệt có platform độc quyền (bệ bật nảy, bệ di chuyển, băng chuyền tăng tốc) và bổ sung platform độc quyền theo bối cảnh cho toàn bộ 7 map cũ.',
      'Chọn nhanh: Đặt mặc định chọn Bot và Bản Đồ là Ngẫu Nhiên khi vào Trận Đấu.',
      'Mở khóa & Thành tựu: Giảm điều kiện thắng Bot Expert để mở khóa tướng từ 10 xuống 5 trận, đồng thời thêm các thành tựu mới cho chế độ Expert và Boss Expert.',
    ],
  },
];

const PUBLIC_UPDATE_CODES = [
  { code: 'TAMBIETTITANVAMRBIT', reward: '300 Xu' },
  { code: 'UPDATE7VUIVE', reward: '300 Xu' },
];

export const WhatsNewModal: React.FC<WhatsNewModalProps> = ({ onClose, onGoToCredits }) => {
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const handleCopy = (code: string) => {
    soundEngine.playSfx('click');
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(code).catch(() => {});
    }
    setCopiedCode(code);
    setTimeout(() => setCopiedCode((prev) => (prev === code ? null : prev)), 1800);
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
                BẢN CẬP NHẬT UPDATE 7 · FRX ARENA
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
          {UPDATE_ITEMS.map((item) => (
            <div
              key={item.title}
              className="bg-[#0F131F] border border-slate-800 rounded-xl p-3.5 sm:p-4 space-y-2"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`px-2 py-0.5 rounded border text-[10px] font-mono-num font-bold uppercase ${item.badgeClass}`}
                >
                  {item.badge}
                </span>
                <h3 className="font-display text-lg sm:text-xl font-bold uppercase text-white">
                  {item.title}
                </h3>
              </div>
              <ul className="space-y-1 text-xs sm:text-[13px] text-slate-300 leading-relaxed list-disc pl-4">
                {item.details.map((line, idx) => (
                  <li key={idx}>{line}</li>
                ))}
              </ul>
            </div>
          ))}

          {/* Giftcode Highlight Card */}
          <div className="bg-gradient-to-r from-amber-500/15 via-orange-500/10 to-amber-500/15 border border-amber-400/50 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-amber-500/20 border border-amber-400/50 flex items-center justify-center text-amber-300 shrink-0">
                  <Gift className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-xs font-bold uppercase text-amber-300">
                    Giftcode Quà Tặng Update 7 (Tổng 600 Xu)
                  </div>
                  <div className="text-xs text-slate-300">
                    Nhập tại mục <strong>Credits</strong> để nhận ngay <strong>300 Xu</strong> mỗi mã!
                  </div>
                </div>
              </div>
              <button
                onClick={() => {
                  soundEngine.playSfx('click');
                  onGoToCredits();
                }}
                className="px-3.5 min-h-[36px] rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 shrink-0"
              >
                Nhập ngay
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {PUBLIC_UPDATE_CODES.map((entry) => {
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
                      <div className="text-[11px] font-mono-num text-amber-300 font-semibold">
                        +{entry.reward}
                      </div>
                    </div>
                    <button
                      onClick={() => handleCopy(entry.code)}
                      className="px-2.5 min-h-[34px] rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1 shrink-0"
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
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-800 bg-[#0F131F] flex justify-end">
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
