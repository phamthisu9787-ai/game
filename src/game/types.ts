export type GameMode =
  | 'vs_bot'
  | 'local_1v1'
  | 'koth'
  | 'survival'
  | 'random_chaos'
  | 'sudden_death'
  | 'online_host'
  | 'online_guest'
  | 'online_spectator';
export type BotDifficulty = 'easy' | 'normal' | 'hard' | 'expert';
export type GraphicsQuality = 'low' | 'medium' | 'high';

export type WeatherType =
  | 'sunny'
  | 'rain'
  | 'thunderstorm'
  | 'snow'
  | 'blizzard'
  | 'fog'
  | 'sandstorm'
  | 'heatwave';

export type ElementType =
  | 'physical'
  | 'fire'
  | 'ice'
  | 'electric'
  | 'shadow'
  | 'holy'
  | 'gravity'
  | 'explosive'
  | 'time'
  | 'chaos';

export type FighterAnimState =
  | 'idle'
  | 'run'
  | 'jump'
  | 'attack'
  | 'skill'
  | 'hurt'
  | 'block'
  | 'death'
  | 'dash'
  | 'rage_start';

export type ControlAction =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'attack'
  | 'skill1'
  | 'skill2'
  | 'skill3'
  | 'block'
  | 'dash'
  | 'rage';

export type PlayerKeyBindings = Record<ControlAction, string>;

export type TouchMoveMode = 'joystick' | 'arrows';

export type TouchControlId =
  | 'move'
  | 'attack'
  | 'skill1'
  | 'skill2'
  | 'skill3'
  | 'block'
  | 'dash'
  | 'rage';

export interface TouchButtonPos {
  xPct: number;
  yPct: number;
}

export interface TouchControlsSettings {
  moveMode: TouchMoveMode;
  buttonScale: number;
  joystickScale: number;
  opacity: number;
  positions: Record<TouchControlId, TouchButtonPos>;
  individualScales: Partial<Record<TouchControlId, number>>;
}

export interface GameSettings {
  p1Keys: PlayerKeyBindings;
  p2Keys: PlayerKeyBindings;
  combatEffects: boolean;
  cameraShake: boolean;
  screenFlash: boolean;
  rageEnabled: boolean;
  weatherEffectsEnabled: boolean;
  soundEnabled: boolean;
  musicVolume: number; // 0..1
  sfxVolume: number; // 0..1
  graphicsQuality: GraphicsQuality;
  touchControls: TouchControlsSettings;
}

export interface AccessoryDef {
  id: string;
  name: string;
  category: 'weapon' | 'boots' | 'armor' | 'ring' | 'charm' | 'relic';
  price: number;
  description: string;
  color: string;
  bonuses: {
    damagePct?: number;
    speedPct?: number;
    defensePct?: number;
    critRatePct?: number;
    cooldownReductionPct?: number;
    hpPct?: number;
    rageGainPct?: number;
    statusResistPct?: number;
  };
}

export interface SkillDef {
  id: string;
  slot: 0 | 1 | 2;
  name: string;
  cooldown: number; // seconds
  damage: number;
  element: ElementType;
  description: string;
  rageDescription: string;
  rageName?: string;
  color: string;
  isHoldable?: boolean; // e.g., Bò Chiến Binh hold X for 5s
}

export interface CharacterStats {
  hp: number;
  damage: number;
  defense: number; // flat/percentage mitigation rating (0..60)
  speed: number; // px/s base move speed
  critRate: number; // 0..1
  jumpForce: number;
  weight: number; // knockback resistance multiplier (1 = normal)
}

export interface CharacterDef {
  id: string;
  name: string;
  title: string;
  archetype: string;
  category: 'starter' | 'shop';
  price: number;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  isMetallic?: boolean; // conducts extra thunderstorm damage
  stats: CharacterStats;
  passiveName: string;
  passiveDesc: string;
  rageName: string;
  rageDesc: string;
  skills: [SkillDef, SkillDef, SkillDef];
}

export interface PlatformRect {
  x: number;
  y: number;
  w: number;
  h: number;
  isMetallic?: boolean;
}

export interface VineDef {
  id: string;
  anchorX: number;
  anchorY: number;
  length: number;
}

export interface MapDef {
  id: string;
  name: string;
  subtitle: string;
  worldWidth: number;
  worldHeight: number;
  groundY: number;
  gravityScale: number;
  frictionScale: number;
  skyTop: string;
  skyBottom: string;
  groundColor: string;
  groundTrim: string;
  accentColor: string;
  allowedWeathers: WeatherType[];
  platforms: PlatformRect[];
  vines?: VineDef[];
  theme: 'city' | 'colosseum' | 'forest' | 'factory' | 'space' | 'volcano' | 'snowpeak';
}

export interface MatchConfig {
  mode: GameMode;
  botDifficulty: BotDifficulty;
  mapId: string;
  p1CharacterId: string;
  p2CharacterId: string;
  p1Accessories: string[];
  p2Accessories: string[];
  accessoryLevels?: Record<string, number>;
  roundTime: number; // 60, 90, 120, 180, or 0 for Unlimited
  totalRounds: number; // 1, 3, or 5
  weather: WeatherType | 'random';
  dynamicWeather: boolean;
  rageEnabled: boolean;
  weatherEffectsEnabled: boolean;
  onlineVariant?: 'standard' | 'koth' | 'random_chaos' | 'sudden_death';
}

export interface BuffInstance {
  id: string;
  name: string;
  type: 'buff' | 'debuff';
  remaining: number;
  duration: number;
  color: string;
}

export interface FighterHudSnapshot {
  id: string;
  name: string;
  hp: number;
  maxHp: number;
  delayedHp: number;
  rage: number;
  isRageActive: boolean;
  rageRemaining: number;
  skillCooldowns: [number, number, number];
  skillMaxCooldowns: [number, number, number];
  dashCooldown: number;
  comboCount: number;
  comboMultiplier: number;
  buffs: BuffInstance[];
  milkCharge: number; // 0..5 for Bò Chiến Binh
  copiedSkillName: string | null; // for Mahoraga
  copyReadySkills?: string[]; // for Mahoraga (skills hit 5+ times)
  copyLockedThisRound?: boolean; // for Mahoraga (1 copied skill per round, locked for rest of round after use)
  skillsLocked?: [boolean, boolean, boolean]; // e.g. Gojo locks all 3 skills during Rage
  adaptedSkillNames: string[]; // for Mahoraga
  isInvisible: boolean;
  infinityTimer?: number;
  roundsWon: number;
  counterStatus?: 'advantage' | 'disadvantage' | 'neutral';
  counterReason?: string;
}

export interface HudSnapshot {
  p1: FighterHudSnapshot;
  p2: FighterHudSnapshot;
  mode?: GameMode;
  currentRound: number;
  totalRounds: number;
  timeRemaining: number; // -1 if unlimited
  weather: WeatherType;
  weatherTransition: number;
  roundBanner: string | null;
  isMatchOver: boolean;
  kothProgress?: [number, number];
  kothOwner?: -1 | 0 | 1;
  kothContested?: boolean;
  survivalWave?: number;
  chaosModifierName?: string | null;
}

export interface MatchResult {
  winner: 'p1' | 'p2' | 'draw';
  p1CharId: string;
  p2CharId: string;
  p1Rounds: number;
  p2Rounds: number;
  mode: GameMode;
  botDifficulty: BotDifficulty;
  durationSeconds: number;
  p1Stats: {
    damageDealt: number;
    maxCombo: number;
    critsLanded: number;
    kills: number;
    skillsUsed: number;
    rageUsed?: number;
    blocksLanded?: number;
    dashesUsed?: number;
    platformsBroken?: number;
  };
  p2Stats: {
    damageDealt: number;
    maxCombo: number;
    critsLanded: number;
    kills: number;
    skillsUsed: number;
    rageUsed?: number;
    blocksLanded?: number;
    dashesUsed?: number;
    platformsBroken?: number;
  };
  coinsEarned: number;
  coinBreakdown: { label: string; amount: number }[];
  unlockedAchievements: string[];
  survivalWave?: number;
  p1MinHpPct?: number;
  hadAccessories?: boolean;
  mapId?: string;
  weather?: WeatherType;
  flawlessWin?: boolean;
}

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  reward: number;
}

export interface PlayerStats {
  matchesPlayed: number;
  matchesWon: number;
  totalKills: number;
  highestCombo: number;
  totalDamageDealt: number;
  totalCrits: number;
  totalCoinsEarned: number;
  unlockedAchievements: string[];
  bestSurvivalWave: number;
  kothWins: number;
  chaosWins: number;
}

export type MissionFrequency = 'daily' | 'weekly';

export type MissionMetric =
  | 'matches_played'
  | 'matches_won'
  | 'kills'
  | 'crits'
  | 'skills_used'
  | 'damage_dealt'
  | 'max_combo'
  | 'hard_plus_wins'
  | 'expert_wins'
  | 'fast_wins'
  | 'rage_used'
  | 'blocks_landed'
  | 'dashes_used'
  | 'platforms_broken'
  | 'koth_wins'
  | 'chaos_wins'
  | 'sudden_death_wins'
  | 'survival_runs'
  | 'survival_waves'
  | 'flawless_wins'
  | 'clutch_wins'
  | 'forest_wins'
  | 'space_wins'
  | 'volcano_wins'
  | 'snowpeak_wins';

export interface MissionDef {
  id: string;
  frequency: MissionFrequency;
  title: string;
  description: string;
  metric: MissionMetric;
  target: number;
  reward: number;
}

export interface MissionState {
  dailyPeriodKey: string;
  weeklyPeriodKey: string;
  dailyProgress: Record<string, number>;
  dailyClaimed: string[];
  weeklyProgress: Record<string, number>;
  weeklyClaimed: string[];
}

export interface SaveData {
  coins: number;
  unlockedCharacters: string[];
  unlockedAccessories: string[];
  accessoryLevels: Record<string, number>;
  equippedP1Accessories: string[];
  equippedP2Accessories: string[];
  settings: GameSettings;
  stats: PlayerStats;
  missions: MissionState;
}

export type RemoteInputFlags = Record<ControlAction, boolean>;

export interface RemoteInputPacket {
  seq: number;
  actions: RemoteInputFlags;
  doubleTapDashDir?: -1 | 0 | 1;
}

export type NetCombatEvent =
  | { seq: number; kind: 'hit'; x: number; y: number; color: string; isCrit: boolean }
  | { seq: number; kind: 'explosion'; x: number; y: number; radius: number; color: string }
  | { seq: number; kind: 'slash'; x: number; y: number; angle: number; size: number; color: string }
  | {
      seq: number;
      kind: 'burst';
      x: number;
      y: number;
      count: number;
      color: string;
      speedMin: number;
      speedMax: number;
      sizeMin: number;
      sizeMax: number;
      life: number;
      shape: 'circle' | 'spark' | 'ring' | 'shard' | 'smoke' | 'slash';
      gravity: number;
    }
  | { seq: number; kind: 'text'; x: number; y: number; text: string; color: string; isCrit: boolean; scale: number }
  | {
      seq: number;
      kind: 'blood';
      x: number;
      y: number;
      dirX: number;
      intensity: number;
      isFatal: boolean;
      groundY: number;
    }
  | { seq: number; kind: 'sfx'; sound: string }
  | { seq: number; kind: 'flash'; color: string; alpha: number }
  | { seq: number; kind: 'shake'; intensity: number; duration: number };

export interface NetFighterState {
  index: 0 | 1;
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  grounded: boolean;
  hp: number;
  maxHp: number;
  delayedHp: number;
  rage: number;
  isRageActive: boolean;
  rageRemaining: number;
  animState: FighterAnimState;
  animTime: number;
  actionLockTimer: number;
  hitFlashTimer: number;
  squashX: number;
  squashY: number;
  attackStep: 0 | 1 | 2;
  activeHitbox: {
    active: boolean;
    offsetX: number;
    offsetY: number;
    w: number;
    h: number;
    skillId: string;
    isHeavy: boolean;
  };
  skillCooldowns: [number, number, number];
  skillMaxCooldowns: [number, number, number];
  dashCooldown: number;
  comboCount: number;
  comboMultiplier: number;
  isBlocking: boolean;
  invulnTimer: number;
  stunTimer: number;
  rootTimer: number;
  slowTimer: number;
  burnTimer: number;
  freezeTimer: number;
  timeStopTimer: number;
  tankerTimer: number;
  reflectTimer: number;
  parryTimer: number;
  invisTimer: number;
  infinityTimer?: number;
  sukunaCounterTimer?: number;
  sukunaBarrageKind?: string | null;
  megumiShadowTimer?: number;
  attachedVineId?: string | null;
  vineAngle?: number;
  lmsTimer: number;
  chiliTimer: number;
  rollingTimer: number;
  milkCharge: number;
  activeBeam: {
    timer: number;
    maxTimer: number;
    dir: 1 | -1;
    length: number;
    thickness: number;
    color: string;
  } | null;
  copiedSkillName: string | null;
  copyReadySkills: string[];
  copyLockedThisRound: boolean;
  adaptedSkillNames: string[];
  roundsWon: number;
  damageDealt: number;
  maxCombo: number;
  critsLanded: number;
  kills: number;
  skillsUsed: number;
  buffs: BuffInstance[];
}

export interface NetProjectileState {
  id: string;
  ownerIndex: 0 | 1;
  kind: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  angle: number;
}

export interface NetZoneState {
  id: string;
  ownerIndex: 0 | 1;
  kind: string;
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface RageCutinState {
  charId: string;
  charName: string;
  rageName: string;
  primaryColor: string;
  accentColor: string;
  timer: number;
  duration: number;
}

export interface NetMinionState {
  id: string;
  ownerIndex: 0 | 1;
  kind: 'shadow_clone' | 'brown_minion';
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  facing: 1 | -1;
  color: string;
  stunTimer?: number;
  rootTimer?: number;
  burnTimer?: number;
  freezeTimer?: number;
  timeStopTimer?: number;
  hitFlashTimer?: number;
  squashX?: number;
  squashY?: number;
}

export interface NetBattleSnapshot {
  tick: number;
  globalTime: number;
  roundIntroTimer: number;
  roundEndTimer: number;
  currentRound: number;
  totalRounds: number;
  timeRemaining: number;
  weather: WeatherType;
  isMatchOver: boolean;
  rageCutin?: RageCutinState | null;
  fighters: [NetFighterState, NetFighterState];
  projectiles: NetProjectileState[];
  zones: NetZoneState[];
  minions: NetMinionState[];
  kothZone: {
    x: number;
    y: number;
    radius: number;
    owner: -1 | 0 | 1;
    contested: boolean;
    progress: [number, number];
  } | null;
  chaosModifierName: string | null;
  brokenPlatforms?: number[];
  vineAngles?: number[];
  events: NetCombatEvent[];
}

export type RoomVisibility = 'public' | 'private';
export type OnlineRole = 'host' | 'guest' | 'spectator';

export interface OnlineRoomPlayer {
  id: string;
  role: OnlineRole;
  name: string;
  characterId: string;
  accessories: string[];
  accessoryLevels: Record<string, number>;
  ready: boolean;
  connected: boolean;
  wins: number;
}

export interface OnlineRoomRules {
  variant: 'standard' | 'koth' | 'random_chaos' | 'sudden_death';
  mapId: string;
  roundTime: number;
  totalRounds: number;
  weather: WeatherType | 'random';
  dynamicWeather: boolean;
  rageEnabled: boolean;
  weatherEffectsEnabled: boolean;
}

export interface OnlineRoomState {
  code: string;
  roomName: string;
  visibility: RoomVisibility;
  maxPlayers: number;
  status: 'waiting' | 'countdown' | 'playing' | 'ended';
  countdownSeconds: number;
  host: OnlineRoomPlayer;
  guest: OnlineRoomPlayer | null;
  members: OnlineRoomPlayer[];
  activeChallengerId: string | null;
  autoRotateWinner: boolean;
  rules: OnlineRoomRules;
  expiresAt: number;
}

export interface PublicRoomSummary {
  code: string;
  roomName: string;
  hostName: string;
  memberCount: number;
  maxPlayers: number;
  status: 'waiting' | 'countdown' | 'playing' | 'ended';
  variant: OnlineRoomRules['variant'];
  mapId: string;
}

export interface OnlineChatMessage {
  id: string;
  senderName: string;
  senderRole: OnlineRole;
  text: string;
  timestamp: number;
}
