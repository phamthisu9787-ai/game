import { DynamicCamera } from './camera';
import { FighterEntity } from './fighterModel';
import { GroundZone, MinionEntity, ParticlePool, Projectile } from './particles';
import { FighterAnimState, GraphicsQuality, MapDef, RageCutinState, WeatherType } from './types';

interface WeatherDrop {
  x: number;
  y: number;
  vx: number;
  vy: number;
  len: number;
  size: number;
}

export class GameRenderer {
  private weatherDrops: WeatherDrop[] = [];
  private weatherInitFor: WeatherType | null = null;

  private ensureWeatherDrops(weather: WeatherType, w: number, h: number, quality: GraphicsQuality): void {
    if (this.weatherInitFor === weather && this.weatherDrops.length > 0) return;
    this.weatherInitFor = weather;
    const density = quality === 'low' ? 0.4 : quality === 'medium' ? 0.7 : 1.0;
    let count = 0;
    if (weather === 'rain' || weather === 'thunderstorm') count = Math.round(130 * density);
    else if (weather === 'snow') count = Math.round(85 * density);
    else if (weather === 'blizzard') count = Math.round(160 * density);
    else if (weather === 'sandstorm') count = Math.round(120 * density);
    else if (weather === 'heatwave') count = Math.round(35 * density);

    this.weatherDrops = Array.from({ length: count }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      vx: 0,
      vy: 0,
      len: 8 + Math.random() * 14,
      size: 2 + Math.random() * 3.5,
    }));
  }

  public renderBattle(
    ctx: CanvasRenderingContext2D,
    viewportW: number,
    viewportH: number,
    time: number,
    map: MapDef,
    camera: DynamicCamera,
    fighters: [FighterEntity, FighterEntity],
    pool: ParticlePool,
    zones: GroundZone[],
    minions: MinionEntity[],
    weather: WeatherType,
    screenFlashAlpha: number,
    screenFlashColor: string,
    quality: GraphicsQuality,
    p2Tag = 'P2',
    kothZone: {
      x: number;
      y: number;
      radius: number;
      owner: -1 | 0 | 1;
      contested: boolean;
      progress: [number, number];
    } | null = null,
    platformBrokenTimers: number[] = [],
    vineStates: { angle: number; angularVel?: number }[] = [],
    rageCutin: RageCutinState | null = null
  ): void {
    if (viewportW <= 0 || viewportH <= 0 || !Number.isFinite(camera.zoom) || camera.zoom <= 0) {
      return;
    }
    ctx.save();
    // 1. Sky Background (screen-space gradient)
    const skyGrad = ctx.createLinearGradient(0, 0, 0, viewportH);
    skyGrad.addColorStop(0, map.skyTop);
    skyGrad.addColorStop(1, map.skyBottom);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, viewportW, viewportH);

    // 2. Parallax Backdrop (moves gently with camera)
    this.drawMapParallax(ctx, viewportW, viewportH, time, map, camera);

    // 2b. Gojo Domain Expansion: Lãnh Địa Vô Lượng Không Xứ (Full-map Void)
    const domainGojo = fighters.find((fg) => fg.def.id === 'gojo' && fg.isRageActive && fg.hp > 0);
    if (domainGojo) {
      ctx.save();
      const voidGrad = ctx.createRadialGradient(
        viewportW * 0.5,
        viewportH * 0.44,
        24,
        viewportW * 0.5,
        viewportH * 0.44,
        Math.max(viewportW, viewportH) * 0.72
      );
      voidGrad.addColorStop(0, 'rgba(255, 255, 255, 0.28)');
      voidGrad.addColorStop(0.16, 'rgba(99, 102, 241, 0.34)');
      voidGrad.addColorStop(0.42, 'rgba(30, 27, 75, 0.58)');
      voidGrad.addColorStop(1, 'rgba(2, 6, 23, 0.82)');
      ctx.fillStyle = voidGrad;
      ctx.fillRect(0, 0, viewportW, viewportH);

      // Cosmic radial data streaks across entire map
      const cx = viewportW * 0.5;
      const cy = viewportH * 0.44;
      const maxR = Math.max(viewportW, viewportH) * 0.65;
      for (let i = 0; i < 24; i++) {
        const ang = (i / 24) * Math.PI * 2 + time * 0.25;
        const inner = 75 + ((time * 90 + i * 29) % 120);
        ctx.strokeStyle = i % 2 === 0 ? 'rgba(192, 132, 252, 0.26)' : 'rgba(56, 189, 248, 0.24)';
        ctx.lineWidth = i % 3 === 0 ? 2.2 : 1.2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * inner, cy + Math.sin(ang) * inner);
        ctx.lineTo(cx + Math.cos(ang) * maxR, cy + Math.sin(ang) * maxR);
        ctx.stroke();
      }

      // Event Horizon Ring
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.55)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, 58 + Math.sin(time * 5) * 4, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(168, 85, 247, 0.65)';
      ctx.lineWidth = 2;
      ctx.setLineDash([16, 10]);
      ctx.beginPath();
      ctx.arc(cx, cy, 86, time * 1.6, time * 1.6 + Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Domain Banner Watermark
      ctx.font = '800 18px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(224, 231, 255, 0.72)';
      ctx.fillText('LÃNH ĐỊA: VÔ LƯỢNG KHÔNG XỨ', cx, Math.max(64, viewportH * 0.14));
      ctx.restore();
    }

    // 2c. Sukuna Domain Expansion: Ngục Ma Phụ Trù Tử (Crimson Malevolent Shrine)
    const domainSukuna = fighters.find((fg) => fg.def.id === 'sukuna' && fg.isRageActive && fg.hp > 0);
    if (domainSukuna) {
      ctx.save();
      const shrineGrad = ctx.createRadialGradient(
        viewportW * 0.5,
        viewportH * 0.62,
        24,
        viewportW * 0.5,
        viewportH * 0.5,
        Math.max(viewportW, viewportH) * 0.75
      );
      shrineGrad.addColorStop(0, 'rgba(220, 38, 38, 0.34)');
      shrineGrad.addColorStop(0.45, 'rgba(127, 29, 29, 0.42)');
      shrineGrad.addColorStop(1, 'rgba(10, 4, 8, 0.78)');
      ctx.fillStyle = shrineGrad;
      ctx.fillRect(0, 0, viewportW, viewportH);

      // Ghostly Malevolent Shrine Torii/Pagoda Silhouette in Background
      const sx = viewportW * 0.5;
      const sy = viewportH * 0.78;
      const sc = Math.min(viewportW, viewportH) / 620;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.scale(sc, sc);
      ctx.fillStyle = 'rgba(24, 8, 12, 0.65)';
      ctx.strokeStyle = 'rgba(244, 63, 94, 0.45)';
      ctx.lineWidth = 2.5;
      // Curved shrine roofs
      for (const tier of [0, 1]) {
        const y0 = -150 - tier * 58;
        const w0 = 135 - tier * 34;
        ctx.beginPath();
        ctx.moveTo(-w0, y0);
        ctx.quadraticCurveTo(0, y0 - 32, w0, y0);
        ctx.lineTo(w0 - 20, y0 + 20);
        ctx.lineTo(-w0 + 20, y0 + 20);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      // Shrine pillars
      ctx.fillRect(-72, -132, 20, 132);
      ctx.fillRect(52, -132, 20, 132);
      ctx.restore();

      // Ambient red slash glints across domain
      for (let i = 0; i < 8; i++) {
        const rx = ((i * 193 + time * 140) % viewportW);
        const ry = 80 + ((i * 87) % (viewportH * 0.65));
        ctx.strokeStyle = 'rgba(248, 113, 113, 0.25)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(rx - 22, ry + 14);
        ctx.lineTo(rx + 22, ry - 14);
        ctx.stroke();
      }

      ctx.font = '800 18px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(254, 202, 202, 0.78)';
      ctx.fillText('LÃNH ĐỊA: NGỤC MA PHỤ TRÙ TỬ', viewportW * 0.5, Math.max(64, viewportH * 0.14));
      ctx.restore();
    }

    // 3. Apply Dynamic Camera Transform
    ctx.save();
    ctx.translate(viewportW * 0.5 + camera.shakeOffsetX, viewportH * 0.5 + camera.shakeOffsetY);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);

    // 4. World Ground & Platforms (and Forest Vines!)
    this.drawWorldStage(ctx, map, time, platformBrokenTimers);
    if (map.vines && map.vines.length > 0) {
      this.drawVines(ctx, map, time, vineStates);
    }

    if (kothZone) {
      this.drawKothZone(ctx, kothZone, time);
    }

    // 5. Blood Stains on Ground & Platforms
    for (const bs of pool.bloodStains) {
      if (!bs.active) continue;
      const fade = Math.min(1, bs.life / Math.max(0.25, bs.maxLife * 0.35));
      ctx.save();
      ctx.globalAlpha = 0.72 * fade;
      ctx.fillStyle = '#7F1D1D';
      ctx.beginPath();
      ctx.ellipse(bs.x, bs.y, bs.rx, bs.ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#B91C1C';
      ctx.beginPath();
      ctx.ellipse(bs.x - bs.rx * 0.18, bs.y - bs.ry * 0.1, bs.rx * 0.55, bs.ry * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 6. Ground Zones (Puddles, Ice, Grass, Heal, Mines, Black Holes, Lightning Warnings, Steve 3-Block Tower)
    for (const z of zones) {
      this.drawGroundZone(ctx, z, time);
    }

    // 6. Minions (Shadow Clones & Brown Minions)
    for (const m of minions) {
      this.drawMinion(ctx, m, time);
    }

    // 7. Fighters
    const isBotMode = p2Tag === 'BOT';
    for (const f of fighters) {
      this.drawFighter(ctx, f, time, f.index === 0 ? 'P1' : p2Tag, isBotMode);
    }

    // 8. Active Beams (Bò Chiến Binh Milk Beam)
    for (const f of fighters) {
      if (f.activeBeam) {
        this.drawBeam(ctx, f, time);
      }
    }

    // 9. Projectiles
    for (const pr of pool.projectiles) {
      if (pr.active) {
        this.drawProjectile(ctx, pr, time);
      }
    }

    // 10. Particles (Hit sparks, blood, explosions, slash trails)
    for (const p of pool.particles) {
      if (!p.active) continue;
      ctx.save();
      ctx.globalAlpha = p.alpha;
      if (p.shape === 'ring') {
        const progress = 1 - p.life / Math.max(0.01, p.maxLife);
        const r = Math.max(2, p.size * (0.25 + progress * 0.85));
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1.5, 5 * (1 - progress));
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.shape === 'slash') {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(0.5, 6 * p.alpha);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(2, p.size), -0.85, 0.85);
        ctx.stroke();
      } else if (p.shape === 'spark') {
        ctx.translate(p.x, p.y);
        ctx.rotate(Math.atan2(p.vy, p.vx));
        ctx.fillStyle = p.color;
        const sz = Math.max(1, p.size);
        ctx.fillRect(-sz * 1.5, -sz * 0.35, sz * 3, sz * 0.7);
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(0.5, p.size), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 11. Floating Damage & Status Numbers
    for (const t of pool.floatingTexts) {
      if (!t.active) continue;
      ctx.save();
      const alpha = Math.min(1, (t.life / t.maxLife) * 1.6);
      ctx.globalAlpha = alpha;
      const fontSize = Math.round(22 * t.scale);
      ctx.font = `800 ${fontSize}px "Barlow Condensed", sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#090D14';
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    }

    ctx.restore(); // End world camera transform

    // 12. Screen-Space Weather Particles & Atmospheric Fog/Lighting
    this.drawWeatherOverlay(ctx, viewportW, viewportH, time, weather, quality);

    // 13. Screen Flash (Crit / Rage / Lightning)
    if (screenFlashAlpha > 0.01) {
      ctx.fillStyle = screenFlashColor;
      ctx.globalAlpha = Math.min(0.65, screenFlashAlpha);
      ctx.fillRect(0, 0, viewportW, viewportH);
      ctx.globalAlpha = 1;
    }

    // 14. Center-Screen Rage Activation Cut-in (game frozen while playing)
    if (rageCutin && rageCutin.timer > 0) {
      this.drawRageCutin(ctx, viewportW, viewportH, rageCutin);
    }

    ctx.restore();
  }

  private drawMapParallax(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    time: number,
    map: MapDef,
    camera: DynamicCamera
  ): void {
    const px = -camera.x * 0.12;
    ctx.save();

    if (map.theme === 'city') {
      // Moon & neon skyline
      ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.beginPath();
      ctx.arc(w * 0.78, h * 0.22, 68, 0, Math.PI * 2);
      ctx.fill();

      for (let i = 0; i < 16; i++) {
        const bx = ((i * 170 + px) % (w + 300)) - 120;
        const bh = 160 + ((i * 73) % 210);
        ctx.fillStyle = i % 2 === 0 ? '#0F1629' : '#131D35';
        ctx.fillRect(bx, h - bh - 40, 125, bh + 40);
        ctx.fillStyle = i % 3 === 0 ? 'rgba(56,189,248,0.28)' : 'rgba(245,158,11,0.22)';
        for (let wy = h - bh; wy < h - 70; wy += 28) {
          for (let wx = bx + 16; wx < bx + 105; wx += 26) {
            if ((wx + wy + i) % 5 !== 0) {
              ctx.fillRect(wx, wy, 10, 14);
            }
          }
        }
      }
    } else if (map.theme === 'colosseum') {
      ctx.fillStyle = 'rgba(251, 191, 36, 0.22)';
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.28, 95, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#3E2417';
      for (let i = 0; i < 10; i++) {
        const ax = ((i * 210 + px) % (w + 300)) - 100;
        ctx.fillRect(ax, h * 0.45, 42, h * 0.55);
        ctx.beginPath();
        ctx.arc(ax + 105, h * 0.48, 65, Math.PI, 0);
        ctx.lineWidth = 22;
        ctx.strokeStyle = '#4B2C1B';
        ctx.stroke();
      }
    } else if (map.theme === 'forest') {
      for (let i = 0; i < 12; i++) {
        const tx = ((i * 190 + px) % (w + 260)) - 80;
        ctx.fillStyle = '#0B2820';
        ctx.fillRect(tx, h * 0.15, 44, h * 0.85);
        ctx.fillStyle = 'rgba(52, 211, 153, 0.15)';
        ctx.beginPath();
        ctx.arc(tx + 22, h * 0.2 + (i % 3) * 35, 95, 0, Math.PI * 2);
        ctx.fill();
      }
      // Floating spores
      ctx.fillStyle = 'rgba(110, 231, 183, 0.45)';
      for (let i = 0; i < 18; i++) {
        const sx = (i * 97 + time * 18) % w;
        const sy = (i * 63 + Math.sin(time + i) * 35) % (h * 0.8);
        ctx.beginPath();
        ctx.arc(sx, sy, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (map.theme === 'factory') {
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 8;
      for (let i = 0; i < 9; i++) {
        const fx = ((i * 220 + px) % (w + 260)) - 80;
        ctx.fillStyle = '#191D26';
        ctx.fillRect(fx, h * 0.18, 80, h * 0.82);
        ctx.beginPath();
        ctx.arc(fx + 40, h * 0.35, 34, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (map.theme === 'space') {
      // Stars & giant planet
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      for (let i = 0; i < 55; i++) {
        const sx = (i * 137 + px * 0.4 + w * 4) % w;
        const sy = (i * 89) % (h * 0.78);
        ctx.fillRect(sx, sy, (i % 2) + 1.5, (i % 2) + 1.5);
      }
      const planetGrad = ctx.createRadialGradient(w * 0.74, h * 0.28, 20, w * 0.74, h * 0.28, 120);
      planetGrad.addColorStop(0, '#6366F1');
      planetGrad.addColorStop(1, '#1E1B4B');
      ctx.fillStyle = planetGrad;
      ctx.beginPath();
      ctx.arc(w * 0.74, h * 0.28, 115, 0, Math.PI * 2);
      ctx.fill();
    } else if (map.theme === 'volcano') {
      ctx.fillStyle = '#3D120D';
      ctx.beginPath();
      ctx.moveTo(w * 0.15 + px * 0.5, h);
      ctx.lineTo(w * 0.42 + px * 0.5, h * 0.26);
      ctx.lineTo(w * 0.58 + px * 0.5, h * 0.26);
      ctx.lineTo(w * 0.85 + px * 0.5, h);
      ctx.closePath();
      ctx.fill();
      // Glow
      ctx.fillStyle = `rgba(239, 68, 68, ${0.22 + Math.sin(time * 3) * 0.08})`;
      ctx.beginPath();
      ctx.arc(w * 0.5 + px * 0.5, h * 0.26, 90, 0, Math.PI * 2);
      ctx.fill();
    } else if (map.theme === 'snowpeak') {
      ctx.fillStyle = '#1E3A5F';
      for (let i = 0; i < 6; i++) {
        const mx = ((i * 320 + px * 0.6) % (w + 400)) - 140;
        ctx.beginPath();
        ctx.moveTo(mx - 140, h);
        ctx.lineTo(mx + 60, h * 0.25 + (i % 2) * 55);
        ctx.lineTo(mx + 260, h);
        ctx.closePath();
        ctx.fill();
      }
    }

    ctx.restore();
  }

  private drawWorldStage(
    ctx: CanvasRenderingContext2D,
    map: MapDef,
    time: number,
    platformBrokenTimers: number[] = []
  ): void {
    // Ground body
    ctx.fillStyle = map.groundColor;
    ctx.fillRect(0, map.groundY, map.worldWidth, map.worldHeight - map.groundY + 400);

    // Top trim strip
    ctx.fillStyle = map.groundTrim;
    ctx.fillRect(0, map.groundY, map.worldWidth, 7);

    // Subtle ground grid / floor markings so movement speed is super readable
    ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
    for (let gx = 80; gx < map.worldWidth; gx += 160) {
      ctx.fillRect(gx, map.groundY + 14, 70, 5);
    }

    // Arena Boundary Pillars
    ctx.fillStyle = map.groundTrim;
    ctx.fillRect(0, 120, 14, map.groundY - 120);
    ctx.fillRect(map.worldWidth - 14, 120, 14, map.groundY - 120);

    // Volcano lava glow beneath ground edge
    if (map.theme === 'volcano') {
      ctx.fillStyle = `rgba(249, 115, 22, ${0.35 + Math.sin(time * 4) * 0.12})`;
      ctx.fillRect(0, map.groundY + 40, map.worldWidth, 24);
    }

    // Platforms (distinct, high-contrast standable ledges with 10s shatter/respawn visual)
    for (let i = 0; i < map.platforms.length; i++) {
      const plat = map.platforms[i];
      const brokenLeft = platformBrokenTimers[i] || 0;

      if (brokenLeft > 0) {
        const progress = Math.max(0, Math.min(1, 1 - brokenLeft / 10));
        ctx.save();
        ctx.strokeStyle = 'rgba(232, 121, 249, 0.45)';
        ctx.lineWidth = 2;
        ctx.setLineDash([7, 6]);
        ctx.strokeRect(plat.x, plat.y, plat.w, plat.h);
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(148, 163, 184, 0.12)';
        ctx.fillRect(plat.x, plat.y, plat.w * progress, plat.h);
        ctx.fillStyle = '#E879F9';
        ctx.font = '700 12px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`HỒI PHỤC ${brokenLeft.toFixed(1)}s`, plat.x + plat.w * 0.5, plat.y - 6);
        ctx.restore();
        continue;
      }

      // Subtle vertical support pillars or energy beam glow underneath
      if (map.theme === 'space' || map.theme === 'city') {
        ctx.fillStyle = `${map.accentColor}26`;
        ctx.fillRect(plat.x + 18, plat.y + plat.h, 10, map.groundY - (plat.y + plat.h));
        ctx.fillRect(plat.x + plat.w - 28, plat.y + plat.h, 10, map.groundY - (plat.y + plat.h));
      } else {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
        ctx.fillRect(plat.x + 22, plat.y + plat.h, 14, map.groundY - (plat.y + plat.h));
        ctx.fillRect(plat.x + plat.w - 36, plat.y + plat.h, 14, map.groundY - (plat.y + plat.h));
      }

      // Platform deck body
      ctx.fillStyle = plat.isMetallic ? '#334155' : map.groundColor;
      ctx.fillRect(plat.x, plat.y, plat.w, plat.h);

      // Bright top surface strip
      ctx.fillStyle = map.groundTrim;
      ctx.fillRect(plat.x, plat.y, plat.w, 6);

      // Deck outline
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.lineWidth = 2;
      ctx.strokeRect(plat.x, plat.y, plat.w, plat.h);
    }
  }

  private drawVines(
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

      // Canopy anchor cluster
      ctx.fillStyle = '#064E3B';
      ctx.beginPath();
      ctx.arc(v.anchorX, v.anchorY, 16, 0, Math.PI * 2);
      ctx.fill();

      // Main vine rope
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

      // Leaves along the vine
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

      // Grab loop at tip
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

  private drawKothZone(
    ctx: CanvasRenderingContext2D,
    zone: {
      x: number;
      y: number;
      radius: number;
      owner: -1 | 0 | 1;
      contested: boolean;
      progress: [number, number];
    },
    time: number
  ): void {
    ctx.save();
    const color = zone.contested
      ? '#FACC15'
      : zone.owner === 0
        ? '#EF4444'
        : zone.owner === 1
          ? '#3B82F6'
          : '#F59E0B';
    const pulse = 0.85 + Math.sin(time * 5) * 0.15;

    // Vertical beacon light beam
    const beamGrad = ctx.createLinearGradient(zone.x, zone.y - 260, zone.x, zone.y);
    beamGrad.addColorStop(0, 'rgba(250, 204, 21, 0)');
    beamGrad.addColorStop(
      1,
      zone.owner === 0
        ? 'rgba(239, 68, 68, 0.22)'
        : zone.owner === 1
          ? 'rgba(59, 130, 246, 0.22)'
          : 'rgba(250, 204, 21, 0.20)'
    );
    ctx.fillStyle = beamGrad;
    ctx.fillRect(zone.x - zone.radius, zone.y - 260, zone.radius * 2, 260);

    // Zone floor boundary markers
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(zone.x, zone.y, zone.radius, 14, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Floating Crown glyph above zone center
    const cy = zone.y - 175 + Math.sin(time * 3.5) * 7;
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.85 * pulse;
    ctx.beginPath();
    ctx.moveTo(zone.x - 16, cy + 8);
    ctx.lineTo(zone.x - 18, cy - 8);
    ctx.lineTo(zone.x - 7, cy + 1);
    ctx.lineTo(zone.x, cy - 12);
    ctx.lineTo(zone.x + 7, cy + 1);
    ctx.lineTo(zone.x + 18, cy - 8);
    ctx.lineTo(zone.x + 16, cy + 8);
    ctx.closePath();
    ctx.fill();

    ctx.globalAlpha = 1;
    ctx.font = '800 13px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(
      zone.contested
        ? 'CONTESTED'
        : zone.owner === 0
          ? 'P1 HILL'
          : zone.owner === 1
            ? 'P2/BOT HILL'
            : 'KING ZONE',
      zone.x,
      cy + 24
    );
    ctx.restore();
  }

  private drawGroundZone(ctx: CanvasRenderingContext2D, z: GroundZone, time: number): void {
    ctx.save();
    if (z.kind === 'puddle') {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.34)';
      ctx.beginPath();
      ctx.ellipse(z.x, z.y, z.radius, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.55)';
      ctx.lineWidth = 2;
      ctx.stroke();
    } else if (z.kind === 'ice_patch') {
      ctx.fillStyle = 'rgba(186, 230, 253, 0.58)';
      ctx.beginPath();
      ctx.ellipse(z.x, z.y, z.radius, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.stroke();
    } else if (z.kind === 'grass_trap') {
      ctx.fillStyle = 'rgba(34, 197, 94, 0.35)';
      ctx.beginPath();
      ctx.ellipse(z.x, z.y, z.radius, 16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#22C55E';
      ctx.lineWidth = 3;
      for (let i = -3; i <= 3; i++) {
        const gx = z.x + i * (z.radius * 0.25);
        ctx.beginPath();
        ctx.moveTo(gx, z.y);
        ctx.quadraticCurveTo(gx + Math.sin(time * 8 + i) * 8, z.y - 26, gx + 4, z.y - 38);
        ctx.stroke();
      }
    } else if (z.kind === 'heal_zone') {
      const pulse = 0.85 + Math.sin(time * 6) * 0.12;
      ctx.fillStyle = 'rgba(16, 185, 129, 0.22)';
      ctx.beginPath();
      ctx.ellipse(z.x, z.y, z.radius * pulse, 18, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#34D399';
      ctx.lineWidth = 3;
      ctx.stroke();
    } else if (z.kind === 'gravity_field') {
      ctx.fillStyle = 'rgba(124, 58, 237, 0.22)';
      ctx.beginPath();
      ctx.arc(z.x, z.y - 45, z.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#A855F7';
      ctx.setLineDash([8, 6]);
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (z.kind === 'black_hole') {
      ctx.fillStyle = '#090514';
      ctx.beginPath();
      ctx.arc(z.x, z.y, 26 + Math.sin(time * 12) * 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#C084FC';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(139, 92, 246, 0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(z.x, z.y, z.radius * 0.7, time * 5, time * 5 + Math.PI * 1.4);
      ctx.stroke();
    } else if (z.kind === 'mine') {
      ctx.fillStyle = '#292524';
      ctx.fillRect(z.x - 16, z.y - 9, 32, 9);
      ctx.fillStyle = Math.floor(time * 8) % 2 === 0 ? '#EF4444' : '#FACC15';
      ctx.beginPath();
      ctx.arc(z.x, z.y - 11, 5, 0, Math.PI * 2);
      ctx.fill();
    } else if (z.kind === 'soup_pot') {
      // Giant boiling pot for Chef Bún Bò
      ctx.fillStyle = '#94A3B8';
      ctx.fillRect(z.x - 28, z.y - 36, 56, 36);
      ctx.fillStyle = '#EF4444';
      ctx.fillRect(z.x - 24, z.y - 34, 48, 8);
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 3;
      ctx.strokeRect(z.x - 28, z.y - 36, 56, 36);
    } else if (z.kind === 'blizzard_zone') {
      ctx.fillStyle = 'rgba(186, 230, 253, 0.25)';
      ctx.beginPath();
      ctx.arc(z.x, z.y - 50, z.radius, 0, Math.PI * 2);
      ctx.fill();
    } else if (z.kind === 'lightning_warn') {
      const blink = 0.4 + 0.5 * Math.abs(Math.sin(time * 18));
      ctx.strokeStyle = `rgba(250, 204, 21, ${blink})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(z.x, z.y, z.radius, 14, 0, 0, Math.PI * 2);
      ctx.stroke();
      // Sky vertical laser telegraph
      ctx.strokeStyle = `rgba(250, 204, 21, ${blink * 0.45})`;
      ctx.setLineDash([10, 10]);
      ctx.beginPath();
      ctx.moveTo(z.x, z.y - 750);
      ctx.lineTo(z.x, z.y);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (z.kind === 'delayed_bomb') {
      ctx.fillStyle = '#1E293B';
      ctx.beginPath();
      ctx.arc(z.x, z.y - 12, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = Math.floor(time * 12) % 2 === 0 ? '#EF4444' : '#FEF08A';
      ctx.beginPath();
      ctx.arc(z.x + 6, z.y - 24, 5, 0, Math.PI * 2);
      ctx.fill();
    } else if (z.kind === 'steve_block') {
      const isObsidian = z.color === '#7C3AED';
      const bw = 42;
      const bh = 42;
      const xLeft = z.x - bw * 0.5;
      for (let tier = 0; tier < 3; tier++) {
        const yTop = z.y - bh * (tier + 1);
        if (isObsidian) {
          // Enchanted Obsidian / Magma 3-block tower in Rage Mode
          ctx.fillStyle = tier === 1 ? '#C2410C' : '#1E1B4B';
          ctx.fillRect(xLeft, yTop, bw, bh);
          ctx.fillStyle = tier === 1 ? '#F97316' : '#5B21B6';
          ctx.fillRect(xLeft + 5, yTop + 5, 10, 10);
          ctx.fillRect(xLeft + 24, yTop + 20, 11, 11);
          ctx.strokeStyle = '#C084FC';
          ctx.lineWidth = 2;
          ctx.strokeRect(xLeft, yTop, bw, bh);
        } else {
          // Classic Minecraft 3-block tower: Cobblestone base, Oak Planks mid, Grass Block top!
          if (tier === 0) {
            ctx.fillStyle = '#64748B';
            ctx.fillRect(xLeft, yTop, bw, bh);
            ctx.fillStyle = '#475569';
            ctx.fillRect(xLeft + 4, yTop + 6, 14, 10);
            ctx.fillRect(xLeft + 22, yTop + 22, 14, 12);
          } else if (tier === 1) {
            ctx.fillStyle = '#B45309';
            ctx.fillRect(xLeft, yTop, bw, bh);
            ctx.fillStyle = '#92400E';
            ctx.fillRect(xLeft, yTop + 13, bw, 3);
            ctx.fillRect(xLeft, yTop + 27, bw, 3);
          } else {
            ctx.fillStyle = '#78350F';
            ctx.fillRect(xLeft, yTop, bw, bh);
            ctx.fillStyle = '#22C55E';
            ctx.fillRect(xLeft, yTop, bw, 13);
            ctx.fillRect(xLeft + 6, yTop + 13, 8, 5);
            ctx.fillRect(xLeft + 26, yTop + 13, 10, 4);
          }
          ctx.strokeStyle = '#0F172A';
          ctx.lineWidth = 2;
          ctx.strokeRect(xLeft, yTop, bw, bh);
        }
      }
      // Subtle hazard shimmer along edges so players recognize blocks deal contact damage
      const pulse = 0.25 + 0.25 * Math.sin(time * 9);
      ctx.strokeStyle = isObsidian ? `rgba(249, 115, 22, ${0.4 + pulse})` : `rgba(250, 204, 21, ${0.25 + pulse})`;
      ctx.lineWidth = 2;
      ctx.strokeRect(xLeft - 2, z.y - bh * 3 - 2, bw + 4, bh * 3 + 4);
    } else if (z.kind === 'gojo_blue') {
      // Gojo Blue: swirling azure/cyan gravity orb
      const grad = ctx.createRadialGradient(z.x, z.y, 4, z.x, z.y, z.radius * 0.48);
      grad.addColorStop(0, '#FFFFFF');
      grad.addColorStop(0.28, '#38BDF8');
      grad.addColorStop(0.65, 'rgba(2, 132, 199, 0.45)');
      grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(z.x, z.y, z.radius * 0.48, 0, Math.PI * 2);
      ctx.fill();

      // Rotating suction rings
      for (let r = 0; r < 2; r++) {
        const ang = time * (5 + r * 3) * (r === 0 ? 1 : -1);
        ctx.strokeStyle = r === 0 ? '#7DD3FC' : 'rgba(56, 189, 248, 0.55)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(z.x, z.y, z.radius * (0.26 + r * 0.3), ang, ang + Math.PI * 1.35);
        ctx.stroke();
      }
      ctx.fillStyle = '#E0F2FE';
      ctx.beginPath();
      ctx.arc(z.x, z.y, 12 + Math.sin(time * 16) * 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawMinion(ctx: CanvasRenderingContext2D, m: MinionEntity, time: number): void {
    ctx.save();
    ctx.translate(m.x, m.y);

    const sx = m.squashX ?? 1;
    const sy = m.squashY ?? 1;
    const isHit = (m.hitFlashTimer ?? 0) > 0;
    const isFrozen = (m.freezeTimer ?? 0) > 0;
    const isTimeStopped = (m.timeStopTimer ?? 0) > 0;
    const isStunned = (m.stunTimer ?? 0) > 0;
    const isRooted = (m.rootTimer ?? 0) > 0;
    const isBurning = (m.burnTimer ?? 0) > 0;

    ctx.scale(m.facing * sx, sy);

    const bob = isFrozen || isTimeStopped ? 0 : Math.sin(time * 14) * 3;
    if (m.kind === 'shadow_clone') {
      ctx.globalAlpha = isHit ? 0.96 : 0.78;
      ctx.fillStyle = isHit ? '#FFFFFF' : '#1E1B4B';
      ctx.strokeStyle = isHit ? '#FEF08A' : '#818CF8';
      ctx.lineWidth = 2;
      // Body
      ctx.fillRect(-14, -52 + bob, 28, 34);
      ctx.strokeRect(-14, -52 + bob, 28, 34);
      // Head
      ctx.beginPath();
      ctx.arc(0, -64 + bob, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Eye glow
      ctx.fillStyle = isHit ? '#EF4444' : '#C084FC';
      ctx.fillRect(3, -67 + bob, 8, 4);
      // Blade
      ctx.fillStyle = '#E2E8F0';
      ctx.fillRect(10, -40 + bob, 24, 4);
    } else {
      // Mít Tơ Bít's Brown Minions!
      ctx.fillStyle = isHit ? '#FFFFFF' : '#78350F';
      ctx.strokeStyle = isHit ? '#FEF08A' : '#451A03';
      ctx.lineWidth = 2.5;
      // Capsule body
      ctx.beginPath();
      ctx.roundRect(-14, -46 + bob, 28, 38, 12);
      ctx.fill();
      ctx.stroke();
      // Goggles
      ctx.fillStyle = '#CBD5E1';
      ctx.fillRect(-8, -38 + bob, 20, 9);
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(4, -33.5 + bob, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(5, -33.5 + bob, 2, 0, Math.PI * 2);
      ctx.fill();
      // Feet
      ctx.fillStyle = '#1C1917';
      ctx.fillRect(-10, -8, 8, 8);
      ctx.fillRect(2, -8, 8, 8);
    }

    // Status overlays matching full fighter visual feedback
    if (isRooted) {
      ctx.strokeStyle = '#22C55E';
      ctx.lineWidth = 2.5;
      for (let v = -1; v <= 1; v++) {
        ctx.beginPath();
        ctx.moveTo(v * 8, 0);
        ctx.quadraticCurveTo(v * 12, -16, v * 5, -28);
        ctx.stroke();
      }
    }

    if (isFrozen || isTimeStopped) {
      ctx.fillStyle = isTimeStopped ? 'rgba(45, 212, 191, 0.34)' : 'rgba(56, 189, 248, 0.42)';
      ctx.strokeStyle = isTimeStopped ? '#FDE047' : '#BAE6FD';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(-20, -78, 40, 80, 8);
      ctx.fill();
      ctx.stroke();
    }

    if (isBurning) {
      for (let f = 0; f < 3; f++) {
        const fx = -10 + f * 10 + Math.sin(time * 16 + f) * 3;
        const fy = -22 - ((time * 40 + f * 17) % 36);
        ctx.fillStyle = f % 2 === 0 ? 'rgba(249, 115, 22, 0.82)' : 'rgba(250, 204, 21, 0.82)';
        ctx.beginPath();
        ctx.arc(fx, fy, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Reset horizontal scale before drawing overhead bars & stun stars
    ctx.scale(m.facing / sx, 1 / sy);

    if (isStunned) {
      ctx.fillStyle = '#FACC15';
      for (let s = 0; s < 3; s++) {
        const a = time * 8 + s * 2.1;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 16, -80 + Math.sin(a) * 4, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Mini HP bar above minion
    const hpRatio = Math.max(0, m.hp / m.maxHp);
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(-16, -88, 32, 4);
    ctx.fillStyle = m.kind === 'shadow_clone' ? '#A855F7' : '#F59E0B';
    ctx.fillRect(-16, -88, 32 * hpRatio, 4);

    ctx.restore();
  }

  private drawBeam(ctx: CanvasRenderingContext2D, f: FighterEntity, time: number): void {
    const beam = f.activeBeam;
    if (!beam) return;
    ctx.save();
    const startX = f.x + beam.dir * 26;
    const startY = f.y - f.height * 0.54;
    const endX = startX + beam.dir * beam.length;
    const flicker = 1 + Math.sin(time * 45) * 0.14;
    const thick = beam.thickness * flicker;

    // Outer glow
    ctx.strokeStyle = f.isRageActive ? '#38BDF8' : 'rgba(241, 245, 249, 0.55)';
    ctx.lineWidth = thick * 1.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(endX, startY);
    ctx.stroke();

    // Inner bright core
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = thick * 0.72;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(endX, startY);
    ctx.stroke();
    ctx.restore();
  }

  private drawProjectile(ctx: CanvasRenderingContext2D, pr: Projectile, time: number): void {
    ctx.save();
    ctx.translate(pr.x, pr.y);
    ctx.rotate(pr.angle);

    if (pr.kind === 'air_cannon') {
      ctx.strokeStyle = pr.color;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(0, 0, pr.radius * 0.55, pr.radius * 1.15, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.fill();
    } else if (pr.kind === 'milk_shot') {
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, pr.radius * 1.3, pr.radius * 0.75, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (pr.kind === 'fireball') {
      ctx.fillStyle = pr.color;
      ctx.beginPath();
      ctx.arc(0, 0, pr.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FEF08A';
      ctx.beginPath();
      ctx.arc(0, 0, pr.radius * 0.52, 0, Math.PI * 2);
      ctx.fill();
    } else if (pr.kind === 'ice_lance') {
      ctx.fillStyle = '#BAE6FD';
      ctx.strokeStyle = '#0284C7';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(pr.radius * 1.7, 0);
      ctx.lineTo(-pr.radius * 1.1, -pr.radius * 0.55);
      ctx.lineTo(-pr.radius * 0.7, 0);
      ctx.lineTo(-pr.radius * 1.1, pr.radius * 0.55);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (pr.kind === 'lightning_bolt') {
      ctx.strokeStyle = '#FEF08A';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-16, -4);
      ctx.lineTo(-4, 5);
      ctx.lineTo(6, -5);
      ctx.lineTo(18, 2);
      ctx.stroke();
    } else if (pr.kind === 'sword_wave') {
      ctx.strokeStyle = pr.color;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(-10, 0, pr.radius * 1.3, -1.1, 1.1);
      ctx.stroke();
    } else if (pr.kind === 'pan_boomerang') {
      ctx.rotate(time * 18);
      ctx.fillStyle = '#1E293B';
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, pr.radius * 0.85, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillRect(pr.radius * 0.7, -3, 14, 6);
    } else if (pr.kind === 'safe_drop') {
      ctx.fillStyle = '#475569';
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 3;
      ctx.fillRect(-pr.radius, -pr.radius, pr.radius * 2, pr.radius * 2);
      ctx.strokeRect(-pr.radius, -pr.radius, pr.radius * 2, pr.radius * 2);
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, Math.PI * 2);
      ctx.stroke();
    } else if (pr.kind === 'money_bill') {
      ctx.fillStyle = '#22C55E';
      ctx.strokeStyle = '#14532D';
      ctx.lineWidth = 1.5;
      ctx.fillRect(-12, -7, 24, 14);
      ctx.strokeRect(-12, -7, 24, 14);
    } else if (pr.kind === 'bomb' || pr.kind === 'missile') {
      ctx.fillStyle = '#1E293B';
      ctx.beginPath();
      ctx.arc(0, 0, pr.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#EF4444';
      ctx.beginPath();
      ctx.arc(3, -3, pr.radius * 0.45, 0, Math.PI * 2);
      ctx.fill();
    } else if (pr.kind === 'tnt_minecart') {
      // Minecart body + TNT crate + spinning wheels
      const dir = pr.vx >= 0 ? 1 : -1;
      ctx.scale(dir, 1);
      // TNT Block inside cart
      ctx.fillStyle = '#DC2626';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 2;
      ctx.fillRect(-15, -24, 30, 20);
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(-15, -17, 30, 7);
      ctx.fillStyle = '#0F172A';
      ctx.font = '800 7px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('TNT', 0, -11);
      // Iron Minecart Shell
      ctx.fillStyle = pr.color === '#C084FC' ? '#581C87' : '#475569';
      ctx.beginPath();
      ctx.moveTo(-22, -8);
      ctx.lineTo(22, -8);
      ctx.lineTo(17, 10);
      ctx.lineTo(-17, 10);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = pr.color === '#C084FC' ? '#C084FC' : '#94A3B8';
      ctx.lineWidth = 2;
      ctx.stroke();
      // Spinning wheels
      for (const wx of [-12, 12]) {
        ctx.fillStyle = '#1E293B';
        ctx.beginPath();
        ctx.arc(wx, 12, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#CBD5E1';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    } else if (pr.kind === 'diamond_sword') {
      const enchanted = pr.color === '#C084FC';
      ctx.rotate(pr.angle || time * 18);
      // Handle & pommel
      ctx.fillStyle = '#78350F';
      ctx.fillRect(-18, -2.5, 11, 5);
      // Crossguard
      ctx.fillStyle = enchanted ? '#C084FC' : '#0E7490';
      ctx.fillRect(-8, -9, 5, 18);
      // Cyan Diamond Blade
      ctx.fillStyle = '#22D3EE';
      ctx.strokeStyle = enchanted ? '#E879F9' : '#083344';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-3, -4);
      ctx.lineTo(20, -4);
      ctx.lineTo(26, 0);
      ctx.lineTo(20, 4);
      ctx.lineTo(-3, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Blade gleam
      ctx.fillStyle = '#ECFEFF';
      ctx.fillRect(0, -1.5, 18, 2);
    } else if (pr.kind === 'gojo_red') {
      // Gojo Red (Hách): incandescent crimson repulsion sphere
      const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, pr.radius * 1.9);
      grad.addColorStop(0, '#FFFFFF');
      grad.addColorStop(0.35, '#F87171');
      grad.addColorStop(0.7, '#DC2626');
      grad.addColorStop(1, 'rgba(220, 38, 38, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, pr.radius * 1.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FECACA';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, pr.radius * (0.9 + Math.sin(time * 24) * 0.12), 0, Math.PI * 2);
      ctx.stroke();
    } else if (pr.kind === 'gojo_purple') {
      // Gojo Hollow Purple (Hư Thức Tử): colossal void annihilation orb
      const grad = ctx.createRadialGradient(0, 0, 6, 0, 0, pr.radius * 1.45);
      grad.addColorStop(0, '#1E0538');
      grad.addColorStop(0.42, '#7E22CE');
      grad.addColorStop(0.78, '#E879F9');
      grad.addColorStop(1, 'rgba(168, 85, 247, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, pr.radius * 1.45, 0, Math.PI * 2);
      ctx.fill();
      // Rotating void rings & lightning crackles
      for (let r = 0; r < 2; r++) {
        const a = time * (9 + r * 5) * (r === 0 ? 1 : -1);
        ctx.strokeStyle = r === 0 ? '#F5D0FE' : '#C084FC';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(0, 0, pr.radius * (0.88 + r * 0.22), a, a + Math.PI * 1.45);
        ctx.stroke();
      }
      ctx.fillStyle = '#FAF5FF';
      ctx.beginPath();
      ctx.arc(0, 0, pr.radius * 0.22, 0, Math.PI * 2);
      ctx.fill();
    } else if (pr.kind === 'volcano_magma') {
      // Volcano Eruption Magma Rock
      const grad = ctx.createRadialGradient(0, 0, 4, 0, 0, pr.radius * 1.5);
      grad.addColorStop(0, '#FDE047');
      grad.addColorStop(0.5, '#F97316');
      grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, pr.radius * 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.rotate(time * 8);
      ctx.fillStyle = '#451A03';
      ctx.strokeStyle = '#FB923C';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, pr.radius * 0.85, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-pr.radius * 0.5, -2);
      ctx.lineTo(0, 4);
      ctx.lineTo(pr.radius * 0.55, -4);
      ctx.stroke();
    } else if (pr.kind === 'sukuna_fireball') {
      // Sukuna Furnace Fire! Incandescent crimson-white flame sphere
      const grad = ctx.createRadialGradient(0, 0, 3, 0, 0, pr.radius * 1.85);
      grad.addColorStop(0, '#FFFFFF');
      grad.addColorStop(0.28, '#FDE047');
      grad.addColorStop(0.6, '#EA580C');
      grad.addColorStop(0.85, '#DC2626');
      grad.addColorStop(1, 'rgba(220, 38, 38, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, pr.radius * 1.85, 0, Math.PI * 2);
      ctx.fill();
      ctx.rotate(time * 12);
      ctx.strokeStyle = '#FEF08A';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, pr.radius * 0.9, 0, Math.PI * 1.4);
      ctx.stroke();
    } else if (pr.kind === 'megumi_rabbit') {
      // Thoát Thỏ (Rabbit Escape): leaping dark-slate/white shadow rabbit with tall ears!
      const dir = pr.vx >= 0 ? 1 : -1;
      ctx.scale(dir, 1);
      ctx.fillStyle = '#E2E8F0';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 2;
      // Tall rabbit ears
      ctx.beginPath();
      ctx.ellipse(-3, -pr.radius * 1.15, 3.5, 9, -0.25, 0, Math.PI * 2);
      ctx.ellipse(3, -pr.radius * 1.2, 3.5, 9, 0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Plump body
      ctx.beginPath();
      ctx.ellipse(0, 0, pr.radius * 1.05, pr.radius * 0.78, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Shadow tail & glowing cyan eye
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(-pr.radius * 0.95, 1, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#38BDF8';
      ctx.beginPath();
      ctx.arc(pr.radius * 0.45, -3, 2.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (pr.kind === 'megumi_toad') {
      // Hàm Mô (Toad): green-ink shikigami frog with tongue lash!
      const dir = pr.vx >= 0 ? 1 : -1;
      ctx.scale(dir, 1);
      // Pink tongue trailing/extending forward
      ctx.strokeStyle = '#F472B6';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(8, 2);
      ctx.lineTo(pr.radius * 1.55, -2);
      ctx.stroke();
      // Toad body
      ctx.fillStyle = '#10B981';
      ctx.strokeStyle = '#064E3B';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(0, 2, pr.radius * 1.08, pr.radius * 0.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Belly patch & bulging eyes
      ctx.fillStyle = '#A7F3D0';
      ctx.beginPath();
      ctx.ellipse(2, 7, pr.radius * 0.68, pr.radius * 0.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.arc(pr.radius * 0.35, -pr.radius * 0.55, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(pr.radius * 0.45, -pr.radius * 0.55, 2.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (pr.kind === 'megumi_nue') {
      // Nue: winged electric owl-shikigami with crackling lightning halo!
      ctx.rotate(pr.angle || 0);
      const wingFlap = Math.sin(time * 26) * 8;
      // Electric glow aura
      const grad = ctx.createRadialGradient(0, 0, 4, 0, 0, pr.radius * 1.55);
      grad.addColorStop(0, 'rgba(250, 204, 21, 0.55)');
      grad.addColorStop(1, 'rgba(250, 204, 21, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, pr.radius * 1.55, 0, Math.PI * 2);
      ctx.fill();
      // Swept shadow-gold wings
      ctx.fillStyle = '#0F172A';
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(8, 0);
      ctx.lineTo(-16, -pr.radius * 1.25 + wingFlap);
      ctx.lineTo(-8, 0);
      ctx.lineTo(-16, pr.radius * 1.25 - wingFlap);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Masked owl head / body
      ctx.fillStyle = '#FEF08A';
      ctx.beginPath();
      ctx.arc(8, 0, pr.radius * 0.48, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#DC2626';
      ctx.beginPath();
      ctx.arc(12, -2, 3, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = pr.color;
      ctx.beginPath();
      ctx.arc(0, 0, pr.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
  }

  public drawFighter(
    ctx: CanvasRenderingContext2D,
    f: FighterEntity,
    time: number,
    overheadLabel = f.index === 0 ? 'P1' : 'P2',
    isBotMode = false
  ): void {
    // Invisible handling (Ninja / Mít Tơ Bít)
    const isHidden = f.invisTimer > 0;

    ctx.save();
    ctx.translate(f.x, f.y);

    // Shadow on ground
    if (f.grounded && !isHidden) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
      ctx.beginPath();
      ctx.ellipse(0, 2, 28, 7, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    if (isHidden) {
      if (isBotMode && f.index === 0) {
        ctx.globalAlpha = 0.34; // Human P1 still sees self faintly while Bot is blind
      } else if (isBotMode && f.index === 1) {
        ctx.globalAlpha = 0.05; // Bot invisibility hides Bot almost completely
      } else {
        ctx.globalAlpha = 0.14; // 1v1 Local ghost silhouette + 70% dodge
      }
    }

    // Rage Aura
    if (f.isRageActive) {
      const auraPulse = 1 + Math.sin(time * 14) * 0.08;
      const grad = ctx.createRadialGradient(0, -45, 8, 0, -45, 65 * auraPulse);
      grad.addColorStop(0, 'rgba(245, 158, 11, 0.42)');
      grad.addColorStop(0.6, 'rgba(239, 68, 68, 0.2)');
      grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, -45, 65 * auraPulse, 0, Math.PI * 2);
      ctx.fill();
    }

    // Bò Chiến Binh Milk Charge Glow
    if (f.milkCharge > 0) {
      const ratio = Math.min(1, f.milkCharge / 5);
      ctx.strokeStyle = ratio >= 1 ? '#38BDF8' : '#F8FAFC';
      ctx.lineWidth = 3 + ratio * 4;
      ctx.beginPath();
      ctx.arc(0, -46, 36 + Math.sin(time * 20) * 4, 0, Math.PI * 2 * ratio);
      ctx.stroke();
    }

    // Gojo Limitless Infinity 10s Spatial Barrier
    if (f.infinityTimer > 0) {
      const infPulse = 1 + Math.sin(time * 10) * 0.04;
      const infRad = 54 * infPulse;
      const infGrad = ctx.createRadialGradient(0, -46, 16, 0, -46, infRad);
      infGrad.addColorStop(0, 'rgba(56, 189, 248, 0.05)');
      infGrad.addColorStop(0.75, 'rgba(56, 189, 248, 0.24)');
      infGrad.addColorStop(1, 'rgba(168, 85, 247, 0.45)');
      ctx.fillStyle = infGrad;
      ctx.beginPath();
      ctx.arc(0, -46, infRad, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.75)';
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(0, -46, infRad + 5, time * 2.5, time * 2.5 + Math.PI * 1.6);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Apply Facing + Squash & Stretch + Vine Swing Tilt
    ctx.scale(f.facing * f.squashX, f.squashY);
    if (f.attachedVineId) {
      ctx.rotate(-f.facing * f.vineAngle * 0.45);
    }

    // Death tilt
    if (f.animState === 'death') {
      ctx.translate(0, -14);
      ctx.rotate(-Math.PI * 0.46);
    }

    // Megumi Passive: Độn Bóng Địa Hạ (Submerged Shadow Pool on ground)
    if (f.def.id === 'megumi' && f.megumiShadowTimer > 0) {
      const ripple = 1 + Math.sin(time * 12) * 0.08;
      ctx.fillStyle = 'rgba(2, 6, 23, 0.92)';
      ctx.strokeStyle = f.isRageActive ? '#A855F7' : '#38BDF8';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(0, 0, 38 * ripple, 11 * ripple, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Subtle remaining timer arc
      const pct = Math.max(0, Math.min(1, f.megumiShadowTimer / 7));
      ctx.strokeStyle = '#BAE6FD';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, 44, 14, 0, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * pct);
      ctx.stroke();
      // Glowing peeking shadow eyes
      ctx.fillStyle = f.isRageActive ? '#F43F5E' : '#38BDF8';
      ctx.fillRect(f.facing * 6 - 5, -3, 5, 3);
      ctx.fillRect(f.facing * 6 + 3, -3, 5, 3);
    } else if (f.rollingTimer > 0) {
      ctx.save();
      ctx.translate(0, -34);
      ctx.rotate(time * 24);
      ctx.fillStyle = f.isRageActive ? '#EF4444' : '#F97316';
      ctx.strokeStyle = '#FEF08A';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#7C2D12';
      ctx.beginPath();
      ctx.moveTo(-24, 0);
      ctx.lineTo(24, 0);
      ctx.moveTo(0, -24);
      ctx.lineTo(0, 24);
      ctx.stroke();
      ctx.restore();
    } else {
      // Render full procedural character rig
      this.drawCharacterRig(ctx, f.def.id, f.animState, f.animTime, f.hitFlashTimer > 0, f.isRageActive, f.index);

      // Protective / Counter Overlays
      if (f.reflectTimer > 0) {
        // Doraemon Cape Aura
        ctx.strokeStyle = '#EF4444';
        ctx.fillStyle = 'rgba(239, 68, 68, 0.22)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(10, -45, 44, -1.2, 1.2);
        ctx.stroke();
        ctx.fill();
      }
      if (f.tankerTimer > 0) {
        ctx.strokeStyle = '#FACC15';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, -45, 48, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (f.parryTimer > 0) {
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(22, -80);
        ctx.lineTo(22, -10);
        ctx.stroke();
      }
      if (f.sukunaCounterTimer > 0) {
        // Sukuna Crimson Counter Cross Aura
        ctx.strokeStyle = '#F43F5E';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(-16, -72);
        ctx.lineTo(26, -24);
        ctx.moveTo(26, -72);
        ctx.lineTo(-16, -24);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(220, 38, 38, 0.7)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, -46, 44 + Math.sin(time * 18) * 3, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (f.isBlocking) {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(14, -78, 12, 68, 6);
        ctx.fill();
        ctx.stroke();
      }

      // Status Visuals (Root / Stun / Frozen / TimeStop)
      if (f.freezeTimer > 0 || f.timeStopTimer > 0) {
        ctx.fillStyle = f.timeStopTimer > 0 ? 'rgba(45, 212, 191, 0.32)' : 'rgba(56, 189, 248, 0.38)';
        ctx.strokeStyle = f.timeStopTimer > 0 ? '#FDE047' : '#BAE6FD';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(-28, -92, 56, 94, 10);
        ctx.fill();
        ctx.stroke();
      }
      if (f.stunTimer > 0) {
        ctx.scale(f.facing, 1);
        ctx.fillStyle = '#FACC15';
        for (let s = 0; s < 3; s++) {
          const a = time * 8 + s * 2.1;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * 20, -98 + Math.sin(a) * 5, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    ctx.restore();

    // Distinct Overhead Player Arrow & Tag (P1 vs P2 / BOT)
    const arrowAlpha = isHidden ? (isBotMode && f.index === 0 ? 0.38 : 0) : 0.96;
    if (f.hp > 0 && arrowAlpha > 0) {
      ctx.save();
      const floatY = Math.sin(time * 5.2 + f.index * Math.PI) * 3.5;
      const tagY = f.def.id === 'megumi' && f.megumiShadowTimer > 0 ? f.y - 38 : f.y - 114;
      ctx.translate(f.x, tagY + floatY);
      ctx.globalAlpha = arrowAlpha;

      const isP1 = f.index === 0;
      const fill = isP1 ? '#EF4444' : overheadLabel === 'BOT' ? '#06B6D4' : '#3B82F6';
      const tagBg = isP1 ? '#7F1D1D' : overheadLabel === 'BOT' ? '#164E63' : '#1E3A8A';

      // Tag Box (P1 / P2 / BOT)
      ctx.font = '800 12px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const boxW = overheadLabel.length >= 3 ? 34 : 26;
      ctx.fillStyle = tagBg;
      ctx.strokeStyle = fill;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-boxW / 2, -26, boxW, 17, 4);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(overheadLabel, 0, -17.5);

      // Distinct Arrow Shapes:
      // P1 = Solid Notched Pointer Arrow | P2/BOT = Double-Winged Chevron Arrow
      ctx.fillStyle = fill;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      if (isP1) {
        ctx.moveTo(0, 8);
        ctx.lineTo(-9, -4);
        ctx.lineTo(-3, -4);
        ctx.lineTo(-3, -7);
        ctx.lineTo(3, -7);
        ctx.lineTo(3, -4);
        ctx.lineTo(9, -4);
      } else {
        ctx.moveTo(0, 8);
        ctx.lineTo(-10, -2);
        ctx.lineTo(-5, -6);
        ctx.lineTo(0, -1);
        ctx.lineTo(5, -6);
        ctx.lineTo(10, -2);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  public drawCharacterRig(
    ctx: CanvasRenderingContext2D,
    charId: string,
    animState: FighterAnimState,
    animTime: number,
    hitFlash: boolean,
    isRage: boolean,
    playerIdx: 0 | 1
  ): void {
    const t = animTime;
    const isRun = animState === 'run';
    const isAtk = animState === 'attack';
    const isSkill = animState === 'skill';
    const isJump = animState === 'jump';
    const isHurt = animState === 'hurt';

    const bob = isRun ? Math.abs(Math.sin(t * 14)) * -5 : Math.sin(t * 4) * 2;
    const legSwing = isRun ? Math.sin(t * 14) * 14 : isJump ? 8 : 0;
    const armPunch = isAtk ? 24 : isSkill ? 18 : isRun ? Math.cos(t * 14) * 10 : 0;
    const lean = isRun ? 0.1 : isAtk ? 0.16 : isHurt ? -0.2 : 0;

    ctx.save();
    ctx.rotate(lean);

    // Hit flash filter tint
    const outline = hitFlash ? '#FFFFFF' : '#0B0F19';
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    const drawLegs = (color: string, bootColor: string) => {
      ctx.strokeStyle = outline;
      ctx.lineWidth = 2.5;
      // Back leg
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(-11 - legSwing * 0.6, -26, 10, 24, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = bootColor;
      ctx.fillRect(-12 - legSwing * 0.6, -7, 13, 7);

      // Front leg
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(2 + legSwing * 0.6, -26, 10, 24, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = bootColor;
      ctx.fillRect(2 + legSwing * 0.6, -7, 13, 7);
    };

    const drawTorso = (w: number, h: number, color: string) => {
      ctx.fillStyle = hitFlash ? '#FFFFFF' : color;
      ctx.strokeStyle = outline;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(-w * 0.5, -26 - h + bob, w, h, 8);
      ctx.fill();
      ctx.stroke();
    };

    const drawHead = (r: number, color: string, yOff = 0) => {
      ctx.fillStyle = hitFlash ? '#FFFFFF' : color;
      ctx.strokeStyle = outline;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, -68 + bob + yOff, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    };

    const drawArm = (color: string, handColor: string) => {
      ctx.fillStyle = hitFlash ? '#FFFFFF' : color;
      ctx.strokeStyle = outline;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(6, -54 + bob, 16 + armPunch, 10, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = handColor;
      ctx.beginPath();
      ctx.arc(22 + armPunch, -49 + bob, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    };

    // Unique Procedural Models per Character!
    switch (charId) {
      case 'doraemon': {
        drawLegs('#0EA5E9', '#FFFFFF');
        drawTorso(34, 34, '#0EA5E9');
        // White belly + pocket
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(2, -40 + bob, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(2, -39 + bob, 8, 0, Math.PI);
        ctx.stroke();
        // Red collar + golden bell
        ctx.fillStyle = '#EF4444';
        ctx.fillRect(-15, -59 + bob, 30, 5);
        ctx.fillStyle = '#FACC15';
        ctx.beginPath();
        ctx.arc(6, -55 + bob, 4.5, 0, Math.PI * 2);
        ctx.fill();
        // Head
        drawHead(18, '#0EA5E9', -4);
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(3, -69 + bob, 13, 0, Math.PI * 2);
        ctx.fill();
        // Red nose & whiskers
        ctx.fillStyle = '#EF4444';
        ctx.beginPath();
        ctx.arc(10, -73 + bob, 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0F172A';
        ctx.beginPath();
        ctx.arc(7, -78 + bob, 2.5, 0, Math.PI * 2);
        ctx.fill();
        drawArm('#0EA5E9', '#FFFFFF');
        break;
      }

      case 'baoc': {
        drawLegs('#7C2D12', '#451A03');
        drawTorso(44, 40, '#F97316');
        // Belt
        ctx.fillStyle = '#1E293B';
        ctx.fillRect(-21, -33 + bob, 42, 7);
        ctx.fillStyle = '#FACC15';
        ctx.fillRect(-4, -33 + bob, 10, 7);
        drawHead(16, '#FDBA74', -4);
        // Spiky hair & headband
        ctx.fillStyle = '#1E293B';
        ctx.beginPath();
        ctx.moveTo(-14, -76 + bob);
        ctx.lineTo(-6, -92 + bob);
        ctx.lineTo(2, -84 + bob);
        ctx.lineTo(10, -92 + bob);
        ctx.lineTo(15, -75 + bob);
        ctx.fill();
        ctx.fillStyle = '#EF4444';
        ctx.fillRect(-15, -77 + bob, 30, 5);
        // Giant boxing glove arm
        ctx.fillStyle = '#EA580C';
        ctx.strokeStyle = outline;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(20 + armPunch, -48 + bob, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        break;
      }

      case 'ninja': {
        // Trailing scarf
        ctx.strokeStyle = '#818CF8';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(-6, -58 + bob);
        ctx.quadraticCurveTo(-24, -62 + Math.sin(t * 10) * 7, -38, -50 + Math.cos(t * 10) * 6);
        ctx.stroke();

        drawLegs('#0F172A', '#312E81');
        drawTorso(28, 36, '#1E293B');
        // Katana on back
        ctx.strokeStyle = '#94A3B8';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(-14, -76 + bob);
        ctx.lineTo(14, -30 + bob);
        ctx.stroke();

        drawHead(14, '#0F172A', -3);
        // Glowing purple/cyan eye slit
        ctx.fillStyle = isRage ? '#F43F5E' : '#818CF8';
        ctx.fillRect(3, -74 + bob, 10, 4);
        drawArm('#1E293B', '#0F172A');
        // Kunai in hand
        ctx.fillStyle = '#E2E8F0';
        ctx.beginPath();
        ctx.moveTo(28 + armPunch, -49 + bob);
        ctx.lineTo(42 + armPunch, -49 + bob);
        ctx.lineTo(28 + armPunch, -45 + bob);
        ctx.fill();
        break;
      }

      case 'bo_chien_binh': {
        drawLegs('#1E293B', '#0F172A');
        drawTorso(38, 38, '#F8FAFC');
        // Cow spots
        ctx.fillStyle = '#1E293B';
        ctx.beginPath();
        ctx.arc(-8, -48 + bob, 7, 0, Math.PI * 2);
        ctx.arc(7, -36 + bob, 6, 0, Math.PI * 2);
        ctx.fill();
        drawHead(16, '#F8FAFC', -4);
        // Bull Horns
        ctx.fillStyle = '#FACC15';
        ctx.strokeStyle = outline;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-12, -78 + bob);
        ctx.lineTo(-24, -92 + bob);
        ctx.lineTo(-6, -84 + bob);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(12, -78 + bob);
        ctx.lineTo(24, -92 + bob);
        ctx.lineTo(6, -84 + bob);
        ctx.fill();
        ctx.stroke();
        // Nose ring
        ctx.strokeStyle = '#F59E0B';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(13, -67 + bob, 4, 0, Math.PI * 2);
        ctx.stroke();
        // Milk Cannon Arm
        ctx.fillStyle = '#334155';
        ctx.fillRect(10, -54 + bob, 22 + armPunch * 0.6, 12);
        break;
      }

      case 'mit_to_bit': {
        drawLegs('#0F172A', '#1E293B');
        drawTorso(32, 36, '#0284C7');
        // Gold dollar tie/crest
        ctx.fillStyle = '#FACC15';
        ctx.fillRect(0, -56 + bob, 6, 18);
        drawHead(15, '#FDE68A', -3);
        // Brown hair
        ctx.fillStyle = '#78350F';
        ctx.beginPath();
        ctx.arc(0, -76 + bob, 14, Math.PI, 0);
        ctx.fill();
        // Cool dark sunglasses
        ctx.fillStyle = '#090D14';
        ctx.fillRect(-2, -75 + bob, 16, 6);
        drawArm('#0284C7', '#FDE68A');
        break;
      }

      case 'mahoraga': {
        // Rotating 8-spoked Golden Dharmachakra Wheel above/behind!
        ctx.save();
        ctx.translate(-4, -92 + bob);
        ctx.rotate(t * (isRage ? 4.5 : 1.8));
        ctx.strokeStyle = '#F59E0B';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(0, 0, 22, 0, Math.PI * 2);
        ctx.stroke();
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI) / 4;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a) * 26, Math.sin(a) * 26);
          ctx.stroke();
          ctx.fillStyle = '#FDE047';
          ctx.beginPath();
          ctx.arc(Math.cos(a) * 26, Math.sin(a) * 26, 3.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        drawLegs('#E2E8F0', '#1E293B');
        drawTorso(40, 42, '#F1F5F9');
        // Tail/skirt cloth
        ctx.fillStyle = '#1E1B4B';
        ctx.fillRect(-16, -34 + bob, 32, 12);
        drawHead(15, '#F8FAFC', -5);
        // Winged ear fins
        ctx.fillStyle = '#E2E8F0';
        ctx.beginPath();
        ctx.moveTo(-12, -73 + bob);
        ctx.lineTo(-26, -82 + bob);
        ctx.lineTo(-10, -68 + bob);
        ctx.fill();
        // Sword of Extermination strapped on arm
        drawArm('#F1F5F9', '#D97706');
        ctx.fillStyle = '#FDE047';
        ctx.fillRect(22 + armPunch, -53 + bob, 24, 6);
        break;
      }

      case 'pyra': {
        drawLegs('#7F1D1D', '#450A0A');
        drawTorso(32, 36, '#DC2626');
        drawHead(15, '#FB923C', -3);
        // Flame crown
        ctx.fillStyle = isRage ? '#38BDF8' : '#FEF08A';
        ctx.beginPath();
        ctx.moveTo(-12, -76 + bob);
        ctx.lineTo(-6, -96 + bob + Math.sin(t * 14) * 3);
        ctx.lineTo(0, -82 + bob);
        ctx.lineTo(7, -98 + bob + Math.cos(t * 14) * 3);
        ctx.lineTo(13, -76 + bob);
        ctx.fill();
        drawArm('#DC2626', '#FACC15');
        break;
      }

      case 'glacius': {
        drawLegs('#0E7490', '#BAE6FD');
        drawTorso(34, 38, '#06B6D4');
        drawHead(15, '#E0F2FE', -3);
        // Ice crystal crown
        ctx.fillStyle = '#38BDF8';
        ctx.beginPath();
        ctx.moveTo(-10, -78 + bob);
        ctx.lineTo(0, -96 + bob);
        ctx.lineTo(10, -78 + bob);
        ctx.fill();
        ctx.fillStyle = '#0284C7';
        ctx.fillRect(2, -74 + bob, 10, 4);
        drawArm('#06B6D4', '#BAE6FD');
        break;
      }

      case 'volt': {
        drawLegs('#1E293B', '#FACC15');
        drawTorso(30, 35, '#1E293B');
        // Lightning bolt chest emblem
        ctx.fillStyle = '#FACC15';
        ctx.beginPath();
        ctx.moveTo(4, -56 + bob);
        ctx.lineTo(-2, -46 + bob);
        ctx.lineTo(4, -46 + bob);
        ctx.lineTo(-2, -34 + bob);
        ctx.lineTo(8, -48 + bob);
        ctx.lineTo(2, -48 + bob);
        ctx.fill();
        drawHead(15, '#FACC15', -3);
        // Visor
        ctx.fillStyle = '#38BDF8';
        ctx.fillRect(2, -75 + bob, 12, 5);
        drawArm('#1E293B', '#FDE047');
        break;
      }

      case 'titan': {
        drawLegs('#475569', '#1E293B');
        drawTorso(44, 42, '#64748B');
        // Shoulder plate
        ctx.fillStyle = '#94A3B8';
        ctx.fillRect(-24, -66 + bob, 48, 12);
        drawHead(15, '#475569', -4);
        ctx.fillStyle = '#F97316';
        ctx.fillRect(2, -75 + bob, 11, 4);
        drawArm('#64748B', '#CBD5E1');
        // Giant Warhammer
        ctx.fillStyle = '#334155';
        ctx.fillRect(22 + armPunch, -76 + bob, 6, 40);
        ctx.fillStyle = '#94A3B8';
        ctx.fillRect(14 + armPunch, -84 + bob, 22, 16);
        break;
      }

      case 'seraphina': {
        // Feathered Angel Wings
        ctx.fillStyle = 'rgba(255,255,255,0.88)';
        ctx.beginPath();
        ctx.moveTo(-8, -52 + bob);
        ctx.quadraticCurveTo(-38, -82 + Math.sin(t * 6) * 6, -34, -36 + bob);
        ctx.closePath();
        ctx.fill();
        // Halo
        ctx.strokeStyle = '#FDE047';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(0, -90 + bob, 13, 4, 0, 0, Math.PI * 2);
        ctx.stroke();

        drawLegs('#F8FAFC', '#FDE047');
        drawTorso(30, 36, '#FFFFFF');
        ctx.fillStyle = '#10B981';
        ctx.fillRect(-6, -54 + bob, 12, 18);
        drawHead(14, '#FDE68A', -3);
        drawArm('#FFFFFF', '#FDE047');
        break;
      }

      case 'graviton': {
        // Orbiting gravity ring
        ctx.strokeStyle = '#C084FC';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.ellipse(0, -48 + bob, 32, 10, Math.sin(t * 3) * 0.4, 0, Math.PI * 2);
        ctx.stroke();

        drawLegs('#1E1B4B', '#7C3AED');
        drawTorso(32, 37, '#4C1D95');
        drawHead(15, '#1E1B4B', -3);
        ctx.fillStyle = '#C084FC';
        ctx.beginPath();
        ctx.arc(5, -71 + bob, 5, 0, Math.PI * 2);
        ctx.fill();
        drawArm('#4C1D95', '#A855F7');
        break;
      }

      case 'boomer': {
        drawLegs('#292524', '#EA580C');
        drawTorso(34, 36, '#EA580C');
        // Bomb backpack
        ctx.fillStyle = '#1C1917';
        ctx.beginPath();
        ctx.arc(-18, -48 + bob, 10, 0, Math.PI * 2);
        ctx.fill();
        drawHead(15, '#FDBA74', -3);
        // Goggles
        ctx.fillStyle = '#FACC15';
        ctx.fillRect(0, -76 + bob, 14, 7);
        drawArm('#EA580C', '#1C1917');
        break;
      }

      case 'chronos': {
        // Floating Clock Gear behind back
        ctx.save();
        ctx.translate(-8, -56 + bob);
        ctx.rotate(t * 1.5);
        ctx.strokeStyle = '#FDE047';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, 22, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -14);
        ctx.moveTo(0, 0);
        ctx.lineTo(10, 4);
        ctx.stroke();
        ctx.restore();

        drawLegs('#0F172A', '#14B8A6');
        drawTorso(30, 36, '#0F766E');
        drawHead(14, '#14B8A6', -3);
        ctx.fillStyle = '#FDE047';
        ctx.fillRect(3, -73 + bob, 9, 4);
        drawArm('#0F766E', '#FDE047');
        break;
      }

      case 'kensei': {
        drawLegs('#0F172A', '#E11D48');
        drawTorso(32, 36, '#E11D48');
        drawHead(14, '#FDE68A', -3);
        // Iconic Bamboo Kasa Hat
        ctx.fillStyle = '#D4A359';
        ctx.strokeStyle = outline;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(-26, -74 + bob);
        ctx.lineTo(0, -92 + bob);
        ctx.lineTo(26, -74 + bob);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        drawArm('#E11D48', '#FDE68A');
        // Long Katana Blade
        ctx.fillStyle = '#F8FAFC';
        ctx.fillRect(20 + armPunch, -52 + bob, 36, 4);
        break;
      }

      case 'chef_bun_bo': {
        drawLegs('#1E293B', '#EF4444');
        drawTorso(36, 38, '#FFFFFF');
        // Red Apron
        ctx.fillStyle = '#EF4444';
        ctx.fillRect(-14, -52 + bob, 28, 28);
        drawHead(15, '#FDBA74', -3);
        // Tall White Chef Toque Hat!
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = outline;
        ctx.lineWidth = 2.5;
        ctx.fillRect(-12, -92 + bob, 24, 16);
        ctx.strokeRect(-12, -92 + bob, 24, 16);
        ctx.beginPath();
        ctx.arc(0, -93 + bob, 14, Math.PI, 0);
        ctx.fill();
        ctx.stroke();
        // Chili headband
        ctx.fillStyle = '#84CC16';
        ctx.fillRect(-14, -78 + bob, 28, 4);
        drawArm('#FFFFFF', '#FDBA74');
        // Frying Pan Weapon
        ctx.fillStyle = '#1E293B';
        ctx.fillRect(20 + armPunch, -51 + bob, 14, 5);
        ctx.beginPath();
        ctx.arc(38 + armPunch, -49 + bob, 10, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'steve': {
        // Enchantment aura when Rage active
        if (isRage) {
          ctx.strokeStyle = 'rgba(192, 132, 252, 0.75)';
          ctx.lineWidth = 2.5;
          ctx.strokeRect(-22, -90 + bob, 44, 90);
        }
        // Blocky Legs (Blue Jeans + Gray Boots)
        ctx.strokeStyle = outline;
        ctx.lineWidth = 2.2;
        ctx.fillStyle = hitFlash ? '#FFFFFF' : '#2563EB';
        ctx.fillRect(-11 - legSwing * 0.55, -28, 10, 22);
        ctx.strokeRect(-11 - legSwing * 0.55, -28, 10, 22);
        ctx.fillRect(2 + legSwing * 0.55, -28, 10, 22);
        ctx.strokeRect(2 + legSwing * 0.55, -28, 10, 22);
        ctx.fillStyle = '#475569';
        ctx.fillRect(-11 - legSwing * 0.55, -7, 11, 7);
        ctx.fillRect(2 + legSwing * 0.55, -7, 11, 7);

        // Blocky Cyan Shirt Torso
        ctx.fillStyle = hitFlash ? '#FFFFFF' : '#06B6D4';
        ctx.fillRect(-15, -62 + bob, 30, 35);
        ctx.strokeRect(-15, -62 + bob, 30, 35);
        // Untucked pixel shirt detail
        ctx.fillStyle = '#0891B2';
        ctx.fillRect(2, -32 + bob, 12, 5);

        // Square Head
        ctx.fillStyle = hitFlash ? '#FFFFFF' : '#E7B18A';
        ctx.fillRect(-14, -89 + bob, 28, 27);
        ctx.strokeRect(-14, -89 + bob, 28, 27);
        // Blocky Dark Brown Hair
        ctx.fillStyle = '#451A03';
        ctx.fillRect(-14, -89 + bob, 28, 8);
        ctx.fillRect(-14, -81 + bob, 7, 6);
        // Classic Minecraft Eyes & Beard/Mouth
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(1, -78 + bob, 9, 4);
        ctx.fillStyle = '#312E81';
        ctx.fillRect(5, -78 + bob, 5, 4);
        ctx.fillStyle = '#78350F';
        ctx.fillRect(1, -70 + bob, 11, 5);

        // Blocky Arm + Held Diamond Sword
        ctx.fillStyle = hitFlash ? '#FFFFFF' : '#06B6D4';
        ctx.fillRect(6, -59 + bob, 10 + armPunch * 0.5, 10);
        ctx.strokeRect(6, -59 + bob, 10 + armPunch * 0.5, 10);
        ctx.fillStyle = '#E7B18A';
        ctx.fillRect(16 + armPunch * 0.5, -59 + bob, 9, 10);
        ctx.strokeRect(16 + armPunch * 0.5, -59 + bob, 9, 10);

        // Pixel Diamond Sword in hand (angled forward on attack/skill)
        ctx.save();
        ctx.translate(23 + armPunch * 0.5, -54 + bob);
        ctx.rotate(isAtk || isSkill ? 0.15 : -0.65);
        ctx.fillStyle = '#78350F';
        ctx.fillRect(-4, -2, 8, 4);
        ctx.fillStyle = isRage ? '#C084FC' : '#0E7490';
        ctx.fillRect(4, -7, 4, 14);
        ctx.fillStyle = '#22D3EE';
        ctx.strokeStyle = isRage ? '#E879F9' : '#083344';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(8, -3);
        ctx.lineTo(29, -3);
        ctx.lineTo(34, 0);
        ctx.lineTo(29, 3);
        ctx.lineTo(8, 3);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        break;
      }

      case 'gojo': {
        // Gojo Satoru: Dark Jujutsu uniform, spiky snowy-white hair, black blindfold -> glowing Six Eyes in Rage!
        drawLegs('#0F172A', '#020617');
        drawTorso(30, 38, '#1E293B');
        // High Jujutsu collar & silver button
        ctx.fillStyle = '#0F172A';
        ctx.fillRect(-10, -64 + bob, 20, 8);
        ctx.fillStyle = '#CBD5E1';
        ctx.beginPath();
        ctx.arc(5, -48 + bob, 2.5, 0, Math.PI * 2);
        ctx.fill();

        // Head
        drawHead(15, '#FDE6D2', -4);

        // Spiky white hair
        ctx.fillStyle = '#F8FAFC';
        ctx.strokeStyle = '#94A3B8';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-15, -78 + bob);
        ctx.lineTo(-19, -91 + bob);
        ctx.lineTo(-7, -87 + bob);
        ctx.lineTo(-3, -98 + bob);
        ctx.lineTo(4, -88 + bob);
        ctx.lineTo(13, -95 + bob);
        ctx.lineTo(11, -83 + bob);
        ctx.lineTo(17, -80 + bob);
        ctx.lineTo(8, -74 + bob);
        ctx.lineTo(-12, -74 + bob);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        if (isRage) {
          // Six Eyes unleashed! Glowing electric cyan irises
          ctx.fillStyle = '#38BDF8';
          ctx.beginPath();
          ctx.arc(5, -73 + bob, 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(6, -73 + bob, 2.2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Signature black blindfold
          ctx.fillStyle = '#020617';
          ctx.fillRect(-14, -79 + bob, 29, 9);
        }

        drawArm('#1E293B', '#FDE6D2');
        // Glowing cursed energy orb on hand during Rage or Skill
        if (isRage || isSkill) {
          ctx.fillStyle = isRage ? '#C084FC' : '#38BDF8';
          ctx.beginPath();
          ctx.arc(24 + armPunch, -48 + bob, 6.5, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }

      case 'sukuna': {
        // Ryomen Sukuna: Black pants/robe sash, cursed black tattoo bands, spiky pink hair, crimson eyes!
        drawLegs('#18181B', '#09090B');
        // Torso: Dark jujutsu coat in normal form, cursed-marked bare chest in Rage!
        drawTorso(34, 38, isRage ? '#FDE6D2' : '#1E1B4B');
        // Crimson waist sash
        ctx.fillStyle = '#B91C1C';
        ctx.fillRect(-17, -33 + bob, 34, 7);
        if (isRage) {
          // Iconic chest curse tattoo bands & markings
          ctx.strokeStyle = '#0F172A';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(-13, -55 + bob);
          ctx.lineTo(13, -55 + bob);
          ctx.moveTo(-12, -45 + bob);
          ctx.lineTo(12, -45 + bob);
          ctx.stroke();
        } else {
          // Red collar trim
          ctx.fillStyle = '#DC2626';
          ctx.fillRect(-12, -64 + bob, 24, 5);
        }

        // Head
        drawHead(15, '#FDE6D2', -4);

        // Forehead & cheek black cursed markings
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(-6, -80 + bob);
        ctx.lineTo(2, -77 + bob);
        ctx.moveTo(2, -67 + bob);
        ctx.lineTo(10, -65 + bob);
        ctx.stroke();

        // Spiky salmon-pink hair swept up!
        ctx.fillStyle = '#FB7185';
        ctx.strokeStyle = '#881337';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-15, -77 + bob);
        ctx.lineTo(-18, -90 + bob);
        ctx.lineTo(-8, -86 + bob);
        ctx.lineTo(-2, -97 + bob);
        ctx.lineTo(5, -88 + bob);
        ctx.lineTo(14, -93 + bob);
        ctx.lineTo(14, -80 + bob);
        ctx.lineTo(-13, -76 + bob);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Glowing crimson eyes (extra pair during Rage!)
        ctx.fillStyle = '#DC2626';
        ctx.fillRect(4, -74 + bob, 8, 3.5);
        if (isRage) {
          ctx.fillStyle = '#FACC15';
          ctx.fillRect(3, -69 + bob, 6, 2.5);
        }

        drawArm(isRage ? '#FDE6D2' : '#1E1B4B', '#FDE6D2');
        // Wrist tattoo ring + crimson cursed slash aura on hand
        ctx.fillStyle = '#0F172A';
        ctx.fillRect(14 + armPunch * 0.5, -54 + bob, 4, 10);
        if (isRage || isSkill || isAtk) {
          ctx.strokeStyle = '#EF4444';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(24 + armPunch, -49 + bob, 8, -1.1, 1.1);
          ctx.stroke();
        }
        break;
      }

      case 'megumi': {
        if (isRage) {
          // Rage Form: Transformed into 50% Mahoraga (Shadow-infused compact Divine General + 8-handled Wheel)!
          ctx.save();
          ctx.scale(0.86, 0.86);
          ctx.translate(-4, -92 + bob);
          ctx.rotate(t * 3.2);
          ctx.strokeStyle = '#38BDF8';
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.arc(0, 0, 21, 0, Math.PI * 2);
          ctx.stroke();
          for (let i = 0; i < 8; i++) {
            const a = (i * Math.PI) / 4;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(Math.cos(a) * 25, Math.sin(a) * 25);
            ctx.stroke();
            ctx.fillStyle = '#FACC15';
            ctx.beginPath();
            ctx.arc(Math.cos(a) * 25, Math.sin(a) * 25, 3.2, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();

          ctx.save();
          ctx.scale(0.88, 0.88);
          drawLegs('#CBD5E1', '#0F172A');
          drawTorso(38, 40, '#E2E8F0');
          ctx.fillStyle = '#0F172A';
          ctx.fillRect(-15, -34 + bob, 30, 12);
          drawHead(15, '#F1F5F9', -5);
          ctx.fillStyle = '#CBD5E1';
          ctx.beginPath();
          ctx.moveTo(-12, -73 + bob);
          ctx.lineTo(-24, -82 + bob);
          ctx.lineTo(-10, -68 + bob);
          ctx.fill();
          drawArm('#E2E8F0', '#38BDF8');
          ctx.fillStyle = '#38BDF8';
          ctx.fillRect(20 + armPunch, -53 + bob, 22, 5.5);
          ctx.restore();
        } else {
          // Normal Megumi Fushiguro: Dark midnight Jujutsu uniform, spiky jet-black sea-urchin hair, shadow hands!
          drawLegs('#0F172A', '#020617');
          drawTorso(30, 38, '#1E293B');
          ctx.fillStyle = '#0F172A';
          ctx.fillRect(-11, -64 + bob, 22, 7);
          ctx.fillStyle = '#94A3B8';
          ctx.beginPath();
          ctx.arc(5, -48 + bob, 2.2, 0, Math.PI * 2);
          ctx.fill();

          drawHead(15, '#FDE6D2', -4);
          // Signature wild spiky dark-navy hair
          ctx.fillStyle = '#0F172A';
          ctx.strokeStyle = '#38BDF8';
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(-16, -74 + bob);
          ctx.lineTo(-21, -88 + bob);
          ctx.lineTo(-9, -84 + bob);
          ctx.lineTo(-6, -98 + bob);
          ctx.lineTo(2, -88 + bob);
          ctx.lineTo(10, -96 + bob);
          ctx.lineTo(12, -83 + bob);
          ctx.lineTo(20, -82 + bob);
          ctx.lineTo(10, -75 + bob);
          ctx.lineTo(-13, -74 + bob);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          // Sharp emerald-teal eyes
          ctx.fillStyle = '#059669';
          ctx.fillRect(4, -74 + bob, 6, 3);

          drawArm('#1E293B', '#FDE6D2');
          // Dark Ten Shadows aura around hand when attacking or using skill
          if (isSkill || isAtk) {
            ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
            ctx.strokeStyle = '#38BDF8';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(24 + armPunch, -48 + bob, 7.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
        }
        break;
      }

      default: {
        drawLegs('#334155', '#0F172A');
        drawTorso(32, 36, playerIdx === 0 ? '#EF4444' : '#3B82F6');
        drawHead(15, '#F8FAFC', -3);
        drawArm('#334155', '#F8FAFC');
      }
    }

    ctx.restore();
  }

  private drawWeatherOverlay(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    time: number,
    weather: WeatherType,
    quality: GraphicsQuality
  ): void {
    this.ensureWeatherDrops(weather, w, h, quality);

    ctx.save();

    // Fog / Blizzard / Sandstorm atmospheric tint
    if (weather === 'fog') {
      const fogGrad = ctx.createLinearGradient(0, 0, 0, h);
      fogGrad.addColorStop(0, 'rgba(148, 163, 184, 0.25)');
      fogGrad.addColorStop(1, 'rgba(203, 213, 225, 0.45)');
      ctx.fillStyle = fogGrad;
      ctx.fillRect(0, 0, w, h);
    } else if (weather === 'blizzard') {
      ctx.fillStyle = 'rgba(224, 242, 254, 0.24)';
      ctx.fillRect(0, 0, w, h);
    } else if (weather === 'sandstorm') {
      ctx.fillStyle = 'rgba(217, 119, 6, 0.22)';
      ctx.fillRect(0, 0, w, h);
    } else if (weather === 'heatwave') {
      ctx.fillStyle = `rgba(249, 115, 22, ${0.08 + Math.sin(time * 5) * 0.03})`;
      ctx.fillRect(0, 0, w, h);
    } else if (weather === 'thunderstorm') {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
      ctx.fillRect(0, 0, w, h);
    }

    // Animate particles in screen space
    for (const d of this.weatherDrops) {
      if (weather === 'rain' || weather === 'thunderstorm') {
        d.x -= 4.5;
        d.y += 16;
        if (d.y > h) {
          d.y = -20;
          d.x = Math.random() * (w + 120);
        }
        if (d.x < -20) d.x = w + 20;
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x - 4, d.y + d.len);
        ctx.stroke();
      } else if (weather === 'snow') {
        d.x += Math.sin(time * 2 + d.y * 0.02) * 0.9;
        d.y += 2.2;
        if (d.y > h) {
          d.y = -10;
          d.x = Math.random() * w;
        }
        ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.size, 0, Math.PI * 2);
        ctx.fill();
      } else if (weather === 'blizzard') {
        d.x -= 11;
        d.y += 4.5;
        if (d.x < -10) d.x = w + 10;
        if (d.y > h) d.y = -10;
        ctx.fillStyle = 'rgba(241, 245, 249, 0.85)';
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.size, 0, Math.PI * 2);
        ctx.fill();
      } else if (weather === 'sandstorm') {
        d.x += 13;
        d.y += Math.sin(time * 5 + d.x * 0.02) * 1.5;
        if (d.x > w + 10) d.x = -10;
        ctx.fillStyle = 'rgba(251, 191, 36, 0.55)';
        ctx.fillRect(d.x, d.y, d.size * 2.5, d.size * 0.8);
      } else if (weather === 'heatwave') {
        d.y -= 1.8;
        d.x += Math.sin(time * 3 + d.y * 0.05) * 0.7;
        if (d.y < -10) {
          d.y = h + 10;
          d.x = Math.random() * w;
        }
        ctx.fillStyle = 'rgba(251, 146, 60, 0.45)';
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.size * 0.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  private drawRageCutin(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    cutin: RageCutinState
  ): void {
    const dur = Math.max(0.1, cutin.duration);
    const p = Math.max(0, Math.min(1, 1 - cutin.timer / dur));
    const fadeIn = Math.min(1, p / 0.12);
    const fadeOut = Math.min(1, (1 - p) / 0.15);
    const envelope = Math.min(fadeIn, fadeOut);
    const cx = w * 0.5;
    const cy = h * 0.43;
    const minDim = Math.min(w, h);
    const s = Math.max(0.65, Math.min(1.3, minDim / 560));

    ctx.save();
    ctx.globalAlpha = envelope;

    // 1. Dramatic Cinematic Backdrop (full solid black for Mahoraga, deep vignette for others)
    if (cutin.charId === 'mahoraga') {
      ctx.fillStyle = `rgba(0, 0, 0, ${0.95 * envelope})`;
      ctx.fillRect(0, 0, w, h);
    } else {
      ctx.fillStyle = `rgba(4, 7, 15, ${0.84 * envelope})`;
      ctx.fillRect(0, 0, w, h);
      const aura = ctx.createRadialGradient(cx, cy, 12 * s, cx, cy, Math.max(w, h) * 0.55);
      aura.addColorStop(0, `${cutin.accentColor}44`);
      aura.addColorStop(0.35, `${cutin.primaryColor}2E`);
      aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = aura;
      ctx.fillRect(0, 0, w, h);
    }

    // 2. Speed Rays radiating from center
    ctx.save();
    ctx.translate(cx, cy);
    for (let i = 0; i < 20; i++) {
      const ang = (i / 20) * Math.PI * 2 + p * 0.6;
      const rIn = (70 + (i % 3) * 20) * s;
      const rOut = Math.max(w, h) * 0.72;
      ctx.strokeStyle = i % 2 === 0 ? `${cutin.accentColor}38` : `${cutin.primaryColor}28`;
      ctx.lineWidth = (i % 3 === 0 ? 3 : 1.5) * s;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang) * rIn, Math.sin(ang) * rIn);
      ctx.lineTo(Math.cos(ang) * rOut, Math.sin(ang) * rOut);
      ctx.stroke();
    }
    ctx.restore();

    // 3. Bespoke Center Animation per Character
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(s, s);

    switch (cutin.charId) {
      case 'mahoraga': {
        // Black screen + Rotating 8-Handled Golden Wheel locking with a crisp "CẠCH!"
        const lockT = 0.52;
        const spinPhase = Math.min(1, p / lockT);
        const easedSpin = 1 - Math.pow(1 - spinPhase, 3);
        const angle = easedSpin * (Math.PI / 4) * 3; // 135° crisp turn then snap-lock
        const snapImpact = p >= lockT ? Math.max(0, 1 - (p - lockT) / 0.25) : 0;
        const wheelScale = 0.8 + easedSpin * 0.28 + snapImpact * 0.14;

        ctx.save();
        ctx.scale(wheelScale, wheelScale);
        ctx.rotate(angle);

        ctx.shadowColor = '#F59E0B';
        ctx.shadowBlur = 24 + snapImpact * 26;
        ctx.strokeStyle = snapImpact > 0.2 ? '#FEF08A' : '#F59E0B';
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.arc(0, 0, 74, 0, Math.PI * 2);
        ctx.stroke();

        ctx.lineWidth = 6;
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI) / 4;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a) * 94, Math.sin(a) * 94);
          ctx.stroke();
          ctx.fillStyle = '#FDE047';
          ctx.beginPath();
          ctx.arc(Math.cos(a) * 94, Math.sin(a) * 94, 11, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#78350F';
          ctx.lineWidth = 2.5;
          ctx.stroke();
          ctx.strokeStyle = snapImpact > 0.2 ? '#FEF08A' : '#F59E0B';
          ctx.lineWidth = 6;
        }
        ctx.fillStyle = '#1E1B4B';
        ctx.beginPath();
        ctx.arc(0, 0, 18, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        // Shockwave ring & crisp "CẠCH!" burst upon wheel lock
        if (p >= lockT) {
          const k = (p - lockT) / (1 - lockT);
          const ringR = 85 + k * 210;
          ctx.strokeStyle = `rgba(253, 224, 71, ${Math.max(0, 1 - k * 1.4)})`;
          ctx.lineWidth = Math.max(2, 10 * (1 - k));
          ctx.beginPath();
          ctx.arc(0, 0, ringR, 0, Math.PI * 2);
          ctx.stroke();

          if (k < 0.55) {
            ctx.save();
            ctx.translate(92, -78 - k * 18);
            ctx.rotate(-0.14);
            ctx.font = 'italic 900 34px "Barlow Condensed", sans-serif';
            ctx.textAlign = 'center';
            ctx.lineWidth = 6;
            ctx.strokeStyle = '#000000';
            ctx.strokeText('CẠCH!', 0, 0);
            ctx.fillStyle = '#FEF08A';
            ctx.fillText('CẠCH!', 0, 0);
            ctx.restore();
          }
        }
        break;
      }

      case 'doraemon': {
        // 4D Pocket swelling smoothly larger, wobbling, then bursting "BÙM!" with gadgets & stars
        const boomT = 0.56;
        if (p < boomT) {
          const swell = p / boomT;
          const wobble = Math.sin(p * 42) * 0.08 * swell;
          const sc = 0.5 + Math.pow(swell, 1.4) * 1.35;
          ctx.save();
          ctx.scale(sc * (1 + wobble), sc * (1 - wobble));
          // Blue belly frame
          ctx.fillStyle = '#0284C7';
          ctx.strokeStyle = '#E0F2FE';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(0, -10, 74, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          // White belly circle
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(0, 0, 62, 0, Math.PI * 2);
          ctx.fill();
          // Swelling 4D Pocket!
          ctx.fillStyle = '#F8FAFC';
          ctx.strokeStyle = '#0F172A';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(0, 4, 46, 0, Math.PI, false);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          // Red collar & Golden Bell
          ctx.fillStyle = '#EF4444';
          ctx.fillRect(-52, -62, 104, 12);
          ctx.fillStyle = '#FACC15';
          ctx.beginPath();
          ctx.arc(0, -48, 12, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        } else {
          const k = (p - boomT) / (1 - boomT);
          // Giant Comic Boom Burst
          ctx.fillStyle = `rgba(250, 204, 21, ${Math.max(0, 1 - k * 1.1)})`;
          ctx.beginPath();
          for (let i = 0; i < 16; i++) {
            const a = (i / 16) * Math.PI * 2;
            const r = (i % 2 === 0 ? 150 : 78) * (0.65 + k * 0.9);
            if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
            else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
          }
          ctx.closePath();
          ctx.fill();

          // Flying stars & mini bells
          for (let i = 0; i < 10; i++) {
            const a = (i / 10) * Math.PI * 2 + 0.3;
            const dist = 45 + k * 185;
            ctx.fillStyle = i % 2 === 0 ? '#38BDF8' : '#F472B6';
            ctx.beginPath();
            ctx.arc(Math.cos(a) * dist, Math.sin(a) * dist, 10 * (1 - k * 0.5), 0, Math.PI * 2);
            ctx.fill();
          }

          ctx.font = 'italic 900 54px "Barlow Condensed", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.lineWidth = 8;
          ctx.strokeStyle = '#0F172A';
          ctx.strokeText('BÙM!', 0, -4);
          ctx.fillStyle = '#FFFFFF';
          ctx.fillText('BÙM!', 0, -4);
        }
        break;
      }

      case 'gojo': {
        // Blinding Infinite Void rings + glowing Six Eyes opening in center
        const ringR = 55 + p * 115;
        for (let r = 0; r < 3; r++) {
          ctx.strokeStyle = r === 0 ? '#E0F2FE' : r === 1 ? '#38BDF8' : '#A855F7';
          ctx.lineWidth = 4 - r;
          ctx.beginPath();
          ctx.arc(0, 0, ringR - r * 24, p * (4 + r * 2), p * (4 + r * 2) + Math.PI * 1.55);
          ctx.stroke();
        }
        // Six Eyes pair
        const eyeOpen = Math.min(1, p * 3.2);
        for (const side of [-1, 1]) {
          ctx.save();
          ctx.translate(side * 44, -6);
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.ellipse(0, 0, 26, 14 * eyeOpen, 0, 0, Math.PI * 2);
          ctx.fill();
          if (eyeOpen > 0.25) {
            ctx.fillStyle = '#38BDF8';
            ctx.beginPath();
            ctx.arc(0, 0, 10 * eyeOpen, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#E0F2FE';
            ctx.beginPath();
            ctx.arc(2, -2, 4 * eyeOpen, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
        break;
      }

      case 'steve': {
        // Enchantment Table runes spiraling into a glowing Enchanted Diamond Sword
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2 + p * 5;
          const r = 110 * (1 - p * 0.45);
          ctx.fillStyle = '#E879F9';
          ctx.fillRect(Math.cos(a) * r - 6, Math.sin(a) * r - 6, 12, 12);
        }
        ctx.save();
        ctx.rotate(-Math.PI * 0.25 + Math.sin(p * 12) * 0.06);
        ctx.scale(1.5, 1.5);
        ctx.shadowColor = '#C084FC';
        ctx.shadowBlur = 22;
        ctx.fillStyle = '#78350F';
        ctx.fillRect(-52, -5, 22, 10);
        ctx.fillStyle = '#C084FC';
        ctx.fillRect(-32, -18, 9, 36);
        ctx.fillStyle = '#22D3EE';
        ctx.strokeStyle = '#F5D0FE';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(-23, -8);
        ctx.lineTo(44, -8);
        ctx.lineTo(60, 0);
        ctx.lineTo(44, 8);
        ctx.lineTo(-23, 8);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        break;
      }

      case 'baoc': {
        // Interlocking Heavy Steel Armor Plates slamming shut around an Orange Core
        const slam = Math.min(1, p * 2.2);
        const gap = (1 - slam) * 90;
        ctx.fillStyle = '#F97316';
        ctx.beginPath();
        ctx.arc(0, 0, 32 + Math.sin(p * 20) * 4, 0, Math.PI * 2);
        ctx.fill();
        for (const side of [-1, 1]) {
          ctx.fillStyle = '#475569';
          ctx.strokeStyle = '#FACC15';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.roundRect(side * (24 + gap) - 24, -64, 48, 128, 10);
          ctx.fill();
          ctx.stroke();
        }
        break;
      }

      case 'ninja': {
        // Giant Crimson Blood Moon + Diagonal Katana Slash cutting across
        ctx.fillStyle = '#991B1B';
        ctx.shadowColor = '#EF4444';
        ctx.shadowBlur = 30;
        ctx.beginPath();
        ctx.arc(0, 0, 76, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
        const slashProgress = Math.min(1, p * 2.1);
        ctx.strokeStyle = '#F8FAFC';
        ctx.lineWidth = 8 * (1 - p * 0.4);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-120, 85);
        ctx.lineTo(-120 + 240 * slashProgress, 85 - 170 * slashProgress);
        ctx.stroke();
        break;
      }

      case 'bo_chien_binh': {
        // Golden Bull Horns + Explosive Radiant Milk Core Beam
        ctx.fillStyle = '#F8FAFC';
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(0, 12, 48, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        for (const side of [-1, 1]) {
          ctx.fillStyle = '#FACC15';
          ctx.beginPath();
          ctx.moveTo(side * 28, -20);
          ctx.quadraticCurveTo(side * 96, -50, side * 72, -108);
          ctx.quadraticCurveTo(side * 66, -48, side * 14, -34);
          ctx.closePath();
          ctx.fill();
        }
        break;
      }

      case 'mit_to_bit': {
        // Golden Bank Vault spinning open + $100,000 Rain
        ctx.fillStyle = '#1E293B';
        ctx.strokeStyle = '#FACC15';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.arc(0, 0, 74, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.save();
        ctx.rotate(p * Math.PI * 3);
        ctx.strokeStyle = '#FDE047';
        ctx.lineWidth = 5;
        for (let i = 0; i < 4; i++) {
          const a = (i * Math.PI) / 2;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a) * 44, Math.sin(a) * 44);
          ctx.stroke();
        }
        ctx.restore();
        for (let i = 0; i < 8; i++) {
          const bx = Math.sin(i * 2.1 + p * 4) * 120;
          const by = ((i * 35 + p * 180) % 180) - 90;
          ctx.fillStyle = '#22C55E';
          ctx.fillRect(bx - 14, by - 7, 28, 14);
        }
        break;
      }

      case 'pyra': {
        // Blue Hellfire Flame Tornado
        for (let i = 0; i < 5; i++) {
          const ry = 60 - i * 30;
          const rw = 36 + i * 16 + Math.sin(p * 18 + i) * 8;
          ctx.strokeStyle = i % 2 === 0 ? '#38BDF8' : '#FACC15';
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.ellipse(0, ry, rw, 14, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        break;
      }

      case 'glacius': {
        // Giant 6-point Glacial Snowflake Locking In
        ctx.save();
        ctx.rotate(p * 1.4);
        ctx.strokeStyle = '#BAE6FD';
        ctx.shadowColor = '#38BDF8';
        ctx.shadowBlur = 20;
        ctx.lineWidth = 5;
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3;
          const x2 = Math.cos(a) * 86;
          const y2 = Math.sin(a) * 86;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
        ctx.restore();
        break;
      }

      case 'volt': {
        // High-Voltage Overload Lightning Bolt + Crackling Ring
        ctx.strokeStyle = '#FDE047';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(0, 0, 74, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#FEF08A';
        ctx.beginPath();
        ctx.moveTo(14, -76);
        ctx.lineTo(-26, 6);
        ctx.lineTo(6, 6);
        ctx.lineTo(-16, 78);
        ctx.lineTo(32, -8);
        ctx.lineTo(-2, -8);
        ctx.closePath();
        ctx.fill();
        break;
      }

      case 'titan': {
        // Colossal Warhammer Crashing Down + Ground Shockwave
        const smash = Math.min(1, p * 2.1);
        ctx.save();
        ctx.translate(0, -100 * (1 - smash));
        ctx.rotate(-0.6 + smash * 0.6);
        ctx.fillStyle = '#334155';
        ctx.fillRect(-8, -30, 16, 95);
        ctx.fillStyle = '#94A3B8';
        ctx.strokeStyle = '#F97316';
        ctx.lineWidth = 4;
        ctx.fillRect(-44, -62, 88, 44);
        ctx.strokeRect(-44, -62, 88, 44);
        ctx.restore();
        if (smash >= 0.9) {
          ctx.strokeStyle = '#F97316';
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.ellipse(0, 62, 120 * (p - 0.4) * 2, 20, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        break;
      }

      case 'seraphina': {
        // 6 Radiant Angel Wings Unfurling + Golden Halo
        const wingOpen = Math.min(1, p * 2.2);
        for (let tier = -1; tier <= 1; tier++) {
          for (const side of [-1, 1]) {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
            ctx.beginPath();
            ctx.moveTo(side * 12, tier * 18);
            ctx.quadraticCurveTo(
              side * (65 + wingOpen * 55),
              tier * 28 - 44 * wingOpen,
              side * (42 + wingOpen * 65),
              tier * 24 + 18
            );
            ctx.closePath();
            ctx.fill();
          }
        }
        ctx.strokeStyle = '#FDE047';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.ellipse(0, -56, 46, 13, 0, 0, Math.PI * 2);
        ctx.stroke();
        break;
      }

      case 'graviton': {
        // Cosmic Singularity Black Hole + Accretion Rings
        ctx.fillStyle = '#030014';
        ctx.strokeStyle = '#C084FC';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(0, 0, 44, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.save();
        ctx.rotate(p * 4);
        ctx.strokeStyle = '#A855F7';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.ellipse(0, 0, 108, 30, 0.35, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#E879F9';
        ctx.beginPath();
        ctx.ellipse(0, 0, 96, 26, -0.45, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        break;
      }

      case 'boomer': {
        // Nuclear Hazard Symbol + Expanding Mushroom Shockwave
        ctx.fillStyle = '#FACC15';
        ctx.beginPath();
        ctx.arc(0, 0, 74, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0F172A';
        for (let i = 0; i < 3; i++) {
          const a = (i * Math.PI * 2) / 3 + p * 3;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.arc(0, 0, 62, a, a + 1.05);
          ctx.closePath();
          ctx.fill();
        }
        ctx.fillStyle = '#EF4444';
        ctx.beginPath();
        ctx.arc(0, 0, 18, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'chronos': {
        // Giant Ornate Clock Dial Rewinding & Freezing Time
        ctx.strokeStyle = '#2DD4BF';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(0, 0, 78, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#FDE047';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, 64, 0, Math.PI * 2);
        ctx.stroke();
        // Fast reverse hands then lock
        const handAng = p < 0.65 ? -p * 14 : -0.65 * 14;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(handAng) * 52, Math.sin(handAng) * 52);
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(handAng * 0.4) * 34, Math.sin(handAng * 0.4) * 34);
        ctx.stroke();
        break;
      }

      case 'kensei': {
        // Infinite Iaido Crimson Sword Storm Slashes
        const count = Math.min(7, 1 + Math.floor(p * 8));
        for (let i = 0; i < count; i++) {
          const a = i * 0.9 - 0.7;
          ctx.save();
          ctx.rotate(a);
          ctx.strokeStyle = i % 2 === 0 ? '#FFFFFF' : '#F43F5E';
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.moveTo(-110, (i - 3) * 14);
          ctx.lineTo(110, (i - 3) * 14);
          ctx.stroke();
          ctx.restore();
        }
        break;
      }

      case 'chef_bun_bo': {
        // Giant Boiling Pot Lid Popping Off + 5 Golden Michelin Stars
        const lidPop = Math.sin(Math.min(1, p * 1.4) * Math.PI) * 38;
        ctx.fillStyle = '#94A3B8';
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 4;
        ctx.fillRect(-52, -16, 104, 68);
        ctx.strokeRect(-52, -16, 104, 68);
        ctx.fillStyle = '#CBD5E1';
        ctx.fillRect(-58, -28 - lidPop, 116, 14);
        ctx.strokeRect(-58, -28 - lidPop, 116, 14);
        for (let i = -2; i <= 2; i++) {
          ctx.fillStyle = '#FACC15';
          ctx.beginPath();
          ctx.arc(i * 26, -68 - Math.abs(i) * 4, 9, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }

      case 'sukuna': {
        // Malevolent Shrine rising behind crimson X-slash storm!
        const rise = Math.min(1, p * 2.1);
        ctx.save();
        ctx.translate(0, (1 - rise) * 42);
        // Shrine silhouette
        ctx.fillStyle = '#18050A';
        ctx.strokeStyle = '#DC2626';
        ctx.lineWidth = 4;
        ctx.fillRect(-52, -32, 16, 90);
        ctx.fillRect(36, -32, 16, 90);
        ctx.strokeRect(-52, -32, 16, 90);
        ctx.strokeRect(36, -32, 16, 90);
        for (const t of [0, 1]) {
          const ry = -40 - t * 34;
          const rw = 94 - t * 22;
          ctx.beginPath();
          ctx.moveTo(-rw, ry);
          ctx.quadraticCurveTo(0, ry - 28, rw, ry);
          ctx.lineTo(rw - 14, ry + 16);
          ctx.lineTo(-rw + 14, ry + 16);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
        // Slashing crimson & white cross-cuts
        const cuts = Math.min(6, 1 + Math.floor(p * 7));
        for (let i = 0; i < cuts; i++) {
          ctx.save();
          ctx.rotate((i % 2 === 0 ? 1 : -1) * (0.45 + i * 0.12));
          ctx.strokeStyle = i % 2 === 0 ? '#F43F5E' : '#FFFFFF';
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.moveTo(-125, (i - 2.5) * 14);
          ctx.lineTo(125, (i - 2.5) * 14);
          ctx.stroke();
          ctx.restore();
        }
        break;
      }

      case 'megumi': {
        // Ten Shadows ink pool swirling beneath while 50% Mahoraga 8-handled Wheel clicks into place!
        ctx.fillStyle = 'rgba(2, 6, 23, 0.9)';
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.ellipse(0, 62, 108 * Math.min(1, p * 2.2), 20, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        const wheelRot = p < 0.65 ? p * Math.PI * 2 : Math.PI * 1.25;
        ctx.save();
        ctx.translate(0, -10);
        ctx.rotate(wheelRot);
        ctx.scale(0.8, 0.8);
        ctx.strokeStyle = '#38BDF8';
        ctx.shadowColor = '#38BDF8';
        ctx.shadowBlur = 18;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(0, 0, 62, 0, Math.PI * 2);
        ctx.stroke();
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI) / 4;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a) * 76, Math.sin(a) * 76);
          ctx.stroke();
          ctx.fillStyle = '#FACC15';
          ctx.beginPath();
          ctx.arc(Math.cos(a) * 76, Math.sin(a) * 76, 8, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
        break;
      }

      default: {
        ctx.strokeStyle = cutin.accentColor;
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(0, 0, 72 * Math.min(1.1, 0.5 + p), 0, Math.PI * 2);
        ctx.stroke();
        break;
      }
    }

    ctx.restore();

    // 4. Center Lower Title Banner with Fighter Name + Rage Name
    const bannerSlide = Math.min(1, p / 0.18);
    const bannerW = Math.min(w * 0.9, 540 * s);
    const bannerH = 74 * s;
    const bannerY = cy + 122 * s + (1 - bannerSlide) * 28;

    ctx.save();
    ctx.translate(cx, bannerY);

    ctx.fillStyle = 'rgba(9, 13, 22, 0.92)';
    ctx.strokeStyle = cutin.accentColor;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(-bannerW * 0.5, -bannerH * 0.5, bannerW, bannerH, 12 * s);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.font = `800 ${Math.round(14 * s)}px "JetBrains Mono", monospace`;
    ctx.fillStyle = cutin.accentColor;
    ctx.fillText(`🔥 ${cutin.charName.toUpperCase()} — KÍCH HOẠT NỘ`, 0, -17 * s);

    ctx.font = `italic 900 ${Math.round(30 * s)}px "Barlow Condensed", sans-serif`;
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#020617';
    ctx.strokeText(cutin.rageName.toUpperCase(), 0, 14 * s);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(cutin.rageName.toUpperCase(), 0, 14 * s);

    ctx.restore();
    ctx.restore();
  }
}

export function renderCharacterPortraitToCanvas(
  canvas: HTMLCanvasElement,
  charId: string,
  time: number,
  animState: FighterAnimState = 'idle',
  isRage = false
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  // Subtle floor shadow
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.84, 38, 9, 0, 0, Math.PI * 2);
  ctx.fill();

  const tempRenderer = new GameRenderer();
  ctx.save();
  ctx.translate(w * 0.5, h * 0.83);
  const scale = Math.min(w, h) / 145;
  ctx.scale(scale, scale);
  tempRenderer.drawCharacterRig(ctx, charId, animState, time, false, isRage, 0);
  ctx.restore();
}
