import { getCosmeticById } from '../cosmetics';
import {
  ANGELIC_ASCEND_START,
  createFinisherFx,
  FinisherFxState,
  FIREWORK_BURST_AT,
  isFinisherKind,
  LIGHTNING_FIRST_STRIKE,
  SAKURA_GUST_AT,
  VOID_RIFT_PULL_START,
} from '../finisherFx';
import type { NetCombatEvent } from '../types';

export interface FinisherTriggerPayload {
  kind: FinisherFxState['kind'];
  x: number;
  y: number;
  victimIndex: number;
  primary: string;
  secondary: string;
}

/**
 * Resolves a cosmetic victory effect ID into a validated FinisherTriggerPayload.
 */
export function resolveFinisherFromCosmetic(
  victoryEffectId: string | null | undefined,
  x: number,
  y: number,
  victimIndex: number
): FinisherTriggerPayload | null {
  const cos = getCosmeticById(victoryEffectId ?? null);
  const kind = cos?.victoryKind;
  if (!cos || !isFinisherKind(kind)) return null;
  return {
    kind,
    x,
    y,
    victimIndex,
    primary: cos.primaryColor,
    secondary: cos.secondaryColor,
  };
}

/**
 * Instantiates a live FinisherFxState from a trigger payload.
 */
export function instantiateFinisherFx(payload: FinisherTriggerPayload): FinisherFxState {
  return createFinisherFx(
    payload.kind,
    payload.x,
    payload.y,
    payload.victimIndex,
    payload.primary,
    payload.secondary
  );
}

/**
 * Advances a finisher effect timer and returns climax feedback flags.
 */
export function stepFinisherFx(
  fx: FinisherFxState | null,
  dt: number
): {
  active: FinisherFxState | null;
  shake?: { intensity: number; duration: number };
  flash?: { color: string; alpha: number };
  playHeavySfx?: boolean;
  climaxFinisherKind?: FinisherFxState['kind'];
} {
  if (!fx) return { active: null };
  fx.t += dt;
  let shake: { intensity: number; duration: number } | undefined;
  let flash: { color: string; alpha: number } | undefined;
  let playHeavySfx = false;
  let climaxFinisherKind: FinisherFxState['kind'] | undefined;

  if (!fx.struck) {
    if (fx.kind === 'lightning_strike' && fx.t >= LIGHTNING_FIRST_STRIKE) {
      fx.struck = true;
      shake = { intensity: 10, duration: 0.35 };
      flash = { color: fx.primary, alpha: 0.7 };
      playHeavySfx = true;
      climaxFinisherKind = fx.kind;
    } else if (fx.kind === 'gold_fireworks' && fx.t >= FIREWORK_BURST_AT) {
      fx.struck = true;
      shake = { intensity: 6, duration: 0.25 };
      flash = { color: '#FEF08A', alpha: 0.35 };
      playHeavySfx = true;
      climaxFinisherKind = fx.kind;
    } else if (fx.kind === 'sakura_petals' && fx.t >= SAKURA_GUST_AT) {
      fx.struck = true;
      shake = { intensity: 4, duration: 0.2 };
      flash = { color: '#FBCFE8', alpha: 0.22 };
      climaxFinisherKind = fx.kind;
    } else if (fx.kind === 'void_rift' && fx.t >= VOID_RIFT_PULL_START) {
      fx.struck = true;
      shake = { intensity: 9, duration: 0.4 };
      flash = { color: '#C084FC', alpha: 0.42 };
      playHeavySfx = true;
      climaxFinisherKind = fx.kind;
    } else if (fx.kind === 'angelic_light' && fx.t >= ANGELIC_ASCEND_START) {
      fx.struck = true;
      shake = { intensity: 5, duration: 0.3 };
      flash = { color: '#FEF9C3', alpha: 0.45 };
      climaxFinisherKind = fx.kind;
    }
  }

  return {
    active: fx.t > fx.duration ? null : fx,
    shake,
    flash,
    playHeavySfx,
    climaxFinisherKind,
  };
}

/**
 * Helper to convert a FinisherTriggerPayload into a network-synced event.
 */
export function toFinisherNetEvent(
  seq: number,
  payload: FinisherTriggerPayload
): NetCombatEvent {
  return {
    seq,
    kind: 'finisher',
    finisherKind: payload.kind,
    x: payload.x,
    y: payload.y,
    victimIndex: payload.victimIndex,
    primary: payload.primary,
    secondary: payload.secondary,
  };
}
