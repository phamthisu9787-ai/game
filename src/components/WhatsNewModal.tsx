import React, { useState } from 'react';
import { X, Sparkles, Gift, Copy, Check, ArrowRight } from 'lucide-react';
import { soundEngine } from '../game/audio';

interface WhatsNewModalProps {
  onClose: () => void;
  onGoToCredits: () => void;
}

const UPDATE_ITEMS = [
  {
    badge: 'NHÂN VẬT MỚI',
    badgeClass: 'bg-yellow-500/20 border-yellow-400/50 text-yellow-300',
    title: 'Banana Guy — Chiến Thần Vỏ Chuối',
    details: [
      'Nội tại: Mỗi 10 giây tự đặt 1 vỏ chuối trên sàn, kẻ địch dẫm vào bị làm choáng.',
      'Chiêu 1: Cúi đầu bắn đạn quả chuối (thân chỉ còn vỏ chuối cho đến khi hồi chiêu 1).',
      'Chiêu 2: Hóa quả cầu chuối lăn tới phát nổ tung tóe (lăn trượt đâm cuối map mất 100 máu).',
      'Chiêu 3: Hóa chuối xanh không tách vỏ trong 4 giây, khóa 2 chiêu còn lại nhưng giảm 70% sát thương nhận vào.',
      'Nộ: Chiêu 1 hóa 1 Nải Chuối 8 quả (khóa đến hết Nộ); Chiêu 2 bắn hết 8 quả chuối hoặc bắn Laser Sữa Chuối Lắc nếu chưa hóa nải; Chiêu 3 tạo Giáp Vỏ Chuối phản choáng & đẩy lùi kẻ địch tấn công.',
    ],
  },
  {
    badge: 'TÍNH NĂNG MỚI',
    badgeClass: 'bg-sky-500/20 border-sky-400/50 text-sky-300',
    title: 'Đọ Laser Chuối vs Beam Sữa (Bò Chiến Binh)',
    details: [
      'Khi Banana Guy bắn Laser Sữa Chuối Lắc và Bò Chiến Binh bắn Beam Sữa chênh lệch tối đa 0.3 giây, cùng ở mặt đất hoặc chênh lệch độ cao Y tối đa 100 pixel, hai luồng tia sẽ đọ sức trực tiếp.',
      'Xác suất thắng mỗi bên là 40% (20% hòa nổ triệt tiêu cả hai tia).',
    ],
  },
  {
    badge: 'CHẾ ĐỘ MỚI',
    badgeClass: 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300',
    title: 'Chế độ Luyện Tập (Practice Mode)',
    details: [
      'Sàn đấu trống hoàn toàn không có platform, đối thủ Dummy 4.000 HP tự hồi đầy máu sau 2.5 giây không nhận đòn.',
      'Tích hợp nút Reset Dummy và Max Nộ / 0 CD ngay trên màn hình để luyện combo.',
    ],
  },
  {
    badge: 'PHỤ KIỆN MỚI',
    badgeClass: 'bg-purple-500/20 border-purple-400/50 text-purple-300',
    title: '5 Phụ Kiện Mới Trong Cửa Hàng',
    details: [
      'Ấn Đoạt Sinh: Đòn đánh và kỹ năng gây Vết Thương Sâu trong 4 giây, giảm mạnh khả năng hồi phục của đối thủ.',
      'Cùng 4 phụ kiện mới: Mũi Khoan Phá Giáp (xuyên giáp), Dao Găm Kết Liễu (tăng sát thương mục tiêu máu thấp), Ngọc Khuếch Đại (+% sát thương kỹ năng) và Tù Và Khai Cuộc (tăng % Nộ khởi đầu).',
    ],
  },
  {
    badge: 'LÀM LẠI KỸ NĂNG',
    badgeClass: 'bg-cyan-500/20 border-cyan-400/50 text-cyan-300',
    title: 'Nâng Cấp Kashimo & Megumi (Chimera Shadow Garden)',
    details: [
      'Kashimo: Miễn nhiễm hoàn toàn với sát thương & choáng từ Sấm Sét (Điện). Chiêu 1 đổi thành Tia Điện Bách Phát tự động truy đuổi bách phát bách trúng.',
      'Megumi: Tên Nộ đổi thành Chimera Shadow Garden và sở hữu bộ 3 Thức Thần Nộ độc quyền (trạng thái thường vẫn dùng Thoát Thỏ, Hàm Mô, Nue):',
      '• C1 (Nộ) — Mãn Tượng: Triệu hồi voi khổng lồ rơi từ trên trời đè bẹp đối phương, phá được platform và gây Choáng 2 giây.',
      '• C2 (Nộ) — Đại Xà: Triệu hồi rắn khổng lồ lao tới ngoạm chặt rồi quăng ném đối thủ đi chỗ khác.',
      '• C3 (Nộ) — Oán Ngưu: Triệu hồi trâu húc thẳng theo đường thẳng, lao quãng đường càng xa sát thương càng mạnh.',
    ],
  },
  {
    badge: 'CÂN BẰNG & CỘNG ĐỒNG',
    badgeClass: 'bg-amber-500/20 border-amber-400/50 text-amber-300',
    title: 'Điều chỉnh Gameplay & Nhóm Zalo Cộng Đồng',
    details: [
      'Thời gian tích Beam Sữa của Bò Chiến Binh giảm từ 3 giây xuống còn 2 giây.',
      'Điều chỉnh tốc độ tích % Nộ trong trận còn 1/2 so với bản gốc (dễ tích gấp đôi bản Update 5 đầu) để Nộ cân bằng và dễ kích hoạt hơn.',
      'Thêm nút Tham gia nhóm cộng đồng ngay! trong mục Credits & Guide.',
    ],
  },
];

export const WhatsNewModal: React.FC<WhatsNewModalProps> = ({ onClose, onGoToCredits }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    soundEngine.playSfx('click');
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText('UPDATE 5').catch(() => {});
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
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
                BẢN CẬP NHẬT UPDATE 5 · FRX ARENA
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
          <div className="bg-gradient-to-r from-amber-500/15 via-orange-500/10 to-amber-500/15 border border-amber-400/50 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-amber-500/20 border border-amber-400/50 flex items-center justify-center text-amber-300 shrink-0">
                <Gift className="w-5 h-5" />
              </div>
              <div className="space-y-0.5">
                <div className="text-xs font-bold uppercase text-amber-300">
                  Giftcode Quà Tặng Update 5 (+300 Xu)
                </div>
                <div className="text-xs text-slate-300">
                  Nhập mã{' '}
                  <strong className="font-mono-num text-white bg-slate-900 px-2 py-0.5 rounded border border-amber-400/40">
                    UPDATE 5
                  </strong>{' '}
                  tại mục <strong>Credits</strong> để nhận ngay <strong>300 Xu</strong>!
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={handleCopy}
                className="px-3 min-h-[38px] rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Đã chép' : 'Copy mã'}
              </button>
              <button
                onClick={() => {
                  soundEngine.playSfx('click');
                  onGoToCredits();
                }}
                className="px-3.5 min-h-[38px] rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5"
              >
                Nhập ngay
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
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
