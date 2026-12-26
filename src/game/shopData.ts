import { AccessoryDef, AchievementDef, CharacterDef, CharacterUpgradeProgress } from './types';

export const ACCESSORIES: AccessoryDef[] = [
  {
    id: 'acc_gauntlet',
    name: 'Găng Tay Đấu Sĩ',
    category: 'weapon',
    price: 220,
    description: 'Cường hóa lực đấm cực mạnh nhưng phải đánh đổi khả năng phòng ngự.',
    strength: '+10% Sát thương mọi đòn đánh và kỹ năng',
    weakness: '-5% Phòng thủ',
    color: '#EF4444',
    bonuses: { damagePct: 0.10, defensePct: -0.05 },
  },
  {
    id: 'acc_boots',
    name: 'Giày Lướt Gió',
    category: 'boots',
    price: 180,
    description: 'Siêu linh hoạt trên đấu trường nhưng cơ thể mỏng manh hơn.',
    strength: '+12% Tốc độ di chuyển',
    weakness: '-5% HP tối đa',
    color: '#38BDF8',
    bonuses: { speedPct: 0.12, hpPct: -0.05 },
  },
  {
    id: 'acc_armor',
    name: 'Giáp Titan Nhẹ',
    category: 'armor',
    price: 240,
    description: 'Giảm sát thương nhận vào đáng kể nhưng làm giảm độ cơ động.',
    strength: '+12% Phòng thủ',
    weakness: '-5% Tốc độ di chuyển',
    color: '#94A3B8',
    bonuses: { defensePct: 0.12, speedPct: -0.05 },
  },
  {
    id: 'acc_ring',
    name: 'Nhẫn Sắc Bén',
    category: 'ring',
    price: 290,
    description: 'Đẩy cao tỷ lệ Chí mạng nhưng khiến đòn thường thiếu ổn định.',
    strength: '+10% Tỷ lệ Chí mạng',
    weakness: '-4% Sát thương cơ bản',
    color: '#FACC15',
    bonuses: { critRatePct: 0.10, damagePct: -0.04 },
  },
  {
    id: 'acc_charm',
    name: 'Bùa Thời Gian',
    category: 'charm',
    price: 320,
    description: 'Tung kỹ năng liên tục hơn nhưng giảm nhẹ uy lực đòn đánh.',
    strength: '-12% Thời gian hồi chiêu cả 3 kỹ năng',
    weakness: '-5% Sát thương tổng thể',
    color: '#2DD4BF',
    bonuses: { cooldownReductionPct: 0.12, damagePct: -0.05 },
  },
  {
    id: 'acc_bloodgem',
    name: 'Huyết Ngọc Sinh Mệnh',
    category: 'relic',
    price: 230,
    description: 'Tăng mạnh thanh máu tối đa nhưng khiến việc tích Nộ chậm hơn.',
    strength: '+10% HP tối đa',
    weakness: '-10% Tốc độ tích Nộ',
    color: '#F43F5E',
    bonuses: { hpPct: 0.10, rageGainPct: -0.10 },
  },
  {
    id: 'acc_rageorb',
    name: 'Ngọc Cuồng Nộ',
    category: 'relic',
    price: 260,
    description: 'Bùng nổ Nộ cực nhanh nhưng dễ tổn thương khi chưa bật Nộ.',
    strength: '+20% Tốc độ tích Nộ',
    weakness: '-6% Phòng thủ',
    color: '#F97316',
    bonuses: { rageGainPct: 0.20, defensePct: -0.06 },
  },
  {
    id: 'acc_scarf',
    name: 'Khăn Kháng Hiệu Ứng',
    category: 'armor',
    price: 190,
    description: 'Thoát khống chế nhanh vượt trội nhưng giảm nhẹ tỷ lệ Chí mạng.',
    strength: '-22% Thời gian bị choáng, trói và làm chậm',
    weakness: '-4% Tỷ lệ Chí mạng',
    color: '#A855F7',
    bonuses: { statusResistPct: 0.22, critRatePct: -0.04 },
  },
  {
    id: 'acc_vampiric_fang',
    name: 'Nanh Huyết Tộc',
    category: 'relic',
    price: 310,
    description: 'Bền bỉ trong giao tranh kéo dài nhưng giảm máu tối đa.',
    strength: '+8% Hút máu theo sát thương gây ra',
    weakness: '-6% HP tối đa',
    color: '#E11D48',
    bonuses: { lifestealPct: 0.08, hpPct: -0.06 },
  },
  {
    id: 'acc_feather',
    name: 'Lông Vũ Khinh Công',
    category: 'boots',
    price: 210,
    description: 'Làm chủ không chiến và Dash liên tục nhưng giảm giáp bảo vệ.',
    strength: '+14% Lực nhảy & -20% CD Dash',
    weakness: '-6% Phòng thủ',
    color: '#34D399',
    bonuses: { jumpPct: 0.14, dashCdrPct: 0.20, defensePct: -0.06 },
  },
  {
    id: 'acc_thorn_cloak',
    name: 'Áo Choàng Gai',
    category: 'armor',
    price: 270,
    description: 'Trừng phạt kẻ áp sát nhưng bộ giáp nặng làm chậm bước chân.',
    strength: 'Phản 12% sát thương & +5% HP tối đa',
    weakness: '-6% Tốc độ di chuyển',
    color: '#10B981',
    bonuses: { thornReflectPct: 0.12, hpPct: 0.05, speedPct: -0.06 },
  },
  {
    id: 'acc_crit_crown',
    name: 'Vương Miện Phá Thiên',
    category: 'weapon',
    price: 340,
    description: 'Cường hóa sát thương nổ Chí mạng nhưng giảm tốc độ hồi chiêu.',
    strength: '+28% Sát thương Chí mạng',
    weakness: '+6% Thời gian hồi chiêu',
    color: '#F59E0B',
    bonuses: { critDamagePct: 0.28, cooldownReductionPct: -0.06 },
  },
  {
    id: 'acc_spirit_core',
    name: 'Lõi Sinh Khí',
    category: 'charm',
    price: 280,
    description: 'Tái tạo sinh lực bền bỉ mỗi giây nhưng giảm sát thương bộc phát.',
    strength: '+7 HP/giây tự hồi phục',
    weakness: '-5% Sát thương tổng thể',
    color: '#60A5FA',
    bonuses: { hpRegenPerSec: 7, damagePct: -0.05 },
  },
  {
    id: 'acc_cursed_seal',
    name: 'Ấn Đoạt Sinh',
    category: 'relic',
    price: 360,
    description: 'Khắc chế mạnh các tướng hồi máu nhưng bị phản tác dụng lên giáp bản thân.',
    strength: '-38% Hồi máu & Hút máu đối thủ (4s)',
    weakness: '-6% HP tối đa',
    color: '#84CC16',
    bonuses: { antiHealPct: 0.38, hpPct: -0.06 },
  },
  {
    id: 'acc_armor_breaker',
    name: 'Mũi Khoan Phá Giáp',
    category: 'weapon',
    price: 330,
    description: 'Xuyên giáp Tanker rất hiệu quả nhưng làm chậm Dash.',
    strength: 'Xuyên 28% Giáp & +5% Sát thương',
    weakness: '+12% CD Lướt (Dash)',
    color: '#F97316',
    bonuses: { armorPiercePct: 0.28, damagePct: 0.05, dashCdrPct: -0.12 },
  },
  {
    id: 'acc_assassin_dagger',
    name: 'Dao Găm Kết Liễu',
    category: 'weapon',
    price: 380,
    description: 'Cực mạnh khi đối thủ thấp máu nhưng mất lợi thế phòng ngự.',
    strength: '+16% ST Kết Liễu (<45% HP) & +6% Chí mạng',
    weakness: '-7% Phòng thủ',
    color: '#FB7185',
    bonuses: { executeDmgPct: 0.16, critRatePct: 0.06, defensePct: -0.07 },
  },
  {
    id: 'acc_arcane_orb',
    name: 'Ngọc Khuếch Đại',
    category: 'charm',
    price: 350,
    description: 'Kỹ năng bùng nổ mạnh mẽ hơn nhưng khiến máu tối đa mỏng hơn.',
    strength: '+12% ST Kỹ Năng & -6% Hồi chiêu',
    weakness: '-7% HP tối đa',
    color: '#8B5CF6',
    bonuses: { skillDmgPct: 0.12, cooldownReductionPct: 0.06, hpPct: -0.07 },
  },
  {
    id: 'acc_war_horn',
    name: 'Tù Và Khai Cuộc',
    category: 'ring',
    price: 300,
    description: 'Lợi thế đầu round với sẵn Nộ (tối đa 40% ở Lv.10) nhưng giảm nhẹ kháng khống chế.',
    strength: '+17 Nộ đầu Round (40 Nộ ở Lv.10) & +12% Tích Nộ',
    weakness: '+10% Thời gian bị khống chế',
    color: '#FBBF24',
    bonuses: { startingRage: 17, rageGainPct: 0.12, statusResistPct: -0.10 },
  },
  {
    id: 'acc_revive_charm',
    name: 'Bùa Hộ Mệnh',
    category: 'relic',
    price: 450,
    description: 'Cho bạn thêm 1 mạng trong mỗi round! Mạng thứ 2 hồi sinh ngay với 30% máu tối đa và bất tử ngắn.',
    strength: 'Có 2 mạng / round (Hồi sinh 30% HP tối đa + 1.15s bất tử)',
    weakness: '-4% Sát thương tổng thể',
    color: '#FDE047',
    bonuses: { reviveChargesPerRound: 1, reviveHpRatio: 0.30, damagePct: -0.04 },
  },
  {
    id: 'acc_breaker_belt',
    name: 'Đai Phá Thế',
    category: 'charm',
    price: 390,
    description: 'Giúp bạn thoát combo thường xuyên hơn nhờ Burst tốn ít Nộ, đổi lại sát thương giảm nhẹ.',
    strength: 'Burst tốn ít hơn 35% Nộ (chỉ 32 Nộ / 16 Nộ khi bật Nộ)',
    weakness: '-10% Sát thương tổng thể (Burst giảm ST tương ứng)',
    color: '#38BDF8',
    bonuses: { burstCostReductionPct: 0.35, damagePct: -0.10 },
  },
  {
    id: 'acc_synergy_bond',
    name: 'Cặp Tuyệt Thế',
    category: 'ring',
    price: 420,
    description: 'Khuyến khích phối đồ sáng tạo! Đeo kèm 1 phụ kiện bất kỳ sẽ kích hoạt hiệu ứng cộng hưởng mạnh theo món còn lại.',
    strength: 'Cộng hưởng mạnh với món thứ 2 (Công / Thủ / Tốc / Hồi sinh / Phá thế)',
    weakness: 'Đeo 1 mình chỉ +4% HP & +4% Sát thương',
    color: '#C084FC',
    bonuses: { hpPct: 0.04, damagePct: 0.04, synergyBoost: 1 },
  },
];

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'ach_first_win',
    title: 'Chiến Thắng Đầu Tiên',
    description: 'Đánh bại Bot (Normal trở lên) lần đầu tiên.',
    reward: 50,
    titleRewardId: 'title_arena_veteran',
  },
  {
    id: 'ach_combo_10',
    title: 'Bậc Thầy Liên Hoàn',
    description: 'Thực hiện chuỗi Combo từ 8 hit trở lên trước Bot (Normal+).',
    reward: 55,
  },
  {
    id: 'ach_combo_20',
    title: 'Vũ Điệu Hủy Diệt',
    description: 'Thực hiện chuỗi Combo từ 14 hit trở lên trước Bot (Normal+).',
    reward: 90,
  },
  {
    id: 'ach_expert_bot',
    title: 'Thợ Săn Cao Thủ',
    description: 'Đánh bại Bot độ khó Hard hoặc Expert 1 lần.',
    reward: 130,
  },
  {
    id: 'ach_collector_3',
    title: 'Nhà Sưu Tầm',
    description: 'Mở khóa ít nhất 2 nhân vật mới trong Shop.',
    reward: 100,
  },
  {
    id: 'ach_ten_kills',
    title: 'Đấu Sĩ Bất Bại',
    description: 'Tích lũy 20 mạng hạ gục (Kills) khi đấu với Bot.',
    reward: 80,
  },
  {
    id: 'ach_combo_35',
    title: 'Huyền Thoại Liên Hoàn',
    description: 'Thực hiện chuỗi Combo từ 20 hit trở lên trước Bot (Normal+).',
    reward: 150,
  },
  {
    id: 'ach_expert_flawless',
    title: 'Vô Khuyết Tuyệt Đối',
    description: 'Thắng Bot độ khó Hard/Expert mà không thua một round nào.',
    reward: 200,
  },
  {
    id: 'ach_clutch_comeback',
    title: 'Lật Kèo Sinh Tử',
    description: 'Thắng một trận đấu trước Bot (Normal+) sau khi từng xuống dưới 20% HP.',
    reward: 150,
  },
  {
    id: 'ach_no_acc_expert',
    title: 'Tay Không Bắt Giặc',
    description: 'Đánh bại Bot Hard/Expert mà không trang bị phụ kiện nào.',
    reward: 200,
  },
  {
    id: 'ach_kills_200',
    title: 'Tử Thần Đấu Trường',
    description: 'Tích lũy 60 mạng hạ gục (Kills) khi đấu với Bot (Normal+).',
    reward: 220,
  },
  {
    id: 'ach_full_roster',
    title: 'Bá Chủ Danh Sách',
    description: 'Mở khóa từ 8 đấu sĩ trở lên trong đấu trường.',
    reward: 350,
  },
  {
    id: 'ach_max_acc_10',
    title: 'Trang Bị Cao Cấp',
    description: 'Nâng cấp ít nhất 1 phụ kiện lên từ Lv.5 trở lên.',
    reward: 200,
  },
  {
    id: 'ach_all_chars_max_lv',
    title: 'Bậc Thầy Toàn Diện',
    description: 'Nâng cấp tất cả nhân vật trong đấu trường lên cấp tối đa (Lv. Max).',
    reward: 1500,
    ticketReward: 6,
    category: 'general',
  },
  {
    id: 'ach_expert_5',
    title: 'Kẻ Thống Trị Expert',
    description: 'Đạt 3 trận thắng trước Bot độ khó Expert.',
    reward: 180,
  },
  {
    id: 'ach_expert_15',
    title: 'Huyền Thoại Expert',
    description: 'Đạt 5 trận thắng trước Bot độ khó Expert.',
    reward: 320,
  },
  {
    id: 'ach_boss_expert_win',
    title: 'Sát Thủ Boss',
    description: 'Đánh bại Boss Hắc Đế Hư Không (Normal trở lên) lần đầu tiên.',
    reward: 250,
  },
  {
    id: 'ach_boss_expert_5',
    title: 'Thợ Săn Trùm Cuối',
    description: 'Đánh bại Boss Hắc Đế Hư Không 2 lần.',
    reward: 420,
    category: 'general',
  },
  // Nhóm Kỹ Năng Cao (dễ tiếp cận hơn)
  {
    id: 'ach_exp_round_no_hit',
    title: 'Phòng Ngự Hoàn Hảo',
    description: 'Thắng 1 round ở độ khó Hard/Expert với HP còn lại trên 70%.',
    reward: 180,
    category: 'expert_perfect',
  },
  {
    id: 'ach_exp_match_no_hit',
    title: 'Bất Khả Xâm Phạm',
    description: 'Thắng 1 trận ở độ khó Hard/Expert mà không thua round nào.',
    reward: 320,
    category: 'expert_perfect',
    titleRewardId: 'title_untouchable',
  },
  {
    id: 'ach_exp_boss_no_hp',
    title: 'Kẻ Diệt Hắc Đế',
    description: 'Hạ gục Boss Hắc Đế Hư Không ở độ khó Hard hoặc Expert.',
    reward: 1200,
    ticketReward: 4,
    category: 'expert_perfect',
    titleRewardId: 'title_boss_slayer',
  },
  {
    id: 'ach_raid_team_no_death',
    title: 'Đội Hình Bất Tử',
    description: 'Hoàn thành Co-op Raid Boss Online cùng đồng đội.',
    reward: 450,
    ticketReward: 3,
    category: 'expert_perfect',
    titleRewardId: 'title_immortal_squad',
  },
  // Nhóm Lội Ngược Dòng
  {
    id: 'ach_exp_lowhp_5',
    title: 'Vực Thẳm Hồi Sinh',
    description: 'Chiến thắng trận đấu độ khó Normal+ sau khi HP từng tụt xuống ≤ 15%.',
    reward: 220,
    category: 'expert_lowhp',
    titleRewardId: 'title_death_defier',
  },
  {
    id: 'ach_exp_round_lowhp_3',
    title: 'Sợi Chỉ Ngàn Cân',
    description: 'Thắng 1 round với HP cuối round ≤ 15%.',
    reward: 180,
    category: 'expert_lowhp',
  },
  {
    id: 'ach_boss_lowhp_10',
    title: 'Nghịch Thiên Trảm Đế',
    description: 'Hạ gục Boss sau khi HP từng tụt xuống ≤ 25%.',
    reward: 260,
    category: 'expert_lowhp',
  },
  // Nhóm Bộ Sưu Tập, Gacha & Trang Trí
  {
    id: 'ach_gacha_first_legend',
    title: 'Ánh Kim Huyền Thoại',
    description: 'Sở hữu ít nhất 1 Skin bậc Legend từ Gacha.',
    reward: 280,
    ticketReward: 2,
    category: 'collection',
    titleRewardId: 'title_lucky_star',
  },
  {
    id: 'ach_gacha_legend_5',
    title: 'Nhà Buôn Ánh Kim',
    description: 'Sở hữu từ 3 Skin bậc Legend trở lên.',
    reward: 550,
    ticketReward: 4,
    category: 'collection',
  },
  {
    id: 'ach_gacha_first_mythical',
    title: 'Chạm Tới Thần Thoại',
    description: 'Sở hữu ít nhất 1 Skin bậc Mythical từ Gacha.',
    reward: 600,
    ticketReward: 5,
    category: 'collection',
  },
  {
    id: 'ach_gacha_mythical_5',
    title: 'Học Giả Thần Thoại',
    description: 'Sở hữu từ 2 Skin bậc Mythical trở lên.',
    reward: 1000,
    ticketReward: 6,
    category: 'collection',
  },
  {
    id: 'ach_all_mythical_skins',
    title: 'Chí Tôn Thần Thoại',
    description: 'Mở khóa từ 3 Skin Mythical trở lên. Thưởng: +3.000 Xu, Danh hiệu Hoa Rừng Thần Thoại & Khung độc quyền.',
    reward: 3000,
    category: 'collection',
    titleRewardId: 'title_mythical_sovereign',
    cosmeticRewardId: 'frame_mythical_exclusive',
    exclusiveReward: true,
  },
  {
    id: 'ach_cosmetic_5',
    title: 'Tín Đồ Thời Trang',
    description: 'Mở khóa 3 món trang trí trong Shop.',
    reward: 180,
    ticketReward: 1,
    category: 'collection',
    titleRewardId: 'title_storm_walker',
  },
  {
    id: 'ach_cosmetic_15',
    title: 'Bậc Thầy Trang Trí',
    description: 'Mở khóa 8 món trang trí trong Shop.',
    reward: 420,
    ticketReward: 3,
    category: 'collection',
  },
  {
    id: 'ach_all_30_cosmetics',
    title: 'Bá Chủ Trang Trí',
    description: 'Mở khóa 15 món trang trí trong Shop. Thưởng độc quyền: Hiệu Ứng Hồ Sơ Vịt Lặn.',
    reward: 500,
    category: 'collection',
    cosmeticRewardId: 'frame_duck_exclusive',
    exclusiveReward: true,
  },
  // Nhóm Chế Độ Online (Thưởng Vé Gacha)
  {
    id: 'ach_online_first_match',
    title: 'Nhập Cuộc Đấu Trường Mạng',
    description: 'Hoàn thành trận đấu Online PvP hoặc Co-op Raid đầu tiên.',
    reward: 120,
    ticketReward: 1,
    category: 'online',
    titleRewardId: 'title_raid_commander',
  },
  {
    id: 'ach_online_win_1',
    title: 'Chiến Thắng Trực Tuyến',
    description: 'Giành chiến thắng 1 trận Online PvP hoặc Co-op Raid.',
    reward: 160,
    ticketReward: 2,
    category: 'online',
  },
  {
    id: 'ach_online_matches_10',
    title: 'Chiến Binh Liên Mạng',
    description: 'Tham gia đủ 5 trận đấu Online.',
    reward: 240,
    ticketReward: 2,
    category: 'online',
  },
  {
    id: 'ach_online_win_5',
    title: 'Cao Thủ Phòng Đấu',
    description: 'Giành chiến thắng 3 trận Online.',
    reward: 300,
    ticketReward: 3,
    category: 'online',
  },
  {
    id: 'ach_online_streak_3',
    title: 'Chuỗi Thắng Rực Lửa',
    description: 'Thắng liên tiếp 2 trận Online mà không thua.',
    reward: 350,
    ticketReward: 3,
    category: 'online',
  },
  {
    id: 'ach_online_win_15',
    title: 'Độc Cô Cầu Bại Online',
    description: 'Giành chiến thắng 8 trận Online.',
    reward: 580,
    ticketReward: 5,
    category: 'online',
  },
  {
    id: 'ach_online_win_30',
    title: 'Bá Vương Đấu Trường Mạng',
    description: 'Giành chiến thắng 15 trận Online.',
    reward: 1000,
    ticketReward: 7,
    category: 'online',
  },
];

export const DEFAULT_ACCESSORY_SLOTS = 2;
export const MAX_ACCESSORY_SLOTS = 4;
export const ACCESSORY_SLOT_UPGRADE_COSTS: Record<number, number> = {
  2: 1000, // Upgrade slot 2 -> 3 costs 1,000 coins
  3: 2000, // Upgrade slot 3 -> 4 costs 2,000 coins
};

export function sanitizeAccessorySlots(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return DEFAULT_ACCESSORY_SLOTS;
  return Math.max(DEFAULT_ACCESSORY_SLOTS, Math.min(MAX_ACCESSORY_SLOTS, Math.floor(n)));
}

export function getAccessorySlotUpgradeCost(currentSlots: number): number | null {
  const safe = sanitizeAccessorySlots(currentSlots);
  if (safe >= MAX_ACCESSORY_SLOTS) return null;
  return ACCESSORY_SLOT_UPGRADE_COSTS[safe] ?? null;
}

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
  const eff = (v: number) => (v > 0 ? v * scale : v);
  const signedPct = (v: number, label: string, invert = false) => {
    const val = eff(v) * 100;
    const shown = invert ? -val : val;
    const sign = shown > 0 ? '+' : '';
    return `${sign}${shown.toFixed(1)}% ${label}`;
  };
  const parts: string[] = [];
  if (acc.bonuses.damagePct) parts.push(signedPct(acc.bonuses.damagePct, 'Sát thương'));
  if (acc.bonuses.speedPct) parts.push(signedPct(acc.bonuses.speedPct, 'Tốc độ'));
  if (acc.bonuses.defensePct) parts.push(signedPct(acc.bonuses.defensePct, 'Phòng thủ'));
  if (acc.bonuses.critRatePct) parts.push(signedPct(acc.bonuses.critRatePct, 'Chí mạng'));
  if (acc.bonuses.cooldownReductionPct) parts.push(signedPct(acc.bonuses.cooldownReductionPct, 'Hồi chiêu', true));
  if (acc.bonuses.hpPct) parts.push(signedPct(acc.bonuses.hpPct, 'HP'));
  if (acc.bonuses.rageGainPct) parts.push(signedPct(acc.bonuses.rageGainPct, 'Tích Nộ'));
  if (acc.bonuses.statusResistPct) parts.push(signedPct(acc.bonuses.statusResistPct, 'Khống chế', true));
  if (acc.bonuses.lifestealPct) parts.push(signedPct(acc.bonuses.lifestealPct, 'Hút máu'));
  if (acc.bonuses.jumpPct) parts.push(signedPct(acc.bonuses.jumpPct, 'Lực nhảy'));
  if (acc.bonuses.dashCdrPct) parts.push(signedPct(acc.bonuses.dashCdrPct, 'CD Dash', true));
  if (acc.bonuses.thornReflectPct) parts.push(`Phản ${(eff(acc.bonuses.thornReflectPct) * 100).toFixed(1)}% Sát thương`);
  if (acc.bonuses.critDamagePct) parts.push(signedPct(acc.bonuses.critDamagePct, 'Sát thương Crit'));
  if (acc.bonuses.hpRegenPerSec) parts.push(`+${(eff(acc.bonuses.hpRegenPerSec)).toFixed(1)} HP/giây`);
  if (acc.bonuses.antiHealPct) {
    const val = Math.min(0.85, eff(acc.bonuses.antiHealPct));
    parts.push(`-${(val * 100).toFixed(1)}% Hồi máu & Hút máu địch (4s)`);
  }
  if (acc.bonuses.armorPiercePct) {
    const val = Math.min(0.75, eff(acc.bonuses.armorPiercePct));
    parts.push(`Xuyên ${(val * 100).toFixed(1)}% Giáp`);
  }
  if (acc.bonuses.executeDmgPct) {
    const val = Math.min(0.45, eff(acc.bonuses.executeDmgPct));
    parts.push(`+${(val * 100).toFixed(1)}% ST Kết Liễu (<45% HP)`);
  }
  if (acc.bonuses.skillDmgPct) {
    const val = Math.min(0.35, eff(acc.bonuses.skillDmgPct));
    parts.push(`+${(val * 100).toFixed(1)}% ST Kỹ Năng`);
  }
  if (acc.bonuses.startingRage) {
    const val = Math.min(40, Math.round(eff(acc.bonuses.startingRage)));
    parts.push(`+${val} Nộ đầu Round`);
  }
  if (acc.bonuses.reviveChargesPerRound) {
    parts.push(`+${acc.bonuses.reviveChargesPerRound} mạng/round (${Math.round((acc.bonuses.reviveHpRatio || 0.3) * 100)}% HP)`);
  }
  if (acc.bonuses.burstCostReductionPct) {
    const val = Math.min(0.55, eff(acc.bonuses.burstCostReductionPct));
    parts.push(`-${Math.round(val * 100)}% Nộ Burst`);
  }
  if (acc.bonuses.synergyBoost) {
    parts.push(`Cộng hưởng khi đeo kèm món khác`);
  }
  return parts.join(' · ');
}

export interface AccessorySynergyResult {
  id: string;
  label: string;
  detail: string;
  color: string;
  damagePct?: number;
  defensePct?: number;
  hpPct?: number;
  speedPct?: number;
  critRatePct?: number;
  cooldownReductionPct?: number;
  hpRegenPerSec?: number;
  statusResistPct?: number;
  reviveHpBonus?: number;
  burstCostExtraPct?: number;
  negateDmgPenalty?: number;
}

/** Resolve active pair synergy when Cặp Tuyệt Thế (or matching pairs) are equipped together. */
export function resolveAccessorySynergy(accessoryIds: string[]): AccessorySynergyResult | null {
  if (!Array.isArray(accessoryIds) || accessoryIds.length < 2) return null;
  const hasBond = accessoryIds.includes('acc_synergy_bond');
  const other = accessoryIds.find((id) => id !== 'acc_synergy_bond');
  if (hasBond && other) {
    if (other === 'acc_revive_charm') {
      return {
        id: 'bond_revive',
        label: 'Cặp Bất Tử',
        detail: 'Hồi sinh +10% HP (40%) & +8% Giáp',
        color: '#FDE047',
        reviveHpBonus: 0.1,
        defensePct: 0.08,
      };
    }
    if (other === 'acc_breaker_belt') {
      return {
        id: 'bond_breaker',
        label: 'Cặp Phá Thế',
        detail: 'Burst giảm thêm 10% Nộ & +10% Sát thương bù trừ',
        color: '#38BDF8',
        burstCostExtraPct: 0.1,
        damagePct: 0.1,
      };
    }
    const otherDef = ACCESSORIES.find((a) => a.id === other);
    if (otherDef?.category === 'weapon' || otherDef?.category === 'ring') {
      return {
        id: 'bond_offense',
        label: 'Cặp Cuồng Công',
        detail: '+10% Sát thương & +6% Chí mạng',
        color: '#F97316',
        damagePct: 0.1,
        critRatePct: 0.06,
      };
    }
    if (otherDef?.category === 'armor' || otherDef?.category === 'relic') {
      return {
        id: 'bond_defense',
        label: 'Cặp Bất Hoại',
        detail: '+10% HP · +10% Giáp · +3 HP/s',
        color: '#22C55E',
        hpPct: 0.1,
        defensePct: 0.1,
        hpRegenPerSec: 3,
      };
    }
    return {
      id: 'bond_agile',
      label: 'Cặp Thần Tốc',
      detail: '+10% Tốc độ & -10% Hồi chiêu',
      color: '#C084FC',
      speedPct: 0.1,
      cooldownReductionPct: 0.1,
    };
  }
  return null;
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
      title: 'Hỏa Quyền Bất Diệt',
      objectives: [
        { key: 'damageDealt', label: 'Gây sát thương', target: 6000 },
        { key: 'winsHardPlus', label: 'Thắng Bot Hard+', target: 3 },
      ],
    },
    lv3: {
      title: 'Viêm Đế Mặt Trời',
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
  ryu: {
    lv2: {
      title: 'Thực Khách Khó Tính',
      objectives: [
        { key: 'skillsUsed', label: 'Dùng kỹ năng', target: 30 },
        { key: 'winsHardPlus', label: 'Thắng Bot Hard+', target: 3 },
      ],
    },
    lv3: {
      title: 'Đệ Nhất Đại Pháo Sendai',
      objectives: [
        { key: 'rageUsed', label: 'Kích hoạt Nộ', target: 8 },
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

