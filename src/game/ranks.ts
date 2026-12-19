export type RankTierId = 'dong' | 'bac' | 'vang' | 'bach_kim' | 'kim_cuong' | 'huyen_thoai';

export interface RankTierDef {
  id: RankTierId;
  name: string;
  minPoints: number;
  color: string;
  accentColor: string;
  bgColor: string;
  gemCount: number;
}

export interface TitleDef {
  id: string;
  name: string;
  color: string;
  description: string;
}

export const RANK_BALANCE = {
  INITIAL_POINTS: 100,
  ONLINE_WIN_POINTS: 28,
  ONLINE_LOSS_POINTS: -14,
  ONLINE_WIN_TICKETS: 0,
  ONLINE_LOSS_TICKETS: 0,
  NORMAL_BOT_WIN_POINTS: 5,
  HARD_BOT_WIN_POINTS: 10,
  EXPERT_BOT_WIN_POINTS: 20,
  EXPERT_BOSS_WIN_POINTS: 100,
  COOP_RAID_CLEAR_POINTS: 80,
  FLAWLESS_BONUS_POINTS: 8,
  MIN_POINTS: 0,
} as const;

export const BOT_WIN_RP_BY_DIFFICULTY: Record<'easy' | 'normal' | 'hard' | 'expert', number> = {
  easy: 0,
  normal: RANK_BALANCE.NORMAL_BOT_WIN_POINTS,
  hard: RANK_BALANCE.HARD_BOT_WIN_POINTS,
  expert: RANK_BALANCE.EXPERT_BOT_WIN_POINTS,
};

/**
 * Hệ số RP theo thể thức khi đấu Bot (số hiệp cần thắng = floor(tổng hiệp / 2) + 1):
 *  - Bo1 (cần 1 hiệp)  : x0.5  — ván ngắn, may rủi cao
 *  - Bo3 (cần 2 hiệp)  : x1.0  — mức chuẩn (giữ nguyên bảng RP cũ)
 *  - Bo5 trở lên (>=3) : x1.5  — ván dài, đòi hỏi bền bỉ (chặn trần để không cày RP bằng Bo15)
 */
export const BOT_RP_FORMAT_MULTIPLIER = { bo1: 0.5, bo3: 1, bo5: 1.5 } as const;

export function getBotRpFormatMultiplier(totalRounds: number | undefined): number {
  const rounds = Number.isFinite(totalRounds) ? Math.floor(Number(totalRounds)) : 3;
  if (rounds <= 1) return BOT_RP_FORMAT_MULTIPLIER.bo1;
  if (rounds === 2 || rounds === 3) return BOT_RP_FORMAT_MULTIPLIER.bo3;
  return BOT_RP_FORMAT_MULTIPLIER.bo5;
}

export function getBotWinRankPoints(difficulty: string | undefined, totalRounds?: number): number {
  const key = (difficulty && difficulty in BOT_WIN_RP_BY_DIFFICULTY ? difficulty : 'normal') as
    | 'easy'
    | 'normal'
    | 'hard'
    | 'expert';
  const base = BOT_WIN_RP_BY_DIFFICULTY[key];
  if (base <= 0) return 0;
  // Không truyền số hiệp => coi như Bo3 (mức chuẩn)
  return Math.max(1, Math.round(base * getBotRpFormatMultiplier(totalRounds)));
}

// RP khi thắng Boss solo theo độ khó (Boss cho nhiều RP hơn hẳn đánh Bot)
export const BOSS_WIN_RP_BY_DIFFICULTY: Record<'easy' | 'normal' | 'hard' | 'expert', number> = {
  easy: 10,
  normal: 30,
  hard: 60,
  expert: 100,
};
// Thưởng thêm khi hạ Boss mà không mất giọt máu nào
export const BOSS_NO_HP_LOST_RP_BONUS: Record<'easy' | 'normal' | 'hard' | 'expert', number> = {
  easy: 2,
  normal: 5,
  hard: 12,
  expert: 20,
};

export function getBossWinRankPoints(
  difficulty: string | undefined,
  noHpLost: boolean
): number {
  const key = (difficulty && difficulty in BOSS_WIN_RP_BY_DIFFICULTY ? difficulty : 'normal') as
    | 'easy'
    | 'normal'
    | 'hard'
    | 'expert';
  return BOSS_WIN_RP_BY_DIFFICULTY[key] + (noHpLost ? BOSS_NO_HP_LOST_RP_BONUS[key] : 0);
}

export const RANK_TIERS: RankTierDef[] = [
  {
    id: 'dong',
    name: 'Đồng',
    minPoints: 0,
    color: '#CD7F32',
    accentColor: '#FDBA74',
    bgColor: '#451A03',
    gemCount: 1,
  },
  {
    id: 'bac',
    name: 'Bạc',
    minPoints: 300,
    color: '#CBD5E1',
    accentColor: '#F8FAFC',
    bgColor: '#1E293B',
    gemCount: 2,
  },
  {
    id: 'vang',
    name: 'Vàng',
    minPoints: 700,
    color: '#FACC15',
    accentColor: '#FEF08A',
    bgColor: '#422006',
    gemCount: 3,
  },
  {
    id: 'bach_kim',
    name: 'Bạch Kim',
    minPoints: 1200,
    color: '#2DD4BF',
    accentColor: '#99F6E4',
    bgColor: '#042F2E',
    gemCount: 4,
  },
  {
    id: 'kim_cuong',
    name: 'Kim Cương',
    minPoints: 1800,
    color: '#38BDF8',
    accentColor: '#E0F2FE',
    bgColor: '#082F49',
    gemCount: 5,
  },
  {
    id: 'huyen_thoai',
    name: 'Huyền Thoại',
    minPoints: 2600,
    color: '#F43F5E',
    accentColor: '#FDE047',
    bgColor: '#4C0519',
    gemCount: 6,
  },
];

export const TITLES_CATALOG: TitleDef[] = [
  {
    id: 'title_rookie',
    name: 'Chiến Binh Đấu Trường',
    color: '#94A3B8',
    description: 'Danh hiệu khởi đầu của mọi chiến binh Frx Arena.',
  },
  {
    id: 'title_untouchable',
    name: 'Bất Khả Xâm Phạm',
    color: '#38BDF8',
    description: 'Đạt được khi chiến thắng trận Expert mà không bị trúng đòn.',
  },
  {
    id: 'title_boss_slayer',
    name: 'Kẻ Diệt Hắc Đế',
    color: '#F97316',
    description: 'Hạ gục Boss Expert mà không mất một giọt máu nào.',
  },
  {
    id: 'title_immortal_squad',
    name: 'Đội Hình Bất Tử',
    color: '#34D399',
    description: 'Hoàn thành Co-op Raid Boss khi cả đội không ai gục ngã.',
  },
  {
    id: 'title_death_defier',
    name: 'Nghịch Mệnh Sinh Tồn',
    color: '#F43F5E',
    description: 'Lật kèo ở ngưỡng máu cực thấp (≤ 5% HP) tại độ khó Expert.',
  },
  {
    id: 'title_skin_collector',
    name: 'Sưu Tập Huyền Thoại',
    color: '#C084FC',
    description: 'Sở hữu từ 8 Skin trở lên hoặc quay trúng Skin Huyền Thoại.',
  },
  {
    id: 'title_legend',
    name: 'Chí Tôn Huyền Thoại',
    color: '#FACC15',
    description: 'Chạm mốc Rank Huyền Thoại (2.600+ Điểm Rank).',
  },
];

export function getRankByPoints(points: number): RankTierDef {
  const safe = Math.max(0, Number.isFinite(points) ? points : 0);
  let matched = RANK_TIERS[0];
  for (const tier of RANK_TIERS) {
    if (safe >= tier.minPoints) matched = tier;
  }
  return matched;
}

export function getNextRankTier(points: number): RankTierDef | null {
  const safe = Math.max(0, Number.isFinite(points) ? points : 0);
  for (const tier of RANK_TIERS) {
    if (safe < tier.minPoints) return tier;
  }
  return null;
}

export function getTitleById(id: string | null | undefined): TitleDef {
  return TITLES_CATALOG.find((t) => t.id === id) || TITLES_CATALOG[0];
}

export function drawRankBadgeToCanvas(
  ctx: CanvasRenderingContext2D,
  points: number,
  size: number,
  animTime = 0
): void {
  const tier = getRankByPoints(points);
  ctx.clearRect(0, 0, size, size);
  const cx = size * 0.5;
  const cy = size * 0.52;
  const s = size / 64;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);

  // Outer aura ring for Platinum+
  if (tier.gemCount >= 4) {
    const pulse = 1 + Math.sin(animTime * 3) * 0.05;
    ctx.save();
    ctx.scale(pulse, pulse);
    ctx.strokeStyle = tier.color;
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, -1, 27, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Angelic / Dragon Wings for Diamond & Legendary
  if (tier.gemCount >= 5) {
    for (const side of [-1, 1]) {
      ctx.fillStyle = tier.id === 'huyen_thoai' ? '#FDE047' : tier.color;
      ctx.beginPath();
      ctx.moveTo(side * 15, -4);
      ctx.lineTo(side * 29, -15);
      ctx.lineTo(side * 25, -2);
      ctx.lineTo(side * 28, 7);
      ctx.lineTo(side * 14, 9);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Shield body
  ctx.fillStyle = tier.bgColor;
  ctx.strokeStyle = tier.color;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, -24);
  ctx.lineTo(19, -15);
  ctx.lineTo(17, 6);
  ctx.quadraticCurveTo(10, 19, 0, 25);
  ctx.quadraticCurveTo(-10, 19, -17, 6);
  ctx.lineTo(-19, -15);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Inner trim
  ctx.strokeStyle = tier.accentColor;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, -18);
  ctx.lineTo(13, -11);
  ctx.lineTo(11.5, 4);
  ctx.quadraticCurveTo(7, 13, 0, 18);
  ctx.quadraticCurveTo(-7, 13, -11.5, 4);
  ctx.lineTo(-13, -11);
  ctx.closePath();
  ctx.stroke();

  // Center core / crown
  if (tier.id === 'huyen_thoai') {
    // Golden Crown
    ctx.fillStyle = '#FACC15';
    ctx.beginPath();
    ctx.moveTo(-10, 4);
    ctx.lineTo(-11, -8);
    ctx.lineTo(-4, -2);
    ctx.lineTo(0, -12);
    ctx.lineTo(4, -2);
    ctx.lineTo(11, -8);
    ctx.lineTo(10, 4);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#FFFBEB';
    ctx.lineWidth = 1;
    ctx.stroke();
  } else if (tier.id === 'kim_cuong') {
    ctx.fillStyle = '#E0F2FE';
    ctx.beginPath();
    ctx.moveTo(0, -12);
    ctx.lineTo(10, -1);
    ctx.lineTo(0, 11);
    ctx.lineTo(-10, -1);
    ctx.closePath();
    ctx.fill();
  } else {
    // Tiered Chevron + Gems
    ctx.strokeStyle = tier.accentColor;
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    for (let i = 0; i < Math.min(3, tier.gemCount); i++) {
      const yOff = -4 + i * 5;
      ctx.beginPath();
      ctx.moveTo(-7, yOff + 2);
      ctx.lineTo(0, yOff - 3);
      ctx.lineTo(7, yOff + 2);
      ctx.stroke();
    }
  }

  // Bottom star pips
  const pips = Math.min(5, tier.gemCount);
  const startX = -((pips - 1) * 5) / 2;
  for (let i = 0; i < pips; i++) {
    ctx.fillStyle = tier.accentColor;
    ctx.beginPath();
    ctx.arc(startX + i * 5, 13, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}
