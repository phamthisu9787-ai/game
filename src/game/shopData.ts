import { AccessoryDef, AchievementDef } from './types';

export const ACCESSORIES: AccessoryDef[] = [
  {
    id: 'acc_gauntlet',
    name: 'Găng Tay Đấu Sĩ',
    category: 'weapon',
    price: 220,
    description: 'Tăng +8% Sát thương cho mọi đòn đánh và kỹ năng.',
    color: '#EF4444',
    bonuses: { damagePct: 0.08 },
  },
  {
    id: 'acc_boots',
    name: 'Giày Lướt Gió',
    category: 'boots',
    price: 180,
    description: 'Tăng +10% Tốc độ di chuyển và độ linh hoạt.',
    color: '#38BDF8',
    bonuses: { speedPct: 0.10 },
  },
  {
    id: 'acc_armor',
    name: 'Giáp Titan Nhẹ',
    category: 'armor',
    price: 240,
    description: 'Tăng +10% Chỉ số Phòng thủ, giảm sát thương nhận vào.',
    color: '#94A3B8',
    bonuses: { defensePct: 0.10 },
  },
  {
    id: 'acc_ring',
    name: 'Nhẫn Sắc Bén',
    category: 'ring',
    price: 290,
    description: 'Tăng +8% Tỷ lệ Chí mạng (Critical Rate).',
    color: '#FACC15',
    bonuses: { critRatePct: 0.08 },
  },
  {
    id: 'acc_charm',
    name: 'Bùa Thời Gian',
    category: 'charm',
    price: 320,
    description: 'Giảm 10% Thời gian hồi chiêu của cả 3 kỹ năng.',
    color: '#2DD4BF',
    bonuses: { cooldownReductionPct: 0.10 },
  },
  {
    id: 'acc_bloodgem',
    name: 'Huyết Ngọc Sinh Mệnh',
    category: 'relic',
    price: 230,
    description: 'Tăng +8% HP tối đa khi vào trận.',
    color: '#F43F5E',
    bonuses: { hpPct: 0.08 },
  },
  {
    id: 'acc_rageorb',
    name: 'Ngọc Cuồng Nộ',
    category: 'relic',
    price: 260,
    description: 'Tăng +18% Tốc độ tích Nộ khi đánh hoặc nhận đòn.',
    color: '#F97316',
    bonuses: { rageGainPct: 0.18 },
  },
  {
    id: 'acc_scarf',
    name: 'Khăn Kháng Hiệu Ứng',
    category: 'armor',
    price: 190,
    description: 'Giảm 20% thời gian bị choáng, trói và làm chậm.',
    color: '#A855F7',
    bonuses: { statusResistPct: 0.20 },
  },
];

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'ach_first_win',
    title: 'Chiến Thắng Đầu Tiên',
    description: 'Đánh bại Bot (Normal trở lên) lần đầu tiên.',
    reward: 25,
  },
  {
    id: 'ach_combo_10',
    title: 'Bậc Thầy Liên Hoàn',
    description: 'Thực hiện chuỗi Combo từ 12 hit trở lên trước Bot (Normal+).',
    reward: 35,
  },
  {
    id: 'ach_combo_20',
    title: 'Vũ Điệu Hủy Diệt',
    description: 'Thực hiện chuỗi Combo từ 22 hit trở lên trước Bot (Hard+).',
    reward: 65,
  },
  {
    id: 'ach_expert_bot',
    title: 'Thợ Săn Cao Thủ',
    description: 'Đánh bại Bot độ khó Expert trong trận BO3 hoặc BO5.',
    reward: 100,
  },
  {
    id: 'ach_collector_3',
    title: 'Nhà Sưu Tầm',
    description: 'Mở khóa ít nhất 3 nhân vật trong Shop.',
    reward: 80,
  },
  {
    id: 'ach_ten_kills',
    title: 'Đấu Sĩ Bất Bại',
    description: 'Tích lũy 50 mạng hạ gục (Kills) khi đấu với Bot.',
    reward: 55,
  },
  {
    id: 'ach_combo_35',
    title: 'Huyền Thoại Liên Hoàn',
    description: 'Thực hiện chuỗi Combo từ 35 hit trở lên trước Bot (Hard trở lên).',
    reward: 120,
  },
  {
    id: 'ach_expert_flawless',
    title: 'Vô Khuyết Tuyệt Đối',
    description: 'Thắng Bot độ khó Expert (BO3/BO5) mà không thua một round nào.',
    reward: 180,
  },
  {
    id: 'ach_clutch_comeback',
    title: 'Lật Kèo Sinh Tử',
    description: 'Thắng một trận đấu trước Bot (Hard trở lên) sau khi từng xuống dưới 10% HP.',
    reward: 150,
  },
  {
    id: 'ach_no_acc_expert',
    title: 'Tay Không Bắt Giặc',
    description: 'Đánh bại Bot Expert (BO3/BO5) mà không trang bị bất kỳ phụ kiện nào.',
    reward: 220,
  },
  {
    id: 'ach_survival_5',
    title: 'Sống Sót Khắc Nghiệt',
    description: 'Đạt ít nhất Wave 5 trong chế độ Survival (Normal trở lên).',
    reward: 140,
  },
  {
    id: 'ach_survival_10',
    title: 'Bất Tử Đấu Trường',
    description: 'Đạt ít nhất Wave 10 trong chế độ Survival (Hard trở lên).',
    reward: 300,
  },
  {
    id: 'ach_koth_master',
    title: 'Đế Vương Đỉnh Cao',
    description: 'Giành 5 chiến thắng ở chế độ King of the Hill (Normal trở lên).',
    reward: 160,
  },
  {
    id: 'ach_chaos_master',
    title: 'Chúa Tể Hỗn Loạn',
    description: 'Giành 5 chiến thắng ở chế độ Random Chaos (Hard trở lên).',
    reward: 180,
  },
  {
    id: 'ach_kills_200',
    title: 'Tử Thần Đấu Trường',
    description: 'Tích lũy 200 mạng hạ gục (Kills) khi đấu với Bot (Normal trở lên).',
    reward: 200,
  },
  {
    id: 'ach_full_roster',
    title: 'Bá Chủ Danh Sách',
    description: 'Mở khóa toàn bộ 18 đấu sĩ trong đấu trường.',
    reward: 350,
  },
  {
    id: 'ach_max_acc_10',
    title: 'Trang Bị Thần Thoại',
    description: 'Nâng cấp ít nhất 1 phụ kiện lên cấp tối đa Lv.10.',
    reward: 250,
  },
];

export const MAX_ACCESSORY_LEVEL = 10;

export function getAccessoryUpgradeCost(acc: AccessoryDef, currentLevel: number): number {
  const lvl = Math.max(1, Math.min(MAX_ACCESSORY_LEVEL, Math.floor(currentLevel)));
  const baseUpgrade = Math.round(acc.price * 0.25);
  return Math.round(baseUpgrade * Math.pow(1.25, lvl - 1));
}

export function getAccessoryBonusScale(level: number): number {
  const lvl = Math.max(1, Math.min(MAX_ACCESSORY_LEVEL, Math.floor(level)));
  return 1 + (lvl - 1) * 0.15;
}

export function formatAccessoryBonuses(acc: AccessoryDef, level: number): string {
  const scale = getAccessoryBonusScale(level);
  const parts: string[] = [];
  if (acc.bonuses.damagePct) parts.push(`+${(acc.bonuses.damagePct * scale * 100).toFixed(1)}% Sát thương`);
  if (acc.bonuses.speedPct) parts.push(`+${(acc.bonuses.speedPct * scale * 100).toFixed(1)}% Tốc độ`);
  if (acc.bonuses.defensePct) parts.push(`+${(acc.bonuses.defensePct * scale * 100).toFixed(1)}% Phòng thủ`);
  if (acc.bonuses.critRatePct) parts.push(`+${(acc.bonuses.critRatePct * scale * 100).toFixed(1)}% Chí mạng`);
  if (acc.bonuses.cooldownReductionPct) parts.push(`-${(acc.bonuses.cooldownReductionPct * scale * 100).toFixed(1)}% Hồi chiêu`);
  if (acc.bonuses.hpPct) parts.push(`+${(acc.bonuses.hpPct * scale * 100).toFixed(1)}% HP`);
  if (acc.bonuses.rageGainPct) parts.push(`+${(acc.bonuses.rageGainPct * scale * 100).toFixed(1)}% Tích Nộ`);
  if (acc.bonuses.statusResistPct) parts.push(`-${(acc.bonuses.statusResistPct * scale * 100).toFixed(1)}% Khống chế`);
  return parts.join(' · ');
}

export function getAccessoryById(id: string): AccessoryDef | undefined {
  return ACCESSORIES.find((a) => a.id === id);
}
