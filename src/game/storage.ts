import { sanitizeBossDaily } from './bossDaily';
import { sanitizeTowerDaily } from './towerDaily';
import { createInitialMissionState, syncMissionPeriods } from './missions';
import { RANK_BALANCE, TITLES_CATALOG } from './ranks';
import { sanitizeEquippedCosmetic, sanitizeOwnedCosmetics } from './cosmetics';
import {
  DEFAULT_ACCESSORY_SLOTS,
  MAX_ACCESSORY_LEVEL,
  MAX_CHARACTER_LEVEL,
  sanitizeAccessorySlots,
} from './shopData';
import { sanitizeEquippedSkins, sanitizeOwnedSkins, sanitizeShowcaseSkins } from './skins';
import {
  GameSettings,
  PlayerKeyBindings,
  PublicRecentMatch,
  SaveData,
  TouchButtonPos,
  TouchControlId,
  TouchControlsSettings,
} from './types';

const STORAGE_KEY = 'chaos_arena_save_v1';
const SETTINGS_STORAGE_KEY = 'chaos_arena_settings_v1';

export const DEFAULT_P1_KEYS: PlayerKeyBindings = {
  up: 'KeyW',
  down: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  attack: 'KeyZ',
  skill1: 'KeyX',
  skill2: 'KeyC',
  skill3: 'KeyV',
  block: 'KeyQ',
  dash: 'KeyE',
  rage: 'KeyR',
  burst: 'KeyB',
};

export const DEFAULT_P2_KEYS: PlayerKeyBindings = {
  up: 'ArrowUp',
  down: 'ArrowDown',
  left: 'ArrowLeft',
  right: 'ArrowRight',
  attack: 'KeyP',
  skill1: 'KeyL',
  skill2: 'KeyK',
  skill3: 'KeyJ',
  block: 'KeyO',
  dash: 'KeyI',
  rage: 'KeyU',
  burst: 'KeyM',
};

export const DEFAULT_TOUCH_POSITIONS: Record<TouchControlId, TouchButtonPos> = {
  move: { xPct: 14, yPct: 77 },
  attack: { xPct: 89, yPct: 81 },
  skill1: { xPct: 77, yPct: 84 },
  skill2: { xPct: 79, yPct: 68 },
  skill3: { xPct: 89, yPct: 63 },
  block: { xPct: 67, yPct: 84 },
  dash: { xPct: 69, yPct: 68 },
  rage: { xPct: 89, yPct: 47 },
  burst: { xPct: 79, yPct: 49 },
};

export const PORTRAIT_TOUCH_POSITIONS: Record<TouchControlId, TouchButtonPos> = {
  move: { xPct: 19, yPct: 82 },
  attack: { xPct: 86, yPct: 83 },
  skill1: { xPct: 69, yPct: 86 },
  skill2: { xPct: 72, yPct: 75 },
  skill3: { xPct: 87, yPct: 71 },
  block: { xPct: 54, yPct: 86 },
  dash: { xPct: 57, yPct: 75 },
  rage: { xPct: 87, yPct: 60 },
  burst: { xPct: 72, yPct: 62 },
};

export const DEFAULT_TOUCH_CONTROLS: TouchControlsSettings = {
  moveMode: 'joystick',
  buttonScale: 0.78,
  joystickScale: 0.82,
  opacity: 0.82,
  positions: { ...DEFAULT_TOUCH_POSITIONS },
  individualScales: {},
};

export const DEFAULT_SETTINGS: GameSettings = {
  p1Keys: { ...DEFAULT_P1_KEYS },
  p2Keys: { ...DEFAULT_P2_KEYS },
  combatEffects: true,
  cameraShake: true,
  screenFlash: true,
  rageEnabled: true,
  weatherEffectsEnabled: true,
  soundEnabled: true,
  musicVolume: 0.45,
  sfxVolume: 0.7,
  graphicsQuality: 'high',
  showFps: false,
  hudStyle: 'compact',
  showWeatherChip: true,
  hudAutoFade: true,
  buttonClickFx: true,
  touchControls: structuredClone(DEFAULT_TOUCH_CONTROLS),
};

export const STARTER_CHARACTER_IDS = [
  'doraemon',
  'baoc',
  'ninja',
  'bo_chien_binh',
  'mahoraga',
  'steve',
  'ryu',
];

export const DEFAULT_SAVE_DATA: SaveData = {
  coins: 0,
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
  settings: DEFAULT_SETTINGS,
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
    onlineMatchesPlayed: 0,
    onlineWins: 0,
    onlineWinStreak: 0,
    onlineBestWinStreak: 0,
    characterUpgradeProgress: {},
  },
  missions: createInitialMissionState(),
  redeemedCodes: [],
  dailyWheel: {
    lastSpinDate: '',
    totalSpins: 0,
    history: [],
  },
  bossDaily: { date: '', count: 0 },
  towerDaily: { date: '', count: 0 },
  ownedSkins: [],
  equippedSkins: {},
  skinTickets: 1,
  skinGachaPity: 0,
  skinGachaLegendaryPity: 0,
  skinGachaMythicalPity: 0,
  unlockedTitles: ['title_rookie'],
  equippedTitle: 'title_rookie',
  profileHidden: false,
  profileVisibility: 'public',
  activeBoosts: { luckUntil: 0, coinUntil: 0, damageUntil: 0, regenUntil: 0 },
  botAntiFarm: { charId: '', streak: 0, bannedUntilByChar: {} },
  rankPoints: RANK_BALANCE.INITIAL_POINTS,
  fastestRaidMs: null,
  charMatchStats: {},
  recentMatches: [],
  favoriteCharacters: [],
  showcaseSkins: [],
  tutorialCompleted: false,
};

export function sanitizeGameSettings(rawSettings: Partial<GameSettings> | undefined): GameSettings {
  const safeNum = (v: unknown, fallback: number, min = 0) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(min, v) : fallback;
  const rawTouch = rawSettings?.touchControls;
  const positions: Record<TouchControlId, TouchButtonPos> = structuredClone(DEFAULT_TOUCH_POSITIONS);
  if (rawTouch?.positions && typeof rawTouch.positions === 'object') {
    for (const key of Object.keys(DEFAULT_TOUCH_POSITIONS) as TouchControlId[]) {
      const pos = rawTouch.positions[key];
      if (
        pos &&
        typeof pos.xPct === 'number' &&
        typeof pos.yPct === 'number' &&
        Number.isFinite(pos.xPct) &&
        Number.isFinite(pos.yPct)
      ) {
        positions[key] = {
          xPct: Math.max(5, Math.min(95, pos.xPct)),
          yPct: Math.max(15, Math.min(95, pos.yPct)),
        };
      }
    }
  }
  const individualScales: Partial<Record<TouchControlId, number>> = {};
  if (rawTouch?.individualScales && typeof rawTouch.individualScales === 'object') {
    for (const key of Object.keys(DEFAULT_TOUCH_POSITIONS) as TouchControlId[]) {
      const val = rawTouch.individualScales[key];
      if (typeof val === 'number' && Number.isFinite(val)) {
        individualScales[key] = Math.max(0.65, Math.min(1.45, val));
      }
    }
  }
  const rawQuality = rawSettings?.graphicsQuality;
  const graphicsQuality =
    rawQuality === 'potato' ||
    rawQuality === 'low' ||
    rawQuality === 'medium' ||
    rawQuality === 'high'
      ? rawQuality
      : DEFAULT_SETTINGS.graphicsQuality;
  return {
    ...DEFAULT_SETTINGS,
    ...(rawSettings || {}),
    graphicsQuality,
    showFps: Boolean(rawSettings?.showFps),
    hudStyle: rawSettings?.hudStyle === 'classic' ? 'classic' : 'compact',
    showWeatherChip: rawSettings?.showWeatherChip !== false,
    hudAutoFade: rawSettings?.hudAutoFade !== false,
    buttonClickFx: rawSettings?.buttonClickFx !== false,
    musicVolume: Math.min(1, safeNum(rawSettings?.musicVolume, DEFAULT_SETTINGS.musicVolume, 0)),
    sfxVolume: Math.min(1, safeNum(rawSettings?.sfxVolume, DEFAULT_SETTINGS.sfxVolume, 0)),
    p1Keys: { ...DEFAULT_P1_KEYS, ...(rawSettings?.p1Keys || {}) },
    p2Keys: { ...DEFAULT_P2_KEYS, ...(rawSettings?.p2Keys || {}) },
    touchControls: {
      moveMode: rawTouch?.moveMode === 'arrows' ? 'arrows' : 'joystick',
      buttonScale: Math.max(
        0.6,
        Math.min(1.35, safeNum(rawTouch?.buttonScale, DEFAULT_TOUCH_CONTROLS.buttonScale, 0.6))
      ),
      joystickScale: Math.max(
        0.6,
        Math.min(1.35, safeNum(rawTouch?.joystickScale, DEFAULT_TOUCH_CONTROLS.joystickScale, 0.6))
      ),
      opacity: Math.max(
        0.35,
        Math.min(1.0, safeNum(rawTouch?.opacity, DEFAULT_TOUCH_CONTROLS.opacity, 0.35))
      ),
      positions,
      individualScales,
    },
  };
}

export function loadDeviceSettings(): GameSettings {
  if (typeof window === 'undefined') return structuredClone(DEFAULT_SETTINGS);
  try {
    const rawSettings = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (rawSettings) {
      return sanitizeGameSettings(JSON.parse(rawSettings) as Partial<GameSettings>);
    }
    const rawLegacy = localStorage.getItem(STORAGE_KEY);
    if (rawLegacy) {
      const parsed = JSON.parse(rawLegacy) as Partial<SaveData>;
      return sanitizeGameSettings(parsed.settings);
    }
  } catch {
    // Ignore storage read errors
  }
  return structuredClone(DEFAULT_SETTINGS);
}

export function persistDeviceSettings(settings: GameSettings): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore quota errors in restricted storage modes
  }
}

export function createDefaultSaveWithSettings(settings?: GameSettings): SaveData {
  const base = structuredClone(DEFAULT_SAVE_DATA);
  base.settings = settings ? sanitizeGameSettings(settings) : loadDeviceSettings();
  return base;
}

export function loadSaveData(): SaveData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultSaveWithSettings();
    const parsed = JSON.parse(raw) as Partial<SaveData>;

    const unlockedChars = Array.from(
      new Set([
        ...STARTER_CHARACTER_IDS,
        ...((parsed.unlockedCharacters || []).filter(
          (id) => id !== 'mit_to_bit' && id !== 'titan'
        )),
      ])
    );

    const unlockedAccs = Array.isArray(parsed.unlockedAccessories)
      ? parsed.unlockedAccessories.filter((id): id is string => typeof id === 'string')
      : [];

    const sanitizedCharLevels: Record<string, number> = {};
    const rawCharLevels =
      parsed.characterLevels && typeof parsed.characterLevels === 'object' ? parsed.characterLevels : {};
    for (const charId of unlockedChars) {
      const rawLvl = Number((rawCharLevels as Record<string, unknown>)[charId]);
      sanitizedCharLevels[charId] = Number.isFinite(rawLvl)
        ? Math.max(1, Math.min(MAX_CHARACTER_LEVEL, Math.floor(rawLvl)))
        : 1;
    }

    const sanitizedLevels: Record<string, number> = {};
    const rawLevels = parsed.accessoryLevels && typeof parsed.accessoryLevels === 'object' ? parsed.accessoryLevels : {};
    for (const accId of unlockedAccs) {
      const rawLvl = Number((rawLevels as Record<string, unknown>)[accId]);
      sanitizedLevels[accId] = Number.isFinite(rawLvl)
        ? Math.max(1, Math.min(MAX_ACCESSORY_LEVEL, Math.floor(rawLvl)))
        : 1;
    }

    const safeNum = (v: unknown, fallback: number, min = 0) =>
      typeof v === 'number' && Number.isFinite(v) ? Math.max(min, v) : fallback;

    const accessorySlots = sanitizeAccessorySlots(parsed.accessorySlots);
    const ownedCosmetics = sanitizeOwnedCosmetics(parsed.ownedCosmetics);

    return {
      coins: safeNum(parsed.coins, DEFAULT_SAVE_DATA.coins, 0),
      unlockedCharacters: unlockedChars,
      characterLevels: sanitizedCharLevels,
      unlockedAccessories: unlockedAccs,
      accessoryLevels: sanitizedLevels,
      accessorySlots,
      equippedP1Accessories: Array.isArray(parsed.equippedP1Accessories)
        ? parsed.equippedP1Accessories.filter((id) => unlockedAccs.includes(id)).slice(0, accessorySlots)
        : [],
      equippedP2Accessories: Array.isArray(parsed.equippedP2Accessories)
        ? parsed.equippedP2Accessories.filter((id) => unlockedAccs.includes(id)).slice(0, accessorySlots)
        : [],
      ownedCosmetics,
      equippedProfileFrame: sanitizeEquippedCosmetic(
        parsed.equippedProfileFrame,
        ownedCosmetics,
        'profile_frame'
      ),
      equippedNameplate: sanitizeEquippedCosmetic(
        parsed.equippedNameplate,
        ownedCosmetics,
        'nameplate'
      ),
      equippedVictoryEffect: sanitizeEquippedCosmetic(
        parsed.equippedVictoryEffect,
        ownedCosmetics,
        'victory_effect'
      ),
      equippedModelSwap: null,
      settings: sanitizeGameSettings(parsed.settings),
      stats: {
        matchesPlayed: safeNum(parsed.stats?.matchesPlayed, 0),
        matchesWon: safeNum(parsed.stats?.matchesWon, 0),
        totalKills: safeNum(parsed.stats?.totalKills, 0),
        highestCombo: safeNum(parsed.stats?.highestCombo, 0),
        totalDamageDealt: safeNum(parsed.stats?.totalDamageDealt, 0),
        totalCrits: safeNum(parsed.stats?.totalCrits, 0),
        totalCoinsEarned: safeNum(parsed.stats?.totalCoinsEarned, 0),
        unlockedAchievements: Array.isArray(parsed.stats?.unlockedAchievements)
          ? parsed.stats.unlockedAchievements.filter((id): id is string => typeof id === 'string')
          : [],
        expertWinsByChar: (() => {
          const out: Record<string, number> = {};
          const rawMap = parsed.stats?.expertWinsByChar;
          if (rawMap && typeof rawMap === 'object') {
            for (const [k, v] of Object.entries(rawMap)) {
              const n = Number(v);
              if (typeof k === 'string' && Number.isFinite(n) && n > 0) {
                out[k] = Math.floor(n);
              }
            }
          }
          return out;
        })(),
        expertWins: safeNum(parsed.stats?.expertWins, 0),
        bossExpertWins: safeNum(parsed.stats?.bossExpertWins, 0),
        onlineMatchesPlayed: safeNum(parsed.stats?.onlineMatchesPlayed, 0),
        onlineWins: safeNum(parsed.stats?.onlineWins, 0),
        onlineWinStreak: safeNum(parsed.stats?.onlineWinStreak, 0),
        onlineBestWinStreak: safeNum(parsed.stats?.onlineBestWinStreak, 0),
        characterUpgradeProgress: (() => {
          const out: Record<string, import('./types').CharacterUpgradeProgress> = {};
          const rawMap = parsed.stats?.characterUpgradeProgress;
          if (rawMap && typeof rawMap === 'object') {
            for (const [k, rawEntry] of Object.entries(rawMap)) {
              if (typeof k !== 'string' || !rawEntry || typeof rawEntry !== 'object') continue;
              const e = rawEntry as unknown as Record<string, unknown>;
              out[k] = {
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
          return out;
        })(),
      },
      missions: syncMissionPeriods(parsed.missions),
      redeemedCodes: Array.isArray(parsed.redeemedCodes)
        ? parsed.redeemedCodes.filter((c): c is string => typeof c === 'string')
        : [],
      dailyWheel: (() => {
        const rawWheel = parsed.dailyWheel;
        const lastSpinDate =
          rawWheel && typeof rawWheel.lastSpinDate === 'string' ? rawWheel.lastSpinDate : '';
        const totalSpins = safeNum(rawWheel?.totalSpins, 0);
        const history = Array.isArray(rawWheel?.history)
          ? rawWheel.history
              .filter(
                (h): h is import('./types').DailyWheelHistoryEntry =>
                  Boolean(h) &&
                  typeof h.date === 'string' &&
                  typeof h.rewardId === 'string' &&
                  typeof h.label === 'string'
              )
              .slice(0, 12)
          : [];
        return { lastSpinDate, totalSpins, history };
      })(),
      bossDaily: sanitizeBossDaily(parsed.bossDaily),
      towerDaily: sanitizeTowerDaily(parsed.towerDaily),
      ownedSkins: sanitizeOwnedSkins(parsed.ownedSkins),
      equippedSkins: sanitizeEquippedSkins(parsed.equippedSkins, sanitizeOwnedSkins(parsed.ownedSkins)),
      skinTickets: Math.floor(safeNum(parsed.skinTickets, DEFAULT_SAVE_DATA.skinTickets, 0)),
      skinGachaPity: Math.floor(safeNum(parsed.skinGachaPity, 0, 0)),
      skinGachaLegendaryPity: Math.floor(safeNum(parsed.skinGachaLegendaryPity, 0, 0)),
      skinGachaMythicalPity: Math.floor(safeNum(parsed.skinGachaMythicalPity, 0, 0)),
      unlockedTitles: (() => {
        const validSet = new Set(TITLES_CATALOG.map((t) => t.id));
        const raw = Array.isArray(parsed.unlockedTitles)
          ? parsed.unlockedTitles.filter((t): t is string => typeof t === 'string' && validSet.has(t))
          : [];
        if (!raw.includes('title_rookie')) raw.unshift('title_rookie');
        return Array.from(new Set(raw));
      })(),
      equippedTitle: (() => {
        const validSet = new Set(TITLES_CATALOG.map((t) => t.id));
        const rawTitle = typeof parsed.equippedTitle === 'string' ? parsed.equippedTitle : 'title_rookie';
        return validSet.has(rawTitle) ? rawTitle : 'title_rookie';
      })(),
      profileHidden: Boolean(parsed.profileHidden),
      profileVisibility:
        parsed.profileVisibility === 'friends' || parsed.profileVisibility === 'private'
          ? parsed.profileVisibility
          : parsed.profileHidden
            ? 'private'
            : 'public',
      activeBoosts: {
        luckUntil: safeNum(parsed.activeBoosts?.luckUntil, 0, 0),
        coinUntil: safeNum(parsed.activeBoosts?.coinUntil, 0, 0),
        damageUntil: safeNum(parsed.activeBoosts?.damageUntil, 0, 0),
        regenUntil: safeNum(parsed.activeBoosts?.regenUntil, 0, 0),
      },
      botAntiFarm: (() => {
        const rawAf = parsed.botAntiFarm;
        const bannedUntilByChar: Record<string, number> = {};
        if (rawAf?.bannedUntilByChar && typeof rawAf.bannedUntilByChar === 'object') {
          const now = Date.now();
          for (const [k, v] of Object.entries(rawAf.bannedUntilByChar)) {
            const n = Number(v);
            if (typeof k === 'string' && Number.isFinite(n) && n > now) {
              bannedUntilByChar[k] = Math.floor(n);
            }
          }
        }
        return {
          charId: typeof rawAf?.charId === 'string' ? rawAf.charId : '',
          streak: Math.max(0, Math.floor(safeNum(rawAf?.streak, 0, 0))),
          bannedUntilByChar,
        };
      })(),
      rankPoints: Math.floor(safeNum(parsed.rankPoints, RANK_BALANCE.INITIAL_POINTS, 0)),
      fastestRaidMs:
        typeof parsed.fastestRaidMs === 'number' && Number.isFinite(parsed.fastestRaidMs) && parsed.fastestRaidMs > 0
          ? Math.round(parsed.fastestRaidMs)
          : null,
      charMatchStats: (() => {
        const out: Record<string, { matches: number; wins: number }> = {};
        if (parsed.charMatchStats && typeof parsed.charMatchStats === 'object') {
          for (const [k, v] of Object.entries(parsed.charMatchStats)) {
            if (!v || typeof v !== 'object') continue;
            const matches = Math.floor(safeNum((v as { matches?: unknown }).matches, 0, 0));
            const wins = Math.min(matches, Math.floor(safeNum((v as { wins?: unknown }).wins, 0, 0)));
            if (matches > 0) out[k] = { matches, wins };
          }
        }
        return out;
      })(),
      recentMatches: Array.isArray(parsed.recentMatches)
        ? parsed.recentMatches
            .filter(
              (m): m is PublicRecentMatch =>
                Boolean(m) &&
                typeof m.id === 'string' &&
                typeof m.charId === 'string' &&
                typeof m.mode === 'string'
            )
            .slice(0, 15)
        : [],
      favoriteCharacters: Array.isArray(parsed.favoriteCharacters)
        ? Array.from(
            new Set(
              parsed.favoriteCharacters.filter(
                (id): id is string =>
                  typeof id === 'string' && id !== 'mit_to_bit' && id !== 'titan'
              )
            )
          ).slice(-1)
        : [],
      showcaseSkins: sanitizeShowcaseSkins(
        parsed.showcaseSkins,
        sanitizeOwnedSkins(parsed.ownedSkins)
      ),
      tutorialCompleted: Boolean(parsed.tutorialCompleted),
    };
  } catch {
    return structuredClone(DEFAULT_SAVE_DATA);
  }
}

export function persistSaveData(data: SaveData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore quota errors in restricted storage modes
  }
}

export function formatKeyCode(code: string): string {
  if (!code) return '?';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code === 'ArrowUp') return 'UP';
  if (code === 'ArrowDown') return 'DOWN';
  if (code === 'ArrowLeft') return 'LEFT';
  if (code === 'ArrowRight') return 'RIGHT';
  if (code === 'Space') return 'SPACE';
  if (code === 'ShiftLeft') return 'L-SHIFT';
  if (code === 'ShiftRight') return 'R-SHIFT';
  if (code === 'ControlLeft') return 'L-CTRL';
  if (code === 'ControlRight') return 'R-CTRL';
  return code.toUpperCase();
}
