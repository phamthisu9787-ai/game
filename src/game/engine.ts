import { BotController } from './ai';
import { soundEngine } from './audio';
import { DynamicCamera } from './camera';
import { CHARACTERS, getCharacterById } from './characters';
import { FighterEntity } from './fighterModel';
import { InputManager, PlayerInputState } from './input';
import { getMapById, getPlatformDynamicX } from './maps';
import { getCounterRelation } from './matchups';
import { GroundZone, MinionEntity, ParticlePool, PoolCombatEvent, Projectile } from './particles';
import { GameRenderer } from './renderer';
import { getCosmeticById } from './cosmetics';
import { isFinisherKind, FinisherFxState } from './finisherFx';
import { computeTrainingDummyInput } from './systems/ai';
import { collectDebugHitboxes } from './systems/collision';
import {
  instantiateFinisherFx,
  resolveFinisherFromCosmetic,
  stepFinisherFx,
  toFinisherNetEvent,
} from './systems/effects';
import { extractInputFlags } from './systems/input';
import { RollbackNetcode } from './systems/netcode';
import {
  computeAirWindForceX,
  computeFighterGravity,
  computeFighterMoveSpeed,
  computeSlipFactor,
  SharedPhysicsEnv,
} from './systems/physics';
import { ACHIEVEMENTS, getAccessoryBonusScale, getAccessoryById, getCharacterLevelScale, resolveAccessorySynergy } from './shopData';
import { ComboHighlightRecorder } from './comboHighlight';
import {
  TOWER_ROUND_TIME_SEC,
  TowerBattleResumeSnapshot,
  TowerResumeFighterState,
  getTowerDifficultyPreset,
  getTowerWaveConfig,
  pickRandomTowerMonsterCharId,
} from './tower';
import {
  RAID_BALANCE,
  RAID_BOSS_ID,
  RAID_BOSS_PHASE_SKILLS,
  RAID_TELEGRAPH_SEC,
  computeRaidRewardShares,
  getBossPhaseByHpRatio,
} from './raidBoss';
import { getResolvedSkinBuffs, getSkinById } from './skins';
import { getBossWinRankPoints, RANK_BALANCE } from './ranks';
import {
  RYU_CONSTANTS,
  RyuHeatState,
  addRyuHeat,
  getRyuSkillLocks,
  stepRyuTimers,
  triggerRyuHairComb,
  triggerRyuNicePose,
  triggerRyuRage,
} from './ryuLogic';
import { HAKARI_CONSTANTS, getHakariSkillLocks } from './hakariLogic';
import {
  BotDifficulty,
  CharacterDef,
  CharacterSkinDef,
  ControlAction,
  ElementType,
  GameSettings,
  HudSnapshot,
  MapDef,
  MatchConfig,
  MatchResult,
  NetBattleMetaPacket,
  NetBattleSnapshot,
  NetCombatEvent,
  NetFighterState,
  RageCutinState,
  RaidHudState,
  RaidPillarEntity,
  RaidTelegraphWarning,
  RemoteInputFlags,
  RemoteInputPacket,
  ReplayFrame,
  SaveData,
  TrainingFrameDataSnapshot,
  TrainingOptions,
  WeatherType,
} from './types';
import { getElementWeatherMultiplier, WEATHER_CATALOG } from './weather';

export class GameEngine {
  private canvas: HTMLCanvasElement | null;
  private ctx: CanvasRenderingContext2D | null;
  private config: MatchConfig;
  private settings: GameSettings;
  private saveData: SaveData;

  private map: MapDef;
  private camera = new DynamicCamera();
  private pool = new ParticlePool(320);
  private renderer: GameRenderer | null = null;
  private cameraPoints: { x: number; y: number }[] = [];
  private static readonly EMPTY_INPUT: PlayerInputState = {
    up: false,
    down: false,
    left: false,
    right: false,
    attack: false,
    skill1: false,
    skill2: false,
    skill3: false,
    block: false,
    dash: false,
    rage: false,
    burst: false,
    doubleTapDashDir: 0,
    justPressed: {
      up: false,
      down: false,
      left: false,
      right: false,
      attack: false,
      skill1: false,
      skill2: false,
      skill3: false,
      block: false,
      dash: false,
      rage: false,
      burst: false,
    },
    justReleased: {
      up: false,
      down: false,
      left: false,
      right: false,
      attack: false,
      skill1: false,
      skill2: false,
      skill3: false,
      block: false,
      dash: false,
      rage: false,
      burst: false,
    },
    holdDuration: {
      up: 0,
      down: 0,
      left: 0,
      right: 0,
      attack: 0,
      skill1: 0,
      skill2: 0,
      skill3: 0,
      block: 0,
      dash: 0,
      rage: 0,
      burst: 0,
    },
  };
  private input: InputManager;
  private botAi = new BotController();
  private demoAiP1 = new BotController();
  private isDemo = false;
  private isHeadless = false;
  private isOnlineHost = false;
  private isOnlineGuest = false;
  private serverTickTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingNetEvents: NetCombatEvent[] = [];
  private netEventSeq = 0;
  private netSnapshotTick = 0;
  private lastAppliedSnapshotTick = -1;
  private lastAppliedEventSeq = 0;
  private lastSnapshotHudEmitAt = 0;
  private hostSnapshotAccum = 0;
  private lastGuestReplayPerf = 0;
  private lastSnapshotRecvPerf = 0;
  private snapshotIntervalEma = 1 / 45;
  private onHostSnapshot?: (snap: NetBattleSnapshot) => void;
  private onLocalInputTick?: (
    seq: number,
    actions: RemoteInputFlags,
    doubleTapDashDir: -1 | 0 | 1,
    isHeartbeat: boolean
  ) => void;
  private prevExportedActions: RemoteInputFlags | null = null;
  private lastInputEmitPerf = 0;
  // Snapshot buffer for smooth remote-fighter interpolation (guest side)
  private snapBuf: {
    t: number;
    fs: { x: number; y: number; vx: number; vy: number; grounded: boolean; juggleHitsTaken: number }[];
  }[] = [];
  private clockOff: number | null = null;
  private guestFighterTargets: {
    x: number;
    y: number;
    vx: number;
    vy: number;
    receivedAt: number;
    grounded: boolean;
  }[] = [];
  private guestMinionTargets = new Map<
    string,
    { x: number; y: number; vx: number; vy: number; receivedAt: number }
  >();

  private fighters: FighterEntity[];
  private zones: GroundZone[] = [];
  private minions: MinionEntity[] = [];
  private isTowerCoopOnline = false;
  private isTowerMonsterFloor = false;
  private towerTotalMonsters = 10;
  private towerSpawnedCount = 0;
  private towerMaxAlive = 3;
  private towerSpawnInterval = 2.2;
  private towerSpawnTimer = 0;
  private towerHumanCount = 1;
  private towerBotControllers = new Map<number, BotController>();
  private isResumingTowerBattle = false;
  private platformBrokenTimers: number[] = [];
  private vineStates: { angle: number; angularVel: number }[] = [];

  private weather: WeatherType;
  private dynamicWeatherTimer = 24;
  private puddleSpawnTimer = 3;
  private lightningSpawnTimer = 5;
  private volcanoMagmaTimer = 2.6;

  private currentRound = 1;
  private timeRemaining: number;
  private matchElapsed = 0;
  private roundIntroTimer = 1.6;
  private roundEndTimer = 0;
  private isMatchOver = false;
  private matchResultApplied = false;
  private paused = false;
  private p1MinHpPct = 1;
  private roundPerfectExpertEarned = false;
  private roundWonAtLowHp3Earned = false;

  // Boss 4-Phase & Online Co-op Raid Boss Runtime State
  private isRaidCoop = false;
  private isBossFight = false;
  private raidCoopPlayerCount = 1;
  private raidTelegraphs: RaidTelegraphWarning[] = [];
  private raidPillars: RaidPillarEntity[] = [];
  private raidBossAiTimer = 1.4;
  private raidBossAttackBurstCount = 0;
  private raidBossSkillBusyTimer = 0;
  private raidBossStunCooldown = 0;
  private raidBossComboHitsTaken = 0;
  private raidBossAdaptationCooldown = 0;
  private raidBossLastSkillId: string | null = null;
  private raidBossShadowCooldown = 0;
  private raidBossSkillCooldowns: Record<string, number> = {};
  private raidBossEnraged = false;
  private raidEnrageRemaining: number = RAID_BALANCE.ENRAGE.OFFLINE_LIMIT_SEC;
  private raidPillarCooldown = 14;
  private raidBlessingCooldown = 9;
  private raidRevivesRemaining = 0;
  private raidAggroByIndex: Record<number, number> = {};
  private raidMarkedTargetIndex: number | null = null;
  private raidTeamDeaths = 0;
  private raidBannerText: string | null = null;
  private raidBannerTimer = 0;
  private raidCurrentCastSkillName: string | null = null;
  private raidPhaseAnnounced: 1 | 2 | 3 | 4 = 1;
  private remoteRaidHudState: RaidHudState | null = null;

  private hitStopTimer = 0;
  private rageCutin: RageCutinState | null = null;
  private screenFlashAlpha = 0;
  private finisherFx: FinisherFxState | null = null;
  private screenFlashColor = '#FFFFFF';
  private globalTime = 0;
  private uidCounter = 0;
  private skillCastSeq = 0;

  // Rollback Netcode & Training Mode state
  private netcode = new RollbackNetcode();
  private lastLocalInputSeq = 0;
  private localRttMs: number | null = null;
  private practiceDummyPrevInput: PlayerInputState = GameEngine.EMPTY_INPUT;
  private trainingOptions: TrainingOptions = {
    showHitboxes: false,
    showFrameData: true,
    dummyBehavior: 'idle',
    autoRegenHp: true,
    infiniteRage: false,
    noCooldowns: false,
  };
  private lastFrameData: TrainingFrameDataSnapshot | null = null;

  // Skill Canvas Preview state
  private isSkillPreview = false;
  private previewMode: 'passive' | 'skill' | 'rage' = 'skill';
  private previewCharId = 'doraemon';
  private previewSlot: 0 | 1 | 2 = 0;
  private previewRage = false;
  private previewLoopTimer = 0;
  private previewPhaseTriggered = false;
  private compactMobileView = false;
  private beamClash: {
    bananaIdx: number;
    boIdx: number;
    winner: 'banana' | 'bo' | 'draw';
    timer: number;
    maxTimer: number;
    clashX: number;
    clashY: number;
    sparkAccum: number;
  } | null = null;

  private rafId: number | null = null;
  private destroyed = false;
  private lastTimestamp = 0;
  private simAccum = 0;
  private avgFrameDt = 1 / 60;
  private hudEmitAccum = 0;

  private comboRecorder = new ComboHighlightRecorder();
  private replaySampleAccum = 0;
  private pendingReplayEvents: NetCombatEvent[] = [];
  private replayEventSeq = 0;

  private onHudUpdate: (hud: HudSnapshot) => void;
  private onMatchComplete: (result: MatchResult) => void;
  private onSpendCoin?: (amount: number) => void;

  private nextUid(prefix: string): string {
    return `${prefix}_${++this.uidCounter}`;
  }

  private getSpawnX(team: 0 | 1, slotIdx: number, teamCount: number): number {
    if (teamCount <= 1) {
      return team === 0 ? this.map.worldWidth * 0.36 : this.map.worldWidth * 0.64;
    }
    const minRatio = team === 0 ? 0.18 : 0.58;
    const maxRatio = team === 0 ? 0.42 : 0.82;
    const t = slotIdx / Math.max(1, teamCount - 1);
    return this.map.worldWidth * (minRatio + (maxRatio - minRatio) * t);
  }

  private getEnemies(f: FighterEntity, onlyAlive = true): FighterEntity[] {
    const pool = this.fighters.filter((o) => o.team !== f.team && (!onlyAlive || o.hp > 0));
    if (pool.length > 0) return pool;
    return this.fighters.filter((o) => o.team !== f.team);
  }

  private getNearestEnemy(f: FighterEntity): FighterEntity {
    let bestAlive: FighterEntity | null = null;
    let bestAliveDistSq = Infinity;
    let bestAny: FighterEntity | null = null;
    let bestAnyDistSq = Infinity;
    for (let i = 0; i < this.fighters.length; i++) {
      const e = this.fighters[i];
      if (e.team === f.team) continue;
      const dx = e.x - f.x;
      const dy = e.y - f.y;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestAnyDistSq) {
        bestAnyDistSq = dSq;
        bestAny = e;
      }
      if (e.hp > 0 && dSq < bestAliveDistSq) {
        bestAliveDistSq = dSq;
        bestAlive = e;
      }
    }
    return bestAlive || bestAny || this.fighters[1 - (f.index % 2)] || f;
  }

  private getTeamAliveCount(team: 0 | 1): number {
    return this.fighters.filter((f) => f.team === team && f.hp > 0).length;
  }

  private getTeamStandingCount(team: 0 | 1): number {
    return this.fighters.filter((f) => f.team === team && f.hp > 0 && !f.isDowned).length;
  }

  private getTeamRoundsWon(team: 0 | 1): number {
    const member = this.fighters.find((f) => f.team === team);
    return member ? member.roundsWon : 0;
  }

  private addTeamRoundWin(team: 0 | 1): void {
    for (const f of this.fighters) {
      if (f.team === team) f.roundsWon += 1;
    }
  }

  private isEnemyMinion(f: FighterEntity, m: MinionEntity): boolean {
    const mOwner = this.fighters[m.ownerIndex];
    if (mOwner) return mOwner.team !== f.team;
    return m.ownerIndex !== f.index;
  }

  private isEnemyOwner(ownerIndex: number, otherOwnerIndex: number): boolean {
    if (ownerIndex < 0 || otherOwnerIndex < 0) return ownerIndex !== otherOwnerIndex;
    const a = this.fighters[ownerIndex];
    const b = this.fighters[otherOwnerIndex];
    if (a && b) return a.team !== b.team;
    return ownerIndex !== otherOwnerIndex;
  }

  private static createEmptyRemoteInput(): RemoteInputPacket {
    return {
      seq: 0,
      actions: {
        up: false,
        down: false,
        left: false,
        right: false,
        attack: false,
        skill1: false,
        skill2: false,
        skill3: false,
        block: false,
        dash: false,
        rage: false,
        burst: false,
      },
    };
  }

  constructor(
    canvas: HTMLCanvasElement | null,
    config: MatchConfig,
    settings: GameSettings,
    saveData: SaveData,
    onHudUpdate: (hud: HudSnapshot) => void,
    onMatchComplete: (result: MatchResult) => void,
    onSpendCoin?: (amount: number) => void,
    isDemo = false
  ) {
    this.canvas = canvas;
    if (canvas) {
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas 2D context unavailable');
      this.ctx = context;
      this.renderer = new GameRenderer();
      this.isHeadless = false;
    } else {
      this.ctx = null;
      this.renderer = null;
      this.isHeadless = true;
    }

    this.config = config;
    this.settings = settings;
    this.saveData = saveData;
    this.onHudUpdate = onHudUpdate;
    this.onMatchComplete = onMatchComplete;
    this.onSpendCoin = onSpendCoin;
    this.isDemo = isDemo;
    this.isOnlineHost = config.mode === 'online_server' && !isDemo;
    this.isOnlineGuest =
      (config.mode === 'online_host' ||
        config.mode === 'online_guest' ||
        config.mode === 'online_spectator') &&
      !isDemo;
    this.isRaidCoop = config.onlineVariant === 'raid_boss' && !isDemo;
    this.isTowerCoopOnline = config.onlineVariant === 'tower' && !isDemo;
    this.isBossFight = (config.mode === 'boss' || this.isRaidCoop) && !isDemo;

    this.map = getMapById(config.mapId);
    this.input = new InputManager(settings.p1Keys, settings.p2Keys);

    this.weather = this.pickWeather(config.weather);
    this.timeRemaining = config.roundTime === 0 ? -1 : config.roundTime;
    this.raidEnrageRemaining = this.isRaidCoop
      ? RAID_BALANCE.ENRAGE.COOP_LIMIT_SEC
      : RAID_BALANCE.ENRAGE.OFFLINE_LIMIT_SEC;
    this.raidRevivesRemaining = this.isRaidCoop ? RAID_BALANCE.REVIVE.COOP_REVIVES_LIMIT : 0;

    if (config.teamFighters && config.teamFighters.length >= 2) {
      if (this.isTowerCoopOnline && !config.isTowerEasyBoss) {
        const humans = config.teamFighters.slice(0, 4);
        const humanCount = Math.max(1, Math.min(4, humans.length));
        this.towerHumanCount = humanCount;
        this.fighters = humans.map((tf, idx) => {
          const sx = this.getSpawnX(0, idx, humanCount);
          const def = getCharacterById(tf.characterId);
          const f = this.createFighter(idx, def, tf.accessories, sx, 0, tf.name, tf.skinId ?? null, tf.userId);
          f.facing = 1;
          return f;
        });
      } else if (this.isRaidCoop) {
        const humans = config.teamFighters.slice(0, 4);
        const humanCount = Math.max(2, Math.min(4, humans.length));
        this.raidCoopPlayerCount = humans.length >= 2 ? humans.length : 2;
        this.fighters = humans.map((tf, idx) => {
          const sx = this.getSpawnX(0, idx, humanCount);
          const resolvedSkin = tf.skinId ?? null;
          const def = getCharacterById(tf.characterId);
          const f = this.createFighter(idx, def, tf.accessories, sx, 0, tf.name, resolvedSkin, tf.userId);
          f.facing = 1;
          return f;
        });
        const bossDef = getCharacterById(RAID_BOSS_ID);
        const bossIdx = this.fighters.length;
        const bossFighter = this.createFighter(
          bossIdx,
          bossDef,
          [],
          this.map.worldWidth * 0.72,
          1,
          bossDef.name,
          null
        );
        const coopMult = this.raidCoopPlayerCount;
        const hpScale = RAID_BALANCE.COOP_HP_SCALE_BY_PLAYERS[coopMult] ?? coopMult;
        const dmgScale = RAID_BALANCE.COOP_DMG_SCALE_BY_PLAYERS[coopMult] ?? coopMult;
        bossFighter.maxHp = Math.round(bossFighter.maxHp * hpScale);
        bossFighter.hp = bossFighter.maxHp;
        bossFighter.delayedHp = bossFighter.maxHp;
        bossFighter.baseDamage *= dmgScale;
        bossFighter.rageGainFactor = 0;
        bossFighter.startingRage = 0;
        bossFighter.rage = 0;
        bossFighter.isRageActive = false;
        bossFighter.rageRemaining = 0;
        bossFighter.bossPhase = 1;
        bossFighter.facing = -1;
        this.fighters.push(bossFighter);
        for (const h of this.fighters.filter((f) => f.team === 0)) {
          this.raidAggroByIndex[h.index] = 10;
        }
      } else {
        const redCount = config.teamFighters.filter((tf) => tf.team === 0).length;
        const blueCount = config.teamFighters.filter((tf) => tf.team === 1).length;
        let redSlot = 0;
        let blueSlot = 0;
        this.fighters = config.teamFighters.map((tf, idx) => {
          const slot = tf.team === 0 ? redSlot++ : blueSlot++;
          const totalOnTeam = tf.team === 0 ? redCount : blueCount;
          const def = getCharacterById(tf.characterId);
          const sx = this.getSpawnX(tf.team, slot, totalOnTeam);
          const f = this.createFighter(
            idx,
            def,
            tf.accessories,
            sx,
            tf.team,
            tf.name,
            tf.skinId ?? null,
            tf.userId
          );
          f.facing = tf.team === 0 ? 1 : -1;
          return f;
        });
      }
    } else {
      const p1Def = getCharacterById(config.p1CharacterId);
      const effectiveP2Id = config.mode === 'boss' ? RAID_BOSS_ID : config.p2CharacterId;
      const p2Def = getCharacterById(effectiveP2Id);
      const p1SkinId =
        config.p1SkinId !== undefined
          ? config.p1SkinId
          : !isDemo
            ? saveData.equippedSkins?.[p1Def.id] ?? null
            : null;
      const p2SkinId = config.mode === 'boss' ? null : config.p2SkinId ?? null;
      this.fighters = [
        this.createFighter(0, p1Def, config.p1Accessories, this.map.worldWidth * 0.36, 0, undefined, p1SkinId),
        this.createFighter(1, p2Def, config.p2Accessories, this.map.worldWidth * 0.64, 1, undefined, p2SkinId),
      ];
      this.fighters[1].facing = -1;
      if (config.mode === 'boss') {
        const boss = this.fighters[1];
        const isExpertBoss = config.botDifficulty === 'expert';
        const diffHp = RAID_BALANCE.OFFLINE_HP_BY_DIFFICULTY[config.botDifficulty] ?? 5000;
        const diffDmg = RAID_BALANCE.OFFLINE_DMG_BY_DIFFICULTY[config.botDifficulty] ?? 1.0;
        boss.maxHp = Math.round(diffHp);
        boss.hp = boss.maxHp;
        boss.delayedHp = boss.maxHp;
        boss.baseDamage *= diffDmg;
        if (isExpertBoss) {
          boss.baseDefense *= RAID_BALANCE.EXPERT_BOSS_BUFF_MULT;
          boss.baseSpeed *= RAID_BALANCE.EXPERT_BOSS_BUFF_MULT;
          boss.dashCdrFactor = Math.max(0.25, boss.dashCdrFactor * RAID_BALANCE.EXPERT_BOSS_CD_MULT);
        }
        boss.rageGainFactor = 0;
        boss.startingRage = 0;
        boss.rage = 0;
        boss.isRageActive = false;
        boss.rageRemaining = 0;
        boss.bossPhase = 1;
        this.raidAggroByIndex[0] = 10;
      } else if (config.mode === 'practice') {
        this.roundIntroTimer = 0.6;
        this.timeRemaining = -1;
      }
    }

    if (!this.isDemo && !this.isOnlineGuest) {
      this.pool.onEvent = (ev) => {
        if (this.isOnlineHost) {
          this.pushNetEvent(ev);
        }
        if (!this.isSkillPreview && !this.isHeadless) {
          this.pushReplayEvent(ev);
        }
      };
    }

    if (this.isOnlineHost) {
      for (let i = 0; i < this.fighters.length; i++) {
        // In Co-op Raid Boss / Tower, Team 1 fighters are AI-driven, not remote player input
        if ((this.isRaidCoop || this.isTowerCoopOnline) && this.fighters[i].team === 1) continue;
        this.input.setRemoteFighterInput(i, GameEngine.createEmptyRemoteInput());
      }
    }

    this.resetStageHazards();
    const isAnyTowerFloor = Boolean((this.config.towerFloor || this.isTowerCoopOnline) && !this.isDemo);
    if (isAnyTowerFloor) {
      // Every Tower floor lasts 180s (3 minutes)
      this.timeRemaining = TOWER_ROUND_TIME_SEC;
      if (!this.isOnlineGuest) {
        const diffPreset = getTowerDifficultyPreset(
          this.config.towerDifficulty || this.config.botDifficulty || 'normal'
        );
        const pb = diffPreset.playerBuff;
        for (const pf of this.fighters) {
          if (pf.team !== 0) continue;
          const hpRatio = pf.maxHp > 0 ? Math.max(0.1, Math.min(1, pf.hp / pf.maxHp)) : 1;
          pf.maxHp = Math.round(pf.maxHp * pb.hpMult);
          pf.hp = Math.max(1, Math.round(pf.maxHp * hpRatio));
          pf.delayedHp = pf.hp;
          pf.baseDamage *= pb.dmgMult;
          pf.baseDefense *= pb.defMult;
          pf.baseSpeed *= pb.spdMult;
          pf.lifestealPct = Math.min(0.45, pf.lifestealPct + pb.lifestealAdd);
          pf.critRate = Math.min(0.75, pf.critRate + pb.critAdd);
          if (pb.cdrMult < 1) {
            pf.cdrFactor = Math.max(0.4, pf.cdrFactor * pb.cdrMult);
            pf.skillMaxCooldowns = [
              Number((pf.skillMaxCooldowns[0] * pb.cdrMult).toFixed(2)),
              Number((pf.skillMaxCooldowns[1] * pb.cdrMult).toFixed(2)),
              Number((pf.skillMaxCooldowns[2] * pb.cdrMult).toFixed(2)),
            ];
          }
        }
      }
    }
    if ((this.config.towerFloor || this.isTowerCoopOnline) && !this.config.isTowerEasyBoss && !this.isDemo && !this.isOnlineGuest) {
      this.isTowerMonsterFloor = true;
      // Keep ONLY real Team 0 human fighters — NO hidden off-stage anchor fighter!
      this.fighters = this.fighters.filter((f) => f.team === 0);
      this.towerHumanCount = Math.max(1, this.fighters.length);
      const effectiveFloor = this.config.towerFloor || 1;
      const wc = getTowerWaveConfig(
        effectiveFloor,
        this.config.towerDifficulty || this.config.botDifficulty || 'normal',
        this.towerHumanCount
      );
      this.towerTotalMonsters = wc.totalMonsters;
      this.towerMaxAlive = wc.maxAlive;
      this.towerSpawnInterval = wc.spawnIntervalSec;
      this.towerSpawnedCount = 0;
      this.towerSpawnTimer = wc.spawnIntervalSec;
      this.towerBotControllers.clear();
      // Spawn 2 real random character bots immediately on stage so auto-aim always has living targets
      this.spawnNextTowerCharacterBot(true);
      this.spawnNextTowerCharacterBot(true);
    } else if ((this.config.towerFloor || this.isTowerCoopOnline) && !this.config.isTowerEasyBoss && this.isOnlineGuest) {
      this.isTowerMonsterFloor = true;
      this.fighters = this.fighters.filter((f) => f.team === 0);
    }

    const nowPerf = performance.now();
    this.guestFighterTargets = this.fighters.map((f) => ({
      x: f.x,
      y: f.y,
      vx: 0,
      vy: 0,
      receivedAt: nowPerf,
      grounded: f.grounded,
    }));
    this.camera.reset(this.map.worldWidth, this.map.groundY);
  }

  private resetStageHazards(): void {
    this.platformBrokenTimers = this.map.platforms.map(() => 0);
    this.vineStates = (this.map.vines || []).map(() => ({ angle: 0, angularVel: 0 }));
    this.volcanoMagmaTimer = 2.5;
  }

  private destroyPlatformAtIndex(
    i: number,
    breaker?: FighterEntity,
    label = 'PHÁ PLATFORM (10s)!'
  ): boolean {
    if ((this.platformBrokenTimers[i] || 0) > 0) return false;
    const plat = this.map.platforms[i];
    if (!plat) return false;
    this.platformBrokenTimers[i] = 10.0;
    if (breaker) breaker.platformsBroken += 1;
    const px = getPlatformDynamicX(plat, this.globalTime);
    const cx = px + plat.w * 0.5;
    const cy = plat.y + plat.h * 0.5;
    const isBoss = breaker?.def.id === RAID_BOSS_ID;
    const color = isBoss ? '#C084FC' : plat.isMetallic ? '#94A3B8' : this.map.groundTrim;
    for (let s = 0; s < 3; s++) {
      const sx = px + ((s + 0.5) / 3) * plat.w;
      this.pool.spawnBurst(sx, cy, 8, color, 90, 290, 4, 9, 0.55, this.settings.graphicsQuality, 'shard', 520);
    }
    this.pool.spawnFloatingText(cx, plat.y - 18, label, isBoss ? '#F43F5E' : '#E879F9', true, 1.05);
    return true;
  }

  private breakPlatformsNear(x: number, y: number, radius: number, breaker?: FighterEntity): void {
    let brokeAny = false;
    for (let i = 0; i < this.map.platforms.length; i++) {
      if ((this.platformBrokenTimers[i] || 0) > 0) continue;
      const plat = this.map.platforms[i];
      const px = getPlatformDynamicX(plat, this.globalTime);
      const closestX = Math.max(px, Math.min(x, px + plat.w));
      const closestY = Math.max(plat.y, Math.min(y, plat.y + plat.h));
      const dx = x - closestX;
      const dy = y - closestY;
      if (dx * dx + dy * dy <= radius * radius) {
        if (this.destroyPlatformAtIndex(i, breaker)) {
          brokeAny = true;
        }
      }
    }
    if (brokeAny) {
      this.playSfx('heavy');
      this.triggerShake(9, 0.25);
    }
  }

  private getSupportSurfaceY(x: number, refY: number): number {
    let bestY = this.map.groundY;
    for (let pi = 0; pi < this.map.platforms.length; pi++) {
      if ((this.platformBrokenTimers[pi] || 0) > 0) continue;
      const plat = this.map.platforms[pi];
      const px = getPlatformDynamicX(plat, this.globalTime);
      if (x >= px - 8 && x <= px + plat.w + 8 && refY <= plat.y + 22 && plat.y < bestY) {
        bestY = plat.y;
      }
    }
    return bestY;
  }

  private pushNetEvent(ev: PoolCombatEvent): void {
    this.pendingNetEvents.push({ seq: ++this.netEventSeq, ...ev } as NetCombatEvent);
    if (this.pendingNetEvents.length > 140) {
      this.pendingNetEvents.splice(0, this.pendingNetEvents.length - 140);
    }
  }

  private pushReplayEvent(ev: PoolCombatEvent): void {
    this.pendingReplayEvents.push({ seq: ++this.replayEventSeq, ...ev } as NetCombatEvent);
    if (this.pendingReplayEvents.length > 140) {
      this.pendingReplayEvents.splice(0, this.pendingReplayEvents.length - 140);
    }
  }

  private playSfx(type: Parameters<typeof soundEngine.playSfx>[0]): void {
    if (!this.isDemo) {
      if (!this.isHeadless) {
        soundEngine.playSfx(type);
      }
      if (this.isOnlineHost) {
        this.pushNetEvent({ kind: 'sfx', sound: type });
      }
      if (!this.isSkillPreview && !this.isOnlineGuest && !this.isHeadless) {
        this.pushReplayEvent({ kind: 'sfx', sound: type });
      }
    }
  }

  private triggerShake(intensity: number, duration: number): void {
    if (!this.isHeadless && this.settings.cameraShake && this.settings.graphicsQuality !== 'potato') {
      this.camera.addShake(intensity, duration);
    }
    if (this.isOnlineHost) {
      this.pushNetEvent({ kind: 'shake', intensity, duration });
    }
    if (!this.isDemo && !this.isSkillPreview && !this.isOnlineGuest && !this.isHeadless) {
      this.pushReplayEvent({ kind: 'shake', intensity, duration });
    }
  }

  private triggerFlash(color: string, alpha: number): void {
    const q = this.settings.graphicsQuality;
    const effAlpha = q === 'medium' ? alpha * 0.5 : alpha;
    if (!this.isHeadless && this.settings.screenFlash && q !== 'potato' && q !== 'low') {
      this.screenFlashColor = color;
      this.screenFlashAlpha = effAlpha;
    }
    if (this.isOnlineHost) {
      this.pushNetEvent({ kind: 'flash', color, alpha });
    }
    if (!this.isDemo && !this.isSkillPreview && !this.isOnlineGuest && !this.isHeadless) {
      this.pushReplayEvent({ kind: 'flash', color, alpha });
    }
  }

  private pickWeather(choice: WeatherType | 'random'): WeatherType {
    if (choice !== 'random') return choice;
    const pool = this.map.allowedWeathers;
    return pool[Math.floor(Math.random() * pool.length)] || 'sunny';
  }

  private createFighter(
    index: number,
    def: CharacterDef,
    accessoryIds: string[],
    startX: number,
    team: 0 | 1 = index === 0 ? 0 : 1,
    playerName?: string,
    skinIdParam?: string | null,
    userId?: string
  ): FighterEntity {
    let dmgMult = 1;
    let spdMult = 1;
    let defMult = 1;
    let hpMult = 1;
    let critAdd = 0;
    let cdr = 1;
    let dashCdr = 1;
    let rageMult = 1;
    let resist = 1;
    let lifestealPct = 0;
    let jumpMult = 1;
    let thornReflectPct = 0;
    let critDamageBonus = 0;
    let hpRegenPerSec = 0;
    let antiHealPct = 0;
    let armorPiercePct = 0;
    let executeDmgPct = 0;
    let skillDmgPct = 0;
    let startingRage = 0;
    let reviveChargesPerRound = 0;
    let reviveHpRatio = 0.3;
    let burstCostReductionPct = 0;
    let burstDmgMult = 1;

    // Resolve single non-stackable character skin & clamp primary buff [1%..15%]
    let resolvedSkin: CharacterSkinDef | null = null;
    if (skinIdParam && typeof skinIdParam === 'string') {
      const candidate = getSkinById(skinIdParam);
      if (candidate && candidate.charId === def.id) {
        const isLocalOwned =
          this.isOnlineHost || this.isOnlineGuest
            ? true // Already server-verified before match_start
            : (this.saveData.ownedSkins || []).includes(candidate.id);
        if (isLocalOwned || this.isDemo) {
          resolvedSkin = candidate;
        }
      }
    }
    if (resolvedSkin && !this.config.weeklyChallengeFairRules) {
      for (const entry of getResolvedSkinBuffs(resolvedSkin)) {
        const buffVal = entry.value;
        switch (entry.stat) {
          case 'hp':
            hpMult += buffVal;
            break;
          case 'damage':
            dmgMult += buffVal;
            break;
          case 'defense':
            defMult += buffVal;
            break;
          case 'speed':
            spdMult += buffVal;
            break;
          case 'critRate':
            critAdd += buffVal;
            break;
          case 'cdr':
            cdr -= buffVal;
            break;
          case 'hpRegen':
            hpRegenPerSec += Math.max(1, Math.round(buffVal * 100));
            break;
          case 'lifesteal':
            lifestealPct += buffVal;
            break;
          case 'jump':
            jumpMult += buffVal;
            break;
        }
      }
    }

    const levelsMap =
      this.config.teamFighters?.[index]?.accessoryLevels ||
      this.config.accessoryLevels ||
      this.saveData.accessoryLevels ||
      {};
    const effectiveAccessoryIds = this.config.weeklyChallengeFairRules ? [] : accessoryIds;
    for (const accId of effectiveAccessoryIds) {
      const acc = getAccessoryById(accId);
      if (!acc) continue;
      const lvl = Math.max(1, Math.min(10, Math.floor(Number(levelsMap[accId]) || 1)));
      const scale = getAccessoryBonusScale(lvl);
      // Positive strengths scale with accessory level; negative trade-off penalties stay flat (1.0x)
      const val = (v?: number) => (v ? (v > 0 ? v * scale : v) : 0);
      if (acc.bonuses.damagePct) dmgMult += val(acc.bonuses.damagePct);
      if (acc.bonuses.speedPct) spdMult += val(acc.bonuses.speedPct);
      if (acc.bonuses.defensePct) defMult += val(acc.bonuses.defensePct);
      if (acc.bonuses.hpPct) hpMult += val(acc.bonuses.hpPct);
      if (acc.bonuses.critRatePct) critAdd += val(acc.bonuses.critRatePct);
      if (acc.bonuses.cooldownReductionPct) cdr -= val(acc.bonuses.cooldownReductionPct);
      if (acc.bonuses.rageGainPct) rageMult += val(acc.bonuses.rageGainPct);
      if (acc.bonuses.statusResistPct) resist -= val(acc.bonuses.statusResistPct);
      if (acc.bonuses.lifestealPct) lifestealPct += val(acc.bonuses.lifestealPct);
      if (acc.bonuses.jumpPct) jumpMult += val(acc.bonuses.jumpPct);
      if (acc.bonuses.dashCdrPct) dashCdr -= val(acc.bonuses.dashCdrPct);
      if (acc.bonuses.thornReflectPct) thornReflectPct += val(acc.bonuses.thornReflectPct);
      if (acc.bonuses.critDamagePct) critDamageBonus += val(acc.bonuses.critDamagePct);
      if (acc.bonuses.hpRegenPerSec) hpRegenPerSec += val(acc.bonuses.hpRegenPerSec);
      if (acc.bonuses.antiHealPct) antiHealPct += val(acc.bonuses.antiHealPct);
      if (acc.bonuses.armorPiercePct) armorPiercePct += val(acc.bonuses.armorPiercePct);
      if (acc.bonuses.executeDmgPct) executeDmgPct += val(acc.bonuses.executeDmgPct);
      if (acc.bonuses.skillDmgPct) skillDmgPct += val(acc.bonuses.skillDmgPct);
      if (acc.bonuses.startingRage) startingRage += val(acc.bonuses.startingRage);
      if (acc.bonuses.reviveChargesPerRound) {
        reviveChargesPerRound += Math.max(1, Math.floor(acc.bonuses.reviveChargesPerRound));
        reviveHpRatio = Math.max(reviveHpRatio, acc.bonuses.reviveHpRatio || 0.3);
      }
      if (acc.bonuses.burstCostReductionPct) {
        burstCostReductionPct += Math.min(0.55, val(acc.bonuses.burstCostReductionPct));
        burstDmgMult = Math.min(burstDmgMult, 0.72);
      }
    }
    const pairSynergy = resolveAccessorySynergy(effectiveAccessoryIds);
    if (pairSynergy) {
      if (pairSynergy.damagePct) dmgMult += pairSynergy.damagePct;
      if (pairSynergy.defensePct) defMult += pairSynergy.defensePct;
      if (pairSynergy.hpPct) hpMult += pairSynergy.hpPct;
      if (pairSynergy.speedPct) spdMult += pairSynergy.speedPct;
      if (pairSynergy.critRatePct) critAdd += pairSynergy.critRatePct;
      if (pairSynergy.cooldownReductionPct) cdr -= pairSynergy.cooldownReductionPct;
      if (pairSynergy.hpRegenPerSec) hpRegenPerSec += pairSynergy.hpRegenPerSec;
      if (pairSynergy.statusResistPct) resist -= pairSynergy.statusResistPct;
      if (pairSynergy.reviveHpBonus) reviveHpRatio += pairSynergy.reviveHpBonus;
      if (pairSynergy.burstCostExtraPct) {
        burstCostReductionPct = Math.min(0.6, burstCostReductionPct + pairSynergy.burstCostExtraPct);
        burstDmgMult = Math.max(burstDmgMult, 0.9);
      }
    }
    const burstCostMult = Math.max(0.4, 1 - burstCostReductionPct);
    reviveHpRatio = Math.max(0.25, Math.min(0.6, reviveHpRatio));
    hpMult = Math.max(0.4, hpMult);
    dmgMult = Math.max(0.4, dmgMult);
    defMult = Math.max(0.3, defMult);
    spdMult = Math.max(0.5, spdMult);
    jumpMult = Math.max(0.65, jumpMult);
    rageMult = Math.max(0.3, rageMult);

    const rawLevel = this.config.weeklyChallengeFairRules
      ? 1
      : this.config.teamFighters?.[index]?.characterLevel ??
        (index === 0 ? this.config.p1CharacterLevel : this.config.p2CharacterLevel) ??
        (index === 0 ? this.config.characterLevels?.[def.id] : undefined) ??
        1;
    const charScale = getCharacterLevelScale(rawLevel);
    hpMult *= charScale.hpMult;
    dmgMult *= charScale.dmgMult;
    defMult *= charScale.defMult;
    spdMult *= charScale.spdMult;

    if (def.id === 'chronos') {
      cdr -= 0.15;
    }
    if (def.id === 'gojo') {
      rageMult *= 0.4; // Nerf: Gojo builds Rage ~2.5x slower to balance Infinite Void
    }

    const isBossChar = def.id === RAID_BOSS_ID;
    const isBossPlayer = this.isBossFight && team === 0 && !isBossChar;
    const isVsBotEnemy =
      this.config.mode === 'vs_bot' && !this.isDemo && team === 1 && !isBossChar;
    let weightMult = 1;

    // Jungle Boy Passive: +10% ALL stats on Rừng Ma Thuật ('forest') & Đỉnh Tuyết Vĩnh Cửu ('snowpeak')
    if (
      def.id === 'jungle_boy' &&
      (this.map.id === 'forest' || this.map.id === 'snowpeak')
    ) {
      hpMult *= 1.1;
      dmgMult *= 1.1;
      defMult *= 1.1;
      spdMult *= 1.1;
      jumpMult *= 1.1;
      weightMult *= 1.1;
      critAdd += def.stats.critRate * 0.1;
    }

    // Spider-Man Passive: speed, reflex & balance (lower dash CD, stronger CC resistance)
    if (def.id === 'spiderman') {
      dashCdr *= 0.8;
      resist *= 0.72;
    }

    // Tower Mode Normal Raid Boss (Floors 5 & 10)
    if (isBossChar && this.config.isTowerEasyBoss) {
      if (this.config.mode !== 'boss') {
        hpMult *= RAID_BALANCE.OFFLINE_HP_BY_DIFFICULTY.normal / def.stats.hp;
        dmgMult *= RAID_BALANCE.OFFLINE_DMG_BY_DIFFICULTY.normal;
        cdr *= RAID_BALANCE.OFFLINE_CD_BY_DIFFICULTY.normal;
      }
    }

    if (isBossPlayer) {
      // Chiến Thần Kháng Boss: empower players fairly against multi-phase Boss HP & debuffs
      hpMult += 0.6;
      dmgMult += 0.35;
      spdMult += 0.08;
      critAdd += 0.12;
      cdr *= 0.75;
      dashCdr *= 0.75;
      rageMult *= 1.3;
      resist *= 0.82;
      lifestealPct += 0.05;

      // Co-op Raid Boss: +10% full 7 stats per friend in party!
      if (this.isRaidCoop) {
        const friendCount = Math.max(0, Math.min(3, Math.floor(Number(this.config.raidFriendCount) || 0)));
        if (friendCount > 0) {
          const fBonus = friendCount * 0.10;
          hpMult *= 1 + fBonus;
          dmgMult *= 1 + fBonus;
          defMult *= 1 + fBonus;
          spdMult *= 1 + fBonus;
          critAdd += def.stats.critRate * fBonus;
          jumpMult *= 1 + fBonus;
          weightMult *= 1 + fBonus;
        }
      }
    } else if (isVsBotEnemy) {
      const diff = this.config.botDifficulty;
      if (diff === 'easy') {
        hpMult *= 0.75;
        dmgMult *= 0.75;
        spdMult *= 0.75;
        jumpMult *= 0.75;
        cdr *= 1.25;
        dashCdr *= 1.25;
        rageMult *= 0.75;
      } else if (diff === 'normal') {
        hpMult *= 1.10;
        dmgMult *= 1.10;
        spdMult *= 1.10;
        jumpMult *= 1.10;
        cdr *= 0.90;
        dashCdr *= 0.90;
        rageMult *= 1.0;
      } else if (diff === 'hard') {
        hpMult *= 1.15;
        dmgMult *= 1.15;
        spdMult *= 1.15;
        jumpMult *= 1.15;
        cdr *= 0.85;
        dashCdr *= 0.85;
        rageMult *= 1.05;
      } else {
        hpMult *= 1.20;
        dmgMult *= 1.20;
        spdMult *= 1.20;
        jumpMult *= 1.20;
        cdr *= 0.80;
        dashCdr *= 0.80;
        rageMult *= 1.10;
      }

      if (this.config.botRageActive) {
        // Trận 21 chống cày: Bot nổi giận x2 máu / damage, giảm nửa thời gian hồi chiêu!
        hpMult *= 2.0;
        dmgMult *= 2.0;
        cdr *= 0.5;
        dashCdr *= 0.5;
      }
    }

    const teamFighter = this.config.teamFighters?.[index];
    const nowBoostMs = Date.now();
    const hasDamageBoost =
      !this.isDemo && !this.isSkillPreview && !isBossChar &&
      (teamFighter
        ? Boolean(teamFighter.damageBoostActive)
        : index === 0 && team === 0 && Number(this.saveData.activeBoosts?.damageUntil || 0) > nowBoostMs);
    const hasRegenBoost =
      !this.isDemo && !this.isSkillPreview && !isBossChar &&
      (teamFighter
        ? Boolean(teamFighter.regenBoostActive)
        : index === 0 && team === 0 && Number(this.saveData.activeBoosts?.regenUntil || 0) > nowBoostMs);
    if (hasDamageBoost) {
      dmgMult *= 1.25;
    }
    const regenBoostMult = hasRegenBoost ? 1.25 : 1;

    const minCdrFloor = isVsBotEnemy && this.config.botRageActive ? 0.25 : isBossPlayer ? 0.38 : 0.45;
    const clampedCdr = Math.max(minCdrFloor, Math.min(1.55, cdr));
    const maxHp = this.config.mode === 'practice' && index === 1 ? 4000 : Math.round(def.stats.hp * hpMult);
    const bossP1 = RAID_BOSS_PHASE_SKILLS[1];
    const maxCds: [number, number, number] = isBossChar && bossP1.length >= 3
      ? [bossP1[0].cooldown, bossP1[1].cooldown, bossP1[2].cooldown]
      : [
          Number((def.skills[0].cooldown * clampedCdr).toFixed(2)),
          Number((def.skills[1].cooldown * clampedCdr).toFixed(2)),
          Number((def.skills[2].cooldown * clampedCdr).toFixed(2)),
        ];
    if (isBossChar) rageMult = 0;
    const clampedStartRage = this.config.rageEnabled && !isBossChar ? Math.min(40, Math.round(startingRage)) : 0;
    const carryRageRaw =
      team === 0 && (this.config.towerFloor || this.isTowerCoopOnline)
        ? typeof this.config.startRageByTeamIndex?.[index] === 'number'
          ? this.config.startRageByTeamIndex[index]
          : typeof this.config.startRage === 'number'
            ? this.config.startRage
            : undefined
        : undefined;
    const initRage =
      this.config.rageEnabled && !isBossChar && typeof carryRageRaw === 'number' && Number.isFinite(carryRageRaw)
        ? Math.max(clampedStartRage, Math.min(100, Math.round(carryRageRaw * 10) / 10))
        : clampedStartRage;

      const startRatio =
        team === 0 && typeof this.config.startHpRatio === 'number' && Number.isFinite(this.config.startHpRatio)
          ? Math.max(0.1, Math.min(1, this.config.startHpRatio))
          : 1;
      const startHp = Math.max(1, Math.round(maxHp * startRatio));
      return {
      index,
      team,
      playerName,
      userId,
      skinId: resolvedSkin?.id ?? null,
      skinDef: resolvedSkin,
      def,
      x: startX,
      y: this.map.groundY,
      vx: 0,
      vy: 0,
      width: def.id === RAID_BOSS_ID ? 66 : 50,
      height: def.id === RAID_BOSS_ID ? 114 : 88,
      facing: team === 0 ? 1 : -1,
      grounded: true,
      dropThroughTimer: 0,
      maxHp,
      hp: startHp,
      delayedHp: startHp,
      baseDamage: def.stats.damage * dmgMult,
      baseDefense: def.stats.defense * defMult,
      baseSpeed: def.stats.speed * spdMult,
      critRate: Math.min(0.75, def.stats.critRate + critAdd),
      jumpForce: def.stats.jumpForce * jumpMult,
      weight: def.stats.weight * weightMult,
      cdrFactor: clampedCdr,
      dashCdrFactor: Math.max(minCdrFloor, Math.min(1.55, dashCdr)),
      rageGainFactor: rageMult,
      statusResistFactor: Math.max(0.3, resist),
      lifestealPct: Math.min(0.45, lifestealPct),
      thornReflectPct: Math.min(0.45, thornReflectPct),
      critDamageBonus: Math.min(1.5, critDamageBonus),
      hpRegenPerSec,
      regenBoostMult,
      antiHealPct: Math.min(0.85, antiHealPct),
      armorPiercePct: Math.min(0.75, armorPiercePct),
      executeDmgPct: Math.min(0.45, executeDmgPct),
      skillDmgPct: Math.min(0.35, skillDmgPct),
      startingRage: clampedStartRage,
      rage: initRage,
      isRageActive: false,
      rageRemaining: 0,
      animState: 'idle',
      animTime: 0,
      actionLockTimer: 0,
      lastActionType: 'attack',
      canCancelToSkill: false,
      squashX: 1,
      squashY: 1,
      hitFlashTimer: 0,
      attackStep: 0,
      attackResetTimer: 0,
      attackCooldown: 0,
      activeHitbox: {
        active: false,
        offsetX: 0,
        offsetY: 0,
        w: 0,
        h: 0,
        damage: 0,
        knockbackX: 0,
        knockbackY: 0,
        isLauncher: false,
        isHeavy: false,
        skillId: 'basic',
        element: 'physical',
        hitDelivered: false,
      },
      skillCooldowns: [0, 0, 0],
      skillMaxCooldowns: maxCds,
      dashCooldown: 0,
      dashTimer: 0,
      invulnTimer: 0,
      isBlocking: false,
      jumpsUsed: 0,
      comboCount: 0,
      comboTimer: 0,
      comboMultiplier: 1,
      juggleHitsTaken: 0,
      juggleResetTimer: 0,
      stunTimer: 0,
      rootTimer: 0,
      slowTimer: 0,
      burnTimer: 0,
      burnDps: 0,
      poisonTimer: 0,
      poisonDps: 0,
      sleepTimer: 0,
      sleepNoHeal: false,
      freezeTimer: 0,
      timeStopTimer: 0,
      antiHealTimer: 0,
      antiHealFactor: 0,
      bossWeakenTimer: 0,
      bossSlayerTimer: 0,
      tankerTimer: 0,
      reflectTimer: 0,
      parryTimer: 0,
      invisTimer: 0,
      invisFirstStrikeReady: false,
      lmsTimer: 0,
      chiliTimer: 0,
      chiliHits: 0,
      rollingTimer: 0,
      shadowExecTimer: 0,
      shadowExecCastId: 0,
      milkCharge: 0,
      boBeamLockTimer: 0,
      activeBeam: null,
      copiedSkill: null,
      skillHitCounts: {},
      copyableSkills: [],
      copyUsedThisRound: false,
      copyLockedThisRound: false,
      adaptationCounts: {},
      adaptedSkills: new Set<string>(),
      countedCastIds: new Set<number>(),
      history: [],
      lastHitTakenTime: 0,
      seraphinaRegenAccum: 0,
      infinityTimer: 0,
      infinityUsedThisRound: false,
      gojoContactCooldown: 0,
      gojoDomainUnlockAnnounced: false,
      sukunaDashComboTimer: 0,
      sukunaCounterTimer: 0,
      sukunaBarrageTimer: 0,
      sukunaBarrageKind: null,
      sukunaBarrageTick: 0,
      sukunaBarrageCastId: 0,
      megumiShadowTimer: 0,
      megumiShadowCooldown: 0,
      attachedVineId: null,
      vineAngle: 0,
      vineAngularVel: 0,
      vineCooldown: 0,
      wallClingSide: 0,
      wallStamina: 1,
      wallClingDuration: 0,
      wallCooldown: 0,
      xiBeoFoodTimer: 8.5,
      xiBeoSlamActive: false,
      xiBeoSlamHitAny: false,
      baocSlamActive: false,
      baocSlamCastId: 0,
      baocSlamHitAny: false,
      xiBeoBlinkTimer: 0,
      xiBeoBlinkRemaining: 0,
      xiBeoBlinkCastId: 0,
      bananaPeelTimer: 10.0,
      bananaBodyMissing: false,
      bananaBowTimer: 0,
      bananaBallTimer: 0,
      bananaBallCastId: 0,
      greenBananaTimer: 0,
      bananaBunchActive: false,
      bananaBunchDepleted: false,
      bananaPeelArmorTimer: 0,
      strangeIllusionTimer: 0,
      strangeIllusionCenterX: 0,
      strangeIllusionCenterY: 0,
      strangeIllusionStartY: 0,
      strangeIllusionTargetIdx: -1,
      strangeIllusionTeleportStep: -1,
      strangeIllusionTick: 0,
      strangeIllusionCastId: 0,
      strangeSuspendedTimer: 0,
      binhAnalyzeHits: 0,
      binhReflectCooldown: 0,
      binhReflectedSkillId: null,
      binhReflectedSkillName: null,
      binhJumpLaserReady: false,
      binhAmbushTimer: 0,
      binhAmbushCastId: 0,
      freezeEndSlowDuration: 0,
      flyTimer: 0,
      hanaHealAuraTimer: 0,
      kashimoOrbTimer: 0,
      kashimoOrbTick: 0,
      kashimoOrbCastId: 0,
      kashimoOrbTargetX: 0,
      kashimoOrbTargetY: 0,
      kashimoStormTimer: 0,
      kashimoStormTick: 0,
      kashimoStormCastId: 0,
      kashimoBasicHits: 0,
      hanaFlyBanTimer: 0,
      tanjiroCounterTimer: 0,
      tanjiroFlowTimer: 0,
      tanjiroFlowTick: 0,
      tanjiroFlowStep: 0,
      tanjiroFlowCastId: 0,
      tanjiroViemVuTimer: 0,
      tanjiroViemVuTick: 0,
      tanjiroViemVuRemaining: 0,
      tanjiroViemVuCastId: 0,
      gokuComboTimer: 0,
      gokuComboTick: 0,
      gokuComboStep: 0,
      gokuComboCastId: 0,
      gokuSlamKind: null,
      gokuSlamTimer: 0,
      gokuSlamTriggered: false,
      gokuSlamCastId: 0,
      modelSwapId:
        this.config.teamFighters?.[index]?.modelSwapId ??
        (index === 0 ? this.config.p1ModelSwap : index === 1 ? this.config.p2ModelSwap : null) ??
        null,
      ryuHeat: 0,
      ryuOverheated: false,
      ryuCombTimer: 0,
      ryuNicePoseTimer: 0,
      ryuGraniteHoldTimer: 0,
      ryuGraniteCharging: false,
      ryuGraniteHeld: false,
      ryuUnsatisfiedTimer: 0,
      ryuUnsatisfiedTick: 0,
      ryuUnsatisfiedStep: 0,
      ryuUnsatisfiedCastId: 0,
      ryuAppetizerRemaining: 0,
      ryuAppetizerTimer: 0,
      ryuAppetizerCastId: 0,
      ryuRageBeamTimer: 0,
      ryuPendingCombAfterRage: false,
      hakariShutterTimer: 0,
      hakariClampTimer: 0,
      hakariClampBehindDir: 0,
      hakariPunchFxTimer: 0,
      hakariKickTimer: 0,
      hakariKickStep: 0,
      hakariKickTargetIdx: -1,
      hakariKickCastId: 0,
      hakariJackpotTimer: 0,
      luffyGear4Timer: 0,
      luffyStretchTimer: 0,
      luffyStretchTargetX: 0,
      luffyStretchTargetY: 0,
      luffyGatlingTimer: 0,
      luffyGatlingTicks: 0,
      luffyGatlingTargetIdx: -1,
      luffyGatlingCastId: 0,
      luffyBoltCatchTimer: 0,
      luffyBoltStep: 0,
      luffyBoltTargetIdx: -1,
      luffyBoltCastId: 0,
      luffyGiantPunchTimer: 0,
      luffyWallSlamTimer: 0,
      aceEnteiTimer: 0,
      aceEnteiStep: 0,
      aceEnteiTargetX: 0,
      aceEnteiTargetY: 0,
      aceEnteiCastId: 0,
      aceComboTimer: 0,
      aceComboTicks: 0,
      aceComboTargetIdx: -1,
      aceComboCastId: 0,
      aceBreathTimer: 0,
      aceBreathTicks: 0,
      aceBreathCastId: 0,
      burstUsedThisRound: false,
      burstFxTimer: 0,
      reviveChargesPerRound,
      reviveChargesLeft: reviveChargesPerRound,
      reviveHpRatio,
      burstCostMult,
      burstDmgMult,
      jbSlashTimer: 0,
      jbSlamTimer: 0,
      jbSlamTicks: 0,
      jbSlamTargetIdx: -1,
      jbSlamCastId: 0,
      jbVineTimer: 0,
      jbVineTargetX: 0,
      jbVineTargetY: 0,
      jbTreeTimer: 0,
      jbTreeStep: 0,
      jbTreeTargetIdx: -1,
      jbTreeCastId: 0,
      jbCounterTimer: 0,
      jbBleedTimer: 0,
      jbBleedDps: 0,
      spiderWebTrapTimer: 0,
      spiderWallPinTimer: 0,
      spiderSwingTimer: 0,
      spiderSwingAnchorX: 0,
      spiderSwingAnchorY: 0,
      spiderBarrageTimer: 0,
      spiderBuffTimer: 0,
      spiderMaxTimer: 0,
      spiderMaxStep: 0,
      spiderMaxTargetIdx: -1,
      spiderMaxCastId: 0,
      roundsWon: 0,
      damageDealt: 0,
      maxCombo: 0,
      critsLanded: 0,
      kills: 0,
      skillsUsed: 0,
      rageUsed: 0,
      blocksLanded: 0,
      dashesUsed: 0,
      platformsBroken: 0,
      timesHitTaken: 0,
      roundHitsTaken: 0,
      minHpPctThisMatch: 1,
      isDowned: false,
      downedTimer: 0,
      reviveProgress: 0,
      bossPhase: 1,
      isEnraged: false,
      raidMechanicScore: 0,
      raidSupportScore: 0,
      raidDeaths: 0,
      buffs: [],
    };
  }

  public start(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.serverTickTimer !== null) {
      clearTimeout(this.serverTickTimer);
      this.serverTickTimer = null;
    }
    this.destroyed = false;
    this.simAccum = 0;
    if (this.isHeadless) {
      this.lastTimestamp = performance.now();
      // Fixed 60Hz tick loop with NO catch-up bursts and NO min-dt inflation,
      // keeping simulation locked strictly at 1.0x real-time even under heavy Tower load.
      const FIXED_DT = 1 / 60;
      const TICK_MS = 1000 / 60;
      let nextDeadline = performance.now() + TICK_MS;
      const tick = () => {
        if (this.destroyed) return;
        const now = performance.now();
        const rawDt = (now - this.lastTimestamp) / 1000;
        this.lastTimestamp = now;
        const clampedDt = Number.isFinite(rawDt) ? Math.min(0.033, Math.max(0, rawDt)) : FIXED_DT;
        try {
          if (!this.paused) {
            this.simAccum += clampedDt;
            let stepped = false;
            // Strictly max 1 fixed step per server tick so hitches never emit 2x speed bursts
            if (this.simAccum >= FIXED_DT) {
              this.update(FIXED_DT);
              this.simAccum = Math.min(Math.max(0, this.simAccum - FIXED_DT), FIXED_DT * 0.5);
              stepped = true;
            }
            if (stepped && this.isOnlineHost && this.onHostSnapshot && !this.isMatchOver) {
              this.hostSnapshotAccum = 0;
              this.onHostSnapshot(this.exportNetSnapshot());
            }
          }
        } catch (err) {
          console.error('Server GameEngine tick recovered:', err);
        }
        if (this.destroyed) return;
        const after = performance.now();
        nextDeadline += TICK_MS;
        if (nextDeadline <= after + 2) {
          // Never schedule 1ms burst catch-up ticks that make the game feel fast-forwarded
          nextDeadline = after + TICK_MS;
        }
        this.serverTickTimer = setTimeout(tick, Math.max(2, nextDeadline - after));
      };
      this.serverTickTimer = setTimeout(tick, TICK_MS);
      return;
    }

    if (!this.isDemo) {
      window.addEventListener('keydown', this.input.handleKeyDown);
      window.addEventListener('keyup', this.input.handleKeyUp);
      window.addEventListener('blur', this.handleWindowBlur);
      soundEngine.playMusic(this.isBossFight ? 'boss' : 'battle');
    }
    this.emitHud();
    this.lastTimestamp = 0;
    this.avgFrameDt = 1 / 60;
    this.rafId = requestAnimationFrame(this.loop);
  }

  public stepDemo(dt: number, w: number, h: number): HudSnapshot {
    const tw = Math.max(320, w);
    const th = Math.max(240, h);
    if (this.canvas) {
      if (this.canvas.width !== tw) this.canvas.width = tw;
      if (this.canvas.height !== th) this.canvas.height = th;
    }
    const safeDt = Math.min(0.05, Math.max(0.001, dt));
    this.update(safeDt);
    this.render();
    return this.buildHudSnapshot();
  }

  public resetDemoMatch(mapId: string, p1CharId: string, p2CharId: string): void {
    this.config = {
      ...this.config,
      mapId,
      p1CharacterId: p1CharId,
      p2CharacterId: p2CharId,
    };
    this.map = getMapById(mapId);
    this.weather = this.pickWeather('random');
    this.currentRound = 1;
    this.timeRemaining = 90;
    this.matchElapsed = 0;
    this.roundIntroTimer = 1.0;
    this.roundEndTimer = 0;
    this.rageCutin = null;
    this.isMatchOver = false;
    this.matchResultApplied = false;
    this.zones = [];
    this.minions = [];
    this.pool.clearAll();
    this.botAi.reset();
    this.demoAiP1.reset();
    const p1Def = getCharacterById(p1CharId);
    const p2Def = getCharacterById(p2CharId);
    this.fighters = [
      this.createFighter(0, p1Def, [], this.map.worldWidth * 0.36),
      this.createFighter(1, p2Def, [], this.map.worldWidth * 0.64),
    ];
    this.fighters[1].facing = -1;
    this.resetStageHazards();
    this.camera.reset(this.map.worldWidth, this.map.groundY);
  }

  public configureSkillPreview(
    charId: string,
    slot: 0 | 1 | 2,
    isRage: boolean,
    mode: 'passive' | 'skill' | 'rage' = 'skill'
  ): void {
    this.isSkillPreview = true;
    this.previewMode = mode;
    this.previewCharId = charId;
    this.previewSlot = slot;
    this.previewRage = mode === 'rage' ? true : isRage;
    this.previewPhaseTriggered = false;
    this.previewLoopTimer =
      charId === 'chronos' && slot === 2 && mode === 'skill'
        ? 4.6
        : mode === 'rage'
          ? 3.9
          : mode === 'passive'
            ? 3.3
            : 2.9;

    this.map = getMapById('colosseum');
    this.weather = charId === 'volt' && mode === 'passive' ? 'rain' : 'sunny';
    this.currentRound = 1;
    this.timeRemaining = -1;
    this.roundIntroTimer = 0;
    this.roundEndTimer = 0;
    this.rageCutin = null;
    this.isMatchOver = false;
    this.matchResultApplied = false;
    this.zones = [];
    this.minions = [];
    this.pool.clearAll();
    this.hitStopTimer = 0;
    this.beamClash = null;
    this.screenFlashAlpha = 0;

    const p1Def = getCharacterById(charId);
    const dummyId =
      charId === 'volt' && mode === 'passive'
        ? 'doraemon'
        : charId === 'baoc'
          ? 'doraemon'
          : 'baoc';
    const p2Def = getCharacterById(dummyId);

    const p1X = this.map.worldWidth * 0.42;
    const isCloseSkill =
      mode === 'passive' ||
      (charId === 'steve' && slot === 1) ||
      (charId === 'bo_chien_binh' && slot === 2) ||
      (charId === 'pyra' && slot === 1) ||
      (charId === 'goku' && (slot === 0 || slot === 2)) ||
      (charId === 'mahoraga' && slot === 0) ||
      (charId === 'chef_bun_bo' && slot === 1) ||
      (charId === 'sukuna' && (slot === 0 || slot === 2)) ||
      (charId === 'megumi' && slot === 2);
    const p2X = p1X + (mode === 'passive' ? 140 : isCloseSkill ? 115 : 230);

    this.fighters = [
      this.createFighter(0, p1Def, [], p1X),
      this.createFighter(1, p2Def, [], p2X),
    ];
    this.fighters[0].facing = 1;
    this.fighters[1].facing = -1;
    this.fighters[1].maxHp = 9999;
    this.fighters[1].hp = 9999;
    this.fighters[1].delayedHp = 9999;

    if (this.previewRage && mode !== 'rage') {
      this.fighters[0].isRageActive = true;
      this.fighters[0].rageRemaining = charId === 'sukuna' ? 8.5 : 10;
      this.fighters[0].rage = 100;
    }

    this.resetStageHazards();
    this.camera.reset(this.map.worldWidth, this.map.groundY);
    this.camera.x = (p1X + p2X) * 0.5;
    this.camera.y = this.map.groundY - 90;
    this.camera.zoom = 1.05;

    if (mode === 'rage') {
      this.fighters[0].hp = Math.round(this.fighters[0].maxHp * 0.65);
      this.fighters[0].delayedHp = this.fighters[0].hp;
      this.activateRage(this.fighters[0]);
    } else if (mode === 'passive') {
      this.firePreviewPassiveShowcase();
    } else {
      this.firePreviewSkillShowcase();
    }
  }

  private firePreviewSkillShowcase(): void {
    const p1 = this.fighters[0];
    const p2 = this.fighters[1];
    p1.lastActionType = 'skill';
    if (this.previewCharId === 'bo_chien_binh' && this.previewSlot === 0 && this.previewRage) {
      this.fireBoMilkBeam(p1);
      return;
    }
    if (this.previewCharId === 'mahoraga' && this.previewSlot === 1) {
      this.pool.spawnFloatingText(p1.x, p1.y - 105, 'COPY: Pháo Không Khí!', '#FBBF24', true, 1.1);
      this.dispatchCharacterSkill(p1, p2, 'doraemon', 1, this.previewRage ? 1.35 : 1.05, ++this.skillCastSeq);
      return;
    }
    if (
      (this.previewCharId === 'doraemon' && this.previewSlot === 2) ||
      (this.previewCharId === 'kensei' && this.previewSlot === 0 && this.previewRage) ||
      (this.previewCharId === 'sukuna' && this.previewSlot === 2 && !this.previewRage)
    ) {
      this.dispatchCharacterSkill(p1, p2, this.previewCharId, this.previewSlot, 1.0, ++this.skillCastSeq);
      p2.x = p1.x + 70;
      p2.facing = -1;
      this.applyDamage(p2, p1, 60, 'basic', 'physical', -150, -60, false, 0, false);
      return;
    }
    if (this.previewCharId === 'chronos' && this.previewSlot === 0) {
      p1.hp = Math.round(p1.maxHp * 0.72);
      p1.history = [{ t: 0, x: p1.x - 120, y: p1.y, hp: p1.maxHp }];
    }
    if (this.previewCharId === 'goat' && this.previewSlot === 1) {
      p1.hp = Math.round(p1.maxHp * 0.62);
      p1.delayedHp = p1.hp;
      this.zones.push({
        id: this.nextUid('preview_grass'),
        ownerIndex: p2.index,
        kind: 'grass_trap',
        x: p1.x + 88,
        y: this.map.groundY,
        radius: 90,
        life: 6,
        maxLife: 6,
        tickTimer: 0,
        damagePerTick: 0,
        color: '#22C55E',
      });
    }
    if (this.previewCharId === 'xi_beo' && this.previewSlot === 2 && this.previewRage) {
      p1.hp = Math.round(p1.maxHp * 0.65);
      p1.delayedHp = p1.hp;
    }
    if (this.previewCharId === 'glacius' && this.previewSlot === 2 && !this.previewRage) {
      p1.hp = Math.round(p1.maxHp * 0.6);
      p1.delayedHp = p1.hp;
    }
    if (this.previewCharId === 'seraphina' && this.previewSlot === 1 && this.previewRage) {
      p1.hp = Math.round(p1.maxHp * 0.6);
      p1.delayedHp = p1.hp;
    }
    if (this.previewCharId === 'banana_guy' && this.previewSlot === 2 && this.previewRage) {
      this.dispatchCharacterSkill(p1, p2, 'banana_guy', 2, 1.0, ++this.skillCastSeq);
      p2.x = p1.x + 70;
      p2.facing = -1;
      this.applyDamage(p2, p1, 45, 'basic', 'physical', -150, -60, false, 0, false);
      return;
    }
    this.dispatchCharacterSkill(p1, p2, this.previewCharId, this.previewSlot, 1.0, ++this.skillCastSeq);
  }

  private firePreviewPassiveShowcase(): void {
    const p1 = this.fighters[0];
    const p2 = this.fighters[1];
    switch (this.previewCharId) {
      case 'megumi': {
        p1.megumiShadowTimer = 3.2;
        p1.y = this.map.groundY;
        p1.vx = 220;
        this.pool.spawnBurst(p1.x, p1.y - 12, 12, '#0F172A', 60, 190, 4, 9, 0.35, this.settings.graphicsQuality, 'smoke', 0);
        this.pool.spawnFloatingText(p1.x, p1.y - 96, 'ĐỘN BÓNG ĐỊA HẠ (7s)!', '#38BDF8', true, 1.15);
        break;
      }
      case 'sukuna': {
        // Dash forward -> Skill 2 triggers Grab + Continuous Slash!
        p1.x -= 80;
        p1.dashTimer = 0.16;
        p1.vx = 720;
        p1.sukunaDashComboTimer = 0.65;
        this.pool.spawnBurst(p1.x, p1.y - 35, 8, '#DC2626', 80, 220, 3, 6, 0.25, this.settings.graphicsQuality, 'smoke', 0);
        this.pool.spawnFloatingText(p1.x, p1.y - 102, 'DASH → SKILL 2!', '#F43F5E', true, 1.1);
        break;
      }
      case 'gojo': {
        // Below 10% HP -> Limitless Infinity 10s barrier activates and blocks attack!
        p1.hp = Math.max(1, Math.round(p1.maxHp * 0.08));
        p1.delayedHp = p1.hp;
        p2.x = p1.x + 72;
        break;
      }
      case 'steve': {
        p2.x = p1.x + 74;
        this.applyDamage(p2, p1, 45, 'bo_roar', 'physical', -120, -40, false, 1.2, false);
        break;
      }
      case 'mahoraga': {
        p1.adaptationCounts = { dora_cannon: 7 };
        p1.skillHitCounts = { dora_cannon: 4 };
        this.dispatchCharacterSkill(p2, p1, 'doraemon', 1, 0.5, ++this.skillCastSeq);
        break;
      }
      case 'bo_chien_binh': {
        p1.milkCharge = 1.6;
        break;
      }
      case 'chef_bun_bo': {
        p1.chiliHits = 4;
        p2.x = p1.x + 68;
        this.applyDamage(p1, p2, 42, 'basic', 'physical', 120, -80, false, 0.4, false);
        break;
      }
      case 'doraemon': {
        p1.hp = Math.round(p1.maxHp * 0.2);
        p1.delayedHp = p1.hp;
        this.pool.spawnFloatingText(p1.x, p1.y - 102, 'HP < 25%: +50% SKILL DMG!', '#EC4899', true, 1.1);
        this.dispatchCharacterSkill(p1, p2, 'doraemon', 1, 1.0, ++this.skillCastSeq);
        break;
      }
      case 'boomer': {
        p2.x = p1.x + 72;
        this.applyDamage(p2, p1, 55, 'basic', 'physical', -340, -180, false, 0, false);
        break;
      }
      case 'seraphina': {
        p1.vy = -p1.jumpForce;
        p1.grounded = false;
        this.pool.spawnFloatingText(p1.x, p1.y - 102, 'NHẢY + LƯỚT → BAY 2s!', '#FDE047', true, 1.08);
        break;
      }
      case 'graviton': {
        p1.vy = -p1.jumpForce;
        p1.vx = 180;
        p1.grounded = false;
        this.pool.spawnFloatingText(p1.x, p1.y - 102, 'TRỌNG LỰC NHẸ & NHẢY ĐÔI!', '#A855F7', true, 1.05);
        break;
      }
      case 'goku': {
        p1.hp = Math.round(p1.maxHp * 0.28);
        p1.delayedHp = p1.hp;
        p2.x = p1.x + 115;
        this.pool.spawnFloatingText(p1.x, p1.y - 102, 'MÁU CÀNG THẤP DAMAGE CÀNG TO!', '#F97316', true, 1.08);
        this.dispatchCharacterSkill(p1, p2, 'goku', 0, 1.0, ++this.skillCastSeq);
        break;
      }
      case 'xi_beo': {
        p1.hp = Math.round(p1.maxHp * 0.72);
        p1.delayedHp = p1.hp;
        p1.xiBeoFoodTimer = 0.25;
        this.pool.spawnFloatingText(p1.x, p1.y - 102, 'ĂN VẶT +10% HP!', '#F59E0B', true, 1.05);
        break;
      }
      case 'goat': {
        p1.hp = Math.round(p1.maxHp * 0.65);
        p1.delayedHp = p1.hp;
        p2.x = p1.x + 85;
        this.pool.spawnFloatingText(p1.x, p1.y - 102, 'HP <= 70%: +10% DMG & SPD!', '#22C55E', true, 1.05);
        this.dispatchCharacterSkill(p1, p2, 'goat', 2, 1.0, ++this.skillCastSeq);
        break;
      }
      case 'banana_guy': {
        p1.bananaPeelTimer = 0.25;
        p2.x = p1.x + 125;
        this.pool.spawnFloatingText(p1.x, p1.y - 102, 'ĐẶT VỎ CHUỐI (10s)!', '#FACC15', true, 1.08);
        break;
      }
      case 'binh_tubi': {
        p1.binhAnalyzeHits = 35;
        p1.vy = -p1.jumpForce;
        p1.grounded = false;
        this.pool.spawnFloatingText(p1.x, p1.y - 102, 'SIÊU NHẢY & PHÂN TÍCH 35/36!', '#38BDF8', true, 1.08);
        this.dispatchCharacterSkill(p2, p1, 'doraemon', 1, 0.45, ++this.skillCastSeq);
        break;
      }
      case 'ryu': {
        p2.x = p1.x + 150;
        this.pool.spawnFloatingText(p1.x, p1.y - 104, 'ĐỒNG HỒ QUÁ NHIỆT 0–100%!', '#EC4899', true, 1.08);
        this.dispatchCharacterSkill(p1, p2, 'ryu', 0, 1.0, ++this.skillCastSeq);
        break;
      }
      default: {
        p2.x = p1.x + 82;
        this.dispatchCharacterSkill(p1, p2, this.previewCharId, 0, 1.0, ++this.skillCastSeq);
        break;
      }
    }
  }

  private firePreviewRageFollowup(): void {
    const p1 = this.fighters[0];
    const p2 = this.fighters[1];
    if (this.previewCharId === 'gojo') {
      p1.vx = 680;
      return;
    }
    if (this.previewCharId === 'sukuna') {
      this.dispatchCharacterSkill(p1, p2, 'sukuna', 0, 1.0, ++this.skillCastSeq);
      return;
    }
    if (this.previewCharId === 'megumi') {
      this.dispatchCharacterSkill(p1, p2, 'megumi', 0, 1.0, ++this.skillCastSeq);
      return;
    }
    if (this.previewCharId === 'bo_chien_binh') {
      this.fireBoMilkBeam(p1);
      return;
    }
    if (this.previewCharId === 'banana_guy') {
      this.dispatchCharacterSkill(p1, p2, 'banana_guy', 0, 1.0, ++this.skillCastSeq);
      return;
    }
    if (this.previewCharId === 'binh_tubi') {
      this.dispatchCharacterSkill(p1, p2, 'binh_tubi', 0, 1.0, ++this.skillCastSeq);
      return;
    }
    this.dispatchCharacterSkill(p1, p2, this.previewCharId, 0, 1.0, ++this.skillCastSeq);
  }

  public stepSkillPreview(dt: number, w: number, h: number): void {
    if (!this.isSkillPreview) return;
    const tw = Math.max(320, w);
    const th = Math.max(240, h);
    if (this.canvas) {
      if (this.canvas.width !== tw) this.canvas.width = tw;
      if (this.canvas.height !== th) this.canvas.height = th;
    }
    const safeDt = Math.min(0.05, Math.max(0.001, dt));

    this.globalTime += safeDt;
    this.screenFlashAlpha = Math.max(0, this.screenFlashAlpha - safeDt * 2.4);

    if (this.rageCutin) {
      this.rageCutin.timer -= safeDt;
      if (this.rageCutin.timer <= 0) {
        this.rageCutin = null;
        this.firePreviewRageFollowup();
      }
      this.render();
      return;
    }

    this.previewLoopTimer -= safeDt;
    if (this.previewLoopTimer <= 0) {
      this.configureSkillPreview(this.previewCharId, this.previewSlot, this.previewRage, this.previewMode);
      this.render();
      return;
    }

    const p1 = this.fighters[0];
    const p2 = this.fighters[1];
    p2.hp = 9999;
    p2.delayedHp = 9999;

    const p1Inp = this.input.getPlayerInput(0);
    const p2Inp = this.input.getPlayerInput(1);

    if (this.previewMode === 'passive') {
      if (this.previewCharId === 'megumi') {
        if (p1.megumiShadowTimer > 0) {
          p1Inp.right = p1.x < p2.x + 110;
        }
        if (!this.previewPhaseTriggered && Math.abs(p1.x - p2.x) < 62) {
          this.previewPhaseTriggered = true;
          this.dispatchCharacterSkill(p2, p1, 'baoc', 1, 1.0, ++this.skillCastSeq);
        }
      } else if (this.previewCharId === 'sukuna' && !this.previewPhaseTriggered && p1.dashTimer <= 0) {
        this.previewPhaseTriggered = true;
        this.dispatchCharacterSkill(p1, p2, 'sukuna', 1, 1.0, ++this.skillCastSeq);
      } else if (this.previewCharId === 'gojo' && !this.previewPhaseTriggered && p1.infinityTimer > 0) {
        this.previewPhaseTriggered = true;
        this.applyDamage(p2, p1, 80, 'basic', 'physical', -180, -60, false, 0, false);
      } else if (this.previewCharId === 'bo_chien_binh' && !this.previewPhaseTriggered) {
        p1Inp.skill1 = true;
        if (p1.activeBeam) this.previewPhaseTriggered = true;
      } else if (this.previewCharId === 'graviton' && !this.previewPhaseTriggered && p1.vy > 40) {
        this.previewPhaseTriggered = true;
        p1.vy = -p1.jumpForce;
      } else if (this.previewCharId === 'banana_guy') {
        const peel = this.zones.find((z) => z.kind === 'banana_peel');
        if (peel && Math.abs(p2.x - peel.x) > 8) {
          p2Inp.left = p2.x > peel.x;
          p2Inp.right = p2.x < peel.x;
        }
      } else if (this.previewCharId === 'binh_tubi' && !this.previewPhaseTriggered && p1.binhAnalyzeHits >= 36 && this.previewLoopTimer < 1.9) {
        this.previewPhaseTriggered = true;
        this.dispatchCharacterSkill(p2, p1, 'doraemon', 1, 0.75, ++this.skillCastSeq);
      } else if (this.previewCharId === 'seraphina') {
        p1Inp.justPressed.dash = false;
        p1Inp.right = false;
        p1Inp.up = false;
        if (!this.previewPhaseTriggered && !p1.grounded && p1.vy > -180) {
          this.previewPhaseTriggered = true;
          p1Inp.justPressed.dash = true;
        } else if (p1.flyTimer > 0) {
          p1Inp.right = p1.x < p2.x - 40;
          p1Inp.up = p1.y > this.map.groundY - 120;
        }
      }
    } else if (this.previewMode === 'rage') {
      if (this.previewCharId === 'gojo' && p2.hp > 0) {
        p1Inp.right = p1.x < p2.x - 10;
        p1Inp.left = p1.x > p2.x + 10;
      } else if (this.previewCharId === 'sukuna' && !this.previewPhaseTriggered && this.previewLoopTimer < 1.3) {
        this.previewPhaseTriggered = true;
        this.dispatchCharacterSkill(p1, p2, 'sukuna', 1, 1.0, ++this.skillCastSeq);
      } else if (this.previewCharId === 'banana_guy' && !this.previewPhaseTriggered && this.previewLoopTimer < 1.4) {
        this.previewPhaseTriggered = true;
        this.dispatchCharacterSkill(p1, p2, 'banana_guy', 1, 1.0, ++this.skillCastSeq);
      } else if (this.previewCharId === 'seraphina') {
        p1Inp.right = p1.flyTimer > 0 && p1.x < p2.x - 30;
        p1Inp.up = p1.flyTimer > 0 && p1.y > this.map.groundY - 140;
      }
    } else if (
      this.previewCharId === 'binh_tubi' &&
      this.previewSlot === 0 &&
      !this.previewRage &&
      !this.previewPhaseTriggered &&
      this.previewLoopTimer < 2.25 &&
      !p1.grounded
    ) {
      this.previewPhaseTriggered = true;
      this.dispatchCharacterSkill(p1, p2, 'binh_tubi', 1, 1.0, ++this.skillCastSeq);
    } else if (
      (this.previewCharId === 'steve' && this.previewSlot === 1) ||
      (this.previewCharId === 'boomer' && this.previewSlot === 1)
    ) {
      // Keep dummy mostly still, or step toward Steve's 3-block tower / Boomer mine so viewer sees contact damage!
      const targetZone = this.zones.find((z) => z.kind === 'steve_block' || z.kind === 'mine');
      if (targetZone && Math.abs(p2.x - targetZone.x) > 12) {
        p2Inp.left = p2.x > targetZone.x;
        p2Inp.right = p2.x < targetZone.x;
      }
    }

    this.updateStageHazards(safeDt);
    this.updateFighter(safeDt, p1, p2, p1Inp);
    if (this.previewCharId === 'seraphina') {
      p1Inp.justPressed.dash = false;
      p1Inp.right = false;
      p1Inp.up = false;
    }
    this.updateFighter(safeDt, p2, p1, p2Inp);
    this.resolveFighterAttacks(safeDt);
    this.updateMinions(safeDt);
    this.updateZones(safeDt);
    this.updateProjectiles(safeDt);
    this.pool.update(safeDt);
    this.updateCamera(safeDt);
    this.render();
  }

  public destroy(): void {
    this.destroyed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.serverTickTimer !== null) {
      clearTimeout(this.serverTickTimer);
      this.serverTickTimer = null;
    }
    if (!this.isHeadless && typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.input.handleKeyDown);
      window.removeEventListener('keyup', this.input.handleKeyUp);
      window.removeEventListener('blur', this.handleWindowBlur);
    }
  }

  private handleWindowBlur = (): void => {
    this.input.clearKeys();
  };

  public setPaused(p: boolean): void {
    this.paused = p;
    if (p) {
      this.input.clearKeys();
    } else {
      this.lastTimestamp = 0;
      this.simAccum = 0;
    }
  }

  public updateSettings(newSettings: GameSettings): void {
    this.settings = newSettings;
    this.input.updateBindings(newSettings.p1Keys, newSettings.p2Keys);
  }

  public setVirtualInput(player: 0 | 1, action: ControlAction, pressed: boolean): void {
    this.input.setVirtualAction(player, action, pressed);
  }

  public clearInputs(): void {
    this.input.clearKeys();
  }

  public setOnLocalInputChanged(cb?: () => void): void {
    this.input.setOnLocalInputChanged(cb);
  }

  public setOnHostSnapshot(cb?: (snap: NetBattleSnapshot) => void): void {
    this.onHostSnapshot = cb;
  }

  public setCompactMobileView(enabled: boolean): void {
    this.compactMobileView = enabled;
  }

  /**
   * Vị trí các nhân vật trên canvas (chuẩn hóa 0..1) — HUD dùng để tự mờ
   * khi có nhân vật đi vào vùng bị bảng điểm che.
   */
  public getFighterScreenBoxes(): { x: number; yTop: number; yBottom: number }[] {
    const canvas = this.canvas;
    if (!canvas || canvas.width <= 0 || canvas.height <= 0) return [];
    const w = canvas.width;
    const h = canvas.height;
    const zoom = this.camera.zoom;
    const out: { x: number; yTop: number; yBottom: number }[] = [];
    for (const f of this.fighters) {
      const feet = h * 0.5 + (f.y - this.camera.y) * zoom;
      const head = feet - (f.height || 88) * zoom;
      out.push({ x: (w * 0.5 + (f.x - this.camera.x) * zoom) / w, yTop: head / h, yBottom: feet / h });
    }
    return out;
  }

  public resetPracticeDummy(): void {
    if (this.config.mode !== 'practice') return;
    const d = this.fighters[1];
    if (!d) return;
    d.x = this.map.worldWidth * 0.64;
    d.y = this.map.groundY;
    d.vx = 0;
    d.vy = 0;
    d.facing = -1;
    d.hp = d.maxHp;
    d.delayedHp = d.maxHp;
    d.stunTimer = 0;
    d.rootTimer = 0;
    d.slowTimer = 0;
    d.burnTimer = 0;
    d.poisonTimer = 0;
    d.sleepTimer = 0;
    d.freezeTimer = 0;
    d.timeStopTimer = 0;
    d.antiHealTimer = 0;
    d.antiHealFactor = 0;
    d.juggleHitsTaken = 0;
    d.actionLockTimer = 0;
    this.pool.spawnBurst(d.x, d.y - 44, 10, '#38BDF8', 60, 180, 3, 6, 0.35, this.settings.graphicsQuality, 'ring', 0);
    this.pool.spawnFloatingText(d.x, d.y - 102, 'RESET DUMMY (4000 HP)!', '#38BDF8', false, 1.05);
    this.emitHud();
  }

  public fillPracticeRage(): void {
    if (this.config.mode !== 'practice') return;
    const p1 = this.fighters[0];
    if (!p1) return;
    p1.rage = 100;
    p1.skillCooldowns = [0, 0, 0];
    p1.dashCooldown = 0;
    p1.boBeamLockTimer = 0;
    p1.bananaBodyMissing = false;
    p1.bananaBunchDepleted = false;
    p1.megumiShadowCooldown = 0;
    this.playSfx('heal');
    this.pool.spawnBurst(p1.x, p1.y - 44, 12, '#FACC15', 70, 200, 3, 6, 0.38, this.settings.graphicsQuality, 'spark', -20);
    this.pool.spawnFloatingText(p1.x, p1.y - 102, 'MAX NỘ & 0 CD!', '#FACC15', true, 1.08);
    this.emitHud();
  }

  public setTrainingOptions(patch: Partial<TrainingOptions>): void {
    if (this.config.mode !== 'practice') return;
    this.trainingOptions = { ...this.trainingOptions, ...patch };
    this.emitHud();
  }

  public getTrainingOptions(): TrainingOptions {
    return { ...this.trainingOptions };
  }

  public resetPracticePositions(): void {
    if (this.config.mode !== 'practice') return;
    const p1 = this.fighters[0];
    const d = this.fighters[1];
    if (p1) {
      p1.x = this.map.worldWidth * 0.36;
      p1.y = this.map.groundY;
      p1.vx = 0;
      p1.vy = 0;
      p1.facing = 1;
      p1.stunTimer = 0;
      p1.rootTimer = 0;
      p1.freezeTimer = 0;
      p1.timeStopTimer = 0;
      p1.actionLockTimer = 0;
    }
    if (d) {
      d.x = this.map.worldWidth * 0.64;
      d.y = this.map.groundY;
      d.vx = 0;
      d.vy = 0;
      d.facing = -1;
      d.stunTimer = 0;
      d.rootTimer = 0;
      d.freezeTimer = 0;
      d.timeStopTimer = 0;
      d.actionLockTimer = 0;
    }
    this.emitHud();
  }

  public setLocalInputSeq(seq: number, rttMs?: number | null): void {
    if (seq > this.lastLocalInputSeq) {
      this.lastLocalInputSeq = seq;
    }
    if (typeof rttMs === 'number' && Number.isFinite(rttMs)) {
      this.localRttMs = Math.max(0, Math.round(rttMs));
    }
  }

  public setLocalRttMs(rttMs: number | null | undefined): void {
    if (typeof rttMs === 'number' && Number.isFinite(rttMs)) {
      this.localRttMs = Math.max(0, Math.round(rttMs));
    }
  }

  public setOnLocalInputTick(
    cb?: (
      seq: number,
      actions: RemoteInputFlags,
      doubleTapDashDir: -1 | 0 | 1,
      isHeartbeat: boolean
    ) => void
  ): void {
    this.onLocalInputTick = cb;
  }

  private buildPhysicsEnv(): SharedPhysicsEnv {
    return {
      map: this.map,
      weather: this.weather,
      weatherEffectsEnabled: this.config.weatherEffectsEnabled,
      globalTime: this.globalTime,
      platformBrokenTimers: this.platformBrokenTimers,
      vineStates: this.vineStates,
    };
  }

  /** Plays a finisher effect on the arena (available to both winner & loser online). */
  public triggerOnlineFinisherById(
    victoryEffectId: string | null | undefined,
    preferredVictimIndex?: number
  ): void {
    if (this.isHeadless || this.isDemo || this.isSkillPreview) return;
    let victim: FighterEntity | undefined;
    if (typeof preferredVictimIndex === 'number' && this.fighters[preferredVictimIndex]) {
      victim = this.fighters[preferredVictimIndex];
    } else {
      victim = this.fighters.find((f) => f.hp <= 0) || this.fighters[1] || this.fighters[0];
    }
    if (!victim) return;
    const payload = resolveFinisherFromCosmetic(victoryEffectId, victim.x, victim.y, victim.index);
    if (!payload) return;
    this.finisherFx = instantiateFinisherFx(payload);
    this.playSfx(`finisher:${payload.kind}`);
  }

  private loop = (timestamp: number): void => {
    if (this.destroyed) return;
    if (document.hidden) {
      this.lastTimestamp = 0;
      this.simAccum = 0;
      this.rafId = requestAnimationFrame(this.loop);
      return;
    }
    if (this.lastTimestamp <= 0) {
      this.lastTimestamp = timestamp;
      this.simAccum = 0;
      this.rafId = requestAnimationFrame(this.loop);
      return;
    }
    const rawDt = (timestamp - this.lastTimestamp) / 1000;
    this.lastTimestamp = timestamp;
    if (!Number.isFinite(rawDt) || rawDt < 0 || rawDt > 0.25) {
      this.simAccum = 0;
      this.rafId = requestAnimationFrame(this.loop);
      return;
    }
    const FIXED_DT = 1 / 60;
    this.avgFrameDt = this.avgFrameDt * 0.9 + Math.min(0.05, Math.max(0.004, rawDt)) * 0.1;

    try {
      if (!this.paused) {
        if (this.isOnlineGuest) {
          const dt = Math.min(0.025, Math.max(0.001, rawDt));
          this.update(dt);
        } else {
          // Fixed 60Hz timestep: only step twice on genuine steady ~30fps displays,
          // never burst 2x speed on momentary hitches at 60Hz+!
          const maxSteps = this.avgFrameDt > 0.026 ? 2 : 1;
          const clampedDt = Math.min(maxSteps === 2 ? 0.04 : 0.025, rawDt);
          this.simAccum += clampedDt;
          let steps = 0;
          while (this.simAccum >= FIXED_DT && steps < maxSteps) {
            this.update(FIXED_DT);
            this.simAccum -= FIXED_DT;
            steps += 1;
          }
          if (this.simAccum > FIXED_DT) {
            this.simAccum = maxSteps === 1 ? 0 : FIXED_DT * 0.25;
          }
          if (steps > 0 && this.isOnlineHost && this.onHostSnapshot && !this.isMatchOver) {
            this.hostSnapshotAccum = 0;
            this.onHostSnapshot(this.exportNetSnapshot());
          }
        }
      }
      this.render();
    } catch (err) {
      console.error('GameEngine frame recovered:', err);
    }

    if (!this.destroyed) {
      this.rafId = requestAnimationFrame(this.loop);
    }
  };

  public setRemoteInput(packet: RemoteInputPacket): void {
    if (!this.isOnlineHost) return;
    const idx = typeof packet.fighterIndex === 'number' ? packet.fighterIndex : 1;
    if (idx < 0 || idx >= this.fighters.length) return;
    this.input.setRemoteFighterInput(idx, packet);
  }

  public exportLocalInput(): {
    actions: RemoteInputFlags;
    doubleTapDashDir: -1 | 0 | 1;
  } {
    return this.input.exportLocalActions(0);
  }

  public applyAuthoritativeMatchResult(result: MatchResult): void {
    if (!this.isOnlineGuest || this.matchResultApplied) return;
    this.matchResultApplied = true;
    this.isMatchOver = true;
    const localIdx = this.config.localPlayerIndex ?? 1;
    const localTeam: 0 | 1 = this.config.teamFighters?.[localIdx]?.team ?? 1;
    const winTeam: 0 | 1 | 'draw' =
      result.winnerTeam ?? (result.winner === 'p1' ? 0 : result.winner === 'p2' ? 1 : 'draw');
    soundEngine.playMusic('none');
    if (winTeam !== 'draw') {
      const cheer = this.config.mode === 'online_spectator' || winTeam === localTeam;
      soundEngine.playSfx(cheer ? 'victory' : 'defeat');
    }
    const highlights =
      result.highlights && result.highlights.length > 0
        ? result.highlights
        : this.comboRecorder.finalize(this.globalTime, this.map.id);
    const koHighlight =
      result.koHighlight ??
      this.comboRecorder.buildNearKoClip(this.globalTime, this.map.id) ??
      undefined;
    let nextResult: MatchResult = {
      ...result,
      highlights: highlights.length > 0 ? highlights : undefined,
      koHighlight,
    };
    if (
      Array.isArray(result.raidContributions) &&
      result.raidContributions.length > 0 &&
      result.onlineVariant === 'raid_boss'
    ) {
      const localEntry =
        result.raidContributions.find((c) => c.fighterIndex === localIdx) ||
        result.raidContributions[0];
      if (localEntry) {
        const sharePct = Math.round(localEntry.shareRatio * 100);
        const entryTickets = Math.max(0, Math.floor(localEntry.ticketsAwarded ?? 0));
        nextResult = {
          ...nextResult,
          coinsEarned: localEntry.coinsAwarded,
          ticketsEarned: entryTickets,
          coinBreakdown: [
            {
              label: `Thưởng Raid Boss Co-op (${sharePct}% sát thương, trần 4.000 Xu)`,
              amount: localEntry.coinsAwarded,
            },
          ],
        };
      }
    } else if (
      this.config.mode !== 'online_spectator' &&
      result.onlineVariant !== 'raid_boss' &&
      result.durationSeconds >= 3
    ) {
      const won = winTeam !== 'draw' && winTeam === localTeam;
      const onlineTickets = won
        ? RANK_BALANCE.ONLINE_WIN_TICKETS
        : RANK_BALANCE.ONLINE_LOSS_TICKETS;
      nextResult = {
        ...nextResult,
        ticketsEarned: onlineTickets,
        coinBreakdown: [
          {
            label: won
              ? 'Đấu Online (Không thưởng Vé Gacha — vé chỉ nhận khi đánh Boss)'
              : 'Đấu Online (Không thưởng Vé Gacha — vé chỉ nhận khi đánh Boss)',
            amount: 0,
          },
        ],
      };
    }
    this.emitHud();
    this.onMatchComplete(nextResult);
  }

  private serializeNetFighters(): NetFighterState[] {
    const r1 = (n: number) => Math.round(n * 10) / 10;
    const r2 = (n: number) => Math.round(n * 100) / 100;
    const findSkillNameById = (id: string, opp: FighterEntity | undefined): string => {
      if (opp) {
        const direct = opp.def.skills.find((s) => s.id === id);
        if (direct) return direct.name;
      }
      for (const c of CHARACTERS) {
        const found = c.skills.find((s) => s.id === id);
        if (found) return found.name;
      }
      return id;
    };

    return this.fighters.map((f) => {
      const opp = this.getNearestEnemy(f);
      return {
        index: f.index,
        team: f.team,
        playerName: f.playerName,
        id: f.def.id,
        skinId: f.skinId ?? null,
        isDowned: f.isDowned,
        downedTimer: r2(f.downedTimer),
        reviveProgress: r2(f.reviveProgress),
        bossPhase: f.bossPhase,
        isEnraged: f.isEnraged,
        x: r1(f.x),
        y: r1(f.y),
        vx: Math.round(f.vx),
        vy: Math.round(f.vy),
        facing: f.facing,
        grounded: f.grounded,
        hp: r1(f.hp),
        maxHp: Math.round(f.maxHp),
        delayedHp: r1(f.delayedHp),
        rage: r1(f.rage),
        isRageActive: f.isRageActive,
        rageRemaining: r2(f.rageRemaining),
        animState: f.animState,
        animTime: r2(f.animTime),
        actionLockTimer: r2(f.actionLockTimer),
        hitFlashTimer: r2(f.hitFlashTimer),
        squashX: r2(f.squashX),
        squashY: r2(f.squashY),
        attackStep: f.attackStep,
        activeHitbox: {
          active: f.activeHitbox.active,
          offsetX: r1(f.activeHitbox.offsetX),
          offsetY: r1(f.activeHitbox.offsetY),
          w: r1(f.activeHitbox.w),
          h: r1(f.activeHitbox.h),
          skillId: f.activeHitbox.skillId,
          isHeavy: f.activeHitbox.isHeavy,
        },
        skillCooldowns: [r2(f.skillCooldowns[0]), r2(f.skillCooldowns[1]), r2(f.skillCooldowns[2])],
        skillMaxCooldowns: [
          r2(f.skillMaxCooldowns[0]),
          r2(f.skillMaxCooldowns[1]),
          r2(f.skillMaxCooldowns[2]),
        ],
        dashCooldown: r2(f.dashCooldown),
        comboCount: f.comboCount,
        comboMultiplier: r2(f.comboMultiplier),
        isBlocking: f.isBlocking,
        invulnTimer: r2(f.invulnTimer),
        stunTimer: r2(f.stunTimer),
        rootTimer: r2(f.rootTimer),
        slowTimer: r2(f.slowTimer),
        burnTimer: r2(f.burnTimer),
        poisonTimer: r2(f.poisonTimer),
        sleepTimer: r2(f.sleepTimer),
        sleepNoHeal: f.sleepNoHeal,
        freezeTimer: r2(f.freezeTimer),
        timeStopTimer: r2(f.timeStopTimer),
        tankerTimer: r2(f.tankerTimer),
        reflectTimer: r2(f.reflectTimer),
        parryTimer: r2(f.parryTimer),
        invisTimer: r2(f.invisTimer),
        infinityTimer: r2(f.infinityTimer),
        sukunaCounterTimer: r2(f.sukunaCounterTimer),
        sukunaBarrageKind: f.sukunaBarrageKind,
        megumiShadowTimer: r2(f.megumiShadowTimer),
        attachedVineId: f.attachedVineId,
        vineAngle: r2(f.vineAngle),
        wallClingSide: f.wallClingSide,
        wallStamina: r2(f.wallStamina),
        lmsTimer: r2(f.lmsTimer),
        chiliTimer: r2(f.chiliTimer),
        rollingTimer: r2(f.rollingTimer),
        milkCharge: r2(f.milkCharge),
        antiHealTimer: r2(f.antiHealTimer),
        antiHealFactor: r2(f.antiHealFactor),
        bossWeakenTimer: r2(f.bossWeakenTimer),
        bossSlayerTimer: r2(f.bossSlayerTimer),
        bananaBodyMissing: f.bananaBodyMissing,
        bananaBowTimer: r2(f.bananaBowTimer),
        bananaBallTimer: r2(f.bananaBallTimer),
        greenBananaTimer: r2(f.greenBananaTimer),
        bananaBunchActive: f.bananaBunchActive,
        bananaBunchDepleted: f.bananaBunchDepleted,
        bananaPeelArmorTimer: r2(f.bananaPeelArmorTimer),
        binhAnalyzeHits: f.binhAnalyzeHits,
        binhReflectedSkillName: f.binhReflectedSkillName,
        flyTimer: r2(f.flyTimer),
        hanaHealAuraTimer: r2(f.hanaHealAuraTimer),
        kashimoOrbTimer: r2(f.kashimoOrbTimer),
        kashimoOrbTargetX: Math.round(f.kashimoOrbTargetX),
        kashimoOrbTargetY: Math.round(f.kashimoOrbTargetY),
        kashimoStormTimer: r2(f.kashimoStormTimer),
        modelSwapId: f.modelSwapId ?? null,
        ryuHeat: Math.round(f.ryuHeat),
        ryuOverheated: f.ryuOverheated,
        ryuCombTimer: r2(f.ryuCombTimer),
        ryuNicePoseTimer: r2(f.ryuNicePoseTimer),
        ryuGraniteChargeTimer: f.ryuGraniteCharging ? r2(f.ryuGraniteHoldTimer) : 0,
        ryuUnsatisfiedTimer: r2(f.ryuUnsatisfiedTimer),
        ryuRageBeamTimer: r2(f.ryuRageBeamTimer),
        hakariShutterTimer: r2(f.hakariShutterTimer),
        hakariClampTimer: r2(f.hakariClampTimer),
        hakariClampBehindDir: f.hakariClampBehindDir,
        hakariPunchFxTimer: r2(f.hakariPunchFxTimer),
        hakariKickTimer: r2(f.hakariKickTimer),
        hakariJackpotTimer: r2(f.hakariJackpotTimer),
        luffyGear4Timer: r2(f.luffyGear4Timer),
        luffyStretchTimer: r2(f.luffyStretchTimer),
        luffyStretchTargetX: Math.round(f.luffyStretchTargetX),
        luffyStretchTargetY: Math.round(f.luffyStretchTargetY),
        luffyGatlingTimer: r2(f.luffyGatlingTimer),
        luffyBoltCatchTimer: r2(f.luffyBoltCatchTimer),
        luffyGiantPunchTimer: r2(f.luffyGiantPunchTimer),
        luffyWallSlamTimer: r2(f.luffyWallSlamTimer),
        aceEnteiTimer: r2(f.aceEnteiTimer),
        aceComboTimer: r2(f.aceComboTimer),
        aceBreathTimer: r2(f.aceBreathTimer),
        burstUsedThisRound: f.burstUsedThisRound,
        burstFxTimer: r2(f.burstFxTimer),
        jbSlashTimer: r2(f.jbSlashTimer),
        jbSlamTimer: r2(f.jbSlamTimer),
        jbVineTimer: r2(f.jbVineTimer),
        jbVineTargetX: Math.round(f.jbVineTargetX),
        jbVineTargetY: Math.round(f.jbVineTargetY),
        jbTreeTimer: r2(f.jbTreeTimer),
        jbCounterTimer: r2(f.jbCounterTimer),
        spiderWebTrapTimer: r2(f.spiderWebTrapTimer),
        spiderWallPinTimer: r2(f.spiderWallPinTimer),
        spiderSwingTimer: r2(f.spiderSwingTimer),
        spiderSwingAnchorX: Math.round(f.spiderSwingAnchorX),
        spiderSwingAnchorY: Math.round(f.spiderSwingAnchorY),
        spiderBarrageTimer: r2(f.spiderBarrageTimer),
        spiderBuffTimer: r2(f.spiderBuffTimer),
        spiderMaxTimer: r2(f.spiderMaxTimer),
        strangeIllusion:
          f.strangeIllusionTimer > 0
            ? {
                timer: r2(f.strangeIllusionTimer),
                centerX: Math.round(f.strangeIllusionCenterX),
                centerY: Math.round(f.strangeIllusionCenterY),
                teleportStep: f.strangeIllusionTeleportStep,
              }
            : null,
        activeBeam: f.activeBeam
          ? {
              timer: r2(f.activeBeam.timer),
              maxTimer: r2(f.activeBeam.maxTimer),
              dir: f.activeBeam.dir,
              length: Math.round(f.activeBeam.length),
              thickness: Math.round(f.activeBeam.thickness),
              color: f.activeBeam.color,
              skillId: f.activeBeam.skillId,
              mode: f.activeBeam.mode,
              aimAngle: f.activeBeam.aimAngle !== undefined ? r2(f.activeBeam.aimAngle) : undefined,
            }
          : null,
        copiedSkillName: f.copiedSkill ? f.copiedSkill.name : null,
        copyReadySkills: f.copyableSkills.map((s) => s.name),
        copyLockedThisRound: f.copyLockedThisRound,
        adaptedSkillNames: Array.from(f.adaptedSkills).map((id) => findSkillNameById(id, opp)),
        roundsWon: f.roundsWon,
        damageDealt: Math.round(f.damageDealt),
        maxCombo: f.maxCombo,
        critsLanded: f.critsLanded,
        kills: f.kills,
        skillsUsed: f.skillsUsed,
        buffs: f.buffs,
        juggleHitsTaken: f.juggleHitsTaken,
        jumpsUsed: f.jumpsUsed,
        dashTimer: r2(f.dashTimer),
        dropThroughTimer: r2(f.dropThroughTimer),
        vineAngularVel: r2(f.vineAngularVel ?? 0),
        wallCooldown: r2(f.wallCooldown),
      };
    });
  }

  private buildReplayFrame(events: NetCombatEvent[]): ReplayFrame {
    const r1 = (n: number) => Math.round(n * 10) / 10;
    const r2 = (n: number) => Math.round(n * 100) / 100;
    return {
      t: 0,
      globalTime: Math.round(this.globalTime * 1000) / 1000,
      weather: this.weather,
      roundIntroTimer: r2(this.roundIntroTimer),
      roundEndTimer: r2(this.roundEndTimer),
      currentRound: this.currentRound,
      totalRounds: this.config.totalRounds,
      timeRemaining: r1(this.timeRemaining),
      rageCutin: this.rageCutin ? { ...this.rageCutin, timer: r2(this.rageCutin.timer) } : null,
      fighters: this.serializeNetFighters(),
      projectiles: this.pool.projectiles
        .filter((pr) => pr.active)
        .map((pr) => ({
          id: pr.id,
          ownerIndex: pr.ownerIndex,
          kind: pr.kind,
          x: r1(pr.x),
          y: r1(pr.y),
          vx: Math.round(pr.vx),
          vy: Math.round(pr.vy),
          radius: r1(pr.radius),
          color: pr.color,
          angle: r2(pr.angle),
        })),
      zones: this.zones.map((z) => ({
        id: z.id,
        ownerIndex: z.ownerIndex,
        kind: z.kind,
        x: r1(z.x),
        y: r1(z.y),
        radius: r1(z.radius),
        life: r2(z.life),
        maxLife: r2(z.maxLife),
        color: z.color,
        isUltimate: z.isUltimate,
      })),
      minions: this.minions.map((m) => ({
        id: m.id,
        ownerIndex: m.ownerIndex,
        kind: m.kind,
        x: r1(m.x),
        y: r1(m.y),
        hp: r1(m.hp),
        maxHp: Math.round(m.maxHp),
        facing: m.facing,
        color: m.color,
        stunTimer: r2(m.stunTimer ?? 0),
        rootTimer: r2(m.rootTimer ?? 0),
        burnTimer: r2(m.burnTimer ?? 0),
        freezeTimer: r2(m.freezeTimer ?? 0),
        timeStopTimer: r2(m.timeStopTimer ?? 0),
        hitFlashTimer: r2(m.hitFlashTimer ?? 0),
        squashX: r2(m.squashX ?? 1),
        squashY: r2(m.squashY ?? 1),
      })),
      brokenPlatforms: this.platformBrokenTimers.map((t) => r2(t)),
      vineAngles: this.vineStates.map((v) => Math.round(v.angle * 1000) / 1000),
      events,
    };
  }

  private recordReplaySample(): void {
    if (this.isDemo || this.isSkillPreview || this.isOnlineGuest || this.isHeadless || this.config.mode === 'practice') return;
    const events = this.pendingReplayEvents.splice(0, this.pendingReplayEvents.length);
    const frame = this.buildReplayFrame(events);
    this.comboRecorder.recordFrame(frame, this.map.id);
  }

  private compactNetFighterForWire(nf: NetFighterState): NetFighterState {
    const out: NetFighterState = {
      index: nf.index,
      team: nf.team,
      playerName: nf.playerName,
      id: nf.id,
      x: nf.x,
      y: nf.y,
      vx: nf.vx,
      vy: nf.vy,
      facing: nf.facing,
      grounded: nf.grounded,
      hp: nf.hp,
      maxHp: nf.maxHp,
      delayedHp: nf.delayedHp,
      rage: nf.rage,
      isRageActive: nf.isRageActive,
      rageRemaining: nf.rageRemaining,
      animState: nf.animState,
      animTime: nf.animTime,
      actionLockTimer: nf.actionLockTimer,
      hitFlashTimer: nf.hitFlashTimer,
      squashX: nf.squashX,
      squashY: nf.squashY,
      attackStep: nf.attackStep,
      skillCooldowns: nf.skillCooldowns,
      skillMaxCooldowns: nf.skillMaxCooldowns,
      dashCooldown: nf.dashCooldown,
      comboCount: nf.comboCount,
      comboMultiplier: nf.comboMultiplier,
      roundsWon: nf.roundsWon,
      damageDealt: nf.damageDealt,
      maxCombo: nf.maxCombo,
      critsLanded: nf.critsLanded,
      kills: nf.kills,
      skillsUsed: nf.skillsUsed,
    };
    if (nf.skinId) out.skinId = nf.skinId;
    if (nf.isDowned) out.isDowned = true;
    if (nf.downedTimer) out.downedTimer = nf.downedTimer;
    if (nf.reviveProgress) out.reviveProgress = nf.reviveProgress;
    if (nf.bossPhase && nf.bossPhase !== 1) out.bossPhase = nf.bossPhase;
    if (nf.isEnraged) out.isEnraged = true;
    if (nf.activeHitbox?.active) out.activeHitbox = nf.activeHitbox;
    if (nf.isBlocking) out.isBlocking = true;
    if (nf.invulnTimer) out.invulnTimer = nf.invulnTimer;
    if (nf.stunTimer) out.stunTimer = nf.stunTimer;
    if (nf.rootTimer) out.rootTimer = nf.rootTimer;
    if (nf.slowTimer) out.slowTimer = nf.slowTimer;
    if (nf.burnTimer) out.burnTimer = nf.burnTimer;
    if (nf.poisonTimer) out.poisonTimer = nf.poisonTimer;
    if (nf.sleepTimer) out.sleepTimer = nf.sleepTimer;
    if (nf.sleepNoHeal) out.sleepNoHeal = true;
    if (nf.freezeTimer) out.freezeTimer = nf.freezeTimer;
    if (nf.timeStopTimer) out.timeStopTimer = nf.timeStopTimer;
    if (nf.tankerTimer) out.tankerTimer = nf.tankerTimer;
    if (nf.reflectTimer) out.reflectTimer = nf.reflectTimer;
    if (nf.parryTimer) out.parryTimer = nf.parryTimer;
    if (nf.invisTimer) out.invisTimer = nf.invisTimer;
    if (nf.infinityTimer) out.infinityTimer = nf.infinityTimer;
    if (nf.sukunaCounterTimer) out.sukunaCounterTimer = nf.sukunaCounterTimer;
    if (nf.sukunaBarrageKind) out.sukunaBarrageKind = nf.sukunaBarrageKind;
    if (nf.megumiShadowTimer) out.megumiShadowTimer = nf.megumiShadowTimer;
    if (nf.attachedVineId) out.attachedVineId = nf.attachedVineId;
    if (nf.vineAngle) out.vineAngle = nf.vineAngle;
    if (nf.wallClingSide) out.wallClingSide = nf.wallClingSide;
    if (nf.wallStamina !== undefined && nf.wallStamina !== 1) out.wallStamina = nf.wallStamina;
    if (nf.lmsTimer) out.lmsTimer = nf.lmsTimer;
    if (nf.chiliTimer) out.chiliTimer = nf.chiliTimer;
    if (nf.rollingTimer) out.rollingTimer = nf.rollingTimer;
    if (nf.milkCharge) out.milkCharge = nf.milkCharge;
    if (nf.antiHealTimer) out.antiHealTimer = nf.antiHealTimer;
    if (nf.antiHealFactor) out.antiHealFactor = nf.antiHealFactor;
    if (nf.bossWeakenTimer) out.bossWeakenTimer = nf.bossWeakenTimer;
    if (nf.bossSlayerTimer) out.bossSlayerTimer = nf.bossSlayerTimer;
    if (nf.bananaBodyMissing) out.bananaBodyMissing = true;
    if (nf.bananaBowTimer) out.bananaBowTimer = nf.bananaBowTimer;
    if (nf.bananaBallTimer) out.bananaBallTimer = nf.bananaBallTimer;
    if (nf.greenBananaTimer) out.greenBananaTimer = nf.greenBananaTimer;
    if (nf.bananaBunchActive) out.bananaBunchActive = true;
    if (nf.bananaBunchDepleted) out.bananaBunchDepleted = true;
    if (nf.bananaPeelArmorTimer) out.bananaPeelArmorTimer = nf.bananaPeelArmorTimer;
    if (nf.binhAnalyzeHits) out.binhAnalyzeHits = nf.binhAnalyzeHits;
    if (nf.binhReflectedSkillName) out.binhReflectedSkillName = nf.binhReflectedSkillName;
    if (nf.flyTimer) out.flyTimer = nf.flyTimer;
    if (nf.hanaHealAuraTimer) out.hanaHealAuraTimer = nf.hanaHealAuraTimer;
    if (nf.kashimoOrbTimer) {
      out.kashimoOrbTimer = nf.kashimoOrbTimer;
      out.kashimoOrbTargetX = nf.kashimoOrbTargetX;
      out.kashimoOrbTargetY = nf.kashimoOrbTargetY;
    }
    if (nf.kashimoStormTimer) out.kashimoStormTimer = nf.kashimoStormTimer;
    if (nf.modelSwapId) out.modelSwapId = nf.modelSwapId;
    if (nf.ryuHeat) out.ryuHeat = nf.ryuHeat;
    if (nf.ryuOverheated) out.ryuOverheated = true;
    if (nf.ryuCombTimer) out.ryuCombTimer = nf.ryuCombTimer;
    if (nf.ryuNicePoseTimer) out.ryuNicePoseTimer = nf.ryuNicePoseTimer;
    if (nf.ryuGraniteChargeTimer) out.ryuGraniteChargeTimer = nf.ryuGraniteChargeTimer;
    if (nf.ryuUnsatisfiedTimer) out.ryuUnsatisfiedTimer = nf.ryuUnsatisfiedTimer;
    if (nf.ryuRageBeamTimer) out.ryuRageBeamTimer = nf.ryuRageBeamTimer;
    if (nf.hakariShutterTimer) out.hakariShutterTimer = nf.hakariShutterTimer;
    if (nf.hakariClampTimer) out.hakariClampTimer = nf.hakariClampTimer;
    if (nf.hakariClampBehindDir) out.hakariClampBehindDir = nf.hakariClampBehindDir;
    if (nf.hakariPunchFxTimer) out.hakariPunchFxTimer = nf.hakariPunchFxTimer;
    if (nf.hakariKickTimer) out.hakariKickTimer = nf.hakariKickTimer;
    if (nf.hakariJackpotTimer) out.hakariJackpotTimer = nf.hakariJackpotTimer;
    if (nf.luffyGear4Timer) out.luffyGear4Timer = nf.luffyGear4Timer;
    if (nf.luffyStretchTimer) out.luffyStretchTimer = nf.luffyStretchTimer;
    if (nf.luffyStretchTargetX !== undefined) out.luffyStretchTargetX = nf.luffyStretchTargetX;
    if (nf.luffyStretchTargetY !== undefined) out.luffyStretchTargetY = nf.luffyStretchTargetY;
    if (nf.luffyGatlingTimer) out.luffyGatlingTimer = nf.luffyGatlingTimer;
    if (nf.luffyBoltCatchTimer) out.luffyBoltCatchTimer = nf.luffyBoltCatchTimer;
    if (nf.luffyGiantPunchTimer) out.luffyGiantPunchTimer = nf.luffyGiantPunchTimer;
    if (nf.luffyWallSlamTimer) out.luffyWallSlamTimer = nf.luffyWallSlamTimer;
    if (nf.aceEnteiTimer) out.aceEnteiTimer = nf.aceEnteiTimer;
    if (nf.aceComboTimer) out.aceComboTimer = nf.aceComboTimer;
    if (nf.aceBreathTimer) out.aceBreathTimer = nf.aceBreathTimer;
    if (nf.burstUsedThisRound) out.burstUsedThisRound = true;
    if (nf.burstFxTimer) out.burstFxTimer = nf.burstFxTimer;
    if (nf.jbSlashTimer) out.jbSlashTimer = nf.jbSlashTimer;
    if (nf.jbSlamTimer) out.jbSlamTimer = nf.jbSlamTimer;
    if (nf.jbVineTimer) out.jbVineTimer = nf.jbVineTimer;
    if (nf.jbVineTargetX !== undefined) out.jbVineTargetX = nf.jbVineTargetX;
    if (nf.jbVineTargetY !== undefined) out.jbVineTargetY = nf.jbVineTargetY;
    if (nf.jbTreeTimer) out.jbTreeTimer = nf.jbTreeTimer;
    if (nf.jbCounterTimer) out.jbCounterTimer = nf.jbCounterTimer;
    if (nf.spiderWebTrapTimer) out.spiderWebTrapTimer = nf.spiderWebTrapTimer;
    if (nf.spiderWallPinTimer) out.spiderWallPinTimer = nf.spiderWallPinTimer;
    if (nf.spiderSwingTimer) {
      out.spiderSwingTimer = nf.spiderSwingTimer;
      out.spiderSwingAnchorX = nf.spiderSwingAnchorX;
      out.spiderSwingAnchorY = nf.spiderSwingAnchorY;
    }
    if (nf.spiderBarrageTimer) out.spiderBarrageTimer = nf.spiderBarrageTimer;
    if (nf.spiderBuffTimer) out.spiderBuffTimer = nf.spiderBuffTimer;
    if (nf.spiderMaxTimer) out.spiderMaxTimer = nf.spiderMaxTimer;
    if (nf.strangeIllusion) out.strangeIllusion = nf.strangeIllusion;
    if (nf.activeBeam) out.activeBeam = nf.activeBeam;
    if (nf.copiedSkillName) out.copiedSkillName = nf.copiedSkillName;
    if (nf.copyReadySkills && nf.copyReadySkills.length > 0) out.copyReadySkills = nf.copyReadySkills;
    if (nf.copyLockedThisRound) out.copyLockedThisRound = true;
    if (nf.adaptedSkillNames && nf.adaptedSkillNames.length > 0) {
      out.adaptedSkillNames = nf.adaptedSkillNames;
    }
    if (nf.buffs && nf.buffs.length > 0) out.buffs = nf.buffs;
    if (nf.juggleHitsTaken) out.juggleHitsTaken = nf.juggleHitsTaken;
    if (nf.jumpsUsed) out.jumpsUsed = nf.jumpsUsed;
    if (nf.dashTimer) out.dashTimer = nf.dashTimer;
    if (nf.dropThroughTimer) out.dropThroughTimer = nf.dropThroughTimer;
    if (nf.vineAngularVel) out.vineAngularVel = nf.vineAngularVel;
    if (nf.wallCooldown) out.wallCooldown = nf.wallCooldown;
    return out;
  }

  public exportNetSnapshot(): NetBattleSnapshot {
    const events = this.pendingNetEvents.splice(0, this.pendingNetEvents.length);
    const frame = this.buildReplayFrame(events);

    return {
      tick: ++this.netSnapshotTick,
      globalTime: frame.globalTime,
      roundIntroTimer: frame.roundIntroTimer,
      roundEndTimer: frame.roundEndTimer,
      currentRound: this.currentRound,
      totalRounds: this.config.totalRounds,
      timeRemaining: frame.timeRemaining,
      weather: this.weather,
      isMatchOver: this.isMatchOver,
      rageCutin: frame.rageCutin,
      fighters: frame.fighters.map((nf) => this.compactNetFighterForWire(nf)),
      projectiles: frame.projectiles,
      zones: frame.zones,
      minions: frame.minions,
      brokenPlatforms: frame.brokenPlatforms,
      vineAngles: frame.vineAngles,
      raidTelegraphs: this.isBossFight
        ? this.raidTelegraphs.map((t) => ({
            id: t.id,
            kind: t.kind,
            x: Math.round(t.x),
            y: Math.round(t.y),
            w: Math.round(t.w),
            h: Math.round(t.h),
            radius: Math.round(t.radius),
            remaining: Math.round(t.remaining * 100) / 100,
            duration: Math.round(t.duration * 100) / 100,
            color: t.color,
            label: t.label,
            targetIndex: t.targetIndex,
            safeX: t.safeX !== undefined ? Math.round(t.safeX) : undefined,
            safeRadius: t.safeRadius !== undefined ? Math.round(t.safeRadius) : undefined,
          }))
        : undefined,
      raidPillars: this.isBossFight
        ? this.raidPillars.map((p) => ({
            id: p.id,
            x: Math.round(p.x),
            y: Math.round(p.y),
            hp: Math.round(p.hp),
            maxHp: Math.round(p.maxHp),
          }))
        : undefined,
      raidState: this.buildRaidHudState(),
      towerFloor: this.isTowerMonsterFloor ? this.config.towerFloor || 1 : undefined,
      towerSpawnedCount: this.isTowerMonsterFloor ? this.towerSpawnedCount : undefined,
      towerTotalMonsters: this.isTowerMonsterFloor ? this.towerTotalMonsters : undefined,
      towerDefeatedCount: this.isTowerMonsterFloor
        ? Math.max(0, this.towerSpawnedCount - this.getTeamAliveCount(1))
        : undefined,
      events,
    };
  }

  public applyNetSnapshot(snapshot: NetBattleSnapshot): void {
    if (!this.isOnlineGuest) return;
    if (snapshot.tick <= 15 && this.lastAppliedSnapshotTick > 30 && !snapshot.isMatchOver) {
      this.lastAppliedSnapshotTick = -1;
    }
    if (snapshot.tick <= this.lastAppliedSnapshotTick) return;
    this.lastAppliedSnapshotTick = snapshot.tick;

    const prevRound = this.currentRound;
    const roundChanged = snapshot.currentRound !== prevRound;
    this.currentRound = snapshot.currentRound;
    if (roundChanged) {
      this.comboRecorder.flushActive(snapshot.globalTime, this.map.id);
      this.comboRecorder.resetBufferOnRoundStart();
    }
    this.timeRemaining = snapshot.timeRemaining;
    this.weather = snapshot.weather;
    this.roundIntroTimer = snapshot.roundIntroTimer;
    this.roundEndTimer = snapshot.roundEndTimer;
    this.isMatchOver = snapshot.isMatchOver;
    this.rageCutin = snapshot.rageCutin ? { ...snapshot.rageCutin } : null;

    const nowPerf = performance.now();
    this.netcode.recordSnapshotArrival(snapshot.tick, nowPerf);
    if (this.lastSnapshotRecvPerf > 0) {
      const deltaSec = (nowPerf - this.lastSnapshotRecvPerf) / 1000;
      if (deltaSec >= 0.008 && deltaSec <= 0.15) {
        this.snapshotIntervalEma = this.snapshotIntervalEma * 0.8 + deltaSec * 0.2;
      }
    }
    this.lastSnapshotRecvPerf = nowPerf;
    {
      const last = this.snapBuf[this.snapBuf.length - 1];
      if (last && snapshot.globalTime < last.t - 0.05) {
        this.snapBuf.length = 0;
        this.clockOff = null;
      }
      const off = nowPerf / 1000 - snapshot.globalTime;
      if (this.clockOff === null || Math.abs(off - this.clockOff) > 0.35) {
        this.clockOff = off;
      } else if (off < this.clockOff) {
        this.clockOff += (off - this.clockOff) * 0.025;
      } else {
        this.clockOff += (off - this.clockOff) * 0.012;
      }
      this.snapBuf.push({
        t: snapshot.globalTime,
        fs: snapshot.fighters.map((n) => ({
          x: n.x,
          y: n.y,
          vx: n.vx,
          vy: n.vy,
          grounded: n.grounded,
          juggleHitsTaken: n.juggleHitsTaken ?? 0,
        })),
      });
      if (this.snapBuf.length > 16) this.snapBuf.shift();
    }
    if (snapshot.towerTotalMonsters !== undefined) {
      this.isTowerMonsterFloor = true;
      this.towerTotalMonsters = snapshot.towerTotalMonsters;
      this.towerSpawnedCount = snapshot.towerSpawnedCount ?? this.towerSpawnedCount;
    }
    while (this.fighters.length < snapshot.fighters.length) {
      const nf = snapshot.fighters[this.fighters.length];
      const def = getCharacterById(nf.id || 'doraemon');
      const created = this.createFighter(
        this.fighters.length,
        def,
        [],
        nf.x,
        nf.team,
        nf.playerName || def.name,
        nf.skinId ?? null
      );
      created.maxHp = nf.maxHp || created.maxHp;
      created.hp = nf.hp;
      created.delayedHp = nf.delayedHp;
      this.fighters.push(created);
      this.guestFighterTargets.push({
        x: nf.x,
        y: nf.y,
        vx: nf.vx,
        vy: nf.vy,
        receivedAt: nowPerf,
        grounded: nf.grounded,
      });
    }
    let urgentHudEmit = roundChanged || snapshot.isMatchOver;
    const count = Math.min(snapshot.fighters.length, this.fighters.length);
    const physicsEnv = this.buildPhysicsEnv();
    for (let i = 0; i < count; i++) {
      const nf = snapshot.fighters[i];
      const f = this.fighters[i];
      if (nf.id && nf.id !== f.def.id) {
        const nextDef = getCharacterById(nf.id);
        f.def = nextDef;
        f.playerName = nf.playerName || nextDef.name;
        f.maxHp = nf.maxHp || f.maxHp;
        f.width = nextDef.id === RAID_BOSS_ID ? 66 : 50;
        f.height = nextDef.id === RAID_BOSS_ID ? 114 : 88;
        urgentHudEmit = true;
      }
      if (nf.playerName && nf.playerName !== f.playerName) {
        f.playerName = nf.playerName;
      }
      const opp = this.getNearestEnemy(f);
      const prevDmg = f.damageDealt;
      const prevCombo = f.comboCount;
      if ((f.hp > 0 && nf.hp <= 0) || (f.hp <= 0 && nf.hp > 0)) {
        urgentHudEmit = true;
      }
      if (nf.comboCount === 0 && prevCombo > 0) {
        this.comboRecorder.markComboEnded(nf.index, snapshot.globalTime);
      }
      const incomingDmgDealt = nf.damageDealt ?? prevDmg;
      if (
        incomingDmgDealt > prevDmg &&
        (nf.comboCount > prevCombo || incomingDmgDealt - prevDmg >= 20)
      ) {
        const koScored = snapshot.fighters.some((other) => other.team !== nf.team && other.hp <= 0);
        this.comboRecorder.onHit(
          snapshot.globalTime,
          nf.index,
          nf.id,
          nf.playerName || f.playerName || f.def.name,
          opp.playerName || opp.def.name,
          nf.team,
          Math.max(1, nf.comboCount),
          incomingDmgDealt - prevDmg,
          koScored,
          nf.isRageActive
        );
      }
      const dist = Math.hypot(nf.x - f.x, nf.y - f.y);
      let localKeepsOwnVx = false;
      let keepPredictedActionAnim = false;
      this.guestFighterTargets[i] = {
        x: nf.x,
        y: nf.y,
        vx: nf.vx,
        vy: nf.vy,
        receivedAt: nowPerf,
        grounded: nf.grounded,
      };
      const localIdx = this.config.localPlayerIndex ?? -1;
      const ackSeqForFighter = snapshot.ackSeqs?.[i];
      if (i === localIdx && this.config.mode !== 'online_spectator') {
        const serverStunOrFrozen =
          nf.hp <= 0 ||
          (nf.stunTimer ?? 0) > 0 ||
          (nf.freezeTimer ?? 0) > 0 ||
          (nf.timeStopTimer ?? 0) > 0;
        const actionRec = this.netcode.reconcilePredictedAction(
          ackSeqForFighter,
          nf.animState,
          Boolean(nf.isBlocking),
          nf.dashCooldown,
          nf.skillCooldowns,
          nf.actionLockTimer,
          serverStunOrFrozen,
          nf.burstFxTimer ?? 0
        );
        keepPredictedActionAnim = actionRec.keepLocalAnim;

        const reconciled = this.netcode.reconcileLocalFighter(
          i,
          f.x,
          f.y,
          nf.x,
          nf.y,
          nf.vx,
          nf.vy,
          nf.grounded,
          nf.facing,
          nf.jumpsUsed ?? f.jumpsUsed,
          ackSeqForFighter,
          f,
          physicsEnv,
          this.hitStopTimer > 0
        );
        const predictingLocal =
          this.roundIntroTimer <= 0 &&
          this.roundEndTimer <= 0 &&
          !this.isMatchOver &&
          nf.hp > 0 &&
          !((nf.stunTimer ?? 0) > 0 || (nf.freezeTimer ?? 0) > 0 || (nf.timeStopTimer ?? 0) > 0 || (nf.rootTimer ?? 0) > 0);
        localKeepsOwnVx = predictingLocal;
        if (!predictingLocal || reconciled.hardSnapped) {
          f.x = reconciled.x;
          f.y = reconciled.y;
          f.vx = reconciled.vx;
          f.vy = reconciled.vy;
          f.grounded = reconciled.grounded;
        } else {
          f.x = reconciled.x;
          f.y = reconciled.y;
          f.grounded = reconciled.grounded;
          if (Math.hypot(reconciled.vx - f.vx, reconciled.vy - f.vy) > 65) {
            f.vx = reconciled.vx;
            f.vy = reconciled.vy;
          }
        }
      } else if (dist > 150) {
        f.x = nf.x;
        f.y = nf.y;
      }
      if (typeof nf.team === 'number') f.team = nf.team;
      if (nf.playerName !== undefined) f.playerName = nf.playerName;
      if (nf.skinId !== undefined) {
        f.skinId = nf.skinId ?? null;
        f.skinDef = nf.skinId ? getSkinById(nf.skinId) : null;
      }
      f.isDowned = Boolean(nf.isDowned);
      f.downedTimer = nf.downedTimer ?? 0;
      f.reviveProgress = nf.reviveProgress ?? 0;
      f.bossPhase = nf.bossPhase ?? (f.def.id === RAID_BOSS_ID ? 1 : f.bossPhase);
      f.isEnraged = Boolean(nf.isEnraged);
      if (!localKeepsOwnVx) {
        f.vx = nf.vx;
        f.vy = nf.vy;
        f.grounded = nf.grounded;
      }
      if (!keepPredictedActionAnim) {
        f.facing = nf.facing;
        const animChanged = f.animState !== nf.animState;
        f.animState = nf.animState;
        if (animChanged || Math.abs(f.animTime - nf.animTime) > 0.12) {
          f.animTime = nf.animTime;
        }
        f.actionLockTimer = nf.actionLockTimer;
        f.squashX = nf.squashX;
        f.squashY = nf.squashY;
        f.isBlocking = Boolean(nf.isBlocking);
        f.dashCooldown = nf.dashCooldown;
        f.dashTimer = nf.dashTimer ?? 0;
      }
      f.hp = nf.hp;
      f.maxHp = nf.maxHp;
      f.delayedHp = nf.delayedHp;
      f.rage = nf.rage;
      f.isRageActive = nf.isRageActive;
      f.rageRemaining = nf.rageRemaining;
      f.width = f.def.id === 'goku' && f.isRageActive ? 140 : 50;
      f.height = f.def.id === 'goku' && f.isRageActive ? 255 : 88;
      f.hitFlashTimer = nf.hitFlashTimer;
      f.attackStep = nf.attackStep;
      f.activeHitbox = {
        ...f.activeHitbox,
        active: nf.activeHitbox?.active ?? false,
        offsetX: nf.activeHitbox?.offsetX ?? 0,
        offsetY: nf.activeHitbox?.offsetY ?? 0,
        w: nf.activeHitbox?.w ?? 0,
        h: nf.activeHitbox?.h ?? 0,
        skillId: nf.activeHitbox?.skillId ?? '',
        isHeavy: nf.activeHitbox?.isHeavy ?? false,
      };
      f.skillCooldowns = [...nf.skillCooldowns] as [number, number, number];
      if (nf.skillMaxCooldowns) {
        f.skillMaxCooldowns = [...nf.skillMaxCooldowns] as [number, number, number];
      }
      f.comboCount = nf.comboCount;
      f.comboMultiplier = nf.comboMultiplier;
      f.invulnTimer = nf.invulnTimer ?? 0;
      f.stunTimer = nf.stunTimer ?? 0;
      f.rootTimer = nf.rootTimer ?? 0;
      f.slowTimer = nf.slowTimer ?? 0;
      f.burnTimer = nf.burnTimer ?? 0;
      f.poisonTimer = nf.poisonTimer || 0;
      f.sleepTimer = nf.sleepTimer || 0;
      f.sleepNoHeal = Boolean(nf.sleepNoHeal);
      f.freezeTimer = nf.freezeTimer ?? 0;
      f.timeStopTimer = nf.timeStopTimer ?? 0;
      f.tankerTimer = nf.tankerTimer ?? 0;
      f.reflectTimer = nf.reflectTimer ?? 0;
      f.parryTimer = nf.parryTimer ?? 0;
      f.invisTimer = nf.invisTimer ?? 0;
      f.infinityTimer = nf.infinityTimer || 0;
      f.sukunaCounterTimer = nf.sukunaCounterTimer || 0;
      f.sukunaBarrageKind = (nf.sukunaBarrageKind as FighterEntity['sukunaBarrageKind']) || null;
      f.megumiShadowTimer = nf.megumiShadowTimer || 0;
      f.attachedVineId = nf.attachedVineId ?? null;
      f.vineAngle = nf.vineAngle || 0;
      if (nf.vineAngularVel !== undefined) f.vineAngularVel = nf.vineAngularVel;
      f.wallClingSide = nf.wallClingSide ?? 0;
      f.wallStamina = nf.wallStamina ?? 1;
      if (nf.wallCooldown !== undefined) f.wallCooldown = nf.wallCooldown;
      f.lmsTimer = nf.lmsTimer ?? 0;
      f.chiliTimer = nf.chiliTimer ?? 0;
      f.rollingTimer = nf.rollingTimer ?? 0;
      f.milkCharge = nf.milkCharge ?? 0;
      f.antiHealTimer = nf.antiHealTimer || 0;
      f.antiHealFactor = nf.antiHealFactor || 0;
      f.bossWeakenTimer = nf.bossWeakenTimer || 0;
      f.bossSlayerTimer = nf.bossSlayerTimer || 0;
      f.bananaBodyMissing = Boolean(nf.bananaBodyMissing);
      f.bananaBowTimer = nf.bananaBowTimer || 0;
      f.bananaBallTimer = nf.bananaBallTimer || 0;
      f.greenBananaTimer = nf.greenBananaTimer || 0;
      f.bananaBunchActive = Boolean(nf.bananaBunchActive);
      f.bananaBunchDepleted = Boolean(nf.bananaBunchDepleted);
      f.bananaPeelArmorTimer = nf.bananaPeelArmorTimer || 0;
      f.binhAnalyzeHits = nf.binhAnalyzeHits || 0;
      f.binhReflectedSkillName = nf.binhReflectedSkillName ?? null;
      f.flyTimer = nf.flyTimer || 0;
      f.hanaHealAuraTimer = nf.hanaHealAuraTimer || 0;
      f.kashimoOrbTimer = nf.kashimoOrbTimer || 0;
      f.kashimoOrbTargetX = nf.kashimoOrbTargetX || 0;
      f.kashimoOrbTargetY = nf.kashimoOrbTargetY || 0;
      f.kashimoStormTimer = nf.kashimoStormTimer || 0;
      if (nf.juggleHitsTaken !== undefined) f.juggleHitsTaken = nf.juggleHitsTaken;
      if (nf.jumpsUsed !== undefined && !localKeepsOwnVx) f.jumpsUsed = nf.jumpsUsed;
      if (nf.dropThroughTimer !== undefined && !localKeepsOwnVx) f.dropThroughTimer = nf.dropThroughTimer;
      if (nf.modelSwapId !== undefined) f.modelSwapId = nf.modelSwapId ?? null;
      f.ryuHeat = nf.ryuHeat ?? 0;
      f.ryuOverheated = Boolean(nf.ryuOverheated);
      f.ryuCombTimer = nf.ryuCombTimer ?? 0;
      f.ryuNicePoseTimer = nf.ryuNicePoseTimer ?? 0;
      f.ryuGraniteCharging = Boolean(nf.ryuGraniteChargeTimer && nf.ryuGraniteChargeTimer > 0);
      f.ryuGraniteHoldTimer = nf.ryuGraniteChargeTimer ?? 0;
      f.ryuUnsatisfiedTimer = nf.ryuUnsatisfiedTimer ?? 0;
      f.ryuRageBeamTimer = nf.ryuRageBeamTimer ?? 0;
      f.hakariShutterTimer = nf.hakariShutterTimer ?? 0;
      f.hakariClampTimer = nf.hakariClampTimer ?? 0;
      f.hakariClampBehindDir = nf.hakariClampBehindDir ?? 0;
      f.hakariPunchFxTimer = nf.hakariPunchFxTimer ?? 0;
      f.hakariKickTimer = nf.hakariKickTimer ?? 0;
      f.hakariJackpotTimer = nf.hakariJackpotTimer ?? 0;
      f.luffyGear4Timer = nf.luffyGear4Timer ?? 0;
      f.luffyStretchTimer = nf.luffyStretchTimer ?? 0;
      f.luffyStretchTargetX = nf.luffyStretchTargetX ?? 0;
      f.luffyStretchTargetY = nf.luffyStretchTargetY ?? 0;
      f.luffyGatlingTimer = nf.luffyGatlingTimer ?? 0;
      f.luffyBoltCatchTimer = nf.luffyBoltCatchTimer ?? 0;
      f.luffyGiantPunchTimer = nf.luffyGiantPunchTimer ?? 0;
      f.luffyWallSlamTimer = nf.luffyWallSlamTimer ?? 0;
      f.aceEnteiTimer = nf.aceEnteiTimer ?? 0;
      f.aceComboTimer = nf.aceComboTimer ?? 0;
      f.aceBreathTimer = nf.aceBreathTimer ?? 0;
      f.burstUsedThisRound = Boolean(nf.burstUsedThisRound);
      f.burstFxTimer = nf.burstFxTimer ?? 0;
      f.jbSlashTimer = nf.jbSlashTimer ?? 0;
      f.jbSlamTimer = nf.jbSlamTimer ?? 0;
      f.jbVineTimer = nf.jbVineTimer ?? 0;
      f.jbVineTargetX = nf.jbVineTargetX ?? 0;
      f.jbVineTargetY = nf.jbVineTargetY ?? 0;
      f.jbTreeTimer = nf.jbTreeTimer ?? 0;
      f.jbCounterTimer = nf.jbCounterTimer ?? 0;
      f.spiderWebTrapTimer = nf.spiderWebTrapTimer ?? 0;
      f.spiderWallPinTimer = nf.spiderWallPinTimer ?? 0;
      f.spiderSwingTimer = nf.spiderSwingTimer ?? 0;
      f.spiderSwingAnchorX = nf.spiderSwingAnchorX ?? 0;
      f.spiderSwingAnchorY = nf.spiderSwingAnchorY ?? 0;
      f.spiderBarrageTimer = nf.spiderBarrageTimer ?? 0;
      f.spiderBuffTimer = nf.spiderBuffTimer ?? 0;
      f.spiderMaxTimer = nf.spiderMaxTimer ?? 0;
      f.strangeIllusionTimer = nf.strangeIllusion?.timer || 0;
      f.strangeIllusionCenterX = nf.strangeIllusion?.centerX || 0;
      f.strangeIllusionCenterY = nf.strangeIllusion?.centerY || 0;
      f.strangeIllusionTeleportStep = nf.strangeIllusion?.teleportStep ?? -1;
      f.activeBeam = nf.activeBeam
        ? {
            timer: nf.activeBeam.timer,
            maxTimer: nf.activeBeam.maxTimer,
            dir: nf.activeBeam.dir,
            length: nf.activeBeam.length,
            thickness: nf.activeBeam.thickness,
            damagePerSecond: 0,
            tickAccum: 0,
            color: nf.activeBeam.color,
            skillId: nf.activeBeam.skillId || 'bo_milk_beam',
            mode: nf.activeBeam.mode,
            aimAngle: nf.activeBeam.aimAngle,
          }
        : null;
      f.copiedSkill = nf.copiedSkillName
        ? { sourceCharId: opp.def.id, slot: 0, name: nf.copiedSkillName }
        : null;
      if (nf.copyReadySkills !== undefined) {
        f.copyableSkills = nf.copyReadySkills.map((name, idx) => ({
          sourceCharId: opp.def.id,
          slot: (idx % 3) as 0 | 1 | 2,
          name,
          skillId: name,
        }));
      }
      f.copyLockedThisRound = Boolean(nf.copyLockedThisRound);
      if (nf.adaptedSkillNames !== undefined) {
        f.adaptedSkills = new Set(nf.adaptedSkillNames);
      }
      if (nf.roundsWon !== undefined) f.roundsWon = nf.roundsWon;
      if (nf.damageDealt !== undefined) f.damageDealt = nf.damageDealt;
      if (nf.maxCombo !== undefined) f.maxCombo = nf.maxCombo;
      if (nf.critsLanded !== undefined) f.critsLanded = nf.critsLanded;
      if (nf.kills !== undefined) f.kills = nf.kills;
      if (nf.skillsUsed !== undefined) f.skillsUsed = nf.skillsUsed;
      if (nf.buffs !== undefined) f.buffs = nf.buffs;
    }

    // Reconstruct active projectiles (blend continuing projectiles to avoid micro-stutter)
    const prevProjPos = new Map<string, { x: number; y: number }>();
    for (const pr of this.pool.projectiles) {
      if (pr.active && pr.id) {
        prevProjPos.set(pr.id, { x: pr.x, y: pr.y });
      }
    }
    for (let i = 0; i < this.pool.projectiles.length; i++) {
      const pr = this.pool.projectiles[i];
      if (i < snapshot.projectiles.length) {
        const np = snapshot.projectiles[i];
        const prevPos = np.id ? prevProjPos.get(np.id) : undefined;
        pr.active = true;
        pr.id = np.id;
        pr.ownerIndex = np.ownerIndex;
        pr.kind = np.kind as Projectile['kind'];
        if (prevPos && Math.hypot(np.x - prevPos.x, np.y - prevPos.y) < 60) {
          pr.x = prevPos.x + (np.x - prevPos.x) * 0.6;
          pr.y = prevPos.y + (np.y - prevPos.y) * 0.6;
        } else {
          pr.x = np.x;
          pr.y = np.y;
        }
        pr.vx = np.vx;
        pr.vy = np.vy;
        pr.radius = np.radius;
        pr.color = np.color;
        pr.angle = np.angle;
      } else {
        pr.active = false;
      }
    }

    // Reconstruct ground zones
    this.zones = snapshot.zones.map((nz) => ({
      id: nz.id,
      ownerIndex: nz.ownerIndex,
      kind: nz.kind as GroundZone['kind'],
      x: nz.x,
      y: nz.y,
      radius: nz.radius,
      life: nz.life,
      maxLife: nz.maxLife,
      tickTimer: 0,
      damagePerTick: 0,
      color: nz.color,
      isUltimate: nz.isUltimate,
    }));

    // Reconstruct minions smoothly and track velocity for frame-by-frame interpolation
    const minionNowPerf = performance.now();
    const prevMinionPos = new Map<string, { x: number; y: number }>();
    for (const pm of this.minions) {
      prevMinionPos.set(pm.id, { x: pm.x, y: pm.y });
    }
    const activeMinionIds = new Set<string>();
    this.minions = snapshot.minions.map((nm) => {
      activeMinionIds.add(nm.id);
      const prevTgt = this.guestMinionTargets.get(nm.id);
      const prevM = prevMinionPos.get(nm.id);
      let mvx = 0;
      let mvy = 0;
      if (prevTgt) {
        const dtSec = Math.max(0.012, Math.min(0.25, (minionNowPerf - prevTgt.receivedAt) / 1000));
        const dx = nm.x - prevTgt.x;
        const dy = nm.y - prevTgt.y;
        if (Math.hypot(dx, dy) < 120) {
          mvx = dx / dtSec;
          mvy = dy / dtSec;
        }
      }
      this.guestMinionTargets.set(nm.id, {
        x: nm.x,
        y: nm.y,
        vx: mvx,
        vy: mvy,
        receivedAt: minionNowPerf,
      });
      const mx =
        prevM && Math.hypot(nm.x - prevM.x, nm.y - prevM.y) < 90
          ? prevM.x
          : nm.x;
      const my =
        prevM && Math.hypot(nm.x - prevM.x, nm.y - prevM.y) < 90
          ? prevM.y
          : nm.y;
      return {
        id: nm.id,
        ownerIndex: nm.ownerIndex,
        kind: nm.kind,
        x: mx,
        y: my,
        vx: mvx,
        vy: mvy,
        hp: nm.hp,
        maxHp: nm.maxHp,
        damage: 0,
        life: 1,
        attackCooldown: 0,
        facing: nm.facing,
        grounded: nm.y >= this.map.groundY - 2,
        color: nm.color,
        stunTimer: nm.stunTimer || 0,
        rootTimer: nm.rootTimer || 0,
        burnTimer: nm.burnTimer || 0,
        freezeTimer: nm.freezeTimer || 0,
        timeStopTimer: nm.timeStopTimer || 0,
        hitFlashTimer: nm.hitFlashTimer || 0,
        squashX: nm.squashX ?? 1,
        squashY: nm.squashY ?? 1,
      };
    });
    for (const id of this.guestMinionTargets.keys()) {
      if (!activeMinionIds.has(id)) {
        this.guestMinionTargets.delete(id);
      }
    }

    if (Array.isArray(snapshot.brokenPlatforms) && snapshot.brokenPlatforms.length > 0) {
      this.platformBrokenTimers = snapshot.brokenPlatforms.map((t) => (t > 0.01 ? t : 0));
    } else if (this.platformBrokenTimers.some((t) => t > 0)) {
      this.platformBrokenTimers = this.map.platforms.map(() => 0);
    }
    if (Array.isArray(snapshot.vineAngles)) {
      this.vineStates = snapshot.vineAngles.map((a) => ({ angle: a, angularVel: 0 }));
    }
    if (Array.isArray(snapshot.raidTelegraphs)) {
      this.raidTelegraphs = snapshot.raidTelegraphs.map((t) => ({
        ...t,
        damage: 0,
        knockbackX: 0,
        knockbackY: 0,
        stunDuration: 0,
      }));
    } else {
      this.raidTelegraphs = [];
    }
    if (Array.isArray(snapshot.raidPillars)) {
      this.raidPillars = snapshot.raidPillars.map((p) => ({
        ...p,
        hitFlashTimer: 0,
      }));
    } else {
      this.raidPillars = [];
    }
    this.remoteRaidHudState = snapshot.raidState ?? null;

    // Replay authoritative combat FX / SFX idempotently
    for (const ev of snapshot.events) {
      if (ev.seq <= this.lastAppliedEventSeq) continue;
      this.lastAppliedEventSeq = ev.seq;

      if (ev.kind === 'hit') {
        this.pool.spawnHitEffect(ev.x, ev.y, ev.color, ev.isCrit, this.settings.graphicsQuality, false);
      } else if (ev.kind === 'explosion') {
        this.pool.spawnExplosion(ev.x, ev.y, ev.radius, ev.color, this.settings.graphicsQuality, false);
      } else if (ev.kind === 'slash') {
        this.pool.spawnSlashTrail(ev.x, ev.y, ev.angle, ev.size, ev.color, false);
      } else if (ev.kind === 'burst') {
        this.pool.spawnBurst(
          ev.x,
          ev.y,
          ev.count,
          ev.color,
          ev.speedMin,
          ev.speedMax,
          ev.sizeMin,
          ev.sizeMax,
          ev.life,
          this.settings.graphicsQuality,
          ev.shape,
          ev.gravity,
          false
        );
      } else if (ev.kind === 'text') {
        this.pool.spawnFloatingText(ev.x, ev.y, ev.text, ev.color, ev.isCrit, ev.scale, false);
      } else if (ev.kind === 'blood') {
        if (this.settings.combatEffects) {
          this.pool.spawnBloodEffect(
            ev.x,
            ev.y,
            ev.dirX,
            ev.intensity,
            ev.isFatal,
            this.settings.graphicsQuality,
            ev.groundY,
            false
          );
        }
      } else if (ev.kind === 'sfx') {
        soundEngine.playSfx(ev.sound as Parameters<typeof soundEngine.playSfx>[0]);
      } else if (ev.kind === 'shake') {
        if (this.settings.cameraShake && this.settings.graphicsQuality !== 'potato') {
          this.camera.addShake(ev.intensity, ev.duration);
        }
      } else if (ev.kind === 'flash') {
        if (this.settings.screenFlash && this.settings.graphicsQuality !== 'potato') {
          this.screenFlashColor = ev.color;
          this.screenFlashAlpha = ev.alpha;
        }
      } else if (ev.kind === 'finisher' && isFinisherKind(ev.finisherKind)) {
        this.finisherFx = instantiateFinisherFx({
          kind: ev.finisherKind,
          x: ev.x,
          y: ev.y,
          victimIndex: ev.victimIndex,
          primary: ev.primary,
          secondary: ev.secondary,
        });
        soundEngine.playFinisherSfx(ev.finisherKind);
      }
    }

    // Record frame locally on Guest/Spectator at ~25Hz so Best Combo Video works online without GC spikes
    if (
      snapshot.roundIntroTimer <= 0 &&
      !snapshot.isMatchOver &&
      nowPerf - this.lastGuestReplayPerf >= 40
    ) {
      this.lastGuestReplayPerf = nowPerf;
      this.comboRecorder.recordFrame(
        {
          t: 0,
          globalTime: snapshot.globalTime,
          weather: snapshot.weather,
          roundIntroTimer: snapshot.roundIntroTimer,
          roundEndTimer: snapshot.roundEndTimer,
          currentRound: snapshot.currentRound,
          totalRounds: snapshot.totalRounds,
          timeRemaining: snapshot.timeRemaining,
          rageCutin: snapshot.rageCutin ? { ...snapshot.rageCutin } : null,
          fighters: this.serializeNetFighters(),
          projectiles: snapshot.projectiles,
          zones: snapshot.zones,
          minions: snapshot.minions,
          brokenPlatforms: snapshot.brokenPlatforms ?? [...this.platformBrokenTimers],
          vineAngles: snapshot.vineAngles ?? this.vineStates.map((v) => v.angle),
          events: snapshot.events.filter((ev) => ev.seq > this.lastAppliedEventSeq - snapshot.events.length),
        },
        this.map.id
      );
    }

    if (urgentHudEmit || nowPerf - this.lastSnapshotHudEmitAt >= 50) {
      this.lastSnapshotHudEmitAt = nowPerf;
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  public applyNetMeta(meta: NetBattleMetaPacket): void {
    if (!this.isOnlineGuest || !meta || !Array.isArray(meta.fighters)) return;
    for (const fm of meta.fighters) {
      const f = this.fighters[fm.index];
      if (!f) continue;
      if (fm.playerName !== undefined) f.playerName = fm.playerName;
      if (fm.skinId !== undefined) {
        f.skinId = fm.skinId ?? null;
        f.skinDef = fm.skinId ? getSkinById(fm.skinId) : null;
      }
      if (fm.modelSwapId !== undefined) f.modelSwapId = fm.modelSwapId ?? null;
      if (fm.skillMaxCooldowns) {
        f.skillMaxCooldowns = [...fm.skillMaxCooldowns] as [number, number, number];
      }
      if (fm.copyReadySkills !== undefined) {
        const opp = this.getNearestEnemy(f);
        f.copyableSkills = fm.copyReadySkills.map((name, idx) => ({
          sourceCharId: opp.def.id,
          slot: (idx % 3) as 0 | 1 | 2,
          name,
          skillId: name,
        }));
      }
      if (fm.adaptedSkillNames !== undefined) {
        f.adaptedSkills = new Set(fm.adaptedSkillNames);
      }
      if (fm.buffs !== undefined) f.buffs = fm.buffs;
      f.roundsWon = fm.roundsWon;
      f.damageDealt = fm.damageDealt;
      f.maxCombo = fm.maxCombo;
      f.critsLanded = fm.critsLanded;
      f.kills = fm.kills;
      f.skillsUsed = fm.skillsUsed;
    }
  }

  private updateOnlineGuest(dt: number): void {
    this.globalTime += dt;
    this.screenFlashAlpha = Math.max(0, this.screenFlashAlpha - dt * 2.4);
    this.input.poll(dt);

    if (this.rageCutin) {
      this.rageCutin.timer -= dt;
      if (this.rageCutin.timer <= 0) {
        this.rageCutin = null;
        this.emitHud();
      }
      return;
    }

    if (this.roundIntroTimer > 0) {
      this.roundIntroTimer = Math.max(0, this.roundIntroTimer - dt);
    }
    if (this.roundEndTimer > 0) {
      this.roundEndTimer = Math.max(0, this.roundEndTimer - dt);
    }
    if (this.timeRemaining > 0 && this.roundIntroTimer <= 0 && this.roundEndTimer <= 0 && !this.isMatchOver) {
      this.timeRemaining = Math.max(0, this.timeRemaining - dt);
    }

    this.tickFinisherFx(dt);
    this.netcode.decayVisualOffsets(dt);

    const localIdx = this.config.localPlayerIndex ?? -1;
    const isPlayingGuest =
      this.config.mode !== 'online_spectator' &&
      localIdx >= 0 &&
      localIdx < this.fighters.length &&
      this.roundIntroTimer <= 0 &&
      this.roundEndTimer <= 0 &&
      !this.isMatchOver;

    const nowPerf = performance.now();
    if (isPlayingGuest) {
      const localFighter = this.fighters[localIdx];
      const localInp = this.input.getPlayerInput(0);
      const flags = extractInputFlags(localInp);
      const nextSeq = ++this.lastLocalInputSeq;

      // Record & transmit monotonic per-frame input (only send held heartbeat every ~20ms to stay crisp & lean)
      this.netcode.recordLocalInput(
        nextSeq,
        dt,
        flags,
        localInp.justPressed.up,
        localFighter.facing,
        this.globalTime
      );
      if (this.onLocalInputTick) {
        let changed = this.prevExportedActions === null || localInp.doubleTapDashDir !== 0;
        if (!changed && this.prevExportedActions) {
          for (const k of Object.keys(flags) as ControlAction[]) {
            if (flags[k] !== this.prevExportedActions[k]) {
              changed = true;
              break;
            }
          }
        }
        if (changed || nowPerf - this.lastInputEmitPerf >= 18) {
          this.prevExportedActions = { ...flags };
          this.lastInputEmitPerf = nowPerf;
          this.onLocalInputTick(nextSeq, flags, localInp.doubleTapDashDir, !changed);
        }
      }

      // Phase 2: Immediate client-side action prediction (anim + anticipation SFX only; hits stay server-authoritative)
      const actionFeedback = this.netcode.predictLocalAction(
        localFighter,
        nextSeq,
        localInp.justPressed,
        flags,
        localInp.doubleTapDashDir
      );
      if (actionFeedback) {
        if (actionFeedback.sfx === 'dash') soundEngine.playSfx('dash');
        else if (actionFeedback.sfx === 'punch') soundEngine.playSfx('punch');
        else if (actionFeedback.sfx === 'click') soundEngine.playSfx('click');
        else if (actionFeedback.sfx === 'explosion') {
          soundEngine.playSfx('explosion');
          if (this.settings.screenFlash) this.screenFlashAlpha = Math.max(this.screenFlashAlpha, 0.25);
          if (this.settings.cameraShake) this.camera.addShake(8);
        } else soundEngine.playSfx('slash');
      }

      // Phase 1: Shared deterministic physics prediction (buffs, weather slip, gravityScale, platforms, vines, walls, fly, rolling)
      this.netcode.predictLocalFighter(
        localFighter,
        flags,
        localInp.justPressed.up,
        dt,
        this.buildPhysicsEnv()
      );
    }

    const posAlpha = 1 - Math.exp(-44 * dt);
    const maxExtrap = this.netcode.getMaxExtrapSec();
    // Adaptive jitter buffer delay based on actual arrival interval & jitter
    const interpDelay = this.netcode.getInterpDelaySec();
    const buf = this.snapBuf;
    let ia = -1;
    let interpU = 0;
    let interpOk = false;
    let beyondLast = 0;
    if (buf.length >= 2 && this.clockOff !== null) {
      const renderT = nowPerf / 1000 - this.clockOff - interpDelay;
      const lastT = buf[buf.length - 1].t;
      if (renderT >= lastT) {
        ia = buf.length - 1;
        beyondLast = Math.min(maxExtrap, renderT - lastT);
        interpOk = true;
      } else if (renderT >= buf[0].t) {
        for (let k = buf.length - 2; k >= 0; k--) {
          if (buf[k].t <= renderT) {
            ia = k;
            const span = buf[k + 1].t - buf[k].t;
            interpU = span > 1e-4 ? Math.min(1, Math.max(0, (renderT - buf[k].t) / span)) : 1;
            interpOk = true;
            break;
          }
        }
      }
    }
    const smoothA = 1 - Math.exp(-44 * dt);
    // Exponentially damped extrapolation factor avoids overshoot/snap when buffer briefly dries up
    const dampedExtrapT = beyondLast > 0 ? (1 - Math.exp(-8.5 * beyondLast)) / 8.5 : 0;
    for (let i = 0; i < this.fighters.length; i++) {
      const f = this.fighters[i];
      const tgt = this.guestFighterTargets[i];
      if (tgt && !(isPlayingGuest && i === localIdx)) {
        if (interpOk && ia >= 0) {
          const A = buf[ia].fs[i];
          const B = ia + 1 < buf.length ? buf[ia + 1].fs[i] : A;
          if (A && B) {
            let tx: number;
            let ty: number;
            if (ia + 1 >= buf.length) {
              const grav = computeFighterGravity(f.def.id, this.map.gravityScale, A.juggleHitsTaken);
              tx = A.x + A.vx * dampedExtrapT;
              ty =
                A.grounded && A.vy >= 0
                  ? A.y
                  : Math.min(
                      this.map.groundY,
                      A.y + A.vy * dampedExtrapT + 0.5 * grav * dampedExtrapT * dampedExtrapT
                    );
            } else if (Math.hypot(B.x - A.x, B.y - A.y) > 200) {
              tx = interpU > 0.5 ? B.x : A.x;
              ty = interpU > 0.5 ? B.y : A.y;
            } else {
              tx = A.x + (B.x - A.x) * interpU;
              ty = A.y + (B.y - A.y) * interpU;
            }
            tx = Math.max(42, Math.min(this.map.worldWidth - 42, tx));
            if (Math.hypot(tx - f.x, ty - f.y) > 150) {
              f.x = tx;
              f.y = ty;
            } else {
              f.x += (tx - f.x) * smoothA;
              f.y += (ty - f.y) * smoothA;
            }
          }
        } else {
          const rawExtrap = Math.min(maxExtrap, Math.max(0, (nowPerf - tgt.receivedAt) / 1000));
          const extrapSec = (1 - Math.exp(-8.5 * rawExtrap)) / 8.5;
          const grav = computeFighterGravity(f.def.id, this.map.gravityScale, f.juggleHitsTaken);
          const targetX = Math.max(42, Math.min(this.map.worldWidth - 42, tgt.x + tgt.vx * extrapSec));
          const targetY =
            tgt.grounded && tgt.vy >= 0
              ? tgt.y
              : Math.min(
                  this.map.groundY,
                  tgt.y + tgt.vy * extrapSec + 0.5 * grav * extrapSec * extrapSec
                );
          f.x += (targetX - f.x) * posAlpha;
          f.y += (targetY - f.y) * posAlpha;
        }
      }
      f.animTime += dt;
      f.hitFlashTimer = Math.max(0, f.hitFlashTimer - dt);
      f.squashX += (1 - f.squashX) * Math.min(1, dt * 12);
      f.squashY += (1 - f.squashY) * Math.min(1, dt * 12);
      if (f.hp > 0 && f.isRageActive && Math.random() < 0.35 && this.settings.graphicsQuality !== 'potato') {
        this.pool.spawnParticle(
          f.x + (Math.random() - 0.5) * 38,
          f.y - Math.random() * 75,
          0,
          -65,
          3.5,
          '#F59E0B',
          0.35,
          'circle',
          0
        );
      }
      if (f.hp > 0 && f.burnTimer > 0 && Math.random() < 0.25 && this.settings.graphicsQuality !== 'potato') {
        this.pool.spawnParticle(
          f.x + (Math.random() - 0.5) * 26,
          f.y - 30 - Math.random() * 45,
          0,
          -55,
          3.5,
          '#F97316',
          0.35,
          'circle',
          0
        );
      }
    }

    for (const pr of this.pool.projectiles) {
      if (!pr.active) continue;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.angle += dt * 10;
    }

    for (let i = this.zones.length - 1; i >= 0; i--) {
      this.zones[i].life = Math.max(0, this.zones[i].life - dt);
    }

    for (const m of this.minions) {
      const mTgt = this.guestMinionTargets.get(m.id);
      if (mTgt) {
        const mExtrap = Math.min(0.05, Math.max(0, (nowPerf - mTgt.receivedAt) / 1000));
        const tx = Math.max(24, Math.min(this.map.worldWidth - 24, mTgt.x + mTgt.vx * mExtrap));
        const ty = Math.min(this.map.groundY, mTgt.y + mTgt.vy * mExtrap);
        if (Math.hypot(tx - m.x, ty - m.y) > 95) {
          m.x = tx;
          m.y = ty;
        } else {
          m.x += (tx - m.x) * posAlpha;
          m.y += (ty - m.y) * posAlpha;
        }
      }
      m.hitFlashTimer = Math.max(0, (m.hitFlashTimer ?? 0) - dt);
      const sqX = m.squashX ?? 1;
      const sqY = m.squashY ?? 1;
      m.squashX = sqX + (1 - sqX) * Math.min(1, dt * 12);
      m.squashY = sqY + (1 - sqY) * Math.min(1, dt * 12);
    }

    this.pool.update(dt);
    this.updateCamera(dt);

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.05) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  private update(dt: number): void {
    if (this.isOnlineGuest) {
      this.updateOnlineGuest(dt);
      return;
    }
    this.globalTime += dt;
    this.screenFlashAlpha = Math.max(0, this.screenFlashAlpha - dt * 2.4);
    this.tickFinisherFx(dt);

    if (this.rageCutin) {
      this.rageCutin.timer -= dt;
      if (this.rageCutin.timer <= 0) {
        this.rageCutin = null;
        this.emitHud();
      }
      return;
    }

    if (this.hitStopTimer > 0) {
      this.hitStopTimer -= dt;
      this.pool.update(dt * 0.25);
      return;
    }

    if (this.isMatchOver) {
      this.pool.update(dt);
      return;
    }

    // Round Intro Countdown
    if (this.roundIntroTimer > 0) {
      this.roundIntroTimer = Math.max(0, this.roundIntroTimer - dt);
      if (this.roundIntroTimer <= 0 && this.isResumingTowerBattle) {
        this.isResumingTowerBattle = false;
        this.playSfx('rage');
      }
      this.updateCamera(dt);
      this.hudEmitAccum += dt;
      if (this.hudEmitAccum >= 0.05) {
        this.hudEmitAccum = 0;
        this.emitHud();
      }
      return;
    }

    // Round Ending Slow-Mo transition + Smooth HP drain on KO
    if (this.roundEndTimer > 0) {
      this.roundEndTimer -= dt;
      const isKO = this.getTeamStandingCount(0) === 0 || this.getTeamStandingCount(1) === 0;
      const slowDt = isKO ? dt * 0.24 : dt * 0.45;

      for (const f of this.fighters) {
        f.animTime += slowDt;
        f.hitFlashTimer = Math.max(0, f.hitFlashTimer - slowDt);
        if (f.hp <= 0) {
          const drainRate = Math.max(220, f.maxHp * 0.65);
          f.delayedHp = Math.max(0, f.delayedHp - drainRate * dt);
          f.animState = 'death';
        } else if (f.delayedHp > f.hp) {
          f.delayedHp = Math.max(f.hp, f.delayedHp - 280 * dt);
        }
        this.applyPhysics(slowDt, f);
        f.vx *= Math.pow(0.25, slowDt);
      }

      this.pool.update(slowDt);
      this.updateCamera(dt * 0.55);

      if (!this.isDemo && !this.isSkillPreview) {
        this.replaySampleAccum += dt;
        if (this.replaySampleAccum >= 0.04) {
          this.replaySampleAccum = 0;
          this.recordReplaySample();
        }
      }

      this.hudEmitAccum += dt;
      if (this.hudEmitAccum >= 0.033) {
        this.hudEmitAccum = 0;
        this.emitHud();
      }

      if (this.roundEndTimer <= 0) {
        this.advanceRoundOrFinish();
      }
      return;
    }

    this.matchElapsed += dt;

    // Timer
    if (this.timeRemaining > 0) {
      this.timeRemaining = Math.max(0, this.timeRemaining - dt);
      if (this.timeRemaining === 0) {
        this.handleRoundTimeOut();
        return;
      }
    }

    // Dynamic Weather & Weather Gameplay Hazards
    this.updateWeatherSystem(dt);

    // Stage Environmental Hazards (Broken Platform Respawn, Forest Vines, Volcano Magma)
    this.updateStageHazards(dt);

    // Poll Player Inputs & Update All Fighters
    if (!this.isDemo) {
      this.input.poll(dt);
    }

    if (this.raidBannerTimer > 0) {
      this.raidBannerTimer = Math.max(0, this.raidBannerTimer - dt);
      if (this.raidBannerTimer === 0) this.raidBannerText = null;
    }

    if (this.isBossFight) {
      this.updateRaidBossController(dt);
    }
    if (this.isRaidCoop) {
      this.updateRaidDownedAndRevive(dt);
    }

    const aiDiff: BotDifficulty = this.isDemo ? 'hard' : this.config.botDifficulty;

    const emptyInput = GameEngine.EMPTY_INPUT;

    for (let i = 0; i < this.fighters.length; i++) {
      const f = this.fighters[i];
      const targetOpp = f.def.id === RAID_BOSS_ID ? this.getRaidAggroTarget(f) : this.getNearestEnemy(f);
      let inp: PlayerInputState;
      if (f.hp <= 0 || f.isDowned) {
        inp = emptyInput;
      } else if (this.config.mode === 'practice' && i === 1) {
        const beh = this.trainingOptions.dummyBehavior;
        if (beh === 'ai_normal' || beh === 'ai_expert') {
          inp = this.botAi.computeInput(
            dt,
            f,
            targetOpp,
            beh === 'ai_expert' ? 'expert' : 'normal',
            this.map,
            this.zones,
            this.weather,
            this.config.rageEnabled
          );
        } else {
          inp = computeTrainingDummyInput(beh, f, targetOpp, this.globalTime, this.practiceDummyPrevInput);
          this.practiceDummyPrevInput = inp;
        }
      } else if (this.isDemo) {
        inp =
          i === 0
            ? this.demoAiP1.computeInput(dt, f, targetOpp, 'hard', this.map, this.zones, this.weather, this.config.rageEnabled)
            : this.botAi.computeInput(dt, f, targetOpp, 'hard', this.map, this.zones, this.weather, this.config.rageEnabled);
      } else if (this.isTowerMonsterFloor && f.team === 1) {
        let ctrl = this.towerBotControllers.get(i);
        if (!ctrl) {
          ctrl = new BotController();
          this.towerBotControllers.set(i, ctrl);
        }
        inp = ctrl.computeInput(
          dt,
          f,
          targetOpp,
          aiDiff,
          this.map,
          this.zones,
          this.weather,
          false // Tower monsters cannot activate Rage
        );
      } else if (this.isOnlineHost && f.def.id !== RAID_BOSS_ID) {
        inp = this.input.getRemoteFighterInput(i);
      } else if (i === 0 && !this.isOnlineHost) {
        inp = this.input.getPlayerInput(0);
      } else if (this.config.mode === 'local_1v1') {
        inp = this.input.getPlayerInput(1);
      } else {
        inp = this.botAi.computeInput(
          dt,
          f,
          targetOpp,
          this.isRaidCoop ? 'expert' : aiDiff,
          this.map,
          this.zones,
          this.weather,
          this.config.rageEnabled
        );
      }
      this.updateFighter(dt, f, targetOpp, inp);
    }

    // Tower Monster spawning: spawn next batch ONLY when all living monsters are cleared OR after 5 seconds
    if (this.isTowerMonsterFloor && !this.isOnlineGuest && !this.isMatchOver && this.roundEndTimer <= 0 && this.roundIntroTimer <= 0) {
      const aliveMonsters = this.getTeamAliveCount(1);
      if (this.towerSpawnedCount < this.towerTotalMonsters) {
        if (aliveMonsters === 0) {
          // Arena cleared -> bring out next mini-batch quickly (0.55s)
          this.towerSpawnTimer = Math.min(this.towerSpawnTimer, 0.55);
        }
        this.towerSpawnTimer -= dt;
        if (this.towerSpawnTimer <= 0 && aliveMonsters < this.towerMaxAlive) {
          const remaining = this.towerTotalMonsters - this.towerSpawnedCount;
          const batchSize = Math.min(2, this.towerMaxAlive - aliveMonsters, remaining);
          for (let b = 0; b < batchSize; b++) {
            this.spawnNextTowerCharacterBot(false);
          }
          this.towerSpawnTimer = this.towerSpawnInterval;
        } else if (this.towerSpawnTimer <= 0) {
          this.towerSpawnTimer = this.towerSpawnInterval;
        }
      }
    }

    // Practice Mode: Auto-revive on 0 HP & auto-heal Dummy after 2.5s out of hitstun
    if (this.config.mode === 'practice') {
      for (let i = 0; i < this.fighters.length; i++) {
        const pf = this.fighters[i];
        if (pf.hp <= 0) {
          pf.hp = pf.maxHp;
          pf.delayedHp = pf.maxHp;
          pf.stunTimer = 0;
          pf.rootTimer = 0;
          pf.burnTimer = 0;
          pf.poisonTimer = 0;
          pf.freezeTimer = 0;
          pf.timeStopTimer = 0;
          pf.antiHealTimer = 0;
          pf.antiHealFactor = 0;
          pf.actionLockTimer = 0;
          this.pool.spawnFloatingText(pf.x, pf.y - 102, i === 1 ? 'DUMMY HỒI PHỤC!' : 'HỒI PHỤC!', '#34D399', true, 1.05);
        }
      }
      const dummy = this.fighters[1];
      if (
        this.trainingOptions.autoRegenHp &&
        dummy &&
        dummy.hp < dummy.maxHp &&
        this.globalTime - dummy.lastHitTakenTime >= 2.5 &&
        dummy.stunTimer <= 0 &&
        dummy.rootTimer <= 0 &&
        dummy.freezeTimer <= 0 &&
        dummy.timeStopTimer <= 0
      ) {
        dummy.hp = dummy.maxHp;
        dummy.delayedHp = dummy.maxHp;
        dummy.burnTimer = 0;
        dummy.poisonTimer = 0;
        dummy.antiHealTimer = 0;
        dummy.antiHealFactor = 0;
        dummy.juggleHitsTaken = 0;
        this.pool.spawnFloatingText(dummy.x, dummy.y - 98, 'DUMMY FULL 4000 HP', '#34D399', false, 0.92);
      }
      const p1 = this.fighters[0];
      if (p1) {
        if (this.trainingOptions.infiniteRage) p1.rage = 100;
        if (this.trainingOptions.noCooldowns) {
          p1.skillCooldowns = [0, 0, 0];
          p1.dashCooldown = 0;
        }
        const dbg = collectDebugHitboxes(this.fighters, this.pool.projectiles);
        const isActive = Boolean(p1.activeHitbox?.active);
        const activeSkill = p1.activeHitbox?.skillId
          ? p1.def.skills.find((s) => s.id === p1.activeHitbox.skillId)
          : undefined;
        const dmgEst = Math.round(
          activeSkill ? activeSkill.damage : p1.baseDamage * (p1.activeHitbox?.isHeavy ? 1.45 : 1.0)
        );
        const startup = isActive ? (p1.activeHitbox.isHeavy ? 8 : 5) : 0;
        const activeFrames = isActive ? (p1.activeHitbox.isHeavy ? 7 : 5) : 0;
        const recovery = isActive ? (p1.activeHitbox.isHeavy ? 14 : 9) : 0;
        const hitstun = isActive ? (p1.activeHitbox.isHeavy ? 22 : 14) : 0;
        const blockstun = isActive ? (p1.activeHitbox.isHeavy ? 13 : 8) : 0;
        this.lastFrameData = {
          lastMoveName: activeSkill?.name || (isActive ? (p1.activeHitbox.isHeavy ? 'Đòn mạnh' : 'Đòn thường') : p1.animState),
          lastMoveDamage: isActive ? dmgEst : 0,
          startupFrames: startup,
          activeFrames,
          recoveryFrames: recovery,
          hitstunFrames: hitstun,
          blockstunFrames: blockstun,
          frameAdvantage: hitstun - recovery,
          distancePx: dummy ? Math.round(Math.hypot(dummy.x - p1.x, dummy.y - p1.y)) : 0,
          p1State: p1.animState,
          p2State: dummy ? dummy.animState : 'idle',
          activeHitboxCount: dbg.filter((b) => b.kind === 'hitbox' || b.kind === 'projectile').length,
        };
      }
    }

    // Track minimum P1 HP % for Clutch Comeback achievement
    if (this.fighters[0].hp > 0) {
      this.p1MinHpPct = Math.min(this.p1MinHpPct, this.fighters[0].hp / this.fighters[0].maxHp);
    }

    // Check Banana Guy vs Bò Chiến Binh Laser Clash (40%/40% win, 0.3s window, <=100px Y or grounded)
    this.updateBeamClash(dt);

    // Check Melee Hitboxes & Active Beams & Rolling Attacks
    this.resolveFighterAttacks(dt);

    // Update Minions
    this.updateMinions(dt);

    // Update Ground Zones
    this.updateZones(dt);

    // Update Projectiles
    this.updateProjectiles(dt);

    // Update Particles & Floating Text
    this.pool.update(dt);

    // Update Camera
    this.updateCamera(dt);

    if (!this.isDemo && !this.isSkillPreview && this.config.mode !== 'practice') {
      this.replaySampleAccum += dt;
      if (this.replaySampleAccum >= 0.04) {
        this.replaySampleAccum = 0;
        this.recordReplaySample();
      }
    }

    // Check KO Victory (in Tower monster floors, win only after ALL 10-20 monsters have spawned and died)
    const team0Out = this.getTeamStandingCount(0) === 0;
    const team1Out =
      this.getTeamStandingCount(1) === 0 &&
      (!this.isTowerMonsterFloor || this.towerSpawnedCount >= this.towerTotalMonsters);
    if (this.config.mode !== 'practice' && (team0Out || team1Out)) {
      this.handleRoundKO();
    }

    // Emit HUD ~15fps for crisp React bars with low reconciliation overhead
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.066) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  private updateCamera(dt: number): void {
    this.cameraPoints.length = 0;
    for (let i = 0; i < this.fighters.length; i++) {
      const f = this.fighters[i];
      if (f.hp > 0) this.cameraPoints.push({ x: f.x, y: f.y });
    }
    if (this.cameraPoints.length === 0) {
      for (let i = 0; i < this.fighters.length; i++) {
        const f = this.fighters[i];
        this.cameraPoints.push({ x: f.x, y: f.y });
      }
    }
    this.camera.updatePoints(
      dt,
      this.cameraPoints,
      this.map.worldWidth,
      this.map.worldHeight,
      this.canvas?.width ?? 1280,
      this.canvas?.height ?? 720,
      this.settings.cameraShake,
      this.compactMobileView
    );
  }

  private updateWeatherSystem(dt: number): void {
    if (this.config.dynamicWeather) {
      this.dynamicWeatherTimer -= dt;
      if (this.dynamicWeatherTimer <= 0) {
        this.dynamicWeatherTimer = 22 + Math.random() * 10;
        const pool = this.map.allowedWeathers;
        const next = pool[Math.floor(Math.random() * pool.length)];
        if (next && next !== this.weather) {
          this.weather = next;
          this.pool.spawnFloatingText(
            this.camera.x,
            this.camera.y - 110,
            `Thời tiết: ${WEATHER_CATALOG[next].name}`,
            WEATHER_CATALOG[next].color,
            true,
            1.15
          );
        }
      }
    }

    if (!this.config.weatherEffectsEnabled) return;

    // Rain / Thunderstorm spawns puddles
    if (this.weather === 'rain' || this.weather === 'thunderstorm') {
      this.puddleSpawnTimer -= dt;
      if (this.puddleSpawnTimer <= 0) {
        this.puddleSpawnTimer = 4.2;
        if (this.zones.filter((z) => z.kind === 'puddle').length < 4) {
          this.zones.push({
            id: this.nextUid('puddle'),
            ownerIndex: -1,
            kind: 'puddle',
            x: 240 + Math.random() * (this.map.worldWidth - 480),
            y: this.map.groundY,
            radius: 75,
            life: 14,
            maxLife: 14,
            tickTimer: 0,
            damagePerTick: 0,
            color: '#38BDF8',
          });
        }
      }
    }

    // Thunderstorm strikes with warning rings!
    if (this.weather === 'thunderstorm') {
      this.lightningSpawnTimer -= dt;
      if (this.lightningSpawnTimer <= 0) {
        this.lightningSpawnTimer = 4.5 + Math.random() * 3;
        const alive = this.fighters.filter((f) => f.hp > 0);
        const target = alive[Math.floor(Math.random() * alive.length)] || this.fighters[0];
        const strikeX = Math.max(120, Math.min(this.map.worldWidth - 120, target.x + (Math.random() - 0.5) * 140));
        this.zones.push({
          id: this.nextUid('lwarn'),
          ownerIndex: -1,
          kind: 'lightning_warn',
          x: strikeX,
          y: this.map.groundY,
          radius: 56,
          life: 1.15,
          maxLife: 1.15,
          tickTimer: 0,
          damagePerTick: 85,
          color: '#FACC15',
        });
      }
    }
  }

  private updateStageHazards(dt: number): void {
    // 1. Broken platform respawn countdown (10s)
    for (let i = 0; i < this.platformBrokenTimers.length; i++) {
      if (this.platformBrokenTimers[i] > 0) {
        this.platformBrokenTimers[i] -= dt;
        if (this.platformBrokenTimers[i] <= 0) {
          this.platformBrokenTimers[i] = 0;
          const plat = this.map.platforms[i];
          if (plat) {
            const px = getPlatformDynamicX(plat, this.globalTime);
            this.pool.spawnBurst(
              px + plat.w * 0.5,
              plat.y + plat.h * 0.5,
              14,
              this.map.accentColor,
              70,
              210,
              3,
              6,
              0.42,
              this.settings.graphicsQuality,
              'spark',
              40
            );
            this.pool.spawnFloatingText(px + plat.w * 0.5, plat.y - 16, 'PLATFORM HỒI PHỤC!', this.map.accentColor, false, 0.85);
          }
        }
      }
    }

    // 2. Forest Vines idle gentle sway when unattached
    if (this.map.vines && this.vineStates.length === this.map.vines.length) {
      for (let i = 0; i < this.map.vines.length; i++) {
        const occupied = this.fighters.some((fg) => fg.attachedVineId === this.map.vines![i].id);
        if (!occupied) {
          const vs = this.vineStates[i];
          const targetRest = Math.sin(this.globalTime * 1.3 + i * 1.4) * 0.08;
          vs.angularVel += (targetRest - vs.angle) * 12 * dt;
          vs.angularVel *= Math.pow(0.25, dt);
          vs.angle += vs.angularVel * dt;
        }
      }
    }

    // 3. Volcano Map: Eruptions drop random magma fireballs across the arena!
    if (this.map.id === 'volcano' && !this.isSkillPreview) {
      this.volcanoMagmaTimer -= dt;
      if (this.volcanoMagmaTimer <= 0) {
        this.volcanoMagmaTimer = 2.6 + Math.random() * 2.1;
        const count = Math.random() < 0.35 ? 2 : 1;
        for (let m = 0; m < count; m++) {
          const dropX = 160 + Math.random() * (this.map.worldWidth - 320);
          this.pool.spawnProjectile({
            id: this.nextUid('magma'),
            ownerIndex: -1,
            skillId: 'volcano_magma',
            element: 'fire',
            x: dropX,
            y: 45 - m * 70,
            vx: (Math.random() - 0.5) * 180,
            vy: 180 + Math.random() * 140,
            radius: 20,
            damage: 65,
            knockbackX: (Math.random() < 0.5 ? -1 : 1) * 260,
            knockbackY: -280,
            life: 2.8,
            maxLife: 2.8,
            color: '#F97316',
            kind: 'volcano_magma',
            gravity: 660,
            bounces: 0,
            piercing: false,
            angle: 0,
            explodeRadius: 95,
            burnDuration: 2.5,
            breaksPlatforms: true,
          });
        }
        // Background crater eruption sparks
        this.pool.spawnBurst(
          this.map.worldWidth * 0.5,
          280,
          8,
          '#EF4444',
          120,
          340,
          3,
          7,
          0.55,
          this.settings.graphicsQuality,
          'spark',
          260
        );
      }
    }
  }

  private updateFighter(
    dt: number,
    f: FighterEntity,
    opp: FighterEntity,
    inp: PlayerInputState
  ): void {
    f.animTime += dt;
    f.hitFlashTimer = Math.max(0, f.hitFlashTimer - dt);
    f.invulnTimer = Math.max(0, f.invulnTimer - dt);
    f.dashCooldown = Math.max(0, f.dashCooldown - dt);
    f.attackCooldown = Math.max(0, f.attackCooldown - dt);
    f.dropThroughTimer = Math.max(0, f.dropThroughTimer - dt);
    const isBigGoku = f.def.id === 'goku' && f.isRageActive;
    f.width = isBigGoku ? 140 : 50;
    f.height = isBigGoku ? 255 : 88;

    // Delayed HP bar smooth drain
    if (f.delayedHp > f.hp) {
      f.delayedHp = Math.max(f.hp, f.delayedHp - 220 * dt);
    } else {
      f.delayedHp = f.hp;
    }

    // Squash & stretch recovery
    f.squashX += (1 - f.squashX) * Math.min(1, dt * 14);
    f.squashY += (1 - f.squashY) * Math.min(1, dt * 14);

    // Skill Cooldowns (ticks 1.4x faster while Boss Slayer surge is active)
    const cdTickDt = f.bossSlayerTimer > 0 ? dt * 1.4 : dt;
    for (let i = 0; i < 3; i++) {
      f.skillCooldowns[i] = Math.max(0, f.skillCooldowns[i] - cdTickDt);
    }
    f.boBeamLockTimer = Math.max(0, f.boBeamLockTimer - dt);

    // Combo & Juggle Timers
    if (f.comboTimer > 0) {
      f.comboTimer -= dt;
      if (f.comboTimer <= 0) {
        f.comboCount = 0;
        f.comboMultiplier = 1;
        if (!this.isDemo && !this.isSkillPreview) {
          this.comboRecorder.markComboEnded(f.index, this.globalTime);
        }
      }
    }
    if (f.juggleResetTimer > 0) {
      f.juggleResetTimer -= dt;
      if (f.juggleResetTimer <= 0) {
        f.juggleHitsTaken = 0;
      }
    }
    if (f.attackResetTimer > 0) {
      f.attackResetTimer -= dt;
      if (f.attackResetTimer <= 0) f.attackStep = 0;
    }

    // Buff & Status Timers
    f.tankerTimer = Math.max(0, f.tankerTimer - dt);
    f.reflectTimer = Math.max(0, f.reflectTimer - dt);
    f.parryTimer = Math.max(0, f.parryTimer - dt);
    f.invisTimer = Math.max(0, f.invisTimer - dt);
    f.infinityTimer = Math.max(0, f.infinityTimer - dt);
    f.gojoContactCooldown = Math.max(0, f.gojoContactCooldown - dt);
    f.sukunaDashComboTimer = Math.max(0, f.sukunaDashComboTimer - dt);
    f.sukunaCounterTimer = Math.max(0, f.sukunaCounterTimer - dt);
    f.megumiShadowCooldown = Math.max(0, f.megumiShadowCooldown - dt);
    f.vineCooldown = Math.max(0, f.vineCooldown - dt);
    f.wallCooldown = Math.max(0, f.wallCooldown - dt);
    f.strangeSuspendedTimer = Math.max(0, f.strangeSuspendedTimer - dt);
    f.lmsTimer = Math.max(0, f.lmsTimer - dt);
    f.chiliTimer = Math.max(0, f.chiliTimer - dt);
    f.stunTimer = f.def.id === 'steve' ? 0 : Math.max(0, f.stunTimer - dt);
    f.rootTimer = Math.max(0, f.rootTimer - dt);
    f.slowTimer = Math.max(0, f.slowTimer - dt);
    const prevFreeze = f.freezeTimer;
    f.freezeTimer = Math.max(0, f.freezeTimer - dt);
    if (prevFreeze > 0 && f.freezeTimer <= 0 && f.freezeEndSlowDuration > 0) {
      f.slowTimer = Math.max(f.slowTimer, f.freezeEndSlowDuration);
      f.freezeEndSlowDuration = 0;
      this.pool.spawnFloatingText(f.x, f.y - 98, 'TAN BĂNG (LÀM CHẬM)!', '#38BDF8', false, 0.96);
    }
    f.flyTimer = Math.max(0, f.flyTimer - dt);
    f.hanaFlyBanTimer = Math.max(0, f.hanaFlyBanTimer - dt);
    f.tanjiroCounterTimer = Math.max(0, f.tanjiroCounterTimer - dt);
    f.timeStopTimer = Math.max(0, f.timeStopTimer - dt);
    f.antiHealTimer = Math.max(0, f.antiHealTimer - dt);
    if (f.antiHealTimer <= 0) f.antiHealFactor = 0;
    f.bossWeakenTimer = Math.max(0, f.bossWeakenTimer - dt);
    f.bossSlayerTimer = Math.max(0, f.bossSlayerTimer - dt);
    f.bananaBowTimer = Math.max(0, f.bananaBowTimer - dt);
    f.greenBananaTimer = Math.max(0, f.greenBananaTimer - dt);
    f.bananaPeelArmorTimer = Math.max(0, f.bananaPeelArmorTimer - dt);
    f.hakariShutterTimer = Math.max(0, f.hakariShutterTimer - dt);
    f.hakariClampTimer = Math.max(0, f.hakariClampTimer - dt);
    if (f.hakariClampTimer <= 0) f.hakariClampBehindDir = 0;
    f.hakariPunchFxTimer = Math.max(0, f.hakariPunchFxTimer - dt);
    f.luffyGear4Timer = Math.max(0, f.luffyGear4Timer - dt);
    f.luffyStretchTimer = Math.max(0, f.luffyStretchTimer - dt);
    f.luffyGiantPunchTimer = Math.max(0, f.luffyGiantPunchTimer - dt);
    f.luffyWallSlamTimer = Math.max(0, f.luffyWallSlamTimer - dt);
    f.binhReflectCooldown = Math.max(0, f.binhReflectCooldown - dt);
    if (f.def.id === 'banana_guy') {
      if (f.bananaBodyMissing && f.skillCooldowns[0] <= 0) {
        f.bananaBodyMissing = false;
      }
      if (f.bananaBunchDepleted && f.skillCooldowns[1] <= 0) {
        f.bananaBunchDepleted = false;
        this.pool.spawnFloatingText(f.x, f.y - 102, 'ĐÃ HỒI NẢI CHUỐI!', '#FACC15', false, 0.95);
      }
    }

    // Gojo Passive: Reset Vô Hạ Hạn when healed > 40% HP; activate for 2s when HP drops below 10%!
    if (f.def.id === 'gojo' && f.infinityUsedThisRound && f.hp > f.maxHp * 0.4) {
      f.infinityUsedThisRound = false;
    }
    if (f.def.id === 'gojo' && f.hp > 0 && f.hp < f.maxHp * 0.1 && !f.infinityUsedThisRound) {
      f.infinityUsedThisRound = true;
      f.infinityTimer = 2.0;
      this.playSfx('adapt');
      this.pool.spawnBurst(f.x, f.y - 45, 22, '#38BDF8', 80, 260, 4, 8, 0.55, this.settings.graphicsQuality, 'ring', 0);
      this.pool.spawnFloatingText(f.x, f.y - 110, 'VÔ HẠ HẠN (2s)!', '#38BDF8', true, 1.3);
    }

    // Chronos History Recording
    if (f.def.id === 'chronos') {
      if (f.history.length === 0 || this.globalTime - f.history[f.history.length - 1].t >= 0.2) {
        f.history.push({ t: this.globalTime, x: f.x, y: f.y, hp: f.hp });
        if (f.history.length > 20) f.history.shift();
      }
    }

    // Universal Passive Regen: 6 HP/s for all playable characters (Spider-Man 10 HP/s, Rage C1 14 HP/s; Raid Boss 15 HP/s)
    if (f.hp > 0 && !f.isDowned && f.hp < f.maxHp && f.timeStopTimer <= 0) {
      const baseRegen =
        f.def.id === RAID_BOSS_ID
          ? 15
          : f.def.id === 'spiderman'
            ? f.spiderBuffTimer > 0
              ? 14
              : 10
            : 6;
      this.applyHeal(f, dt * (baseRegen + f.hpRegenPerSec) * (f.regenBoostMult || 1));
    }

    // Kashimo Rage C1: 3 Electric Orbs firing auto-aim lightning beams
    if (f.kashimoOrbTimer > 0 && f.hp > 0 && f.timeStopTimer <= 0) {
      f.kashimoOrbTimer = Math.max(0, f.kashimoOrbTimer - dt);
      const beamTarget = this.getNearestEnemy(f);
      if (beamTarget && beamTarget.hp > 0 && beamTarget.megumiShadowTimer <= 0) {
        f.kashimoOrbTargetX = beamTarget.x;
        f.kashimoOrbTargetY = beamTarget.y - 44;
      }
      f.kashimoOrbTick -= dt;
      if (f.kashimoOrbTick <= 0) {
        f.kashimoOrbTick = 0.25;
        this.playSfx('electric');
        if (beamTarget && beamTarget.hp > 0 && beamTarget.megumiShadowTimer <= 0) {
          this.applyDamage(
            f,
            beamTarget,
            f.baseDamage * 0.425,
            'volt_orb_beams',
            'electric',
            (beamTarget.x >= f.x ? 1 : -1) * 70,
            -45,
            false,
            0.45,
            false,
            false,
            f.kashimoOrbCastId
          );
          this.pool.spawnBurst(beamTarget.x, beamTarget.y - 44, 6, '#38BDF8', 50, 150, 2.5, 5, 0.2, this.settings.graphicsQuality, 'spark', 0);
        }
        for (const m of this.minions) {
          if (this.isEnemyMinion(f, m) && m.hp > 0 && Math.hypot(m.x - f.kashimoOrbTargetX, m.y - 26 - f.kashimoOrbTargetY) < 70) {
            this.applyDamageToMinion(f, m, f.baseDamage * 0.425, 'electric', 65, -40, 0.45, false);
          }
        }
      }
    }

    // Kashimo Rage C3: Summon continuous lightning strikes at random spots for 4s
    if (f.kashimoStormTimer > 0 && f.hp > 0 && f.timeStopTimer <= 0) {
      f.kashimoStormTimer = Math.max(0, f.kashimoStormTimer - dt);
      f.kashimoStormTick -= dt;
      if (f.kashimoStormTick <= 0) {
        f.kashimoStormTick = 0.25;
        const strikeX = 75 + Math.random() * Math.max(100, this.map.worldWidth - 150);
        this.triggerLightningStrike(f, strikeX, this.map.groundY, 78, f.baseDamage * 1.1, f.kashimoStormCastId, 0.55, false);
      }
    }

    // Mahoraga Last Man Standing subtle regen (Megumi Rage = 50% Mahoraga: 9 HP/s)
    if (f.lmsTimer > 0 && f.hp > 0 && f.hp < f.maxHp) {
      this.applyHeal(f, dt * 18);
    } else if (f.def.id === 'megumi' && f.isRageActive && f.hp > 0 && f.hp < f.maxHp) {
      this.applyHeal(f, dt * 9);
    }

    // Hakari Jackpot Regen (Rage C3): continuous 50 HP/s
    if (f.hakariJackpotTimer > 0 && f.hp > 0) {
      f.hakariJackpotTimer = Math.max(0, f.hakariJackpotTimer - dt);
      if (f.hp < f.maxHp) {
        this.applyHeal(f, dt * HAKARI_CONSTANTS.JACKPOT_REGEN_PER_SEC);
      }
      if (Math.random() < 0.4 && this.settings.combatEffects) {
        this.pool.spawnParticle(
          f.x + (Math.random() - 0.5) * 34,
          f.y - 16 - Math.random() * 58,
          (Math.random() - 0.5) * 30,
          -95,
          4.2,
          '#86EFAC',
          0.38,
          'circle',
          0
        );
      }
    }

    // Burn DoT
    const dotParticleChanceMult =
      this.settings.graphicsQuality === 'potato' || this.settings.graphicsQuality === 'low'
        ? 0
        : this.settings.graphicsQuality === 'medium'
          ? 0.5
          : 1;
    if (f.burnTimer > 0) {
      f.burnTimer -= dt;
      const burnMult = f.def.id === 'pyra' ? 0.2 : 1;
      f.hp = Math.max(1, f.hp - f.burnDps * burnMult * dt);
      if (dotParticleChanceMult > 0 && Math.random() < 0.25 * dotParticleChanceMult && this.settings.combatEffects) {
        this.pool.spawnParticle(f.x + (Math.random() - 0.5) * 24, f.y - 40, 0, -55, 4, '#F97316', 0.35, 'circle', 0);
      }
    }

    // Poison DoT
    if (f.poisonTimer > 0 && f.hp > 0) {
      f.poisonTimer = Math.max(0, f.poisonTimer - dt);
      f.hp = Math.max(1, f.hp - f.poisonDps * dt);
      if (dotParticleChanceMult > 0 && Math.random() < 0.28 * dotParticleChanceMult && this.settings.combatEffects) {
        this.pool.spawnParticle(f.x + (Math.random() - 0.5) * 26, f.y - 44, (Math.random() - 0.5) * 24, -45, 4.5, '#84CC16', 0.4, 'circle', 0);
      }
    }

    // Sleep Regen (Xị Béo Rage C3: 30 HP/s for 3s; Bình Tubi Rage C3: Sleep WITHOUT healing)
    if (f.sleepTimer > 0 && f.hp > 0) {
      const prevSleepBucket = Math.floor(f.sleepTimer * 1.4);
      f.sleepTimer = Math.max(0, f.sleepTimer - dt);
      if (!f.sleepNoHeal) {
        this.applyHeal(f, 30 * dt);
      }
      if (Math.floor(f.sleepTimer * 1.4) !== prevSleepBucket) {
        this.pool.spawnFloatingText(
          f.x + (Math.random() - 0.5) * 18,
          f.y - 95,
          f.sleepNoHeal ? 'Zzz' : 'Zzz +HP',
          f.sleepNoHeal ? '#C084FC' : '#A3E635',
          false,
          0.85
        );
      }
      if (f.sleepTimer <= 0) {
        f.sleepNoHeal = false;
      }
    }

    // Xị Béo Passive: Periodically eats snacks to heal 10% maxHp
    if (f.def.id === 'xi_beo' && f.hp > 0 && f.timeStopTimer <= 0) {
      f.xiBeoFoodTimer -= dt;
      if (f.xiBeoFoodTimer <= 0) {
        f.xiBeoFoodTimer = 8.5;
        const healAmt = Math.ceil(f.maxHp * 0.1);
        const actual = Math.max(0, Math.ceil(this.applyHeal(f, healAmt)));
        this.playSfx('heal');
        this.pool.spawnBurst(f.x, f.y - 52, 8, '#F59E0B', 40, 140, 3, 6, 0.38, this.settings.graphicsQuality, 'circle', 180);
        this.pool.spawnFloatingText(
          f.x,
          f.y - 98,
          actual > 0 ? `ĂN VẶT +${actual} HP!` : 'ĂN VẶT!',
          '#FBBF24',
          false,
          1.02
        );
      }
    }

    // Banana Guy Passive: Every 10s drops a banana peel zone beneath him
    if (f.def.id === 'banana_guy' && f.hp > 0 && f.timeStopTimer <= 0) {
      f.bananaPeelTimer -= dt;
      if (f.bananaPeelTimer <= 0) {
        f.bananaPeelTimer = 10.0;
        this.zones.push({
          id: this.nextUid('bpeel'),
          ownerIndex: f.index,
          kind: 'banana_peel',
          x: f.x,
          y: this.getSupportSurfaceY(f.x, f.y - 6),
          radius: 30,
          life: 15,
          maxLife: 15,
          tickTimer: 0,
          damagePerTick: 0,
          color: '#FACC15',
          castId: ++this.skillCastSeq,
        });
        this.playSfx('click');
        this.pool.spawnBurst(f.x, f.y - 8, 6, '#FACC15', 40, 120, 3, 5, 0.25, this.settings.graphicsQuality, 'circle', 200);
        this.pool.spawnFloatingText(f.x, f.y - 88, 'ĐẶT VỎ CHUỐI!', '#FACC15', false, 0.92);
      }
    }

    // Rage Mode Timer
    if (f.isRageActive) {
      f.rageRemaining -= dt;
      const maxRageDur = f.def.id === 'sukuna' ? 8.5 : 10;
      f.rage = Math.max(0, (f.rageRemaining / maxRageDur) * 100);
      if (f.def.id === 'sukuna' && f.rageRemaining > 0 && f.hp > 0) {
        // Sukuna Rage drawback: self-burn cursed drain (18 HP/s, never below 1 HP)
        f.hp = Math.max(1, f.hp - 18 * dt);
        if (Math.random() < 0.35 && this.settings.combatEffects) {
          this.pool.spawnParticle(
            f.x + (Math.random() - 0.5) * 34,
            f.y - 24 - Math.random() * 54,
            (Math.random() - 0.5) * 45,
            -110,
            4.5,
            '#DC2626',
            0.35,
            'circle',
            0
          );
        }
      }
      if (f.def.id === 'gojo' && f.rageRemaining > 5.0 && f.hp > 0) {
        for (const enemy of this.getEnemies(f, true)) {
          if (enemy.def.id !== 'steve') {
            enemy.stunTimer = Math.max(enemy.stunTimer, Math.min(0.25, f.rageRemaining - 5.0));
            enemy.isBlocking = false;
            enemy.activeHitbox.active = false;
            enemy.milkCharge = 0;
          }
        }
        for (const m of this.minions) {
          if (this.isEnemyMinion(f, m) && m.hp > 0) {
            m.stunTimer = Math.max(m.stunTimer || 0, Math.min(0.25, f.rageRemaining - 5.0));
          }
        }
      } else if (f.def.id === 'gojo' && f.rageRemaining <= 5.0 && !f.gojoDomainUnlockAnnounced) {
        f.gojoDomainUnlockAnnounced = true;
        for (const enemy of this.getEnemies(f, false)) {
          if (enemy.def.id !== 'steve') enemy.stunTimer = 0;
        }
        for (const m of this.minions) {
          if (this.isEnemyMinion(f, m)) m.stunTimer = 0;
        }
        this.pool.spawnFloatingText(f.x, f.y - 115, 'MỞ KHÓA 3 CHIÊU!', '#C084FC', true, 1.15);
      }
      if (Math.random() < 0.35 && this.settings.combatEffects) {
        this.pool.spawnParticle(
          f.x + (Math.random() - 0.5) * 32,
          f.y - 20 - Math.random() * 50,
          (Math.random() - 0.5) * 40,
          -90,
          4,
          f.def.id === 'gojo'
            ? '#A855F7'
            : f.def.id === 'sukuna'
              ? '#DC2626'
              : f.def.id === 'hakari'
                ? '#4ADE80'
                : '#F59E0B',
          0.4,
          'circle',
          0
        );
      }
      if (f.rageRemaining <= 0) {
        f.isRageActive = false;
        f.rage = 0;
        f.bananaBunchActive = false;
        f.bananaBunchDepleted = false;
        f.bananaPeelArmorTimer = 0;
        if (f.def.id === 'gojo') {
          for (const enemy of this.getEnemies(f, false)) {
            if (enemy.def.id !== 'steve') enemy.stunTimer = 0;
          }
          for (const m of this.minions) {
            if (this.isEnemyMinion(f, m)) m.stunTimer = 0;
          }
        }
      }
    }

    // Ninja Shadow Execution Delayed Assassination
    if (f.shadowExecTimer > 0) {
      f.shadowExecTimer -= dt;
      if (f.shadowExecTimer <= 0 && f.hp > 0) {
        f.invisTimer = 0;
        const execCastId = f.shadowExecCastId;
        const botBlind = (this.config.mode === 'vs_bot' || this.config.mode === 'boss') && f.index === 1 && opp.invisTimer > 0;
        if (botBlind) {
          // Bot cannot wallhack-teleport onto an invisible player!
          f.x = Math.max(60, Math.min(this.map.worldWidth - 60, f.x + f.facing * 130));
          this.pool.spawnSlashTrail(f.x + f.facing * 35, f.y - 45, 0, 60, '#C084FC');
          this.playSfx('slash');
          if (Math.hypot(opp.x - f.x, opp.y - f.y) < 110) {
            this.applyDamage(
              f,
              opp,
              f.def.skills[2].damage * (f.isRageActive ? 1.35 : 1),
              'ninja_exec',
              'shadow',
              f.facing * 320,
              -260,
              f.isRageActive,
              f.isRageActive ? 1.0 : 0,
              true,
              false,
              execCastId
            );
          }
        } else {
          f.x = Math.max(60, Math.min(this.map.worldWidth - 60, opp.x - opp.facing * 60));
          f.y = opp.y;
          f.facing = opp.x >= f.x ? 1 : -1;
          this.pool.spawnSlashTrail(opp.x, opp.y - 45, 0, 60, '#C084FC');
          this.playSfx('slash');
          this.applyDamage(
            f,
            opp,
            f.def.skills[2].damage * (f.isRageActive ? 1.35 : 1),
            'ninja_exec',
            'shadow',
            f.facing * 320,
            -260,
            f.isRageActive,
            f.isRageActive ? 1.0 : 0,
            true,
            false,
            execCastId
          );
        }
      }
    }

    // Bình Tubi C3: Stealth Ambush -> Appear Behind + Knockback + Stun
    if (f.binhAmbushTimer > 0) {
      f.binhAmbushTimer -= dt;
      if (f.binhAmbushTimer <= 0 && f.hp > 0) {
        f.invisTimer = 0;
        const ambushCastId = f.binhAmbushCastId;
        const ambushDmg = f.def.skills[2].damage * (f.isRageActive ? 1.25 : 1) * (f.baseDamage / 47);
        const botBlind =
          (this.config.mode === 'vs_bot' || this.config.mode === 'boss') &&
          f.index === 1 &&
          opp.invisTimer > 0;
        if (botBlind) {
          f.x = Math.max(60, Math.min(this.map.worldWidth - 60, f.x + f.facing * 130));
          this.playSfx('heavy');
          this.pool.spawnSlashTrail(f.x + f.facing * 35, f.y - 45, 0, 68, '#EF4444');
          if (Math.hypot(opp.x - f.x, opp.y - f.y) < 120) {
            this.applyDamage(
              f,
              opp,
              ambushDmg,
              'binh_ambush_stun',
              'shadow',
              f.facing * 520,
              -240,
              false,
              1.5,
              true,
              false,
              ambushCastId
            );
          }
        } else {
          const targetSide = opp.x - opp.facing * 64;
          f.x = Math.max(54, Math.min(this.map.worldWidth - 54, targetSide));
          f.y = opp.y;
          f.vx = 0;
          f.vy = 0;
          f.facing = opp.x >= f.x ? 1 : -1;
          this.playSfx('heavy');
          this.triggerShake(7, 0.18);
          this.pool.spawnBurst(f.x, f.y - 44, 12, '#EF4444', 70, 210, 3, 7, 0.32, this.settings.graphicsQuality, 'spark', 0);
          this.pool.spawnSlashTrail(opp.x, opp.y - 46, 0, 72, '#EF4444');
          this.applyDamage(
            f,
            opp,
            ambushDmg,
            'binh_ambush_stun',
            'shadow',
            f.facing * 520,
            -240,
            false,
            1.5,
            true,
            false,
            ambushCastId
          );
          this.pool.spawnFloatingText(opp.x, opp.y - 106, 'ĐẨY LÙI & CHOÁNG!', '#EF4444', true, 1.1);
        }
      }
    }

    // Active Beam update (Bò Chiến Binh Milk Beam, Ryu Rage Beam, etc.)
    if (f.activeBeam) {
      f.activeBeam.timer -= dt;
      f.activeBeam.tickAccum += dt;
      if (f.activeBeam.timer <= 0) {
        f.activeBeam = null;
      }
    }

    // Hakari Rage C2 (Đá phải mạnh): two shutters appear behind target, Hakari leaps & kicks straight through them launching target toward their facing dir
    if (f.hakariKickTimer > 0 && f.hp > 0) {
      f.hakariKickTimer = Math.max(0, f.hakariKickTimer - dt);
      f.actionLockTimer = Math.max(f.actionLockTimer, f.hakariKickTimer);
      f.animState = 'skill';
      const target = this.fighters[f.hakariKickTargetIdx];
      if (target && target.hp > 0 && f.hakariKickStep === 0) {
        target.stunTimer = Math.max(target.stunTimer, 0.35);
        target.isBlocking = false;
        if (f.hakariKickTimer <= HAKARI_CONSTANTS.RAGE_KICK_ANIM_SEC - HAKARI_CONSTANTS.RAGE_KICK_IMPACT_DELAY) {
          f.hakariKickStep = 1;
          const cId = f.hakariKickCastId || ++this.skillCastSeq;
          const kickDir = f.x <= target.x ? 1 : -1;
          f.facing = kickDir;
          f.x = Math.max(48, Math.min(this.map.worldWidth - 48, target.x - kickDir * 44));
          f.y = Math.min(f.y, target.y - 14);
          f.vx = kickDir * 240;
          f.vy = -210;
          f.grounded = false;
          // Launch enemy toward the direction THEY are facing!
          const targetFacing = target.facing || 1;
          const launchKbX = targetFacing * HAKARI_CONSTANTS.RAGE_KICK_LAUNCH_KB_X;
          this.playSfx('explosion');
          this.triggerShake(11, 0.28);
          this.pool.spawnBurst(target.x, target.y - 46, 22, '#86EFAC', 110, 320, 4, 9, 0.45, this.settings.graphicsQuality, 'shard', 240);
          this.pool.spawnSlashTrail(target.x, target.y - 46, targetFacing === 1 ? 0 : Math.PI, 95, '#4ADE80');
          this.pool.spawnFloatingText(target.x, target.y - 118, 'ĐẠP XUYÊN CỬA CHỚP!', '#86EFAC', true, 1.28);
          this.applyDamage(
            f,
            target,
            HAKARI_CONSTANTS.RAGE_KICK_DAMAGE_HIT2,
            'hakari_heavy_kick',
            'physical',
            launchKbX,
            HAKARI_CONSTANTS.RAGE_KICK_LAUNCH_KB_Y,
            false,
            HAKARI_CONSTANTS.RAGE_KICK_STUN_SEC,
            true,
            false,
            cId
          );
          target.hakariClampTimer = 0.22;
        }
      }
      if (f.hakariKickTimer <= 0) {
        f.hakariKickStep = 0;
        f.hakariKickTargetIdx = -1;
      }
    }

    // Luffy C2: Jet Gatling Blitz (multi-hit rapid barrage behind target + final knockback)
    if (f.luffyGatlingTimer > 0 && f.hp > 0) {
      f.luffyGatlingTimer = Math.max(0, f.luffyGatlingTimer - dt);
      f.actionLockTimer = Math.max(f.actionLockTimer, f.luffyGatlingTimer);
      const target = this.fighters[f.luffyGatlingTargetIdx];
      const elapsed = 0.56 - f.luffyGatlingTimer;
      const desiredTicks = Math.min(5, Math.floor(elapsed / 0.1) + 1);
      while (f.luffyGatlingTicks < desiredTicks && target && target.hp > 0) {
        f.luffyGatlingTicks += 1;
        const isLast = f.luffyGatlingTicks >= 5;
        f.facing = target.x >= f.x ? 1 : -1;
        const mult = f.baseDamage / 48;
        this.pool.spawnBurst(
          target.x - f.facing * 12,
          target.y - 46 + (Math.random() - 0.5) * 28,
          isLast ? 14 : 6,
          isLast ? '#FACC15' : '#EF4444',
          70,
          240,
          3,
          7,
          0.24,
          this.settings.graphicsQuality,
          'spark',
          0
        );
        this.playSfx(isLast ? 'heavy' : 'punch');
        this.applyDamage(
          f,
          target,
          (isLast ? 34 : 21) * mult,
          'luffy_gatling_blitz',
          'physical',
          isLast ? f.facing * 680 : f.facing * 90,
          isLast ? -280 : -40,
          isLast,
          isLast ? 0.75 : 0.28,
          true,
          false,
          f.luffyGatlingCastId
        );
      }
      if (f.luffyGatlingTimer <= 0) {
        f.luffyGatlingTicks = 0;
        f.luffyGatlingTargetIdx = -1;
      }
    }

    // Luffy Rage C1: Jump into sky -> wait 1.0s -> lightning strikes & Luffy catches -> throws auto-aim at opponent!
    if (f.luffyBoltCatchTimer > 0 && f.hp > 0) {
      f.luffyBoltCatchTimer = Math.max(0, f.luffyBoltCatchTimer - dt);
      f.actionLockTimer = Math.max(f.actionLockTimer, f.luffyBoltCatchTimer);
      // Keep Luffy floating at jump apex while waiting for the bolt and catching it
      if (f.luffyBoltCatchTimer > 0.25 && f.vy > 0) {
        f.vy = 0;
        f.vx = 0;
      }
      // Step 0 -> 1 (1.0s after jump): Lightning strikes down & Luffy catches it!
      if (f.luffyBoltStep === 0 && f.luffyBoltCatchTimer <= 0.5) {
        f.luffyBoltStep = 1;
        this.playSfx('thunder');
        this.triggerShake(10, 0.24);
        this.triggerFlash('#FEF08A', 0.16);
        this.pool.spawnBurst(f.x, f.y - 68, 22, '#FEF08A', 90, 290, 4, 9, 0.42, this.settings.graphicsQuality, 'spark', 0);
        this.pool.spawnFloatingText(f.x, f.y - 122, 'BẮT TRỌN SẤM SÉT!', '#FEF08A', true, 1.24);
      }
      // Step 1 -> 2 (0.25s after catch): Throw the caught lightning bolt auto-aim at opponent!
      if (f.luffyBoltStep === 1 && f.luffyBoltCatchTimer <= 0.25) {
        f.luffyBoltStep = 2;
        const target =
          this.fighters[f.luffyBoltTargetIdx] ||
          this.getEnemies(f, true).sort((a, b) => Math.abs(a.x - f.x) - Math.abs(b.x - f.x))[0];
        this.playSfx('electric');
        this.triggerShake(8, 0.18);
        this.pool.spawnBurst(f.x, f.y - 54, 14, '#FFFFFF', 80, 260, 3, 7, 0.3, this.settings.graphicsQuality, 'spark', 0);
        this.pool.spawnFloatingText(f.x, f.y - 118, 'NÉM SÉT!', '#FDE047', true, 1.2);
        const startX = f.x;
        const startY = f.y - 54;
        const tx = target ? target.x : f.x + f.facing * 520;
        const ty = target ? target.y - 46 : startY;
        const angle = Math.atan2(ty - startY, tx - startX);
        const spd = 1120;
        f.facing = tx >= f.x ? 1 : -1;
        this.pool.spawnProjectile({
          id: this.nextUid('luffy_bolt'),
          ownerIndex: f.index,
          skillId: 'luffy_bajrang_bolt',
          castId: f.luffyBoltCastId || ++this.skillCastSeq,
          element: 'electric',
          x: startX,
          y: startY,
          vx: Math.cos(angle) * spd,
          vy: Math.sin(angle) * spd,
          radius: 20,
          damage: 190 * (f.baseDamage / 48),
          knockbackX: f.facing * 520,
          knockbackY: -260,
          life: 1.5,
          maxLife: 1.5,
          color: '#FEF08A',
          kind: 'lightning_bolt',
          gravity: 0,
          bounces: 0,
          piercing: false,
          angle,
          stunDuration: 0.9,
          guardBreak: true,
        });
      }
      if (f.luffyBoltCatchTimer <= 0) {
        f.luffyBoltStep = 0;
        f.luffyBoltTargetIdx = -1;
      }
    }

    // Ace C2 (Normal): Flame Breath (Thổi Lửa — range x2, blockable, stun, burn, melts Sương Tịnh!)
    if (f.aceBreathTimer > 0 && f.hp > 0 && f.timeStopTimer <= 0) {
      f.aceBreathTimer = Math.max(0, f.aceBreathTimer - dt);
      const reach = 460; // x2 range
      const vRange = 210; // x2 width/vertical span
      const breathY = f.y - 48;

      // Melt enemy Sương Tịnh (uraume_frost_mist) zones & ice projectiles in the flame cone
      for (let zi = this.zones.length - 1; zi >= 0; zi--) {
        const z = this.zones[zi];
        if (z.ownerIndex === f.index) continue;
        if (z.kind !== 'uraume_frost_mist') continue;
        const zdx = (z.x - f.x) * f.facing;
        if (zdx >= -z.radius && zdx <= reach + z.radius && Math.abs(z.y - breathY) < vRange + z.radius) {
          this.pool.spawnBurst(z.x, z.y, 16, '#E0F2FE', 60, 210, 4, 9, 0.45, this.settings.graphicsQuality, 'smoke', -80);
          this.pool.spawnFloatingText(z.x, z.y - 44, 'TAN SƯƠNG TỊNH!', '#FB923C', true, 1.12);
          this.zones.splice(zi, 1);
        }
      }
      for (const pr of this.pool.projectiles) {
        if (!pr.active || pr.ownerIndex === f.index) continue;
        if (pr.element !== 'ice' && pr.kind !== 'ice_spike') continue;
        const pdx = (pr.x - f.x) * f.facing;
        if (pdx >= -20 && pdx <= reach + 20 && Math.abs(pr.y - breathY) < vRange) {
          pr.life = 0;
          pr.active = false;
          this.pool.spawnBurst(pr.x, pr.y, 6, '#BAE6FD', 40, 140, 3, 6, 0.25, this.settings.graphicsQuality, 'smoke', -60);
        }
      }

      const elapsed = 0.65 - f.aceBreathTimer;
      const expectedTicks = Math.min(5, Math.floor(elapsed / 0.12) + 1);
      if (expectedTicks > f.aceBreathTicks) {
        f.aceBreathTicks = expectedTicks;
        const dmgScale = f.baseDamage / 49;
        for (let p = 0; p < 7; p++) {
          this.pool.spawnParticle(
            f.x + f.facing * (34 + Math.random() * 140),
            breathY + (Math.random() - 0.5) * 44,
            f.facing * (540 + Math.random() * 280),
            (Math.random() - 0.5) * 160,
            9 + Math.random() * 8,
            p % 2 === 0 ? '#F97316' : '#FDE047',
            0.32,
            'circle',
            0
          );
        }
        for (const e of this.getEnemies(f, true)) {
          const dx = (e.x - f.x) * f.facing;
          if (dx >= -10 && dx <= reach && Math.abs(e.y - f.y) < vRange) {
            this.applyDamage(
              f,
              e,
              15 * dmgScale,
              'pyra_nova',
              'fire',
              f.facing * 140,
              -45,
              false,
              0.36,
              false, // Blockable per spec!
              false,
              f.aceBreathCastId || ++this.skillCastSeq
            );
            if (!e.isBlocking) {
              e.burnTimer = Math.max(e.burnTimer, 2.5);
              e.burnDps = 16;
            }
          }
        }
        for (const m of this.minions) {
          const dx = (m.x - f.x) * f.facing;
          if (this.isEnemyMinion(f, m) && dx >= -10 && dx <= reach && Math.abs(m.y - f.y) < vRange) {
            this.applyDamageToMinion(f, m, 15 * dmgScale, 'fire', f.facing * 110, -40, 0.35, false);
            m.burnTimer = Math.max(m.burnTimer || 0, 2.5);
            m.burnDps = 16;
          }
        }
      }
    }

    // Ace Rage C1: Entei (fly up into sky, form giant sun fireball, throw down — guard break + stun)
    if (f.aceEnteiTimer > 0 && f.hp > 0 && f.timeStopTimer <= 0) {
      f.aceEnteiTimer = Math.max(0, f.aceEnteiTimer - dt);
      if (f.aceEnteiTimer > 0.42) {
        // Float steadily in the air while charging Entei overhead
        if (f.vy > -40) f.vy = Math.min(f.vy, -12);
        f.vx *= 0.85;
        if (this.settings.combatEffects && Math.random() < 0.55) {
          const orbX = f.x;
          const orbY = f.y - 122;
          const ang = Math.random() * Math.PI * 2;
          this.pool.spawnParticle(
            orbX + Math.cos(ang) * 76,
            orbY + Math.sin(ang) * 76,
            -Math.cos(ang) * 180,
            -Math.sin(ang) * 180,
            5,
            Math.random() < 0.5 ? '#F97316' : '#FEF08A',
            0.28,
            'circle',
            0
          );
        }
      }
      if (f.aceEnteiStep === 0 && f.aceEnteiTimer <= 0.42) {
        f.aceEnteiStep = 1;
        const target = this.getNearestEnemy(f);
        const tx = target ? target.x : f.aceEnteiTargetX || f.x + f.facing * 320;
        const ty = target ? target.y - 36 : this.map.groundY - 24;
        const sx = f.x;
        const sy = f.y - 118;
        const ang = Math.atan2(ty - sy, tx - sx);
        const spd = 860;
        const dmgScale = f.baseDamage / 49;
        f.facing = tx >= f.x ? 1 : -1;
        this.playSfx('explosion');
        this.triggerShake(13, 0.34);
        this.triggerFlash('#FB923C', 0.25);
        this.pool.spawnFloatingText(f.x, f.y - 165, 'ĐẠI VIÊM GIỚI · VIÊM ĐẾ!', '#FDE047', true, 1.32);
        this.pool.spawnProjectile({
          id: this.nextUid('ace_entei'),
          ownerIndex: f.index,
          skillId: 'pyra_pillar',
          castId: f.aceEnteiCastId || ++this.skillCastSeq,
          element: 'fire',
          x: sx,
          y: sy,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          radius: 64,
          damage: 138 * dmgScale,
          knockbackX: f.facing * 520,
          knockbackY: -360,
          life: 2.0,
          maxLife: 2.0,
          color: '#F97316',
          kind: 'fireball',
          gravity: 0,
          bounces: 0,
          piercing: false,
          homing: false,
          angle: ang,
          stunDuration: 1.0,
          guardBreak: true,
          burnDuration: 4.0,
          explodeRadius: 190,
          breaksPlatforms: true,
        });
      }
      if (f.aceEnteiTimer <= 0) {
        f.aceEnteiStep = 0;
      }
    }

    // Ace Rage C2: Blink in front of enemy -> rapid punches -> uppercut launch -> shoot fireball (guard break + stun)
    if (f.aceComboTimer > 0 && f.hp > 0 && f.timeStopTimer <= 0) {
      f.aceComboTimer = Math.max(0, f.aceComboTimer - dt);
      const elapsed = 0.92 - f.aceComboTimer;
      const target =
        this.fighters[f.aceComboTargetIdx] ||
        this.getNearestEnemy(f);
      const dmgScale = f.baseDamage / 49;
      const punchTick = Math.min(4, Math.floor(elapsed / 0.14) + 1);
      if (punchTick > f.aceComboTicks && target && target.hp > 0) {
        f.aceComboTicks = punchTick;
        f.facing = target.x >= f.x ? 1 : -1;
        this.playSfx(punchTick === 4 ? 'heavy' : 'punch');
        this.pool.spawnBurst(
          target.x,
          target.y - 46,
          punchTick === 4 ? 14 : 7,
          punchTick === 4 ? '#FDE047' : '#F97316',
          60,
          210,
          3,
          6,
          0.22,
          this.settings.graphicsQuality,
          'spark',
          0
        );
        const isUppercut = punchTick === 4;
        this.applyDamage(
          f,
          target,
          (isUppercut ? 34 : 18) * dmgScale,
          'pyra_nova',
          'fire',
          f.facing * (isUppercut ? 120 : 28),
          isUppercut ? -580 : -60,
          isUppercut,
          isUppercut ? 0.85 : 0.45,
          true, // Guard break per spec!
          isUppercut,
          f.aceComboCastId || ++this.skillCastSeq
        );
        target.burnTimer = Math.max(target.burnTimer, 3.0);
        target.burnDps = 20;
        if (isUppercut) {
          this.pool.spawnFloatingText(f.x, f.y - 118, 'HỎA QUYỀN LIÊN HOÀN!', '#FB923C', true, 1.2);
        }
      }
      // After uppercut (around 0.72s elapsed), fire finisher fireball at airborne target!
      if (f.aceComboTicks === 4 && f.aceComboTimer <= 0.18) {
        f.aceComboTicks = 5;
        this.playSfx('fire');
        this.triggerShake(9, 0.24);
        const sx = f.x + f.facing * 32;
        const sy = f.y - 54;
        const tx = target ? target.x : sx + f.facing * 260;
        const ty = target ? target.y - 48 : sy - 140;
        const ang = Math.atan2(ty - sy, tx - sx);
        const spd = 980;
        this.pool.spawnProjectile({
          id: this.nextUid('ace_combo_fb'),
          ownerIndex: f.index,
          skillId: 'pyra_nova',
          castId: f.aceComboCastId || ++this.skillCastSeq,
          element: 'fire',
          x: sx,
          y: sy,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          radius: 34,
          damage: 64 * dmgScale,
          knockbackX: f.facing * 420,
          knockbackY: -220,
          life: 1.5,
          maxLife: 1.5,
          color: '#FB923C',
          kind: 'fireball',
          gravity: 0,
          bounces: 0,
          piercing: false,
          homing: false,
          angle: ang,
          stunDuration: 0.9,
          guardBreak: true,
          burnDuration: 3.5,
          explodeRadius: 120,
          breaksPlatforms: true,
        });
      }
      if (f.aceComboTimer <= 0) {
        f.aceComboTargetIdx = -1;
        f.aceComboTicks = 0;
      }
    }

    // Burst shockwave visual timer & Jungle Boy active skill timers / bleed DoT
    if (f.burstFxTimer > 0) f.burstFxTimer = Math.max(0, f.burstFxTimer - dt);
    if (f.jbSlashTimer > 0) f.jbSlashTimer = Math.max(0, f.jbSlashTimer - dt);
    if (f.jbVineTimer > 0) f.jbVineTimer = Math.max(0, f.jbVineTimer - dt);
    if (f.jbCounterTimer > 0) f.jbCounterTimer = Math.max(0, f.jbCounterTimer - dt);
    if (f.spiderWebTrapTimer > 0) f.spiderWebTrapTimer = Math.max(0, f.spiderWebTrapTimer - dt);
    if (f.spiderWallPinTimer > 0) {
      f.spiderWallPinTimer = Math.max(0, f.spiderWallPinTimer - dt);
      // Keep victim pinned tightly against nearest arena wall while webbed!
      const pinWallX = f.x < this.map.worldWidth * 0.5 ? 58 : this.map.worldWidth - 58;
      f.x = pinWallX;
      f.vx = 0;
      f.vy = Math.min(f.vy, 0);
    }
    if (f.spiderSwingTimer > 0) {
      f.spiderSwingTimer = Math.max(0, f.spiderSwingTimer - dt);
      // Graceful pendulum lift & silk trail during active C2 web swing
      if (f.def.id === 'spiderman' && !f.grounded && Math.abs(f.vx) > 350 && f.spiderSwingTimer > 0.1) {
        f.vy -= 520 * dt;
        if (this.settings.combatEffects && Math.random() < 0.55) {
          const isVenom = f.skinDef?.id === 'skin_spiderman_venom';
          this.pool.spawnParticle(
            f.x - f.facing * 12 + (Math.random() - 0.5) * 14,
            f.y - 46 + (Math.random() - 0.5) * 18,
            -f.vx * 0.12,
            (Math.random() - 0.5) * 40,
            isVenom ? 4.5 : 3.2,
            isVenom ? '#C084FC' : '#F8FAFC',
            0.22,
            'spark',
            0
          );
        }
      }
    }
    if (f.spiderBarrageTimer > 0) f.spiderBarrageTimer = Math.max(0, f.spiderBarrageTimer - dt);
    if (f.spiderBuffTimer > 0) f.spiderBuffTimer = Math.max(0, f.spiderBuffTimer - dt);

    // Spider-Man Rage C3: Lưới Tơ Liên Hoàn (Maximum Spider) 5-hit web-dash blitz + slam explosion!
    if (f.spiderMaxTimer > 0 && f.hp > 0 && f.timeStopTimer <= 0) {
      f.spiderMaxTimer = Math.max(0, f.spiderMaxTimer - dt);
      const target = this.fighters[f.spiderMaxTargetIdx] || this.getNearestEnemy(f);
      const elapsed = 1.05 - f.spiderMaxTimer;
      const step = Math.min(5, Math.floor(elapsed / 0.17) + 1);
      if (step > f.spiderMaxStep) {
        f.spiderMaxStep = step;
        const dmgScale = f.baseDamage / 48;
        const isVenom = f.skinDef?.id === 'skin_spiderman_venom';
        const fxCol = isVenom ? '#C084FC' : '#EF4444';
        if (target && target.hp > 0) {
          const isFinal = step === 5;
          const side = step % 2 === 0 ? 1 : -1;
          f.x = Math.max(58, Math.min(this.map.worldWidth - 58, target.x + side * (isFinal ? 48 : 58)));
          f.y = isFinal ? target.y : Math.max(120, target.y - (step % 3) * 32);
          f.facing = target.x >= f.x ? 1 : -1;
          this.playSfx(isFinal ? 'explosion' : 'slash');
          this.triggerShake(isFinal ? 13 : 5, isFinal ? 0.28 : 0.12);
          this.pool.spawnBurst(
            target.x,
            target.y - 46,
            isFinal ? 26 : 9,
            isFinal ? fxCol : '#F8FAFC',
            80,
            isFinal ? 310 : 200,
            3,
            isFinal ? 8 : 6,
            isFinal ? 0.45 : 0.24,
            this.settings.graphicsQuality,
            isFinal ? 'shard' : 'spark',
            120
          );
          this.applyDamage(
            f,
            target,
            (isFinal ? 52 : 24) * dmgScale,
            'spider_web_pin',
            'physical',
            f.facing * (isFinal ? 360 : 60),
            isFinal ? -280 : -60,
            isFinal,
            isFinal ? 1.5 : 0.35,
            true,
            isFinal,
            f.spiderMaxCastId || ++this.skillCastSeq
          );
          if (isFinal) {
            target.spiderWebTrapTimer = Math.max(target.spiderWebTrapTimer, 1.5);
            target.slowTimer = Math.max(target.slowTimer, 2.0);
            this.pool.spawnFloatingText(
              target.x,
              target.y - 122,
              isVenom ? 'VENOM MAX! PHÁ BLOCK!' : 'MAXIMUM SPIDER! CHOÁNG 1.5s!',
              fxCol,
              true,
              1.28
            );
          }
        }
      }
      if (f.spiderMaxTimer <= 0) {
        f.spiderMaxStep = 0;
        f.spiderMaxTargetIdx = -1;
      }
    }
    if (f.jbBleedTimer > 0 && f.hp > 0) {
      f.jbBleedTimer = Math.max(0, f.jbBleedTimer - dt);
      f.hp = Math.max(1, f.hp - f.jbBleedDps * dt);
      if (Math.random() < 0.25 && this.settings.combatEffects) {
        this.pool.spawnParticle(
          f.x + (Math.random() - 0.5) * 28,
          f.y - 36 - Math.random() * 24,
          (Math.random() - 0.5) * 40,
          40 + Math.random() * 60,
          3.5,
          '#DC2626',
          0.32,
          'circle',
          240
        );
      }
    }

    // Jungle Boy C2: Blink behind enemy -> rapid slams -> 1s stun + 2s bleed DoT after skill finishes
    if (f.jbSlamTimer > 0 && f.hp > 0 && f.timeStopTimer <= 0) {
      f.jbSlamTimer = Math.max(0, f.jbSlamTimer - dt);
      const target = this.fighters[f.jbSlamTargetIdx] || this.getNearestEnemy(f);
      const elapsed = 0.65 - f.jbSlamTimer;
      const tick = Math.min(4, Math.floor(elapsed / 0.14) + 1);
      if (tick > f.jbSlamTicks && target && target.hp > 0) {
        f.jbSlamTicks = tick;
        const dmgScale = f.baseDamage / 50;
        const isFinal = tick === 4;
        f.facing = target.x >= f.x ? 1 : -1;
        this.playSfx(isFinal ? 'heavy' : 'punch');
        this.pool.spawnBurst(
          target.x,
          target.y - 44,
          isFinal ? 14 : 7,
          isFinal ? '#22C55E' : '#86EFAC',
          60,
          220,
          3,
          6,
          0.26,
          this.settings.graphicsQuality,
          'spark',
          120
        );
        this.applyDamage(
          f,
          target,
          (isFinal ? 28 : 16) * dmgScale,
          'jb_wild_slam',
          'physical',
          f.facing * (isFinal ? 220 : 24),
          isFinal ? -180 : -30,
          isFinal,
          isFinal ? 1.0 : 0.35,
          false,
          isFinal,
          f.jbSlamCastId || ++this.skillCastSeq
        );
        if (isFinal) {
          target.jbBleedTimer = Math.max(target.jbBleedTimer, 2.0);
          target.jbBleedDps = 22 * dmgScale;
          this.pool.spawnFloatingText(target.x, target.y - 114, 'CHOÁNG 1s · CHẢY MÁU 2s!', '#4ADE80', true, 1.12);
        }
      }
      if (f.jbSlamTimer <= 0) {
        f.jbSlamTargetIdx = -1;
        f.jbSlamTicks = 0;
      }
    }

    // Jungle Boy Rage C2: Trees burst from back, rush enemy, grab & slam into wall (1.4s animation!)
    if (f.jbTreeTimer > 0 && f.hp > 0 && f.timeStopTimer <= 0) {
      f.jbTreeTimer = Math.max(0, f.jbTreeTimer - dt);
      const target = this.fighters[f.jbTreeTargetIdx] || this.getNearestEnemy(f);
      const dmgScale = f.baseDamage / 50;
      if (f.jbTreeStep === 0 && f.jbTreeTimer <= 0.85) {
        // Trees reach & grab opponent
        f.jbTreeStep = 1;
        if (target && target.hp > 0) {
          this.playSfx('heavy');
          this.triggerShake(8, 0.2);
          this.pool.spawnBurst(target.x, target.y - 46, 16, '#15803D', 70, 220, 4, 8, 0.4, this.settings.graphicsQuality, 'shard', 140);
          this.applyDamage(
            f,
            target,
            45 * dmgScale,
            'jb_wild_slam',
            'physical',
            0,
            -260,
            false,
            0.9,
            true,
            false,
            f.jbTreeCastId || ++this.skillCastSeq
          );
          this.pool.spawnFloatingText(target.x, target.y - 118, 'RỄ CỔ THỤ QUẤN LẤY!', '#22C55E', true, 1.18);
        }
      }
      if (f.jbTreeStep === 1 && f.jbTreeTimer <= 0.28) {
        // Slam opponent violently into the nearest wall!
        f.jbTreeStep = 2;
        if (target && target.hp > 0) {
          const wallDir = target.x < this.map.worldWidth / 2 ? -1 : 1;
          const wallX = wallDir === -1 ? 58 : this.map.worldWidth - 58;
          target.x = wallX;
          target.vx = -wallDir * 290;
          target.vy = -220;
          this.playSfx('explosion');
          this.triggerShake(14, 0.34);
          this.triggerFlash('#16A34A', 0.22);
          this.pool.spawnBurst(wallX, target.y - 48, 28, '#4ADE80', 100, 320, 4, 9, 0.48, this.settings.graphicsQuality, 'shard', 200);
          this.applyDamage(
            f,
            target,
            110 * dmgScale,
            'jb_wild_slam',
            'physical',
            -wallDir * 300,
            -240,
            true,
            1.4,
            true,
            true,
            f.jbTreeCastId || ++this.skillCastSeq
          );
          this.pool.spawnFloatingText(wallX, target.y - 126, 'QUẬT VÀO TƯỜNG!', '#4ADE80', true, 1.32);
        }
      }
      if (f.jbTreeTimer <= 0) {
        f.jbTreeStep = 0;
        f.jbTreeTargetIdx = -1;
      }
    }

    // Ryu (Jujutsu Kaisen) Overheat, Comb Hair, Nice Pose, Unsatisfied & Appetizer sequential timers
    if (f.def.id === 'ryu') {
      const rs = this.readRyuState(f);
      const events = stepRyuTimers(rs, dt);
      this.writeRyuState(f, rs);
      if (events.startedCombAfterRage) {
        f.actionLockTimer = RYU_CONSTANTS.COMB_HAIR_ANIM_SEC;
        f.vx = 0;
        this.pool.spawnFloatingText(f.x, f.y - 118, 'QUÁ NHIỆT 100%! CHẢI TÓC (2.25s)', '#F43F5E', true, 1.18);
      }
      if (events.finishedCombReset) {
        this.pool.spawnFloatingText(f.x, f.y - 112, 'GIẢM NHIỆT VỀ 0%!', '#34D399', true, 1.05);
      }

      // Unsatisfied: teleport behind -> 2 blue punches -> uppercut launch -> jump up lightning punch (1.0s anim/lock, 300 total dmg, full stun, guard break)
      if (f.ryuUnsatisfiedTimer > 0 && f.hp > 0) {
        f.ryuUnsatisfiedTick -= dt;
        f.animState = 'skill';
        f.actionLockTimer = Math.max(f.actionLockTimer, f.ryuUnsatisfiedTimer);
        const enemies = this.getEnemies(f, true).filter((e) => e.hp > 0);
        const target =
          enemies.sort((a, b) => Math.abs(a.x - f.x) - Math.abs(b.x - f.x))[0] || null;
        if (target && f.ryuUnsatisfiedStep >= 1) {
          target.stunTimer = Math.max(target.stunTimer, Math.max(0.15, f.ryuUnsatisfiedTimer));
          if (target.isBlocking) {
            target.isBlocking = false;
          }
        }
        if (f.ryuUnsatisfiedTick <= 0 && f.ryuUnsatisfiedStep < 5) {
          const step = f.ryuUnsatisfiedStep;
          const remainingStun = Math.max(0.2, f.ryuUnsatisfiedTimer);
          const cId = f.ryuUnsatisfiedCastId || ++this.skillCastSeq;
          f.ryuUnsatisfiedStep += 1;

          if (step === 0) {
            // Step 0 (0.00s): Teleport behind enemy & break guard / initiate full 1.0s stun
            f.ryuUnsatisfiedTick = 0.16;
            if (target) {
              const approachDir = target.x >= f.x ? 1 : -1;
              this.pool.spawnBurst(f.x, f.y - 46, 12, '#38BDF8', 60, 220, 3, 7, 0.24, this.settings.graphicsQuality, 'spark', 0);
              f.x = Math.max(52, Math.min(this.map.worldWidth - 52, target.x + approachDir * 56));
              f.y = target.y;
              f.vx = 0;
              f.vy = 0;
              f.facing = (-approachDir) as 1 | -1;
              target.isBlocking = false;
              target.stunTimer = Math.max(target.stunTimer, remainingStun);
              this.pool.spawnBurst(f.x, f.y - 46, 14, '#38BDF8', 80, 240, 3, 7, 0.26, this.settings.graphicsQuality, 'spark', 0);
            }
            this.playSfx('teleport');
            this.triggerShake(5, 0.12);
            this.pool.spawnFloatingText(f.x, f.y - 118, 'TỐC BIẾN!', '#38BDF8', true, 1.08);
          } else if (step === 1 || step === 2) {
            // Steps 1 & 2 (0.16s, 0.32s): Two fast blue-energy punches from behind (60 dmg each, guard break, full stun)
            f.ryuUnsatisfiedTick = step === 1 ? 0.16 : 0.18;
            const stepDmg = RYU_CONSTANTS.UNSATISFIED_HIT_DAMAGES[step - 1];
            if (target) {
              const approachDir = target.x >= f.x ? 1 : -1;
              f.facing = approachDir as 1 | -1;
              f.x = Math.max(52, Math.min(this.map.worldWidth - 52, target.x - approachDir * 54));
              f.y = target.y;
              f.vx = 0;
              f.vy = 0;
            }
            const reachX = f.x + f.facing * 56;
            this.playSfx('heavy');
            this.triggerShake(7, 0.14);
            this.pool.spawnBurst(reachX, f.y - 48, 14, '#38BDF8', 80, 240, 3, 7, 0.26, this.settings.graphicsQuality, 'spark', 0);
            this.pool.spawnSlashTrail(reachX, f.y - 48, f.facing === 1 ? 0 : Math.PI, 72, '#38BDF8');
            for (const enemy of this.getEnemies(f, true)) {
              if (enemy.hp > 0 && Math.abs(enemy.x - f.x) < 175 && Math.abs(enemy.y - f.y) < 115) {
                this.applyDamage(
                  f,
                  enemy,
                  stepDmg,
                  'ryu_unsatisfied',
                  'chaos',
                  f.facing * 70,
                  -35,
                  false,
                  remainingStun,
                  true,
                  false,
                  cId
                );
              }
            }
          } else if (step === 3) {
            // Step 3 (0.50s): Uppercut launch into the sky (60 dmg, guard break, full stun)
            f.ryuUnsatisfiedTick = 0.24;
            const stepDmg = RYU_CONSTANTS.UNSATISFIED_HIT_DAMAGES[2];
            if (target) {
              const approachDir = target.x >= f.x ? 1 : -1;
              f.facing = approachDir as 1 | -1;
              f.x = Math.max(52, Math.min(this.map.worldWidth - 52, target.x - approachDir * 50));
              f.y = target.y;
            }
            f.vx = 0;
            f.vy = -260;
            f.grounded = false;
            const reachX = f.x + f.facing * 54;
            this.playSfx('heavy');
            this.triggerShake(9, 0.2);
            this.pool.spawnBurst(reachX, f.y - 60, 18, '#38BDF8', 100, 290, 3, 8, 0.36, this.settings.graphicsQuality, 'spark', 0);
            this.pool.spawnSlashTrail(reachX, f.y - 64, -Math.PI / 2, 92, '#38BDF8');
            this.pool.spawnFloatingText(f.x, f.y - 122, 'HẤT TUNG!', '#38BDF8', true, 1.16);
            for (const enemy of this.getEnemies(f, true)) {
              if (enemy.hp > 0 && Math.abs(enemy.x - f.x) < 175 && Math.abs(enemy.y - f.y) < 125) {
                this.applyDamage(
                  f,
                  enemy,
                  stepDmg,
                  'ryu_unsatisfied',
                  'chaos',
                  0,
                  -660,
                  false,
                  remainingStun,
                  true,
                  false,
                  cId
                );
              }
            }
          } else {
            // Step 4: Jump up into the air and punch a devastating lightning bolt! (120 dmg, electric, guard break, full stun)
            f.ryuUnsatisfiedTick = 99;
            const stepDmg = RYU_CONSTANTS.UNSATISFIED_HIT_DAMAGES[3];
            if (target) {
              const approachDir = target.x >= f.x ? 1 : -1;
              f.facing = approachDir as 1 | -1;
              f.x = Math.max(52, Math.min(this.map.worldWidth - 52, target.x - approachDir * 52));
              f.y = Math.max(95, target.y - 32);
            }
            f.vx = 0;
            f.vy = -120;
            f.grounded = false;
            const reachX = f.x + f.facing * 56;
            this.playSfx('electric');
            this.triggerShake(15, 0.36);
            this.pool.spawnExplosion(reachX + f.facing * 12, f.y - 48, 145, '#38BDF8', this.settings.graphicsQuality);
            this.pool.spawnBurst(reachX, f.y - 48, 26, '#FEF08A', 120, 380, 4, 9, 0.45, this.settings.graphicsQuality, 'spark', 0);
            this.pool.spawnBurst(reachX, f.y - 48, 16, '#38BDF8', 90, 310, 3, 8, 0.42, this.settings.graphicsQuality, 'spark', 0);
            this.pool.spawnFloatingText(f.x, f.y - 126, 'UNSATISFIED! CÚ ĐẤM SÉT!', '#FEF08A', true, 1.28);
            for (const enemy of this.getEnemies(f, true)) {
              if (enemy.hp > 0 && Math.abs(enemy.x - f.x) < 195 && Math.abs(enemy.y - f.y) < 165) {
                this.applyDamage(
                  f,
                  enemy,
                  stepDmg,
                  'ryu_unsatisfied',
                  'electric',
                  f.facing * 320,
                  420,
                  true,
                  remainingStun,
                  true,
                  false,
                  cId
                );
              }
            }
          }
        }
      }

      // Appetizer: 3 fast horizontal Granite Blast beams forward from forehead (26 dmg each, blockable)
      if (f.ryuAppetizerRemaining > 0 && f.hp > 0) {
        f.ryuAppetizerTimer -= dt;
        if (f.ryuAppetizerTimer <= 0) {
          const shotIdx = 3 - f.ryuAppetizerRemaining;
          f.ryuAppetizerRemaining -= 1;
          f.ryuAppetizerTimer = 0.22;
          const angle = f.facing === 1 ? 0 : Math.PI;
          const speed = 1150;
          const spawnY = f.y - 76 + (shotIdx - 1) * 14;
          this.playSfx('explosion');
          this.triggerShake(5, 0.12);
          this.pool.spawnProjectile({
            id: this.nextUid('ryu_app'),
            ownerIndex: f.index,
            skillId: 'ryu_appetizer',
            castId: f.ryuAppetizerCastId || ++this.skillCastSeq,
            element: 'chaos',
            x: f.x + f.facing * 24,
            y: spawnY,
            vx: f.facing * speed,
            vy: 0,
            radius: 22,
            damage: RYU_CONSTANTS.APPETIZER_BEAM_DAMAGE,
            knockbackX: f.facing * 200,
            knockbackY: -80,
            life: 1.0,
            maxLife: 1.0,
            color: '#E879F9',
            kind: 'ryu_granite_beam',
            gravity: 0,
            bounces: 0,
            piercing: true,
            guardBreak: false,
            stunDuration: 0.45,
            angle,
          });
          if (shotIdx === 0) {
            this.pool.spawnFloatingText(f.x, f.y - 122, 'APPETIZER! (3 TIA NGANG)', '#E879F9', true, 1.08);
          }
        }
      }
    }

    // BảoC Rolling Attack
    if (f.rollingTimer > 0) {
      f.rollingTimer -= dt;
      const isTowerMonsterRoll = this.isTowerMonsterFloor && f.team === 1;
      f.vx = f.facing * (f.isRageActive ? 740 : 610) * (isTowerMonsterRoll ? 0.5 : 1);
      if (Math.random() < 0.5 && this.settings.combatEffects) {
        this.pool.spawnParticle(f.x, f.y - 16, -f.vx * 0.2, -40, 8, f.isRageActive ? '#EF4444' : '#F97316', 0.3, 'smoke');
      }
    }

    // Burst (custom keybind 'burst' for P1 & P2 & Online — reduced cost with Đai Phá Thế!)
    const burstRageCost = f.isRageActive
      ? Math.max(10, Math.round(25 * (f.burstCostMult || 1)))
      : Math.max(15, Math.round(50 * (f.burstCostMult || 1)));
    const canAffordBurst = f.rage >= burstRageCost;
    if (
      f.hp > 0 &&
      f.def.id !== RAID_BOSS_ID &&
      !(this.isTowerMonsterFloor && f.team === 1) &&
      canAffordBurst &&
      inp.justPressed.burst
    ) {
      this.triggerBurst(f);
    }

    // Time-stop / Freeze / Stun / Sleep / Strange Aerial Suspension completely disables control
    const incapacitated =
      f.stunTimer > 0 ||
      f.freezeTimer > 0 ||
      f.timeStopTimer > 0 ||
      f.sleepTimer > 0 ||
      f.strangeSuspendedTimer > 0 ||
      f.hp <= 0;
    if (incapacitated) {
      if (f.def.id === 'seraphina' && f.stunTimer > 0 && f.flyTimer > 0) {
        f.flyTimer = 0;
        f.hanaFlyBanTimer = Math.max(f.hanaFlyBanTimer, 6.0);
        this.pool.spawnFloatingText(f.x, f.y - 112, 'BỊ CHOÁNG! CẤM BAY 6s!', '#F43F5E', true, 1.15);
      }
      f.isBlocking = false;
      f.attachedVineId = null;
      f.wallClingSide = 0;
      f.activeHitbox.active = false;
      f.milkCharge = 0;
      f.sukunaBarrageTimer = 0;
      f.sukunaBarrageKind = null;
      f.tanjiroFlowTimer = 0;
      f.tanjiroViemVuRemaining = 0;
      f.gokuComboTimer = 0;
      f.gokuSlamKind = null;
      f.strangeIllusionTimer = 0;
      f.strangeIllusionTargetIdx = -1;
      f.strangeIllusionTeleportStep = -1;
      f.xiBeoBlinkRemaining = 0;
      f.xiBeoSlamActive = false;
      f.xiBeoSlamHitAny = false;
      f.baocSlamActive = false;
      f.baocSlamHitAny = false;
      f.bananaBallTimer = 0;
      f.binhAmbushTimer = 0;
      f.binhJumpLaserReady = false;
      f.actionLockTimer = 0;
      if (f.strangeSuspendedTimer > 0) {
        f.vx = 0;
        f.vy = 0;
      } else if (f.timeStopTimer > 0 || f.freezeTimer > 0) {
        f.vx *= 0.85;
      } else {
        this.applyPhysics(dt, f);
      }
      f.animState = f.hp <= 0 ? 'death' : f.sleepTimer > 0 ? 'idle' : 'hurt';
      this.refreshBuffList(f);
      return;
    }

    // Tanjiro C3 Normal: Sinh Sinh Lưu Chuyển (combo chém liên hoàn rồi hất tung lên trời gây choáng!)
    if (f.tanjiroFlowTimer > 0) {
      f.tanjiroFlowTimer -= dt;
      f.tanjiroFlowTick -= dt;
      f.animState = 'skill';
      f.vx = opp.x >= f.x ? 260 : -260;
      this.applyPhysics(dt, f);
      if (f.tanjiroFlowTick <= 0) {
        f.tanjiroFlowTick = 0.13;
        f.tanjiroFlowStep += 1;
        const isLast = f.tanjiroFlowStep >= 4 || f.tanjiroFlowTimer <= 0.08;
        const swingDir = f.tanjiroFlowStep % 2 === 0 ? 1 : -1;
        this.playSfx(isLast ? 'heavy' : 'slash');
        this.pool.spawnSlashTrail(
          f.x + f.facing * 42,
          f.y - 46,
          swingDir * 0.65,
          isLast ? 86 : 64,
          isLast ? '#BAE6FD' : '#38BDF8'
        );
        for (const enemy of this.getEnemies(f, true)) {
          if (Math.abs(enemy.x - f.x) < 135 && Math.abs(enemy.y - f.y) < 105) {
            this.applyDamage(
              f,
              enemy,
              f.def.skills[2].damage * (isLast ? 0.52 : 0.24) * (f.baseDamage / 49),
              'kens_parry',
              'water',
              f.facing * (isLast ? 220 : 60),
              isLast ? -640 : -50,
              isLast,
              isLast ? 1.05 : 0.35,
              false,
              false,
              f.tanjiroFlowCastId || ++this.skillCastSeq
            );
          }
        }
        for (const m of this.minions) {
          if (this.isEnemyMinion(f, m) && m.hp > 0 && Math.abs(m.x - f.x) < 135 && Math.abs(m.y - f.y) < 105) {
            this.applyDamageToMinion(
              f,
              m,
              f.def.skills[2].damage * (isLast ? 0.52 : 0.24) * (f.baseDamage / 49),
              'water',
              f.facing * (isLast ? 220 : 60),
              isLast ? -640 : -50,
              isLast ? 1.05 : 0.35,
              isLast
            );
          }
        }
        if (isLast) {
          f.tanjiroFlowTimer = 0;
          this.pool.spawnBurst(f.x + f.facing * 48, f.y - 54, 14, '#38BDF8', 80, 260, 3, 7, 0.38, this.settings.graphicsQuality, 'ring', 0);
          this.pool.spawnFloatingText(f.x, f.y - 108, 'SINH SINH LƯU CHUYỂN!', '#7DD3FC', true, 1.15);
        }
      }
      this.refreshBuffList(f);
      return;
    }

    // Tanjiro Rage C2: Viêm Vũ (dịch chuyển qua lại chém tạo hiệu ứng lửa!)
    if (f.tanjiroViemVuRemaining > 0) {
      f.tanjiroViemVuTimer -= dt;
      if (f.tanjiroViemVuTimer <= 0) {
        f.tanjiroViemVuTimer = 0.14;
        const side = f.tanjiroViemVuRemaining % 2 === 1 ? -1 : 1;
        f.x = Math.max(52, Math.min(this.map.worldWidth - 52, opp.x + side * 66));
        f.y = opp.y;
        f.vx = 0;
        f.vy = 0;
        f.facing = (-side) as 1 | -1;
        this.playSfx('fire');
        this.pool.spawnSlashTrail(opp.x, opp.y - 46, side === -1 ? 0.35 : Math.PI - 0.35, 82, '#F97316');
        this.pool.spawnBurst(opp.x, opp.y - 44, 12, '#FB923C', 70, 250, 3, 7, 0.35, this.settings.graphicsQuality, 'spark', 40);
        if (opp.hp > 0) {
          this.applyDamage(
            f,
            opp,
            f.def.skills[1].damage * 0.42 * (f.baseDamage / 49),
            'kens_wave',
            'fire',
            f.facing * (f.tanjiroViemVuRemaining === 1 ? 340 : 70),
            f.tanjiroViemVuRemaining === 1 ? -260 : -50,
            f.tanjiroViemVuRemaining === 1,
            0.35,
            true,
            false,
            f.tanjiroViemVuCastId || ++this.skillCastSeq
          );
          opp.burnTimer = Math.max(opp.burnTimer, 2.8);
          opp.burnDps = 18;
        }
        f.tanjiroViemVuRemaining -= 1;
        if (f.tanjiroViemVuRemaining <= 0) {
          f.actionLockTimer = 0.14;
        }
      }
      f.animState = 'skill';
      this.refreshBuffList(f);
      return;
    }

    // Goku C3 Normal: 3-step Multi-Teleport Combo (Front Punch -> Back Uppercut -> Sky Slam, full Stun!)
    if (f.gokuComboTimer > 0) {
      f.gokuComboTimer -= dt;
      f.gokuComboTick -= dt;
      f.animState = 'skill';
      if (opp.hp > 0 && opp.def.id !== 'steve') {
        opp.stunTimer = Math.max(opp.stunTimer, 0.35);
      }
      if (f.gokuComboTick <= 0 && f.gokuComboStep < 3) {
        const step = f.gokuComboStep;
        f.gokuComboStep += 1;
        f.gokuComboTick = 0.22;
        const cId = f.gokuComboCastId || ++this.skillCastSeq;
        if (opp.hp > 0) {
          const approachDir = opp.x >= f.x ? 1 : -1;
          if (step === 0) {
            f.x = Math.max(52, Math.min(this.map.worldWidth - 52, opp.x - approachDir * 56));
            f.y = opp.y;
            f.vx = 0;
            f.vy = 0;
            f.facing = approachDir as 1 | -1;
            this.playSfx('punch');
            this.pool.spawnBurst(opp.x, opp.y - 46, 10, '#FACC15', 70, 220, 3, 7, 0.3, this.settings.graphicsQuality, 'spark', 0);
            this.applyDamage(f, opp, f.def.skills[2].damage * 0.28 * (f.baseDamage / 50), f.def.skills[2].id, 'physical', f.facing * 90, -40, false, 0.75, false, false, cId);
          } else if (step === 1) {
            f.x = Math.max(52, Math.min(this.map.worldWidth - 52, opp.x + approachDir * 56));
            f.y = opp.y;
            f.vx = 0;
            f.vy = 0;
            f.facing = (-approachDir) as 1 | -1;
            this.playSfx('heavy');
            this.pool.spawnBurst(opp.x, opp.y - 54, 12, '#FB923C', 80, 250, 3, 7, 0.32, this.settings.graphicsQuality, 'spark', 0);
            this.applyDamage(f, opp, f.def.skills[2].damage * 0.34 * (f.baseDamage / 50), f.def.skills[2].id, 'physical', 0, -640, false, 0.9, false, false, cId);
          } else {
            f.x = Math.max(52, Math.min(this.map.worldWidth - 52, opp.x));
            f.y = Math.max(95, opp.y - 108);
            f.vx = 0;
            f.vy = 420;
            f.grounded = false;
            this.playSfx('crit');
            this.triggerShake(10, 0.24);
            this.pool.spawnExplosion(opp.x, opp.y - 30, 115, '#FACC15', this.settings.graphicsQuality);
            this.applyDamage(f, opp, f.def.skills[2].damage * 0.48 * (f.baseDamage / 50), f.def.skills[2].id, 'physical', f.facing * 240, 620, true, 1.05, true, false, cId);
            this.pool.spawnFloatingText(opp.x, opp.y - 118, 'LIÊN HOÀN TỐC BIẾN!', '#FACC15', true, 1.2);
            f.gokuComboTimer = 0;
          }
        } else {
          f.gokuComboTimer = 0;
        }
      }
      if (f.gokuComboTimer <= 0) {
        f.actionLockTimer = 0.14;
      }
      this.refreshBuffList(f);
      return;
    }

    // Goku Rage Giant Ape C1 (Sky Leap -> Ground Slam) & C3 (High-Speed Rush -> Ground Slam)
    if (f.gokuSlamKind) {
      f.gokuSlamTimer -= dt;
      f.animState = 'skill';
      if (f.gokuSlamKind === 'leap_slam') {
        if (!f.gokuSlamTriggered && f.vy > 40) {
          f.gokuSlamTriggered = true;
          f.vy = 1180;
          f.vx = (opp.x >= f.x ? 1 : -1) * 190;
        }
        this.applyPhysics(dt, f);
        if ((f.gokuSlamTriggered && f.grounded) || f.gokuSlamTimer <= 0) {
          const cId = f.gokuSlamCastId || ++this.skillCastSeq;
          const slamDmg = f.def.skills[0].damage * 1.38 * (f.baseDamage / 50);
          f.gokuSlamKind = null;
          f.actionLockTimer = 0.2;
          this.playSfx('explosion');
          this.triggerShake(14, 0.34);
          this.pool.spawnExplosion(f.x, f.y - 24, 185, '#F97316', this.settings.graphicsQuality);
          this.breakPlatformsNear(f.x, f.y - 10, 175, f);
          for (const enemy of this.getEnemies(f, true)) {
            if (enemy.hp > 0 && Math.abs(enemy.x - f.x) < 275 && Math.abs(enemy.y - f.y) < 170) {
              const dir = enemy.x >= f.x ? 1 : -1;
              this.applyDamage(f, enemy, slamDmg, f.def.skills[0].id, 'physical', dir * 480, -340, true, 1.05, true, false, cId);
            }
          }
          for (const m of this.minions) {
            if (this.isEnemyMinion(f, m) && m.hp > 0 && Math.abs(m.x - f.x) < 275) {
              const dir = m.x >= f.x ? 1 : -1;
              this.applyDamageToMinion(f, m, slamDmg, 'physical', dir * 480, -340, 1.05, true);
            }
          }
          this.pool.spawnFloatingText(f.x, f.y - 280, 'KHỈ ĐỘT ĐẬP ĐẤT!', '#F97316', true, 1.32);
        }
      } else {
        // rush_slam
        f.vx = f.facing * 860;
        this.applyPhysics(dt, f);
        const closeEnemy = this.getEnemies(f, true).some(
          (e) => e.hp > 0 && Math.abs(e.x - f.x) < 125 && Math.abs(e.y - f.y) < 180
        );
        if (closeEnemy || f.gokuSlamTimer <= 0) {
          const cId = f.gokuSlamCastId || ++this.skillCastSeq;
          const slamDmg = f.def.skills[2].damage * 1.32 * (f.baseDamage / 50);
          f.gokuSlamKind = null;
          f.vx = 0;
          f.actionLockTimer = 0.22;
          this.playSfx('explosion');
          this.triggerShake(13, 0.32);
          const impactX = f.x + f.facing * 65;
          this.pool.spawnExplosion(impactX, f.y - 28, 175, '#FACC15', this.settings.graphicsQuality);
          this.breakPlatformsNear(impactX, f.y - 10, 160, f);
          for (const enemy of this.getEnemies(f, true)) {
            if (enemy.hp > 0 && Math.abs(enemy.x - impactX) < 230 && Math.abs(enemy.y - f.y) < 190) {
              this.applyDamage(f, enemy, slamDmg, f.def.skills[2].id, 'physical', f.facing * 520, -320, true, 1.1, true, false, cId);
            }
          }
          for (const m of this.minions) {
            if (this.isEnemyMinion(f, m) && m.hp > 0 && Math.abs(m.x - impactX) < 230) {
              this.applyDamageToMinion(f, m, slamDmg, 'physical', f.facing * 520, -320, 1.1, true);
            }
          }
          this.pool.spawnFloatingText(impactX, f.y - 260, 'CÀN QUÉT ĐẬP NÁT!', '#FACC15', true, 1.28);
        }
      }
      this.refreshBuffList(f);
      return;
    }

    // Xị Béo Rage C2: 5 rapid alternating side teleports with instant damage & knockback
    if (f.xiBeoBlinkRemaining > 0) {
      f.xiBeoBlinkTimer -= dt;
      if (f.xiBeoBlinkTimer <= 0) {
        f.xiBeoBlinkTimer = 0.16;
        const side = f.xiBeoBlinkRemaining % 2 === 1 ? -1 : 1;
        f.x = Math.max(52, Math.min(this.map.worldWidth - 52, opp.x + side * 66));
        f.y = opp.y;
        f.vx = 0;
        f.vy = 0;
        f.facing = (-side) as 1 | -1;
        this.playSfx('heavy');
        this.pool.spawnBurst(f.x, f.y - 44, 10, '#F59E0B', 80, 240, 3, 7, 0.3, this.settings.graphicsQuality, 'ring', 0);
        this.pool.spawnSlashTrail(opp.x, opp.y - 46, side === -1 ? 0.2 : Math.PI - 0.2, 68, '#FACC15');
        if (opp.hp > 0) {
          this.applyDamage(
            f,
            opp,
            f.def.skills[1].damage * 0.44 * (f.baseDamage / 45),
            f.def.skills[1].id,
            'chaos',
            (-side) * 320,
            -160,
            f.xiBeoBlinkRemaining === 1,
            0.35,
            true,
            false,
            f.xiBeoBlinkCastId
          );
        }
        f.xiBeoBlinkRemaining -= 1;
        if (f.xiBeoBlinkRemaining <= 0) {
          f.actionLockTimer = 0.1;
        }
      }
      f.animState = 'skill';
      this.refreshBuffList(f);
      return;
    }

    // Active Sukuna multi-hit rush / grab-slash / aerial slam sequence
    if (f.sukunaBarrageTimer > 0 && f.sukunaBarrageKind) {
      this.updateSukunaBarrage(dt, f, opp);
      this.refreshBuffList(f);
      return;
    }

    // Active Dr. Strange 4-second Multiverse Illusion 9-clone aerial sequence
    if (f.strangeIllusionTimer > 0) {
      this.updateStrangeIllusion(dt, f, opp);
      this.refreshBuffList(f);
      return;
    }

    // Banana Guy C2 Rolling Ball attack (rolls forward until hit -> banana explosion, or hits end of map -> -100 HP)
    if (f.bananaBallTimer > 0) {
      f.bananaBallTimer = Math.max(0, f.bananaBallTimer - dt);
      f.vx = f.facing * 720;
      this.applyPhysics(dt, f);
      f.animState = 'skill';
      f.isBlocking = false;
      f.activeHitbox.active = false;
      if (Math.random() < 0.55 && this.settings.combatEffects) {
        this.pool.spawnParticle(f.x, f.y - 26, -f.vx * 0.2, -35, 8, '#FACC15', 0.28, 'smoke', 0);
      }

      const rollCastId = f.bananaBallCastId || ++this.skillCastSeq;
      const rollBaseDmg = f.def.skills[1].damage * (f.isRageActive ? 1.25 : 1.0) * (f.baseDamage / 45);
      let hitTarget: FighterEntity | null = null;
      for (const enemy of this.getEnemies(f, true)) {
        if (
          enemy.hp > 0 &&
          enemy.megumiShadowTimer <= 0 &&
          Math.abs(enemy.x - f.x) < 54 &&
          Math.abs(enemy.y - f.y) < 64
        ) {
          hitTarget = enemy;
          break;
        }
      }
      let hitMinion = false;
      if (!hitTarget) {
        for (const m of this.minions) {
          if (this.isEnemyMinion(f, m) && m.hp > 0 && Math.abs(m.x - f.x) < 50 && Math.abs(m.y - f.y) < 60) {
            hitMinion = true;
            this.applyDamageToMinion(f, m, rollBaseDmg, 'physical', f.facing * 320, -240, 0.5, false);
            break;
          }
        }
      }

      if (hitTarget || hitMinion) {
        f.bananaBallTimer = 0;
        f.actionLockTimer = 0.2;
        f.vx = -f.facing * 180;
        f.vy = -210;
        f.grounded = false;
        this.playSfx('explosion');
        this.triggerShake(10, 0.26);
        this.pool.spawnExplosion(f.x, f.y - 32, 125, '#FACC15', this.settings.graphicsQuality);
        this.pool.spawnFloatingText(f.x, f.y - 102, 'NỔ TUNG CHUỐI!', '#FACC15', true, 1.18);
        if (hitTarget) {
          this.applyDamage(
            f,
            hitTarget,
            rollBaseDmg,
            'banana_roll',
            'physical',
            f.facing * 340,
            -290,
            true,
            0.65,
            true,
            false,
            rollCastId
          );
        }
        for (let k = 0; k < 6; k++) {
          const angleBias = -Math.PI * 0.85 + (k / 5) * Math.PI * 0.7;
          const spd = 290 + (k % 2) * 110;
          this.pool.spawnProjectile({
            id: this.nextUid(`bsplat_${k}`),
            ownerIndex: f.index,
            skillId: 'banana_roll',
            castId: rollCastId,
            element: 'physical',
            x: f.x,
            y: f.y - 38,
            vx: Math.cos(angleBias) * spd,
            vy: Math.sin(angleBias) * spd - 110,
            radius: 13,
            damage: rollBaseDmg * 0.28,
            knockbackX: Math.cos(angleBias) * 160,
            knockbackY: -120,
            life: 1.0,
            maxLife: 1.0,
            color: '#FEF08A',
            kind: 'banana_splat',
            gravity: 780,
            bounces: 1,
            piercing: false,
            angle: k * 0.8,
          });
        }
      } else if ((f.x <= 46 && f.facing === -1) || (f.x >= this.map.worldWidth - 46 && f.facing === 1)) {
        f.bananaBallTimer = 0;
        f.actionLockTimer = 0.25;
        f.vx = -f.facing * 260;
        f.vy = -270;
        f.grounded = false;
        f.hp = Math.max(0, f.hp - 100);
        f.hitFlashTimer = 0.22;
        this.playSfx('explosion');
        this.triggerShake(11, 0.28);
        this.pool.spawnExplosion(f.x, f.y - 32, 95, '#EF4444', this.settings.graphicsQuality);
        this.pool.spawnFloatingText(f.x, f.y - 105, '-100 HP! ĐÂM CUỐI MAP!', '#EF4444', true, 1.2);
      }
      this.refreshBuffList(f);
      return;
    }

    // Megumi Passive: Độn Bóng Địa Hạ (up to 7s underground shadow stealth movement!)
    if (f.def.id === 'megumi' && f.megumiShadowTimer > 0) {
      f.megumiShadowTimer = Math.max(0, f.megumiShadowTimer - dt);
      const wantEmerge =
        f.megumiShadowTimer <= 0 ||
        inp.justPressed.up ||
        inp.justPressed.attack ||
        inp.justPressed.skill1 ||
        inp.justPressed.skill2 ||
        inp.justPressed.skill3 ||
        inp.justPressed.dash ||
        inp.block ||
        (this.config.rageEnabled && inp.justPressed.rage && f.rage >= 100 && !f.isRageActive) ||
        (inp.justPressed.down && f.megumiShadowTimer < 6.65);

      if (wantEmerge) {
        f.megumiShadowTimer = 0;
        f.megumiShadowCooldown = 4.5;
        f.y = this.map.groundY;
        f.vy = 0;
        f.grounded = true;
        this.playSfx('jump');
        this.pool.spawnBurst(f.x, f.y - 16, 12, '#38BDF8', 70, 210, 3, 7, 0.35, this.settings.graphicsQuality, 'smoke', -20);
        this.pool.spawnFloatingText(f.x, f.y - 88, 'TRỒI LÊN!', '#38BDF8', false, 1.0);
      } else {
        let dir = 0;
        if (inp.left) dir -= 1;
        if (inp.right) dir += 1;
        const shadowSpeed = f.baseSpeed * (f.isRageActive ? 1.38 : 1.28);
        if (dir !== 0) {
          f.facing = dir as 1 | -1;
          f.vx = dir * shadowSpeed;
        } else {
          f.vx *= Math.pow(0.001, dt);
        }
        f.x = Math.max(42, Math.min(this.map.worldWidth - 42, f.x + f.vx * dt));
        f.y = this.map.groundY;
        f.vy = 0;
        f.grounded = true;
        f.jumpsUsed = 0;
        f.isBlocking = false;
        f.activeHitbox.active = false;
        f.animState = Math.abs(f.vx) > 25 ? 'dash' : 'idle';
        if (Math.random() < 0.32 && this.settings.combatEffects) {
          this.pool.spawnParticle(
            f.x + (Math.random() - 0.5) * 36,
            f.y - 4,
            (Math.random() - 0.5) * 40,
            -28,
            4.5,
            f.isRageActive ? '#A855F7' : '#38BDF8',
            0.28,
            'smoke',
            0
          );
        }
        this.refreshBuffList(f);
        return;
      }
    }

    // Rage Activation (Boss and Tower monsters do not have Rage; Burst uses its own custom keybind 'burst')
    if (
      f.def.id !== RAID_BOSS_ID &&
      !(this.isTowerMonsterFloor && f.team === 1) &&
      this.config.rageEnabled &&
      inp.justPressed.rage &&
      f.rage >= 100 &&
      !f.isRageActive
    ) {
      this.activateRage(f);
    }

    // Action Lock (attack/skill animation recovery)
    if (f.actionLockTimer > 0) {
      f.actionLockTimer -= dt;
      if (f.actionLockTimer <= 0) {
        f.activeHitbox.active = false;
        f.canCancelToSkill = false;
      }
    }

    // Dash Timer (still handle Bò Chiến Binh release if player lets go mid-dash)
    if (f.dashTimer > 0) {
      if (f.def.id === 'bo_chien_binh' && f.milkCharge > 0 && !inp.skill1) {
        if (f.skillCooldowns[0] <= 0 && f.boBeamLockTimer <= 0 && !f.activeBeam) {
          if (f.milkCharge >= 1.95) this.fireBoMilkBeam(f);
          else this.executeSkill(f, opp, 0);
        }
        f.milkCharge = 0;
      }
      f.dashTimer -= dt;
      this.applyPhysics(dt, f);
      this.refreshBuffList(f);
      return;
    }

    // Bò Chiến Binh Hold Skill 1 for 2s Milk Beam mechanic (allows full movement & turning while charging!)
    if (f.def.id === 'bo_chien_binh') {
      const canBeginCharge =
        f.boBeamLockTimer <= 0 &&
        !f.isBlocking &&
        f.rollingTimer <= 0 &&
        (f.milkCharge > 0 || f.actionLockTimer <= 0 || f.canCancelToSkill);
      if (f.skillCooldowns[0] <= 0 && !f.activeBeam && inp.skill1 && canBeginCharge) {
        const chargeRate = f.isRageActive ? 2.0 : 1.0;
        f.milkCharge = Math.min(2, f.milkCharge + dt * chargeRate);
        if (f.milkCharge >= 2) {
          this.fireBoMilkBeam(f);
          f.milkCharge = 0;
        }
      } else if (f.milkCharge > 0 && (!inp.skill1 || f.skillCooldowns[0] > 0 || f.boBeamLockTimer > 0 || f.activeBeam)) {
        if (f.skillCooldowns[0] <= 0 && f.boBeamLockTimer <= 0 && !f.activeBeam) {
          if (f.milkCharge >= 1.95) {
            this.fireBoMilkBeam(f);
          } else {
            this.executeSkill(f, opp, 0);
          }
        }
        f.milkCharge = 0;
      }
    }

    // Ryu Granite Blast Tap (37.5 dmg, 0.5s CD, breaks block, +5% heat) vs Hold (75 dmg, 1.1s charge & lock, 0.5s CD, breaks block, +20% heat)
    if (f.def.id === 'ryu') {
      const [s1Locked] = getRyuSkillLocks(this.readRyuState(f));
      const canStartGranite =
        !s1Locked &&
        f.skillCooldowns[0] <= 0 &&
        !f.isBlocking &&
        f.actionLockTimer <= 0 &&
        f.ryuCombTimer <= 0 &&
        f.ryuNicePoseTimer <= 0 &&
        f.ryuUnsatisfiedTimer <= 0 &&
        f.ryuRageBeamTimer <= 0;
      if (f.ryuGraniteCharging) {
        f.ryuGraniteHoldTimer += dt;
        f.animState = 'skill';
        f.vx *= Math.pow(0.01, dt);
        f.actionLockTimer = Math.max(
          f.actionLockTimer,
          Math.max(0, RYU_CONSTANTS.GRANITE_HOLD_CHARGE_SEC - f.ryuGraniteHoldTimer)
        );
        if (f.ryuGraniteHoldTimer >= RYU_CONSTANTS.GRANITE_HOLD_CHARGE_SEC) {
          f.ryuGraniteCharging = false;
          f.ryuGraniteHeld = false;
          f.ryuGraniteHoldTimer = 0;
          this.fireRyuGraniteBlast(f, true);
        }
      } else if (f.ryuGraniteHeld) {
        f.ryuGraniteHoldTimer += dt;
        if (!inp.skill1) {
          f.ryuGraniteHeld = false;
          f.ryuGraniteHoldTimer = 0;
          if (!s1Locked && f.skillCooldowns[0] <= 0) {
            this.fireRyuGraniteBlast(f, false);
          }
        } else if (f.ryuGraniteHoldTimer >= 0.22) {
          f.ryuGraniteCharging = true;
          f.actionLockTimer = Math.max(
            0,
            RYU_CONSTANTS.GRANITE_HOLD_CHARGE_SEC - f.ryuGraniteHoldTimer
          );
          f.vx = 0;
          this.pool.spawnFloatingText(f.x, f.y - 114, 'TÍCH LỰC GRANITE BLAST (1.1s)!', '#F472B6', true, 1.05);
        }
      } else if (inp.justPressed.skill1 && canStartGranite) {
        f.ryuGraniteHeld = true;
        f.ryuGraniteHoldTimer = 0;
      }
    }

    // Blocking (disabled while rooted by grass trap!)
    f.isBlocking =
      inp.block &&
      f.rootTimer <= 0 &&
      f.actionLockTimer <= 0 &&
      f.rollingTimer <= 0 &&
      f.milkCharge === 0;

    // Movement (disabled only when locked, rooted, rolling, blocking, or firing active beam)
    const canMove =
      f.actionLockTimer <= 0 &&
      f.rootTimer <= 0 &&
      f.rollingTimer <= 0 &&
      !f.isBlocking &&
      !f.activeBeam;

    const moveSpeed = computeFighterMoveSpeed(f);
    const slipFactor = computeSlipFactor(this.weather, this.config.weatherEffectsEnabled);

    // Forest Vine Swing Mechanics
    if (this.map.vines && this.map.vines.length > 0 && f.flyTimer <= 0) {
      if (f.attachedVineId) {
        const vIdx = this.map.vines.findIndex((v) => v.id === f.attachedVineId);
        const vine = vIdx >= 0 ? this.map.vines[vIdx] : undefined;
        const vState = vIdx >= 0 ? this.vineStates[vIdx] : undefined;
        if (!vine || !vState) {
          f.attachedVineId = null;
        } else {
          // Pendulum swing physics (pump left/right)
          let pumpDir = 0;
          if (inp.left) pumpDir -= 1;
          if (inp.right) pumpDir += 1;
          if (pumpDir !== 0) {
            f.facing = pumpDir as 1 | -1;
            vState.angularVel += pumpDir * 3.8 * dt;
          }
          // Gravity restoring torque: alpha = -(g / L) * sin(theta)
          vState.angularVel += (-18.5 / Math.max(0.5, vine.length / 180)) * Math.sin(vState.angle) * dt;
          vState.angularVel *= Math.pow(0.86, dt);
          vState.angle = Math.max(-1.05, Math.min(1.05, vState.angle + vState.angularVel * dt));

          f.vineAngle = vState.angle;
          f.vineAngularVel = vState.angularVel;
          f.x = Math.max(42, Math.min(this.map.worldWidth - 42, vine.anchorX + Math.sin(vState.angle) * vine.length));
          f.y = vine.anchorY + Math.cos(vState.angle) * vine.length + 34;
          f.vx = vState.angularVel * vine.length * Math.cos(vState.angle);
          f.vy = -vState.angularVel * vine.length * Math.sin(vState.angle);
          f.grounded = false;
          f.jumpsUsed = 0;

          // Detach from vine on Jump (launch!), Down (drop), Dash, or Skill cast
          const wantDetachDash = (inp.justPressed.dash || inp.doubleTapDashDir !== 0) && f.dashCooldown <= 0;
          const gojoLockedOnVine =
            f.def.id === 'gojo' && f.isRageActive && f.rageRemaining > 5.0;
          const boBeamLockedOnVine =
            f.def.id === 'bo_chien_binh' && f.boBeamLockTimer > 0;
          const wantDetachSkill =
            (!gojoLockedOnVine &&
              !boBeamLockedOnVine &&
              (inp.justPressed.skill1 || inp.justPressed.skill2 || inp.justPressed.skill3)) ||
            inp.justPressed.attack;
          if (inp.justPressed.up || inp.down || wantDetachDash || wantDetachSkill) {
            const launchVx = vState.angularVel * vine.length * Math.cos(vState.angle) * 1.15;
            f.attachedVineId = null;
            f.vineCooldown = 0.42;
            f.vineAngle = 0;
            f.vx = launchVx + (inp.left ? -220 : inp.right ? 220 : 0);
            if (inp.justPressed.up) {
              f.vy = -f.jumpForce * 0.98;
              f.jumpsUsed = 1;
              this.playSfx('jump');
              this.pool.spawnBurst(f.x, f.y - 30, 6, '#34D399', 50, 150, 2, 5, 0.25, this.settings.graphicsQuality, 'smoke', 0);
            } else if (inp.down) {
              f.vy = 180;
            }
          } else {
            f.animState = 'jump';
            this.refreshBuffList(f);
            return;
          }
        }
      } else if (
        !f.grounded &&
        f.vineCooldown <= 0 &&
        f.actionLockTimer <= 0 &&
        f.rollingTimer <= 0 &&
        !f.isBlocking &&
        !inp.down &&
        f.vy > -120
      ) {
        for (let vi = 0; vi < this.map.vines.length; vi++) {
          const vine = this.map.vines[vi];
          const vState = this.vineStates[vi];
          if (!vState) continue;
          const tipX = vine.anchorX + Math.sin(vState.angle) * vine.length;
          const tipY = vine.anchorY + Math.cos(vState.angle) * vine.length;
          const grabDist = Math.hypot(f.x - tipX, (f.y - 44) - tipY);
          if (grabDist <= 46) {
            f.attachedVineId = vine.id;
            vState.angularVel += (f.vx / Math.max(120, vine.length)) * 0.7;
            f.vineAngle = vState.angle;
            f.jumpsUsed = 0;
            this.playSfx('click');
            this.pool.spawnBurst(tipX, tipY, 5, '#4ADE80', 30, 90, 2, 4, 0.22, this.settings.graphicsQuality);
            break;
          }
        }
      }
    }

    // Wall Cling & Climb with Fatigue (Bám tường & leo tường có độ mệt trượt tay)
    if (f.wallClingSide === 0 && f.flyTimer <= 0) {
      f.wallStamina = Math.min(1, f.wallStamina + dt * (f.grounded ? 0.85 : 0.25));
      if (
        !f.grounded &&
        !f.attachedVineId &&
        !f.activeBeam &&
        f.wallCooldown <= 0 &&
        f.wallStamina > 0.12 &&
        f.actionLockTimer <= 0 &&
        f.rollingTimer <= 0 &&
        !f.isBlocking &&
        !inp.down &&
        f.rootTimer <= 0 &&
        f.stunTimer <= 0 &&
        f.freezeTimer <= 0 &&
        f.timeStopTimer <= 0 &&
        f.sleepTimer <= 0
      ) {
        if (f.x <= 48 && inp.left) {
          f.wallClingSide = -1;
          f.wallClingDuration = 0;
          f.jumpsUsed = 0;
          f.vx = 0;
          f.vy = Math.min(f.vy, 0);
          f.facing = 1;
          this.playSfx('click');
          this.pool.spawnBurst(38, f.y - 44, 5, '#CBD5E1', 25, 80, 2, 4, 0.2, this.settings.graphicsQuality, 'smoke', 0);
        } else if (f.x >= this.map.worldWidth - 48 && inp.right) {
          f.wallClingSide = 1;
          f.wallClingDuration = 0;
          f.jumpsUsed = 0;
          f.vx = 0;
          f.vy = Math.min(f.vy, 0);
          f.facing = -1;
          this.playSfx('click');
          this.pool.spawnBurst(this.map.worldWidth - 38, f.y - 44, 5, '#CBD5E1', 25, 80, 2, 4, 0.2, this.settings.graphicsQuality, 'smoke', 0);
        }
      }
    }

    if (f.wallClingSide !== 0) {
      const side = f.wallClingSide;
      const pressingAway = (side === -1 && inp.right) || (side === 1 && inp.left);
      const wantAttackOrSkill =
        inp.justPressed.attack ||
        inp.justPressed.skill1 ||
        inp.justPressed.skill2 ||
        inp.justPressed.skill3 ||
        ((inp.justPressed.dash || inp.doubleTapDashDir !== 0) && f.dashCooldown <= 0);

      if (
        f.grounded ||
        f.attachedVineId ||
        f.activeBeam ||
        f.actionLockTimer > 0 ||
        f.rollingTimer > 0 ||
        f.isBlocking ||
        f.rootTimer > 0 ||
        f.stunTimer > 0 ||
        f.freezeTimer > 0 ||
        f.timeStopTimer > 0 ||
        f.sleepTimer > 0 ||
        wantAttackOrSkill
      ) {
        f.wallClingSide = 0;
        f.wallClingDuration = 0;
        f.wallCooldown = 0.25;
      } else if (pressingAway) {
        f.wallClingSide = 0;
        f.wallClingDuration = 0;
        f.wallCooldown = 0.28;
        f.facing = (-side) as 1 | -1;
        f.vx = -side * (inp.up ? 340 : 140);
        if (inp.up) {
          f.vy = -f.jumpForce * 0.94;
          f.jumpsUsed = 1;
          this.playSfx('jump');
          this.pool.spawnBurst(f.x, f.y - 40, 6, '#CBD5E1', 50, 140, 2, 5, 0.24, this.settings.graphicsQuality, 'smoke', 0);
        }
      } else {
        f.x = side === -1 ? 42 : this.map.worldWidth - 42;
        f.vx = 0;
        f.facing = (-side) as 1 | -1;
        f.wallClingDuration += dt;
        const drain = (0.14 + f.wallClingDuration * 0.055) * (inp.up ? 1.55 : 1.0) * dt;
        f.wallStamina = Math.max(0, f.wallStamina - drain);

        if (f.wallStamina <= 0) {
          f.wallClingSide = 0;
          f.wallClingDuration = 0;
          f.wallCooldown = 1.45;
          f.vx = -side * 125;
          f.vy = 160;
          this.playSfx('punch');
          this.pool.spawnFloatingText(f.x, f.y - 96, 'TRƯỢT TAY!', '#FB923C', true, 1.05);
          this.pool.spawnBurst(f.x, f.y - 50, 8, '#FDBA74', 50, 140, 2, 5, 0.28, this.settings.graphicsQuality, 'smoke', 0);
        } else {
          const fatigueFactor = Math.max(0, 1 - f.wallStamina);
          if (inp.up) {
            const climbSpeed = Math.max(95, 235 - fatigueFactor * 125);
            f.vy = -climbSpeed;
          } else if (inp.down) {
            f.vy = 310;
          } else {
            f.vy = 26 + fatigueFactor * fatigueFactor * 220;
          }
          f.y = Math.max(90, f.y + f.vy * dt);
          if (f.y >= this.map.groundY) {
            f.y = this.map.groundY;
            f.vy = 0;
            f.grounded = true;
            f.wallClingSide = 0;
            f.wallClingDuration = 0;
          } else {
            f.grounded = false;
            f.animState = inp.up ? 'run' : 'jump';
            this.refreshBuffList(f);
            return;
          }
        }
      }
    }

    if (canMove) {
      let dir = 0;
      if (inp.left) dir -= 1;
      if (inp.right) dir += 1;

      if (dir !== 0) {
        f.facing = dir as 1 | -1;
        const accel = f.grounded ? 14 * slipFactor : 8;
        f.vx += (dir * moveSpeed - f.vx) * Math.min(1, accel * dt);
      } else {
        const decel = f.grounded ? 16 * slipFactor : 3;
        f.vx += (0 - f.vx) * Math.min(1, decel * dt);
      }

      // Megumi Passive Entry (Press Down -> Submerge into underground shadow for 7s!)
      let megumiSubmergedNow = false;
      if (
        f.def.id === 'megumi' &&
        inp.justPressed.down &&
        f.grounded &&
        f.megumiShadowTimer <= 0 &&
        f.megumiShadowCooldown <= 0 &&
        f.actionLockTimer <= 0 &&
        f.rootTimer <= 0 &&
        !f.isBlocking
      ) {
        f.megumiShadowTimer = 7.0;
        f.y = this.map.groundY;
        f.vy = 0;
        f.vx = 0;
        f.grounded = true;
        f.jumpsUsed = 0;
        f.activeHitbox.active = false;
        f.attachedVineId = null;
        this.playSfx('dash');
        this.pool.spawnBurst(f.x, f.y - 12, 14, '#0F172A', 60, 210, 4, 9, 0.36, this.settings.graphicsQuality, 'smoke', 0);
        this.pool.spawnFloatingText(f.x, f.y - 96, 'ĐỘN BÓNG (7s)!', '#38BDF8', true, 1.18);
        megumiSubmergedNow = true;
      }

      // Hana Free Flight 4-directional air control
      if (f.flyTimer > 0) {
        f.wallClingSide = 0;
        f.attachedVineId = null;
        if (inp.up) {
          f.vy = -moveSpeed * 0.92;
          f.grounded = false;
        } else if (inp.down) {
          f.vy = moveSpeed * 0.92;
          f.grounded = false;
        } else {
          f.vy *= Math.pow(0.002, dt);
        }
        if (Math.random() < 0.25 && this.settings.combatEffects) {
          this.pool.spawnParticle(f.x + (Math.random() - 0.5) * 28, f.y - 36, -f.vx * 0.15, 25, 3.5, '#FEF08A', 0.28, 'spark', 0);
        }
      }

      // Jump / Drop through platform
      if (!megumiSubmergedNow && f.flyTimer <= 0) {
        if (inp.down && !f.grounded) {
          f.vy += 400 * dt;
        } else if (inp.down && f.grounded && f.y < this.map.groundY - 5) {
          f.dropThroughTimer = 0.25;
          f.grounded = false;
        }
      }

      if (!megumiSubmergedNow && f.flyTimer <= 0 && inp.justPressed.up && f.jumpsUsed < 2) {
        f.vy = -f.jumpForce;
        f.grounded = false;
        f.jumpsUsed += 1;
        f.squashX = 0.82;
        f.squashY = 1.22;
        this.playSfx('jump');
        this.pool.spawnBurst(f.x, f.y, 5, '#CBD5E1', 40, 120, 2, 4, 0.25, this.settings.graphicsQuality, 'smoke', 0);
      }
    } else if (f.rollingTimer <= 0) {
      const damp = f.grounded ? 14 : 5;
      f.vx += (0 - f.vx) * Math.min(1, damp * dt);
    }

    // Dash / Dodge (Key or Double Tap)
    const dashDir = inp.doubleTapDashDir !== 0 ? inp.doubleTapDashDir : f.facing;
    if ((inp.justPressed.dash || inp.doubleTapDashDir !== 0) && f.dashCooldown <= 0 && f.rootTimer <= 0 && (f.actionLockTimer <= 0 || f.canCancelToSkill)) {
      const wasAirborne = !f.grounded;
      f.facing = dashDir as 1 | -1;
      f.dashTimer = 0.16;
      f.dashCooldown = Number((1.15 * f.dashCdrFactor).toFixed(2));
      f.invulnTimer = 0.18;
      if (f.def.id === 'sukuna') {
        f.sukunaDashComboTimer = 0.65;
      }
      if (f.def.id === 'seraphina' && wasAirborne) {
        if (f.hanaFlyBanTimer <= 0) {
          f.flyTimer = Math.max(f.flyTimer, 2.0);
          this.pool.spawnFloatingText(f.x, f.y - 102, 'NỘI TẠI: BAY TỰ DO (2s)!', '#FDE047', true, 1.05);
        } else {
          this.pool.spawnFloatingText(f.x, f.y - 102, `BỊ CẤM BAY (${f.hanaFlyBanTimer.toFixed(1)}s)!`, '#F43F5E', false, 0.96);
        }
      }
      f.dashesUsed += 1;
      f.actionLockTimer = 0;
      f.milkCharge = 0;
      f.activeHitbox.active = false;
      const isTowerMonsterDash = this.isTowerMonsterFloor && f.team === 1;
      const isExpertBossDash =
        f.def.id === RAID_BOSS_ID && !this.isRaidCoop && this.config.botDifficulty === 'expert';
      f.vx = f.facing * (isTowerMonsterDash ? 380 : 760) * (isExpertBossDash ? RAID_BALANCE.EXPERT_BOSS_BUFF_MULT : 1);
      f.vy = Math.min(f.vy, 0);
      f.squashX = 1.25;
      f.squashY = 0.82;
      this.playSfx('dash');
      this.pool.spawnBurst(f.x, f.y - 35, 8, f.def.primaryColor, 80, 220, 3, 6, 0.25, this.settings.graphicsQuality, 'smoke', 0);
    }

    // Basic Attack (3-hit chain + Up Launcher!)
    if (inp.justPressed.attack && f.actionLockTimer <= 0 && f.attackCooldown <= 0 && !f.isBlocking && f.rollingTimer <= 0) {
      this.performBasicAttack(f, inp.up);
    }

    // Skills (with Skill Cancel support! Gojo locks first 5s of Domain; Bò Chiến Binh locks all 3 skills for 5s after Milk Beam)
    const gojoSkillsLocked =
      f.def.id === 'gojo' && f.isRageActive && f.rageRemaining > 5.0;
    const boBeamSkillsLocked =
      f.def.id === 'bo_chien_binh' && f.boBeamLockTimer > 0;
    const bananaGreenLocked =
      f.def.id === 'banana_guy' && f.greenBananaTimer > 0;
    const bananaRageC1Locked =
      f.def.id === 'banana_guy' && f.isRageActive && f.bananaBunchActive;
    const bananaRageC2Locked =
      f.def.id === 'banana_guy' && f.isRageActive && f.bananaBunchDepleted;
    const ryuLocks =
      f.def.id === 'ryu' ? getRyuSkillLocks(this.readRyuState(f)) : ([false, false, false] as [boolean, boolean, boolean]);
    const hakariLocks =
      f.def.id === 'hakari'
        ? getHakariSkillLocks({ isRageActive: f.isRageActive, hp: f.hp, maxHp: f.maxHp })
        : ([false, false, false] as [boolean, boolean, boolean]);
    const canCastSkill =
      !gojoSkillsLocked &&
      !boBeamSkillsLocked &&
      (f.actionLockTimer <= 0 || f.canCancelToSkill) &&
      !f.isBlocking &&
      f.rollingTimer <= 0;
    if (canCastSkill) {
      const moveDir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
      let castSkill = false;
      if (
        f.def.id !== 'bo_chien_binh' &&
        f.def.id !== 'ryu' &&
        !bananaGreenLocked &&
        !bananaRageC1Locked &&
        inp.justPressed.skill1 &&
        f.skillCooldowns[0] <= 0
      ) {
        this.executeSkill(f, opp, 0, moveDir);
        castSkill = true;
      } else if (
        !bananaGreenLocked &&
        !bananaRageC2Locked &&
        !ryuLocks[1] &&
        inp.justPressed.skill2 &&
        f.skillCooldowns[1] <= 0
      ) {
        this.executeSkill(f, opp, 1, moveDir);
        castSkill = true;
      } else if (!ryuLocks[2] && !hakariLocks[2] && inp.justPressed.skill3 && f.skillCooldowns[2] <= 0) {
        this.executeSkill(f, opp, 2, moveDir);
        castSkill = true;
      }
      if (castSkill && this.isTowerMonsterFloor && f.team === 1 && Math.abs(f.vx) > 260) {
        f.vx *= 0.5;
      }
    }

    // Physics & Ground/Platform Collisions
    this.applyPhysics(dt, f);

    // Xị Béo C1 Leap Body-Slam impact detection (breaks platforms; fires left+right shockwaves if missed!)
    if (f.xiBeoSlamActive) {
      const midAirHit =
        opp.hp > 0 &&
        opp.megumiShadowTimer <= 0 &&
        f.vy > -140 &&
        Math.abs(opp.x - f.x) < 76 &&
        Math.abs(opp.y - f.y) < 72;
      if (f.grounded || midAirHit) {
        f.xiBeoSlamActive = false;
        this.playSfx('explosion');
        this.triggerShake(9, 0.22);
        this.pool.spawnExplosion(f.x, f.y - 18, 120, '#F59E0B', this.settings.graphicsQuality);
        this.breakPlatformsNear(f.x, f.y - 14, 130, f);
        const slamCastId = ++this.skillCastSeq;
        const slamDmg = f.def.skills[0].damage * (f.isRageActive ? 1.25 : 1) * (f.baseDamage / 45);
        let hitAny = false;
        for (const enemy of this.getEnemies(f, true)) {
          if (enemy.megumiShadowTimer <= 0 && Math.hypot(enemy.x - f.x, enemy.y - f.y) < 135) {
            const kbDir = enemy.x >= f.x ? 1 : -1;
            const prevOppDmg = f.damageDealt;
            this.applyDamage(f, enemy, slamDmg, 'xi_crush', 'physical', kbDir * 320, -290, false, 0.6, true, false, slamCastId);
            if (f.damageDealt > prevOppDmg || enemy.invulnTimer > 0) hitAny = true;
          }
        }
        for (const m of this.minions) {
          if (this.isEnemyMinion(f, m) && m.hp > 0 && Math.hypot(m.x - f.x, m.y - f.y) < 135) {
            const kbDir = m.x >= f.x ? 1 : -1;
            const prevHp = m.hp;
            this.applyDamageToMinion(f, m, slamDmg, 'physical', kbDir * 320, -290, 0.6, false);
            if (m.hp < prevHp) hitAny = true;
          }
        }
        if (!hitAny) {
          this.spawnSlamShockwave(f, slamDmg, slamCastId, '#F59E0B');
        }
      }
    }

    // Auto-face opponent when idle/standing
    if (f.actionLockTimer <= 0 && f.rollingTimer <= 0 && Math.abs(f.vx) < 25) {
      f.facing = opp.x >= f.x ? 1 : -1;
    }

    // Determine Animation State
    if (f.dashTimer > 0) f.animState = 'dash';
    else if (f.isBlocking) f.animState = 'block';
    else if (f.actionLockTimer > 0) {
      f.animState = f.lastActionType;
    } else if (!f.grounded) f.animState = 'jump';
    else if (Math.abs(f.vx) > 45) f.animState = 'run';
    else f.animState = 'idle';

    this.refreshBuffList(f);
  }

  private applyPhysics(dt: number, f: FighterEntity): void {
    if (!Number.isFinite(f.x)) f.x = this.map.worldWidth * 0.5;
    if (!Number.isFinite(f.y)) f.y = this.map.groundY;
    if (!Number.isFinite(f.vx)) f.vx = 0;
    if (!Number.isFinite(f.vy)) f.vy = 0;
    if (!Number.isFinite(f.hp)) f.hp = f.maxHp;

    const grav = computeFighterGravity(f.def.id, this.map.gravityScale, f.juggleHitsTaken);

    if (f.flyTimer <= 0) {
      f.vy += grav * dt;
    }

    // Wind nudge in air during sandstorm/blizzard
    if (!f.grounded && this.config.weatherEffectsEnabled && f.flyTimer <= 0) {
      f.vx += computeAirWindForceX(this.weather, this.config.weatherEffectsEnabled) * dt;
    }

    const prevGlobalTime = Math.max(0, this.globalTime - dt);
    if (f.grounded && f.y < this.map.groundY - 4) {
      for (let pi = 0; pi < this.map.platforms.length; pi++) {
        if ((this.platformBrokenTimers[pi] || 0) > 0) continue;
        const plat = this.map.platforms[pi];
        const prevPx = getPlatformDynamicX(plat, prevGlobalTime);
        const curPx = getPlatformDynamicX(plat, this.globalTime);
        if (
          Math.abs(f.y - plat.y) <= 3 &&
          f.x >= prevPx - 16 &&
          f.x <= prevPx + plat.w + 16
        ) {
          if (plat.kind === 'moving') {
            f.x += curPx - prevPx;
          } else if (plat.kind === 'conveyor' && plat.conveyorSpeed) {
            f.x += plat.conveyorSpeed * dt;
          }
          break;
        }
      }
    }

    // Cap Tower monster self-movement horizontal bursts (never cap player knockback!)
    if (
      this.isTowerMonsterFloor &&
      f.team === 1 &&
      f.stunTimer <= 0 &&
      f.hitFlashTimer <= 0 &&
      f.juggleHitsTaken === 0 &&
      Math.abs(f.vx) > 380
    ) {
      f.vx = Math.sign(f.vx) * 380;
    }

    const prevY = f.y;
    f.x += f.vx * dt;
    f.y += f.vy * dt;

    // World X Bounds & Y ceiling safety
    f.x = Math.max(42, Math.min(this.map.worldWidth - 42, f.x));
    f.y = Math.max(f.flyTimer > 0 ? 90 : -250, f.y);

    // Boss Crushes Every Platform It Steps Or Lands On!
    let bossCrushedAny = false;
    if (f.def.id === RAID_BOSS_ID && f.vy >= -35) {
      for (let pi = 0; pi < this.map.platforms.length; pi++) {
        if ((this.platformBrokenTimers[pi] || 0) > 0) continue;
        const plat = this.map.platforms[pi];
        const px = getPlatformDynamicX(plat, this.globalTime);
        const withinX = f.x >= px - 24 && f.x <= px + plat.w + 24;
        const steppedOn =
          (prevY <= plat.y + 14 && f.y >= plat.y - 2) ||
          Math.abs(f.y - plat.y) <= 18;
        if (withinX && steppedOn) {
          if (this.destroyPlatformAtIndex(pi, f, 'HỦY DIỆT PLATFORM!')) {
            bossCrushedAny = true;
          }
        }
      }
      if (bossCrushedAny) {
        this.playSfx('heavy');
        this.triggerShake(10, 0.24);
      }
    }

    // Platform Collision (one-way top, disabled while shattered for 10s)
    let landed = false;
    if (f.vy >= 0 && f.dropThroughTimer <= 0) {
      for (let pi = 0; pi < this.map.platforms.length; pi++) {
        if ((this.platformBrokenTimers[pi] || 0) > 0) continue;
        const plat = this.map.platforms[pi];
        const px = getPlatformDynamicX(plat, this.globalTime);
        if (
          f.x >= px - 14 &&
          f.x <= px + plat.w + 14 &&
          prevY <= plat.y + 12 &&
          f.y >= plat.y
        ) {
          if (plat.kind === 'bounce') {
            f.y = plat.y - 2;
            f.vy = -(plat.bounceForce || 940);
            f.grounded = false;
            f.jumpsUsed = 0;
            f.squashX = 0.8;
            f.squashY = 1.26;
            this.playSfx('jump');
            this.pool.spawnBurst(f.x, plat.y, 10, this.map.accentColor, 70, 220, 3, 7, 0.35, this.settings.graphicsQuality, 'ring', -40);
            this.pool.spawnFloatingText(f.x, plat.y - 26, 'BỆ BẬT!', this.map.accentColor, false, 0.92);
            landed = false;
          } else {
            f.y = plat.y;
            f.vy = 0;
            landed = true;
          }
          break;
        }
      }
    }

    // Ground Collision
    if (f.y >= this.map.groundY) {
      f.y = this.map.groundY;
      f.vy = 0;
      landed = true;
    }

    if (landed && !f.grounded) {
      f.squashX = 1.18;
      f.squashY = 0.84;
    }
    f.grounded = landed;
    if (landed) {
      f.jumpsUsed = 0;
      f.binhJumpLaserReady = false;
    }
  }

  private performBasicAttack(f: FighterEntity, holdingUp: boolean): void {
    // Ryu Passive: double-jump + normal attack in air:
    // - If overheated (100% heat): manual hair-comb reset (2.25s -> 0% heat)
    // - Otherwise: "tạo dáng nice!" (-60% heat, 1.0s lock)
    if (f.def.id === 'ryu' && !f.grounded && f.jumpsUsed >= 2) {
      const rs = this.readRyuState(f);
      if (rs.overheated || rs.heat >= RYU_CONSTANTS.HEAT_MAX) {
        const combRes = triggerRyuHairComb(rs, {
          grounded: f.grounded,
          jumpsUsed: f.jumpsUsed,
          actionLockTimer: f.actionLockTimer,
        });
        if (combRes.ok) {
          this.writeRyuState(f, rs);
          f.actionLockTimer = combRes.actionLockSec;
          f.attackCooldown = combRes.actionLockSec;
          f.vx *= 0.2;
          f.vy = Math.min(f.vy, -80);
          f.activeHitbox.active = false;
          this.playSfx('dash');
          this.pool.spawnBurst(f.x, f.y - 54, 16, '#F43F5E', 60, 210, 3, 7, 0.45, this.settings.graphicsQuality, 'spark', -20);
          this.pool.spawnFloatingText(f.x, f.y - 118, 'CHẢI TÓC! (2.25s → 0% nhiệt)', '#F43F5E', true, 1.24);
          return;
        }
      } else {
        const res = triggerRyuNicePose(rs, {
          grounded: f.grounded,
          jumpsUsed: f.jumpsUsed,
          actionLockTimer: f.actionLockTimer,
        });
        if (res.ok) {
          this.writeRyuState(f, rs);
          f.actionLockTimer = res.actionLockSec;
          f.attackCooldown = res.actionLockSec;
          f.vx *= 0.25;
          f.vy = Math.min(f.vy, -80);
          f.activeHitbox.active = false;
          this.playSfx('heal');
          this.pool.spawnBurst(f.x, f.y - 54, 14, '#F472B6', 60, 200, 3, 7, 0.45, this.settings.graphicsQuality, 'spark', -20);
          this.pool.spawnFloatingText(f.x, f.y - 118, 'tạo dáng nice! (-60% nhiệt)', '#F472B6', true, 1.24);
          return;
        }
      }
    }
    const isThirdHit = f.attackStep === 2;
    const isLauncher = holdingUp || isThirdHit;
    const isBigGoku = f.def.id === 'goku' && f.isRageActive;
    const isRaidBoss = f.def.id === RAID_BOSS_ID;
    const reach =
      isBigGoku
        ? 188
        : isRaidBoss
          ? 142
          : f.def.id === 'kensei'
            ? 92
            : f.def.id === 'chou'
              ? (f.isRageActive ? 148 : 98)
              : 72;
    const dmg =
      f.baseDamage *
      (isLauncher ? 1.25 : f.attackStep === 1 ? 1.08 : 0.95) *
      (f.def.id === 'chou' && f.isRageActive ? 1.18 : isBigGoku ? 1.25 : isRaidBoss ? 1.14 : 1.0);
    const stunDuration = isLauncher ? 0.65 : 0.42;

    f.actionLockTimer = isLauncher ? 0.28 : 0.19;
    f.lastActionType = 'attack';
    const baseAtkCd = isThirdHit ? (isRaidBoss ? 0.55 : 0.9) : isLauncher ? 0.34 : 0.17;
    const isBotAtkScaled =
      this.config.mode === 'vs_bot' && !this.isDemo && f.team === 1 && !isRaidBoss;
    const botAtkMult = !isBotAtkScaled
      ? 1
      : this.config.botDifficulty === 'easy'
        ? 1.32
        : this.config.botDifficulty === 'normal'
          ? 1.12
          : 1;
    const slayerAtkMult = f.bossSlayerTimer > 0 ? 0.85 : 1;
    f.attackCooldown = Number((baseAtkCd * botAtkMult * slayerAtkMult).toFixed(3));
    f.canCancelToSkill = true;
    f.attackResetTimer = isThirdHit ? 0 : 0.75;
    f.attackStep = ((f.attackStep + 1) % 3) as 0 | 1 | 2;
    if (isRaidBoss) {
      this.raidBossAttackBurstCount += 1;
      if (this.raidBossAttackBurstCount >= 3) {
        this.raidBossAttackBurstCount = 0;
        f.attackCooldown = 4.0;
        f.attackResetTimer = 0;
      }
    }
    f.vx = f.facing * (isLauncher ? 160 : 120);

    f.activeHitbox = {
      active: true,
      offsetX: f.facing * (reach * 0.55),
      offsetY: isBigGoku ? -115 : isRaidBoss ? -58 : -46,
      w: reach,
      h: isBigGoku ? 185 : isRaidBoss ? 116 : isLauncher ? 78 : 58,
      damage: dmg,
      knockbackX: f.facing * (isLauncher ? 180 : 135) * (isBigGoku ? 1.4 : isRaidBoss ? 1.15 : 1),
      knockbackY: isLauncher ? -560 : -110,
      isLauncher,
      isHeavy: isLauncher || isBigGoku || isRaidBoss,
      skillId: 'basic',
      element: 'physical',
      hitDelivered: false,
      stunDuration,
    };

    this.playSfx(f.def.id === 'kensei' || f.def.id === 'chou' || isRaidBoss ? 'slash' : isBigGoku ? 'heavy' : 'punch');
    this.pool.spawnSlashTrail(
      f.x + f.facing * (isBigGoku ? 105 : isRaidBoss ? 72 : f.def.id === 'chou' && f.isRageActive ? 74 : 42),
      f.y - (isBigGoku ? 120 : isRaidBoss ? 62 : 48),
      f.facing === 1 ? 0 : Math.PI,
      isBigGoku ? 115 : isRaidBoss ? 84 : f.def.id === 'chou' && f.isRageActive ? 86 : 44,
      f.def.id === 'kensei' && f.isRageActive ? '#F97316' : f.def.id === 'chou' && f.isRageActive ? '#C084FC' : f.def.primaryColor
    );
  }

  private activateRage(f: FighterEntity): void {
    if (f.def.id === RAID_BOSS_ID || (this.isTowerMonsterFloor && f.team === 1)) return;
    if (f.def.id === 'ryu') {
      // Ryu Rage: 3.0s ultra-wide long-range beam, empties Rage (0), sets heat to 100%, then 2.25s comb reset
      const rs = this.readRyuState(f);
      const rageRes = triggerRyuRage(rs);
      this.writeRyuState(f, rs);
      f.rageUsed += 1;
      f.rage = rageRes.rageAfter;
      f.isRageActive = false;
      f.rageRemaining = 0;
      f.actionLockTimer = rageRes.actionLockSec;
      f.vx = 0;
      f.activeHitbox.active = false;
      f.canCancelToSkill = false;
      f.invulnTimer = 0.45;
      f.activeBeam = {
        timer: rageRes.beamDurationSec,
        maxTimer: rageRes.beamDurationSec,
        dir: f.facing,
        length: 1600,
        thickness: 120,
        damagePerSecond: RYU_CONSTANTS.RAGE_BEAM_DAMAGE_PER_SEC,
        tickAccum: 0.15,
        color: '#EC4899',
        skillId: 'ryu_rage_beam',
        castId: ++this.skillCastSeq,
        startedAt: this.globalTime,
      };
      this.playSfx('rage');
      // Ryu Rage also heals +25% max HP while firing his giant Granite Blast beam
      const healTarget = Math.round(f.maxHp * 0.25);
      const beforeHp = f.hp;
      this.applyHeal(f, healTarget);
      const healed = Math.max(0, Math.round(f.hp - beforeHp));
      if (healed > 0) {
        this.playSfx('heal');
        this.pool.spawnBurst(f.x, f.y - 48, 16, '#4ADE80', 40, 170, 3, 6.5, 0.4, this.settings.graphicsQuality, 'circle', 0);
        this.pool.spawnFloatingText(f.x, f.y - 148, `HỒI MÁU +${healed} HP!`, '#4ADE80', true, 1.16);
      }
      this.triggerShake(16, 0.55);
      this.triggerFlash('#EC4899', 0.42);
      this.pool.spawnExplosion(f.x + f.facing * 45, f.y - 54, 130, '#EC4899', this.settings.graphicsQuality);
      this.pool.spawnFloatingText(f.x, f.y - 122, 'NỘ: GRANITE BLAST CỰC ĐẠI (3s)!', '#F472B6', true, 1.32);
      if (!this.isDemo || (this.isSkillPreview && this.previewMode === 'rage')) {
        this.rageCutin = {
          charId: f.def.id,
          charName: f.def.name,
          rageName: f.def.rageName,
          primaryColor: f.def.primaryColor,
          accentColor: f.def.accentColor,
          timer: 1.4,
          duration: 1.4,
        };
        this.emitHud();
      }
      return;
    }
    f.isRageActive = true;
    f.rageUsed += 1;
    f.rageRemaining = f.def.id === 'sukuna' ? 8.5 : 10.0;
    f.rage = 100;
    f.invulnTimer = 0.55;
    f.squashX = 1.28;
    f.squashY = 1.28;
    if (f.def.id === 'sukuna') {
      f.skillCooldowns = [0, 0, 0];
    }
    const rageFlashColor =
      f.def.id === 'gojo'
        ? '#6366F1'
        : f.def.id === 'sukuna'
          ? '#DC2626'
          : f.def.id === 'megumi'
            ? '#38BDF8'
            : f.def.id === 'hakari'
              ? '#4ADE80'
              : '#F59E0B';
    this.playSfx('rage');
    this.triggerShake(11, 0.3);
    this.triggerFlash(rageFlashColor, f.def.id === 'gojo' ? 0.45 : 0.35);
    this.pool.spawnExplosion(f.x, f.y - 45, 95, rageFlashColor, this.settings.graphicsQuality);
    if (f.def.id === 'gojo') {
      f.gojoDomainUnlockAnnounced = false;
      const domainStunDur = Math.min(5.0, f.rageRemaining);
      this.pool.spawnFloatingText(f.x, f.y - 118, 'LÃNH ĐỊA: VÔ LƯỢNG KHÔNG XỨ (5s)!', '#C084FC', true, 1.32);
      for (const opp of this.getEnemies(f, true)) {
        if (opp.def.id !== 'steve') {
          opp.stunTimer = Math.max(opp.stunTimer, domainStunDur);
          opp.isBlocking = false;
          opp.activeHitbox.active = false;
          opp.milkCharge = 0;
          opp.attachedVineId = null;
        } else {
          this.pool.spawnFloatingText(opp.x, opp.y - 110, 'KHÁNG CHOÁNG!', '#22D3EE', false, 1.0);
        }
      }
      for (const m of this.minions) {
        if (this.isEnemyMinion(f, m) && m.hp > 0) {
          m.stunTimer = Math.max(m.stunTimer || 0, domainStunDur);
        }
      }
    } else if (f.def.id === 'sukuna') {
      this.pool.spawnFloatingText(f.x, f.y - 118, 'LÃNH ĐỊA: NGỤC MA PHỤ TRÙ TỬ!', '#F43F5E', true, 1.35);
    } else if (f.def.id === 'megumi') {
      this.pool.spawnFloatingText(f.x, f.y - 118, 'LÃNH ĐỊA: CHIMERA SHADOW GARDEN!', '#38BDF8', true, 1.32);
    } else if (f.def.id === 'hakari') {
      this.pool.spawnFloatingText(f.x, f.y - 118, 'IDLE DEATH GAMBLE!', '#86EFAC', true, 1.36);
    } else {
      this.pool.spawnFloatingText(f.x, f.y - 108, `NỘ: ${f.def.rageName}!`, '#FACC15', true, 1.3);
    }

    // Universal Rage heal: restores up to 40% of max HP on Rage activation.
    const healAmount = Math.round(f.maxHp * 0.4);
    const actualHeal = Math.max(0, Math.round(this.applyHeal(f, healAmount)));
    f.delayedHp = Math.max(f.delayedHp, f.hp);
    if (actualHeal > 0) {
      this.pool.spawnBurst(
        f.x,
        f.y - 45,
        14,
        '#34D399',
        60,
        190,
        3,
        6,
        0.48,
        this.settings.graphicsQuality,
        'circle',
        -40
      );
      this.pool.spawnFloatingText(f.x, f.y - 80, `+${actualHeal} HP (40% tối đa!)`, '#34D399', false, 1.15);
    }

    // Center-screen dramatic Rage Cut-In animation (pauses game simulation while running!)
    if (!this.isDemo || (this.isSkillPreview && this.previewMode === 'rage')) {
      this.rageCutin = {
        charId: f.def.id,
        charName: f.def.name,
        rageName: f.def.rageName,
        primaryColor: f.def.primaryColor,
        accentColor: f.def.accentColor,
        timer: 1.4,
        duration: 1.4,
      };
      this.emitHud();
    }
  }

  private spawnSlamShockwave(
    f: FighterEntity,
    baseDmg: number,
    castId: number,
    color: string
  ): void {
    const surfaceY = this.getSupportSurfaceY(f.x, f.y - 10);
    const waveDmg = Math.max(12, baseDmg * 0.72);
    this.playSfx('heavy');
    this.triggerShake(8, 0.2);
    this.pool.spawnBurst(f.x, surfaceY - 12, 12, color, 90, 260, 4, 8, 0.36, this.settings.graphicsQuality, 'ring', 0);
    this.pool.spawnFloatingText(f.x, surfaceY - 88, 'SÓNG XUNG KÍCH!', color, true, 1.08);
    for (const dir of [-1, 1] as const) {
      this.pool.spawnProjectile({
        id: this.nextUid(`shock_${dir > 0 ? 'r' : 'l'}`),
        ownerIndex: f.index,
        skillId: f.def.id === 'baoc' ? 'baoc_slam' : 'xi_crush',
        castId,
        element: 'physical',
        x: f.x + dir * 24,
        y: surfaceY - 14,
        vx: dir * 560,
        vy: 0,
        radius: 24,
        damage: waveDmg,
        knockbackX: dir * 280,
        knockbackY: -220,
        life: 0.85,
        maxLife: 0.85,
        color,
        kind: 'shockwave',
        gravity: 0,
        bounces: 0,
        piercing: true,
        angle: dir === 1 ? 0 : Math.PI,
      });
    }
  }

  private fireBoMilkBeam(f: FighterEntity): void {
    // Cooldown and lock ALL 3 skills for 5 seconds after firing Milk Beam
    const castId = ++this.skillCastSeq;
    f.boBeamLockTimer = 5.0;
    f.skillCooldowns[0] = Math.max(5.0, f.skillMaxCooldowns[0] * 1.4);
    f.skillCooldowns[1] = Math.max(5.0, f.skillMaxCooldowns[1]);
    f.skillCooldowns[2] = Math.max(5.0, f.skillMaxCooldowns[2]);
    f.skillsUsed += 1;
    f.actionLockTimer = 0.85;
    f.lastActionType = 'skill';
    f.vx = 0;
    f.canCancelToSkill = false;

    const thickness = f.isRageActive ? 68 : 42;
    f.activeBeam = {
      timer: 0.85,
      maxTimer: 0.85,
      dir: f.facing,
      length: 1450,
      thickness,
      damagePerSecond: f.isRageActive ? 320 : 250,
      tickAccum: 0.15,
      color: '#F8FAFC',
      skillId: 'bo_milk_beam',
      castId,
      startedAt: this.globalTime,
    };
    this.playSfx('explosion');
    this.triggerShake(13, 0.45);
    this.pool.spawnFloatingText(f.x, f.y - 110, 'BEAM SỮA! (KHÓA 3 CHIÊU 5s)', '#38BDF8', true, 1.25);
  }

  private executeSkill(f: FighterEntity, opp: FighterEntity, slot: 0 | 1 | 2, moveDir = 0): void {
    if (f.def.id === 'gojo' && f.isRageActive && f.rageRemaining > 5.0) {
      return;
    }
    if (f.def.id === 'bo_chien_binh' && f.boBeamLockTimer > 0) {
      return;
    }
    if (f.def.id === 'banana_guy') {
      if (f.greenBananaTimer > 0 && (slot === 0 || slot === 1)) return;
      if (f.isRageActive && f.bananaBunchActive && slot === 0) return;
      if (f.isRageActive && f.bananaBunchDepleted && slot === 1) return;
    }
    if (f.def.id === 'ryu') {
      const locks = getRyuSkillLocks(this.readRyuState(f));
      if (locks[slot]) return;
      if (f.ryuCombTimer > 0 || f.ryuNicePoseTimer > 0 || f.ryuUnsatisfiedTimer > 0 || f.ryuRageBeamTimer > 0) {
        return;
      }
    }
    if (f.def.id === 'hakari') {
      const hakariLocks = getHakariSkillLocks({ isRageActive: f.isRageActive, hp: f.hp, maxHp: f.maxHp });
      if (hakariLocks[slot]) return;
      if (f.hakariKickTimer > 0) return;
    }
    f.canCancelToSkill = false;
    f.activeHitbox.active = false;
    f.lastActionType = 'skill';

    // Mahoraga Copy Skill Handling (ONLY copies skills that have hit Mahoraga 5+ times, usable continuously all match!)
    if (f.def.id === 'mahoraga' && slot === 1) {
      if (!f.copiedSkill) {
        if (f.copyableSkills.length === 0) {
          f.skillCooldowns[1] = 0.6;
          f.actionLockTimer = 0.14;
          this.playSfx('block');
          this.pool.spawnFloatingText(f.x, f.y - 102, 'CẦN DÍNH CHIÊU ĐỦ 5 LẦN!', '#94A3B8', false, 1.0);
          return;
        }
        const pick = f.copyableSkills[f.skillsUsed % f.copyableSkills.length];
        f.copiedSkill = { sourceCharId: pick.sourceCharId, slot: pick.slot, name: pick.name };
        f.skillCooldowns[1] = 0.6;
        f.actionLockTimer = 0.22;
        f.skillsUsed += 1;
        this.playSfx('adapt');
        this.pool.spawnFloatingText(f.x, f.y - 102, `COPY: ${pick.name}!`, '#FBBF24', true, 1.15);
        return;
      } else {
        const stolenChar = getCharacterById(f.copiedSkill.sourceCharId);
        const stolenSlot = f.copiedSkill.slot;
        f.skillsUsed += 1;
        f.copyUsedThisRound = false;
        f.copyLockedThisRound = false;
        f.skillCooldowns[1] = f.skillMaxCooldowns[1];
        const tempMult = f.isRageActive ? 1.35 : 1.05;
        this.pool.spawnFloatingText(f.x, f.y - 102, `THI TRIỂN: ${f.copiedSkill.name}`, '#FDE047', false, 1.1);
        f.copiedSkill = null;
        this.dispatchCharacterSkill(f, opp, stolenChar.id, stolenSlot, tempMult, ++this.skillCastSeq);
        return;
      }
    }

    f.skillCooldowns[slot] = f.skillMaxCooldowns[slot];
    f.skillsUsed += 1;
    this.dispatchCharacterSkill(f, opp, f.def.id, slot, 1.0, ++this.skillCastSeq, moveDir);
  }

  private dispatchCharacterSkill(
    f: FighterEntity,
    opp: FighterEntity,
    charId: string,
    slot: 0 | 1 | 2,
    extraMult: number,
    castId: number,
    moveDir = 0
  ): void {
    const rage = f.isRageActive;
    const skill = getCharacterById(charId).skills[slot];
    const dmg = skill.damage * extraMult * (rage ? 1.25 : 1.0) * (f.baseDamage / 45);
    const inputFacing: 1 | -1 =
      moveDir !== 0 ? (moveDir > 0 ? 1 : -1) : Math.abs(f.vx) > 25 ? (f.vx >= 0 ? 1 : -1) : f.facing;
    const dirToOpp: 1 | -1 = opp.x >= f.x ? 1 : -1;
    const keepMoveFacing = charId === 'spiderman' && slot === 1 && !rage;
    f.facing = keepMoveFacing ? inputFacing : dirToOpp;

    // Play a unique synthesized sound signature for every single skill cast (and sync online).
    this.playSfx(`skill:${skill.id}:${skill.element}:${rage ? '1' : '0'}`);

    switch (charId) {
      // 1. DORAEMON
      case 'doraemon':
        if (slot === 0) {
          // Cánh Cửa Thần Kỳ
          f.actionLockTimer = 0.28;
          this.pool.spawnBurst(f.x, f.y - 45, 14, '#EC4899', 90, 260, 4, 8, 0.35, this.settings.graphicsQuality);
          f.x = Math.max(60, Math.min(this.map.worldWidth - 60, opp.x - opp.facing * 65));
          f.y = opp.y;
          f.facing = opp.x >= f.x ? 1 : -1;
          this.playSfx('teleport');
          f.activeHitbox = {
            active: true,
            offsetX: f.facing * 42,
            offsetY: -45,
            w: 78,
            h: 72,
            damage: dmg,
            knockbackX: f.facing * 240,
            knockbackY: -240,
            isLauncher: false,
            isHeavy: true,
            skillId: skill.id,
            element: 'chaos',
            hitDelivered: false,
            castId,
          };
          if (rage) {
            for (let i = -1; i <= 1; i++) {
              this.pool.spawnProjectile({
                id: `dora_p_${i}_${this.globalTime}`,
                ownerIndex: f.index,
                skillId: skill.id,
                castId,
                element: 'chaos',
                x: f.x + i * 70,
                y: f.y - 110,
                vx: f.facing * 520,
                vy: 140,
                radius: 14,
                damage: dmg * 0.45,
                knockbackX: f.facing * 180,
                knockbackY: -120,
                life: 1.2,
                maxLife: 1.2,
                color: '#EC4899',
                kind: 'dora_portal_blast',
                gravity: 0,
                bounces: 0,
                piercing: false,
                angle: 0,
              });
            }
          }
        } else if (slot === 1) {
          // Pháo Không Khí
          f.actionLockTimer = 0.25;
          this.playSfx('heavy');
          const count = rage ? 3 : 1;
          for (let i = 0; i < count; i++) {
            this.pool.spawnProjectile({
              id: `air_${i}_${this.globalTime}`,
              ownerIndex: f.index,
              skillId: skill.id,
              castId,
              element: 'physical',
              x: f.x + f.facing * 32,
              y: f.y - 46 + (i - (count - 1) / 2) * 26,
              vx: f.facing * 680,
              vy: 0,
              radius: rage ? 26 : 22,
              damage: rage ? dmg * 0.55 : dmg,
              knockbackX: f.facing * 520,
              knockbackY: -220,
              life: 1.3,
              maxLife: 1.3,
              color: '#38BDF8',
              kind: 'air_cannon',
              gravity: 0,
              bounces: 0,
              piercing: false,
              angle: 0,
            });
          }
        } else {
          // Áo Choàng A Lê Hấp
          f.actionLockTimer = 0.2;
          f.reflectTimer = rage ? 2.8 : 2.2;
          this.playSfx('block');
          this.pool.spawnFloatingText(f.x, f.y - 95, 'PHẢN ĐÒN!', '#EF4444', false, 1.05);
        }
        break;

      // 2. BẢO C
      case 'baoc':
        if (slot === 0) {
          // Lăn Lông Lốc
          f.rollingTimer = rage ? 0.9 : 0.72;
          f.actionLockTimer = f.rollingTimer;
          this.playSfx('dash');
          f.activeHitbox = {
            active: true,
            offsetX: 0,
            offsetY: -36,
            w: 72,
            h: 72,
            damage: dmg,
            knockbackX: f.facing * (rage ? 460 : 340),
            knockbackY: -260,
            isLauncher: false,
            isHeavy: true,
            skillId: skill.id,
            element: 'physical',
            hitDelivered: false,
            castId,
          };
        } else if (slot === 1) {
          // Lấy Thịt Đè Người (có thể phá platform; nếu trượt gây sóng xung kích!)
          f.actionLockTimer = 0.55;
          f.x = Math.max(70, Math.min(this.map.worldWidth - 70, opp.x));
          f.y = Math.max(120, opp.y - 160);
          f.vy = 920;
          f.baocSlamActive = true;
          f.baocSlamCastId = castId;
          f.baocSlamHitAny = false;
          this.playSfx('heavy');
          f.activeHitbox = {
            active: true,
            offsetX: 0,
            offsetY: -20,
            w: 135,
            h: 85,
            damage: dmg,
            knockbackX: f.facing * 220,
            knockbackY: -480,
            isLauncher: true,
            isHeavy: true,
            skillId: skill.id,
            element: 'physical',
            hitDelivered: false,
            stunDuration: rage ? 1.2 : 0.6,
            castId,
          };
        } else {
          // Tanker
          f.actionLockTimer = 0.2;
          f.tankerTimer = 4.0;
          if (rage) {
            const heal = Math.round(this.applyHeal(f, Math.ceil(f.maxHp * 0.1)));
            this.pool.spawnFloatingText(f.x, f.y - 90, `+${heal} HP`, '#34D399', false, 1.1);
          }
          this.playSfx('block');
          this.pool.spawnFloatingText(f.x, f.y - 108, 'GIÁP THÉP!', '#FACC15', false, 1.1);
        }
        break;

      // 3. NINJA
      case 'ninja':
        if (slot === 0) {
          // Shadow Dash
          f.actionLockTimer = 0.22;
          const startX = f.x;
          f.x = Math.max(60, Math.min(this.map.worldWidth - 60, f.x + f.facing * 310));
          f.invulnTimer = 0.25;
          this.playSfx('slash');
          this.pool.spawnSlashTrail((startX + f.x) * 0.5, f.y - 46, 0, 90, '#818CF8');
          for (const e of this.getEnemies(f, true)) {
            if (Math.abs(e.x - (startX + f.x) * 0.5) < 185 && Math.abs(e.y - f.y) < 100) {
              this.applyDamage(f, e, dmg, skill.id, 'shadow', f.facing * 240, -180, false, 0, true, false, castId);
            }
          }
          for (const m of this.minions) {
            if (this.isEnemyMinion(f, m) && Math.abs(m.x - (startX + f.x) * 0.5) < 185 && Math.abs(m.y - f.y) < 100) {
              this.applyDamageToMinion(f, m, dmg, 'shadow', f.facing * 240, -180, 0, false);
            }
          }
          if (rage) {
            this.zones.push({
              id: `ninja_bomb_${this.globalTime}`,
              ownerIndex: f.index,
              kind: 'delayed_bomb',
              x: (startX + f.x) * 0.5,
              y: f.y,
              radius: 95,
              life: 0.45,
              maxLife: 0.45,
              tickTimer: 0,
              damagePerTick: dmg * 0.65,
              color: '#A855F7',
              castId,
            });
          }
        } else if (slot === 1) {
          // Phantom Clones
          f.actionLockTimer = 0.22;
          this.playSfx('teleport');
          const count = rage ? 5 : 3;
          for (let i = 0; i < count; i++) {
            this.minions.push({
              id: this.nextUid(`clone_${i}`),
              ownerIndex: f.index,
              kind: 'shadow_clone',
              x: f.x + (i - (count - 1) / 2) * 42,
              y: f.y,
              vx: 0,
              vy: 0,
              hp: 70,
              maxHp: 70,
              damage: dmg * 0.65,
              life: 6.5,
              attackCooldown: 0.3 * i,
              facing: f.facing,
              grounded: f.grounded,
              color: '#818CF8',
              castId,
              weight: 0.85,
              stunTimer: 0,
              rootTimer: 0,
              slowTimer: 0,
              burnTimer: 0,
              burnDps: 0,
              freezeTimer: 0,
              timeStopTimer: 0,
              hitFlashTimer: 0,
              invulnTimer: 0,
              squashX: 1,
              squashY: 1,
            });
          }
        } else {
          // Shadow Execution
          f.actionLockTimer = 0.18;
          f.invisTimer = 1.5;
          f.shadowExecTimer = 1.45;
          f.shadowExecCastId = castId;
          this.playSfx('teleport');
          this.pool.spawnBurst(f.x, f.y - 45, 12, '#A855F7', 60, 180, 4, 8, 0.35, this.settings.graphicsQuality, 'smoke');
        }
        break;

      // 4. BÒ CHIẾN BINH
      case 'bo_chien_binh':
        if (slot === 0) {
          f.actionLockTimer = 0.2;
          this.playSfx('punch');
          const shots = rage ? 3 : 1;
          for (let i = 0; i < shots; i++) {
            this.pool.spawnProjectile({
              id: `milk_${i}_${this.globalTime}`,
              ownerIndex: f.index,
              skillId: skill.id,
              castId,
              element: 'chaos',
              x: f.x + f.facing * 30,
              y: f.y - 48,
              vx: f.facing * 720,
              vy: (i - (shots - 1) / 2) * 110,
              radius: 13,
              damage: rage ? dmg * 0.55 : dmg,
              knockbackX: f.facing * 200,
              knockbackY: -90,
              life: 1.2,
              maxLife: 1.2,
              color: '#FFFFFF',
              kind: 'milk_shot',
              gravity: 0,
              bounces: 0,
              piercing: false,
              angle: 0,
            });
          }
        } else if (slot === 1) {
          // Bãi Cỏ Trói Chân
          f.actionLockTimer = 0.24;
          this.playSfx('heal');
          this.zones.push({
            id: `grass_${this.globalTime}`,
            ownerIndex: f.index,
            kind: 'grass_trap',
            x: opp.x,
            y: this.getSupportSurfaceY(opp.x, opp.y),
            radius: rage ? 125 : 95,
            life: 4.0,
            maxLife: 4.0,
            tickTimer: 0.4,
            damagePerTick: rage ? 22 : 12,
            color: '#22C55E',
            castId,
          });
        } else {
          // Bò Rống (Stun 2s)
          f.actionLockTimer = 0.32;
          this.playSfx('heavy');
          this.pool.spawnExplosion(f.x, f.y - 45, rage ? 280 : 220, '#F59E0B', this.settings.graphicsQuality);
          const roarRad = rage ? 285 : 225;
          for (const e of this.getEnemies(f, true)) {
            if (Math.hypot(e.x - f.x, e.y - f.y) < roarRad) {
              this.applyDamage(
                f,
                e,
                dmg,
                skill.id,
                'physical',
                rage ? f.facing * 320 : f.facing * 120,
                -160,
                false,
                rage ? 2.5 : 2.0,
                true,
                false,
                castId
              );
            }
          }
          for (const m of this.minions) {
            if (this.isEnemyMinion(f, m) && Math.hypot(m.x - f.x, m.y - f.y) < roarRad) {
              const dir = m.x >= f.x ? 1 : -1;
              this.applyDamageToMinion(f, m, dmg, 'physical', dir * (rage ? 320 : 140), -180, rage ? 2.5 : 2.0, false);
            }
          }
        }
        break;

      // 6. MAHORAGA
      case 'mahoraga':
        if (slot === 0) {
          // Liên Hoàn Chém
          f.actionLockTimer = rage ? 0.45 : 0.34;
          f.vx = f.facing * 420;
          this.playSfx('slash');
          this.pool.spawnSlashTrail(f.x + f.facing * 50, f.y - 48, 0, 72, '#F59E0B');
          if (rage) {
            this.pool.spawnSlashTrail(f.x + f.facing * 68, f.y - 54, 0.5, 86, '#FDE047');
          }
          f.activeHitbox = {
            active: true,
            offsetX: f.facing * 58,
            offsetY: -46,
            w: rage ? 125 : 98,
            h: 82,
            damage: dmg,
            knockbackX: f.facing * 320,
            knockbackY: -260,
            isLauncher: false,
            isHeavy: true,
            skillId: skill.id,
            element: 'physical',
            hitDelivered: false,
            castId,
          };
        } else if (slot === 2) {
          // Last Man Standing
          f.actionLockTimer = 0.22;
          f.lmsTimer = 6.0;
          this.playSfx('rage');
          this.pool.spawnFloatingText(f.x, f.y - 106, 'LAST MAN STANDING!', '#FDE047', true, 1.15);
        }
        break;

      // 7. ACE (Hỏa Quyền — ID kept as 'pyra' for save/unlock compatibility)
      case 'pyra':
        if (slot === 0) {
          if (rage) {
            // Rage C1: Fly into sky, summon giant Entei fireball, throw down (guard break + stun)
            f.actionLockTimer = 0.32;
            f.vy = -660;
            f.vx = 0;
            f.aceEnteiTimer = 1.15;
            f.aceEnteiStep = 0;
            f.aceEnteiTargetX = opp.x;
            f.aceEnteiTargetY = opp.y - 36;
            f.aceEnteiCastId = castId;
            f.invulnTimer = Math.max(f.invulnTimer, 0.45);
            this.playSfx('fire');
            this.pool.spawnBurst(f.x, f.y - 20, 14, '#F97316', 60, 210, 4, 8, 0.32, this.settings.graphicsQuality, 'circle', 0);
            this.pool.spawnFloatingText(f.x, f.y - 116, 'TỤ LỰC VIÊM ĐẾ!', '#FB923C', true, 1.2);
          } else {
            // Normal C1: Erupt a fire pillar from beneath the enemy's feet (guard break, stun, burn)
            f.actionLockTimer = 0.28;
            this.playSfx('explosion');
            const px = opp.x;
            const py = opp.y;
            const groundY = this.getSupportSurfaceY(px, py - 10);
            this.pool.spawnExplosion(px, groundY - 45, 96, '#F97316', this.settings.graphicsQuality);
            for (let k = 0; k < 14; k++) {
              this.pool.spawnParticle(
                px + (Math.random() - 0.5) * 62,
                groundY - Math.random() * 140,
                (Math.random() - 0.5) * 80,
                -240 - Math.random() * 200,
                6 + Math.random() * 5,
                k % 2 === 0 ? '#EF4444' : '#FDE047',
                0.38,
                'circle',
                0
              );
            }
            for (const e of this.getEnemies(f, true)) {
              if (Math.abs(e.x - px) < 82 && e.y > groundY - 210) {
                this.applyDamage(f, e, dmg, skill.id, 'fire', f.facing * 150, -470, true, 0.78, true, false, castId);
                e.burnTimer = Math.max(e.burnTimer, 3.5);
                e.burnDps = 20;
              }
            }
            for (const m of this.minions) {
              if (this.isEnemyMinion(f, m) && Math.abs(m.x - px) < 82 && m.y > groundY - 210) {
                this.applyDamageToMinion(f, m, dmg, 'fire', f.facing * 140, -450, 0.75, true);
                m.burnTimer = Math.max(m.burnTimer || 0, 3.5);
                m.burnDps = 20;
              }
            }
            this.pool.spawnFloatingText(px, groundY - 135, 'HỎA TRỤ!', '#FB923C', true, 1.15);
          }
        } else if (slot === 1) {
          if (rage) {
            // Rage C2: Blink in front of enemy -> rapid punches -> uppercut launch -> fireball (guard break + stun)
            const sideDir = f.x <= opp.x ? -1 : 1;
            const destX = Math.max(52, Math.min(this.map.worldWidth - 52, opp.x + sideDir * 44));
            this.pool.spawnBurst(f.x, f.y - 44, 12, '#F97316', 50, 190, 3, 7, 0.24, this.settings.graphicsQuality, 'circle', 0);
            f.x = destX;
            f.y = opp.y;
            f.vx = 0;
            f.facing = opp.x >= f.x ? 1 : -1;
            f.aceComboTimer = 0.92;
            f.aceComboTicks = 0;
            f.aceComboTargetIdx = opp.index;
            f.aceComboCastId = castId;
            f.actionLockTimer = 0.85;
            this.playSfx('dash');
            this.pool.spawnFloatingText(f.x, f.y - 116, 'LIÊN HOÀN HỎA QUYỀN!', '#FDE047', true, 1.2);
          } else {
            // Normal C2: Flame breath (Thổi Lửa — stun, blockable, burn)
            f.facing = opp.x >= f.x ? 1 : -1;
            f.aceBreathTimer = 0.65;
            f.aceBreathTicks = 0;
            f.aceBreathCastId = castId;
            f.actionLockTimer = 0.52;
            f.vx = 0;
            this.playSfx('fire');
            this.pool.spawnFloatingText(f.x, f.y - 112, 'THỔI LỬA!', '#FB923C', true, 1.12);
          }
        } else {
          // C3: Shoot 3 fireballs straight toward opponent's position at cast time (NOT continuous homing!)
          f.actionLockTimer = 0.24;
          this.playSfx('fire');
          const sx = f.x + f.facing * 28;
          const sy = f.y - 50;
          const tx = opp.x;
          const ty = opp.y - 44;
          f.facing = tx >= f.x ? 1 : -1;
          const baseAng = Math.atan2(ty - sy, tx - sx);
          const spd = rage ? 860 : 740;
          const spreadOffsets = [-0.09, 0, 0.09];
          for (let i = 0; i < 3; i++) {
            const ang = baseAng + spreadOffsets[i];
            this.pool.spawnProjectile({
              id: this.nextUid(`ace_fb_${i}`),
              ownerIndex: f.index,
              skillId: skill.id,
              castId,
              element: 'fire',
              x: sx,
              y: sy,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd,
              radius: rage ? 26 : 18,
              damage: dmg * (rage ? 0.56 : 0.42),
              knockbackX: Math.cos(ang) * (rage ? 320 : 210),
              knockbackY: Math.min(-120, Math.sin(ang) * 200),
              life: 1.45,
              maxLife: 1.45,
              color: rage ? '#FDE047' : '#F97316',
              kind: 'fireball',
              gravity: 0,
              bounces: 0,
              piercing: false,
              homing: false,
              angle: ang,
              stunDuration: rage ? 0.5 : 0.3,
              burnDuration: rage ? 3.5 : 2.5,
              explodeRadius: rage ? 105 : 75,
              breaksPlatforms: true,
            });
          }
          this.pool.spawnFloatingText(f.x, f.y - 110, rage ? 'TAM HỎA CẦU CỰC ĐẠI!' : 'HỎA CẦU TAM LIÊN!', '#FB923C', true, 1.12);
        }
        break;

      // 8. GLACIUS / URAUME (Băng Sương)
      case 'glacius':
        if (slot === 0) {
          // C1: Sương Tịnh (+ Lượng Xuất Cực Đại trong Rage)
          f.actionLockTimer = 0.24;
          this.playSfx('ice');
          const mistRad = rage ? 148 : 84;
          const mistFreeze = rage ? 2.2 : 1.4;
          const mistSlow = rage ? 4.0 : 3.0;
          this.zones.push({
            id: this.nextUid('uramist'),
            ownerIndex: f.index,
            kind: 'uraume_frost_mist',
            x: f.x + f.facing * 42,
            y: f.y - 44,
            vx: f.facing * (rage ? 490 : 420),
            radius: mistRad,
            life: rage ? 1.15 : 0.88,
            maxLife: rage ? 1.15 : 0.88,
            tickTimer: 0,
            damagePerTick: dmg * (rage ? 0.68 : 0.92),
            color: rage ? '#38BDF8' : '#BAE6FD',
            castId,
            freezeDuration: mistFreeze,
            postFreezeSlowDuration: mistSlow,
            guardBreak: rage,
            isUltimate: rage,
          });
          this.pool.spawnBurst(f.x + f.facing * 35, f.y - 44, rage ? 18 : 10, '#BAE6FD', 80, 260, 4, 9, 0.4, this.settings.graphicsQuality, 'smoke', 0);
          this.pool.spawnFloatingText(
            f.x,
            f.y - 102,
            rage ? 'SƯƠNG TỊNH: CỰC ĐẠI!' : 'SƯƠNG TỊNH!',
            '#7DD3FC',
            rage,
            rage ? 1.18 : 1.02
          );
        } else if (slot === 1) {
          // C2: Băng Gai (nhiều gai băng bay tới; Lượng Xuất Cực Đại trong Rage)
          f.actionLockTimer = 0.24;
          this.playSfx('ice');
          const count = rage ? 11 : 5;
          const perSpikeDmg = rage ? dmg * 0.34 : dmg * 0.36;
          for (let i = 0; i < count; i++) {
            const spread = i - (count - 1) / 2;
            const ang = spread * (rage ? 0.08 : 0.09);
            const spd = (rage ? 880 : 760) + (i % 2) * 55;
            this.pool.spawnProjectile({
              id: this.nextUid(`icespike_${i}`),
              ownerIndex: f.index,
              skillId: skill.id,
              castId,
              element: 'ice',
              x: f.x + f.facing * (30 + (i % 3) * 14),
              y: f.y - 48 + spread * (rage ? 7 : 10),
              vx: Math.cos(ang) * f.facing * spd,
              vy: Math.sin(ang) * spd,
              radius: rage ? 16 : 13,
              damage: perSpikeDmg,
              knockbackX: f.facing * (rage ? 200 : 150),
              knockbackY: -100,
              life: 1.25,
              maxLife: 1.25,
              color: '#38BDF8',
              kind: 'ice_spike',
              gravity: 0,
              bounces: 0,
              piercing: rage,
              angle: f.facing === 1 ? ang : Math.PI - ang,
              slowDuration: rage ? 2.6 : 2.0,
              freezeDuration: rage ? 0.85 : 0,
              postFreezeSlowDuration: rage ? 2.4 : 0,
            });
          }
          this.pool.spawnFloatingText(
            f.x,
            f.y - 102,
            rage ? 'BĂNG GAI: CỰC ĐẠI!' : 'BĂNG GAI!',
            '#38BDF8',
            rage,
            rage ? 1.15 : 1.0
          );
        } else {
          if (!rage) {
            // C3 Thường: Phản Chuyển Thuật Thức (hồi 20% máu tối đa)
            f.actionLockTimer = 0.24;
            this.playSfx('heal');
            const healAmt = Math.ceil(f.maxHp * 0.2);
            const actual = Math.round(this.applyHeal(f, healAmt));
            f.delayedHp = Math.max(f.delayedHp, f.hp);
            this.pool.spawnBurst(f.x, f.y - 46, 16, '#34D399', 60, 210, 3, 7, 0.45, this.settings.graphicsQuality, 'ring', -40);
            this.pool.spawnFloatingText(f.x, f.y - 102, `PHẢN CHUYỂN +${actual} HP!`, '#34D399', true, 1.12);
          } else {
            // C3 Nộ: Thiên Thạch Băng (rơi ngẫu nhiên trên map, càng xa tâm càng giảm sát thương)
            f.actionLockTimer = 0.34;
            this.playSfx('ice');
            this.triggerShake(8, 0.24);
            const spawnX = 110 + Math.random() * Math.max(100, this.map.worldWidth - 220);
            this.pool.spawnProjectile({
              id: this.nextUid('icemeteor'),
              ownerIndex: f.index,
              skillId: skill.id,
              castId,
              element: 'ice',
              x: spawnX,
              y: -110,
              vx: 0,
              vy: 780,
              radius: 58,
              damage: dmg * 0.85,
              knockbackX: f.facing * 320,
              knockbackY: -340,
              life: 1.8,
              maxLife: 1.8,
              color: '#38BDF8',
              kind: 'ice_meteor',
              gravity: 620,
              bounces: 0,
              piercing: false,
              angle: 0,
              explodeRadius: 9999,
              guardBreak: true,
              breaksPlatforms: true,
              freezeDuration: 2.5,
              postFreezeSlowDuration: 3.2,
            });
            this.pool.spawnFloatingText(spawnX, this.map.groundY - 140, 'THIÊN THẠCH BĂNG (NGẪU NHIÊN)!', '#7DD3FC', true, 1.22);
          }
        }
        break;

      // 9. VOLT / KASHIMO (Sấm Sét — x1.25 ALL skill damage)
      case 'volt': {
        const voltDmg = dmg * 1.25;
        if (slot === 0) {
          if (rage) {
            // Nộ C1: 3 quả cầu điện xung quanh tự bắn beam điện auto-aim
            f.actionLockTimer = 0.24;
            f.kashimoOrbTimer = 1.65;
            f.kashimoOrbTick = 0.04;
            f.kashimoOrbCastId = castId;
            f.kashimoOrbTargetX = opp.x;
            f.kashimoOrbTargetY = opp.y - 44;
            this.playSfx('electric');
            this.pool.spawnBurst(f.x, f.y - 54, 14, '#38BDF8', 60, 210, 3, 7, 0.35, this.settings.graphicsQuality, 'spark', 0);
            this.pool.spawnFloatingText(f.x, f.y - 104, 'TAM CẦU ĐIỆN BEAM!', '#38BDF8', true, 1.15);
          } else {
            f.actionLockTimer = 0.18;
            this.playSfx('electric');
            const sx = f.x + f.facing * 28;
            const sy = f.y - 48;
            const dx = opp.x - sx;
            const dy = opp.y - 46 - sy;
            const baseAngle = Math.atan2(dy, dx);
            const boltSpeed = 980;
            this.pool.spawnProjectile({
              id: this.nextUid('bolt'),
              ownerIndex: f.index,
              skillId: skill.id,
              castId,
              element: 'electric',
              x: sx,
              y: sy,
              vx: Math.cos(baseAngle) * boltSpeed,
              vy: Math.sin(baseAngle) * boltSpeed,
              radius: 16,
              damage: voltDmg,
              knockbackX: f.facing * 200,
              knockbackY: -120,
              life: 1.45,
              maxLife: 1.45,
              color: '#FDE047',
              kind: 'lightning_bolt',
              gravity: 0,
              bounces: 0,
              piercing: false,
              homing: true,
              angle: baseAngle,
              stunDuration: 0.38,
            });
            this.pool.spawnFloatingText(f.x, f.y - 98, 'TIA ĐIỆN BÁCH PHÁT!', '#FDE047', false, 1.0);
          }
        } else if (slot === 1) {
          if (rage) {
            // Nộ C2: Triệu hồi Lôi Hổ khạc lửa điện!
            f.actionLockTimer = 0.26;
            this.playSfx('thunder');
            this.pool.spawnProjectile({
              id: this.nextUid('etiger'),
              ownerIndex: f.index,
              skillId: skill.id,
              castId,
              element: 'electric',
              x: f.x + f.facing * 42,
              y: this.getSupportSurfaceY(f.x + f.facing * 42, f.y - 10) - 24,
              vx: f.facing * 310,
              vy: 0,
              radius: 34,
              damage: voltDmg * 0.50,
              knockbackX: f.facing * 280,
              knockbackY: -220,
              life: 1.85,
              maxLife: 1.85,
              color: '#FDE047',
              kind: 'electric_tiger',
              gravity: 0,
              bounces: 0,
              piercing: true,
              angle: 0,
              stunDuration: 0.45,
              tigerFireTick: 0.12,
            });
            this.pool.spawnFloatingText(f.x, f.y - 104, 'LÔI HỔ KHẠC LỬA ĐIỆN!', '#FDE047', true, 1.18);
          } else {
            f.actionLockTimer = 0.22;
            this.playSfx('electric');
            f.x = Math.max(60, Math.min(this.map.worldWidth - 60, opp.x - f.facing * 45));
            f.y = opp.y;
            this.pool.spawnExplosion(opp.x, opp.y - 40, 120, '#FDE047', this.settings.graphicsQuality);
            for (const e of this.getEnemies(f, true)) {
              if (Math.hypot(e.x - opp.x, e.y - opp.y) < 135) {
                this.applyDamage(f, e, voltDmg, skill.id, 'electric', f.facing * 240, -240, false, 0.35, true, false, castId);
              }
            }
            for (const m of this.minions) {
              if (this.isEnemyMinion(f, m) && Math.hypot(m.x - opp.x, m.y - opp.y) < 135) {
                this.applyDamageToMinion(f, m, voltDmg, 'electric', f.facing * 240, -240, 0.35, false);
              }
            }
          }
        } else {
          if (rage) {
            // Nộ C3: Triệu hồi sét ngẫu nhiên liên tục trong 4 giây!
            f.actionLockTimer = 0.26;
            f.kashimoStormTimer = 4.0;
            f.kashimoStormTick = 0.04;
            f.kashimoStormCastId = castId;
            this.playSfx('thunder');
            this.pool.spawnFloatingText(f.x, f.y - 106, 'TRIỆU HỒI BÃO SÉT (4s)!', '#FACC15', true, 1.2);
          } else {
            // C3 Thường: Sét đánh xuống ngay lập tức!
            f.actionLockTimer = 0.22;
            this.triggerLightningStrike(f, opp.x, this.map.groundY, 80, voltDmg, castId, 0.75);
            this.pool.spawnFloatingText(opp.x, this.map.groundY - 120, 'THIÊN LÔI TỨC THÌ!', '#FDE047', true, 1.1);
          }
        }
        break;
      }

      // 11. HANA (Thiên Thần · Nấc Thang Jacob)
      case 'seraphina':
        if (slot === 0) {
          if (!rage) {
            // C1 Thường: Nấc Thang Jacob (Auto-aim beam vàng dọc + thiên thần nhỏ bay quanh)
            f.actionLockTimer = 0.24;
            this.playSfx('heal');
            this.zones.push({
              id: this.nextUid('jacob'),
              ownerIndex: f.index,
              kind: 'jacob_ladder',
              x: opp.x,
              y: this.map.groundY,
              radius: 56,
              life: 1.55,
              maxLife: 1.55,
              tickTimer: 0.04,
              damagePerTick: dmg * 0.20,
              color: '#FDE047',
              castId,
              isUltimate: false,
            });
            this.pool.spawnFloatingText(opp.x, this.map.groundY - 140, 'NẤC THANG JACOB!', '#FEF08A', true, 1.12);
          } else {
            // Nộ C1: Bay tự do 10 giây (bị khóa nếu đang dính cấm bay 6s)
            if (f.hanaFlyBanTimer > 0) {
              f.skillCooldowns[0] = 0.35;
              this.playSfx('block');
              this.pool.spawnFloatingText(f.x, f.y - 102, `CẤM BAY (${f.hanaFlyBanTimer.toFixed(1)}s)!`, '#F43F5E', true, 1.08);
              break;
            }
            f.actionLockTimer = 0.16;
            f.flyTimer = 10.0;
            if (f.grounded) {
              f.vy = -340;
              f.grounded = false;
            }
            this.playSfx('heal');
            this.pool.spawnBurst(f.x, f.y - 45, 16, '#FEF08A', 70, 220, 3, 7, 0.4, this.settings.graphicsQuality, 'spark', -40);
            this.pool.spawnFloatingText(f.x, f.y - 106, 'BAY TỰ DO (10s)!', '#FEF08A', true, 1.18);
          }
        } else if (slot === 1) {
          if (rage) {
            // Nộ C2: Vòng hồi máu bao quanh Hana (20 HP/s)
            f.actionLockTimer = 0.2;
            f.hanaHealAuraTimer = 5.0;
            this.playSfx('heal');
            this.zones.push({
              id: this.nextUid('hanaring'),
              ownerIndex: f.index,
              kind: 'hana_heal_aura',
              x: f.x,
              y: f.y - 44,
              radius: 105,
              life: 5.0,
              maxLife: 5.0,
              tickTimer: 0.25,
              damagePerTick: 0,
              healPerSec: 20,
              followOwner: true,
              color: '#34D399',
              castId,
            });
            this.pool.spawnFloatingText(f.x, f.y - 106, 'VÒNG HỒI MÁU (20 HP/s)!', '#34D399', true, 1.15);
          } else {
            f.actionLockTimer = 0.24;
            this.playSfx('heal');
            this.zones.push({
              id: `healzone_${this.globalTime}`,
              ownerIndex: f.index,
              kind: 'heal_zone',
              x: f.x,
              y: this.getSupportSurfaceY(f.x, f.y),
              radius: 130,
              life: 4.0,
              maxLife: 4.0,
              tickTimer: 0.5,
              damagePerTick: 15,
              color: '#34D399',
              castId,
            });
          }
        } else {
          if (rage) {
            // Nộ C3: Nấc Thang Jacob Ultimate!
            f.actionLockTimer = 0.32;
            this.playSfx('heal');
            this.triggerShake(9, 0.26);
            this.triggerFlash('#FEF08A', 0.22);
            this.zones.push({
              id: this.nextUid('jacob_ult'),
              ownerIndex: f.index,
              kind: 'jacob_ladder',
              x: opp.x,
              y: this.map.groundY,
              radius: 108,
              life: 2.35,
              maxLife: 2.35,
              tickTimer: 0.04,
              damagePerTick: dmg * 0.17,
              color: '#FACC15',
              castId,
              guardBreak: true,
              isUltimate: true,
            });
            this.pool.spawnFloatingText(opp.x, this.map.groundY - 170, 'NẤC THANG JACOB ULTIMATE!', '#FACC15', true, 1.3);
          } else {
            f.actionLockTimer = 0.3;
            this.playSfx('heal');
            this.pool.spawnExplosion(opp.x, opp.y - 45, 115, '#FBBF24', this.settings.graphicsQuality);
            for (const e of this.getEnemies(f, true)) {
              if (Math.hypot(e.x - opp.x, e.y - opp.y) < 125) {
                this.applyDamage(f, e, dmg, skill.id, 'holy', f.facing * 200, -340, true, 0, true, false, castId);
              }
            }
            for (const m of this.minions) {
              if (this.isEnemyMinion(f, m) && Math.hypot(m.x - opp.x, m.y - opp.y) < 125) {
                this.applyDamageToMinion(f, m, dmg, 'holy', f.facing * 200, -320, 0, true);
              }
            }
          }
        }
        break;

      // 12. GRAVITON (Trọng Lực)
      case 'graviton':
        if (slot === 0) {
          f.actionLockTimer = 0.26;
          this.playSfx('teleport');
          this.zones.push({
            id: `bhole_${this.globalTime}`,
            ownerIndex: f.index,
            kind: 'black_hole',
            x: (f.x + opp.x) * 0.5,
            y: this.map.groundY - 55,
            radius: rage ? 210 : 165,
            life: rage ? 2.0 : 1.3,
            maxLife: rage ? 2.0 : 1.3,
            tickTimer: 0.3,
            damagePerTick: dmg * 0.25,
            color: '#8B5CF6',
            castId,
          });
        } else if (slot === 1) {
          f.actionLockTimer = 0.3;
          this.playSfx('heavy');
          for (const e of this.getEnemies(f, true)) {
            if (Math.hypot(e.x - f.x, e.y - f.y) < 340) {
              this.applyDamage(f, e, dmg, skill.id, 'gravity', 0, -680, true, 0.5, true, false, castId);
            }
          }
          for (const m of this.minions) {
            if (this.isEnemyMinion(f, m) && Math.hypot(m.x - f.x, m.y - f.y) < 340) {
              this.applyDamageToMinion(f, m, dmg, 'gravity', 0, -650, 0.5, true);
            }
          }
        } else {
          f.actionLockTimer = 0.24;
          this.playSfx('teleport');
          this.zones.push({
            id: `gfield_${this.globalTime}`,
            ownerIndex: f.index,
            kind: 'gravity_field',
            x: opp.x,
            y: this.map.groundY,
            radius: 165,
            life: 4.5,
            maxLife: 4.5,
            tickTimer: 0.5,
            damagePerTick: rage ? 22 : 10,
            color: '#6366F1',
            castId,
          });
        }
        break;

      // 13. BOOMER (Chuyên Gia Bom)
      case 'boomer':
        if (slot === 0) {
          f.actionLockTimer = 0.22;
          this.playSfx('fire');
          const bombs = rage ? 3 : 1;
          for (let i = 0; i < bombs; i++) {
            this.pool.spawnProjectile({
              id: `bomb_${i}_${this.globalTime}`,
              ownerIndex: f.index,
              skillId: skill.id,
              castId,
              element: 'explosive',
              x: f.x + f.facing * 26,
              y: f.y - 54,
              vx: f.facing * (340 + i * 110),
              vy: -360 - i * 40,
              radius: 16,
              damage: rage ? dmg * 0.58 : dmg,
              knockbackX: f.facing * 360,
              knockbackY: -320,
              life: 1.8,
              maxLife: 1.8,
              color: '#F97316',
              kind: 'bomb',
              gravity: 980,
              bounces: 2,
              piercing: false,
              angle: 0,
              explodeRadius: 110,
            });
          }
        } else if (slot === 1) {
          f.actionLockTimer = 0.2;
          this.playSfx('click');
          const mines = rage ? 3 : 1;
          for (let i = 0; i < mines; i++) {
            const mx = Math.max(48, Math.min(this.map.worldWidth - 48, f.x + f.facing * (60 + i * 75)));
            const my = this.getSupportSurfaceY(mx, f.y - 12);
            this.zones.push({
              id: `mine_${i}_${this.globalTime}`,
              ownerIndex: f.index,
              kind: 'mine',
              x: mx,
              y: my,
              radius: 52,
              life: 15,
              maxLife: 15,
              tickTimer: 0,
              damagePerTick: dmg,
              color: '#EF4444',
              castId,
            });
          }
        } else {
          f.actionLockTimer = 0.3;
          this.playSfx('explosion');
          const count = rage ? 8 : 5;
          for (let i = 0; i < count; i++) {
            this.pool.spawnProjectile({
              id: `missile_${i}_${this.globalTime}`,
              ownerIndex: f.index,
              skillId: skill.id,
              castId,
              element: 'explosive',
              x: f.x + f.facing * 30 + (i - 2) * 35,
              y: f.y - 260 - i * 40,
              vx: f.facing * 260 + (opp.x - f.x) * 0.5,
              vy: 480,
              radius: 13,
              damage: dmg * 0.28,
              knockbackX: f.facing * 210,
              knockbackY: -200,
              life: 1.5,
              maxLife: 1.5,
              color: '#FACC15',
              kind: 'missile',
              gravity: 220,
              bounces: 0,
              piercing: false,
              angle: 0,
              explodeRadius: 85,
              breaksPlatforms: true,
            });
          }
        }
        break;

      // 14. CHRONOS (Thời Gian)
      case 'chronos':
        if (slot === 0) {
          // Time Rewind!
          f.actionLockTimer = 0.22;
          this.playSfx('teleport');
          const snap = f.history[0];
          if (snap) {
            const recovered = Math.max(0, Math.ceil((snap.hp - f.hp) * (rage ? 1.0 : 0.75)));
            const actualRewindHeal = Math.max(45, recovered);
            f.x = snap.x;
            f.y = snap.y;
            const gained = Math.round(this.applyHeal(f, actualRewindHeal));
            this.pool.spawnExplosion(f.x, f.y - 45, 110, '#2DD4BF', this.settings.graphicsQuality);
            this.pool.spawnFloatingText(f.x, f.y - 102, `TUA NGƯỢC +${gained} HP`, '#2DD4BF', true, 1.1);
            for (const e of this.getEnemies(f, true)) {
              if (Math.hypot(e.x - f.x, e.y - f.y) < 120) {
                this.applyDamage(f, e, dmg, skill.id, 'time', f.facing * 240, -200, false, 0, true, false, castId);
              }
            }
            for (const m of this.minions) {
              if (this.isEnemyMinion(f, m) && Math.hypot(m.x - f.x, m.y - f.y) < 120) {
                this.applyDamageToMinion(f, m, dmg, 'time', f.facing * 240, -200, 0, false);
              }
            }
          }
        } else if (slot === 1) {
          // Time Stop Bubble!
          f.actionLockTimer = 0.24;
          this.playSfx('adapt');
          const stopDur = rage ? 2.6 : 2.0;
          this.pool.spawnExplosion(opp.x, opp.y - 45, 95, '#FDE047', this.settings.graphicsQuality);
          for (const e of this.getEnemies(f, true)) {
            if (e === opp || Math.hypot(e.x - opp.x, e.y - opp.y) < 140) {
              e.timeStopTimer = stopDur;
              this.applyDamage(f, e, dmg, skill.id, 'time', 0, 0, false, 0, true, false, castId);
            }
          }
          for (const m of this.minions) {
            if (this.isEnemyMinion(f, m) && Math.hypot(m.x - opp.x, m.y - opp.y) < 140) {
              m.timeStopTimer = Math.max(m.timeStopTimer || 0, stopDur);
              this.applyDamageToMinion(f, m, dmg, 'time', 0, 0, 0, false);
            }
          }
          this.pool.spawnFloatingText(opp.x, opp.y - 105, 'NGƯNG ĐỌNG!', '#FDE047', true, 1.2);
        } else {
          // Ảo Ảnh Đa Vũ Trụ (4-second 9-illusion orbit -> aerial lift -> 4x back-and-forth teleport beatdown)
          const centerX = Math.max(120, Math.min(this.map.worldWidth - 120, opp.x));
          const skyY = Math.max(125, this.map.groundY - 225);
          const sideSign = centerX >= f.x ? 1 : -1;
          f.x = Math.max(60, Math.min(this.map.worldWidth - 60, centerX - sideSign * 165));
          f.facing = centerX >= f.x ? 1 : -1;
          f.vx = 0;
          f.vy = 0;
          f.actionLockTimer = 4.0;
          f.strangeIllusionTimer = 4.0;
          f.strangeIllusionCenterX = centerX;
          f.strangeIllusionCenterY = skyY;
          f.strangeIllusionStartY = opp.y;
          f.strangeIllusionTargetIdx = opp.index;
          f.strangeIllusionTeleportStep = -1;
          f.strangeIllusionTick = 0.05;
          f.strangeIllusionCastId = castId;
          if (opp.hp > 0 && opp.megumiShadowTimer <= 0 && opp.infinityTimer <= 0) {
            opp.strangeSuspendedTimer = 0.25;
            opp.isBlocking = false;
            opp.activeHitbox.active = false;
            opp.milkCharge = 0;
            if (opp.def.id !== 'steve') {
              opp.stunTimer = Math.max(opp.stunTimer, 4.1);
            }
          }
          this.playSfx('teleport');
          this.pool.spawnBurst(centerX, opp.y - 44, 16, '#2DD4BF', 80, 260, 4, 8, 0.4, this.settings.graphicsQuality, 'ring', 0);
          this.pool.spawnFloatingText(centerX, opp.y - 108, 'ẢO ẢNH ĐA VŨ TRỤ!', '#5EEAD4', true, 1.22);
        }
        break;

      // 15. TANJIRO KAMADO (Hơi Thở Của Nước & Hơi Thở Mặt Trời)
      case 'kensei':
        if (rage) {
          if (slot === 0) {
            // Nộ C1: Huyễn Nhật Hồng (bật thế né phản: nếu trúng ST tốc biến ra sau chém bùng nổ)
            f.actionLockTimer = 0.18;
            f.tanjiroCounterTimer = 1.6;
            this.playSfx('fire');
            this.pool.spawnBurst(f.x, f.y - 46, 14, '#FB923C', 60, 200, 3, 7, 0.35, this.settings.graphicsQuality, 'ring', 0);
            this.pool.spawnFloatingText(f.x, f.y - 104, 'HUYỄN NHẬT HỒNG (THẾ PHẢN)!', '#F97316', true, 1.14);
          } else if (slot === 1) {
            // Nộ C2: Viêm Vũ (dịch chuyển qua lại chém tạo hiệu ứng lửa)
            f.tanjiroViemVuRemaining = 4;
            f.tanjiroViemVuTimer = 0;
            f.tanjiroViemVuCastId = castId;
            f.actionLockTimer = 0.72;
            f.invulnTimer = Math.max(f.invulnTimer, 0.38);
            this.playSfx('fire');
            this.pool.spawnFloatingText(f.x, f.y - 106, 'VIÊM VŨ!', '#F97316', true, 1.2);
          } else {
            // Nộ C3: Luyện Ngục (triệu hồi rồng lửa auto-aim lao tới)
            f.actionLockTimer = 0.32;
            f.invulnTimer = Math.max(f.invulnTimer, 0.22);
            this.playSfx('explosion');
            this.triggerShake(9, 0.24);
            const sx = f.x + f.facing * 42;
            const sy = f.y - 52;
            const ang = Math.atan2((opp.y - 46) - sy, opp.x - sx);
            this.pool.spawnProjectile({
              id: this.nextUid('firedragon'),
              ownerIndex: f.index,
              skillId: skill.id,
              castId,
              element: 'fire',
              x: sx,
              y: sy,
              vx: Math.cos(ang) * 860,
              vy: Math.sin(ang) * 860,
              radius: 36,
              damage: dmg * 1.15,
              knockbackX: f.facing * 440,
              knockbackY: -340,
              life: 1.8,
              maxLife: 1.8,
              color: '#F97316',
              kind: 'tanjiro_fire_dragon',
              gravity: 0,
              bounces: 0,
              piercing: false,
              homing: true,
              guardBreak: true,
              forceCrit: true,
              burnDuration: 3.5,
              stunDuration: 0.75,
              breaksPlatforms: true,
              angle: ang,
            });
            this.pool.spawnBurst(sx, sy, 18, '#F97316', 90, 260, 4, 8, 0.4, this.settings.graphicsQuality, 'spark', 0);
            this.pool.spawnFloatingText(f.x, f.y - 108, 'HỎA LONG: LUYỆN NGỤC!', '#FB923C', true, 1.24);
          }
        } else {
          if (slot === 0) {
            // C1: Thủy Trảm
            f.actionLockTimer = 0.24;
            f.vx = f.facing * 540;
            this.playSfx('slash');
            this.pool.spawnSlashTrail(f.x + f.facing * 56, f.y - 46, -0.25, 86, '#38BDF8');
            this.pool.spawnBurst(f.x + f.facing * 46, f.y - 46, 10, '#38BDF8', 70, 200, 3, 6, 0.3, this.settings.graphicsQuality, 'spark', 0);
            f.activeHitbox = {
              active: true,
              offsetX: f.facing * 58,
              offsetY: -46,
              w: 122,
              h: 80,
              damage: dmg * 0.75,
              knockbackX: f.facing * 260,
              knockbackY: -180,
              isLauncher: false,
              isHeavy: false,
              skillId: skill.id,
              element: 'water',
              hitDelivered: false,
              castId,
            };
            this.pool.spawnProjectile({
              id: this.nextUid('waterwave'),
              ownerIndex: f.index,
              skillId: skill.id,
              castId,
              element: 'water',
              x: f.x + f.facing * 38,
              y: f.y - 48,
              vx: f.facing * 720,
              vy: 0,
              radius: 24,
              damage: dmg * 0.65,
              knockbackX: f.facing * 220,
              knockbackY: -140,
              life: 0.9,
              maxLife: 0.9,
              color: '#38BDF8',
              kind: 'sword_wave',
              gravity: 0,
              bounces: 0,
              piercing: false,
              slowDuration: 1.5,
              angle: f.facing === 1 ? 0 : Math.PI,
            });
            this.pool.spawnFloatingText(f.x, f.y - 98, 'THỦY TRẢM!', '#38BDF8', false, 1.06);
          } else if (slot === 1) {
            // C2: Long Hải (rồng nước uốn éo lao tới gây damage)
            f.actionLockTimer = 0.24;
            f.vx = f.facing * 320;
            this.playSfx('slash');
            this.pool.spawnSlashTrail(f.x + f.facing * 48, f.y - 48, -0.15, 76, '#38BDF8');
            const spawnBaseY = Math.min(this.map.groundY - 66, f.y - 54);
            this.pool.spawnProjectile({
              id: this.nextUid('waterdragon'),
              ownerIndex: f.index,
              skillId: skill.id,
              castId,
              element: 'water',
              x: f.x + f.facing * 44,
              y: spawnBaseY,
              baseY: spawnBaseY,
              wavePhase: Math.PI,
              waveAmp: 34,
              vx: f.facing * 820,
              vy: 0,
              radius: 40,
              damage: dmg,
              knockbackX: f.facing * 320,
              knockbackY: -240,
              life: 1.65,
              maxLife: 1.65,
              color: '#0EA5E9',
              kind: 'tanjiro_water_dragon',
              gravity: 0,
              bounces: 0,
              piercing: true,
              stunDuration: 0.35,
              slowDuration: 2.2,
              angle: f.facing === 1 ? 0 : Math.PI,
            });
            this.pool.spawnBurst(f.x + f.facing * 46, spawnBaseY, 12, '#38BDF8', 70, 210, 4, 8, 0.32, this.settings.graphicsQuality, 'spark', 0);
            this.pool.spawnFloatingText(f.x, f.y - 102, 'LONG HẢI!', '#38BDF8', true, 1.12);
          } else {
            // C3: Sinh Sinh Lưu Chuyển (combo chém xoáy rồi hất tung gây stun)
            f.tanjiroFlowTimer = 0.56;
            f.tanjiroFlowTick = 0;
            f.tanjiroFlowStep = 0;
            f.tanjiroFlowCastId = castId;
            f.actionLockTimer = 0.56;
            this.playSfx('slash');
            this.pool.spawnFloatingText(f.x, f.y - 104, 'SINH SINH LƯU CHUYỂN!', '#38BDF8', true, 1.14);
          }
        }
        break;

      // 16. CHEF BÚN BÒ (Hài Hước Dị Biệt)
      case 'chef_bun_bo':
        if (slot === 0) {
          // Chảo Chống Dính Bay (Boomerang!)
          f.actionLockTimer = 0.22;
          this.playSfx('slash');
          const pans = rage ? 2 : 1;
          for (let i = 0; i < pans; i++) {
            this.pool.spawnProjectile({
              id: `pan_${i}_${this.globalTime}`,
              ownerIndex: f.index,
              skillId: skill.id,
              castId,
              element: 'chaos',
              x: f.x + f.facing * 30,
              y: f.y - 50 + i * 24,
              vx: f.facing * 640,
              vy: 0,
              radius: 20,
              damage: dmg,
              knockbackX: f.facing * 220,
              knockbackY: -160,
              life: 1.8,
              maxLife: 1.8,
              color: '#F59E0B',
              kind: 'pan_boomerang',
              gravity: 0,
              bounces: 0,
              piercing: true,
              returning: false,
              angle: 0,
            });
          }
        } else if (slot === 1) {
          // Nồi Nước Lèo Sôi
          f.actionLockTimer = 0.25;
          this.playSfx('fire');
          this.zones.push({
            id: `pot_${this.globalTime}`,
            ownerIndex: f.index,
            kind: 'soup_pot',
            x: f.x + f.facing * 85,
            y: this.map.groundY,
            radius: rage ? 110 : 80,
            life: rage ? 3.5 : 2.6,
            maxLife: rage ? 3.5 : 2.6,
            tickTimer: 0.55,
            damagePerTick: dmg * 0.35,
            color: '#EF4444',
            castId,
          });
        } else {
          // Mưa Xúc Xích & Hành Lá + Ăn nhẹ hồi máu!
          f.actionLockTimer = 0.28;
          this.playSfx('heal');
          const heal = Math.round(this.applyHeal(f, rage ? 150 : 80));
          this.pool.spawnFloatingText(f.x, f.y - 98, `NẾM BÚN +${heal} HP!`, '#84CC16', false, 1.1);
          const foodCount = rage ? 7 : 4;
          for (let i = 0; i < foodCount; i++) {
            this.pool.spawnProjectile({
              id: `food_${i}_${this.globalTime}`,
              ownerIndex: f.index,
              skillId: skill.id,
              castId,
              element: 'chaos',
              x: opp.x + (i - (foodCount - 1) / 2) * 58,
              y: opp.y - 340 - i * 30,
              vx: 0,
              vy: 420,
              radius: 15,
              damage: dmg * 0.34,
              knockbackX: f.facing * 140,
              knockbackY: -120,
              life: 1.5,
              maxLife: 1.5,
              color: i % 2 === 0 ? '#EF4444' : '#84CC16',
              kind: 'bomb',
              gravity: 340,
              bounces: 0,
              piercing: false,
              angle: 0,
              explodeRadius: 65,
            });
          }
        }
        break;

      // 17. STEVE (Thợ Xây Khối Vuông · Miễn Choáng)
      case 'steve':
        if (slot === 0) {
          // Xe Mỏ TNT: Đẩy xe mỏ TNT lao dọc mặt đất tới người đối thủ và nổ bùm!
          f.actionLockTimer = 0.24;
          this.playSfx('dash');
          this.pool.spawnFloatingText(f.x, f.y - 96, 'XE MỎ TNT!', '#EF4444', false, 1.05);
          this.pool.spawnProjectile({
            id: this.nextUid('tntcart'),
            ownerIndex: f.index,
            skillId: skill.id,
            castId,
            element: 'explosive',
            x: f.x + f.facing * 36,
            y: f.y - 18,
            vx: f.facing * (rage ? 680 : 540),
            vy: 0,
            radius: 22,
            damage: dmg,
            knockbackX: f.facing * (rage ? 460 : 360),
            knockbackY: -340,
            life: 1.45,
            maxLife: 1.45,
            color: rage ? '#C084FC' : '#EF4444',
            kind: 'tnt_minecart',
            gravity: 950,
            bounces: 0,
            piercing: false,
            angle: 0,
            explodeRadius: rage ? 165 : 115,
            burnDuration: rage ? 3.0 : 0,
            breaksPlatforms: true,
          });
        } else if (slot === 1) {
          // Đặt Block: Tự đặt cao 3 block, gây sát thương tới đối thủ nếu chạm vào!
          f.actionLockTimer = 0.26;
          this.playSfx('heavy');
          const bx = Math.max(70, Math.min(this.map.worldWidth - 70, f.x + f.facing * 64));
          const by = f.grounded ? f.y : this.map.groundY;
          this.zones.push({
            id: this.nextUid('steveblock'),
            ownerIndex: f.index,
            kind: 'steve_block',
            x: bx,
            y: by,
            radius: 26,
            life: rage ? 7.5 : 5.5,
            maxLife: rage ? 7.5 : 5.5,
            tickTimer: 0,
            damagePerTick: dmg * (rage ? 0.56 : 0.45),
            color: rage ? '#7C3AED' : '#22C55E',
            castId,
          });
          this.pool.spawnBurst(bx, by - 60, 10, rage ? '#A855F7' : '#86EFAC', 60, 180, 4, 8, 0.35, this.settings.graphicsQuality, 'shard', 380);
          this.pool.spawnFloatingText(bx, by - 140, rage ? 'HẮC DIỆN THẠCH 3 BLOCK!' : 'ĐẶT 3 BLOCK!', rage ? '#C084FC' : '#22C55E', false, 1.0);
        } else {
          // Kiếm Kim Cương: Cầm kiếm và ném xoay thẳng tới trước!
          f.actionLockTimer = 0.22;
          this.playSfx('slash');
          this.pool.spawnProjectile({
            id: this.nextUid('dsword'),
            ownerIndex: f.index,
            skillId: skill.id,
            castId,
            element: 'physical',
            x: f.x + f.facing * 32,
            y: f.y - 48,
            vx: f.facing * (rage ? 940 : 790),
            vy: 0,
            radius: 22,
            damage: dmg,
            knockbackX: f.facing * (rage ? 380 : 290),
            knockbackY: -220,
            life: 1.35,
            maxLife: 1.35,
            color: rage ? '#C084FC' : '#22D3EE',
            kind: 'diamond_sword',
            gravity: 0,
            bounces: 0,
            piercing: rage,
            forceCrit: rage,
            angle: 0,
          });
        }
        break;

      // 18. GOJO (Vô Hạ Hạn · Thương · Hách · Hư Thức Tử)
      case 'gojo':
        if (slot === 0) {
          // Thương (Blue): Quả cầu xanh hút đối phương & đạn vào tâm
          f.actionLockTimer = 0.24;
          this.playSfx('teleport');
          const blueX = Math.max(85, Math.min(this.map.worldWidth - 85, f.x + f.facing * 205));
          const blueY = Math.min(this.map.groundY - 52, f.y - 48);
          this.zones.push({
            id: this.nextUid('gojoblue'),
            ownerIndex: f.index,
            kind: 'gojo_blue',
            x: blueX,
            y: blueY,
            radius: rage ? 215 : 170,
            life: rage ? 3.0 : 2.3,
            maxLife: rage ? 3.0 : 2.3,
            tickTimer: 0.3,
            damagePerTick: dmg * (rage ? 0.36 : 0.28),
            color: '#38BDF8',
            castId,
            guardBreak: true,
          });
          this.pool.spawnBurst(blueX, blueY, 14, '#38BDF8', 40, 180, 3, 7, 0.4, this.settings.graphicsQuality, 'ring', 0);
          this.pool.spawnFloatingText(blueX, blueY - 46, 'THUẬT THỨC THUẬN: THƯƠNG!', '#38BDF8', true, 1.05);
        } else if (slot === 1) {
          // Hách (Red): Quả cầu đỏ bắn thẳng nổ đẩy lùi cực mạnh
          f.actionLockTimer = 0.24;
          this.playSfx('explosion');
          this.pool.spawnProjectile({
            id: this.nextUid('gojored'),
            ownerIndex: f.index,
            skillId: skill.id,
            castId,
            element: 'gravity',
            x: f.x + f.facing * 34,
            y: f.y - 50,
            vx: f.facing * (rage ? 840 : 700),
            vy: 0,
            radius: rage ? 24 : 18,
            damage: dmg,
            knockbackX: f.facing * (rage ? 620 : 480),
            knockbackY: -340,
            life: 1.45,
            maxLife: 1.45,
            color: '#EF4444',
            kind: 'gojo_red',
            gravity: 0,
            bounces: 0,
            piercing: false,
            angle: 0,
            explodeRadius: rage ? 145 : 105,
            guardBreak: true,
            breaksPlatforms: rage,
          });
          this.pool.spawnFloatingText(f.x, f.y - 98, 'THUẬT THỨC NGHỊCH: HÁCH!', '#EF4444', true, 1.05);
        } else {
          // Hư Thức Tử (Hollow Purple): Quả cầu tím khổng lồ càn quét mọi thứ kể cả platform!
          f.actionLockTimer = 0.34;
          f.invulnTimer = Math.max(f.invulnTimer, 0.24);
          this.playSfx('thunder');
          this.triggerShake(10, 0.28);
          this.triggerFlash('#A855F7', 0.22);
          this.pool.spawnProjectile({
            id: this.nextUid('gojopurple'),
            ownerIndex: f.index,
            skillId: skill.id,
            castId,
            element: 'chaos',
            x: f.x + f.facing * 44,
            y: f.y - 54,
            vx: f.facing * (rage ? 720 : 610),
            vy: 0,
            radius: rage ? 54 : 40,
            damage: dmg,
            knockbackX: f.facing * (rage ? 520 : 410),
            knockbackY: -360,
            life: 2.2,
            maxLife: 2.2,
            color: '#A855F7',
            kind: 'gojo_purple',
            gravity: 0,
            bounces: 0,
            piercing: true,
            guardBreak: true,
            forceCrit: true,
            breaksPlatforms: true,
            sweepsEntities: true,
            angle: 0,
          });
          this.pool.spawnFloatingText(f.x, f.y - 108, 'HƯ THỨC: TỬ!', '#C084FC', true, 1.25);
        }
        break;

      // 19. SUKUNA (NGUYỀN VƯƠNG · NGỤC MA PHỤ TRÙ TỬ)
      case 'sukuna':
        if (rage) {
          f.skillCooldowns[slot] = slot === 0 ? 3.6 : slot === 1 ? 4.2 : 4.8;
          if (slot === 0) {
            // Trảm: Liên hoàn chém càn quét phía trước!
            f.sukunaBarrageKind = 'rage_slash';
            f.sukunaBarrageTimer = 0.96;
            f.sukunaBarrageTick = 0;
            f.sukunaBarrageCastId = castId;
            f.actionLockTimer = 0.96;
            f.vx = f.facing * 240;
            this.playSfx('slash');
            this.pool.spawnFloatingText(f.x, f.y - 104, 'NGỤC MA: TRẢM!', '#F43F5E', true, 1.22);
          } else if (slot === 1) {
            // Fire! (Fuga): Cầu lửa lớn phát nổ gây ST, thiêu đốt và choáng!
            f.actionLockTimer = 0.34;
            this.playSfx('fire');
            this.triggerShake(8, 0.22);
            this.pool.spawnProjectile({
              id: this.nextUid('sukunafire'),
              ownerIndex: f.index,
              skillId: skill.id,
              castId,
              element: 'fire',
              x: f.x + f.facing * 42,
              y: f.y - 52,
              vx: f.facing * 760,
              vy: 0,
              radius: 26,
              damage: dmg * 0.82,
              knockbackX: f.facing * 460,
              knockbackY: -360,
              life: 1.35,
              maxLife: 1.35,
              color: '#F97316',
              kind: 'sukuna_fireball',
              gravity: 0,
              bounces: 0,
              piercing: false,
              forceCrit: true,
              explodeRadius: 175,
              burnDuration: 4.5,
              stunDuration: 1.3,
              breaksPlatforms: true,
              angle: 0,
            });
            this.pool.spawnFloatingText(f.x, f.y - 106, 'KHAI: FIRE!', '#FB923C', true, 1.25);
          } else {
            // Thiên Đập Ngục Trảm: Lao tới hất tung lên trời rồi đập sập xuống (enemy choáng toàn bộ quá trình)
            f.vx = f.facing * 820;
            f.invulnTimer = Math.max(f.invulnTimer, 0.35);
            f.sukunaBarrageKind = 'rage_slam_up';
            f.sukunaBarrageTimer = 0.48;
            f.sukunaBarrageTick = 0;
            f.sukunaBarrageCastId = castId;
            f.actionLockTimer = 0.96;
            this.playSfx('dash');
            this.pool.spawnFloatingText(f.x, f.y - 106, 'THIÊN ĐẬP NGỤC TRẢM!', '#DC2626', true, 1.18);
          }
        } else {
          if (slot === 0) {
            // Chiêu 1: Lao tới đấm liên hoàn (enemy choáng cả quá trình dính chiêu)
            f.vx = f.facing * 680;
            f.sukunaBarrageKind = 'rush';
            f.sukunaBarrageTimer = 0.92;
            f.sukunaBarrageTick = 0;
            f.sukunaBarrageCastId = castId;
            f.actionLockTimer = 0.92;
            this.playSfx('dash');
            this.pool.spawnFloatingText(f.x, f.y - 100, 'LIÊN HOÀN QUYỀN!', '#F43F5E', true, 1.05);
          } else if (slot === 1) {
            // Nội tại: Lướt tới + Chiêu 2 -> Túm cổ & Tia Chém liên tục!
            if (f.sukunaDashComboTimer > 0) {
              f.sukunaDashComboTimer = 0;
              f.x = Math.max(48, Math.min(this.map.worldWidth - 48, f.x + f.facing * 64));
              const distToOppX = Math.abs(opp.x - f.x);
              const distToOppY = Math.abs(opp.y - f.y);
              if (opp.hp > 0 && distToOppX < 145 && distToOppY < 105) {
                f.sukunaBarrageKind = 'grab_slash';
                f.sukunaBarrageTimer = 1.12;
                f.sukunaBarrageTick = 0;
                f.sukunaBarrageCastId = castId;
                f.actionLockTimer = 1.12;
                f.invulnTimer = Math.max(f.invulnTimer, 0.95);
                opp.x = Math.max(48, Math.min(this.map.worldWidth - 48, f.x + f.facing * 46));
                opp.y = f.y;
                opp.vx = 0;
                opp.vy = 0;
                if (opp.def.id !== 'steve') {
                  opp.stunTimer = Math.max(opp.stunTimer, 1.12);
                }
                this.playSfx('heavy');
                this.pool.spawnFloatingText(f.x, f.y - 110, 'NỘI TẠI: TÚM CỔ TIA CHÉM!', '#F43F5E', true, 1.25);
              } else {
                // Whiffed grab combo
                f.skillCooldowns[1] = 3.2;
                f.actionLockTimer = 0.25;
                this.playSfx('dash');
                this.pool.spawnFloatingText(f.x, f.y - 96, 'TÚM HỤT!', '#94A3B8', false, 0.95);
              }
            } else {
              // Chiêu 2: Lướt ra đằng sau & tung 1 cú Hắc Thiểm (100% Critical!)
              f.actionLockTimer = 0.34;
              f.invulnTimer = Math.max(f.invulnTimer, 0.24);
              const targetX =
                (this.config.mode === 'vs_bot' || this.config.mode === 'boss') && f.index === 1 && opp.invisTimer > 0
                  ? f.x + f.facing * 150
                  : opp.x - opp.facing * 58;
              const targetY =
                (this.config.mode === 'vs_bot' || this.config.mode === 'boss') && f.index === 1 && opp.invisTimer > 0 ? f.y : opp.y;
              this.pool.spawnBurst(f.x, f.y - 45, 10, '#111827', 80, 220, 3, 7, 0.28, this.settings.graphicsQuality);
              f.x = Math.max(52, Math.min(this.map.worldWidth - 52, targetX));
              f.y = targetY;
              f.facing = opp.x >= f.x ? 1 : -1;
              this.playSfx('crit');
              this.triggerShake(10, 0.24);
              this.triggerFlash('#DC2626', 0.2);
              this.pool.spawnExplosion(f.x + f.facing * 42, f.y - 48, 85, '#111827', this.settings.graphicsQuality);
              this.pool.spawnBurst(f.x + f.facing * 42, f.y - 48, 14, '#EF4444', 120, 340, 3, 7, 0.35, this.settings.graphicsQuality, 'spark');
              f.activeHitbox = {
                active: true,
                offsetX: f.facing * 46,
                offsetY: -46,
                w: 88,
                h: 76,
                damage: dmg,
                knockbackX: f.facing * 360,
                knockbackY: -260,
                isLauncher: false,
                isHeavy: true,
                skillId: skill.id,
                element: 'chaos',
                hitDelivered: false,
                stunDuration: 0.72,
                guardBreak: true,
                forceCrit: true,
                castId,
              };
              this.pool.spawnFloatingText(f.x, f.y - 106, 'HẮC THIỂM!', '#EF4444', true, 1.3);
            }
          } else {
            // Chiêu 3: Counter Nguyền Vương
            f.sukunaCounterTimer = 1.55;
            f.actionLockTimer = 0.24;
            f.vx = 0;
            this.playSfx('block');
            this.pool.spawnFloatingText(f.x, f.y - 102, 'PHẢN KÍCH NGUYỀN VƯƠNG!', '#FB7185', true, 1.08);
          }
        }
        break;

      // 20. MEGUMI FUSHIGURO (THẬP CHỦNG ẢNH PHÁP · RAGE: CHIMERA SHADOW GARDEN)
      case 'megumi':
        if (rage) {
          if (slot === 0) {
            // Nộ C1: Mãn Tượng — Triệu hồi voi khổng lồ trên trời rơi xuống đè bẹp, stun 2 giây & phá platform!
            f.actionLockTimer = 0.3;
            this.playSfx('heavy');
            const targetX = Math.max(80, Math.min(this.map.worldWidth - 80, opp.x));
            const spawnY = Math.max(24, Math.min(this.map.groundY - 340, opp.y - 340));
            this.pool.spawnBurst(targetX, spawnY, 16, '#0F172A', 70, 220, 4, 9, 0.38, this.settings.graphicsQuality, 'smoke');
            this.pool.spawnProjectile({
              id: this.nextUid('elephant'),
              ownerIndex: f.index,
              skillId: 'megumi_elephant',
              castId,
              element: 'shadow',
              x: targetX,
              y: spawnY,
              vx: f.facing * 0.01,
              vy: 740,
              radius: 56,
              damage: dmg * 1.45,
              knockbackX: f.facing * 260,
              knockbackY: 200,
              life: 2.0,
              maxLife: 2.0,
              color: '#38BDF8',
              kind: 'megumi_elephant',
              gravity: 1700,
              bounces: 0,
              piercing: false,
              explodeRadius: 128,
              breaksPlatforms: true,
              guardBreak: true,
              stunDuration: 2.0,
              angle: 0,
            });
            this.pool.spawnFloatingText(f.x, f.y - 106, 'CHIMERA: MÃN TƯỢNG!', '#38BDF8', true, 1.18);
          } else if (slot === 1) {
            // Nộ C2: Đại Xà — Con rắn khổng lồ lao tới ngoạm rồi ném đi chỗ khác!
            f.actionLockTimer = 0.28;
            this.playSfx('heavy');
            const aimVy = Math.max(-240, Math.min(240, (opp.y - 44 - (f.y - 44)) * 2.2));
            this.pool.spawnBurst(f.x + f.facing * 28, f.y - 40, 12, '#10B981', 60, 190, 3, 7, 0.32, this.settings.graphicsQuality, 'smoke');
            this.pool.spawnProjectile({
              id: this.nextUid('serpent'),
              ownerIndex: f.index,
              skillId: 'megumi_serpent',
              castId,
              element: 'shadow',
              x: f.x + f.facing * 36,
              y: f.y - 42,
              vx: f.facing * 840,
              vy: aimVy,
              radius: 34,
              damage: dmg * 1.25,
              knockbackX: 0,
              knockbackY: 0,
              life: 1.25,
              maxLife: 1.25,
              color: '#10B981',
              kind: 'megumi_serpent',
              gravity: 0,
              bounces: 0,
              piercing: false,
              grabThrow: true,
              stunDuration: 0.75,
              angle: 0,
            });
            this.pool.spawnFloatingText(f.x, f.y - 106, 'CHIMERA: ĐẠI XÀ!', '#34D399', true, 1.15);
          } else {
            // Nộ C3: Oán Ngưu — Trâu húc thẳng theo đường thẳng, càng đi xa càng mạnh!
            f.actionLockTimer = 0.28;
            this.playSfx('heavy');
            this.pool.spawnBurst(f.x + f.facing * 28, f.y - 40, 14, '#F43F5E', 70, 210, 3, 7, 0.32, this.settings.graphicsQuality, 'spark');
            this.pool.spawnProjectile({
              id: this.nextUid('ox'),
              ownerIndex: f.index,
              skillId: 'megumi_ox',
              castId,
              element: 'shadow',
              x: f.x + f.facing * 34,
              y: f.y - 42,
              vx: f.facing * 900,
              vy: 0,
              radius: 36,
              damage: dmg * 0.95,
              knockbackX: f.facing * 320,
              knockbackY: -220,
              life: 1.65,
              maxLife: 1.65,
              color: '#F43F5E',
              kind: 'megumi_ox',
              gravity: 0,
              bounces: 0,
              piercing: false,
              originX: f.x,
              stunDuration: 0.45,
              angle: 0,
            });
            this.pool.spawnFloatingText(f.x, f.y - 106, 'CHIMERA: OÁN NGƯU!', '#F43F5E', true, 1.15);
          }
        } else if (slot === 0) {
          // Chiêu 1 thường: Thoát Thỏ - Tạo ra 1 đàn thỏ lao tới (thỏ gây sát thương xong tự mất!)
          f.actionLockTimer = 0.24;
          const rabbitCount = 5;
          const rabbitDmg = dmg * 0.22;
          this.playSfx('dash');
          this.pool.spawnBurst(f.x + f.facing * 24, f.y - 24, 10, '#0F172A', 60, 180, 3, 7, 0.3, this.settings.graphicsQuality, 'smoke');
          for (let i = 0; i < rabbitCount; i++) {
            this.pool.spawnProjectile({
              id: this.nextUid('rabbit'),
              ownerIndex: f.index,
              skillId: skill.id,
              castId,
              element: 'shadow',
              x: f.x + f.facing * (28 + i * 24),
              y: f.y - 18 - (i % 2) * 14,
              vx: f.facing * 560 + (i - 2) * 18 * f.facing,
              vy: -130 - (i % 3) * 60,
              radius: 14,
              damage: rabbitDmg,
              knockbackX: f.facing * 120,
              knockbackY: -95,
              life: 1.5,
              maxLife: 1.5,
              color: '#E2E8F0',
              kind: 'megumi_rabbit',
              gravity: 880,
              bounces: 99,
              piercing: false,
              angle: 0,
            });
          }
          this.pool.spawnFloatingText(f.x, f.y - 100, 'THẬP CHỦNG: THOÁT THỎ!', '#93C5FD', true, 1.08);
        } else if (slot === 1) {
          // Chiêu 2 thường: Hàm Mô - Tạo 1 con ếch kéo player lại rồi biến mất!
          f.actionLockTimer = 0.28;
          this.playSfx('heavy');
          const aimVy = Math.max(-220, Math.min(220, (opp.y - 44 - (f.y - 44)) * 2.2));
          this.pool.spawnBurst(f.x + f.facing * 28, f.y - 36, 10, '#10B981', 60, 170, 3, 7, 0.3, this.settings.graphicsQuality, 'smoke');
          this.pool.spawnProjectile({
            id: this.nextUid('toad'),
            ownerIndex: f.index,
            skillId: skill.id,
            castId,
            element: 'shadow',
            x: f.x + f.facing * 34,
            y: f.y - 42,
            vx: f.facing * 620,
            vy: aimVy,
            radius: 22,
            damage: dmg,
            knockbackX: 0,
            knockbackY: -120,
            life: 1.3,
            maxLife: 1.3,
            color: '#34D399',
            kind: 'megumi_toad',
            gravity: 0,
            bounces: 0,
            piercing: false,
            pullToOwner: true,
            stunDuration: 0.4,
            angle: 0,
          });
          this.pool.spawnFloatingText(f.x, f.y - 100, 'THẬP CHỦNG: HÀM MÔ!', '#34D399', true, 1.08);
        } else {
          // Chiêu 3 thường: Nue - Chim điện lao tới tấn công & làm choáng đối thủ rồi biến mất!
          f.actionLockTimer = 0.28;
          this.playSfx('thunder');
          const dx = opp.x - f.x;
          const dy = (opp.y - 46) - (f.y - 64);
          const dist = Math.max(40, Math.hypot(dx, dy));
          const speed = 590;
          this.pool.spawnBurst(f.x + f.facing * 24, f.y - 68, 12, '#FACC15', 80, 230, 3, 7, 0.3, this.settings.graphicsQuality, 'spark');
          this.pool.spawnProjectile({
            id: this.nextUid('nue'),
            ownerIndex: f.index,
            skillId: skill.id,
            castId,
            element: 'electric',
            x: f.x + f.facing * 30,
            y: f.y - 68,
            vx: (dx / dist) * speed,
            vy: (dy / dist) * speed,
            radius: 24,
            damage: dmg,
            knockbackX: f.facing * 260,
            knockbackY: -210,
            life: 1.55,
            maxLife: 1.55,
            color: '#FACC15',
            kind: 'megumi_nue',
            gravity: 0,
            bounces: 0,
            piercing: false,
            stunDuration: 1.35,
            angle: Math.atan2(dy, dx),
          });
          this.pool.spawnFloatingText(f.x, f.y - 106, 'THẬP CHỦNG: NUE!', '#FACC15', true, 1.12);
        }
        break;

      // 21. XỊ BÉO (THỰC THẦN BỤI ĐỜI)
      case 'xi_beo':
        if (rage) {
          if (slot === 0) {
            // Nộ C1: Võ mồm gây choáng!
            f.actionLockTimer = 0.34;
            this.playSfx('heavy');
            this.triggerShake(8, 0.22);
            this.pool.spawnBurst(f.x + f.facing * 42, f.y - 54, 14, '#FACC15', 100, 290, 4, 8, 0.35, this.settings.graphicsQuality, 'ring', 0);
            this.pool.spawnProjectile({
              id: this.nextUid('mouth'),
              ownerIndex: f.index,
              skillId: skill.id,
              castId,
              element: 'chaos',
              x: f.x + f.facing * 42,
              y: f.y - 52,
              vx: f.facing * 720,
              vy: 0,
              radius: 30,
              damage: dmg,
              knockbackX: f.facing * 320,
              knockbackY: -200,
              life: 0.45,
              maxLife: 0.45,
              color: '#F59E0B',
              kind: 'mouth_wave',
              gravity: 0,
              bounces: 0,
              piercing: true,
              stunDuration: 1.6,
              angle: f.facing === 1 ? 0 : Math.PI,
            });
            f.activeHitbox = {
              active: true,
              offsetX: f.facing * 64,
              offsetY: -48,
              w: 112,
              h: 82,
              damage: dmg * 0.65,
              knockbackX: f.facing * 300,
              knockbackY: -180,
              isLauncher: false,
              isHeavy: true,
              skillId: skill.id,
              element: 'chaos',
              hitDelivered: false,
              stunDuration: 1.6,
              guardBreak: true,
              castId,
            };
            this.pool.spawnFloatingText(f.x, f.y - 108, 'VÕ MỒM!!', '#FACC15', true, 1.25);
          } else if (slot === 1) {
            // Nộ C2: Dịch chuyển liên tục sang 2 phía 5 lần gây ST tức thì và đẩy lùi
            f.xiBeoBlinkRemaining = 5;
            f.xiBeoBlinkTimer = 0.01;
            f.xiBeoBlinkCastId = castId;
            f.invulnTimer = Math.max(f.invulnTimer, 0.9);
            f.actionLockTimer = 0.9;
            this.pool.spawnFloatingText(f.x, f.y - 110, '5 NHỊP DỊCH CHUYỂN!', '#FB923C', true, 1.2);
          } else {
            // Nộ C3: Ngủ (hồi 30 HP/s, không thể đánh trong 3s)
            f.sleepTimer = 3.0;
            f.sleepNoHeal = false;
            f.vx = 0;
            f.isBlocking = false;
            f.activeHitbox.active = false;
            f.actionLockTimer = 0.1;
            this.playSfx('heal');
            this.pool.spawnBurst(f.x, f.y - 40, 12, '#A3E635', 40, 120, 3, 6, 0.4, this.settings.graphicsQuality, 'circle', -40);
            this.pool.spawnFloatingText(f.x, f.y - 108, 'NGỦ SAY (30 HP/s · 3s)!', '#A3E635', true, 1.15);
          }
        } else {
          if (slot === 0) {
            // C1: Nhảy đến trước rồi đè vào enemy (phá platform; trượt tạo sóng xung kích!)
            f.actionLockTimer = 0.25;
            f.vx = f.facing * 440;
            f.vy = -530;
            f.grounded = false;
            f.xiBeoSlamActive = true;
            f.xiBeoSlamHitAny = false;
            this.playSfx('jump');
            this.pool.spawnBurst(f.x, f.y - 18, 10, '#F59E0B', 60, 180, 3, 6, 0.3, this.settings.graphicsQuality, 'smoke');
            this.pool.spawnFloatingText(f.x, f.y - 102, 'NHẢY ĐÈ BẸP!', '#F59E0B', true, 1.08);
          } else if (slot === 1) {
            // C2: Xả rắm ra đằng sau (auto-aim đối thủ) + ST + Choáng + Ngộ độc
            const targetDir: 1 | -1 = opp.x >= f.x ? 1 : -1;
            f.facing = (-targetDir) as 1 | -1; // Xoay lưng về phía enemy!
            f.actionLockTimer = 0.32;
            this.playSfx('explosion');
            this.triggerShake(6, 0.16);
            this.pool.spawnBurst(f.x - f.facing * 26, f.y - 34, 14, '#84CC16', 70, 210, 5, 11, 0.45, this.settings.graphicsQuality, 'smoke', -20);
            for (let k = -1; k <= 1; k++) {
              this.pool.spawnProjectile({
                id: this.nextUid('fart'),
                ownerIndex: f.index,
                skillId: skill.id,
                castId,
                element: 'chaos',
                x: f.x - f.facing * 28,
                y: f.y - 34 + k * 8,
                vx: targetDir * (480 + Math.abs(k) * 40),
                vy: k * 48,
                radius: 26,
                damage: dmg * (k === 0 ? 0.65 : 0.35),
                knockbackX: targetDir * 240,
                knockbackY: -170,
                life: 0.72,
                maxLife: 0.72,
                color: '#84CC16',
                kind: 'fart_cloud',
                gravity: -20,
                bounces: 0,
                piercing: false,
                stunDuration: 1.15,
                poisonDuration: 4.0,
                angle: 0,
              });
            }
            this.pool.spawnFloatingText(f.x, f.y - 104, 'XẢ RẮM NGỘ ĐỘC!', '#84CC16', true, 1.1);
          } else {
            // C3: Ném thức ăn
            f.actionLockTimer = 0.28;
            this.playSfx('dash');
            for (let i = 0; i < 3; i++) {
              this.pool.spawnProjectile({
                id: this.nextUid('food'),
                ownerIndex: f.index,
                skillId: skill.id,
                castId,
                element: 'physical',
                x: f.x + f.facing * 32,
                y: f.y - 48 - i * 8,
                vx: f.facing * (540 + i * 75),
                vy: -220 - i * 55,
                radius: 17,
                damage: dmg * 0.42,
                knockbackX: f.facing * 170,
                knockbackY: -120,
                life: 1.3,
                maxLife: 1.3,
                color: i === 0 ? '#FB923C' : i === 1 ? '#FACC15' : '#EF4444',
                kind: 'food_proj',
                gravity: 640,
                bounces: 1,
                piercing: false,
                angle: i * 0.6,
              });
            }
            this.pool.spawnFloatingText(f.x, f.y - 102, 'NÉM THỨC ĂN!', '#FB923C', false, 1.05);
          }
        }
        break;

      // 22. GOAT (CHIẾN THẦN SƠN DƯƠNG)
      case 'goat':
        if (slot === 0) {
          // C1: Tạo ra đàn dê con lao tới
          f.actionLockTimer = 0.26;
          const kidCount = rage ? 6 : 4;
          const kidDmg = dmg * (rage ? 0.34 : 0.32);
          this.playSfx('dash');
          this.pool.spawnBurst(f.x + f.facing * 24, f.y - 24, 10, '#E2E8F0', 60, 180, 3, 7, 0.3, this.settings.graphicsQuality, 'smoke');
          for (let i = 0; i < kidCount; i++) {
            this.pool.spawnProjectile({
              id: this.nextUid('goatkid'),
              ownerIndex: f.index,
              skillId: skill.id,
              castId,
              element: 'physical',
              x: f.x + f.facing * (28 + i * 26),
              y: f.y - 18,
              vx: f.facing * (rage ? 640 : 540) + (i - 1.5) * 18 * f.facing,
              vy: -140 - (i % 3) * 50,
              radius: rage ? 19 : 16,
              damage: kidDmg,
              knockbackX: f.facing * 170,
              knockbackY: -120,
              life: 1.55,
              maxLife: 1.55,
              color: '#F8FAFC',
              kind: 'goat_kid',
              gravity: 860,
              bounces: 99,
              piercing: false,
              angle: 0,
            });
          }
          this.pool.spawnFloatingText(f.x, f.y - 104, 'ĐÀN DÊ CON XUNG PHONG!', '#E2E8F0', true, 1.1);
        } else if (slot === 1) {
          // C2: Gặm bụi cỏ tạo ra từ Bò Chiến Binh để hồi máu (hoặc cỏ dại nếu chưa có cỏ của Bò)
          f.actionLockTimer = 0.32;
          let nearestGrassIdx = -1;
          let nearestDist = Infinity;
          for (let zi = 0; zi < this.zones.length; zi++) {
            const z = this.zones[zi];
            if (z.kind === 'grass_trap') {
              const d = Math.abs(z.x - f.x);
              if (d < nearestDist) {
                nearestDist = d;
                nearestGrassIdx = zi;
              }
            }
          }
          if (nearestGrassIdx >= 0) {
            const grass = this.zones[nearestGrassIdx];
            f.x = Math.max(48, Math.min(this.map.worldWidth - 48, grass.x));
            f.y = grass.y;
            this.zones.splice(nearestGrassIdx, 1);
            const healAmt = rage ? 240 : 160;
            const gained = Math.round(this.applyHeal(f, healAmt));
            f.delayedHp = Math.max(f.delayedHp, f.hp);
            this.playSfx('heal');
            this.pool.spawnBurst(f.x, f.y - 26, 16, '#22C55E', 70, 210, 4, 8, 0.45, this.settings.graphicsQuality, 'circle', 60);
            this.pool.spawnFloatingText(
              f.x,
              f.y - 104,
              `GẶM BỤI CỎ BÒ +${gained} HP!`,
              '#4ADE80',
              true,
              1.2
            );
          } else {
            const healAmt = rage ? 95 : 55;
            const gained = Math.round(this.applyHeal(f, healAmt));
            f.delayedHp = Math.max(f.delayedHp, f.hp);
            this.playSfx('heal');
            this.pool.spawnBurst(f.x, f.y - 24, 10, '#22C55E', 50, 140, 3, 6, 0.38, this.settings.graphicsQuality, 'circle', 50);
            this.pool.spawnFloatingText(
              f.x,
              f.y - 98,
              `GẶM CỎ +${gained} HP!`,
              '#22C55E',
              false,
              1.05
            );
          }
        } else {
          // C3: Lao đến húc và đẩy lùi + stun cực xa
          f.actionLockTimer = 0.35;
          f.vx = f.facing * (rage ? 760 : 650);
          f.invulnTimer = Math.max(f.invulnTimer, 0.16);
          this.playSfx('heavy');
          this.triggerShake(7, 0.18);
          this.pool.spawnBurst(f.x, f.y - 42, 12, '#E2E8F0', 80, 240, 3, 7, 0.3, this.settings.graphicsQuality, 'smoke');
          f.activeHitbox = {
            active: true,
            offsetX: f.facing * 48,
            offsetY: -44,
            w: 102,
            h: 74,
            damage: dmg,
            knockbackX: f.facing * (rage ? 940 : 780),
            knockbackY: rage ? -360 : -290,
            isLauncher: true,
            isHeavy: true,
            skillId: skill.id,
            element: 'physical',
            hitDelivered: false,
            stunDuration: rage ? 2.4 : 1.9,
            guardBreak: true,
            castId,
          };
          this.pool.spawnFloatingText(f.x, f.y - 108, 'SƠN DƯƠNG HÚC!', '#F8FAFC', true, 1.2);
        }
        break;

      // 23. BANANA GUY (CHIẾN THẦN VỎ CHUỐI)
      case 'banana_guy':
        if (slot === 0) {
          if (rage) {
            // Nộ C1: Biến thành 1 Nải Chuối duy trì đến hết Nộ (khóa C1 đến hết Nộ)
            f.actionLockTimer = 0.24;
            f.bananaBunchActive = true;
            f.bananaBunchDepleted = false;
            f.bananaBodyMissing = false;
            this.playSfx('rage');
            this.pool.spawnBurst(f.x, f.y - 45, 16, '#FACC15', 70, 220, 4, 8, 0.4, this.settings.graphicsQuality, 'spark', 120);
            this.pool.spawnFloatingText(f.x, f.y - 108, 'HÓA 1 NẢI CHUỐI (8 QUẢ)!', '#FACC15', true, 1.2);
          } else {
            // C1 Thường: Cúi đầu xuống rồi bắn đạn quả chuối -> còn mỗi vỏ cho đến khi hồi C1
            f.actionLockTimer = 0.28;
            f.bananaBowTimer = 0.34;
            f.bananaBodyMissing = true;
            this.playSfx('heavy');
            this.pool.spawnBurst(f.x + f.facing * 24, f.y - 52, 8, '#FEF08A', 60, 160, 3, 6, 0.28, this.settings.graphicsQuality);
            this.pool.spawnProjectile({
              id: this.nextUid('bproj'),
              ownerIndex: f.index,
              skillId: skill.id,
              castId,
              element: 'physical',
              x: f.x + f.facing * 28,
              y: f.y - 52,
              vx: f.facing * 720,
              vy: -95,
              radius: 17,
              damage: dmg,
              knockbackX: f.facing * 250,
              knockbackY: -170,
              life: 1.4,
              maxLife: 1.4,
              color: '#FACC15',
              kind: 'banana_proj',
              gravity: 160,
              bounces: 0,
              piercing: false,
              angle: 0,
              stunDuration: 0.32,
            });
            this.pool.spawnFloatingText(f.x, f.y - 102, 'BẮN CHUỐI!', '#FACC15', false, 1.05);
          }
        } else if (slot === 1) {
          if (rage) {
            if (f.bananaBunchActive) {
              // Nộ C2 (khi đang ở dạng 1 Nải Chuối): Bắn toàn bộ 8 quả chuối & khóa cho đến khi hồi chiêu
              f.actionLockTimer = 0.32;
              f.bananaBunchDepleted = true;
              this.playSfx('heavy');
              this.triggerShake(8, 0.22);
              this.pool.spawnBurst(f.x + f.facing * 28, f.y - 50, 14, '#FACC15', 80, 260, 4, 8, 0.36, this.settings.graphicsQuality, 'spark', 150);
              for (let i = 0; i < 8; i++) {
                const spreadY = -230 + i * 38;
                this.pool.spawnProjectile({
                  id: this.nextUid(`bnai_${i}`),
                  ownerIndex: f.index,
                  skillId: skill.id,
                  castId,
                  element: 'physical',
                  x: f.x + f.facing * (24 + i * 9),
                  y: f.y - 52 - (i % 2) * 14,
                  vx: f.facing * (680 + (i % 3) * 75),
                  vy: spreadY,
                  radius: 16,
                  damage: dmg * 0.36,
                  knockbackX: f.facing * 170,
                  knockbackY: -130,
                  life: 1.45,
                  maxLife: 1.45,
                  color: '#FACC15',
                  kind: 'banana_proj',
                  gravity: 170,
                  bounces: 0,
                  piercing: false,
                  angle: i * 0.3,
                  stunDuration: 0.22,
                });
              }
              this.pool.spawnFloatingText(f.x, f.y - 108, 'XẢ 8 QUẢ CHUỐI!', '#FACC15', true, 1.2);
            } else {
              // Nộ C2 (khi CHƯA hóa 1 Nải Chuối): Laser Sữa Chuối Lắc!
              f.actionLockTimer = 0.82;
              f.vx = 0;
              f.activeBeam = {
                timer: 0.82,
                maxTimer: 0.82,
                dir: f.facing,
                length: 1380,
                thickness: 52,
                damagePerSecond: 310 * (f.baseDamage / 46),
                tickAccum: 0.14,
                color: '#FDE047',
                skillId: 'banana_milkshake_laser',
                castId,
                startedAt: this.globalTime,
              };
              this.playSfx('explosion');
              this.triggerShake(11, 0.35);
              this.pool.spawnFloatingText(f.x, f.y - 110, 'LASER SỮA CHUỐI LẮC!', '#FDE047', true, 1.24);
            }
          } else {
            // C2 Thường: Quả cầu toàn chuối lăn tới, đâm cuối map mất 100 HP
            f.bananaBallTimer = 5.0;
            f.bananaBallCastId = castId;
            f.actionLockTimer = 0.08;
            this.playSfx('dash');
            this.pool.spawnBurst(f.x, f.y - 30, 10, '#FACC15', 70, 200, 3, 7, 0.3, this.settings.graphicsQuality, 'smoke');
            this.pool.spawnFloatingText(f.x, f.y - 102, 'QUẢ CẦU CHUỐI LĂN!', '#FACC15', true, 1.1);
          }
        } else {
          if (rage) {
            // Nộ C3: Giáp Vỏ Chuối -> Enemy đánh trúng bị stun ngược + đẩy lùi
            f.actionLockTimer = 0.2;
            f.bananaPeelArmorTimer = 4.5;
            this.playSfx('block');
            this.pool.spawnBurst(f.x, f.y - 44, 14, '#FDE047', 60, 190, 4, 8, 0.38, this.settings.graphicsQuality, 'ring', 0);
            this.pool.spawnFloatingText(f.x, f.y - 108, 'GIÁP VỎ CHUỐI (PHẢN CHOÁNG)!', '#FDE047', true, 1.18);
          } else {
            // C3 Thường: Hóa chuối xanh không tách vỏ 4s, khóa 2 chiêu còn lại nhưng giảm 70% DMG nhận vào
            f.actionLockTimer = 0.2;
            f.greenBananaTimer = 4.0;
            this.playSfx('block');
            this.pool.spawnBurst(f.x, f.y - 44, 12, '#4ADE80', 60, 180, 4, 7, 0.36, this.settings.graphicsQuality, 'ring', 0);
            this.pool.spawnFloatingText(f.x, f.y - 108, 'CHUỐI XANH (-70% DMG)!', '#4ADE80', true, 1.16);
          }
        }
        break;

      // 24. BÌNH TUBI (KẺ THÍCH NGHI LASER ĐỎ)
      case 'binh_tubi':
        if (slot === 0) {
          if (rage) {
            // Nộ C1: Bắn tia laser đỏ cả 2 bên theo chiều ngang
            f.actionLockTimer = 0.78;
            f.vx = 0;
            f.vy = Math.min(f.vy, 0);
            f.activeBeam = {
              timer: 0.78,
              maxTimer: 0.78,
              dir: f.facing,
              length: Math.max(2400, this.map.worldWidth),
              thickness: 44,
              damagePerSecond: 295 * (f.baseDamage / 47),
              tickAccum: 0.14,
              color: '#EF4444',
              skillId: 'binh_dual_laser',
              castId,
              startedAt: this.globalTime,
              mode: 'both',
            };
            this.playSfx('explosion');
            this.triggerShake(10, 0.32);
            this.pool.spawnBurst(f.x, f.y - 48, 16, '#EF4444', 90, 260, 4, 8, 0.36, this.settings.graphicsQuality, 'spark', 0);
            this.pool.spawnFloatingText(f.x, f.y - 110, 'LASER ĐỎ 2 BÊN!', '#EF4444', true, 1.22);
          } else {
            // C1 Thường: Nhảy lên cao, đồng thời phóng sóng xung kích dưới mặt đất full map!
            const surfaceY = this.getSupportSurfaceY(f.x, f.y - 10);
            f.vy = -f.jumpForce * 1.12;
            f.grounded = false;
            f.jumpsUsed = Math.max(1, f.jumpsUsed);
            f.binhJumpLaserReady = true;
            f.actionLockTimer = 0.14;
            f.squashX = 0.8;
            f.squashY = 1.26;
            this.playSfx('jump');
            this.playSfx('heavy');
            this.triggerShake(7, 0.18);
            this.pool.spawnBurst(f.x, surfaceY - 12, 16, '#EF4444', 90, 280, 4, 8, 0.4, this.settings.graphicsQuality, 'ring', 0);
            for (const dir of [-1, 1] as const) {
              this.pool.spawnProjectile({
                id: this.nextUid(`binh_sw_${dir > 0 ? 'r' : 'l'}`),
                ownerIndex: f.index,
                skillId: skill.id,
                castId,
                element: 'physical',
                x: f.x + dir * 24,
                y: surfaceY - 16,
                vx: dir * 1180,
                vy: 0,
                radius: 28,
                damage: dmg,
                knockbackX: dir * 320,
                knockbackY: -240,
                life: 2.6,
                maxLife: 2.6,
                color: '#EF4444',
                kind: 'shockwave',
                gravity: 0,
                bounces: 0,
                piercing: true,
                guardBreak: true,
                angle: dir === 1 ? 0 : Math.PI,
              });
            }
            this.pool.spawnFloatingText(f.x, f.y - 106, 'NHẢY XUNG KÍCH FULL MAP!', '#EF4444', true, 1.15);
          }
        } else if (slot === 1) {
          if (rage) {
            // Nộ C2: Phát nổ chính bản thân tầm rộng bao quát, sát thương rất lớn, mất 40% máu base
            f.actionLockTimer = 0.42;
            f.vx = 0;
            const baseCost = Math.round(f.def.stats.hp * 0.4);
            f.hp = Math.max(1, f.hp - baseCost);
            const boomRadius = 350;
            const boomDmg = dmg * 2.55;
            this.playSfx('explosion');
            this.triggerShake(15, 0.38);
            this.triggerFlash('#EF4444', 0.28);
            this.pool.spawnExplosion(f.x, f.y - 44, boomRadius * 0.9, '#EF4444', this.settings.graphicsQuality);
            this.pool.spawnBurst(f.x, f.y - 44, 28, '#FCA5A5', 140, 480, 5, 11, 0.55, this.settings.graphicsQuality, 'ring', 0);
            this.breakPlatformsNear(f.x, f.y - 44, 280, f);
            for (const enemy of this.getEnemies(f, true)) {
              if (enemy.hp <= 0) continue;
              const dist = Math.hypot(enemy.x - f.x, (enemy.y - enemy.height * 0.5) - (f.y - 44));
              if (dist <= boomRadius) {
                const kbDir = enemy.x >= f.x ? 1 : -1;
                this.applyDamage(
                  f,
                  enemy,
                  boomDmg,
                  'binh_self_boom',
                  'explosive',
                  kbDir * 520,
                  -380,
                  true,
                  1.0,
                  true,
                  false,
                  castId
                );
              }
            }
            for (const m of this.minions) {
              if (this.isEnemyMinion(f, m) && m.hp > 0) {
                const dist = Math.hypot(m.x - f.x, (m.y - 26) - (f.y - 44));
                if (dist <= boomRadius) {
                  const kbDir = m.x >= f.x ? 1 : -1;
                  this.applyDamageToMinion(f, m, boomDmg, 'explosive', kbDir * 520, -380, 1.0, true);
                }
              }
            }
            this.pool.spawnFloatingText(f.x, f.y - 112, `TỰ HỦY DIỆT! -${baseCost} HP`, '#EF4444', true, 1.28);
          } else {
            // C2 Thường: Bắn tia laser đỏ tới cuối map (nếu kết hợp sau C1 trên không -> bắn laser xuống enemy auto-aim!)
            const isAerialCombo = !f.grounded && f.binhJumpLaserReady;
            f.binhJumpLaserReady = false;
            if (isAerialCombo) {
              const startX = f.x;
              const startY = f.y - f.height * 0.54;
              const targetX = opp.x;
              const targetY = opp.y - opp.height * 0.45;
              const aimAngle = Math.atan2(targetY - startY, targetX - startX);
              f.facing = opp.x >= f.x ? 1 : -1;
              f.actionLockTimer = 0.64;
              f.vx *= 0.2;
              f.vy = Math.min(f.vy, 35);
              f.activeBeam = {
                timer: 0.64,
                maxTimer: 0.64,
                dir: f.facing,
                length: Math.max(2400, this.map.worldWidth),
                thickness: 40,
                damagePerSecond: 315 * (f.baseDamage / 47),
                tickAccum: 0.14,
                color: '#EF4444',
                skillId: 'binh_aim_laser',
                castId,
                startedAt: this.globalTime,
                mode: 'aimed',
                aimAngle,
              };
              this.playSfx('explosion');
              this.triggerShake(9, 0.24);
              this.pool.spawnBurst(f.x, startY, 12, '#EF4444', 60, 180, 3, 7, 0.28, this.settings.graphicsQuality, 'spark', 0);
              this.pool.spawnFloatingText(f.x, f.y - 108, 'LASER ĐỎ AUTO-AIM!', '#EF4444', true, 1.2);
            } else {
              f.actionLockTimer = 0.64;
              f.vx = 0;
              f.activeBeam = {
                timer: 0.64,
                maxTimer: 0.64,
                dir: f.facing,
                length: Math.max(2600, this.map.worldWidth + 200),
                thickness: 38,
                damagePerSecond: 285 * (f.baseDamage / 47),
                tickAccum: 0.14,
                color: '#EF4444',
                skillId: 'binh_red_laser',
                castId,
                startedAt: this.globalTime,
                mode: 'single',
              };
              this.playSfx('explosion');
              this.triggerShake(8, 0.24);
              this.pool.spawnBurst(f.x + f.facing * 24, f.y - 48, 12, '#EF4444', 60, 180, 3, 7, 0.28, this.settings.graphicsQuality, 'spark', 0);
              this.pool.spawnFloatingText(f.x, f.y - 106, 'TIA LASER ĐỎ!', '#EF4444', true, 1.15);
            }
          }
        } else {
          if (rage) {
            // Nộ C3: Khiến đối phương dính hiệu ứng Ngủ nhưng KHÔNG hồi máu
            f.actionLockTimer = 0.32;
            this.playSfx('adapt');
            this.pool.spawnBurst(f.x + f.facing * 24, f.y - 48, 14, '#A855F7', 60, 200, 4, 8, 0.38, this.settings.graphicsQuality, 'ring', 0);
            this.pool.spawnProjectile({
              id: this.nextUid('binh_sleep'),
              ownerIndex: f.index,
              skillId: skill.id,
              castId,
              element: 'shadow',
              x: f.x + f.facing * 18,
              y: f.y - 46,
              vx: f.facing * 980,
              vy: 0,
              radius: 36,
              damage: dmg * 0.55,
              knockbackX: f.facing * 80,
              knockbackY: 0,
              life: 1.4,
              maxLife: 1.4,
              color: '#A855F7',
              kind: 'binh_sleep_wave',
              gravity: 0,
              bounces: 0,
              piercing: true,
              guardBreak: true,
              sleepDuration: 3.2,
              sleepNoHeal: true,
              angle: f.facing === 1 ? 0 : Math.PI,
            });
            this.pool.spawnFloatingText(f.x, f.y - 108, 'ÁM NHÃN NGỦ SAY (KHÔNG HỒI)!', '#C084FC', true, 1.18);
          } else {
            // C3 Thường: Tàng hình, xuất hiện đằng sau và đẩy lùi gây choáng
            f.invisTimer = 0.28;
            f.invulnTimer = Math.max(f.invulnTimer, 0.28);
            f.binhAmbushTimer = 0.22;
            f.binhAmbushCastId = castId;
            f.actionLockTimer = 0.26;
            this.playSfx('dash');
            this.pool.spawnBurst(f.x, f.y - 42, 12, '#38BDF8', 70, 210, 3, 7, 0.34, this.settings.graphicsQuality, 'smoke', 0);
            this.pool.spawnFloatingText(f.x, f.y - 102, 'ẨN THÂN...', '#38BDF8', true, 1.08);
          }
        }
        break;

      // 23. CHOU (Quỷ Nguyệt Trảm · Dạng Quái Vật — x1.25 ALL skill damage)
      case 'chou': {
        const chouDmg = dmg * 1.25;
        if (slot === 0) {
          // C1: Nguyệt Trảm - 3 nhát trảm trắng kèm vòng mặt trăng mini bay cùng trên mỗi nhát
          f.actionLockTimer = 0.24;
          this.playSfx('slash');
          this.pool.spawnSlashTrail(f.x + f.facing * 48, f.y - 48, -0.2, rage ? 105 : 78, '#F8FAFC');
          for (let i = 0; i < 3; i++) {
            const offset = i - 1;
            const ang = offset * 0.06;
            const spd = (rage ? 880 : 760) + i * 75;
            this.pool.spawnProjectile({
              id: this.nextUid(`chouc1_${i}`),
              ownerIndex: f.index,
              skillId: skill.id,
              castId,
              element: 'shadow',
              x: f.x + f.facing * (34 + i * 16),
              y: f.y - 48 + offset * 15,
              vx: Math.cos(ang) * f.facing * spd,
              vy: Math.sin(ang) * spd,
              radius: rage ? 30 : 22,
              damage: chouDmg * (rage ? 0.44 : 0.36),
              knockbackX: f.facing * (rage ? 260 : 195),
              knockbackY: -135,
              life: 1.35,
              maxLife: 1.35,
              color: '#F8FAFC',
              kind: 'chou_crescent',
              gravity: 0,
              bounces: 0,
              piercing: true,
              guardBreak: rage,
              miniMoonCount: rage ? 5 : 3,
              wavePhase: i * 1.1,
              angle: f.facing === 1 ? ang : Math.PI - ang,
            });
          }
          this.pool.spawnFloatingText(f.x, f.y - 102, rage ? 'NGUYỆT TRẢM (QUÁI VẬT)!' : 'NGUYỆT TRẢM!', '#F8FAFC', true, 1.12);
        } else if (slot === 1) {
          // C2: Thường Dạ Cô Nguyệt Vô Gian (16 trảm bắn ra 8 phía + 32 nhát trăng khuyết mini bay không quy tắc)
          f.actionLockTimer = 0.3;
          f.invulnTimer = Math.max(f.invulnTimer, 0.22);
          this.playSfx('slash');
          this.triggerShake(7, 0.2);
          const cx = f.x;
          const cy = f.y - 48;
          // 16 nhát trảm bắn ra 8 hướng (2 lớp mỗi hướng)
          for (let d = 0; d < 8; d++) {
            const ang = d * (Math.PI / 4);
            for (let k = 0; k < 2; k++) {
              const spd = (rage ? 740 : 620) + k * 145;
              this.pool.spawnProjectile({
                id: this.nextUid(`chou8_${d}_${k}`),
                ownerIndex: f.index,
                skillId: skill.id,
                castId,
                element: 'shadow',
                x: cx + Math.cos(ang) * (20 + k * 14),
                y: cy + Math.sin(ang) * (20 + k * 14),
                vx: Math.cos(ang) * spd,
                vy: Math.sin(ang) * spd,
                radius: rage ? 23 : 18,
                damage: chouDmg * (rage ? 0.16 : 0.13),
                knockbackX: Math.cos(ang) * 210,
                knockbackY: Math.min(-90, Math.sin(ang) * 180),
                life: 0.95,
                maxLife: 0.95,
                color: '#F8FAFC',
                kind: 'chou_crescent',
                gravity: 0,
                bounces: 0,
                piercing: true,
                guardBreak: rage,
                miniMoonCount: 2,
                wavePhase: d * 0.7 + k,
                angle: ang,
              });
            }
          }
          // 32 nhát trăng khuyết mini bay không quy tắc
          for (let m = 0; m < 32; m++) {
            const baseAng = (m / 32) * Math.PI * 2;
            const irregularAng = baseAng + (Math.random() - 0.5) * 0.55;
            const spd = 340 + Math.random() * 440;
            this.pool.spawnProjectile({
              id: this.nextUid(`choumini_${m}`),
              ownerIndex: f.index,
              skillId: skill.id,
              castId,
              element: 'shadow',
              x: cx + (Math.random() - 0.5) * 32,
              y: cy + (Math.random() - 0.5) * 32,
              vx: Math.cos(irregularAng) * spd,
              vy: Math.sin(irregularAng) * spd,
              radius: rage ? 11 : 8,
              damage: chouDmg * (rage ? 0.08 : 0.065),
              knockbackX: Math.cos(irregularAng) * 120,
              knockbackY: -80,
              life: 1.05,
              maxLife: 1.05,
              color: m % 2 === 0 ? '#FEF08A' : '#F8FAFC',
              kind: 'chou_mini_moon',
              gravity: 0,
              bounces: 0,
              piercing: false,
              wavePhase: Math.random() * Math.PI * 2,
              waveAmp: 190 + Math.random() * 140,
              angle: irregularAng,
            });
          }
          this.pool.spawnBurst(cx, cy, 20, '#F8FAFC', 90, 290, 3, 7, 0.38, this.settings.graphicsQuality, 'spark', 0);
          this.pool.spawnFloatingText(f.x, f.y - 110, 'THƯỜNG DẠ CÔ NGUYỆT VÔ GIAN!', '#F8FAFC', true, 1.18);
        } else {
          // C3: Vạn Nguyệt Trảm (càn quét trảm kiếm dài + loạt trảm nguyệt liên hoàn)
          f.actionLockTimer = 0.34;
          f.vx = f.facing * (rage ? 560 : 420);
          this.playSfx('crit');
          this.triggerShake(10, 0.28);
          this.pool.spawnSlashTrail(f.x + f.facing * (rage ? 95 : 68), f.y - 48, 0.2, rage ? 145 : 102, '#F8FAFC');
          this.pool.spawnSlashTrail(f.x + f.facing * (rage ? 95 : 68), f.y - 48, -0.35, rage ? 135 : 95, '#C084FC');
          f.activeHitbox = {
            active: true,
            offsetX: f.facing * (rage ? 96 : 70),
            offsetY: -50,
            w: rage ? 235 : 175,
            h: 120,
            damage: chouDmg * 0.68,
            knockbackX: f.facing * (rage ? 420 : 320),
            knockbackY: -390,
            isLauncher: true,
            isHeavy: true,
            forceCrit: true,
            guardBreak: rage,
            stunDuration: rage ? 0.65 : 0.35,
            skillId: skill.id,
            element: 'shadow',
            hitDelivered: false,
            castId,
          };
          for (let i = 0; i < 5; i++) {
            const spread = i - 2;
            const ang = spread * 0.09;
            const spd = (rage ? 880 : 750) + (i % 2) * 85;
            this.pool.spawnProjectile({
              id: this.nextUid(`chouv_${i}`),
              ownerIndex: f.index,
              skillId: skill.id,
              castId,
              element: 'shadow',
              x: f.x + f.facing * (44 + i * 14),
              y: f.y - 52 + spread * 14,
              vx: Math.cos(ang) * f.facing * spd,
              vy: Math.sin(ang) * spd,
              radius: rage ? 32 : 24,
              damage: chouDmg * (rage ? 0.34 : 0.26),
              knockbackX: f.facing * 280,
              knockbackY: -180,
              life: 1.35,
              maxLife: 1.35,
              color: '#F8FAFC',
              kind: 'chou_crescent',
              gravity: 0,
              bounces: 0,
              piercing: true,
              guardBreak: rage,
              miniMoonCount: rage ? 4 : 2,
              wavePhase: i * 0.8,
              angle: f.facing === 1 ? ang : Math.PI - ang,
            });
          }
          this.pool.spawnFloatingText(f.x, f.y - 110, 'VẠN NGUYỆT TRẢM!', '#F8FAFC', true, 1.24);
        }
        break;
      }

      // 24. SON GOKU (Chiến Binh Saiyan · Nộ Khỉ Đột x3)
      case 'goku':
        if (rage) {
          if (slot === 0) {
            // Nộ C1: Khỉ Đột nhảy lên trời rồi đập xuống đất!
            f.gokuSlamKind = 'leap_slam';
            f.gokuSlamTimer = 1.15;
            f.gokuSlamTriggered = false;
            f.gokuSlamCastId = castId;
            f.vy = -960;
            f.grounded = false;
            f.vx = (opp.x >= f.x ? 1 : -1) * 260;
            f.facing = opp.x >= f.x ? 1 : -1;
            f.invulnTimer = Math.max(f.invulnTimer, 0.55);
            this.playSfx('jump');
            this.pool.spawnBurst(f.x, f.y - 20, 14, '#F97316', 90, 260, 4, 9, 0.36, this.settings.graphicsQuality, 'smoke', 0);
          } else if (slot === 1) {
            // Nộ C2: Cầm Platform ném thẳng vào đối thủ!
            f.actionLockTimer = 0.28;
            let bestIdx = -1;
            let bestDist = Infinity;
            let throwX = f.x + f.facing * 60;
            let throwY = f.y - 160;
            for (let pi = 0; pi < this.map.platforms.length; pi++) {
              if ((this.platformBrokenTimers[pi] || 0) > 0) continue;
              const plat = this.map.platforms[pi];
              const px = getPlatformDynamicX(plat, this.globalTime) + plat.w * 0.5;
              const d = Math.hypot(px - f.x, plat.y - (f.y - 100));
              if (d < bestDist) {
                bestDist = d;
                bestIdx = pi;
              }
            }
            if (bestIdx >= 0) {
              const plat = this.map.platforms[bestIdx];
              const px = getPlatformDynamicX(plat, this.globalTime) + plat.w * 0.5;
              this.platformBrokenTimers[bestIdx] = 10;
              f.platformsBroken += 1;
              this.pool.spawnBurst(px, plat.y, 12, '#94A3B8', 80, 240, 4, 8, 0.38, this.settings.graphicsQuality, 'smoke', 120);
            }
            throwX = f.x + f.facing * 52;
            throwY = f.y - 185;
            const dx = opp.x - throwX;
            const dy = (opp.y - 46) - throwY;
            const dist = Math.max(16, Math.hypot(dx, dy));
            const spd = 850;
            this.playSfx('heavy');
            this.triggerShake(8, 0.2);
            this.pool.spawnProjectile({
              id: this.nextUid('goku_plat'),
              ownerIndex: f.index,
              skillId: skill.id,
              castId,
              element: 'physical',
              x: throwX,
              y: throwY,
              vx: (dx / dist) * spd,
              vy: (dy / dist) * spd - 65,
              radius: 46,
              damage: dmg * 1.22,
              knockbackX: Math.sign(dx || f.facing) * 460,
              knockbackY: -320,
              life: 1.6,
              maxLife: 1.6,
              color: this.map.accentColor,
              kind: 'goku_platform',
              gravity: 210,
              bounces: 0,
              piercing: false,
              guardBreak: true,
              stunDuration: 1.05,
              explodeRadius: 125,
              breaksPlatforms: true,
              angle: 0,
            });
            this.pool.spawnFloatingText(
              f.x,
              f.y - 285,
              bestIdx >= 0 ? 'NHỔ PLATFORM NÉM!' : 'NÉM ĐÁ KHỔNG LỒ!',
              '#F97316',
              true,
              1.25
            );
          } else {
            // Nộ C3: Lao tới đập xuống!
            f.gokuSlamKind = 'rush_slam';
            f.gokuSlamTimer = 0.34;
            f.gokuSlamTriggered = false;
            f.gokuSlamCastId = castId;
            f.facing = opp.x >= f.x ? 1 : -1;
            f.invulnTimer = Math.max(f.invulnTimer, 0.34);
            this.playSfx('dash');
          }
        } else {
          if (slot === 0) {
            // C1 Thường: Tốc biến ra đằng sau đấm (Phá Block!)
            f.actionLockTimer = 0.24;
            const botBlind =
              (this.config.mode === 'vs_bot' || this.config.mode === 'boss') &&
              f.index === 1 &&
              opp.invisTimer > 0;
            if (!botBlind) {
              f.x = Math.max(52, Math.min(this.map.worldWidth - 52, opp.x - opp.facing * 58));
              f.y = opp.y;
              f.vx = 0;
              f.vy = 0;
              f.facing = opp.x >= f.x ? 1 : -1;
            }
            this.playSfx('teleport');
            this.pool.spawnBurst(f.x, f.y - 44, 10, '#FB923C', 60, 200, 3, 6, 0.28, this.settings.graphicsQuality, 'spark', 0);
            f.activeHitbox = {
              active: true,
              offsetX: f.facing * 44,
              offsetY: -46,
              w: 110,
              h: 84,
              damage: dmg,
              knockbackX: f.facing * 310,
              knockbackY: -180,
              isLauncher: false,
              isHeavy: true,
              guardBreak: true,
              skillId: skill.id,
              element: 'physical',
              hitDelivered: false,
              castId,
            };
            this.pool.spawnFloatingText(f.x, f.y - 102, 'TỐC BIẾN ĐẤM (PHÁ BLOCK)!', '#FB923C', true, 1.12);
          } else if (slot === 1) {
            // C2 Thường: Kamehameha (gây Stun!)
            f.actionLockTimer = 0.28;
            this.playSfx('electric');
            this.triggerShake(7, 0.2);
            this.pool.spawnProjectile({
              id: this.nextUid('kameha'),
              ownerIndex: f.index,
              skillId: skill.id,
              castId,
              element: 'electric',
              x: f.x + f.facing * 38,
              y: f.y - 48,
              vx: f.facing * 920,
              vy: 0,
              radius: 26,
              damage: dmg,
              knockbackX: f.facing * 380,
              knockbackY: -220,
              life: 1.25,
              maxLife: 1.25,
              color: '#38BDF8',
              kind: 'goku_kameha',
              gravity: 0,
              bounces: 0,
              piercing: false,
              stunDuration: 1.15,
              explodeRadius: 85,
              angle: f.facing === 1 ? 0 : Math.PI,
            });
            this.pool.spawnFloatingText(f.x, f.y - 104, 'KAMEHAMEHA!', '#38BDF8', true, 1.16);
          } else {
            // C3 Thường: Tốc biến trước -> sau hất lên trời -> trên trời đập xuống đất (Stun full quá trình!)
            f.gokuComboTimer = 0.72;
            f.gokuComboTick = 0;
            f.gokuComboStep = 0;
            f.gokuComboCastId = castId;
            f.invulnTimer = Math.max(f.invulnTimer, 0.55);
            this.playSfx('teleport');
          }
        }
        break;

      // 25. RYU (Ishigori Ryu · Jujutsu Kaisen · Overheat Kit)
      case 'ryu': {
        if (slot === 0) {
          this.fireRyuGraniteBlast(f, false);
        } else if (slot === 1) {
          // Unsatisfied: teleport behind -> 2 punches -> uppercut launch -> jump lightning punch (1.0s anim/lock, 300 total dmg, full stun, 10s CD, guard break)
          f.skillCooldowns[1] = RYU_CONSTANTS.UNSATISFIED_COOLDOWN;
          f.ryuUnsatisfiedTimer = RYU_CONSTANTS.UNSATISFIED_ANIM_SEC;
          f.ryuUnsatisfiedTick = 0;
          f.ryuUnsatisfiedStep = 0;
          f.ryuUnsatisfiedCastId = castId;
          f.actionLockTimer = RYU_CONSTANTS.UNSATISFIED_ANIM_SEC;
          f.vx = 0;
          this.playSfx('teleport');
        } else {
          // Appetizer: 3 vertical Granite Blast beams upward, 39 dmg each, 8s CD, blockable, +30% heat
          f.skillCooldowns[2] = RYU_CONSTANTS.APPETIZER_COOLDOWN;
          f.ryuAppetizerRemaining = RYU_CONSTANTS.APPETIZER_BEAM_COUNT;
          f.ryuAppetizerTimer = 0;
          f.ryuAppetizerCastId = castId;
          f.actionLockTimer = RYU_CONSTANTS.APPETIZER_ANIM_SEC;
          f.vx = 0;
          const rs = this.readRyuState(f);
          const heatRes = addRyuHeat(rs, RYU_CONSTANTS.APPETIZER_HEAT);
          this.writeRyuState(f, rs);
          if (heatRes.triggeredOverheat) {
            this.pool.spawnFloatingText(f.x, f.y - 118, 'QUÁ NHIỆT 100%! NHẢY x2 + ĐÁNH ĐỂ CHẢI TÓC', '#F43F5E', true, 1.12);
          }
        }
        break;
      }

      // 26. HAKARI (Kinji Hakari · Jujutsu Kaisen · Idle Death Gamble)
      case 'hakari': {
        const dmgMult = extraMult * (f.baseDamage / 47);
        if (slot === 0) {
          if (f.isRageActive) {
            // Rage C1: Đấm nén nguyền lực (light green aura punch, knockback launch, guard break, stun)
            f.skillCooldowns[0] = HAKARI_CONSTANTS.RAGE_PUNCH_COOLDOWN * f.cdrFactor;
            f.hakariPunchFxTimer = HAKARI_CONSTANTS.RAGE_PUNCH_FX_SEC;
            f.actionLockTimer = 0.28;
            f.vx = f.facing * 260;
            this.playSfx('heavy');
            this.triggerShake(9, 0.22);
            const reach = HAKARI_CONSTANTS.RAGE_PUNCH_REACH;
            this.pool.spawnBurst(f.x + f.facing * 52, f.y - 48, 18, '#86EFAC', 80, 260, 4, 8, 0.36, this.settings.graphicsQuality, 'spark', 0);
            this.pool.spawnSlashTrail(f.x + f.facing * 64, f.y - 48, f.facing === 1 ? 0 : Math.PI, 86, '#4ADE80');
            this.pool.spawnFloatingText(f.x, f.y - 114, 'ĐẤM NÉN NGUYỀN LỰC!', '#86EFAC', true, 1.18);
            f.activeHitbox = {
              active: true,
              offsetX: f.facing * (reach * 0.55),
              offsetY: -48,
              w: reach,
              h: 88,
              damage: HAKARI_CONSTANTS.RAGE_PUNCH_DAMAGE * dmgMult,
              knockbackX: f.facing * HAKARI_CONSTANTS.RAGE_PUNCH_KB_X,
              knockbackY: HAKARI_CONSTANTS.RAGE_PUNCH_KB_Y,
              isLauncher: true,
              isHeavy: true,
              skillId: 'hakari_compressed_punch',
              element: 'physical',
              hitDelivered: false,
              stunDuration: HAKARI_CONSTANTS.RAGE_PUNCH_STUN_SEC,
              guardBreak: true,
              castId,
            };
          } else {
            // Normal C1: Shutter Doors (2s defense; melee knocks back attacker, projectile shatters door only)
            f.skillCooldowns[0] = HAKARI_CONSTANTS.SHUTTER_COOLDOWN * f.cdrFactor;
            f.hakariShutterTimer = HAKARI_CONSTANTS.SHUTTER_DURATION_SEC;
            f.actionLockTimer = 0.18;
            this.playSfx('block');
            this.pool.spawnBurst(f.x, f.y - 48, 10, '#94A3B8', 40, 140, 3, 6, 0.3, this.settings.graphicsQuality, 'shard', 140);
            this.pool.spawnFloatingText(f.x, f.y - 110, 'SHUTTER DOORS!', '#4ADE80', true, 1.1);
          }
        } else if (slot === 1) {
          if (f.isRageActive) {
            // Rage C2: Đá phải mạnh (guard break + stun; on hit spawns 2 shutters behind target, leaps & kicks through them launching toward enemy's facing dir)
            f.skillCooldowns[1] = HAKARI_CONSTANTS.RAGE_KICK_COOLDOWN * f.cdrFactor;
            f.actionLockTimer = 0.28;
            f.vx = f.facing * 320;
            this.playSfx('heavy');
            const enemies = this.getEnemies(f, true).filter(
              (e) =>
                e.hp > 0 &&
                e.megumiShadowTimer <= 0 &&
                Math.abs(e.x - (f.x + f.facing * 75)) <= HAKARI_CONSTANTS.RAGE_KICK_REACH * 0.65 &&
                Math.abs(e.y - f.y) < 105
            );
            const hitTarget = enemies.sort((a, b) => Math.abs(a.x - f.x) - Math.abs(b.x - f.x))[0];
            this.pool.spawnSlashTrail(f.x + f.facing * 58, f.y - 46, f.facing === 1 ? 0 : Math.PI, 82, '#86EFAC');
            if (hitTarget) {
              f.hakariKickTimer = HAKARI_CONSTANTS.RAGE_KICK_ANIM_SEC;
              f.hakariKickStep = 0;
              f.hakariKickTargetIdx = hitTarget.index;
              f.hakariKickCastId = castId;
              f.actionLockTimer = HAKARI_CONSTANTS.RAGE_KICK_ANIM_SEC;
              f.vx = 0;
              // Two shutters appear behind the enemy blocking their path!
              const behindDir = (f.x <= hitTarget.x ? 1 : -1) as 1 | -1;
              hitTarget.hakariClampTimer = 0.95;
              hitTarget.hakariClampBehindDir = behindDir;
              hitTarget.isBlocking = false;
              hitTarget.stunTimer = Math.max(hitTarget.stunTimer, 1.0);
              hitTarget.vx = 0;
              this.triggerShake(7, 0.16);
              this.pool.spawnBurst(hitTarget.x + behindDir * 36, hitTarget.y - 46, 14, '#86EFAC', 60, 200, 3, 7, 0.32, this.settings.graphicsQuality, 'spark', 0);
              this.pool.spawnFloatingText(hitTarget.x, hitTarget.y - 112, 'ĐÁ PHẢI MẠNH! CHẶN CỬA CHỚP!', '#4ADE80', true, 1.15);
              this.applyDamage(
                f,
                hitTarget,
                HAKARI_CONSTANTS.RAGE_KICK_DAMAGE_HIT1 * dmgMult,
                'hakari_heavy_kick',
                'physical',
                0,
                -40,
                false,
                1.0,
                true,
                false,
                castId
              );
            } else {
              this.pool.spawnFloatingText(f.x, f.y - 102, 'TRƯỢT ĐÁ!', '#94A3B8', false, 0.95);
            }
          } else {
            // Normal C2: Steel Ball (15% map distance limit including bounces; <=5% launches away; >5% short stun; blockable)
            f.skillCooldowns[1] = HAKARI_CONSTANTS.STEEL_BALL_COOLDOWN * f.cdrFactor;
            f.actionLockTimer = 0.16;
            const maxDist = Math.max(120, this.map.worldWidth * HAKARI_CONSTANTS.STEEL_BALL_MAX_DIST_RATIO);
            const closeDist = this.map.worldWidth * HAKARI_CONSTANTS.STEEL_BALL_CLOSE_RATIO;
            const spd = HAKARI_CONSTANTS.STEEL_BALL_SPEED;
            this.playSfx('dash');
            this.pool.spawnBurst(f.x + f.facing * 32, f.y - 48, 8, '#CBD5E1', 50, 150, 2.5, 5, 0.2, this.settings.graphicsQuality, 'spark', 0);
            this.pool.spawnProjectile({
              id: this.nextUid('hakari_sb'),
              ownerIndex: f.index,
              skillId: 'hakari_steel_ball',
              castId,
              element: 'physical',
              x: f.x + f.facing * 32,
              y: f.y - 50,
              vx: f.facing * spd,
              vy: 0,
              radius: HAKARI_CONSTANTS.STEEL_BALL_RADIUS,
              damage: HAKARI_CONSTANTS.STEEL_BALL_DAMAGE * dmgMult,
              knockbackX: f.facing * HAKARI_CONSTANTS.STEEL_BALL_FAR_KB_X,
              knockbackY: HAKARI_CONSTANTS.STEEL_BALL_FAR_KB_Y,
              life: 1.5,
              maxLife: 1.5,
              color: '#CBD5E1',
              kind: 'hakari_steel_ball',
              gravity: 260,
              bounces: 4,
              piercing: false,
              angle: 0,
              stunDuration: HAKARI_CONSTANTS.STEEL_BALL_STUN_SEC,
              guardBreak: false,
              originX: f.x + f.facing * 32,
              traveledDist: 0,
              maxDistance: maxDist,
              closeKnockbackDist: closeDist,
            });
          }
        } else {
          if (f.isRageActive) {
            // Rage C3: Jackpot Regen (50 HP/s for 8s; only unlockable when HP <= 10%)
            if (f.hp > f.maxHp * HAKARI_CONSTANTS.JACKPOT_HP_LOCK_RATIO) {
              return;
            }
            f.skillCooldowns[2] = HAKARI_CONSTANTS.JACKPOT_COOLDOWN * f.cdrFactor;
            f.hakariJackpotTimer = HAKARI_CONSTANTS.JACKPOT_DURATION_SEC;
            f.actionLockTimer = 0.2;
            this.playSfx('heal');
            this.triggerShake(8, 0.25);
            this.triggerFlash('#4ADE80', 0.28);
            this.pool.spawnBurst(f.x, f.y - 46, 26, '#86EFAC', 80, 280, 4, 8, 0.55, this.settings.graphicsQuality, 'circle', -60);
            this.pool.spawnFloatingText(f.x, f.y - 120, 'JACKPOT! +50 HP/s (8s)!', '#4ADE80', true, 1.32);
          } else {
            // Normal C3: Shutters Pachinko (clamps enemy from up to 25% map width, roots/stuns briefly, switches Hakari to 3rd basic hit, blockable)
            f.skillCooldowns[2] = HAKARI_CONSTANTS.PACHINKO_COOLDOWN * f.cdrFactor;
            f.actionLockTimer = 0.24;
            const maxRange = this.map.worldWidth * HAKARI_CONSTANTS.PACHINKO_RANGE_RATIO;
            const candidates = this.getEnemies(f, true).filter(
              (e) => e.hp > 0 && e.megumiShadowTimer <= 0 && Math.abs(e.x - f.x) <= maxRange && Math.abs(e.y - f.y) < 180
            );
            const target = candidates.sort((a, b) => Math.abs(a.x - f.x) - Math.abs(b.x - f.x))[0];
            // Switch Hakari to 3rd basic attack!
            f.attackStep = 2;
            f.attackResetTimer = 2.0;
            this.playSfx('heavy');
            if (target) {
              f.facing = target.x >= f.x ? 1 : -1;
              target.hakariClampTimer = HAKARI_CONSTANTS.PACHINKO_ROOT_SEC;
              target.hakariClampBehindDir = 0; // Both sides clamped!
              this.triggerShake(6, 0.16);
              this.pool.spawnBurst(target.x, target.y - 48, 16, '#86EFAC', 60, 190, 3, 7, 0.36, this.settings.graphicsQuality, 'shard', 180);
              this.pool.spawnFloatingText(target.x, target.y - 114, 'SHUTTERS PACHINKO! (ĐÒN 3 SẴN SÀNG)', '#86EFAC', true, 1.08);
              const prevHp = target.hp;
              const wasBlocking = target.isBlocking;
              this.applyDamage(
                f,
                target,
                HAKARI_CONSTANTS.PACHINKO_DAMAGE * dmgMult,
                'hakari_shutter_pachinko',
                'chaos',
                0,
                0,
                false,
                HAKARI_CONSTANTS.PACHINKO_STUN_SEC,
                false, // Blockable!
                false,
                castId
              );
              if (!wasBlocking && target.hp <= prevHp && target.def.id !== 'steve') {
                target.rootTimer = Math.max(target.rootTimer, HAKARI_CONSTANTS.PACHINKO_ROOT_SEC);
                target.vx = 0;
              }
            } else {
              const previewX = Math.max(48, Math.min(this.map.worldWidth - 48, f.x + f.facing * Math.min(maxRange, 220)));
              this.pool.spawnBurst(previewX, f.y - 48, 12, '#94A3B8', 45, 160, 3, 6, 0.3, this.settings.graphicsQuality, 'shard', 160);
              this.pool.spawnFloatingText(previewX, f.y - 102, 'TRƯỢT TẦM! (ĐÒN 3 SẴN SÀNG)', '#94A3B8', false, 0.96);
            }
          }
        }
        break;
      }

      // 27. LUFFY (Monkey D. Luffy · Rubber / Gear 4 / Gear 5)
      case 'luffy': {
        const dmgMult = extraMult * (f.baseDamage / 48);
        const nearestEnemy = this.getEnemies(f, true)
          .filter((e) => e.hp > 0 && e.megumiShadowTimer <= 0)
          .sort((a, b) => Math.abs(a.x - f.x) - Math.abs(b.x - f.x))[0];

        if (slot === 0) {
          if (f.isRageActive) {
            // Rage C1: Jump into sky -> wait 1.0s -> lightning strikes Luffy -> catches & throws auto-aim lightning bolt (guardBreak)
            f.skillCooldowns[0] = 5.2 * f.cdrFactor;
            f.luffyBoltCatchTimer = 1.5;
            f.luffyBoltStep = 0;
            f.luffyBoltTargetIdx = nearestEnemy ? nearestEnemy.index : -1;
            f.luffyBoltCastId = castId;
            f.actionLockTimer = 1.5;
            f.vy = -640;
            f.vx = 0;
            f.grounded = false;
            this.playSfx('jump');
            this.pool.spawnFloatingText(f.x, f.y - 118, 'GOMU NO KAMINARI!', '#FEF08A', true, 1.2);
          } else {
            // Normal C1: Gomu Gomu Rocket (auto-aim stretch arm latches onto enemy, pulls body to slam them: guardBreak + stun)
            f.skillCooldowns[0] = 5.4 * f.cdrFactor;
            f.actionLockTimer = 0.34;
            this.playSfx('dash');
            if (nearestEnemy) {
              f.facing = nearestEnemy.x >= f.x ? 1 : -1;
              f.luffyStretchTimer = 0.38;
              f.luffyStretchTargetX = nearestEnemy.x;
              f.luffyStretchTargetY = nearestEnemy.y - 46;
              // Pull Luffy directly into opponent!
              const destX = Math.max(
                48,
                Math.min(this.map.worldWidth - 48, nearestEnemy.x - f.facing * 42)
              );
              this.pool.spawnBurst(f.x, f.y - 46, 12, '#EF4444', 60, 210, 3, 7, 0.28, this.settings.graphicsQuality, 'spark', 0);
              f.x = destX;
              f.y = nearestEnemy.y;
              f.vx = f.facing * 180;
              this.triggerShake(8, 0.2);
              this.playSfx('heavy');
              this.pool.spawnFloatingText(nearestEnemy.x, nearestEnemy.y - 112, 'GOMU ROCKET!', '#EF4444', true, 1.15);
              this.applyDamage(
                f,
                nearestEnemy,
                96 * dmgMult,
                'luffy_gomu_rocket',
                'physical',
                f.facing * 420,
                -220,
                false,
                0.95,
                true,
                false,
                castId
              );
            } else {
              f.luffyStretchTimer = 0.3;
              f.luffyStretchTargetX = Math.max(48, Math.min(this.map.worldWidth - 48, f.x + f.facing * 320));
              f.luffyStretchTargetY = f.y - 46;
              f.vx = f.facing * 520;
              this.pool.spawnFloatingText(f.x, f.y - 102, 'GOMU ROCKET!', '#EF4444', false, 1.0);
            }
          }
        } else if (slot === 1) {
          if (f.isRageActive) {
            // Rage C2: Giant inflated fist dash punch (guardBreak!)
            f.skillCooldowns[1] = 5.8 * f.cdrFactor;
            f.luffyGiantPunchTimer = 0.44;
            f.actionLockTimer = 0.36;
            if (nearestEnemy && Math.abs(nearestEnemy.x - f.x) < 620) {
              f.facing = nearestEnemy.x >= f.x ? 1 : -1;
            }
            f.vx = f.facing * 760;
            this.playSfx('heavy');
            this.triggerShake(11, 0.26);
            this.pool.spawnBurst(f.x + f.facing * 58, f.y - 48, 22, '#FACC15', 90, 290, 4, 9, 0.38, this.settings.graphicsQuality, 'spark', 0);
            this.pool.spawnFloatingText(f.x, f.y - 122, 'BAJRANG PUNCH!', '#FEF08A', true, 1.28);
            f.activeHitbox = {
              active: true,
              offsetX: f.facing * 92,
              offsetY: -50,
              w: 165,
              h: 112,
              damage: 206.25 * dmgMult,
              knockbackX: f.facing * 740,
              knockbackY: -290,
              isLauncher: true,
              isHeavy: true,
              skillId: 'luffy_giant_punch',
              element: 'physical',
              hitDelivered: false,
              stunDuration: 0.9,
              guardBreak: true,
              castId,
            };
          } else {
            // Normal C2: Dash behind enemy + rapid punch barrage + knockback (guardBreak + stun)
            f.skillCooldowns[1] = 6.2 * f.cdrFactor;
            this.playSfx('dash');
            if (nearestEnemy) {
              const behindDir = nearestEnemy.facing === 1 ? -1 : 1;
              const destX = Math.max(
                52,
                Math.min(this.map.worldWidth - 52, nearestEnemy.x + behindDir * 54)
              );
              this.pool.spawnBurst(f.x, f.y - 46, 10, '#F59E0B', 50, 180, 3, 6, 0.24, this.settings.graphicsQuality, 'smoke', 0);
              f.x = destX;
              f.y = nearestEnemy.y;
              f.facing = nearestEnemy.x >= f.x ? 1 : -1;
              f.vx = 0;
              f.luffyGatlingTimer = 0.56;
              f.luffyGatlingTicks = 0;
              f.luffyGatlingTargetIdx = nearestEnemy.index;
              f.luffyGatlingCastId = castId;
              f.actionLockTimer = 0.56;
              this.pool.spawnFloatingText(f.x, f.y - 114, 'JET GATLING!', '#F59E0B', true, 1.18);
            } else {
              f.vx = f.facing * 560;
              f.actionLockTimer = 0.24;
              this.pool.spawnFloatingText(f.x, f.y - 102, 'JET GATLING!', '#F59E0B', false, 1.0);
            }
          }
        } else {
          if (f.isRageActive) {
            // Rage C3: Blink in front of enemy, grab & slam them into the wall (damage + stun, BLOCKABLE!)
            f.skillCooldowns[2] = 7.2 * f.cdrFactor;
            f.luffyWallSlamTimer = 0.42;
            f.actionLockTimer = 0.34;
            this.playSfx('dash');
            if (nearestEnemy) {
              const sideDir = f.x <= nearestEnemy.x ? -1 : 1;
              f.x = Math.max(52, Math.min(this.map.worldWidth - 52, nearestEnemy.x + sideDir * 44));
              f.y = nearestEnemy.y;
              f.facing = nearestEnemy.x >= f.x ? 1 : -1;
              const wallDir = nearestEnemy.x < this.map.worldWidth * 0.5 ? -1 : 1;
              const wasBlocking = nearestEnemy.isBlocking;
              const prevHp = nearestEnemy.hp;
              this.applyDamage(
                f,
                nearestEnemy,
                185 * dmgMult,
                'luffy_wall_slam',
                'physical',
                wallDir * 980,
                -240,
                false,
                1.15,
                false, // Blockable per spec!
                false,
                castId
              );
              if (!wasBlocking && nearestEnemy.hp <= prevHp && nearestEnemy.hp > 0) {
                const wallX = wallDir === -1 ? 58 : this.map.worldWidth - 58;
                nearestEnemy.x = wallX;
                nearestEnemy.vx = -wallDir * 240;
                this.triggerShake(12, 0.28);
                this.playSfx('heavy');
                this.pool.spawnBurst(wallX, nearestEnemy.y - 48, 22, '#F8FAFC', 90, 290, 4, 8, 0.42, this.settings.graphicsQuality, 'shard', 180);
                this.pool.spawnFloatingText(wallX, nearestEnemy.y - 118, 'ĐẬP TƯỜNG!', '#FACC15', true, 1.24);
              } else if (wasBlocking) {
                this.pool.spawnFloatingText(nearestEnemy.x, nearestEnemy.y - 112, 'ĐÃ BLOCK!', '#38BDF8', true, 1.1);
              }
            } else {
              this.pool.spawnFloatingText(f.x, f.y - 102, 'TRƯỢT TÓM!', '#94A3B8', false, 0.95);
            }
          } else {
            // Normal C3: Gear 4 transform for 10s (+35% speed, +55% basic attack damage)
            f.skillCooldowns[2] = 14.0 * f.cdrFactor;
            f.luffyGear4Timer = 10.0;
            f.actionLockTimer = 0.28;
            this.playSfx('rage');
            this.triggerShake(8, 0.24);
            this.triggerFlash('#DC2626', 0.18);
            this.pool.spawnBurst(f.x, f.y - 48, 26, '#EF4444', 80, 280, 4, 8, 0.5, this.settings.graphicsQuality, 'smoke', -40);
            this.pool.spawnFloatingText(f.x, f.y - 122, 'GEAR 4: BOUNDMAN! (10s)', '#F43F5E', true, 1.28);
          }
        }
        break;
      }

      case 'jungle_boy': {
        const isRage = f.isRageActive;
        const dmgScale = f.baseDamage / 50;
        const castId = ++this.skillCastSeq;
        const nearestEnemy = this.getNearestEnemy(f);
        if (slot === 0) {
          if (isRage) {
            // Rage C1: Jungle Roar (AoE 3s stun!)
            f.skillCooldowns[0] = 8.5 * f.cdrFactor;
            f.actionLockTimer = 0.38;
            this.playSfx('rage');
            this.triggerShake(13, 0.35);
            this.triggerFlash('#22C55E', 0.22);
            this.pool.spawnBurst(f.x, f.y - 48, 28, '#4ADE80', 120, 380, 4, 9, 0.45, this.settings.graphicsQuality, 'spark', -40);
            this.pool.spawnFloatingText(f.x, f.y - 122, 'TIẾNG GẦM RỪNG XANH! (CHOÁNG 3s)', '#4ADE80', true, 1.3);
            for (const e of this.getEnemies(f, true)) {
              if (e.hp > 0 && Math.hypot(e.x - f.x, e.y - f.y) <= 360) {
                const dir = e.x >= f.x ? 1 : -1;
                this.applyDamage(f, e, 72 * dmgScale, 'jb_cross_slash', 'physical', dir * 320, -180, true, 3.0, true, false, castId);
              }
            }
            for (const m of this.minions) {
              if (this.isEnemyMinion(f, m) && m.hp > 0 && Math.hypot(m.x - f.x, m.y - f.y) <= 360) {
                const dir = m.x >= f.x ? 1 : -1;
                this.applyDamageToMinion(f, m, 72 * dmgScale, 'physical', dir * 300, -160, 3.0, true);
              }
            }
          } else {
            // Normal C1: Dash forward + 2 crisscrossing slashes -> stun (blockable)
            f.skillCooldowns[0] = skill.cooldown * f.cdrFactor;
            f.actionLockTimer = 0.28;
            f.jbSlashTimer = 0.36;
            const dashDir = nearestEnemy ? (nearestEnemy.x >= f.x ? 1 : -1) : f.facing;
            f.facing = dashDir;
            f.x = Math.max(58, Math.min(this.map.worldWidth - 58, f.x + dashDir * 140));
            this.playSfx('slash');
            this.triggerShake(6, 0.16);
            this.pool.spawnFloatingText(f.x, f.y - 104, 'SONG TRẢM CHÉO!', '#4ADE80', true, 1.12);
            for (const e of this.getEnemies(f, true)) {
              if (e.hp > 0 && Math.abs(e.x - f.x) <= 135 && Math.abs(e.y - f.y) <= 95) {
                this.applyDamage(f, e, 30 * dmgScale, 'jb_cross_slash', 'physical', dashDir * 140, -120, false, 0.65, false, false, castId);
                this.applyDamage(f, e, 34 * dmgScale, 'jb_cross_slash', 'physical', dashDir * 190, -150, false, 0.95, false, false, castId);
              }
            }
            for (const m of this.minions) {
              if (this.isEnemyMinion(f, m) && m.hp > 0 && Math.abs(m.x - f.x) <= 135 && Math.abs(m.y - f.y) <= 95) {
                this.applyDamageToMinion(f, m, 64 * dmgScale, 'physical', dashDir * 180, -140, 0.95, false);
              }
            }
          }
        } else if (slot === 1) {
          if (isRage) {
            // Rage C2: Trees burst from back, rush enemy & slam into wall (1.4s animation!)
            f.skillCooldowns[1] = 10.5 * f.cdrFactor;
            f.jbTreeTimer = 1.4;
            f.jbTreeStep = 0;
            f.jbTreeTargetIdx = nearestEnemy ? nearestEnemy.index : -1;
            f.jbTreeCastId = castId;
            f.actionLockTimer = 1.4;
            f.vx = 0;
            if (nearestEnemy) f.facing = nearestEnemy.x >= f.x ? 1 : -1;
            this.playSfx('heavy');
            this.triggerShake(9, 0.25);
            this.pool.spawnFloatingText(f.x, f.y - 122, 'CỔ THỤ CUỒNG NỘ!', '#22C55E', true, 1.26);
          } else {
            // Normal C2: Blink behind enemy -> rapid slams -> 1s stun + 2s bleed DoT after
            f.skillCooldowns[1] = skill.cooldown * f.cdrFactor;
            if (nearestEnemy && nearestEnemy.hp > 0) {
              const behindX = nearestEnemy.x - nearestEnemy.facing * 64;
              f.x = Math.max(58, Math.min(this.map.worldWidth - 58, behindX));
              f.y = nearestEnemy.y;
              f.facing = nearestEnemy.x >= f.x ? 1 : -1;
              f.jbSlamTargetIdx = nearestEnemy.index;
            } else {
              f.jbSlamTargetIdx = -1;
            }
            f.jbSlamTimer = 0.65;
            f.jbSlamTicks = 0;
            f.jbSlamCastId = castId;
            f.actionLockTimer = 0.65;
            this.playSfx('dash');
            this.pool.spawnBurst(f.x, f.y - 46, 12, '#4ADE80', 60, 180, 3, 6, 0.3, this.settings.graphicsQuality, 'spark', 0);
            this.pool.spawnFloatingText(f.x, f.y - 110, 'ĐỘT KÍCH LIÊN HOÀN!', '#86EFAC', true, 1.15);
          }
        } else {
          if (isRage) {
            // Rage C3: Counter stance!
            f.skillCooldowns[2] = 9.0 * f.cdrFactor;
            f.jbCounterTimer = 1.25;
            f.actionLockTimer = 0.25;
            this.playSfx('block');
            this.pool.spawnFloatingText(f.x, f.y - 116, 'THẾ PHẢN ĐÒN RỪNG XANH!', '#4ADE80', true, 1.2);
          } else {
            // Normal C3: Throw jungle vine & pull enemy back -> 2s stun (blockable!)
            f.skillCooldowns[2] = skill.cooldown * f.cdrFactor;
            f.actionLockTimer = 0.34;
            f.jbVineTimer = 0.45;
            if (nearestEnemy && nearestEnemy.hp > 0 && Math.hypot(nearestEnemy.x - f.x, nearestEnemy.y - f.y) <= 520) {
              const dir = nearestEnemy.x >= f.x ? 1 : -1;
              f.facing = dir;
              f.jbVineTargetX = nearestEnemy.x;
              f.jbVineTargetY = nearestEnemy.y - 46;
              this.playSfx('slash');
              const wasBlocking = nearestEnemy.isBlocking;
              this.applyDamage(f, nearestEnemy, 56 * dmgScale, 'jb_vine_pull', 'physical', -dir * 260, -160, false, 2.0, false, false, castId);
              if (!wasBlocking) {
                nearestEnemy.x = Math.max(58, Math.min(this.map.worldWidth - 58, f.x + dir * 68));
                nearestEnemy.y = f.y;
                this.pool.spawnFloatingText(nearestEnemy.x, nearestEnemy.y - 112, 'DÂY RỪNG KÉO · CHOÁNG 2s!', '#4ADE80', true, 1.16);
              } else {
                this.pool.spawnFloatingText(nearestEnemy.x, nearestEnemy.y - 112, 'ĐÃ BLOCK DÂY RỪNG!', '#38BDF8', true, 1.08);
              }
            } else {
              f.jbVineTargetX = f.x + f.facing * 260;
              f.jbVineTargetY = f.y - 46;
              this.pool.spawnFloatingText(f.x, f.y - 104, 'TRƯỢT DÂY RỪNG!', '#94A3B8', false, 0.95);
            }
          }
        }
        break;
      }

      case 'spiderman': {
        const isRage = f.isRageActive;
        const isVenom = f.skinDef?.id === 'skin_spiderman_venom';
        const webColor = isVenom ? '#A855F7' : '#F8FAFC';
        const dmgScale = f.baseDamage / 48;
        const castId = ++this.skillCastSeq;
        const nearestEnemy = this.getNearestEnemy(f);
        if (!(slot === 1 && !isRage) && nearestEnemy && nearestEnemy.hp > 0) {
          f.facing = nearestEnemy.x >= f.x ? 1 : -1;
        }
        if (slot === 0) {
          if (isRage) {
            // Rage C1: 4s buff — 14 HP/s regen, +32% speed, +28% damage!
            f.skillCooldowns[0] = 7.5 * f.cdrFactor;
            f.spiderBuffTimer = 4.0;
            f.actionLockTimer = 0.16;
            this.playSfx('rage');
            this.triggerShake(6, 0.18);
            this.pool.spawnBurst(
              f.x,
              f.y - 48,
              18,
              isVenom ? '#A855F7' : '#EF4444',
              80,
              250,
              4,
              8,
              0.42,
              this.settings.graphicsQuality,
              'spark',
              -30
            );
            this.pool.spawnFloatingText(
              f.x,
              f.y - 118,
              'CƯỜNG HÓA NHỆN (14 HP/s · +TỐC · +SỨC MẠNH · 4s)!',
              isVenom ? '#C084FC' : '#F87171',
              true,
              1.18
            );
          } else {
            // Normal C1: Shoot web glob that creates a web cocoon around enemy (stun + rooted!)
            f.skillCooldowns[0] = skill.cooldown * f.cdrFactor;
            f.actionLockTimer = 0.24;
            this.playSfx('dash');
            const dir = nearestEnemy ? Math.atan2(nearestEnemy.y - 44 - (f.y - 50), nearestEnemy.x - f.x) : f.facing === 1 ? 0 : Math.PI;
            const spd = 880;
            this.pool.spawnProjectile({
              id: this.nextUid('sp_web'),
              ownerIndex: f.index,
              skillId: skill.id,
              castId,
              element: 'physical',
              x: f.x + f.facing * 24,
              y: f.y - 50,
              vx: Math.cos(dir) * spd,
              vy: Math.sin(dir) * spd,
              radius: 17,
              damage: skill.damage * dmgScale,
              knockbackX: f.facing * 90,
              knockbackY: -60,
              life: 1.2,
              maxLife: 1.2,
              color: webColor,
              kind: 'spider_web_shot',
              gravity: 35,
              bounces: 0,
              piercing: false,
              stunDuration: 1.85,
              angle: 0,
            });
            this.pool.spawnFloatingText(f.x, f.y - 104, 'MÀNG TƠ TRÓI BUỘC!', webColor, true, 1.08);
          }
        } else if (slot === 1) {
          if (isRage) {
            // Rage C2: Smash nearest platform & hurl it into enemy!
            f.skillCooldowns[1] = 7.0 * f.cdrFactor;
            f.actionLockTimer = 0.34;
            let bestIdx = -1;
            let bestDist = Infinity;
            for (let pi = 0; pi < this.map.platforms.length; pi++) {
              if ((this.platformBrokenTimers[pi] || 0) > 0) continue;
              const plat = this.map.platforms[pi];
              const px = getPlatformDynamicX(plat, this.globalTime) + plat.w * 0.5;
              const d = Math.hypot(px - f.x, plat.y - (f.y - 80));
              if (d < bestDist) {
                bestDist = d;
                bestIdx = pi;
              }
            }
            if (bestIdx >= 0) {
              const plat = this.map.platforms[bestIdx];
              const px = getPlatformDynamicX(plat, this.globalTime) + plat.w * 0.5;
              this.platformBrokenTimers[bestIdx] = 10;
              f.platformsBroken += 1;
              f.spiderSwingTimer = 0.28;
              f.spiderSwingAnchorX = px;
              f.spiderSwingAnchorY = plat.y;
              this.pool.spawnBurst(px, plat.y, 16, '#94A3B8', 80, 260, 4, 8, 0.4, this.settings.graphicsQuality, 'smoke', 120);
            }
            const throwX = f.x + f.facing * 44;
            const throwY = f.y - 120;
            const tx = nearestEnemy ? nearestEnemy.x : f.x + f.facing * 320;
            const ty = nearestEnemy ? nearestEnemy.y - 46 : f.y - 46;
            const dx = tx - throwX;
            const dy = ty - throwY;
            const dist = Math.max(16, Math.hypot(dx, dy));
            const spd = 880;
            this.playSfx('heavy');
            this.triggerShake(9, 0.22);
            this.pool.spawnProjectile({
              id: this.nextUid('sp_plat'),
              ownerIndex: f.index,
              skillId: skill.id,
              castId,
              element: 'physical',
              x: throwX,
              y: throwY,
              vx: (dx / dist) * spd,
              vy: (dy / dist) * spd - 55,
              radius: 44,
              damage: 128 * dmgScale,
              knockbackX: Math.sign(dx || f.facing) * 480,
              knockbackY: -310,
              life: 1.6,
              maxLife: 1.6,
              color: isVenom ? '#A855F7' : '#DC2626',
              kind: 'goku_platform',
              gravity: 210,
              bounces: 0,
              piercing: false,
              guardBreak: true,
              stunDuration: 1.15,
              explodeRadius: 125,
              breaksPlatforms: true,
              angle: 0,
            });
            this.pool.spawnFloatingText(
              f.x,
              f.y - 122,
              bestIdx >= 0 ? 'ĐẬP VỠ & NÉM PLATFORM!' : 'NÉM ĐÁ TƠ NHỆN!',
              isVenom ? '#C084FC' : '#F87171',
              true,
              1.22
            );
          } else {
            // Normal C2: Web swing in the exact direction Spider-Man is moving/facing!
            f.skillCooldowns[1] = skill.cooldown * f.cdrFactor;
            f.actionLockTimer = 0.2;
            const swingDir: 1 | -1 = inputFacing;
            f.facing = swingDir;
            f.spiderSwingTimer = 0.52;
            f.spiderSwingAnchorX = Math.max(80, Math.min(this.map.worldWidth - 80, f.x + swingDir * 280));
            f.spiderSwingAnchorY = Math.max(48, f.y - 290);
            f.vx = swingDir * 860;
            f.vy = -440;
            f.grounded = false;
            f.invulnTimer = Math.max(f.invulnTimer, 0.26);
            this.playSfx('dash');
            f.activeHitbox = {
              active: true,
              offsetX: swingDir * 36,
              offsetY: -44,
              w: 96,
              h: 82,
              damage: skill.damage * dmgScale,
              knockbackX: swingDir * 240,
              knockbackY: -180,
              isLauncher: false,
              isHeavy: false,
              skillId: skill.id,
              element: 'physical',
              hitDelivered: false,
              stunDuration: 0.45,
              guardBreak: false,
              castId,
            };
            this.pool.spawnBurst(f.x, f.y - 44, 10, webColor, 60, 180, 3, 6, 0.28, this.settings.graphicsQuality, 'spark', 0);
            this.pool.spawnFloatingText(f.x, f.y - 108, 'ĐU TƠ XUNG KÍCH!', '#60A5FA', true, 1.12);
          }
        } else {
          if (isRage) {
            // Rage C3: Maximum Spider — 5-hit zig-zag web barrage + slam explosion!
            f.skillCooldowns[2] = 8.5 * f.cdrFactor;
            f.spiderMaxTimer = 1.05;
            f.spiderMaxStep = 0;
            f.spiderMaxTargetIdx = nearestEnemy ? nearestEnemy.index : -1;
            f.spiderMaxCastId = castId;
            f.actionLockTimer = 1.05;
            f.invulnTimer = Math.max(f.invulnTimer, 1.05);
            this.playSfx('rage');
            this.triggerShake(8, 0.2);
            this.pool.spawnFloatingText(
              f.x,
              f.y - 122,
              isVenom ? 'LƯỚI CỘNG SINH LIÊN HOÀN!' : 'LƯỚI TƠ LIÊN HOÀN!',
              isVenom ? '#C084FC' : '#EF4444',
              true,
              1.26
            );
          } else {
            // Normal C3: Volley of webs that knocks enemy back and pins them to the wall (guard break + stun!)
            f.skillCooldowns[2] = skill.cooldown * f.cdrFactor;
            f.actionLockTimer = 0.32;
            f.spiderBarrageTimer = 0.42;
            this.playSfx('heavy');
            this.triggerShake(7, 0.16);
            const baseAngle = nearestEnemy ? Math.atan2(nearestEnemy.y - 44 - (f.y - 48), nearestEnemy.x - f.x) : f.facing === 1 ? 0 : Math.PI;
            for (let i = -2; i <= 2; i++) {
              const ang = baseAngle + i * 0.08;
              const spd = 940;
              this.pool.spawnProjectile({
                id: this.nextUid('sp_bar'),
                ownerIndex: f.index,
                skillId: skill.id,
                castId,
                element: 'physical',
                x: f.x + f.facing * 26,
                y: f.y - 48 + i * 6,
                vx: Math.cos(ang) * spd,
                vy: Math.sin(ang) * spd,
                radius: 14,
                damage: (skill.damage * dmgScale) / 2.6,
                knockbackX: f.facing * 860,
                knockbackY: -120,
                life: 1.0,
                maxLife: 1.0,
                color: webColor,
                kind: 'spider_barrage_web',
                gravity: 0,
                bounces: 0,
                piercing: false,
                guardBreak: true,
                stunDuration: 1.75,
                angle: ang,
              });
            }
            this.pool.spawnFloatingText(f.x, f.y - 114, 'LOẠT TƠ ÉP TƯỜNG! (PHÁ BLOCK)', '#EF4444', true, 1.16);
          }
        }
        break;
      }
    }
  }

  private spawnNextTowerCharacterBot(initial = false): void {
    if (this.towerSpawnedCount >= this.towerTotalMonsters) return;
    this.towerSpawnedCount += 1;
    const charId = pickRandomTowerMonsterCharId();
    const charDef = getCharacterById(charId);

    const baseRatio = initial ? (this.towerSpawnedCount === 1 ? 0.64 : 0.79) : Math.random() < 0.5 ? 0.14 : 0.86;
    let spawnX = this.map.worldWidth * baseRatio;
    if (!initial) {
      const p0 = this.fighters.find((f) => f.team === 0 && f.hp > 0);
      if (p0) {
        const farSide = p0.x < this.map.worldWidth * 0.5 ? 1 : -1;
        spawnX = Math.max(85, Math.min(this.map.worldWidth - 85, p0.x + farSide * (240 + Math.random() * 140)));
      }
    }

    // Reuse dead Team 1 slot so indices stay compact and Team 0 human indices never shift
    let slotIndex = this.fighters.findIndex((f) => f.team === 1 && f.hp <= 0 && !f.activeBeam);
    if (slotIndex < 0) {
      slotIndex = this.fighters.length;
    }

    const botLabel = `${charDef.name} #${this.towerSpawnedCount}`;
    const bot = this.createFighter(slotIndex, charDef, [], spawnX, 1, botLabel, null);
    // Exact 1/2 HP and 1/2 stats per spec; full bot AI & skill kit
    bot.maxHp = Math.max(80, Math.round(charDef.stats.hp * 0.5));
    bot.hp = bot.maxHp;
    bot.delayedHp = bot.maxHp;
    bot.baseDamage = charDef.stats.damage * 0.5;
    bot.baseDefense = charDef.stats.defense * 0.5;
    bot.baseSpeed = charDef.stats.speed * 0.5;
    bot.critRate = charDef.stats.critRate * 0.5;
    bot.jumpForce = Math.round(charDef.stats.jumpForce * 0.8);
    bot.skillDmgPct = 0;
    bot.armorPiercePct = 0;
    bot.rage = 0;
    bot.isRageActive = false;
    bot.rageRemaining = 0;
    bot.invulnTimer = initial ? 0 : 0.35;
    bot.facing = spawnX >= this.map.worldWidth * 0.5 ? -1 : 1;

    if (slotIndex < this.fighters.length) {
      this.fighters[slotIndex] = bot;
    } else {
      this.fighters.push(bot);
    }
    this.towerBotControllers.set(slotIndex, new BotController());

    const nowPerf = performance.now();
    this.guestFighterTargets[slotIndex] = {
      x: bot.x,
      y: bot.y,
      vx: 0,
      vy: 0,
      receivedAt: nowPerf,
      grounded: bot.grounded,
    };

    this.pool.spawnBurst(spawnX, this.map.groundY - 40, 14, charDef.primaryColor || '#FACC15', 60, 210, 3, 7, 0.38, this.settings.graphicsQuality, 'smoke');
    if (!initial) {
      this.playSfx('dash');
      this.pool.spawnFloatingText(
        spawnX,
        this.map.groundY - 125,
        `QUÁI ${this.towerSpawnedCount}/${this.towerTotalMonsters}: ${charDef.name}!`,
        '#FACC15',
        true,
        1.12
      );
    }
  }

  public exportTowerResumeSnapshot(
    run: TowerBattleResumeSnapshot['run']
  ): TowerBattleResumeSnapshot | null {
    if (
      this.isOnlineHost ||
      this.isOnlineGuest ||
      this.isDemo ||
      this.isMatchOver ||
      !this.config.towerFloor
    ) {
      return null;
    }
    const livingRed = this.fighters.some((f) => f.team === 0 && f.hp > 0);
    if (!livingRed || this.timeRemaining <= 0) return null;

    const fighters: TowerResumeFighterState[] = this.fighters.map((f, idx) => ({
      index: idx,
      team: f.team,
      charId: f.def.id,
      playerName: f.playerName,
      x: Math.round(f.x * 10) / 10,
      y: Math.round(f.y * 10) / 10,
      vx: Math.round(f.vx * 10) / 10,
      vy: Math.round(f.vy * 10) / 10,
      facing: f.facing,
      hp: Math.round(f.hp * 10) / 10,
      maxHp: Math.round(f.maxHp * 10) / 10,
      delayedHp: Math.round(f.delayedHp * 10) / 10,
      rage: Math.round(f.rage * 10) / 10,
      isRageActive: f.isRageActive,
      rageRemaining: Math.round(f.rageRemaining * 100) / 100,
      burstUsedThisRound: f.burstUsedThisRound,
      skillCooldowns: [
        Math.max(0, Math.round(f.skillCooldowns[0] * 100) / 100),
        Math.max(0, Math.round(f.skillCooldowns[1] * 100) / 100),
        Math.max(0, Math.round(f.skillCooldowns[2] * 100) / 100),
      ],
      bossPhase: f.bossPhase,
    }));

    return {
      version: 1,
      savedAt: Date.now(),
      run: {
        ...run,
        pickedAccessories: [...run.pickedAccessories],
      },
      matchConfig: {
        ...this.config,
        p1Accessories: [...(this.config.p1Accessories || [])],
        p2Accessories: [...(this.config.p2Accessories || [])],
      },
      timeRemaining: Math.max(1, Math.round(this.timeRemaining * 10) / 10),
      weather: this.weather,
      towerSpawnedCount: this.towerSpawnedCount,
      towerTotalMonsters: this.towerTotalMonsters,
      towerMaxAlive: this.towerMaxAlive,
      towerSpawnInterval: this.towerSpawnInterval,
      towerSpawnTimer: Math.max(0.1, Math.round(this.towerSpawnTimer * 100) / 100),
      fighters,
    };
  }

  public applyTowerResumeSnapshot(snap: TowerBattleResumeSnapshot): void {
    if (!snap || this.isOnlineHost || this.isOnlineGuest || this.isDemo) return;
    this.timeRemaining = Math.max(1, snap.timeRemaining);
    this.weather = snap.weather;
    this.roundEndTimer = 0;
    this.isMatchOver = false;
    this.matchResultApplied = false;
    this.zones = [];
    this.minions = [];
    this.pool.clearAll();

    if (this.isTowerMonsterFloor) {
      this.towerSpawnedCount = snap.towerSpawnedCount;
      this.towerTotalMonsters = snap.towerTotalMonsters;
      this.towerMaxAlive = snap.towerMaxAlive;
      this.towerSpawnInterval = snap.towerSpawnInterval;
      this.towerSpawnTimer = Math.max(0.25, snap.towerSpawnTimer);
      this.towerBotControllers.clear();

      const restoredFighters: FighterEntity[] = [];
      const nowPerf = performance.now();
      for (let i = 0; i < snap.fighters.length; i++) {
        const sf = snap.fighters[i];
        if (sf.team === 0 && i === 0 && this.fighters[0]) {
          const p1 = this.fighters[0];
          p1.x = Math.max(40, Math.min(this.map.worldWidth - 40, sf.x));
          p1.y = Math.min(this.map.groundY, sf.y);
          p1.vx = 0;
          p1.vy = 0;
          p1.facing = sf.facing;
          p1.maxHp = Math.max(1, sf.maxHp || p1.maxHp);
          p1.hp = Math.max(1, Math.min(p1.maxHp, sf.hp));
          p1.delayedHp = Math.max(p1.hp, Math.min(p1.maxHp, sf.delayedHp || p1.hp));
          p1.rage = Math.max(0, Math.min(100, sf.rage));
          p1.isRageActive = Boolean(sf.isRageActive);
          p1.rageRemaining = Math.max(0, sf.rageRemaining || 0);
          p1.burstUsedThisRound = Boolean(sf.burstUsedThisRound);
          p1.skillCooldowns = [sf.skillCooldowns[0], sf.skillCooldowns[1], sf.skillCooldowns[2]];
          p1.stunTimer = 0;
          p1.freezeTimer = 0;
          p1.rootTimer = 0;
          p1.sleepTimer = 0;
          p1.actionLockTimer = 0;
          p1.grounded = p1.y >= this.map.groundY - 2;
          restoredFighters.push(p1);
        } else if (sf.team === 1) {
          const charDef = getCharacterById(sf.charId);
          const idx = restoredFighters.length;
          const bot = this.createFighter(idx, charDef, [], sf.x, 1, sf.playerName || charDef.name, null);
          bot.maxHp = Math.max(80, Math.round(sf.maxHp || charDef.stats.hp * 0.5));
          bot.hp = Math.max(0, Math.min(bot.maxHp, sf.hp));
          bot.delayedHp = Math.max(bot.hp, Math.min(bot.maxHp, sf.delayedHp || bot.hp));
          bot.baseDamage = charDef.stats.damage * 0.5;
          bot.baseDefense = charDef.stats.defense * 0.5;
          bot.baseSpeed = charDef.stats.speed * 0.5;
          bot.critRate = charDef.stats.critRate * 0.5;
          bot.jumpForce = Math.round(charDef.stats.jumpForce * 0.8);
          bot.skillDmgPct = 0;
          bot.armorPiercePct = 0;
          bot.x = Math.max(40, Math.min(this.map.worldWidth - 40, sf.x));
          bot.y = Math.min(this.map.groundY, sf.y);
          bot.vx = 0;
          bot.vy = 0;
          bot.facing = sf.facing;
          bot.rage = 0;
          bot.isRageActive = false;
          bot.rageRemaining = 0;
          bot.burstUsedThisRound = Boolean(sf.burstUsedThisRound);
          bot.skillCooldowns = [sf.skillCooldowns[0], sf.skillCooldowns[1], sf.skillCooldowns[2]];
          bot.grounded = bot.y >= this.map.groundY - 2;
          restoredFighters.push(bot);
          this.towerBotControllers.set(idx, new BotController());
        }
      }
      if (restoredFighters.length > 0) {
        this.fighters = restoredFighters;
        this.guestFighterTargets = this.fighters.map((f) => ({
          x: f.x,
          y: f.y,
          vx: 0,
          vy: 0,
          receivedAt: nowPerf,
          grounded: f.grounded,
        }));
      }
    } else {
      // Easy Boss floors (5 & 10)
      for (let i = 0; i < Math.min(this.fighters.length, snap.fighters.length); i++) {
        const f = this.fighters[i];
        const sf = snap.fighters[i];
        f.x = Math.max(40, Math.min(this.map.worldWidth - 40, sf.x));
        f.y = Math.min(this.map.groundY, sf.y);
        f.vx = 0;
        f.vy = 0;
        f.facing = sf.facing;
        f.maxHp = Math.max(1, sf.maxHp || f.maxHp);
        f.hp = Math.max(f.team === 0 ? 1 : 0, Math.min(f.maxHp, sf.hp));
        f.delayedHp = Math.max(f.hp, Math.min(f.maxHp, sf.delayedHp || f.hp));
        f.rage = Math.max(0, Math.min(100, sf.rage));
        f.isRageActive = Boolean(sf.isRageActive);
        f.rageRemaining = Math.max(0, sf.rageRemaining || 0);
        f.burstUsedThisRound = Boolean(sf.burstUsedThisRound);
        f.skillCooldowns = [sf.skillCooldowns[0], sf.skillCooldowns[1], sf.skillCooldowns[2]];
        if (sf.bossPhase) f.bossPhase = sf.bossPhase;
        f.stunTimer = 0;
        f.freezeTimer = 0;
        f.rootTimer = 0;
        f.sleepTimer = 0;
        f.actionLockTimer = 0;
        f.grounded = f.y >= this.map.groundY - 2;
      }
    }

    // Exact 3-second countdown before resuming from saved positions
    this.isResumingTowerBattle = true;
    this.roundIntroTimer = 3.0;
    this.hudEmitAccum = 0;
    this.emitHud();
  }

  private triggerBurst(f: FighterEntity): void {
    const costMult = f.burstCostMult || 1;
    const burstDmg = Math.max(30, Math.round(100 * (f.burstDmgMult || 1)));
    if (f.isRageActive) {
      const maxRageDur = f.def.id === 'sukuna' ? 8.5 : 10;
      f.rageRemaining = Math.max(0, f.rageRemaining - maxRageDur * 0.25 * costMult);
      f.rage = Math.max(0, (f.rageRemaining / maxRageDur) * 100);
      if (f.rageRemaining <= 0) {
        f.isRageActive = false;
        f.rage = 0;
        f.bananaBunchActive = false;
        f.bananaBunchDepleted = false;
        f.bananaPeelArmorTimer = 0;
        if (f.def.id === 'gojo') {
          for (const enemy of this.getEnemies(f, false)) {
            if (enemy.def.id !== 'steve') enemy.stunTimer = 0;
          }
          for (const m of this.minions) {
            if (this.isEnemyMinion(f, m)) m.stunTimer = 0;
          }
        }
      }
    } else {
      f.rage = Math.max(0, f.rage - Math.max(15, Math.round(50 * costMult)));
    }
    f.burstFxTimer = 0.55;
    f.stunTimer = 0;
    f.freezeTimer = 0;
    f.rootTimer = 0;
    f.sleepTimer = 0;
    f.actionLockTimer = 0;
    f.juggleHitsTaken = 0;
    f.invulnTimer = Math.max(f.invulnTimer, 0.48);
    f.isBlocking = false;
    this.playSfx('explosion');
    this.triggerShake(13, 0.32);
    this.triggerFlash('#38BDF8', 0.22);
    this.pool.spawnBurst(f.x, f.y - 48, 32, '#38BDF8', 150, 440, 4, 10, 0.48, this.settings.graphicsQuality, 'spark', 0);
    this.pool.spawnFloatingText(f.x, f.y - 126, `BURST! ${burstDmg} DMG · CHOÁNG 3s!`, '#38BDF8', true, 1.32);
    const castId = ++this.skillCastSeq;
    for (const e of this.getEnemies(f, true)) {
      const dist = Math.hypot(e.x - f.x, e.y - f.y);
      if (e.hp > 0 && dist <= 310) {
        // Pure stun (3s) + scaled DMG with ZERO knockback per spec
        this.applyDamage(
          f,
          e,
          burstDmg,
          'burst',
          'physical',
          0,
          0,
          true,
          3.0,
          true,
          false,
          castId
        );
        e.vx = 0;
        e.vy = Math.min(0, e.vy);
        e.activeHitbox.active = false;
        e.actionLockTimer = Math.max(e.actionLockTimer, 0.25);
      }
    }
    for (const m of this.minions) {
      if (this.isEnemyMinion(f, m) && m.hp > 0 && Math.hypot(m.x - f.x, m.y - f.y) <= 310) {
        this.applyDamageToMinion(f, m, 100, 'physical', 0, 0, 3.0, true);
      }
    }
  }

  private readRyuState(f: FighterEntity): RyuHeatState {
    return {
      heat: f.ryuHeat,
      overheated: f.ryuOverheated,
      combTimer: f.ryuCombTimer,
      nicePoseTimer: f.ryuNicePoseTimer,
      graniteHoldTimer: f.ryuGraniteHoldTimer,
      graniteCharging: f.ryuGraniteCharging,
      unsatisfiedTimer: f.ryuUnsatisfiedTimer,
      rageBeamTimer: f.ryuRageBeamTimer,
      pendingCombAfterRage: f.ryuPendingCombAfterRage,
    };
  }

  private writeRyuState(f: FighterEntity, s: RyuHeatState): void {
    f.ryuHeat = s.heat;
    f.ryuOverheated = s.overheated;
    f.ryuCombTimer = s.combTimer;
    f.ryuNicePoseTimer = s.nicePoseTimer;
    f.ryuGraniteHoldTimer = s.graniteHoldTimer;
    f.ryuGraniteCharging = s.graniteCharging;
    f.ryuUnsatisfiedTimer = s.unsatisfiedTimer;
    f.ryuRageBeamTimer = s.rageBeamTimer;
    f.ryuPendingCombAfterRage = s.pendingCombAfterRage;
  }

  private fireRyuGraniteBlast(f: FighterEntity, isHold: boolean): void {
    const castId = ++this.skillCastSeq;
    const dmg = isHold ? RYU_CONSTANTS.GRANITE_HOLD_DAMAGE : RYU_CONSTANTS.GRANITE_TAP_DAMAGE;
    f.skillCooldowns[0] = isHold ? RYU_CONSTANTS.GRANITE_HOLD_COOLDOWN : RYU_CONSTANTS.GRANITE_TAP_COOLDOWN;
    f.skillsUsed += 1;
    f.lastActionType = 'skill';
    f.actionLockTimer = isHold ? 0.25 : 0.2;
    this.playSfx(isHold ? 'explosion' : 'heavy');
    this.triggerShake(isHold ? 9 : 4.5, isHold ? 0.22 : 0.12);
    this.pool.spawnProjectile({
      id: this.nextUid('ryu_gb'),
      ownerIndex: f.index,
      skillId: 'ryu_granite_blast',
      castId,
      element: 'chaos',
      x: f.x + f.facing * 26,
      y: f.y - 74,
      vx: f.facing * (isHold ? 1240 : 1080),
      vy: 0,
      radius: isHold ? 32 : 20,
      damage: dmg,
      knockbackX: f.facing * (isHold ? 340 : 190),
      knockbackY: isHold ? -180 : -80,
      life: 1.15,
      maxLife: 1.15,
      color: isHold ? '#EC4899' : '#F472B6',
      kind: 'ryu_granite_beam',
      gravity: 0,
      bounces: 0,
      piercing: true,
      guardBreak: true,
      stunDuration: isHold ? 0.85 : 0.45,
      angle: f.facing === 1 ? 0 : Math.PI,
    });
    this.pool.spawnFloatingText(
      f.x,
      f.y - 114,
      isHold ? 'GRANITE BLAST MAX (93.75 DMG)!' : 'GRANITE BLAST (46.88 DMG)!',
      '#F472B6',
      isHold,
      isHold ? 1.18 : 1.0
    );
    const rs = this.readRyuState(f);
    const heatRes = addRyuHeat(
      rs,
      isHold ? RYU_CONSTANTS.GRANITE_HOLD_HEAT : RYU_CONSTANTS.GRANITE_TAP_HEAT
    );
    this.writeRyuState(f, rs);
    if (heatRes.triggeredOverheat) {
      this.pool.spawnFloatingText(f.x, f.y - 134, 'QUÁ NHIỆT 100%! NHẢY x2 + ĐÁNH ĐỂ CHẢI TÓC', '#F43F5E', true, 1.12);
    }
  }

  private updateSukunaBarrage(dt: number, f: FighterEntity, opp: FighterEntity): void {
    f.sukunaBarrageTimer -= dt;
    f.sukunaBarrageTick -= dt;
    const kind = f.sukunaBarrageKind;
    const castId = f.sukunaBarrageCastId;

    if (kind === 'rush') {
      const distX = Math.abs(opp.x - f.x);
      if (opp.hp > 0 && distX < 300) {
        f.vx = f.facing * (distX > 62 ? 430 : 250);
      } else {
        f.vx *= Math.pow(0.08, dt);
      }
      this.applyPhysics(dt, f);
      f.animState = 'attack';

      if (f.sukunaBarrageTick <= 0 && f.sukunaBarrageTimer > 0) {
        const isLast = f.sukunaBarrageTimer <= 0.16;
        f.sukunaBarrageTick = 0.14;
        const reachX = Math.abs(opp.x - f.x);
        const reachY = Math.abs(opp.y - f.y);
        const pushX = f.facing * (isLast ? 480 : 260);
        const pushY = isLast ? -270 : -65;
        if (opp.hp > 0 && reachX < 122 && reachY < 86 && Math.sign(opp.x - f.x || f.facing) === f.facing) {
          this.applyDamage(
            f,
            opp,
            f.baseDamage * (isLast ? 0.7 : 0.34),
            'suku_rush',
            'physical',
            pushX,
            pushY,
            isLast,
            isLast ? 0.65 : 0.35,
            false,
            false,
            castId
          );
        }
        for (const m of this.minions) {
          if (this.isEnemyMinion(f, m) && m.hp > 0 && Math.abs(m.x - f.x) < 122 && Math.abs(m.y - f.y) < 86) {
            this.applyDamageToMinion(f, m, f.baseDamage * (isLast ? 0.7 : 0.34), 'physical', pushX, pushY, 0.35, isLast);
          }
        }
        this.pool.spawnSlashTrail(f.x + f.facing * 44, f.y - 46 + (Math.random() - 0.5) * 26, (Math.random() - 0.5) * 0.6, 54, '#F43F5E');
        this.playSfx(isLast ? 'heavy' : 'punch');
      }
    } else if (kind === 'grab_slash') {
      f.vx = 0;
      this.applyPhysics(dt, f);
      f.animState = 'skill';
      if (opp.hp > 0) {
        opp.x = Math.max(48, Math.min(this.map.worldWidth - 48, f.x + f.facing * 48));
        opp.y = Math.min(opp.y, f.y - 6);
        opp.vx = 0;
        opp.vy = 0;
        if (opp.def.id !== 'steve') {
          opp.stunTimer = Math.max(opp.stunTimer, Math.max(0.25, f.sukunaBarrageTimer + 0.15));
        }
      }
      if (f.sukunaBarrageTick <= 0 && f.sukunaBarrageTimer > 0) {
        const isLast = f.sukunaBarrageTimer <= 0.16;
        f.sukunaBarrageTick = 0.13;
        if (opp.hp > 0) {
          this.applyDamage(
            f,
            opp,
            f.baseDamage * (isLast ? 0.75 : 0.3),
            'suku_black_flash',
            'chaos',
            f.facing * (isLast ? 380 : 12),
            isLast ? -260 : -10,
            isLast,
            isLast ? 0.65 : 0.35,
            true,
            false,
            castId
          );
        }
        this.pool.spawnSlashTrail(
          opp.x,
          opp.y - 46 + (Math.random() - 0.5) * 34,
          (Math.random() - 0.5) * 2.2,
          72,
          Math.random() < 0.5 ? '#DC2626' : '#F8FAFC'
        );
        this.playSfx('slash');
      }
    } else if (kind === 'rage_slash') {
      f.vx = f.facing * 180;
      this.applyPhysics(dt, f);
      f.animState = 'skill';
      // Dismantle slices away non-sweeping enemy projectiles ahead!
      for (const pr of this.pool.projectiles) {
        if (!pr.active || !this.isEnemyOwner(f.index, pr.ownerIndex) || pr.sweepsEntities) continue;
        const dx = (pr.x - f.x) * f.facing;
        if (dx >= -20 && dx <= 235 && Math.abs(pr.y - (f.y - 46)) <= 95) {
          pr.active = false;
          this.pool.spawnBurst(pr.x, pr.y, 5, '#F43F5E', 50, 160, 2, 5, 0.25, this.settings.graphicsQuality, 'spark');
        }
      }
      if (f.sukunaBarrageTick <= 0 && f.sukunaBarrageTimer > 0) {
        f.sukunaBarrageTick = 0.12;
        for (const enemy of this.getEnemies(f, true)) {
          const dxOpp = (enemy.x - f.x) * f.facing;
          if (dxOpp >= -24 && dxOpp <= 230 && Math.abs(enemy.y - f.y) <= 105) {
            this.applyDamage(
              f,
              enemy,
              f.baseDamage * 0.36,
              'suku_rush',
              'chaos',
              f.facing * 95,
              -60,
              Math.random() < 0.35,
              0.35,
              true,
              false,
              castId
            );
          }
        }
        for (const m of this.minions) {
          const dxM = (m.x - f.x) * f.facing;
          if (this.isEnemyMinion(f, m) && m.hp > 0 && dxM >= -24 && dxM <= 230 && Math.abs(m.y - f.y) <= 105) {
            this.applyDamageToMinion(f, m, f.baseDamage * 0.36, 'chaos', f.facing * 95, -60, 0.35, false);
          }
        }
        for (let k = 0; k < 2; k++) {
          this.pool.spawnSlashTrail(
            f.x + f.facing * (70 + Math.random() * 140),
            f.y - 25 - Math.random() * 68,
            (Math.random() - 0.5) * 2.4,
            88,
            k === 0 ? '#DC2626' : '#F8FAFC'
          );
        }
        this.playSfx('slash');
      }
    } else if (kind === 'rage_slam_up') {
      f.animState = 'skill';
      f.vx = f.facing * 520;
      f.vy = -520;
      f.grounded = false;
      this.applyPhysics(dt, f);
      if (opp.hp > 0 && Math.abs(opp.x - f.x) < 120 && Math.abs(opp.y - f.y) < 110) {
        opp.x = Math.max(48, Math.min(this.map.worldWidth - 48, f.x + f.facing * 42));
        opp.y = f.y - 12;
        opp.vx = 0;
        opp.vy = f.vy;
        opp.grounded = false;
        if (opp.def.id !== 'steve') {
          opp.stunTimer = Math.max(opp.stunTimer, 0.65);
        }
        if (f.sukunaBarrageTick <= 0) {
          f.sukunaBarrageTick = 0.16;
          this.applyDamage(f, opp, f.baseDamage * 0.32, 'suku_counter', 'chaos', 0, -280, false, 0.55, true, false, castId);
          this.pool.spawnSlashTrail(opp.x, opp.y - 40, -0.7, 70, '#F43F5E');
          this.playSfx('slash');
        }
      }
      if (f.sukunaBarrageTimer <= 0) {
        f.sukunaBarrageKind = 'rage_slam_down';
        f.sukunaBarrageTimer = 0.48;
        f.sukunaBarrageTick = 0;
        f.vy = 1350;
        if (opp.hp > 0 && Math.abs(opp.x - f.x) < 130 && Math.abs(opp.y - f.y) < 135) {
          opp.vy = 1350;
          if (opp.def.id !== 'steve') {
            opp.stunTimer = Math.max(opp.stunTimer, 0.85);
          }
        }
        return;
      }
    } else if (kind === 'rage_slam_down') {
      f.animState = 'skill';
      f.vy = Math.max(f.vy, 1280);
      this.applyPhysics(dt, f);
      if (opp.hp > 0 && Math.abs(opp.x - f.x) < 125 && Math.abs(opp.y - f.y) < 125) {
        opp.x = Math.max(48, Math.min(this.map.worldWidth - 48, f.x + f.facing * 44));
        opp.vy = 1280;
        if (opp.def.id !== 'steve') {
          opp.stunTimer = Math.max(opp.stunTimer, 0.85);
        }
      }
      if (f.grounded || f.sukunaBarrageTimer <= 0) {
        f.sukunaBarrageTimer = 0;
        f.sukunaBarrageKind = null;
        f.actionLockTimer = 0.14;
        f.activeHitbox.active = false;
        f.canCancelToSkill = false;
        this.playSfx('explosion');
        this.triggerShake(12, 0.3);
        this.pool.spawnExplosion(f.x + f.facing * 35, f.y - 16, 130, '#DC2626', this.settings.graphicsQuality);
        for (const enemy of this.getEnemies(f, true)) {
          if (Math.hypot(enemy.x - f.x, enemy.y - f.y) < 165) {
            this.applyDamage(
              f,
              enemy,
              f.baseDamage * 0.95,
              'suku_counter',
              'chaos',
              f.facing * 340,
              -320,
              true,
              0.95,
              true,
              false,
              castId
            );
          }
        }
        for (const m of this.minions) {
          if (this.isEnemyMinion(f, m) && m.hp > 0 && Math.hypot(m.x - f.x, m.y - f.y) < 165) {
            this.applyDamageToMinion(f, m, f.baseDamage * 0.95, 'chaos', f.facing * 340, -320, 0.95, true);
          }
        }
        return;
      }
    }

    if (f.sukunaBarrageTimer <= 0) {
      f.sukunaBarrageTimer = 0;
      f.sukunaBarrageKind = null;
      f.actionLockTimer = 0;
      f.activeHitbox.active = false;
      f.canCancelToSkill = false;
    }
  }

  private updateStrangeIllusion(dt: number, f: FighterEntity, opp: FighterEntity): void {
    f.strangeIllusionTimer = Math.max(0, f.strangeIllusionTimer - dt);
    f.strangeIllusionTick -= dt;
    const elapsed = 4.0 - f.strangeIllusionTimer;
    const centerX = f.strangeIllusionCenterX;
    const skyY = f.strangeIllusionCenterY;
    const startY = f.strangeIllusionStartY;
    const castId = f.strangeIllusionCastId;

    f.vx = 0;
    f.vy = 0;
    this.applyPhysics(dt, f);
    f.animState = 'skill';
    f.facing = centerX >= f.x ? 1 : -1;

    const target = this.fighters[f.strangeIllusionTargetIdx] ?? opp;
    const canHoldTarget =
      Boolean(target) &&
      target.hp > 0 &&
      target.megumiShadowTimer <= 0 &&
      target.infinityTimer <= 0;

    if (canHoldTarget) {
      target.x = centerX;
      target.vx = 0;
      target.vy = 0;
      target.grounded = false;
      target.isBlocking = false;
      target.activeHitbox.active = false;
      target.milkCharge = 0;
      target.strangeSuspendedTimer = 0.16;
      if (target.def.id !== 'steve') {
        target.stunTimer = Math.max(target.stunTimer, Math.max(0.25, f.strangeIllusionTimer + 0.12));
      }

      if (elapsed < 0.45) {
        // Phase 1a (0.0s -> 0.45s): 9 illusions continuously materialize & orbit around
        target.y = startY;
        if (f.strangeIllusionTick <= 0) {
          f.strangeIllusionTick = 0.11;
          const a = (elapsed / 0.45) * Math.PI * 2;
          this.pool.spawnBurst(
            centerX + Math.cos(a) * 150,
            startY - 46 + Math.sin(a) * 50,
            6,
            '#2DD4BF',
            50,
            150,
            3,
            6,
            0.25,
            this.settings.graphicsQuality,
            'ring',
            0
          );
        }
      } else if (elapsed < 1.05) {
        // Phase 1b (0.45s -> 1.05s): Enemy is pulled straight up into the sky!
        const liftT = Math.min(1, (elapsed - 0.45) / 0.6);
        const eased = 1 - Math.pow(1 - liftT, 2.4);
        target.y = startY + (skyY - startY) * eased;
        if (f.strangeIllusionTick <= 0) {
          f.strangeIllusionTick = 0.15;
          this.playSfx('adapt');
          this.pool.spawnBurst(target.x, target.y - 30, 8, '#FACC15', 60, 180, 3, 6, 0.28, this.settings.graphicsQuality, 'spark', -120);
        }
      } else if (elapsed < 3.85) {
        // Phase 2 (1.05s -> 3.85s): 9 illusions teleport back-and-forth 4 times, hitting enemy continuously in the sky!
        target.y = skyY + Math.sin(elapsed * 14) * 4;
        const step = Math.min(3, Math.floor((elapsed - 1.05) / 0.7));
        if (step > f.strangeIllusionTeleportStep) {
          f.strangeIllusionTeleportStep = step;
          this.playSfx('teleport');
          this.triggerShake(3.5, 0.12);
          const dir = step % 2 === 0 ? 1 : -1;
          this.pool.spawnBurst(centerX - dir * 155, skyY - 44, 8, '#2DD4BF', 70, 210, 3, 6, 0.28, this.settings.graphicsQuality, 'ring', 0);
          this.pool.spawnBurst(centerX + dir * 155, skyY - 44, 8, '#F59E0B', 70, 210, 3, 6, 0.28, this.settings.graphicsQuality, 'spark', 0);
        }

        if (f.strangeIllusionTick <= 0) {
          f.strangeIllusionTick = 0.21;
          const baseSkillDmg = f.def.skills[2].damage * (f.baseDamage / 45) * (f.isRageActive ? 1.45 : 1.0);
          const perHitDmg = baseSkillDmg / 8.5;
          const dir = f.strangeIllusionTeleportStep % 2 === 0 ? 1 : -1;
          this.applyDamage(
            f,
            target,
            perHitDmg,
            'chro_rush',
            'time',
            dir * 6,
            -4,
            false,
            0.35,
            true,
            false,
            castId
          );
          this.pool.spawnSlashTrail(
            target.x + (Math.random() - 0.5) * 42,
            target.y - 46 + (Math.random() - 0.5) * 32,
            (Math.random() - 0.5) * 2.8,
            74,
            Math.random() < 0.5 ? '#2DD4BF' : '#FACC15'
          );
          this.playSfx('slash');
        }
      } else if (f.strangeIllusionTeleportStep < 4) {
        // Phase 3 (3.85s -> 4.0s): Convergence finisher in the sky before releasing!
        f.strangeIllusionTeleportStep = 4;
        target.y = skyY;
        target.strangeSuspendedTimer = 0;
        const baseSkillDmg = f.def.skills[2].damage * (f.baseDamage / 45) * (f.isRageActive ? 1.45 : 1.0);
        this.playSfx('explosion');
        this.triggerShake(10, 0.28);
        this.pool.spawnExplosion(centerX, skyY - 44, 130, '#2DD4BF', this.settings.graphicsQuality);
        this.applyDamage(
          f,
          target,
          baseSkillDmg * 0.42,
          'chro_rush',
          'time',
          f.facing * 320,
          260,
          true,
          0.45,
          true,
          false,
          castId
        );
      }
    } else if ((target && target.hp <= 0) || elapsed >= 0.45) {
      // Target KO'd or protected by Infinity / Shadow Dive -> finish cleanly without soft-locking
      if (target && target.hp > 0) {
        this.pool.spawnFloatingText(
          target.x,
          target.y - 102,
          target.infinityTimer > 0 ? 'VÔ HẠ HẠN!' : 'ĐỘN BÓNG NÉ!',
          '#38BDF8',
          true,
          1.05
        );
      }
      f.strangeIllusionTimer = 0;
    }

    if (f.strangeIllusionTimer <= 0) {
      f.strangeIllusionTimer = 0;
      f.strangeIllusionTargetIdx = -1;
      f.strangeIllusionTeleportStep = -1;
      f.actionLockTimer = 0;
      f.canCancelToSkill = false;
      if (target) target.strangeSuspendedTimer = 0;
    }
  }

  private triggerSukunaCounter(defender: FighterEntity, attacker: FighterEntity): void {
    defender.sukunaCounterTimer = 0;
    defender.invulnTimer = 0.45;
    defender.actionLockTimer = 0.25;
    this.playSfx('crit');
    this.triggerShake(9, 0.22);
    if (attacker.hp > 0 && Math.hypot(attacker.x - defender.x, attacker.y - defender.y) < 320) {
      defender.x = Math.max(48, Math.min(this.map.worldWidth - 48, attacker.x - attacker.facing * 56));
      defender.y = attacker.y;
      defender.facing = attacker.x >= defender.x ? 1 : -1;
    }
    this.pool.spawnSlashTrail(defender.x + defender.facing * 45, defender.y - 46, 0.35, 90, '#DC2626');
    this.pool.spawnFloatingText(defender.x, defender.y - 102, 'PHẢN ĐÒN: TRẢM!', '#F43F5E', true, 1.3);
    if (attacker.hp > 0 && Math.hypot(attacker.x - defender.x, attacker.y - defender.y) < 175) {
      this.applyDamage(
        defender,
        attacker,
        defender.def.skills[2].damage * (defender.isRageActive ? 1.35 : 1.05),
        'suku_counter',
        'chaos',
        defender.facing * 390,
        -260,
        true,
        0.95,
        true,
        true
      );
    }
  }

  private updateBeamClash(dt: number): void {
    if (this.beamClash) {
      const banana = this.fighters[this.beamClash.bananaIdx];
      const bo = this.fighters[this.beamClash.boIdx];
      if (!banana || !bo || banana.hp <= 0 || bo.hp <= 0 || !banana.activeBeam || !bo.activeBeam) {
        if (banana?.activeBeam) banana.activeBeam.clashLocked = false;
        if (bo?.activeBeam) bo.activeBeam.clashLocked = false;
        this.beamClash = null;
        return;
      }

      this.beamClash.timer -= dt;
      this.beamClash.sparkAccum += dt;
      const p = 1 - Math.max(0, this.beamClash.timer) / Math.max(0.01, this.beamClash.maxTimer);
      const midX = (banana.x + bo.x) * 0.5;
      const osc = Math.sin(this.globalTime * 28) * 16;
      let clashX = midX + osc * 0.6;
      if (this.beamClash.winner === 'banana') {
        clashX = midX + (bo.x - midX) * 0.34 * p + osc;
      } else if (this.beamClash.winner === 'bo') {
        clashX = midX + (banana.x - midX) * 0.34 * p + osc;
      }
      const clashY = (banana.y - banana.height * 0.54 + bo.y - bo.height * 0.54) * 0.5;
      this.beamClash.clashX = clashX;
      this.beamClash.clashY = clashY;

      banana.activeBeam.timer = Math.max(banana.activeBeam.timer, this.beamClash.timer + 0.08);
      bo.activeBeam.timer = Math.max(bo.activeBeam.timer, this.beamClash.timer + 0.08);
      banana.actionLockTimer = Math.max(banana.actionLockTimer, this.beamClash.timer + 0.05);
      bo.actionLockTimer = Math.max(bo.actionLockTimer, this.beamClash.timer + 0.05);
      banana.activeBeam.length = Math.max(24, Math.abs(clashX - (banana.x + banana.activeBeam.dir * 26)));
      bo.activeBeam.length = Math.max(24, Math.abs(clashX - (bo.x + bo.activeBeam.dir * 26)));

      if (this.beamClash.sparkAccum >= 0.06) {
        this.beamClash.sparkAccum = 0;
        this.pool.spawnBurst(clashX, clashY, 8, '#FEF08A', 90, 280, 3, 7, 0.32, this.settings.graphicsQuality, 'spark', 40);
        this.pool.spawnBurst(clashX, clashY, 3, '#38BDF8', 40, 140, 4, 8, 0.28, this.settings.graphicsQuality, 'ring', 0);
      }

      if (this.beamClash.timer <= 0) {
        if (this.beamClash.winner === 'banana') {
          bo.activeBeam = null;
          banana.activeBeam.clashLocked = false;
          banana.activeBeam.length = 1380;
          banana.activeBeam.timer = 0.55;
          banana.activeBeam.maxTimer = 0.55;
          banana.activeBeam.thickness = 70;
          banana.activeBeam.tickAccum = 0.14;
          const pushDir = Math.sign(bo.x - banana.x) || banana.facing;
          this.applyDamage(
            banana,
            bo,
            210,
            'banana_milkshake_laser',
            'chaos',
            pushDir * 480,
            -290,
            true,
            1.0,
            false,
            false,
            banana.activeBeam.castId || 0
          );
          this.pool.spawnExplosion(clashX, clashY, 130, '#FACC15', this.settings.graphicsQuality);
          this.pool.spawnFloatingText(clashX, clashY - 88, 'BANANA GUY THẮNG ĐỌ LASER!', '#FACC15', true, 1.3);
        } else if (this.beamClash.winner === 'bo') {
          banana.activeBeam = null;
          bo.activeBeam.clashLocked = false;
          bo.activeBeam.length = 1450;
          bo.activeBeam.timer = 0.55;
          bo.activeBeam.maxTimer = 0.55;
          bo.activeBeam.thickness = 72;
          bo.activeBeam.tickAccum = 0.14;
          const pushDir = Math.sign(banana.x - bo.x) || bo.facing;
          this.applyDamage(
            bo,
            banana,
            210,
            'bo_milk_beam',
            'chaos',
            pushDir * 480,
            -290,
            true,
            1.0,
            false,
            false,
            bo.activeBeam.castId || 0
          );
          this.pool.spawnExplosion(clashX, clashY, 130, '#38BDF8', this.settings.graphicsQuality);
          this.pool.spawnFloatingText(clashX, clashY - 88, 'BÒ CHIẾN BINH THẮNG ĐỌ BEAM!', '#38BDF8', true, 1.3);
        } else {
          banana.activeBeam = null;
          bo.activeBeam = null;
          const dirBanana = Math.sign(banana.x - bo.x) || -1;
          banana.vx = dirBanana * 420;
          banana.vy = -220;
          banana.grounded = false;
          banana.actionLockTimer = 0.35;
          bo.vx = -dirBanana * 420;
          bo.vy = -220;
          bo.grounded = false;
          bo.actionLockTimer = 0.35;
          this.pool.spawnExplosion(clashX, clashY, 155, '#FEF08A', this.settings.graphicsQuality);
          this.pool.spawnFloatingText(clashX, clashY - 88, 'ĐỌ LASER HÒA! TRIỆT TIÊU!', '#FEF08A', true, 1.28);
        }
        this.playSfx('explosion');
        this.triggerShake(16, 0.5);
        this.beamClash = null;
      }
      return;
    }

    for (let i = 0; i < this.fighters.length; i++) {
      const fA = this.fighters[i];
      if (!fA.activeBeam || fA.hp <= 0 || fA.activeBeam.clashResolved) continue;
      for (let j = i + 1; j < this.fighters.length; j++) {
        const fB = this.fighters[j];
        if (!fB.activeBeam || fB.hp <= 0 || fB.activeBeam.clashResolved || fA.team === fB.team) continue;

        let banana: FighterEntity | null = null;
        let bo: FighterEntity | null = null;
        if (
          fA.def.id === 'banana_guy' &&
          fA.activeBeam.skillId === 'banana_milkshake_laser' &&
          fB.def.id === 'bo_chien_binh' &&
          fB.activeBeam.skillId === 'bo_milk_beam'
        ) {
          banana = fA;
          bo = fB;
        } else if (
          fB.def.id === 'banana_guy' &&
          fB.activeBeam.skillId === 'banana_milkshake_laser' &&
          fA.def.id === 'bo_chien_binh' &&
          fA.activeBeam.skillId === 'bo_milk_beam'
        ) {
          banana = fB;
          bo = fA;
        }
        if (!banana || !bo || !banana.activeBeam || !bo.activeBeam) continue;

        const timeDiff = Math.abs(
          (banana.activeBeam.startedAt ?? this.globalTime) - (bo.activeBeam.startedAt ?? this.globalTime)
        );
        if (timeDiff > 0.3) continue;

        const yCond = (banana.grounded && bo.grounded) || Math.abs(banana.y - bo.y) <= 100;
        if (!yCond) continue;

        const facingCond =
          (bo.x - banana.x) * banana.activeBeam.dir >= -30 &&
          (banana.x - bo.x) * bo.activeBeam.dir >= -30 &&
          Math.abs(banana.x - bo.x) <= 1450;
        if (!facingCond) continue;

        const roll = Math.random();
        const winner: 'banana' | 'bo' | 'draw' = roll < 0.4 ? 'banana' : roll < 0.8 ? 'bo' : 'draw';
        const clashX = (banana.x + bo.x) * 0.5;
        const clashY = (banana.y - banana.height * 0.54 + bo.y - bo.height * 0.54) * 0.5;

        banana.activeBeam.clashLocked = true;
        banana.activeBeam.clashResolved = true;
        bo.activeBeam.clashLocked = true;
        bo.activeBeam.clashResolved = true;
        banana.activeBeam.timer = 0.98;
        banana.activeBeam.maxTimer = 0.98;
        bo.activeBeam.timer = 0.98;
        bo.activeBeam.maxTimer = 0.98;
        banana.actionLockTimer = 0.95;
        bo.actionLockTimer = 0.95;

        this.beamClash = {
          bananaIdx: banana.index,
          boIdx: bo.index,
          winner,
          timer: 0.9,
          maxTimer: 0.9,
          clashX,
          clashY,
          sparkAccum: 0,
        };
        this.playSfx('rage');
        this.triggerShake(10, 0.35);
        this.pool.spawnBurst(clashX, clashY, 18, '#FDE047', 110, 320, 4, 9, 0.42, this.settings.graphicsQuality, 'spark', 20);
        this.pool.spawnFloatingText(clashX, clashY - 96, 'ĐỌ LASER CHUỐI VS BEAM SỮA! ⚡', '#FDE047', true, 1.32);
        return;
      }
    }
  }

  private resolveFighterAttacks(dt: number): void {
    for (const attacker of this.fighters) {
      if (attacker.hp <= 0) continue;
      const enemies = this.getEnemies(attacker, true);

      // 1. Melee Hitbox Check (hits enemy fighters AND enemy minions once per swing)
      const hb = attacker.activeHitbox;
      if (hb.active) {
        const hx = attacker.x + hb.offsetX - hb.w * 0.5;
        const hy = attacker.y + hb.offsetY - hb.h * 0.5;

        if (!hb.hitFighterIndices) hb.hitFighterIndices = [];
        for (const defender of enemies) {
          if (defender.hp <= 0 || hb.hitFighterIndices.includes(defender.index)) continue;
          const dx = defender.x - defender.width * 0.5;
          const dy = defender.y - defender.height;

          const overlap =
            hx < dx + defender.width &&
            hx + hb.w > dx &&
            hy < dy + defender.height &&
            hy + hb.h > dy;

          if (overlap) {
            const wasBasicDelivered = hb.hitDelivered;
            hb.hitFighterIndices.push(defender.index);
            hb.hitDelivered = true;
            this.applyDamage(
              attacker,
              defender,
              hb.damage,
              hb.skillId,
              hb.element,
              hb.knockbackX,
              hb.knockbackY,
              Boolean(hb.forceCrit),
              hb.stunDuration || 0,
              hb.guardBreak || false,
              false,
              hb.castId || 0
            );
            if (!wasBasicDelivered && hb.skillId === 'basic' && attacker.def.id === 'volt' && defender.hp > 0) {
              attacker.kashimoBasicHits += 1;
              if (attacker.kashimoBasicHits >= 11) {
                attacker.kashimoBasicHits = 0;
                this.playSfx('thunder');
                this.triggerShake(7, 0.18);
                this.pool.spawnBurst(defender.x, defender.y - 46, 16, '#FDE047', 80, 240, 3, 7, 0.35, this.settings.graphicsQuality, 'spark', 0);
                this.pool.spawnFloatingText(defender.x, defender.y - 108, 'ĐẤM SÉT THỨ 11!', '#38BDF8', true, 1.2);
                this.applyDamage(
                  attacker,
                  defender,
                  attacker.baseDamage * 0.72,
                  'volt_11_punch',
                  'electric',
                  attacker.facing * 320,
                  -200,
                  true,
                  0.45,
                  true,
                  false,
                  ++this.skillCastSeq
                );
              }
            }
          }
        }

        for (const m of this.minions) {
          if (!this.isEnemyMinion(attacker, m) || m.hp <= 0) continue;
          if (hb.hitMinionIds && hb.hitMinionIds.includes(m.id)) continue;
          const mx = m.x - 16;
          const my = m.y - 54;
          const overlapMinion =
            hx < mx + 32 &&
            hx + hb.w > mx &&
            hy < my + 54 &&
            hy + hb.h > my;
          if (overlapMinion) {
            if (!hb.hitMinionIds) hb.hitMinionIds = [];
            hb.hitMinionIds.push(m.id);
            this.applyDamageToMinion(
              attacker,
              m,
              hb.damage,
              hb.element,
              hb.knockbackX,
              hb.knockbackY,
              hb.stunDuration || 0,
              Boolean(hb.forceCrit)
            );
          }
        }

        if (attacker.team === 0 && this.raidPillars.length > 0) {
          for (const pillar of this.raidPillars) {
            if (pillar.hp <= 0) continue;
            const px = pillar.x - 24;
            const py = pillar.y - 108;
            if (hx < px + 48 && hx + hb.w > px && hy < py + 108 && hy + hb.h > py) {
              if (!hb.hitMinionIds) hb.hitMinionIds = [];
              if (!hb.hitMinionIds.includes(pillar.id)) {
                hb.hitMinionIds.push(pillar.id);
                this.applyDamageToRaidPillar(attacker, pillar, hb.damage);
              }
            }
          }
        }
      }

      // BảoC Skill 2 ("Lấy Thịt Đè Người") landing check after melee hitbox pass
      if (attacker.baocSlamActive) {
        if (hb.hitDelivered || (hb.hitMinionIds && hb.hitMinionIds.length > 0)) {
          attacker.baocSlamHitAny = true;
        }
        if (attacker.grounded || attacker.actionLockTimer <= 0) {
          attacker.baocSlamActive = false;
          this.playSfx('heavy');
          this.triggerShake(9, 0.22);
          this.pool.spawnExplosion(attacker.x, attacker.y - 18, 115, '#EA580C', this.settings.graphicsQuality);
          this.breakPlatformsNear(attacker.x, attacker.y - 14, 130, attacker);
          if (!attacker.baocSlamHitAny) {
            const baocSlamDmg =
              attacker.def.skills[1].damage *
              (attacker.isRageActive ? 1.25 : 1) *
              (attacker.baseDamage / 45);
            this.spawnSlamShockwave(
              attacker,
              baocSlamDmg,
              attacker.baocSlamCastId || ++this.skillCastSeq,
              '#EA580C'
            );
          }
        }
      }

      // 2. Active Beam Check (Bò Chiến Binh Milk Beam, Banana Guy Milkshake Laser & Bình Tubi Red Lasers)
      const beam = attacker.activeBeam;
      if (beam && !beam.clashLocked && beam.tickAccum >= 0.14) {
        beam.tickAccum = 0;
        const beamY = attacker.y - attacker.height * 0.54;

        const pointToSegDist = (px: number, py: number, ax: number, ay: number, bx: number, by: number): number => {
          const sdx = bx - ax;
          const sdy = by - ay;
          const lenSq = sdx * sdx + sdy * sdy;
          const t = lenSq > 0 ? Math.max(0, Math.min(1, ((px - ax) * sdx + (py - ay) * sdy) / lenSq)) : 0;
          return Math.hypot(px - (ax + t * sdx), py - (ay + t * sdy));
        };

        const checkBeamHitsTarget = (cx: number, cy: number, pad: number): { hit: boolean; kbDir: number } => {
          if (beam.mode === 'aimed') {
            const ang = beam.aimAngle ?? (beam.dir === 1 ? 0 : Math.PI);
            const ax = attacker.x;
            const ay = beamY;
            const bx = ax + Math.cos(ang) * beam.length;
            const by = ay + Math.sin(ang) * beam.length;
            const d = pointToSegDist(cx, cy, ax, ay, bx, by);
            return { hit: d <= beam.thickness * 0.65 + pad, kbDir: Math.cos(ang) >= 0 ? 1 : -1 };
          }
          if (beam.mode === 'both') {
            const hitY = Math.abs(cy - beamY) <= beam.thickness * 0.8 + pad;
            const hitX = Math.abs(cx - attacker.x) <= beam.length + pad;
            return { hit: hitY && hitX, kbDir: cx >= attacker.x ? 1 : -1 };
          }
          const startX = attacker.x + beam.dir * 20;
          const endX = startX + beam.dir * beam.length;
          const minX = Math.min(startX, endX);
          const maxX = Math.max(startX, endX);
          const hit = cx + pad * 0.6 >= minX && cx - pad * 0.6 <= maxX && Math.abs(cy - beamY) <= beam.thickness * 0.8 + pad;
          return { hit, kbDir: beam.dir };
        };

        for (const defender of enemies) {
          if (defender.hp <= 0) continue;
          const res = checkBeamHitsTarget(defender.x, defender.y - defender.height * 0.5, 40);
          if (res.hit) {
            this.applyDamage(
              attacker,
              defender,
              beam.damagePerSecond * 0.14,
              beam.skillId,
              'chaos',
              res.kbDir * 190,
              -120,
              false,
              0.15,
              true,
              false,
              beam.castId || 0
            );
          }
        }

        for (const m of this.minions) {
          if (!this.isEnemyMinion(attacker, m) || m.hp <= 0) continue;
          const res = checkBeamHitsTarget(m.x, m.y - 26, 26);
          if (res.hit) {
            this.applyDamageToMinion(
              attacker,
              m,
              beam.damagePerSecond * 0.14,
              'chaos',
              res.kbDir * 190,
              -120,
              0.15,
              false
            );
          }
        }

        if (attacker.team === 0 && this.raidPillars.length > 0) {
          for (const pillar of this.raidPillars) {
            if (pillar.hp <= 0) continue;
            const res = checkBeamHitsTarget(pillar.x, pillar.y - 54, 28);
            if (res.hit) {
              this.applyDamageToRaidPillar(attacker, pillar, beam.damagePerSecond * 0.14);
            }
          }
        }
      }

      // 3. Gojo Domain Expansion (Lãnh Địa: Vô Lượng Không Xứ) - Contact / Ram Deals 100% Crit Damage!
      if (
        attacker.def.id === 'gojo' &&
        attacker.isRageActive &&
        attacker.hp > 0
      ) {
        const ramDir = attacker.vx !== 0 ? Math.sign(attacker.vx) : attacker.facing;
        if (attacker.gojoContactCooldown <= 0) {
          let hitAnyEnemy = false;
          for (const defender of enemies) {
            if (defender.hp <= 0) continue;
            const hitX = Math.abs(attacker.x - defender.x) < attacker.width * 0.72 + defender.width * 0.5;
            const hitY =
              Math.abs((attacker.y - attacker.height * 0.5) - (defender.y - defender.height * 0.5)) <
              attacker.height * 0.68;
            if (hitX && hitY) {
              hitAnyEnemy = true;
              this.pool.spawnBurst(defender.x, defender.y - 45, 10, '#C084FC', 80, 220, 3, 7, 0.35, this.settings.graphicsQuality, 'ring', 0);
              this.applyDamage(
                attacker,
                defender,
                attacker.baseDamage * 0.95,
                'gojo_domain_ram',
                'chaos',
                ramDir * 210,
                -140,
                true,
                0,
                true
              );
            }
          }
          if (hitAnyEnemy) {
            attacker.gojoContactCooldown = 0.42;
          }
        }

        for (const m of this.minions) {
          if (!this.isEnemyMinion(attacker, m) || m.hp <= 0 || (m.invulnTimer || 0) > 0) continue;
          const hitX = Math.abs(attacker.x - m.x) < attacker.width * 0.72 + 18;
          const hitY = Math.abs((attacker.y - attacker.height * 0.5) - (m.y - 26)) < attacker.height * 0.68;
          if (hitX && hitY) {
            m.invulnTimer = 0.42;
            this.applyDamageToMinion(attacker, m, attacker.baseDamage * 0.95, 'chaos', ramDir * 210, -140, 0, true);
          }
        }
      }
    }
    void dt;
  }

  private applyDamageToMinion(
    attacker: FighterEntity | null,
    m: MinionEntity,
    rawDamage: number,
    element: ElementType,
    kbX: number,
    kbY: number,
    stunDur = 0,
    forceCrit = false
  ): void {
    if (m.hp <= 0) return;
    if (attacker && attacker.rootTimer > 0) return;

    let dmg = rawDamage;
    if (attacker) {
      if (
        attacker.def.id === 'sukuna' ||
        attacker.def.id === 'gojo' ||
        attacker.def.id === 'glacius' ||
        attacker.def.id === 'spiderman'
      ) {
        dmg *= 1.5;
      } else if (attacker.def.id === 'jungle_boy') {
        dmg *= 1.2;
      } else if (
        attacker.def.id === 'xi_beo' ||
        attacker.def.id === 'megumi' ||
        attacker.def.id === 'goat'
      ) {
        dmg *= 1.3;
      }
      if (attacker.spiderBuffTimer > 0) {
        dmg *= 1.28;
      }
      if (attacker.def.id === 'goku') {
        const missingRatio = Math.max(0, 1 - attacker.hp / Math.max(1, attacker.maxHp));
        dmg *= 1 + missingRatio * 0.65;
      }
      if (attacker.isRageActive) dmg *= attacker.def.id === 'megumi' ? 1.11 : 1.22;
      if (attacker.def.id === 'goat' && attacker.hp <= attacker.maxHp * 0.7) dmg *= 1.1;
      if (attacker.lmsTimer > 0) dmg *= 1.35;
      else if (attacker.def.id === 'megumi' && attacker.isRageActive) dmg *= 1.175;
      if (attacker.chiliTimer > 0) dmg *= 1.15;
      if (attacker.executeDmgPct > 0 && m.hp / Math.max(1, m.maxHp) <= 0.45) {
        dmg *= 1 + attacker.executeDmgPct;
      }
      if (this.isTowerMonsterFloor && attacker.team === 1) {
        dmg *= 1.5; // Tower monsters deal 1.5x damage
      }
    }

    dmg *= getElementWeatherMultiplier(element, this.weather, this.config.weatherEffectsEnabled);

    const isCrit =
      forceCrit ||
      (attacker ? (attacker.def.id === 'gojo' && attacker.isRageActive) || Math.random() < Math.min(0.95, attacker.critRate) : false);
    if (isCrit) {
      dmg *= 1.55 + (attacker ? attacker.critDamageBonus : 0);
    }

    const finalDmg = Math.max(1, Math.round(dmg));
    m.hp = Math.max(0, m.hp - finalDmg);
    m.hitFlashTimer = 0.12;
    m.squashX = 0.78;
    m.squashY = 1.24;

    const weight = m.weight || 0.9;
    m.vx = kbX / weight;
    if (kbY !== 0) {
      m.vy = kbY / weight;
      if (kbY < -60) m.grounded = false;
    }
    if (stunDur > 0) {
      m.stunTimer = Math.max(m.stunTimer || 0, stunDur);
    }

    if (this.settings.combatEffects) {
      this.pool.spawnHitEffect(
        m.x,
        m.y - 28,
        isCrit ? '#FACC15' : attacker ? attacker.def.primaryColor : '#F97316',
        isCrit,
        this.settings.graphicsQuality
      );
      if (m.kind === 'shadow_clone') {
        this.pool.spawnBurst(m.x, m.y - 26, 5, '#818CF8', 60, 180, 2, 5, 0.25, this.settings.graphicsQuality, 'spark');
      }
    }
    this.pool.spawnFloatingText(
      m.x,
      m.y - 68,
      isCrit ? `${finalDmg} CRIT!` : `${finalDmg}`,
      isCrit ? '#FACC15' : '#E2E8F0',
      isCrit,
      0.85
    );
    if (isCrit) {
      this.playSfx('crit');
    } else {
      this.playSfx(Math.abs(kbX) > 260 ? 'heavy' : 'punch');
    }
  }

  private applyDamage(
    attacker: FighterEntity,
    defender: FighterEntity,
    rawDamage: number,
    skillId: string,
    element: ElementType,
    kbX: number,
    kbY: number,
    forceCrit: boolean,
    stunDur: number,
    guardBreak: boolean,
    isReflected = false,
    castId = 0
  ): void {
    if (defender.hp <= 0 || defender.invulnTimer > 0) return;
    if (attacker.rootTimer > 0 && attacker.index !== defender.index) return;

    // Megumi Passive: Độn Bóng Địa Hạ evades incoming enemy attacks & skills while underground!
    if (defender.megumiShadowTimer > 0 && attacker.index !== defender.index) {
      this.pool.spawnBurst(defender.x, defender.y - 8, 6, '#38BDF8', 40, 120, 3, 6, 0.25, this.settings.graphicsQuality, 'smoke', 0);
      this.pool.spawnFloatingText(defender.x, defender.y - 54, 'ĐỘN BÓNG NÉ!', '#38BDF8', false, 0.98);
      return;
    }

    // Gojo Limitless Infinity Barrier: blocks incoming enemy attacks & skills
    if (defender.infinityTimer > 0 && attacker.index !== defender.index) {
      this.playSfx('block');
      this.pool.spawnBurst(defender.x, defender.y - 45, 6, '#38BDF8', 40, 120, 3, 6, 0.28, this.settings.graphicsQuality, 'ring', 0);
      this.pool.spawnFloatingText(defender.x, defender.y - 102, 'VÔ HẠ HẠN!', '#38BDF8', true, 1.05);
      return;
    }

    // Kashimo Passive: Miễn nhiễm hoàn toàn với sát thương và choáng từ Sấm Sét (Điện)!
    if (defender.def.id === 'volt' && element === 'electric') {
      this.pool.spawnBurst(defender.x, defender.y - 46, 6, '#FDE047', 45, 130, 2.5, 5, 0.25, this.settings.graphicsQuality, 'spark', 0);
      this.pool.spawnFloatingText(defender.x, defender.y - 100, 'MIỄN NHIỄM SÉT!', '#FDE047', true, 1.05);
      return;
    }

    // 0. Invisibility 70% Evasion in 1v1 PvP (Local & Online)
    if (
      (this.config.mode === 'local_1v1' || this.isOnlineHost) &&
      defender.invisTimer > 0 &&
      attacker.index !== defender.index &&
      Math.random() < 0.7
    ) {
      this.pool.spawnFloatingText(defender.x, defender.y - 96, 'MISS! (TÀNG HÌNH)', '#38BDF8', false, 1.05);
      this.playSfx('dash');
      return;
    }

    // 0.5 Spider-Man Passive: Spider-Sense Reflex Dodge (10% vs non-guard-break hits when free to move)
    if (
      defender.def.id === 'spiderman' &&
      !guardBreak &&
      !defender.isBlocking &&
      defender.stunTimer <= 0 &&
      defender.freezeTimer <= 0 &&
      defender.rootTimer <= 0 &&
      attacker.index !== defender.index &&
      Math.random() < 0.1
    ) {
      this.pool.spawnFloatingText(defender.x, defender.y - 102, 'GIÁC QUAN NHỆN! NÉ!', '#F8FAFC', false, 1.0);
      this.playSfx('dash');
      return;
    }

    // 1. Mahoraga Adaptation Check!
    if (defender.def.id === 'mahoraga' && skillId !== 'basic') {
      const canonicalSkill = attacker.def.skills.find(
        (s) =>
          s.id === skillId ||
          (skillId === 'bomb' && s.id === 'boom_toss') ||
          (skillId === 'bo_milk_beam' && s.id === 'bo_milk')
      );
      const adaptKey = canonicalSkill ? canonicalSkill.id : skillId;
      if (defender.adaptedSkills.has(adaptKey) || defender.adaptedSkills.has(skillId)) {
        this.pool.spawnFloatingText(defender.x, defender.y - 98, 'MIỄN NHIỄM (ADAPTED)!', '#FDE047', true, 1.15);
        this.playSfx('adapt');
        return;
      }
    }

    // 1.5 Bình Tubi Passive: After 36 hits analyzed, lock & reflect only 1 incoming enemy skill type!
    if (
      defender.def.id === 'binh_tubi' &&
      !isReflected &&
      attacker.index !== defender.index &&
      defender.binhAnalyzeHits >= 36 &&
      defender.binhReflectCooldown <= 0 &&
      skillId !== 'basic' &&
      skillId !== 'gojo_domain_ram' &&
      skillId !== 'binh_self_boom' &&
      skillId !== 'binh_reflect'
    ) {
      const canonicalSkill = attacker.def.skills.find(
        (s) =>
          s.id === skillId ||
          (skillId === 'bomb' && s.id === 'boom_toss') ||
          (skillId === 'bo_milk_beam' && s.id === 'bo_milk') ||
          (skillId === 'banana_milkshake_laser' && s.id === 'banana_roll') ||
          (skillId === 'binh_aim_laser' && s.id === 'binh_red_laser') ||
          (skillId === 'binh_dual_laser' && s.id === 'binh_leap_wave') ||
          (skillId === 'sera_holy_orb' && s.id === 'sera_orb') ||
          (skillId === 'volt_orb_beams' && s.id === 'volt_bolt') ||
          (skillId === 'suku_counter' && s.id === 'sukuna_counter')
      );
      const reflectKey = canonicalSkill ? canonicalSkill.id : skillId;
      if (!defender.binhReflectedSkillId || defender.binhReflectedSkillId === reflectKey) {
        const firstLock = !defender.binhReflectedSkillId;
        if (firstLock) {
          defender.binhReflectedSkillId = reflectKey;
          defender.binhReflectedSkillName = canonicalSkill ? canonicalSkill.name : reflectKey;
        }
        defender.binhReflectCooldown = 1.6;
        defender.invulnTimer = Math.max(defender.invulnTimer, 0.35);
        defender.facing = attacker.x >= defender.x ? 1 : -1;
        this.playSfx('adapt');
        this.pool.spawnBurst(defender.x, defender.y - 46, 16, '#EF4444', 80, 250, 4, 8, 0.42, this.settings.graphicsQuality, 'ring', 0);
        this.pool.spawnFloatingText(
          defender.x,
          defender.y - 114,
          firstLock && defender.binhReflectedSkillName
            ? `KHÓA PHẢN: ${defender.binhReflectedSkillName}!`
            : 'PHẢN CHIÊU!',
          '#EF4444',
          true,
          1.26
        );

        if (skillId === 'bo_milk_beam') {
          this.fireBoMilkBeam(defender);
        } else if (canonicalSkill) {
          this.dispatchCharacterSkill(defender, attacker, attacker.def.id, canonicalSkill.slot, 1.0, ++this.skillCastSeq);
        } else {
          this.applyDamage(
            defender,
            attacker,
            rawDamage * 1.15,
            'binh_reflect',
            element,
            -kbX || defender.facing * 320,
            kbY || -220,
            false,
            stunDur,
            true,
            true,
            ++this.skillCastSeq
          );
        }
        return;
      }
    }

    // 2. Kensei Parry & Sukuna Counter Stance Checks!
    if (!isReflected && defender.parryTimer > 0) {
      defender.parryTimer = 0;
      defender.invulnTimer = 0.4;
      this.playSfx('crit');
      this.pool.spawnSlashTrail(defender.x + defender.facing * 45, defender.y - 45, 0, 80, '#FFFFFF');
      this.pool.spawnFloatingText(defender.x, defender.y - 98, 'PHẢN ĐÒN!', '#FFFFFF', true, 1.3);
      if (Math.hypot(attacker.x - defender.x, attacker.y - defender.y) < 165) {
        this.applyDamage(
          defender,
          attacker,
          defender.def.skills[2].damage * (defender.isRageActive ? 1.35 : 1),
          'kens_parry',
          'physical',
          defender.facing * 380,
          -260,
          true,
          defender.isRageActive ? 1.2 : 0.4,
          true,
          true
        );
      }
      return;
    }

    if (!isReflected && defender.sukunaCounterTimer > 0) {
      this.triggerSukunaCounter(defender, attacker);
      return;
    }

    // 2.5 Tanjiro Rage C1: Huyễn Nhật Hồng (speed-blink behind attacker and counter-slash with fire)
    if (!isReflected && defender.tanjiroCounterTimer > 0 && attacker.index !== defender.index) {
      defender.tanjiroCounterTimer = 0;
      defender.invulnTimer = Math.max(defender.invulnTimer, 0.42);
      defender.actionLockTimer = 0.22;
      this.playSfx('crit');
      this.triggerShake(8, 0.2);
      if (attacker.hp > 0 && Math.hypot(attacker.x - defender.x, attacker.y - defender.y) < 380) {
        defender.x = Math.max(48, Math.min(this.map.worldWidth - 48, attacker.x - attacker.facing * 56));
        defender.y = attacker.y;
        defender.facing = attacker.x >= defender.x ? 1 : -1;
      }
      this.pool.spawnBurst(defender.x, defender.y - 45, 16, '#F97316', 75, 220, 3, 7, 0.35, this.settings.graphicsQuality, 'spark', 0);
      this.pool.spawnSlashTrail(defender.x + defender.facing * 45, defender.y - 46, 0.3, 95, '#FB923C');
      this.pool.spawnFloatingText(defender.x, defender.y - 104, 'HUYỄN NHẬT HỒNG: PHẢN TRẢM!', '#F97316', true, 1.25);
      if (attacker.hp > 0 && Math.hypot(attacker.x - defender.x, attacker.y - defender.y) < 185) {
        this.applyDamage(
          defender,
          attacker,
          defender.def.skills[0].damage * (defender.isRageActive ? 1.45 : 1.15),
          'tanjiro_huyen_nhat_hong',
          'fire',
          defender.facing * 360,
          -250,
          true,
          0.65,
          true,
          true
        );
        attacker.burnTimer = Math.max(attacker.burnTimer, 2.5);
        attacker.burnDps = 18;
      }
      return;
    }

    // 3. Doraemon Reflect Cape Check!
    if (!isReflected && defender.reflectTimer > 0) {
      this.playSfx('block');
      const reflectMult = defender.isRageActive ? 1.4 : 0.85;
      this.pool.spawnFloatingText(defender.x, defender.y - 96, 'PHẢN SÁT THƯƠNG!', '#EF4444', true, 1.15);
      if (Math.hypot(attacker.x - defender.x, attacker.y - defender.y) < 150) {
        this.applyDamage(
          defender,
          attacker,
          rawDamage * reflectMult,
          'dora_cape',
          'chaos',
          -kbX,
          -200,
          false,
          0,
          false,
          true
        );
      }
      return;
    }

    // 3.2 Hakari Shutter Doors (C1): Melee attacks are blocked & attacker is pushed back!
    // (Projectiles are intercepted & shatter the door directly in updateProjectiles without knockback.)
    if (
      !isReflected &&
      defender.hakariShutterTimer > 0 &&
      attacker.index !== defender.index &&
      skillId !== 'hakari_steel_ball'
    ) {
      defender.hakariShutterTimer = 0;
      const away = attacker.x >= defender.x ? 1 : -1;
      attacker.vx = (away * HAKARI_CONSTANTS.SHUTTER_MELEE_KB_X) / Math.max(0.7, attacker.weight);
      attacker.vy = HAKARI_CONSTANTS.SHUTTER_MELEE_KB_Y;
      attacker.grounded = false;
      attacker.activeHitbox.active = false;
      attacker.actionLockTimer = 0;
      if (attacker.def.id !== 'steve') {
        attacker.stunTimer = Math.max(attacker.stunTimer, HAKARI_CONSTANTS.SHUTTER_MELEE_STUN_SEC * attacker.statusResistFactor);
      }
      this.playSfx('block');
      this.triggerShake(7, 0.16);
      this.pool.spawnBurst(defender.x + away * 28, defender.y - 48, 14, '#86EFAC', 70, 220, 3, 7, 0.34, this.settings.graphicsQuality, 'shard', 200);
      this.pool.spawnFloatingText(defender.x, defender.y - 110, 'CỬA CHỚP ĐẨY LÙI!', '#4ADE80', true, 1.16);
      return;
    }

    // 3.3 Jungle Boy Rage C3 Counter stance
    if (!isReflected && defender.jbCounterTimer > 0 && attacker.index !== defender.index) {
      defender.jbCounterTimer = 0;
      const away = attacker.x >= defender.x ? 1 : -1;
      defender.x = Math.max(58, Math.min(this.map.worldWidth - 58, attacker.x - away * 64));
      defender.y = attacker.y;
      defender.facing = away;
      this.playSfx('crit');
      this.triggerShake(11, 0.25);
      this.triggerFlash('#22C55E', 0.18);
      this.pool.spawnBurst(attacker.x, attacker.y - 48, 22, '#4ADE80', 100, 320, 4, 8, 0.4, this.settings.graphicsQuality, 'spark', 120);
      this.pool.spawnFloatingText(defender.x, defender.y - 118, 'PHẢN ĐÒN RỪNG XANH!', '#4ADE80', true, 1.3);
      this.applyDamage(
        defender,
        attacker,
        135 * (defender.baseDamage / 50),
        'jb_vine_pull',
        'physical',
        away * 460,
        -280,
        true,
        1.1,
        true,
        true,
        ++this.skillCastSeq
      );
      return;
    }

    // 3.5 Banana Guy Giáp Vỏ Chuối (Rage C3): Enemy attacking Banana Guy is counter-stunned & knocked back!
    if (!isReflected && attacker.index !== defender.index && defender.bananaPeelArmorTimer > 0) {
      const away = attacker.x >= defender.x ? 1 : -1;
      if (attacker.def.id !== 'steve') {
        attacker.stunTimer = Math.max(attacker.stunTimer, 1.35 * attacker.statusResistFactor);
      }
      attacker.vx = away * 540;
      attacker.vy = -280;
      attacker.grounded = false;
      attacker.isBlocking = false;
      attacker.activeHitbox.active = false;
      attacker.actionLockTimer = 0;
      this.playSfx('heavy');
      this.pool.spawnBurst(defender.x, defender.y - 44, 12, '#FACC15', 80, 260, 4, 8, 0.38, this.settings.graphicsQuality, 'spark', 220);
      this.pool.spawnFloatingText(attacker.x, attacker.y - 104, 'GIÁP VỎ CHUỐI! CHOÁNG!', '#FACC15', true, 1.15);
    }

    // 4. Calculate Multipliers (Passives, Counter Matchup, Rage, Weather, Combo Scaling)
    let dmg = rawDamage;
    if (
      attacker.def.id === 'sukuna' ||
      attacker.def.id === 'gojo' ||
      attacker.def.id === 'glacius' ||
      attacker.def.id === 'spiderman'
    ) {
      dmg *= 1.5;
    } else if (attacker.def.id === 'jungle_boy') {
      dmg *= 1.2;
    } else if (
      attacker.def.id === 'xi_beo' ||
      attacker.def.id === 'megumi' ||
      attacker.def.id === 'goat'
    ) {
      dmg *= 1.3;
    }
    if (attacker.spiderBuffTimer > 0) {
      dmg *= 1.28;
    }
    const counter = getCounterRelation(attacker.def.id, defender.def.id);
    dmg *= counter.damageMultiplier;

    // Special Tactical Counter Interactions
    if (attacker.def.id === 'pyra' && defender.def.id === 'bo_chien_binh' && defender.milkCharge > 0) {
      defender.milkCharge = Math.max(0, defender.milkCharge - 0.9);
    }
    if (attacker.def.id === 'volt' && defender.def.isMetallic) {
      dmg *= 1.12; // Natural electric conduction bonus vs metal fighters
    }
    if (attacker.def.id === 'goku') {
      const missingRatio = Math.max(0, 1 - attacker.hp / Math.max(1, attacker.maxHp));
      dmg *= 1 + missingRatio * 0.65;
    }
    if (attacker.def.id === 'chronos' && defender.def.id === 'mahoraga' && skillId === 'chro_rush') {
      // Chronos temporal rush disrupts adaptation build-up
      for (const k of Object.keys(defender.adaptationCounts)) {
        if (!defender.adaptedSkills.has(k) && defender.adaptationCounts[k] > 0) {
          defender.adaptationCounts[k] = Math.max(0, defender.adaptationCounts[k] - 1);
          break;
        }
      }
    }

    // Doraemon Passive (<25% HP: Skill Damage +50%, Defense -10%)
    if (attacker.def.id === 'doraemon' && attacker.hp < attacker.maxHp * 0.25 && skillId !== 'basic') {
      dmg *= 1.5;
    }

    // Luffy Gear 4: +55% basic attack damage for 10s
    if (attacker.luffyGear4Timer > 0 && skillId === 'basic') {
      dmg *= 1.55;
    }

    // Tanjiro Passive: Nhịp Đập Cuối Cùng (<40% HP: +22% DMG & +25% Crit)
    const tanjiroPassiveActive =
      attacker.def.id === 'kensei' && attacker.hp > 0 && attacker.hp < attacker.maxHp * 0.4;
    if (tanjiroPassiveActive) {
      dmg *= 1.22;
    }

    // Accessory: Ngọc Huyền Bí (Tăng sát thương chiêu thức)
    if (attacker.skillDmgPct > 0 && skillId !== 'basic') {
      dmg *= 1 + attacker.skillDmgPct;
    }

    // Accessory: Đoản Đao Kết Liễu (+DMG lên mục tiêu dưới 45% HP)
    if (attacker.executeDmgPct > 0 && defender.hp / Math.max(1, defender.maxHp) <= 0.45) {
      dmg *= 1 + attacker.executeDmgPct;
    }

    // Ninja / Mít Tơ Bít Rage Invis First Strike
    if (attacker.invisFirstStrikeReady) {
      dmg *= 1.6;
      attacker.invisFirstStrikeReady = false;
      attacker.invisTimer = 0;
    }

    // Rage Damage Boost (Megumi's 50% Mahoraga Rage grants half of Mahoraga's Rage + LMS boosts)
    if (attacker.isRageActive) dmg *= attacker.def.id === 'megumi' ? 1.11 : 1.22;
    if (attacker.def.id === 'goat' && attacker.hp <= attacker.maxHp * 0.7) dmg *= 1.1;
    if (attacker.lmsTimer > 0) dmg *= 1.35;
    else if (attacker.def.id === 'megumi' && attacker.isRageActive) dmg *= 1.175;
    if (attacker.chiliTimer > 0) dmg *= 1.15;
    if (attacker.bossWeakenTimer > 0) dmg *= 0.82; // Hư Không Ăn Mòn (-18% sát thương gây ra)
    if (attacker.bossSlayerTimer > 0) dmg *= 1.35; // Cuồng Chiến Diệt Boss (+35% sát thương)
    if (this.isTowerMonsterFloor && attacker.team === 1) {
      dmg *= 1.5; // Tower monsters deal 1.5x damage
    }

    // Weather Element Multiplier
    dmg *= getElementWeatherMultiplier(element, this.weather, this.config.weatherEffectsEnabled);

    // Thunderstorm Metal Conduction bonus
    if (element === 'electric' && defender.def.isMetallic) {
      dmg *= 1.22;
    }

    // Critical Hit Roll (Gojo Rage Infinite Void = 100% Crit Rate!)
    const isCrit =
      forceCrit ||
      (attacker.def.id === 'gojo' && attacker.isRageActive) ||
      Math.random() < Math.min(0.95, attacker.critRate + (tanjiroPassiveActive ? 0.25 : 0));
    if (isCrit) {
      dmg *= 1.65 + attacker.critDamageBonus;
      attacker.critsLanded += 1;
    }

    // Combo Scaling (prevents infinite 100-0 loops)
    const comboScale = Math.max(0.42, 1 - defender.juggleHitsTaken * 0.045);
    dmg *= comboScale;

    // Defense & Block Mitigation
    let defRating = defender.baseDefense;
    if (defender.def.id === 'doraemon' && defender.hp < defender.maxHp * 0.25) {
      defRating *= 0.9;
    }
    if (defender.tankerTimer > 0) defRating *= 1.5;
    if (defender.lmsTimer > 0) defRating *= 1.3;
    else if (defender.def.id === 'megumi' && defender.isRageActive) defRating *= 1.15;

    // Accessory: Rìu Phá Giáp (Xuyên giáp phòng thủ)
    if (attacker.armorPiercePct > 0) {
      defRating *= Math.max(0.25, 1 - attacker.armorPiercePct);
    }

    const defMitigation = 100 / (100 + Math.max(0, defRating));
    dmg *= defMitigation;
    if (defender.def.id === 'sukuna' && defender.isRageActive) {
      dmg *= 1.15; // Sukuna Rage vulnerability drawback
    }
    // Luffy Passive: Cơ Thể Cao Su (80% electric & bomb resist, 90% in Gear 5 Rage)
    if (defender.def.id === 'luffy' && attacker.index !== defender.index) {
      const isElectricOrBomb =
        element === 'electric' ||
        /bomb|boom|nuke|grenade|mine|c4|explod|missile|rocket|lightning|thunder|volt|bolt/i.test(skillId) ||
        (attacker.def.id === 'boomer' && skillId !== 'basic');
      if (isElectricOrBomb) {
        const resistMult = defender.isRageActive ? 0.1 : 0.2;
        dmg *= resistMult;
        this.pool.spawnFloatingText(
          defender.x,
          defender.y - 108,
          defender.isRageActive ? 'GEAR 5 KHÁNG 90%!' : 'CAO SU KHÁNG 80%!',
          defender.isRageActive ? '#FEF08A' : '#FB7185',
          true,
          0.98
        );
      }
    }

    // Ace Passive: Hỏa Quyền (kháng lửa -80%, sợ băng & nước +35%)
    if (defender.def.id === 'pyra' && attacker.index !== defender.index) {
      const isFire =
        element === 'fire' ||
        /fire|flame|burn|meteor|nova|inferno|magma|lava/i.test(skillId);
      const isIceOrWater =
        element === 'ice' ||
        (element as string) === 'water' ||
        /ice|frost|snow|water|aqua|hydro|wave|rain|freeze|glac/i.test(skillId);
      if (isFire) {
        dmg *= 0.2;
        this.pool.spawnFloatingText(
          defender.x,
          defender.y - 108,
          'KHÁNG LỬA -80%!',
          '#FB923C',
          true,
          0.98
        );
      } else if (isIceOrWater) {
        dmg *= 1.35;
        this.pool.spawnFloatingText(
          defender.x,
          defender.y - 108,
          'SỢ BĂNG/NƯỚC +35%!',
          '#38BDF8',
          true,
          0.98
        );
      }
    }

    // Banana Guy C3: Hóa Chuối Xanh giảm 70% sát thương nhận vào
    if (defender.greenBananaTimer > 0) {
      dmg *= 0.30;
    }

    if (guardBreak && defender.isBlocking && attacker.index !== defender.index) {
      defender.isBlocking = false;
      this.pool.spawnFloatingText(defender.x, defender.y - 102, 'PHÁ BLOCK!', '#F43F5E', true, 1.12);
    }

    const blocked = defender.isBlocking && !guardBreak;
    if (blocked) {
      dmg *= 0.25;
      defender.blocksLanded += 1;
      this.playSfx('block');
    }

    // Time-stopped targets take extra damage in Chronos Rage
    if (defender.timeStopTimer > 0) {
      dmg *= 1.15;
    }
    if (defender.bossWeakenTimer > 0) {
      dmg *= 1.12; // Hư Không Ăn Mòn (+12% sát thương phải chịu)
    }

    const finalDmg = Math.max(1, Math.round(dmg));
    defender.hp = Math.max(0, defender.hp - finalDmg);
    defender.lastHitTakenTime = this.globalTime;
    defender.hitFlashTimer = 0.11;
    attacker.damageDealt += finalDmg;

    if (attacker.index !== defender.index && finalDmg > 0) {
      defender.timesHitTaken += 1;
      defender.roundHitsTaken += 1;
      if (defender.hp > 0) {
        defender.minHpPctThisMatch = Math.min(defender.minHpPctThisMatch, defender.hp / Math.max(1, defender.maxHp));
      }
      if (this.isBossFight && attacker.team === 0 && defender.def.id === RAID_BOSS_ID) {
        this.raidAggroByIndex[attacker.index] = (this.raidAggroByIndex[attacker.index] || 0) + finalDmg;
        this.raidBossComboHitsTaken += 1;
        if (
          defender.hp > 0 &&
          this.raidBossAdaptationCooldown <= 0 &&
          (this.raidBossComboHitsTaken >= 4 || (defender.stunTimer > 0.45 && this.raidBossComboHitsTaken >= 2))
        ) {
          this.raidBossComboHitsTaken = 0;
          const isExpertBossAdapt = !this.isRaidCoop && this.config.botDifficulty === 'expert';
          this.raidBossAdaptationCooldown =
            (defender.bossPhase >= 3 ? 3.2 : 4.2) *
            (isExpertBossAdapt ? RAID_BALANCE.EXPERT_BOSS_CD_MULT : 1);
          defender.stunTimer = 0;
          defender.freezeTimer = 0;
          defender.rootTimer = 0;
          defender.timeStopTimer = 0;
          defender.actionLockTimer = 0;
          defender.juggleHitsTaken = 0;
          defender.invulnTimer = Math.max(defender.invulnTimer, 0.5);
          this.playSfx('adapt');
          this.triggerShake(10, 0.24);
          this.pool.spawnExplosion(defender.x, defender.y - 54, 150, '#A855F7', this.settings.graphicsQuality);
          this.pool.spawnFloatingText(defender.x, defender.y - 128, 'PHẢN CÔNG HƯ KHÔNG!', '#F43F5E', true, 1.25);

          // Knock back nearby attackers with a Void Shock Burst + Boss Debuff
          for (const near of this.getEnemies(defender, true)) {
            if (Math.hypot(near.x - defender.x, near.y - defender.y) <= 200) {
              const pushDir = near.x >= defender.x ? 1 : -1;
              near.vx = pushDir * 480;
              near.vy = -290;
              near.grounded = false;
              near.stunTimer = Math.max(near.stunTimer, 0.35);
              if (!near.isBlocking && near.invulnTimer <= 0 && near.infinityTimer <= 0) {
                this.applyBossDebuffs(near, { weaken: 3.8, slow: 2.0 });
              }
            }
          }

          // Face attacker & unleash Void Shock Burst + spread Void Crescents without teleporting
          defender.facing = attacker.x >= defender.x ? 1 : -1;
          this.pool.spawnBurst(defender.x, defender.y - 50, 14, '#F43F5E', 70, 220, 3, 7, 0.4, this.settings.graphicsQuality, 'circle', 0);

          for (let k = -1; k <= 2; k++) {
            const fanAngle = (k - 0.5) * 0.16;
            const speed = 640;
            this.pool.spawnProjectile({
              id: this.nextUid('rb_counter_blade'),
              ownerIndex: defender.index,
              skillId: 'boss_counter_burst',
              element: 'chaos',
              x: defender.x + defender.facing * 24,
              y: defender.y - 52,
              vx: defender.facing * Math.cos(fanAngle) * speed,
              vy: Math.sin(fanAngle) * speed,
              radius: 18,
              damage: Math.round(defender.baseDamage * 1.02),
              knockbackX: defender.facing * 260,
              knockbackY: -180,
              life: 1.15,
              maxLife: 1.15,
              color: '#F43F5E',
              kind: 'chou_crescent',
              gravity: 0,
              bounces: 0,
              piercing: false,
              guardBreak: true,
              burnDuration: 2.8,
              antiHealDuration: 4.0,
              antiHealFactor: 0.4,
              angle: 0,
            });
          }

          if (this.raidBossSkillBusyTimer <= 0 && !this.raidTelegraphs.some((t) => t.kind !== 'pillars')) {
            this.raidBossAiTimer = Math.min(this.raidBossAiTimer, 0.35);
          }
        }
      }
      // Accessory: Bùa Hộ Mệnh (2nd life in the same round at 30% max HP + brief invulnerability!)
      if (defender.hp <= 0 && !defender.isDowned && defender.reviveChargesLeft > 0) {
        defender.reviveChargesLeft -= 1;
        const revPct = Math.max(0.25, Math.min(0.6, defender.reviveHpRatio || 0.3));
        defender.hp = Math.max(1, Math.round(defender.maxHp * revPct));
        defender.delayedHp = defender.hp;
        defender.stunTimer = 0;
        defender.freezeTimer = 0;
        defender.rootTimer = 0;
        defender.sleepTimer = 0;
        defender.actionLockTimer = 0;
        defender.invulnTimer = Math.max(defender.invulnTimer, 1.15);
        this.playSfx('heal');
        this.triggerShake(10, 0.25);
        this.triggerFlash('#FDE047', 0.25);
        this.pool.spawnBurst(defender.x, defender.y - 46, 28, '#FDE047', 90, 320, 4, 9, 0.55, this.settings.graphicsQuality, 'spark', -40);
        this.pool.spawnFloatingText(
          defender.x,
          defender.y - 124,
          `BÙA HỘ MỆNH! HỒI SINH (${Math.round(revPct * 100)}% HP)!`,
          '#FDE047',
          true,
          1.3
        );
      }
      if (this.isRaidCoop && defender.team === 0 && defender.hp <= 0 && !defender.isDowned) {
        const otherStanding = this.fighters.some((o) => o.team === 0 && o.index !== defender.index && o.hp > 0 && !o.isDowned);
        if (this.raidRevivesRemaining > 0 && otherStanding) {
          defender.hp = 1;
          defender.isDowned = true;
          defender.downedTimer = RAID_BALANCE.REVIVE.BLEEDOUT_SEC;
          defender.reviveProgress = 0;
          defender.raidDeaths += 1;
          this.raidTeamDeaths += 1;
          this.raidRevivesRemaining -= 1;
          this.playSfx('defeat');
          this.pool.spawnFloatingText(defender.x, defender.y - 105, 'GỤC NGÃ! CẦN CỨU!', '#FB7185', true, 1.15);
        } else if (this.getTeamStandingCount(0) === 0) {
          defender.raidDeaths += 1;
          this.raidTeamDeaths += 1;
        }
      }
    }

    // Accessory: Ấn Đoạt Sinh (Gây Vết Thương Sâu giảm hồi máu của đối thủ)
    if (!isReflected && attacker.antiHealPct > 0 && attacker.index !== defender.index && finalDmg > 0) {
      const firstApply = defender.antiHealTimer <= 0;
      defender.antiHealTimer = Math.max(defender.antiHealTimer, 4.0);
      defender.antiHealFactor = Math.max(defender.antiHealFactor, attacker.antiHealPct);
      if (firstApply) {
        this.pool.spawnFloatingText(
          defender.x,
          defender.y - 108,
          `GIẢM HỒI MÁU -${Math.round(attacker.antiHealPct * 100)}%`,
          '#A855F7',
          false,
          0.92
        );
      }
    }

    // Accessory Lifesteal (Nanh Huyết Tộc) + Cuồng Chiến Diệt Boss (+18% Hút Máu)
    const effectiveLifestealPct = attacker.lifestealPct + (attacker.bossSlayerTimer > 0 ? 0.18 : 0);
    if (effectiveLifestealPct > 0 && attacker.hp > 0 && finalDmg > 0) {
      const vampHeal = Math.max(1, Math.round(finalDmg * effectiveLifestealPct));
      this.applyHeal(attacker, vampHeal);
    }

    // Accessory Thorn Reflect (Áo Choàng Gai — reflects on non-reflected close/melee or direct hits without causing mutual KO race)
    if (!isReflected && defender.thornReflectPct > 0 && finalDmg > 0 && attacker.hp > 1) {
      const thornDmg = Math.max(1, Math.round(finalDmg * defender.thornReflectPct));
      attacker.hp = Math.max(1, attacker.hp - thornDmg);
      this.pool.spawnFloatingText(attacker.x, attacker.y - 90, `-${thornDmg} GAI`, '#FB7185', false, 0.85);
    }

    // Gojo Passive (<10% HP -> automatic 2s Limitless Infinity once per round!)
    if (
      defender.def.id === 'gojo' &&
      defender.hp > 0 &&
      defender.hp < defender.maxHp * 0.1 &&
      !defender.infinityUsedThisRound
    ) {
      defender.infinityUsedThisRound = true;
      defender.infinityTimer = 2.0;
      this.playSfx('adapt');
      this.pool.spawnBurst(defender.x, defender.y - 45, 22, '#38BDF8', 80, 260, 4, 8, 0.55, this.settings.graphicsQuality, 'ring', 0);
      this.pool.spawnFloatingText(defender.x, defender.y - 110, 'VÔ HẠ HẠN (2s)!', '#38BDF8', true, 1.3);
    }

    // Mahoraga Lifesteal during Rage LMS (Megumi Rage = 50% Mahoraga: 12.5% lifesteal)
    if (attacker.lmsTimer > 0 && attacker.isRageActive) {
      this.applyHeal(attacker, Math.round(finalDmg * 0.25));
    } else if (attacker.def.id === 'megumi' && attacker.isRageActive) {
      this.applyHeal(attacker, Math.round(finalDmg * 0.125));
    }

    // BảoC Rage Tanker Reflects 25% melee damage
    if (defender.tankerTimer > 0 && defender.isRageActive && skillId === 'basic') {
      attacker.hp = Math.max(1, attacker.hp - Math.round(finalDmg * 0.25));
    }

    // Chef Bún Bò Passive: every 5th hit grants Spicy Chili boost!
    if (attacker.def.id === 'chef_bun_bo') {
      attacker.chiliHits += 1;
      if (attacker.chiliHits >= 5) {
        attacker.chiliHits = 0;
        attacker.chiliTimer = 4.0;
        this.pool.spawnFloatingText(attacker.x, attacker.y - 104, 'ỚT HIỂM SIÊU CAY!', '#EF4444', true, 1.05);
      }
    }

    // Mahoraga Copy Skill Learning (5 distinct skill activations) & Adaptation Tracking (8 distinct skill activations -> Immune for current round!)
    if (
      defender.def.id === 'mahoraga' &&
      skillId !== 'basic' &&
      skillId !== 'maho_copy' &&
      skillId !== 'gojo_domain_ram' &&
      !isReflected
    ) {
      const alreadyCountedThisCast = castId > 0 && defender.countedCastIds.has(castId);
      if (!alreadyCountedThisCast) {
        if (castId > 0) {
          defender.countedCastIds.add(castId);
        }
        const canonicalSkill = attacker.def.skills.find(
          (s) =>
            s.id === skillId ||
            (skillId === 'bomb' && s.id === 'boom_toss') ||
            (skillId === 'bo_milk_beam' && s.id === 'bo_milk')
        );
        if (canonicalSkill && canonicalSkill.id !== 'maho_copy') {
          const nextHits = (defender.skillHitCounts[canonicalSkill.id] || 0) + 1;
          defender.skillHitCounts[canonicalSkill.id] = nextHits;
          if (
            nextHits >= 5 &&
            !defender.copyableSkills.some((c) => c.skillId === canonicalSkill.id)
          ) {
            defender.copyableSkills.push({
              sourceCharId: attacker.def.id,
              slot: canonicalSkill.slot,
              name: canonicalSkill.name,
              skillId: canonicalSkill.id,
            });
            this.playSfx('adapt');
            this.pool.spawnFloatingText(
              defender.x,
              defender.y - 122,
              `COPY SẴN SÀNG: ${canonicalSkill.name}!`,
              '#38BDF8',
              true,
              1.1
            );
          }
        }

        const adaptKey = canonicalSkill ? canonicalSkill.id : skillId;
        const nextCount = (defender.adaptationCounts[adaptKey] || 0) + 1;
        defender.adaptationCounts[adaptKey] = nextCount;
        if (nextCount >= 8 && !defender.adaptedSkills.has(adaptKey)) {
          // Mahoraga can only remember at most 1 adapted skill at a time
          for (const prevKey of defender.adaptedSkills) {
            delete defender.adaptationCounts[prevKey];
          }
          defender.adaptedSkills.clear();
          defender.adaptedSkills.add(adaptKey);
          const adaptLabel = canonicalSkill ? canonicalSkill.name : adaptKey;
          this.playSfx('adapt');
          this.pool.spawnBurst(defender.x, defender.y - 80, 18, '#FDE047', 90, 280, 4, 8, 0.5, this.settings.graphicsQuality);
          this.pool.spawnFloatingText(defender.x, defender.y - 118, `THÍCH NGHI: ${adaptLabel}!`, '#FDE047', true, 1.25);
        } else if (!defender.adaptedSkills.has(adaptKey)) {
          this.pool.spawnFloatingText(defender.x, defender.y - 104, `Thích nghi ${nextCount}/8`, '#FBBF24', false, 0.9);
        }
      }
    }

    // Bình Tubi Passive: Analyzes enemy abilities on every hit taken (36 damage instances needed to adapt & reflect!)
    if (
      defender.def.id === 'binh_tubi' &&
      !isReflected &&
      attacker.index !== defender.index &&
      finalDmg > 0 &&
      defender.binhAnalyzeHits < 36
    ) {
      defender.binhAnalyzeHits = Math.min(36, defender.binhAnalyzeHits + 1);
      if (defender.binhAnalyzeHits >= 36) {
        this.playSfx('adapt');
        this.pool.spawnBurst(defender.x, defender.y - 46, 18, '#38BDF8', 80, 260, 4, 8, 0.5, this.settings.graphicsQuality, 'ring', 0);
        this.pool.spawnFloatingText(defender.x, defender.y - 118, 'PHÂN TÍCH HOÀN TẤT (36/36)!', '#38BDF8', true, 1.25);
      } else {
        this.pool.spawnFloatingText(defender.x, defender.y - 104, `Phân tích ${defender.binhAnalyzeHits}/36`, '#38BDF8', false, 0.88);
      }
    }

    // Knockback & Stun (if not Tanker immune or blocked)
    if (!blocked) {
      const kbResist =
        (defender.tankerTimer > 0 ? 0 : 1 / defender.weight) *
        (defender.def.id === 'baoc' ? 0.7 : defender.def.id === 'spiderman' ? 0.78 : 1);
      defender.vx = kbX * kbResist;
      if (kbY !== 0) {
        defender.vy = kbY * kbResist;
        if (kbY < -80) defender.grounded = false;
      }

      if (stunDur > 0) {
        if (defender.def.id === 'steve') {
          if (stunDur >= 0.5 || skillId !== 'basic') {
            this.pool.spawnFloatingText(defender.x, defender.y - 108, 'KHÁNG CHOÁNG!', '#22D3EE', false, 0.95);
          }
          defender.actionLockTimer = Math.max(defender.actionLockTimer, 0.12);
        } else {
          defender.stunTimer = Math.max(
            defender.stunTimer,
            stunDur * defender.statusResistFactor * counter.statusDurationMultiplier
          );
          if (defender.def.id === 'seraphina' && defender.flyTimer > 0) {
            defender.flyTimer = 0;
            defender.hanaFlyBanTimer = Math.max(defender.hanaFlyBanTimer, 6.0);
            this.pool.spawnFloatingText(defender.x, defender.y - 112, 'BỊ CHOÁNG! CẤM BAY 6s!', '#F43F5E', true, 1.1);
          }
        }
      } else {
        defender.actionLockTimer = Math.max(defender.actionLockTimer, 0.14);
      }

      // Boomer Passive: drops small revenge bomb when knocked back hard!
      if (defender.def.id === 'boomer' && Math.abs(kbX) > 260) {
        this.zones.push({
          id: this.nextUid('revenge'),
          ownerIndex: defender.index,
          kind: 'delayed_bomb',
          x: defender.x,
          y: defender.y,
          radius: 75,
          life: 0.75,
          maxLife: 0.75,
          tickTimer: 0,
          damagePerTick: 48,
          color: '#F97316',
          castId: ++this.skillCastSeq,
        });
      }

      // Combo Counter Update
      attacker.comboCount += 1;
      attacker.comboTimer = 1.85;
      attacker.comboMultiplier = Number((1 + Math.min(1.0, attacker.comboCount * 0.05)).toFixed(2));
      if (attacker.comboCount > attacker.maxCombo) attacker.maxCombo = attacker.comboCount;

      if (!this.isDemo && !this.isSkillPreview) {
        this.comboRecorder.onHit(
          this.globalTime,
          attacker.index,
          attacker.def.id,
          attacker.playerName || attacker.def.name,
          defender.playerName || defender.def.name,
          attacker.team,
          attacker.comboCount,
          finalDmg,
          defender.hp <= 0,
          attacker.isRageActive
        );
      }

      defender.juggleHitsTaken += 1;
      defender.juggleResetTimer = 2.0;
    }

    // Rage Gain (Boss and Tower monsters do not build or use Rage)
    if (this.config.rageEnabled) {
      const weatherRage = this.config.weatherEffectsEnabled ? WEATHER_CATALOG[this.weather].rageGainMultiplier : 1;
      if (
        !attacker.isRageActive &&
        attacker.def.id !== RAID_BOSS_ID &&
        !(this.isTowerMonsterFloor && attacker.team === 1)
      ) {
        attacker.rage = Math.min(
          100,
          attacker.rage +
            finalDmg * (0.5 / 6) * attacker.rageGainFactor * weatherRage * counter.rageGainMultiplier
        );
      }
      if (
        !defender.isRageActive &&
        defender.def.id !== RAID_BOSS_ID &&
        !(this.isTowerMonsterFloor && defender.team === 1)
      ) {
        defender.rage = Math.min(
          100,
          defender.rage + finalDmg * 0.05 * defender.rageGainFactor * weatherRage
        );
      }
    }

    // Feedback: Hit-stop, Screen Shake, Flash, Particles, Blood, Damage Numbers, SFX
    if (this.settings.combatEffects) {
      this.pool.spawnHitEffect(
        defender.x,
        defender.y - 46,
        blocked ? '#38BDF8' : isCrit ? '#FACC15' : attacker.def.primaryColor,
        isCrit,
        this.settings.graphicsQuality
      );
      if (!blocked) {
        const bloodDir = kbX !== 0 ? kbX : attacker.facing;
        const bloodIntensity = isCrit ? 1.45 : Math.abs(kbX) > 260 ? 1.15 : 0.85;
        this.pool.spawnBloodEffect(
          defender.x,
          defender.y - 44,
          bloodDir,
          bloodIntensity,
          defender.hp <= 0,
          this.settings.graphicsQuality,
          this.map.groundY
        );
      }
    }

    const dmgLabel = blocked ? `${finalDmg} (ĐỠ)` : isCrit ? `${finalDmg} CRIT!` : `${finalDmg}`;
    const dmgColor = blocked ? '#94A3B8' : isCrit ? '#FACC15' : '#FFFFFF';
    this.pool.spawnFloatingText(defender.x, defender.y - 84, dmgLabel, dmgColor, isCrit, blocked ? 0.85 : 1);

    if (!blocked) {
      if (isCrit) {
        this.playSfx('crit');
        this.hitStopTimer = 0.075;
        this.triggerShake(9, 0.2);
        this.triggerFlash('#FFFFFF', 0.18);
      } else {
        this.playSfx(Math.abs(kbX) > 260 ? 'heavy' : 'punch');
        this.hitStopTimer = 0.036;
        this.triggerShake(4.5, 0.12);
      }
    }
  }

  private updateProjectiles(dt: number): void {
    const wind = this.config.weatherEffectsEnabled ? WEATHER_CATALOG[this.weather].windForceX : 0;

    for (const pr of this.pool.projectiles) {
      if (!pr.active) continue;
      pr.life -= dt;
      if (pr.life <= 0) {
        if ((pr.kind === 'bomb' || pr.kind === 'tnt_minecart' || pr.kind === 'sukuna_fireball' || pr.kind === 'ice_meteor' || pr.kind === 'goku_platform') && pr.explodeRadius) {
          this.triggerProjectileExplosion(pr);
        }
        pr.active = false;
        continue;
      }

      // Boomerang pan return logic
      if (pr.kind === 'pan_boomerang' && !pr.returning && pr.life < pr.maxLife * 0.55) {
        pr.returning = true;
        pr.vx = -pr.vx;
        pr.hitTargets = 0; // Can hit again on return!
        pr.hitMinionIds = undefined;
      }

      // Wind affects projectiles! (TNT minecart & Electric Tiger stay heavy on ground)
      if (pr.kind !== 'tnt_minecart' && pr.kind !== 'megumi_ox' && pr.kind !== 'electric_tiger') {
        pr.vx += wind * 0.65 * dt;
      } else if (pr.kind === 'tnt_minecart') {
        pr.vx += Math.sign(pr.vx || 1) * 140 * dt;
        if (Math.random() < 0.45 && this.settings.combatEffects) {
          this.pool.spawnParticle(pr.x, pr.y - 16, -pr.vx * 0.15, -70, 3.5, '#FACC15', 0.22, 'spark', 120);
        }
      }
      const owner = pr.ownerIndex >= 0 ? this.fighters[pr.ownerIndex] : undefined;

      // Sure-hit Homing Lightning Bolt (Kashimo Skill 1) & Megumi Nue Electric Bird
      if (pr.homing) {
        const hTarget = owner ? this.getNearestEnemy(owner) : undefined;
        if (hTarget && hTarget.hp > 0 && hTarget.megumiShadowTimer <= 0) {
          const dx = hTarget.x - pr.x;
          const dy = (hTarget.y - 46) - pr.y;
          const dist = Math.max(16, Math.hypot(dx, dy));
          const speed = Math.max(960, Math.hypot(pr.vx, pr.vy));
          const steer = Math.min(1, 16 * dt);
          pr.vx += ((dx / dist) * speed - pr.vx) * steer;
          pr.vy += ((dy / dist) * speed - pr.vy) * steer;
        }
        pr.angle = Math.atan2(pr.vy, pr.vx);
        if (Math.random() < 0.55 && this.settings.combatEffects) {
          this.pool.spawnParticle(pr.x, pr.y, -pr.vx * 0.1, (Math.random() - 0.5) * 70, 3.5, '#22D3EE', 0.18, 'spark', 0);
        }
      } else if (pr.kind === 'megumi_nue') {
        const nueTarget = owner ? this.getNearestEnemy(owner) : undefined;
        if (nueTarget && nueTarget.hp > 0 && nueTarget.megumiShadowTimer <= 0) {
          const dx = nueTarget.x - pr.x;
          const dy = (nueTarget.y - 46) - pr.y;
          const dist = Math.max(24, Math.hypot(dx, dy));
          const speed = Math.max(560, Math.hypot(pr.vx, pr.vy));
          const steer = Math.min(1, 5.4 * dt);
          pr.vx += ((dx / dist) * speed - pr.vx) * steer;
          pr.vy += ((dy / dist) * speed - pr.vy) * steer;
        }
        pr.angle = Math.atan2(pr.vy, pr.vx);
        if (Math.random() < 0.45 && this.settings.combatEffects) {
          this.pool.spawnParticle(pr.x, pr.y, -pr.vx * 0.12, (Math.random() - 0.5) * 60, 4, '#FACC15', 0.22, 'spark', 0);
        }
      } else if (pr.kind === 'megumi_ox') {
        if (Math.random() < 0.55 && this.settings.combatEffects) {
          const distTraveled = Math.abs(pr.x - (pr.originX ?? pr.x));
          const oxColor = distTraveled > 320 ? '#F43F5E' : '#38BDF8';
          this.pool.spawnParticle(pr.x, pr.y + 10, -pr.vx * 0.14, -40, 5, oxColor, 0.24, 'smoke', 0);
        }
      } else if (pr.kind === 'megumi_elephant') {
        if (Math.random() < 0.55 && this.settings.combatEffects) {
          this.pool.spawnParticle(pr.x + (Math.random() - 0.5) * 40, pr.y - 20, (Math.random() - 0.5) * 50, -90, 6, '#38BDF8', 0.25, 'smoke', 0);
        }
      } else if (pr.kind === 'electric_tiger') {
        pr.tigerFireTick = (pr.tigerFireTick ?? 0.25) - dt;
        const groundSurface = this.getSupportSurfaceY(pr.x, pr.y + 18);
        pr.y = groundSurface - 24;
        if (Math.random() < 0.55 && this.settings.combatEffects) {
          this.pool.spawnParticle(pr.x, pr.y, -pr.vx * 0.2, (Math.random() - 0.5) * 80, 4, '#38BDF8', 0.2, 'spark', 0);
        }
        if (pr.tigerFireTick <= 0 && owner) {
          pr.tigerFireTick = 0.28;
          const fireTarget = this.getNearestEnemy(owner);
          const dir = pr.vx >= 0 ? 1 : -1;
          const sx = pr.x + dir * 28;
          const sy = pr.y - 6;
          let ang = dir === 1 ? 0 : Math.PI;
          if (fireTarget && fireTarget.hp > 0) {
            const tx = fireTarget.x - sx;
            const ty = (fireTarget.y - 42) - sy;
            if (tx * dir > -40) {
              ang = Math.atan2(ty, tx);
            }
          }
          const fSpd = 660;
          this.pool.spawnProjectile({
            id: this.nextUid('efire'),
            ownerIndex: pr.ownerIndex,
            skillId: pr.skillId,
            castId: pr.castId,
            element: 'electric',
            x: sx,
            y: sy,
            vx: Math.cos(ang) * fSpd,
            vy: Math.sin(ang) * fSpd,
            radius: 14,
            damage: pr.damage * 0.40,
            knockbackX: Math.cos(ang) * 180,
            knockbackY: -90,
            life: 0.72,
            maxLife: 0.72,
            color: '#38BDF8',
            kind: 'electric_fire',
            gravity: 0,
            bounces: 0,
            piercing: false,
            angle: ang,
            stunDuration: 0.36,
            burnDuration: 2.0,
          });
        }
      } else if (pr.kind === 'tanjiro_water_dragon') {
        pr.wavePhase = (pr.wavePhase ?? 0) + dt * 10.5;
        let baseY = pr.baseY ?? pr.y;
        const wTarget = owner ? this.getNearestEnemy(owner) : undefined;
        if (wTarget && wTarget.hp > 0 && (wTarget.x - pr.x) * (pr.vx || 1) > -60) {
          const desiredY = Math.min(this.map.groundY - 56, wTarget.y - 46);
          baseY += (desiredY - baseY) * Math.min(1, 5.2 * dt);
        }
        baseY = Math.min(this.map.groundY - 56, baseY);
        pr.baseY = baseY;
        const amp = pr.waveAmp ?? 34;
        pr.y = Math.min(this.map.groundY - 22, baseY + Math.sin(pr.wavePhase) * amp);
        pr.vy = Math.cos(pr.wavePhase) * amp * 10.5;
        pr.angle = Math.atan2(pr.vy * 0.25, pr.vx);
        if (Math.random() < 0.72 && this.settings.combatEffects) {
          this.pool.spawnParticle(pr.x, pr.y + (Math.random() - 0.5) * 20, -pr.vx * 0.14, (Math.random() - 0.5) * 55, 5.5, '#38BDF8', 0.26, 'circle', 0);
        }
      } else if (pr.kind === 'tanjiro_fire_dragon') {
        if (Math.random() < 0.75 && this.settings.combatEffects) {
          this.pool.spawnParticle(
            pr.x + (Math.random() - 0.5) * 16,
            pr.y + (Math.random() - 0.5) * 16,
            -pr.vx * 0.16,
            -60 + (Math.random() - 0.5) * 50,
            6,
            Math.random() < 0.5 ? '#F97316' : '#FACC15',
            0.26,
            'spark',
            0
          );
        }
      } else if (pr.kind === 'chou_mini_moon') {
        pr.wavePhase = (pr.wavePhase ?? 0) + dt * 13;
        const wobble = Math.sin(pr.wavePhase) * 260 + Math.cos(pr.wavePhase * 1.7) * 180;
        const perpX = -Math.sin(pr.angle || 0);
        const perpY = Math.cos(pr.angle || 0);
        pr.x += perpX * wobble * dt;
        pr.y += perpY * wobble * dt;
        pr.angle += 7.5 * dt;
        if (Math.random() < 0.35 && this.settings.combatEffects) {
          this.pool.spawnParticle(pr.x, pr.y, -pr.vx * 0.12, -pr.vy * 0.12, 2.5, '#F8FAFC', 0.16, 'spark', 0);
        }
      } else if (pr.kind === 'chou_crescent') {
        pr.wavePhase = (pr.wavePhase ?? 0) + dt * 10;
        if (Math.random() < 0.45 && this.settings.combatEffects) {
          this.pool.spawnParticle(pr.x, pr.y + (Math.random() - 0.5) * 24, -pr.vx * 0.1, (Math.random() - 0.5) * 50, 3, '#F8FAFC', 0.18, 'spark', 0);
        }
      }

      pr.vy += pr.gravity * dt;
      const prevPrX = pr.x;
      const prevPrY = pr.y;
      pr.x += pr.vx * dt;
      if (pr.kind !== 'tanjiro_water_dragon') {
        pr.y += pr.vy * dt;
      }

      if (pr.kind === 'hakari_steel_ball') {
        pr.traveledDist = (pr.traveledDist ?? 0) + Math.hypot(pr.x - prevPrX, pr.y - prevPrY);
        pr.angle += Math.sign(pr.vx || 1) * 26 * dt;
        // Bounce off platforms while keeping distance accumulated in the 15% map limit
        for (let pi = 0; pi < this.map.platforms.length; pi++) {
          if ((this.platformBrokenTimers[pi] || 0) > 0) continue;
          const plat = this.map.platforms[pi];
          const platX = getPlatformDynamicX(plat, this.globalTime);
          if (pr.x >= platX - pr.radius && pr.x <= platX + plat.w + pr.radius) {
            if (prevPrY + pr.radius <= plat.y && pr.y + pr.radius >= plat.y && pr.vy > 0) {
              pr.y = plat.y - pr.radius;
              pr.vy = -Math.abs(pr.vy) * 0.85;
              this.pool.spawnBurst(pr.x, pr.y, 4, '#CBD5E1', 30, 90, 2, 4, 0.16, this.settings.graphicsQuality, 'spark', 0);
            } else if (prevPrY - pr.radius >= plat.y + plat.h && pr.y - pr.radius <= plat.y + plat.h && pr.vy < 0) {
              pr.y = plat.y + plat.h + pr.radius;
              pr.vy = Math.abs(pr.vy) * 0.85;
              this.pool.spawnBurst(pr.x, pr.y, 4, '#CBD5E1', 30, 90, 2, 4, 0.16, this.settings.graphicsQuality, 'spark', 0);
            }
          }
        }
        // Bounce off left/right arena walls
        if (pr.x <= pr.radius + 16 && pr.vx < 0) {
          pr.x = pr.radius + 16;
          pr.vx = Math.abs(pr.vx) * 0.92;
          this.pool.spawnBurst(pr.x, pr.y, 5, '#CBD5E1', 30, 100, 2, 4, 0.18, this.settings.graphicsQuality, 'spark', 0);
        } else if (pr.x >= this.map.worldWidth - pr.radius - 16 && pr.vx > 0) {
          pr.x = this.map.worldWidth - pr.radius - 16;
          pr.vx = -Math.abs(pr.vx) * 0.92;
          this.pool.spawnBurst(pr.x, pr.y, 5, '#CBD5E1', 30, 100, 2, 4, 0.18, this.settings.graphicsQuality, 'spark', 0);
        }
        if (pr.maxDistance !== undefined && pr.traveledDist >= pr.maxDistance) {
          this.pool.spawnBurst(pr.x, pr.y, 6, '#94A3B8', 35, 110, 2, 4, 0.2, this.settings.graphicsQuality, 'spark', 0);
          pr.active = false;
          continue;
        }
      }

      if (pr.kind === 'diamond_sword') {
        pr.angle += Math.sign(pr.vx || 1) * 20 * dt;
      }

      // Break platforms in flight path (e.g. Gojo Hollow Purple, Megumi Max Elephant falling)
      if (pr.breaksPlatforms && (!pr.explodeRadius || pr.kind === 'megumi_elephant')) {
        this.breakPlatformsNear(pr.x, pr.y, pr.radius + 16, owner);
      }

      // Hollow Purple / Sweep projectiles obliterate enemy projectiles, traps/blocks, and hit minions!
      if (pr.sweepsEntities) {
        const sweepRad = pr.radius + 26;
        if (Math.random() < 0.65 && this.settings.combatEffects) {
          this.pool.spawnParticle(
            pr.x + (Math.random() - 0.5) * pr.radius,
            pr.y + (Math.random() - 0.5) * pr.radius,
            -pr.vx * 0.15,
            (Math.random() - 0.5) * 80,
            6,
            '#C084FC',
            0.25,
            'spark',
            0
          );
        }
        for (const other of this.pool.projectiles) {
          if (!other.active || other === pr) continue;
          if (this.isEnemyOwner(pr.ownerIndex, other.ownerIndex) || other.kind === 'volcano_magma') {
            const dx = other.x - pr.x;
            const dy = other.y - pr.y;
            const maxR = sweepRad + other.radius;
            if (dx * dx + dy * dy < maxR * maxR) {
              other.active = false;
              this.pool.spawnBurst(other.x, other.y, 6, '#C084FC', 40, 140, 3, 6, 0.25, this.settings.graphicsQuality);
            }
          }
        }
        for (let zi = this.zones.length - 1; zi >= 0; zi--) {
          const z = this.zones[zi];
          if (z.ownerIndex >= 0 && this.isEnemyOwner(pr.ownerIndex, z.ownerIndex)) {
            const dx = z.x - pr.x;
            const dy = (z.y - 36) - pr.y;
            const maxR = sweepRad + z.radius;
            if (dx * dx + dy * dy < maxR * maxR) {
              this.pool.spawnBurst(z.x, z.y - 25, 8, '#A855F7', 50, 160, 3, 7, 0.3, this.settings.graphicsQuality);
              this.zones.splice(zi, 1);
            }
          }
        }
        for (const m of this.minions) {
          const isHostile = owner ? this.isEnemyMinion(owner, m) : this.isEnemyOwner(pr.ownerIndex, m.ownerIndex);
          if (isHostile && m.hp > 0) {
            const dx = m.x - pr.x;
            const dy = (m.y - 30) - pr.y;
            const maxR = sweepRad + 24;
            if (dx * dx + dy * dy < maxR * maxR) {
              if (!pr.hitMinionIds || !pr.hitMinionIds.includes(m.id)) {
                if (!pr.hitMinionIds) pr.hitMinionIds = [];
                pr.hitMinionIds.push(m.id);
                this.applyDamageToMinion(
                  owner || null,
                  m,
                  pr.damage,
                  pr.element,
                  pr.knockbackX,
                  pr.knockbackY,
                  pr.stunDuration || 0,
                  true
                );
              }
            }
          }
        }
      }

      // Ground bounce / hit
      if (pr.kind === 'tnt_minecart') {
        if (pr.y >= this.map.groundY - 18) {
          pr.y = this.map.groundY - 18;
          if (pr.vy > 0) pr.vy = 0;
        }
      } else if (pr.kind === 'shockwave' || pr.kind === 'tanjiro_water_dragon' || pr.kind === 'tanjiro_fire_dragon') {
        // Ground shockwaves and Tanjiro dragons glide/undulate freely without cancelling on floor graze
      } else if (pr.kind === 'megumi_rabbit' || pr.kind === 'goat_kid') {
        if (pr.y >= this.map.groundY - pr.radius * 0.5) {
          pr.y = this.map.groundY - pr.radius * 0.5;
          pr.vy = -215 - (Math.random() * 45);
        }
      } else if (pr.y >= this.map.groundY - pr.radius * 0.5) {
        if (pr.bounces > 0) {
          pr.y = this.map.groundY - pr.radius * 0.5;
          pr.vy = -Math.abs(pr.vy) * 0.62;
          pr.bounces -= 1;
        } else {
          if (pr.explodeRadius) this.triggerProjectileExplosion(pr);
          // Ice + Water puddle interaction -> create Frozen Patch!
          if (pr.element === 'ice' && this.config.weatherEffectsEnabled) {
            for (const z of this.zones) {
              if (z.kind === 'puddle' && Math.abs(z.x - pr.x) < z.radius + 30) {
                z.kind = 'ice_patch';
                z.color = '#BAE6FD';
                this.pool.spawnFloatingText(z.x, z.y - 36, 'ĐÓNG BĂNG VÙNG NƯỚC!', '#38BDF8', false, 0.95);
              }
            }
          }
          pr.active = false;
          continue;
        }
      }

      // Out of world bounds
      if (pr.kind === 'tnt_minecart' && (pr.x <= 36 || pr.x >= this.map.worldWidth - 36)) {
        this.triggerProjectileExplosion(pr);
        pr.active = false;
        continue;
      }
      if (pr.x < -80 || pr.x > this.map.worldWidth + 80) {
        pr.active = false;
        continue;
      }

      // Graviton gravity field destroys enemy projectiles
      for (const z of this.zones) {
        if (
          z.kind === 'gravity_field' &&
          this.isEnemyOwner(z.ownerIndex, pr.ownerIndex) &&
          !pr.sweepsEntities &&
          pr.kind !== 'volcano_magma'
        ) {
          const dx = pr.x - z.x;
          const dy = pr.y - (z.y - 45);
          if (dx * dx + dy * dy < z.radius * z.radius) {
            pr.active = false;
            this.pool.spawnBurst(pr.x, pr.y, 5, '#8B5CF6', 40, 120, 2, 4, 0.25, this.settings.graphicsQuality);
            break;
          }
        }
      }
      if (!pr.active) continue;

      // Volcano magma hits both fighters AND minions!
      if (pr.kind === 'volcano_magma') {
        if (Math.random() < 0.5 && this.settings.combatEffects) {
          this.pool.spawnParticle(pr.x, pr.y, -pr.vx * 0.2, -50, 5, '#F97316', 0.28, 'circle', 0);
        }
        let hitAny = false;
        for (const f of this.fighters) {
          if (f.hp <= 0) continue;
          const hitDistX = Math.abs(pr.x - f.x);
          const hitDistY = Math.abs(pr.y - (f.y - f.height * 0.5));
          if (hitDistX < pr.radius + f.width * 0.5 && hitDistY < pr.radius + f.height * 0.5) {
            hitAny = true;
            break;
          }
        }
        if (!hitAny) {
          for (const m of this.minions) {
            if (m.hp <= 0) continue;
            if (Math.abs(pr.x - m.x) < pr.radius + 16 && Math.abs(pr.y - (m.y - 26)) < pr.radius + 26) {
              hitAny = true;
              break;
            }
          }
        }
        if (hitAny) {
          this.triggerProjectileExplosion(pr);
          pr.active = false;
        }
        continue;
      }

      if (!owner) {
        pr.active = false;
        continue;
      }

      // Enemy Minion collision (same rules & status effects as hitting a fighter!)
      for (const m of this.minions) {
        if (!pr.active) break;
        if (!this.isEnemyMinion(owner, m) || m.hp <= 0) continue;
        if (pr.hitMinionIds && pr.hitMinionIds.includes(m.id)) continue;
        const mHitX = Math.abs(pr.x - m.x);
        const mHitY = Math.abs(pr.y - (m.y - 26));
        if (mHitX < pr.radius + 17 && mHitY < pr.radius + 28) {
          if (!pr.hitMinionIds) pr.hitMinionIds = [];
          pr.hitMinionIds.push(m.id);

          if (pr.explodeRadius) {
            this.triggerProjectileExplosion(pr);
          } else {
            let hitDmg = pr.damage;
            let hitKbX = pr.knockbackX;
            if (pr.kind === 'megumi_ox') {
              const distRatio = Math.min(1.8, Math.abs(pr.x - (pr.originX ?? pr.x)) / 340);
              hitDmg = pr.damage * (1 + distRatio);
              hitKbX = pr.knockbackX * (1 + distRatio * 0.45);
            }
            this.applyDamageToMinion(
              owner,
              m,
              hitDmg,
              pr.element,
              hitKbX,
              pr.knockbackY,
              pr.stunDuration || 0,
              Boolean(pr.forceCrit)
            );
            if (pr.slowDuration) m.slowTimer = Math.max(m.slowTimer || 0, pr.slowDuration);
            if (pr.freezeDuration) {
              m.freezeTimer = Math.max(m.freezeTimer || 0, pr.freezeDuration);
              if (pr.postFreezeSlowDuration) {
                m.freezeEndSlowDuration = Math.max(m.freezeEndSlowDuration || 0, pr.postFreezeSlowDuration);
              }
            }
            if (pr.burnDuration) {
              m.burnTimer = Math.max(m.burnTimer || 0, pr.burnDuration);
              m.burnDps = 16;
            }
            if (pr.pullToOwner) {
              m.x = owner.x + owner.facing * 64;
            }
            if (pr.grabThrow) {
              const dir = pr.vx >= 0 ? 1 : -1;
              m.vx = dir * 540;
              m.vy = -340;
            }
          }

          if (!pr.piercing) {
            pr.active = false;
            break;
          }
        }
      }
      if (!pr.active) continue;

      // Raid Pillars collision for Team Red projectiles
      if (owner.team === 0 && this.raidPillars.length > 0) {
        for (const pillar of this.raidPillars) {
          if (!pr.active || pillar.hp <= 0) continue;
          if (Math.abs(pr.x - pillar.x) < pr.radius + 26 && Math.abs(pr.y - (pillar.y - 54)) < pr.radius + 54) {
            this.applyDamageToRaidPillar(owner, pillar, pr.damage);
            if (!pr.piercing) {
              pr.active = false;
              break;
            }
          }
        }
      }
      if (!pr.active) continue;

      // Enemy Fighter collisions
      const targets = this.getEnemies(owner, true);
      for (const target of targets) {
        if (!pr.active) break;
        const targetBit = 1 << (target.index % 30);
        if ((pr.hitTargets & targetBit) !== 0 || target.hp <= 0 || target.megumiShadowTimer > 0) continue;

        const hitDistX = Math.abs(pr.x - target.x);
        const hitDistY = Math.abs(pr.y - (target.y - target.height * 0.5));
        if (hitDistX < pr.radius + target.width * 0.5 && hitDistY < pr.radius + target.height * 0.5) {
          // Gojo Infinity stops enemy projectiles mid-air!
          if (target.infinityTimer > 0) {
            this.playSfx('block');
            this.pool.spawnBurst(pr.x, pr.y, 6, '#38BDF8', 40, 120, 3, 6, 0.28, this.settings.graphicsQuality, 'ring', 0);
            this.pool.spawnFloatingText(target.x, target.y - 102, 'VÔ HẠ HẠN!', '#38BDF8', true, 1.05);
            pr.active = false;
            break;
          }

          // Sukuna Counter triggers against enemy projectiles too!
          if (target.sukunaCounterTimer > 0) {
            this.triggerSukunaCounter(target, owner);
            pr.active = false;
            break;
          }

          // Doraemon Reflect Cape reflects projectiles right back (max 2 reflects to prevent infinite ping-pong)
          if (target.reflectTimer > 0 && (pr.reflectCount || 0) < 2) {
            pr.reflectCount = (pr.reflectCount || 0) + 1;
            pr.ownerIndex = target.index;
            pr.vx = -pr.vx * 1.25;
            pr.vy = -pr.vy * 0.8;
            pr.damage *= target.isRageActive ? 1.4 : 1.0;
            pr.hitTargets = 0;
            pr.hitMinionIds = undefined;
            this.playSfx('block');
            this.pool.spawnFloatingText(target.x, target.y - 95, 'PHẢN ĐẠN!', '#EF4444', false, 1.0);
            break;
          }

          // Hakari Shutter Doors (C1): projectiles simply shatter the doors without pushing back the shooter!
          if (target.hakariShutterTimer > 0) {
            target.hakariShutterTimer = 0;
            this.playSfx('block');
            this.pool.spawnBurst(pr.x, pr.y, 16, '#94A3B8', 70, 220, 3, 7, 0.34, this.settings.graphicsQuality, 'shard', 220);
            this.pool.spawnFloatingText(target.x, target.y - 110, 'CỬA CHỚP VỠ!', '#86EFAC', true, 1.1);
            pr.active = false;
            break;
          }

          pr.hitTargets |= targetBit;

          if (pr.explodeRadius) {
            this.triggerProjectileExplosion(pr);
          } else {
            let hitDmg = pr.damage;
            let hitKbX = pr.knockbackX;
            let hitKbY = pr.knockbackY;
            let oxRatio = 0;
            if (pr.kind === 'megumi_ox') {
              oxRatio = Math.min(1.8, Math.abs(pr.x - (pr.originX ?? pr.x)) / 340);
              hitDmg = pr.damage * (1 + oxRatio);
              hitKbX = pr.knockbackX * (1 + oxRatio * 0.45);
            } else if (pr.kind === 'hakari_steel_ball') {
              const dir = pr.vx >= 0 ? 1 : -1;
              const isClose =
                pr.closeKnockbackDist !== undefined && (pr.traveledDist ?? 0) <= pr.closeKnockbackDist;
              if (isClose) {
                hitKbX = dir * HAKARI_CONSTANTS.STEEL_BALL_CLOSE_KB_X;
                hitKbY = HAKARI_CONSTANTS.STEEL_BALL_CLOSE_KB_Y;
                if (!target.isBlocking) {
                  this.pool.spawnFloatingText(target.x, target.y - 112, 'HẤT VĂNG! (BI THÉP)', '#86EFAC', true, 1.14);
                }
              } else {
                hitKbX = dir * HAKARI_CONSTANTS.STEEL_BALL_FAR_KB_X;
                hitKbY = HAKARI_CONSTANTS.STEEL_BALL_FAR_KB_Y;
              }
            }
            this.applyDamage(
              owner,
              target,
              hitDmg,
              pr.skillId,
              pr.element,
              hitKbX,
              hitKbY,
              Boolean(pr.forceCrit),
              pr.stunDuration || 0,
              Boolean(pr.guardBreak),
              false,
              pr.castId || 0
            );
            if (pr.kind === 'megumi_ox' && oxRatio >= 0.15) {
              this.pool.spawnFloatingText(
                target.x,
                target.y - 104,
                `OÁN NGƯU +${Math.round(oxRatio * 100)}% DMG!`,
                '#F43F5E',
                true,
                1.08
              );
            }
            if (pr.kind === 'spider_web_shot') {
              target.spiderWebTrapTimer = Math.max(target.spiderWebTrapTimer, 1.85);
              target.rootTimer = Math.max(target.rootTimer, 1.85 * target.statusResistFactor);
              this.pool.spawnBurst(target.x, target.y - 46, 14, '#F8FAFC', 60, 190, 3, 6, 0.36, this.settings.graphicsQuality, 'circle', 0);
              this.pool.spawnFloatingText(target.x, target.y - 114, 'BỊ MÀNG TƠ TRÓI & CHOÁNG!', '#F8FAFC', true, 1.12);
            } else if (pr.kind === 'spider_barrage_web') {
              const pushDir = pr.vx >= 0 ? 1 : -1;
              const wallX = pushDir > 0 ? this.map.worldWidth - 58 : 58;
              target.x = wallX;
              target.vx = 0;
              target.spiderWallPinTimer = Math.max(target.spiderWallPinTimer, 1.75);
              target.rootTimer = Math.max(target.rootTimer, 1.75 * target.statusResistFactor);
              this.pool.spawnBurst(wallX, target.y - 46, 18, '#F8FAFC', 80, 250, 4, 8, 0.42, this.settings.graphicsQuality, 'spark', 0);
              this.pool.spawnFloatingText(wallX, target.y - 120, 'ÉP DÍNH TƯỜNG! CHOÁNG!', '#EF4444', true, 1.18);
            }
            if (pr.slowDuration) target.slowTimer = Math.max(target.slowTimer, pr.slowDuration);
            if (pr.freezeDuration) {
              target.freezeTimer = Math.max(target.freezeTimer, pr.freezeDuration);
              if (pr.postFreezeSlowDuration) {
                target.freezeEndSlowDuration = Math.max(target.freezeEndSlowDuration, pr.postFreezeSlowDuration);
              }
            }
            if (pr.burnDuration) {
              target.burnTimer = Math.max(target.burnTimer, pr.burnDuration);
              target.burnDps = 16;
            }
            if (pr.poisonDuration) {
              target.poisonTimer = Math.max(target.poisonTimer, pr.poisonDuration);
              target.poisonDps = 15;
            }
            if (pr.antiHealDuration || pr.bossWeakenDuration) {
              this.applyBossDebuffs(target, {
                antiHeal: pr.antiHealDuration,
                antiHealFactor: pr.antiHealFactor,
                weaken: pr.bossWeakenDuration,
              });
            }
            if (pr.sleepDuration) {
              const sleepRel = getCounterRelation(owner.def.id, target.def.id);
              target.sleepTimer = Math.max(
                target.sleepTimer,
                pr.sleepDuration * target.statusResistFactor * sleepRel.statusDurationMultiplier
              );
              target.sleepNoHeal = Boolean(pr.sleepNoHeal);
              if (pr.sleepNoHeal) {
                this.pool.spawnFloatingText(target.x, target.y - 110, 'NGỦ SAY (KHÔNG HỒI MÁU)!', '#C084FC', true, 1.12);
              }
            }
            if (pr.pullToOwner) {
              target.x = Math.max(48, Math.min(this.map.worldWidth - 48, owner.x + owner.facing * 64));
              target.y = owner.y;
              target.vx = 0;
              target.vy = 0;
              this.pool.spawnBurst(pr.x, pr.y, 10, '#10B981', 60, 190, 3, 7, 0.3, this.settings.graphicsQuality, 'smoke');
              this.pool.spawnFloatingText(target.x, target.y - 98, 'HÀM MÔ KÉO!', '#34D399', true, 1.05);
            }
            if (pr.grabThrow) {
              const forward = pr.vx >= 0 ? 1 : -1;
              const spaceAhead = forward > 0 ? this.map.worldWidth - target.x : target.x;
              const flingDir = spaceAhead < 240 ? -forward : forward;
              target.x = Math.max(48, Math.min(this.map.worldWidth - 48, target.x));
              target.y = Math.min(target.y, this.map.groundY - 12);
              target.vx = (flingDir * 780) / target.weight;
              target.vy = -610 / target.weight;
              target.grounded = false;
              this.pool.spawnBurst(target.x, target.y - 40, 14, '#10B981', 80, 240, 4, 8, 0.35, this.settings.graphicsQuality, 'smoke');
              this.pool.spawnFloatingText(target.x, target.y - 104, 'ĐẠI XÀ QUĂNG!', '#34D399', true, 1.15);
            }
          }

          // Electric + Water puddle conduction!
          if (pr.element === 'electric' && this.config.weatherEffectsEnabled) {
            for (const z of this.zones) {
              if (z.kind === 'puddle' && Math.abs(pr.x - z.x) < z.radius + 45) {
                this.pool.spawnExplosion(z.x, z.y - 10, z.radius * 1.2, '#FDE047', this.settings.graphicsQuality);
                for (const enemy of targets) {
                  if (enemy.hp > 0 && Math.abs(enemy.x - z.x) < z.radius + 35) {
                    this.applyDamage(owner, enemy, 32, pr.skillId, 'electric', 0, -140, false, 0.4, false, false, pr.castId || 0);
                  }
                }
                for (const m of this.minions) {
                  if (this.isEnemyMinion(owner, m) && Math.abs(m.x - z.x) < z.radius + 35) {
                    this.applyDamageToMinion(owner, m, 32, 'electric', 0, -140, 0.4, false);
                  }
                }
              }
            }
          }

          if (!pr.piercing) {
            if (
              pr.kind === 'megumi_rabbit' ||
              pr.kind === 'megumi_nue' ||
              pr.kind === 'megumi_serpent' ||
              pr.kind === 'megumi_ox'
            ) {
              const burstCol =
                pr.kind === 'megumi_nue'
                  ? '#FACC15'
                  : pr.kind === 'megumi_serpent'
                    ? '#10B981'
                    : pr.kind === 'megumi_ox'
                      ? '#F43F5E'
                      : '#93C5FD';
              this.pool.spawnBurst(
                pr.x,
                pr.y,
                8,
                burstCol,
                50,
                160,
                3,
                6,
                0.28,
                this.settings.graphicsQuality,
                pr.kind === 'megumi_nue' ? 'spark' : 'smoke'
              );
            }
            pr.active = false;
            break;
          }
        }
      }
    }
  }

  private triggerLightningStrike(
    owner: FighterEntity,
    x: number,
    y: number,
    radius: number,
    damage: number,
    castId: number,
    stunDuration = 0.65,
    forceCrit = true
  ): void {
    const clampedX = Math.max(48, Math.min(this.map.worldWidth - 48, x));
    this.playSfx('thunder');
    this.triggerShake(8, 0.2);
    this.pool.spawnExplosion(clampedX, y - 24, radius * 1.25, '#FDE047', this.settings.graphicsQuality);
    this.zones.push({
      id: this.nextUid('lbolt'),
      ownerIndex: owner.index,
      kind: 'lightning_bolt_strike',
      x: clampedX,
      y,
      radius,
      life: 0.28,
      maxLife: 0.28,
      tickTimer: 1,
      damagePerTick: 0,
      color: '#FDE047',
      castId,
    });
    const enemies = this.getEnemies(owner, true);
    for (const enemy of enemies) {
      if (enemy.hp <= 0 || enemy.megumiShadowTimer > 0) continue;
      if (Math.abs(enemy.x - clampedX) < radius + 16) {
        this.pool.spawnBurst(enemy.x, enemy.y - 42, 10, '#FDE047', 60, 210, 3, 7, 0.3, this.settings.graphicsQuality, 'spark', 0);
        this.applyDamage(
          owner,
          enemy,
          damage,
          'volt_cage',
          'electric',
          (enemy.x >= clampedX ? 1 : -1) * 180,
          -220,
          forceCrit,
          stunDuration,
          false,
          false,
          castId
        );
      }
    }
    for (const m of this.minions) {
      if (this.isEnemyMinion(owner, m) && m.hp > 0 && Math.abs(m.x - clampedX) < radius + 16) {
        this.applyDamageToMinion(owner, m, damage, 'electric', 0, -160, stunDuration, forceCrit);
      }
    }
    if (this.config.weatherEffectsEnabled) {
      for (const pz of this.zones) {
        if (pz.kind === 'puddle' && Math.abs(clampedX - pz.x) < pz.radius + 45) {
          this.pool.spawnExplosion(pz.x, pz.y - 10, pz.radius * 1.2, '#FDE047', this.settings.graphicsQuality);
          for (const enemy of enemies) {
            if (enemy.hp > 0 && Math.abs(enemy.x - pz.x) < pz.radius + 35) {
              this.applyDamage(owner, enemy, 32, 'volt_cage', 'electric', 0, -140, false, 0.4, false, false, castId);
            }
          }
        }
      }
    }
  }

  private triggerProjectileExplosion(pr: Projectile): void {
    const owner = pr.ownerIndex >= 0 ? this.fighters[pr.ownerIndex] : undefined;
    const rad = pr.explodeRadius || 90;
    this.playSfx(pr.kind === 'ice_meteor' ? 'ice' : 'explosion');
    this.pool.spawnExplosion(pr.x, pr.y, Math.min(280, rad), pr.color, this.settings.graphicsQuality);
    this.triggerShake(pr.kind === 'ice_meteor' ? 14 : 7, pr.kind === 'ice_meteor' ? 0.38 : 0.2);

    if (pr.breaksPlatforms) {
      this.breakPlatformsNear(pr.x, pr.y, rad, pr.kind === 'volcano_magma' ? undefined : owner);
    }

    const fHitRadSq = (rad + 22) * (rad + 22);
    const mHitRadSq = (rad + 20) * (rad + 20);

    if (pr.kind === 'volcano_magma') {
      for (const f of this.fighters) {
        if (f.hp <= 0 || f.invulnTimer > 0 || f.megumiShadowTimer > 0) continue;
        const dx = f.x - pr.x;
        const dy = f.y - 44 - pr.y;
        if (dx * dx + dy * dy <= fHitRadSq) {
          if (f.infinityTimer > 0) {
            this.pool.spawnFloatingText(f.x, f.y - 102, 'VÔ HẠ HẠN!', '#38BDF8', true, 1.05);
            continue;
          }
          const defMit = 100 / (100 + Math.max(0, f.tankerTimer > 0 ? f.baseDefense * 1.5 : f.baseDefense));
          const blocked = f.isBlocking;
          const dmg = Math.max(1, Math.round(pr.damage * defMit * (blocked ? 0.35 : 1)));
          f.hp = Math.max(0, f.hp - dmg);
          f.lastHitTakenTime = this.globalTime;
          f.hitFlashTimer = 0.14;
          f.burnTimer = Math.max(f.burnTimer, pr.burnDuration || 2.5);
          f.burnDps = 14;
          if (!blocked) {
            const dir = f.x >= pr.x ? 1 : -1;
            f.vx = (dir * 260) / f.weight;
            f.vy = -260 / f.weight;
            f.grounded = false;
            if (this.settings.combatEffects) {
              this.pool.spawnBloodEffect(f.x, f.y - 44, dir, 1.0, f.hp <= 0, this.settings.graphicsQuality, this.map.groundY);
            }
          } else {
            f.blocksLanded += 1;
          }
          this.pool.spawnFloatingText(f.x, f.y - 92, `${dmg} DUNG NHAM!`, '#F97316', true, 1.1);
        }
      }
      for (const m of this.minions) {
        if (m.hp <= 0) continue;
        const dx = m.x - pr.x;
        const dy = m.y - 26 - pr.y;
        if (dx * dx + dy * dy <= mHitRadSq) {
          const dir = m.x >= pr.x ? 1 : -1;
          this.applyDamageToMinion(null, m, pr.damage, 'fire', dir * 260, -260, 0, false);
          m.burnTimer = Math.max(m.burnTimer || 0, pr.burnDuration || 2.5);
          m.burnDps = 14;
        }
      }
      return;
    }

    if (!owner) return;

    if (pr.kind === 'ice_meteor') {
      this.triggerFlash('#7DD3FC', 0.32);
      for (let bx = 120; bx < this.map.worldWidth - 60; bx += 220) {
        this.pool.spawnExplosion(bx, this.map.groundY - 30, 145, '#7DD3FC', this.settings.graphicsQuality);
      }
      this.pool.spawnFloatingText(pr.x, Math.min(this.map.groundY - 120, pr.y - 40), 'ĐÓNG BĂNG TOÀN MAP!', '#7DD3FC', true, 1.32);
    }

    for (const target of this.getEnemies(owner, true)) {
      if (target.hp <= 0) continue;
      const dx = target.x - pr.x;
      const dy = target.y - 44 - pr.y;
      if (pr.kind === 'ice_meteor' || dx * dx + dy * dy <= fHitRadSq) {
        const dir = target.x >= pr.x ? 1 : -1;
        const meteorDist = Math.hypot(dx, dy);
        const meteorFalloff =
          pr.kind === 'ice_meteor'
            ? meteorDist <= 130
              ? 1.0
              : Math.max(0.25, 1 - (meteorDist - 130) / 1150)
            : 1.0;
        this.applyDamage(
          owner,
          target,
          pr.damage * meteorFalloff,
          pr.skillId,
          pr.element,
          Math.abs(pr.knockbackX) * dir,
          pr.knockbackY,
          pr.kind === 'ice_meteor',
          pr.stunDuration || 0,
          Boolean(pr.guardBreak),
          false,
          pr.castId || 0
        );
        if (pr.freezeDuration && target.infinityTimer <= 0 && target.megumiShadowTimer <= 0) {
          target.freezeTimer = Math.max(target.freezeTimer, pr.freezeDuration);
          if (pr.postFreezeSlowDuration) {
            target.freezeEndSlowDuration = Math.max(target.freezeEndSlowDuration, pr.postFreezeSlowDuration);
          }
        }
        if (pr.burnDuration) {
          target.burnTimer = Math.max(target.burnTimer, pr.burnDuration);
          target.burnDps = pr.kind === 'sukuna_fireball' ? 24 : 16;
        }
      }
    }

    for (const m of this.minions) {
      if (!this.isEnemyMinion(owner, m) || m.hp <= 0) continue;
      const dx = m.x - pr.x;
      const dy = m.y - 26 - pr.y;
      if (pr.kind === 'ice_meteor' || dx * dx + dy * dy <= fHitRadSq) {
        const dir = m.x >= pr.x ? 1 : -1;
        const meteorDist = Math.hypot(dx, dy);
        const meteorFalloff =
          pr.kind === 'ice_meteor'
            ? meteorDist <= 130
              ? 1.0
              : Math.max(0.25, 1 - (meteorDist - 130) / 1150)
            : 1.0;
        this.applyDamageToMinion(
          owner,
          m,
          pr.damage * meteorFalloff,
          pr.element,
          Math.abs(pr.knockbackX) * dir,
          pr.knockbackY,
          pr.stunDuration || 0,
          Boolean(pr.forceCrit || pr.kind === 'ice_meteor')
        );
        if (pr.freezeDuration) {
          m.freezeTimer = Math.max(m.freezeTimer || 0, pr.freezeDuration);
          if (pr.postFreezeSlowDuration) {
            m.freezeEndSlowDuration = Math.max(m.freezeEndSlowDuration || 0, pr.postFreezeSlowDuration);
          }
        }
        if (pr.burnDuration) {
          m.burnTimer = Math.max(m.burnTimer || 0, pr.burnDuration);
          m.burnDps = pr.kind === 'sukuna_fireball' ? 24 : 16;
        }
      }
    }
  }

  private updateZones(dt: number): void {
    // Hard cap to prevent runaway entity growth
    if (this.zones.length > 40) {
      this.zones.splice(0, this.zones.length - 40);
    }

    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i];
      z.life -= dt;
      z.tickTimer -= dt;

      const owner = z.ownerIndex >= 0 ? this.fighters[z.ownerIndex] : undefined;
      if (z.followOwner && owner && owner.hp > 0) {
        z.x = owner.x;
        z.y = owner.y - 44;
      }
      if (z.vx) {
        z.x += z.vx * dt;
      }
      const enemies = owner ? this.getEnemies(owner, true) : [];

      if (z.kind === 'boss_blessing_orb') {
        let picked = false;
        for (const p of this.fighters) {
          if (
            p.team === 0 &&
            p.hp > 0 &&
            !p.isDowned &&
            Math.hypot(p.x - z.x, p.y - 44 - z.y) <= z.radius + 32
          ) {
            this.grantBossSlayerBuff(p, 9.0);
            picked = true;
            break;
          }
        }
        if (picked) {
          this.zones.splice(i, 1);
          continue;
        }
      }

      // Continuous effects (on enemy fighters AND enemy minions!)
      if (z.kind === 'grass_trap' && owner) {
        for (const enemy of enemies) {
          if (enemy.megumiShadowTimer <= 0 && Math.abs(enemy.x - z.x) < z.radius && enemy.y <= z.y + 18 && enemy.y >= z.y - 72) {
            const targetBit = 1 << (enemy.index % 30);
            const seenMask = z.hitTargets || 0;
            enemy.isBlocking = false;
            if ((seenMask & targetBit) === 0) {
              z.hitTargets = seenMask | targetBit;
              enemy.rootTimer = Math.max(enemy.rootTimer, 4.0);
              this.pool.spawnFloatingText(enemy.x, enemy.y - 98, 'TRÓI 4s (CẤM ĐỠ & ĐÁNH)!', '#22C55E', true, 1.02);
            } else {
              enemy.rootTimer = Math.max(enemy.rootTimer, 0.25);
            }
          }
        }
        for (const m of this.minions) {
          if (this.isEnemyOwner(z.ownerIndex, m.ownerIndex) && Math.abs(m.x - z.x) < z.radius && m.y <= z.y + 18 && m.y >= z.y - 72) {
            m.rootTimer = Math.max(m.rootTimer || 0, 4.0);
          }
        }
      } else if (z.kind === 'gravity_field' && owner) {
        for (const enemy of enemies) {
          if (enemy.megumiShadowTimer <= 0 && Math.abs(enemy.x - z.x) < z.radius) {
            enemy.slowTimer = Math.max(enemy.slowTimer, 0.25);
          }
        }
        for (const m of this.minions) {
          if (this.isEnemyOwner(z.ownerIndex, m.ownerIndex) && Math.abs(m.x - z.x) < z.radius) {
            m.slowTimer = Math.max(m.slowTimer || 0, 0.25);
          }
        }
      } else if (z.kind === 'black_hole' && owner) {
        const pullRadSq = (z.radius * 1.5) * (z.radius * 1.5);
        for (const enemy of enemies) {
          const dx = enemy.x - z.x;
          const dy = enemy.y - 44 - z.y;
          if (enemy.megumiShadowTimer <= 0 && dx * dx + dy * dy < pullRadSq) {
            const pullDir = z.x > enemy.x ? 1 : -1;
            enemy.vx += pullDir * 1100 * dt;
          }
        }
        for (const m of this.minions) {
          if (!this.isEnemyOwner(z.ownerIndex, m.ownerIndex)) continue;
          const dx = m.x - z.x;
          const dy = m.y - 26 - z.y;
          if (dx * dx + dy * dy < pullRadSq) {
            const pullDir = z.x > m.x ? 1 : -1;
            m.vx += pullDir * 1100 * dt;
          }
        }
      } else if (z.kind === 'gojo_blue' && owner) {
        for (const enemy of enemies) {
          const dist = Math.hypot(enemy.x - z.x, (enemy.y - 44) - z.y);
          if (enemy.megumiShadowTimer <= 0 && enemy.hp > 0 && dist < z.radius * 1.65) {
            const dx = z.x - enemy.x;
            const dy = z.y - (enemy.y - 44);
            const len = Math.max(18, Math.hypot(dx, dy));
            enemy.vx += (dx / len) * 1450 * dt;
            if (Math.abs(dy) > 12) {
              enemy.vy += (dy / len) * 620 * dt;
            }
            if (enemy.y < this.map.groundY - 6) enemy.grounded = false;
          }
        }
        for (const m of this.minions) {
          if (!this.isEnemyOwner(z.ownerIndex, m.ownerIndex) || m.hp <= 0) continue;
          const md = Math.hypot(m.x - z.x, (m.y - 26) - z.y);
          if (md < z.radius * 1.65) {
            const dx = z.x - m.x;
            const dy = z.y - (m.y - 26);
            const len = Math.max(18, Math.hypot(dx, dy));
            m.vx += (dx / len) * 1450 * dt;
            if (Math.abs(dy) > 12) m.vy += (dy / len) * 620 * dt;
            if (m.y < this.map.groundY - 6) m.grounded = false;
          }
        }
        // Pull nearby enemy projectiles inward toward Blue's singularity
        for (const pr of this.pool.projectiles) {
          if (!pr.active || !this.isEnemyOwner(z.ownerIndex, pr.ownerIndex) || pr.sweepsEntities) continue;
          const pd = Math.hypot(pr.x - z.x, pr.y - z.y);
          if (pd < z.radius * 1.2) {
            pr.vx += ((z.x - pr.x) / Math.max(16, pd)) * 1200 * dt;
            pr.vy += ((z.y - pr.y) / Math.max(16, pd)) * 1200 * dt;
          }
        }
      } else if (z.kind === 'mine' && owner) {
        const fighterHit = enemies.some(
          (enemy) =>
            enemy.megumiShadowTimer <= 0 &&
            enemy.hp > 0 &&
            Math.abs(enemy.x - z.x) < z.radius &&
            enemy.y <= z.y + 18 &&
            enemy.y > z.y - 55
        );
        const minionHit = this.minions.some(
          (m) =>
            this.isEnemyOwner(z.ownerIndex, m.ownerIndex) &&
            m.hp > 0 &&
            Math.abs(m.x - z.x) < z.radius &&
            m.y <= z.y + 18 &&
            m.y > z.y - 55
        );
        if (fighterHit || minionHit) {
          this.playSfx('explosion');
          this.pool.spawnExplosion(z.x, z.y - 20, 100, '#EF4444', this.settings.graphicsQuality);
          const mineExpRadSq = (z.radius + 55) * (z.radius + 55);
          for (const enemy of enemies) {
            const dx = enemy.x - z.x;
            const dy = enemy.y - 24 - z.y;
            if (enemy.megumiShadowTimer <= 0 && enemy.hp > 0 && dx * dx + dy * dy < mineExpRadSq) {
              const dir = enemy.x >= z.x ? 1 : -1;
              this.applyDamage(owner, enemy, z.damagePerTick, 'boom_mine', 'explosive', dir * 260, -450, false, 0.4, true, false, z.castId || 0);
            }
          }
          for (const m of this.minions) {
            if (!this.isEnemyOwner(z.ownerIndex, m.ownerIndex)) continue;
            const dx = m.x - z.x;
            const dy = m.y - 24 - z.y;
            if (dx * dx + dy * dy < mineExpRadSq) {
              const dir = m.x >= z.x ? 1 : -1;
              this.applyDamageToMinion(owner, m, z.damagePerTick, 'explosive', dir * 260, -430, 0.4, false);
            }
          }
          this.zones.splice(i, 1);
          continue;
        }
      } else if (z.kind === 'steve_block' && owner) {
        const blockHeight = 126; // 3 blocks tall (42px each)
        let blockHitAny = false;
        for (const enemy of enemies) {
          if (enemy.megumiShadowTimer > 0 || enemy.hp <= 0) continue;
          const touchingX = Math.abs(enemy.x - z.x) < z.radius + enemy.width * 0.4;
          const touchingY = enemy.y > z.y - blockHeight && enemy.y - enemy.height < z.y;
          if (touchingX && touchingY) {
            const pushDir = enemy.x >= z.x ? 1 : -1;
            enemy.x = Math.max(42, Math.min(this.map.worldWidth - 42, z.x + pushDir * (z.radius + enemy.width * 0.4)));
            if (z.tickTimer <= 0) {
              blockHitAny = true;
              this.applyDamage(
                owner,
                enemy,
                z.damagePerTick,
                'steve_blocks',
                owner.isRageActive ? 'fire' : 'physical',
                pushDir * 240,
                -170,
                false,
                0,
                false,
                false,
                z.castId || 0
              );
              if (owner.isRageActive) {
                enemy.burnTimer = Math.max(enemy.burnTimer, 2.2);
                enemy.burnDps = 14;
              }
            }
          }
        }
        for (const m of this.minions) {
          if (!this.isEnemyOwner(z.ownerIndex, m.ownerIndex) || m.hp <= 0) continue;
          const mTouchX = Math.abs(m.x - z.x) < z.radius + 16;
          const mTouchY = m.y > z.y - blockHeight && m.y - 52 < z.y;
          if (mTouchX && mTouchY) {
            const pushDir = m.x >= z.x ? 1 : -1;
            m.x = Math.max(36, Math.min(this.map.worldWidth - 36, z.x + pushDir * (z.radius + 16)));
            if (z.tickTimer <= 0) {
              blockHitAny = true;
              this.applyDamageToMinion(owner, m, z.damagePerTick, owner.isRageActive ? 'fire' : 'physical', pushDir * 240, -170, 0, false);
              if (owner.isRageActive) {
                m.burnTimer = Math.max(m.burnTimer || 0, 2.2);
                m.burnDps = 14;
              }
            }
          }
        }
        if (blockHitAny) z.tickTimer = 0.48;
      } else if (z.kind === 'banana_peel' && owner) {
        let slipped = false;
        for (const enemy of enemies) {
          if (
            enemy.hp > 0 &&
            enemy.megumiShadowTimer <= 0 &&
            enemy.infinityTimer <= 0 &&
            Math.abs(enemy.x - z.x) < z.radius &&
            enemy.y <= z.y + 18 &&
            enemy.y >= z.y - 52
          ) {
            slipped = true;
            if (enemy.def.id !== 'steve') {
              enemy.stunTimer = Math.max(enemy.stunTimer, 1.45 * enemy.statusResistFactor);
            }
            enemy.vx = (enemy.facing || 1) * 165;
            enemy.vy = -220;
            enemy.grounded = false;
            enemy.isBlocking = false;
            enemy.activeHitbox.active = false;
            enemy.actionLockTimer = 0;
            this.playSfx('punch');
            this.pool.spawnBurst(z.x, z.y - 12, 10, '#FACC15', 70, 210, 3, 6, 0.32, this.settings.graphicsQuality, 'spark', 220);
            this.pool.spawnFloatingText(enemy.x, enemy.y - 98, 'TRƯỢT VỎ CHUỐI!', '#FACC15', true, 1.15);
            break;
          }
        }
        if (!slipped) {
          for (const m of this.minions) {
            if (
              this.isEnemyOwner(z.ownerIndex, m.ownerIndex) &&
              m.hp > 0 &&
              Math.abs(m.x - z.x) < z.radius &&
              m.y <= z.y + 18 &&
              m.y >= z.y - 52
            ) {
              slipped = true;
              m.stunTimer = Math.max(m.stunTimer || 0, 1.45);
              m.vy = -200;
              m.grounded = false;
              this.playSfx('punch');
              break;
            }
          }
        }
        if (slipped) {
          this.zones.splice(i, 1);
          continue;
        }
      }

      // Tick effects
      if (z.tickTimer <= 0 && owner) {
        if (z.kind === 'heal_zone') {
          z.tickTimer = 0.5;
          for (const ally of this.fighters) {
            if (ally.team === owner.team && ally.hp > 0 && Math.abs(ally.x - z.x) < z.radius && ally.y <= z.y + 18 && ally.y >= z.y - 82) {
              const heal = owner.isRageActive ? 38 : 22;
              this.applyHeal(ally, heal);
            }
          }
          for (const enemy of enemies) {
            if (enemy.hp > 0 && Math.abs(enemy.x - z.x) < z.radius && enemy.y <= z.y + 18 && enemy.y >= z.y - 82) {
              this.applyDamage(owner, enemy, z.damagePerTick, 'sera_sanctuary', 'holy', 0, 0, false, 0, false, false, z.castId || 0);
            }
          }
          for (const m of this.minions) {
            if (this.isEnemyOwner(z.ownerIndex, m.ownerIndex) && Math.abs(m.x - z.x) < z.radius && m.y <= z.y + 18 && m.y >= z.y - 82) {
              this.applyDamageToMinion(owner, m, z.damagePerTick, 'holy', 0, 0, 0, false);
            }
          }
        } else if (z.kind === 'soup_pot') {
          z.tickTimer = 0.55;
          this.pool.spawnBurst(z.x, z.y - 36, 5, '#F97316', 60, 140, 3, 6, 0.35, this.settings.graphicsQuality, 'circle', 280);
          for (const enemy of enemies) {
            if (enemy.hp > 0 && Math.abs(enemy.x - z.x) < z.radius && enemy.y <= z.y + 18 && enemy.y > z.y - 100) {
              const dir = enemy.x >= z.x ? 1 : -1;
              this.applyDamage(owner, enemy, z.damagePerTick, 'chef_pot', 'fire', dir * 180, -340, false, 0, false, false, z.castId || 0);
            }
          }
          for (const m of this.minions) {
            if (this.isEnemyOwner(z.ownerIndex, m.ownerIndex) && Math.abs(m.x - z.x) < z.radius && m.y <= z.y + 18 && m.y > z.y - 100) {
              const dir = m.x >= z.x ? 1 : -1;
              this.applyDamageToMinion(owner, m, z.damagePerTick, 'fire', dir * 180, -340, 0, false);
            }
          }
        } else if (z.kind === 'blizzard_zone') {
          z.tickTimer = 0.45;
          for (const enemy of enemies) {
            if (enemy.hp > 0 && Math.abs(enemy.x - z.x) < z.radius) {
              enemy.slowTimer = Math.max(enemy.slowTimer, 1.0);
              this.applyDamage(owner, enemy, z.damagePerTick, 'glac_blizzard', 'ice', 0, 0, false, 0, false, false, z.castId || 0);
            }
          }
          for (const m of this.minions) {
            if (this.isEnemyOwner(z.ownerIndex, m.ownerIndex) && Math.abs(m.x - z.x) < z.radius) {
              m.slowTimer = Math.max(m.slowTimer || 0, 1.0);
              this.applyDamageToMinion(owner, m, z.damagePerTick, 'ice', 0, 0, 0, false);
            }
          }
        } else if (z.kind === 'uraume_frost_mist' && owner) {
          if (Math.random() < 0.55 && this.settings.combatEffects) {
            this.pool.spawnParticle(
              z.x + (Math.random() - 0.5) * z.radius * 1.4,
              z.y + (Math.random() - 0.5) * z.radius,
              (Math.random() - 0.5) * 40,
              -20,
              4.5,
              '#BAE6FD',
              0.32,
              'smoke',
              0
            );
          }
          for (const enemy of enemies) {
            if (enemy.hp <= 0 || enemy.megumiShadowTimer > 0) continue;
            const targetBit = 1 << (enemy.index % 30);
            const seenMask = z.hitTargets || 0;
            if ((seenMask & targetBit) !== 0) continue;
            const dist = Math.hypot(enemy.x - z.x, (enemy.y - 44) - z.y);
            if (dist < z.radius + 24) {
              z.hitTargets = seenMask | targetBit;
              const dir = z.vx ? Math.sign(z.vx) : enemy.x >= z.x ? 1 : -1;
              this.applyDamage(
                owner,
                enemy,
                z.damagePerTick,
                'glac_lance',
                'ice',
                dir * 160,
                -110,
                false,
                0,
                Boolean(z.guardBreak),
                false,
                z.castId || 0
              );
              if (enemy.infinityTimer <= 0) {
                enemy.freezeTimer = Math.max(enemy.freezeTimer, z.freezeDuration || 1.4);
                enemy.freezeEndSlowDuration = Math.max(enemy.freezeEndSlowDuration, z.postFreezeSlowDuration || 3.0);
                this.pool.spawnFloatingText(enemy.x, enemy.y - 102, 'ĐÓNG BĂNG!', '#7DD3FC', true, 1.05);
              }
            }
          }
          for (const m of this.minions) {
            if (!this.isEnemyOwner(z.ownerIndex, m.ownerIndex) || m.hp <= 0) continue;
            if (z.hitMinionIds && z.hitMinionIds.includes(m.id)) continue;
            if (Math.hypot(m.x - z.x, (m.y - 26) - z.y) < z.radius + 22) {
              if (!z.hitMinionIds) z.hitMinionIds = [];
              z.hitMinionIds.push(m.id);
              const dir = z.vx ? Math.sign(z.vx) : m.x >= z.x ? 1 : -1;
              this.applyDamageToMinion(owner, m, z.damagePerTick, 'ice', dir * 150, -100, 0, Boolean(z.isUltimate));
              m.freezeTimer = Math.max(m.freezeTimer || 0, z.freezeDuration || 1.4);
              m.freezeEndSlowDuration = Math.max(m.freezeEndSlowDuration || 0, z.postFreezeSlowDuration || 3.0);
            }
          }
        } else if (z.kind === 'gojo_blue') {
          z.tickTimer = 0.35;
          const blueTickRadSq = (z.radius * 0.85) * (z.radius * 0.85);
          for (const enemy of enemies) {
            const dx = enemy.x - z.x;
            const dy = enemy.y - 44 - z.y;
            if (enemy.hp > 0 && dx * dx + dy * dy < blueTickRadSq) {
              this.applyDamage(owner, enemy, z.damagePerTick, 'gojo_blue', 'gravity', 0, -90, false, 0, Boolean(z.guardBreak), false, z.castId || 0);
            }
          }
          for (const m of this.minions) {
            if (!this.isEnemyOwner(z.ownerIndex, m.ownerIndex)) continue;
            const dx = m.x - z.x;
            const dy = m.y - 26 - z.y;
            if (dx * dx + dy * dy < blueTickRadSq) {
              this.applyDamageToMinion(owner, m, z.damagePerTick, 'gravity', 0, -90, 0, false);
            }
          }
        } else if (z.kind === 'jacob_ladder') {
          z.tickTimer = 0.25;
          if (Math.random() < 0.7 && this.settings.combatEffects) {
            this.pool.spawnParticle(
              z.x + (Math.random() - 0.5) * z.radius * 1.2,
              z.y - Math.random() * 240,
              0,
              -140,
              z.isUltimate ? 5 : 3.5,
              '#FEF08A',
              0.3,
              'spark',
              0
            );
          }
          const skillKey = z.isUltimate ? 'sera_judgment' : 'sera_holy_orb';
          const jacobStun = z.isUltimate ? 0.52 : 0.42;
          for (const enemy of enemies) {
            if (enemy.hp > 0 && Math.abs(enemy.x - z.x) < z.radius + 14) {
              this.applyDamage(
                owner,
                enemy,
                z.damagePerTick,
                skillKey,
                'holy',
                0,
                -45,
                Boolean(z.isUltimate),
                jacobStun,
                Boolean(z.guardBreak),
                false,
                z.castId || 0
              );
            }
          }
          for (const m of this.minions) {
            if (this.isEnemyOwner(z.ownerIndex, m.ownerIndex) && m.hp > 0 && Math.abs(m.x - z.x) < z.radius + 14) {
              this.applyDamageToMinion(owner, m, z.damagePerTick, 'holy', 0, -45, jacobStun, Boolean(z.isUltimate));
            }
          }
        } else if (z.kind === 'hana_heal_aura') {
          z.tickTimer = 0.25;
          const healStep = (z.healPerSec || 20) * 0.25;
          let ownerHealed = 0;
          for (const ally of this.fighters) {
            if (ally.team === owner.team && ally.hp > 0 && Math.hypot(ally.x - z.x, ally.y - 44 - z.y) < z.radius + 26) {
              const g = this.applyHeal(ally, healStep);
              if (ally === owner) ownerHealed += g;
            }
          }
          z.healTextAccum = (z.healTextAccum || 0) + ownerHealed;
          if (z.healTextAccum >= 19.5 && owner.hp > 0) {
            const shown = Math.round(z.healTextAccum);
            z.healTextAccum = 0;
            this.pool.spawnFloatingText(owner.x, owner.y - 98, `+${shown} HP`, '#34D399', false, 0.96);
          }
        } else if (z.kind === 'grass_trap') {
          z.tickTimer = 0.45;
          if (z.damagePerTick > 0) {
            for (const enemy of enemies) {
              if (enemy.hp > 0 && Math.abs(enemy.x - z.x) < z.radius && enemy.y <= z.y + 18 && enemy.y >= z.y - 72) {
                this.applyDamage(owner, enemy, z.damagePerTick, 'bo_grass', 'chaos', 0, 0, false, 0, false, false, z.castId || 0);
              }
            }
            for (const m of this.minions) {
              if (this.isEnemyOwner(z.ownerIndex, m.ownerIndex) && Math.abs(m.x - z.x) < z.radius && m.y <= z.y + 18 && m.y >= z.y - 72) {
                this.applyDamageToMinion(owner, m, z.damagePerTick, 'chaos', 0, 0, 0, false);
              }
            }
          }
        } else if (z.kind === 'black_hole' || z.kind === 'gravity_field') {
          z.tickTimer = 0.45;
          if (z.damagePerTick > 0) {
            const canonicalId = z.kind === 'black_hole' ? 'grav_hole' : 'grav_field';
            for (const enemy of enemies) {
              if (enemy.hp > 0 && Math.abs(enemy.x - z.x) < z.radius) {
                this.applyDamage(owner, enemy, z.damagePerTick, canonicalId, 'chaos', 0, 0, false, 0, false, false, z.castId || 0);
              }
            }
            for (const m of this.minions) {
              if (this.isEnemyOwner(z.ownerIndex, m.ownerIndex) && Math.abs(m.x - z.x) < z.radius) {
                this.applyDamageToMinion(owner, m, z.damagePerTick, 'chaos', 0, 0, 0, false);
              }
            }
          }
        }
      }

      // Expiration triggers (Lightning strikes, Delayed Bombs, Black Hole implosion)
      if (z.life <= 0) {
        if (z.kind === 'lightning_warn') {
          this.playSfx('thunder');
          this.pool.spawnExplosion(z.x, z.y - 25, z.radius * 1.4, '#FDE047', this.settings.graphicsQuality);
          this.triggerShake(8, 0.22);
          for (const f of this.fighters) {
            if (f.hp <= 0 || f.invulnTimer > 0 || f.megumiShadowTimer > 0) continue;
            if (Math.abs(f.x - z.x) < z.radius + 16 && f.y > z.y - 160) {
              if (f.infinityTimer > 0) {
                this.pool.spawnFloatingText(f.x, f.y - 102, 'VÔ HẠ HẠN!', '#38BDF8', true, 1.05);
                continue;
              }
              if (f.def.id === 'volt') {
                this.pool.spawnFloatingText(f.x, f.y - 102, 'MIỄN NHIỄM SÉT!', '#FDE047', true, 1.05);
                continue;
              }
              const metalMult = f.def.isMetallic ? 1.35 : 1.0;
              const defMit = 100 / (100 + Math.max(0, f.tankerTimer > 0 ? f.baseDefense * 1.5 : f.baseDefense));
              const luffyMult = f.def.id === 'luffy' ? (f.isRageActive ? 0.1 : 0.2) : 1.0;
              const dmg = Math.max(1, Math.round(z.damagePerTick * metalMult * defMit * luffyMult));
              f.hp = Math.max(0, f.hp - dmg);
              f.lastHitTakenTime = this.globalTime;
              if (f.def.id !== 'steve') {
                f.stunTimer = Math.max(f.stunTimer, 0.6 * f.statusResistFactor);
              } else {
                this.pool.spawnFloatingText(f.x, f.y - 118, 'KHÁNG CHOÁNG!', '#22D3EE', false, 0.95);
              }
              f.hitFlashTimer = 0.14;
              if (this.settings.combatEffects) {
                this.pool.spawnBloodEffect(f.x, f.y - 44, f.x >= z.x ? 1 : -1, 1.05, f.hp <= 0, this.settings.graphicsQuality, this.map.groundY);
              }
              this.pool.spawnFloatingText(f.x, f.y - 95, `${dmg} SÉT!`, '#FACC15', true, 1.2);
            }
          }
          for (const m of this.minions) {
            if (m.hp <= 0 || (m.invulnTimer || 0) > 0) continue;
            if (Math.abs(m.x - z.x) < z.radius + 16 && m.y > z.y - 160) {
              this.applyDamageToMinion(null, m, z.damagePerTick, 'electric', 0, -140, 0.6, true);
            }
          }
        } else if (z.kind === 'delayed_bomb' && owner) {
          this.playSfx('explosion');
          this.pool.spawnExplosion(z.x, z.y - 16, z.radius, z.color, this.settings.graphicsQuality);
          const bombRadSq = (z.radius + 20) * (z.radius + 20);
          for (const enemy of enemies) {
            const dx = enemy.x - z.x;
            const dy = enemy.y - z.y;
            if (enemy.hp > 0 && dx * dx + dy * dy < bombRadSq) {
              const dir = enemy.x >= z.x ? 1 : -1;
              this.applyDamage(owner, enemy, z.damagePerTick, 'bomb', 'explosive', dir * 260, -280, false, 0.3, false, false, z.castId || 0);
            }
          }
          for (const m of this.minions) {
            if (!this.isEnemyOwner(z.ownerIndex, m.ownerIndex)) continue;
            const dx = m.x - z.x;
            const dy = m.y - z.y;
            if (dx * dx + dy * dy < bombRadSq) {
              const dir = m.x >= z.x ? 1 : -1;
              this.applyDamageToMinion(owner, m, z.damagePerTick, 'explosive', dir * 260, -280, 0.3, false);
            }
          }
        } else if (z.kind === 'black_hole' && owner) {
          this.playSfx('explosion');
          this.pool.spawnExplosion(z.x, z.y, z.radius, '#8B5CF6', this.settings.graphicsQuality);
          const holeRadSq = z.radius * z.radius;
          for (const enemy of enemies) {
            const dx = enemy.x - z.x;
            const dy = enemy.y - 45 - z.y;
            if (enemy.hp > 0 && dx * dx + dy * dy < holeRadSq) {
              const dir = enemy.x >= z.x ? 1 : -1;
              this.applyDamage(owner, enemy, 65, 'grav_hole', 'gravity', dir * 320, -340, false, 0.4, true, false, z.castId || 0);
            }
          }
          for (const m of this.minions) {
            if (!this.isEnemyOwner(z.ownerIndex, m.ownerIndex)) continue;
            const dx = m.x - z.x;
            const dy = m.y - 26 - z.y;
            if (dx * dx + dy * dy < holeRadSq) {
              const dir = m.x >= z.x ? 1 : -1;
              this.applyDamageToMinion(owner, m, 65, 'gravity', dir * 320, -340, 0.4, false);
            }
          }
        }
        this.zones.splice(i, 1);
      }
    }
  }

  private updateMinions(dt: number): void {
    if (this.minions.length > 24) {
      this.minions.splice(0, this.minions.length - 24);
    }
    const grav = 1650 * this.map.gravityScale;
    const weatherSlip = this.config.weatherEffectsEnabled ? WEATHER_CATALOG[this.weather].frictionMultiplier : 1.0;

    for (let i = this.minions.length - 1; i >= 0; i--) {
      const m = this.minions[i];
      m.life -= dt;
      m.attackCooldown = Math.max(0, m.attackCooldown - dt);
      m.hitFlashTimer = Math.max(0, (m.hitFlashTimer || 0) - dt);
      m.invulnTimer = Math.max(0, (m.invulnTimer || 0) - dt);
      m.stunTimer = Math.max(0, (m.stunTimer || 0) - dt);
      m.rootTimer = Math.max(0, (m.rootTimer || 0) - dt);
      m.slowTimer = Math.max(0, (m.slowTimer || 0) - dt);
      const prevMFreeze = m.freezeTimer || 0;
      m.freezeTimer = Math.max(0, prevMFreeze - dt);
      if (prevMFreeze > 0 && m.freezeTimer <= 0 && (m.freezeEndSlowDuration || 0) > 0) {
        m.slowTimer = Math.max(m.slowTimer || 0, m.freezeEndSlowDuration || 0);
        m.freezeEndSlowDuration = 0;
      }
      m.timeStopTimer = Math.max(0, (m.timeStopTimer || 0) - dt);

      m.squashX = (m.squashX ?? 1) + (1 - (m.squashX ?? 1)) * Math.min(1, dt * 14);
      m.squashY = (m.squashY ?? 1) + (1 - (m.squashY ?? 1)) * Math.min(1, dt * 14);

      if ((m.burnTimer || 0) > 0) {
        m.burnTimer = Math.max(0, (m.burnTimer || 0) - dt);
        m.hp = Math.max(0, m.hp - (m.burnDps || 14) * dt);
        if (Math.random() < 0.25 && this.settings.combatEffects) {
          this.pool.spawnParticle(m.x + (Math.random() - 0.5) * 18, m.y - 28, 0, -55, 3.5, '#F97316', 0.3, 'circle', 0);
        }
      }

      if (m.life <= 0 || m.hp <= 0) {
        this.pool.spawnBurst(m.x, m.y - 25, 8, m.color, 70, 190, 3, 7, 0.32, this.settings.graphicsQuality, 'smoke');
        this.minions.splice(i, 1);
        continue;
      }

      // Freeze & Time Stop freeze minion movement/gravity just like fighters!
      if ((m.timeStopTimer || 0) > 0 || (m.freezeTimer || 0) > 0) {
        m.vx *= 0.85;
        continue;
      }

      const owner = this.fighters[m.ownerIndex];
      if (!owner) {
        this.minions.splice(i, 1);
        continue;
      }
      const enemy = this.getNearestEnemy(owner);
      if (!enemy || enemy.hp <= 0) continue;
      const dx = enemy.x - m.x;
      const dist = Math.abs(dx);
      const vertDiff = Math.abs((enemy.y - enemy.height * 0.5) - (m.y - 24));

      const isGrounded = m.grounded !== false;
      const onIce =
        isGrounded &&
        this.zones.some((z) => z.kind === 'ice_patch' && Math.abs(m.x - z.x) < z.radius && Math.abs(m.y - z.y) < 20);
      const slipFactor = onIce ? Math.min(weatherSlip, 0.2) : weatherSlip;

      const incapacitated = (m.stunTimer || 0) > 0;
      if (!incapacitated) {
        m.facing = dx >= 0 ? 1 : -1;
      }

      if (!incapacitated && (m.rootTimer || 0) <= 0) {
        // Steer toward overhead platform if enemy is high above on/near a platform
        let targetX = enemy.x;
        if (enemy.y < m.y - 48) {
          let bestPlatScore = Infinity;
          for (let pi = 0; pi < this.map.platforms.length; pi++) {
            if ((this.platformBrokenTimers[pi] || 0) > 0) continue;
            const plat = this.map.platforms[pi];
            if (plat.y < m.y - 25 && plat.y >= m.y - 235) {
              const platX = getPlatformDynamicX(plat, this.globalTime);
              const platCenter = platX + plat.w * 0.5;
              const score = Math.abs(platCenter - m.x) * 0.7 + Math.abs(platCenter - enemy.x);
              if (score < bestPlatScore) {
                bestPlatScore = score;
                targetX = platCenter;
              }
            }
          }
        }

        const moveDx = targetX - m.x;
        const moveDir: 1 | -1 = moveDx >= 0 ? 1 : -1;
        let speed = m.kind === 'shadow_clone' ? 350 : 275;
        if ((m.slowTimer || 0) > 0) speed *= 0.58;

        if (dist > 40 || (enemy.y < m.y - 48 && Math.abs(moveDx) > 22)) {
          const accel = isGrounded ? 13 * slipFactor : 7;
          m.vx += (moveDir * speed - m.vx) * Math.min(1, accel * dt);
        } else {
          const decel = isGrounded ? 15 * slipFactor : 3;
          m.vx += (0 - m.vx) * Math.min(1, decel * dt);
        }

        // Jump onto platforms or leap up when chasing an elevated/airborne enemy
        if (isGrounded && enemy.y < m.y - 48) {
          let shouldJump = dist < 130;
          if (!shouldJump) {
            for (let pi = 0; pi < this.map.platforms.length; pi++) {
              if ((this.platformBrokenTimers[pi] || 0) > 0) continue;
              const plat = this.map.platforms[pi];
              const platX = getPlatformDynamicX(plat, this.globalTime);
              if (
                plat.y < m.y - 25 &&
                plat.y >= m.y - 235 &&
                m.x >= platX - 85 &&
                m.x <= platX + plat.w + 85
              ) {
                shouldJump = true;
                break;
              }
            }
          }
          if (shouldJump) {
            m.vy = -740;
            m.grounded = false;
            m.squashX = 0.84;
            m.squashY = 1.2;
          }
        }
      } else {
        // Stunned or rooted: decelerate knockback naturally with floor friction
        const damp = isGrounded ? 10 * slipFactor : 2.2;
        m.vx += (0 - m.vx) * Math.min(1, damp * dt);
      }

      // Full Physics Integration: Weather Air Wind + Gravity + X/Y + Platform/Ground Collisions
      if (!isGrounded && this.config.weatherEffectsEnabled) {
        m.vx += WEATHER_CATALOG[this.weather].windForceX * 0.35 * dt;
      }

      const prevY = m.y;
      m.vy += grav * dt;
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.x = Math.max(36, Math.min(this.map.worldWidth - 36, m.x));
      m.y = Math.max(-250, m.y);

      let landed = false;
      if (m.vy >= 0) {
        for (let pi = 0; pi < this.map.platforms.length; pi++) {
          if ((this.platformBrokenTimers[pi] || 0) > 0) continue;
          const plat = this.map.platforms[pi];
          const platX = getPlatformDynamicX(plat, this.globalTime);
          if (
            m.x >= platX - 10 &&
            m.x <= platX + plat.w + 10 &&
            prevY <= plat.y + 12 &&
            m.y >= plat.y
          ) {
            if (plat.kind === 'bounce') {
              m.y = plat.y;
              m.vy = -(plat.bounceForce || 960);
              m.grounded = false;
              landed = false;
              break;
            }
            if (plat.kind === 'moving') {
              const prevPlatX = getPlatformDynamicX(plat, Math.max(0, this.globalTime - dt));
              m.x = Math.max(36, Math.min(this.map.worldWidth - 36, m.x + (platX - prevPlatX)));
            } else if (plat.kind === 'conveyor' && plat.conveyorSpeed) {
              m.x = Math.max(36, Math.min(this.map.worldWidth - 36, m.x + plat.conveyorSpeed * dt));
            }
            m.y = plat.y;
            m.vy = 0;
            landed = true;
            break;
          }
        }
      }
      if (m.y >= this.map.groundY) {
        m.y = this.map.groundY;
        m.vy = 0;
        landed = true;
      }
      if (landed && !isGrounded) {
        m.squashX = 1.16;
        m.squashY = 0.86;
      }
      m.grounded = landed;

      // Only deal melee damage when not stunned/frozen/time-stopped AND physically close BOTH horizontally & vertically!
      if (!incapacitated && dist <= 46 && vertDiff <= 50 && m.attackCooldown <= 0 && enemy.hp > 0) {
        m.attackCooldown = 0.85;
        this.applyDamage(
          owner,
          enemy,
          m.damage,
          'ninja_clones',
          'shadow',
          m.facing * 95,
          -60,
          false,
          0,
          false,
          false,
          m.castId || 0
        );
      }
    }
  }

  /** Id cosmetic "hiệu ứng thắng / kết liễu" mà người chơi này đang trang bị */
  private getFighterVictoryEffectId(f: FighterEntity): string | null {
    const i = f.index;
    return (
      this.config.teamFighters?.[i]?.victoryEffectId ??
      (i === 0 ? this.config.p1VictoryEffect : i === 1 ? this.config.p2VictoryEffect : null) ??
      null
    );
  }

  /** Kích hoạt hiệu ứng kết liễu tại chỗ đối thủ vừa gục (hỗ trợ đồng bộ online cho cả người thắng & thua) */
  private spawnFinisherFx(killer: FighterEntity | undefined): void {
    if (!killer || this.isDemo || this.isSkillPreview) return;
    const enemies = this.fighters.filter((f) => f.team !== killer.team);
    const victim = [...enemies].reverse().find((f) => f.hp <= 0) ?? enemies[enemies.length - 1];
    if (!victim) return;
    let payload = resolveFinisherFromCosmetic(
      this.getFighterVictoryEffectId(killer),
      victim.x,
      victim.y,
      victim.index
    );
    // In online mode, fall back to the loser's equipped victory effect so both sides can showcase finishers.
    if (!payload && this.isOnlineHost) {
      payload = resolveFinisherFromCosmetic(
        this.getFighterVictoryEffectId(victim),
        victim.x,
        victim.y,
        victim.index
      );
    }
    if (!payload) return;
    if (!this.isHeadless) {
      this.finisherFx = instantiateFinisherFx(payload);
    }
    this.playSfx(`finisher:${payload.kind}`);
    if (this.isOnlineHost) {
      this.pushNetEvent({
        kind: 'finisher',
        finisherKind: payload.kind,
        x: payload.x,
        y: payload.y,
        victimIndex: payload.victimIndex,
        primary: payload.primary,
        secondary: payload.secondary,
      });
    }
    void toFinisherNetEvent;
  }

  private tickFinisherFx(dt: number): void {
    const res = stepFinisherFx(this.finisherFx, dt);
    this.finisherFx = res.active;
    if (res.shake) this.triggerShake(res.shake.intensity, res.shake.duration);
    if (res.flash) {
      this.screenFlashColor = res.flash.color;
      this.screenFlashAlpha = res.flash.alpha;
    }
    if (res.climaxFinisherKind && res.playHeavySfx) {
      this.playSfx(`finisher:${res.climaxFinisherKind}`);
    } else if (res.playHeavySfx) {
      this.playSfx('heavy');
    }
  }

  private handleRoundKO(): void {
    this.playSfx('heavy');
    this.triggerShake(14, 0.4);
    const redAlive = this.getTeamStandingCount(0);
    const blueAlive = this.getTeamStandingCount(1);

    if (redAlive === 0 && blueAlive > 0) {
      this.addTeamRoundWin(1);
      const killer = this.fighters.find((f) => f.team === 1 && f.hp > 0);
      if (killer) killer.kills += 1;
      this.spawnFinisherFx(killer);
    } else if (blueAlive === 0 && redAlive > 0) {
      this.addTeamRoundWin(0);
      const killer = this.fighters.find((f) => f.team === 0 && f.hp > 0 && !f.isDowned);
      if (killer) killer.kills += 1;
      this.spawnFinisherFx(killer);
      this.recordRedRoundExpertFlags();
    } else {
      // Double KO
      this.addTeamRoundWin(0);
      this.addTeamRoundWin(1);
    }

    this.roundEndTimer = 2.1;
    this.emitHud();
  }

  private handleRoundTimeOut(): void {
    const redTeam = this.fighters.filter((f) => f.team === 0);
    const blueTeam = this.fighters.filter((f) => f.team === 1);
    const redPct =
      redTeam.reduce((acc, f) => acc + f.hp / Math.max(1, f.maxHp), 0) /
      Math.max(1, redTeam.length);
    const bluePct =
      blueTeam.reduce((acc, f) => acc + f.hp / Math.max(1, f.maxHp), 0) /
      Math.max(1, blueTeam.length);
    if (redPct > bluePct) {
      this.addTeamRoundWin(0);
      this.recordRedRoundExpertFlags();
    } else if (bluePct > redPct) {
      this.addTeamRoundWin(1);
    } else {
      this.addTeamRoundWin(0);
      this.addTeamRoundWin(1);
    }
    this.roundEndTimer = 1.8;
    this.emitHud();
  }

  private recordRedRoundExpertFlags(): void {
    const isBotOrBoss = this.config.mode === 'vs_bot' || this.config.mode === 'boss';
    if (!isBotOrBoss || this.config.botDifficulty !== 'expert') return;
    const p1 = this.fighters[0];
    if (!p1) return;
    if (p1.roundHitsTaken === 0 && p1.hp > 0) {
      this.roundPerfectExpertEarned = true;
    }
    if (p1.hp > 0 && p1.hp / Math.max(1, p1.maxHp) <= 0.03) {
      this.roundWonAtLowHp3Earned = true;
    }
  }

  private advanceRoundOrFinish(): void {
    const roundsNeeded = Math.floor(this.config.totalRounds / 2) + 1;
    const redRounds = this.getTeamRoundsWon(0);
    const blueRounds = this.getTeamRoundsWon(1);

    if (
      redRounds >= roundsNeeded ||
      blueRounds >= roundsNeeded ||
      this.currentRound >= this.config.totalRounds
    ) {
      this.finishMatch();
      return;
    }

    if (!this.isDemo && !this.isSkillPreview) {
      this.recordReplaySample();
      this.comboRecorder.flushActive(this.globalTime, this.map.id);
      this.comboRecorder.resetBufferOnRoundStart();
    }

    // Start Next Round
    this.currentRound += 1;
    this.roundIntroTimer = 1.4;
    this.rageCutin = null;
    this.finisherFx = null;
    this.timeRemaining = this.config.roundTime === 0 ? -1 : this.config.roundTime;
    this.zones = [];
    this.minions = [];
    this.pool.clearAll();
    this.botAi.reset();
    this.raidBossSkillCooldowns = {};
    this.raidBossShadowCooldown = 0;
    this.raidBossAdaptationCooldown = 0;
    this.raidBossAttackBurstCount = 0;
    this.raidBossSkillBusyTimer = 0;
    this.raidCurrentCastSkillName = null;
    this.raidBossAiTimer = 1.4;

    const redCount = this.fighters.filter((f) => f.team === 0).length;
    const blueCount = this.fighters.filter((f) => f.team === 1).length;
    let redSlot = 0;
    let blueSlot = 0;

    for (const f of this.fighters) {
      const slot = f.team === 0 ? redSlot++ : blueSlot++;
      const totalOnTeam = f.team === 0 ? redCount : blueCount;
      f.x = this.getSpawnX(f.team, slot, totalOnTeam);
      f.y = this.map.groundY;
      f.vx = 0;
      f.vy = 0;
      f.facing = f.team === 0 ? 1 : -1;
      const roundStartRatio =
        f.team === 0 && typeof this.config.startHpRatio === 'number' && Number.isFinite(this.config.startHpRatio)
          ? Math.max(0.1, Math.min(1, this.config.startHpRatio))
          : 1;
      f.hp = Math.max(1, Math.round(f.maxHp * roundStartRatio));
      f.delayedHp = f.hp;
      f.rage = this.config.rageEnabled && f.def.id !== RAID_BOSS_ID ? f.startingRage : 0;
      f.isRageActive = false;
      f.rageRemaining = 0;
      f.attackCooldown = 0;
      f.attackStep = 0;
      f.attackResetTimer = 0;
      f.actionLockTimer = 0;
      f.stunTimer = 0;
      f.rootTimer = 0;
      f.slowTimer = 0;
      f.burnTimer = 0;
      f.poisonTimer = 0;
      f.sleepTimer = 0;
      f.freezeTimer = 0;
      f.timeStopTimer = 0;
      f.antiHealTimer = 0;
      f.antiHealFactor = 0;
      f.bossWeakenTimer = 0;
      f.bossSlayerTimer = 0;
      f.skillCooldowns = [0, 0, 0];
      f.copyLockedThisRound = false;
      f.copyUsedThisRound = false;
      f.milkCharge = 0;
      f.boBeamLockTimer = 0;
      f.activeBeam = null;
      this.beamClash = null;
      f.rollingTimer = 0;
      f.invisTimer = 0;
      f.infinityTimer = 0;
      f.infinityUsedThisRound = false;
      f.attachedVineId = null;
      f.vineAngle = 0;
      f.vineAngularVel = 0;
      f.vineCooldown = 0;
      f.wallClingSide = 0;
      f.wallStamina = 1;
      f.wallClingDuration = 0;
      f.wallCooldown = 0;
      f.animState = 'idle';
      f.roundHitsTaken = 0;
      f.isDowned = false;
      f.downedTimer = 0;
      f.reviveProgress = 0;
      // Mahoraga adaptation resets per round, while Copy remains unlocked & usable across the whole match!
      f.adaptationCounts = {};
      f.adaptedSkills.clear();
      f.countedCastIds.clear();
      f.shadowExecTimer = 0;
      f.shadowExecCastId = 0;
      f.gojoContactCooldown = 0;
      f.gojoDomainUnlockAnnounced = false;
      f.sukunaDashComboTimer = 0;
      f.sukunaCounterTimer = 0;
      f.sukunaBarrageTimer = 0;
      f.sukunaBarrageKind = null;
      f.megumiShadowTimer = 0;
      f.megumiShadowCooldown = 0;
      f.xiBeoFoodTimer = 8.5;
      f.xiBeoSlamActive = false;
      f.xiBeoSlamHitAny = false;
      f.baocSlamActive = false;
      f.baocSlamCastId = 0;
      f.baocSlamHitAny = false;
      f.xiBeoBlinkTimer = 0;
      f.xiBeoBlinkRemaining = 0;
      f.bananaPeelTimer = 10.0;
      f.bananaBodyMissing = false;
      f.bananaBowTimer = 0;
      f.bananaBallTimer = 0;
      f.bananaBallCastId = 0;
      f.greenBananaTimer = 0;
      f.bananaBunchActive = false;
      f.bananaBunchDepleted = false;
      f.bananaPeelArmorTimer = 0;
      f.strangeIllusionTimer = 0;
      f.strangeIllusionTargetIdx = -1;
      f.strangeIllusionTeleportStep = -1;
      f.strangeSuspendedTimer = 0;
      f.sleepNoHeal = false;
      f.binhReflectCooldown = 0;
      f.binhJumpLaserReady = false;
      f.binhAmbushTimer = 0;
      f.binhAmbushCastId = 0;
      f.freezeEndSlowDuration = 0;
      f.flyTimer = 0;
      f.hanaHealAuraTimer = 0;
      f.kashimoOrbTimer = 0;
      f.kashimoOrbTick = 0;
      f.kashimoOrbCastId = 0;
      f.kashimoOrbTargetX = 0;
      f.kashimoOrbTargetY = 0;
      f.kashimoStormTimer = 0;
      f.kashimoStormTick = 0;
      f.kashimoStormCastId = 0;
      f.kashimoBasicHits = 0;
      f.hanaFlyBanTimer = 0;
      f.tanjiroCounterTimer = 0;
      f.tanjiroFlowTimer = 0;
      f.tanjiroFlowTick = 0;
      f.tanjiroFlowStep = 0;
      f.tanjiroFlowCastId = 0;
      f.tanjiroViemVuRemaining = 0;
      f.tanjiroViemVuTimer = 0;
      f.tanjiroViemVuCastId = 0;
      f.width = 50;
      f.height = 88;
      f.gokuComboTimer = 0;
      f.gokuComboTick = 0;
      f.gokuComboStep = 0;
      f.gokuComboCastId = 0;
      f.gokuSlamKind = null;
      f.gokuSlamTimer = 0;
      f.gokuSlamTriggered = false;
      f.gokuSlamCastId = 0;
      f.ryuHeat = 0;
      f.ryuOverheated = false;
      f.ryuCombTimer = 0;
      f.ryuNicePoseTimer = 0;
      f.ryuGraniteHoldTimer = 0;
      f.ryuGraniteCharging = false;
      f.ryuGraniteHeld = false;
      f.ryuUnsatisfiedTimer = 0;
      f.ryuUnsatisfiedTick = 0;
      f.ryuUnsatisfiedStep = 0;
      f.ryuUnsatisfiedCastId = 0;
      f.ryuAppetizerRemaining = 0;
      f.ryuAppetizerTimer = 0;
      f.ryuAppetizerCastId = 0;
      f.ryuRageBeamTimer = 0;
      f.ryuPendingCombAfterRage = false;
      f.hakariShutterTimer = 0;
      f.hakariClampTimer = 0;
      f.hakariClampBehindDir = 0;
      f.hakariPunchFxTimer = 0;
      f.hakariKickTimer = 0;
      f.hakariKickStep = 0;
      f.hakariKickTargetIdx = -1;
      f.hakariKickCastId = 0;
      f.hakariJackpotTimer = 0;
      f.luffyGear4Timer = 0;
      f.luffyStretchTimer = 0;
      f.luffyStretchTargetX = 0;
      f.luffyStretchTargetY = 0;
      f.luffyGatlingTimer = 0;
      f.luffyGatlingTicks = 0;
      f.luffyGatlingTargetIdx = -1;
      f.luffyGatlingCastId = 0;
      f.luffyBoltCatchTimer = 0;
      f.luffyBoltStep = 0;
      f.luffyBoltTargetIdx = -1;
      f.luffyBoltCastId = 0;
      f.luffyGiantPunchTimer = 0;
      f.luffyWallSlamTimer = 0;
      f.aceEnteiTimer = 0;
      f.aceEnteiStep = 0;
      f.aceEnteiTargetX = 0;
      f.aceEnteiTargetY = 0;
      f.aceEnteiCastId = 0;
      f.aceComboTimer = 0;
      f.aceComboTicks = 0;
      f.aceComboTargetIdx = -1;
      f.aceComboCastId = 0;
      f.aceBreathTimer = 0;
      f.aceBreathTicks = 0;
      f.aceBreathCastId = 0;
      f.burstUsedThisRound = false;
      f.burstFxTimer = 0;
      f.reviveChargesLeft = f.reviveChargesPerRound;
      f.jbSlashTimer = 0;
      f.jbSlamTimer = 0;
      f.jbSlamTicks = 0;
      f.jbSlamTargetIdx = -1;
      f.jbSlamCastId = 0;
      f.jbVineTimer = 0;
      f.jbVineTargetX = 0;
      f.jbVineTargetY = 0;
      f.jbTreeTimer = 0;
      f.jbTreeStep = 0;
      f.jbTreeTargetIdx = -1;
      f.jbTreeCastId = 0;
      f.jbCounterTimer = 0;
      f.jbBleedTimer = 0;
      f.jbBleedDps = 0;
      f.spiderWebTrapTimer = 0;
      f.spiderWallPinTimer = 0;
      f.spiderSwingTimer = 0;
      f.spiderSwingAnchorX = 0;
      f.spiderSwingAnchorY = 0;
      f.spiderBarrageTimer = 0;
      f.spiderBuffTimer = 0;
      f.spiderMaxTimer = 0;
      f.spiderMaxStep = 0;
      f.spiderMaxTargetIdx = -1;
      f.spiderMaxCastId = 0;
    }
    this.raidBlessingCooldown = 9;
    this.resetStageHazards();
    this.emitHud();
  }

  private finishMatch(): void {
    this.isMatchOver = true;
    const redTeam = this.fighters.filter((f) => f.team === 0);
    const blueTeam = this.fighters.filter((f) => f.team === 1);
    const p1 = redTeam[0] || this.fighters[0];
    const p2 = blueTeam[0] || this.fighters[1];
    const redRounds = this.getTeamRoundsWon(0);
    const blueRounds = this.getTeamRoundsWon(1);

    let winner: 'p1' | 'p2' | 'draw' = 'draw';
    if (redRounds > blueRounds) {
      winner = 'p1';
    } else if (blueRounds > redRounds) {
      winner = 'p2';
    }

    const winnerTeam: 0 | 1 | 'draw' =
      winner === 'p1' ? 0 : winner === 'p2' ? 1 : 'draw';

    if (!this.isDemo && !this.isHeadless) {
      soundEngine.playMusic('none');
      const localIdx = this.config.localPlayerIndex ?? 0;
      const localTeam = this.fighters[localIdx]?.team ?? 0;
      const cheer =
        this.config.mode === 'online_spectator'
          ? winnerTeam !== 'draw'
          : winnerTeam === localTeam;
      this.playSfx(cheer ? 'victory' : 'defeat');
    }

    // Calculate Hardcore Scarce Currency Rewards (Anti-farming) + Co-op Raid Boss distribution
    const breakdown: { label: string; amount: number }[] = [];
    const isBotMatch =
      this.config.mode === 'vs_bot' || this.config.mode === 'boss';
    const diff = this.config.botDifficulty;
    const bossNoHpLost = this.config.mode === 'boss' && winner === 'p1' && p1.timesHitTaken === 0 && p1.hp >= p1.maxHp;
    const raidNoDeaths = this.isRaidCoop && winner === 'p1' && this.raidTeamDeaths === 0;
    const raidClearTimeMs = this.isRaidCoop && winner === 'p1' ? Math.max(1000, Math.round(this.matchElapsed * 1000)) : undefined;
    let raidContributions: MatchResult['raidContributions'];
    let ticketsEarned = 0;

    if (this.isRaidCoop) {
      if (winner === 'p1') {
        const playerCount = Math.max(2, Math.min(4, redTeam.length));
        const basePool =
          RAID_BALANCE.REWARDS.COOP_POOL_BASE +
          (playerCount - 2) * RAID_BALANCE.REWARDS.COOP_POOL_PER_EXTRA_PLAYER;
        const speedBonus = this.matchElapsed <= 120 ? 320 : this.matchElapsed <= 200 ? 160 : 0;
        const totalPool = Math.min(
          RAID_BALANCE.REWARDS.COOP_POOL_MAX,
          basePool + speedBonus + (raidNoDeaths ? 360 : 0)
        );
        raidContributions = computeRaidRewardShares(
          redTeam.map((f) => ({
            fighterIndex: f.index,
            playerName: f.playerName || f.def.name,
            userId: f.userId,
            damageDealt: f.damageDealt,
            mechanicScore: f.raidMechanicScore,
            supportScore: f.raidSupportScore,
            survived: f.hp > 0 && !f.isDowned && f.raidDeaths === 0,
          })),
          totalPool,
          RAID_BALANCE.REWARDS.COOP_TICKET_POOL
        );
        const localIdx = this.config.localPlayerIndex ?? 0;
        const localEntry =
          raidContributions.find((c) => c.fighterIndex === localIdx) || raidContributions[0];
        if (localEntry) {
          ticketsEarned = Math.max(0, Math.floor(localEntry.ticketsAwarded ?? 0));
          breakdown.push({
            label: `Thưởng Raid Boss Co-op (${Math.round(localEntry.shareRatio * 100)}% sát thương, trần 4.000 Xu)`,
            amount: localEntry.coinsAwarded,
          });
        }
      } else {
        breakdown.push({ label: 'Raid thất bại (Hạ Boss để nhận rương thưởng)', amount: 0 });
      }
    } else if (!isBotMatch) {
      breakdown.push({
        label:
          this.config.mode === 'practice'
            ? 'Chế độ Luyện Tập (Không thưởng xu)'
            : this.config.mode === 'online_spectator'
              ? 'Khán giả Online (Không tính xu)'
              : this.isOnlineHost || this.isOnlineGuest
                ? 'Đấu Online (Không thưởng Vé Gacha — vé chỉ nhận khi đánh Boss)'
                : 'Chế độ 1v1 Đối Kháng (Không thưởng xu)',
        amount: 0,
      });
    } else if (winner !== 'p1') {
      breakdown.push({ label: 'Thất bại / Hòa (Chỉ thắng Bot/Boss mới nhận xu)', amount: 0 });
    } else if (this.config.mode === 'boss') {
      // Solo Boss rewards: thưởng tăng dần Easy → Expert (Hard: +5 vé, Expert: +10 vé)
      const rw = RAID_BALANCE.SOLO_REWARDS[diff] ?? RAID_BALANCE.SOLO_REWARDS.normal;
      ticketsEarned = rw.tickets || 0;
      const t = this.matchElapsed;
      const speedBonus =
        t <= rw.speedSec[0] ? rw.speedCoins[0] : t <= rw.speedSec[1] ? rw.speedCoins[1] : 0;
      const comboBonus =
        p1.maxCombo >= rw.comboHits[0]
          ? rw.comboCoins[0]
          : p1.maxCombo >= rw.comboHits[1]
            ? rw.comboCoins[1]
            : 0;
      const survivalBonus = bossNoHpLost || p1.hp >= p1.maxHp * 0.65 ? rw.survivalCoins : 0;

      // Trần thưởng theo độ khó: cắt bớt phần cuối nếu tổng vượt trần
      let remainingCap = rw.maxCoins;
      const pushCapped = (label: string, amount: number) => {
        const give = Math.max(0, Math.min(amount, remainingCap));
        remainingCap -= give;
        if (give > 0) breakdown.push({ label, amount: give });
      };

      pushCapped(`Thắng BOSS (${diff.toUpperCase()})`, rw.baseCoins);
      if (speedBonus > 0) {
        pushCapped(`Hạ Boss thần tốc (${Math.round(this.matchElapsed)}s)`, speedBonus);
      }
      if (comboBonus > 0) {
        pushCapped(`Combo kỹ thuật (${p1.maxCombo} Hits)`, comboBonus);
      }
      if (survivalBonus > 0) {
        pushCapped('Áp đảo Boss (Giữ máu cao)', survivalBonus);
      }
    } else {
      const roundScale =
        this.config.totalRounds <= 1
          ? 0.55
          : this.config.totalRounds === 3
            ? 1
            : this.config.totalRounds === 5
              ? 1.35
              : Math.min(2.0, 0.8 + this.config.totalRounds * 0.1);
      const baseWin =
        diff === 'expert' ? 80 : diff === 'hard' ? 45 : diff === 'normal' ? 22 : 6;
      const scaledWin = Math.max(1, Math.floor(baseWin * roundScale));
      breakdown.push({
        label: `Thắng BOT (${diff.toUpperCase()})`,
        amount: scaledWin,
      });

      if (diff !== 'easy' && p1.kills > 0) {
        const killRate = diff === 'expert' ? 6 : diff === 'hard' ? 4 : 2;
        const killBonus = Math.floor(
          p1.kills * killRate * (this.config.totalRounds <= 1 ? 0.5 : 1)
        );
        if (killBonus > 0) {
          breakdown.push({ label: `Hạ gục (${p1.kills})`, amount: killBonus });
        }
      }

      if ((diff === 'hard' || diff === 'expert') && p1.maxCombo >= 12) {
        const comboBase = diff === 'expert' ? 16 : 10;
        breakdown.push({
          label: `Combo kỹ thuật (${p1.maxCombo} Hits)`,
          amount: comboBase,
        });
      }

      if (diff !== 'easy' && this.config.totalRounds >= 3 && p2.kills === 0) {
        const sweepBase = diff === 'expert' ? 20 : diff === 'hard' ? 12 : 6;
        breakdown.push({
          label: 'Chiến thắng áp đảo (Không mất mạng)',
          amount: sweepBase,
        });
      }
    }

    // Check newly unlocked Achievements (Strict Bot/Boss Normal+ or Co-op Raid validation)
    const unlockedAch: string[] = [];
    const checkAch = (id: string, cond: boolean) => {
      if (cond && !this.saveData.stats.unlockedAchievements.includes(id)) {
        const def = ACHIEVEMENTS.find((a) => a.id === id);
        if (def) {
          unlockedAch.push(def.id);
          breakdown.push({
          label: `Thành tích: ${def.title}${def.ticketReward ? ` (+${def.ticketReward} Vé Gacha)` : ''}`,
          amount: def.reward,
        });
        }
      }
    };

    const hardOrExpert = diff === 'hard' || diff === 'expert';
    checkAch('ach_first_win', winner === 'p1' && isBotMatch && diff !== 'easy');
    checkAch('ach_combo_10', isBotMatch && diff !== 'easy' && p1.maxCombo >= 12);
    checkAch('ach_combo_20', isBotMatch && hardOrExpert && p1.maxCombo >= 22);
    checkAch('ach_combo_35', isBotMatch && hardOrExpert && p1.maxCombo >= 35);
    checkAch(
      'ach_expert_bot',
      winner === 'p1' && isBotMatch && diff === 'expert' && this.config.totalRounds >= 3
    );
    checkAch(
      'ach_expert_flawless',
      winner === 'p1' &&
        isBotMatch &&
        diff === 'expert' &&
        this.config.totalRounds >= 3 &&
        p2.roundsWon === 0
    );
    checkAch(
      'ach_clutch_comeback',
      winner === 'p1' &&
        isBotMatch &&
        hardOrExpert &&
        this.p1MinHpPct <= 0.1
    );
    checkAch(
      'ach_no_acc_expert',
      winner === 'p1' &&
        isBotMatch &&
        diff === 'expert' &&
        this.config.totalRounds >= 3 &&
        this.config.p1Accessories.length === 0
    );
    checkAch(
      'ach_ten_kills',
      isBotMatch && diff !== 'easy' && this.saveData.stats.totalKills + p1.kills >= 50
    );
    checkAch(
      'ach_kills_200',
      isBotMatch && diff !== 'easy' && this.saveData.stats.totalKills + p1.kills >= 200
    );
    const wonExpertMatch = winner === 'p1' && isBotMatch && diff === 'expert';
    const nextExpertWins = (this.saveData.stats.expertWins || 0) + (wonExpertMatch ? 1 : 0);
    const nextBossExpertWins =
      (this.saveData.stats.bossExpertWins || 0) +
      (wonExpertMatch && this.config.mode === 'boss' ? 1 : 0);
    checkAch('ach_expert_5', wonExpertMatch && nextExpertWins >= 5);
    checkAch('ach_expert_15', wonExpertMatch && nextExpertWins >= 15);
    checkAch('ach_boss_expert_win', wonExpertMatch && this.config.mode === 'boss');
    checkAch('ach_boss_expert_5', wonExpertMatch && this.config.mode === 'boss' && nextBossExpertWins >= 5);

    // Expert Perfect & Low-HP Achievements + Co-op Raid No Death Achievement
    checkAch('ach_exp_round_no_hit', isBotMatch && diff === 'expert' && this.roundPerfectExpertEarned);
    checkAch('ach_exp_match_no_hit', wonExpertMatch && p1.timesHitTaken === 0);
    checkAch('ach_exp_boss_no_hp', diff === 'expert' && bossNoHpLost);
    checkAch('ach_raid_team_no_death', raidNoDeaths);
    checkAch('ach_exp_lowhp_5', wonExpertMatch && this.p1MinHpPct <= 0.05);
    checkAch('ach_exp_round_lowhp_3', isBotMatch && diff === 'expert' && this.roundWonAtLowHp3Earned);
    checkAch('ach_boss_lowhp_10', winner === 'p1' && this.config.mode === 'boss' && (diff === 'hard' || diff === 'expert') && this.p1MinHpPct <= 0.1);

    const coinsEarned = breakdown.reduce((sum, b) => sum + b.amount, 0);

    const sumTeamStats = (teamList: FighterEntity[]) => ({
      damageDealt: teamList.reduce((s, f) => s + f.damageDealt, 0),
      maxCombo: Math.max(0, ...teamList.map((f) => f.maxCombo)),
      critsLanded: teamList.reduce((s, f) => s + f.critsLanded, 0),
      kills: teamList.reduce((s, f) => s + f.kills, 0),
      skillsUsed: teamList.reduce((s, f) => s + f.skillsUsed, 0),
      rageUsed: teamList.reduce((s, f) => s + f.rageUsed, 0),
      blocksLanded: teamList.reduce((s, f) => s + f.blocksLanded, 0),
      dashesUsed: teamList.reduce((s, f) => s + f.dashesUsed, 0),
      platformsBroken: teamList.reduce((s, f) => s + f.platformsBroken, 0),
    });

    if (!this.isDemo && !this.isSkillPreview && !this.isHeadless) {
      this.recordReplaySample();
    }
    const highlights =
      this.isDemo || this.isSkillPreview || this.isHeadless
        ? undefined
        : this.comboRecorder.finalize(this.globalTime, this.map.id);
    const koHighlight =
      this.isDemo || this.isSkillPreview || this.isHeadless
        ? undefined
        : this.comboRecorder.buildNearKoClip(this.globalTime, this.map.id) ?? undefined;

    if (!this.isHeadless) {
      this.emitHud();
    }
    const isAnyTowerFloor = Boolean((this.config.towerFloor || this.isTowerCoopOnline) && !this.isDemo);
    const getEffectiveRage = (f: FighterEntity): number => {
      if (f.isRageActive) {
        const maxDur = f.def.id === 'sukuna' ? 8.5 : 10;
        return Math.max(0, Math.min(100, Math.round((f.rageRemaining / maxDur) * 1000) / 10));
      }
      return Math.max(0, Math.min(100, Math.round(f.rage * 10) / 10));
    };
    const towerEndRageByTeamIndex =
      isAnyTowerFloor && winner === 'p1' ? redTeam.map(getEffectiveRage) : undefined;
    const towerEndRage =
      towerEndRageByTeamIndex && towerEndRageByTeamIndex.length > 0
        ? towerEndRageByTeamIndex[0]
        : undefined;
    this.onMatchComplete({
      winner,
      winnerTeam,
      teamRedNames: redTeam.map((f) => f.playerName || f.def.name),
      teamBlueNames: blueTeam.map((f) => f.playerName || f.def.name),
      p1CharId: p1.def.id,
      p2CharId: p2.def.id,
      p1Rounds: redRounds,
      p2Rounds: blueRounds,
      mode: this.config.mode,
      botDifficulty: this.config.botDifficulty as BotDifficulty,
      totalRounds: this.config.totalRounds,
      durationSeconds: Math.round(this.matchElapsed),
      p1Stats: sumTeamStats(redTeam),
      p2Stats: sumTeamStats(blueTeam),
      coinsEarned,
      ticketsEarned: ticketsEarned > 0 ? ticketsEarned : undefined,
      coinBreakdown: breakdown,
      unlockedAchievements: unlockedAch,
      p1MinHpPct: this.p1MinHpPct,
      p1WasHit: p1.timesHitTaken > 0,
      roundPerfectExpert: this.roundPerfectExpertEarned,
      roundWonAtLowHp3: this.roundWonAtLowHp3Earned,
      bossNoHpLost,
      raidNoDeaths,
      raidClearTimeMs,
      raidContributions,
      towerEndRage,
      towerEndRageByTeamIndex,
      hadAccessories: this.config.p1Accessories.length > 0,
      mapId: this.map.id,
      weather: this.weather,
      flawlessWin: winner === 'p1' && blueRounds === 0,
      highlights: highlights && highlights.length > 0 ? highlights : undefined,
      koHighlight,
      matchToken: this.config.matchToken,
      weeklyChallengeKey: this.config.weeklyChallengeKey,
      weeklyChallengeClearMs:
        this.config.weeklyChallengeKey && winner === 'p1'
          ? Math.max(1000, Math.round(this.matchElapsed * 1000))
          : undefined,
    });
  }

  private refreshBuffList(f: FighterEntity): void {
    f.buffs = [];
    if (f.isRageActive) {
      f.buffs.push({
        id: 'rage',
        name:
          f.def.id === 'megumi'
            ? 'Chimera Shadow Garden'
            : f.def.id === 'hakari'
              ? 'Idle Death Gamble'
              : 'RAGE',
        type: 'buff',
        remaining: f.rageRemaining,
        duration: f.def.id === 'sukuna' ? 8.5 : 10,
        color:
          f.def.id === 'sukuna'
            ? '#F43F5E'
            : f.def.id === 'megumi'
              ? '#38BDF8'
              : f.def.id === 'hakari'
                ? '#4ADE80'
                : '#F59E0B',
      });
    }
    if (f.hakariShutterTimer > 0) {
      f.buffs.push({
        id: 'hakari_shutter',
        name: 'Shutter Doors',
        type: 'buff',
        remaining: f.hakariShutterTimer,
        duration: HAKARI_CONSTANTS.SHUTTER_DURATION_SEC,
        color: '#4ADE80',
      });
    }
    if (f.hakariJackpotTimer > 0) {
      f.buffs.push({
        id: 'hakari_jackpot',
        name: 'Độc Đắc (+50 HP/s)',
        type: 'buff',
        remaining: f.hakariJackpotTimer,
        duration: HAKARI_CONSTANTS.JACKPOT_DURATION_SEC,
        color: '#86EFAC',
      });
    }
    if (f.luffyGear4Timer > 0) {
      f.buffs.push({
        id: 'luffy_gear4',
        name: 'Gear 4 (+35% Tốc / +55% Đánh)',
        type: 'buff',
        remaining: f.luffyGear4Timer,
        duration: 10,
        color: '#EF4444',
      });
    }
    if (f.reviveChargesLeft > 0) {
      f.buffs.push({
        id: 'revive_charm',
        name: `Hộ Mệnh (${Math.round((f.reviveHpRatio || 0.3) * 100)}% HP)`,
        type: 'buff',
        remaining: 99,
        duration: 99,
        color: '#FDE047',
      });
    }
    if (f.spiderBuffTimer > 0) {
      f.buffs.push({
        id: 'spider_buff',
        name: 'Cường Hóa (14 HP/s · +Tốc · +DMG)',
        type: 'buff',
        remaining: f.spiderBuffTimer,
        duration: 4,
        color: '#EF4444',
      });
    }
    if (f.spiderWebTrapTimer > 0 || f.spiderWallPinTimer > 0) {
      f.buffs.push({
        id: 'spider_web_trap',
        name: f.spiderWallPinTimer > 0 ? 'Dính Tường (Choáng)' : 'Kẹt Màng Tơ',
        type: 'debuff',
        remaining: Math.max(f.spiderWebTrapTimer, f.spiderWallPinTimer),
        duration: 1.85,
        color: '#E2E8F0',
      });
    }
    if (f.megumiShadowTimer > 0) {
      f.buffs.push({ id: 'megumi_shadow', name: 'Độn Bóng', type: 'buff', remaining: f.megumiShadowTimer, duration: 7, color: '#38BDF8' });
    }
    if (f.sukunaCounterTimer > 0) {
      f.buffs.push({ id: 'sukuna_counter', name: 'Phản Kích', type: 'buff', remaining: f.sukunaCounterTimer, duration: 1.55, color: '#FB7185' });
    }
    if (f.sukunaDashComboTimer > 0) {
      f.buffs.push({ id: 'sukuna_combo', name: 'Túm Cổ (S2)', type: 'buff', remaining: f.sukunaDashComboTimer, duration: 0.65, color: '#F43F5E' });
    }
    if (f.infinityTimer > 0) {
      f.buffs.push({ id: 'infinity', name: 'Vô Hạ Hạn', type: 'buff', remaining: f.infinityTimer, duration: 2, color: '#38BDF8' });
    }
    if (f.tankerTimer > 0) {
      f.buffs.push({ id: 'tanker', name: 'Tanker', type: 'buff', remaining: f.tankerTimer, duration: 4, color: '#FACC15' });
    }
    if (f.reflectTimer > 0) {
      f.buffs.push({ id: 'reflect', name: 'Phản Đòn', type: 'buff', remaining: f.reflectTimer, duration: 2.2, color: '#EF4444' });
    }
    if (f.lmsTimer > 0) {
      f.buffs.push({ id: 'lms', name: 'Sinh Tồn', type: 'buff', remaining: f.lmsTimer, duration: 6, color: '#FDE047' });
    }
    if (f.chiliTimer > 0) {
      f.buffs.push({ id: 'chili', name: 'Ớt Cay', type: 'buff', remaining: f.chiliTimer, duration: 4, color: '#EF4444' });
    }
    if (f.invisTimer > 0) {
      f.buffs.push({
        id: 'invis',
        name:
          this.config.mode === 'local_1v1' || this.isOnlineHost || this.isOnlineGuest
            ? 'Tàng Hình (70% Né)'
            : 'Tàng Hình',
        type: 'buff',
        remaining: f.invisTimer,
        duration: 3,
        color: '#38BDF8',
      });
    }
    if (f.stunTimer > 0) {
      f.buffs.push({ id: 'stun', name: 'Choáng', type: 'debuff', remaining: f.stunTimer, duration: 2, color: '#FACC15' });
    }
    if (f.rootTimer > 0) {
      f.buffs.push({ id: 'root', name: 'Trói (Cấm Đỡ/Đánh)', type: 'debuff', remaining: f.rootTimer, duration: 4, color: '#22C55E' });
    }
    if (f.boBeamLockTimer > 0) {
      f.buffs.push({ id: 'bo_lock', name: 'Khóa 3 Chiêu', type: 'debuff', remaining: f.boBeamLockTimer, duration: 5, color: '#94A3B8' });
    }
    if (f.burnTimer > 0) {
      f.buffs.push({ id: 'burn', name: 'Thiêu Đốt', type: 'debuff', remaining: f.burnTimer, duration: 3, color: '#F97316' });
    }
    if (f.poisonTimer > 0) {
      f.buffs.push({ id: 'poison', name: 'Ngộ Độc', type: 'debuff', remaining: f.poisonTimer, duration: 4, color: '#84CC16' });
    }
    if (f.sleepTimer > 0) {
      f.buffs.push({
        id: 'sleep',
        name: f.sleepNoHeal ? 'Ngủ Say (Không Hồi)' : 'Ngủ (+30 HP/s)',
        type: f.sleepNoHeal ? 'debuff' : 'buff',
        remaining: f.sleepTimer,
        duration: f.sleepNoHeal ? 3.2 : 3,
        color: f.sleepNoHeal ? '#C084FC' : '#A3E635',
      });
    }
    if (f.binhJumpLaserReady && !f.grounded) {
      f.buffs.push({
        id: 'binh_aim_ready',
        name: 'C2 Auto-Aim',
        type: 'buff',
        remaining: 1.5,
        duration: 1.5,
        color: '#EF4444',
      });
    }
    if (f.def.id === 'goat' && f.hp > 0 && f.hp <= f.maxHp * 0.7) {
      f.buffs.push({ id: 'goat_passive', name: '+10% DMG/SPD', type: 'buff', remaining: 10, duration: 10, color: '#4ADE80' });
    }
    if (f.slowTimer > 0) {
      f.buffs.push({ id: 'slow', name: 'Làm Chậm', type: 'debuff', remaining: f.slowTimer, duration: 2.5, color: '#38BDF8' });
    }
    if (f.timeStopTimer > 0) {
      f.buffs.push({ id: 'tstop', name: 'Ngưng Đọng', type: 'debuff', remaining: f.timeStopTimer, duration: 2, color: '#2DD4BF' });
    }
    if (f.antiHealTimer > 0) {
      f.buffs.push({
        id: 'anti_heal',
        name: `Vết Thương Sâu (-${Math.round(f.antiHealFactor * 100)}% Hồi)`,
        type: 'debuff',
        remaining: f.antiHealTimer,
        duration: 4.5,
        color: '#A855F7',
      });
    }
    if (f.bossWeakenTimer > 0) {
      f.buffs.push({
        id: 'boss_weaken',
        name: 'Ăn Mòn (-18% DMG)',
        type: 'debuff',
        remaining: f.bossWeakenTimer,
        duration: 5,
        color: '#F43F5E',
      });
    }
    if (this.isBossFight && f.team === 0 && f.def.id !== RAID_BOSS_ID && f.hp > 0) {
      f.buffs.push({
        id: 'boss_blessing_passive',
        name: 'Chiến Thần (+35% DMG, +30 HP/s)',
        type: 'buff',
        remaining: 99,
        duration: 99,
        color: '#38BDF8',
      });
    }
    if (f.bossSlayerTimer > 0) {
      f.buffs.push({
        id: 'boss_slayer',
        name: 'Diệt Thần (+35% DMG / CD)',
        type: 'buff',
        remaining: f.bossSlayerTimer,
        duration: 9,
        color: '#FACC15',
      });
    }
    if (f.greenBananaTimer > 0) {
      f.buffs.push({
        id: 'banana_green',
        name: 'Chuối Xanh (-70% DMG)',
        type: 'buff',
        remaining: f.greenBananaTimer,
        duration: 4,
        color: '#4ADE80',
      });
    }
    if (f.bananaBunchActive) {
      f.buffs.push({
        id: 'banana_bunch',
        name: '1 Nải Chuối',
        type: 'buff',
        remaining: f.rageRemaining,
        duration: 10,
        color: '#FACC15',
      });
    }
    if (f.bananaPeelArmorTimer > 0) {
      f.buffs.push({
        id: 'banana_armor',
        name: 'Giáp Vỏ Chuối',
        type: 'buff',
        remaining: f.bananaPeelArmorTimer,
        duration: 4.5,
        color: '#FDE047',
      });
    }
    if (f.flyTimer > 0) {
      f.buffs.push({
        id: 'hana_fly',
        name: 'Bay Tự Do',
        type: 'buff',
        remaining: f.flyTimer,
        duration: f.flyTimer > 2.2 ? 10 : 2,
        color: '#FEF08A',
      });
    }
    if (f.hanaHealAuraTimer > 0) {
      f.buffs.push({
        id: 'hana_heal_aura',
        name: 'Vòng Hồi 20 HP/s',
        type: 'buff',
        remaining: f.hanaHealAuraTimer,
        duration: 5,
        color: '#34D399',
      });
    }
    if (f.kashimoStormTimer > 0) {
      f.buffs.push({
        id: 'kashimo_storm',
        name: 'Bão Sét (4s)',
        type: 'buff',
        remaining: f.kashimoStormTimer,
        duration: 4,
        color: '#FDE047',
      });
    }
    if (f.def.id === 'volt' && f.kashimoBasicHits > 0) {
      f.buffs.push({
        id: 'kashimo_hits',
        name: `Tích Sét (${f.kashimoBasicHits}/10)`,
        type: 'buff',
        remaining: f.kashimoBasicHits,
        duration: 10,
        color: '#38BDF8',
      });
    }
    if (f.hanaFlyBanTimer > 0) {
      f.buffs.push({
        id: 'hana_fly_ban',
        name: 'Cấm Bay',
        type: 'debuff',
        remaining: f.hanaFlyBanTimer,
        duration: 6,
        color: '#F43F5E',
      });
    }
    if (f.tanjiroCounterTimer > 0) {
      f.buffs.push({
        id: 'tanjiro_counter',
        name: 'Huyễn Nhật Hồng',
        type: 'buff',
        remaining: f.tanjiroCounterTimer,
        duration: 1.6,
        color: '#F97316',
      });
    }
    if (f.def.id === 'kensei' && f.hp > 0 && f.hp < f.maxHp * 0.4) {
      f.buffs.push({
        id: 'tanjiro_passive',
        name: 'Nhịp Đập Cuối (+22% DMG)',
        type: 'buff',
        remaining: 10,
        duration: 10,
        color: '#FB7185',
      });
    }
    if (f.def.id === 'goku' && f.hp > 0 && f.hp < f.maxHp * 0.95) {
      const pct = Math.round(Math.max(0, 1 - f.hp / Math.max(1, f.maxHp)) * 65);
      if (pct > 0) {
        f.buffs.push({
          id: 'goku_passive',
          name: `Ý Chí Saiyan (+${pct}% DMG)`,
          type: 'buff',
          remaining: 10,
          duration: 10,
          color: '#F97316',
        });
      }
    }
  }

  private applyHeal(f: FighterEntity, amount: number): number {
    if (f.hp <= 0 || amount <= 0) return 0;
    const mult = f.antiHealTimer > 0 ? Math.max(0.15, 1 - f.antiHealFactor) : 1;
    const eff = amount * mult;
    const prev = f.hp;
    f.hp = Math.min(f.maxHp, f.hp + eff);
    if (f.def.id === 'gojo' && f.infinityUsedThisRound && f.hp > f.maxHp * 0.4) {
      f.infinityUsedThisRound = false;
      this.pool.spawnFloatingText(f.x, f.y - 108, 'HỒI VÔ HẠ HẠN!', '#38BDF8', true, 1.05);
    }
    return Math.max(0, f.hp - prev);
  }

  private buildHudSnapshot(): HudSnapshot {
    const mapSnap = (f: FighterEntity, opp: FighterEntity) => {
      const rel = getCounterRelation(f.def.id, opp.def.id);
      const koDraining = f.hp <= 0 && this.roundEndTimer > 0;
      const shownHp = koDraining ? Math.max(0, Math.ceil(f.delayedHp)) : Math.ceil(f.hp);
      const shownDelayedHp = koDraining
        ? Math.min(f.maxHp, Math.ceil(f.delayedHp + (f.delayedHp > 0 ? f.maxHp * 0.035 : 0)))
        : Math.ceil(f.delayedHp);
      const gojoLocked = f.def.id === 'gojo' && f.isRageActive && f.rageRemaining > 5.0;
      const boLocked = f.def.id === 'bo_chien_binh' && f.boBeamLockTimer > 0;
      const bananaGreenLocked = f.def.id === 'banana_guy' && f.greenBananaTimer > 0;
      const bananaRageC1Locked = f.def.id === 'banana_guy' && f.isRageActive && f.bananaBunchActive;
      const bananaRageC2Locked = f.def.id === 'banana_guy' && f.isRageActive && f.bananaBunchDepleted;
      const ryuLocks =
        f.def.id === 'ryu'
          ? getRyuSkillLocks(this.readRyuState(f))
          : ([false, false, false] as [boolean, boolean, boolean]);
      const hakariLocks =
        f.def.id === 'hakari'
          ? getHakariSkillLocks({ isRageActive: f.isRageActive, hp: f.hp, maxHp: f.maxHp })
          : ([false, false, false] as [boolean, boolean, boolean]);
      return {
        id: f.def.id,
        name: f.def.name,
        team: f.team,
        fighterIndex: f.index,
        playerName: f.playerName,
        hp: shownHp,
        maxHp: f.maxHp,
        delayedHp: shownDelayedHp,
        rage: Math.round(f.rage),
        isRageActive: f.isRageActive,
        rageRemaining: f.rageRemaining,
        skillCooldowns: [...f.skillCooldowns] as [number, number, number],
        skillMaxCooldowns: [...f.skillMaxCooldowns] as [number, number, number],
        dashCooldown: f.dashCooldown,
        comboCount: f.comboCount,
        comboMultiplier: f.comboMultiplier,
        buffs: f.buffs,
        milkCharge: f.milkCharge,
        copiedSkillName: f.copiedSkill ? f.copiedSkill.name : null,
        copyReadySkills: f.copyableSkills.map((s) => s.name),
        copyLockedThisRound: f.copyLockedThisRound,
        skillsLocked: [
          gojoLocked || boLocked || bananaGreenLocked || bananaRageC1Locked || ryuLocks[0],
          gojoLocked || boLocked || bananaGreenLocked || bananaRageC2Locked || f.copyLockedThisRound || ryuLocks[1],
          gojoLocked || boLocked || ryuLocks[2] || hakariLocks[2],
        ] as [boolean, boolean, boolean],
        adaptedSkillNames: Array.from(f.adaptedSkills).map(
          (id) => opp.def.skills.find((s) => s.id === id)?.name || id
        ),
        isInvisible: f.invisTimer > 0,
        infinityTimer: f.infinityTimer,
        binhAnalyzeHits: f.binhAnalyzeHits,
        binhAnalyzeReady: f.binhAnalyzeHits >= 36,
        binhReflectedSkillName: f.binhReflectedSkillName,
        ryuHeat: Math.round(f.ryuHeat),
        ryuOverheated: f.ryuOverheated,
        ryuCombTimer: f.ryuCombTimer,
        ryuNicePoseTimer: f.ryuNicePoseTimer,
        roundsWon: f.roundsWon,
        burstUsedThisRound: f.burstUsedThisRound,
        burstActive: f.burstFxTimer > 0,
        isBlocking: f.isBlocking,
        x: Math.round(f.x),
        y: Math.round(f.y),
        juggleHitsTaken: f.juggleHitsTaken,
        canBurst:
          f.def.id !== RAID_BOSS_ID &&
          !(this.isTowerMonsterFloor && f.team === 1) &&
          (f.isRageActive ? f.rage >= 25 : f.rage >= 50),
        counterStatus: rel.relation,
        counterReason: rel.reason,
      };
    };

    const redFighters = this.fighters.filter((f) => f.team === 0);
    const blueFighters = this.fighters.filter((f) => f.team === 1);
    const primaryRed = redFighters.find((f) => f.hp > 0) || redFighters[0] || this.fighters[0];
    const primaryBlue = blueFighters.find((f) => f.hp > 0) || blueFighters[0] || this.fighters[1];

    const teamRed = redFighters.map((f) => mapSnap(f, primaryBlue));
    const teamBlue = blueFighters.map((f) => mapSnap(f, primaryRed));

    let roundBanner: string | null = null;
    if (this.isResumingTowerBattle && this.roundIntroTimer > 0) {
      roundBanner = this.roundIntroTimer > 0.35 ? String(Math.ceil(this.roundIntroTimer)) : 'FIGHT!';
    } else if (this.roundIntroTimer > 0.45) {
      roundBanner = `ROUND ${this.currentRound}`;
    } else if (this.roundIntroTimer > 0) {
      roundBanner = 'FIGHT!';
    } else if (this.roundEndTimer > 0) {
      roundBanner =
        this.getTeamStandingCount(0) === 0 || this.getTeamStandingCount(1) === 0
          ? 'K.O!'
          : 'TIME UP!';
    } else if (this.raidBannerText) {
      roundBanner = this.raidBannerText;
    }

    return {
      p1: mapSnap(primaryRed, primaryBlue),
      p2: mapSnap(primaryBlue, primaryRed),
      teamRed,
      teamBlue,
      localFighterIndex: this.config.localPlayerIndex,
      mode: this.config.mode,
      onlineVariant: this.config.onlineVariant,
      onlineQueueMode: this.config.onlineQueueMode,
      towerFloor: this.config.towerFloor || (this.isTowerCoopOnline ? 1 : undefined),
      towerWave: this.isTowerMonsterFloor ? 1 : undefined,
      towerTotalWaves: this.isTowerMonsterFloor ? 1 : undefined,
      towerSpawnedCount: this.isTowerMonsterFloor ? this.towerSpawnedCount : undefined,
      towerTotalMonsters: this.isTowerMonsterFloor ? this.towerTotalMonsters : undefined,
      towerAliveCount: this.isTowerMonsterFloor ? this.getTeamAliveCount(1) : undefined,
      towerDefeatedCount: this.isTowerMonsterFloor
        ? Math.max(0, this.towerSpawnedCount - this.getTeamAliveCount(1))
        : undefined,
      towerMonstersLeft: this.isTowerMonsterFloor
        ? Math.max(0, this.towerTotalMonsters - Math.max(0, this.towerSpawnedCount - this.getTeamAliveCount(1)))
        : undefined,
      raidState: this.isOnlineGuest ? this.remoteRaidHudState : this.buildRaidHudState(),
      currentRound: this.currentRound,
      totalRounds: this.config.totalRounds,
      timeRemaining: this.timeRemaining,
      weather: this.weather,
      weatherTransition: 0,
      roundBanner,
      isMatchOver: this.isMatchOver,
      frameData: this.config.mode === 'practice' && this.trainingOptions.showFrameData ? this.lastFrameData : null,
      netcodeStats: this.isOnlineGuest ? this.netcode.getStats(this.localRttMs) : null,
      isWeeklyChallenge: Boolean(this.config.weeklyChallengeKey),
      matchElapsed: this.config.weeklyChallengeKey ? this.matchElapsed : undefined,
    };
  }

  private getRaidAggroTarget(boss: FighterEntity): FighterEntity {
    const aliveReds = this.fighters.filter((f) => f.team === 0 && f.hp > 0 && !f.isDowned);
    if (aliveReds.length === 0) return this.getNearestEnemy(boss);
    let topTarget = aliveReds[0];
    let topScore = -Infinity;
    for (const r of aliveReds) {
      const distPenalty = Math.abs(r.x - boss.x) * 0.12;
      const score = (this.raidAggroByIndex[r.index] || 0) - distPenalty;
      if (score > topScore) {
        topScore = score;
        topTarget = r;
      }
    }
    return topTarget;
  }

  private applyDamageToRaidPillar(attacker: FighterEntity, pillar: RaidPillarEntity, rawDamage: number): void {
    if (pillar.hp <= 0) return;
    const dmg = Math.max(1, Math.round(rawDamage));
    pillar.hp = Math.max(0, pillar.hp - dmg);
    pillar.hitFlashTimer = 0.12;
    attacker.raidMechanicScore += Math.round(dmg * 1.4);
    this.playSfx('block');
    this.pool.spawnBurst(pillar.x, pillar.y - 52, 8, '#A855F7', 60, 180, 3, 6, 0.35, this.settings.graphicsQuality, 'shard', 180);
    this.pool.spawnFloatingText(pillar.x, pillar.y - 115, `-${dmg} TRỤ`, '#C084FC', false, 0.95);
    if (pillar.hp <= 0) {
      attacker.raidMechanicScore += 220;
      this.playSfx('explosion');
      this.triggerShake(10, 0.25);
      this.pool.spawnExplosion(pillar.x, pillar.y - 46, 90, '#A855F7', this.settings.graphicsQuality);
      const remaining = this.raidPillars.filter((p) => p.hp > 0).length;
      if (remaining === 0) {
        this.raidBannerText = 'ĐÃ PHÁ VỠ TOÀN BỘ TRỤ HƯ KHÔNG!';
        this.raidBannerTimer = 2.4;
        const boss = this.fighters.find((f) => f.def.id === RAID_BOSS_ID && f.hp > 0);
        if (boss) {
          boss.stunTimer = Math.max(boss.stunTimer, 1.4);
          this.pool.spawnFloatingText(boss.x, boss.y - 126, 'VỠ GIÁP HƯ KHÔNG!', '#34D399', true, 1.25);
        }
        for (const r of this.fighters) {
          if (r.team === 0 && r.hp > 0 && !r.isDowned) {
            this.grantBossSlayerBuff(r, 8.5);
          }
        }
      }
    }
  }

  private updateRaidDownedAndRevive(dt: number): void {
    const standingReds = this.fighters.filter((f) => f.team === 0 && f.hp > 0 && !f.isDowned);
    for (const downed of this.fighters) {
      if (downed.team !== 0 || !downed.isDowned) continue;
      downed.vx *= Math.pow(0.15, dt);
      downed.downedTimer = Math.max(0, downed.downedTimer - dt);

      const helper = standingReds.find(
        (h) =>
          h.index !== downed.index &&
          Math.abs(h.x - downed.x) <= RAID_BALANCE.REVIVE.RANGE_PX &&
          Math.abs(h.y - downed.y) <= 75 &&
          h.stunTimer <= 0 &&
          h.freezeTimer <= 0
      );

      if (helper) {
        downed.reviveProgress = Math.min(1, downed.reviveProgress + dt / RAID_BALANCE.REVIVE.HOLD_SEC);
        if (downed.reviveProgress >= 1) {
          downed.isDowned = false;
          downed.downedTimer = 0;
          downed.reviveProgress = 0;
          downed.hp = Math.round(downed.maxHp * RAID_BALANCE.REVIVE.REVIVED_HP_RATIO);
          downed.delayedHp = downed.hp;
          downed.invulnTimer = 1.6;
          helper.raidSupportScore += 180;
          this.playSfx('heal');
          this.pool.spawnBurst(downed.x, downed.y - 44, 16, '#34D399', 60, 210, 3, 7, 0.45, this.settings.graphicsQuality, 'ring', 0);
          this.pool.spawnFloatingText(downed.x, downed.y - 108, `${helper.playerName || 'ĐỒNG ĐỘI'} ĐÃ CỨU!`, '#34D399', true, 1.12);
        }
      } else {
        downed.reviveProgress = Math.max(0, downed.reviveProgress - dt * 0.35);
      }

      if (downed.isDowned && downed.downedTimer <= 0) {
        downed.isDowned = false;
        downed.hp = 0;
        downed.delayedHp = 0;
        downed.animState = 'death';
        this.pool.spawnFloatingText(downed.x, downed.y - 98, 'KIỆT SỨC!', '#EF4444', true, 1.1);
      }
    }
  }

  private updateRaidBossController(dt: number): void {
    const boss = this.fighters.find((f) => f.def.id === RAID_BOSS_ID);
    if (!boss || boss.hp <= 0) return;

    this.raidBossAdaptationCooldown = Math.max(0, this.raidBossAdaptationCooldown - dt);
    this.raidBossShadowCooldown = Math.max(0, this.raidBossShadowCooldown - dt);
    this.raidBossSkillBusyTimer = Math.max(0, this.raidBossSkillBusyTimer - dt);
    for (const skId of Object.keys(this.raidBossSkillCooldowns)) {
      if (this.raidBossSkillCooldowns[skId] > 0) {
        this.raidBossSkillCooldowns[skId] = Math.max(0, this.raidBossSkillCooldowns[skId] - dt);
      }
    }
    if (this.globalTime - boss.lastHitTakenTime > 1.25) {
      this.raidBossComboHitsTaken = 0;
    }

    // 1. Update Phase Thresholds & Awakening Shockwave
    const hpRatio = boss.hp / Math.max(1, boss.maxHp);
    const nextPhase = getBossPhaseByHpRatio(hpRatio);
    if (nextPhase > boss.bossPhase) {
      boss.bossPhase = nextPhase;
      this.raidPhaseAnnounced = nextPhase;
      const pMeta = RAID_BALANCE.PHASES.find((p) => p.phase === nextPhase);
      boss.invulnTimer = Math.max(boss.invulnTimer, 0.9);
      boss.stunTimer = 0;
      boss.freezeTimer = 0;
      boss.rootTimer = 0;
      this.playSfx('rage');
      this.triggerShake(14, 0.38);
      this.triggerFlash(pMeta?.color || '#A855F7', 0.32);
      this.pool.spawnBurst(boss.x, boss.y - 52, 32, pMeta?.color || '#A855F7', 110, 360, 4, 10, 0.7, this.settings.graphicsQuality, 'ring', 0);

      // Phase transition bonus: Full HP + Rage for players, and revive fallen Co-op teammates!
      let anyPlayerRestored = false;
      for (const p of this.fighters) {
        if (p.team !== 0 || p.def.id === RAID_BOSS_ID) continue;
        const wasDeadOrDowned = p.hp <= 0 || p.isDowned;
        if (wasDeadOrDowned && !this.isRaidCoop) continue;

        if (wasDeadOrDowned && this.isRaidCoop) {
          p.isDowned = false;
          p.downedTimer = 0;
          p.reviveProgress = 0;
          p.animState = 'idle';
          p.vx = 0;
          p.vy = 0;
          p.grounded = true;
          if (p.y > this.map.groundY || p.y < 0) {
            p.y = this.map.groundY;
          }
          p.actionLockTimer = 0;
          p.activeHitbox.active = false;
        }

        // Cleanse Boss debuffs & CC so full restore / revive works cleanly
        p.stunTimer = 0;
        p.rootTimer = 0;
        p.slowTimer = 0;
        p.freezeTimer = 0;
        p.freezeEndSlowDuration = 0;
        p.burnTimer = 0;
        p.poisonTimer = 0;
        p.sleepTimer = 0;
        p.antiHealTimer = 0;
        p.antiHealFactor = 0;
        p.bossWeakenTimer = 0;
        p.timeStopTimer = 0;

        p.hp = p.maxHp;
        p.delayedHp = p.maxHp;
        if (this.config.rageEnabled) {
          p.rage = 100;
        }
        p.invulnTimer = Math.max(p.invulnTimer, wasDeadOrDowned ? 2.2 : 1.0);
        this.refreshBuffList(p);
        anyPlayerRestored = true;

        this.pool.spawnBurst(
          p.x,
          p.y - 44,
          wasDeadOrDowned ? 24 : 16,
          '#34D399',
          60,
          220,
          3,
          7,
          0.5,
          this.settings.graphicsQuality,
          'ring',
          0
        );
        this.pool.spawnFloatingText(
          p.x,
          p.y - 114,
          wasDeadOrDowned ? 'HỒI SINH! FULL HP & NỘ!' : 'FULL HP & NỘ!',
          '#34D399',
          true,
          1.18
        );
      }
      if (anyPlayerRestored) {
        this.playSfx('heal');
        this.emitHud();
      }

      // Immediate Phase Awakening AoE Ring
      this.spawnBossTelegraph({
        kind: 'ring',
        x: boss.x,
        y: boss.y - 44,
        w: 580,
        h: 580,
        radius: 290,
        duration: RAID_TELEGRAPH_SEC,
        color: pMeta?.color || '#A855F7',
        label: '',
        damage: boss.baseDamage * 1.35,
        knockbackX: 520,
        knockbackY: -340,
        stunDuration: 0.65,
        slowDuration: 2.8,
        bossWeakenDuration: 4.8,
      });
      this.raidBossSkillBusyTimer = Math.max(this.raidBossSkillBusyTimer, RAID_TELEGRAPH_SEC + 0.55);
      this.raidBossAiTimer = Math.max(this.raidBossAiTimer, 0.55);
      const nextPhaseSkills = RAID_BOSS_PHASE_SKILLS[nextPhase] || RAID_BOSS_PHASE_SKILLS[1];
      for (let sIdx = 0; sIdx < 3; sIdx++) {
        const ps = nextPhaseSkills[sIdx];
        if (ps) {
          boss.skillMaxCooldowns[sIdx] = ps.cooldown;
          boss.skillCooldowns[sIdx] = this.raidBossSkillCooldowns[ps.id] || 0;
        }
      }
    }

    // 2. Enrage Countdown
    if (!this.raidBossEnraged) {
      this.raidEnrageRemaining = Math.max(0, this.raidEnrageRemaining - dt);
      if (this.raidEnrageRemaining === 0) {
        this.raidBossEnraged = true;
        boss.isEnraged = true;
        boss.baseDamage *= RAID_BALANCE.ENRAGE.DAMAGE_MULT;
        boss.baseSpeed *= RAID_BALANCE.ENRAGE.SPEED_MULT;
        this.raidBannerText = 'BOSS CUỒNG NỘ (ENRAGE)!';
        this.raidBannerTimer = 3.5;
        this.playSfx('rage');
        this.triggerFlash('#EF4444', 0.32);
      }
    }

    // 3. Tick Raid Pillars
    for (const pillar of this.raidPillars) {
      pillar.hitFlashTimer = Math.max(0, pillar.hitFlashTimer - dt);
    }

    // 4. Tick, Gravity-Pull & Detonate Telegraphed Boss Warnings
    const standingReds = this.fighters.filter((f) => f.team === 0 && f.hp > 0 && !f.isDowned);
    for (let i = this.raidTelegraphs.length - 1; i >= 0; i--) {
      const tel = this.raidTelegraphs[i];
      tel.remaining -= dt;
      if (tel.kind === 'mark' && typeof tel.targetIndex === 'number') {
        const markedFighter = this.fighters[tel.targetIndex];
        if (markedFighter && markedFighter.hp > 0 && !markedFighter.isDowned) {
          tel.x = markedFighter.x;
          tel.y = markedFighter.y - 44;
        }
      } else if (tel.kind === 'ring' && tel.remaining > 0.14) {
        // Subtle Void Gravity Pull inside large ring radius to make dodging active & tense
        const pullRange = tel.radius * 1.35;
        const pullForce = 175 + boss.bossPhase * 32;
        for (const r of standingReds) {
          const distToRing = Math.hypot(r.x - tel.x, (r.y - 44) - tel.y);
          if (distToRing <= pullRange && distToRing > 18) {
            const pullDir = tel.x >= r.x ? 1 : -1;
            r.vx += pullDir * pullForce * dt;
          }
        }
      }
      if (tel.remaining <= 0) {
        this.resolveRaidTelegraph(boss, tel);
        this.raidTelegraphs.splice(i, 1);
      }
    }

    // 5. Periodic Co-op Void Pillars mechanic
    if (this.isRaidCoop && boss.bossPhase >= 2 && this.raidPillars.every((p) => p.hp <= 0)) {
      this.raidPillarCooldown -= dt;
      if (this.raidPillarCooldown <= 0) {
        this.raidPillarCooldown = RAID_BALANCE.PILLARS.RESPAWN_COOLDOWN_SEC;
        this.raidPillars = [
          {
            id: this.nextUid('pillar_l'),
            x: Math.max(120, this.map.worldWidth * 0.24),
            y: this.map.groundY,
            hp: RAID_BALANCE.PILLARS.BASE_HP + Math.max(0, this.fighters.filter((f) => f.team === 0).length - 2) * 180,
            maxHp: RAID_BALANCE.PILLARS.BASE_HP + Math.max(0, this.fighters.filter((f) => f.team === 0).length - 2) * 180,
            hitFlashTimer: 0,
          },
          {
            id: this.nextUid('pillar_r'),
            x: Math.min(this.map.worldWidth - 120, this.map.worldWidth * 0.76),
            y: this.map.groundY,
            hp: RAID_BALANCE.PILLARS.BASE_HP + Math.max(0, this.fighters.filter((f) => f.team === 0).length - 2) * 180,
            maxHp: RAID_BALANCE.PILLARS.BASE_HP + Math.max(0, this.fighters.filter((f) => f.team === 0).length - 2) * 180,
            hitFlashTimer: 0,
          },
        ];
        this.raidBannerText = 'CƠ CHẾ: PHÁ HỦY 2 TRỤ HƯ KHÔNG!';
        this.raidBannerTimer = 2.8;
        this.playSfx('telegraph');
        this.spawnBossTelegraph({
          kind: 'pillars',
          x: boss.x,
          y: this.map.groundY - 40,
          w: this.map.worldWidth,
          h: 120,
          radius: 160,
          duration: RAID_BALANCE.PILLARS.DETONATE_SEC,
          color: '#A855F7',
          label: 'PHÁ TRỤ HƯ KHÔNG HOẶC CHỊU NỔ TOÀN BẢN ĐỒ!',
          damage: boss.baseDamage * 1.4,
          knockbackX: 280,
          knockbackY: -360,
          stunDuration: 0.75,
        });
      }
    }

    // 5b. Spawn periodic "Ngọc Chiến Thần" power core for players in Boss fights
    const activeBlessingOrbs = this.zones.filter((z) => z.kind === 'boss_blessing_orb').length;
    if (activeBlessingOrbs === 0) {
      this.raidBlessingCooldown -= dt;
      if (this.raidBlessingCooldown <= 0) {
        this.raidBlessingCooldown = 14.5;
        const intactPlatforms = this.map.platforms.filter(
          (_p, idx) => (this.platformBrokenTimers[idx] ?? 0) <= 0
        );
        let orbX = this.map.worldWidth * (0.28 + Math.random() * 0.44);
        let orbY = this.map.groundY - 42;
        if (intactPlatforms.length > 0 && Math.random() < 0.55) {
          const plat = intactPlatforms[Math.floor(Math.random() * intactPlatforms.length)];
          orbX = plat.x + plat.w * (0.25 + Math.random() * 0.5);
          orbY = plat.y - 42;
        }
        this.zones.push({
          id: this.nextUid('boss_orb'),
          ownerIndex: -1,
          kind: 'boss_blessing_orb',
          x: orbX,
          y: orbY,
          radius: 34,
          life: 11.5,
          maxLife: 11.5,
          tickTimer: 0,
          damagePerTick: 0,
          color: '#FACC15',
        });
        this.pool.spawnBurst(orbX, orbY, 16, '#FACC15', 50, 170, 3, 7, 0.5, this.settings.graphicsQuality, 'ring', 0);
        this.pool.spawnFloatingText(orbX, orbY - 56, 'NGỌC CHIẾN THẦN!', '#FACC15', true, 1.15);
      }
    }

    // 6. Smart Wide-AoE Multi-Wave Phase Skill Dispatcher (no non-skill teleporting; strict 7-12s CDs)
    this.raidBossStunCooldown = Math.max(0, this.raidBossStunCooldown - dt);
    const activePhaseSkills = RAID_BOSS_PHASE_SKILLS[boss.bossPhase] || RAID_BOSS_PHASE_SKILLS[1];
    for (let sIdx = 0; sIdx < 3; sIdx++) {
      const ps = activePhaseSkills[sIdx];
      if (ps) {
        boss.skillCooldowns[sIdx] = this.raidBossSkillCooldowns[ps.id] || 0;
      }
    }

    const hasActiveSkillTelegraph = this.raidTelegraphs.some((t) => t.kind !== 'pillars');
    const isBossSkillAnimBusy =
      hasActiveSkillTelegraph ||
      this.raidBossSkillBusyTimer > 0 ||
      boss.animState === 'skill';
    if (!isBossSkillAnimBusy) {
      this.raidCurrentCastSkillName = null;
    }

    if (boss.stunTimer <= 0 && boss.freezeTimer <= 0 && boss.timeStopTimer <= 0) {
      const primaryTarget = this.getRaidAggroTarget(boss);

      if (!isBossSkillAnimBusy) {
        this.raidBossAiTimer -= dt;
      }
      if (!isBossSkillAnimBusy && this.raidBossAiTimer <= 0) {
        const skills = activePhaseSkills;
        const target = primaryTarget;
        const dist = Math.abs(target.x - boss.x);
        const isTargetAirborne = target.y < this.map.groundY - 75;

        // Contextual Smart Skill Selection (strictly respects 7-12s per-skill CDs & avoids repeats)
        const readySkills = skills.filter((s) => (this.raidBossSkillCooldowns[s.id] || 0) <= 0);
        if (readySkills.length === 0) {
          this.raidBossAiTimer = 0.12;
          return;
        }
        const nonRepeat = readySkills.filter((s) => s.id !== this.raidBossLastSkillId);
        const pool = nonRepeat.length > 0 ? nonRepeat : readySkills;
        let chosen = pool[Math.floor(Math.random() * pool.length)];

        if (isTargetAirborne) {
          const antiAir = pool.find((s) => s.pattern === 'line' || s.pattern === 'meteor');
          if (antiAir && Math.random() < 0.78) chosen = antiAir;
        } else if (dist > 280) {
          const ranged = pool.find(
            (s) => s.pattern === 'line' || s.pattern === 'meteor' || s.pattern === 'collapse'
          );
          if (ranged && Math.random() < 0.8) chosen = ranged;
        } else if (dist < 210) {
          const close = pool.find((s) => s.pattern === 'ring' || s.pattern === 'cone');
          if (close && Math.random() < 0.72) chosen = close;
        }
        if (target.hp / Math.max(1, target.maxHp) < 0.42) {
          const finisher = pool.find(
            (s) => s.pattern === 'collapse' || s.pattern === 'meteor' || s.pattern === 'mark'
          );
          if (finisher && Math.random() < 0.68) chosen = finisher;
        }

        this.raidBossLastSkillId = chosen.id;
        boss.facing = target.x >= boss.x ? 1 : -1;
        this.raidCurrentCastSkillName = chosen.name;
        this.playSfx('telegraph');

        const baseScale =
          (boss.baseDamage / 96) * (this.raidBossEnraged ? RAID_BALANCE.ENRAGE.DAMAGE_MULT : 1);
        const dmg = chosen.damage * baseScale;
        // Cảnh báo né luôn đếm ngược đúng RAID_TELEGRAPH_SEC (1.0s), kể cả khi Boss Cuồng Nộ.
        const telDur = RAID_TELEGRAPH_SEC;
        const leadX = Math.max(
          95,
          Math.min(this.map.worldWidth - 95, target.x + target.vx * 0.28)
        );
        const clampX = (val: number) => Math.max(85, Math.min(this.map.worldWidth - 85, val));

        // Helper for Boss Void Projectiles
        const spawnVoidBarrage = (count: number, projSpeed: number, homingHalf: boolean, kind: 'chou_crescent' | 'gojo_purple' | 'dora_portal_blast') => {
          for (let pIdx = 0; pIdx < count; pIdx++) {
            const spread = (pIdx - (count - 1) * 0.5) * 0.2;
            const aimY = (target.y - 44) - (boss.y - 54);
            const aimX = leadX - boss.x;
            const baseAng = Math.atan2(aimY, Math.abs(aimX) < 20 ? boss.facing * 200 : aimX);
            const ang = baseAng + spread;
            this.pool.spawnProjectile({
              id: this.nextUid(`rb_orb_${pIdx}`),
              ownerIndex: boss.index,
              skillId: chosen.id,
              element: 'chaos',
              x: boss.x + boss.facing * 28,
              y: boss.y - 54,
              vx: Math.cos(ang) * projSpeed,
              vy: Math.sin(ang) * projSpeed,
              radius: kind === 'gojo_purple' ? 22 : 17,
              damage: Math.round(dmg * 0.88),
              knockbackX: Math.cos(ang) * 260,
              knockbackY: -180,
              life: 1.85,
              maxLife: 1.85,
              color: chosen.color,
              kind,
              gravity: 0,
              bounces: 0,
              piercing: boss.bossPhase >= 3,
              homing: homingHalf && pIdx % 2 === 1,
              guardBreak: boss.bossPhase >= 2,
              burnDuration: kind === 'chou_crescent' ? 2.8 : undefined,
              slowDuration: kind === 'dora_portal_blast' ? 2.4 : undefined,
              antiHealDuration: kind === 'chou_crescent' ? 4.0 : undefined,
              antiHealFactor: kind === 'chou_crescent' ? 0.42 : undefined,
              bossWeakenDuration: kind === 'gojo_purple' ? 4.2 : 3.2,
              angle: 0,
            });
          }
        };

        if (chosen.pattern === 'cone') {
          // Dual-sided wide sweeping slashes from Boss's position + fan of Void Crescents (no teleporting)
          // Primary wide front slash
          this.spawnBossTelegraph({
            kind: 'cone',
            x: clampX(boss.x + boss.facing * 145),
            y: boss.y - 54,
            w: 330,
            h: 155,
            radius: chosen.radius,
            duration: telDur,
            color: chosen.color,
            label: `CẢNH BÁO: ${chosen.name}!`,
            damage: dmg,
            knockbackX: boss.facing * 480,
            knockbackY: -260,
            stunDuration: 0.55,
          });
          // Staggered second slash covering reverse/back & upper arc so dodging behind gets punished!
          this.spawnBossTelegraph({
            kind: 'cone',
            x: clampX(boss.x - boss.facing * 125),
            y: boss.y - 72,
            w: 310,
            h: 165,
            radius: chosen.radius,
            duration: telDur + 0.32,
            color: '#F43F5E',
            label: '',
            damage: dmg * 0.9,
            knockbackX: -boss.facing * 460,
            knockbackY: -280,
            stunDuration: 0.55,
          });
          // Phase 2+: third massive advancing finisher wave!
          if (boss.bossPhase >= 2) {
            this.spawnBossTelegraph({
              kind: 'cone',
              x: clampX(leadX),
              y: this.map.groundY - 68,
              w: 380,
              h: 175,
              radius: chosen.radius + 40,
              duration: telDur + 0.62,
              color: '#FACC15',
              label: '',
              damage: dmg,
              knockbackX: boss.facing * 520,
              knockbackY: -320,
              stunDuration: 0.65,
            });
          }
          spawnVoidBarrage(4 + boss.bossPhase, 640, boss.bossPhase >= 3, 'chou_crescent');
        } else if (chosen.pattern === 'ring') {
          // Massive central Gravity Ring + staggered outer predictive Gravity Rings + radial Void Orbs!
          this.spawnBossTelegraph({
            kind: 'ring',
            x: boss.x,
            y: boss.y - 44,
            w: chosen.radius * 2,
            h: chosen.radius * 2,
            radius: chosen.radius,
            duration: telDur,
            color: chosen.color,
            label: `NÉ VÒNG HÚT: ${chosen.name}!`,
            damage: dmg,
            knockbackX: 520,
            knockbackY: -320,
            stunDuration: 0.6,
          });
          // Outer predictive shockwave rings to catch dash-outs
          const outerOffsets = [-255, 255];
          outerOffsets.forEach((off, oIdx) => {
            this.spawnBossTelegraph({
              kind: 'ring',
              x: clampX(leadX + off),
              y: this.map.groundY - 48,
              w: 360,
              h: 360,
              radius: 180,
              duration: telDur + 0.34 + oIdx * 0.08,
              color: '#E879F9',
              label: '',
              damage: dmg * 0.9,
              knockbackX: 460,
              knockbackY: -300,
              stunDuration: 0.55,
            });
          });
          if (boss.bossPhase >= 2) {
            // Delayed outer super-nova ring on Boss
            this.spawnBossTelegraph({
              kind: 'ring',
              x: boss.x,
              y: boss.y - 44,
              w: (chosen.radius + 95) * 2,
              h: (chosen.radius + 95) * 2,
              radius: chosen.radius + 95,
              duration: telDur + 0.62,
              color: '#F43F5E',
              label: '',
              damage: dmg,
              knockbackX: 560,
              knockbackY: -340,
              stunDuration: 0.65,
            });
          }
          // Radial 360° Void Orbs burst
          const orbTotal = 6 + boss.bossPhase * 2;
          for (let rIdx = 0; rIdx < orbTotal; rIdx++) {
            const ang = (Math.PI * 2 * rIdx) / orbTotal;
            this.pool.spawnProjectile({
              id: this.nextUid(`rb_rad_${rIdx}`),
              ownerIndex: boss.index,
              skillId: chosen.id,
              element: 'gravity',
              x: boss.x,
              y: boss.y - 52,
              vx: Math.cos(ang) * 520,
              vy: Math.sin(ang) * 460,
              radius: 17,
              damage: Math.round(dmg * 0.86),
              knockbackX: Math.cos(ang) * 280,
              knockbackY: -180,
              life: 1.65,
              maxLife: 1.65,
              color: chosen.color,
              kind: 'dora_portal_blast',
              gravity: 0,
              bounces: 0,
              piercing: false,
              guardBreak: boss.bossPhase >= 3,
              slowDuration: 2.5,
              bossWeakenDuration: 3.8,
              angle: 0,
            });
          }
        } else if (chosen.pattern === 'line') {
          // Multi-Altitude Horizontal Beams + Vertical Sky-Pillar Cross-Lasers + Homing Void Barrage!
          const beamHeights = [
            Math.min(this.map.groundY - 46, target.y - 42),
            this.map.groundY - 165,
          ];
          beamHeights.forEach((by, bIdx) => {
            this.spawnBossTelegraph({
              kind: 'line',
              x: boss.x,
              y: by,
              w: this.map.worldWidth,
              h: 98,
              radius: chosen.radius,
              duration: telDur + bIdx * 0.28,
              color: bIdx === 0 ? chosen.color : '#E879F9',
              label: bIdx === 0 ? `NÉ ĐA TIA: ${chosen.name}!` : '',
              damage: dmg * (bIdx === 0 ? 1 : 0.92),
              knockbackX: boss.facing * 520,
              knockbackY: -240,
              stunDuration: 0.55,
            });
          });
          // Vertical Sky-to-Ground Void Laser Columns cutting off lateral escapes!
          const colTargets = [
            leadX,
            clampX(leadX - 240),
            clampX(leadX + 240),
          ];
          const colCount = boss.bossPhase >= 3 ? 3 : 2;
          for (let cIdx = 0; cIdx < colCount; cIdx++) {
            this.spawnBossTelegraph({
              kind: 'line',
              x: colTargets[cIdx],
              y: this.map.groundY * 0.5,
              w: 118,
              h: this.map.groundY,
              radius: 70,
              duration: telDur + 0.36 + cIdx * 0.12,
              color: '#F43F5E',
              label: '',
              damage: dmg * 0.95,
              knockbackX: 400,
              knockbackY: -310,
              stunDuration: 0.55,
            });
          }
          spawnVoidBarrage(6 + boss.bossPhase * 2, 700, true, 'gojo_purple');
        } else if (chosen.pattern === 'meteor') {
          // Massive Carpet Meteor Storm (8-14 giant meteors!) leading every player & escape lane
          const totalMeteors = boss.bossPhase === 4 ? 13 : boss.bossPhase === 3 ? 10 : 8;
          const redsAlive = standingReds.length > 0 ? standingReds : [target];
          const usedXs: number[] = [];

          for (let mIdx = 0; mIdx < totalMeteors; mIdx++) {
            const anchor = redsAlive[mIdx % redsAlive.length];
            const anchorLead = clampX(anchor.x + anchor.vx * 0.32);
            let mx: number;
            if (mIdx < redsAlive.length) {
              mx = anchorLead;
            } else if (mIdx < redsAlive.length * 3) {
              const side = mIdx % 2 === 0 ? -1 : 1;
              mx = clampX(anchorLead + side * (135 + Math.floor(mIdx / redsAlive.length) * 95));
            } else {
              // Arena carpet coverage sweep
              const frac = (mIdx + 0.5) / totalMeteors;
              mx = clampX(90 + frac * (this.map.worldWidth - 180) + (Math.random() - 0.5) * 90);
            }
            usedXs.push(mx);
            this.spawnBossTelegraph({
              kind: 'meteor',
              x: mx,
              y: this.map.groundY,
              w: chosen.radius * 2,
              h: 260,
              radius: chosen.radius,
              duration: telDur + (mIdx % 5) * 0.14,
              color: chosen.color,
              label: mIdx === 0 ? `ĐẠI BÃO THIÊN THẠCH: ${chosen.name}!` : '',
              damage: dmg,
              knockbackX: 380,
              knockbackY: -360,
              stunDuration: 0.65,
            });
          }
          // Add flanking Void Crescents so standing between two meteor edges isn't safe
          spawnVoidBarrage(4 + boss.bossPhase, 620, boss.bossPhase >= 3, 'chou_crescent');
        } else if (chosen.pattern === 'mark') {
          this.raidMarkedTargetIndex = target.index;
          this.spawnBossTelegraph({
            kind: 'mark',
            x: target.x,
            y: target.y - 44,
            w: chosen.radius * 2,
            h: chosen.radius * 2,
            radius: chosen.radius,
            duration: telDur,
            color: chosen.color,
            label: this.isRaidCoop
              ? `CHẮN ĐÒN CÙNG ${target.playerName || 'ĐỒNG ĐỘI'}!`
              : `PHÁN QUYẾT: ${chosen.name}!`,
            targetIndex: target.index,
            damage: dmg * (this.isRaidCoop ? 1.4 : 1.0),
            knockbackX: 340,
            knockbackY: -280,
            stunDuration: 0.6,
          });
          // Simultaneous zoning meteors & orbs while Mark counts down!
          const zoningCount = boss.bossPhase >= 4 ? 5 : 4;
          for (let zIdx = 0; zIdx < zoningCount; zIdx++) {
            const zx = clampX(140 + ((this.map.worldWidth - 280) * zIdx) / Math.max(1, zoningCount - 1));
            this.spawnBossTelegraph({
              kind: 'meteor',
              x: zx,
              y: this.map.groundY,
              w: 190,
              h: 240,
              radius: 95,
              duration: Math.max(0.85, telDur * 0.62 + zIdx * 0.14),
              color: '#F97316',
              label: '',
              damage: dmg * 0.85,
              knockbackX: 320,
              knockbackY: -290,
              stunDuration: 0.5,
            });
          }
          spawnVoidBarrage(6, 580, true, 'dora_portal_blast');
        } else {
          // 'collapse' — Compact Safe Pocket far from Boss + edge Meteors + high Air-Sweep Laser!
          const farDir = boss.x < this.map.worldWidth * 0.5 ? 1 : -1;
          const safeX = clampX(
            boss.x + farDir * (260 + Math.random() * 160)
          );
          const safeRadius = 92;
          this.spawnBossTelegraph({
            kind: 'collapse',
            x: this.map.worldWidth * 0.5,
            y: this.map.groundY,
            w: this.map.worldWidth,
            h: this.map.groundY,
            radius: chosen.radius,
            duration: telDur,
            color: chosen.color,
            label: `VÀO VÙNG AN TOÀN: ${chosen.name}!`,
            safeX,
            safeRadius,
            damage: dmg,
            knockbackX: 480,
            knockbackY: -380,
            stunDuration: 0.85,
          });
          // Drop meteors flanking outside the Safe Pocket + sweeping upper laser to prevent sky-camping
          [-165, 165].forEach((offset, mIdx) => {
            this.spawnBossTelegraph({
              kind: 'meteor',
              x: clampX(safeX + offset),
              y: this.map.groundY,
              w: 180,
              h: 240,
              radius: 92,
              duration: telDur * 0.72 + mIdx * 0.16,
              color: '#EF4444',
              label: '',
              damage: dmg * 0.82,
              knockbackX: 320,
              knockbackY: -300,
              stunDuration: 0.5,
            });
          });
          this.spawnBossTelegraph({
            kind: 'line',
            x: boss.x,
            y: this.map.groundY - 210,
            w: this.map.worldWidth,
            h: 95,
            radius: 140,
            duration: telDur * 0.82,
            color: '#FACC15',
            label: '',
            damage: dmg * 0.85,
            knockbackX: boss.facing * 420,
            knockbackY: 220,
            stunDuration: 0.5,
          });
        }

        let maxCastTelDur = telDur;
        if (chosen.pattern === 'cone') {
          maxCastTelDur = telDur + (boss.bossPhase >= 2 ? 0.62 : 0.32);
        } else if (chosen.pattern === 'ring') {
          maxCastTelDur = telDur + (boss.bossPhase >= 2 ? 0.62 : 0.42);
        } else if (chosen.pattern === 'line') {
          const colCount = boss.bossPhase >= 3 ? 3 : 2;
          maxCastTelDur = telDur + 0.36 + (colCount - 1) * 0.12;
        } else if (chosen.pattern === 'meteor') {
          maxCastTelDur = telDur + 4 * 0.14;
        }
        this.raidBossSkillBusyTimer = Math.max(this.raidBossSkillBusyTimer, maxCastTelDur + 0.55);
        boss.animState = 'skill';
        boss.actionLockTimer = Math.max(boss.actionLockTimer, 0.38);

        // CD theo độ khó Solo Boss hoặc theo số người Co-op Raid Boss (VD: 2P nhanh hơn 16%, 4P nhanh hơn 38%)
        const isExpertBossCd = !this.isRaidCoop && this.config.botDifficulty === 'expert';
        const soloDiffCdMult = this.isRaidCoop
          ? (RAID_BALANCE.COOP_CD_SCALE_BY_PLAYERS[this.raidCoopPlayerCount] ??
            Math.max(0.5, 1 - (this.raidCoopPlayerCount - 1) * 0.12))
          : RAID_BALANCE.OFFLINE_CD_BY_DIFFICULTY[this.config.botDifficulty] ?? 1;
        const minCd =
          RAID_BALANCE.OFFLINE_CD_MIN_SEC *
          (isExpertBossCd ? RAID_BALANCE.EXPERT_BOSS_CD_MULT : this.isRaidCoop ? soloDiffCdMult : 1);
        const maxCd =
          RAID_BALANCE.OFFLINE_CD_MAX_SEC *
          (isExpertBossCd ? RAID_BALANCE.EXPERT_BOSS_CD_MULT : this.isRaidCoop ? soloDiffCdMult : 1);
        const skillCd = Math.max(
          minCd,
          Math.min(
            maxCd,
            chosen.cooldown * (this.raidBossEnraged ? 0.85 : 1) * soloDiffCdMult
          )
        );
        this.raidBossSkillCooldowns[chosen.id] = skillCd;
        boss.skillMaxCooldowns[chosen.slotInPhase] = skillCd;
        boss.skillCooldowns[chosen.slotInPhase] = skillCd;
        const damageBasedGap = 1.2 + Math.max(0, chosen.damage - 95) * 0.03;
        this.raidBossAiTimer =
          Math.max(0.75 * (isExpertBossCd ? RAID_BALANCE.EXPERT_BOSS_CD_MULT : 1), damageBasedGap) *
          (this.raidBossEnraged ? 0.82 : 1) *
          soloDiffCdMult;
      }
    }
  }

  private grantBossSlayerBuff(f: FighterEntity, duration = 9.0): void {
    if (!f || f.hp <= 0 || f.isDowned) return;
    // Cleanse Boss debuffs
    f.bossWeakenTimer = 0;
    f.antiHealTimer = 0;
    f.antiHealFactor = 0;
    f.burnTimer = 0;
    f.slowTimer = 0;
    f.poisonTimer = 0;
    f.bossSlayerTimer = Math.max(f.bossSlayerTimer, duration);

    // Immediate HP + Rage + 35% CD refund burst
    const healAmt = Math.max(60, Math.round(f.maxHp * 0.18));
    this.applyHeal(f, healAmt);
    if (this.config.rageEnabled) {
      f.rage = Math.min(100, f.rage + 25);
    }
    for (let s = 0; s < 3; s++) {
      f.skillCooldowns[s] = Math.max(0, Number((f.skillCooldowns[s] * 0.65).toFixed(2)));
    }
    f.raidSupportScore += 90;
    this.playSfx('heal');
    this.pool.spawnBurst(f.x, f.y - 44, 22, '#FACC15', 70, 240, 3, 7, 0.5, this.settings.graphicsQuality, 'ring', 0);
    this.pool.spawnFloatingText(f.x, f.y - 118, 'CUỒNG CHIẾN DIỆT BOSS (+35% DMG)!', '#FACC15', true, 1.2);
  }

  private applyBossDebuffs(
    target: FighterEntity,
    debuffs: {
      burn?: number;
      slow?: number;
      antiHeal?: number;
      antiHealFactor?: number;
      weaken?: number;
    }
  ): void {
    if (!target || target.hp <= 0 || target.invulnTimer > 0 || target.infinityTimer > 0 || target.megumiShadowTimer > 0) {
      return;
    }
    if (target.bossSlayerTimer > 0) {
      this.pool.spawnFloatingText(target.x, target.y - 108, 'KHÁNG HƯ KHÔNG!', '#FACC15', false, 0.92);
      return;
    }
    const resist = Math.max(0.45, target.statusResistFactor || 1);
    let label = '';
    let labelColor = '#F43F5E';

    if (debuffs.burn && debuffs.burn > 0) {
      target.burnTimer = Math.max(target.burnTimer, debuffs.burn * resist);
      target.burnDps = Math.max(target.burnDps, 16);
      if (!label) {
        label = 'THIÊU ĐỐT HƯ KHÔNG!';
        labelColor = '#F97316';
      }
    }
    if (debuffs.slow && debuffs.slow > 0) {
      target.slowTimer = Math.max(target.slowTimer, debuffs.slow * resist);
      if (!label) {
        label = 'LÀM CHẬM!';
        labelColor = '#38BDF8';
      }
    }
    if (debuffs.antiHeal && debuffs.antiHeal > 0) {
      const wasZero = target.antiHealTimer <= 0;
      target.antiHealTimer = Math.max(target.antiHealTimer, debuffs.antiHeal * resist);
      target.antiHealFactor = Math.max(target.antiHealFactor, debuffs.antiHealFactor ?? 0.45);
      if (wasZero) {
        label = `VẾT THƯƠNG SÂU (-${Math.round(target.antiHealFactor * 100)}% HỒI)!`;
        labelColor = '#A855F7';
      }
    }
    if (debuffs.weaken && debuffs.weaken > 0) {
      const wasZero = target.bossWeakenTimer <= 0;
      target.bossWeakenTimer = Math.max(target.bossWeakenTimer, debuffs.weaken * resist);
      if (wasZero) {
        label = 'HƯ KHÔNG ĂN MÒN (-18% DMG)!';
        labelColor = '#F43F5E';
      }
    }
    if (label) {
      this.pool.spawnFloatingText(target.x, target.y - 110, label, labelColor, true, 0.96);
    }
  }

  private getTelegraphDebuffs(tel: RaidTelegraphWarning) {
    if (
      tel.burnDuration ||
      tel.slowDuration ||
      tel.antiHealDuration ||
      tel.bossWeakenDuration
    ) {
      return {
        burn: tel.burnDuration,
        slow: tel.slowDuration,
        antiHeal: tel.antiHealDuration,
        antiHealFactor: tel.antiHealFactor,
        weaken: tel.bossWeakenDuration,
      };
    }
    switch (tel.kind) {
      case 'cone':
        return { burn: 3.0, antiHeal: 4.5, antiHealFactor: 0.45 };
      case 'ring':
        return { slow: 2.8, weaken: 4.2 };
      case 'line':
        return { weaken: 4.5, antiHeal: 4.0, antiHealFactor: 0.4 };
      case 'meteor':
        return { burn: 3.5, slow: 2.6, weaken: 4.0 };
      case 'mark':
      case 'collapse':
      case 'pillars':
        return { burn: 3.5, slow: 2.8, weaken: 5.0, antiHeal: 4.5, antiHealFactor: 0.45 };
      default:
        return { weaken: 4.0 };
    }
  }

  private spawnBossTelegraph(
    opts: Omit<RaidTelegraphWarning, 'id' | 'remaining'>
  ): void {
    this.raidTelegraphs.push({
      id: this.nextUid('rtel'),
      remaining: opts.duration,
      ...opts,
    });
  }

  private resolveRaidTelegraph(boss: FighterEntity, tel: RaidTelegraphWarning): void {
    const reds = this.fighters.filter((f) => f.team === 0 && f.hp > 0 && !f.isDowned);
    const debuffs = this.getTelegraphDebuffs(tel);

    if (tel.kind === 'pillars') {
      const alivePillars = this.raidPillars.filter((p) => p.hp > 0);
      if (alivePillars.length > 0) {
        this.playSfx('explosion');
        this.triggerShake(16, 0.45);
        this.triggerFlash('#A855F7', 0.35);
        for (const r of reds) {
          this.applyDamage(boss, r, tel.damage, 'boss_pillars_fail', 'chaos', (r.x >= boss.x ? 1 : -1) * 320, -320, true, 0.65, true);
          this.applyBossDebuffs(r, debuffs);
        }
        this.raidPillars = [];
      }
      return;
    }

    if (tel.kind === 'mark') {
      this.raidMarkedTargetIndex = null;
      const marked = typeof tel.targetIndex === 'number' ? this.fighters[tel.targetIndex] : reds[0];
      if (!marked || marked.hp <= 0) return;
      const soakGroup = reds.filter((r) => Math.hypot(r.x - marked.x, r.y - marked.y) <= tel.radius);
      const splitCount = Math.max(1, soakGroup.length);
      const perPlayerDmg = Math.max(12, Math.round(tel.damage / splitCount));
      this.playSfx('explosion');
      this.triggerShake(11, 0.3);
      this.pool.spawnExplosion(marked.x, marked.y - 44, tel.radius, tel.color, this.settings.graphicsQuality);
      for (const s of soakGroup) {
        if (s.index !== marked.index && this.isRaidCoop) {
          s.raidMechanicScore += 200;
          s.raidSupportScore += 140;
          this.pool.spawnFloatingText(s.x, s.y - 102, 'CHẮN ĐÒN CÙNG ĐỘI!', '#34D399', true, 1.05);
        }
        this.applyDamage(boss, s, perPlayerDmg, 'boss_mark_soak', 'chaos', 0, -180, splitCount === 1, tel.stunDuration, true);
        this.applyBossDebuffs(s, debuffs);
      }
      return;
    }

    if (tel.kind === 'collapse') {
      this.playSfx('explosion');
      this.triggerShake(16, 0.45);
      this.triggerFlash(tel.color, 0.32);
      this.breakPlatformsNear(this.map.worldWidth * 0.5, this.map.groundY - 120, this.map.worldWidth, boss);
      const safeX = tel.safeX ?? boss.x;
      const safeR = tel.safeRadius ?? 92;
      for (const r of reds) {
        if (Math.abs(r.x - safeX) > safeR) {
          this.applyDamage(boss, r, tel.damage, 'boss_collapse', 'chaos', (r.x >= safeX ? 1 : -1) * tel.knockbackX, tel.knockbackY, true, tel.stunDuration, true);
          this.applyBossDebuffs(r, debuffs);
        } else {
          r.raidMechanicScore += 110;
          this.pool.spawnFloatingText(r.x, r.y - 98, 'AN TOÀN!', '#34D399', false, 0.95);
          this.grantBossSlayerBuff(r, 8.0);
        }
      }
      return;
    }

    this.playSfx('explosion');
    this.triggerShake(11, 0.3);
    this.pool.spawnExplosion(tel.x, tel.y, Math.min(220, tel.radius), tel.color, this.settings.graphicsQuality);
    if (tel.kind === 'ring' || tel.kind === 'cone' || tel.kind === 'meteor') {
      this.breakPlatformsNear(
        tel.x,
        tel.kind === 'meteor' ? this.map.groundY - 90 : tel.y,
        tel.kind === 'meteor' ? tel.radius + 35 : tel.radius * 0.85,
        boss
      );
    }

    const isFullWidthLine = tel.w >= this.map.worldWidth * 0.75;
    for (const r of reds) {
      let hit = false;
      if (tel.kind === 'cone') {
        hit = Math.abs(r.x - tel.x) <= tel.w * 0.54 && Math.abs((r.y - 44) - tel.y) <= tel.h * 0.65;
      } else if (tel.kind === 'ring') {
        hit = Math.hypot(r.x - tel.x, (r.y - 44) - tel.y) <= tel.radius;
      } else if (tel.kind === 'line') {
        hit = isFullWidthLine
          ? Math.abs((r.y - 44) - tel.y) <= tel.h * 0.56
          : Math.abs(r.x - tel.x) <= tel.w * 0.55 && Math.abs((r.y - 44) - tel.y) <= tel.h * 0.56;
      } else if (tel.kind === 'meteor') {
        hit = Math.abs(r.x - tel.x) <= tel.radius && r.y >= this.map.groundY - 245;
      }
      if (hit) {
        const kbDir = r.x >= boss.x ? 1 : -1;
        this.applyDamage(
          boss,
          r,
          tel.damage,
          `boss_${tel.kind}`,
          'chaos',
          kbDir * Math.abs(tel.knockbackX),
          tel.knockbackY,
          boss.bossPhase >= 3,
          tel.stunDuration,
          true
        );
        this.applyBossDebuffs(r, debuffs);
      }
    }
  }

  private buildRaidHudState(): RaidHudState | null {
    if (!this.isBossFight) return null;
    const boss = this.fighters.find((f) => f.def.id === RAID_BOSS_ID);
    if (!boss) return null;
    const pMeta = RAID_BALANCE.PHASES.find((p) => p.phase === boss.bossPhase) || RAID_BALANCE.PHASES[0];
    const aggroTarget = this.getRaidAggroTarget(boss);
    const firstTel = this.raidTelegraphs[0] || null;
    const pillarTel = this.raidTelegraphs.find((t) => t.kind === 'pillars');
    const markTel = this.raidTelegraphs.find((t) => t.kind === 'mark');
    const markedFighter =
      typeof markTel?.targetIndex === 'number' ? this.fighters[markTel.targetIndex] : null;
    return {
      isRaidOrBoss: true,
      isCoopRaid: this.isRaidCoop,
      phase: boss.bossPhase,
      phaseName: pMeta.name,
      phaseColor: pMeta.color,
      enrageRemaining: Math.ceil(this.raidEnrageRemaining),
      isEnraged: this.raidBossEnraged,
      aggroTargetIndex: aggroTarget.index,
      aggroTargetName: aggroTarget.playerName || aggroTarget.def.name,
      activeTelegraph: firstTel
        ? {
            id: firstTel.id,
            label: firstTel.label,
            color: firstTel.color,
            remaining: Math.round(firstTel.remaining * 10) / 10,
            duration: firstTel.duration,
          }
        : null,
      pillarsRemaining: this.raidPillars.filter((p) => p.hp > 0).length,
      pillarCountdown: pillarTel ? Math.ceil(pillarTel.remaining) : 0,
      markedTargetIndex: markTel?.targetIndex ?? -1,
      markedTargetName: markedFighter ? markedFighter.playerName || markedFighter.def.name : null,
      markedCountdown: markTel ? Math.ceil(markTel.remaining) : 0,
      downedCount: this.fighters.filter((f) => f.team === 0 && f.isDowned).length,
      revivesRemaining: this.raidRevivesRemaining,
      teamDeaths: this.raidTeamDeaths,
      coopPlayerCount: this.isRaidCoop ? this.raidCoopPlayerCount : undefined,
      coopDifficultyMult: this.isRaidCoop
        ? RAID_BALANCE.COOP_HP_SCALE_BY_PLAYERS[this.raidCoopPlayerCount] ?? this.raidCoopPlayerCount
        : undefined,
    };
  }

  private emitHud(): void {
    if (this.isHeadless) return;
    this.onHudUpdate(this.buildHudSnapshot());
  }

  private render(): void {
    if (!this.ctx || !this.canvas || !this.renderer) return;
    // Apply decaying netcode visual correction offsets purely during render so physics coords stay exact
    let savedPositions: Array<{ idx: number; x: number; y: number }> | null = null;
    if (this.isOnlineGuest) {
      for (let i = 0; i < this.fighters.length; i++) {
        const off = this.netcode.getOffset(i);
        if (off.dx !== 0 || off.dy !== 0) {
          if (!savedPositions) savedPositions = [];
          const f = this.fighters[i];
          savedPositions.push({ idx: i, x: f.x, y: f.y });
          f.x += off.dx;
          f.y += off.dy;
        }
      }
    }
    this.renderer.renderBattle(
      this.ctx,
      this.canvas.width,
      this.canvas.height,
      this.globalTime,
      this.map,
      this.camera,
      this.isTowerMonsterFloor
        ? this.fighters.filter((f) => f.team === 0 || f.hp > 0)
        : this.fighters,
      this.pool,
      this.zones,
      this.minions,
      this.weather,
      this.screenFlashAlpha,
      this.screenFlashColor,
      this.settings.graphicsQuality,
      this.config.mode === 'practice'
        ? 'DUMMY'
        : this.config.mode === 'boss' || this.isRaidCoop
          ? 'BOSS'
          : this.config.mode === 'local_1v1' || this.isOnlineHost || this.isOnlineGuest
            ? 'P2'
            : 'BOT',
      this.platformBrokenTimers,
      this.vineStates,
      this.rageCutin,
      this.raidTelegraphs,
      this.raidPillars,
      this.raidMarkedTargetIndex,
      this.finisherFx,
      this.config.mode === 'practice' && this.trainingOptions.showHitboxes
    );
    if (savedPositions) {
      for (const s of savedPositions) {
        this.fighters[s.idx].x = s.x;
        this.fighters[s.idx].y = s.y;
      }
    }
  }
}
