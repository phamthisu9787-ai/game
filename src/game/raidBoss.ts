import { BotDifficulty, CharacterDef, RaidContributionEntry } from './types';

export const RAID_BOSS_ID = 'boss_void_emperor';

// Thời gian cảnh báo né đòn (đếm ngược) của MỌI chiêu Boss: 1 giây.
export const RAID_TELEGRAPH_SEC = 1.0;

export const RAID_BALANCE = {
  // Base stats for Boss (exact 5000 HP, no x2 HP/DMG multiplier)
  OFFLINE_HP_MULT: 1.0,
  OFFLINE_DMG_MULT: 1.0,
  // Solo Boss: độ khó tăng dần theo 3 trục (máu, sát thương, tốc độ ra chiêu).
  // Easy  : boss trâu vừa, đánh nhẹ, ra chiêu chậm  -> dễ làm quen cơ chế.
  // Normal: cân bằng, hơi chậm hơn Hard một chút.
  // Hard  : chuẩn thiết kế gốc (CD x1.0).
  // Expert: máu dày, đòn đau, ra chiêu dồn dập.
  OFFLINE_HP_BY_DIFFICULTY: {
    easy: 3200,
    normal: 4500,
    hard: 5800,
    expert: 9000, // +25% from 7200
  } as Record<BotDifficulty, number>,
  OFFLINE_DMG_BY_DIFFICULTY: {
    easy: 0.6,
    normal: 0.85,
    hard: 1.05,
    expert: 1.625, // +25% from 1.3
  } as Record<BotDifficulty, number>,
  // Hệ số nhân thời gian hồi chiêu + khoảng nghỉ giữa 2 chiêu (nhỏ hơn = boss ra chiêu nhanh hơn)
  OFFLINE_CD_BY_DIFFICULTY: {
    easy: 1.3,
    normal: 1.12,
    hard: 1.0,
    expert: 0.645, // 25% faster from 0.86 (0.86 * 0.75)
  } as Record<BotDifficulty, number>,
  // +25% extra Expert Boss buffs (defense, move speed, dash speed, dash CD, adaptation CD, min/max skill CD)
  EXPERT_BOSS_BUFF_MULT: 1.25,
  EXPERT_BOSS_CD_MULT: 0.75,
  OFFLINE_CD_MIN_SEC: 5.5,
  OFFLINE_CD_MAX_SEC: 16,

  // Thưởng xu & vé khi thắng Boss solo, theo độ khó (Hard: +5 vé, Expert: +10 vé)
  SOLO_REWARDS: {
    easy: {
      baseCoins: 250,
      maxCoins: 420,
      tickets: 0,
      speedSec: [100, 150] as [number, number],
      speedCoins: [90, 40] as [number, number],
      comboHits: [10, 6] as [number, number],
      comboCoins: [70, 30] as [number, number],
      survivalCoins: 80,
    },
    normal: {
      baseCoins: 700,
      maxCoins: 1150,
      tickets: 0,
      speedSec: [100, 150] as [number, number],
      speedCoins: [160, 80] as [number, number],
      comboHits: [14, 8] as [number, number],
      comboCoins: [130, 60] as [number, number],
      survivalCoins: 140,
    },
    hard: {
      baseCoins: 1500,
      maxCoins: 2500,
      tickets: 5,
      speedSec: [95, 155] as [number, number],
      speedCoins: [300, 170] as [number, number],
      comboHits: [22, 10] as [number, number],
      comboCoins: [250, 140] as [number, number],
      survivalCoins: 260,
    },
    expert: {
      baseCoins: 3000,
      maxCoins: 4000,
      tickets: 10,
      speedSec: [105, 170] as [number, number],
      speedCoins: [500, 280] as [number, number],
      comboHits: [24, 12] as [number, number],
      comboCoins: [420, 240] as [number, number],
      survivalCoins: 380,
    },
  } as Record<
    BotDifficulty,
    {
      baseCoins: number;
      maxCoins: number;
      tickets: number;
      speedSec: [number, number];
      speedCoins: [number, number];
      comboHits: [number, number];
      comboCoins: [number, number];
      survivalCoins: number;
    }
  >,

  // Co-op Raid scaling: độ khó tăng trực tiếp theo số người trong phòng (VD: 2 người = x2, 3 người = x3, 4 người = x4)
  COOP_HP_BASE: 5000,
  COOP_HP_SCALE_BY_PLAYERS: {
    1: 1.0,
    2: 2.0,
    3: 3.0,
    4: 4.0,
  } as Record<number, number>,
  COOP_DMG_SCALE_BY_PLAYERS: {
    1: 1.0,
    2: 2.0,
    3: 3.0,
    4: 4.0,
  } as Record<number, number>,
  COOP_CD_SCALE_BY_PLAYERS: {
    1: 1.0,
    2: 0.84,
    3: 0.72,
    4: 0.62,
  } as Record<number, number>,

  // 4 Phases HP Ratio thresholds (Phase 1 -> 4)
  PHASE_THRESHOLDS: [1.0, 0.75, 0.45, 0.2] as const,
  PHASES: [
    { phase: 1 as const, threshold: 1.0, name: 'Hư Không Thức Tỉnh', color: '#818CF8' },
    { phase: 2 as const, threshold: 0.75, name: 'Phá Giới Trụ Thạch', color: '#C084FC' },
    { phase: 3 as const, threshold: 0.45, name: 'Phán Quyết Hỗn Mang', color: '#F43F5E' },
    { phase: 4 as const, threshold: 0.2, name: 'Tuyệt Diệt Chung Cuộc', color: '#FACC15' },
  ],
  PHASE_NAMES: {
    1: 'Pha 1 · Hư Không Thức Tỉnh',
    2: 'Pha 2 · Phá Giới Trụ Thạch',
    3: 'Pha 3 · Phán Quyết Hỗn Mang',
    4: 'Pha 4 · Tuyệt Diệt Chung Cuộc',
  } as Record<1 | 2 | 3 | 4, string>,
  PHASE_COLORS: {
    1: '#818CF8',
    2: '#C084FC',
    3: '#F43F5E',
    4: '#FACC15',
  } as Record<1 | 2 | 3 | 4, string>,

  // Enrage configuration
  ENRAGE_SEC_OFFLINE: 150,
  ENRAGE_SEC_COOP: 210,
  ENRAGE_DMG_MULT: 1.25,
  ENRAGE_SPD_MULT: 1.18,
  ENRAGE: {
    OFFLINE_LIMIT_SEC: 150,
    COOP_LIMIT_SEC: 210,
    DAMAGE_MULT: 1.25,
    SPEED_MULT: 1.18,
  },

  // Aggro system weights
  AGGRO: {
    DAMAGE_WEIGHT: 1.0,
    SOAK_TAUNT_BONUS: 260,
    PILLAR_DAMAGE_WEIGHT: 0.9,
    REVIVE_BONUS: 340,
    DECAY_PER_SEC: 0.1,
  },

  // Raid Co-op Mechanics
  PILLARS: {
    COUNT_SMALL: 2,
    COUNT_LARGE: 3,
    BASE_HP: 420,
    HP_PER_PLAYER: 240,
    DURATION_SEC: 13.5,
    DETONATE_SEC: 13.5,
    RESPAWN_COOLDOWN_SEC: 24,
    FAIL_BLAST_DAMAGE: 240,
    SUCCESS_STUN_SEC: 3.4,
    SUCCESS_MECH_SCORE: 260,
  },
  MARKED_JUDGMENT: {
    TELEGRAPH_SEC: 3.1,
    BASE_LASER_DAMAGE: 390,
    SOAK_RADIUS: 96,
    MIN_SPLIT_DIVISOR: 1,
    SOAK_SCORE_BONUS: 180,
  },
  REVIVE: {
    BLEEDOUT_SEC: 14,
    CHANNEL_SEC: 1.75,
    HOLD_SEC: 1.75,
    CHANNEL_RADIUS: 78,
    RANGE_PX: 78,
    MAX_TEAM_REVIVES: 4,
    COOP_REVIVES_LIMIT: 4,
    REVIVE_HP_RATIO: 0.42,
    REVIVED_HP_RATIO: 0.42,
    SUPPORT_SCORE: 260,
  },

  // Reward sharing (strictly proportional to damage dealt, capped at 4000 coins & 10 tickets total)
  REWARDS: {
    COOP_POOL_BASE: 2800,
    COOP_POOL_PER_PLAYER: 600,
    COOP_POOL_PER_EXTRA_PLAYER: 600,
    COOP_POOL_MAX: 4000,
    COOP_TICKET_POOL: 10,
    FAST_CLEAR_BONUS_SEC: 130,
    FAST_CLEAR_BONUS_COINS: 320,
    NO_DEATH_BONUS_COINS: 360,
    WEIGHT_DAMAGE: 1.0,
    WEIGHT_MECHANICS: 0,
    WEIGHT_SUPPORT: 0,
    WEIGHT_SURVIVAL: 0,
    MIN_SHARE_FLOOR: 0,
    MAX_SHARE_CAP: 1,
  },
} as const;

export interface RaidSkillMeta {
  id: string;
  phase: 1 | 2 | 3 | 4;
  slotInPhase: 0 | 1 | 2;
  name: string;
  pattern: 'cone' | 'ring' | 'line' | 'meteor' | 'mark' | 'collapse';
  damage: number;
  radius: number;
  telegraphSec: number;
  telegraphLabel: string;
  telegraphDuration: number;
  damageMult: number;
  cooldown: number;
  color: string;
  kind: 'cone' | 'ring' | 'line' | 'pillars' | 'mark' | 'meteor' | 'collapse';
}

export const RAID_BOSS_SKILL_LIST: RaidSkillMeta[] = [
  // Phase 1 (CD balanced by damage: 100-108 dmg -> 7.0s-8.0s CD)
  {
    id: 'rb_p1_cleave',
    phase: 1,
    slotInPhase: 0,
    name: 'Song Trảm Khí Hư Không',
    pattern: 'cone',
    damage: 100,
    radius: 265,
    telegraphSec: RAID_TELEGRAPH_SEC,
    telegraphLabel: 'CẢNH BÁO: SONG TRẢM KÉP TẦM RỘNG!',
    telegraphDuration: RAID_TELEGRAPH_SEC,
    damageMult: 1.05,
    cooldown: 7.0,
    color: '#818CF8',
    kind: 'cone',
  },
  {
    id: 'rb_p1_gravity',
    phase: 1,
    slotInPhase: 1,
    name: 'Hố Đen Trọng Lực Kép',
    pattern: 'ring',
    damage: 108,
    radius: 245,
    telegraphSec: RAID_TELEGRAPH_SEC,
    telegraphLabel: 'NÉ VÒNG HÚT: HỐ ĐEN TRẤN ÁP!',
    telegraphDuration: RAID_TELEGRAPH_SEC,
    damageMult: 1.12,
    cooldown: 8.0,
    color: '#6366F1',
    kind: 'ring',
  },
  {
    id: 'rb_p1_bolts',
    phase: 1,
    slotInPhase: 2,
    name: 'Mưa Đạn & Tia Thâm Uyên',
    pattern: 'line',
    damage: 104,
    radius: 175,
    telegraphSec: RAID_TELEGRAPH_SEC,
    telegraphLabel: 'CẢNH BÁO: ĐA TIA & LOẠT CẦU THÂM UYÊN!',
    telegraphDuration: RAID_TELEGRAPH_SEC,
    damageMult: 1.08,
    cooldown: 7.5,
    color: '#A5B4FC',
    kind: 'line',
  },

  // Phase 2 (CD balanced by damage: 110-118 dmg -> 8.3s-9.3s CD)
  {
    id: 'rb_p2_pillars',
    phase: 2,
    slotInPhase: 0,
    name: 'Liên Hoàn Chấn Động Hư Không',
    pattern: 'ring',
    damage: 114,
    radius: 275,
    telegraphSec: RAID_TELEGRAPH_SEC,
    telegraphLabel: 'NÉ SÓNG KÉP: CHẤN ĐỘNG LAN TỎA!',
    telegraphDuration: RAID_TELEGRAPH_SEC,
    damageMult: 1.18,
    cooldown: 8.8,
    color: '#C084FC',
    kind: 'ring',
  },
  {
    id: 'rb_p2_dash',
    phase: 2,
    slotInPhase: 1,
    name: 'Lưới Tia Đoạt Hồn Đa Tầng',
    pattern: 'line',
    damage: 110,
    radius: 205,
    telegraphSec: RAID_TELEGRAPH_SEC,
    telegraphLabel: 'CẢNH BÁO: LƯỚI TIA ĐOẠT HỒN ĐA TẦNG!',
    telegraphDuration: RAID_TELEGRAPH_SEC,
    damageMult: 1.15,
    cooldown: 8.3,
    color: '#E879F9',
    kind: 'line',
  },
  {
    id: 'rb_p2_nova',
    phase: 2,
    slotInPhase: 2,
    name: 'Bão Xoáy Hắc Ám Toàn Diện',
    pattern: 'cone',
    damage: 118,
    radius: 290,
    telegraphSec: RAID_TELEGRAPH_SEC,
    telegraphLabel: 'LÙI XA: BÃO XOÁY HẮC ÁM KÉP!',
    telegraphDuration: RAID_TELEGRAPH_SEC,
    damageMult: 1.22,
    cooldown: 9.3,
    color: '#A855F7',
    kind: 'cone',
  },

  // Phase 3 (CD balanced by damage: 122-128 dmg -> 9.8s-10.8s CD)
  {
    id: 'rb_p3_mark',
    phase: 3,
    slotInPhase: 0,
    name: 'Dấu Ấn Phán Quyết & Mưa Thiên Thạch',
    pattern: 'mark',
    damage: 128,
    radius: 130,
    telegraphSec: RAID_TELEGRAPH_SEC,
    telegraphLabel: 'CƠ CHẾ: CHẮN ĐÒN & NÉ THIÊN THẠCH!',
    telegraphDuration: RAID_TELEGRAPH_SEC,
    damageMult: 1.32,
    cooldown: 10.8,
    color: '#F43F5E',
    kind: 'mark',
  },
  {
    id: 'rb_p3_laser',
    phase: 3,
    slotInPhase: 1,
    name: 'Lưới Laser Tận Diệt Toàn Sàn',
    pattern: 'line',
    damage: 122,
    radius: 225,
    telegraphSec: RAID_TELEGRAPH_SEC,
    telegraphLabel: 'NGUY HIỂM: LƯỚI QUANG TUYẾN CHÉO SÀN!',
    telegraphDuration: RAID_TELEGRAPH_SEC,
    damageMult: 1.26,
    cooldown: 9.8,
    color: '#FB7185',
    kind: 'line',
  },
  {
    id: 'rb_p3_meteors',
    phase: 3,
    slotInPhase: 2,
    name: 'Đại Bão Thiên Thạch Hư Không',
    pattern: 'meteor',
    damage: 125,
    radius: 112,
    telegraphSec: RAID_TELEGRAPH_SEC,
    telegraphLabel: 'NÉ CỘT SÁNG: 10 THIÊN THẠCH HỦY DIỆT!',
    telegraphDuration: RAID_TELEGRAPH_SEC,
    damageMult: 1.3,
    cooldown: 10.3,
    color: '#F97316',
    kind: 'meteor',
  },

  // Phase 4 (CD balanced by damage: 132-140 dmg -> 11.2s-12.0s CD)
  {
    id: 'rb_p4_cataclysm',
    phase: 4,
    slotInPhase: 0,
    name: 'Bão Thiên Thạch Tận Thế Vô Tận',
    pattern: 'meteor',
    damage: 132,
    radius: 122,
    telegraphSec: RAID_TELEGRAPH_SEC,
    telegraphLabel: 'CẢNH BÁO CUỐI: MƯA THIÊN THẠCH KHỔNG LỒ!',
    telegraphDuration: RAID_TELEGRAPH_SEC,
    damageMult: 1.38,
    cooldown: 11.2,
    color: '#FACC15',
    kind: 'meteor',
  },
  {
    id: 'rb_p4_judgment',
    phase: 4,
    slotInPhase: 1,
    name: 'Liên Hoàn Phán Quyết Tuyệt Vọng',
    pattern: 'mark',
    damage: 136,
    radius: 135,
    telegraphSec: RAID_TELEGRAPH_SEC,
    telegraphLabel: 'CẢNH BÁO: PHÁN QUYẾT KÉP & BÃO ĐẠN!',
    telegraphDuration: RAID_TELEGRAPH_SEC,
    damageMult: 1.42,
    cooldown: 11.6,
    color: '#EF4444',
    kind: 'mark',
  },
  {
    id: 'rb_p4_collapse',
    phase: 4,
    slotInPhase: 2,
    name: 'Sụp Đổ Thực Tại Tối Thượng',
    pattern: 'collapse',
    damage: 140,
    radius: 170,
    telegraphSec: RAID_TELEGRAPH_SEC,
    telegraphLabel: 'CHẠY VÀO VÙNG AN TOÀN NHỎ: NỔ TOÀN SÀN!',
    telegraphDuration: RAID_TELEGRAPH_SEC,
    damageMult: 1.45,
    cooldown: 12.0,
    color: '#FDE047',
    kind: 'collapse',
  },
];

export const RAID_BOSS_PHASE_SKILLS: Record<1 | 2 | 3 | 4, RaidSkillMeta[]> = {
  1: RAID_BOSS_SKILL_LIST.filter((s) => s.phase === 1),
  2: RAID_BOSS_SKILL_LIST.filter((s) => s.phase === 2),
  3: RAID_BOSS_SKILL_LIST.filter((s) => s.phase === 3),
  4: RAID_BOSS_SKILL_LIST.filter((s) => s.phase === 4),
};

export const RAID_BOSS_DEF: CharacterDef = {
  id: RAID_BOSS_ID,
  name: 'Hắc Đế Hư Không',
  title: 'Chúa Tể Dị Giới (4 Giai Đoạn)',
  archetype: 'Raid Boss · AI Siêu Cấp 4 Pha',
  category: 'boss',
  price: 0,
  primaryColor: '#312E81',
  secondaryColor: '#020617',
  accentColor: '#F43F5E',
  isMetallic: true,
  stats: {
    hp: 5000,
    damage: 96,
    defense: 32,
    speed: 360,
    critRate: 0.25,
    jumpForce: 730,
    weight: 1.5,
  },
  passiveName: 'Hủy Diệt Thực Tại & Phản Công Tức Thì',
  passiveDesc:
    'Boss không dùng Nộ, nghiền nát mọi Platform khi dẫm lên và phản công tức thì với kỹ năng đa tầng theo 4 Pha HP.',
  rageName: 'Không Dùng Nộ (Bá Chủ Hư Không)',
  rageDesc:
    'Không tích thanh Nộ; sức mạnh và mật độ chiêu thức thay đổi qua 4 Pha HP và Cuồng Nộ (Enrage).',
  skills: [
    {
      id: 'rb_skill_1',
      slot: 0,
      name: 'Song Trảm / Chấn Động Kép',
      cooldown: 7.0,
      damage: 100,
      element: 'chaos',
      description: 'Quét trảm tầm rộng hai chiều kèm loạt kiếm khí hư không liên hoàn.',
      rageDescription: 'Gia tăng tầm quét, tốc độ cảnh báo nhanh & phóng thêm cầu hư không.',
      color: '#818CF8',
    },
    {
      id: 'rb_skill_2',
      slot: 1,
      name: 'Hố Đen / Lưới Tia Đoạt Hồn',
      cooldown: 9.0,
      damage: 115,
      element: 'gravity',
      description: 'Tạo vòng hút trọng lực kép hoặc lưới tia chéo sàn ở nhiều độ cao.',
      rageDescription: 'Bán kính hút lớn hơn, áp sát dồn ép & đánh dấu phán quyết.',
      color: '#F43F5E',
    },
    {
      id: 'rb_skill_3',
      slot: 2,
      name: 'Đại Bão Thiên Thạch / Sụp Đổ Thực Tại',
      cooldown: 11.5,
      damage: 135,
      element: 'chaos',
      description: 'Trút 10–14 thiên thạch diện rộng hoặc kích nổ toàn bộ bản đồ trừ vùng an toàn.',
      rageDescription: 'Vùng an toàn thu hẹp kèm thiên thạch truy kích liên tục.',
      color: '#FACC15',
    },
  ],
};

export function getBossPhaseByHpRatio(hpRatio: number): 1 | 2 | 3 | 4 {
  if (hpRatio <= RAID_BALANCE.PHASE_THRESHOLDS[3]) return 4;
  if (hpRatio <= RAID_BALANCE.PHASE_THRESHOLDS[2]) return 3;
  if (hpRatio <= RAID_BALANCE.PHASE_THRESHOLDS[1]) return 2;
  return 1;
}

export function getSkillsForBossPhase(phase: 1 | 2 | 3 | 4): RaidSkillMeta[] {
  return RAID_BOSS_PHASE_SKILLS[phase] || RAID_BOSS_PHASE_SKILLS[1];
}

function allocateIntegerPoolByShares(pool: number, shares: number[]): number[] {
  const safePool = Math.max(0, Math.floor(pool));
  const n = shares.length;
  if (n === 0 || safePool === 0) return new Array<number>(n).fill(0);

  const exact = shares.map((s) => safePool * s);
  const floors = exact.map((v) => Math.floor(v));
  let remainder = safePool - floors.reduce((sum, v) => sum + v, 0);

  const order = exact
    .map((v, i) => ({ i, frac: v - floors[i], share: shares[i] }))
    .sort((a, b) => (b.frac !== a.frac ? b.frac - a.frac : b.share - a.share));

  for (let k = 0; k < remainder && k < order.length; k++) {
    floors[order[k].i] += 1;
  }
  return floors;
}

export function computeRaidRewardShares(
  entries: Array<{
    fighterIndex: number;
    playerName: string;
    userId?: string;
    damageDealt: number;
    mechanicScore: number;
    supportScore: number;
    survived: boolean;
  }>,
  totalCoinPool: number,
  totalTicketPool: number = RAID_BALANCE.REWARDS.COOP_TICKET_POOL
): RaidContributionEntry[] {
  if (entries.length === 0) return [];
  const n = entries.length;
  const clampedCoinPool = Math.max(
    0,
    Math.min(RAID_BALANCE.REWARDS.COOP_POOL_MAX, Math.floor(totalCoinPool))
  );
  const clampedTicketPool = Math.max(0, Math.floor(totalTicketPool));

  const damages = entries.map((e) => Math.max(0, Number.isFinite(e.damageDealt) ? e.damageDealt : 0));
  const totalDmg = damages.reduce((s, d) => s + d, 0);
  const shares = totalDmg > 0 ? damages.map((d) => d / totalDmg) : new Array<number>(n).fill(1 / n);

  const coinsList = allocateIntegerPoolByShares(clampedCoinPool, shares);
  const ticketsList = allocateIntegerPoolByShares(clampedTicketPool, shares);

  return entries.map((e, i) => ({
    fighterIndex: e.fighterIndex,
    playerName: e.playerName,
    userId: e.userId,
    damageDealt: Math.round(damages[i]),
    mechanicScore: Math.round(e.mechanicScore),
    supportScore: Math.round(e.supportScore),
    survived: e.survived,
    shareRatio: Math.round(shares[i] * 1000) / 1000,
    coinsAwarded: coinsList[i],
    ticketsAwarded: ticketsList[i],
  }));
}
