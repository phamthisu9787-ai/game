import { CHARACTERS } from './characters';
import { getDailyPeriodKey } from './missions';
import { ACCESSORIES, getExpertWinsForChar, REQUIRED_EXPERT_WINS_TO_UNLOCK } from './shopData';
import { DailyWheelState, SaveData } from './types';

export type WheelRewardKind = 'coins' | 'expert_win' | 'accessory';

export interface WheelSegmentDef {
  id: string;
  label: string;
  shortLabel: string;
  rarity: string;
  kind: WheelRewardKind;
  coins?: number;
  weight: number;
  sliceColor: string;
  accentColor: string;
  textColor: string;
}

export const WHEEL_SEGMENTS: WheelSegmentDef[] = [
  {
    id: 'coins_30',
    label: '+30 Vàng',
    shortLabel: '30 Vàng',
    rarity: 'Thường',
    kind: 'coins',
    coins: 30,
    weight: 22,
    sliceColor: '#1E293B',
    accentColor: '#94A3B8',
    textColor: '#F8FAFC',
  },
  {
    id: 'coins_60',
    label: '+60 Vàng',
    shortLabel: '60 Vàng',
    rarity: 'Khá',
    kind: 'coins',
    coins: 60,
    weight: 20,
    sliceColor: '#064E3B',
    accentColor: '#34D399',
    textColor: '#ECFDF5',
  },
  {
    id: 'coins_100',
    label: '+100 Vàng',
    shortLabel: '100 Vàng',
    rarity: 'Hiếm',
    kind: 'coins',
    coins: 100,
    weight: 16,
    sliceColor: '#0C4A6E',
    accentColor: '#38BDF8',
    textColor: '#F0F9FF',
  },
  {
    id: 'expert_win',
    label: '+1 Thắng Expert',
    shortLabel: '+1 Expert',
    rarity: 'Đặc Biệt',
    kind: 'expert_win',
    weight: 11,
    sliceColor: '#701A75',
    accentColor: '#F472B6',
    textColor: '#FDF4FF',
  },
  {
    id: 'coins_150',
    label: '+150 Vàng',
    shortLabel: '150 Vàng',
    rarity: 'Quý',
    kind: 'coins',
    coins: 150,
    weight: 12,
    sliceColor: '#4C1D95',
    accentColor: '#A78BFA',
    textColor: '#F5F3FF',
  },
  {
    id: 'free_accessory',
    label: 'Phụ Kiện Ngẫu Nhiên',
    shortLabel: 'Phụ Kiện',
    rarity: 'Cực Hiếm',
    kind: 'accessory',
    weight: 8,
    sliceColor: '#134E4A',
    accentColor: '#2DD4BF',
    textColor: '#F0FDFA',
  },
  {
    id: 'coins_250',
    label: '+250 Vàng',
    shortLabel: '250 Vàng',
    rarity: 'Sử Thi',
    kind: 'coins',
    coins: 250,
    weight: 8,
    sliceColor: '#78350F',
    accentColor: '#FBBF24',
    textColor: '#FFFBEB',
  },
  {
    id: 'coins_500',
    label: '+500 Vàng · JACKPOT',
    shortLabel: '500 Vàng',
    rarity: 'Huyền Thoại',
    kind: 'coins',
    coins: 500,
    weight: 3,
    sliceColor: '#7F1D1D',
    accentColor: '#FDE047',
    textColor: '#FEF9C3',
  },
];

export const TOTAL_WHEEL_WEIGHT = WHEEL_SEGMENTS.reduce((sum, s) => sum + s.weight, 0);

export function canSpinDailyWheel(wheel?: DailyWheelState, date = new Date()): boolean {
  const today = getDailyPeriodKey(date);
  return wheel?.lastSpinDate !== today;
}

export function getMsUntilNextDailyReset(date = new Date()): number {
  const nextMidnight = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1, 0, 0, 0, 0);
  return Math.max(0, nextMidnight.getTime() - date.getTime());
}

export function formatCountdownMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function rollDailyWheelSegment(): { index: number; segment: WheelSegmentDef } {
  let r = Math.random() * TOTAL_WHEEL_WEIGHT;
  for (let i = 0; i < WHEEL_SEGMENTS.length; i++) {
    r -= WHEEL_SEGMENTS[i].weight;
    if (r <= 0) {
      return { index: i, segment: WHEEL_SEGMENTS[i] };
    }
  }
  const fallbackIdx = 0;
  return { index: fallbackIdx, segment: WHEEL_SEGMENTS[fallbackIdx] };
}

export interface AppliedWheelReward {
  nextSave: SaveData;
  headline: string;
  detail: string;
  isJackpot: boolean;
}

export function applyDailyWheelReward(
  prev: SaveData,
  segment: WheelSegmentDef,
  date = new Date(),
  coinMultiplier = 1
): AppliedWheelReward {
  const mult = Math.max(1, Math.floor(coinMultiplier));
  const today = getDailyPeriodKey(date);
  const prevWheel = prev.dailyWheel || { lastSpinDate: '', totalSpins: 0, history: [] };

  let coinsAdded = 0;
  let unlockedAccs = [...prev.unlockedAccessories];
  let accLevels = { ...prev.accessoryLevels };
  let expertWinsByChar = { ...(prev.stats.expertWinsByChar || {}) };
  let headline = segment.label;
  let detail = '';

  if (segment.kind === 'coins') {
    const baseCoins = segment.coins || 30;
    coinsAdded = baseCoins * mult;
    headline =
      mult > 1
        ? `+${coinsAdded.toLocaleString()} Vàng (x${mult})`
        : `+${coinsAdded.toLocaleString()} Vàng`;
    detail =
      segment.id === 'coins_500'
        ? `Trúng giải Độc Đắc! ${coinsAdded.toLocaleString()} Vàng đã được cộng trực tiếp vào tài khoản của bạn.`
        : `${coinsAdded.toLocaleString()} Vàng đã được cộng vào số dư Cửa hàng.`;
  } else if (segment.kind === 'expert_win') {
    const candidates = CHARACTERS.filter(
      (c) =>
        c.category === 'shop' &&
        !prev.unlockedCharacters.includes(c.id) &&
        getExpertWinsForChar(expertWinsByChar, c.id) < REQUIRED_EXPERT_WINS_TO_UNLOCK
    );
    if (candidates.length > 0) {
      const picked = candidates[Math.floor(Math.random() * candidates.length)];
      const nextCount = getExpertWinsForChar(expertWinsByChar, picked.id) + 1;
      expertWinsByChar[picked.id] = nextCount;
      headline = `+1 Thắng Expert (${picked.name})`;
      detail = `Tiến độ mở khóa ${picked.name} tăng lên ${nextCount}/${REQUIRED_EXPERT_WINS_TO_UNLOCK} trận thắng Bot Expert!`;
    } else {
      coinsAdded = 120 * mult;
      headline =
        mult > 1
          ? `+${coinsAdded.toLocaleString()} Vàng (Quy Đổi x${mult})`
          : '+120 Vàng (Quy Đổi)';
      detail = `Bạn đã hoàn thành toàn bộ mốc thắng Expert mở khóa nhân vật — nhận ngay ${coinsAdded.toLocaleString()} Vàng thay thế.`;
    }
  } else if (segment.kind === 'accessory') {
    const lockedAccs = ACCESSORIES.filter((a) => !unlockedAccs.includes(a.id));
    if (lockedAccs.length > 0) {
      const picked = lockedAccs[Math.floor(Math.random() * lockedAccs.length)];
      unlockedAccs.push(picked.id);
      accLevels[picked.id] = Math.max(1, accLevels[picked.id] || 1);
      headline = `Nhận Phụ Kiện: ${picked.name}`;
      detail = `${picked.description} (Có thể trang bị ngay trong Shop & Accessories)`;
    } else {
      coinsAdded = 180 * mult;
      headline =
        mult > 1
          ? `+${coinsAdded.toLocaleString()} Vàng (Quy Đổi x${mult})`
          : '+180 Vàng (Quy Đổi)';
      detail = `Bạn đã sở hữu toàn bộ Phụ Kiện trong Cửa hàng — nhận ngay ${coinsAdded.toLocaleString()} Vàng thay thế.`;
    }
  }

  const nextHistory = [
    {
      date: today,
      rewardId: segment.id,
      label: headline,
    },
    ...(prevWheel.history || []),
  ].slice(0, 10);

  const nextSave: SaveData = {
    ...prev,
    coins: prev.coins + coinsAdded,
    unlockedAccessories: unlockedAccs,
    accessoryLevels: accLevels,
    stats: {
      ...prev.stats,
      totalCoinsEarned: prev.stats.totalCoinsEarned + coinsAdded,
      expertWinsByChar,
    },
    dailyWheel: {
      lastSpinDate: today,
      totalSpins: prevWheel.totalSpins + 1,
      history: nextHistory,
    },
  };

  return {
    nextSave,
    headline,
    detail,
    isJackpot: segment.id === 'coins_500' || segment.kind === 'accessory',
  };
}
