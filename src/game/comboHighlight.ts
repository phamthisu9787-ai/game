import { DynamicCamera } from './camera';
import { getCharacterById } from './characters';
import { FighterEntity } from './fighterModel';
import { GroundZone, MinionEntity, ParticlePool, Projectile } from './particles';
import {
  ComboHighlightClip,
  GraphicsQuality,
  MapDef,
  NetCombatEvent,
  NetFighterState,
  ReplayFrame,
} from './types';
import { soundEngine } from './audio';

interface ActiveComboTracker {
  attackerIndex: number;
  attackerCharId: string;
  attackerName: string;
  victimName: string;
  team: 0 | 1;
  startTime: number;
  lastHitTime: number;
  peakTime: number;
  peakHits: number;
  totalDamage: number;
  koScored: boolean;
  hadRage: boolean;
  endedAt: number | null;
}

const MAX_BUFFER_SECONDS = 8.5;
const MAX_CLIP_DURATION = 5.6;
const MAX_SAVED_CLIPS = 3;
const NEAR_KO_BEFORE_SECONDS = 3.4;
const NEAR_KO_AFTER_SECONDS = 0.9;

export function trimClipToNearKo(
  clip: ComboHighlightClip,
  secondsBefore = NEAR_KO_BEFORE_SECONDS,
  secondsAfter = NEAR_KO_AFTER_SECONDS
): ComboHighlightClip {
  if (!clip || !Array.isArray(clip.frames) || clip.frames.length < 2) {
    return { ...clip, clipKind: 'near_ko' };
  }
  const frames = clip.frames;
  // Find the first frame where a fighter hits 0 HP (preferring the latest K.O. transition in the clip)
  let koIdx = -1;
  for (let i = 1; i < frames.length; i++) {
    const prev = frames[i - 1];
    const curr = frames[i];
    const hadNewKo = curr.fighters.some((fg) => {
      if (fg.hp > 0) return false;
      const old = prev.fighters.find((p) => p.index === fg.index);
      return old ? old.hp > 0 : false;
    });
    if (hadNewKo) koIdx = i;
  }
  if (koIdx < 0) {
    for (let i = frames.length - 1; i >= 0; i--) {
      if (frames[i].fighters.some((fg) => fg.hp <= 0)) {
        koIdx = i;
        break;
      }
    }
  }
  const anchorTime =
    koIdx >= 0
      ? frames[koIdx].t
      : Math.max(0, Math.min(clip.duration, clip.peakRelativeTime || frames[frames.length - 1].t));
  const rawStart = Math.max(0, anchorTime - secondsBefore);
  const rawEnd = koIdx >= 0 ? anchorTime + secondsAfter : frames[frames.length - 1].t;
  let sliced = frames.filter((f) => f.t >= rawStart && f.t <= rawEnd);
  if (sliced.length < 4) {
    sliced = frames.slice(Math.max(0, frames.length - Math.min(frames.length, 32)));
  }
  const baseT = sliced[0].t;
  const renormalized = sliced.map((f) => ({
    ...f,
    t: Number((f.t - baseT).toFixed(3)),
  }));
  const duration = Math.max(0.5, renormalized[renormalized.length - 1].t);
  const peakRelativeTime = Math.max(0.1, Math.min(duration, anchorTime - baseT));
  const baseLabel = clip.koScored || koIdx >= 0 ? 'Gần K.O.' : 'Pha Kết Thúc';
  return {
    ...clip,
    clipKind: 'near_ko',
    title: `${baseLabel} · ${clip.attackerName} (${clip.peakHits} Hits)`,
    duration,
    peakRelativeTime,
    frames: renormalized,
  };
}

export class ComboHighlightRecorder {
  private frames: ReplayFrame[] = [];
  private activeCombos = new Map<number, ActiveComboTracker>();
  private bestFallback: ActiveComboTracker | null = null;
  private lastKoTracker: ActiveComboTracker | null = null;
  private lastKoCapturedClip: ComboHighlightClip | null = null;
  private lastKoPendingTime: number | null = null;
  private clips: ComboHighlightClip[] = [];
  private clipSeq = 0;

  public resetBufferOnRoundStart(): void {
    // Keep already-captured clips across rounds, just clear transient rolling buffer & active combos
    this.frames = [];
    this.activeCombos.clear();
    this.lastKoPendingTime = null;
  }

  public onHit(
    globalTime: number,
    attackerIndex: number,
    attackerCharId: string,
    attackerName: string,
    victimName: string,
    team: 0 | 1,
    comboCount: number,
    damage: number,
    koScored: boolean,
    hadRage: boolean
  ): void {
    const existing = this.activeCombos.get(attackerIndex);
    if (existing && existing.endedAt === null) {
      existing.lastHitTime = globalTime;
      if (comboCount >= existing.peakHits) {
        existing.peakHits = comboCount;
        existing.peakTime = globalTime;
      }
      existing.totalDamage += damage;
      existing.victimName = victimName;
      if (koScored) existing.koScored = true;
      if (hadRage) existing.hadRage = true;
    } else {
      const tracker: ActiveComboTracker = {
        attackerIndex,
        attackerCharId,
        attackerName,
        victimName,
        team,
        startTime: Math.max(0, globalTime - 0.85),
        lastHitTime: globalTime,
        peakTime: globalTime,
        peakHits: Math.max(1, comboCount),
        totalDamage: damage,
        koScored,
        hadRage,
        endedAt: null,
      };
      this.activeCombos.set(attackerIndex, tracker);
    }

    // Track fallback best burst/KO in case no 2+ hit combo occurs
    const fallbackScore =
      comboCount * 110 + damage * 0.65 + (koScored ? 340 : 0) + (hadRage ? 80 : 0);
    const prevFallbackScore = this.bestFallback
      ? this.bestFallback.peakHits * 110 +
        this.bestFallback.totalDamage * 0.65 +
        (this.bestFallback.koScored ? 340 : 0) +
        (this.bestFallback.hadRage ? 80 : 0)
      : -1;
    if (fallbackScore > prevFallbackScore) {
      this.bestFallback = {
        attackerIndex,
        attackerCharId,
        attackerName,
        victimName,
        team,
        startTime: Math.max(0, globalTime - 1.3),
        lastHitTime: globalTime,
        peakTime: globalTime,
        peakHits: Math.max(1, comboCount),
        totalDamage: damage,
        koScored,
        hadRage,
        endedAt: globalTime,
      };
    }

    if (koScored) {
      this.lastKoTracker = {
        attackerIndex,
        attackerCharId,
        attackerName,
        victimName,
        team,
        startTime: Math.max(0, globalTime - NEAR_KO_BEFORE_SECONDS),
        lastHitTime: globalTime,
        peakTime: globalTime,
        peakHits: Math.max(1, comboCount),
        totalDamage: damage,
        koScored: true,
        hadRage,
        endedAt: globalTime,
      };
      this.lastKoPendingTime = globalTime;
    }
  }

  public markComboEnded(attackerIndex: number, globalTime: number): void {
    const tracker = this.activeCombos.get(attackerIndex);
    if (tracker && tracker.endedAt === null) {
      tracker.endedAt = globalTime;
    }
  }

  public flushActive(globalTime: number, mapId: string): void {
    for (const tracker of this.activeCombos.values()) {
      if (tracker.endedAt === null) {
        tracker.endedAt = globalTime;
      }
      this.tryCommitTracker(tracker, mapId, true);
    }
    this.activeCombos.clear();
  }

  public recordFrame(frame: ReplayFrame, mapId: string): void {
    this.frames.push(frame);
    const cutoff = frame.globalTime - MAX_BUFFER_SECONDS;
    while (this.frames.length > 0 && this.frames[0].globalTime < cutoff) {
      this.frames.shift();
    }

    // Capture near-K.O. clip once ~0.9s aftermath has been recorded
    if (
      this.lastKoPendingTime !== null &&
      this.lastKoTracker &&
      frame.globalTime >= this.lastKoPendingTime + NEAR_KO_AFTER_SECONDS
    ) {
      const captured = this.sliceNearKoFromBuffer(this.lastKoTracker, mapId);
      if (captured) this.lastKoCapturedClip = captured;
      this.lastKoPendingTime = null;
    }

    // Commit combos once ~0.75s aftermath has been captured
    for (const [idx, tracker] of this.activeCombos.entries()) {
      const endTarget = (tracker.endedAt ?? tracker.lastHitTime) + 0.75;
      if (tracker.endedAt !== null && frame.globalTime >= endTarget) {
        this.tryCommitTracker(tracker, mapId, false);
        this.activeCombos.delete(idx);
      }
    }
  }

  private sliceNearKoFromBuffer(
    tracker: ActiveComboTracker,
    mapId: string
  ): ComboHighlightClip | null {
    if (this.frames.length < 4) return null;
    const rawEnd = tracker.lastHitTime + NEAR_KO_AFTER_SECONDS;
    const rawStart = Math.max(0, tracker.lastHitTime - NEAR_KO_BEFORE_SECONDS);
    let slice = this.frames.filter(
      (f) => f.globalTime >= rawStart && f.globalTime <= rawEnd
    );
    if (slice.length < 4) {
      slice = this.frames.slice(Math.max(0, this.frames.length - Math.min(this.frames.length, 48)));
    }
    if (slice.length < 4) return null;
    const baseTime = slice[0].globalTime;
    const normalizedFrames: ReplayFrame[] = slice.map((f) => ({
      ...f,
      t: Number((f.globalTime - baseTime).toFixed(3)),
      fighters: f.fighters.map((fg) => ({ ...fg })),
      projectiles: f.projectiles.map((pr) => ({ ...pr })),
      zones: f.zones.map((z) => ({ ...z })),
      minions: f.minions.map((m) => ({ ...m })),
      events: f.events.map((e) => ({ ...e })),
    }));
    const duration = Math.max(0.5, normalizedFrames[normalizedFrames.length - 1].t);
    const peakRelativeTime = Math.max(0.1, Math.min(duration, tracker.lastHitTime - baseTime));
    return {
      id: `ko_${++this.clipSeq}`,
      title: `Gần K.O. · ${tracker.attackerName} (${tracker.peakHits} Hits)`,
      attackerIndex: tracker.attackerIndex,
      attackerCharId: tracker.attackerCharId,
      attackerName: tracker.attackerName,
      victimName: tracker.victimName,
      team: tracker.team,
      peakHits: tracker.peakHits,
      totalDamage: Math.round(tracker.totalDamage),
      koScored: true,
      hadRage: tracker.hadRage,
      score: Math.round(1000 + tracker.peakHits * 40 + tracker.totalDamage * 0.35),
      mapId,
      duration,
      peakRelativeTime,
      frames: normalizedFrames,
      clipKind: 'near_ko',
    };
  }

  private computeScore(t: ActiveComboTracker): number {
    return Math.round(
      t.peakHits * 115 +
        t.totalDamage * 0.65 +
        (t.koScored ? 320 : 0) +
        (t.hadRage ? 80 : 0) +
        (t.peakHits >= 6 ? 120 : 0)
    );
  }

  private tryCommitTracker(tracker: ActiveComboTracker, mapId: string, force: boolean): void {
    const qualifies =
      tracker.peakHits >= 2 || tracker.koScored || tracker.totalDamage >= 160;
    if (!qualifies && !force) return;
    if (this.frames.length < 4) return;

    const rawEnd = tracker.lastHitTime + 0.85;
    const rawStart = Math.max(tracker.startTime, rawEnd - MAX_CLIP_DURATION);
    const slice = this.frames.filter(
      (f) => f.globalTime >= rawStart && f.globalTime <= rawEnd
    );
    if (slice.length < 4) return;

    const score = this.computeScore(tracker);
    const baseTime = slice[0].globalTime;
    const normalizedFrames: ReplayFrame[] = slice.map((f) => ({
      ...f,
      t: Number((f.globalTime - baseTime).toFixed(3)),
      fighters: f.fighters.map((fg) => ({ ...fg })),
      projectiles: f.projectiles.map((pr) => ({ ...pr })),
      zones: f.zones.map((z) => ({ ...z })),
      minions: f.minions.map((m) => ({ ...m })),
      events: f.events.map((e) => ({ ...e })),
    }));
    const duration = Math.max(
      0.5,
      normalizedFrames[normalizedFrames.length - 1].t
    );
    const peakRelativeTime = Math.max(
      0.1,
      Math.min(duration, tracker.peakTime - baseTime)
    );

    const clip: ComboHighlightClip = {
      id: `clip_${++this.clipSeq}`,
      title: `${tracker.attackerName} · ${tracker.peakHits} Hits`,
      attackerIndex: tracker.attackerIndex,
      attackerCharId: tracker.attackerCharId,
      attackerName: tracker.attackerName,
      victimName: tracker.victimName,
      team: tracker.team,
      peakHits: tracker.peakHits,
      totalDamage: Math.round(tracker.totalDamage),
      koScored: tracker.koScored,
      hadRage: tracker.hadRage,
      score,
      mapId,
      duration,
      peakRelativeTime,
      frames: normalizedFrames,
    };

    // Merge if overlapping with an existing clip by same attacker, keeping better score
    const overlapIdx = this.clips.findIndex(
      (c) =>
        c.attackerIndex === clip.attackerIndex &&
        Math.abs(c.totalDamage - clip.totalDamage) < 45 &&
        c.peakHits <= clip.peakHits &&
        Math.abs((c.frames[0]?.globalTime || 0) - baseTime) < 2.2
    );
    if (overlapIdx >= 0) {
      if (clip.score > this.clips[overlapIdx].score) {
        this.clips[overlapIdx] = clip;
      }
    } else {
      this.clips.push(clip);
    }

    this.clips.sort((a, b) => b.score - a.score);
    if (this.clips.length > MAX_SAVED_CLIPS) {
      this.clips.length = MAX_SAVED_CLIPS;
    }
  }

  public finalize(globalTime: number, mapId: string): ComboHighlightClip[] {
    this.flushActive(globalTime, mapId);
    if (this.clips.length === 0 && this.bestFallback && this.frames.length >= 4) {
      this.tryCommitTracker(this.bestFallback, mapId, true);
    }
    this.clips.sort((a, b) => b.score - a.score);
    return this.clips.map((c, idx) => ({
      ...c,
      clipKind: 'best_combo',
      title:
        idx === 0
          ? `Best Combo · ${c.attackerName} (${c.peakHits} Hits)`
          : `Top #${idx + 1} · ${c.attackerName} (${c.peakHits} Hits)`,
    }));
  }

  public buildNearKoClip(_globalTime: number, mapId: string): ComboHighlightClip | null {
    // If a K.O. happened right at match end before the aftermath elapsed, slice now from the buffer
    if (this.lastKoTracker && (this.lastKoPendingTime !== null || !this.lastKoCapturedClip)) {
      const fresh = this.sliceNearKoFromBuffer(this.lastKoTracker, mapId);
      if (fresh) {
        this.lastKoCapturedClip = fresh;
        this.lastKoPendingTime = null;
      }
    }
    if (this.lastKoCapturedClip) {
      return this.lastKoCapturedClip;
    }
    // Fallback: slice the final ~4 seconds of the match if available
    if (this.frames.length >= 4 && this.bestFallback) {
      const fresh = this.sliceNearKoFromBuffer(this.bestFallback, mapId);
      if (fresh) {
        return {
          ...fresh,
          koScored: this.bestFallback.koScored,
          title: `${this.bestFallback.koScored ? 'Gần K.O.' : 'Pha Kết Thúc'} · ${fresh.attackerName}`,
        };
      }
    }
    if (this.clips.length > 0) {
      return trimClipToNearKo(this.clips[0]);
    }
    return null;
  }
}

export function createReplayFighterEntity(nf: NetFighterState, map: MapDef): FighterEntity {
  const def = getCharacterById(nf.id);
  return {
    index: nf.index,
    team: nf.team,
    playerName: nf.playerName,
    def,
    x: nf.x,
    y: nf.y,
    vx: nf.vx,
    vy: nf.vy,
    width: 50,
    height: 88,
    facing: nf.facing,
    grounded: nf.grounded ?? nf.y >= map.groundY - 2,
    dropThroughTimer: 0,
    maxHp: nf.maxHp,
    hp: nf.hp,
    delayedHp: nf.delayedHp,
    baseDamage: def.stats.damage,
    baseDefense: def.stats.defense,
    baseSpeed: def.stats.speed,
    critRate: def.stats.critRate,
    jumpForce: def.stats.jumpForce,
    weight: def.stats.weight,
    cdrFactor: 1,
    dashCdrFactor: 1,
    rageGainFactor: 1,
    statusResistFactor: 1,
    lifestealPct: 0,
    thornReflectPct: 0,
    critDamageBonus: 0,
    hpRegenPerSec: 0,
    antiHealPct: 0,
    armorPiercePct: 0,
    executeDmgPct: 0,
    skillDmgPct: 0,
    startingRage: 0,
    rage: nf.rage,
    isRageActive: nf.isRageActive,
    rageRemaining: nf.rageRemaining,
    animState: nf.animState,
    animTime: nf.animTime,
    actionLockTimer: nf.actionLockTimer,
    lastActionType: 'attack',
    canCancelToSkill: false,
    squashX: nf.squashX,
    squashY: nf.squashY,
    hitFlashTimer: nf.hitFlashTimer,
    attackStep: nf.attackStep,
    attackResetTimer: 0,
    attackCooldown: 0,
    activeHitbox: {
      active: nf.activeHitbox?.active ?? false,
      offsetX: nf.activeHitbox?.offsetX ?? 0,
      offsetY: nf.activeHitbox?.offsetY ?? 0,
      w: nf.activeHitbox?.w ?? 0,
      h: nf.activeHitbox?.h ?? 0,
      damage: 0,
      knockbackX: 0,
      knockbackY: 0,
      isLauncher: false,
      isHeavy: nf.activeHitbox?.isHeavy ?? false,
      skillId: nf.activeHitbox?.skillId ?? '',
      element: 'physical',
      hitDelivered: false,
    },
    skillCooldowns: [...nf.skillCooldowns] as [number, number, number],
    skillMaxCooldowns: nf.skillMaxCooldowns
      ? ([...nf.skillMaxCooldowns] as [number, number, number])
      : [1, 1, 1],
    dashCooldown: nf.dashCooldown,
    dashTimer: 0,
    invulnTimer: nf.invulnTimer ?? 0,
    isBlocking: Boolean(nf.isBlocking),
    jumpsUsed: 0,
    comboCount: nf.comboCount,
    comboTimer: 0,
    comboMultiplier: nf.comboMultiplier,
    juggleHitsTaken: 0,
    juggleResetTimer: 0,
    stunTimer: nf.stunTimer ?? 0,
    rootTimer: nf.rootTimer ?? 0,
    slowTimer: nf.slowTimer ?? 0,
    burnTimer: nf.burnTimer ?? 0,
    burnDps: 0,
    poisonTimer: nf.poisonTimer || 0,
    poisonDps: 0,
    sleepTimer: nf.sleepTimer || 0,
    sleepNoHeal: Boolean(nf.sleepNoHeal),
    antiHealTimer: nf.antiHealTimer || 0,
    antiHealFactor: nf.antiHealFactor || 0,
    bossWeakenTimer: nf.bossWeakenTimer || 0,
    bossSlayerTimer: nf.bossSlayerTimer || 0,
    freezeTimer: nf.freezeTimer ?? 0,
    timeStopTimer: nf.timeStopTimer ?? 0,
    tankerTimer: nf.tankerTimer ?? 0,
    reflectTimer: nf.reflectTimer ?? 0,
    parryTimer: nf.parryTimer ?? 0,
    invisTimer: nf.invisTimer ?? 0,
    invisFirstStrikeReady: false,
    lmsTimer: nf.lmsTimer ?? 0,
    chiliTimer: nf.chiliTimer ?? 0,
    chiliHits: 0,
    rollingTimer: nf.rollingTimer ?? 0,
    shadowExecTimer: 0,
    shadowExecCastId: 0,
    milkCharge: nf.milkCharge ?? 0,
    boBeamLockTimer: 0,
    activeBeam: nf.activeBeam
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
      : null,
    copiedSkill: null,
    skillHitCounts: {},
    copyableSkills: [],
    copyUsedThisRound: false,
    copyLockedThisRound: Boolean(nf.copyLockedThisRound),
    adaptationCounts: {},
    adaptedSkills: new Set(nf.adaptedSkillNames ?? []),
    countedCastIds: new Set<number>(),
    history: [],
    lastHitTakenTime: 0,
    seraphinaRegenAccum: 0,
    infinityTimer: nf.infinityTimer || 0,
    infinityUsedThisRound: false,
    gojoContactCooldown: 0,
    gojoDomainUnlockAnnounced: false,
    sukunaDashComboTimer: 0,
    sukunaCounterTimer: nf.sukunaCounterTimer || 0,
    sukunaBarrageTimer: 0,
    sukunaBarrageKind: (nf.sukunaBarrageKind as FighterEntity['sukunaBarrageKind']) || null,
    sukunaBarrageTick: 0,
    sukunaBarrageCastId: 0,
    megumiShadowTimer: nf.megumiShadowTimer || 0,
    megumiShadowCooldown: 0,
    attachedVineId: nf.attachedVineId ?? null,
    vineAngle: nf.vineAngle || 0,
    vineAngularVel: 0,
    vineCooldown: 0,
    wallClingSide: nf.wallClingSide || 0,
    wallStamina: nf.wallStamina ?? 1,
    wallClingDuration: 0,
    wallCooldown: 0,
    xiBeoFoodTimer: 0,
    xiBeoSlamActive: false,
    xiBeoSlamHitAny: false,
    xiBeoBlinkTimer: 0,
    xiBeoBlinkRemaining: 0,
    xiBeoBlinkCastId: 0,
    baocSlamActive: false,
    baocSlamCastId: 0,
    baocSlamHitAny: false,
    bananaPeelTimer: 0,
    bananaBodyMissing: Boolean(nf.bananaBodyMissing),
    bananaBowTimer: nf.bananaBowTimer || 0,
    bananaBallTimer: nf.bananaBallTimer || 0,
    bananaBallCastId: 0,
    greenBananaTimer: nf.greenBananaTimer || 0,
    bananaBunchActive: Boolean(nf.bananaBunchActive),
    bananaBunchDepleted: Boolean(nf.bananaBunchDepleted),
    bananaPeelArmorTimer: nf.bananaPeelArmorTimer || 0,
    strangeIllusionTimer: nf.strangeIllusion?.timer || 0,
    strangeIllusionCenterX: nf.strangeIllusion?.centerX || 0,
    strangeIllusionCenterY: nf.strangeIllusion?.centerY || 0,
    strangeIllusionStartY: 0,
    strangeIllusionTargetIdx: -1,
    strangeIllusionTeleportStep: nf.strangeIllusion?.teleportStep ?? -1,
    strangeIllusionTick: 0,
    strangeIllusionCastId: 0,
    strangeSuspendedTimer: 0,
    binhAnalyzeHits: nf.binhAnalyzeHits || 0,
    binhReflectCooldown: 0,
    binhReflectedSkillId: null,
    binhReflectedSkillName: nf.binhReflectedSkillName ?? null,
    binhJumpLaserReady: false,
    binhAmbushTimer: 0,
    binhAmbushCastId: 0,
    freezeEndSlowDuration: 0,
    flyTimer: nf.flyTimer || 0,
    hanaHealAuraTimer: nf.hanaHealAuraTimer || 0,
    kashimoOrbTimer: nf.kashimoOrbTimer || 0,
    kashimoOrbTick: 0,
    kashimoOrbCastId: 0,
    kashimoOrbTargetX: nf.kashimoOrbTargetX || 0,
    kashimoOrbTargetY: nf.kashimoOrbTargetY || 0,
    kashimoStormTimer: nf.kashimoStormTimer || 0,
    kashimoStormTick: 0,
    kashimoStormCastId: 0,
    kashimoBasicHits: 0,
    hanaFlyBanTimer: 0,
    tanjiroCounterTimer: 0,
    tanjiroFlowTimer: 0,
    tanjiroFlowTick: 0,
    tanjiroFlowStep: 0,
    tanjiroFlowCastId: 0,
    tanjiroViemVuRemaining: 0,
    tanjiroViemVuTimer: 0,
    tanjiroViemVuTick: 0,
    tanjiroViemVuCastId: 0,
    gokuComboTimer: 0,
    gokuComboTick: 0,
    gokuComboStep: 0,
    gokuComboCastId: 0,
    gokuSlamKind: null,
    gokuSlamTimer: 0,
    gokuSlamTriggered: false,
    gokuSlamCastId: 0,
    modelSwapId: null,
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
    luffyGear4Timer: nf.luffyGear4Timer || 0,
    luffyStretchTimer: nf.luffyStretchTimer || 0,
    luffyStretchTargetX: nf.luffyStretchTargetX || 0,
    luffyStretchTargetY: nf.luffyStretchTargetY || 0,
    luffyGatlingTimer: nf.luffyGatlingTimer || 0,
    luffyGatlingTicks: 0,
    luffyGatlingTargetIdx: -1,
    luffyGatlingCastId: 0,
    luffyBoltCatchTimer: nf.luffyBoltCatchTimer || 0,
    luffyBoltStep: 0,
    luffyBoltTargetIdx: -1,
    luffyBoltCastId: 0,
    luffyGiantPunchTimer: nf.luffyGiantPunchTimer || 0,
    luffyWallSlamTimer: nf.luffyWallSlamTimer || 0,
    aceEnteiTimer: nf.aceEnteiTimer || 0,
    aceEnteiStep: 0,
    aceEnteiTargetX: 0,
    aceEnteiTargetY: 0,
    aceEnteiCastId: 0,
    aceComboTimer: nf.aceComboTimer || 0,
    aceComboTicks: 0,
    aceComboTargetIdx: -1,
    aceComboCastId: 0,
    aceBreathTimer: nf.aceBreathTimer || 0,
    aceBreathTicks: 0,
    aceBreathCastId: 0,
    burstUsedThisRound: Boolean(nf.burstUsedThisRound),
    burstFxTimer: nf.burstFxTimer || 0,
    reviveChargesPerRound: 0,
    reviveChargesLeft: 0,
    reviveHpRatio: 0.3,
    burstCostMult: 1,
    burstDmgMult: 1,
    jbSlashTimer: nf.jbSlashTimer || 0,
    jbSlamTimer: nf.jbSlamTimer || 0,
    jbSlamTicks: 0,
    jbSlamTargetIdx: -1,
    jbSlamCastId: 0,
    jbVineTimer: nf.jbVineTimer || 0,
    jbVineTargetX: nf.jbVineTargetX || 0,
    jbVineTargetY: nf.jbVineTargetY || 0,
    jbTreeTimer: nf.jbTreeTimer || 0,
    jbTreeStep: 0,
    jbTreeTargetIdx: -1,
    jbTreeCastId: 0,
    jbCounterTimer: nf.jbCounterTimer || 0,
    jbBleedTimer: 0,
    jbBleedDps: 0,
    spiderWebTrapTimer: nf.spiderWebTrapTimer || 0,
    spiderWallPinTimer: nf.spiderWallPinTimer || 0,
    spiderSwingTimer: nf.spiderSwingTimer || 0,
    spiderSwingAnchorX: nf.spiderSwingAnchorX || 0,
    spiderSwingAnchorY: nf.spiderSwingAnchorY || 0,
    spiderBarrageTimer: nf.spiderBarrageTimer || 0,
    spiderBuffTimer: nf.spiderBuffTimer || 0,
    spiderMaxTimer: nf.spiderMaxTimer || 0,
    spiderMaxStep: 0,
    spiderMaxTargetIdx: -1,
    spiderMaxCastId: 0,
    roundsWon: nf.roundsWon ?? 0,
    damageDealt: nf.damageDealt ?? 0,
    maxCombo: nf.maxCombo ?? 0,
    critsLanded: nf.critsLanded ?? 0,
    kills: nf.kills ?? 0,
    skillsUsed: nf.skillsUsed ?? 0,
    skinId: nf.skinId ?? null,
    rageUsed: 0,
    blocksLanded: 0,
    dashesUsed: 0,
    platformsBroken: 0,
    timesHitTaken: 0,
    roundHitsTaken: 0,
    minHpPctThisMatch: 1,
    isDowned: Boolean(nf.isDowned),
    downedTimer: nf.downedTimer || 0,
    reviveProgress: nf.reviveProgress || 0,
    bossPhase: nf.bossPhase || 1,
    isEnraged: Boolean(nf.isEnraged),
    raidMechanicScore: 0,
    raidSupportScore: 0,
    raidDeaths: 0,
    buffs: nf.buffs ?? [],
  };
}

export function applyReplayFrameToEntities(
  frame: ReplayFrame,
  nextFrame: ReplayFrame | null,
  lerpAlpha: number,
  map: MapDef,
  fighters: FighterEntity[],
  pool: ParticlePool,
  zones: GroundZone[],
  minions: MinionEntity[],
  camera: DynamicCamera,
  quality: GraphicsQuality,
  playAudio: boolean,
  appliedEventSeqSet: Set<number>
): { flashAlpha: number; flashColor: string } {
  while (fighters.length < frame.fighters.length) {
    fighters.push(createReplayFighterEntity(frame.fighters[fighters.length], map));
  }
  if (fighters.length > frame.fighters.length) {
    fighters.length = frame.fighters.length;
  }

  for (let i = 0; i < frame.fighters.length; i++) {
    const nf = frame.fighters[i];
    const nxt = nextFrame?.fighters[i];
    const f = fighters[i];
    const t = nxt && Math.hypot(nxt.x - nf.x, nxt.y - nf.y) < 180 ? lerpAlpha : 0;
    f.index = nf.index;
    f.team = nf.team;
    f.playerName = nf.playerName;
    if (f.def.id !== nf.id) f.def = getCharacterById(nf.id);
    f.x = nf.x + ((nxt ? nxt.x : nf.x) - nf.x) * t;
    f.y = nf.y + ((nxt ? nxt.y : nf.y) - nf.y) * t;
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
    f.activeHitbox.active = nf.activeHitbox?.active ?? false;
    f.activeHitbox.offsetX = nf.activeHitbox?.offsetX ?? 0;
    f.activeHitbox.offsetY = nf.activeHitbox?.offsetY ?? 0;
    f.activeHitbox.w = nf.activeHitbox?.w ?? 0;
    f.activeHitbox.h = nf.activeHitbox?.h ?? 0;
    f.activeHitbox.skillId = nf.activeHitbox?.skillId ?? '';
    f.activeHitbox.isHeavy = nf.activeHitbox?.isHeavy ?? false;
    f.comboCount = nf.comboCount;
    f.comboMultiplier = nf.comboMultiplier;
    f.isBlocking = Boolean(nf.isBlocking);
    f.invulnTimer = nf.invulnTimer ?? 0;
    f.stunTimer = nf.stunTimer ?? 0;
    f.rootTimer = nf.rootTimer ?? 0;
    f.slowTimer = nf.slowTimer ?? 0;
    f.burnTimer = nf.burnTimer ?? 0;
    f.poisonTimer = nf.poisonTimer || 0;
    f.sleepTimer = nf.sleepTimer || 0;
    f.sleepNoHeal = Boolean(nf.sleepNoHeal);
    f.antiHealTimer = nf.antiHealTimer || 0;
    f.antiHealFactor = nf.antiHealFactor || 0;
    f.bossWeakenTimer = nf.bossWeakenTimer || 0;
    f.bossSlayerTimer = nf.bossSlayerTimer || 0;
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
    f.wallClingSide = nf.wallClingSide || 0;
    f.wallStamina = nf.wallStamina ?? 1;
    f.lmsTimer = nf.lmsTimer ?? 0;
    f.chiliTimer = nf.chiliTimer ?? 0;
    f.rollingTimer = nf.rollingTimer ?? 0;
    f.bananaBodyMissing = Boolean(nf.bananaBodyMissing);
    f.bananaBowTimer = nf.bananaBowTimer || 0;
    f.bananaBallTimer = nf.bananaBallTimer || 0;
    f.greenBananaTimer = nf.greenBananaTimer || 0;
    f.bananaBunchActive = Boolean(nf.bananaBunchActive);
    f.bananaBunchDepleted = Boolean(nf.bananaBunchDepleted);
    f.bananaPeelArmorTimer = nf.bananaPeelArmorTimer || 0;
    f.strangeIllusionTimer = nf.strangeIllusion?.timer || 0;
    f.strangeIllusionCenterX = nf.strangeIllusion?.centerX || 0;
    f.strangeIllusionCenterY = nf.strangeIllusion?.centerY || 0;
    f.strangeIllusionTeleportStep = nf.strangeIllusion?.teleportStep ?? -1;
    f.milkCharge = nf.milkCharge ?? 0;
    f.binhAnalyzeHits = nf.binhAnalyzeHits || 0;
    f.binhReflectedSkillName = nf.binhReflectedSkillName ?? null;
    f.flyTimer = nf.flyTimer || 0;
    f.hanaHealAuraTimer = nf.hanaHealAuraTimer || 0;
    f.kashimoOrbTimer = nf.kashimoOrbTimer || 0;
    f.kashimoOrbTargetX = nf.kashimoOrbTargetX || 0;
    f.kashimoOrbTargetY = nf.kashimoOrbTargetY || 0;
    f.kashimoStormTimer = nf.kashimoStormTimer || 0;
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
    if (nf.roundsWon !== undefined) f.roundsWon = nf.roundsWon;
  }

  for (let i = 0; i < pool.projectiles.length; i++) {
    const pr = pool.projectiles[i];
    if (i < frame.projectiles.length) {
      const np = frame.projectiles[i];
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

  zones.length = 0;
  for (const nz of frame.zones) {
    zones.push({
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
    });
  }

  minions.length = 0;
  for (const nm of frame.minions) {
    minions.push({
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
      color: nm.color,
      stunTimer: nm.stunTimer || 0,
      rootTimer: nm.rootTimer || 0,
      burnTimer: nm.burnTimer || 0,
      freezeTimer: nm.freezeTimer || 0,
      timeStopTimer: nm.timeStopTimer || 0,
      hitFlashTimer: nm.hitFlashTimer || 0,
      squashX: nm.squashX ?? 1,
      squashY: nm.squashY ?? 1,
    });
  }

  let flashAlpha = 0;
  let flashColor = '#FFFFFF';
  const dispatchEvents = (list: NetCombatEvent[]) => {
    for (const ev of list) {
      if (appliedEventSeqSet.has(ev.seq)) continue;
      appliedEventSeqSet.add(ev.seq);
      if (ev.kind === 'hit') {
        pool.spawnHitEffect(ev.x, ev.y, ev.color, ev.isCrit, quality, false);
      } else if (ev.kind === 'explosion') {
        pool.spawnExplosion(ev.x, ev.y, ev.radius, ev.color, quality, false);
      } else if (ev.kind === 'slash') {
        pool.spawnSlashTrail(ev.x, ev.y, ev.angle, ev.size, ev.color, false);
      } else if (ev.kind === 'burst') {
        pool.spawnBurst(
          ev.x,
          ev.y,
          ev.count,
          ev.color,
          ev.speedMin,
          ev.speedMax,
          ev.sizeMin,
          ev.sizeMax,
          ev.life,
          quality,
          ev.shape,
          ev.gravity,
          false
        );
      } else if (ev.kind === 'text') {
        pool.spawnFloatingText(ev.x, ev.y, ev.text, ev.color, ev.isCrit, ev.scale, false);
      } else if (ev.kind === 'blood') {
        pool.spawnBloodEffect(ev.x, ev.y, ev.dirX, ev.intensity, ev.isFatal, quality, ev.groundY, false);
      } else if (ev.kind === 'shake') {
        camera.addShake(ev.intensity, ev.duration);
      } else if (ev.kind === 'flash') {
        flashAlpha = ev.alpha;
        flashColor = ev.color;
      } else if (ev.kind === 'sfx' && playAudio) {
        soundEngine.playSfx(ev.sound as Parameters<typeof soundEngine.playSfx>[0]);
      }
    }
  };
  dispatchEvents(frame.events);

  return { flashAlpha, flashColor };
}
