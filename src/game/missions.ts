import { MatchResult, MissionDef, MissionFrequency, MissionState } from './types';

interface MissionTemplate {
  typeId: string;
  title: string;
  dailyTarget: number;
  weeklyTarget: number;
  dailyReward: number; // thường 25..100 (nhiệm vụ khó 200..500)
  weeklyReward: number; // thường 110..420 (nhiệm vụ khó 200..500)
  dailyTickets?: number;
  weeklyTickets?: number;
  mode: 'add' | 'max';
  buildDescription: (target: number, freq: MissionFrequency) => string;
  evaluate: (result: MatchResult, isWin: boolean) => number;
}

const CHAR_MASTERY_DEFS: { id: string; name: string; title: string }[] = [
  { id: 'doraemon', name: 'Doraemon', title: 'Bảo Bối Thế Kỷ 22' },
  { id: 'baoc', name: 'Bão C', title: 'Nắm Đấm Rực Cháy' },
  { id: 'ninja', name: 'Ninja', title: 'Ảnh Sát Nhẫn Giả' },
  { id: 'bo_chien_binh', name: 'Bò Chiến Binh', title: 'Cơn Thịnh Nộ Đồng Cỏ' },
  { id: 'mahoraga', name: 'Mahoraga', title: 'Bánh Xe Thích Nghi' },
  { id: 'pyra', name: 'Pyra', title: 'Ngọn Lửa Phượng Hoàng' },
  { id: 'glacius', name: 'Uraume', title: 'Tinh Tú Băng Ngưng · JJK' },
  { id: 'volt', name: 'Kashimo', title: 'Thần Sấm Thời Chiến · JJK' },
  { id: 'seraphina', name: 'Hana', title: 'Thiên Sứ · Nấc Thang Jacob' },
  { id: 'graviton', name: 'Graviton', title: 'Chúa Tể Trọng Lực' },
  { id: 'boomer', name: 'Kim Jong Un', title: 'Lãnh Tụ Hạt Nhân' },
  { id: 'chronos', name: 'Dr. Strange', title: 'Phù Thủy Tối Thượng' },
  { id: 'kensei', name: 'Tanjiro', title: 'Kiếm Sĩ Hơi Thở' },
  { id: 'chef_bun_bo', name: 'Đầu Bếp Bún Bò', title: 'Chảo Lửa Cố Đô' },
  { id: 'steve', name: 'Steve', title: 'Thợ Mỏ Kim Cương' },
  { id: 'gojo', name: 'Gojo', title: 'Chú Thuật Sư Vô Hạ Hạn' },
  { id: 'sukuna', name: 'Sukuna', title: 'Nguyền Vương Tái Lâm' },
  { id: 'megumi', name: 'Megumi', title: 'Thập Chủng Ảnh Pháp' },
  { id: 'xi_beo', name: 'Xị Béo', title: 'Đại Ca Ăn Vặt' },
  { id: 'goat', name: 'Goat', title: 'Chiến Dê Đỉnh Núi' },
  { id: 'banana_guy', name: 'Banana Guy', title: 'Chiến Thần Vỏ Chuối' },
  { id: 'binh_tubi', name: 'Bình Tubi', title: 'Kẻ Thích Nghi Công Nghệ' },
  { id: 'chou', name: 'Chou', title: 'Nguyệt Quỷ Thượng Huyền' },
  { id: 'goku', name: 'Son Goku', title: 'Chiến Binh Saiyan' },
];

const MAP_MISSION_DEFS: { id: string; name: string }[] = [
  { id: 'city', name: 'Thành Phố Ánh Sáng' },
  { id: 'colosseum', name: 'Đấu Trường La Mã' },
  { id: 'forest', name: 'Rừng Ma Thuật' },
  { id: 'factory', name: 'Nhà Máy Thép' },
  { id: 'space', name: 'Trạm Vũ Trụ' },
  { id: 'volcano', name: 'Núi Lửa Địa Ngục' },
  { id: 'snowpeak', name: 'Đỉnh Tuyết Vĩnh Cửu' },
  { id: 'sky_sanctum', name: 'Thiên Đàn Mây Trời' },
  { id: 'cyber_express', name: 'Tuyến Tàu Cao Tốc' },
  { id: 'titan_foundry', name: 'Lò Rèn Băng Chuyền' },
];

const WEATHER_MISSION_DEFS: { id: string; name: string }[] = [
  { id: 'sunny', name: 'Trời Quang Nắng Ráo' },
  { id: 'rain', name: 'Mưa Rào Nặng Hạt' },
  { id: 'thunderstorm', name: 'Bão Sấm Sét' },
  { id: 'snow', name: 'Tuyết Rơi Nhẹ' },
  { id: 'blizzard', name: 'Bão Tuyết Cuồng Nộ' },
  { id: 'fog', name: 'Sương Mù Dày Đặc' },
  { id: 'sandstorm', name: 'Bão Cát Sa Mạc' },
  { id: 'heatwave', name: 'Nắng Nóng Thiêu Đốt' },
];

const CORE_TEMPLATES: MissionTemplate[] = [
  {
    typeId: 'matches_played',
    title: 'Khởi Động Sa Trường',
    dailyTarget: 2,
    weeklyTarget: 20,
    dailyReward: 35,
    weeklyReward: 180,
    mode: 'add',
    buildDescription: (t) => `Hoàn thành ${t} trận đấu với Bot (độ khó Normal trở lên).`,
    evaluate: () => 1,
  },
  {
    typeId: 'matches_won',
    title: 'Chiến Thắng Vinh Quang',
    dailyTarget: 2,
    weeklyTarget: 15,
    dailyReward: 50,
    weeklyReward: 240,
    mode: 'add',
    buildDescription: (t) => `Giành ${t} chiến thắng trước Bot (độ khó Normal trở lên).`,
    evaluate: (_r, isWin) => (isWin ? 1 : 0),
  },
  {
    typeId: 'kills_hunter',
    title: 'Thợ Săn Hạ Gục',
    dailyTarget: 5,
    weeklyTarget: 45,
    dailyReward: 40,
    weeklyReward: 220,
    mode: 'add',
    buildDescription: (t) => `Hạ gục đối thủ ${t} lần trước Bot (Normal trở lên).`,
    evaluate: (r) => r.p1Stats.kills,
  },
  {
    typeId: 'crits_precision',
    title: 'Nhãn Quan Sắc Bén',
    dailyTarget: 12,
    weeklyTarget: 95,
    dailyReward: 40,
    weeklyReward: 200,
    mode: 'add',
    buildDescription: (t) => `Gây ${t} đòn Chí mạng (Critical) trước Bot (Normal trở lên).`,
    evaluate: (r) => r.p1Stats.critsLanded,
  },
  {
    typeId: 'skills_caster',
    title: 'Cơn Mưa Chiêu Thức',
    dailyTarget: 20,
    weeklyTarget: 160,
    dailyReward: 35,
    weeklyReward: 190,
    mode: 'add',
    buildDescription: (t) => `Thi triển ${t} lần kỹ năng khi đấu với Bot (Normal trở lên).`,
    evaluate: (r) => r.p1Stats.skillsUsed,
  },
  {
    typeId: 'damage_total',
    title: 'Cơn Thịnh Nộ Sát Thương',
    dailyTarget: 6500,
    weeklyTarget: 85000,
    dailyReward: 55,
    weeklyReward: 280,
    mode: 'add',
    buildDescription: (t) => `Gây tổng cộng ${t.toLocaleString()} sát thương trước Bot (Normal+).`,
    evaluate: (r) => Math.round(r.p1Stats.damageDealt),
  },
  {
    typeId: 'max_combo',
    title: 'Liên Hoàn Kích Tuyệt Kỹ',
    dailyTarget: 9,
    weeklyTarget: 18,
    dailyReward: 45,
    weeklyReward: 230,
    mode: 'max',
    buildDescription: (t) => `Đạt chuỗi Combo từ ${t} hits trở lên trong 1 trận (Normal+).`,
    evaluate: (r) => r.p1Stats.maxCombo,
  },
  {
    typeId: 'hard_plus_wins',
    title: 'Vượt Ngưỡng Khắc Nghiệt',
    dailyTarget: 1,
    weeklyTarget: 10,
    dailyReward: 200,
    weeklyReward: 350,
    mode: 'add',
    buildDescription: (t) => `Đánh bại Bot ở độ khó Hard hoặc Expert ${t} lần.`,
    evaluate: (r, isWin) => (isWin && (r.botDifficulty === 'hard' || r.botDifficulty === 'expert') ? 1 : 0),
  },
  {
    typeId: 'expert_wins',
    title: 'Ác Mộng Của AI',
    dailyTarget: 1,
    weeklyTarget: 6,
    dailyReward: 300,
    weeklyReward: 480,
    mode: 'add',
    buildDescription: (t) => `Đánh bại Bot ở độ khó Expert ${t} lần.`,
    evaluate: (r, isWin) => (isWin && r.botDifficulty === 'expert' ? 1 : 0),
  },
  {
    typeId: 'fast_wins_45',
    title: 'Tốc Chiến Chớp Nhoáng',
    dailyTarget: 1,
    weeklyTarget: 5,
    dailyReward: 220,
    weeklyReward: 380,
    mode: 'add',
    buildDescription: (t) => `Thắng ${t} trận trước Bot (Normal+) trong vòng 45 giây.`,
    evaluate: (r, isWin) => (isWin && r.durationSeconds <= 45 ? 1 : 0),
  },
  {
    typeId: 'ultra_fast_wins_30',
    title: 'Sát Thủ Siêu Thanh',
    dailyTarget: 1,
    weeklyTarget: 4,
    dailyReward: 280,
    weeklyReward: 460,
    mode: 'add',
    buildDescription: (t) => `Kết liễu và thắng ${t} trận trước Bot (Normal+) dưới 30 giây.`,
    evaluate: (r, isWin) => (isWin && r.durationSeconds <= 30 ? 1 : 0),
  },
  {
    typeId: 'rage_used',
    title: 'Bùng Nổ Nộ Khí',
    dailyTarget: 2,
    weeklyTarget: 18,
    dailyReward: 35,
    weeklyReward: 190,
    mode: 'add',
    buildDescription: (t) => `Kích hoạt Chế độ Nộ (Rage Mode) ${t} lần.`,
    evaluate: (r) => r.p1Stats.rageUsed || 0,
  },
  {
    typeId: 'blocks_landed',
    title: 'Khiên Thép Vững Chãi',
    dailyTarget: 5,
    weeklyTarget: 35,
    dailyReward: 40,
    weeklyReward: 200,
    mode: 'add',
    buildDescription: (t) => `Đỡ đòn thành công (Block) ${t} lần trước Bot.`,
    evaluate: (r) => r.p1Stats.blocksLanded || 0,
  },
  {
    typeId: 'dashes_used',
    title: 'Ảnh Bộ Thần Tốc',
    dailyTarget: 14,
    weeklyTarget: 95,
    dailyReward: 30,
    weeklyReward: 160,
    mode: 'add',
    buildDescription: (t) => `Sử dụng Lướt (Dash) ${t} lần trong giao chiến với Bot.`,
    evaluate: (r) => r.p1Stats.dashesUsed || 0,
  },
  {
    typeId: 'platforms_broken',
    title: 'Kiến Trúc Sư Hủy Diệt',
    dailyTarget: 2,
    weeklyTarget: 16,
    dailyReward: 50,
    weeklyReward: 230,
    mode: 'add',
    buildDescription: (t) => `Phá vỡ ${t} Platform bằng kỹ năng hủy diệt hoặc môi trường.`,
    evaluate: (r) => r.p1Stats.platformsBroken || 0,
  },
  {
    typeId: 'flawless_wins',
    title: 'Thắng Tuyệt Đối',
    dailyTarget: 1,
    weeklyTarget: 5,
    dailyReward: 240,
    weeklyReward: 400,
    mode: 'add',
    buildDescription: (t) => `Giành ${t} chiến thắng hoàn hảo (không thua round nào) trước Bot.`,
    evaluate: (r, isWin) => (isWin && r.flawlessWin ? 1 : 0),
  },
  {
    typeId: 'clutch_wins',
    title: 'Lội Ngược Dòng Kinh Điển',
    dailyTarget: 1,
    weeklyTarget: 4,
    dailyReward: 260,
    weeklyReward: 440,
    mode: 'add',
    buildDescription: (t) => `Thắng ${t} trận khi HP từng tụt xuống dưới 15% (Normal+).`,
    evaluate: (r, isWin) => (isWin && r.p1MinHpPct !== undefined && r.p1MinHpPct <= 0.15 ? 1 : 0),
  },
  {
    typeId: 'no_acc_wins',
    title: 'Thực Lực Thuần Khiết',
    dailyTarget: 1,
    weeklyTarget: 6,
    dailyReward: 65,
    weeklyReward: 270,
    mode: 'add',
    buildDescription: (t) => `Thắng ${t} trận trước Bot (Normal+) mà không trang bị phụ kiện.`,
    evaluate: (r, isWin) => (isWin && !r.hadAccessories ? 1 : 0),
  },
  {
    typeId: 'acc_equipped_wins',
    title: 'Trang Bị Tối Tân',
    dailyTarget: 2,
    weeklyTarget: 10,
    dailyReward: 40,
    weeklyReward: 190,
    mode: 'add',
    buildDescription: (t) => `Thắng ${t} trận trước Bot (Normal+) khi đang trang bị ít nhất 1 phụ kiện.`,
    evaluate: (r, isWin) => (isWin && r.hadAccessories ? 1 : 0),
  },
  {
    typeId: 'bo3_wins',
    title: 'Chinh Phục BO3',
    dailyTarget: 1,
    weeklyTarget: 6,
    dailyReward: 50,
    weeklyReward: 240,
    mode: 'add',
    buildDescription: (t) => `Thắng ${t} trận đấu có thể thức từ 3 Round trở lên (Normal+).`,
    evaluate: (r, isWin) => (isWin && r.p1Rounds >= 2 ? 1 : 0),
  },
  {
    typeId: 'bo5_wins',
    title: 'Trường Chinh BO5',
    dailyTarget: 1,
    weeklyTarget: 4,
    dailyReward: 240,
    weeklyReward: 420,
    mode: 'add',
    buildDescription: (t) => `Thắng ${t} trận đấu dài 5 Round (đạt 3 điểm thắng trước Bot Normal+).`,
    evaluate: (r, isWin) => (isWin && r.p1Rounds >= 3 ? 1 : 0),
  },
  {
    typeId: 'no_rage_wins',
    title: 'Bình Tĩnh Thư Sinh',
    dailyTarget: 1,
    weeklyTarget: 5,
    dailyReward: 60,
    weeklyReward: 260,
    mode: 'add',
    buildDescription: (t) => `Thắng ${t} trận trước Bot (Normal+) mà không cần bật Nộ.`,
    evaluate: (r, isWin) => (isWin && (r.p1Stats.rageUsed || 0) === 0 ? 1 : 0),
  },
  {
    typeId: 'high_dmg_single_match',
    title: 'Đòn Đánh Hủy Diệt',
    dailyTarget: 1,
    weeklyTarget: 6,
    dailyReward: 55,
    weeklyReward: 240,
    mode: 'add',
    buildDescription: (t) => `Gây từ 1.800 sát thương trở lên trong ${t} trận đấu khác nhau.`,
    evaluate: (r) => (r.p1Stats.damageDealt >= 1800 ? 1 : 0),
  },
  {
    typeId: 'crit_spree_match',
    title: 'Mưa Chí Mạng',
    dailyTarget: 1,
    weeklyTarget: 6,
    dailyReward: 50,
    weeklyReward: 230,
    mode: 'add',
    buildDescription: (t) => `Tung từ 10 đòn Chí mạng trở lên trong một trận đấu (${t} lần).`,
    evaluate: (r) => (r.p1Stats.critsLanded >= 10 ? 1 : 0),
  },
  {
    typeId: 'tank_endurance',
    title: 'Nghệ Thuật Phòng Thủ',
    dailyTarget: 1,
    weeklyTarget: 5,
    dailyReward: 45,
    weeklyReward: 210,
    mode: 'add',
    buildDescription: (t) => `Đỡ đòn (Block) thành công ít nhất 4 lần trong một trận (${t} trận).`,
    evaluate: (r) => ((r.p1Stats.blocksLanded || 0) >= 4 ? 1 : 0),
  },
  {
    typeId: 'boss_slayer',
    title: 'Thợ Săn Hắc Đế',
    dailyTarget: 1,
    weeklyTarget: 4,
    dailyReward: 320,
    weeklyReward: 490,
    dailyTickets: 2,
    weeklyTickets: 4,
    mode: 'add',
    buildDescription: (t) => `Hạ gục Boss Hắc Đế Hư Không (Normal trở lên hoặc Co-op Raid) ${t} lần.`,
    evaluate: (r, isWin) =>
      isWin && (r.mode === 'boss' || r.onlineVariant === 'raid_boss') ? 1 : 0,
  },
  {
    typeId: 'raid_coop_clear',
    title: 'Chiến Hữu Raid Boss',
    dailyTarget: 1,
    weeklyTarget: 3,
    dailyReward: 340,
    weeklyReward: 500,
    dailyTickets: 2,
    weeklyTickets: 5,
    mode: 'add',
    buildDescription: (t) => `Hoàn thành Co-op Raid Boss Online (2–4 người) ${t} lần.`,
    evaluate: (r, isWin) => (isWin && r.onlineVariant === 'raid_boss' ? 1 : 0),
  },
];

const MAP_TEMPLATES: MissionTemplate[] = MAP_MISSION_DEFS.flatMap((m, idx) => [
  {
    typeId: `map_win_${m.id}`,
    title: `Chinh Phục ${m.name}`,
    dailyTarget: 1,
    weeklyTarget: 4,
    dailyReward: 48 + (idx % 4) * 4,
    weeklyReward: 170 + (idx % 5) * 15,
    mode: 'add' as const,
    buildDescription: (t: number) => `Giành ${t} chiến thắng tại bản đồ ${m.name} (Normal+).`,
    evaluate: (r: MatchResult, isWin: boolean) => (isWin && r.mapId === m.id ? 1 : 0),
  },
  {
    typeId: `map_play_${m.id}`,
    title: `Thám Hiểm ${m.name}`,
    dailyTarget: 1,
    weeklyTarget: 5,
    dailyReward: 30 + (idx % 3) * 4,
    weeklyReward: 120 + (idx % 4) * 12,
    mode: 'add' as const,
    buildDescription: (t: number) => `Hoàn thành ${t} trận đấu tại bản đồ ${m.name} (Normal+).`,
    evaluate: (r: MatchResult) => (r.mapId === m.id ? 1 : 0),
  },
]);

const WEATHER_TEMPLATES: MissionTemplate[] = WEATHER_MISSION_DEFS.flatMap((w, idx) => [
  {
    typeId: `weather_win_${w.id}`,
    title: `Bậc Thầy ${w.name}`,
    dailyTarget: 1,
    weeklyTarget: 4,
    dailyReward: 50 + (idx % 4) * 4,
    weeklyReward: 180 + (idx % 5) * 14,
    mode: 'add' as const,
    buildDescription: (t: number) => `Thắng ${t} trận khi thời tiết là ${w.name} (Normal+).`,
    evaluate: (r: MatchResult, isWin: boolean) => (isWin && r.weather === w.id ? 1 : 0),
  },
  {
    typeId: `weather_play_${w.id}`,
    title: `Thích Nghi ${w.name}`,
    dailyTarget: 1,
    weeklyTarget: 5,
    dailyReward: 28 + (idx % 4) * 4,
    weeklyReward: 115 + (idx % 5) * 12,
    mode: 'add' as const,
    buildDescription: (t: number) => `Thi đấu ${t} trận trong điều kiện ${w.name} (Normal+).`,
    evaluate: (r: MatchResult) => (r.weather === w.id ? 1 : 0),
  },
]);

const CHAR_MASTERY_TEMPLATES: MissionTemplate[] = CHAR_MASTERY_DEFS.map((c, idx) => ({
  typeId: `char_use_${c.id}`,
  title: `${c.title} (${c.name})`,
  dailyTarget: 1,
  weeklyTarget: 4,
  dailyReward: 42 + (idx % 5) * 4,
  weeklyReward: 165 + (idx % 6) * 12,
  mode: 'add' as const,
  buildDescription: (t: number) => `Điều khiển ${c.name} chiến thắng ${t} trận trước Bot (Normal+).`,
  evaluate: (r: MatchResult, isWin: boolean) => (isWin && r.p1CharId === c.id ? 1 : 0),
}));

const CHAR_SLAYER_TEMPLATES: MissionTemplate[] = CHAR_MASTERY_DEFS.map((c, idx) => ({
  typeId: `char_defeat_${c.id}`,
  title: `Khắc Tinh Của ${c.name}`,
  dailyTarget: 1,
  weeklyTarget: 3,
  dailyReward: 45 + (idx % 5) * 5,
  weeklyReward: 160 + (idx % 6) * 15,
  mode: 'add' as const,
  buildDescription: (t: number) => `Đánh bại Bot sử dụng ${c.name} ${t} lần (Normal+).`,
  evaluate: (r: MatchResult, isWin: boolean) => (isWin && r.p2CharId === c.id ? 1 : 0),
}));

// Exactly 30 + 14 + 16 + 20 + 20 = 100 distinct mission types!
export const MISSION_TYPE_POOL: MissionTemplate[] = [
  ...CORE_TEMPLATES,
  ...MAP_TEMPLATES,
  ...WEATHER_TEMPLATES,
  ...CHAR_MASTERY_TEMPLATES,
  ...CHAR_SLAYER_TEMPLATES,
];

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Nhiệm vụ khó: thưởng 200–500 xu (cả ngày lẫn tuần)
export const HARD_MISSION_TYPES = new Set<string>([
  'hard_plus_wins',
  'fast_wins_45',
  'flawless_wins',
  'bo5_wins',
  'clutch_wins',
  'ultra_fast_wins_30',
  'expert_wins',
  'boss_slayer',
  'raid_coop_clear',
]);

function clampReward(reward: number, frequency: MissionFrequency, typeId?: string): number {
  if (typeId && HARD_MISSION_TYPES.has(typeId)) {
    return Math.max(200, Math.min(500, Math.round(reward)));
  }
  if (frequency === 'weekly') {
    return Math.max(100, Math.min(450, Math.round(reward)));
  }
  return Math.max(25, Math.min(120, Math.round(reward)));
}

function selectMissionsForPeriod(
  frequency: MissionFrequency,
  periodKey: string,
  count: number
): MissionDef[] {
  const rng = mulberry32(hashSeed(`${frequency}:${periodKey}`));
  const pool = [...MISSION_TYPE_POOL];

  // Prioritize first core general mission so players always have approachable progress
  const coreSlice = pool.slice(0, CORE_TEMPLATES.length);
  const restSlice = pool.slice(CORE_TEMPLATES.length);

  for (let i = coreSlice.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [coreSlice[i], coreSlice[j]] = [coreSlice[j], coreSlice[i]];
  }
  for (let i = restSlice.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [restSlice[i], restSlice[j]] = [restSlice[j], restSlice[i]];
  }

  const coreQuota = Math.max(1, Math.round(count * 0.4));
  const restQuota = Math.max(0, count - coreQuota);
  const mixed = [...coreSlice.slice(0, coreQuota), ...restSlice.slice(0, restQuota)];

  // Final deterministic shuffle of chosen slice
  for (let i = mixed.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [mixed[i], mixed[j]] = [mixed[j], mixed[i]];
  }

  const selected = mixed.slice(0, count);
  const prefix = frequency === 'daily' ? 'd' : 'w';

  return selected.map((tpl) => {
    const target = frequency === 'daily' ? tpl.dailyTarget : tpl.weeklyTarget;
    const reward = clampReward(
      frequency === 'daily' ? tpl.dailyReward : tpl.weeklyReward,
      frequency,
      tpl.typeId
    );
    const ticketReward =
      frequency === 'daily'
        ? tpl.dailyTickets ?? 1
        : tpl.weeklyTickets ?? (reward >= 280 ? 3 : 2);
    return {
      id: `${prefix}_${tpl.typeId}`,
      frequency,
      title: tpl.title,
      description: tpl.buildDescription(target, frequency),
      metric: tpl.typeId,
      target,
      reward,
      ticketReward,
    };
  });
}

const TEMPLATE_BY_TYPE = new Map<string, MissionTemplate>(
  MISSION_TYPE_POOL.map((t) => [t.typeId, t])
);

export function getDailyPeriodKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getWeeklyPeriodKey(date = new Date()): string {
  const temp = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = temp.getUTCDay() || 7;
  temp.setUTCDate(temp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(temp.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((temp.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${temp.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function getDailyMissions(periodKey = getDailyPeriodKey()): MissionDef[] {
  return selectMissionsForPeriod('daily', periodKey, 4);
}

export function getWeeklyMissions(periodKey = getWeeklyPeriodKey()): MissionDef[] {
  return selectMissionsForPeriod('weekly', periodKey, 10);
}

export const DAILY_MISSIONS: MissionDef[] = getDailyMissions();
export const WEEKLY_MISSIONS: MissionDef[] = getWeeklyMissions();
export const ALL_MISSIONS: MissionDef[] = [...DAILY_MISSIONS, ...WEEKLY_MISSIONS];

export function createInitialMissionState(date = new Date()): MissionState {
  return {
    dailyPeriodKey: getDailyPeriodKey(date),
    weeklyPeriodKey: getWeeklyPeriodKey(date),
    dailyProgress: {},
    dailyClaimed: [],
    weeklyProgress: {},
    weeklyClaimed: [],
  };
}

export function syncMissionPeriods(state?: Partial<MissionState>, date = new Date()): MissionState {
  const todayKey = getDailyPeriodKey(date);
  const weekKey = getWeeklyPeriodKey(date);

  const sameDay = state?.dailyPeriodKey === todayKey;
  const sameWeek = state?.weeklyPeriodKey === weekKey;

  return {
    dailyPeriodKey: todayKey,
    weeklyPeriodKey: weekKey,
    dailyProgress: sameDay && state?.dailyProgress ? { ...state.dailyProgress } : {},
    dailyClaimed: sameDay && Array.isArray(state?.dailyClaimed) ? [...state.dailyClaimed] : [],
    weeklyProgress: sameWeek && state?.weeklyProgress ? { ...state.weeklyProgress } : {},
    weeklyClaimed: sameWeek && Array.isArray(state?.weeklyClaimed) ? [...state.weeklyClaimed] : [],
  };
}

export function applyMatchToMissions(prevState: MissionState, result: MatchResult): MissionState {
  const synced = syncMissionPeriods(prevState);

  const isRaidCoop = result.onlineVariant === 'raid_boss';

  // Anti-exploit: Only AI-vs-Player modes (Normal+) and Online Co-op Raid Boss count toward missions!
  if (
    !isRaidCoop &&
    (result.mode === 'practice' ||
      result.mode === 'local_1v1' ||
      result.mode === 'online_host' ||
      result.mode === 'online_guest' ||
      result.mode === 'online_spectator' ||
      result.botDifficulty === 'easy')
  ) {
    return synced;
  }

  const dailyList = getDailyMissions(synced.dailyPeriodKey);
  const weeklyList = getWeeklyMissions(synced.weeklyPeriodKey);

  const updateSet = (
    list: MissionDef[],
    progressMap: Record<string, number>
  ): Record<string, number> => {
    const next = { ...progressMap };
    const isWin = result.winner === 'p1';
    for (const mission of list) {
      const tpl = TEMPLATE_BY_TYPE.get(mission.metric);
      if (!tpl) continue;
      const curr = next[mission.id] || 0;
      const val = tpl.evaluate(result, isWin);
      const updated = tpl.mode === 'max' ? Math.max(curr, val) : curr + val;
      next[mission.id] = Math.min(mission.target, updated);
    }
    return next;
  };

  return {
    ...synced,
    dailyProgress: updateSet(dailyList, synced.dailyProgress),
    weeklyProgress: updateSet(weeklyList, synced.weeklyProgress),
  };
}

export function countClaimableMissions(state: MissionState): number {
  const synced = syncMissionPeriods(state);
  const dailyList = getDailyMissions(synced.dailyPeriodKey);
  const weeklyList = getWeeklyMissions(synced.weeklyPeriodKey);
  let count = 0;
  for (const m of dailyList) {
    if ((synced.dailyProgress[m.id] || 0) >= m.target && !synced.dailyClaimed.includes(m.id)) {
      count += 1;
    }
  }
  for (const m of weeklyList) {
    if ((synced.weeklyProgress[m.id] || 0) >= m.target && !synced.weeklyClaimed.includes(m.id)) {
      count += 1;
    }
  }
  return count;
}
