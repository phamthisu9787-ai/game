import { BotController } from './ai';
import { soundEngine } from './audio';
import { DynamicCamera } from './camera';
import { CHARACTERS, getCharacterById } from './characters';
import { FighterEntity } from './fighterModel';
import { InputManager, PlayerInputState } from './input';
import { getMapById } from './maps';
import { getCounterRelation } from './matchups';
import { GroundZone, MinionEntity, ParticlePool, PoolCombatEvent, Projectile } from './particles';
import { GameRenderer } from './renderer';
import { ACHIEVEMENTS, getAccessoryBonusScale, getAccessoryById } from './shopData';
import {
  BotDifficulty,
  CharacterDef,
  ControlAction,
  ElementType,
  GameMode,
  GameSettings,
  HudSnapshot,
  MapDef,
  MatchConfig,
  MatchResult,
  NetBattleSnapshot,
  NetCombatEvent,
  NetFighterState,
  RageCutinState,
  RemoteInputFlags,
  RemoteInputPacket,
  SaveData,
  WeatherType,
} from './types';
import { getElementWeatherMultiplier, WEATHER_CATALOG } from './weather';

export class GameEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private config: MatchConfig;
  private settings: GameSettings;
  private saveData: SaveData;

  private map: MapDef;
  private camera = new DynamicCamera();
  private pool = new ParticlePool(440);
  private renderer = new GameRenderer();
  private input: InputManager;
  private botAi = new BotController();
  private demoAiP1 = new BotController();
  private isDemo = false;
  private isOnlineHost = false;
  private isOnlineGuest = false;
  private pendingNetEvents: NetCombatEvent[] = [];
  private netEventSeq = 0;
  private netSnapshotTick = 0;
  private lastAppliedSnapshotTick = -1;
  private lastAppliedEventSeq = 0;
  private guestFighterTargets: [{ x: number; y: number }, { x: number; y: number }] = [
    { x: 0, y: 0 },
    { x: 0, y: 0 },
  ];

  private fighters: [FighterEntity, FighterEntity];
  private zones: GroundZone[] = [];
  private minions: MinionEntity[] = [];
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
  private paused = false;

  // Game Mode State (KOTH / Survival / Random Chaos)
  private kothZone: {
    x: number;
    y: number;
    radius: number;
    owner: -1 | 0 | 1;
    contested: boolean;
    progress: [number, number];
    relocateTimer: number;
  } | null = null;
  private survivalWave = 1;
  private chaosModifier: {
    id: string;
    name: string;
    gravityMult: number;
    speedMult: number;
    critBonus: number;
    cdrRate: number;
    dmgMult: number;
    meteors: boolean;
  } | null = null;
  private chaosRotateTimer = 12;
  private chaosMeteorTimer = 2.5;
  private p1MinHpPct = 1;

  private hitStopTimer = 0;
  private rageCutin: RageCutinState | null = null;
  private screenFlashAlpha = 0;
  private screenFlashColor = '#FFFFFF';
  private globalTime = 0;
  private uidCounter = 0;
  private skillCastSeq = 0;

  // Skill Canvas Preview state
  private isSkillPreview = false;
  private previewMode: 'passive' | 'skill' | 'rage' = 'skill';
  private previewCharId = 'doraemon';
  private previewSlot: 0 | 1 | 2 = 0;
  private previewRage = false;
  private previewLoopTimer = 0;
  private previewPhaseTriggered = false;
  private compactMobileView = false;

  private rafId: number | null = null;
  private destroyed = false;
  private lastTimestamp = 0;
  private hudEmitAccum = 0;

  private onHudUpdate: (hud: HudSnapshot) => void;
  private onMatchComplete: (result: MatchResult) => void;
  private onSpendCoin?: (amount: number) => void;

  private nextUid(prefix: string): string {
    return `${prefix}_${++this.uidCounter}`;
  }

  constructor(
    canvas: HTMLCanvasElement,
    config: MatchConfig,
    settings: GameSettings,
    saveData: SaveData,
    onHudUpdate: (hud: HudSnapshot) => void,
    onMatchComplete: (result: MatchResult) => void,
    onSpendCoin?: (amount: number) => void,
    isDemo = false
  ) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas 2D context unavailable');
    this.ctx = context;

    this.config = config;
    this.settings = settings;
    this.saveData = saveData;
    this.onHudUpdate = onHudUpdate;
    this.onMatchComplete = onMatchComplete;
    this.onSpendCoin = onSpendCoin;
    this.isDemo = isDemo;
    this.isOnlineHost = config.mode === 'online_host' && !isDemo;
    this.isOnlineGuest = (config.mode === 'online_guest' || config.mode === 'online_spectator') && !isDemo;

    this.map = getMapById(config.mapId);
    this.input = new InputManager(settings.p1Keys, settings.p2Keys);

    if (this.isOnlineHost) {
      this.pool.onEvent = (ev) => this.pushNetEvent(ev);
      this.input.setRemoteInput(1, {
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
        },
      });
    }

    this.weather = this.pickWeather(config.weather);
    this.timeRemaining = config.roundTime === 0 ? -1 : config.roundTime;

    const p1Def = getCharacterById(config.p1CharacterId);
    const p2Def = getCharacterById(config.p2CharacterId);

    this.fighters = [
      this.createFighter(0, p1Def, config.p1Accessories, this.map.worldWidth * 0.36),
      this.createFighter(1, p2Def, config.p2Accessories, this.map.worldWidth * 0.64),
    ];
    this.fighters[1].facing = -1;
    this.guestFighterTargets = [
      { x: this.fighters[0].x, y: this.fighters[0].y },
      { x: this.fighters[1].x, y: this.fighters[1].y },
    ];

    this.initModeForRound();
    this.resetStageHazards();
    this.camera.reset(this.map.worldWidth, this.map.groundY);
  }

  private resetStageHazards(): void {
    this.platformBrokenTimers = this.map.platforms.map(() => 0);
    this.vineStates = (this.map.vines || []).map(() => ({ angle: 0, angularVel: 0 }));
    this.volcanoMagmaTimer = 2.5;
  }

  private breakPlatformsNear(x: number, y: number, radius: number, breaker?: FighterEntity): void {
    let brokeAny = false;
    for (let i = 0; i < this.map.platforms.length; i++) {
      if ((this.platformBrokenTimers[i] || 0) > 0) continue;
      const plat = this.map.platforms[i];
      const closestX = Math.max(plat.x, Math.min(x, plat.x + plat.w));
      const closestY = Math.max(plat.y, Math.min(y, plat.y + plat.h));
      const dist = Math.hypot(x - closestX, y - closestY);
      if (dist <= radius) {
        this.platformBrokenTimers[i] = 10.0;
        brokeAny = true;
        if (breaker) breaker.platformsBroken += 1;
        const cx = plat.x + plat.w * 0.5;
        const cy = plat.y + plat.h * 0.5;
        for (let s = 0; s < 3; s++) {
          const sx = plat.x + ((s + 0.5) / 3) * plat.w;
          this.pool.spawnBurst(sx, cy, 8, plat.isMetallic ? '#94A3B8' : this.map.groundTrim, 90, 290, 4, 9, 0.55, this.settings.graphicsQuality, 'shard', 520);
        }
        this.pool.spawnFloatingText(cx, plat.y - 18, 'PHÁ PLATFORM (10s)!', '#E879F9', true, 1.05);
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
      if (x >= plat.x - 8 && x <= plat.x + plat.w + 8 && refY <= plat.y + 22 && plat.y < bestY) {
        bestY = plat.y;
      }
    }
    return bestY;
  }

  private getRuleMode(): GameMode {
    if (this.isOnlineHost || this.isOnlineGuest) {
      if (this.config.onlineVariant === 'koth') return 'koth';
      if (this.config.onlineVariant === 'random_chaos') return 'random_chaos';
      if (this.config.onlineVariant === 'sudden_death') return 'sudden_death';
      return 'local_1v1';
    }
    return this.config.mode;
  }

  private pushNetEvent(ev: PoolCombatEvent): void {
    this.pendingNetEvents.push({ seq: ++this.netEventSeq, ...ev } as NetCombatEvent);
    if (this.pendingNetEvents.length > 140) {
      this.pendingNetEvents.splice(0, this.pendingNetEvents.length - 140);
    }
  }

  private playSfx(type: Parameters<typeof soundEngine.playSfx>[0]): void {
    if (!this.isDemo) {
      soundEngine.playSfx(type);
      if (this.isOnlineHost) {
        this.pushNetEvent({ kind: 'sfx', sound: type });
      }
    }
  }

  private triggerShake(intensity: number, duration: number): void {
    if (this.settings.cameraShake) {
      this.camera.addShake(intensity, duration);
    }
    if (this.isOnlineHost) {
      this.pushNetEvent({ kind: 'shake', intensity, duration });
    }
  }

  private triggerFlash(color: string, alpha: number): void {
    if (this.settings.screenFlash) {
      this.screenFlashColor = color;
      this.screenFlashAlpha = alpha;
    }
    if (this.isOnlineHost) {
      this.pushNetEvent({ kind: 'flash', color, alpha });
    }
  }

  private initModeForRound(): void {
    const ruleMode = this.getRuleMode();
    if (ruleMode === 'koth') {
      this.kothZone = {
        x: this.map.worldWidth * 0.5,
        y: this.map.groundY,
        radius: 120,
        owner: -1,
        contested: false,
        progress: [0, 0],
        relocateTimer: 18,
      };
    } else {
      this.kothZone = null;
    }

    if (ruleMode === 'sudden_death') {
      for (const f of this.fighters) {
        f.hp = Math.max(1, Math.round(f.maxHp * 0.45));
        f.delayedHp = f.hp;
      }
    }

    if (ruleMode === 'random_chaos') {
      this.rollChaosModifier(false);
    } else {
      this.chaosModifier = null;
    }
  }

  private rollChaosModifier(announce = true): void {
    const mods = [
      { id: 'low_grav', name: 'Trọng Lực Thấp', gravityMult: 0.55, speedMult: 1, critBonus: 0, cdrRate: 1, dmgMult: 1, meteors: false },
      { id: 'hyper_spd', name: 'Siêu Tốc Độ', gravityMult: 1, speedMult: 1.45, critBonus: 0, cdrRate: 1, dmgMult: 1, meteors: false },
      { id: 'super_crit', name: 'Bão Chí Mạng (+45%)', gravityMult: 1, speedMult: 1, critBonus: 0.45, cdrRate: 1, dmgMult: 1, meteors: false },
      { id: 'fast_cd', name: 'Hồi Chiêu 2.2x', gravityMult: 1, speedMult: 1, critBonus: 0, cdrRate: 2.2, dmgMult: 1, meteors: false },
      { id: 'meteors', name: 'Mưa Thiên Thạch', gravityMult: 1, speedMult: 1, critBonus: 0, cdrRate: 1, dmgMult: 1, meteors: true },
      { id: 'glass_cannon', name: 'Sát Thương +45%', gravityMult: 1, speedMult: 1, critBonus: 0, cdrRate: 1, dmgMult: 1.45, meteors: false },
    ];
    const pool = mods.filter((m) => m.id !== this.chaosModifier?.id);
    this.chaosModifier = pool[Math.floor(Math.random() * pool.length)] || mods[0];
    this.chaosRotateTimer = 12;
    this.chaosMeteorTimer = 2.2;
    if (announce && this.chaosModifier) {
      this.pool.spawnFloatingText(
        this.camera.x,
        this.camera.y - 120,
        `CHAOS: ${this.chaosModifier.name}!`,
        '#E879F9',
        true,
        1.25
      );
    }
  }

  private pickWeather(choice: WeatherType | 'random'): WeatherType {
    if (choice !== 'random') return choice;
    const pool = this.map.allowedWeathers;
    return pool[Math.floor(Math.random() * pool.length)] || 'sunny';
  }

  private createFighter(
    index: 0 | 1,
    def: CharacterDef,
    accessoryIds: string[],
    startX: number
  ): FighterEntity {
    let dmgMult = 1;
    let spdMult = 1;
    let defMult = 1;
    let hpMult = 1;
    let critAdd = 0;
    let cdr = 1;
    let rageMult = 1;
    let resist = 1;

    const levelsMap = this.config.accessoryLevels || this.saveData.accessoryLevels || {};
    for (const accId of accessoryIds) {
      const acc = getAccessoryById(accId);
      if (!acc) continue;
      const lvl = Math.max(1, Math.min(10, Math.floor(Number(levelsMap[accId]) || 1)));
      const scale = getAccessoryBonusScale(lvl);
      if (acc.bonuses.damagePct) dmgMult += acc.bonuses.damagePct * scale;
      if (acc.bonuses.speedPct) spdMult += acc.bonuses.speedPct * scale;
      if (acc.bonuses.defensePct) defMult += acc.bonuses.defensePct * scale;
      if (acc.bonuses.hpPct) hpMult += acc.bonuses.hpPct * scale;
      if (acc.bonuses.critRatePct) critAdd += acc.bonuses.critRatePct * scale;
      if (acc.bonuses.cooldownReductionPct) cdr -= acc.bonuses.cooldownReductionPct * scale;
      if (acc.bonuses.rageGainPct) rageMult += acc.bonuses.rageGainPct * scale;
      if (acc.bonuses.statusResistPct) resist -= acc.bonuses.statusResistPct * scale;
    }

    if (def.id === 'chronos') {
      cdr -= 0.15;
    }

    const clampedCdr = Math.max(0.5, cdr);
    const maxHp = Math.round(def.stats.hp * hpMult);
    const maxCds: [number, number, number] = [
      Number((def.skills[0].cooldown * clampedCdr).toFixed(2)),
      Number((def.skills[1].cooldown * clampedCdr).toFixed(2)),
      Number((def.skills[2].cooldown * clampedCdr).toFixed(2)),
    ];

    return {
      index,
      def,
      x: startX,
      y: this.map.groundY,
      vx: 0,
      vy: 0,
      width: 50,
      height: 88,
      facing: index === 0 ? 1 : -1,
      grounded: true,
      dropThroughTimer: 0,
      maxHp,
      hp: maxHp,
      delayedHp: maxHp,
      baseDamage: def.stats.damage * dmgMult,
      baseDefense: def.stats.defense * defMult,
      baseSpeed: def.stats.speed * spdMult,
      critRate: Math.min(0.75, def.stats.critRate + critAdd),
      jumpForce: def.stats.jumpForce,
      weight: def.stats.weight,
      cdrFactor: clampedCdr,
      rageGainFactor: rageMult,
      statusResistFactor: Math.max(0.3, resist),
      rage: 0,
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
      freezeTimer: 0,
      timeStopTimer: 0,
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
      buffs: [],
    };
  }

  public start(): void {
    this.destroyed = false;
    if (!this.isDemo) {
      window.addEventListener('keydown', this.input.handleKeyDown);
      window.addEventListener('keyup', this.input.handleKeyUp);
      window.addEventListener('blur', this.handleWindowBlur);
      soundEngine.playMusic('battle');
    }
    this.emitHud();
    this.lastTimestamp = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  public stepDemo(dt: number, w: number, h: number): HudSnapshot {
    const tw = Math.max(320, w);
    const th = Math.max(240, h);
    if (this.canvas.width !== tw) this.canvas.width = tw;
    if (this.canvas.height !== th) this.canvas.height = th;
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
    this.previewLoopTimer = mode === 'rage' ? 3.9 : mode === 'passive' ? 3.3 : 2.9;

    this.map = getMapById('colosseum');
    this.weather = charId === 'volt' && mode === 'passive' ? 'rain' : 'sunny';
    this.currentRound = 1;
    this.timeRemaining = -1;
    this.roundIntroTimer = 0;
    this.roundEndTimer = 0;
    this.rageCutin = null;
    this.isMatchOver = false;
    this.kothZone = null;
    this.chaosModifier = null;
    this.zones = [];
    this.minions = [];
    this.pool.clearAll();
    this.hitStopTimer = 0;
    this.screenFlashAlpha = 0;

    const p1Def = getCharacterById(charId);
    const dummyId =
      charId === 'volt' && mode === 'passive'
        ? 'doraemon'
        : charId === 'baoc'
          ? 'titan'
          : 'baoc';
    const p2Def = getCharacterById(dummyId);

    const p1X = this.map.worldWidth * 0.42;
    const isCloseSkill =
      mode === 'passive' ||
      (charId === 'steve' && slot === 1) ||
      (charId === 'bo_chien_binh' && slot === 2) ||
      (charId === 'pyra' && slot === 2) ||
      (charId === 'titan' && (slot === 0 || slot === 2)) ||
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
      (this.previewCharId === 'kensei' && this.previewSlot === 2) ||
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
        p1.milkCharge = 4.2;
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
        p1.hp = Math.round(p1.maxHp * 0.6);
        p1.delayedHp = p1.hp;
        p1.lastHitTakenTime = this.globalTime - 4.2;
        this.pool.spawnFloatingText(p1.x, p1.y - 102, 'HỒI PHỤC THÁNH NỮ!', '#34D399', true, 1.1);
        break;
      }
      case 'graviton': {
        p1.vy = -p1.jumpForce;
        p1.vx = 180;
        p1.grounded = false;
        this.pool.spawnFloatingText(p1.x, p1.y - 102, 'TRỌNG LỰC NHẸ & NHẢY ĐÔI!', '#A855F7', true, 1.05);
        break;
      }
      case 'mit_to_bit': {
        this.dispatchCharacterSkill(p1, p2, 'mit_to_bit', 1, 1.0, ++this.skillCastSeq);
        p2.x = p1.x - 160;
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
    this.dispatchCharacterSkill(p1, p2, this.previewCharId, 0, 1.0, ++this.skillCastSeq);
  }

  public stepSkillPreview(dt: number, w: number, h: number): void {
    if (!this.isSkillPreview) return;
    const tw = Math.max(320, w);
    const th = Math.max(240, h);
    if (this.canvas.width !== tw) this.canvas.width = tw;
    if (this.canvas.height !== th) this.canvas.height = th;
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
      } else if (this.previewCharId === 'mit_to_bit' && !this.previewPhaseTriggered && this.previewLoopTimer < 2.2) {
        this.previewPhaseTriggered = true;
        this.applyDamage(p2, p1, 40, 'basic', 'physical', 120, -40, false, 0, false);
      }
    } else if (this.previewMode === 'rage') {
      if (this.previewCharId === 'gojo' && p2.hp > 0) {
        p1Inp.right = p1.x < p2.x - 10;
        p1Inp.left = p1.x > p2.x + 10;
      } else if (this.previewCharId === 'sukuna' && !this.previewPhaseTriggered && this.previewLoopTimer < 1.3) {
        this.previewPhaseTriggered = true;
        this.dispatchCharacterSkill(p1, p2, 'sukuna', 1, 1.0, ++this.skillCastSeq);
      }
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
    window.removeEventListener('keydown', this.input.handleKeyDown);
    window.removeEventListener('keyup', this.input.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
  }

  private handleWindowBlur = (): void => {
    this.input.clearKeys();
  };

  public setPaused(p: boolean): void {
    this.paused = p;
    if (p) this.input.clearKeys();
  }

  public updateSettings(newSettings: GameSettings): void {
    this.settings = newSettings;
    this.input.updateBindings(newSettings.p1Keys, newSettings.p2Keys);
  }

  public setVirtualInput(player: 0 | 1, action: ControlAction, pressed: boolean): void {
    this.input.setVirtualAction(player, action, pressed);
  }

  public setCompactMobileView(enabled: boolean): void {
    this.compactMobileView = enabled;
  }

  private loop = (timestamp: number): void => {
    if (this.destroyed) return;
    const rawDt = (timestamp - this.lastTimestamp) / 1000;
    this.lastTimestamp = timestamp;
    const dt = Number.isFinite(rawDt) ? Math.min(0.05, Math.max(0.001, rawDt)) : 0.016;

    try {
      if (!this.paused) {
        this.update(dt);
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
    this.input.setRemoteInput(1, packet);
  }

  public exportLocalInput(): {
    actions: RemoteInputFlags;
    doubleTapDashDir: -1 | 0 | 1;
  } {
    return this.input.exportLocalActions(0);
  }

  public applyAuthoritativeMatchResult(result: MatchResult): void {
    if (!this.isOnlineGuest || this.isMatchOver) return;
    this.isMatchOver = true;
    const isGuestWinner = result.winner === 'p2';
    soundEngine.playMusic('none');
    if (result.winner !== 'draw') {
      const cheer = this.config.mode === 'online_spectator' || isGuestWinner;
      soundEngine.playSfx(cheer ? 'victory' : 'defeat');
    }
    this.emitHud();
    this.onMatchComplete(result);
  }

  public exportNetSnapshot(): NetBattleSnapshot {
    const serializeFighter = (f: FighterEntity): NetFighterState => ({
      index: f.index,
      id: f.def.id,
      x: Math.round(f.x * 10) / 10,
      y: Math.round(f.y * 10) / 10,
      vx: Math.round(f.vx),
      vy: Math.round(f.vy),
      facing: f.facing,
      grounded: f.grounded,
      hp: f.hp,
      maxHp: f.maxHp,
      delayedHp: f.delayedHp,
      rage: Math.round(f.rage * 10) / 10,
      isRageActive: f.isRageActive,
      rageRemaining: f.rageRemaining,
      animState: f.animState,
      animTime: f.animTime,
      actionLockTimer: f.actionLockTimer,
      hitFlashTimer: f.hitFlashTimer,
      squashX: f.squashX,
      squashY: f.squashY,
      attackStep: f.attackStep,
      activeHitbox: {
        active: f.activeHitbox.active,
        offsetX: f.activeHitbox.offsetX,
        offsetY: f.activeHitbox.offsetY,
        w: f.activeHitbox.w,
        h: f.activeHitbox.h,
        skillId: f.activeHitbox.skillId,
        isHeavy: f.activeHitbox.isHeavy,
      },
      skillCooldowns: [...f.skillCooldowns] as [number, number, number],
      skillMaxCooldowns: [...f.skillMaxCooldowns] as [number, number, number],
      dashCooldown: f.dashCooldown,
      comboCount: f.comboCount,
      comboMultiplier: f.comboMultiplier,
      isBlocking: f.isBlocking,
      invulnTimer: f.invulnTimer,
      stunTimer: f.stunTimer,
      rootTimer: f.rootTimer,
      slowTimer: f.slowTimer,
      burnTimer: f.burnTimer,
      freezeTimer: f.freezeTimer,
      timeStopTimer: f.timeStopTimer,
      tankerTimer: f.tankerTimer,
      reflectTimer: f.reflectTimer,
      parryTimer: f.parryTimer,
      invisTimer: f.invisTimer,
      infinityTimer: f.infinityTimer,
      sukunaCounterTimer: f.sukunaCounterTimer,
      sukunaBarrageKind: f.sukunaBarrageKind,
      megumiShadowTimer: f.megumiShadowTimer,
      attachedVineId: f.attachedVineId,
      vineAngle: f.vineAngle,
      lmsTimer: f.lmsTimer,
      chiliTimer: f.chiliTimer,
      rollingTimer: f.rollingTimer,
      milkCharge: f.milkCharge,
      activeBeam: f.activeBeam
        ? {
            timer: f.activeBeam.timer,
            maxTimer: f.activeBeam.maxTimer,
            dir: f.activeBeam.dir,
            length: f.activeBeam.length,
            thickness: f.activeBeam.thickness,
            color: f.activeBeam.color,
          }
        : null,
      copiedSkillName: f.copiedSkill ? f.copiedSkill.name : null,
      copyReadySkills: f.copyableSkills.map((s) => s.name),
      copyLockedThisRound: f.copyLockedThisRound,
      adaptedSkillNames: Array.from(f.adaptedSkills).map(
        (id) => this.fighters[1 - f.index].def.skills.find((s) => s.id === id)?.name || id
      ),
      roundsWon: f.roundsWon,
      damageDealt: f.damageDealt,
      maxCombo: f.maxCombo,
      critsLanded: f.critsLanded,
      kills: f.kills,
      skillsUsed: f.skillsUsed,
      buffs: f.buffs,
    });

    const events = this.pendingNetEvents.splice(0, this.pendingNetEvents.length);

    return {
      tick: ++this.netSnapshotTick,
      globalTime: this.globalTime,
      roundIntroTimer: this.roundIntroTimer,
      roundEndTimer: this.roundEndTimer,
      currentRound: this.currentRound,
      totalRounds: this.config.totalRounds,
      timeRemaining: this.timeRemaining,
      weather: this.weather,
      isMatchOver: this.isMatchOver,
      rageCutin: this.rageCutin ? { ...this.rageCutin } : null,
      fighters: [serializeFighter(this.fighters[0]), serializeFighter(this.fighters[1])],
      projectiles: this.pool.projectiles
        .filter((pr) => pr.active)
        .map((pr) => ({
          id: pr.id,
          ownerIndex: pr.ownerIndex,
          kind: pr.kind,
          x: Math.round(pr.x * 10) / 10,
          y: Math.round(pr.y * 10) / 10,
          vx: Math.round(pr.vx),
          vy: Math.round(pr.vy),
          radius: pr.radius,
          color: pr.color,
          angle: pr.angle,
        })),
      zones: this.zones.map((z) => ({
        id: z.id,
        ownerIndex: z.ownerIndex,
        kind: z.kind,
        x: Math.round(z.x * 10) / 10,
        y: Math.round(z.y * 10) / 10,
        radius: z.radius,
        life: z.life,
        maxLife: z.maxLife,
        color: z.color,
      })),
      minions: this.minions.map((m) => ({
        id: m.id,
        ownerIndex: m.ownerIndex,
        kind: m.kind,
        x: Math.round(m.x * 10) / 10,
        y: Math.round(m.y * 10) / 10,
        hp: m.hp,
        maxHp: m.maxHp,
        facing: m.facing,
        color: m.color,
        stunTimer: m.stunTimer,
        rootTimer: m.rootTimer,
        burnTimer: m.burnTimer,
        freezeTimer: m.freezeTimer,
        timeStopTimer: m.timeStopTimer,
        hitFlashTimer: m.hitFlashTimer,
        squashX: m.squashX,
        squashY: m.squashY,
      })),
      kothZone: this.kothZone
        ? {
            x: this.kothZone.x,
            y: this.kothZone.y,
            radius: this.kothZone.radius,
            owner: this.kothZone.owner,
            contested: this.kothZone.contested,
            progress: [...this.kothZone.progress] as [number, number],
          }
        : null,
      chaosModifierName: this.chaosModifier ? this.chaosModifier.name : null,
      brokenPlatforms: [...this.platformBrokenTimers],
      vineAngles: this.vineStates.map((v) => Math.round(v.angle * 1000) / 1000),
      events,
    };
  }

  public applyNetSnapshot(snapshot: NetBattleSnapshot): void {
    if (!this.isOnlineGuest) return;
    if (snapshot.tick <= this.lastAppliedSnapshotTick) return;
    this.lastAppliedSnapshotTick = snapshot.tick;

    this.currentRound = snapshot.currentRound;
    this.timeRemaining = snapshot.timeRemaining;
    this.weather = snapshot.weather;
    this.roundIntroTimer = snapshot.roundIntroTimer;
    this.roundEndTimer = snapshot.roundEndTimer;
    this.isMatchOver = snapshot.isMatchOver;
    this.rageCutin = snapshot.rageCutin ? { ...snapshot.rageCutin } : null;

    for (let i = 0; i < 2; i++) {
      const nf = snapshot.fighters[i];
      const f = this.fighters[i];
      const dist = Math.hypot(nf.x - f.x, nf.y - f.y);
      this.guestFighterTargets[i] = { x: nf.x, y: nf.y };
      if (dist > 220) {
        f.x = nf.x;
        f.y = nf.y;
      }
      f.vx = nf.vx;
      f.vy = nf.vy;
      f.facing = nf.facing;
      f.grounded = nf.grounded;
      f.hp = nf.hp;
      f.maxHp = nf.maxHp;
      f.delayedHp = nf.delayedHp;
      f.rage = nf.rage;
      f.isRageActive = nf.isRageActive;
      f.rageRemaining = nf.rageRemaining;
      f.animState = nf.animState;
      f.animTime = nf.animTime;
      f.actionLockTimer = nf.actionLockTimer;
      f.hitFlashTimer = nf.hitFlashTimer;
      f.squashX = nf.squashX;
      f.squashY = nf.squashY;
      f.attackStep = nf.attackStep;
      f.activeHitbox = {
        ...f.activeHitbox,
        active: nf.activeHitbox.active,
        offsetX: nf.activeHitbox.offsetX,
        offsetY: nf.activeHitbox.offsetY,
        w: nf.activeHitbox.w,
        h: nf.activeHitbox.h,
        skillId: nf.activeHitbox.skillId,
        isHeavy: nf.activeHitbox.isHeavy,
      };
      f.skillCooldowns = [...nf.skillCooldowns] as [number, number, number];
      f.skillMaxCooldowns = [...nf.skillMaxCooldowns] as [number, number, number];
      f.dashCooldown = nf.dashCooldown;
      f.comboCount = nf.comboCount;
      f.comboMultiplier = nf.comboMultiplier;
      f.isBlocking = nf.isBlocking;
      f.invulnTimer = nf.invulnTimer;
      f.stunTimer = nf.stunTimer;
      f.rootTimer = nf.rootTimer;
      f.slowTimer = nf.slowTimer;
      f.burnTimer = nf.burnTimer;
      f.freezeTimer = nf.freezeTimer;
      f.timeStopTimer = nf.timeStopTimer;
      f.tankerTimer = nf.tankerTimer;
      f.reflectTimer = nf.reflectTimer;
      f.parryTimer = nf.parryTimer;
      f.invisTimer = nf.invisTimer;
      f.infinityTimer = nf.infinityTimer || 0;
      f.sukunaCounterTimer = nf.sukunaCounterTimer || 0;
      f.sukunaBarrageKind = (nf.sukunaBarrageKind as FighterEntity['sukunaBarrageKind']) || null;
      f.megumiShadowTimer = nf.megumiShadowTimer || 0;
      f.attachedVineId = nf.attachedVineId ?? null;
      f.vineAngle = nf.vineAngle || 0;
      f.lmsTimer = nf.lmsTimer;
      f.chiliTimer = nf.chiliTimer;
      f.rollingTimer = nf.rollingTimer;
      f.milkCharge = nf.milkCharge;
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
            skillId: 'bo_milk_beam',
          }
        : null;
      f.copiedSkill = nf.copiedSkillName
        ? { sourceCharId: this.fighters[1 - i].def.id, slot: 0, name: nf.copiedSkillName }
        : null;
      f.copyableSkills = nf.copyReadySkills.map((name, idx) => ({
        sourceCharId: this.fighters[1 - i].def.id,
        slot: (idx % 3) as 0 | 1 | 2,
        name,
        skillId: name,
      }));
      f.copyLockedThisRound = nf.copyLockedThisRound;
      f.adaptedSkills = new Set(nf.adaptedSkillNames);
      f.roundsWon = nf.roundsWon;
      f.damageDealt = nf.damageDealt;
      f.maxCombo = nf.maxCombo;
      f.critsLanded = nf.critsLanded;
      f.kills = nf.kills;
      f.skillsUsed = nf.skillsUsed;
      f.buffs = nf.buffs;
    }

    // Reconstruct active projectiles
    for (let i = 0; i < this.pool.projectiles.length; i++) {
      const pr = this.pool.projectiles[i];
      if (i < snapshot.projectiles.length) {
        const np = snapshot.projectiles[i];
        pr.active = true;
        pr.id = np.id;
        pr.ownerIndex = np.ownerIndex;
        pr.kind = np.kind as Projectile['kind'];
        pr.x = np.x;
        pr.y = np.y;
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
    }));

    // Reconstruct minions
    this.minions = snapshot.minions.map((nm) => ({
      id: nm.id,
      ownerIndex: nm.ownerIndex,
      kind: nm.kind,
      x: nm.x,
      y: nm.y,
      vx: 0,
      vy: 0,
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
    }));

    this.kothZone = snapshot.kothZone
      ? {
          ...snapshot.kothZone,
          relocateTimer: 18,
        }
      : null;

    this.chaosModifier = snapshot.chaosModifierName
      ? {
          id: 'remote',
          name: snapshot.chaosModifierName,
          gravityMult: 1,
          speedMult: 1,
          critBonus: 0,
          cdrRate: 1,
          dmgMult: 1,
          meteors: false,
        }
      : null;

    if (Array.isArray(snapshot.brokenPlatforms)) {
      this.platformBrokenTimers = snapshot.brokenPlatforms;
    }
    if (Array.isArray(snapshot.vineAngles)) {
      this.vineStates = snapshot.vineAngles.map((a) => ({ angle: a, angularVel: 0 }));
    }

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
        if (this.settings.cameraShake) this.camera.addShake(ev.intensity, ev.duration);
      } else if (ev.kind === 'flash') {
        if (this.settings.screenFlash) {
          this.screenFlashColor = ev.color;
          this.screenFlashAlpha = ev.alpha;
        }
      }
    }

    this.emitHud();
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

    const posAlpha = 1 - Math.exp(-24 * dt);
    for (let i = 0; i < 2; i++) {
      const f = this.fighters[i];
      const tgt = this.guestFighterTargets[i];
      f.x += (tgt.x - f.x) * posAlpha;
      f.y += (tgt.y - f.y) * posAlpha;
      f.animTime += dt;
      f.hitFlashTimer = Math.max(0, f.hitFlashTimer - dt);
      f.squashX += (1 - f.squashX) * Math.min(1, dt * 12);
      f.squashY += (1 - f.squashY) * Math.min(1, dt * 12);
      if (f.isRageActive && Math.random() < 0.35) {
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
      if (f.burnTimer > 0 && Math.random() < 0.25) {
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
      this.roundIntroTimer -= dt;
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
      const isKO = this.fighters[0].hp <= 0 || this.fighters[1].hp <= 0;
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

    // Special Mode Mechanics (KOTH & Random Chaos)
    this.updateSpecialModes(dt);

    // Poll Player Inputs
    let p1Input: PlayerInputState;
    if (this.isDemo) {
      p1Input = this.demoAiP1.computeInput(
        dt,
        this.fighters[0],
        this.fighters[1],
        'hard',
        this.map,
        this.zones,
        this.weather,
        this.config.rageEnabled
      );
    } else {
      this.input.poll(dt);
      p1Input = this.input.getPlayerInput(0);
    }

    const aiDiff: BotDifficulty =
      this.config.mode === 'survival'
        ? this.survivalWave >= 6
          ? 'expert'
          : this.survivalWave >= 3 && this.config.botDifficulty !== 'expert'
            ? 'hard'
            : this.config.botDifficulty
        : this.isDemo
          ? 'hard'
          : this.config.botDifficulty;

    const p2Input =
      this.isOnlineHost
        ? this.input.getPlayerInput(1)
        : this.config.mode !== 'local_1v1' || this.isDemo
          ? this.botAi.computeInput(
              dt,
              this.fighters[1],
              this.fighters[0],
              aiDiff,
              this.map,
              this.zones,
              this.weather,
              this.config.rageEnabled
            )
          : this.input.getPlayerInput(1);

    // Update both fighters
    this.updateFighter(dt, this.fighters[0], this.fighters[1], p1Input);
    this.updateFighter(dt, this.fighters[1], this.fighters[0], p2Input);

    // Track minimum P1 HP % for Clutch Comeback achievement
    if (this.fighters[0].hp > 0) {
      this.p1MinHpPct = Math.min(this.p1MinHpPct, this.fighters[0].hp / this.fighters[0].maxHp);
    }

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

    // Check KO or KOTH Capture Victory
    const kothWin =
      this.kothZone &&
      (this.kothZone.progress[0] >= 100 || this.kothZone.progress[1] >= 100);
    if (this.fighters[0].hp <= 0 || this.fighters[1].hp <= 0 || kothWin) {
      this.handleRoundKO();
    }

    // Emit HUD ~20fps for crisp React bars without GC overhead
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.05) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  private updateSpecialModes(dt: number): void {
    if (this.kothZone) {
      const z = this.kothZone;
      z.relocateTimer -= dt;
      if (z.relocateTimer <= 0) {
        z.relocateTimer = 18;
        const spots = [
          this.map.worldWidth * 0.25,
          this.map.worldWidth * 0.5,
          this.map.worldWidth * 0.75,
        ].filter((sx) => Math.abs(sx - z.x) > 80);
        z.x = spots[Math.floor(Math.random() * spots.length)] || this.map.worldWidth * 0.5;
        this.pool.spawnFloatingText(z.x, z.y - 160, 'VÙNG VƯƠNG MIỆN DỊCH CHUYỂN!', '#FACC15', true, 1.15);
      }

      const p1In =
        this.fighters[0].hp > 0 &&
        Math.abs(this.fighters[0].x - z.x) <= z.radius &&
        Math.abs(this.fighters[0].y - z.y) <= 135;
      const p2In =
        this.fighters[1].hp > 0 &&
        Math.abs(this.fighters[1].x - z.x) <= z.radius &&
        Math.abs(this.fighters[1].y - z.y) <= 135;

      if (p1In && p2In) {
        z.contested = true;
      } else if (p1In) {
        z.contested = false;
        z.owner = 0;
        z.progress[0] = Math.min(100, z.progress[0] + dt * 11.5);
      } else if (p2In) {
        z.contested = false;
        z.owner = 1;
        z.progress[1] = Math.min(100, z.progress[1] + dt * 11.5);
      } else {
        z.contested = false;
        z.owner = -1;
      }
    }

    if (this.getRuleMode() === 'random_chaos') {
      this.chaosRotateTimer -= dt;
      if (this.chaosRotateTimer <= 0) {
        this.rollChaosModifier(true);
      }
      if (this.chaosModifier?.meteors) {
        this.chaosMeteorTimer -= dt;
        if (this.chaosMeteorTimer <= 0) {
          this.chaosMeteorTimer = 2.0 + Math.random() * 1.2;
          const strikeX = 160 + Math.random() * (this.map.worldWidth - 320);
          this.zones.push({
            id: this.nextUid('chaos_meteor'),
            ownerIndex: 0,
            kind: 'lightning_warn',
            x: strikeX,
            y: this.map.groundY,
            radius: 62,
            life: 1.0,
            maxLife: 1.0,
            tickTimer: 0,
            damagePerTick: 72,
            color: '#E879F9',
          });
        }
      }
    }
  }

  private updateCamera(dt: number): void {
    this.camera.update(
      dt,
      this.fighters[0].x,
      this.fighters[0].y,
      this.fighters[1].x,
      this.fighters[1].y,
      this.map.worldWidth,
      this.map.worldHeight,
      this.canvas.width,
      this.canvas.height,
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
            ownerIndex: 0,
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
        const target = this.fighters[Math.random() < 0.5 ? 0 : 1];
        const strikeX = Math.max(120, Math.min(this.map.worldWidth - 120, target.x + (Math.random() - 0.5) * 140));
        this.zones.push({
          id: this.nextUid('lwarn'),
          ownerIndex: 0,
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
            this.pool.spawnBurst(
              plat.x + plat.w * 0.5,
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
            this.pool.spawnFloatingText(plat.x + plat.w * 0.5, plat.y - 16, 'PLATFORM HỒI PHỤC!', this.map.accentColor, false, 0.85);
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
            ownerIndex: 0,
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

    // Delayed HP bar smooth drain
    if (f.delayedHp > f.hp) {
      f.delayedHp = Math.max(f.hp, f.delayedHp - 220 * dt);
    } else {
      f.delayedHp = f.hp;
    }

    // Squash & stretch recovery
    f.squashX += (1 - f.squashX) * Math.min(1, dt * 14);
    f.squashY += (1 - f.squashY) * Math.min(1, dt * 14);

    // Skill Cooldowns (Chaos Fast Cooldown scales tick speed)
    const cdrTickMult = this.chaosModifier ? this.chaosModifier.cdrRate : 1;
    for (let i = 0; i < 3; i++) {
      f.skillCooldowns[i] = Math.max(0, f.skillCooldowns[i] - dt * cdrTickMult);
    }

    // Combo & Juggle Timers
    if (f.comboTimer > 0) {
      f.comboTimer -= dt;
      if (f.comboTimer <= 0) {
        f.comboCount = 0;
        f.comboMultiplier = 1;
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
    f.lmsTimer = Math.max(0, f.lmsTimer - dt);
    f.chiliTimer = Math.max(0, f.chiliTimer - dt);
    f.stunTimer = f.def.id === 'steve' ? 0 : Math.max(0, f.stunTimer - dt);
    f.rootTimer = Math.max(0, f.rootTimer - dt);
    f.slowTimer = Math.max(0, f.slowTimer - dt);
    f.freezeTimer = Math.max(0, f.freezeTimer - dt);
    f.timeStopTimer = Math.max(0, f.timeStopTimer - dt);

    // Gojo Passive: Vô Hạ Hạn activates automatically for 10s when HP drops below 10%!
    if (f.def.id === 'gojo' && f.hp > 0 && f.hp < f.maxHp * 0.1 && !f.infinityUsedThisRound) {
      f.infinityUsedThisRound = true;
      f.infinityTimer = 10.0;
      this.playSfx('adapt');
      this.pool.spawnBurst(f.x, f.y - 45, 22, '#38BDF8', 80, 260, 4, 8, 0.55, this.settings.graphicsQuality, 'ring', 0);
      this.pool.spawnFloatingText(f.x, f.y - 110, 'VÔ HẠ HẠN (10s)!', '#38BDF8', true, 1.3);
    }

    // Chronos History Recording
    if (f.def.id === 'chronos') {
      if (f.history.length === 0 || this.globalTime - f.history[f.history.length - 1].t >= 0.2) {
        f.history.push({ t: this.globalTime, x: f.x, y: f.y, hp: f.hp });
        if (f.history.length > 20) f.history.shift();
      }
    }

    // Universal Passive Regen (1 HP/s for all fighters)
    if (f.hp > 0 && f.hp < f.maxHp && f.timeStopTimer <= 0) {
      f.hp = Math.min(f.maxHp, f.hp + dt);
    }

    // Seraphina Passive Regen (if not hit for 4s)
    if (f.def.id === 'seraphina' && this.globalTime - f.lastHitTakenTime >= 4.0 && f.hp > 0 && f.hp < f.maxHp) {
      f.seraphinaRegenAccum += dt * 16;
      if (f.seraphinaRegenAccum >= 1) {
        const heal = Math.floor(f.seraphinaRegenAccum);
        f.seraphinaRegenAccum -= heal;
        f.hp = Math.min(f.maxHp, f.hp + heal);
      }
    }

    // Mahoraga Last Man Standing subtle regen (Megumi Rage = 50% Mahoraga: 9 HP/s)
    if (f.lmsTimer > 0 && f.hp > 0 && f.hp < f.maxHp) {
      f.hp = Math.min(f.maxHp, f.hp + dt * 18);
    } else if (f.def.id === 'megumi' && f.isRageActive && f.hp > 0 && f.hp < f.maxHp) {
      f.hp = Math.min(f.maxHp, f.hp + dt * 9);
    }

    // Burn DoT
    if (f.burnTimer > 0) {
      f.burnTimer -= dt;
      f.hp = Math.max(1, f.hp - f.burnDps * dt);
      if (Math.random() < 0.25 && this.settings.combatEffects) {
        this.pool.spawnParticle(f.x + (Math.random() - 0.5) * 24, f.y - 40, 0, -55, 4, '#F97316', 0.35, 'circle', 0);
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
      if (f.def.id === 'gojo' && f.rageRemaining > 0 && f.hp > 0) {
        if (opp.hp > 0 && opp.def.id !== 'steve') {
          opp.stunTimer = Math.max(opp.stunTimer, Math.min(0.25, f.rageRemaining));
          opp.isBlocking = false;
          opp.activeHitbox.active = false;
          opp.milkCharge = 0;
        }
        for (const m of this.minions) {
          if (m.ownerIndex !== f.index && m.hp > 0) {
            m.stunTimer = Math.max(m.stunTimer || 0, Math.min(0.25, f.rageRemaining));
          }
        }
      }
      if (Math.random() < 0.35 && this.settings.combatEffects) {
        this.pool.spawnParticle(
          f.x + (Math.random() - 0.5) * 32,
          f.y - 20 - Math.random() * 50,
          (Math.random() - 0.5) * 40,
          -90,
          4,
          f.def.id === 'gojo' ? '#A855F7' : f.def.id === 'sukuna' ? '#DC2626' : '#F59E0B',
          0.4,
          'circle',
          0
        );
      }
      if (f.rageRemaining <= 0) {
        f.isRageActive = false;
        f.rage = 0;
        if (f.def.id === 'gojo') {
          if (opp.def.id !== 'steve') opp.stunTimer = 0;
          for (const m of this.minions) {
            if (m.ownerIndex !== f.index) m.stunTimer = 0;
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
        const botBlind = this.config.mode === 'vs_bot' && f.index === 1 && opp.invisTimer > 0;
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

    // Active Beam update (Bò Chiến Binh Milk Beam)
    if (f.activeBeam) {
      f.activeBeam.timer -= dt;
      f.activeBeam.tickAccum += dt;
      if (f.activeBeam.timer <= 0) {
        f.activeBeam = null;
      }
    }

    // BảoC Rolling Attack
    if (f.rollingTimer > 0) {
      f.rollingTimer -= dt;
      f.vx = f.facing * (f.isRageActive ? 740 : 610);
      if (Math.random() < 0.5 && this.settings.combatEffects) {
        this.pool.spawnParticle(f.x, f.y - 16, -f.vx * 0.2, -40, 8, f.isRageActive ? '#EF4444' : '#F97316', 0.3, 'smoke');
      }
    }

    // Time-stop / Freeze / Stun completely disables control
    const incapacitated = f.stunTimer > 0 || f.freezeTimer > 0 || f.timeStopTimer > 0 || f.hp <= 0;
    if (incapacitated) {
      f.isBlocking = false;
      f.attachedVineId = null;
      f.activeHitbox.active = false;
      f.milkCharge = 0;
      f.sukunaBarrageTimer = 0;
      f.sukunaBarrageKind = null;
      if (f.timeStopTimer > 0 || f.freezeTimer > 0) {
        f.vx *= 0.85;
      } else {
        this.applyPhysics(dt, f);
      }
      f.animState = f.hp <= 0 ? 'death' : 'hurt';
      this.refreshBuffList(f);
      return;
    }

    // Active Sukuna multi-hit rush / grab-slash / aerial slam sequence
    if (f.sukunaBarrageTimer > 0 && f.sukunaBarrageKind) {
      this.updateSukunaBarrage(dt, f, opp);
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

    // Rage Activation
    if (this.config.rageEnabled && inp.justPressed.rage && f.rage >= 100 && !f.isRageActive) {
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
        if (f.skillCooldowns[0] <= 0 && !f.activeBeam) {
          if (f.milkCharge >= 4.9) this.fireBoMilkBeam(f);
          else this.executeSkill(f, opp, 0);
        }
        f.milkCharge = 0;
      }
      f.dashTimer -= dt;
      this.applyPhysics(dt, f);
      this.refreshBuffList(f);
      return;
    }

    // Bò Chiến Binh Hold X for 5s Milk Beam mechanic (allows full movement & turning while charging!)
    if (f.def.id === 'bo_chien_binh') {
      const canBeginCharge = !f.isBlocking && f.rollingTimer <= 0 && (f.milkCharge > 0 || f.actionLockTimer <= 0 || f.canCancelToSkill);
      if (f.skillCooldowns[0] <= 0 && !f.activeBeam && inp.skill1 && canBeginCharge) {
        const chargeRate = f.isRageActive ? 2.0 : 1.0;
        f.milkCharge = Math.min(5, f.milkCharge + dt * chargeRate);
        if (f.milkCharge >= 5) {
          this.fireBoMilkBeam(f);
          f.milkCharge = 0;
        }
      } else if (f.milkCharge > 0 && (!inp.skill1 || f.skillCooldowns[0] > 0 || f.activeBeam)) {
        if (f.skillCooldowns[0] <= 0 && !f.activeBeam) {
          if (f.milkCharge >= 4.9) {
            this.fireBoMilkBeam(f);
          } else {
            this.executeSkill(f, opp, 0);
          }
        }
        f.milkCharge = 0;
      }
    }

    // Blocking
    f.isBlocking = inp.block && f.actionLockTimer <= 0 && f.rollingTimer <= 0 && f.milkCharge === 0;

    // Movement (disabled only when locked, rooted, rolling, blocking, or firing active beam)
    const canMove =
      f.actionLockTimer <= 0 &&
      f.rootTimer <= 0 &&
      f.rollingTimer <= 0 &&
      !f.isBlocking &&
      !f.activeBeam;

    let moveSpeed = f.baseSpeed;
    if (f.slowTimer > 0) moveSpeed *= 0.58;
    if (f.isRageActive) moveSpeed *= f.def.id === 'gojo' ? 2.0 : f.def.id === 'megumi' ? 1.1 : 1.15;
    if (f.chiliTimer > 0) moveSpeed *= 1.15;
    if (f.def.id === 'mit_to_bit' && f.invisTimer > 0 && f.isRageActive) moveSpeed *= 1.35;
    if (f.milkCharge > 0) moveSpeed *= 0.72;
    if (this.chaosModifier) moveSpeed *= this.chaosModifier.speedMult;

    const weatherMeta = WEATHER_CATALOG[this.weather];
    const slipFactor = this.config.weatherEffectsEnabled ? weatherMeta.frictionMultiplier : 1.0;

    // Forest Vine Swing Mechanics
    if (this.map.vines && this.map.vines.length > 0) {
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
          const gojoLockedOnVine = f.def.id === 'gojo' && f.isRageActive;
          const wantDetachSkill =
            (!gojoLockedOnVine && (inp.justPressed.skill1 || inp.justPressed.skill2 || inp.justPressed.skill3)) ||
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

      // Jump / Drop through platform
      if (!megumiSubmergedNow) {
        if (inp.down && !f.grounded) {
          f.vy += 400 * dt;
        } else if (inp.down && f.grounded && f.y < this.map.groundY - 5) {
          f.dropThroughTimer = 0.25;
          f.grounded = false;
        }
      }

      if (!megumiSubmergedNow && inp.justPressed.up && f.jumpsUsed < 2) {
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
      f.facing = dashDir as 1 | -1;
      f.dashTimer = 0.16;
      f.dashCooldown = 1.15;
      f.invulnTimer = 0.18;
      if (f.def.id === 'sukuna') {
        f.sukunaDashComboTimer = 0.65;
      }
      f.dashesUsed += 1;
      f.actionLockTimer = 0;
      f.milkCharge = 0;
      f.activeHitbox.active = false;
      f.vx = f.facing * 760;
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

    // Skills (with Skill Cancel support! Gojo locks all 3 skills while Domain Expansion Rage is active)
    const gojoSkillsLocked = f.def.id === 'gojo' && f.isRageActive;
    const canCastSkill =
      !gojoSkillsLocked &&
      (f.actionLockTimer <= 0 || f.canCancelToSkill) &&
      !f.isBlocking &&
      f.rollingTimer <= 0;
    if (canCastSkill) {
      if (f.def.id !== 'bo_chien_binh' && inp.justPressed.skill1 && f.skillCooldowns[0] <= 0) {
        this.executeSkill(f, opp, 0);
      } else if (inp.justPressed.skill2 && f.skillCooldowns[1] <= 0) {
        this.executeSkill(f, opp, 1);
      } else if (inp.justPressed.skill3 && f.skillCooldowns[2] <= 0) {
        this.executeSkill(f, opp, 2);
      }
    }

    // Physics & Ground/Platform Collisions
    this.applyPhysics(dt, f);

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

    const baseGrav = f.def.id === 'graviton' ? 1280 : 1650;
    const juggleGravBoost = 1 + f.juggleHitsTaken * 0.08;
    const chaosGrav = this.chaosModifier ? this.chaosModifier.gravityMult : 1;
    const grav = baseGrav * this.map.gravityScale * juggleGravBoost * chaosGrav;

    f.vy += grav * dt;

    // Wind nudge in air during sandstorm/blizzard
    if (!f.grounded && this.config.weatherEffectsEnabled) {
      f.vx += WEATHER_CATALOG[this.weather].windForceX * 0.35 * dt;
    }

    const prevY = f.y;
    f.x += f.vx * dt;
    f.y += f.vy * dt;

    // World X Bounds & Y ceiling safety
    f.x = Math.max(42, Math.min(this.map.worldWidth - 42, f.x));
    f.y = Math.max(-250, f.y);

    // Platform Collision (one-way top, disabled while shattered for 10s)
    let landed = false;
    if (f.vy >= 0 && f.dropThroughTimer <= 0) {
      for (let pi = 0; pi < this.map.platforms.length; pi++) {
        if ((this.platformBrokenTimers[pi] || 0) > 0) continue;
        const plat = this.map.platforms[pi];
        if (
          f.x >= plat.x - 14 &&
          f.x <= plat.x + plat.w + 14 &&
          prevY <= plat.y + 12 &&
          f.y >= plat.y
        ) {
          f.y = plat.y;
          f.vy = 0;
          landed = true;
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
    if (landed) f.jumpsUsed = 0;
  }

  private performBasicAttack(f: FighterEntity, holdingUp: boolean): void {
    const isLauncher = holdingUp || f.attackStep === 2;
    const reach = f.def.id === 'kensei' ? 92 : 72;
    const dmg = f.baseDamage * (isLauncher ? 1.25 : f.attackStep === 1 ? 1.08 : 0.95);
    const stunDuration = isLauncher ? 0.65 : 0.42;

    f.actionLockTimer = isLauncher ? 0.28 : 0.19;
    f.lastActionType = 'attack';
    f.attackCooldown = isLauncher ? 0.34 : 0.17;
    f.canCancelToSkill = true;
    f.attackResetTimer = 0.75;
    f.attackStep = ((f.attackStep + 1) % 3) as 0 | 1 | 2;
    f.vx = f.facing * (isLauncher ? 160 : 120);

    f.activeHitbox = {
      active: true,
      offsetX: f.facing * (reach * 0.55),
      offsetY: -46,
      w: reach,
      h: isLauncher ? 78 : 58,
      damage: dmg,
      knockbackX: f.facing * (isLauncher ? 180 : 135),
      knockbackY: isLauncher ? -560 : -110,
      isLauncher,
      isHeavy: isLauncher,
      skillId: 'basic',
      element: 'physical',
      hitDelivered: false,
      stunDuration,
    };

    this.playSfx(f.def.id === 'kensei' ? 'slash' : 'punch');
    this.pool.spawnSlashTrail(f.x + f.facing * 42, f.y - 48, f.facing === 1 ? 0 : Math.PI, 44, f.def.primaryColor);
  }

  private activateRage(f: FighterEntity): void {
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
            : '#F59E0B';
    this.playSfx('rage');
    this.triggerShake(11, 0.3);
    this.triggerFlash(rageFlashColor, f.def.id === 'gojo' ? 0.45 : 0.35);
    this.pool.spawnExplosion(f.x, f.y - 45, 95, rageFlashColor, this.settings.graphicsQuality);
    if (f.def.id === 'gojo') {
      const opp = this.fighters[1 - f.index];
      this.pool.spawnFloatingText(f.x, f.y - 118, 'LÃNH ĐỊA: VÔ LƯỢNG KHÔNG XỨ!', '#C084FC', true, 1.35);
      if (opp && opp.hp > 0) {
        if (opp.def.id !== 'steve') {
          opp.stunTimer = Math.max(opp.stunTimer, f.rageRemaining);
          opp.isBlocking = false;
          opp.activeHitbox.active = false;
          opp.milkCharge = 0;
          opp.attachedVineId = null;
        } else {
          this.pool.spawnFloatingText(opp.x, opp.y - 110, 'KHÁNG CHOÁNG!', '#22D3EE', false, 1.0);
        }
      }
      for (const m of this.minions) {
        if (m.ownerIndex !== f.index && m.hp > 0) {
          m.stunTimer = Math.max(m.stunTimer || 0, f.rageRemaining);
        }
      }
    } else if (f.def.id === 'sukuna') {
      this.pool.spawnFloatingText(f.x, f.y - 118, 'LÃNH ĐỊA: NGỤC MA PHỤ TRÙ TỬ!', '#F43F5E', true, 1.35);
    } else if (f.def.id === 'megumi') {
      this.pool.spawnFloatingText(f.x, f.y - 118, 'BIẾN THÂN: MA HƯ LA (50%)!', '#38BDF8', true, 1.32);
    } else {
      this.pool.spawnFloatingText(f.x, f.y - 108, `NỘ: ${f.def.rageName}!`, '#FACC15', true, 1.3);
    }

    // Universal Rage heal: +40% based on current HP (+ Seraphina's 15% maxHP bonus), cleanly rounded UP
    const roundedHp = Math.max(0, Math.ceil(f.hp));
    const baseRageHeal = roundedHp > 0 ? Math.ceil(roundedHp * 0.4) : 0;
    const seraphinaBonus = f.def.id === 'seraphina' ? Math.ceil(f.maxHp * 0.15) : 0;
    const targetHp = Math.min(f.maxHp, roundedHp + baseRageHeal + seraphinaBonus);
    const actualHeal = Math.max(0, targetHp - roundedHp);
    f.hp = targetHp;
    f.delayedHp = Math.max(f.delayedHp, f.hp);
    if (actualHeal > 0) {
      this.pool.spawnBurst(
        f.x,
        f.y - 45,
        12,
        '#34D399',
        60,
        180,
        3,
        6,
        0.45,
        this.settings.graphicsQuality,
        'circle',
        -40
      );
      this.pool.spawnFloatingText(f.x, f.y - 80, `+${actualHeal} HP`, '#34D399', false, 1.15);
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

  private fireBoMilkBeam(f: FighterEntity): void {
    // Cooldown ALL 3 skills after firing charged beam (per Bò Chiến Binh passive!)
    const castId = ++this.skillCastSeq;
    f.skillCooldowns[0] = f.skillMaxCooldowns[0] * 1.4;
    f.skillCooldowns[1] = f.skillMaxCooldowns[1];
    f.skillCooldowns[2] = f.skillMaxCooldowns[2];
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
    };
    this.playSfx('explosion');
    this.triggerShake(13, 0.45);
    this.pool.spawnFloatingText(f.x, f.y - 110, 'BEAM SỮA CỰC MẠNH!', '#38BDF8', true, 1.25);
  }

  private executeSkill(f: FighterEntity, opp: FighterEntity, slot: 0 | 1 | 2): void {
    if (f.def.id === 'gojo' && f.isRageActive) {
      return;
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
    this.dispatchCharacterSkill(f, opp, f.def.id, slot, 1.0, ++this.skillCastSeq);
  }

  private dispatchCharacterSkill(
    f: FighterEntity,
    opp: FighterEntity,
    charId: string,
    slot: 0 | 1 | 2,
    extraMult: number,
    castId: number
  ): void {
    const rage = f.isRageActive;
    const skill = getCharacterById(charId).skills[slot];
    const dmg = skill.damage * extraMult * (rage ? 1.25 : 1.0) * (f.baseDamage / 45);
    const dirToOpp: 1 | -1 = opp.x >= f.x ? 1 : -1;
    f.facing = dirToOpp;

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
          // Lấy Thịt Đè Người
          f.actionLockTimer = 0.55;
          f.x = Math.max(70, Math.min(this.map.worldWidth - 70, opp.x));
          f.y = Math.max(120, opp.y - 160);
          f.vy = 920;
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
            const heal = Math.ceil(f.maxHp * 0.1);
            f.hp = Math.min(f.maxHp, f.hp + heal);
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
          if (Math.abs(opp.x - (startX + f.x) * 0.5) < 185 && Math.abs(opp.y - f.y) < 100) {
            this.applyDamage(f, opp, dmg, skill.id, 'shadow', f.facing * 240, -180, false, 0, true, false, castId);
          }
          for (const m of this.minions) {
            if (m.ownerIndex !== f.index && Math.abs(m.x - (startX + f.x) * 0.5) < 185 && Math.abs(m.y - f.y) < 100) {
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
            life: 3.2,
            maxLife: 3.2,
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
          if (Math.hypot(opp.x - f.x, opp.y - f.y) < roarRad) {
            this.applyDamage(
              f,
              opp,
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
          for (const m of this.minions) {
            if (m.ownerIndex !== f.index && Math.hypot(m.x - f.x, m.y - f.y) < roarRad) {
              const dir = m.x >= f.x ? 1 : -1;
              this.applyDamageToMinion(f, m, dmg, 'physical', dir * (rage ? 320 : 140), -180, rage ? 2.5 : 2.0, false);
            }
          }
        }
        break;

      // 5. MÍT TƠ BÍT
      case 'mit_to_bit':
        if (slot === 0) {
          // Triệu Hồi Vạn Vật (visual money flex, does not drain scarce grind coins!)
          f.actionLockTimer = 0.24;
          const spawns = rage ? 2 : 1;
          for (let s = 0; s < spawns; s++) {
            const roll = Math.floor(Math.random() * 4);
            if (roll === 0) {
              // Giant Safe drops from sky onto opponent!
              this.pool.spawnProjectile({
                id: `safe_${s}_${this.globalTime}`,
                ownerIndex: f.index,
                skillId: skill.id,
                castId,
                element: 'chaos',
                x: opp.x + s * 45,
                y: opp.y - 360,
                vx: 0,
                vy: 120,
                radius: 28,
                damage: dmg * 1.15,
                knockbackX: f.facing * 200,
                knockbackY: 220,
                life: 1.5,
                maxLife: 1.5,
                color: '#FACC15',
                kind: 'safe_drop',
                gravity: 1350,
                bounces: 0,
                piercing: false,
                angle: 0,
                stunDuration: 0.9,
              });
              this.pool.spawnFloatingText(opp.x, opp.y - 120, 'KÉT SẮT RƠI!', '#FACC15', false, 1.0);
            } else if (roll === 1) {
              // Money Gun burst!
              for (let m = 0; m < 5; m++) {
                this.pool.spawnProjectile({
                  id: `money_${s}_${m}_${this.globalTime}`,
                  ownerIndex: f.index,
                  skillId: skill.id,
                  castId,
                  element: 'chaos',
                  x: f.x + f.facing * 26,
                  y: f.y - 50 + (m - 2) * 10,
                  vx: f.facing * (580 + m * 50),
                  vy: (m - 2) * 45,
                  radius: 13,
                  damage: dmg * 0.28,
                  knockbackX: f.facing * 120,
                  knockbackY: -60,
                  life: 1.1,
                  maxLife: 1.1,
                  color: '#22C55E',
                  kind: 'money_bill',
                  gravity: 0,
                  bounces: 0,
                  piercing: false,
                  angle: 0,
                });
              }
              this.playSfx('buy');
            } else if (roll === 2) {
              // Mystery Heal Box!
              const heal = 95;
              f.hp = Math.min(f.maxHp, f.hp + heal);
              this.playSfx('heal');
              this.pool.spawnFloatingText(f.x, f.y - 95, `HỘP QUÀ +${heal} HP!`, '#34D399', false, 1.1);
            } else {
              // Golden Bomb!
              this.zones.push({
                id: `goldbomb_${s}_${this.globalTime}`,
                ownerIndex: f.index,
                kind: 'delayed_bomb',
                x: opp.x,
                y: this.getSupportSurfaceY(opp.x, opp.y),
                radius: 115,
                life: 0.65,
                maxLife: 0.65,
                tickTimer: 0,
                damagePerTick: dmg * 1.1,
                color: '#FACC15',
                castId,
              });
              this.playSfx('fire');
            }
          }
        } else if (slot === 1) {
          // Đội Quân Minions màu nâu (biến mất khi bị giết hoặc Mít Tơ Bít nhận sát thương!)
          f.actionLockTimer = 0.22;
          this.playSfx('buy');
          const count = rage ? 5 : 3;
          for (let i = 0; i < count; i++) {
            this.minions.push({
              id: this.nextUid(`bminion_${i}`),
              ownerIndex: f.index,
              kind: 'brown_minion',
              x: f.x + (i - (count - 1) / 2) * 40,
              y: f.y,
              vx: 0,
              vy: 0,
              hp: rage ? 130 : 85,
              maxHp: rage ? 130 : 85,
              damage: dmg * 0.72,
              life: 25,
              attackCooldown: 0.25 * i,
              facing: f.facing,
              grounded: f.grounded,
              color: '#78350F',
              castId,
              weight: 0.9,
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
          // Tàng Hình 3s
          f.actionLockTimer = 0.16;
          f.invisTimer = 3.0;
          f.invisFirstStrikeReady = rage;
          this.playSfx('teleport');
          this.pool.spawnFloatingText(f.x, f.y - 95, 'TÀNG HÌNH!', '#38BDF8', false, 1.0);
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

      // 7. PYRA (Lửa)
      case 'pyra':
        if (slot === 0) {
          f.actionLockTimer = 0.22;
          this.playSfx('fire');
          const count = rage ? 3 : 1;
          for (let i = 0; i < count; i++) {
            this.pool.spawnProjectile({
              id: `fireball_${i}_${this.globalTime}`,
              ownerIndex: f.index,
              skillId: skill.id,
              castId,
              element: 'fire',
              x: rage ? opp.x + (i - 1) * 90 : f.x + f.facing * 30,
              y: rage ? opp.y - 320 : f.y - 52,
              vx: rage ? 0 : f.facing * 560,
              vy: rage ? 540 : -140,
              radius: 20,
              damage: rage ? dmg * 0.55 : dmg,
              knockbackX: f.facing * 260,
              knockbackY: -220,
              life: 1.5,
              maxLife: 1.5,
              color: rage ? '#38BDF8' : '#F97316',
              kind: 'fireball',
              gravity: rage ? 260 : 380,
              bounces: 0,
              piercing: false,
              angle: 0,
              burnDuration: 3.0,
              explodeRadius: rage ? 110 : 80,
              breaksPlatforms: true,
            });
          }
        } else if (slot === 1) {
          f.actionLockTimer = 0.3;
          this.playSfx('explosion');
          const pillars = rage ? 3 : 1;
          for (let p = 0; p < pillars; p++) {
            const px = opp.x + (p - (pillars - 1) / 2) * 95;
            this.pool.spawnExplosion(px, this.map.groundY - 40, 85, rage ? '#38BDF8' : '#EF4444', this.settings.graphicsQuality);
            if (Math.abs(opp.x - px) < 75 && opp.y > this.map.groundY - 170) {
              this.applyDamage(f, opp, dmg / (rage ? 1.8 : 1), skill.id, 'fire', f.facing * 160, -520, true, 0, true, false, castId);
              opp.burnTimer = 3.5;
              opp.burnDps = 18;
            }
            for (const m of this.minions) {
              if (m.ownerIndex !== f.index && Math.abs(m.x - px) < 75 && m.y > this.map.groundY - 170) {
                this.applyDamageToMinion(f, m, dmg / (rage ? 1.8 : 1), 'fire', f.facing * 160, -500, 0, true);
                m.burnTimer = Math.max(m.burnTimer || 0, 3.5);
                m.burnDps = 18;
              }
            }
          }
        } else {
          f.actionLockTimer = 0.28;
          this.playSfx('explosion');
          const blastRad = rage ? 220 : 165;
          this.pool.spawnExplosion(f.x, f.y - 45, blastRad, rage ? '#38BDF8' : '#FACC15', this.settings.graphicsQuality);
          this.breakPlatformsNear(f.x, f.y - 45, blastRad * 0.92, f);
          const novaRad = rage ? 225 : 170;
          if (Math.hypot(opp.x - f.x, opp.y - f.y) < novaRad) {
            this.applyDamage(f, opp, dmg, skill.id, 'fire', f.facing * 450, -320, false, 0, true, false, castId);
            opp.burnTimer = 4.0;
            opp.burnDps = 22;
          }
          for (const m of this.minions) {
            if (m.ownerIndex !== f.index && Math.hypot(m.x - f.x, m.y - f.y) < novaRad) {
              const dir = m.x >= f.x ? 1 : -1;
              this.applyDamageToMinion(f, m, dmg, 'fire', dir * 420, -320, 0, false);
              m.burnTimer = Math.max(m.burnTimer || 0, 4.0);
              m.burnDps = 22;
            }
          }
        }
        break;

      // 8. GLACIUS (Băng)
      case 'glacius':
        if (slot === 0) {
          f.actionLockTimer = 0.2;
          this.playSfx('ice');
          const count = rage ? 3 : 1;
          for (let i = 0; i < count; i++) {
            this.pool.spawnProjectile({
              id: `icelance_${i}_${this.globalTime}`,
              ownerIndex: f.index,
              skillId: skill.id,
              castId,
              element: 'ice',
              x: f.x + f.facing * 32,
              y: f.y - 48 + (i - (count - 1) / 2) * 20,
              vx: f.facing * 760,
              vy: 0,
              radius: 15,
              damage: rage ? dmg * 0.52 : dmg,
              knockbackX: f.facing * 220,
              knockbackY: -110,
              life: 1.2,
              maxLife: 1.2,
              color: '#22D3EE',
              kind: 'ice_lance',
              gravity: 0,
              bounces: 0,
              piercing: false,
              angle: 0,
              slowDuration: 2.5,
              freezeDuration: rage ? 1.1 : 0,
            });
          }
        } else if (slot === 1) {
          f.actionLockTimer = 0.26;
          this.playSfx('ice');
          const gx = f.x + f.facing * 120;
          this.pool.spawnExplosion(gx, this.map.groundY - 25, 110, '#38BDF8', this.settings.graphicsQuality);
          this.zones.push({
            id: `icepatch_${this.globalTime}`,
            ownerIndex: f.index,
            kind: 'ice_patch',
            x: gx,
            y: this.map.groundY,
            radius: 105,
            life: 6.0,
            maxLife: 6.0,
            tickTimer: 0,
            damagePerTick: 0,
            color: '#BAE6FD',
            castId,
          });
          if (Math.abs(opp.x - gx) < 115 && opp.y > this.map.groundY - 120) {
            this.applyDamage(f, opp, dmg, skill.id, 'ice', f.facing * 160, -490, true, 0, true, false, castId);
            opp.slowTimer = 2.8;
          }
          for (const m of this.minions) {
            if (m.ownerIndex !== f.index && Math.abs(m.x - gx) < 115 && m.y > this.map.groundY - 120) {
              this.applyDamageToMinion(f, m, dmg, 'ice', f.facing * 160, -480, 0, true);
              m.slowTimer = Math.max(m.slowTimer || 0, 2.8);
            }
          }
        } else {
          f.actionLockTimer = 0.28;
          this.playSfx('ice');
          this.zones.push({
            id: this.nextUid('blizz'),
            ownerIndex: f.index,
            kind: 'blizzard_zone',
            x: opp.x,
            y: this.map.groundY,
            radius: rage ? 180 : 140,
            life: 3.5,
            maxLife: 3.5,
            tickTimer: 0.45,
            damagePerTick: dmg * 0.28,
            color: '#BAE6FD',
            castId,
          });
          if (rage && Math.hypot(opp.x - f.x, opp.y - f.y) < 680) {
            opp.freezeTimer = 1.6;
          }
          if (rage) {
            for (const m of this.minions) {
              if (m.ownerIndex !== f.index && Math.hypot(m.x - f.x, m.y - f.y) < 680) {
                m.freezeTimer = Math.max(m.freezeTimer || 0, 1.6);
              }
            }
          }
        }
        break;

      // 9. VOLT (Sấm Sét)
      case 'volt':
        if (slot === 0) {
          f.actionLockTimer = 0.18;
          this.playSfx('electric');
          const bolts = rage ? 3 : 1;
          for (let i = 0; i < bolts; i++) {
            this.pool.spawnProjectile({
              id: `bolt_${i}_${this.globalTime}`,
              ownerIndex: f.index,
              skillId: skill.id,
              castId,
              element: 'electric',
              x: f.x + f.facing * 28,
              y: f.y - 48,
              vx: f.facing * 920,
              vy: (i - (bolts - 1) / 2) * 90,
              radius: 15,
              damage: rage ? dmg * 0.5 : dmg,
              knockbackX: f.facing * 200,
              knockbackY: -120,
              life: 0.95,
              maxLife: 0.95,
              color: '#FDE047',
              kind: 'lightning_bolt',
              gravity: 0,
              bounces: 0,
              piercing: false,
              angle: 0,
              stunDuration: 0.35,
            });
          }
        } else if (slot === 1) {
          f.actionLockTimer = 0.22;
          this.playSfx('electric');
          f.x = Math.max(60, Math.min(this.map.worldWidth - 60, opp.x - f.facing * 45));
          f.y = opp.y;
          this.pool.spawnExplosion(opp.x, opp.y - 40, 120, '#FDE047', this.settings.graphicsQuality);
          this.applyDamage(f, opp, dmg, skill.id, 'electric', f.facing * 240, -240, false, rage ? 0.8 : 0.35, true, false, castId);
          for (const m of this.minions) {
            if (m.ownerIndex !== f.index && Math.hypot(m.x - opp.x, m.y - opp.y) < 135) {
              this.applyDamageToMinion(f, m, dmg, 'electric', f.facing * 240, -240, rage ? 0.8 : 0.35, false);
            }
          }
        } else {
          f.actionLockTimer = 0.24;
          this.playSfx('thunder');
          const strikes = rage ? 3 : 1;
          for (let s = 0; s < strikes; s++) {
            this.zones.push({
              id: `voltwarn_${s}_${this.globalTime}`,
              ownerIndex: f.index,
              kind: 'lightning_warn',
              x: opp.x + (s - (strikes - 1) / 2) * 100,
              y: this.map.groundY,
              radius: 72,
              life: 0.45,
              maxLife: 0.45,
              tickTimer: 0,
              damagePerTick: dmg * (rage ? 0.55 : 1),
              color: '#38BDF8',
              castId,
            });
          }
        }
        break;

      // 10. TITAN (Vũ Khí Nặng)
      case 'titan':
        if (slot === 0) {
          f.actionLockTimer = 0.36;
          this.playSfx('heavy');
          f.activeHitbox = {
            active: true,
            offsetX: f.facing * 64,
            offsetY: -44,
            w: 118,
            h: 88,
            damage: dmg,
            knockbackX: f.facing * (rage ? 560 : 410),
            knockbackY: -360,
            isLauncher: true,
            isHeavy: true,
            skillId: skill.id,
            element: 'physical',
            hitDelivered: false,
            guardBreak: true,
            castId,
          };
          this.pool.spawnExplosion(f.x + f.facing * 70, f.y - 12, 95, '#94A3B8', this.settings.graphicsQuality);
          this.breakPlatformsNear(f.x + f.facing * 70, f.y - 12, rage ? 140 : 105, f);
        } else if (slot === 1) {
          // Chain Hook pulls enemy!
          f.actionLockTimer = 0.28;
          this.playSfx('slash');
          this.pool.spawnProjectile({
            id: `hook_${this.globalTime}`,
            ownerIndex: f.index,
            skillId: skill.id,
            castId,
            element: 'physical',
            x: f.x + f.facing * 32,
            y: f.y - 48,
            vx: f.facing * 820,
            vy: 0,
            radius: 18,
            damage: dmg,
            knockbackX: -f.facing * 420,
            knockbackY: -150,
            life: 0.7,
            maxLife: 0.7,
            color: '#F97316',
            kind: 'chain_hook',
            gravity: 0,
            bounces: 0,
            piercing: false,
            angle: 0,
            pullToOwner: true,
            stunDuration: rage ? 0.9 : 0.4,
          });
        } else {
          f.actionLockTimer = 0.42;
          f.invulnTimer = 0.25;
          this.playSfx('heavy');
          this.pool.spawnSlashTrail(f.x, f.y - 45, 0, 95, '#E2E8F0');
          f.activeHitbox = {
            active: true,
            offsetX: 0,
            offsetY: -46,
            w: 165,
            h: 84,
            damage: dmg,
            knockbackX: f.facing * 360,
            knockbackY: -310,
            isLauncher: false,
            isHeavy: true,
            skillId: skill.id,
            element: 'physical',
            hitDelivered: false,
            guardBreak: rage,
            castId,
          };
        }
        break;

      // 11. SERAPHINA (Hồi Máu)
      case 'seraphina':
        if (slot === 0) {
          f.actionLockTimer = 0.22;
          this.playSfx('heal');
          const orbs = rage ? 2 : 1;
          for (let i = 0; i < orbs; i++) {
            this.pool.spawnProjectile({
              id: `holy_${i}_${this.globalTime}`,
              ownerIndex: f.index,
              skillId: skill.id,
              castId,
              element: 'holy',
              x: f.x + f.facing * 30,
              y: f.y - 48 + i * 22,
              vx: f.facing * 600,
              vy: 0,
              radius: 18,
              damage: dmg,
              knockbackX: f.facing * 200,
              knockbackY: -120,
              life: 1.4,
              maxLife: 1.4,
              color: '#FEF08A',
              kind: 'holy_orb',
              gravity: 0,
              bounces: 0,
              piercing: false,
              angle: 0,
            });
          }
          f.hp = Math.min(f.maxHp, f.hp + (rage ? 60 : 35));
        } else if (slot === 1) {
          f.actionLockTimer = 0.24;
          this.playSfx('heal');
          this.zones.push({
            id: `healzone_${this.globalTime}`,
            ownerIndex: f.index,
            kind: 'heal_zone',
            x: f.x,
            y: this.getSupportSurfaceY(f.x, f.y),
            radius: rage ? 165 : 130,
            life: 4.0,
            maxLife: 4.0,
            tickTimer: 0.5,
            damagePerTick: rage ? 28 : 18,
            color: '#34D399',
            castId,
          });
        } else {
          f.actionLockTimer = 0.3;
          this.playSfx('heal');
          this.pool.spawnExplosion(opp.x, opp.y - 45, 115, '#FBBF24', this.settings.graphicsQuality);
          if (Math.abs(opp.x - f.x) < 600) {
            this.applyDamage(f, opp, dmg, skill.id, 'holy', f.facing * 200, -340, true, 0, true, false, castId);
          }
          for (const m of this.minions) {
            if (m.ownerIndex !== f.index && Math.hypot(m.x - opp.x, m.y - opp.y) < 125) {
              this.applyDamageToMinion(f, m, dmg, 'holy', f.facing * 200, -320, 0, true);
            }
          }
          if (rage) {
            f.hp = Math.min(f.maxHp, f.hp + 100);
            this.pool.spawnFloatingText(f.x, f.y - 90, '+100 HP', '#34D399', false, 1.1);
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
          if (Math.hypot(opp.x - f.x, opp.y - f.y) < 340) {
            this.applyDamage(f, opp, dmg, skill.id, 'gravity', 0, -680, true, 0.5, true, false, castId);
          }
          for (const m of this.minions) {
            if (m.ownerIndex !== f.index && Math.hypot(m.x - f.x, m.y - f.y) < 340) {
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
            this.zones.push({
              id: `mine_${i}_${this.globalTime}`,
              ownerIndex: f.index,
              kind: 'mine',
              x: f.x + f.facing * (60 + i * 75),
              y: this.map.groundY,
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
            f.hp = Math.min(f.maxHp, Math.ceil(f.hp) + actualRewindHeal);
            this.pool.spawnExplosion(f.x, f.y - 45, 110, '#2DD4BF', this.settings.graphicsQuality);
            this.pool.spawnFloatingText(f.x, f.y - 102, `TUA NGƯỢC +${actualRewindHeal} HP`, '#2DD4BF', true, 1.1);
            if (Math.hypot(opp.x - f.x, opp.y - f.y) < 120) {
              this.applyDamage(f, opp, dmg, skill.id, 'time', f.facing * 240, -200, false, 0, true, false, castId);
            }
            for (const m of this.minions) {
              if (m.ownerIndex !== f.index && Math.hypot(m.x - f.x, m.y - f.y) < 120) {
                this.applyDamageToMinion(f, m, dmg, 'time', f.facing * 240, -200, 0, false);
              }
            }
          }
        } else if (slot === 1) {
          // Time Stop Bubble!
          f.actionLockTimer = 0.24;
          this.playSfx('adapt');
          const stopDur = rage ? 2.6 : 2.0;
          opp.timeStopTimer = stopDur;
          this.pool.spawnExplosion(opp.x, opp.y - 45, 95, '#FDE047', this.settings.graphicsQuality);
          this.applyDamage(f, opp, dmg, skill.id, 'time', 0, 0, false, 0, true, false, castId);
          for (const m of this.minions) {
            if (m.ownerIndex !== f.index && Math.hypot(m.x - opp.x, m.y - opp.y) < 140) {
              m.timeStopTimer = Math.max(m.timeStopTimer || 0, stopDur);
              this.applyDamageToMinion(f, m, dmg, 'time', 0, 0, 0, false);
            }
          }
          this.pool.spawnFloatingText(opp.x, opp.y - 105, 'NGƯNG ĐỌNG!', '#FDE047', true, 1.2);
        } else {
          // Time Dash Rush
          f.actionLockTimer = 0.34;
          this.playSfx('slash');
          f.x = Math.max(60, Math.min(this.map.worldWidth - 60, opp.x - f.facing * 45));
          f.y = opp.y;
          f.activeHitbox = {
            active: true,
            offsetX: f.facing * 45,
            offsetY: -45,
            w: 105,
            h: 82,
            damage: dmg,
            knockbackX: f.facing * 280,
            knockbackY: -260,
            isLauncher: true,
            isHeavy: true,
            skillId: skill.id,
            element: 'time',
            hitDelivered: false,
            castId,
          };
        }
        break;

      // 15. KENSEI (Kiếm Sĩ)
      case 'kensei':
        if (slot === 0) {
          f.actionLockTimer = 0.28;
          f.vx = f.facing * 560;
          this.playSfx('slash');
          this.pool.spawnSlashTrail(f.x + f.facing * 55, f.y - 46, 0, 82, '#FB7185');
          f.activeHitbox = {
            active: true,
            offsetX: f.facing * 58,
            offsetY: -46,
            w: 118,
            h: 76,
            damage: dmg,
            knockbackX: f.facing * 320,
            knockbackY: -240,
            isLauncher: false,
            isHeavy: true,
            skillId: skill.id,
            element: 'physical',
            hitDelivered: false,
            castId,
          };
        } else if (slot === 1) {
          f.actionLockTimer = 0.24;
          this.playSfx('slash');
          const waves = rage ? 3 : 1;
          for (let i = 0; i < waves; i++) {
            this.pool.spawnProjectile({
              id: `wave_${i}_${this.globalTime}`,
              ownerIndex: f.index,
              skillId: skill.id,
              castId,
              element: 'physical',
              x: f.x + f.facing * 36,
              y: f.y - 48 + (i - (waves - 1) / 2) * 24,
              vx: f.facing * 740,
              vy: 0,
              radius: 26,
              damage: rage ? dmg * 0.55 : dmg,
              knockbackX: f.facing * 260,
              knockbackY: -180,
              life: 1.25,
              maxLife: 1.25,
              color: '#F43F5E',
              kind: 'sword_wave',
              gravity: 0,
              bounces: 0,
              piercing: true,
              angle: 0,
            });
          }
        } else {
          // Kiếm Đạo Phản Đòn
          f.actionLockTimer = 0.2;
          f.parryTimer = rage ? 1.8 : 1.25;
          this.playSfx('block');
          this.pool.spawnFloatingText(f.x, f.y - 98, 'THẾ PHẢN ĐÒN!', '#FFFFFF', false, 1.05);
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
          const heal = rage ? 150 : 80;
          f.hp = Math.min(f.maxHp, f.hp + heal);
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
              damage: dmg * 1.15,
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
                this.config.mode === 'vs_bot' && f.index === 1 && opp.invisTimer > 0
                  ? f.x + f.facing * 150
                  : opp.x - opp.facing * 58;
              const targetY =
                this.config.mode === 'vs_bot' && f.index === 1 && opp.invisTimer > 0 ? f.y : opp.y;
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

      // 20. MEGUMI FUSHIGURO (THẬP CHỦNG ẢNH PHÁP)
      case 'megumi':
        if (slot === 0) {
          // Chiêu 1: Thoát Thỏ - Tạo ra 1 đàn thỏ lao tới (thỏ gây sát thương xong tự mất!)
          f.actionLockTimer = 0.24;
          const rabbitCount = rage ? 7 : 5;
          const rabbitDmg = dmg * (rage ? 0.24 : 0.22);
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
              vx: f.facing * (rage ? 660 : 560) + (i - 2) * 18 * f.facing,
              vy: -130 - (i % 3) * 60,
              radius: rage ? 16 : 14,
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
          // Chiêu 2: Hàm Mô - Tạo 1 con ếch kéo player lại rồi biến mất!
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
            vx: f.facing * (rage ? 720 : 620),
            vy: aimVy,
            radius: rage ? 26 : 22,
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
          // Chiêu 3: Nue - Chim điện lao tới tấn công & làm choáng đối thủ rồi biến mất!
          f.actionLockTimer = 0.28;
          this.playSfx('thunder');
          const dx = opp.x - f.x;
          const dy = (opp.y - 46) - (f.y - 64);
          const dist = Math.max(40, Math.hypot(dx, dy));
          const speed = rage ? 690 : 590;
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
            radius: rage ? 28 : 24,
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
            stunDuration: rage ? 1.8 : 1.35,
            angle: Math.atan2(dy, dx),
          });
          this.pool.spawnFloatingText(f.x, f.y - 106, 'THẬP CHỦNG: NUE!', '#FACC15', true, 1.12);
        }
        break;
    }
  }

  private updateSukunaBarrage(dt: number, f: FighterEntity, opp: FighterEntity): void {
    f.sukunaBarrageTimer -= dt;
    f.sukunaBarrageTick -= dt;
    const kind = f.sukunaBarrageKind;
    const castId = f.sukunaBarrageCastId;

    if (kind === 'rush') {
      if (Math.abs(opp.x - f.x) > 58 && Math.abs(opp.x - f.x) < 260) {
        f.vx = f.facing * 420;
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
        if (opp.hp > 0 && reachX < 98 && reachY < 86 && Math.sign(opp.x - f.x || f.facing) === f.facing) {
          this.applyDamage(
            f,
            opp,
            f.baseDamage * (isLast ? 0.85 : 0.42),
            'suku_rush',
            'physical',
            f.facing * (isLast ? 340 : 45),
            isLast ? -230 : -40,
            isLast,
            isLast ? 0.55 : 0.35,
            false,
            false,
            castId
          );
        }
        for (const m of this.minions) {
          if (m.ownerIndex !== f.index && m.hp > 0 && Math.abs(m.x - f.x) < 98 && Math.abs(m.y - f.y) < 86) {
            this.applyDamageToMinion(f, m, f.baseDamage * (isLast ? 0.85 : 0.42), 'physical', f.facing * (isLast ? 340 : 45), isLast ? -230 : -40, 0.35, isLast);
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
            f.baseDamage * (isLast ? 0.95 : 0.38),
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
        if (!pr.active || pr.ownerIndex === f.index || pr.sweepsEntities) continue;
        const dx = (pr.x - f.x) * f.facing;
        if (dx >= -20 && dx <= 235 && Math.abs(pr.y - (f.y - 46)) <= 95) {
          pr.active = false;
          this.pool.spawnBurst(pr.x, pr.y, 5, '#F43F5E', 50, 160, 2, 5, 0.25, this.settings.graphicsQuality, 'spark');
        }
      }
      if (f.sukunaBarrageTick <= 0 && f.sukunaBarrageTimer > 0) {
        f.sukunaBarrageTick = 0.12;
        const dxOpp = (opp.x - f.x) * f.facing;
        if (opp.hp > 0 && dxOpp >= -24 && dxOpp <= 230 && Math.abs(opp.y - f.y) <= 105) {
          this.applyDamage(
            f,
            opp,
            f.baseDamage * 0.55,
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
        for (const m of this.minions) {
          const dxM = (m.x - f.x) * f.facing;
          if (m.ownerIndex !== f.index && m.hp > 0 && dxM >= -24 && dxM <= 230 && Math.abs(m.y - f.y) <= 105) {
            this.applyDamageToMinion(f, m, f.baseDamage * 0.55, 'chaos', f.facing * 95, -60, 0.35, false);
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
          this.applyDamage(f, opp, f.baseDamage * 0.45, 'suku_counter', 'chaos', 0, -280, false, 0.55, true, false, castId);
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
        f.actionLockTimer = 0.22;
        this.playSfx('explosion');
        this.triggerShake(12, 0.3);
        this.pool.spawnExplosion(f.x + f.facing * 35, f.y - 16, 130, '#DC2626', this.settings.graphicsQuality);
        if (opp.hp > 0 && Math.hypot(opp.x - f.x, opp.y - f.y) < 165) {
          this.applyDamage(
            f,
            opp,
            f.baseDamage * 1.45,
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
        for (const m of this.minions) {
          if (m.ownerIndex !== f.index && m.hp > 0 && Math.hypot(m.x - f.x, m.y - f.y) < 165) {
            this.applyDamageToMinion(f, m, f.baseDamage * 1.45, 'chaos', f.facing * 340, -320, 0.95, true);
          }
        }
        return;
      }
    }

    if (f.sukunaBarrageTimer <= 0) {
      f.sukunaBarrageTimer = 0;
      f.sukunaBarrageKind = null;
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

  private resolveFighterAttacks(dt: number): void {
    for (let i = 0; i < 2; i++) {
      const attacker = this.fighters[i];
      const defender = this.fighters[1 - i];

      // 1. Melee Hitbox Check (hits defender AND enemy minions once per swing)
      const hb = attacker.activeHitbox;
      if (hb.active) {
        const hx = attacker.x + hb.offsetX - hb.w * 0.5;
        const hy = attacker.y + hb.offsetY - hb.h * 0.5;

        if (!hb.hitDelivered) {
          const dx = defender.x - defender.width * 0.5;
          const dy = defender.y - defender.height;

          const overlap =
            hx < dx + defender.width &&
            hx + hb.w > dx &&
            hy < dy + defender.height &&
            hy + hb.h > dy;

          if (overlap) {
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
          }
        }

        for (const m of this.minions) {
          if (m.ownerIndex === attacker.index || m.hp <= 0) continue;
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
      }

      // 2. Active Beam Check (Bò Chiến Binh Milk Beam)
      const beam = attacker.activeBeam;
      if (beam && beam.tickAccum >= 0.14) {
        beam.tickAccum = 0;
        const startX = attacker.x + beam.dir * 20;
        const endX = startX + beam.dir * beam.length;
        const minX = Math.min(startX, endX);
        const maxX = Math.max(startX, endX);
        const beamY = attacker.y - attacker.height * 0.54;

        if (
          defender.x + defender.width * 0.5 >= minX &&
          defender.x - defender.width * 0.5 <= maxX &&
          Math.abs(defender.y - defender.height * 0.5 - beamY) <= beam.thickness * 0.8 + 40
        ) {
          this.applyDamage(
            attacker,
            defender,
            beam.damagePerSecond * 0.14,
            beam.skillId,
            'chaos',
            beam.dir * 190,
            -120,
            false,
            0.15,
            true,
            false,
            beam.castId || 0
          );
        }

        for (const m of this.minions) {
          if (m.ownerIndex === attacker.index || m.hp <= 0) continue;
          if (
            m.x + 16 >= minX &&
            m.x - 16 <= maxX &&
            Math.abs(m.y - 26 - beamY) <= beam.thickness * 0.8 + 30
          ) {
            this.applyDamageToMinion(
              attacker,
              m,
              beam.damagePerSecond * 0.14,
              'chaos',
              beam.dir * 190,
              -120,
              0.15,
              false
            );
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
        if (defender.hp > 0 && attacker.gojoContactCooldown <= 0) {
          const hitX = Math.abs(attacker.x - defender.x) < attacker.width * 0.72 + defender.width * 0.5;
          const hitY =
            Math.abs((attacker.y - attacker.height * 0.5) - (defender.y - defender.height * 0.5)) <
            attacker.height * 0.68;
          if (hitX && hitY) {
            attacker.gojoContactCooldown = 0.42;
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

        for (const m of this.minions) {
          if (m.ownerIndex === attacker.index || m.hp <= 0 || (m.invulnTimer || 0) > 0) continue;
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

    let dmg = rawDamage;
    if (attacker) {
      if (attacker.isRageActive) dmg *= attacker.def.id === 'megumi' ? 1.11 : 1.22;
      if (attacker.lmsTimer > 0) dmg *= 1.35;
      else if (attacker.def.id === 'megumi' && attacker.isRageActive) dmg *= 1.175;
      if (attacker.chiliTimer > 0) dmg *= 1.15;
    }

    dmg *= getElementWeatherMultiplier(element, this.weather, this.config.weatherEffectsEnabled);
    if (this.getRuleMode() === 'sudden_death') dmg *= 2.0;
    if (this.chaosModifier) dmg *= this.chaosModifier.dmgMult;

    const bonusCrit = this.chaosModifier ? this.chaosModifier.critBonus : 0;
    const isCrit =
      forceCrit ||
      (attacker ? (attacker.def.id === 'gojo' && attacker.isRageActive) || Math.random() < Math.min(0.95, attacker.critRate + bonusCrit) : false);
    if (isCrit) {
      dmg *= 1.55;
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

    // 4. Calculate Multipliers (Passives, Counter Matchup, Rage, Weather, Combo Scaling)
    let dmg = rawDamage;
    const counter = getCounterRelation(attacker.def.id, defender.def.id);
    dmg *= counter.damageMultiplier;

    // Special Tactical Counter Interactions
    if (attacker.def.id === 'pyra' && defender.def.id === 'bo_chien_binh' && defender.milkCharge > 0) {
      defender.milkCharge = Math.max(0, defender.milkCharge - 0.9);
    }
    if (attacker.def.id === 'volt' && defender.def.isMetallic) {
      dmg *= 1.12; // Natural electric conduction bonus vs metal fighters
    }
    if (attacker.def.id === 'titan' && defender.def.id === 'kensei' && skillId !== 'basic') {
      dmg *= 1.08; // Heavy weapon crushes katana guard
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

    // Ninja / Mít Tơ Bít Rage Invis First Strike
    if (attacker.invisFirstStrikeReady) {
      dmg *= 1.6;
      attacker.invisFirstStrikeReady = false;
      attacker.invisTimer = 0;
    }

    // Rage Damage Boost (Megumi's 50% Mahoraga Rage grants half of Mahoraga's Rage + LMS boosts)
    if (attacker.isRageActive) dmg *= attacker.def.id === 'megumi' ? 1.11 : 1.22;
    if (attacker.lmsTimer > 0) dmg *= 1.35;
    else if (attacker.def.id === 'megumi' && attacker.isRageActive) dmg *= 1.175;
    if (attacker.chiliTimer > 0) dmg *= 1.15;

    // Weather Element Multiplier
    dmg *= getElementWeatherMultiplier(element, this.weather, this.config.weatherEffectsEnabled);

    // Thunderstorm Metal Conduction bonus
    if (element === 'electric' && defender.def.isMetallic) {
      dmg *= 1.22;
    }

    // Mode & Chaos Damage Multipliers
    if (this.getRuleMode() === 'sudden_death') {
      dmg *= 2.0;
    }
    if (this.chaosModifier) {
      dmg *= this.chaosModifier.dmgMult;
    }

    // Critical Hit Roll (Gojo Rage Infinite Void = 100% Crit Rate!)
    const bonusCrit = this.chaosModifier ? this.chaosModifier.critBonus : 0;
    const isCrit =
      forceCrit ||
      (attacker.def.id === 'gojo' && attacker.isRageActive) ||
      Math.random() < Math.min(0.95, attacker.critRate + bonusCrit);
    if (isCrit) {
      dmg *= 1.65;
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

    // Titan passive pierces 40% defense when target blocks
    if (attacker.def.id === 'titan' && defender.isBlocking) {
      defRating *= 0.6;
    }

    const defMitigation = 100 / (100 + Math.max(0, defRating));
    dmg *= defMitigation;
    if (defender.def.id === 'sukuna' && defender.isRageActive) {
      dmg *= 1.15; // Sukuna Rage vulnerability drawback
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

    const finalDmg = Math.max(1, Math.round(dmg));
    defender.hp = Math.max(0, defender.hp - finalDmg);
    defender.lastHitTakenTime = this.globalTime;
    defender.hitFlashTimer = 0.11;
    attacker.damageDealt += finalDmg;

    // Gojo Passive (<10% HP -> automatic 10s Limitless Infinity once per round!)
    if (
      defender.def.id === 'gojo' &&
      defender.hp > 0 &&
      defender.hp < defender.maxHp * 0.1 &&
      !defender.infinityUsedThisRound
    ) {
      defender.infinityUsedThisRound = true;
      defender.infinityTimer = 10.0;
      this.playSfx('adapt');
      this.pool.spawnBurst(defender.x, defender.y - 45, 22, '#38BDF8', 80, 260, 4, 8, 0.55, this.settings.graphicsQuality, 'ring', 0);
      this.pool.spawnFloatingText(defender.x, defender.y - 110, 'VÔ HẠ HẠN (10s)!', '#38BDF8', true, 1.3);
    }

    // Mahoraga Lifesteal during Rage LMS (Megumi Rage = 50% Mahoraga: 12.5% lifesteal)
    if (attacker.lmsTimer > 0 && attacker.isRageActive) {
      attacker.hp = Math.min(attacker.maxHp, attacker.hp + Math.round(finalDmg * 0.25));
    } else if (attacker.def.id === 'megumi' && attacker.isRageActive) {
      attacker.hp = Math.min(attacker.maxHp, attacker.hp + Math.round(finalDmg * 0.125));
    }

    // Mít Tơ Bít Minion Dispel Rule: Minions vanish if Mít Tơ Bít takes damage!
    if (defender.def.id === 'mit_to_bit' && finalDmg > 0 && !blocked) {
      let cleared = false;
      for (let m = this.minions.length - 1; m >= 0; m--) {
        if (this.minions[m].ownerIndex === defender.index && this.minions[m].kind === 'brown_minion') {
          this.pool.spawnBurst(this.minions[m].x, this.minions[m].y - 25, 6, '#92400E', 60, 150, 3, 6, 0.3, this.settings.graphicsQuality, 'smoke');
          this.minions.splice(m, 1);
          cleared = true;
        }
      }
      if (cleared) {
        this.pool.spawnFloatingText(defender.x, defender.y - 108, 'MINIONS TAN BIẾN!', '#F59E0B', false, 0.95);
      }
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

    // Knockback & Stun (if not Tanker immune or blocked)
    if (!blocked) {
      const kbResist = (defender.tankerTimer > 0 ? 0 : 1 / defender.weight) * (defender.def.id === 'baoc' ? 0.7 : 1);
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

      defender.juggleHitsTaken += 1;
      defender.juggleResetTimer = 2.0;
    }

    // Rage Gain (both attacker and defender!)
    if (this.config.rageEnabled) {
      const weatherRage = this.config.weatherEffectsEnabled ? WEATHER_CATALOG[this.weather].rageGainMultiplier : 1;
      if (!attacker.isRageActive) {
        attacker.rage = Math.min(
          100,
          attacker.rage +
            (6 + attacker.comboCount * 0.8) * attacker.rageGainFactor * weatherRage * counter.rageGainMultiplier
        );
      }
      if (!defender.isRageActive) {
        defender.rage = Math.min(100, defender.rage + (isCrit ? 15 : 8.5) * defender.rageGainFactor * weatherRage);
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
        if ((pr.kind === 'bomb' || pr.kind === 'tnt_minecart' || pr.kind === 'sukuna_fireball') && pr.explodeRadius) {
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

      // Wind affects projectiles! (TNT minecart rolls heavy on rails/ground)
      if (pr.kind !== 'tnt_minecart') {
        pr.vx += wind * 0.65 * dt;
      } else {
        pr.vx += Math.sign(pr.vx || 1) * 140 * dt;
        if (Math.random() < 0.45 && this.settings.combatEffects) {
          this.pool.spawnParticle(pr.x, pr.y - 16, -pr.vx * 0.15, -70, 3.5, '#FACC15', 0.22, 'spark', 120);
        }
      }
      // Megumi Nue Electric Bird homing & sparks
      if (pr.kind === 'megumi_nue') {
        const nueTarget = this.fighters[1 - pr.ownerIndex];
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
      }

      pr.vy += pr.gravity * dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;

      if (pr.kind === 'diamond_sword') {
        pr.angle += Math.sign(pr.vx || 1) * 20 * dt;
      }

      // Break platforms in flight path (e.g. Gojo Hollow Purple)
      if (pr.breaksPlatforms && !pr.explodeRadius) {
        this.breakPlatformsNear(pr.x, pr.y, pr.radius + 14, this.fighters[pr.ownerIndex]);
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
          if (other.ownerIndex !== pr.ownerIndex || other.kind === 'volcano_magma') {
            if (Math.hypot(other.x - pr.x, other.y - pr.y) < sweepRad + other.radius) {
              other.active = false;
              this.pool.spawnBurst(other.x, other.y, 6, '#C084FC', 40, 140, 3, 6, 0.25, this.settings.graphicsQuality);
            }
          }
        }
        for (let zi = this.zones.length - 1; zi >= 0; zi--) {
          const z = this.zones[zi];
          if (z.ownerIndex !== pr.ownerIndex && Math.hypot(z.x - pr.x, (z.y - 36) - pr.y) < sweepRad + z.radius) {
            this.pool.spawnBurst(z.x, z.y - 25, 8, '#A855F7', 50, 160, 3, 7, 0.3, this.settings.graphicsQuality);
            this.zones.splice(zi, 1);
          }
        }
        for (const m of this.minions) {
          if (m.ownerIndex !== pr.ownerIndex && m.hp > 0 && Math.hypot(m.x - pr.x, (m.y - 30) - pr.y) < sweepRad + 24) {
            if (!pr.hitMinionIds || !pr.hitMinionIds.includes(m.id)) {
              if (!pr.hitMinionIds) pr.hitMinionIds = [];
              pr.hitMinionIds.push(m.id);
              this.applyDamageToMinion(
                this.fighters[pr.ownerIndex],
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

      // Ground bounce / hit
      if (pr.kind === 'tnt_minecart') {
        if (pr.y >= this.map.groundY - 18) {
          pr.y = this.map.groundY - 18;
          if (pr.vy > 0) pr.vy = 0;
        }
      } else if (pr.kind === 'megumi_rabbit') {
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
          z.ownerIndex !== pr.ownerIndex &&
          !pr.sweepsEntities &&
          pr.kind !== 'volcano_magma' &&
          Math.hypot(pr.x - z.x, pr.y - (z.y - 45)) < z.radius
        ) {
          pr.active = false;
          this.pool.spawnBurst(pr.x, pr.y, 5, '#8B5CF6', 40, 120, 2, 4, 0.25, this.settings.graphicsQuality);
          break;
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

      // Enemy Minion collision (same rules & status effects as hitting a fighter!)
      const owner = this.fighters[pr.ownerIndex];
      for (const m of this.minions) {
        if (!pr.active) break;
        if (m.ownerIndex === pr.ownerIndex || m.hp <= 0) continue;
        if (pr.hitMinionIds && pr.hitMinionIds.includes(m.id)) continue;
        const mHitX = Math.abs(pr.x - m.x);
        const mHitY = Math.abs(pr.y - (m.y - 26));
        if (mHitX < pr.radius + 17 && mHitY < pr.radius + 28) {
          if (!pr.hitMinionIds) pr.hitMinionIds = [];
          pr.hitMinionIds.push(m.id);

          if (pr.explodeRadius) {
            this.triggerProjectileExplosion(pr);
          } else {
            this.applyDamageToMinion(
              owner,
              m,
              pr.damage,
              pr.element,
              pr.knockbackX,
              pr.knockbackY,
              pr.stunDuration || 0,
              Boolean(pr.forceCrit)
            );
            if (pr.slowDuration) m.slowTimer = Math.max(m.slowTimer || 0, pr.slowDuration);
            if (pr.freezeDuration) m.freezeTimer = Math.max(m.freezeTimer || 0, pr.freezeDuration);
            if (pr.burnDuration) {
              m.burnTimer = Math.max(m.burnTimer || 0, pr.burnDuration);
              m.burnDps = 16;
            }
            if (pr.pullToOwner) {
              m.x = owner.x + owner.facing * 64;
            }
          }

          if (!pr.piercing) {
            pr.active = false;
            break;
          }
        }
      }
      if (!pr.active) continue;

      // Fighter collision
      const target = this.fighters[1 - pr.ownerIndex];
      const targetBit = target.index === 0 ? 1 : 2;
      if ((pr.hitTargets & targetBit) === 0 && target.hp > 0 && target.megumiShadowTimer <= 0) {
        const hitDistX = Math.abs(pr.x - target.x);
        const hitDistY = Math.abs(pr.y - (target.y - target.height * 0.5));
        if (hitDistX < pr.radius + target.width * 0.5 && hitDistY < pr.radius + target.height * 0.5) {
          // Gojo Infinity stops enemy projectiles mid-air!
          if (target.infinityTimer > 0) {
            this.playSfx('block');
            this.pool.spawnBurst(pr.x, pr.y, 6, '#38BDF8', 40, 120, 3, 6, 0.28, this.settings.graphicsQuality, 'ring', 0);
            this.pool.spawnFloatingText(target.x, target.y - 102, 'VÔ HẠ HẠN!', '#38BDF8', true, 1.05);
            pr.active = false;
            continue;
          }

          // Sukuna Counter triggers against enemy projectiles too!
          if (target.sukunaCounterTimer > 0) {
            this.triggerSukunaCounter(target, owner);
            pr.active = false;
            continue;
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
            continue;
          }

          pr.hitTargets |= targetBit;

          if (pr.explodeRadius) {
            this.triggerProjectileExplosion(pr);
          } else {
            this.applyDamage(
              owner,
              target,
              pr.damage,
              pr.skillId,
              pr.element,
              pr.knockbackX,
              pr.knockbackY,
              Boolean(pr.forceCrit),
              pr.stunDuration || 0,
              false,
              false,
              pr.castId || 0
            );
            if (pr.slowDuration) target.slowTimer = Math.max(target.slowTimer, pr.slowDuration);
            if (pr.freezeDuration) target.freezeTimer = Math.max(target.freezeTimer, pr.freezeDuration);
            if (pr.burnDuration) {
              target.burnTimer = Math.max(target.burnTimer, pr.burnDuration);
              target.burnDps = 16;
            }
            if (pr.pullToOwner) {
              target.x = Math.max(48, Math.min(this.map.worldWidth - 48, owner.x + owner.facing * 64));
              target.y = owner.y;
              target.vx = 0;
              target.vy = 0;
              this.pool.spawnBurst(pr.x, pr.y, 10, '#10B981', 60, 190, 3, 7, 0.3, this.settings.graphicsQuality, 'smoke');
              this.pool.spawnFloatingText(target.x, target.y - 98, 'HÀM MÔ KÉO!', '#34D399', true, 1.05);
            }
          }

          // Electric + Water puddle conduction!
          if (pr.element === 'electric' && this.config.weatherEffectsEnabled) {
            for (const z of this.zones) {
              if (z.kind === 'puddle' && Math.abs(pr.x - z.x) < z.radius + 45) {
                this.pool.spawnExplosion(z.x, z.y - 10, z.radius * 1.2, '#FDE047', this.settings.graphicsQuality);
                if (Math.abs(target.x - z.x) < z.radius + 35) {
                  this.applyDamage(owner, target, 32, pr.skillId, 'electric', 0, -140, false, 0.4, false, false, pr.castId || 0);
                }
                for (const m of this.minions) {
                  if (m.ownerIndex !== pr.ownerIndex && Math.abs(m.x - z.x) < z.radius + 35) {
                    this.applyDamageToMinion(owner, m, 32, 'electric', 0, -140, 0.4, false);
                  }
                }
              }
            }
          }

          if (!pr.piercing) {
            if (pr.kind === 'megumi_rabbit' || pr.kind === 'megumi_nue') {
              this.pool.spawnBurst(
                pr.x,
                pr.y,
                8,
                pr.kind === 'megumi_nue' ? '#FACC15' : '#93C5FD',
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
          }
        }
      }
    }
  }

  private triggerProjectileExplosion(pr: Projectile): void {
    const owner = this.fighters[pr.ownerIndex];
    const target = this.fighters[1 - pr.ownerIndex];
    const rad = pr.explodeRadius || 90;
    this.playSfx('explosion');
    this.pool.spawnExplosion(pr.x, pr.y, rad, pr.color, this.settings.graphicsQuality);
    this.triggerShake(7, 0.2);

    if (pr.breaksPlatforms) {
      this.breakPlatformsNear(pr.x, pr.y, rad, pr.kind === 'volcano_magma' ? undefined : owner);
    }

    if (pr.kind === 'volcano_magma') {
      for (const f of this.fighters) {
        if (f.hp <= 0 || f.invulnTimer > 0 || f.megumiShadowTimer > 0) continue;
        if (Math.hypot(f.x - pr.x, f.y - 44 - pr.y) <= rad + 22) {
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
        if (Math.hypot(m.x - pr.x, m.y - 26 - pr.y) <= rad + 20) {
          const dir = m.x >= pr.x ? 1 : -1;
          this.applyDamageToMinion(null, m, pr.damage, 'fire', dir * 260, -260, 0, false);
          m.burnTimer = Math.max(m.burnTimer || 0, pr.burnDuration || 2.5);
          m.burnDps = 14;
        }
      }
      return;
    }

    if (Math.hypot(target.x - pr.x, target.y - 44 - pr.y) <= rad + 22) {
      this.applyDamage(
        owner,
        target,
        pr.damage,
        pr.skillId,
        pr.element,
        pr.knockbackX,
        pr.knockbackY,
        false,
        pr.stunDuration || 0,
        false,
        false,
        pr.castId || 0
      );
      if (pr.burnDuration) {
        target.burnTimer = Math.max(target.burnTimer, pr.burnDuration);
        target.burnDps = pr.kind === 'sukuna_fireball' ? 24 : 16;
      }
    }

    for (const m of this.minions) {
      if (m.ownerIndex === pr.ownerIndex || m.hp <= 0) continue;
      if (Math.hypot(m.x - pr.x, m.y - 26 - pr.y) <= rad + 22) {
        const dir = m.x >= pr.x ? 1 : -1;
        this.applyDamageToMinion(
          owner,
          m,
          pr.damage,
          pr.element,
          Math.abs(pr.knockbackX) * dir,
          pr.knockbackY,
          pr.stunDuration || 0,
          Boolean(pr.forceCrit)
        );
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

      const owner = this.fighters[z.ownerIndex];
      const enemy = this.fighters[1 - z.ownerIndex];

      // Continuous effects (on enemy fighter AND enemy minions!)
      const enemySubmerged = enemy.megumiShadowTimer > 0;
      if (z.kind === 'grass_trap') {
        if (!enemySubmerged && Math.abs(enemy.x - z.x) < z.radius && enemy.y <= z.y + 18 && enemy.y >= z.y - 72) {
          enemy.rootTimer = Math.max(enemy.rootTimer, 0.25);
        }
        for (const m of this.minions) {
          if (m.ownerIndex !== z.ownerIndex && Math.abs(m.x - z.x) < z.radius && m.y <= z.y + 18 && m.y >= z.y - 72) {
            m.rootTimer = Math.max(m.rootTimer || 0, 0.25);
          }
        }
      } else if (z.kind === 'gravity_field') {
        if (!enemySubmerged && Math.abs(enemy.x - z.x) < z.radius) {
          enemy.slowTimer = Math.max(enemy.slowTimer, 0.25);
        }
        for (const m of this.minions) {
          if (m.ownerIndex !== z.ownerIndex && Math.abs(m.x - z.x) < z.radius) {
            m.slowTimer = Math.max(m.slowTimer || 0, 0.25);
          }
        }
      } else if (z.kind === 'black_hole') {
        if (!enemySubmerged && Math.hypot(enemy.x - z.x, enemy.y - 44 - z.y) < z.radius * 1.5) {
          const pullDir = z.x > enemy.x ? 1 : -1;
          enemy.vx += pullDir * 1100 * dt;
        }
        for (const m of this.minions) {
          if (m.ownerIndex !== z.ownerIndex && Math.hypot(m.x - z.x, m.y - 26 - z.y) < z.radius * 1.5) {
            const pullDir = z.x > m.x ? 1 : -1;
            m.vx += pullDir * 1100 * dt;
          }
        }
      } else if (z.kind === 'gojo_blue') {
        const dist = Math.hypot(enemy.x - z.x, (enemy.y - 44) - z.y);
        if (!enemySubmerged && enemy.hp > 0 && dist < z.radius * 1.65) {
          const dx = z.x - enemy.x;
          const dy = z.y - (enemy.y - 44);
          const len = Math.max(18, Math.hypot(dx, dy));
          enemy.vx += (dx / len) * 1450 * dt;
          if (Math.abs(dy) > 12) {
            enemy.vy += (dy / len) * 620 * dt;
          }
          if (enemy.y < this.map.groundY - 6) enemy.grounded = false;
        }
        for (const m of this.minions) {
          if (m.ownerIndex === z.ownerIndex || m.hp <= 0) continue;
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
          if (!pr.active || pr.ownerIndex === z.ownerIndex || pr.sweepsEntities) continue;
          const pd = Math.hypot(pr.x - z.x, pr.y - z.y);
          if (pd < z.radius * 1.2) {
            pr.vx += ((z.x - pr.x) / Math.max(16, pd)) * 1200 * dt;
            pr.vy += ((z.y - pr.y) / Math.max(16, pd)) * 1200 * dt;
          }
        }
      } else if (z.kind === 'mine') {
        const fighterHit = !enemySubmerged && Math.abs(enemy.x - z.x) < z.radius && enemy.y <= z.y + 18 && enemy.y > z.y - 55;
        const minionHit = this.minions.some(
          (m) => m.ownerIndex !== z.ownerIndex && m.hp > 0 && Math.abs(m.x - z.x) < z.radius && m.y <= z.y + 18 && m.y > z.y - 55
        );
        if (fighterHit || minionHit) {
          this.playSfx('explosion');
          this.pool.spawnExplosion(z.x, z.y - 20, 100, '#EF4444', this.settings.graphicsQuality);
          if (fighterHit) {
            this.applyDamage(owner, enemy, z.damagePerTick, 'boom_mine', 'explosive', owner.facing * 260, -450, false, 0.4, true, false, z.castId || 0);
          }
          for (const m of this.minions) {
            if (m.ownerIndex !== z.ownerIndex && Math.hypot(m.x - z.x, m.y - 24 - z.y) < z.radius + 55) {
              const dir = m.x >= z.x ? 1 : -1;
              this.applyDamageToMinion(owner, m, z.damagePerTick, 'explosive', dir * 260, -430, 0.4, false);
            }
          }
          this.zones.splice(i, 1);
          continue;
        }
      } else if (z.kind === 'steve_block') {
        const blockHeight = 126; // 3 blocks tall (42px each)
        let blockHitAny = false;
        const touchingX = Math.abs(enemy.x - z.x) < z.radius + enemy.width * 0.4;
        const touchingY = enemy.y > z.y - blockHeight && enemy.y - enemy.height < z.y;
        if (!enemySubmerged && enemy.hp > 0 && touchingX && touchingY) {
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
        for (const m of this.minions) {
          if (m.ownerIndex === z.ownerIndex || m.hp <= 0) continue;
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
      }

      // Tick effects
      if (z.tickTimer <= 0) {
        if (z.kind === 'heal_zone') {
          z.tickTimer = 0.5;
          if (Math.abs(owner.x - z.x) < z.radius && owner.y <= z.y + 18 && owner.y >= z.y - 82) {
            const heal = owner.isRageActive ? 38 : 22;
            owner.hp = Math.min(owner.maxHp, owner.hp + heal);
          }
          if (Math.abs(enemy.x - z.x) < z.radius && enemy.y <= z.y + 18 && enemy.y >= z.y - 82) {
            this.applyDamage(owner, enemy, z.damagePerTick, 'sera_sanctuary', 'holy', 0, 0, false, 0, false, false, z.castId || 0);
          }
          for (const m of this.minions) {
            if (m.ownerIndex !== z.ownerIndex && Math.abs(m.x - z.x) < z.radius && m.y <= z.y + 18 && m.y >= z.y - 82) {
              this.applyDamageToMinion(owner, m, z.damagePerTick, 'holy', 0, 0, 0, false);
            }
          }
        } else if (z.kind === 'soup_pot') {
          z.tickTimer = 0.55;
          this.pool.spawnBurst(z.x, z.y - 36, 5, '#F97316', 60, 140, 3, 6, 0.35, this.settings.graphicsQuality, 'circle', 280);
          if (Math.abs(enemy.x - z.x) < z.radius && enemy.y <= z.y + 18 && enemy.y > z.y - 100) {
            this.applyDamage(owner, enemy, z.damagePerTick, 'chef_pot', 'fire', owner.facing * 180, -340, false, 0, false, false, z.castId || 0);
          }
          for (const m of this.minions) {
            if (m.ownerIndex !== z.ownerIndex && Math.abs(m.x - z.x) < z.radius && m.y <= z.y + 18 && m.y > z.y - 100) {
              const dir = m.x >= z.x ? 1 : -1;
              this.applyDamageToMinion(owner, m, z.damagePerTick, 'fire', dir * 180, -340, 0, false);
            }
          }
        } else if (z.kind === 'blizzard_zone') {
          z.tickTimer = 0.45;
          if (Math.abs(enemy.x - z.x) < z.radius) {
            enemy.slowTimer = Math.max(enemy.slowTimer, 1.0);
            this.applyDamage(owner, enemy, z.damagePerTick, 'glac_blizzard', 'ice', 0, 0, false, 0, false, false, z.castId || 0);
          }
          for (const m of this.minions) {
            if (m.ownerIndex !== z.ownerIndex && Math.abs(m.x - z.x) < z.radius) {
              m.slowTimer = Math.max(m.slowTimer || 0, 1.0);
              this.applyDamageToMinion(owner, m, z.damagePerTick, 'ice', 0, 0, 0, false);
            }
          }
        } else if (z.kind === 'gojo_blue') {
          z.tickTimer = 0.35;
          if (Math.hypot(enemy.x - z.x, (enemy.y - 44) - z.y) < z.radius * 0.85) {
            this.applyDamage(owner, enemy, z.damagePerTick, 'gojo_blue', 'gravity', 0, -90, false, 0, false, false, z.castId || 0);
          }
          for (const m of this.minions) {
            if (m.ownerIndex !== z.ownerIndex && Math.hypot(m.x - z.x, (m.y - 26) - z.y) < z.radius * 0.85) {
              this.applyDamageToMinion(owner, m, z.damagePerTick, 'gravity', 0, -90, 0, false);
            }
          }
        } else if (z.kind === 'grass_trap') {
          z.tickTimer = 0.45;
          if (z.damagePerTick > 0 && Math.abs(enemy.x - z.x) < z.radius && enemy.y <= z.y + 18 && enemy.y >= z.y - 72) {
            this.applyDamage(owner, enemy, z.damagePerTick, 'bo_grass', 'chaos', 0, 0, false, 0, false, false, z.castId || 0);
          }
          for (const m of this.minions) {
            if (z.damagePerTick > 0 && m.ownerIndex !== z.ownerIndex && Math.abs(m.x - z.x) < z.radius && m.y <= z.y + 18 && m.y >= z.y - 72) {
              this.applyDamageToMinion(owner, m, z.damagePerTick, 'chaos', 0, 0, 0, false);
            }
          }
        } else if (z.kind === 'black_hole' || z.kind === 'gravity_field') {
          z.tickTimer = 0.45;
          if (z.damagePerTick > 0 && Math.abs(enemy.x - z.x) < z.radius) {
            const canonicalId = z.kind === 'black_hole' ? 'grav_hole' : 'grav_field';
            this.applyDamage(owner, enemy, z.damagePerTick, canonicalId, 'chaos', 0, 0, false, 0, false, false, z.castId || 0);
          }
          for (const m of this.minions) {
            if (z.damagePerTick > 0 && m.ownerIndex !== z.ownerIndex && Math.abs(m.x - z.x) < z.radius) {
              this.applyDamageToMinion(owner, m, z.damagePerTick, 'chaos', 0, 0, 0, false);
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
              const metalMult = f.def.isMetallic ? 1.35 : 1.0;
              const defMit = 100 / (100 + Math.max(0, f.tankerTimer > 0 ? f.baseDefense * 1.5 : f.baseDefense));
              const dmg = Math.max(1, Math.round(z.damagePerTick * metalMult * defMit));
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
        } else if (z.kind === 'delayed_bomb') {
          this.playSfx('explosion');
          this.pool.spawnExplosion(z.x, z.y - 16, z.radius, z.color, this.settings.graphicsQuality);
          if (Math.hypot(enemy.x - z.x, enemy.y - z.y) < z.radius + 20) {
            this.applyDamage(owner, enemy, z.damagePerTick, 'bomb', 'explosive', owner.facing * 260, -280, false, 0.3, false, false, z.castId || 0);
          }
          for (const m of this.minions) {
            if (m.ownerIndex !== z.ownerIndex && Math.hypot(m.x - z.x, m.y - z.y) < z.radius + 20) {
              const dir = m.x >= z.x ? 1 : -1;
              this.applyDamageToMinion(owner, m, z.damagePerTick, 'explosive', dir * 260, -280, 0.3, false);
            }
          }
        } else if (z.kind === 'black_hole') {
          this.playSfx('explosion');
          this.pool.spawnExplosion(z.x, z.y, z.radius, '#8B5CF6', this.settings.graphicsQuality);
          if (Math.hypot(enemy.x - z.x, enemy.y - 45 - z.y) < z.radius) {
            this.applyDamage(owner, enemy, 65, 'grav_hole', 'gravity', owner.facing * 320, -340, false, 0.4, true, false, z.castId || 0);
          }
          for (const m of this.minions) {
            if (m.ownerIndex !== z.ownerIndex && Math.hypot(m.x - z.x, m.y - 26 - z.y) < z.radius) {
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
    const chaosGrav = this.chaosModifier ? this.chaosModifier.gravityMult : 1;
    const grav = 1650 * this.map.gravityScale * chaosGrav;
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
      m.freezeTimer = Math.max(0, (m.freezeTimer || 0) - dt);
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
      const enemy = this.fighters[1 - m.ownerIndex];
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
              const platCenter = plat.x + plat.w * 0.5;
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
        if (this.chaosModifier) speed *= this.chaosModifier.speedMult;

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
              if (
                plat.y < m.y - 25 &&
                plat.y >= m.y - 235 &&
                m.x >= plat.x - 85 &&
                m.x <= plat.x + plat.w + 85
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
          if (
            m.x >= plat.x - 10 &&
            m.x <= plat.x + plat.w + 10 &&
            prevY <= plat.y + 12 &&
            m.y >= plat.y
          ) {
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
          m.kind === 'shadow_clone' ? 'ninja_clones' : 'mtb_minions',
          m.kind === 'shadow_clone' ? 'shadow' : 'chaos',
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

  private handleRoundKO(): void {
    this.playSfx('heavy');
    this.triggerShake(14, 0.4);
    const p1 = this.fighters[0];
    const p2 = this.fighters[1];

    if (this.kothZone && this.kothZone.progress[0] >= 100) {
      p1.roundsWon += 1;
      p2.hp = 0;
    } else if (this.kothZone && this.kothZone.progress[1] >= 100) {
      p2.roundsWon += 1;
      p1.hp = 0;
    } else if (p1.hp <= 0 && p2.hp > 0) {
      p2.roundsWon += 1;
      p2.kills += 1;
    } else if (p2.hp <= 0 && p1.hp > 0) {
      p1.roundsWon += 1;
      p1.kills += 1;
    } else {
      // Double KO
      p1.roundsWon += 1;
      p2.roundsWon += 1;
    }

    this.roundEndTimer = 2.1;
    this.emitHud();
  }

  private handleRoundTimeOut(): void {
    const p1 = this.fighters[0];
    const p2 = this.fighters[1];
    if (this.kothZone && this.kothZone.progress[0] !== this.kothZone.progress[1]) {
      if (this.kothZone.progress[0] > this.kothZone.progress[1]) p1.roundsWon += 1;
      else p2.roundsWon += 1;
    } else {
      const p1Pct = p1.hp / p1.maxHp;
      const p2Pct = p2.hp / p2.maxHp;
      if (p1Pct > p2Pct) p1.roundsWon += 1;
      else if (p2Pct > p1Pct) p2.roundsWon += 1;
      else {
        p1.roundsWon += 1;
        p2.roundsWon += 1;
      }
    }
    this.roundEndTimer = 1.8;
    this.emitHud();
  }

  private advanceRoundOrFinish(): void {
    const p1 = this.fighters[0];
    const p2 = this.fighters[1];

    // Survival Mode: Endless waves until P1 is KO'd!
    if (this.config.mode === 'survival') {
      if (p1.hp <= 0) {
        this.finishMatch();
        return;
      }
      this.survivalWave += 1;
      this.currentRound = this.survivalWave;
      this.roundIntroTimer = 1.3;
      this.timeRemaining = this.config.roundTime === 0 ? -1 : this.config.roundTime;
      this.zones = [];
      this.minions = [];
      this.pool.clearAll();
      this.botAi.reset();

      // Heal P1 by 32% Max HP & reset cooldowns
      p1.x = this.map.worldWidth * 0.36;
      p1.y = this.map.groundY;
      p1.vx = 0;
      p1.vy = 0;
      p1.facing = 1;
      p1.hp = Math.min(p1.maxHp, Math.round(p1.hp + p1.maxHp * 0.32));
      p1.delayedHp = p1.hp;
      p1.skillCooldowns = [0, 0, 0];
      p1.stunTimer = 0;
      p1.rootTimer = 0;
      p1.slowTimer = 0;
      p1.burnTimer = 0;
      p1.freezeTimer = 0;
      p1.timeStopTimer = 0;
      p1.milkCharge = 0;
      p1.activeBeam = null;
      p1.animState = 'idle';
      p1.copyLockedThisRound = false;
      p1.copyUsedThisRound = false;
      p1.copiedSkill = null;
      p1.copyableSkills = [];
      p1.skillHitCounts = {};
      p1.adaptationCounts = {};
      p1.adaptedSkills.clear();
      p1.countedCastIds.clear();
      p1.shadowExecTimer = 0;
      p1.shadowExecCastId = 0;
      p1.gojoContactCooldown = 0;
      p1.infinityTimer = 0;
      p1.infinityUsedThisRound = false;
      p1.sukunaDashComboTimer = 0;
      p1.sukunaCounterTimer = 0;
      p1.sukunaBarrageTimer = 0;
      p1.sukunaBarrageKind = null;
      p1.megumiShadowTimer = 0;
      p1.megumiShadowCooldown = 0;
      p1.attachedVineId = null;
      p1.vineCooldown = 0;
      this.resetStageHazards();

      // Spawn fresh scaled Bot enemy for next Wave!
      const nextChar = CHARACTERS[Math.floor(Math.random() * CHARACTERS.length)];
      const freshEnemy = this.createFighter(1, nextChar, [], this.map.worldWidth * 0.64);
      const hpScale = Math.min(1.85, 0.92 + this.survivalWave * 0.09);
      const dmgScale = Math.min(1.55, 0.92 + this.survivalWave * 0.06);
      freshEnemy.maxHp = Math.round(freshEnemy.maxHp * hpScale);
      freshEnemy.hp = freshEnemy.maxHp;
      freshEnemy.delayedHp = freshEnemy.maxHp;
      freshEnemy.baseDamage = freshEnemy.baseDamage * dmgScale;
      freshEnemy.facing = -1;
      this.fighters[1] = freshEnemy;
      this.emitHud();
      return;
    }

    const roundsNeeded = Math.ceil(this.config.totalRounds / 2);

    if (
      p1.roundsWon >= roundsNeeded ||
      p2.roundsWon >= roundsNeeded ||
      this.currentRound >= this.config.totalRounds
    ) {
      this.finishMatch();
      return;
    }

    // Start Next Round
    this.currentRound += 1;
    this.roundIntroTimer = 1.4;
    this.rageCutin = null;
    this.timeRemaining = this.config.roundTime === 0 ? -1 : this.config.roundTime;
    this.zones = [];
    this.minions = [];
    this.pool.clearAll();
    this.botAi.reset();

    for (let i = 0; i < 2; i++) {
      const f = this.fighters[i];
      f.x = i === 0 ? this.map.worldWidth * 0.36 : this.map.worldWidth * 0.64;
      f.y = this.map.groundY;
      f.vx = 0;
      f.vy = 0;
      f.facing = i === 0 ? 1 : -1;
      f.hp = f.maxHp;
      f.delayedHp = f.maxHp;
      f.rage = 0;
      f.isRageActive = false;
      f.rageRemaining = 0;
      f.stunTimer = 0;
      f.rootTimer = 0;
      f.slowTimer = 0;
      f.burnTimer = 0;
      f.freezeTimer = 0;
      f.timeStopTimer = 0;
      f.skillCooldowns = [0, 0, 0];
      f.copyLockedThisRound = false;
      f.copyUsedThisRound = false;
      f.milkCharge = 0;
      f.activeBeam = null;
      f.rollingTimer = 0;
      f.invisTimer = 0;
      f.infinityTimer = 0;
      f.infinityUsedThisRound = false;
      f.attachedVineId = null;
      f.vineAngle = 0;
      f.vineAngularVel = 0;
      f.vineCooldown = 0;
      f.animState = 'idle';
      // Mahoraga adaptation resets per round, while Copy remains unlocked & usable across the whole match!
      f.adaptationCounts = {};
      f.adaptedSkills.clear();
      f.countedCastIds.clear();
      f.shadowExecTimer = 0;
      f.shadowExecCastId = 0;
      f.gojoContactCooldown = 0;
      f.sukunaDashComboTimer = 0;
      f.sukunaCounterTimer = 0;
      f.sukunaBarrageTimer = 0;
      f.sukunaBarrageKind = null;
      f.megumiShadowTimer = 0;
      f.megumiShadowCooldown = 0;
    }
    this.initModeForRound();
    this.resetStageHazards();
    this.emitHud();
  }

  private finishMatch(): void {
    this.isMatchOver = true;
    const p1 = this.fighters[0];
    const p2 = this.fighters[1];

    let winner: 'p1' | 'p2' | 'draw' = 'draw';
    if (this.config.mode === 'survival') {
      winner = this.survivalWave >= 3 ? 'p1' : 'p2';
    } else if (p1.roundsWon > p2.roundsWon) {
      winner = 'p1';
    } else if (p2.roundsWon > p1.roundsWon) {
      winner = 'p2';
    }

    if (!this.isDemo) {
      soundEngine.playMusic('none');
      this.playSfx(winner === 'p1' ? 'victory' : 'defeat');
    }

    // Calculate Hardcore Scarce Currency Rewards (Anti-farming)
    const breakdown: { label: string; amount: number }[] = [];
    const isBotMatch =
      this.config.mode !== 'local_1v1' &&
      this.config.mode !== 'online_host' &&
      this.config.mode !== 'online_guest' &&
      this.config.mode !== 'online_spectator';
    const diff = this.config.botDifficulty;

    if (!isBotMatch) {
      breakdown.push({
        label:
          this.config.mode === 'online_spectator'
            ? 'Khán giả Online (Không tính xu)'
            : this.isOnlineHost || this.isOnlineGuest
              ? 'Đấu Online 1v1 (Không tính xu)'
              : 'Chế độ 1v1 Đối Kháng (Không thưởng xu)',
        amount: 0,
      });
    } else if (this.config.mode === 'survival') {
      const wavesCleared = Math.max(0, this.survivalWave - (p1.hp <= 0 ? 1 : 0));
      if (diff === 'easy') {
        breakdown.push({ label: `Survival Wave ${this.survivalWave} (Easy)`, amount: wavesCleared });
      } else {
        const diffRate = diff === 'expert' ? 9 : diff === 'hard' ? 6 : 4;
        const waveCoins = wavesCleared * diffRate;
        if (waveCoins > 0) {
          breakdown.push({ label: `Vượt ${wavesCleared} Wave Survival`, amount: waveCoins });
        }
      }
    } else if (winner !== 'p1') {
      breakdown.push({ label: 'Thất bại / Hòa (Chỉ thắng Bot mới nhận xu)', amount: 0 });
    } else {
      const roundScale = this.config.totalRounds === 1 ? 0.5 : this.config.totalRounds === 5 ? 1.25 : 1;
      const baseWin =
        diff === 'expert' ? 30 : diff === 'hard' ? 16 : diff === 'normal' ? 8 : 3;
      const modeMult =
        this.config.mode === 'random_chaos' || this.config.mode === 'koth' ? 1.15 : 1;
      const scaledWin = Math.max(1, Math.floor(baseWin * roundScale * modeMult));
      breakdown.push({
        label: `Thắng ${this.config.mode.toUpperCase()} (${diff.toUpperCase()})`,
        amount: scaledWin,
      });

      if (diff !== 'easy' && p1.kills > 0) {
        const killRate = diff === 'expert' ? 3 : diff === 'hard' ? 2 : 1;
        const killBonus = Math.floor(p1.kills * killRate * (this.config.totalRounds === 1 ? 0.5 : 1));
        if (killBonus > 0) {
          breakdown.push({ label: `Hạ gục (${p1.kills})`, amount: killBonus });
        }
      }

      if ((diff === 'hard' || diff === 'expert') && p1.maxCombo >= 12) {
        breakdown.push({
          label: `Combo kỹ thuật (${p1.maxCombo} Hits)`,
          amount: diff === 'expert' ? 8 : 5,
        });
      }

      if (diff !== 'easy' && this.config.totalRounds >= 3 && p2.kills === 0) {
        breakdown.push({ label: 'Chiến thắng áp đảo (Không mất mạng)', amount: 4 });
      }
    }

    // Check newly unlocked Achievements (Strict Bot Normal+ validation)
    const unlockedAch: string[] = [];
    const checkAch = (id: string, cond: boolean) => {
      if (cond && !this.saveData.stats.unlockedAchievements.includes(id)) {
        const def = ACHIEVEMENTS.find((a) => a.id === id);
        if (def) {
          unlockedAch.push(def.id);
          breakdown.push({ label: `Thành tích: ${def.title}`, amount: def.reward });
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
        this.config.mode !== 'survival' &&
        diff === 'expert' &&
        this.config.totalRounds >= 3 &&
        p2.roundsWon === 0
    );
    checkAch(
      'ach_clutch_comeback',
      winner === 'p1' &&
        isBotMatch &&
        this.config.mode !== 'survival' &&
        hardOrExpert &&
        this.p1MinHpPct <= 0.1
    );
    checkAch(
      'ach_no_acc_expert',
      winner === 'p1' &&
        isBotMatch &&
        this.config.mode !== 'survival' &&
        diff === 'expert' &&
        this.config.totalRounds >= 3 &&
        this.config.p1Accessories.length === 0
    );
    checkAch(
      'ach_survival_5',
      this.config.mode === 'survival' && diff !== 'easy' && this.survivalWave >= 5
    );
    checkAch(
      'ach_survival_10',
      this.config.mode === 'survival' && hardOrExpert && this.survivalWave >= 10
    );
    checkAch(
      'ach_koth_master',
      this.config.mode === 'koth' &&
        winner === 'p1' &&
        diff !== 'easy' &&
        this.saveData.stats.kothWins + 1 >= 5
    );
    checkAch(
      'ach_chaos_master',
      this.config.mode === 'random_chaos' &&
        winner === 'p1' &&
        hardOrExpert &&
        this.saveData.stats.chaosWins + 1 >= 5
    );
    checkAch(
      'ach_ten_kills',
      isBotMatch && diff !== 'easy' && this.saveData.stats.totalKills + p1.kills >= 50
    );
    checkAch(
      'ach_kills_200',
      isBotMatch && diff !== 'easy' && this.saveData.stats.totalKills + p1.kills >= 200
    );

    const coinsEarned = breakdown.reduce((sum, b) => sum + b.amount, 0);

    this.emitHud();
    this.onMatchComplete({
      winner,
      p1CharId: p1.def.id,
      p2CharId: p2.def.id,
      p1Rounds: p1.roundsWon,
      p2Rounds: p2.roundsWon,
      mode: this.config.mode,
      botDifficulty: this.config.botDifficulty as BotDifficulty,
      durationSeconds: Math.round(this.matchElapsed),
      p1Stats: {
        damageDealt: p1.damageDealt,
        maxCombo: p1.maxCombo,
        critsLanded: p1.critsLanded,
        kills: p1.kills,
        skillsUsed: p1.skillsUsed,
        rageUsed: p1.rageUsed,
        blocksLanded: p1.blocksLanded,
        dashesUsed: p1.dashesUsed,
        platformsBroken: p1.platformsBroken,
      },
      p2Stats: {
        damageDealt: p2.damageDealt,
        maxCombo: p2.maxCombo,
        critsLanded: p2.critsLanded,
        kills: p2.kills,
        skillsUsed: p2.skillsUsed,
        rageUsed: p2.rageUsed,
        blocksLanded: p2.blocksLanded,
        dashesUsed: p2.dashesUsed,
        platformsBroken: p2.platformsBroken,
      },
      coinsEarned,
      coinBreakdown: breakdown,
      unlockedAchievements: unlockedAch,
      survivalWave: this.config.mode === 'survival' ? this.survivalWave : undefined,
      p1MinHpPct: this.p1MinHpPct,
      hadAccessories: this.config.p1Accessories.length > 0,
      mapId: this.map.id,
      weather: this.weather,
      flawlessWin: winner === 'p1' && p2.roundsWon === 0 && this.config.mode !== 'survival',
    });
  }

  private refreshBuffList(f: FighterEntity): void {
    f.buffs = [];
    if (f.isRageActive) {
      f.buffs.push({
        id: 'rage',
        name: f.def.id === 'megumi' ? 'Ma Hư La (50%)' : 'RAGE',
        type: 'buff',
        remaining: f.rageRemaining,
        duration: f.def.id === 'sukuna' ? 8.5 : 10,
        color: f.def.id === 'sukuna' ? '#F43F5E' : f.def.id === 'megumi' ? '#38BDF8' : '#F59E0B',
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
      f.buffs.push({ id: 'infinity', name: 'Vô Hạ Hạn', type: 'buff', remaining: f.infinityTimer, duration: 10, color: '#38BDF8' });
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
      f.buffs.push({ id: 'root', name: 'Trói Chân', type: 'debuff', remaining: f.rootTimer, duration: 3, color: '#22C55E' });
    }
    if (f.burnTimer > 0) {
      f.buffs.push({ id: 'burn', name: 'Thiêu Đốt', type: 'debuff', remaining: f.burnTimer, duration: 3, color: '#F97316' });
    }
    if (f.slowTimer > 0) {
      f.buffs.push({ id: 'slow', name: 'Làm Chậm', type: 'debuff', remaining: f.slowTimer, duration: 2.5, color: '#38BDF8' });
    }
    if (f.timeStopTimer > 0) {
      f.buffs.push({ id: 'tstop', name: 'Ngưng Đọng', type: 'debuff', remaining: f.timeStopTimer, duration: 2, color: '#2DD4BF' });
    }
  }

  private buildHudSnapshot(): HudSnapshot {
    const mapSnap = (f: FighterEntity, opp: FighterEntity) => {
      const rel = getCounterRelation(f.def.id, opp.def.id);
      const koDraining = f.hp <= 0 && this.roundEndTimer > 0;
      const shownHp = koDraining ? Math.max(0, Math.ceil(f.delayedHp)) : Math.ceil(f.hp);
      const shownDelayedHp = koDraining
        ? Math.min(f.maxHp, Math.ceil(f.delayedHp + (f.delayedHp > 0 ? f.maxHp * 0.035 : 0)))
        : Math.ceil(f.delayedHp);
      const gojoLocked = f.def.id === 'gojo' && f.isRageActive;
      return {
        id: f.def.id,
        name: f.def.name,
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
          gojoLocked,
          gojoLocked || f.copyLockedThisRound,
          gojoLocked,
        ] as [boolean, boolean, boolean],
        adaptedSkillNames: Array.from(f.adaptedSkills).map(
          (id) => opp.def.skills.find((s) => s.id === id)?.name || id
        ),
        isInvisible: f.invisTimer > 0,
        infinityTimer: f.infinityTimer,
        roundsWon: f.roundsWon,
        counterStatus: rel.relation,
        counterReason: rel.reason,
      };
    };

    let roundBanner: string | null = null;
    if (this.roundIntroTimer > 0.45) {
      roundBanner =
        this.config.mode === 'survival'
          ? `WAVE ${this.survivalWave}`
          : `ROUND ${this.currentRound}`;
    } else if (this.roundIntroTimer > 0) {
      roundBanner = 'FIGHT!';
    } else if (this.roundEndTimer > 0) {
      if (this.kothZone && (this.kothZone.progress[0] >= 100 || this.kothZone.progress[1] >= 100)) {
        roundBanner = 'HILL CAPTURED!';
      } else {
        roundBanner = this.fighters[0].hp <= 0 || this.fighters[1].hp <= 0 ? 'K.O!' : 'TIME UP!';
      }
    }

    return {
      p1: mapSnap(this.fighters[0], this.fighters[1]),
      p2: mapSnap(this.fighters[1], this.fighters[0]),
      mode: this.config.mode,
      currentRound: this.currentRound,
      totalRounds: this.config.totalRounds,
      timeRemaining: this.timeRemaining,
      weather: this.weather,
      weatherTransition: 0,
      roundBanner,
      isMatchOver: this.isMatchOver,
      kothProgress: this.kothZone ? [...this.kothZone.progress] as [number, number] : undefined,
      kothOwner: this.kothZone ? this.kothZone.owner : undefined,
      kothContested: this.kothZone ? this.kothZone.contested : undefined,
      survivalWave: this.config.mode === 'survival' ? this.survivalWave : undefined,
      chaosModifierName: this.chaosModifier ? this.chaosModifier.name : null,
    };
  }

  private emitHud(): void {
    this.onHudUpdate(this.buildHudSnapshot());
  }

  private render(): void {
    this.renderer.renderBattle(
      this.ctx,
      this.canvas.width,
      this.canvas.height,
      this.globalTime,
      this.map,
      this.camera,
      this.fighters,
      this.pool,
      this.zones,
      this.minions,
      this.weather,
      this.screenFlashAlpha,
      this.screenFlashColor,
      this.settings.graphicsQuality,
      this.config.mode === 'local_1v1' || this.isOnlineHost || this.isOnlineGuest ? 'P2' : 'BOT',
      this.kothZone,
      this.platformBrokenTimers,
      this.vineStates,
      this.rageCutin
    );
  }
}
