import { getWeeklyPeriodKey } from './missions';
import { RAID_BOSS_ID } from './raidBoss';
import type { BotDifficulty, WeatherType } from './types';

export interface WeeklyChallengeDef {
  id: string;
  title: string;
  subtitle: string;
  ruleSummary: string;
  playerCharId: string;
  opponentCharId: string;
  opponentType: 'bot' | 'boss';
  botDifficulty: BotDifficulty;
  mapId: string;
  weather: WeatherType;
  rageEnabled: boolean;
  roundTime: number; // seconds, 0 = unlimited
  totalRounds: 1;
  rewardCoins: number;
  rewardTickets: number;
}

export const WEEKLY_CHALLENGE_MIN_CLEAR_MS = 3000;
export const WEEKLY_CHALLENGE_MAX_CLEAR_MS = 300000;
export const WEEKLY_CHALLENGE_LOCAL_KEY = 'frx_weekly_challenge_v1';

/**
 * Curated rotating pool of Weekly Challenges.
 * Every player gets the exact same character, map, weather, opponent & fair rules (Lv.1, no accessories).
 * Fastest clear time ranks #1!
 */
export const WEEKLY_CHALLENGE_POOL: WeeklyChallengeDef[] = [
  {
    id: 'wc_spider_vs_gojo',
    title: 'Nhện Đại Chiến Vô Hạn',
    subtitle: 'Dùng Spider Man hạ gục Gojo nhanh nhất trên nóc Thành Phố Neon!',
    ruleSummary: 'Bo1 · Lv.1 · Không phụ kiện · Nộ bật · Mưa đêm',
    playerCharId: 'spiderman',
    opponentCharId: 'gojo',
    opponentType: 'bot',
    botDifficulty: 'hard',
    mapId: 'city',
    weather: 'rain',
    rageEnabled: true,
    roundTime: 180,
    totalRounds: 1,
    rewardCoins: 500,
    rewardTickets: 3,
  },
  {
    id: 'wc_kensei_vs_sukuna',
    title: 'Trảm Vương Trong Sương',
    subtitle: 'Không có Nộ, chỉ kỹ năng thuần túy: Kensei đối đầu Sukuna!',
    ruleSummary: 'Bo1 · Lv.1 · Không phụ kiện · TẮT Nộ · Sương mù',
    playerCharId: 'kensei',
    opponentCharId: 'sukuna',
    opponentType: 'bot',
    botDifficulty: 'expert',
    mapId: 'forest',
    weather: 'fog',
    rageEnabled: false,
    roundTime: 180,
    totalRounds: 1,
    rewardCoins: 550,
    rewardTickets: 4,
  },
  {
    id: 'wc_doraemon_boss',
    title: 'Bảo Bối Chống Hư Không',
    subtitle: 'Cầm Doraemon solo Boss Hắc Đế Hư Không tại Trạm Vũ Trụ!',
    ruleSummary: 'Bo1 · Lv.1 · Không phụ kiện · Trọng lực thấp · Boss Normal',
    playerCharId: 'doraemon',
    opponentCharId: RAID_BOSS_ID,
    opponentType: 'boss',
    botDifficulty: 'normal',
    mapId: 'space',
    weather: 'sunny',
    rageEnabled: true,
    roundTime: 180,
    totalRounds: 1,
    rewardCoins: 600,
    rewardTickets: 4,
  },
  {
    id: 'wc_jungle_mahoraga',
    title: 'Rừng Xanh Phản Công',
    subtitle: 'Tận dụng nội tại địa hình Rừng Ma Thuật cùng Jungle Boy tốc chiến Mahoraga!',
    ruleSummary: 'Bo1 · Lv.1 · Không phụ kiện · Nộ bật · Nắng nhẹ',
    playerCharId: 'jungle_boy',
    opponentCharId: 'mahoraga',
    opponentType: 'bot',
    botDifficulty: 'expert',
    mapId: 'forest',
    weather: 'sunny',
    rageEnabled: true,
    roundTime: 180,
    totalRounds: 1,
    rewardCoins: 550,
    rewardTickets: 3,
  },
  {
    id: 'wc_goku_volcano',
    title: 'Huyết Chiến Núi Lửa',
    subtitle: 'Goku tốc công Hỏa Quyền Pyra giữa biển dung nham nóng rực!',
    ruleSummary: 'Bo1 · Lv.1 · Không phụ kiện · Nộ bật · Sóng nhiệt',
    playerCharId: 'goku',
    opponentCharId: 'pyra',
    opponentType: 'bot',
    botDifficulty: 'expert',
    mapId: 'volcano',
    weather: 'heatwave',
    rageEnabled: true,
    roundTime: 180,
    totalRounds: 1,
    rewardCoins: 500,
    rewardTickets: 3,
  },
  {
    id: 'wc_gojo_snowpeak',
    title: 'Vô Cực Đỉnh Tuyết',
    subtitle: 'Đọ độ lạnh trên sàn băng trơn trượt: Gojo vs Glacius!',
    ruleSummary: 'Bo1 · Lv.1 · Không phụ kiện · Nộ bật · Bão tuyết',
    playerCharId: 'gojo',
    opponentCharId: 'glacius',
    opponentType: 'bot',
    botDifficulty: 'expert',
    mapId: 'snowpeak',
    weather: 'blizzard',
    rageEnabled: true,
    roundTime: 180,
    totalRounds: 1,
    rewardCoins: 500,
    rewardTickets: 3,
  },
  {
    id: 'wc_ryu_factory',
    title: 'Quyền Vương Cơ Khí',
    subtitle: 'Tốc độ và phá giáp: Ryu đối đầu Hakari trên băng chuyền Nhà Máy!',
    ruleSummary: 'Bo1 · Lv.1 · Không phụ kiện · Nộ bật · Dông sét',
    playerCharId: 'ryu',
    opponentCharId: 'hakari',
    opponentType: 'bot',
    botDifficulty: 'expert',
    mapId: 'factory',
    weather: 'thunderstorm',
    rageEnabled: true,
    roundTime: 180,
    totalRounds: 1,
    rewardCoins: 550,
    rewardTickets: 3,
  },
  {
    id: 'wc_xibeo_colosseum',
    title: 'Đại Ca Đấu Trường Cổ',
    subtitle: 'Dùng Xị Béo dọn dẹp Luffy nhanh nhất dưới cơn bão cát!',
    ruleSummary: 'Bo1 · Lv.1 · Không phụ kiện · Nộ bật · Bão cát',
    playerCharId: 'xi_beo',
    opponentCharId: 'luffy',
    opponentType: 'bot',
    botDifficulty: 'hard',
    mapId: 'colosseum',
    weather: 'sandstorm',
    rageEnabled: true,
    roundTime: 180,
    totalRounds: 1,
    rewardCoins: 500,
    rewardTickets: 3,
  },
  {
    id: 'wc_megumi_boss',
    title: 'Ảnh Pháp Diệt Đế',
    subtitle: 'Điều khiển Megumi hạ gục Boss Hắc Đế trên Thiên Đàn Mây Trời!',
    ruleSummary: 'Bo1 · Lv.1 · Không phụ kiện · Nộ bật · Boss Normal',
    playerCharId: 'megumi',
    opponentCharId: RAID_BOSS_ID,
    opponentType: 'boss',
    botDifficulty: 'normal',
    mapId: 'sky_sanctum',
    weather: 'sunny',
    rageEnabled: true,
    roundTime: 180,
    totalRounds: 1,
    rewardCoins: 600,
    rewardTickets: 4,
  },
  {
    id: 'wc_luffy_express',
    title: 'Tốc Chiến Cao Tốc',
    subtitle: 'Luffy đối đầu Spider Man trên Tuyến Tàu Cao Tốc di động!',
    ruleSummary: 'Bo1 · Lv.1 · Không phụ kiện · TẮT Nộ · Mưa rào',
    playerCharId: 'luffy',
    opponentCharId: 'spiderman',
    opponentType: 'bot',
    botDifficulty: 'expert',
    mapId: 'cyber_express',
    weather: 'rain',
    rageEnabled: false,
    roundTime: 180,
    totalRounds: 1,
    rewardCoins: 550,
    rewardTickets: 4,
  },
];

function hashWeekKey(weekKey: string): number {
  // Parse YYYY-Www if valid so consecutive weeks NEVER repeat back-to-back!
  const match = /^(\d{4})-W(\d{2})$/.exec(weekKey);
  if (match) {
    const year = Number(match[1]);
    const week = Number(match[2]);
    return year * 53 + week;
  }
  let h = 0;
  for (let i = 0; i < weekKey.length; i++) {
    h = (h * 31 + weekKey.charCodeAt(i)) >>> 0;
  }
  return h;
}

export function getWeeklyChallengeForKey(weekKey = getWeeklyPeriodKey()): WeeklyChallengeDef {
  const idx = Math.abs(hashWeekKey(weekKey)) % WEEKLY_CHALLENGE_POOL.length;
  return WEEKLY_CHALLENGE_POOL[idx];
}

export function getCurrentWeeklyChallenge(date = new Date()): {
  weekKey: string;
  challenge: WeeklyChallengeDef;
} {
  const weekKey = getWeeklyPeriodKey(date);
  return {
    weekKey,
    challenge: getWeeklyChallengeForKey(weekKey),
  };
}

/**
 * Returns remaining milliseconds until next Monday 00:00 local/UTC boundary matching getWeeklyPeriodKey.
 */
export function getMsUntilNextWeeklyReset(now = new Date()): number {
  const utcNow = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
    now.getUTCHours(),
    now.getUTCMinutes(),
    now.getUTCSeconds()
  );
  const day = now.getUTCDay(); // 0 = Sun, 1 = Mon, ...
  const daysUntilMon = day === 0 ? 1 : 8 - day;
  const nextMonday = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + daysUntilMon,
    0,
    0,
    0
  );
  return Math.max(0, nextMonday - utcNow);
}

export function formatClearTimeMs(ms: number | null | undefined): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return '--:--.--';
  const clamped = Math.max(0, Math.floor(ms));
  const minutes = Math.floor(clamped / 60000);
  const seconds = Math.floor((clamped % 60000) / 1000);
  const centis = Math.floor((clamped % 1000) / 10);
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(centis).padStart(2, '0')}`;
}

export function formatCountdownLabel(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  if (days > 0) return `${days} ngày ${hours} giờ`;
  if (hours > 0) return `${hours} giờ ${mins} phút`;
  return `${Math.max(1, mins)} phút`;
}

export interface LocalWeeklyChallengeSave {
  weekKey: string;
  bestMs: number | null;
  rewardClaimed: boolean;
}

export function loadLocalWeeklyChallenge(weekKey = getWeeklyPeriodKey()): LocalWeeklyChallengeSave {
  if (typeof window === 'undefined') {
    return { weekKey, bestMs: null, rewardClaimed: false };
  }
  try {
    const raw = window.localStorage.getItem(WEEKLY_CHALLENGE_LOCAL_KEY);
    if (!raw) return { weekKey, bestMs: null, rewardClaimed: false };
    const parsed = JSON.parse(raw) as Partial<LocalWeeklyChallengeSave>;
    if (parsed.weekKey !== weekKey) {
      return { weekKey, bestMs: null, rewardClaimed: false };
    }
    const bestMs =
      typeof parsed.bestMs === 'number' && Number.isFinite(parsed.bestMs) && parsed.bestMs > 0
        ? Math.floor(parsed.bestMs)
        : null;
    return {
      weekKey,
      bestMs,
      rewardClaimed: Boolean(parsed.rewardClaimed),
    };
  } catch {
    return { weekKey, bestMs: null, rewardClaimed: false };
  }
}

export function saveLocalWeeklyChallenge(data: LocalWeeklyChallengeSave): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(WEEKLY_CHALLENGE_LOCAL_KEY, JSON.stringify(data));
  } catch {
    // ignore storage quota errors
  }
}
