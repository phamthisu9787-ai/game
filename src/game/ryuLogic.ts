/**
 * Pure state-machine & balance constants for Ryu (Jujutsu Kaisen).
 * Shared between GameEngine and unit tests so timing, cooldowns,
 * overheat thresholds, and skill locks stay strictly synchronized.
 */

export const RYU_CONSTANTS = {
  HEAT_MIN: 0,
  HEAT_MAX: 100,
  GRANITE_BLAST_HEAT: 20, // legacy alias = Hold heat
  GRANITE_TAP_HEAT: 5,
  GRANITE_HOLD_HEAT: 20,
  APPETIZER_HEAT: 30,
  NICE_POSE_HEAT_REDUCTION: 60,
  NICE_POSE_ANIM_SEC: 1.0,
  COMB_HAIR_ANIM_SEC: 2.25,

  GRANITE_TAP_DAMAGE: 37.5,
  GRANITE_TAP_COOLDOWN: 0.5,
  GRANITE_HOLD_DAMAGE: 75,
  GRANITE_HOLD_CHARGE_SEC: 1.1,
  GRANITE_HOLD_COOLDOWN: 0.5,

  UNSATISFIED_TOTAL_DAMAGE: 300,
  UNSATISFIED_HIT_DAMAGES: [60, 60, 60, 120] as readonly [number, number, number, number],
  UNSATISFIED_ANIM_SEC: 1.0,
  UNSATISFIED_STUN_SEC: 1.0,
  UNSATISFIED_COOLDOWN: 10.0,

  APPETIZER_BEAM_DAMAGE: 39,
  APPETIZER_BEAM_COUNT: 3,
  APPETIZER_ANIM_SEC: 0.9,
  APPETIZER_COOLDOWN: 8.0,

  RAGE_BEAM_DURATION_SEC: 3.0,
  RAGE_BEAM_LOCK_SEC: 3.0,
  RAGE_BEAM_DAMAGE_PER_SEC: 180,
} as const;

export interface RyuHeatState {
  heat: number; // 0..100
  overheated: boolean;
  combTimer: number; // 2.25s hair-comb animation lock when heat hits 100%
  nicePoseTimer: number; // 1.0s "tạo dáng nice!" animation lock
  graniteHoldTimer: number; // charge elapsed while holding Skill 1 (target 1.1s)
  graniteCharging: boolean; // currently locked inside the 1.1s Granite Hold charge animation
  unsatisfiedTimer: number; // 1.0s Skill 2 teleport-back lightning combo animation lock
  rageBeamTimer: number; // 3.0s Rage ultra-wide beam animation lock
  pendingCombAfterRage: boolean; // queue 100% overheat comb right after 3.0s Rage beam finishes
}

export function createInitialRyuHeatState(): RyuHeatState {
  return {
    heat: 0,
    overheated: false,
    combTimer: 0,
    nicePoseTimer: 0,
    graniteHoldTimer: 0,
    graniteCharging: false,
    unsatisfiedTimer: 0,
    rageBeamTimer: 0,
    pendingCombAfterRage: false,
  };
}

export function clampRyuHeat(raw: number): number {
  if (!Number.isFinite(raw)) return 0;
  return Math.max(RYU_CONSTANTS.HEAT_MIN, Math.min(RYU_CONSTANTS.HEAT_MAX, raw));
}

/**
 * Returns which of Ryu's 3 skills are currently locked by overheat / active animations.
 * Passive rule: When overheated (100% heat or combing hair), Skill 1 and Skill 3 are locked!
 */
export function getRyuSkillLocks(state: RyuHeatState): [boolean, boolean, boolean] {
  const isOverheatLocked =
    state.overheated || state.heat >= RYU_CONSTANTS.HEAT_MAX || state.combTimer > 0;
  return [isOverheatLocked, false, isOverheatLocked];
}

/**
 * Exact action lock duration required for the active Ryu animation state.
 * Technical requirement: animation duration MUST equal action lock duration.
 */
export function getRyuRequiredActionLock(state: RyuHeatState): number {
  return Math.max(
    state.combTimer,
    state.nicePoseTimer,
    state.graniteCharging ? Math.max(0, RYU_CONSTANTS.GRANITE_HOLD_CHARGE_SEC - state.graniteHoldTimer) : 0,
    state.unsatisfiedTimer,
    state.rageBeamTimer
  );
}

/**
 * Can Ryu currently cast the given skill slot (0: Granite Blast, 1: Unsatisfied, 2: Appetizer)?
 */
export function canRyuUseSkill(
  state: RyuHeatState,
  slot: 0 | 1 | 2,
  skillCooldown: number,
  actionLockTimer: number
): boolean {
  if (skillCooldown > 0) return false;
  if (actionLockTimer > 0) return false;
  if (
    state.combTimer > 0 ||
    state.nicePoseTimer > 0 ||
    state.graniteCharging ||
    state.unsatisfiedTimer > 0 ||
    state.rageBeamTimer > 0
  ) {
    return false;
  }
  const locks = getRyuSkillLocks(state);
  return !locks[slot];
}

/**
 * Adds heat to Ryu and triggers the 2.25s hair-comb overheat reset when heat hits 100%.
 */
export function addRyuHeat(
  state: RyuHeatState,
  deltaHeat: number,
  options?: { deferComb?: boolean }
): { triggeredOverheat: boolean; actionLockSec: number } {
  const nextHeat = clampRyuHeat(state.heat + deltaHeat);
  state.heat = nextHeat;
  if (nextHeat >= RYU_CONSTANTS.HEAT_MAX) {
    state.overheated = true;
    if (options?.deferComb) {
      state.pendingCombAfterRage = true;
      return { triggeredOverheat: true, actionLockSec: 0 };
    }
    state.combTimer = RYU_CONSTANTS.COMB_HAIR_ANIM_SEC;
    return { triggeredOverheat: true, actionLockSec: RYU_CONSTANTS.COMB_HAIR_ANIM_SEC };
  }
  return { triggeredOverheat: false, actionLockSec: 0 };
}

/**
 * Double-jump + normal attack in air -> "tạo dáng nice!", reduces heat by 60%, locks 1.0s.
 */
export function triggerRyuNicePose(
  state: RyuHeatState,
  params: { grounded: boolean; jumpsUsed: number; actionLockTimer: number }
): { ok: boolean; actionLockSec: number; heatBefore: number; heatAfter: number } {
  const heatBefore = state.heat;
  if (params.grounded || params.jumpsUsed < 2) {
    return { ok: false, actionLockSec: 0, heatBefore, heatAfter: heatBefore };
  }
  if (
    params.actionLockTimer > 0 ||
    state.combTimer > 0 ||
    state.nicePoseTimer > 0 ||
    state.graniteCharging ||
    state.unsatisfiedTimer > 0 ||
    state.rageBeamTimer > 0
  ) {
    return { ok: false, actionLockSec: 0, heatBefore, heatAfter: heatBefore };
  }
  state.heat = clampRyuHeat(state.heat - RYU_CONSTANTS.NICE_POSE_HEAT_REDUCTION);
  if (state.heat < RYU_CONSTANTS.HEAT_MAX) {
    state.overheated = false;
  }
  state.nicePoseTimer = RYU_CONSTANTS.NICE_POSE_ANIM_SEC;
  return {
    ok: true,
    actionLockSec: RYU_CONSTANTS.NICE_POSE_ANIM_SEC,
    heatBefore,
    heatAfter: state.heat,
  };
}

/**
 * Activates Ryu's Rage: 3.0s ultra-wide beam, empties Rage to 0, sets heat to 100%.
 * After the 3.0s beam ends, Ryu automatically enters the 2.25s hair-comb reset back to 0% heat.
 */
export function triggerRyuRage(state: RyuHeatState): {
  rageAfter: number;
  heatAfter: number;
  beamDurationSec: number;
  actionLockSec: number;
} {
  state.rageBeamTimer = RYU_CONSTANTS.RAGE_BEAM_DURATION_SEC;
  state.graniteCharging = false;
  state.graniteHoldTimer = 0;
  state.nicePoseTimer = 0;
  state.unsatisfiedTimer = 0;
  state.heat = RYU_CONSTANTS.HEAT_MAX;
  state.overheated = true;
  state.pendingCombAfterRage = true;
  return {
    rageAfter: 0,
    heatAfter: RYU_CONSTANTS.HEAT_MAX,
    beamDurationSec: RYU_CONSTANTS.RAGE_BEAM_DURATION_SEC,
    actionLockSec: RYU_CONSTANTS.RAGE_BEAM_LOCK_SEC,
  };
}

/**
 * Advances Ryu's timers by `dt` seconds.
 * Returns events fired during this step.
 */
export function stepRyuTimers(
  state: RyuHeatState,
  dt: number
): { startedCombAfterRage: boolean; finishedCombReset: boolean; finishedNicePose: boolean } {
  let startedCombAfterRage = false;
  let finishedCombReset = false;
  let finishedNicePose = false;

  if (state.nicePoseTimer > 0) {
    state.nicePoseTimer = Math.max(0, state.nicePoseTimer - dt);
    if (state.nicePoseTimer <= 0) {
      finishedNicePose = true;
    }
  }

  if (state.unsatisfiedTimer > 0) {
    state.unsatisfiedTimer = Math.max(0, state.unsatisfiedTimer - dt);
  }

  if (state.rageBeamTimer > 0) {
    state.rageBeamTimer = Math.max(0, state.rageBeamTimer - dt);
    if (state.rageBeamTimer <= 0 && state.pendingCombAfterRage) {
      state.pendingCombAfterRage = false;
      state.combTimer = RYU_CONSTANTS.COMB_HAIR_ANIM_SEC;
      state.overheated = true;
      state.heat = RYU_CONSTANTS.HEAT_MAX;
      startedCombAfterRage = true;
    }
  }

  if (state.combTimer > 0 && !startedCombAfterRage) {
    state.combTimer = Math.max(0, state.combTimer - dt);
    if (state.combTimer <= 0) {
      state.heat = 0;
      state.overheated = false;
      finishedCombReset = true;
    }
  }

  return { startedCombAfterRage, finishedCombReset, finishedNicePose };
}
