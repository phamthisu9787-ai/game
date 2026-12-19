import { getDailyPeriodKey } from './missions';
import { BossDailyState } from './types';

// Mỗi ngày chỉ được khiêu chiến Boss tối đa 3 lần (thắng hay thua đều tính 1 lượt).
export const BOSS_DAILY_LIMIT = 3;

export function sanitizeBossDaily(raw: Partial<BossDailyState> | undefined | null): BossDailyState {
  const date = raw && typeof raw.date === 'string' ? raw.date.slice(0, 20) : '';
  const count =
    raw && typeof raw.count === 'number' && Number.isFinite(raw.count)
      ? Math.max(0, Math.floor(raw.count))
      : 0;
  return { date, count };
}

export function getBossAttemptsUsed(state?: Partial<BossDailyState> | null, date = new Date()): number {
  if (!state || state.date !== getDailyPeriodKey(date)) return 0;
  return sanitizeBossDaily(state).count;
}

export function getBossAttemptsLeft(state?: Partial<BossDailyState> | null, date = new Date()): number {
  return Math.max(0, BOSS_DAILY_LIMIT - getBossAttemptsUsed(state, date));
}

export function canFightBossToday(state?: Partial<BossDailyState> | null, date = new Date()): boolean {
  return getBossAttemptsLeft(state, date) > 0;
}

// Trừ 1 lượt (tự reset khi sang ngày mới).
export function consumeBossAttempt(state?: Partial<BossDailyState> | null, date = new Date()): BossDailyState {
  return {
    date: getDailyPeriodKey(date),
    count: Math.min(BOSS_DAILY_LIMIT, getBossAttemptsUsed(state, date) + 1),
  };
}

// Dùng ở server: gộp trạng thái cũ & mới, không cho client "hồi" lại lượt trong cùng ngày.
export function mergeBossDaily(
  current: Partial<BossDailyState> | undefined | null,
  incoming: Partial<BossDailyState> | undefined | null
): BossDailyState {
  const a = sanitizeBossDaily(current);
  const b = sanitizeBossDaily(incoming);
  if (a.date > b.date) return a;
  if (b.date > a.date) return b;
  return { date: a.date, count: Math.max(a.count, b.count) };
}
