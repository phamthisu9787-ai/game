/**
 * Pure constants & state rules for Hakari (Kinji Hakari · Jujutsu Kaisen).
 * Shared between GameEngine, renderer, and tests.
 */

export const HAKARI_CONSTANTS = {
  SHUTTER_DURATION_SEC: 2.0,
  SHUTTER_MELEE_KB_X: 540,
  SHUTTER_MELEE_KB_Y: -260,
  SHUTTER_MELEE_STUN_SEC: 0.45,
  SHUTTER_COOLDOWN: 5.8,

  STEEL_BALL_MAX_DIST_RATIO: 0.15, // 15% of map worldWidth
  STEEL_BALL_CLOSE_RATIO: 0.05, // <= 5% launches enemy away
  STEEL_BALL_SPEED: 920,
  STEEL_BALL_RADIUS: 11,
  STEEL_BALL_DAMAGE: 72,
  STEEL_BALL_STUN_SEC: 0.55,
  STEEL_BALL_CLOSE_KB_X: 560,
  STEEL_BALL_CLOSE_KB_Y: -360,
  STEEL_BALL_FAR_KB_X: 120,
  STEEL_BALL_FAR_KB_Y: -90,
  STEEL_BALL_COOLDOWN: 4.2,

  PACHINKO_RANGE_RATIO: 0.25, // 25% of map worldWidth
  PACHINKO_DAMAGE: 88,
  PACHINKO_ROOT_SEC: 1.15,
  PACHINKO_STUN_SEC: 0.95,
  PACHINKO_COOLDOWN: 7.5,

  RAGE_PUNCH_DAMAGE: 128,
  RAGE_PUNCH_COOLDOWN: 4.0,
  RAGE_PUNCH_REACH: 132,
  RAGE_PUNCH_KB_X: 720,
  RAGE_PUNCH_KB_Y: -360,
  RAGE_PUNCH_STUN_SEC: 0.9,
  RAGE_PUNCH_FX_SEC: 0.36,

  RAGE_KICK_DAMAGE_HIT1: 58,
  RAGE_KICK_DAMAGE_HIT2: 90,
  RAGE_KICK_COOLDOWN: 6.8,
  RAGE_KICK_REACH: 175,
  RAGE_KICK_ANIM_SEC: 0.58,
  RAGE_KICK_IMPACT_DELAY: 0.28,
  RAGE_KICK_LAUNCH_KB_X: 860,
  RAGE_KICK_LAUNCH_KB_Y: -340,
  RAGE_KICK_STUN_SEC: 0.95,

  JACKPOT_HP_LOCK_RATIO: 0.1, // C3 locked in Rage until HP <= 10%
  JACKPOT_REGEN_PER_SEC: 50,
  JACKPOT_DURATION_SEC: 8.0,
  JACKPOT_COOLDOWN: 14.0,
} as const;

export function getHakariSkillLocks(params: {
  isRageActive: boolean;
  hp: number;
  maxHp: number;
}): [boolean, boolean, boolean] {
  const safeMax = Math.max(1, params.maxHp);
  const c3Locked = params.isRageActive && params.hp > safeMax * HAKARI_CONSTANTS.JACKPOT_HP_LOCK_RATIO;
  return [false, false, c3Locked];
}
