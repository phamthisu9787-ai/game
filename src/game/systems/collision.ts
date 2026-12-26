import type { FighterEntity } from '../fighterModel';
import type { Projectile } from '../particles';

export interface AxisAlignedBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface HitboxDebugEntry {
  kind: 'hurtbox' | 'hitbox' | 'projectile' | 'shield' | 'pushbox';
  x: number;
  y: number;
  w: number;
  h: number;
  label?: string;
  color: string;
}

/** Standard AABB overlap test. */
export function boxesOverlap(a: AxisAlignedBox, b: AxisAlignedBox): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

/** Circle vs AABB intersection test for projectiles/explosions. */
export function circleIntersectsBox(
  cx: number,
  cy: number,
  radius: number,
  box: AxisAlignedBox
): boolean {
  const closestX = Math.max(box.x, Math.min(cx, box.x + box.w));
  const closestY = Math.max(box.y, Math.min(cy, box.y + box.h));
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy <= radius * radius;
}

/** Returns a fighter's world-space hurtbox (body vulnerable area). */
export function getFighterHurtbox(f: FighterEntity): AxisAlignedBox {
  const w = Math.max(24, f.width || 44);
  const h = Math.max(40, f.height || 88);
  return {
    x: f.x - w * 0.5,
    y: f.y - h,
    w,
    h,
  };
}

/** Returns a fighter's inner pushbox used for spacing/separation. */
export function getFighterPushbox(f: FighterEntity): AxisAlignedBox {
  const w = Math.max(20, (f.width || 44) * 0.68);
  const h = Math.max(36, (f.height || 88) * 0.85);
  return {
    x: f.x - w * 0.5,
    y: f.y - h,
    w,
    h,
  };
}

/** Returns a fighter's world-space active attack hitbox if currently active. */
export function getFighterActiveHitbox(f: FighterEntity): AxisAlignedBox | null {
  const hb = f.activeHitbox;
  if (!hb || !hb.active) return null;
  const cx = f.x + f.facing * hb.offsetX;
  const cy = f.y + hb.offsetY;
  return {
    x: cx - hb.w * 0.5,
    y: cy - hb.h * 0.5,
    w: hb.w,
    h: hb.h,
  };
}

/** Returns a projectile's bounding hitbox. */
export function getProjectileBox(pr: Projectile): AxisAlignedBox {
  const r = Math.max(4, pr.radius || 10);
  return {
    x: pr.x - r,
    y: pr.y - r,
    w: r * 2,
    h: r * 2,
  };
}

/** Collects all collision geometry boxes for Advanced Training Mode visualization. */
export function collectDebugHitboxes(
  fighters: readonly FighterEntity[],
  projectiles: readonly Projectile[]
): HitboxDebugEntry[] {
  const entries: HitboxDebugEntry[] = [];

  for (const f of fighters) {
    if (f.hp <= 0) continue;
    const hurt = getFighterHurtbox(f);
    entries.push({
      kind: 'hurtbox',
      ...hurt,
      color: f.invulnTimer > 0 ? '#94A3B8' : f.team === 0 ? '#22C55E' : '#38BDF8',
      label: f.invulnTimer > 0 ? 'INVULN' : f.isBlocking ? 'BLOCK' : 'HURT',
    });

    const push = getFighterPushbox(f);
    entries.push({
      kind: 'pushbox',
      ...push,
      color: '#EAB308',
    });

    if (f.isBlocking || f.parryTimer > 0) {
      entries.push({
        kind: 'shield',
        x: f.x + f.facing * 12 - 14,
        y: f.y - (f.height || 88) * 0.85,
        w: 28,
        h: (f.height || 88) * 0.72,
        color: f.parryTimer > 0 ? '#FDE047' : '#60A5FA',
        label: f.parryTimer > 0 ? 'PARRY' : 'GUARD',
      });
    }

    const atk = getFighterActiveHitbox(f);
    if (atk) {
      entries.push({
        kind: 'hitbox',
        ...atk,
        color: '#EF4444',
        label: f.activeHitbox?.isHeavy ? 'HEAVY' : 'HIT',
      });
    }
  }

  for (const pr of projectiles) {
    if (!pr.active) continue;
    const box = getProjectileBox(pr);
    entries.push({
      kind: 'projectile',
      ...box,
      color: '#F43F5E',
      label: 'PROJ',
    });
  }

  return entries;
}
