import { BuffInstance, CharacterDef, CharacterSkinDef, ElementType, FighterAnimState } from './types';

export interface ActiveHitbox {
  active: boolean;
  offsetX: number;
  offsetY: number;
  w: number;
  h: number;
  damage: number;
  knockbackX: number;
  knockbackY: number;
  isLauncher: boolean;
  isHeavy: boolean;
  skillId: string;
  element: ElementType;
  hitDelivered: boolean;
  stunDuration?: number;
  guardBreak?: boolean;
  forceCrit?: boolean;
  castId?: number;
  hitMinionIds?: string[];
  hitFighterIndices?: number[];
}

export interface ActiveBeam {
  timer: number;
  maxTimer: number;
  dir: 1 | -1;
  length: number;
  thickness: number;
  damagePerSecond: number;
  tickAccum: number;
  color: string;
  skillId: string;
  castId?: number;
  startedAt?: number;
  clashLocked?: boolean;
  clashResolved?: boolean;
  mode?: 'single' | 'both' | 'aimed';
  aimAngle?: number;
}

export interface FighterSnapshot {
  t: number;
  x: number;
  y: number;
  hp: number;
}

export interface FighterEntity {
  index: number;
  team: 0 | 1;
  playerName?: string;
  userId?: string;
  skinId?: string | null;
  skinDef?: CharacterSkinDef | null;
  def: CharacterDef;
  x: number;
  y: number;
  vx: number;
  vy: number;
  width: number;
  height: number;
  facing: 1 | -1;
  grounded: boolean;
  dropThroughTimer: number;

  // Computed final stats (base + accessories)
  maxHp: number;
  hp: number;
  delayedHp: number;
  baseDamage: number;
  baseDefense: number;
  baseSpeed: number;
  critRate: number;
  jumpForce: number;
  weight: number;
  cdrFactor: number; // e.g., 0.9 = 10% CDR
  dashCdrFactor: number;
  rageGainFactor: number;
  statusResistFactor: number;
  lifestealPct: number;
  thornReflectPct: number;
  critDamageBonus: number;
  hpRegenPerSec: number;
  antiHealPct: number;
  armorPiercePct: number;
  executeDmgPct: number;
  skillDmgPct: number;
  startingRage: number;

  // Rage
  rage: number; // 0..100
  isRageActive: boolean;
  rageRemaining: number;

  // State & Animation
  animState: FighterAnimState;
  animTime: number;
  actionLockTimer: number;
  lastActionType: 'attack' | 'skill';
  canCancelToSkill: boolean;
  squashX: number;
  squashY: number;
  hitFlashTimer: number;

  // Normal Combo Chain
  attackStep: 0 | 1 | 2;
  attackResetTimer: number;
  attackCooldown: number;
  activeHitbox: ActiveHitbox;

  // Cooldowns & Mobility
  skillCooldowns: [number, number, number];
  skillMaxCooldowns: [number, number, number];
  dashCooldown: number;
  dashTimer: number;
  invulnTimer: number;
  isBlocking: boolean;
  jumpsUsed: number;

  // Combo Tracker (hits dealt TO opponent)
  comboCount: number;
  comboTimer: number;
  comboMultiplier: number;
  // Hits taken scaling (prevents infinite stun-lock)
  juggleHitsTaken: number;
  juggleResetTimer: number;

  // Crowd Control & Status Effects
  stunTimer: number;
  rootTimer: number;
  slowTimer: number;
  burnTimer: number;
  burnDps: number;
  poisonTimer: number;
  poisonDps: number;
  sleepTimer: number;
  sleepNoHeal: boolean;
  freezeTimer: number;
  timeStopTimer: number;
  antiHealTimer: number;
  antiHealFactor: number;
  bossWeakenTimer: number;
  bossSlayerTimer: number;

  // Character-Specific Mechanics
  tankerTimer: number; // BảoC V
  reflectTimer: number; // Doraemon V
  parryTimer: number; // Kensei V
  invisTimer: number; // Ninja V / Mít Tơ Bít V
  invisFirstStrikeReady: boolean;
  lmsTimer: number; // Mahoraga V
  chiliTimer: number; // Chef Bún Bò passive
  chiliHits: number;
  rollingTimer: number; // BảoC X
  shadowExecTimer: number; // Ninja V delayed assassination
  shadowExecCastId: number;
  milkCharge: number; // Bò Chiến Binh X hold (0..2)
  boBeamLockTimer: number; // Bò Chiến Binh 5s skill lock after firing Beam Sữa
  activeBeam: ActiveBeam | null;
  copiedSkill: { sourceCharId: string; slot: 0 | 1 | 2; name: string } | null;
  skillHitCounts: Record<string, number>;
  copyableSkills: { sourceCharId: string; slot: 0 | 1 | 2; name: string; skillId: string }[];
  copyUsedThisRound: boolean;
  copyLockedThisRound: boolean;
  adaptationCounts: Record<string, number>;
  adaptedSkills: Set<string>;
  countedCastIds: Set<number>;
  history: FighterSnapshot[];
  lastHitTakenTime: number;
  seraphinaRegenAccum: number;
  infinityTimer: number; // Gojo Limitless 2s shield when HP < 10%
  infinityUsedThisRound: boolean;
  gojoContactCooldown: number;
  gojoDomainUnlockAnnounced: boolean;
  sukunaDashComboTimer: number;
  sukunaCounterTimer: number;
  sukunaBarrageTimer: number;
  sukunaBarrageKind: 'rush' | 'grab_slash' | 'rage_slash' | 'rage_slam_up' | 'rage_slam_down' | null;
  sukunaBarrageTick: number;
  sukunaBarrageCastId: number;
  megumiShadowTimer: number;
  megumiShadowCooldown: number;
  attachedVineId: string | null;
  vineAngle: number;
  vineAngularVel: number;
  vineCooldown: number;
  wallClingSide: -1 | 0 | 1;
  wallStamina: number;
  wallClingDuration: number;
  wallCooldown: number;
  xiBeoFoodTimer: number;
  xiBeoSlamActive: boolean;
  xiBeoSlamHitAny: boolean;
  baocSlamActive: boolean;
  baocSlamCastId: number;
  baocSlamHitAny: boolean;
  xiBeoBlinkTimer: number;
  xiBeoBlinkRemaining: number;
  xiBeoBlinkCastId: number;
  bananaPeelTimer: number;
  bananaBodyMissing: boolean;
  bananaBowTimer: number;
  bananaBallTimer: number;
  bananaBallCastId: number;
  greenBananaTimer: number;
  bananaBunchActive: boolean;
  bananaBunchDepleted: boolean;
  bananaPeelArmorTimer: number;
  strangeIllusionTimer: number;
  strangeIllusionCenterX: number;
  strangeIllusionCenterY: number;
  strangeIllusionStartY: number;
  strangeIllusionTargetIdx: number;
  strangeIllusionTeleportStep: number;
  strangeIllusionTick: number;
  strangeIllusionCastId: number;
  strangeSuspendedTimer: number;
  binhAnalyzeHits: number;
  binhReflectCooldown: number;
  binhReflectedSkillId: string | null;
  binhReflectedSkillName: string | null;
  binhJumpLaserReady: boolean;
  binhAmbushTimer: number;
  binhAmbushCastId: number;
  freezeEndSlowDuration: number;
  flyTimer: number;
  hanaHealAuraTimer: number;
  kashimoOrbTimer: number;
  kashimoOrbTick: number;
  kashimoOrbCastId: number;
  kashimoOrbTargetX: number;
  kashimoOrbTargetY: number;
  kashimoStormTimer: number;
  kashimoStormTick: number;
  kashimoStormCastId: number;
  kashimoBasicHits: number;
  hanaFlyBanTimer: number;
  tanjiroCounterTimer: number;
  tanjiroFlowTimer: number;
  tanjiroFlowTick: number;
  tanjiroFlowStep: number;
  tanjiroFlowCastId: number;
  tanjiroViemVuTimer: number;
  tanjiroViemVuTick: number;
  tanjiroViemVuRemaining: number;
  tanjiroViemVuCastId: number;
  gokuComboTimer: number;
  gokuComboTick: number;
  gokuComboStep: number;
  gokuComboCastId: number;
  gokuSlamKind: 'leap_slam' | 'rush_slam' | null;
  gokuSlamTimer: number;
  gokuSlamTriggered: boolean;
  gokuSlamCastId: number;

  // Pure Cosmetic Model Swap (zero stat impact)
  modelSwapId?: string | null;

  // Ryu (Jujutsu Kaisen) Overheat & Skill State
  ryuHeat: number;
  ryuOverheated: boolean;
  ryuCombTimer: number;
  ryuNicePoseTimer: number;
  ryuGraniteHoldTimer: number;
  ryuGraniteCharging: boolean;
  ryuGraniteHeld: boolean;
  ryuUnsatisfiedTimer: number;
  ryuUnsatisfiedTick: number;
  ryuUnsatisfiedStep: number;
  ryuUnsatisfiedCastId: number;
  ryuAppetizerRemaining: number;
  ryuAppetizerTimer: number;
  ryuAppetizerCastId: number;
  ryuRageBeamTimer: number;
  ryuPendingCombAfterRage: boolean;

  // Match Stats
  roundsWon: number;
  damageDealt: number;
  maxCombo: number;
  critsLanded: number;
  kills: number;
  skillsUsed: number;
  rageUsed: number;
  blocksLanded: number;
  dashesUsed: number;
  platformsBroken: number;
  timesHitTaken: number;
  roundHitsTaken: number;
  minHpPctThisMatch: number;

  // Co-op Raid / Boss State
  isDowned: boolean;
  downedTimer: number;
  reviveProgress: number;
  bossPhase: 1 | 2 | 3 | 4;
  isEnraged: boolean;
  raidMechanicScore: number;
  raidSupportScore: number;
  raidDeaths: number;
  buffs: BuffInstance[];
}
