import { getDailyPeriodKey } from './missions';
import { TowerDailyState } from './types';

// Mỗi ngày chỉ được tham gia Leo Tháp tối đa 2 lần (tính khi bắt đầu Tầng 1).
export const TOWER_DAILY_LIMIT = 2;

export function sanitizeTowerDaily(raw: Partial<TowerDailyState> | undefined | null): TowerDailyState {
  const date = raw && typeof raw.date === 'string' ? raw.date.slice(0, 20) : '';
  const count =
    raw && typeof raw.count === 'number' && Number.isFinite(raw.count)
      ? Math.max(0, Math.floor(raw.count))
      : 0;
  return { date, count };
}

export function getTowerAttemptsUsed(state?: Partial<TowerDailyState> | null, date = new Date()): number {
  if (!state || state.date !== getDailyPeriodKey(date)) return 0;
  return sanitizeTowerDaily(state).count;
}

export function getTowerAttemptsLeft(state?: Partial<TowerDailyState> | null, date = new Date()): number {
  return Math.max(0, TOWER_DAILY_LIMIT - getTowerAttemptsUsed(state, date));
}

export function canClimbTowerToday(state?: Partial<TowerDailyState> | null, date = new Date()): boolean {
  return getTowerAttemptsLeft(state, date) > 0;
}

// Trừ 1 lượt Leo Tháp (tự reset khi sang ngày mới).
export function consumeTowerAttempt(state?: Partial<TowerDailyState> | null, date = new Date()): TowerDailyState {
  return {
    date: getDailyPeriodKey(date),
    count: Math.min(TOWER_DAILY_LIMIT, getTowerAttemptsUsed(state, date) + 1),
  };
}

// Dùng ở server: gộp trạng thái cũ & mới, không cho client "hồi" lại lượt trong cùng ngày.
export function mergeTowerDaily(
  current: Partial<TowerDailyState> | undefined | null,
  incoming: Partial<TowerDailyState> | undefined | null
): TowerDailyState {
  const a = sanitizeTowerDaily(current);
  const b = sanitizeTowerDaily(incoming);
  if (a.date > b.date) return a;
  if (b.date > a.date) return b;
  return { date: a.date, count: Math.max(a.count, b.count) };
}
