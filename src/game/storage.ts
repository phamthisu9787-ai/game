import { createInitialMissionState, syncMissionPeriods } from './missions';
import { MAX_ACCESSORY_LEVEL, MAX_CHARACTER_LEVEL } from './shopData';
import {
  GameSettings,
  PlayerKeyBindings,
  SaveData,
  TouchButtonPos,
  TouchControlId,
  TouchControlsSettings,
} from './types';

const STORAGE_KEY = 'chaos_arena_save_v1';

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
};

export const DEFAULT_TOUCH_CONTROLS: TouchControlsSettings = {
  moveMode: 'joystick',
  buttonScale: 0.9,
  joystickScale: 0.92,
  opacity: 0.84,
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
  touchControls: structuredClone(DEFAULT_TOUCH_CONTROLS),
};

export const STARTER_CHARACTER_IDS = [
  'doraemon',
  'baoc',
  'ninja',
  'bo_chien_binh',
  'mit_to_bit',
  'mahoraga',
  'steve',
];

export const DEFAULT_SAVE_DATA: SaveData = {
  coins: 0,
  unlockedCharacters: [...STARTER_CHARACTER_IDS],
  characterLevels: {},
  unlockedAccessories: [],
  accessoryLevels: {},
  equippedP1Accessories: [],
  equippedP2Accessories: [],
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
  },
  missions: createInitialMissionState(),
  redeemedCodes: [],
};

export function loadSaveData(): SaveData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_SAVE_DATA);
    const parsed = JSON.parse(raw) as Partial<SaveData>;

    const unlockedChars = Array.from(
      new Set([...STARTER_CHARACTER_IDS, ...(parsed.unlockedCharacters || [])])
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

    return {
      coins: safeNum(parsed.coins, DEFAULT_SAVE_DATA.coins, 0),
      unlockedCharacters: unlockedChars,
      characterLevels: sanitizedCharLevels,
      unlockedAccessories: unlockedAccs,
      accessoryLevels: sanitizedLevels,
      equippedP1Accessories: Array.isArray(parsed.equippedP1Accessories)
        ? parsed.equippedP1Accessories.filter((id) => unlockedAccs.includes(id)).slice(0, 2)
        : [],
      equippedP2Accessories: Array.isArray(parsed.equippedP2Accessories)
        ? parsed.equippedP2Accessories.filter((id) => unlockedAccs.includes(id)).slice(0, 2)
        : [],
      settings: (() => {
        const rawTouch = parsed.settings?.touchControls;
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
        const rawQuality = parsed.settings?.graphicsQuality;
        const graphicsQuality =
          rawQuality === 'potato' ||
          rawQuality === 'low' ||
          rawQuality === 'medium' ||
          rawQuality === 'high'
            ? rawQuality
            : DEFAULT_SETTINGS.graphicsQuality;
        return {
          ...DEFAULT_SETTINGS,
          ...(parsed.settings || {}),
          graphicsQuality,
          musicVolume: Math.min(1, safeNum(parsed.settings?.musicVolume, DEFAULT_SETTINGS.musicVolume, 0)),
          sfxVolume: Math.min(1, safeNum(parsed.settings?.sfxVolume, DEFAULT_SETTINGS.sfxVolume, 0)),
          p1Keys: { ...DEFAULT_P1_KEYS, ...(parsed.settings?.p1Keys || {}) },
          p2Keys: { ...DEFAULT_P2_KEYS, ...(parsed.settings?.p2Keys || {}) },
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
      })(),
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
      },
      missions: syncMissionPeriods(parsed.missions),
      redeemedCodes: Array.isArray(parsed.redeemedCodes)
        ? parsed.redeemedCodes.filter((c): c is string => typeof c === 'string')
        : [],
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
