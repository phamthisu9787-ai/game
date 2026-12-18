import { AccessoryDef, AchievementDef, CharacterDef, CharacterUpgradeProgress } from './types';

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
  {
    id: 'acc_vampiric_fang',
    name: 'Nanh Huyết Tộc',
    category: 'relic',
    price: 310,
    description: 'Hút máu hồi phục HP theo % sát thương gây ra trên mọi đòn đánh và kỹ năng.',
    color: '#E11D48',
    bonuses: { lifestealPct: 0.07 },
  },
  {
    id: 'acc_feather',
    name: 'Lông Vũ Khinh Công',
    category: 'boots',
    price: 210,
    description: 'Tăng lực bật nhảy trên không và giảm mạnh thời gian hồi chiêu Lướt (Dash).',
    color: '#34D399',
    bonuses: { jumpPct: 0.12, dashCdrPct: 0.18 },
  },
  {
    id: 'acc_thorn_cloak',
    name: 'Áo Choàng Gai',
    category: 'armor',
    price: 270,
    description: 'Phản lại sát thương lên kẻ tấn công khi trúng đòn và tăng nhẹ HP tối đa.',
    color: '#10B981',
    bonuses: { thornReflectPct: 0.10, hpPct: 0.04 },
  },
  {
    id: 'acc_crit_crown',
    name: 'Vương Miện Phá Thiên',
    category: 'weapon',
    price: 340,
    description: 'Gia tăng uy lực chí mạng, giúp các đòn Critical gây sát thương nổ lớn hơn.',
    color: '#F59E0B',
    bonuses: { critDamagePct: 0.25 },
  },
  {
    id: 'acc_spirit_core',
    name: 'Lõi Sinh Khí',
    category: 'charm',
    price: 280,
    description: 'Tự động tái tạo sinh lực liên tục mỗi giây trong suốt trận đấu.',
    color: '#60A5FA',
    bonuses: { hpRegenPerSec: 6 },
  },
  {
    id: 'acc_cursed_seal',
    name: 'Ấn Đoạt Sinh',
    category: 'relic',
    price: 360,
    description: 'Đòn đánh và kỹ năng gây Vết Thương Sâu trong 4 giây, giảm mạnh khả năng hồi máu và hút máu của đối thủ.',
    color: '#84CC16',
    bonuses: { antiHealPct: 0.36 },
  },
  {
    id: 'acc_armor_breaker',
    name: 'Mũi Khoan Phá Giáp',
    category: 'weapon',
    price: 330,
    description: 'Xuyên thủng một phần giáp phòng thủ của đối thủ và tăng nhẹ sát thương đầu ra.',
    color: '#F97316',
    bonuses: { armorPiercePct: 0.25, damagePct: 0.04 },
  },
  {
    id: 'acc_assassin_dagger',
    name: 'Dao Găm Kết Liễu',
    category: 'weapon',
    price: 380,
    description: 'Gây thêm sát thương kết liễu khi mục tiêu dưới 45% HP kèm tỷ lệ Chí mạng.',
    color: '#FB7185',
    bonuses: { executeDmgPct: 0.14, critRatePct: 0.05 },
  },
  {
    id: 'acc_arcane_orb',
    name: 'Ngọc Khuếch Đại',
    category: 'charm',
    price: 350,
    description: 'Cường hóa sát thương của toàn bộ kỹ năng và giảm nhẹ thời gian hồi chiêu.',
    color: '#8B5CF6',
    bonuses: { skillDmgPct: 0.10, cooldownReductionPct: 0.05 },
  },
  {
    id: 'acc_war_horn',
    name: 'Tù Và Khai Cuộc',
    category: 'ring',
    price: 300,
    description: 'Khởi đầu mỗi Round với lượng Nộ tích sẵn và tăng tốc độ tích Nộ.',
    color: '#FBBF24',
    bonuses: { startingRage: 25, rageGainPct: 0.10 },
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
    id: 'ach_kills_200',
    title: 'Tử Thần Đấu Trường',
    description: 'Tích lũy 200 mạng hạ gục (Kills) khi đấu với Bot (Normal trở lên).',
    reward: 200,
  },
  {
    id: 'ach_full_roster',
    title: 'Bá Chủ Danh Sách',
    description: 'Mở khóa toàn bộ các đấu sĩ trong đấu trường.',
    reward: 350,
  },
  {
    id: 'ach_max_acc_10',
    title: 'Trang Bị Thần Thoại',
    description: 'Nâng cấp ít nhất 1 phụ kiện lên cấp tối đa Lv.10.',
    reward: 250,
  },
  {
    id: 'ach_expert_5',
    title: 'Kẻ Thống Trị Expert',
    description: 'Đạt 5 trận thắng trước Bot độ khó Expert.',
    reward: 150,
  },
  {
    id: 'ach_expert_15',
    title: 'Huyền Thoại Expert',
    description: 'Đạt 15 trận thắng trước Bot độ khó Expert.',
    reward: 320,
  },
  {
    id: 'ach_boss_expert_win',
    title: 'Sát Thủ Boss Expert',
    description: 'Đánh bại Boss độ khó Expert lần đầu tiên.',
    reward: 220,
  },
  {
    id: 'ach_boss_expert_5',
    title: 'Thợ Săn Trùm Cuối',
    description: 'Đánh bại Boss độ khó Expert 5 lần.',
    reward: 450,
    category: 'general',
  },
  // Nhóm Hoàn hảo (Expert)
  {
    id: 'ach_exp_round_no_hit',
    title: 'Hoàn Hảo Tuyệt Đối',
    description: 'Thắng 1 round ở độ khó Expert mà không bị trúng đòn nào.',
    reward: 180,
    category: 'expert_perfect',
  },
  {
    id: 'ach_exp_match_no_hit',
    title: 'Bất Khả Xâm Phạm',
    description: 'Thắng trọn trận đấu độ khó Expert mà không bị trúng bất kỳ đòn nào.',
    reward: 360,
    category: 'expert_perfect',
    titleRewardId: 'title_untouchable',
  },
  {
    id: 'ach_exp_boss_no_hp',
    title: 'Kẻ Diệt Hắc Đế Hoàn Mỹ',
    description: 'Hạ gục Boss Hắc Đế Hư Không ở độ khó Expert mà không mất máu.',
    reward: 420,
    category: 'expert_perfect',
    titleRewardId: 'title_boss_slayer',
  },
  {
    id: 'ach_raid_team_no_death',
    title: 'Đội Hình Bất Tử',
    description: 'Hoàn thành Co-op Raid Boss Online mà cả đội không có thành viên nào gục chết.',
    reward: 450,
    category: 'expert_perfect',
    titleRewardId: 'title_immortal_squad',
  },
  // Nhóm Máu thấp (Expert)
  {
    id: 'ach_exp_lowhp_5',
    title: 'Vực Thẳm Hồi Sinh',
    description: 'Chiến thắng trận đấu độ khó Expert sau khi HP từng tụt xuống ≤ 5%.',
    reward: 240,
    category: 'expert_lowhp',
    titleRewardId: 'title_death_defier',
  },
  {
    id: 'ach_exp_round_lowhp_3',
    title: 'Sợi Chỉ Ngàn Cân',
    description: 'Thắng 1 round độ khó Expert với HP cuối round ≤ 3%.',
    reward: 220,
    category: 'expert_lowhp',
  },
  {
    id: 'ach_boss_lowhp_10',
    title: 'Nghịch Thiên Trảm Đế',
    description: 'Hạ gục Boss sau khi HP từng tụt xuống ≤ 10%.',
    reward: 280,
    category: 'expert_lowhp',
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
  if (acc.bonuses.lifestealPct) parts.push(`+${(acc.bonuses.lifestealPct * scale * 100).toFixed(1)}% Hút máu`);
  if (acc.bonuses.jumpPct) parts.push(`+${(acc.bonuses.jumpPct * scale * 100).toFixed(1)}% Lực nhảy`);
  if (acc.bonuses.dashCdrPct) parts.push(`-${(acc.bonuses.dashCdrPct * scale * 100).toFixed(1)}% CD Dash`);
  if (acc.bonuses.thornReflectPct) parts.push(`Phản ${(acc.bonuses.thornReflectPct * scale * 100).toFixed(1)}% Sát thương`);
  if (acc.bonuses.critDamagePct) parts.push(`+${(acc.bonuses.critDamagePct * scale * 100).toFixed(1)}% Sát thương Crit`);
  if (acc.bonuses.hpRegenPerSec) parts.push(`+${(acc.bonuses.hpRegenPerSec * scale).toFixed(1)} HP/giây`);
  if (acc.bonuses.antiHealPct) {
    const val = Math.min(0.85, acc.bonuses.antiHealPct * scale);
    parts.push(`-${(val * 100).toFixed(1)}% Hồi máu & Hút máu địch (4s)`);
  }
  if (acc.bonuses.armorPiercePct) {
    const val = Math.min(0.75, acc.bonuses.armorPiercePct * scale);
    parts.push(`Xuyên ${(val * 100).toFixed(1)}% Giáp`);
  }
  if (acc.bonuses.executeDmgPct) {
    const val = Math.min(0.45, acc.bonuses.executeDmgPct * scale);
    parts.push(`+${(val * 100).toFixed(1)}% ST Kết Liễu (<45% HP)`);
  }
  if (acc.bonuses.skillDmgPct) {
    const val = Math.min(0.35, acc.bonuses.skillDmgPct * scale);
    parts.push(`+${(val * 100).toFixed(1)}% ST Kỹ Năng`);
  }
  if (acc.bonuses.startingRage) {
    const val = Math.min(85, Math.round(acc.bonuses.startingRage * scale));
    parts.push(`+${val} Nộ đầu Round`);
  }
  return parts.join(' · ');
}

export function getAccessoryById(id: string): AccessoryDef | undefined {
  return ACCESSORIES.find((a) => a.id === id);
}

export const MAX_CHARACTER_LEVEL = 3;

export function getCharacterUpgradeCost(char: CharacterDef, currentLevel: number): number {
  const lvl = Math.max(1, Math.min(MAX_CHARACTER_LEVEL, Math.floor(currentLevel)));
  const basePrice = char.price > 0 ? char.price : 360;
  return lvl <= 1 ? Math.round(basePrice * 0.55) : Math.round(basePrice * 0.95);
}

export function getCharacterLevelScale(level: number): {
  hpMult: number;
  dmgMult: number;
  defMult: number;
  spdMult: number;
} {
  const lvl = Math.max(1, Math.min(MAX_CHARACTER_LEVEL, Math.floor(level || 1)));
  if (lvl === 2) {
    return { hpMult: 1.12, dmgMult: 1.12, defMult: 1.06, spdMult: 1.04 };
  }
  if (lvl >= 3) {
    return { hpMult: 1.25, dmgMult: 1.25, defMult: 1.12, spdMult: 1.08 };
  }
  return { hpMult: 1, dmgMult: 1, defMult: 1, spdMult: 1 };
}

export interface UpgradeMissionObjective {
  key: keyof CharacterUpgradeProgress;
  label: string;
  target: number;
}

export interface CharacterUpgradeMission {
  title: string;
  objectives: UpgradeMissionObjective[];
}

export const EMPTY_CHARACTER_UPGRADE_PROGRESS: CharacterUpgradeProgress = {
  winsNormalPlus: 0,
  winsHardPlus: 0,
  winsExpert: 0,
  kills: 0,
  damageDealt: 0,
  skillsUsed: 0,
  rageUsed: 0,
  bestCombo: 0,
  critsLanded: 0,
  blocksLanded: 0,
  flawlessHardPlus: 0,
  bossWins: 0,
};

const CHARACTER_UPGRADE_MISSIONS: Record<string, { lv2: CharacterUpgradeMission; lv3: CharacterUpgradeMission }> = {
  doraemon: {
    lv2: {
      title: 'Thử Thách Bảo Bối',
      objectives: [
        { key: 'skillsUsed', label: 'Dùng kỹ năng', target: 25 },
        { key: 'winsHardPlus', label: 'Thắng Bot Hard+', target: 3 },
      ],
    },
    lv3: {
      title: 'Kiệt Tác Thế Kỷ 22',
      objectives: [
        { key: 'bossWins', label: 'Thắng Đấu Boss', target: 2 },
        { key: 'damageDealt', label: 'Gây sát thương', target: 12000 },
      ],
    },
  },
  baoc: {
    lv2: {
      title: 'Bức Tường Thép',
      objectives: [
        { key: 'blocksLanded', label: 'Đỡ đòn (Block)', target: 15 },
        { key: 'winsHardPlus', label: 'Thắng Bot Hard+', target: 3 },
      ],
    },
    lv3: {
      title: 'Tanker Bất Tử',
      objectives: [
        { key: 'blocksLanded', label: 'Đỡ đòn (Block)', target: 35 },
        { key: 'winsExpert', label: 'Thắng Bot Expert', target: 3 },
      ],
    },
  },
  ninja: {
    lv2: {
      title: 'Ảnh Thuật Liên Hoàn',
      objectives: [
        { key: 'bestCombo', label: 'Đạt Combo cao nhất', target: 14 },
        { key: 'kills', label: 'Hạ gục đối thủ', target: 12 },
      ],
    },
    lv3: {
      title: 'Ám Sát Tuyệt Đối',
      objectives: [
        { key: 'critsLanded', label: 'Đòn Chí mạng', target: 35 },
        { key: 'winsExpert', label: 'Thắng Bot Expert', target: 3 },
      ],
    },
  },
  bo_chien_binh: {
    lv2: {
      title: 'Cơn Thịnh Nộ Đồng Cỏ',
      objectives: [
        { key: 'rageUsed', label: 'Kích hoạt Nộ', target: 4 },
        { key: 'winsHardPlus', label: 'Thắng Bot Hard+', target: 3 },
      ],
    },
    lv3: {
      title: 'Chiến Thần Sữa Tươi',
      objectives: [
        { key: 'rageUsed', label: 'Kích hoạt Nộ', target: 10 },
        { key: 'winsExpert', label: 'Thắng Bot Expert', target: 3 },
      ],
    },
  },
  mahoraga: {
    lv2: {
      title: 'Vòng Quay Thích Nghi',
      objectives: [
        { key: 'bestCombo', label: 'Đạt Combo cao nhất', target: 15 },
        { key: 'winsHardPlus', label: 'Thắng Bot Hard+', target: 3 },
      ],
    },
    lv3: {
      title: 'Bát Ác Kiếm Thần Tướng',
      objectives: [
        { key: 'bossWins', label: 'Thắng Đấu Boss', target: 2 },
        { key: 'winsExpert', label: 'Thắng Bot Expert', target: 3 },
      ],
    },
  },
  steve: {
    lv2: {
      title: 'Thợ Mỏ Sinh Tồn',
      objectives: [
        { key: 'blocksLanded', label: 'Đỡ đòn (Block)', target: 15 },
        { key: 'kills', label: 'Hạ gục đối thủ', target: 12 },
      ],
    },
    lv3: {
      title: 'Huyền Thoại Kim Cương',
      objectives: [
        { key: 'flawlessHardPlus', label: 'Thắng Áp Đảo (Hard+ BO3+)', target: 1 },
        { key: 'winsExpert', label: 'Thắng Bot Expert', target: 3 },
      ],
    },
  },
  pyra: {
    lv2: {
      title: 'Ngọn Lửa Bất Diệt',
      objectives: [
        { key: 'damageDealt', label: 'Gây sát thương', target: 6000 },
        { key: 'winsHardPlus', label: 'Thắng Bot Hard+', target: 3 },
      ],
    },
    lv3: {
      title: 'Hỏa Thần Tận Thế',
      objectives: [
        { key: 'rageUsed', label: 'Kích hoạt Nộ', target: 10 },
        { key: 'damageDealt', label: 'Gây sát thương', target: 18000 },
      ],
    },
  },
  glacius: {
    lv2: {
      title: 'Băng Sương Ngưng Đọng',
      objectives: [
        { key: 'skillsUsed', label: 'Dùng kỹ năng', target: 25 },
        { key: 'winsHardPlus', label: 'Thắng Bot Hard+', target: 3 },
      ],
    },
    lv3: {
      title: 'Kỷ Băng Hà Cực Đại',
      objectives: [
        { key: 'damageDealt', label: 'Gây sát thương', target: 18000 },
        { key: 'winsExpert', label: 'Thắng Bot Expert', target: 3 },
      ],
    },
  },
  volt: {
    lv2: {
      title: 'Tia Chớp Chú Lực',
      objectives: [
        { key: 'bestCombo', label: 'Đạt Combo cao nhất', target: 14 },
        { key: 'rageUsed', label: 'Kích hoạt Nộ', target: 4 },
      ],
    },
    lv3: {
      title: 'Thần Sấm Bách Phát',
      objectives: [
        { key: 'rageUsed', label: 'Kích hoạt Nộ', target: 10 },
        { key: 'winsExpert', label: 'Thắng Bot Expert', target: 3 },
      ],
    },
  },
  seraphina: {
    lv2: {
      title: 'Ánh Sáng Thiên Sứ',
      objectives: [
        { key: 'skillsUsed', label: 'Dùng kỹ năng', target: 25 },
        { key: 'winsHardPlus', label: 'Thắng Bot Hard+', target: 3 },
      ],
    },
    lv3: {
      title: 'Nấc Thang Tối Thượng',
      objectives: [
        { key: 'rageUsed', label: 'Kích hoạt Nộ', target: 10 },
        { key: 'winsExpert', label: 'Thắng Bot Expert', target: 3 },
      ],
    },
  },
  graviton: {
    lv2: {
      title: 'Từ Trường Hủy Diệt',
      objectives: [
        { key: 'skillsUsed', label: 'Dùng kỹ năng', target: 25 },
        { key: 'bestCombo', label: 'Đạt Combo cao nhất', target: 14 },
      ],
    },
    lv3: {
      title: 'Chúa Tể Hố Đen',
      objectives: [
        { key: 'skillsUsed', label: 'Dùng kỹ năng', target: 60 },
        { key: 'winsExpert', label: 'Thắng Bot Expert', target: 3 },
      ],
    },
  },
  boomer: {
    lv2: {
      title: 'Hỏa Lực Phá Hủy',
      objectives: [
        { key: 'damageDealt', label: 'Gây sát thương', target: 6500 },
        { key: 'kills', label: 'Hạ gục đối thủ', target: 12 },
      ],
    },
    lv3: {
      title: 'Mưa Tên Lửa Tối Cao',
      objectives: [
        { key: 'bossWins', label: 'Thắng Đấu Boss', target: 2 },
        { key: 'damageDealt', label: 'Gây sát thương', target: 18000 },
      ],
    },
  },
  chronos: {
    lv2: {
      title: 'Pháp Sư Thời Không',
      objectives: [
        { key: 'skillsUsed', label: 'Dùng kỹ năng', target: 30 },
        { key: 'winsHardPlus', label: 'Thắng Bot Hard+', target: 3 },
      ],
    },
    lv3: {
      title: 'Bậc Thầy Đa Vũ Trụ',
      objectives: [
        { key: 'bestCombo', label: 'Đạt Combo cao nhất', target: 20 },
        { key: 'winsExpert', label: 'Thắng Bot Expert', target: 3 },
      ],
    },
  },
  kensei: {
    lv2: {
      title: 'Hơi Thở Của Nước',
      objectives: [
        { key: 'critsLanded', label: 'Đòn Chí mạng', target: 18 },
        { key: 'bestCombo', label: 'Đạt Combo cao nhất', target: 14 },
      ],
    },
    lv3: {
      title: 'Hỏa Thần Thần Lạc',
      objectives: [
        { key: 'critsLanded', label: 'Đòn Chí mạng', target: 45 },
        { key: 'winsExpert', label: 'Thắng Bot Expert', target: 3 },
      ],
    },
  },
  chef_bun_bo: {
    lv2: {
      title: 'Bếp Trưởng Lửa Hồng',
      objectives: [
        { key: 'bestCombo', label: 'Đạt Combo cao nhất', target: 12 },
        { key: 'kills', label: 'Hạ gục đối thủ', target: 12 },
      ],
    },
    lv3: {
      title: 'Đệ Nhất Bún Bò',
      objectives: [
        { key: 'critsLanded', label: 'Đòn Chí mạng', target: 35 },
        { key: 'winsExpert', label: 'Thắng Bot Expert', target: 3 },
      ],
    },
  },
  gojo: {
    lv2: {
      title: 'Lục Nhãn Thức Tỉnh',
      objectives: [
        { key: 'rageUsed', label: 'Kích hoạt Nộ', target: 5 },
        { key: 'winsHardPlus', label: 'Thắng Bot Hard+', target: 3 },
      ],
    },
    lv3: {
      title: 'Kẻ Mạnh Nhất',
      objectives: [
        { key: 'bossWins', label: 'Thắng Đấu Boss', target: 2 },
        { key: 'winsExpert', label: 'Thắng Bot Expert', target: 4 },
      ],
    },
  },
  sukuna: {
    lv2: {
      title: 'Ngón Tay Nguyền Vương',
      objectives: [
        { key: 'kills', label: 'Hạ gục đối thủ', target: 15 },
        { key: 'bestCombo', label: 'Đạt Combo cao nhất', target: 15 },
      ],
    },
    lv3: {
      title: 'Phục Ma Ngự Trù Tử',
      objectives: [
        { key: 'bossWins', label: 'Thắng Đấu Boss', target: 2 },
        { key: 'winsExpert', label: 'Thắng Bot Expert', target: 4 },
      ],
    },
  },
  megumi: {
    lv2: {
      title: 'Thập Chủng Ảnh Pháp',
      objectives: [
        { key: 'rageUsed', label: 'Kích hoạt Nộ', target: 5 },
        { key: 'skillsUsed', label: 'Dùng kỹ năng', target: 30 },
      ],
    },
    lv3: {
      title: 'Ám Dữ Đình Viên',
      objectives: [
        { key: 'rageUsed', label: 'Kích hoạt Nộ', target: 12 },
        { key: 'winsExpert', label: 'Thắng Bot Expert', target: 3 },
      ],
    },
  },
  xi_beo: {
    lv2: {
      title: 'Trọng Lượng Áp Đảo',
      objectives: [
        { key: 'blocksLanded', label: 'Đỡ đòn (Block)', target: 15 },
        { key: 'damageDealt', label: 'Gây sát thương', target: 6000 },
      ],
    },
    lv3: {
      title: 'Đệ Nhất Khổng Lồ',
      objectives: [
        { key: 'kills', label: 'Hạ gục đối thủ', target: 25 },
        { key: 'winsExpert', label: 'Thắng Bot Expert', target: 3 },
      ],
    },
  },
  goat: {
    lv2: {
      title: 'Thủ Lĩnh Đàn Dê',
      objectives: [
        { key: 'bestCombo', label: 'Đạt Combo cao nhất', target: 14 },
        { key: 'winsHardPlus', label: 'Thắng Bot Hard+', target: 3 },
      ],
    },
    lv3: {
      title: 'G.O.A.T Đấu Trường',
      objectives: [
        { key: 'damageDealt', label: 'Gây sát thương', target: 16000 },
        { key: 'winsExpert', label: 'Thắng Bot Expert', target: 3 },
      ],
    },
  },
  banana_guy: {
    lv2: {
      title: 'Nải Chuối Vàng',
      objectives: [
        { key: 'skillsUsed', label: 'Dùng kỹ năng', target: 25 },
        { key: 'rageUsed', label: 'Kích hoạt Nộ', target: 4 },
      ],
    },
    lv3: {
      title: 'Chiến Thần Sữa Chuối',
      objectives: [
        { key: 'bestCombo', label: 'Đạt Combo cao nhất', target: 18 },
        { key: 'winsExpert', label: 'Thắng Bot Expert', target: 3 },
      ],
    },
  },
  binh_tubi: {
    lv2: {
      title: 'Thích Nghi Giai Đoạn 1',
      objectives: [
        { key: 'bestCombo', label: 'Đạt Combo cao nhất', target: 14 },
        { key: 'winsHardPlus', label: 'Thắng Bot Hard+', target: 3 },
      ],
    },
    lv3: {
      title: 'Hủy Diệt Toàn Diện',
      objectives: [
        { key: 'rageUsed', label: 'Kích hoạt Nộ', target: 10 },
        { key: 'winsExpert', label: 'Thắng Bot Expert', target: 3 },
      ],
    },
  },
  chou: {
    lv2: {
      title: 'Nguyệt Ảnh Sơ Khai',
      objectives: [
        { key: 'skillsUsed', label: 'Dùng kỹ năng', target: 25 },
        { key: 'critsLanded', label: 'Đòn Chí mạng', target: 20 },
      ],
    },
    lv3: {
      title: 'Thượng Huyền Quái Vật',
      objectives: [
        { key: 'bestCombo', label: 'Đạt Combo cao nhất', target: 18 },
        { key: 'winsExpert', label: 'Thắng Bot Expert', target: 3 },
      ],
    },
  },
  goku: {
    lv2: {
      title: 'Bản Năng Chiến Binh',
      objectives: [
        { key: 'damageDealt', label: 'Gây sát thương', target: 6500 },
        { key: 'winsHardPlus', label: 'Thắng Bot Hard+', target: 3 },
      ],
    },
    lv3: {
      title: 'Khỉ Đột Hủy Diệt',
      objectives: [
        { key: 'rageUsed', label: 'Kích hoạt Nộ', target: 10 },
        { key: 'winsExpert', label: 'Thắng Bot Expert', target: 3 },
      ],
    },
  },
};

export function getCharacterUpgradeMission(
  charId: string,
  currentLevel: number
): CharacterUpgradeMission | null {
  if (currentLevel >= MAX_CHARACTER_LEVEL) return null;
  const entry = CHARACTER_UPGRADE_MISSIONS[charId];
  if (entry) {
    return currentLevel <= 1 ? entry.lv2 : entry.lv3;
  }
  return currentLevel <= 1
    ? {
        title: 'Thử Thách Chiến Binh',
        objectives: [
          { key: 'winsHardPlus', label: 'Thắng Bot Hard+', target: 3 },
          { key: 'kills', label: 'Hạ gục đối thủ', target: 12 },
        ],
      }
    : {
        title: 'Thử Thách Tinh Anh',
        objectives: [
          { key: 'winsExpert', label: 'Thắng Bot Expert', target: 3 },
          { key: 'damageDealt', label: 'Gây sát thương', target: 15000 },
        ],
      };
}

export function getCharacterUpgradeMissionProgress(
  charId: string,
  currentLevel: number,
  progress?: CharacterUpgradeProgress
): {
  mission: CharacterUpgradeMission | null;
  rows: { label: string; current: number; target: number; done: boolean }[];
  completed: boolean;
} {
  const mission = getCharacterUpgradeMission(charId, currentLevel);
  if (!mission) {
    return { mission: null, rows: [], completed: true };
  }
  const p = progress || EMPTY_CHARACTER_UPGRADE_PROGRESS;
  const rows = mission.objectives.map((obj) => {
    const raw = Math.max(0, Math.floor(p[obj.key] || 0));
    return {
      label: obj.label,
      current: Math.min(obj.target, raw),
      target: obj.target,
      done: raw >= obj.target,
    };
  });
  return {
    mission,
    rows,
    completed: rows.every((r) => r.done),
  };
}

export function isCharacterUpgradeMissionComplete(
  charId: string,
  currentLevel: number,
  progress?: CharacterUpgradeProgress
): boolean {
  return getCharacterUpgradeMissionProgress(charId, currentLevel, progress).completed;
}

export const REQUIRED_EXPERT_WINS_TO_UNLOCK = 5;

export function getExpertWinsForChar(
  expertWinsByChar: Record<string, number> | undefined,
  charId: string
): number {
  if (!expertWinsByChar) return 0;
  return Math.max(0, Math.floor(expertWinsByChar[charId] || 0));
}

export function hasAffordableCharacter(
  coins: number,
  unlockedCharacters: string[],
  characters: CharacterDef[],
  expertWinsByChar: Record<string, number> = {}
): boolean {
  return characters.some(
    (c) =>
      !unlockedCharacters.includes(c.id) &&
      c.price > 0 &&
      coins >= c.price &&
      getExpertWinsForChar(expertWinsByChar, c.id) >= REQUIRED_EXPERT_WINS_TO_UNLOCK
  );
}

export function hasAffordableAccessory(
  coins: number,
  unlockedAccessories: string[]
): boolean {
  return ACCESSORIES.some(
    (a) => !unlockedAccessories.includes(a.id) && coins >= a.price
  );
}

