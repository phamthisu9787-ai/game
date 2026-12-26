import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { sanitizeBossDaily } from '../src/game/bossDaily';
import { sanitizeTowerDaily } from '../src/game/towerDaily';
import { CHARACTERS } from '../src/game/characters';
import { sanitizeEquippedCosmetic, sanitizeOwnedCosmetics } from '../src/game/cosmetics';
import { createInitialMissionState, syncMissionPeriods } from '../src/game/missions';
import {
  applyRankThresholds,
  DEFAULT_RANK_THRESHOLDS,
  getRankThresholds,
  getTitleById,
  RANK_BALANCE,
  sanitizeRankThresholds,
} from '../src/game/ranks';
import type { RankThresholdsConfig } from '../src/game/ranks';
import { getDailyPeriodKey } from '../src/game/missions';
import {
  getCurrentWeeklyChallenge,
  WEEKLY_CHALLENGE_MAX_CLEAR_MS,
  WEEKLY_CHALLENGE_MIN_CLEAR_MS,
} from '../src/game/weeklyChallenge';
import { sanitizeEquippedSkins, sanitizeOwnedSkins, sanitizeShowcaseSkins } from '../src/game/skins';
import {
  ACCESSORIES,
  ACHIEVEMENTS,
  DEFAULT_ACCESSORY_SLOTS,
  MAX_ACCESSORY_LEVEL,
  MAX_CHARACTER_LEVEL,
  sanitizeAccessorySlots,
} from '../src/game/shopData';
import { STARTER_CHARACTER_IDS } from '../src/game/storage';
import type {
  ActiveBoostsState,
  CharacterMatchSummary,
  CharacterUpgradeProgress,
  ComboHighlightClip,
  BossDailyState,
  TowerDailyState,
  DailyShopItemId,
  DailyShopItemState,
  DailyShopState,
  DailyWheelHistoryEntry,
  DailyWheelState,
  LeaderboardCategory,
  LeaderboardEntry,
  LeaderboardPeriod,
  MissionState,
  PlayerStats,
  ProfileVisibility,
  PublicPlayerProfile,
  RecentMatchSummary,
  WhatsNewGiftCodeEntry,
  WhatsNewPayload,
  WeeklyChallengeEntry,
  WeeklyChallengePublicState,
} from '../src/game/types';

export interface DbPeriodBucket {
  wins: number;
  rankPoints: number;
  highestCombo: number;
  fastestRaidMs: number | null;
  achievements: number;
}

export interface DbUserPeriodStats {
  weekKey: string;
  week: DbPeriodBucket;
  seasonKey: string;
  season: DbPeriodBucket;
}

export interface DbUser {
  id: string;
  username: string;
  usernameLower: string;
  passwordHash: string;
  createdAt: number;
  friends: string[];
  incomingRequests: string[];
  outgoingRequests: string[];
  coins: number;
  rankPoints: number;
  profileHidden: boolean;
  profileVisibility?: ProfileVisibility;
  isBanned?: boolean;
  banReason?: string;
  bannedAt?: number;
  activeBoosts?: ActiveBoostsState;
  equippedTitle: string;
  unlockedTitles: string[];
  ownedSkins: string[];
  equippedSkins: Record<string, string>;
  skinTickets: number;
  skinGachaPity: number;
  skinGachaLegendaryPity: number;
  skinGachaMythicalPity?: number;
  unlockedAchievements: string[];
  fastestRaidMs: number | null;
  highestCombo: number;
  wins: number;
  losses: number;
  unlockedCharacters: string[];
  characterLevels: Record<string, number>;
  unlockedAccessories: string[];
  accessoryLevels: Record<string, number>;
  accessorySlots?: number;
  equippedP1Accessories: string[];
  equippedP2Accessories: string[];
  ownedCosmetics?: string[];
  equippedProfileFrame?: string | null;
  equippedNameplate?: string | null;
  equippedVictoryEffect?: string | null;
  equippedModelSwap?: string | null;
  favoriteCharacters: string[];
  showcaseSkins?: string[];
  stats: PlayerStats;
  missions: MissionState;
  redeemedCodes: string[];
  dailyWheel: DailyWheelState;
  bossDaily: BossDailyState;
  towerDaily?: TowerDailyState;
  charStats: Record<string, CharacterMatchSummary>;
  recentMatches: RecentMatchSummary[];
  periodStats: DbUserPeriodStats;
  pendingGachaBrags?: PendingGachaBrag[];
  bountyCoins?: number;
}

export interface PendingGachaBrag {
  id: string;
  fromUserId: string;
  fromUsername: string;
  skinId: string;
  skinName: string;
  charId: string;
  rarity: 'legendary' | 'mythical';
  timestamp: number;
}

export interface DbSession {
  tokenHash: string;
  userId: string;
  createdAt: number;
  expiresAt: number;
}

export interface DbGiftCode {
  code: string;
  coins: number;
  unlockCharacters: string[];
  unlockAccessories: string[];
  maxUses: number;
  usedCount: number;
  createdAt: number;
}

export interface DbEventsState {
  x2CoinBoost: boolean;
  updatedAt: number;
}

export interface DbDirectMessage {
  id: string;
  fromId: string;
  toId: string;
  text: string;
  createdAt: number;
  readByRecipient: boolean;
}

interface DbFile {
  version: 1;
  users: DbUser[];
  sessions: DbSession[];
  giftCodes?: DbGiftCode[];
  events?: DbEventsState;
  directMessages?: Record<string, DbDirectMessage[]>;
  whatsNew?: WhatsNewPayload;
  customWhatsNewEnabled?: boolean;
  adminUserId?: string | null;
  rankThresholds?: RankThresholdsConfig;
  dailyShop?: DailyShopState;
  weeklyChallenges?: Record<
    string,
    {
      entries: Array<{
        userId: string;
        clearTimeMs: number;
        achievedAt: number;
      }>;
      rewardedUserIds: string[];
    }
  >;
}

export const DEFAULT_WHATS_NEW_GIFTCODES: WhatsNewGiftCodeEntry[] = [
  { code: 'TAMBIETTITANVAMRBIT', reward: '300 Xu' },
  { code: 'UPDATE7VUIVE', reward: '300 Xu' },
];

export const DEFAULT_WHATS_NEW: WhatsNewPayload = {
  version: 'UPDATE 12',
  subtitle: 'Jungle Boy • Burst Thoát Combo • Leo Tháp 10 Tầng • Truy Nã Online • Buff Ace & Nerf Kashimo',
  updatedAt: 0,
  sections: [
    {
      badge: 'TƯỚNG MỚI',
      badgeColor: 'emerald',
      title: 'Jungle Boy — Chiến Binh Rừng Xanh (850 Xu)',
      items: [
        'Nội tại: Tăng +10% toàn bộ chỉ số khi thi đấu ở map Rừng Ma Thuật và Đỉnh Tuyết Vĩnh Cửu.',
        'C1: Lao tới chém 2 nhát cắt chéo gây choáng (block được). C2: Biến ra sau quật liên tục gây choáng 1s và chảy máu 2s sau khi kết thúc. C3: Ném dây rừng kéo đối thủ gây choáng 2s (block được).',
        'Nộ C1: Gầm rừng xanh gây choáng AoE 3s. Nộ C2: Cổ thụ từ lưng lao tới quật đối thủ vào tường (1.4s). Nộ C3: Thế Phản Đòn (Counter) phá block & choáng ngược.',
      ],
    },
    {
      badge: 'COMBO & CÂN BẰNG',
      badgeColor: 'sky',
      title: 'Burst (Single & Online) • Ace • Kashimo',
      items: [
        'Rework Burst: kích hoạt BẤT KỲ LÚC NÀO (không cần bị combo ≥5 hit), tốn 50% Nộ mỗi hiệp 1 lần, gây 100 sát thương + choáng 3 giây (không đẩy lùi).',
        'Tùy chỉnh phím Burst riêng cho Player 1 ([B]) & Player 2 ([M]) trong Cài đặt, cùng nút Burst riêng tùy chỉnh vị trí/kích cỡ trên Mobile.',
        'Ace C2 (Thổi Lửa): tăng tầm rộng x2 và thổi tan chiêu Sương Tịnh cùng đạn băng. Kashimo: hồi chiêu x1.2. Đổi tên "Boss 4 Pha" thành "Boss".',
      ],
    },
    {
      badge: 'CHẾ ĐỘ MỚI',
      badgeColor: 'amber',
      title: 'Leo Tháp 10 Tầng (Single & Online 2–4P)',
      items: [
        'Bản đồ mỗi tầng bắt buộc RANDOM. Chọn 4 độ khó nhân hệ số thưởng. Tầng thường spawn dần 10–20 tướng ngẫu nhiên (trong 28 nhân vật, 1/2 HP & chỉ số, kỹ năng như Bot thật).',
        'Leo Tháp Online nằm ngay trong mục chọn Thể loại phòng đấu và yêu cầu ít nhất 2 người chơi Đội Đỏ cùng hợp lực.',
        'Sau mỗi tầng hồi +30% HP và chọn 1 trong 3 phụ kiện ngẫu nhiên MAX Lv.10. Tầng 5 & 10 là Boss Hắc Đế Hư Không (Easy).',
      ],
    },
    {
      badge: 'TRUY NÃ ONLINE',
      badgeColor: 'rose',
      title: 'Hệ Thống Truy Nã (Bounty) Online PvP',
      items: [
        'Người chơi đạt chuỗi thắng Online ≥3 trận tự động bị treo thưởng Truy Nã.',
        'Bạn có thể dùng Xu để treo thêm tiền thưởng lên người chơi khác trong Bảng Truy Nã (tại Sảnh Online / BXH).',
        'Hạ gục mục tiêu đang bị truy nã trong trận Online để hốt trọn toàn bộ tiền thưởng!',
      ],
    },
  ],
  giftTitle: 'Giftcode Quà Tặng (Tổng 600 Xu)',
  giftSubtitle: 'Nhập tại mục Credits để nhận ngay 300 Xu mỗi mã!',
  giftCodes: DEFAULT_WHATS_NEW_GIFTCODES.map((g) => ({ ...g })),
  customEnabled: false,
};

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const SAVE_DEBOUNCE_MS = 400;
const MAX_SESSIONS_PER_USER = 10;

const MAX_MESSAGES_PER_CONVERSATION = 100;

let dbState: DbFile = {
  version: 1,
  users: [],
  sessions: [],
  giftCodes: [],
  events: { x2CoinBoost: false, updatedAt: 0 },
  directMessages: {},
  whatsNew: DEFAULT_WHATS_NEW,
  customWhatsNewEnabled: false,
  adminUserId: null,
};

const usersById = new Map<string, DbUser>();
const usersByLower = new Map<string, DbUser>();
const sessionsByHash = new Map<string, DbSession>();
const giftCodesByCode = new Map<string, DbGiftCode>();
const directMessagesByPair = new Map<string, DbDirectMessage[]>();
const issuedMatchTokens = new Map<string, { issuedAt: number; userId?: string; roomCode?: string }>();

export function getCurrentWeekKey(now = Date.now()): string {
  const d = new Date(now);
  const utc = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((utc.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function getCurrentSeasonKey(now = Date.now()): string {
  const d = new Date(now);
  const q = Math.floor(d.getUTCMonth() / 3) + 1;
  return `${d.getUTCFullYear()}-S${q}`;
}

function emptyPeriodBucket(): DbPeriodBucket {
  return { wins: 0, rankPoints: 0, highestCombo: 0, fastestRaidMs: null, achievements: 0 };
}

export function ensureUserPeriodKeys(user: DbUser, now = Date.now()): void {
  const wk = getCurrentWeekKey(now);
  const sk = getCurrentSeasonKey(now);
  if (!user.periodStats || typeof user.periodStats !== 'object') {
    user.periodStats = { weekKey: wk, week: emptyPeriodBucket(), seasonKey: sk, season: emptyPeriodBucket() };
    return;
  }
  if (user.periodStats.weekKey !== wk) {
    user.periodStats.weekKey = wk;
    user.periodStats.week = emptyPeriodBucket();
  }
  if (user.periodStats.seasonKey !== sk) {
    user.periodStats.seasonKey = sk;
    user.periodStats.season = emptyPeriodBucket();
  }
}

const AUTO_BACKUP_INTERVAL_MS = 10 * 60 * 1000;
const MAX_AUTO_BACKUPS = 12;

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let dirty = false;
let shutdownHooked = false;
let lastAutoBackupAt = 0;

function getDataDir(): string {
  const raw = (process.env.DATA_DIR || process.env.FRX_DATA_DIR)?.trim();
  if (raw) {
    return path.resolve(raw);
  }
  return path.resolve(process.cwd(), 'data');
}

function getBackupDir(): string {
  return path.join(getDataDir(), 'backups');
}

// ---------------------------------------------------------------------------
// Lưu trữ tách file (format 2):
//   data/global.json            -> sessions, giftCodes, events, directMessages, whatsNew
//   data/users/<username>.json  -> MỖI TÀI KHOẢN MỘT FILE RIÊNG
//   data/db.json (legacy)       -> tự động tách sang format mới ở lần chạy đầu tiên
// ---------------------------------------------------------------------------
const STORAGE_FORMAT = 2;
const LEGACY_DB_FILE = 'db.json';
const GLOBAL_FILE = 'global.json';
const USERS_DIR_NAME = 'users';

const lastWrittenFiles = new Map<string, string>();

function getGlobalPath(): string {
  return path.join(getDataDir(), GLOBAL_FILE);
}

function getUsersDir(): string {
  return path.join(getDataDir(), USERS_DIR_NAME);
}

function safeFileStem(username: string): string {
  const stem = username.toLowerCase().replace(/[^a-z0-9_]/g, '_');
  return stem.length > 0 ? stem : 'user';
}

/** Map userId -> tên file. Mặc định `<username>.json`, trùng tên thì thêm 8 ký tự đầu của id. */
function buildUserFileNames(users: DbUser[]): Map<string, string> {
  const result = new Map<string, string>();
  const taken = new Set<string>();
  for (const u of users) {
    let name = `${safeFileStem(u.username)}.json`;
    if (taken.has(name)) {
      name = `${safeFileStem(u.username)}-${u.id.slice(0, 8)}.json`;
    }
    taken.add(name);
    result.set(u.id, name);
  }
  return result;
}

function writeFileAtomic(target: string, content: string): void {
  const tmp = `${target}.tmp`;
  fs.writeFileSync(tmp, content, 'utf8');
  fs.renameSync(tmp, target);
}

function serializeGlobalPart(): string {
  return JSON.stringify(
    {
      format: STORAGE_FORMAT,
      version: 1,
      sessions: dbState.sessions,
      giftCodes: dbState.giftCodes ?? [],
      events: dbState.events ?? { x2CoinBoost: false, updatedAt: 0 },
      directMessages: dbState.directMessages ?? {},
      whatsNew: dbState.whatsNew ?? DEFAULT_WHATS_NEW,
      customWhatsNewEnabled: Boolean(dbState.customWhatsNewEnabled),
      adminUserId: dbState.adminUserId || null,
      rankThresholds: dbState.rankThresholds ?? getRankThresholds(),
      dailyShop: dbState.dailyShop ?? ensureDailyShopFresh(undefined),
      weeklyChallenges: dbState.weeklyChallenges ?? {},
    },
    null,
    2
  );
}

/** Chỉ ghi những file thật sự thay đổi (global + từng tài khoản). */
function persistSplitFiles(): void {
  const usersDir = getUsersDir();
  fs.mkdirSync(usersDir, { recursive: true });

  const globalPath = getGlobalPath();
  const globalContent = serializeGlobalPart();
  if (lastWrittenFiles.get(globalPath) !== globalContent) {
    writeFileAtomic(globalPath, globalContent);
    lastWrittenFiles.set(globalPath, globalContent);
  }

  const fileNames = buildUserFileNames(dbState.users);
  const expected = new Set<string>();
  for (const u of dbState.users) {
    const fileName = fileNames.get(u.id)!;
    expected.add(fileName);
    const fullPath = path.join(usersDir, fileName);
    const content = JSON.stringify(u, null, 2);
    if (lastWrittenFiles.get(fullPath) !== content) {
      writeFileAtomic(fullPath, content);
      lastWrittenFiles.set(fullPath, content);
    }
  }

  // Tài khoản đã bị xoá: không xoá hẳn file, chuyển vào backups/deleted-users để có thể cứu lại.
  if (dbState.users.length > 0) {
    for (const name of fs.readdirSync(usersDir)) {
      if (!name.endsWith('.json') || expected.has(name)) continue;
      const fullPath = path.join(usersDir, name);
      try {
        const deletedDir = path.join(getBackupDir(), 'deleted-users');
        fs.mkdirSync(deletedDir, { recursive: true });
        fs.renameSync(fullPath, path.join(deletedDir, `${Date.now()}-${name}`));
        lastWrittenFiles.delete(fullPath);
      } catch {
        // ignore
      }
    }
  }
}

function readJsonFile<T>(fullPath: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(fullPath, 'utf8')) as T;
  } catch {
    return null;
  }
}

function quarantineCorruptFile(fullPath: string): void {
  try {
    fs.renameSync(fullPath, `${fullPath}.corrupt-${Date.now()}`);
  } catch {
    // ignore
  }
}

function splitFilesExist(): boolean {
  if (fs.existsSync(getGlobalPath())) return true;
  const usersDir = getUsersDir();
  try {
    return fs.existsSync(usersDir) && fs.readdirSync(usersDir).some((n) => n.endsWith('.json'));
  } catch {
    return false;
  }
}

function listBackupFiles(): Array<{ name: string; fullPath: string; mtimeMs: number; size: number }> {
  const dir = getBackupDir();
  if (!fs.existsSync(dir)) return [];
  try {
    return fs
      .readdirSync(dir)
      .filter((name) => name.endsWith('.json'))
      .map((name) => {
        const fullPath = path.join(dir, name);
        const st = fs.statSync(fullPath);
        return { name, fullPath, mtimeMs: st.mtimeMs, size: st.size };
      })
      .filter((item) => item.size > 0)
      .sort((a, b) => b.mtimeMs - a.mtimeMs);
  } catch {
    return [];
  }
}

function writeSnapshotBackup(prefix = 'db', serialized?: string): void {
  try {
    const backupDir = getBackupDir();
    fs.mkdirSync(backupDir, { recursive: true });
    const iso = new Date().toISOString().replace(/[:.]/g, '-');
    const targetPath = path.join(backupDir, `${prefix}-${iso}.json`);
    const content = serialized ?? JSON.stringify(dbState, null, 2);
    fs.writeFileSync(targetPath, content, 'utf8');
    const autoBackups = listBackupFiles().filter((b) => b.name.startsWith('db-'));
    for (const stale of autoBackups.slice(MAX_AUTO_BACKUPS)) {
      try {
        fs.unlinkSync(stale.fullPath);
      } catch {
        // ignore cleanup failure
      }
    }
  } catch (err) {
    console.error('Failed to write backup snapshot:', err);
  }
}

const VALID_CHARACTER_IDS = new Set(CHARACTERS.map((c) => c.id));
const VALID_ACCESSORY_IDS = new Set(ACCESSORIES.map((a) => a.id));

export function sanitizeUserStats(
  rawStats: Partial<PlayerStats> | undefined,
  fallbackWins = 0,
  fallbackLosses = 0,
  fallbackCombo = 0,
  fallbackAchievements: string[] = []
): PlayerStats {
  const safeNum = (v: unknown, fallback = 0) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : fallback;

  const expertWinsByChar: Record<string, number> = {};
  if (rawStats?.expertWinsByChar && typeof rawStats.expertWinsByChar === 'object') {
    for (const [k, v] of Object.entries(rawStats.expertWinsByChar)) {
      const n = Number(v);
      if (typeof k === 'string' && VALID_CHARACTER_IDS.has(k) && Number.isFinite(n) && n > 0) {
        expertWinsByChar[k] = Math.floor(n);
      }
    }
  }

  const characterUpgradeProgress: Record<string, CharacterUpgradeProgress> = {};
  if (rawStats?.characterUpgradeProgress && typeof rawStats.characterUpgradeProgress === 'object') {
    for (const [k, rawEntry] of Object.entries(rawStats.characterUpgradeProgress)) {
      if (typeof k !== 'string' || !VALID_CHARACTER_IDS.has(k) || !rawEntry || typeof rawEntry !== 'object') continue;
      const e = rawEntry as unknown as Record<string, unknown>;
      characterUpgradeProgress[k] = {
        winsNormalPlus: safeNum(e.winsNormalPlus, 0),
        winsHardPlus: safeNum(e.winsHardPlus, 0),
        winsExpert: safeNum(e.winsExpert, 0),
        kills: safeNum(e.kills, 0),
        damageDealt: safeNum(e.damageDealt, 0),
        skillsUsed: safeNum(e.skillsUsed, 0),
        rageUsed: safeNum(e.rageUsed, 0),
        bestCombo: safeNum(e.bestCombo, 0),
        critsLanded: safeNum(e.critsLanded, 0),
        blocksLanded: safeNum(e.blocksLanded, 0),
        flawlessHardPlus: safeNum(e.flawlessHardPlus, 0),
        bossWins: safeNum(e.bossWins, 0),
      };
    }
  }

  const ach = Array.from(
    new Set([
      ...fallbackAchievements,
      ...(Array.isArray(rawStats?.unlockedAchievements)
        ? rawStats.unlockedAchievements.filter((id): id is string => typeof id === 'string')
        : []),
    ])
  );

  return {
    matchesPlayed: Math.max(safeNum(rawStats?.matchesPlayed, 0), fallbackWins + fallbackLosses),
    matchesWon: Math.max(safeNum(rawStats?.matchesWon, 0), fallbackWins),
    totalKills: safeNum(rawStats?.totalKills, 0),
    highestCombo: Math.max(safeNum(rawStats?.highestCombo, 0), fallbackCombo),
    totalDamageDealt: safeNum(rawStats?.totalDamageDealt, 0),
    totalCrits: safeNum(rawStats?.totalCrits, 0),
    totalCoinsEarned: safeNum(rawStats?.totalCoinsEarned, 0),
    unlockedAchievements: ach,
    expertWinsByChar,
    expertWins: safeNum(rawStats?.expertWins, 0),
    bossExpertWins: safeNum(rawStats?.bossExpertWins, 0),
    onlineMatchesPlayed: safeNum(rawStats?.onlineMatchesPlayed, 0),
    onlineWins: safeNum(rawStats?.onlineWins, 0),
    onlineWinStreak: safeNum(rawStats?.onlineWinStreak, 0),
    onlineBestWinStreak: safeNum(rawStats?.onlineBestWinStreak, 0),
    characterUpgradeProgress,
  };
}

export function sanitizeDailyWheel(rawWheel: Partial<DailyWheelState> | undefined): DailyWheelState {
  const lastSpinDate =
    rawWheel && typeof rawWheel.lastSpinDate === 'string' ? rawWheel.lastSpinDate.slice(0, 20) : '';
  const totalSpins =
    typeof rawWheel?.totalSpins === 'number' && Number.isFinite(rawWheel.totalSpins)
      ? Math.max(0, Math.floor(rawWheel.totalSpins))
      : 0;
  const history = Array.isArray(rawWheel?.history)
    ? rawWheel.history
        .filter(
          (h): h is DailyWheelHistoryEntry =>
            Boolean(h) &&
            typeof h.date === 'string' &&
            typeof h.rewardId === 'string' &&
            typeof h.label === 'string'
        )
        .slice(0, 12)
    : [];
  return { lastSpinDate, totalSpins, history };
}

function getConversationKey(userA: string, userB: string): string {
  return userA < userB ? `${userA}:${userB}` : `${userB}:${userA}`;
}

function rebuildIndexes(): void {
  usersById.clear();
  usersByLower.clear();
  sessionsByHash.clear();
  giftCodesByCode.clear();
  directMessagesByPair.clear();

  const now = Date.now();
  const validUserIds = new Set<string>();

  const cleanUsers: DbUser[] = [];
  for (const rawUser of dbState.users) {
    if (
      !rawUser ||
      typeof rawUser.id !== 'string' ||
      typeof rawUser.username !== 'string' ||
      typeof rawUser.passwordHash !== 'string'
    ) {
      continue;
    }
    const lower = rawUser.username.toLowerCase();
    if (usersById.has(rawUser.id) || usersByLower.has(lower)) {
      continue;
    }
    const sanitizePeriodBucket = (rawB: Partial<DbPeriodBucket> | undefined): DbPeriodBucket => ({
      wins: Number.isFinite(rawB?.wins) ? Math.max(0, Math.floor(Number(rawB?.wins))) : 0,
      rankPoints: Number.isFinite(rawB?.rankPoints) ? Math.max(0, Math.floor(Number(rawB?.rankPoints))) : 0,
      highestCombo: Number.isFinite(rawB?.highestCombo) ? Math.max(0, Math.floor(Number(rawB?.highestCombo))) : 0,
      fastestRaidMs: Number.isFinite(rawB?.fastestRaidMs) && Number(rawB?.fastestRaidMs) > 0 ? Math.floor(Number(rawB?.fastestRaidMs)) : null,
      achievements: Number.isFinite(rawB?.achievements) ? Math.max(0, Math.floor(Number(rawB?.achievements))) : 0,
    });
    const ownedSkins = sanitizeOwnedSkins(rawUser.ownedSkins);
    const cleanRecentMatches: RecentMatchSummary[] = Array.isArray(rawUser.recentMatches)
      ? rawUser.recentMatches
          .filter((m): m is RecentMatchSummary => Boolean(m && typeof m.id === 'string' && typeof m.charId === 'string'))
          .slice(0, 20)
      : [];
    const cleanCharStats: Record<string, CharacterMatchSummary> = {};
    if (rawUser.charStats && typeof rawUser.charStats === 'object') {
      for (const [cid, st] of Object.entries(rawUser.charStats)) {
        if (typeof cid === 'string' && st && typeof st === 'object') {
          cleanCharStats[cid] = {
            matches: Math.max(0, Math.floor(Number(st.matches) || 0)),
            wins: Math.max(0, Math.floor(Number(st.wins) || 0)),
          };
        }
      }
    }
    const unlockedTitles = Array.from(
      new Set([
        'title_rookie',
        ...(Array.isArray(rawUser.unlockedTitles)
          ? rawUser.unlockedTitles.filter((t): t is string => typeof t === 'string' && Boolean(getTitleById(t)))
          : []),
      ])
    );
    const equippedTitle =
      typeof rawUser.equippedTitle === 'string' &&
      (rawUser.equippedTitle === '' || unlockedTitles.includes(rawUser.equippedTitle))
        ? rawUser.equippedTitle
        : 'title_rookie';

    const unlockedCharacters = Array.from(
      new Set([
        ...STARTER_CHARACTER_IDS,
        ...(Array.isArray(rawUser.unlockedCharacters)
          ? rawUser.unlockedCharacters.filter((id): id is string => typeof id === 'string' && VALID_CHARACTER_IDS.has(id))
          : []),
      ])
    );
    const characterLevels: Record<string, number> = {};
    const rawCharLevels =
      rawUser.characterLevels && typeof rawUser.characterLevels === 'object' ? rawUser.characterLevels : {};
    for (const cid of unlockedCharacters) {
      const lvl = Number((rawCharLevels as Record<string, unknown>)[cid]);
      characterLevels[cid] = Number.isFinite(lvl)
        ? Math.max(1, Math.min(MAX_CHARACTER_LEVEL, Math.floor(lvl)))
        : 1;
    }

    const unlockedAccessories = Array.isArray(rawUser.unlockedAccessories)
      ? Array.from(
          new Set(
            rawUser.unlockedAccessories.filter(
              (id): id is string => typeof id === 'string' && VALID_ACCESSORY_IDS.has(id)
            )
          )
        )
      : [];
    const accessoryLevels: Record<string, number> = {};
    const rawAccLevels =
      rawUser.accessoryLevels && typeof rawUser.accessoryLevels === 'object' ? rawUser.accessoryLevels : {};
    for (const aid of unlockedAccessories) {
      const lvl = Number((rawAccLevels as Record<string, unknown>)[aid]);
      accessoryLevels[aid] = Number.isFinite(lvl)
        ? Math.max(1, Math.min(MAX_ACCESSORY_LEVEL, Math.floor(lvl)))
        : 1;
    }
    const accessorySlots = sanitizeAccessorySlots(rawUser.accessorySlots);
    const ownedCosmetics = sanitizeOwnedCosmetics(rawUser.ownedCosmetics);
    const equippedP1Accessories = Array.isArray(rawUser.equippedP1Accessories)
      ? Array.from(
          new Set(
            rawUser.equippedP1Accessories.filter(
              (id): id is string => typeof id === 'string' && unlockedAccessories.includes(id)
            )
          )
        ).slice(0, accessorySlots)
      : [];
    const equippedP2Accessories = Array.isArray(rawUser.equippedP2Accessories)
      ? Array.from(
          new Set(
            rawUser.equippedP2Accessories.filter(
              (id): id is string => typeof id === 'string' && unlockedAccessories.includes(id)
            )
          )
        ).slice(0, accessorySlots)
      : [];

    const wins = Number.isFinite(rawUser.wins) ? Math.max(0, Math.floor(rawUser.wins)) : 0;
    const losses = Number.isFinite(rawUser.losses) ? Math.max(0, Math.floor(rawUser.losses)) : 0;
    const highestCombo = Number.isFinite(rawUser.highestCombo) ? Math.max(0, Math.floor(rawUser.highestCombo)) : 0;
    const unlockedAchievements = Array.isArray(rawUser.unlockedAchievements)
      ? Array.from(new Set(rawUser.unlockedAchievements.filter((a): a is string => typeof a === 'string')))
      : [];
    const sanitizedStats = sanitizeUserStats(
      rawUser.stats,
      wins,
      losses,
      highestCombo,
      unlockedAchievements
    );

    const user: DbUser = {
      id: rawUser.id,
      username: rawUser.username,
      usernameLower: lower,
      passwordHash: rawUser.passwordHash,
      createdAt: Number.isFinite(rawUser.createdAt) ? rawUser.createdAt : now,
      friends: Array.isArray(rawUser.friends)
        ? Array.from(new Set(rawUser.friends.filter((x): x is string => typeof x === 'string')))
        : [],
      incomingRequests: Array.isArray(rawUser.incomingRequests)
        ? Array.from(
            new Set(rawUser.incomingRequests.filter((x): x is string => typeof x === 'string'))
          )
        : [],
      outgoingRequests: Array.isArray(rawUser.outgoingRequests)
        ? Array.from(
            new Set(rawUser.outgoingRequests.filter((x): x is string => typeof x === 'string'))
          )
        : [],
      coins: Number.isFinite(rawUser.coins) ? Math.max(0, Math.floor(rawUser.coins)) : 120,
      rankPoints: Number.isFinite(rawUser.rankPoints) ? Math.max(0, Math.floor(rawUser.rankPoints)) : RANK_BALANCE.INITIAL_POINTS,
      profileHidden: Boolean(rawUser.profileHidden || rawUser.profileVisibility === 'private'),
      profileVisibility:
        rawUser.profileVisibility === 'public' ||
        rawUser.profileVisibility === 'friends' ||
        rawUser.profileVisibility === 'private'
          ? rawUser.profileVisibility
          : rawUser.profileHidden
            ? 'private'
            : 'public',
      isBanned: Boolean(rawUser.isBanned),
      banReason: typeof rawUser.banReason === 'string' ? rawUser.banReason.slice(0, 200) : '',
      bannedAt: Number.isFinite(rawUser.bannedAt) ? Number(rawUser.bannedAt) : undefined,
      activeBoosts: {
        luckUntil: Number.isFinite(rawUser.activeBoosts?.luckUntil) ? Math.max(0, Number(rawUser.activeBoosts?.luckUntil)) : 0,
        coinUntil: Number.isFinite(rawUser.activeBoosts?.coinUntil) ? Math.max(0, Number(rawUser.activeBoosts?.coinUntil)) : 0,
        damageUntil: Number.isFinite(rawUser.activeBoosts?.damageUntil) ? Math.max(0, Number(rawUser.activeBoosts?.damageUntil)) : 0,
        regenUntil: Number.isFinite(rawUser.activeBoosts?.regenUntil) ? Math.max(0, Number(rawUser.activeBoosts?.regenUntil)) : 0,
      },
      equippedTitle,
      unlockedTitles,
      ownedSkins,
      equippedSkins: sanitizeEquippedSkins(rawUser.equippedSkins, ownedSkins),
      skinTickets: Number.isFinite(rawUser.skinTickets) ? Math.max(0, Math.floor(rawUser.skinTickets)) : 1,
      skinGachaPity: Number.isFinite(rawUser.skinGachaPity) ? Math.max(0, Math.floor(rawUser.skinGachaPity)) : 0,
      skinGachaLegendaryPity: Number.isFinite(rawUser.skinGachaLegendaryPity) ? Math.max(0, Math.floor(rawUser.skinGachaLegendaryPity)) : 0,
      skinGachaMythicalPity: Number.isFinite(rawUser.skinGachaMythicalPity) ? Math.max(0, Math.floor(Number(rawUser.skinGachaMythicalPity))) : 0,
      unlockedAchievements: sanitizedStats.unlockedAchievements,
      fastestRaidMs: Number.isFinite(rawUser.fastestRaidMs) && Number(rawUser.fastestRaidMs) > 0 ? Math.floor(Number(rawUser.fastestRaidMs)) : null,
      highestCombo: sanitizedStats.highestCombo,
      wins,
      losses,
      unlockedCharacters,
      characterLevels,
      unlockedAccessories,
      accessoryLevels,
      accessorySlots,
      equippedP1Accessories,
      equippedP2Accessories,
      ownedCosmetics,
      equippedProfileFrame: sanitizeEquippedCosmetic(
        rawUser.equippedProfileFrame,
        ownedCosmetics,
        'profile_frame'
      ),
      equippedNameplate: sanitizeEquippedCosmetic(
        rawUser.equippedNameplate,
        ownedCosmetics,
        'nameplate'
      ),
      equippedVictoryEffect: sanitizeEquippedCosmetic(
        rawUser.equippedVictoryEffect,
        ownedCosmetics,
        'victory_effect'
      ),
      equippedModelSwap: null,
      favoriteCharacters: Array.isArray(rawUser.favoriteCharacters)
        ? Array.from(
            new Set(
              rawUser.favoriteCharacters.filter(
                (id): id is string => typeof id === 'string' && VALID_CHARACTER_IDS.has(id)
              )
            )
          ).slice(-1)
        : [],
      showcaseSkins: sanitizeShowcaseSkins(rawUser.showcaseSkins, ownedSkins),
      stats: sanitizedStats,
      missions: syncMissionPeriods(rawUser.missions),
      redeemedCodes: Array.isArray(rawUser.redeemedCodes)
        ? Array.from(new Set(rawUser.redeemedCodes.filter((c): c is string => typeof c === 'string')))
        : [],
      dailyWheel: sanitizeDailyWheel(rawUser.dailyWheel),
      bossDaily: sanitizeBossDaily(rawUser.bossDaily),
      towerDaily: sanitizeTowerDaily(rawUser.towerDaily),
      charStats: cleanCharStats,
      recentMatches: cleanRecentMatches,
      periodStats: {
        weekKey: typeof rawUser.periodStats?.weekKey === 'string' ? rawUser.periodStats.weekKey : getCurrentWeekKey(now),
        week: sanitizePeriodBucket(rawUser.periodStats?.week),
        seasonKey: typeof rawUser.periodStats?.seasonKey === 'string' ? rawUser.periodStats.seasonKey : getCurrentSeasonKey(now),
        season: sanitizePeriodBucket(rawUser.periodStats?.season),
      },
      pendingGachaBrags: Array.isArray(rawUser.pendingGachaBrags)
        ? rawUser.pendingGachaBrags
            .filter(
              (b): b is PendingGachaBrag =>
                Boolean(
                  b &&
                    typeof b === 'object' &&
                    typeof b.id === 'string' &&
                    typeof b.fromUserId === 'string' &&
                    typeof b.fromUsername === 'string' &&
                    typeof b.skinId === 'string' &&
                    typeof b.skinName === 'string' &&
                    typeof b.charId === 'string' &&
                    (b.rarity === 'legendary' || b.rarity === 'mythical') &&
                    Number.isFinite(Number(b.timestamp)) &&
                    now - Number(b.timestamp) <= 14 * 24 * 60 * 60 * 1000
                )
            )
            .slice(-20)
        : [],
    };
    ensureUserPeriodKeys(user, now);
    cleanUsers.push(user);
    usersById.set(user.id, user);
    usersByLower.set(user.usernameLower, user);
    validUserIds.add(user.id);
  }

  const cleanSessions: DbSession[] = [];
  for (const rawSess of dbState.sessions) {
    if (
      !rawSess ||
      typeof rawSess.tokenHash !== 'string' ||
      typeof rawSess.userId !== 'string' ||
      !validUserIds.has(rawSess.userId)
    ) {
      continue;
    }
    if (!Number.isFinite(rawSess.expiresAt) || rawSess.expiresAt <= now) {
      continue;
    }
    const sess: DbSession = {
      tokenHash: rawSess.tokenHash,
      userId: rawSess.userId,
      createdAt: Number.isFinite(rawSess.createdAt) ? rawSess.createdAt : now,
      expiresAt: rawSess.expiresAt,
    };
    cleanSessions.push(sess);
    sessionsByHash.set(sess.tokenHash, sess);
  }

  const cleanGiftCodes: DbGiftCode[] = [];
  for (const rawGift of dbState.giftCodes || []) {
    if (!rawGift || typeof rawGift.code !== 'string') continue;
    const code = rawGift.code.trim().toUpperCase();
    if (!code || giftCodesByCode.has(code)) continue;
    const coins = Number.isFinite(rawGift.coins)
      ? Math.max(0, Math.min(1000000, Math.floor(rawGift.coins)))
      : 0;
    const unlockCharacters = Array.isArray(rawGift.unlockCharacters)
      ? Array.from(
          new Set(rawGift.unlockCharacters.filter((x): x is string => typeof x === 'string'))
        )
      : [];
    const unlockAccessories = Array.isArray(rawGift.unlockAccessories)
      ? Array.from(
          new Set(rawGift.unlockAccessories.filter((x): x is string => typeof x === 'string'))
        )
      : [];
    const maxUses = Number.isFinite(rawGift.maxUses)
      ? Math.max(0, Math.min(100000, Math.floor(rawGift.maxUses)))
      : 0;
    const usedCount = Number.isFinite(rawGift.usedCount)
      ? Math.max(0, Math.floor(rawGift.usedCount))
      : 0;

    const entry: DbGiftCode = {
      code,
      coins,
      unlockCharacters,
      unlockAccessories,
      maxUses,
      usedCount,
      createdAt: Number.isFinite(rawGift.createdAt) ? rawGift.createdAt : now,
    };
    cleanGiftCodes.push(entry);
    giftCodesByCode.set(code, entry);
  }

  const cleanEvents: DbEventsState = {
    x2CoinBoost: Boolean(dbState.events?.x2CoinBoost),
    updatedAt: Number.isFinite(dbState.events?.updatedAt) ? Number(dbState.events?.updatedAt) : 0,
  };

  const cleanDirectMessages: Record<string, DbDirectMessage[]> = {};
  const rawDmObj = dbState.directMessages;
  if (rawDmObj && typeof rawDmObj === 'object') {
    for (const [, rawList] of Object.entries(rawDmObj)) {
      if (!Array.isArray(rawList)) continue;
      for (const rawMsg of rawList) {
        if (
          !rawMsg ||
          typeof rawMsg.id !== 'string' ||
          typeof rawMsg.fromId !== 'string' ||
          typeof rawMsg.toId !== 'string' ||
          typeof rawMsg.text !== 'string'
        ) {
          continue;
        }
        if (!validUserIds.has(rawMsg.fromId) || !validUserIds.has(rawMsg.toId) || rawMsg.fromId === rawMsg.toId) {
          continue;
        }
        const key = getConversationKey(rawMsg.fromId, rawMsg.toId);
        if (!cleanDirectMessages[key]) {
          cleanDirectMessages[key] = [];
        }
        cleanDirectMessages[key].push({
          id: rawMsg.id,
          fromId: rawMsg.fromId,
          toId: rawMsg.toId,
          text: rawMsg.text.slice(0, 300),
          createdAt: Number.isFinite(rawMsg.createdAt) ? rawMsg.createdAt : now,
          readByRecipient: Boolean(rawMsg.readByRecipient),
        });
      }
    }
    for (const [key, list] of Object.entries(cleanDirectMessages)) {
      list.sort((a, b) => a.createdAt - b.createdAt);
      const trimmed = list.slice(-MAX_MESSAGES_PER_CONVERSATION);
      cleanDirectMessages[key] = trimmed;
      directMessagesByPair.set(key, trimmed);
    }
  }

  const rawWn = dbState.whatsNew;
  const sanitizeWnGiftCodes = (rawList: unknown): WhatsNewGiftCodeEntry[] => {
    if (!Array.isArray(rawList)) {
      return DEFAULT_WHATS_NEW_GIFTCODES.map((g) => ({ ...g }));
    }
    const out: WhatsNewGiftCodeEntry[] = [];
    const seen = new Set<string>();
    for (const item of rawList) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const code =
        typeof obj.code === 'string'
          ? obj.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32)
          : '';
      if (!code || seen.has(code)) continue;
      seen.add(code);
      const reward =
        typeof obj.reward === 'string' && obj.reward.trim()
          ? obj.reward.trim().slice(0, 60)
          : 'Quà tặng';
      out.push({ code, reward });
      if (out.length >= 12) break;
    }
    return out;
  };
  const cleanWhatsNew: WhatsNewPayload =
    rawWn && typeof rawWn === 'object' && Array.isArray(rawWn.sections) && rawWn.sections.length > 0
      ? {
          version: typeof rawWn.version === 'string' && rawWn.version.trim() ? rawWn.version.trim().slice(0, 60) : DEFAULT_WHATS_NEW.version,
          subtitle: typeof rawWn.subtitle === 'string' && rawWn.subtitle.trim() ? rawWn.subtitle.trim().slice(0, 120) : DEFAULT_WHATS_NEW.subtitle,
          updatedAt: Number.isFinite(rawWn.updatedAt) ? Number(rawWn.updatedAt) : 0,
          sections: rawWn.sections.slice(0, 10).map((s) => ({
            badge: typeof s.badge === 'string' ? s.badge.slice(0, 20) : 'MỚI',
            badgeColor: s.badgeColor === 'amber' || s.badgeColor === 'sky' || s.badgeColor === 'emerald' || s.badgeColor === 'rose' ? s.badgeColor : 'amber',
            title: typeof s.title === 'string' ? s.title.slice(0, 80) : 'Cập nhật mới',
            items: Array.isArray(s.items) ? s.items.filter((x): x is string => typeof x === 'string').slice(0, 8).map((x) => x.slice(0, 220)) : [],
          })),
          giftTitle:
            typeof rawWn.giftTitle === 'string' && rawWn.giftTitle.trim()
              ? rawWn.giftTitle.trim().slice(0, 80)
              : DEFAULT_WHATS_NEW.giftTitle,
          giftSubtitle:
            typeof rawWn.giftSubtitle === 'string' && rawWn.giftSubtitle.trim()
              ? rawWn.giftSubtitle.trim().slice(0, 140)
              : DEFAULT_WHATS_NEW.giftSubtitle,
          giftCodes: sanitizeWnGiftCodes(rawWn.giftCodes),
        }
      : DEFAULT_WHATS_NEW;

  dbState = {
    version: 1,
    users: cleanUsers,
    sessions: cleanSessions,
    giftCodes: cleanGiftCodes,
    events: cleanEvents,
    directMessages: cleanDirectMessages,
    whatsNew: cleanWhatsNew,
    customWhatsNewEnabled: Boolean(dbState.customWhatsNewEnabled),
    adminUserId:
      typeof dbState.adminUserId === 'string' && dbState.adminUserId.trim()
        ? dbState.adminUserId.trim()
        : null,
    rankThresholds: applyRankThresholds(dbState.rankThresholds ?? DEFAULT_RANK_THRESHOLDS),
    dailyShop: ensureDailyShopFresh(dbState.dailyShop),
    weeklyChallenges:
      dbState.weeklyChallenges && typeof dbState.weeklyChallenges === 'object'
        ? dbState.weeklyChallenges
        : {},
  };
}

export function flushDbSync(forceBackup = false): void {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  if (!dirty && !forceBackup) return;

  try {
    fs.mkdirSync(getDataDir(), { recursive: true });
    if (dirty) {
      persistSplitFiles();
      dirty = false;
    }
    const now = Date.now();
    if (
      dbState.users.length > 0 &&
      (forceBackup || now - lastAutoBackupAt >= AUTO_BACKUP_INTERVAL_MS)
    ) {
      lastAutoBackupAt = now;
      writeSnapshotBackup('db', JSON.stringify(dbState, null, 2));
    }
  } catch (err) {
    console.error('Failed to write split data files:', err);
  }
}

export function scheduleSave(): void {
  dirty = true;
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    flushDbSync();
  }, SAVE_DEBOUNCE_MS);
}

function parseDbPayload(raw: string): DbFile | null {
  const parsed = JSON.parse(raw) as Partial<DbFile>;
  if (!parsed || typeof parsed !== 'object') return null;
  return {
    version: 1,
    users: Array.isArray(parsed.users) ? parsed.users : [],
    sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
    giftCodes: Array.isArray(parsed.giftCodes) ? parsed.giftCodes : [],
    events:
      parsed.events && typeof parsed.events === 'object'
        ? parsed.events
        : { x2CoinBoost: false, updatedAt: 0 },
    directMessages:
      parsed.directMessages && typeof parsed.directMessages === 'object'
        ? parsed.directMessages
        : {},
    whatsNew:
      parsed.whatsNew && typeof parsed.whatsNew === 'object'
        ? parsed.whatsNew
        : DEFAULT_WHATS_NEW,
    customWhatsNewEnabled: Boolean(parsed.customWhatsNewEnabled),
    adminUserId:
      typeof parsed.adminUserId === 'string' && parsed.adminUserId.trim()
        ? parsed.adminUserId.trim()
        : null,
    rankThresholds: sanitizeRankThresholds(parsed.rankThresholds),
    dailyShop: parsed.dailyShop && typeof parsed.dailyShop === 'object' ? parsed.dailyShop : undefined,
    weeklyChallenges:
      parsed.weeklyChallenges && typeof parsed.weeklyChallenges === 'object'
        ? parsed.weeklyChallenges
        : {},
  };
}

function tryRecoverFromBackup(): DbFile | null {
  const backups = listBackupFiles();
  for (const b of backups) {
    try {
      const raw = fs.readFileSync(b.fullPath, 'utf8');
      const parsed = parseDbPayload(raw);
      if (parsed && parsed.users.length > 0) {
        console.warn(`Recovered database from backup: ${b.name} (${parsed.users.length} users)`);
        return parsed;
      }
    } catch {
      // try next backup
    }
  }
  return null;
}

function loadFromSplitFiles(): DbFile | null {
  const globalRaw = readJsonFile<Record<string, unknown>>(getGlobalPath());
  let globalPart = globalRaw;
  let recoveredFromBackup: DbFile | null = null;
  const ensureBackup = (): DbFile | null => {
    if (recoveredFromBackup === null) recoveredFromBackup = tryRecoverFromBackup();
    return recoveredFromBackup;
  };

  if (!globalPart && fs.existsSync(getGlobalPath())) {
    console.error('Could not parse global.json, quarantining and recovering shared data from backup.');
    quarantineCorruptFile(getGlobalPath());
  }
  if (!globalPart) {
    const bk = ensureBackup();
    globalPart = bk
      ? {
          sessions: bk.sessions,
          giftCodes: bk.giftCodes,
          events: bk.events,
          directMessages: bk.directMessages,
          whatsNew: bk.whatsNew,
          customWhatsNewEnabled: bk.customWhatsNewEnabled,
          adminUserId: bk.adminUserId || null,
        }
      : {};
  }

  const users: DbUser[] = [];
  const usersDir = getUsersDir();
  let names: string[] = [];
  try {
    names = fs.existsSync(usersDir) ? fs.readdirSync(usersDir).filter((n) => n.endsWith('.json')) : [];
  } catch {
    names = [];
  }
  for (const name of names) {
    const fullPath = path.join(usersDir, name);
    const parsed = readJsonFile<DbUser>(fullPath);
    if (parsed && typeof parsed.id === 'string' && typeof parsed.username === 'string') {
      users.push(parsed);
      continue;
    }
    console.error(`Could not parse users/${name}, quarantining and trying backup.`);
    quarantineCorruptFile(fullPath);
    const stem = name.replace(/\.json$/, '');
    const fromBackup = ensureBackup()?.users.find((u) => safeFileStem(u.username) === stem);
    if (fromBackup) {
      users.push(fromBackup);
      dirty = true;
    }
  }

  if (users.length === 0 && !fs.existsSync(getGlobalPath()) && names.length === 0) return null;

  const g = globalPart as Partial<DbFile>;
  return {
    version: 1,
    users,
    sessions: Array.isArray(g.sessions) ? g.sessions : [],
    giftCodes: Array.isArray(g.giftCodes) ? g.giftCodes : [],
    events:
      g.events && typeof g.events === 'object' ? g.events : { x2CoinBoost: false, updatedAt: 0 },
    directMessages:
      g.directMessages && typeof g.directMessages === 'object' ? g.directMessages : {},
    whatsNew: g.whatsNew && typeof g.whatsNew === 'object' ? g.whatsNew : DEFAULT_WHATS_NEW,
    customWhatsNewEnabled: Boolean(g.customWhatsNewEnabled),
    adminUserId:
      typeof g.adminUserId === 'string' && g.adminUserId.trim()
        ? g.adminUserId.trim()
        : null,
    rankThresholds: sanitizeRankThresholds(g.rankThresholds),
    dailyShop: g.dailyShop && typeof g.dailyShop === 'object' ? g.dailyShop : undefined,
    weeklyChallenges:
      g.weeklyChallenges && typeof g.weeklyChallenges === 'object'
        ? g.weeklyChallenges
        : {},
  };
}

export function loadDb(): void {
  const dataDir = getDataDir();
  const legacyPath = path.join(dataDir, LEGACY_DB_FILE);
  fs.mkdirSync(dataDir, { recursive: true });
  lastWrittenFiles.clear();

  let loaded: DbFile | null = null;
  let migratedLegacy = false;

  if (splitFilesExist()) {
    loaded = loadFromSplitFiles();
  }

  // Migrate từ db.json cũ (một file chứa tất cả tài khoản) sang mỗi tài khoản một file.
  if ((!loaded || loaded.users.length === 0) && fs.existsSync(legacyPath)) {
    try {
      const raw = fs.readFileSync(legacyPath, 'utf8');
      const legacy = parseDbPayload(raw);
      if (legacy) {
        writeSnapshotBackup('pre-migrate', raw);
        loaded = legacy;
        migratedLegacy = true;
        dirty = true;
        console.warn(`Migrating legacy db.json -> split files (${legacy.users.length} accounts).`);
      }
    } catch (err) {
      console.error('Could not parse legacy db.json, attempting backup recovery:', err);
    }
  }

  if (!loaded || (loaded.users.length === 0 && !splitFilesExist())) {
    const recovered = tryRecoverFromBackup();
    if (recovered) {
      loaded = recovered;
      dirty = true;
    }
  }

  if (loaded) {
    dbState = loaded;
  } else {
    dbState = {
      version: 1,
      users: [],
      sessions: [],
      giftCodes: [],
      events: { x2CoinBoost: false, updatedAt: 0 },
      directMessages: {},
      whatsNew: DEFAULT_WHATS_NEW,
      customWhatsNewEnabled: false,
      adminUserId: null,
    };
    dirty = true;
  }

  // Dedicated permanent admin.json is always authoritative across restarts and DB migrations.
  const permAdmin = readPermanentAdminId();
  if (permAdmin !== undefined) {
    if (dbState.adminUserId !== permAdmin) {
      dbState.adminUserId = permAdmin;
      dirty = true;
    }
  } else if (typeof dbState.adminUserId === 'string' && dbState.adminUserId.trim()) {
    writePermanentAdminId(dbState.adminUserId.trim());
  }

  dbState.rankThresholds = applyRankThresholds(dbState.rankThresholds ?? DEFAULT_RANK_THRESHOLDS);
  rebuildIndexes();
  if (migratedLegacy) dirty = true;
  if (dirty) {
    flushDbSync();
  }

  if (migratedLegacy && !dirty && fs.existsSync(getGlobalPath())) {
    try {
      fs.renameSync(legacyPath, `${legacyPath}.migrated`);
    } catch {
      // ignore: legacy file simply stays next to the new files
    }
  }

  if (!shutdownHooked) {
    shutdownHooked = true;
    const handleExit = (signal: string) => {
      flushDbSync(true);
      process.exit(signal === 'SIGINT' ? 130 : 0);
    };
    process.once('SIGINT', () => handleExit('SIGINT'));
    process.once('SIGTERM', () => handleExit('SIGTERM'));
  }
}

export interface DbStorageInfo {
  dataDir: string;
  dbPath: string;
  usersDir: string;
  userFileCount: number;
  backupDir: string;
  backupCount: number;
  latestBackupAt: number | null;
  userCount: number;
  giftCodeCount: number;
  dbSizeBytes: number;
  usingCustomDataDir: boolean;
}

export function getDbStorageInfo(): DbStorageInfo {
  const dataDir = getDataDir();
  const globalPath = getGlobalPath();
  const usersDir = getUsersDir();
  const backups = listBackupFiles();
  let dbSizeBytes = 0;
  let userFileCount = 0;
  try {
    if (fs.existsSync(globalPath)) dbSizeBytes += fs.statSync(globalPath).size;
    if (fs.existsSync(usersDir)) {
      for (const name of fs.readdirSync(usersDir)) {
        if (!name.endsWith('.json')) continue;
        userFileCount += 1;
        dbSizeBytes += fs.statSync(path.join(usersDir, name)).size;
      }
    }
  } catch {
    // ignore
  }
  return {
    dataDir,
    dbPath: globalPath,
    usersDir,
    userFileCount,
    backupDir: getBackupDir(),
    backupCount: backups.length,
    latestBackupAt: backups[0]?.mtimeMs ?? null,
    userCount: usersById.size,
    giftCodeCount: giftCodesByCode.size,
    dbSizeBytes,
    usingCustomDataDir: Boolean((process.env.DATA_DIR || process.env.FRX_DATA_DIR)?.trim()),
  };
}

export function exportDbSnapshotJson(): string {
  flushDbSync();
  return JSON.stringify(dbState, null, 2);
}

export function restoreDbSnapshotFromJson(rawJson: string):
  | { ok: true; usersRestored: number; giftCodesRestored: number }
  | { ok: false; error: string } {
  if (!rawJson || typeof rawJson !== 'string') {
    return { ok: false, error: 'Dữ liệu backup không hợp lệ.' };
  }
  let parsed: Partial<DbFile> | null = null;
  try {
    parsed = JSON.parse(rawJson) as Partial<DbFile>;
  } catch {
    return { ok: false, error: 'File JSON không đúng định dạng.' };
  }
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.users)) {
    return { ok: false, error: 'File backup thiếu danh sách tài khoản (users).' };
  }

  if (dbState.users.length > 0) {
    writeSnapshotBackup('pre-restore');
  }

  const permAdmin = readPermanentAdminId();
  const resolvedAdminId =
    permAdmin !== undefined
      ? permAdmin
      : getAdminUserId() ??
        (typeof parsed.adminUserId === 'string' && parsed.adminUserId.trim()
          ? parsed.adminUserId.trim()
          : null);

  dbState = {
    version: 1,
    users: parsed.users,
    sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
    giftCodes: Array.isArray(parsed.giftCodes) ? parsed.giftCodes : [],
    events:
      parsed.events && typeof parsed.events === 'object'
        ? parsed.events
        : { x2CoinBoost: false, updatedAt: 0 },
    directMessages:
      parsed.directMessages && typeof parsed.directMessages === 'object'
        ? parsed.directMessages
        : {},
    whatsNew:
      parsed.whatsNew && typeof parsed.whatsNew === 'object'
        ? parsed.whatsNew
        : DEFAULT_WHATS_NEW,
    customWhatsNewEnabled: Boolean(parsed.customWhatsNewEnabled),
    adminUserId: resolvedAdminId,
  };
  if (resolvedAdminId !== null) {
    writePermanentAdminId(resolvedAdminId);
  }

  rebuildIndexes();
  dirty = true;
  flushDbSync(true);

  return {
    ok: true,
    usersRestored: usersById.size,
    giftCodesRestored: giftCodesByCode.size,
  };
}

export function hashPassword(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(`${salt}:${derivedKey.toString('hex')}`);
    });
  });
}

export function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  return new Promise((resolve) => {
    const parts = storedHash.split(':');
    if (parts.length !== 2) {
      resolve(false);
      return;
    }
    const [salt, expectedHex] = parts;
    if (!salt || !expectedHex) {
      resolve(false);
      return;
    }
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err || derivedKey.length !== expectedBuf.length) {
        resolve(false);
        return;
      }
      try {
        resolve(crypto.timingSafeEqual(derivedKey, expectedBuf));
      } catch {
        resolve(false);
      }
    });
  });
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function getAccountCount(): number {
  return usersById.size;
}

export function getUserById(userId: string): DbUser | null {
  return usersById.get(userId) || null;
}

export function getUserByUsername(username: string): DbUser | null {
  return usersByLower.get(username.toLowerCase()) || null;
}

export async function createUser(username: string, password: string): Promise<DbUser> {
  const passwordHash = await hashPassword(password);
  const now = Date.now();
  const user: DbUser = {
    id: crypto.randomUUID(),
    username,
    usernameLower: username.toLowerCase(),
    passwordHash,
    createdAt: now,
    friends: [],
    incomingRequests: [],
    outgoingRequests: [],
    coins: 120,
    rankPoints: RANK_BALANCE.INITIAL_POINTS,
    profileHidden: false,
    profileVisibility: 'public',
    isBanned: false,
    banReason: '',
    activeBoosts: { luckUntil: 0, coinUntil: 0, damageUntil: 0, regenUntil: 0 },
    equippedTitle: 'title_rookie',
    unlockedTitles: ['title_rookie'],
    ownedSkins: [],
    equippedSkins: {},
    skinTickets: 1,
    skinGachaPity: 0,
    skinGachaLegendaryPity: 0,
    skinGachaMythicalPity: 0,
    unlockedAchievements: [],
    fastestRaidMs: null,
    highestCombo: 0,
    wins: 0,
    losses: 0,
    unlockedCharacters: [...STARTER_CHARACTER_IDS],
    characterLevels: {},
    unlockedAccessories: [],
    accessoryLevels: {},
    accessorySlots: DEFAULT_ACCESSORY_SLOTS,
    equippedP1Accessories: [],
    equippedP2Accessories: [],
    ownedCosmetics: [],
    equippedProfileFrame: null,
    equippedNameplate: null,
    equippedVictoryEffect: null,
    equippedModelSwap: null,
    favoriteCharacters: [],
    showcaseSkins: [],
    stats: {
      matchesPlayed: 0,
      matchesWon: 0,
      totalKills: 0,
      highestCombo: 0,
      totalDamageDealt: 0,
      totalCrits: 0,
      totalCoinsEarned: 0,
      unlockedAchievements: [],
      expertWinsByChar: {},
      expertWins: 0,
      bossExpertWins: 0,
      characterUpgradeProgress: {},
    },
    missions: createInitialMissionState(),
    redeemedCodes: [],
    dailyWheel: { lastSpinDate: '', totalSpins: 0, history: [] },
    bossDaily: { date: '', count: 0 },
    towerDaily: { date: '', count: 0 },
    charStats: {},
    recentMatches: [],
    periodStats: {
      weekKey: getCurrentWeekKey(now),
      week: emptyPeriodBucket(),
      seasonKey: getCurrentSeasonKey(now),
      season: emptyPeriodBucket(),
    },
    pendingGachaBrags: [],
  };
  dbState.users.push(user);
  usersById.set(user.id, user);
  usersByLower.set(user.usernameLower, user);
  scheduleSave();
  return user;
}

export function createSession(userId: string): { rawToken: string; session: DbSession } {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(rawToken);
  const now = Date.now();
  const session: DbSession = {
    tokenHash,
    userId,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
  };

  // Prune expired sessions and cap active sessions per user
  dbState.sessions = dbState.sessions.filter((s) => s.expiresAt > now);
  const userSessions = dbState.sessions.filter((s) => s.userId === userId);
  if (userSessions.length >= MAX_SESSIONS_PER_USER) {
    userSessions.sort((a, b) => a.createdAt - b.createdAt);
    const toRemove = new Set(
      userSessions
        .slice(0, userSessions.length - MAX_SESSIONS_PER_USER + 1)
        .map((s) => s.tokenHash)
    );
    dbState.sessions = dbState.sessions.filter((s) => !toRemove.has(s.tokenHash));
    for (const h of toRemove) {
      sessionsByHash.delete(h);
    }
  }

  dbState.sessions.push(session);
  sessionsByHash.set(tokenHash, session);
  scheduleSave();
  return { rawToken, session };
}

export function findSessionByToken(
  rawToken: string
): { session: DbSession; user: DbUser } | null {
  if (!rawToken || typeof rawToken !== 'string') return null;
  const tokenHash = hashSessionToken(rawToken);
  const session = sessionsByHash.get(tokenHash);
  if (!session) return null;

  const now = Date.now();
  if (session.expiresAt <= now) {
    sessionsByHash.delete(tokenHash);
    dbState.sessions = dbState.sessions.filter((s) => s.tokenHash !== tokenHash);
    scheduleSave();
    return null;
  }

  const user = usersById.get(session.userId);
  if (!user) {
    sessionsByHash.delete(tokenHash);
    dbState.sessions = dbState.sessions.filter((s) => s.tokenHash !== tokenHash);
    scheduleSave();
    return null;
  }

  return { session, user };
}

export function deleteSessionByToken(rawToken: string): boolean {
  if (!rawToken || typeof rawToken !== 'string') return false;
  const tokenHash = hashSessionToken(rawToken);
  if (!sessionsByHash.has(tokenHash)) return false;
  sessionsByHash.delete(tokenHash);
  dbState.sessions = dbState.sessions.filter((s) => s.tokenHash !== tokenHash);
  scheduleSave();
  return true;
}

export function getAllUsers(): DbUser[] {
  return [...dbState.users].sort((a, b) => b.createdAt - a.createdAt);
}

export function getEventsState(): DbEventsState {
  if (!dbState.events) {
    dbState.events = { x2CoinBoost: false, updatedAt: 0 };
  }
  return { ...dbState.events };
}

export function setX2CoinBoost(enabled: boolean): DbEventsState {
  dbState.events = {
    x2CoinBoost: Boolean(enabled),
    updatedAt: Date.now(),
  };
  scheduleSave();
  return { ...dbState.events };
}

const ADMIN_PERSIST_FILE = 'admin.json';

function getAdminPersistPath(): string {
  return path.join(getDataDir(), ADMIN_PERSIST_FILE);
}

function readPermanentAdminId(): string | null | undefined {
  try {
    const filePath = getAdminPersistPath();
    if (!fs.existsSync(filePath)) return undefined;
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as { adminUserId?: unknown };
    if (typeof parsed.adminUserId === 'string' && parsed.adminUserId.trim()) {
      return parsed.adminUserId.trim().slice(0, 80);
    }
    return null;
  } catch (err) {
    console.error('Failed to read permanent admin.json:', err);
    return undefined;
  }
}

function writePermanentAdminId(adminUserId: string | null): void {
  try {
    const dir = getDataDir();
    fs.mkdirSync(dir, { recursive: true });
    const filePath = getAdminPersistPath();
    const tmpPath = `${filePath}.${process.pid}.tmp`;
    const payload = JSON.stringify({ adminUserId, updatedAt: Date.now() }, null, 2);
    fs.writeFileSync(tmpPath, payload, 'utf8');
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    console.error('Failed to persist permanent admin.json:', err);
  }
}

export function getAdminUserId(): string | null {
  const perm = readPermanentAdminId();
  if (perm !== undefined) {
    dbState.adminUserId = perm;
    return perm;
  }
  return typeof dbState.adminUserId === 'string' && dbState.adminUserId.trim()
    ? dbState.adminUserId.trim()
    : null;
}

export function isSoleAdminLocked(): boolean {
  return getAdminUserId() !== null;
}

export function setAdminUserId(userId: string | null): string | null {
  const existing = getAdminUserId();
  if (existing) {
    return existing;
  }
  const clean = typeof userId === 'string' && userId.trim() ? userId.trim().slice(0, 80) : null;
  if (!clean) return null;
  dbState.adminUserId = clean;
  writePermanentAdminId(clean);
  dirty = true;
  flushDbSync(false);
  return clean;
}

export function getAllGiftCodes(): DbGiftCode[] {
  const list = dbState.giftCodes || [];
  return [...list]
    .map((g) => ({
      ...g,
      unlockCharacters: [...g.unlockCharacters],
      unlockAccessories: [...g.unlockAccessories],
    }))
    .sort((a, b) => b.createdAt - a.createdAt);
}

export function getGiftCode(rawCode: string): DbGiftCode | null {
  if (!rawCode || typeof rawCode !== 'string') return null;
  const found = giftCodesByCode.get(rawCode.trim().toUpperCase());
  if (!found) return null;
  return {
    ...found,
    unlockCharacters: [...found.unlockCharacters],
    unlockAccessories: [...found.unlockAccessories],
  };
}

export function upsertGiftCode(input: {
  code: string;
  coins: number;
  unlockCharacters: string[];
  unlockAccessories: string[];
  maxUses: number;
}): DbGiftCode {
  const code = input.code.trim().toUpperCase();
  const existing = giftCodesByCode.get(code);
  const entry: DbGiftCode = {
    code,
    coins: Math.max(0, Math.min(1000000, Math.floor(input.coins))),
    unlockCharacters: Array.from(new Set(input.unlockCharacters)),
    unlockAccessories: Array.from(new Set(input.unlockAccessories)),
    maxUses: Math.max(0, Math.min(100000, Math.floor(input.maxUses))),
    usedCount: existing ? existing.usedCount : 0,
    createdAt: existing ? existing.createdAt : Date.now(),
  };
  if (!dbState.giftCodes) {
    dbState.giftCodes = [];
  }
  dbState.giftCodes = [entry, ...dbState.giftCodes.filter((g) => g.code !== code)];
  giftCodesByCode.set(code, entry);
  scheduleSave();
  return {
    ...entry,
    unlockCharacters: [...entry.unlockCharacters],
    unlockAccessories: [...entry.unlockAccessories],
  };
}

export function deleteGiftCode(rawCode: string): boolean {
  if (!rawCode || typeof rawCode !== 'string') return false;
  const code = rawCode.trim().toUpperCase();
  if (!giftCodesByCode.has(code)) return false;
  giftCodesByCode.delete(code);
  dbState.giftCodes = (dbState.giftCodes || []).filter((g) => g.code !== code);
  scheduleSave();
  return true;
}

export function incrementGiftCodeUsage(rawCode: string): DbGiftCode | null {
  if (!rawCode || typeof rawCode !== 'string') return null;
  const code = rawCode.trim().toUpperCase();
  const found = giftCodesByCode.get(code);
  if (!found) return null;
  found.usedCount += 1;
  scheduleSave();
  return {
    ...found,
    unlockCharacters: [...found.unlockCharacters],
    unlockAccessories: [...found.unlockAccessories],
  };
}

export function getDirectMessages(userA: string, userB: string): DbDirectMessage[] {
  const key = getConversationKey(userA, userB);
  const list = directMessagesByPair.get(key) || [];
  return list.map((m) => ({ ...m }));
}

export function appendDirectMessage(
  fromId: string,
  toId: string,
  text: string
): DbDirectMessage {
  const key = getConversationKey(fromId, toId);
  const msg: DbDirectMessage = {
    id: crypto.randomUUID(),
    fromId,
    toId,
    text,
    createdAt: Date.now(),
    readByRecipient: false,
  };
  let list = directMessagesByPair.get(key);
  if (!list) {
    list = [];
    directMessagesByPair.set(key, list);
  }
  list.push(msg);
  if (list.length > MAX_MESSAGES_PER_CONVERSATION) {
    list.splice(0, list.length - MAX_MESSAGES_PER_CONVERSATION);
  }
  if (!dbState.directMessages) {
    dbState.directMessages = {};
  }
  dbState.directMessages[key] = list;
  scheduleSave();
  return { ...msg };
}

export function markConversationRead(readerId: string, friendId: string): boolean {
  const key = getConversationKey(readerId, friendId);
  const list = directMessagesByPair.get(key);
  if (!list || list.length === 0) return false;
  let changed = false;
  for (const m of list) {
    if (m.toId === readerId && m.fromId === friendId && !m.readByRecipient) {
      m.readByRecipient = true;
      changed = true;
    }
  }
  if (changed) {
    scheduleSave();
  }
  return changed;
}

export function getDirectMessageSummary(userId: string): {
  unreadByFriend: Record<string, number>;
  lastMessages: Record<string, { text: string; fromId: string; createdAt: number }>;
} {
  const unreadByFriend: Record<string, number> = {};
  const lastMessages: Record<string, { text: string; fromId: string; createdAt: number }> = {};

  for (const [, list] of directMessagesByPair.entries()) {
    if (list.length === 0) continue;
    const sample = list[0];
    if (sample.fromId !== userId && sample.toId !== userId) continue;
    const friendId = sample.fromId === userId ? sample.toId : sample.fromId;
    const last = list[list.length - 1];
    lastMessages[friendId] = {
      text: last.text,
      fromId: last.fromId,
      createdAt: last.createdAt,
    };
    let unread = 0;
    for (const m of list) {
      if (m.toId === userId && !m.readByRecipient) {
        unread += 1;
      }
    }
    if (unread > 0) {
      unreadByFriend[friendId] = unread;
    }
  }

  return { unreadByFriend, lastMessages };
}

export function getWhatsNewState(): WhatsNewPayload {
  const customOn = Boolean(dbState.customWhatsNewEnabled);
  if (customOn && dbState.whatsNew) {
    return {
      ...dbState.whatsNew,
      customEnabled: true,
    };
  }
  return {
    ...DEFAULT_WHATS_NEW,
    sections: DEFAULT_WHATS_NEW.sections.map((s) => ({ ...s, items: [...s.items] })),
    giftCodes: (DEFAULT_WHATS_NEW.giftCodes || []).map((g) => ({ ...g })),
    customEnabled: false,
  };
}

export function getAdminCustomWhatsNewDraft(): WhatsNewPayload {
  const draft = dbState.whatsNew || DEFAULT_WHATS_NEW;
  return {
    ...draft,
    sections: draft.sections.map((s) => ({ ...s, items: [...s.items] })),
    giftCodes: (draft.giftCodes || []).map((g) => ({ ...g })),
    customEnabled: Boolean(dbState.customWhatsNewEnabled),
  };
}

export function setCustomWhatsNewEnabled(enabled: boolean): WhatsNewPayload {
  dbState.customWhatsNewEnabled = Boolean(enabled);
  scheduleSave();
  return getWhatsNewState();
}

export function setWhatsNewState(next: WhatsNewPayload): WhatsNewPayload {
  const cleanGiftCodes: WhatsNewGiftCodeEntry[] = [];
  if (Array.isArray(next.giftCodes)) {
    const seen = new Set<string>();
    for (const item of next.giftCodes) {
      if (!item || typeof item !== 'object') continue;
      const code =
        typeof item.code === 'string'
          ? item.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32)
          : '';
      if (!code || seen.has(code)) continue;
      seen.add(code);
      const reward =
        typeof item.reward === 'string' && item.reward.trim()
          ? item.reward.trim().slice(0, 60)
          : 'Quà tặng';
      cleanGiftCodes.push({ code, reward });
      if (cleanGiftCodes.length >= 12) break;
    }
  } else {
    cleanGiftCodes.push(...DEFAULT_WHATS_NEW_GIFTCODES.map((g) => ({ ...g })));
  }

  dbState.whatsNew = {
    version: next.version.trim().slice(0, 60) || DEFAULT_WHATS_NEW.version,
    subtitle: next.subtitle.trim().slice(0, 120) || DEFAULT_WHATS_NEW.subtitle,
    updatedAt: Date.now(),
    sections: next.sections.slice(0, 10).map((s) => ({
      badge: s.badge.trim().slice(0, 20) || 'MỚI',
      badgeColor: s.badgeColor,
      title: s.title.trim().slice(0, 80) || 'Cập nhật mới',
      items: s.items.map((i) => i.trim().slice(0, 220)).filter(Boolean).slice(0, 8),
    })),
    giftTitle:
      typeof next.giftTitle === 'string' && next.giftTitle.trim()
        ? next.giftTitle.trim().slice(0, 80)
        : 'Giftcode Quà Tặng',
    giftSubtitle:
      typeof next.giftSubtitle === 'string' && next.giftSubtitle.trim()
        ? next.giftSubtitle.trim().slice(0, 140)
        : 'Nhập tại mục Credits để nhận phần thưởng mỗi mã!',
    giftCodes: cleanGiftCodes,
  };
  scheduleSave();
  return getWhatsNewState();
}

export function issueMatchVerificationToken(userId?: string, roomCode?: string): string {
  const token = crypto.randomBytes(16).toString('hex');
  const now = Date.now();
  if (issuedMatchTokens.size > 2000) {
    for (const [k, v] of issuedMatchTokens.entries()) {
      if (now - v.issuedAt > 45 * 60 * 1000) issuedMatchTokens.delete(k);
    }
  }
  issuedMatchTokens.set(token, { issuedAt: now, userId, roomCode });
  return token;
}

export function consumeMatchVerificationToken(token: string, userId?: string): boolean {
  if (!token || typeof token !== 'string') return false;
  const entry = issuedMatchTokens.get(token);
  if (!entry) return false;
  if (entry.userId && userId && entry.userId !== userId) return false;
  if (Date.now() - entry.issuedAt > 60 * 60 * 1000) {
    issuedMatchTokens.delete(token);
    return false;
  }
  issuedMatchTokens.delete(token);
  return true;
}

const DAILY_BOOST_DURATION_MS = 3 * 60 * 1000;
const DAILY_SHOP_PRICE = 1000;

const DAILY_SHOP_CATALOG: Omit<DailyShopItemState, 'stock' | 'initialStock'>[] = [
  {
    id: 'boost_luck_10m',
    name: 'Boost May Mắn (+10%)',
    description: 'Tăng +10% tỷ lệ ra Rare/Legend/Mythical khi quay Gacha trong 3 phút. Mua nhiều sẽ cộng dồn thời gian.',
    price: DAILY_SHOP_PRICE,
    durationMs: DAILY_BOOST_DURATION_MS,
    bonusPct: 10,
  },
  {
    id: 'boost_coin_10m',
    name: 'Boost Coin (+25%)',
    description: 'Tăng +25% xu nhận được từ mọi nguồn trận đấu trong 3 phút. Mua nhiều sẽ cộng dồn thời gian.',
    price: DAILY_SHOP_PRICE,
    durationMs: DAILY_BOOST_DURATION_MS,
    bonusPct: 25,
  },
  {
    id: 'boost_damage_3m',
    name: 'Bình Tăng Damage (+25%)',
    description: 'Tăng +25% sát thương gây ra trong trận đấu (Bot, Boss, Raid, Online) trong 3 phút. Mua nhiều sẽ cộng dồn thời gian.',
    price: DAILY_SHOP_PRICE,
    durationMs: DAILY_BOOST_DURATION_MS,
    bonusPct: 25,
  },
  {
    id: 'boost_regen_3m',
    name: 'Bình Hồi Máu/s (+25%)',
    description: 'Tăng +25% lượng hồi máu mỗi giây trong trận đấu (Bot, Boss, Raid, Online) trong 3 phút. Mua nhiều sẽ cộng dồn thời gian.',
    price: DAILY_SHOP_PRICE,
    durationMs: DAILY_BOOST_DURATION_MS,
    bonusPct: 25,
  },
];

function randomDailyStock(): number {
  return 5 + Math.floor(Math.random() * 6); // 5..10
}

function ensureDailyShopFresh(existing?: DailyShopState): DailyShopState {
  const today = getDailyPeriodKey();
  const isSameDay = existing && existing.date === today && Array.isArray(existing.items);
  if (isSameDay) {
    const existingById = new Map<string, DailyShopItemState>();
    for (const item of existing.items) {
      if (item && typeof item.id === 'string') {
        existingById.set(item.id, item);
      }
    }
    const alreadySynced =
      existing.items.length === DAILY_SHOP_CATALOG.length &&
      DAILY_SHOP_CATALOG.every((def) => {
        const cur = existingById.get(def.id);
        return (
          cur &&
          cur.price === def.price &&
          cur.durationMs === def.durationMs &&
          cur.name === def.name &&
          cur.description === def.description &&
          cur.bonusPct === def.bonusPct
        );
      });
    if (alreadySynced) {
      return existing;
    }
    return {
      date: today,
      items: DAILY_SHOP_CATALOG.map((def) => {
        const prev = existingById.get(def.id);
        if (prev && Number.isFinite(prev.stock) && Number.isFinite(prev.initialStock)) {
          return {
            ...def,
            stock: Math.max(0, Math.floor(prev.stock)),
            initialStock: Math.max(1, Math.floor(prev.initialStock)),
          };
        }
        const stock = randomDailyStock();
        return {
          ...def,
          stock,
          initialStock: stock,
        };
      }),
    };
  }
  return {
    date: today,
    items: DAILY_SHOP_CATALOG.map((def) => {
      const stock = randomDailyStock();
      return {
        ...def,
        stock,
        initialStock: stock,
      };
    }),
  };
}

export function getDailyShopState(): DailyShopState {
  const fresh = ensureDailyShopFresh(dbState.dailyShop);
  if (fresh !== dbState.dailyShop) {
    dbState.dailyShop = fresh;
    scheduleSave();
  }
  return {
    date: fresh.date,
    items: fresh.items.map((item) => ({ ...item })),
  };
}

export function restockDailyShop(): DailyShopState {
  const today = getDailyPeriodKey();
  const next: DailyShopState = {
    date: today,
    items: DAILY_SHOP_CATALOG.map((def) => {
      const stock = 5 + Math.floor(Math.random() * 6);
      return {
        ...def,
        stock,
        initialStock: stock,
      };
    }),
  };
  dbState.dailyShop = next;
  scheduleSave();
  return {
    date: next.date,
    items: next.items.map((item) => ({ ...item })),
  };
}

export function buyDailyShopItem(
  user: DbUser,
  itemId: DailyShopItemId
): { ok: true; shop: DailyShopState; item: DailyShopItemState } | { ok: false; error: string } {
  const shop = ensureDailyShopFresh(dbState.dailyShop);
  dbState.dailyShop = shop;
  const item = shop.items.find((i) => i.id === itemId);
  if (!item) {
    return { ok: false, error: 'Sản phẩm không tồn tại trong Shop ngày.' };
  }
  if (item.stock <= 0) {
    return { ok: false, error: `${item.name} đã hết hàng hôm nay!` };
  }
  if (user.coins < item.price) {
    return {
      ok: false,
      error: `Không đủ xu (cần ${item.price.toLocaleString()} xu, hiện có ${user.coins.toLocaleString()} xu).`,
    };
  }
  user.coins -= item.price;
  item.stock = Math.max(0, item.stock - 1);
  const now = Date.now();
  const prevBoosts = user.activeBoosts || {
    luckUntil: 0,
    coinUntil: 0,
    damageUntil: 0,
    regenUntil: 0,
  };
  if (item.id === 'boost_luck_10m') {
    const base = Math.max(now, prevBoosts.luckUntil || 0);
    user.activeBoosts = { ...prevBoosts, luckUntil: base + item.durationMs };
  } else if (item.id === 'boost_coin_10m') {
    const base = Math.max(now, prevBoosts.coinUntil || 0);
    user.activeBoosts = { ...prevBoosts, coinUntil: base + item.durationMs };
  } else if (item.id === 'boost_damage_3m') {
    const base = Math.max(now, prevBoosts.damageUntil || 0);
    user.activeBoosts = { ...prevBoosts, damageUntil: base + item.durationMs };
  } else if (item.id === 'boost_regen_3m') {
    const base = Math.max(now, prevBoosts.regenUntil || 0);
    user.activeBoosts = { ...prevBoosts, regenUntil: base + item.durationMs };
  }
  scheduleSave();
  return {
    ok: true,
    shop: getDailyShopState(),
    item: { ...item },
  };
}

export function getRankThresholdsState(): RankThresholdsConfig {
  return getRankThresholds();
}

export function setRankThresholdsState(raw: Partial<Record<string, unknown>>): RankThresholdsConfig {
  const next = applyRankThresholds(raw);
  dbState.rankThresholds = next;
  scheduleSave();
  return next;
}

export function getFavoriteCharFromStats(charStats: Record<string, CharacterMatchSummary>): {
  charId: string;
  matches: number;
  wins: number;
  winrate: number;
} | null {
  let best: { charId: string; matches: number; wins: number; winrate: number } | null = null;
  for (const [charId, st] of Object.entries(charStats)) {
    if (!st || st.matches <= 0) continue;
    if (!best || st.matches > best.matches || (st.matches === best.matches && st.wins > best.wins)) {
      best = {
        charId,
        matches: st.matches,
        wins: st.wins,
        winrate: Math.round((st.wins / Math.max(1, st.matches)) * 100),
      };
    }
  }
  return best;
}

export function toPublicPlayerProfile(
  user: DbUser,
  isSelf = false,
  isFriend = false
): PublicPlayerProfile {
  const total = user.wins + user.losses;
  const winrate = total > 0 ? Math.round((user.wins / total) * 100) : 0;
  const visibility: ProfileVisibility =
    user.profileVisibility === 'public' ||
    user.profileVisibility === 'friends' ||
    user.profileVisibility === 'private'
      ? user.profileVisibility
      : user.profileHidden
        ? 'private'
        : 'public';
  const isBlockedPrivate = visibility === 'private' && !isSelf;
  const isBlockedFriends = visibility === 'friends' && !isSelf && !isFriend;

  if (isBlockedPrivate || isBlockedFriends) {
    return {
      userId: user.id,
      username: user.username,
      profileHidden: true,
      profileVisibility: visibility,
      friendsOnlyBlocked: isBlockedFriends,
      rankPoints: user.rankPoints,
      equippedTitle: user.equippedTitle,
      wins: 0,
      losses: 0,
      winrate: 0,
      highestCombo: 0,
      fastestRaidMs: null,
      favoriteChar: null,
      unlockedAchievements: [],
      unlockedTitles: [],
      showcaseSkins: [],
      equippedProfileFrame: user.equippedProfileFrame ?? null,
      equippedNameplate: user.equippedNameplate ?? null,
      equippedVictoryEffect: user.equippedVictoryEffect ?? null,
      recentMatches: [],
    };
  }
  const chosenFavId = user.favoriteCharacters?.[0];
  const favFromStats = getFavoriteCharFromStats(user.charStats);
  const favoriteChar =
    chosenFavId && VALID_CHARACTER_IDS.has(chosenFavId)
      ? (() => {
          const st = user.charStats[chosenFavId] || { matches: 0, wins: 0 };
          return {
            charId: chosenFavId,
            matches: st.matches,
            wins: st.wins,
            winrate: st.matches > 0 ? Math.round((st.wins / st.matches) * 100) : 0,
          };
        })()
      : favFromStats;
  return {
    userId: user.id,
    username: user.username,
    profileHidden: visibility !== 'public',
    profileVisibility: visibility,
    rankPoints: user.rankPoints,
    equippedTitle: user.equippedTitle,
    wins: user.wins,
    losses: user.losses,
    winrate,
    highestCombo: user.highestCombo,
    fastestRaidMs: user.fastestRaidMs,
    favoriteChar,
    unlockedAchievements: [...user.unlockedAchievements],
    unlockedTitles: [...user.unlockedTitles],
    showcaseSkins: sanitizeShowcaseSkins(user.showcaseSkins, user.ownedSkins),
    equippedProfileFrame: user.equippedProfileFrame ?? null,
    equippedNameplate: user.equippedNameplate ?? null,
    equippedVictoryEffect: user.equippedVictoryEffect ?? null,
    recentMatches: [...user.recentMatches],
  };
}

export function getLeaderboardEntries(
  category: LeaderboardCategory,
  period: LeaderboardPeriod
): LeaderboardEntry[] {
  const now = Date.now();
  const rows: LeaderboardEntry[] = [];

  for (const user of usersById.values()) {
    ensureUserPeriodKeys(user, now);
    const bucket = period === 'week' ? user.periodStats.week : period === 'season' ? user.periodStats.season : null;
    const wins = bucket ? bucket.wins : user.wins;
    const rankPoints = bucket ? bucket.rankPoints : user.rankPoints;
    const combo = bucket ? bucket.highestCombo : user.highestCombo;
    const raidMs = bucket ? bucket.fastestRaidMs : user.fastestRaidMs;
    const achCount = bucket ? bucket.achievements : user.unlockedAchievements.length;

    let score = 0;
    let scoreLabel = '';
    if (category === 'rank') {
      score = rankPoints;
      scoreLabel = `${rankPoints} RP`;
    } else if (category === 'wins') {
      score = wins;
      scoreLabel = `${wins} thắng`;
    } else if (category === 'raid_speed') {
      if (!raidMs || raidMs <= 0) continue;
      score = -raidMs; // smaller time = better rank
      const sec = Math.floor(raidMs / 1000);
      scoreLabel = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
    } else if (category === 'combo') {
      score = combo;
      scoreLabel = `${combo} Hits`;
    } else {
      score = achCount;
      scoreLabel = `${achCount}/${ACHIEVEMENTS.length}`;
    }

    if (category !== 'raid_speed' && score <= 0 && user.wins + user.losses === 0) continue;

    const fav = getFavoriteCharFromStats(user.charStats);
    rows.push({
      rank: 0,
      userId: user.id,
      username: user.username,
      rankPoints: user.rankPoints,
      equippedTitle: user.equippedTitle,
      equippedNameplate: user.equippedNameplate ?? null,
      score,
      scoreLabel,
      wins: user.wins,
      matchesPlayed: user.wins + user.losses,
      favoriteCharId: user.profileHidden ? undefined : fav?.charId,
      profileHidden: user.profileHidden,
    });
  }

  rows.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.rankPoints - a.rankPoints;
  });

  return rows.slice(0, 50).map((entry, idx) => ({
    ...entry,
    rank: idx + 1,
  }));
}

const CLIPS_DIR_NAME = 'clips';
const MAX_STORED_CLIPS = 150;
const MAX_CLIP_FRAMES = 96;
const MAX_CLIP_JSON_BYTES = 350_000;
const clipCache = new Map<string, ComboHighlightClip>();

function getClipsDir(): string {
  return path.join(getDataDir(), CLIPS_DIR_NAME);
}

function sanitizeClipId(raw: string): string {
  return raw.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32);
}

function compactComboClip(raw: unknown, matchId: string): ComboHighlightClip | null {
  if (!raw || typeof raw !== 'object') return null;
  const c = raw as Partial<ComboHighlightClip>;
  if (!Array.isArray(c.frames) || c.frames.length < 4) return null;
  if (typeof c.attackerCharId !== 'string' || typeof c.mapId !== 'string') return null;

  const rawFrames = c.frames;
  let sampled = rawFrames;
  if (rawFrames.length > MAX_CLIP_FRAMES) {
    sampled = [];
    const step = (rawFrames.length - 1) / (MAX_CLIP_FRAMES - 1);
    for (let i = 0; i < MAX_CLIP_FRAMES; i++) {
      sampled.push(rawFrames[Math.min(rawFrames.length - 1, Math.round(i * step))]);
    }
  }
  // Ensure every frame has an array of fighters
  const validFrames = sampled.filter(
    (f) => f && typeof f === 'object' && typeof f.t === 'number' && Array.isArray(f.fighters)
  );
  if (validFrames.length < 4) return null;

  const peakHits = Math.max(1, Math.min(999, Math.floor(Number(c.peakHits) || 1)));
  const totalDamage = Math.max(0, Math.min(999999, Math.round(Number(c.totalDamage) || 0)));
  const duration = Math.max(0.5, Math.min(12, Number(c.duration) || 3));
  const peakRelativeTime = Math.max(0.1, Math.min(duration, Number(c.peakRelativeTime) || duration * 0.6));
  const attackerName = typeof c.attackerName === 'string' ? c.attackerName.slice(0, 40) : 'Fighter';
  const victimName = typeof c.victimName === 'string' ? c.victimName.slice(0, 40) : 'Opponent';

  const clean: ComboHighlightClip = {
    id: `clip_${matchId}`,
    title:
      typeof c.title === 'string' && c.title.trim().length > 0
        ? c.title.trim().slice(0, 80)
        : `Best Combo · ${attackerName} (${peakHits} Hits)`,
    attackerIndex: Number.isFinite(Number(c.attackerIndex)) ? Math.max(0, Math.floor(Number(c.attackerIndex))) : 0,
    attackerCharId: c.attackerCharId.slice(0, 40),
    attackerName,
    victimName,
    team: c.team === 1 ? 1 : 0,
    peakHits,
    totalDamage,
    koScored: Boolean(c.koScored),
    hadRage: Boolean(c.hadRage),
    score: Math.max(0, Math.floor(Number(c.score) || 0)),
    mapId: c.mapId.slice(0, 40),
    duration,
    peakRelativeTime,
    frames: validFrames,
    clipKind: c.clipKind === 'near_ko' ? 'near_ko' : 'best_combo',
  };
  return clean;
}

function pruneOldClips(dir: string): void {
  try {
    const files = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.json'))
      .map((f) => {
        const full = path.join(dir, f);
        try {
          return { f, full, mtimeMs: fs.statSync(full).mtimeMs };
        } catch {
          return null;
        }
      })
      .filter((x): x is { f: string; full: string; mtimeMs: number } => Boolean(x));
    if (files.length <= MAX_STORED_CLIPS) return;
    files.sort((a, b) => a.mtimeMs - b.mtimeMs);
    const removeCount = files.length - MAX_STORED_CLIPS;
    for (let i = 0; i < removeCount; i++) {
      try {
        fs.unlinkSync(files[i].full);
        const stem = files[i].f.replace(/\.json$/, '');
        clipCache.delete(stem);
      } catch {
        // Ignore unlink errors
      }
    }
  } catch {
    // Ignore dir scan errors
  }
}

export function saveMatchComboClip(
  matchId: string,
  rawClip: unknown
): { ok: boolean; peakHits: number; totalDamage: number } {
  const safeId = sanitizeClipId(matchId);
  if (!safeId) return { ok: false, peakHits: 0, totalDamage: 0 };
  const existing = getMatchComboClip(safeId);
  const clip = compactComboClip(rawClip, safeId);
  if (!clip) return { ok: false, peakHits: 0, totalDamage: 0 };
  // Prefer near-K.O. clips over legacy best-combo clips, otherwise keep higher score
  if (existing) {
    const existingIsKo = existing.clipKind === 'near_ko';
    const nextIsKo = clip.clipKind === 'near_ko';
    if (existingIsKo && !nextIsKo) {
      return { ok: true, peakHits: existing.peakHits, totalDamage: existing.totalDamage };
    }
    if (existingIsKo === nextIsKo && existing.score >= clip.score) {
      return { ok: true, peakHits: existing.peakHits, totalDamage: existing.totalDamage };
    }
  }
  let serialized = '';
  try {
    serialized = JSON.stringify(clip);
  } catch {
    return { ok: false, peakHits: 0, totalDamage: 0 };
  }
  if (serialized.length > MAX_CLIP_JSON_BYTES) {
    // Fallback stronger downsampling
    const half = clip.frames.filter((_, i) => i % 2 === 0 || i === clip.frames.length - 1);
    if (half.length < 4) return { ok: false, peakHits: 0, totalDamage: 0 };
    clip.frames = half;
    serialized = JSON.stringify(clip);
    if (serialized.length > MAX_CLIP_JSON_BYTES) {
      return { ok: false, peakHits: 0, totalDamage: 0 };
    }
  }
  try {
    const dir = getClipsDir();
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${safeId}.json`), serialized, 'utf8');
    clipCache.set(safeId, clip);
    if (clipCache.size > 40) {
      const oldestKey = clipCache.keys().next().value;
      if (oldestKey) clipCache.delete(oldestKey);
    }
    pruneOldClips(dir);
  } catch {
    return { ok: false, peakHits: 0, totalDamage: 0 };
  }
  // Mark matching recentMatches across all participants in memory
  for (const u of usersById.values()) {
    let changed = false;
    for (const m of u.recentMatches) {
      if (m.id === safeId) {
        m.hasBestCombo = true;
        m.bestComboHits = clip.peakHits;
        m.bestComboDamage = clip.totalDamage;
        changed = true;
      }
    }
    if (changed) scheduleSave();
  }
  return { ok: true, peakHits: clip.peakHits, totalDamage: clip.totalDamage };
}

export function getMatchComboClip(matchId: string): ComboHighlightClip | null {
  const safeId = sanitizeClipId(matchId);
  if (!safeId) return null;
  const cached = clipCache.get(safeId);
  if (cached) return cached;
  try {
    const filePath = path.join(getClipsDir(), `${safeId}.json`);
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as ComboHighlightClip;
    if (!parsed || !Array.isArray(parsed.frames) || parsed.frames.length < 4) return null;
    clipCache.set(safeId, parsed);
    if (clipCache.size > 40) {
      const oldestKey = clipCache.keys().next().value;
      if (oldestKey) clipCache.delete(oldestKey);
    }
    return parsed;
  } catch {
    return null;
  }
}

export function userHasRecentMatch(user: DbUser, matchId: string): boolean {
  const safeId = sanitizeClipId(matchId);
  if (!safeId) return false;
  return user.recentMatches.some((m) => m.id === safeId);
}

// =========================================================================
// Truy Nã (Bounty System) & Leo Tháp (Tower Rewards)
// =========================================================================

export interface BountyListEntry {
  userId: string;
  username: string;
  bountyCoins: number;
  onlineWinStreak: number;
  rankPoints: number;
}

export function getBountyEntries(): BountyListEntry[] {
  return dbState.users
    .filter((u) => !u.isBanned)
    .map((u) => ({
      userId: u.id,
      username: u.username,
      bountyCoins: Math.max(0, Math.floor(Number(u.bountyCoins) || 0)),
      onlineWinStreak: Math.max(0, Math.floor(Number(u.stats?.onlineWinStreak) || 0)),
      rankPoints: Math.max(0, Math.floor(Number(u.rankPoints) || 0)),
    }))
    .sort((a, b) => b.bountyCoins - a.bountyCoins || b.onlineWinStreak - a.onlineWinStreak || b.rankPoints - a.rankPoints)
    .slice(0, 60);
}

export function placeBountyOnUser(
  fromUser: DbUser,
  targetUserId: string,
  amountRaw: number
): { ok: boolean; error?: string; coins?: number; targetBounty?: number; targetUsername?: string } {
  const amount = Math.floor(Number(amountRaw) || 0);
  if (amount < 50 || amount > 50000) {
    return { ok: false, error: 'Số Xu treo thưởng phải từ 50 đến 50,000.' };
  }
  if (fromUser.id === targetUserId) {
    return { ok: false, error: 'Không thể tự treo thưởng bản thân.' };
  }
  const target = usersById.get(targetUserId);
  if (!target || target.isBanned) {
    return { ok: false, error: 'Không tìm thấy mục tiêu.' };
  }
  if ((fromUser.coins || 0) < amount) {
    return { ok: false, error: 'Bạn không đủ Xu để treo thưởng.' };
  }
  fromUser.coins = Math.max(0, Math.floor((fromUser.coins || 0) - amount));
  target.bountyCoins = Math.max(0, Math.floor((target.bountyCoins || 0) + amount));
  scheduleSave();
  return {
    ok: true,
    coins: fromUser.coins,
    targetBounty: target.bountyCoins,
    targetUsername: target.username,
  };
}

export function resolveOnlineBountyAfterMatch(
  winner: DbUser | null | undefined,
  loser: DbUser | null | undefined
): { claimedBounty: number; winnerAutoBounty: number } {
  let claimedBounty = 0;
  let winnerAutoBounty = 0;
  let changed = false;

  if (loser && (loser.bountyCoins || 0) > 0 && winner && winner.id !== loser.id) {
    claimedBounty = Math.floor(loser.bountyCoins || 0);
    winner.coins = Math.floor((winner.coins || 0) + claimedBounty);
    loser.bountyCoins = 0;
    changed = true;
  }

  if (winner) {
    const streak = Math.max(0, Math.floor(Number(winner.stats?.onlineWinStreak) || 0));
    if (streak >= 3) {
      const autoAmount = streak * 150;
      if ((winner.bountyCoins || 0) < autoAmount) {
        winner.bountyCoins = autoAmount;
        winnerAutoBounty = autoAmount;
        changed = true;
      }
    }
  }

  if (changed) scheduleSave();
  return { claimedBounty, winnerAutoBounty };
}

export function chargeTowerEntryFee(
  user: DbUser,
  fee = 1999
): { ok: boolean; coins: number } {
  const safeFee = Math.max(0, Math.floor(fee));
  const currentCoins = Math.floor(Number(user.coins) || 0);
  if (currentCoins < safeFee) {
    return { ok: false, coins: currentCoins };
  }
  user.coins = currentCoins - safeFee;
  if (safeFee > 0) scheduleSave();
  return { ok: true, coins: user.coins };
}

export function grantTowerClearedReward(
  user: DbUser,
  highestClearedFloor: number,
  difficulty: 'easy' | 'normal' | 'hard' | 'expert' = 'normal'
): { coins: number; skinTickets: number; rankPoints: number } {
  const maxFloor = Math.max(0, Math.min(10, Math.floor(Number(highestClearedFloor) || 0)));
  const mult =
    difficulty === 'easy'
      ? 0.85
      : difficulty === 'hard'
        ? 1.35
        : difficulty === 'expert'
          ? 1.8
          : 1.0;
  let coins = 0;
  let skinTickets = 0;
  let rankPoints = 0;
  const TOWER_COIN_MULT = 1.5;
  for (let f = 1; f <= maxFloor; f++) {
    skinTickets += f;
    if (f === 10) {
      coins += Math.round(1200 * TOWER_COIN_MULT * mult);
      rankPoints += Math.round(60 * mult);
    } else if (f === 5) {
      coins += Math.round(500 * TOWER_COIN_MULT * mult);
      rankPoints += Math.round(25 * mult);
    } else {
      coins += Math.round((90 + f * 35) * TOWER_COIN_MULT * mult);
      rankPoints += Math.round((6 + f * 2) * mult);
    }
  }
  if (coins > 0) user.coins = Math.floor((user.coins || 0) + coins);
  if (skinTickets > 0) user.skinTickets = Math.floor((user.skinTickets || 0) + skinTickets);
  if (rankPoints > 0) user.rankPoints = Math.floor((user.rankPoints || 0) + rankPoints);
  if (coins > 0 || skinTickets > 0 || rankPoints > 0) {
    scheduleSave();
  }
  return { coins, skinTickets, rankPoints };
}

function getOrCreateWeeklyBucket(weekKey: string) {
  if (!dbState.weeklyChallenges || typeof dbState.weeklyChallenges !== 'object') {
    dbState.weeklyChallenges = {};
  }
  const safeKey = /^\d{4}-W\d{2}$/.test(weekKey) ? weekKey : getCurrentWeeklyChallenge().weekKey;
  if (!Object.prototype.hasOwnProperty.call(dbState.weeklyChallenges, safeKey)) {
    dbState.weeklyChallenges[safeKey] = { entries: [], rewardedUserIds: [] };
    // Prune oldest weeks so DB stays compact (keep latest 12 weeks)
    const keys = Object.keys(dbState.weeklyChallenges).sort();
    while (keys.length > 12) {
      const oldest = keys.shift();
      if (oldest) delete dbState.weeklyChallenges[oldest];
    }
  }
  const bucket = dbState.weeklyChallenges[safeKey];
  if (!Array.isArray(bucket.entries)) bucket.entries = [];
  if (!Array.isArray(bucket.rewardedUserIds)) bucket.rewardedUserIds = [];
  return { safeKey, bucket };
}

export function getWeeklyChallengeState(requesterUserId?: string): WeeklyChallengePublicState {
  const { weekKey } = getCurrentWeeklyChallenge();
  const { bucket } = getOrCreateWeeklyBucket(weekKey);
  const sorted = [...bucket.entries]
    .filter(
      (e) =>
        e &&
        typeof e.userId === 'string' &&
        typeof e.clearTimeMs === 'number' &&
        Number.isFinite(e.clearTimeMs) &&
        e.clearTimeMs >= WEEKLY_CHALLENGE_MIN_CLEAR_MS
    )
    .sort((a, b) => a.clearTimeMs - b.clearTimeMs || a.achievedAt - b.achievedAt);

  const entries: WeeklyChallengeEntry[] = [];
  let myBestMs: number | null = null;
  let myRank: number | null = null;

  for (let i = 0; i < sorted.length; i++) {
    const raw = sorted[i];
    const user = getUserById(raw.userId);
    if (!user || user.isBanned) continue;
    const rank = entries.length + 1;
    if (requesterUserId && user.id === requesterUserId) {
      myBestMs = Math.floor(raw.clearTimeMs);
      myRank = rank;
    }
    if (entries.length < 50) {
      entries.push({
        userId: user.id,
        username: user.username,
        clearTimeMs: Math.floor(raw.clearTimeMs),
        achievedAt: raw.achievedAt,
        rankPoints: Math.floor(Number(user.rankPoints) || 0),
        equippedProfileFrame: user.equippedProfileFrame ?? null,
        equippedNameplate: user.equippedNameplate ?? null,
        equippedTitle: user.equippedTitle || 'tan_binh',
      });
    }
  }

  return {
    weekKey,
    entries,
    myBestMs,
    myRank,
    rewardClaimed: Boolean(requesterUserId && bucket.rewardedUserIds.includes(requesterUserId)),
  };
}

export function submitWeeklyChallengeRun(
  user: DbUser,
  payload: {
    weekKey: string;
    challengeId: string;
    charId: string;
    mapId: string;
    clearTimeMs: number;
  }
):
  | {
      ok: true;
      state: WeeklyChallengePublicState;
      isNewBest: boolean;
      isNewTop1: boolean;
      rewardGranted: boolean;
      reward: { coins: number; skinTickets: number };
    }
  | { ok: false; error: string } {
  const { weekKey: activeWeekKey, challenge } = getCurrentWeeklyChallenge();
  if (payload.weekKey !== activeWeekKey || payload.challengeId !== challenge.id) {
    return { ok: false, error: 'Đề Thử thách tuần đã đổi mới! Hãy tải lại bảng thử thách.' };
  }
  if (payload.charId !== challenge.playerCharId || payload.mapId !== challenge.mapId) {
    return { ok: false, error: 'Tướng hoặc bản đồ không khớp với luật Thử thách tuần.' };
  }
  const clearMs = Math.floor(Number(payload.clearTimeMs));
  if (
    !Number.isFinite(clearMs) ||
    clearMs < WEEKLY_CHALLENGE_MIN_CLEAR_MS ||
    clearMs > WEEKLY_CHALLENGE_MAX_CLEAR_MS
  ) {
    return { ok: false, error: 'Thời gian hoàn thành không hợp lệ.' };
  }

  const { bucket } = getOrCreateWeeklyBucket(activeWeekKey);
  const prevTop = [...bucket.entries].sort(
    (a, b) => a.clearTimeMs - b.clearTimeMs || a.achievedAt - b.achievedAt
  )[0];
  const existing = bucket.entries.find((e) => e.userId === user.id);
  let isNewBest = false;
  if (!existing) {
    bucket.entries.push({
      userId: user.id,
      clearTimeMs: clearMs,
      achievedAt: Date.now(),
    });
    isNewBest = true;
  } else if (clearMs < existing.clearTimeMs) {
    existing.clearTimeMs = clearMs;
    existing.achievedAt = Date.now();
    isNewBest = true;
  }

  let rewardGranted = false;
  const reward = { coins: 0, skinTickets: 0 };
  if (!bucket.rewardedUserIds.includes(user.id)) {
    bucket.rewardedUserIds.push(user.id);
    reward.coins = challenge.rewardCoins;
    reward.skinTickets = challenge.rewardTickets;
    user.coins = Math.floor((Number(user.coins) || 0) + reward.coins);
    user.skinTickets = Math.floor((Number(user.skinTickets) || 0) + reward.skinTickets);
    user.stats.totalCoinsEarned = Math.floor((Number(user.stats.totalCoinsEarned) || 0) + reward.coins);
    rewardGranted = true;
  }

  if (isNewBest || rewardGranted) {
    scheduleSave();
  }

  const isNewTop1 = Boolean(isNewBest && (!prevTop || clearMs < prevTop.clearTimeMs));
  return {
    ok: true,
    state: getWeeklyChallengeState(user.id),
    isNewBest,
    isNewTop1,
    rewardGranted,
    reward,
  };
}




