import type { FighterEntity } from '../fighterModel';
import type { PlayerInputState } from '../input';
import type { TrainingDummyBehavior } from '../types';
import { createEmptyInputState } from './input';

/**
 * Generates deterministic training dummy inputs for Advanced Training Mode.
 */
export function computeTrainingDummyInput(
  behavior: TrainingDummyBehavior,
  dummy: FighterEntity,
  player: FighterEntity,
  time: number,
  prev: PlayerInputState
): PlayerInputState {
  const next = createEmptyInputState();
  const dx = player.x - dummy.x;
  const dist = Math.abs(dx);

  if (behavior === 'stand_block') {
    next.block = true;
  } else if (behavior === 'auto_jump') {
    if (Math.floor(time * 1.4) % 2 === 0 && dummy.grounded) {
      next.up = true;
    }
  } else if (behavior === 'strafe') {
    const dir = Math.sin(time * 1.8);
    if (dir > 0.25) next.right = true;
    else if (dir < -0.25) next.left = true;
  } else if (behavior === 'attack_spam') {
    if (dist > 95) {
      next.left = dx < 0;
      next.right = dx > 0;
    } else if (Math.sin(time * 11) > 0.35) {
      next.attack = true;
    }
  }

  for (const key of Object.keys(next.justPressed) as (keyof typeof next.justPressed)[]) {
    next.justPressed[key] = Boolean(next[key]) && !Boolean(prev[key]);
  }
  return next;
}

/** Selects the highest-priority target fighter for Raid Boss aggro. */
export function selectBestBossTarget(
  enemies: readonly FighterEntity[],
  fallback: FighterEntity
): FighterEntity {
  let best = fallback;
  let bestScore = -Infinity;
  for (const e of enemies) {
    if (e.hp <= 0 || e.isDowned) continue;
    const score = e.damageDealt * 0.45 + (e.maxHp - e.hp) * 0.1 + (e.isRageActive ? 320 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = e;
    }
  }
  return best;
}
