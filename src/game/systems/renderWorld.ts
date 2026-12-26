import { getPlatformDynamicX } from '../maps';
import type { MapDef } from '../types';

export function drawWorldStageSystem(
  ctx: CanvasRenderingContext2D,
  map: MapDef,
  time: number,
  platformBrokenTimers: number[] = [],
  isPotato = false
): void {
  // Ground body
  ctx.fillStyle = map.groundColor;
  ctx.fillRect(0, map.groundY, map.worldWidth, map.worldHeight - map.groundY + 400);

  // Top trim strip
  ctx.fillStyle = map.groundTrim;
  ctx.fillRect(0, map.groundY, map.worldWidth, 7);

  // Subtle ground grid / floor markings (skipped in potato mode)
  if (!isPotato) {
    if (map.theme === 'training') {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
      for (let gx = 100; gx < map.worldWidth; gx += 100) {
        const isMajor = gx % 200 === 0;
        ctx.fillRect(gx - 1, map.groundY + 7, 2, isMajor ? 18 : 10);
      }
    } else {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
      for (let gx = 80; gx < map.worldWidth; gx += 160) {
        ctx.fillRect(gx, map.groundY + 14, 70, 5);
      }
    }
  }

  // Arena Boundary Pillars
  ctx.fillStyle = map.groundTrim;
  ctx.fillRect(0, 120, 14, map.groundY - 120);
  ctx.fillRect(map.worldWidth - 14, 120, 14, map.groundY - 120);

  // Volcano lava glow beneath ground edge
  if (!isPotato && map.theme === 'volcano') {
    ctx.fillStyle = `rgba(249, 115, 22, ${0.35 + Math.sin(time * 4) * 0.12})`;
    ctx.fillRect(0, map.groundY + 40, map.worldWidth, 24);
  }

  // Platforms (distinct, high-contrast standable ledges + special exclusive platforms!)
  for (let i = 0; i < map.platforms.length; i++) {
    const plat = map.platforms[i];
    const platX = getPlatformDynamicX(plat, time);
    const brokenLeft = platformBrokenTimers[i] || 0;

    if (!isPotato && plat.kind === 'moving' && plat.moveRangeX) {
      ctx.save();
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.32)';
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.moveTo(plat.x - plat.moveRangeX, plat.y + plat.h * 0.5);
      ctx.lineTo(plat.x + plat.w + plat.moveRangeX, plat.y + plat.h * 0.5);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    if (brokenLeft > 0.05) {
      const progress = Math.max(0, Math.min(1, 1 - brokenLeft / 10));
      ctx.save();
      ctx.strokeStyle = 'rgba(232, 121, 249, 0.45)';
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 6]);
      ctx.strokeRect(platX, plat.y, plat.w, plat.h);
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(148, 163, 184, 0.12)';
      ctx.fillRect(platX, plat.y, plat.w * progress, plat.h);
      if (!isPotato) {
        ctx.fillStyle = '#E879F9';
        ctx.font = '700 12px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`HỒI PHỤC ${brokenLeft.toFixed(1)}s`, platX + plat.w * 0.5, plat.y - 6);
      }
      ctx.restore();
      continue;
    }

    if (!isPotato && plat.kind !== 'moving') {
      if (map.theme === 'space' || map.theme === 'city' || map.theme === 'sky_temple' || map.theme === 'cyber_rail') {
        ctx.fillStyle = `${map.accentColor}26`;
        ctx.fillRect(platX + 18, plat.y + plat.h, 10, map.groundY - (plat.y + plat.h));
        ctx.fillRect(platX + plat.w - 28, plat.y + plat.h, 10, map.groundY - (plat.y + plat.h));
      } else {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
        ctx.fillRect(platX + 22, plat.y + plat.h, 14, map.groundY - (plat.y + plat.h));
        ctx.fillRect(platX + plat.w - 36, plat.y + plat.h, 14, map.groundY - (plat.y + plat.h));
      }
    }

    ctx.fillStyle =
      plat.kind === 'bounce'
        ? '#FEF08A'
        : plat.kind === 'moving'
          ? '#0E7490'
          : plat.kind === 'conveyor'
            ? '#31102F'
            : plat.isMetallic
              ? '#334155'
              : map.groundColor;
    ctx.fillRect(platX, plat.y, plat.w, plat.h);

    ctx.fillStyle =
      plat.kind === 'bounce'
        ? '#FACC15'
        : plat.kind === 'moving'
          ? '#22D3EE'
          : plat.kind === 'conveyor'
            ? '#F97316'
            : map.groundTrim;
    ctx.fillRect(platX, plat.y, plat.w, 6);

    if (!isPotato) {
      if (plat.kind === 'bounce') {
        const lift = Math.abs(Math.sin(time * 5.5)) * 5;
        ctx.strokeStyle = '#FDE047';
        ctx.lineWidth = 2.5;
        for (let ax = platX + 26; ax < platX + plat.w - 16; ax += 36) {
          ctx.beginPath();
          ctx.moveTo(ax - 7, plat.y - 4 - lift);
          ctx.lineTo(ax, plat.y - 11 - lift);
          ctx.lineTo(ax + 7, plat.y - 4 - lift);
          ctx.stroke();
        }
      } else if (plat.kind === 'conveyor' && plat.conveyorSpeed) {
        const dir = plat.conveyorSpeed >= 0 ? 1 : -1;
        const shift = ((time * Math.abs(plat.conveyorSpeed) * 0.45) % 24) * dir;
        ctx.strokeStyle = '#FB923C';
        ctx.lineWidth = 2.4;
        for (let bx = platX + 16; bx < platX + plat.w - 16; bx += 24) {
          const cx =
            platX +
            ((((bx - platX + shift) % Math.max(24, plat.w - 20)) + Math.max(24, plat.w - 20)) %
              Math.max(24, plat.w - 20));
          ctx.beginPath();
          ctx.moveTo(cx - dir * 5, plat.y + 8);
          ctx.lineTo(cx + dir * 4, plat.y + plat.h * 0.5 + 2);
          ctx.lineTo(cx - dir * 5, plat.y + plat.h - 4);
          ctx.stroke();
        }
      } else if (plat.kind === 'moving') {
        ctx.fillStyle = 'rgba(34, 211, 238, 0.5)';
        ctx.beginPath();
        ctx.ellipse(platX + 24, plat.y + plat.h + 4, 14, 4, 0, 0, Math.PI * 2);
        ctx.ellipse(platX + plat.w - 24, plat.y + plat.h + 4, 14, 4, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.lineWidth = 2;
      ctx.strokeRect(platX, plat.y, plat.w, plat.h);
    }
  }
}

export function drawVinesSystem(
  ctx: CanvasRenderingContext2D,
  map: MapDef,
  time: number,
  vineStates: { angle: number; angularVel?: number }[]
): void {
  const vines = map.vines;
  if (!vines || vines.length === 0) return;

  ctx.save();
  for (let i = 0; i < vines.length; i++) {
    const v = vines[i];
    const angle = vineStates[i]?.angle ?? Math.sin(time * 1.3 + i * 1.4) * 0.08;
    const tipX = v.anchorX + Math.sin(angle) * v.length;
    const tipY = v.anchorY + Math.cos(angle) * v.length;

    ctx.fillStyle = '#064E3B';
    ctx.beginPath();
    ctx.arc(v.anchorX, v.anchorY, 16, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#15803D';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(v.anchorX, v.anchorY);
    ctx.quadraticCurveTo(
      (v.anchorX + tipX) * 0.5 - Math.sin(angle) * 14,
      (v.anchorY + tipY) * 0.5,
      tipX,
      tipY
    );
    ctx.stroke();

    ctx.strokeStyle = '#4ADE80';
    ctx.lineWidth = 2;
    ctx.stroke();

    for (let l = 1; l <= 4; l++) {
      const t = l / 5;
      const lx = v.anchorX + (tipX - v.anchorX) * t;
      const ly = v.anchorY + (tipY - v.anchorY) * t;
      const side = l % 2 === 0 ? 1 : -1;
      ctx.fillStyle = l % 2 === 0 ? '#22C55E' : '#16A34A';
      ctx.beginPath();
      ctx.ellipse(lx + side * 8, ly, 8, 4, side * 0.5 + angle, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = 'rgba(74, 222, 128, 0.25)';
    ctx.strokeStyle = '#86EFAC';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(tipX, tipY, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}
