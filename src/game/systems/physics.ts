import { getPlatformDynamicX } from '../maps';
import type { MapDef, RemoteInputFlags, WeatherType } from '../types';
import { WEATHER_CATALOG } from '../weather';

export interface SharedPhysicsState {
  def: { id: string };
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  grounded: boolean;
  baseSpeed: number;
  jumpForce: number;
  hp: number;
  maxHp: number;
  isRageActive: boolean;
  isBlocking: boolean;
  jumpsUsed: number;
  dropThroughTimer: number;
  actionLockTimer: number;
  dashTimer: number;
  stunTimer: number;
  freezeTimer: number;
  timeStopTimer: number;
  rootTimer: number;
  slowTimer: number;
  rollingTimer: number;
  chiliTimer: number;
  milkCharge: number;
  flyTimer: number;
  juggleHitsTaken: number;
  attachedVineId: string | null;
  vineAngle: number;
  vineAngularVel?: number;
  vineCooldown: number;
  wallClingSide: -1 | 0 | 1;
  wallStamina: number;
  wallCooldown: number;
  wallClingDuration: number;
  activeBeam: unknown | null;
}

export interface SharedPhysicsEnv {
  map: MapDef;
  weather: WeatherType;
  weatherEffectsEnabled: boolean;
  globalTime: number;
  platformBrokenTimers: readonly number[];
  vineAngles?: readonly number[];
  vineStates?: { angle: number; angularVel: number }[];
}

export interface SharedPhysicsStepResult {
  jumped: boolean;
  landedOnGroundOrPlatform: boolean;
  bouncedOnPlatform: boolean;
  detachedVine: boolean;
  wallJumped: boolean;
  onVine: boolean;
  onWall: boolean;
}

export function computeFighterMoveSpeed(f: {
  def: { id: string };
  baseSpeed: number;
  slowTimer: number;
  isRageActive: boolean;
  hp: number;
  maxHp: number;
  chiliTimer: number;
  milkCharge: number;
  luffyGear4Timer?: number;
  spiderBuffTimer?: number;
}): number {
  let moveSpeed = f.baseSpeed;
  if (f.slowTimer > 0) moveSpeed *= 0.58;
  if (f.isRageActive) {
    moveSpeed *= f.def.id === 'gojo' ? 2.0 : f.def.id === 'megumi' ? 1.1 : 1.15;
  }
  if ((f.luffyGear4Timer || 0) > 0) moveSpeed *= 1.35;
  if ((f.spiderBuffTimer || 0) > 0) moveSpeed *= 1.32;
  if (f.def.id === 'goat' && f.hp <= f.maxHp * 0.7) moveSpeed *= 1.1;
  if (f.def.id === 'kensei' && f.hp > 0 && f.hp < f.maxHp * 0.4) moveSpeed *= 1.15;
  if (f.chiliTimer > 0) moveSpeed *= 1.15;
  if (f.milkCharge > 0) moveSpeed *= 0.72;
  return moveSpeed;
}

export function computeSlipFactor(weather: WeatherType, weatherEffectsEnabled: boolean): number {
  if (!weatherEffectsEnabled) return 1.0;
  return WEATHER_CATALOG[weather]?.frictionMultiplier ?? 1.0;
}

export function computeFighterGravity(
  charId: string,
  mapGravityScale: number,
  juggleHitsTaken: number
): number {
  const baseGrav = charId === 'graviton' ? 1280 : 1650;
  const juggleGravBoost = 1 + Math.max(0, juggleHitsTaken) * 0.08;
  return baseGrav * mapGravityScale * juggleGravBoost;
}

export function computeAirWindForceX(weather: WeatherType, weatherEffectsEnabled: boolean): number {
  if (!weatherEffectsEnabled) return 0;
  return (WEATHER_CATALOG[weather]?.windForceX ?? 0) * 0.35;
}

export function canFighterAct(f: {
  hp: number;
  stunTimer: number;
  freezeTimer: number;
  timeStopTimer: number;
  rootTimer: number;
}): boolean {
  return (
    f.hp > 0 &&
    f.stunTimer <= 0 &&
    f.freezeTimer <= 0 &&
    f.timeStopTimer <= 0 &&
    f.rootTimer <= 0
  );
}

/**
 * Shared deterministic physics & movement step used by client-side prediction
 * and reconciliation so predicted kinematics closely match the server simulation.
 */
export function stepFighterPhysicsPrediction(
  f: SharedPhysicsState,
  flags: RemoteInputFlags,
  justPressedUp: boolean,
  dt: number,
  env: SharedPhysicsEnv
): SharedPhysicsStepResult {
  const result: SharedPhysicsStepResult = {
    jumped: false,
    landedOnGroundOrPlatform: false,
    bouncedOnPlatform: false,
    detachedVine: false,
    wallJumped: false,
    onVine: false,
    onWall: false,
  };

  if (!Number.isFinite(dt) || dt <= 0) return result;

  // Tick local timers conservatively during prediction replay
  if (f.actionLockTimer > 0) f.actionLockTimer = Math.max(0, f.actionLockTimer - dt);
  if (f.dashTimer > 0) f.dashTimer = Math.max(0, f.dashTimer - dt);
  if (f.dropThroughTimer > 0) f.dropThroughTimer = Math.max(0, f.dropThroughTimer - dt);
  if (f.vineCooldown > 0) f.vineCooldown = Math.max(0, f.vineCooldown - dt);
  if (f.wallCooldown > 0) f.wallCooldown = Math.max(0, f.wallCooldown - dt);
  if (f.slowTimer > 0) f.slowTimer = Math.max(0, f.slowTimer - dt);
  if (f.chiliTimer > 0) f.chiliTimer = Math.max(0, f.chiliTimer - dt);
  if (f.flyTimer > 0) f.flyTimer = Math.max(0, f.flyTimer - dt);
  if (f.rollingTimer > 0) f.rollingTimer = Math.max(0, f.rollingTimer - dt);

  if (f.hp <= 0 || f.stunTimer > 0 || f.freezeTimer > 0 || f.timeStopTimer > 0) {
    // Still integrate passive gravity/velocity gently when airborne in hitstun
    if (f.hp > 0 && f.freezeTimer <= 0 && f.timeStopTimer <= 0) {
      applySharedCollisionsAndGravity(f, dt, env, result);
    }
    return result;
  }

  // Drop-through platforms when holding down on a one-way platform
  if (flags.down && f.grounded && f.y < env.map.groundY - 4) {
    f.dropThroughTimer = 0.22;
    f.grounded = false;
  }

  // Blocking state mirrors engine.ts
  f.isBlocking =
    flags.block &&
    f.rootTimer <= 0 &&
    f.actionLockTimer <= 0 &&
    f.rollingTimer <= 0 &&
    f.milkCharge === 0;

  const canMove =
    f.actionLockTimer <= 0 &&
    f.rootTimer <= 0 &&
    f.rollingTimer <= 0 &&
    !f.isBlocking &&
    !f.activeBeam;

  const moveSpeed = computeFighterMoveSpeed(f);
  const slipFactor = computeSlipFactor(env.weather, env.weatherEffectsEnabled);

  // Vine pendulum swing (matches engine.ts lines 5018-5078)
  if (env.map.vines && env.map.vines.length > 0 && f.flyTimer <= 0 && f.attachedVineId) {
    const vIdx = env.map.vines.findIndex((v) => v.id === f.attachedVineId);
    const vine = vIdx >= 0 ? env.map.vines[vIdx] : undefined;
    if (vine) {
      let angle = env.vineStates?.[vIdx]?.angle ?? env.vineAngles?.[vIdx] ?? f.vineAngle ?? 0;
      let angVel = env.vineStates?.[vIdx]?.angularVel ?? f.vineAngularVel ?? 0;
      let pumpDir = 0;
      if (flags.left) pumpDir -= 1;
      if (flags.right) pumpDir += 1;
      if (pumpDir !== 0) {
        f.facing = pumpDir as 1 | -1;
        angVel += pumpDir * 3.8 * dt;
      }
      angVel += (-18.5 / Math.max(0.5, vine.length / 180)) * Math.sin(angle) * dt;
      angVel *= Math.pow(0.86, dt);
      angle = Math.max(-1.05, Math.min(1.05, angle + angVel * dt));

      f.vineAngle = angle;
      f.vineAngularVel = angVel;
      f.x = Math.max(42, Math.min(env.map.worldWidth - 42, vine.anchorX + Math.sin(angle) * vine.length));
      f.y = vine.anchorY + Math.cos(angle) * vine.length + 34;
      f.vx = angVel * vine.length * Math.cos(angle);
      f.vy = -angVel * vine.length * Math.sin(angle);
      f.grounded = false;
      f.jumpsUsed = 0;

      if (justPressedUp || flags.down) {
        const launchVx = angVel * vine.length * Math.cos(angle) * 1.15;
        f.attachedVineId = null;
        f.vineCooldown = 0.42;
        f.vineAngle = 0;
        f.vx = launchVx + (flags.left ? -220 : flags.right ? 220 : 0);
        if (justPressedUp) {
          f.vy = -f.jumpForce * 0.98;
          f.jumpsUsed = 1;
          result.jumped = true;
        } else {
          f.vy = 180;
        }
        result.detachedVine = true;
      } else {
        result.onVine = true;
        return result;
      }
    } else {
      f.attachedVineId = null;
    }
  }

  // Wall cling handling (matches engine.ts lines 5149-5229)
  if (f.wallClingSide !== 0) {
    const side = f.wallClingSide;
    const pressingAway = (side === -1 && flags.right) || (side === 1 && flags.left);
    if (
      f.grounded ||
      f.attachedVineId ||
      f.activeBeam ||
      f.actionLockTimer > 0 ||
      f.rollingTimer > 0 ||
      f.isBlocking ||
      f.rootTimer > 0
    ) {
      f.wallClingSide = 0;
      f.wallClingDuration = 0;
      f.wallCooldown = 0.25;
    } else if (pressingAway) {
      f.wallClingSide = 0;
      f.wallClingDuration = 0;
      f.wallCooldown = 0.28;
      f.facing = (-side) as 1 | -1;
      f.vx = -side * (flags.up ? 340 : 140);
      if (flags.up) {
        f.vy = -f.jumpForce * 0.94;
        f.jumpsUsed = 1;
        result.wallJumped = true;
        result.jumped = true;
      }
    } else {
      f.x = side === -1 ? 42 : env.map.worldWidth - 42;
      f.vx = 0;
      f.facing = (-side) as 1 | -1;
      f.wallClingDuration += dt;
      const drain = (0.14 + f.wallClingDuration * 0.055) * (flags.up ? 1.55 : 1.0) * dt;
      f.wallStamina = Math.max(0, f.wallStamina - drain);
      if (f.wallStamina <= 0) {
        f.wallClingSide = 0;
        f.wallClingDuration = 0;
        f.wallCooldown = 1.45;
        f.vx = -side * 125;
        f.vy = 160;
      } else {
        const fatigueFactor = Math.max(0, 1 - f.wallStamina);
        if (flags.up) {
          f.vy = -Math.max(95, 235 - fatigueFactor * 125);
        } else if (flags.down) {
          f.vy = 310;
        } else {
          f.vy = 26 + fatigueFactor * fatigueFactor * 220;
        }
        f.y = Math.max(90, f.y + f.vy * dt);
        if (f.y >= env.map.groundY) {
          f.y = env.map.groundY;
          f.vy = 0;
          f.grounded = true;
          f.wallClingSide = 0;
          f.wallClingDuration = 0;
          result.landedOnGroundOrPlatform = true;
        } else {
          f.grounded = false;
          result.onWall = true;
          return result;
        }
      }
    }
  }

  // Horizontal movement & jump
  if (canMove) {
    let dir = 0;
    if (flags.left) dir -= 1;
    if (flags.right) dir += 1;

    if (dir !== 0) {
      f.facing = dir as 1 | -1;
      const accel = f.grounded ? 14 * slipFactor : 8;
      f.vx += (dir * moveSpeed - f.vx) * Math.min(1, accel * dt);
    } else {
      const decel = f.grounded ? 16 * slipFactor : 3;
      f.vx += (0 - f.vx) * Math.min(1, decel * dt);
    }

    // Free flight vertical control (e.g. Seraphina/Hana flyTimer)
    if (f.flyTimer > 0) {
      const flySpeed = moveSpeed * 0.92;
      let flyVy = 0;
      if (flags.up) flyVy -= flySpeed;
      if (flags.down) flyVy += flySpeed;
      f.vy += (flyVy - f.vy) * Math.min(1, 10 * dt);
      f.grounded = false;
    } else if (justPressedUp && f.jumpsUsed < 2) {
      f.vy = -f.jumpForce;
      f.grounded = false;
      f.jumpsUsed += 1;
      result.jumped = true;
    }
  } else if (f.rollingTimer <= 0 && f.dashTimer <= 0) {
    const damp = f.grounded ? 14 : 5;
    f.vx += (0 - f.vx) * Math.min(1, damp * dt);
  }

  applySharedCollisionsAndGravity(f, dt, env, result);
  return result;
}

function applySharedCollisionsAndGravity(
  f: SharedPhysicsState,
  dt: number,
  env: SharedPhysicsEnv,
  result: SharedPhysicsStepResult
): void {
  const grav = computeFighterGravity(f.def.id, env.map.gravityScale, f.juggleHitsTaken);
  if (f.flyTimer <= 0) {
    f.vy += grav * dt;
  }

  if (!f.grounded && env.weatherEffectsEnabled && f.flyTimer <= 0) {
    f.vx += computeAirWindForceX(env.weather, env.weatherEffectsEnabled) * dt;
  }

  // Carry along moving / conveyor platforms when grounded above groundY
  const prevGlobalTime = Math.max(0, env.globalTime - dt);
  if (f.grounded && f.y < env.map.groundY - 4) {
    for (let pi = 0; pi < env.map.platforms.length; pi++) {
      if ((env.platformBrokenTimers[pi] || 0) > 0) continue;
      const plat = env.map.platforms[pi];
      const prevPx = getPlatformDynamicX(plat, prevGlobalTime);
      const curPx = getPlatformDynamicX(plat, env.globalTime);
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

  const prevY = f.y;
  f.x += f.vx * dt;
  f.y += f.vy * dt;

  // World X bounds & ceiling safety (matches engine.ts lines 5504-5505)
  f.x = Math.max(42, Math.min(env.map.worldWidth - 42, f.x));
  f.y = Math.max(f.flyTimer > 0 ? 90 : -250, f.y);

  // One-way top platform collisions
  let landed = false;
  if (f.vy >= 0 && f.dropThroughTimer <= 0) {
    for (let pi = 0; pi < env.map.platforms.length; pi++) {
      if ((env.platformBrokenTimers[pi] || 0) > 0) continue;
      const plat = env.map.platforms[pi];
      const px = getPlatformDynamicX(plat, env.globalTime);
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
          result.bouncedOnPlatform = true;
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

  if (f.y >= env.map.groundY) {
    f.y = env.map.groundY;
    f.vy = 0;
    landed = true;
  }

  if (landed && !f.grounded) {
    result.landedOnGroundOrPlatform = true;
  }
  f.grounded = landed;
  if (landed) {
    f.jumpsUsed = 0;
  }
}
