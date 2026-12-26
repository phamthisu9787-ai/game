import type { FighterEntity } from '../fighterModel';
import type { Projectile } from '../particles';
import { collectDebugHitboxes } from './collision';

/**
 * Renders Hitbox / Hurtbox / Shield / Pushbox / Velocity vectors for Advanced Training Mode.
 */
export function drawTrainingDebugOverlay(
  ctx: CanvasRenderingContext2D,
  fighters: readonly FighterEntity[],
  projectiles: readonly Projectile[],
  groundY: number
): void {
  const boxes = collectDebugHitboxes(fighters, projectiles);

  ctx.save();
  ctx.lineWidth = 2;
  ctx.font = '700 10px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';

  for (const box of boxes) {
    if (box.kind === 'pushbox') {
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = box.color;
      ctx.globalAlpha = 0.5;
      ctx.strokeRect(box.x, box.y, box.w, box.h);
      ctx.setLineDash([]);
      continue;
    }

    ctx.globalAlpha = box.kind === 'hitbox' ? 0.28 : box.kind === 'projectile' ? 0.25 : 0.14;
    ctx.fillStyle = box.color;
    ctx.fillRect(box.x, box.y, box.w, box.h);

    ctx.globalAlpha = 0.92;
    ctx.strokeStyle = box.color;
    ctx.lineWidth = box.kind === 'hitbox' ? 2.6 : 1.75;
    ctx.strokeRect(box.x, box.y, box.w, box.h);

    if (box.label) {
      const labelX = box.x + box.w * 0.5;
      const labelY = Math.max(16, box.y - 4);
      ctx.fillStyle = '#090D14';
      ctx.fillRect(labelX - 22, labelY - 10, 44, 12);
      ctx.fillStyle = box.color;
      ctx.fillText(box.label, labelX, labelY - 1);
    }
  }

  // Draw velocity vector & coordinate anchor per fighter
  for (const f of fighters) {
    if (f.hp <= 0) continue;
    // Foot anchor cross
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(f.x - 6, f.y);
    ctx.lineTo(f.x + 6, f.y);
    ctx.moveTo(f.x, f.y - 6);
    ctx.lineTo(f.x, f.y + 6);
    ctx.stroke();

    // Velocity arrow
    if (Math.hypot(f.vx, f.vy) > 12) {
      const scale = 0.12;
      const tx = f.x + f.vx * scale;
      const ty = f.y - 44 + f.vy * scale;
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(f.x, f.y - 44);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.arc(tx, ty, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Distance to ground sensor when airborne
    if (!f.grounded && f.y < groundY) {
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = '#38BDF8';
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.moveTo(f.x, f.y);
      ctx.lineTo(f.x, groundY);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  ctx.restore();
}
