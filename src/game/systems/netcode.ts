import type { FighterEntity } from '../fighterModel';
import type { FighterAnimState, NetcodeStats, RemoteInputFlags } from '../types';
import {
  canFighterAct,
  SharedPhysicsEnv,
  SharedPhysicsState,
  SharedPhysicsStepResult,
  stepFighterPhysicsPrediction,
} from './physics';

export type PredictedActionKind =
  | 'attack'
  | 'dash'
  | 'block'
  | 'skill1'
  | 'skill2'
  | 'skill3'
  | 'burst';

export interface PredictedActionEntry {
  actionId: number;
  kind: PredictedActionKind;
  seq: number;
  startedAt: number;
  predictedAnim: FighterAnimState;
  slot?: 0 | 1 | 2;
  expectedCdAfter?: number;
  confirmed: boolean;
  rolledBack: boolean;
}

export interface PredictedInputEntry {
  seq: number;
  at: number;
  dt: number;
  flags: RemoteInputFlags;
  justPressedUp: boolean;
  facing: 1 | -1;
  globalTime: number;
}

export interface VisualCorrectionOffset {
  dx: number;
  dy: number;
}

export interface PredictedActionFeedback {
  kind: PredictedActionKind;
  sfx: 'punch' | 'dash' | 'click' | 'skill' | 'explosion';
}

/**
 * Enhanced Client-Side Prediction, Action Prediction, Rollback/Reconciliation
 * and Adaptive Jitter Buffer controller.
 *
 * Guarantees:
 * - Uses shared deterministic physics (`physics.ts`) matching server simulation
 * - Monotonic per-frame `inputSeq` ring buffer with strict `ackSeq` reconciliation
 * - Immediate action prediction (attack, dash, block, skill) with safe rollback
 * - Never fakes hit confirmation or damage (100% server-authoritative hits)
 * - Measures real snapshot arrival jitter and packet loss to tune `interpDelay`
 */
export class RollbackNetcode {
  private pendingInputs: PredictedInputEntry[] = [];
  private visualOffsets = new Map<number, VisualCorrectionOffset>();
  private lastConfirmedSeq = -1;
  private rollbacksCount = 0;
  private actionRollbacksCount = 0;
  private maxRollbackFrames = 0;
  private lastCorrectionPx = 0;
  private readonly maxPending = 90; // ~1.5s at 60Hz

  // Action prediction state
  private nextActionId = 1;
  private activePredictedAction: PredictedActionEntry | null = null;
  private actionRollbackBlendTimer = 0;

  // Snapshot arrival telemetry for adaptive jitter buffer & packet loss
  private lastSnapTick = -1;
  private lastSnapArrivalPerf = 0;
  private expectedSnapIntervalSec = 1 / 60;
  private snapIntervalEmaSec = 1 / 60;
  private jitterEmaSec = 0;
  private tickGapWindow: { received: number; expected: number }[] = [];

  public reset(): void {
    this.pendingInputs.length = 0;
    this.visualOffsets.clear();
    this.lastConfirmedSeq = -1;
    this.rollbacksCount = 0;
    this.actionRollbacksCount = 0;
    this.maxRollbackFrames = 0;
    this.lastCorrectionPx = 0;
    this.nextActionId = 1;
    this.activePredictedAction = null;
    this.actionRollbackBlendTimer = 0;
    this.lastSnapTick = -1;
    this.lastSnapArrivalPerf = 0;
    this.snapIntervalEmaSec = 1 / 60;
    this.jitterEmaSec = 0;
    this.tickGapWindow.length = 0;
  }

  public recordSnapshotArrival(tick: number, nowPerf: number): void {
    if (this.lastSnapArrivalPerf > 0 && tick > this.lastSnapTick) {
      const arrivalDelta = (nowPerf - this.lastSnapArrivalPerf) / 1000;
      if (arrivalDelta >= 0.004 && arrivalDelta <= 0.5) {
        const tickDiff = tick - this.lastSnapTick;
        // Infer expected snapshot step (server emits ~every 1-2 sim ticks at 60Hz)
        const expected = Math.max(0.014, Math.min(0.12, this.snapIntervalEmaSec));
        const deviation = Math.abs(arrivalDelta - expected);
        this.jitterEmaSec = this.jitterEmaSec * 0.82 + deviation * 0.18;
        const perFrame = arrivalDelta / Math.max(1, tickDiff > 4 ? 2 : 1);
        this.snapIntervalEmaSec = this.snapIntervalEmaSec * 0.82 + Math.min(0.1, perFrame) * 0.18;

        // Track missing snapshot windows conservatively (tick steps > 2 indicate likely drop)
        const expectedSteps = tickDiff >= 4 ? Math.max(2, Math.round(tickDiff / 2)) : 1;
        this.tickGapWindow.push({ received: 1, expected: expectedSteps });
        if (this.tickGapWindow.length > 60) this.tickGapWindow.shift();
      }
    }
    this.lastSnapTick = tick;
    this.lastSnapArrivalPerf = nowPerf;
  }

  public getPacketLossPct(): number {
    if (this.tickGapWindow.length < 6) return 0;
    let rec = 0;
    let exp = 0;
    for (let i = 0; i < this.tickGapWindow.length; i++) {
      rec += this.tickGapWindow[i].received;
      exp += this.tickGapWindow[i].expected;
    }
    if (exp <= rec) return 0;
    return Math.min(100, Math.round(((exp - rec) / exp) * 100));
  }

  public getJitterMs(): number {
    return Math.round(this.jitterEmaSec * 1000);
  }

  public getSnapshotIntervalSec(): number {
    return this.snapIntervalEmaSec;
  }

  /**
   * Adaptive interpolation delay based on measured arrival interval & jitter.
   * Smoothly lowers delay on clean connections (~45ms) and expands under jitter (~130ms).
   */
  public getInterpDelaySec(): number {
    const base = Math.max(this.expectedSnapIntervalSec, this.snapIntervalEmaSec) * 1.65;
    const jitterPad = this.jitterEmaSec * 2.2;
    return Math.min(0.135, Math.max(0.028, base + jitterPad));
  }

  public getMaxExtrapSec(): number {
    return Math.min(0.095, Math.max(0.045, this.snapIntervalEmaSec * 2.1 + this.jitterEmaSec));
  }

  public recordLocalInput(
    seq: number,
    dt: number,
    flags: RemoteInputFlags,
    justPressedUp: boolean,
    facing: 1 | -1,
    globalTime: number
  ): void {
    if (this.pendingInputs.length >= this.maxPending) {
      this.pendingInputs.shift();
    }
    this.pendingInputs.push({
      seq,
      at: typeof performance !== 'undefined' ? performance.now() : Date.now(),
      dt: Math.min(0.05, Math.max(0.004, dt)),
      flags: { ...flags },
      justPressedUp,
      facing,
      globalTime,
    });
  }

  /**
   * Predicts local player kinematics immediately using the shared deterministic physics step.
   */
  public predictLocalFighter(
    f: FighterEntity,
    flags: RemoteInputFlags,
    justPressedUp: boolean,
    dt: number,
    env: SharedPhysicsEnv
  ): SharedPhysicsStepResult {
    return stepFighterPhysicsPrediction(f, flags, justPressedUp, dt, env);
  }

  /**
   * Phase 2: Immediate client-side action prediction for crisp combat feel.
   * Only applies local animation, posture, anticipation SFX, and dash impulse.
   * NEVER spawns damage, hitstop, blood, or fake hit confirmations.
   */
  public predictLocalAction(
    f: FighterEntity,
    seq: number,
    justPressed: Partial<Record<ControlActionKey, boolean>>,
    flags: RemoteInputFlags,
    doubleTapDashDir: -1 | 0 | 1
  ): PredictedActionFeedback | null {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    // Burst prediction (breaks stun/freeze/root/sleep; server stays authoritative for dmg/stun/rage)
    if (
      justPressed.burst &&
      f.hp > 0 &&
      (f.isRageActive ? f.rage >= 25 : f.rage >= 50) &&
      f.def.id !== 'boss_void_emperor'
    ) {
      f.burstFxTimer = 0.55;
      f.squashX = 1.28;
      f.squashY = 0.78;
      this.activePredictedAction = {
        actionId: this.nextActionId++,
        kind: 'burst',
        seq,
        startedAt: now,
        predictedAnim: f.animState,
        confirmed: false,
        rolledBack: false,
      };
      return { kind: 'burst', sfx: 'explosion' };
    }

    if (!canFighterAct(f) || f.rollingTimer > 0) return null;
    // Dash prediction (highest priority for instant dodge feel)
    const wantDash = Boolean(justPressed.dash || doubleTapDashDir !== 0);
    if (wantDash && f.dashCooldown <= 0 && (f.actionLockTimer <= 0 || f.canCancelToSkill)) {
      const dashDir = doubleTapDashDir !== 0 ? doubleTapDashDir : f.facing;
      f.facing = dashDir as 1 | -1;
      f.dashTimer = 0.16;
      f.dashCooldown = Number((1.15 * f.dashCdrFactor).toFixed(2));
      f.actionLockTimer = 0;
      f.vx = f.facing * 760;
      f.vy = Math.min(f.vy, 0);
      f.animState = 'dash';
      f.animTime = 0;
      f.squashX = 1.24;
      f.squashY = 0.82;
      this.activePredictedAction = {
        actionId: this.nextActionId++,
        kind: 'dash',
        seq,
        startedAt: now,
        predictedAnim: 'dash',
        expectedCdAfter: f.dashCooldown,
        confirmed: false,
        rolledBack: false,
      };
      return { kind: 'dash', sfx: 'dash' };
    }

    // Skill prediction (immediate startup pose & anticipation SFX)
    const canCastSkill = (f.actionLockTimer <= 0 || f.canCancelToSkill) && !f.isBlocking;
    if (canCastSkill) {
      const skillSlots: Array<{ key: 'skill1' | 'skill2' | 'skill3'; slot: 0 | 1 | 2 }> = [
        { key: 'skill1', slot: 0 },
        { key: 'skill2', slot: 1 },
        { key: 'skill3', slot: 2 },
      ];
      for (const { key, slot } of skillSlots) {
        if (justPressed[key] && f.skillCooldowns[slot] <= 0) {
          f.animState = 'skill';
          f.animTime = 0;
          f.squashX = 1.14;
          f.squashY = 0.88;
          f.actionLockTimer = Math.max(f.actionLockTimer, 0.18);
          this.activePredictedAction = {
            actionId: this.nextActionId++,
            kind: key,
            slot,
            seq,
            startedAt: now,
            predictedAnim: 'skill',
            expectedCdAfter: 0.1,
            confirmed: false,
            rolledBack: false,
          };
          return { kind: key, sfx: 'skill' };
        }
      }
    }

    // Basic attack prediction (immediate swing anticipation)
    if (justPressed.attack && f.actionLockTimer <= 0 && !f.isBlocking) {
      const step = f.attackStep ?? 0;
      f.animState = 'attack';
      f.animTime = 0;
      f.squashX = step === 2 ? 1.22 : 1.15;
      f.squashY = step === 2 ? 0.84 : 0.88;
      f.actionLockTimer = 0.2;
      this.activePredictedAction = {
        actionId: this.nextActionId++,
        kind: 'attack',
        seq,
        startedAt: now,
        predictedAnim: f.animState,
        confirmed: false,
        rolledBack: false,
      };
      return { kind: 'attack', sfx: 'punch' };
    }

    // Block prediction (instant shield stance)
    if (justPressed.block && f.actionLockTimer <= 0 && flags.block) {
      f.isBlocking = true;
      f.animState = 'block';
      f.animTime = 0;
      this.activePredictedAction = {
        actionId: this.nextActionId++,
        kind: 'block',
        seq,
        startedAt: now,
        predictedAnim: 'block',
        confirmed: false,
        rolledBack: false,
      };
      return { kind: 'block', sfx: 'click' };
    }

    return null;
  }

  /**
   * Reconciles a predicted action against an authoritative server fighter state.
   * Returns `{ keepLocalAnim, rolledBack }` so engine.ts never flickers confirmed swings
   * and smoothly blends back if the server rejected the action.
   */
  public reconcilePredictedAction(
    authAckSeq: number | undefined,
    serverAnimState: FighterAnimState,
    serverIsBlocking: boolean,
    serverDashCooldown: number,
    serverSkillCooldowns: [number, number, number],
    serverActionLockTimer: number,
    serverStunOrFrozen: boolean,
    serverBurstFxTimer = 0
  ): { keepLocalAnim: boolean; rolledBack: boolean; activeKind: PredictedActionKind | null } {
    const act = this.activePredictedAction;
    if (!act) {
      return { keepLocalAnim: false, rolledBack: false, activeKind: null };
    }

    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const ageMs = now - act.startedAt;

    // Immediate interrupt/rollback if server stunned/froze the fighter (except burst, which breaks CC)
    if (serverStunOrFrozen && act.kind !== 'burst') {
      this.activePredictedAction = null;
      this.actionRollbacksCount += 1;
      this.actionRollbackBlendTimer = 0.08;
      return { keepLocalAnim: false, rolledBack: true, activeKind: null };
    }

    // Check confirmation signals from server
    const serverConfirmed =
      (act.kind === 'burst' && serverBurstFxTimer > 0.05) ||
      (act.kind === 'dash' && (serverDashCooldown > 0.05 || serverAnimState === 'dash')) ||
      (act.kind === 'block' && serverIsBlocking) ||
      (act.kind === 'attack' &&
        (serverAnimState === 'attack' || serverActionLockTimer > 0.02)) ||
      ((act.kind === 'skill1' || act.kind === 'skill2' || act.kind === 'skill3') &&
        act.slot !== undefined &&
        (serverSkillCooldowns[act.slot] > 0.05 || serverAnimState === 'skill'));

    if (serverConfirmed) {
      act.confirmed = true;
      // Hand control cleanly back to authoritative server animation
      this.activePredictedAction = null;
      return { keepLocalAnim: false, rolledBack: false, activeKind: act.kind };
    }

    // If server has processed past the action's seq (with small safety grace) and did NOT confirm -> rollback
    const ackPassed = typeof authAckSeq === 'number' && authAckSeq >= act.seq;
    if ((ackPassed && ageMs > 45) || ageMs > 280) {
      this.activePredictedAction = null;
      this.actionRollbacksCount += 1;
      this.actionRollbackBlendTimer = 0.09;
      return { keepLocalAnim: false, rolledBack: true, activeKind: null };
    }

    // Still in-flight awaiting server confirmation: keep predicted pose crisp
    return { keepLocalAnim: true, rolledBack: false, activeKind: act.kind };
  }

  public isInActionRollbackBlend(): boolean {
    return this.actionRollbackBlendTimer > 0;
  }

  /**
   * Reconciles local predicted position against the server's authoritative state.
   * Uses strict monotonic `lastProcessedInputSeq` ack instead of RTT guesswork.
   * Damps horizontal correction during actionLock / dash / hitstop to preserve combat rhythm.
   */
  public reconcileLocalFighter(
    fighterIndex: number,
    currentPredictedX: number,
    currentPredictedY: number,
    authX: number,
    authY: number,
    authVx: number,
    authVy: number,
    authGrounded: boolean,
    authFacing: 1 | -1,
    authJumpsUsed: number,
    authAckSeq: number | undefined,
    localFighter: FighterEntity,
    env: SharedPhysicsEnv,
    isHitStopActive = false
  ): { x: number; y: number; vx: number; vy: number; grounded: boolean; hardSnapped: boolean } {
    if (typeof authAckSeq === 'number' && authAckSeq >= 0) {
      this.lastConfirmedSeq = Math.max(this.lastConfirmedSeq, authAckSeq);
      // Strict sequence-based ack trimming (every tick has a unique monotonic seq)
      this.pendingInputs = this.pendingInputs.filter((p) => p.seq > this.lastConfirmedSeq);
    } else if (this.pendingInputs.length > 8) {
      // Conservative fallback only when no ackSeq is present
      this.pendingInputs.splice(0, this.pendingInputs.length - 4);
    }

    // Rewind to authoritative server state for replay
    const sim: SharedPhysicsState = {
      def: localFighter.def,
      x: authX,
      y: authY,
      vx: authVx,
      vy: authVy,
      facing: authFacing,
      grounded: authGrounded,
      baseSpeed: localFighter.baseSpeed,
      jumpForce: localFighter.jumpForce,
      hp: localFighter.hp,
      maxHp: localFighter.maxHp,
      isRageActive: localFighter.isRageActive,
      isBlocking: localFighter.isBlocking,
      jumpsUsed: authJumpsUsed,
      dropThroughTimer: localFighter.dropThroughTimer,
      actionLockTimer: localFighter.actionLockTimer,
      dashTimer: localFighter.dashTimer,
      stunTimer: localFighter.stunTimer,
      freezeTimer: localFighter.freezeTimer,
      timeStopTimer: localFighter.timeStopTimer,
      rootTimer: localFighter.rootTimer,
      slowTimer: localFighter.slowTimer,
      rollingTimer: localFighter.rollingTimer,
      chiliTimer: localFighter.chiliTimer,
      milkCharge: localFighter.milkCharge,
      flyTimer: localFighter.flyTimer,
      juggleHitsTaken: localFighter.juggleHitsTaken,
      attachedVineId: localFighter.attachedVineId,
      vineAngle: localFighter.vineAngle,
      vineAngularVel: localFighter.vineAngularVel,
      vineCooldown: localFighter.vineCooldown,
      wallClingSide: localFighter.wallClingSide,
      wallStamina: localFighter.wallStamina,
      wallCooldown: localFighter.wallCooldown,
      wallClingDuration: localFighter.wallClingDuration,
      activeBeam: localFighter.activeBeam,
    };

    const replayCount = this.pendingInputs.length;
    for (let i = 0; i < replayCount; i++) {
      const inp = this.pendingInputs[i];
      stepFighterPhysicsPrediction(sim, inp.flags, inp.justPressedUp, inp.dt, {
        ...env,
        globalTime: inp.globalTime,
      });
    }

    const rawErrX = sim.x - currentPredictedX;
    const rawErrY = sim.y - currentPredictedY;
    const rawErrDist = Math.hypot(rawErrX, rawErrY);

    // Deadzone: suppress micro-jitter from floating-point rounding
    if (rawErrDist <= 3.5) {
      return {
        x: currentPredictedX,
        y: currentPredictedY,
        vx: sim.vx,
        vy: sim.vy,
        grounded: sim.grounded,
        hardSnapped: false,
      };
    }

    // Hard snap on teleport / round reset / massive desync
    if (rawErrDist >= 190) {
      this.visualOffsets.set(fighterIndex, { dx: 0, dy: 0 });
      this.pendingInputs.length = 0;
      this.lastCorrectionPx = Math.round(rawErrDist);
      return {
        x: sim.x,
        y: sim.y,
        vx: sim.vx,
        vy: sim.vy,
        grounded: sim.grounded,
        hardSnapped: true,
      };
    }

    // Damp horizontal correction during action lock / dash / hitstop so attacks don't stutter
    const protectCombatRhythm =
      isHitStopActive || localFighter.actionLockTimer > 0 || localFighter.dashTimer > 0;
    const errX = protectCombatRhythm ? rawErrX * 0.25 : rawErrX;
    const errY = rawErrY;

    this.rollbacksCount += 1;
    if (replayCount > this.maxRollbackFrames) {
      this.maxRollbackFrames = replayCount;
    }
    this.lastCorrectionPx = Math.round(rawErrDist);

    const nextX = currentPredictedX + errX;
    const nextY = currentPredictedY + errY;

    // Accumulate visual offset so rendered fighter glides smoothly onto corrected position
    const prev = this.visualOffsets.get(fighterIndex) || { dx: 0, dy: 0 };
    const clampedDx = Math.max(-90, Math.min(90, prev.dx - errX));
    const clampedDy = Math.max(-90, Math.min(90, prev.dy - errY));
    this.visualOffsets.set(fighterIndex, { dx: clampedDx, dy: clampedDy });

    return {
      x: nextX,
      y: nextY,
      vx: sim.vx,
      vy: sim.vy,
      grounded: sim.grounded,
      hardSnapped: false,
    };
  }

  public decayVisualOffsets(dt: number): void {
    const k = Math.exp(-20 * dt);
    if (this.actionRollbackBlendTimer > 0) {
      this.actionRollbackBlendTimer = Math.max(0, this.actionRollbackBlendTimer - dt);
    }
    for (const [idx, off] of this.visualOffsets.entries()) {
      off.dx *= k;
      off.dy *= k;
      if (Math.abs(off.dx) < 0.25 && Math.abs(off.dy) < 0.25) {
        off.dx = 0;
        off.dy = 0;
      }
      this.visualOffsets.set(idx, off);
    }
  }

  public getOffset(fighterIndex: number): VisualCorrectionOffset {
    return this.visualOffsets.get(fighterIndex) || { dx: 0, dy: 0 };
  }

  public getStats(rttMs: number | null): NetcodeStats {
    const safeRtt = rttMs ?? 0;
    const jitterMs = this.getJitterMs();
    const packetLossPct = this.getPacketLossPct();
    const interpDelayMs = Math.round(this.getInterpDelaySec() * 1000);
    const badNetwork = packetLossPct >= 5 || jitterMs >= 35 || safeRtt >= 160;
    return {
      rttMs: safeRtt,
      jitterMs,
      packetLossPct,
      interpDelayMs,
      badNetwork,
      rollbacks: this.rollbacksCount,
      actionRollbacks: this.actionRollbacksCount,
      maxRollbackFrames: this.maxRollbackFrames,
      predictedFrames: this.pendingInputs.length,
      pendingInputs: this.pendingInputs.length,
      correctionPx: this.lastCorrectionPx,
    };
  }
}

type ControlActionKey =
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
