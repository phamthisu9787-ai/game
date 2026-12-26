export type GameMode =
  | 'vs_bot'
  | 'boss'
  | 'local_1v1'
  | 'practice'
  | 'online_host'
  | 'online_guest'
  | 'online_spectator'
  | 'online_server';
export type BotDifficulty = 'easy' | 'normal' | 'hard' | 'expert';
export type GraphicsQuality = 'potato' | 'low' | 'medium' | 'high';
export type OnlineTeamSize = 1 | 2 | 3 | 4;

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
  | 'water'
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
  | 'rage'
  | 'burst';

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
  | 'rage'
  | 'burst';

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
  showFps?: boolean;
  /** Kiểu HUD trong trận: 'compact' = thanh ngang gọn + nút ra góc, 'classic' = bảng lớn ở giữa. */
  hudStyle?: 'compact' | 'classic';
  /** Hiện biểu tượng thời tiết trên HUD (mặc định bật). */
  showWeatherChip?: boolean;
  /** HUD giữa tự mờ khi nhân vật đi vào vùng bị che (mặc định bật). */
  hudAutoFade?: boolean;
  /** Hiệu ứng nhấn & sóng sáng khi bấm nút (mặc định bật). */
  buttonClickFx?: boolean;
  touchControls: TouchControlsSettings;
}

export interface AccessoryDef {
  id: string;
  name: string;
  category: 'weapon' | 'boots' | 'armor' | 'ring' | 'charm' | 'relic';
  price: number;
  description: string;
  /** Mặt mạnh của phụ kiện (cân bằng rõ ràng) */
  strength?: string;
  /** Mặt yếu / đánh đổi của phụ kiện (cân bằng rõ ràng) */
  weakness?: string;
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
    lifestealPct?: number;
    jumpPct?: number;
    dashCdrPct?: number;
    thornReflectPct?: number;
    critDamagePct?: number;
    hpRegenPerSec?: number;
    antiHealPct?: number;
    armorPiercePct?: number;
    executeDmgPct?: number;
    skillDmgPct?: number;
    startingRage?: number;
    reviveChargesPerRound?: number;
    reviveHpRatio?: number;
    burstCostReductionPct?: number;
    synergyBoost?: number;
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
  isHoldable?: boolean; // e.g., Bò Chiến Binh hold X for 3s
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
  category: 'starter' | 'shop' | 'boss';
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
  kind?: 'normal' | 'bounce' | 'moving' | 'conveyor';
  bounceForce?: number;
  moveRangeX?: number;
  moveSpeed?: number;
  movePhase?: number;
  conveyorSpeed?: number;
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
  theme:
    | 'city'
    | 'colosseum'
    | 'forest'
    | 'factory'
    | 'space'
    | 'volcano'
    | 'snowpeak'
    | 'training'
    | 'sky_temple'
    | 'cyber_rail'
    | 'void_forge';
}

export interface TeamFighterConfig {
  memberId?: string;
  userId?: string;
  name: string;
  team: 0 | 1;
  characterId: string;
  characterLevel?: number;
  skinId?: string | null;
  modelSwapId?: string | null;
  victoryEffectId?: string | null;
  accessories: string[];
  accessoryLevels?: Record<string, number>;
  damageBoostActive?: boolean;
  regenBoostActive?: boolean;
}

export interface MatchConfig {
  mode: GameMode;
  botDifficulty: BotDifficulty;
  mapId: string;
  p1CharacterId: string;
  p2CharacterId: string;
  p1CharacterLevel?: number;
  p2CharacterLevel?: number;
  p1SkinId?: string | null;
  p2SkinId?: string | null;
  p1ModelSwap?: string | null;
  p2ModelSwap?: string | null;
  p1VictoryEffect?: string | null;
  p2VictoryEffect?: string | null;
  p1Accessories: string[];
  p2Accessories: string[];
  accessoryLevels?: Record<string, number>;
  characterLevels?: Record<string, number>;
  roundTime: number; // 60, 90, 120, 180, or 0 for Unlimited
  totalRounds: number; // 1..15 (customizable)
  weather: WeatherType | 'random';
  dynamicWeather: boolean;
  rageEnabled: boolean;
  weatherEffectsEnabled: boolean;
  onlineVariant?: 'standard' | 'raid_boss' | 'tower';
  onlineQueueMode?: OnlineQueueMode;
  onlineTeamSize?: OnlineTeamSize;
  teamFighters?: TeamFighterConfig[];
  localPlayerIndex?: number;
  matchToken?: string;
  /** Co-op Raid Boss: number of friends in the party (+10% all 7 stats per friend) */
  raidFriendCount?: number;
  /** Bot Anti-Farm Rage event active on match 21 */
  botRageActive?: boolean;
  /** Tower Mode: floor index (1..10) */
  towerFloor?: number;
  /** Tower Mode: player-chosen difficulty */
  towerDifficulty?: BotDifficulty;
  /** Tower Mode: carry-over HP ratio for team 0 (0.05..1) */
  startHpRatio?: number;
  /** Tower Mode: carry-over Rage (0..100) for player 1 / team 0 */
  startRage?: number;
  /** Tower Mode Online: carry-over Rage (0..100) per team 0 fighter index */
  startRageByTeamIndex?: number[];
  /** Tower Mode: Floors 5 & 10 spawn Raid Boss in Easy mode */
  isTowerEasyBoss?: boolean;
  /** Interactive 5-lesson tutorial running inside Practice Mode with Doraemon */
  isTutorial?: boolean;
  /** Weekly Challenge fixed rules identifier (e.g. "2026-W52") */
  weeklyChallengeKey?: string;
  weeklyChallengeId?: string;
  /** Weekly Challenge fairness: force Lv.1 base stats and disable accessories */
  weeklyChallengeFairRules?: boolean;
}

export type OnlineQueueMode = 'unranked' | 'ranked';

export type TrainingDummyBehavior =
  | 'idle'
  | 'stand_block'
  | 'auto_jump'
  | 'strafe'
  | 'attack_spam'
  | 'ai_normal'
  | 'ai_expert';

export interface TrainingOptions {
  showHitboxes: boolean;
  showFrameData: boolean;
  dummyBehavior: TrainingDummyBehavior;
  autoRegenHp: boolean;
  infiniteRage: boolean;
  noCooldowns: boolean;
}

export interface TrainingFrameDataSnapshot {
  lastMoveName: string;
  lastMoveDamage: number;
  startupFrames: number;
  activeFrames: number;
  recoveryFrames: number;
  hitstunFrames: number;
  blockstunFrames: number;
  frameAdvantage: number;
  distancePx: number;
  p1State: string;
  p2State: string;
  activeHitboxCount: number;
}

export interface NetcodeStats {
  rttMs: number;
  jitterMs: number;
  packetLossPct: number;
  interpDelayMs: number;
  badNetwork: boolean;
  rollbacks: number;
  actionRollbacks: number;
  maxRollbackFrames: number;
  predictedFrames: number;
  pendingInputs: number;
  correctionPx: number;
}

export interface SeasonRewardTier {
  rankId: 'dong' | 'bac' | 'vang' | 'bach_kim' | 'kim_cuong' | 'huyen_thoai';
  label: string;
  minPoints: number;
  coins: number;
  skinTickets: number;
}

export interface SeasonPodiumReward {
  coins: number;
  skinTickets: number;
}

export interface SeasonConfig {
  enabled: boolean;
  seasonNumber: number;
  name: string;
  startedAt: number;
  endsAt: number;
  durationDays: number;
  /** Phần trăm RP giữ lại khi reset mùa (0..1, ví dụ 0.5 = giữ 50% RP + điểm nền) */
  softResetRatio: number;
  /** Điểm nền cộng sau soft-reset */
  baseResetPoints: number;
  autoReset: boolean;
  rewards: SeasonRewardTier[];
  /** Thưởng đặc biệt cộng thêm cho Top 1, Top 2, Top 3 mùa giải */
  podiumRewards?: [SeasonPodiumReward, SeasonPodiumReward, SeasonPodiumReward];
}

export interface SeasonHistoryEntry {
  seasonNumber: number;
  name: string;
  endedAt: number;
  topPlayers: {
    userId: string;
    username: string;
    rankPoints: number;
    coinsAwarded: number;
    ticketsAwarded: number;
  }[];
  totalPlayersRewarded: number;
}

export interface SeasonPublicState {
  enabled: boolean;
  seasonNumber: number;
  name: string;
  startedAt: number;
  endsAt: number;
  durationDays: number;
  softResetRatio: number;
  baseResetPoints: number;
  autoReset: boolean;
  rewards: SeasonRewardTier[];
  /** Thưởng đặc biệt cộng thêm cho Top 1, Top 2, Top 3 mùa giải */
  podiumRewards?: [SeasonPodiumReward, SeasonPodiumReward, SeasonPodiumReward];
  history: SeasonHistoryEntry[];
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
  milkCharge: number; // 0..2 for Bò Chiến Binh
  copiedSkillName: string | null; // for Mahoraga
  copyReadySkills?: string[]; // for Mahoraga (skills hit 5+ times)
  copyLockedThisRound?: boolean; // for Mahoraga (1 copied skill per round, locked for rest of round after use)
  skillsLocked?: [boolean, boolean, boolean]; // e.g. Gojo/Bò Chiến Binh skill lock
  adaptedSkillNames: string[]; // for Mahoraga
  isInvisible: boolean;
  infinityTimer?: number;
  binhAnalyzeHits?: number;
  binhAnalyzeReady?: boolean;
  binhReflectedSkillName?: string | null;
  ryuHeat?: number;
  ryuOverheated?: boolean;
  ryuCombTimer?: number;
  ryuNicePoseTimer?: number;
  roundsWon: number;
  team?: 0 | 1;
  fighterIndex?: number;
  playerName?: string;
  counterStatus?: 'advantage' | 'disadvantage' | 'neutral';
  counterReason?: string;
  burstUsedThisRound?: boolean;
  burstActive?: boolean;
  isBlocking?: boolean;
  x?: number;
  y?: number;
  juggleHitsTaken?: number;
  canBurst?: boolean;
}

export interface RaidTelegraphHud {
  id: string;
  label: string;
  color: string;
  remaining: number;
  duration: number;
}

export interface RaidPillarHud {
  id: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
}

export interface RaidHudState {
  isRaidOrBoss: boolean;
  isCoopRaid: boolean;
  phase: 1 | 2 | 3 | 4;
  phaseName: string;
  phaseColor: string;
  enrageRemaining: number;
  isEnraged: boolean;
  aggroTargetIndex: number;
  aggroTargetName: string;
  activeTelegraph: RaidTelegraphHud | null;
  pillarsRemaining: number;
  pillarCountdown: number;
  markedTargetIndex: number;
  markedTargetName: string | null;
  markedCountdown: number;
  downedCount: number;
  revivesRemaining: number;
  teamDeaths: number;
  coopPlayerCount?: number;
  coopDifficultyMult?: number;
}

export interface HudSnapshot {
  p1: FighterHudSnapshot;
  p2: FighterHudSnapshot;
  teamRed?: FighterHudSnapshot[];
  teamBlue?: FighterHudSnapshot[];
  localFighterIndex?: number;
  mode?: GameMode;
  onlineVariant?: 'standard' | 'raid_boss' | 'tower';
  onlineQueueMode?: OnlineQueueMode;
  towerFloor?: number;
  towerWave?: number;
  towerTotalWaves?: number;
  towerMonstersLeft?: number;
  towerSpawnedCount?: number;
  towerTotalMonsters?: number;
  towerDefeatedCount?: number;
  towerAliveCount?: number;
  raidState?: RaidHudState | null;
  currentRound: number;
  totalRounds: number;
  timeRemaining: number; // -1 if unlimited
  weather: WeatherType;
  weatherTransition: number;
  roundBanner: string | null;
  isMatchOver: boolean;
  frameData?: TrainingFrameDataSnapshot | null;
  netcodeStats?: NetcodeStats | null;
  isWeeklyChallenge?: boolean;
  matchElapsed?: number;
}

export interface MatchResult {
  winner: 'p1' | 'p2' | 'draw';
  p1CharId: string;
  p2CharId: string;
  p1Rounds: number;
  p2Rounds: number;
  mode: GameMode;
  onlineVariant?: 'standard' | 'raid_boss' | 'tower';
  onlineQueueMode?: OnlineQueueMode;
  rankDelta?: number;
  botDifficulty: BotDifficulty;
  /** Tổng số hiệp của trận (1 = Bo1, 3 = Bo3, 5 = Bo5...) — dùng để tính RP khi đấu Bot */
  totalRounds?: number;
  durationSeconds: number;
  p1Stats: {
    damageDealt: number;
    maxCombo: number;
    critsLanded: number;
    kills: number;
    skillsUsed: number;
    rageUsed?: number;
    blocksLanded?: number;
    damageBlocked?: number;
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
  ticketsEarned?: number;
  coinBreakdown: { label: string; amount: number }[];
  unlockedAchievements: string[];
  p1MinHpPct?: number;
  p1WasHit?: boolean;
  roundPerfectExpert?: boolean;
  roundWonAtLowHp3?: boolean;
  bossNoHpLost?: boolean;
  raidNoDeaths?: boolean;
  raidClearTimeMs?: number;
  /** Tower Mode: ending Rage (0..100) of P1 to carry over to the next floor */
  towerEndRage?: number;
  /** Tower Mode Online: ending Rage (0..100) per team 0 fighter index */
  towerEndRageByTeamIndex?: number[];
  raidContributions?: RaidContributionEntry[];
  hadAccessories?: boolean;
  mapId?: string;
  weather?: WeatherType;
  flawlessWin?: boolean;
  winnerTeam?: 0 | 1 | 'draw';
  teamRedNames?: string[];
  teamBlueNames?: string[];
  highlights?: ComboHighlightClip[];
  koHighlight?: ComboHighlightClip;
  matchToken?: string;
  matchId?: string;
  botRageActive?: boolean;
  /** Number of unlocked characters at the end of match (optional helper) */
  damageBlocked?: number;
  weeklyChallengeKey?: string;
  weeklyChallengeClearMs?: number;
}

export interface WeeklyChallengeEntry {
  userId: string;
  username: string;
  clearTimeMs: number;
  achievedAt: number;
  rankPoints: number;
  equippedProfileFrame?: string | null;
  equippedNameplate?: string | null;
  equippedTitle?: string;
}

export interface WeeklyChallengePublicState {
  weekKey: string;
  entries: WeeklyChallengeEntry[];
  myBestMs: number | null;
  myRank: number | null;
  rewardClaimed: boolean;
}

export interface ReplayFrame {
  t: number;
  globalTime: number;
  weather: WeatherType;
  roundIntroTimer: number;
  roundEndTimer: number;
  currentRound: number;
  totalRounds: number;
  timeRemaining: number;
  rageCutin: RageCutinState | null;
  fighters: NetFighterState[];
  projectiles: NetProjectileState[];
  zones: NetZoneState[];
  minions: NetMinionState[];
  brokenPlatforms: number[];
  vineAngles: number[];
  events: NetCombatEvent[];
}

export interface ComboHighlightClip {
  id: string;
  title: string;
  attackerIndex: number;
  attackerCharId: string;
  attackerName: string;
  victimName: string;
  team: 0 | 1;
  peakHits: number;
  totalDamage: number;
  koScored: boolean;
  hadRage: boolean;
  score: number;
  mapId: string;
  duration: number;
  peakRelativeTime: number;
  frames: ReplayFrame[];
  clipKind?: 'best_combo' | 'near_ko';
}

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  reward: number;
  /** Vé Gacha Skin thưởng thêm khi mở khóa thành tích */
  ticketReward?: number;
  category?: 'general' | 'expert_perfect' | 'expert_lowhp' | 'collection' | 'online';
  titleRewardId?: string;
  cosmeticRewardId?: string;
  exclusiveReward?: boolean;
}

export type SkinRarity = 'common' | 'rare' | 'epic' | 'legendary' | 'mythical';
export type SkinBuffStat =
  | 'hp'
  | 'damage'
  | 'defense'
  | 'speed'
  | 'critRate'
  | 'cdr'
  | 'hpRegen'
  | 'lifesteal'
  | 'jump';

export interface SkinBuffEntry {
  stat: SkinBuffStat;
  value: number; // clamped 0.01..0.05 (max 5% spread between skins)
}

export interface CharacterSkinDef {
  id: string;
  charId: string;
  name: string;
  rarity: SkinRarity;
  buffStat: SkinBuffStat;
  buffValue: number; // primary buff clamped 0.01..0.07
  buffs: SkinBuffEntry[]; // per-stat buff by rarity (1% / 2% / 3% / 5% / 7%)
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  auraColor: string;
  useDefaultModel?: boolean;
}

export interface RaidContributionEntry {
  fighterIndex: number;
  playerName: string;
  userId?: string;
  damageDealt: number;
  mechanicScore: number;
  supportScore: number;
  survived: boolean;
  shareRatio: number;
  coinsAwarded: number;
  ticketsAwarded?: number;
}

export interface CharacterMatchSummary {
  matches: number;
  wins: number;
}

export interface RecentMatchSummary {
  id: string;
  mode: GameMode | string;
  charId: string;
  oppCharId: string;
  won: boolean;
  durationSec: number;
  maxCombo: number;
  timestamp: number;
  isRaid?: boolean;
  hasBestCombo?: boolean;
  bestComboHits?: number;
  bestComboDamage?: number;
}

export type LeaderboardCategory = 'rank' | 'wins' | 'raid_speed' | 'combo' | 'achievements';
export type LeaderboardPeriod = 'week' | 'season' | 'all';

export type ProfileVisibility = 'public' | 'friends' | 'private';

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  username: string;
  rankPoints: number;
  equippedTitle: string;
  equippedNameplate?: string | null;
  score: number;
  scoreLabel: string;
  wins: number;
  matchesPlayed: number;
  favoriteCharId?: string;
  profileHidden?: boolean;
  profileVisibility?: ProfileVisibility;
}

export interface PublicPlayerProfile {
  userId: string;
  username: string;
  profileHidden: boolean;
  profileVisibility?: ProfileVisibility;
  friendsOnlyBlocked?: boolean;
  rankPoints: number;
  equippedTitle: string;
  wins: number;
  losses: number;
  winrate: number;
  highestCombo: number;
  fastestRaidMs: number | null;
  favoriteChar: {
    charId: string;
    matches: number;
    wins: number;
    winrate: number;
  } | null;
  unlockedAchievements: string[];
  unlockedTitles: string[];
  showcaseSkins?: string[];
  equippedProfileFrame?: string | null;
  equippedNameplate?: string | null;
  equippedVictoryEffect?: string | null;
  recentMatches: RecentMatchSummary[];
}

export interface ServerAlertPayload {
  id: string;
  message: string;
  senderName: string;
  durationMs: number;
  timestamp: number;
}

export interface WhatsNewSectionPayload {
  badge: string;
  badgeColor: 'amber' | 'sky' | 'emerald' | 'rose';
  title: string;
  items: string[];
}

export interface WhatsNewGiftCodeEntry {
  code: string;
  reward: string;
}

export interface WhatsNewPayload {
  version: string;
  subtitle: string;
  updatedAt: number;
  sections: WhatsNewSectionPayload[];
  giftTitle?: string;
  giftSubtitle?: string;
  giftCodes?: WhatsNewGiftCodeEntry[];
  customEnabled?: boolean;
}

export interface CharacterUpgradeProgress {
  winsNormalPlus: number;
  winsHardPlus: number;
  winsExpert: number;
  kills: number;
  damageDealt: number;
  skillsUsed: number;
  rageUsed: number;
  bestCombo: number;
  critsLanded: number;
  blocksLanded: number;
  flawlessHardPlus: number;
  bossWins: number;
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
  expertWinsByChar?: Record<string, number>;
  expertWins?: number;
  bossExpertWins?: number;
  onlineMatchesPlayed?: number;
  onlineWins?: number;
  onlineWinStreak?: number;
  onlineBestWinStreak?: number;
  totalPlaytimeSeconds?: number;
  characterUpgradeProgress?: Record<string, CharacterUpgradeProgress>;
}

export type MissionFrequency = 'daily' | 'weekly';

export type MissionMetric = string;

export interface MissionDef {
  id: string;
  frequency: MissionFrequency;
  title: string;
  description: string;
  metric: MissionMetric;
  target: number;
  reward: number;
  ticketReward?: number;
}

export interface MissionState {
  dailyPeriodKey: string;
  weeklyPeriodKey: string;
  dailyProgress: Record<string, number>;
  dailyClaimed: string[];
  weeklyProgress: Record<string, number>;
  weeklyClaimed: string[];
}

export interface DailyWheelHistoryEntry {
  date: string;
  rewardId: string;
  label: string;
}

export interface DailyWheelState {
  lastSpinDate: string;
  totalSpins: number;
  history: DailyWheelHistoryEntry[];
}

export interface BossDailyState {
  date: string; // YYYY-MM-DD (giờ máy người chơi)
  count: number; // số lượt đánh Boss đã dùng trong ngày (thắng/thua đều tính)
}

export interface TowerDailyState {
  date: string; // YYYY-MM-DD (giờ máy người chơi)
  count: number; // số lượt Leo Tháp đã dùng trong ngày (tối đa 2/ngày)
}

export interface SaveData {
  coins: number;
  unlockedCharacters: string[];
  characterLevels: Record<string, number>;
  unlockedAccessories: string[];
  accessoryLevels: Record<string, number>;
  accessorySlots?: number; // default 2, max 4 (upgrade 1: 1000, upgrade 2: 2000)
  equippedP1Accessories: string[];
  equippedP2Accessories: string[];
  ownedCosmetics?: string[];
  equippedProfileFrame?: string | null;
  equippedNameplate?: string | null;
  equippedVictoryEffect?: string | null;
  equippedModelSwap?: string | null;
  ownedSkins: string[];
  equippedSkins: Record<string, string>; // strictly max 1 skin per characterId
  skinTickets: number;
  skinGachaPity: number;
  skinGachaLegendaryPity: number;
  skinGachaMythicalPity?: number;
  unlockedTitles: string[];
  equippedTitle: string;
  profileHidden: boolean;
  profileVisibility?: ProfileVisibility;
  rankPoints: number;
  fastestRaidMs: number | null;
  charMatchStats: Record<string, CharacterMatchSummary>;
  recentMatches: RecentMatchSummary[];
  settings: GameSettings;
  stats: PlayerStats;
  missions: MissionState;
  redeemedCodes?: string[];
  dailyWheel?: DailyWheelState;
  bossDaily?: BossDailyState;
  tutorialCompleted?: boolean;
  towerDaily?: TowerDailyState;
  favoriteCharacters?: string[];
  showcaseSkins?: string[];
  activeBoosts?: ActiveBoostsState;
  botAntiFarm?: BotAntiFarmState;
}

export interface ActiveBoostsState {
  luckUntil: number;
  coinUntil: number;
  damageUntil?: number;
  regenUntil?: number;
}

export interface BotAntiFarmState {
  charId: string;
  streak: number;
  bannedUntilByChar: Record<string, number>;
}

export type DailyShopItemId =
  | 'boost_luck_10m'
  | 'boost_coin_10m'
  | 'boost_damage_3m'
  | 'boost_regen_3m';

export interface DailyShopItemState {
  id: DailyShopItemId;
  name: string;
  description: string;
  price: number;
  stock: number;
  initialStock: number;
  durationMs: number;
  bonusPct: number;
}

export interface DailyShopState {
  date: string;
  items: DailyShopItemState[];
}

export interface GachaBragPayload {
  id: string;
  fromUserId: string;
  fromUsername: string;
  skinId: string;
  skinName: string;
  charId: string;
  rarity: 'legendary' | 'mythical';
  timestamp: number;
}

export type RemoteInputFlags = Record<ControlAction, boolean>;

export interface RemoteInputPacket {
  seq: number;
  actions: RemoteInputFlags;
  doubleTapDashDir?: -1 | 0 | 1;
  fighterIndex?: number;
  clientTick?: number;
  isHeartbeat?: boolean;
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
  | { seq: number; kind: 'shake'; intensity: number; duration: number }
  | {
      seq: number;
      kind: 'finisher';
      finisherKind: string;
      x: number;
      y: number;
      victimIndex: number;
      primary: string;
      secondary: string;
    };

export interface NetFighterState {
  index: number;
  team: 0 | 1;
  playerName?: string;
  id: string;
  skinId?: string | null;
  isDowned?: boolean;
  downedTimer?: number;
  reviveProgress?: number;
  bossPhase?: 1 | 2 | 3 | 4;
  isEnraged?: boolean;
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
  activeHitbox?: {
    active: boolean;
    offsetX: number;
    offsetY: number;
    w: number;
    h: number;
    skillId: string;
    isHeavy: boolean;
  };
  skillCooldowns: [number, number, number];
  skillMaxCooldowns?: [number, number, number];
  dashCooldown: number;
  comboCount: number;
  comboMultiplier: number;
  isBlocking?: boolean;
  invulnTimer?: number;
  stunTimer?: number;
  rootTimer?: number;
  slowTimer?: number;
  burnTimer?: number;
  poisonTimer?: number;
  sleepTimer?: number;
  sleepNoHeal?: boolean;
  freezeTimer?: number;
  timeStopTimer?: number;
  tankerTimer?: number;
  reflectTimer?: number;
  parryTimer?: number;
  invisTimer?: number;
  infinityTimer?: number;
  sukunaCounterTimer?: number;
  sukunaBarrageKind?: string | null;
  megumiShadowTimer?: number;
  attachedVineId?: string | null;
  vineAngle?: number;
  wallClingSide?: -1 | 0 | 1;
  wallStamina?: number;
  lmsTimer?: number;
  chiliTimer?: number;
  rollingTimer?: number;
  milkCharge?: number;
  antiHealTimer?: number;
  antiHealFactor?: number;
  bossWeakenTimer?: number;
  bossSlayerTimer?: number;
  bananaBodyMissing?: boolean;
  bananaBowTimer?: number;
  bananaBallTimer?: number;
  greenBananaTimer?: number;
  bananaBunchActive?: boolean;
  bananaBunchDepleted?: boolean;
  bananaPeelArmorTimer?: number;
  binhAnalyzeHits?: number;
  binhReflectedSkillName?: string | null;
  modelSwapId?: string | null;
  ryuHeat?: number;
  ryuOverheated?: boolean;
  ryuCombTimer?: number;
  ryuNicePoseTimer?: number;
  ryuGraniteChargeTimer?: number;
  ryuUnsatisfiedTimer?: number;
  ryuRageBeamTimer?: number;
  hakariShutterTimer?: number;
  hakariClampTimer?: number;
  hakariClampBehindDir?: 1 | -1 | 0;
  hakariPunchFxTimer?: number;
  hakariKickTimer?: number;
  hakariJackpotTimer?: number;
  luffyGear4Timer?: number;
  luffyStretchTimer?: number;
  luffyStretchTargetX?: number;
  luffyStretchTargetY?: number;
  luffyGatlingTimer?: number;
  luffyBoltCatchTimer?: number;
  luffyGiantPunchTimer?: number;
  luffyWallSlamTimer?: number;
  aceEnteiTimer?: number;
  aceComboTimer?: number;
  aceBreathTimer?: number;
  burstUsedThisRound?: boolean;
  burstFxTimer?: number;
  jbSlashTimer?: number;
  jbSlamTimer?: number;
  jbVineTimer?: number;
  jbVineTargetX?: number;
  jbVineTargetY?: number;
  jbTreeTimer?: number;
  jbCounterTimer?: number;
  spiderWebTrapTimer?: number;
  spiderWallPinTimer?: number;
  spiderSwingTimer?: number;
  spiderSwingAnchorX?: number;
  spiderSwingAnchorY?: number;
  spiderBarrageTimer?: number;
  spiderBuffTimer?: number;
  spiderMaxTimer?: number;
  strangeIllusion?: {
    timer: number;
    centerX: number;
    centerY: number;
    teleportStep: number;
  } | null;
  flyTimer?: number;
  hanaHealAuraTimer?: number;
  kashimoOrbTimer?: number;
  kashimoOrbTargetX?: number;
  kashimoOrbTargetY?: number;
  kashimoStormTimer?: number;
  activeBeam?: {
    timer: number;
    maxTimer: number;
    dir: 1 | -1;
    length: number;
    thickness: number;
    color: string;
    skillId?: string;
    mode?: 'single' | 'both' | 'aimed';
    aimAngle?: number;
  } | null;
  copiedSkillName?: string | null;
  copyReadySkills?: string[];
  copyLockedThisRound?: boolean;
  adaptedSkillNames?: string[];
  roundsWon?: number;
  damageDealt?: number;
  maxCombo?: number;
  critsLanded?: number;
  kills?: number;
  skillsUsed?: number;
  buffs?: BuffInstance[];
  // Lightweight physics sync fields for deterministic prediction/reconciliation
  juggleHitsTaken?: number;
  jumpsUsed?: number;
  dashTimer?: number;
  dropThroughTimer?: number;
  vineAngularVel?: number;
  wallCooldown?: number;
}

export interface NetFighterMeta {
  index: number;
  playerName?: string;
  skinId?: string | null;
  modelSwapId?: string | null;
  skillMaxCooldowns?: [number, number, number];
  copyReadySkills?: string[];
  adaptedSkillNames?: string[];
  buffs?: BuffInstance[];
  roundsWon: number;
  damageDealt: number;
  maxCombo: number;
  critsLanded: number;
  kills: number;
  skillsUsed: number;
}

export interface NetBattleMetaPacket {
  tick: number;
  fighters: NetFighterMeta[];
}

export interface NetProjectileState {
  id: string;
  ownerIndex: number;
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
  ownerIndex: number;
  kind: string;
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
  color: string;
  isUltimate?: boolean;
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
  ownerIndex: number;
  kind: 'shadow_clone' | 'soldier';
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

export interface NetRaidTelegraph {
  id: string;
  kind: 'cone' | 'ring' | 'line' | 'meteor' | 'collapse' | 'mark' | 'pillars';
  x: number;
  y: number;
  w: number;
  h: number;
  radius: number;
  remaining: number;
  duration: number;
  color: string;
  label: string;
  targetIndex?: number;
  safeX?: number;
  safeRadius?: number;
}

export interface NetRaidPillar {
  id: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
}

export type PublicRecentMatch = RecentMatchSummary;

export interface RaidTelegraphWarning extends NetRaidTelegraph {
  damage: number;
  knockbackX: number;
  knockbackY: number;
  stunDuration: number;
  burnDuration?: number;
  slowDuration?: number;
  antiHealDuration?: number;
  antiHealFactor?: number;
  bossWeakenDuration?: number;
}

export interface RaidPillarEntity extends NetRaidPillar {
  hitFlashTimer: number;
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
  fighters: NetFighterState[];
  projectiles: NetProjectileState[];
  zones: NetZoneState[];
  minions: NetMinionState[];
  brokenPlatforms?: number[];
  vineAngles?: number[];
  raidTelegraphs?: NetRaidTelegraph[];
  raidPillars?: NetRaidPillar[];
  raidState?: RaidHudState | null;
  towerFloor?: number;
  towerSpawnedCount?: number;
  towerTotalMonsters?: number;
  towerDefeatedCount?: number;
  ackSeqs?: number[];
  events: NetCombatEvent[];
}

export type RoomVisibility = 'public' | 'private';
export type OnlineRole = 'host' | 'guest' | 'spectator';

export type OnlineTeamSlot = 0 | 1 | 'spectator';

export interface OnlineRoomPlayer {
  id: string;
  userId?: string;
  role: OnlineRole;
  team: OnlineTeamSlot;
  name: string;
  characterId: string;
  characterLevel: number;
  skinId?: string | null;
  modelSwapId?: string | null;
  victoryEffectId?: string | null;
  accessories: string[];
  accessoryLevels: Record<string, number>;
  ready: boolean;
  connected: boolean;
  wins: number;
  pingMs?: number | null;
  jitterMs?: number | null;
}

export interface OnlineRoomRules {
  variant: 'standard' | 'raid_boss' | 'tower';
  queueMode?: OnlineQueueMode;
  teamSize: OnlineTeamSize;
  mapId: string;
  roundTime: number;
  totalRounds: number;
  weather: WeatherType | 'random';
  dynamicWeather: boolean;
  rageEnabled: boolean;
  weatherEffectsEnabled: boolean;
  towerFloor?: number;
  towerDifficulty?: BotDifficulty;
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
  teamRed: OnlineRoomPlayer[];
  teamBlue: OnlineRoomPlayer[];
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
  hostPingMs?: number | null;
  hostJitterMs?: number | null;
  memberCount: number;
  maxPlayers: number;
  teamSize: OnlineTeamSize;
  status: 'waiting' | 'countdown' | 'playing' | 'ended';
  variant: OnlineRoomRules['variant'];
  queueMode?: OnlineQueueMode;
  mapId: string;
}

export interface OnlineChatMessage {
  id: string;
  senderId?: string;
  senderName: string;
  senderRole: OnlineRole;
  senderTeam?: OnlineTeamSlot;
  text: string;
  timestamp: number;
}
