import { getDailyPeriodKey } from './missions';
import { DailyWheelState, SaveData } from './types';

export type WheelRewardKind = 'tickets';

export interface WheelSegmentDef {
  id: string;
  label: string;
  shortLabel: string;
  rarity: string;
  kind: WheelRewardKind;
  tickets: number;
  weight: number;
  sliceColor: string;
  accentColor: string;
  textColor: string;
}

export const WHEEL_SEGMENTS: WheelSegmentDef[] = [
  {
    id: 'tickets_1_a',
    label: '+1 Vé Gacha',
    shortLabel: '1 Vé',
    rarity: 'Thường',
    kind: 'tickets',
    tickets: 1,
    weight: 22,
    sliceColor: '#1E293B',
    accentColor: '#94A3B8',
    textColor: '#F8FAFC',
  },
  {
    id: 'tickets_2_a',
    label: '+2 Vé Gacha',
    shortLabel: '2 Vé',
    rarity: 'Khá',
    kind: 'tickets',
    tickets: 2,
    weight: 20,
    sliceColor: '#064E3B',
    accentColor: '#34D399',
    textColor: '#ECFDF5',
  },
  {
    id: 'tickets_1_b',
    label: '+1 Vé Gacha',
    shortLabel: '1 Vé',
    rarity: 'Thường',
    kind: 'tickets',
    tickets: 1,
    weight: 18,
    sliceColor: '#0C4A6E',
    accentColor: '#38BDF8',
    textColor: '#F0F9FF',
  },
  {
    id: 'tickets_3',
    label: '+3 Vé Gacha',
    shortLabel: '3 Vé',
    rarity: 'Hiếm',
    kind: 'tickets',
    tickets: 3,
    weight: 13,
    sliceColor: '#701A75',
    accentColor: '#F472B6',
    textColor: '#FDF4FF',
  },
  {
    id: 'tickets_2_b',
    label: '+2 Vé Gacha',
    shortLabel: '2 Vé',
    rarity: 'Khá',
    kind: 'tickets',
    tickets: 2,
    weight: 11,
    sliceColor: '#4C1D95',
    accentColor: '#A78BFA',
    textColor: '#F5F3FF',
  },
  {
    id: 'tickets_4',
    label: '+4 Vé Gacha',
    shortLabel: '4 Vé',
    rarity: 'Quý',
    kind: 'tickets',
    tickets: 4,
    weight: 8,
    sliceColor: '#134E4A',
    accentColor: '#2DD4BF',
    textColor: '#F0FDFA',
  },
  {
    id: 'tickets_5',
    label: '+5 Vé Gacha',
    shortLabel: '5 Vé',
    rarity: 'Sử Thi',
    kind: 'tickets',
    tickets: 5,
    weight: 5,
    sliceColor: '#78350F',
    accentColor: '#FBBF24',
    textColor: '#FFFBEB',
  },
  {
    id: 'tickets_10',
    label: '+10 Vé Gacha · JACKPOT',
    shortLabel: '10 Vé',
    rarity: 'Huyền Thoại',
    kind: 'tickets',
    tickets: 10,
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
  ticketsAdded: number;
}

export function applyDailyWheelReward(
  prev: SaveData,
  segment: WheelSegmentDef,
  date = new Date(),
  _coinMultiplier = 1
): AppliedWheelReward {
  const today = getDailyPeriodKey(date);
  const prevWheel = prev.dailyWheel || { lastSpinDate: '', totalSpins: 0, history: [] };
  const ticketsAdded = Math.max(1, Math.floor(segment.tickets || 1));

  const headline = `+${ticketsAdded} Vé Gacha`;
  const detail =
    segment.id === 'tickets_10'
      ? `Trúng giải Độc Đắc! ${ticketsAdded} Vé Gacha Skin đã được cộng trực tiếp vào kho của bạn.`
      : `${ticketsAdded} Vé Gacha Skin đã được cộng trực tiếp vào kho để quay Skin.`;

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
    skinTickets: Math.min(999, (prev.skinTickets || 0) + ticketsAdded),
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
    isJackpot: ticketsAdded >= 5,
    ticketsAdded,
  };
}
