import { DynamicCamera } from './camera';
import { getCosmeticById } from './cosmetics';
import { drawFinisherFx, FinisherFxState, getVictimTransform, isVictimHidden } from './finisherFx';
import { FighterEntity } from './fighterModel';
import { GroundZone, MinionEntity, ParticlePool, Projectile } from './particles';
import { drawTrainingDebugOverlay } from './systems/renderDebug';
import { WeatherEffectRenderer } from './systems/renderEffects';
import { drawVinesSystem, drawWorldStageSystem } from './systems/renderWorld';
import {
  CharacterSkinDef,
  FighterAnimState,
  GraphicsQuality,
  MapDef,
  RageCutinState,
  RaidPillarEntity,
  RaidTelegraphWarning,
  WeatherType,
} from './types';

export class GameRenderer {
  private weatherRenderer = new WeatherEffectRenderer();
  private activeBeamFighters: FighterEntity[] = [];
  private cachedCtx: CanvasRenderingContext2D | null = null;
  private cachedSkyKey = '';
  private cachedSkyGrad: CanvasGradient | null = null;
  private cachedVoidKey = '';
  private cachedVoidGrad: CanvasGradient | null = null;
  private cachedShrineKey = '';
  private cachedShrineGrad: CanvasGradient | null = null;
  private cachedPlanetKey = '';
  private cachedPlanetGrad: CanvasGradient | null = null;

  public renderBattle(
    ctx: CanvasRenderingContext2D,
    viewportW: number,
    viewportH: number,
    time: number,
    map: MapDef,
    camera: DynamicCamera,
    fighters: FighterEntity[],
    pool: ParticlePool,
    zones: GroundZone[],
    minions: MinionEntity[],
    weather: WeatherType,
    screenFlashAlpha: number,
    screenFlashColor: string,
    quality: GraphicsQuality,
    p2Tag = 'P2',
    platformBrokenTimers: number[] = [],
    vineStates: { angle: number; angularVel?: number }[] = [],
    rageCutin: RageCutinState | null = null,
    raidTelegraphs: RaidTelegraphWarning[] = [],
    raidPillars: RaidPillarEntity[] = [],
    raidMarkedTargetIndex: number | null = null,
    finisherFx: FinisherFxState | null = null,
    showHitboxes = false
  ): void {
    if (viewportW <= 0 || viewportH <= 0 || !Number.isFinite(camera.zoom) || camera.zoom <= 0) {
      return;
    }
    const isPotato = quality === 'potato';
    const isLow = quality === 'low';
    const isMedium = quality === 'medium';
    const isMinimalFx = isPotato || isLow;

    if (this.cachedCtx !== ctx) {
      this.cachedCtx = ctx;
      this.cachedSkyKey = '';
      this.cachedVoidKey = '';
      this.cachedShrineKey = '';
      this.cachedPlanetKey = '';
      this.weatherRenderer.resetCache();
    }

    ctx.save();
    // 1. Sky Background (flat fill in potato mode, cached gradient otherwise)
    if (isPotato) {
      ctx.fillStyle = map.skyBottom;
      ctx.fillRect(0, 0, viewportW, viewportH);
    } else {
      const skyKey = `${viewportH}:${map.skyTop}:${map.skyBottom}`;
      if (this.cachedSkyKey !== skyKey || !this.cachedSkyGrad) {
        const skyGrad = ctx.createLinearGradient(0, 0, 0, viewportH);
        skyGrad.addColorStop(0, map.skyTop);
        skyGrad.addColorStop(1, map.skyBottom);
        this.cachedSkyGrad = skyGrad;
        this.cachedSkyKey = skyKey;
      }
      ctx.fillStyle = this.cachedSkyGrad;
      ctx.fillRect(0, 0, viewportW, viewportH);

      // 2. Parallax Backdrop (skipped in potato and low modes)
      if (!isMinimalFx) {
        this.drawMapParallax(ctx, viewportW, viewportH, time, map, camera);
      }

      // 2b. Gojo Domain Expansion: Lãnh Địa Vô Lượng Không Xứ (Full-map Void)
      const domainGojo = fighters.find((fg) => fg.def.id === 'gojo' && fg.isRageActive && fg.hp > 0);
      if (domainGojo) {
        ctx.save();
        if (isMinimalFx) {
          ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
          ctx.fillRect(0, 0, viewportW, viewportH);
        } else {
          const voidKey = `${viewportW}:${viewportH}`;
          if (this.cachedVoidKey !== voidKey || !this.cachedVoidGrad) {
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
            this.cachedVoidGrad = voidGrad;
            this.cachedVoidKey = voidKey;
          }
          ctx.fillStyle = this.cachedVoidGrad;
          ctx.fillRect(0, 0, viewportW, viewportH);

          const cx = viewportW * 0.5;
          const cy = viewportH * 0.44;
          const maxR = Math.max(viewportW, viewportH) * 0.65;
          const rayStep = isMedium ? 2 : 1;
          for (let i = 0; i < 24; i += rayStep) {
            const ang = (i / 24) * Math.PI * 2 + time * 0.25;
            const inner = 75 + ((time * 90 + i * 29) % 120);
            ctx.strokeStyle = i % 2 === 0 ? 'rgba(192, 132, 252, 0.26)' : 'rgba(56, 189, 248, 0.24)';
            ctx.lineWidth = i % 3 === 0 ? 2.2 : 1.2;
            ctx.beginPath();
            ctx.moveTo(cx + Math.cos(ang) * inner, cy + Math.sin(ang) * inner);
            ctx.lineTo(cx + Math.cos(ang) * maxR, cy + Math.sin(ang) * maxR);
            ctx.stroke();
          }

          ctx.strokeStyle = 'rgba(224, 242, 254, 0.55)';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(cx, cy, Math.max(1, 58 + Math.sin(time * 5) * 4), 0, Math.PI * 2);
          ctx.stroke();

          if (!isMedium) {
            ctx.strokeStyle = 'rgba(168, 85, 247, 0.65)';
            ctx.lineWidth = 2;
            ctx.setLineDash([16, 10]);
            ctx.beginPath();
            ctx.arc(cx, cy, 86, time * 1.6, time * 1.6 + Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([]);
          }
        }

        ctx.font = '800 18px "Barlow Condensed", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(224, 231, 255, 0.72)';
        ctx.fillText('LÃNH ĐỊA: VÔ LƯỢNG KHÔNG XỨ', viewportW * 0.5, Math.max(64, viewportH * 0.14));
        ctx.restore();
      }

      // 2c. Sukuna Domain Expansion: Ngục Ma Phụ Trù Tử (Crimson Malevolent Shrine)
      const domainSukuna = fighters.find((fg) => fg.def.id === 'sukuna' && fg.isRageActive && fg.hp > 0);
      if (domainSukuna) {
        ctx.save();
        if (isMinimalFx) {
          ctx.fillStyle = 'rgba(69, 10, 10, 0.42)';
          ctx.fillRect(0, 0, viewportW, viewportH);
        } else {
          const shrineKey = `${viewportW}:${viewportH}`;
          if (this.cachedShrineKey !== shrineKey || !this.cachedShrineGrad) {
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
            this.cachedShrineGrad = shrineGrad;
            this.cachedShrineKey = shrineKey;
          }
          ctx.fillStyle = this.cachedShrineGrad;
          ctx.fillRect(0, 0, viewportW, viewportH);

          const sx = viewportW * 0.5;
          const sy = viewportH * 0.78;
          const sc = Math.min(viewportW, viewportH) / 620;
          ctx.save();
          ctx.translate(sx, sy);
          ctx.scale(sc, sc);
          ctx.fillStyle = 'rgba(24, 8, 12, 0.65)';
          ctx.strokeStyle = 'rgba(244, 63, 94, 0.45)';
          ctx.lineWidth = 2.5;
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
          ctx.fillRect(-72, -132, 20, 132);
          ctx.fillRect(52, -132, 20, 132);
          ctx.restore();

          const streakCount = isMedium ? 4 : 8;
          for (let i = 0; i < streakCount; i++) {
            const rx = ((i * 193 + time * 140) % viewportW);
            const ry = 80 + ((i * 87) % (viewportH * 0.65));
            ctx.strokeStyle = 'rgba(248, 113, 113, 0.25)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(rx - 22, ry + 14);
            ctx.lineTo(rx + 22, ry - 14);
            ctx.stroke();
          }
        }

        ctx.font = '800 18px "Barlow Condensed", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(254, 202, 202, 0.78)';
        ctx.fillText('LÃNH ĐỊA: NGỤC MA PHỤ TRÙ TỬ', viewportW * 0.5, Math.max(64, viewportH * 0.14));
        ctx.restore();
      }

      // 2d. Megumi Domain Expansion: Chimera Shadow Garden (Liquid Ink Ten Shadows)
      const domainMegumi = fighters.find((fg) => fg.def.id === 'megumi' && fg.isRageActive && fg.hp > 0);
      if (domainMegumi) {
        ctx.save();
        if (isMinimalFx) {
          ctx.fillStyle = 'rgba(2, 6, 23, 0.44)';
          ctx.fillRect(0, 0, viewportW, viewportH);
        } else {
          ctx.fillStyle = 'rgba(2, 6, 23, 0.62)';
          ctx.fillRect(0, 0, viewportW, viewportH);
          // Swirling liquid shadow pool along lower arena
          ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
          ctx.fillRect(0, viewportH * 0.72, viewportW, viewportH * 0.28);
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.32)';
          ctx.lineWidth = 2;
          const waveCount = isMedium ? 3 : 6;
          for (let i = 0; i < waveCount; i++) {
            const waveX = ((i * 230 + time * 85) % (viewportW + 200)) - 100;
            const waveY = viewportH * 0.74 + (i % 3) * 18;
            ctx.beginPath();
            ctx.ellipse(waveX, waveY, 72 + Math.sin(time * 3 + i) * 14, 10, 0, 0, Math.PI * 2);
            ctx.stroke();
          }
          // Shadow ribcage silhouettes rising from darkness
          if (!isMedium) {
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
            ctx.lineWidth = 4;
            const cx = viewportW * 0.5;
            for (let r = -2; r <= 2; r++) {
              if (r === 0) continue;
              ctx.beginPath();
              ctx.moveTo(cx + r * 70, viewportH * 0.76);
              ctx.quadraticCurveTo(cx + r * 115, viewportH * 0.48, cx + r * 42, viewportH * 0.28);
              ctx.stroke();
            }
          }
        }
        ctx.font = '800 18px "Barlow Condensed", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(125, 211, 252, 0.85)';
        ctx.fillText('LÃNH ĐỊA: CHIMERA SHADOW GARDEN', viewportW * 0.5, Math.max(64, viewportH * 0.14));
        ctx.restore();
      }
    }

    // 3. Apply Dynamic Camera Transform
    ctx.save();
    ctx.translate(viewportW * 0.5 + camera.shakeOffsetX, viewportH * 0.5 + camera.shakeOffsetY);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);

    // 4. World Ground & Platforms (and Forest Vines!)
    this.drawWorldStage(ctx, map, time, platformBrokenTimers, isMinimalFx);
    if (map.vines && map.vines.length > 0) {
      this.drawVines(ctx, map, time, vineStates);
    }

    // 5. Blood Stains on Ground & Platforms (skipped in potato & low modes; single layer in medium)
    if (!isMinimalFx && pool.activeStainCount > 0) {
      for (const bs of pool.bloodStains) {
        if (!bs.active) continue;
        const fade = Math.min(1, bs.life / Math.max(0.25, bs.maxLife * 0.35));
        const rx = Math.max(0.5, bs.rx);
        const ry = Math.max(0.5, bs.ry);
        ctx.globalAlpha = 0.72 * fade;
        ctx.fillStyle = '#7F1D1D';
        ctx.beginPath();
        ctx.ellipse(bs.x, bs.y, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        if (!isMedium) {
          ctx.fillStyle = '#B91C1C';
          ctx.beginPath();
          ctx.ellipse(bs.x - rx * 0.18, bs.y - ry * 0.1, Math.max(0.5, rx * 0.55), Math.max(0.5, ry * 0.55), 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    }

    // 6. Ground Zones (Puddles, Ice, Grass, Heal, Mines, Black Holes, Lightning Warnings, Steve 3-Block Tower)
    for (const z of zones) {
      this.drawGroundZone(ctx, z, time);
    }

    // 6b. Boss Telegraphs & Co-op Raid Void Pillars
    if (raidTelegraphs.length > 0) {
      this.drawRaidTelegraphs(ctx, raidTelegraphs, map, time);
    }
    if (raidPillars.length > 0) {
      this.drawRaidPillars(ctx, raidPillars, time);
    }

    // 6c. Minions (Shadow Clones & Brown Minions)
    for (const m of minions) {
      this.drawMinion(ctx, m, time);
    }

    // 7. Fighters
    const isBotMode = p2Tag === 'BOT';
    const isTeamMatch = fighters.length > 2;
    let redSlotNum = 0;
    let blueSlotNum = 0;
    for (const f of fighters) {
      if (finisherFx && isVictimHidden(finisherFx, f.index)) continue; // ảo thuật gia / hư không / thiên đường đã cuốn nạn nhân đi
      let tag: string;
      if (isTeamMatch) {
        const slot = f.team === 0 ? ++redSlotNum : ++blueSlotNum;
        tag = f.playerName ? f.playerName.slice(0, 10) : `${f.team === 0 ? 'R' : 'B'}${slot}`;
      } else {
        tag = f.playerName ? f.playerName.slice(0, 10) : (f.index === 0 ? 'P1' : p2Tag);
      }
      const victimTx = finisherFx ? getVictimTransform(finisherFx, f.index) : null;
      if (victimTx) {
        const pivotX = f.x;
        const pivotY = f.y - f.height * 0.45;
        ctx.save();
        ctx.globalAlpha = victimTx.alpha;
        ctx.translate(pivotX + victimTx.dx, pivotY + victimTx.dy);
        ctx.rotate(victimTx.rotation);
        ctx.scale(victimTx.scale, victimTx.scale);
        ctx.translate(-pivotX, -pivotY);
        this.drawFighter(
          ctx,
          f,
          time,
          tag,
          isBotMode,
          isMinimalFx,
          raidMarkedTargetIndex === f.index,
          isMedium
        );
        if (victimTx.glowColor && victimTx.glowAlpha && victimTx.glowAlpha > 0.02) {
          ctx.globalAlpha = victimTx.glowAlpha * victimTx.alpha;
          ctx.fillStyle = victimTx.glowColor;
          ctx.beginPath();
          ctx.ellipse(pivotX, pivotY, 36, 52, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      } else {
        this.drawFighter(
          ctx,
          f,
          time,
          tag,
          isBotMode,
          isMinimalFx,
          raidMarkedTargetIndex === f.index,
          isMedium
        );
      }
    }

    // 7b. Dr. Strange 9-Illusion Multiverse Sequence & Kashimo 3 Electric Orb Auto-Aim Beams
    for (const f of fighters) {
      if (f.strangeIllusionTimer > 0) {
        this.drawStrangeIllusions(ctx, f, fighters, time, isMinimalFx, isMedium);
      }
      if (f.kashimoOrbTimer > 0 && f.hp > 0) {
        this.drawKashimoOrbBeams(ctx, f, time);
      }
    }

    // 8. Active Beams (Bò Chiến Binh Milk Beam & Banana Guy Milkshake Laser)
    this.activeBeamFighters.length = 0;
    for (const f of fighters) {
      if (f.activeBeam) {
        this.activeBeamFighters.push(f);
        this.drawBeam(ctx, f, time, isMinimalFx);
      }
    }
    if (this.activeBeamFighters.length >= 2) {
      for (let i = 0; i < this.activeBeamFighters.length; i++) {
        for (let j = i + 1; j < this.activeBeamFighters.length; j++) {
          const a = this.activeBeamFighters[i];
          const b = this.activeBeamFighters[j];
          if (!a.activeBeam || !b.activeBeam || a.team === b.team) continue;
          const endAX = a.x + a.activeBeam.dir * (26 + a.activeBeam.length);
          const endBX = b.x + b.activeBeam.dir * (26 + b.activeBeam.length);
          if (a.activeBeam.length < 1370 && b.activeBeam.length < 1370 && Math.abs(endAX - endBX) < 80) {
            const cx = (endAX + endBX) * 0.5;
            const cy = ((a.y - a.height * 0.54) + (b.y - b.height * 0.54)) * 0.5;
            const pulse = 36 + Math.sin(time * 36) * 8;
            ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
            ctx.beginPath();
            ctx.arc(cx, cy, pulse * 1.35, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#FEF08A';
            ctx.beginPath();
            ctx.arc(cx, cy, pulse * 0.8, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#FFFFFF';
            ctx.beginPath();
            ctx.arc(cx, cy, pulse * 0.42, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }

    // 9. Projectiles
    for (const pr of pool.projectiles) {
      if (pr.active) {
        this.drawProjectile(ctx, pr, time, isMinimalFx);
      }
    }

    // 10. Particles (Hit sparks, blood, explosions, slash trails)
    if (pool.activeParticleCount > 0) {
      for (const p of pool.particles) {
        if (!p.active) continue;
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
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.angle);
          ctx.strokeStyle = p.color;
          ctx.lineWidth = Math.max(0.5, 6 * p.alpha);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(0, 0, Math.max(2, p.size), -0.85, 0.85);
          ctx.stroke();
          ctx.restore();
        } else if (p.shape === 'spark') {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(Math.atan2(p.vy, p.vx));
          ctx.fillStyle = p.color;
          const sz = Math.max(1, p.size);
          ctx.fillRect(-sz * 1.5, -sz * 0.35, sz * 3, sz * 0.7);
          ctx.restore();
        } else {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(0.5, p.size), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    }

    // 11. Floating Damage & Status Numbers
    if (pool.activeTextCount > 0) {
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#090D14';
      for (const t of pool.floatingTexts) {
        if (!t.active) continue;
        ctx.globalAlpha = Math.min(1, (t.life / t.maxLife) * 1.6);
        ctx.font = `800 ${Math.round(22 * t.scale)}px "Barlow Condensed", sans-serif`;
        ctx.strokeText(t.text, t.x, t.y);
        ctx.fillStyle = t.color;
        ctx.fillText(t.text, t.x, t.y);
      }
      ctx.globalAlpha = 1;
    }

    // 11b. Hiệu ứng kết liễu (sét / confeti / bươm bướm / ảo thuật gia)
    if (finisherFx) drawFinisherFx(ctx, finisherFx, quality);

    // 11c. Advanced Training Mode Hitbox / Hurtbox Debug Overlay
    if (showHitboxes) {
      drawTrainingDebugOverlay(ctx, fighters, pool.projectiles, map.groundY);
    }

    ctx.restore(); // End world camera transform

    // 12. Screen-Space Weather Particles & Atmospheric Fog/Lighting
    this.drawWeatherOverlay(ctx, viewportW, viewportH, time, weather, quality);

    // 13. Screen Flash (Crit / Rage / Lightning — skipped in potato & low modes, halved in medium)
    if (!isMinimalFx && screenFlashAlpha > 0.01) {
      ctx.fillStyle = screenFlashColor;
      ctx.globalAlpha = Math.min(0.65, screenFlashAlpha * (isMedium ? 0.5 : 1));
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
      const planetKey = `${w}:${h}`;
      if (this.cachedPlanetKey !== planetKey || !this.cachedPlanetGrad) {
        const planetGrad = ctx.createRadialGradient(w * 0.74, h * 0.28, 20, w * 0.74, h * 0.28, 120);
        planetGrad.addColorStop(0, '#6366F1');
        planetGrad.addColorStop(1, '#1E1B4B');
        this.cachedPlanetGrad = planetGrad;
        this.cachedPlanetKey = planetKey;
      }
      ctx.fillStyle = this.cachedPlanetGrad;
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
    } else if (map.theme === 'training') {
      // Clean minimalist combo training room grid + subtle spotlights
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
      ctx.lineWidth = 1;
      const gridStep = 64;
      const offsetX = ((px % gridStep) + gridStep) % gridStep;
      for (let gx = offsetX; gx < w; gx += gridStep) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, h);
        ctx.stroke();
      }
      for (let gy = 0; gy < h; gy += gridStep) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(w, gy);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(56, 189, 248, 0.045)';
      for (let i = 0; i < 3; i++) {
        const sx = w * (0.2 + i * 0.3);
        ctx.beginPath();
        ctx.moveTo(sx - 30, 0);
        ctx.lineTo(sx + 30, 0);
        ctx.lineTo(sx + 150, h * 0.85);
        ctx.lineTo(sx - 150, h * 0.85);
        ctx.closePath();
        ctx.fill();
      }
    } else if (map.theme === 'sky_temple') {
      // Celestial sun halo + drifting clouds & golden temple silhouettes
      ctx.fillStyle = 'rgba(254, 240, 138, 0.2)';
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.24, 92, 0, Math.PI * 2);
      ctx.fill();
      for (let i = 0; i < 7; i++) {
        const cx = ((i * 250 + time * 16 + px * 0.35) % (w + 320)) - 160;
        const cy = h * (0.2 + (i % 3) * 0.14);
        ctx.fillStyle = 'rgba(224, 242, 254, 0.18)';
        ctx.beginPath();
        ctx.ellipse(cx, cy, 90, 26, 0, 0, Math.PI * 2);
        ctx.ellipse(cx - 38, cy + 6, 48, 18, 0, 0, Math.PI * 2);
        ctx.ellipse(cx + 42, cy + 6, 52, 20, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (map.theme === 'cyber_rail') {
      // Futuristic neon skyscrapers & monorail light streaks
      for (let i = 0; i < 12; i++) {
        const bx = ((i * 195 + px * 0.5) % (w + 260)) - 100;
        const bh = 180 + ((i * 61) % 200);
        ctx.fillStyle = i % 2 === 0 ? '#0B132B' : '#111C3A';
        ctx.fillRect(bx, h - bh - 30, 130, bh + 30);
        ctx.fillStyle = 'rgba(34, 211, 238, 0.22)';
        ctx.fillRect(bx + 12, h - bh + 12, 8, bh - 50);
      }
      const railY = h * 0.44;
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.25)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, railY);
      ctx.lineTo(w, railY);
      ctx.stroke();
      const trainX = ((time * 260) % (w + 360)) - 180;
      ctx.fillStyle = 'rgba(56, 189, 248, 0.42)';
      ctx.fillRect(trainX, railY - 12, 130, 10);
    } else if (map.theme === 'void_forge') {
      // Colossal foundry smokestacks & glowing magma vats
      for (let i = 0; i < 8; i++) {
        const fx = ((i * 230 + px * 0.4) % (w + 260)) - 80;
        ctx.fillStyle = '#22101B';
        ctx.fillRect(fx, h * 0.16, 74, h * 0.84);
        ctx.fillStyle = `rgba(249, 115, 22, ${0.18 + Math.sin(time * 4 + i) * 0.08})`;
        ctx.fillRect(fx + 14, h * 0.48, 46, 16);
      }
      ctx.fillStyle = 'rgba(244, 63, 94, 0.18)';
      ctx.fillRect(0, h * 0.78, w, h * 0.22);
    }

    ctx.restore();
  }

  private drawWorldStage(
    ctx: CanvasRenderingContext2D,
    map: MapDef,
    time: number,
    platformBrokenTimers: number[] = [],
    isPotato = false
  ): void {
    drawWorldStageSystem(ctx, map, time, platformBrokenTimers, isPotato);
  }

  private drawVines(
    ctx: CanvasRenderingContext2D,
    map: MapDef,
    time: number,
    vineStates: { angle: number; angularVel?: number }[]
  ): void {
    drawVinesSystem(ctx, map, time, vineStates);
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
      // Gojo Blue: swirling azure/cyan gravity orb (concentric fast fills)
      ctx.fillStyle = 'rgba(2, 132, 199, 0.24)';
      ctx.beginPath();
      ctx.arc(z.x, z.y, z.radius * 0.48, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(56, 189, 248, 0.48)';
      ctx.beginPath();
      ctx.arc(z.x, z.y, z.radius * 0.3, 0, Math.PI * 2);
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
    } else if (z.kind === 'banana_peel') {
      // Splayed yellow banana peel stun trap
      ctx.translate(z.x, z.y - 3);
      ctx.strokeStyle = '#713F12';
      ctx.lineWidth = 2;
      // 3 splayed petals on ground
      for (const petal of [-1, 0, 1]) {
        ctx.fillStyle = petal === 0 ? '#FEF08A' : '#FACC15';
        ctx.beginPath();
        ctx.moveTo(0, -10);
        ctx.quadraticCurveTo(petal * 18, -8, petal * 22, 4);
        ctx.quadraticCurveTo(petal * 10, 6, 0, -2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      // Stem knob
      ctx.fillStyle = '#78350F';
      ctx.fillRect(-3, -15, 6, 6);
    } else if (z.kind === 'jacob_ladder') {
      // Hana C1 / Rage C3: Vertical Golden Beam + Mini Angels flying around!
      const fade = Math.min(1, z.life / Math.max(0.01, z.maxLife * 0.25));
      const pulse = 1 + Math.sin(time * 18) * 0.08;
      const beamHalfW = z.radius * 0.72 * pulse;
      ctx.globalAlpha = fade;

      // Outer golden radiance beam from sky to ground
      ctx.fillStyle = z.isUltimate ? 'rgba(250, 204, 21, 0.28)' : 'rgba(254, 240, 138, 0.22)';
      ctx.fillRect(z.x - beamHalfW * 1.35, z.y - 1200, beamHalfW * 2.7, 1200);

      // Middle sacred gold pillar
      ctx.fillStyle = z.isUltimate ? 'rgba(250, 204, 21, 0.56)' : 'rgba(253, 224, 71, 0.45)';
      ctx.fillRect(z.x - beamHalfW, z.y - 1200, beamHalfW * 2, 1200);

      // White-hot vertical core
      ctx.fillStyle = 'rgba(255, 255, 255, 0.86)';
      ctx.fillRect(z.x - beamHalfW * 0.34, z.y - 1200, beamHalfW * 0.68, 1200);

      // Base sacred halo rings
      ctx.strokeStyle = '#FEF08A';
      ctx.lineWidth = z.isUltimate ? 4 : 2.5;
      ctx.beginPath();
      ctx.ellipse(z.x, z.y - 4, z.radius * 1.15 * pulse, 16, 0, 0, Math.PI * 2);
      ctx.stroke();
      if (z.isUltimate) {
        ctx.strokeStyle = '#FACC15';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(z.x, z.y - 12, z.radius * 0.78, 11, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Mini Angels flying spirally around the vertical beam
      const angelCount = z.isUltimate ? 6 : 4;
      for (let a = 0; a < angelCount; a++) {
        const ang = time * 3.8 + (a * Math.PI * 2) / angelCount;
        const ax = z.x + Math.cos(ang) * (z.radius * 0.92);
        const ay = z.y - 48 - ((a * 72 + time * 48) % 280);
        const wingFlap = Math.sin(time * 22 + a * 1.7) * 5;
        ctx.save();
        ctx.translate(ax, ay);
        // Tiny golden halo
        ctx.strokeStyle = '#FDE047';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(0, -14, 5, 1.8, 0, 0, Math.PI * 2);
        ctx.stroke();
        // Tiny feathered wings
        ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
        ctx.beginPath();
        ctx.moveTo(-2, -3);
        ctx.quadraticCurveTo(-15, -12 + wingFlap, -12, 3);
        ctx.lineTo(-2, 2);
        ctx.moveTo(2, -3);
        ctx.quadraticCurveTo(15, -12 + wingFlap, 12, 3);
        ctx.lineTo(2, 2);
        ctx.fill();
        // Tiny robe & head
        ctx.fillStyle = '#FEF9C3';
        ctx.beginPath();
        ctx.arc(0, -8, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.moveTo(-4, -3);
        ctx.lineTo(4, -3);
        ctx.lineTo(6, 9);
        ctx.lineTo(-6, 9);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    } else if (z.kind === 'hana_heal_aura') {
      // Hana Rage C2: Healing circle centered around Hana (20 HP/s)
      const pulse = 1 + Math.sin(time * 8) * 0.05;
      ctx.fillStyle = 'rgba(16, 185, 129, 0.14)';
      ctx.beginPath();
      ctx.arc(z.x, z.y, z.radius * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#34D399';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(z.x, z.y, z.radius * pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#FEF08A';
      ctx.lineWidth = 2;
      ctx.setLineDash([10, 8]);
      ctx.beginPath();
      ctx.arc(z.x, z.y, z.radius * 0.82, time * 2.8, time * 2.8 + Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      // Floating emerald '+' heal glyphs
      ctx.fillStyle = '#6EE7B7';
      for (let h = 0; h < 4; h++) {
        const ang = time * 2.2 + (h * Math.PI) / 2;
        const hx = z.x + Math.cos(ang) * (z.radius * 0.65);
        const hy = z.y + Math.sin(ang) * (z.radius * 0.45) - ((time * 28 + h * 14) % 24);
        ctx.fillRect(hx - 5, hy - 1.5, 10, 3);
        ctx.fillRect(hx - 1.5, hy - 5, 3, 10);
      }
    } else if (z.kind === 'lightning_bolt_strike') {
      // Kashimo instant / storm sky-to-ground jagged lightning bolt
      const alpha = Math.max(0, z.life / Math.max(0.01, z.maxLife));
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 14;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(z.x, z.y - 1200);
      for (let s = 1; s <= 15; s++) {
        const py = z.y - 1200 + s * 80;
        const px = s === 15 ? z.x : z.x + Math.sin(time * 65 + s * 2.7 + z.x) * 26;
        ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.strokeStyle = '#FEF08A';
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(z.x, z.y - 4, z.radius * (1.2 - alpha * 0.35), 14, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    } else if (z.kind === 'uraume_frost_mist') {
      // Uraume C1: Frost Mist wave (+ Ultimate larger mist)
      const fade = Math.min(1, z.life / Math.max(0.01, z.maxLife * 0.3));
      const pulse = 1 + Math.sin(time * 12) * 0.06;
      ctx.globalAlpha = fade;
      ctx.fillStyle = z.isUltimate ? 'rgba(56, 189, 248, 0.32)' : 'rgba(186, 230, 253, 0.34)';
      ctx.beginPath();
      ctx.arc(z.x, z.y, z.radius * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(224, 242, 254, 0.48)';
      ctx.beginPath();
      ctx.arc(z.x - z.radius * 0.25, z.y - z.radius * 0.14, z.radius * 0.56, 0, Math.PI * 2);
      ctx.arc(z.x + z.radius * 0.28, z.y + z.radius * 0.12, z.radius * 0.48, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = z.isUltimate ? '#38BDF8' : '#E0F2FE';
      ctx.lineWidth = z.isUltimate ? 3.5 : 2;
      ctx.beginPath();
      ctx.arc(z.x, z.y, z.radius * pulse, 0, Math.PI * 2);
      ctx.stroke();
      // Orbiting frost diamond shards inside mist
      const shardCount = z.isUltimate ? 6 : 4;
      for (let s = 0; s < shardCount; s++) {
        const ang = time * 5 + (s * Math.PI * 2) / shardCount;
        const sx = z.x + Math.cos(ang) * z.radius * 0.62;
        const sy = z.y + Math.sin(ang) * z.radius * 0.46;
        ctx.fillStyle = s % 2 === 0 ? '#FFFFFF' : '#7DD3FC';
        ctx.beginPath();
        ctx.moveTo(sx, sy - 9);
        ctx.lineTo(sx + 6, sy);
        ctx.lineTo(sx, sy + 9);
        ctx.lineTo(sx - 6, sy);
        ctx.closePath();
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    } else if (z.kind === 'boss_blessing_orb') {
      // Ngọc Chiến Thần: floating golden-cyan blessing crystal in Boss arenas
      const bob = Math.sin(time * 4.5) * 6;
      const pulse = 1 + Math.sin(time * 7) * 0.1;
      const cy = z.y + bob;
      ctx.fillStyle = 'rgba(250, 204, 21, 0.18)';
      ctx.beginPath();
      ctx.arc(z.x, cy, z.radius * 0.92 * pulse, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(z.x, cy, z.radius * 0.72, time * 2.4, time * 2.4 + Math.PI * 1.45);
      ctx.stroke();

      // Golden crystal core
      ctx.fillStyle = '#FACC15';
      ctx.strokeStyle = '#FEF9C3';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(z.x, cy - 18);
      ctx.lineTo(z.x + 13, cy);
      ctx.lineTo(z.x, cy + 18);
      ctx.lineTo(z.x - 13, cy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(z.x - 2, cy - 4, 3.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = '700 11px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#FEF08A';
      ctx.fillText('NGỌC CHIẾN THẦN', z.x, cy - 26);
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
      // Tower wave armored monster tinted by m.color
      const primary = isHit ? '#FFFFFF' : m.color || '#EF4444';
      ctx.globalAlpha = isHit ? 0.98 : 0.92;
      ctx.fillStyle = primary;
      ctx.strokeStyle = isHit ? '#FEF08A' : '#0F172A';
      ctx.lineWidth = 2.5;
      // Armored torso
      ctx.beginPath();
      ctx.roundRect(-16, -54 + bob, 32, 42, 8);
      ctx.fill();
      ctx.stroke();
      // Horned helmet / head
      ctx.fillStyle = isHit ? '#FFFFFF' : '#1E293B';
      ctx.beginPath();
      ctx.arc(0, -64 + bob, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = primary;
      ctx.beginPath();
      ctx.moveTo(-10, -72 + bob);
      ctx.lineTo(-16, -84 + bob);
      ctx.lineTo(-4, -75 + bob);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(10, -72 + bob);
      ctx.lineTo(16, -84 + bob);
      ctx.lineTo(4, -75 + bob);
      ctx.closePath();
      ctx.fill();
      // Glowing visor eyes
      ctx.fillStyle = isHit ? '#EF4444' : '#FACC15';
      ctx.fillRect(2, -67 + bob, 9, 4);
      // Heavy gauntlet / axe arm
      ctx.fillStyle = '#CBD5E1';
      ctx.fillRect(12, -42 + bob, 16, 7);
      ctx.fillStyle = primary;
      ctx.fillRect(24, -48 + bob, 8, 19);
      // Boots
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(-12, -12, 9, 12);
      ctx.fillRect(3, -12, 9, 12);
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
    ctx.fillStyle = m.kind === 'shadow_clone' ? '#A855F7' : m.color || '#F59E0B';
    ctx.fillRect(-16, -88, 32 * hpRatio, 4);

    ctx.restore();
  }

  private drawBeam(ctx: CanvasRenderingContext2D, f: FighterEntity, time: number, isPotato = false): void {
    const beam = f.activeBeam;
    if (!beam) return;
    ctx.save();
    const startY = f.y - f.height * 0.54;
    const flicker = isPotato ? 1 : 1 + Math.sin(time * 45) * 0.14;
    const thick = beam.thickness * flicker;
    const isMilkshake = beam.skillId === 'banana_milkshake_laser';
    const isBinhRedLaser = beam.skillId.startsWith('binh_');
    const isRyuRageBeam = beam.skillId === 'ryu_rage_beam';

    const outerColor = isMilkshake
      ? 'rgba(250, 204, 21, 0.7)'
      : isBinhRedLaser
        ? 'rgba(239, 68, 68, 0.74)'
        : isRyuRageBeam
          ? 'rgba(236, 72, 153, 0.75)'
          : f.isRageActive
            ? '#38BDF8'
            : 'rgba(241, 245, 249, 0.55)';
    const midColor = isMilkshake
      ? '#FEF08A'
      : isBinhRedLaser
        ? '#FCA5A5'
        : isRyuRageBeam
          ? '#F9A8D4'
          : '#FFFFFF';
    const coreColor = isMilkshake ? '#FFFBEB' : '#FFFFFF';

    const strokeSegment = (x1: number, y1: number, x2: number, y2: number) => {
      if (isPotato) {
        ctx.strokeStyle = isMilkshake ? '#FACC15' : isBinhRedLaser ? '#EF4444' : isRyuRageBeam ? '#EC4899' : '#38BDF8';
        ctx.lineWidth = Math.max(4, thick);
        ctx.lineCap = 'butt';
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        return;
      }

      ctx.strokeStyle = outerColor;
      ctx.lineWidth = thick * 1.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      ctx.strokeStyle = midColor;
      ctx.lineWidth = thick * 0.72;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      if (isMilkshake || isBinhRedLaser || isRyuRageBeam) {
        ctx.strokeStyle = coreColor;
        ctx.lineWidth = thick * 0.34;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
    };

    if (beam.mode === 'both') {
      strokeSegment(f.x - 20, startY, f.x - 20 - beam.length, startY);
      strokeSegment(f.x + 20, startY, f.x + 20 + beam.length, startY);
    } else if (beam.mode === 'aimed') {
      const ang = beam.aimAngle ?? (beam.dir >= 0 ? 0.45 : Math.PI - 0.45);
      const sx = f.x + Math.cos(ang) * 20;
      const sy = startY + Math.sin(ang) * 20;
      const ex = f.x + Math.cos(ang) * beam.length;
      const ey = startY + Math.sin(ang) * beam.length;
      strokeSegment(sx, sy, ex, ey);
    } else {
      const startX = f.x + beam.dir * 26;
      const endX = startX + beam.dir * beam.length;
      strokeSegment(startX, startY, endX, startY);
    }

    ctx.restore();
  }

  private drawProjectile(
    ctx: CanvasRenderingContext2D,
    pr: Projectile,
    time: number,
    isPotato = false
  ): void {
    ctx.save();
    ctx.translate(pr.x, pr.y);
    ctx.rotate(pr.angle);
    if (isPotato && pr.kind === 'lightning_bolt') {
      ctx.strokeStyle = '#FEF08A';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-20, 0);
      ctx.lineTo(20, 0);
      ctx.stroke();
      ctx.restore();
      return;
    }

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
      // Sure-hit crackling cyan-gold lightning spear
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.55)';
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-22, -2);
      ctx.lineTo(-6, 5);
      ctx.lineTo(6, -5);
      ctx.lineTo(22, 0);
      ctx.stroke();
      ctx.strokeStyle = '#FEF08A';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(-20, -2);
      ctx.lineTo(-6, 5);
      ctx.lineTo(6, -5);
      ctx.lineTo(22, 0);
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(18, 0, 4.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (pr.kind === 'sword_wave') {
      ctx.strokeStyle = pr.color;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(-10, 0, pr.radius * 1.3, -1.1, 1.1);
      ctx.stroke();
    } else if (pr.kind === 'ryu_granite_beam') {
      const len = pr.radius * 3.1;
      ctx.fillStyle = 'rgba(236, 72, 153, 0.45)';
      ctx.beginPath();
      ctx.ellipse(0, 0, len * 1.15, pr.radius * 1.05, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = pr.color;
      ctx.beginPath();
      ctx.ellipse(0, 0, len * 0.92, pr.radius * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(len * 0.12, 0, len * 0.65, pr.radius * 0.32, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (pr.kind === 'hakari_steel_ball') {
      ctx.rotate(pr.angle || time * 20);
      const r = pr.radius;
      // Motion glint ring
      ctx.strokeStyle = 'rgba(134, 239, 172, 0.72)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.28, 0, Math.PI * 2);
      ctx.stroke();
      // Metallic steel sphere body
      const grad = ctx.createRadialGradient(-r * 0.35, -r * 0.35, r * 0.12, 0, 0, r);
      grad.addColorStop(0, '#F8FAFC');
      grad.addColorStop(0.45, '#94A3B8');
      grad.addColorStop(1, '#334155');
      ctx.fillStyle = grad;
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Subtle light-green pachinko seam glint
      ctx.strokeStyle = '#4ADE80';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.65, -0.7, 0.7);
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-r * 0.3, -r * 0.32, Math.max(1.5, r * 0.24), 0, Math.PI * 2);
      ctx.fill();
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
      ctx.fillStyle = 'rgba(220, 38, 38, 0.32)';
      ctx.beginPath();
      ctx.arc(0, 0, pr.radius * 1.85, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#DC2626';
      ctx.beginPath();
      ctx.arc(0, 0, pr.radius * 1.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FCA5A5';
      ctx.beginPath();
      ctx.arc(0, 0, pr.radius * 0.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FECACA';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, pr.radius * (0.9 + Math.sin(time * 24) * 0.12), 0, Math.PI * 2);
      ctx.stroke();
    } else if (pr.kind === 'gojo_purple') {
      // Gojo Hollow Purple (Hư Thức Tử): colossal void annihilation orb
      ctx.fillStyle = 'rgba(168, 85, 247, 0.28)';
      ctx.beginPath();
      ctx.arc(0, 0, pr.radius * 1.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#7E22CE';
      ctx.beginPath();
      ctx.arc(0, 0, pr.radius * 1.05, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1E0538';
      ctx.beginPath();
      ctx.arc(0, 0, pr.radius * 0.55, 0, Math.PI * 2);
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
      ctx.fillStyle = 'rgba(249, 115, 22, 0.34)';
      ctx.beginPath();
      ctx.arc(0, 0, pr.radius * 1.48, 0, Math.PI * 2);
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
      ctx.fillStyle = 'rgba(220, 38, 38, 0.36)';
      ctx.beginPath();
      ctx.arc(0, 0, pr.radius * 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#EA580C';
      ctx.beginPath();
      ctx.arc(0, 0, pr.radius * 1.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FEF08A';
      ctx.beginPath();
      ctx.arc(0, 0, pr.radius * 0.55, 0, Math.PI * 2);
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
      ctx.fillStyle = 'rgba(250, 204, 21, 0.24)';
      ctx.beginPath();
      ctx.arc(0, 0, pr.radius * 1.5, 0, Math.PI * 2);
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
    } else if (pr.kind === 'megumi_elephant') {
      // Mãn Tượng (Max Elephant): colossal falling shadow elephant!
      const dir = pr.vx >= 0 ? 1 : -1;
      ctx.scale(dir, 1);
      // Impact shadow aura
      ctx.fillStyle = 'rgba(56, 189, 248, 0.24)';
      ctx.beginPath();
      ctx.arc(0, 0, pr.radius * 1.32, 0, Math.PI * 2);
      ctx.fill();
      // Large ears
      ctx.fillStyle = '#0F172A';
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(-24, -10, 22, 30, -0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Massive elephant torso & head
      ctx.fillStyle = '#1E293B';
      ctx.beginPath();
      ctx.ellipse(-2, -6, 36, 32, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Trunk curled downward + white/cyan tusks
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 12;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(26, -6);
      ctx.quadraticCurveTo(46, 12, 34, 34);
      ctx.stroke();
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#E0F2FE';
      ctx.beginPath();
      ctx.moveTo(22, 8);
      ctx.quadraticCurveTo(40, 14, 46, 2);
      ctx.lineTo(36, 16);
      ctx.closePath();
      ctx.fill();
      // Glowing cyan eye
      ctx.fillStyle = '#38BDF8';
      ctx.beginPath();
      ctx.arc(18, -14, 4, 0, Math.PI * 2);
      ctx.fill();
    } else if (pr.kind === 'megumi_serpent') {
      // Đại Xà (Great Serpent): sleek lunging shadow snake with fanged jaws!
      const dir = pr.vx >= 0 ? 1 : -1;
      ctx.scale(dir, 1);
      // Coiled shadow tail trailing behind
      ctx.strokeStyle = '#064E3B';
      ctx.lineWidth = 16;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-48, Math.sin(time * 20) * 8);
      ctx.quadraticCurveTo(-22, -12, 6, 0);
      ctx.stroke();
      ctx.strokeStyle = '#10B981';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      // Upper & lower fanged jaws
      ctx.fillStyle = '#0F172A';
      ctx.strokeStyle = '#34D399';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(2, -12);
      ctx.lineTo(34, -18);
      ctx.lineTo(24, -2);
      ctx.lineTo(34, 14);
      ctx.lineTo(2, 10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Sharp fangs & glowing emerald eye
      ctx.fillStyle = '#ECFDF5';
      ctx.beginPath();
      ctx.moveTo(24, -13);
      ctx.lineTo(28, -4);
      ctx.lineTo(21, -8);
      ctx.moveTo(24, 10);
      ctx.lineTo(28, 1);
      ctx.lineTo(21, 5);
      ctx.fill();
      ctx.fillStyle = '#34D399';
      ctx.beginPath();
      ctx.arc(14, -7, 3.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (pr.kind === 'megumi_ox') {
      // Oán Ngưu (Piercing Ox): raging shadow bull charging in a straight line (aura grows with distance!)
      const dir = pr.vx >= 0 ? 1 : -1;
      const distTraveled = Math.abs(pr.x - (pr.originX ?? pr.x));
      const powerRatio = Math.min(1, distTraveled / 550);
      ctx.scale(dir, 1);
      // Crimson-shadow speed aura that scales with travel distance
      ctx.fillStyle = `rgba(244, 63, 94, ${0.18 + powerRatio * 0.28})`;
      ctx.beginPath();
      ctx.ellipse(-4, 0, pr.radius * (1.2 + powerRatio * 0.5), pr.radius * 0.95, 0, 0, Math.PI * 2);
      ctx.fill();
      // Muscular shadow bull body
      ctx.fillStyle = '#0F172A';
      ctx.strokeStyle = powerRatio > 0.35 ? '#F43F5E' : '#38BDF8';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.ellipse(-4, 2, 28, 20, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Lowered charging bull head & giant curved horns
      ctx.fillStyle = '#1E293B';
      ctx.beginPath();
      ctx.arc(22, 0, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FDE047';
      ctx.beginPath();
      ctx.moveTo(20, -10);
      ctx.quadraticCurveTo(38, -24, 44, -8);
      ctx.quadraticCurveTo(32, -12, 24, -4);
      ctx.closePath();
      ctx.fill();
      // Glowing red eye
      ctx.fillStyle = '#F43F5E';
      ctx.beginPath();
      ctx.arc(26, -3, 3.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (pr.kind === 'food_proj') {
      // Burger / Drumstick food projectile
      ctx.rotate(time * 12);
      ctx.fillStyle = '#D97706';
      ctx.beginPath();
      ctx.arc(0, -3, pr.radius * 0.75, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#22C55E';
      ctx.fillRect(-pr.radius * 0.78, -3, pr.radius * 1.56, 3);
      ctx.fillStyle = '#78350F';
      ctx.fillRect(-pr.radius * 0.72, 0, pr.radius * 1.44, 4);
      ctx.fillStyle = '#F59E0B';
      ctx.beginPath();
      ctx.roundRect(-pr.radius * 0.75, 4, pr.radius * 1.5, 4, 2);
      ctx.fill();
      ctx.strokeStyle = '#FEF3C7';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, pr.radius * 0.85, 0, Math.PI * 2);
      ctx.stroke();
    } else if (pr.kind === 'fart_cloud') {
      // Toxic green swirling fart cloud
      const pulse = 1 + Math.sin(time * 14) * 0.14;
      ctx.globalAlpha = 0.76;
      ctx.fillStyle = '#4D7C0F';
      ctx.beginPath();
      ctx.arc(-5, 2, pr.radius * 0.75 * pulse, 0, Math.PI * 2);
      ctx.arc(6, -4, pr.radius * 0.65 * pulse, 0, Math.PI * 2);
      ctx.arc(0, 5, pr.radius * 0.7 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#A3E635';
      ctx.beginPath();
      ctx.arc(2, 0, pr.radius * 0.45 * pulse, 0, Math.PI * 2);
      ctx.fill();
    } else if (pr.kind === 'goat_kid') {
      // Charging baby mountain goat
      const dir = pr.vx >= 0 ? 1 : -1;
      ctx.scale(dir, 1);
      ctx.fillStyle = '#E2E8F0';
      ctx.beginPath();
      ctx.roundRect(-14, -10, 24, 15, 6);
      ctx.fill();
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      // Legs
      ctx.fillStyle = '#334155';
      ctx.fillRect(-10, 5, 4, 6);
      ctx.fillRect(4, 5, 4, 6);
      // Head & tiny horns
      ctx.fillStyle = '#F8FAFC';
      ctx.beginPath();
      ctx.arc(12, -8, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(10, -14);
      ctx.quadraticCurveTo(6, -22, 2, -19);
      ctx.stroke();
      ctx.fillStyle = '#10B981';
      ctx.beginPath();
      ctx.arc(15, -9, 2, 0, Math.PI * 2);
      ctx.fill();
    } else if (pr.kind === 'mouth_wave') {
      // Võ Mồm golden sonic wave ring
      const dir = pr.vx >= 0 ? 1 : -1;
      ctx.scale(dir, 1);
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(-4, 0, pr.radius * 0.9, -Math.PI * 0.45, Math.PI * 0.45);
      ctx.stroke();
      ctx.strokeStyle = '#FEF08A';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(4, 0, pr.radius * 0.55, -Math.PI * 0.4, Math.PI * 0.4);
      ctx.stroke();
    } else if (pr.kind === 'shockwave') {
      // Sweeping ground slam shockwave crescent
      const dir = pr.vx >= 0 ? 1 : -1;
      ctx.scale(dir, 1);
      ctx.fillStyle = pr.color;
      ctx.globalAlpha = 0.72;
      ctx.beginPath();
      ctx.moveTo(-pr.radius * 0.9, 12);
      ctx.quadraticCurveTo(pr.radius * 0.25, -pr.radius * 1.1, pr.radius * 0.95, 12);
      ctx.quadraticCurveTo(pr.radius * 0.1, -pr.radius * 0.25, -pr.radius * 0.9, 12);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#FEF3C7';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    } else if (pr.kind === 'banana_proj') {
      // Spinning curved banana fruit projectile
      ctx.rotate(time * 18);
      ctx.fillStyle = '#FACC15';
      ctx.strokeStyle = '#713F12';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-14, -7);
      ctx.quadraticCurveTo(0, -17, 15, -5);
      ctx.quadraticCurveTo(3, -3, -14, -7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Brown banana tips
      ctx.fillStyle = '#78350F';
      ctx.fillRect(-15, -8, 3, 3);
      ctx.fillRect(13, -6, 3, 3);
    } else if (pr.kind === 'banana_splat') {
      // Scattered banana chunk on C2 ball explosion
      ctx.rotate(time * 14);
      ctx.fillStyle = '#FEF08A';
      ctx.strokeStyle = '#CA8A04';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, pr.radius * 0.9, pr.radius * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (pr.kind === 'binh_sleep_wave') {
      // Hypnotic purple-crimson sleep crescent wave (Sleep without healing)
      const dir = pr.vx >= 0 ? 1 : -1;
      ctx.scale(dir, 1);
      ctx.strokeStyle = '#C084FC';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(-6, 0, pr.radius * 0.92, -Math.PI * 0.45, Math.PI * 0.45);
      ctx.stroke();
      ctx.strokeStyle = '#F43F5E';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.arc(4, 0, pr.radius * 0.62, -Math.PI * 0.38, Math.PI * 0.38);
      ctx.stroke();
      ctx.fillStyle = 'rgba(168, 85, 247, 0.28)';
      ctx.beginPath();
      ctx.arc(0, 0, pr.radius * 0.72, 0, Math.PI * 2);
      ctx.fill();
    } else if (pr.kind === 'ice_spike') {
      // Uraume C2 / Rage C2: Jagged flying crystalline ice spike
      ctx.rotate(pr.angle || 0);
      ctx.fillStyle = '#E0F2FE';
      ctx.strokeStyle = '#0284C7';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(pr.radius * 1.45, 0);
      ctx.lineTo(-pr.radius * 0.35, -pr.radius * 0.56);
      ctx.lineTo(-pr.radius * 1.15, 0);
      ctx.lineTo(-pr.radius * 0.35, pr.radius * 0.56);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#38BDF8';
      ctx.beginPath();
      ctx.moveTo(pr.radius * 1.0, 0);
      ctx.lineTo(-pr.radius * 0.2, -pr.radius * 0.25);
      ctx.lineTo(-pr.radius * 0.65, 0);
      ctx.lineTo(-pr.radius * 0.2, pr.radius * 0.25);
      ctx.closePath();
      ctx.fill();
    } else if (pr.kind === 'ice_meteor') {
      // Uraume Rage C3: Colossal Ice Meteor crashing down
      ctx.fillStyle = 'rgba(56, 189, 248, 0.28)';
      ctx.beginPath();
      ctx.arc(0, 0, pr.radius * 1.38, 0, Math.PI * 2);
      ctx.fill();
      ctx.rotate(time * 4.5);
      ctx.fillStyle = '#BAE6FD';
      ctx.strokeStyle = '#0369A1';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        const r = i % 2 === 0 ? pr.radius * 1.16 : pr.radius * 0.84;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(0, 0, pr.radius * 0.45, 0, Math.PI * 2);
      ctx.fill();
    } else if (pr.kind === 'electric_tiger') {
      // Kashimo Rage C2: Crackling Electric Tiger breathing electric fire
      const dir = pr.vx >= 0 ? 1 : -1;
      ctx.scale(dir, 1);
      // Thunder aura
      ctx.fillStyle = 'rgba(250, 204, 21, 0.22)';
      ctx.beginPath();
      ctx.ellipse(0, 0, pr.radius * 1.45, pr.radius * 1.05, 0, 0, Math.PI * 2);
      ctx.fill();
      // Jagged lightning tail
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-24, -4);
      ctx.lineTo(-38, -14 + Math.sin(time * 24) * 5);
      ctx.lineTo(-48, -4);
      ctx.stroke();
      // Muscular tiger torso
      ctx.fillStyle = '#FACC15';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(-4, 2, 24, 15, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Dark electric tiger stripes
      ctx.strokeStyle = '#0284C7';
      ctx.lineWidth = 3;
      for (let s = -12; s <= 6; s += 9) {
        ctx.beginPath();
        ctx.moveTo(s, -9);
        ctx.lineTo(s - 3, 6);
        ctx.stroke();
      }
      // Tiger head, ears & roaring jaws
      ctx.fillStyle = '#FDE047';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(20, -4, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Glowing cyan eye & crackling fangs
      ctx.fillStyle = '#22D3EE';
      ctx.beginPath();
      ctx.arc(24, -8, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(26, -1);
      ctx.lineTo(32, 3);
      ctx.lineTo(25, 4);
      ctx.closePath();
      ctx.fill();
    } else if (pr.kind === 'electric_fire') {
      // Electric Tiger breath projectile
      ctx.rotate(pr.angle || 0);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
      ctx.beginPath();
      ctx.arc(0, 0, pr.radius * 1.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.moveTo(pr.radius * 1.2, 0);
      ctx.quadraticCurveTo(0, -pr.radius * 0.9, -pr.radius * 1.1, 0);
      ctx.quadraticCurveTo(0, pr.radius * 0.9, pr.radius * 1.2, 0);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(2, 0, pr.radius * 0.42, 0, Math.PI * 2);
      ctx.fill();
    } else if (pr.kind === 'tanjiro_water_dragon') {
      // Serpentine undulating water dragon (Long Hải)
      const dir = pr.vx >= 0 ? 1 : -1;
      ctx.scale(dir, 1);
      for (let seg = 6; seg >= 0; seg--) {
        const sx = -seg * 15;
        const sy = Math.sin((pr.wavePhase ?? time * 9) - seg * 0.7) * 14;
        const sr = Math.max(7, pr.radius * (0.9 - seg * 0.08));
        ctx.fillStyle = seg % 2 === 0 ? 'rgba(14, 165, 233, 0.85)' : 'rgba(56, 189, 248, 0.9)';
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#E0F2FE';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
      // Dragon head + horns + cyan eye
      ctx.fillStyle = '#0284C7';
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(24, 0);
      ctx.lineTo(0, -16);
      ctx.lineTo(-10, -24);
      ctx.lineTo(-4, -10);
      ctx.lineTo(-8, 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(10, -4, 3.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (pr.kind === 'tanjiro_fire_dragon') {
      // Hinokami blazing auto-aim fire dragon (Luyện Ngục)
      ctx.rotate(pr.angle || 0);
      for (let seg = 6; seg >= 0; seg--) {
        const sx = -seg * 16;
        const sy = Math.sin(time * 18 - seg * 0.8) * 11;
        const sr = Math.max(8, pr.radius * (0.95 - seg * 0.08));
        ctx.fillStyle = seg % 2 === 0 ? 'rgba(249, 115, 22, 0.9)' : 'rgba(250, 204, 21, 0.85)';
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.fill();
      }
      // Roaring fire dragon jaws
      ctx.fillStyle = '#DC2626';
      ctx.strokeStyle = '#FEF08A';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(32, -2);
      ctx.lineTo(2, -20);
      ctx.lineTo(-12, -28);
      ctx.lineTo(-6, -12);
      ctx.lineTo(-8, 15);
      ctx.lineTo(26, 8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(12, -5, 4, 0, Math.PI * 2);
      ctx.fill();
    } else if (pr.kind === 'chou_crescent') {
      // Pure white crescent slash + orbital spinning mini crescent moons flying alongside
      ctx.rotate(pr.angle || 0);
      const r = pr.radius;
      // Glowing white outer crescent
      ctx.fillStyle = 'rgba(248, 250, 252, 0.28)';
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.25, -Math.PI * 0.58, Math.PI * 0.58);
      ctx.arc(-r * 0.45, 0, r * 1.0, Math.PI * 0.48, -Math.PI * 0.48, true);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(4, 0, r, -Math.PI * 0.55, Math.PI * 0.55);
      ctx.arc(-r * 0.35, 0, r * 0.85, Math.PI * 0.45, -Math.PI * 0.45, true);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Mini crescent rings flying on the slash
      const miniCount = pr.miniMoonCount || 3;
      const spin = (pr.wavePhase ?? time * 8);
      for (let m = 0; m < miniCount; m++) {
        const ma = spin + (m / miniCount) * Math.PI * 2;
        const mx = Math.cos(ma) * (r * 0.85);
        const my = Math.sin(ma) * (r * 1.05);
        ctx.save();
        ctx.translate(mx, my);
        ctx.rotate(ma * 1.5);
        ctx.strokeStyle = m % 2 === 0 ? '#FFFFFF' : '#FEF08A';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(4, r * 0.26), -Math.PI * 0.65, Math.PI * 0.65);
        ctx.stroke();
        ctx.restore();
      }
    } else if (pr.kind === 'chou_mini_moon') {
      ctx.rotate(pr.angle || 0);
      const r = pr.radius;
      ctx.fillStyle = pr.color || '#F8FAFC';
      ctx.beginPath();
      ctx.arc(2, 0, r, -Math.PI * 0.6, Math.PI * 0.6);
      ctx.arc(-r * 0.3, 0, r * 0.78, Math.PI * 0.48, -Math.PI * 0.48, true);
      ctx.closePath();
      ctx.fill();
    } else if (pr.kind === 'goku_kameha') {
      ctx.rotate(pr.angle || 0);
      const r = pr.radius;
      // Trailing Kamehameha energy beam tail
      const grad = ctx.createLinearGradient(-r * 3.8, 0, r * 0.6, 0);
      grad.addColorStop(0, 'rgba(56, 189, 248, 0)');
      grad.addColorStop(0.55, 'rgba(56, 189, 248, 0.72)');
      grad.addColorStop(1, 'rgba(224, 242, 254, 0.96)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-r * 3.8, -r * 0.65);
      ctx.lineTo(0, -r * 1.15);
      ctx.lineTo(0, r * 1.15);
      ctx.lineTo(-r * 3.8, r * 0.65);
      ctx.closePath();
      ctx.fill();
      // Core sphere
      ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#38BDF8';
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.05, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#F0F9FF';
      ctx.beginPath();
      ctx.arc(2, 0, r * 0.58, 0, Math.PI * 2);
      ctx.fill();
    } else if (pr.kind === 'goku_platform') {
      ctx.rotate(time * 9 + (pr.angle || 0));
      const wSlab = pr.radius * 2.05;
      const hSlab = pr.radius * 0.62;
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = pr.color || '#F97316';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.roundRect(-wSlab * 0.5, -hSlab * 0.5, wSlab, hSlab, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#94A3B8';
      ctx.fillRect(-wSlab * 0.44, -hSlab * 0.48, wSlab * 0.88, 6);
      // Cracked rock lines
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-wSlab * 0.2, -hSlab * 0.4);
      ctx.lineTo(-wSlab * 0.05, hSlab * 0.2);
      ctx.lineTo(wSlab * 0.16, -hSlab * 0.1);
      ctx.stroke();
    } else if (pr.kind === 'spider_web_shot') {
      const r = pr.radius;
      const isSymbiote = pr.color === '#1E1B4B' || pr.color === '#A855F7';
      ctx.strokeStyle = isSymbiote ? '#0F172A' : '#E2E8F0';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-Math.sign(pr.vx || 1) * r * 1.9, 0);
      ctx.lineTo(0, 0);
      ctx.stroke();
      ctx.fillStyle = isSymbiote ? '#09090B' : '#FFFFFF';
      ctx.strokeStyle = isSymbiote ? '#C084FC' : '#94A3B8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.85, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = isSymbiote ? '#A855F7' : '#CBD5E1';
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI * 2 * i) / 6 + time * 5;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * r * 1.05, Math.sin(a) * r * 1.05);
        ctx.stroke();
      }
    } else if (pr.kind === 'spider_barrage_web') {
      const r = pr.radius;
      const isSymbiote = pr.color === '#1E1B4B' || pr.color === '#A855F7';
      ctx.rotate(Math.atan2(pr.vy, pr.vx));
      ctx.strokeStyle = isSymbiote ? '#A855F7' : '#F8FAFC';
      ctx.lineWidth = r * 0.7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-r * 2.2, 0);
      ctx.lineTo(r * 1.2, 0);
      ctx.stroke();
      ctx.strokeStyle = isSymbiote ? '#09090B' : '#94A3B8';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(-r * 2.0, -3);
      ctx.lineTo(r * 0.8, 3);
      ctx.stroke();
      ctx.setLineDash([]);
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
    overheadLabel = f.team === 0 ? 'P1' : 'P2',
    isBotMode = false,
    isMinimalFx = false,
    isRaidMarked = false,
    isMediumFx = false
  ): void {
    // Invisible handling (Ninja)
    const isHidden = f.invisTimer > 0;
    const isBigGoku = f.def.id === 'goku' && f.isRageActive;
    const gokuScale = isBigGoku ? 3.0 : 1.0;

    ctx.save();
    ctx.translate(f.x, f.y);

    // Shadow on ground (skipped in potato & low modes)
    if (!isMinimalFx && f.grounded && !isHidden) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
      ctx.beginPath();
      ctx.ellipse(0, 2, 28 * gokuScale, 7 * gokuScale, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    if (isHidden) {
      if (isBotMode && f.team === 0) {
        ctx.globalAlpha = 0.34; // Human P1 still sees self faintly while Bot is blind
      } else if (isBotMode && f.team === 1) {
        ctx.globalAlpha = 0.05; // Bot invisibility hides Bot almost completely
      } else {
        ctx.globalAlpha = 0.14; // 1v1 / Team ghost silhouette
      }
    }

    // Skin Aura Ring & Boss Phase/Enrage Aura
    if (f.skinDef && !f.skinDef.useDefaultModel && f.hp > 0 && !f.isDowned && !isMinimalFx) {
      ctx.save();
      ctx.strokeStyle = f.skinDef.auraColor;
      ctx.globalAlpha = isMediumFx ? 0.42 : 0.55;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, 34, 9, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (f.bossWeakenTimer > 0 && f.hp > 0 && !f.isDowned) {
      ctx.save();
      ctx.strokeStyle = 'rgba(244, 63, 94, 0.85)';
      ctx.lineWidth = isMinimalFx ? 1.8 : 2.5;
      ctx.beginPath();
      ctx.ellipse(0, -42, 30 * gokuScale, 46 * gokuScale, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (f.bossSlayerTimer > 0 && f.hp > 0 && !f.isDowned) {
      ctx.save();
      const slayerPulse = isMinimalFx ? 1 : 1 + Math.sin(time * 10) * 0.06;
      if (!isMinimalFx) {
        ctx.fillStyle = isMediumFx ? 'rgba(250, 204, 21, 0.14)' : 'rgba(250, 204, 21, 0.2)';
        ctx.beginPath();
        ctx.ellipse(0, -44 * gokuScale, 36 * gokuScale * slayerPulse, 52 * gokuScale * slayerPulse, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = isMinimalFx ? 2 : 2.8;
      ctx.beginPath();
      ctx.ellipse(0, -44 * gokuScale, 34 * gokuScale, 50 * gokuScale, 0, 0, Math.PI * 2);
      ctx.stroke();
      if (!isMediumFx) {
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.arc(0, -44 * gokuScale, 42 * gokuScale, time * 3, time * 3 + Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
    }

    if (f.def.id === 'boss_void_emperor' && f.hp > 0) {
      const bossScale = 1.24;
      ctx.save();
      const pulse = isMinimalFx ? 1 : 1 + Math.sin(time * 9) * 0.08;
      if (!isMinimalFx) {
        ctx.fillStyle = f.isEnraged ? 'rgba(239, 68, 68, 0.22)' : 'rgba(168, 85, 247, 0.18)';
        ctx.beginPath();
        ctx.arc(0, -56, 68 * bossScale * pulse, 0, Math.PI * 2);
        ctx.fill();
      }
      if (!isMediumFx) {
        ctx.strokeStyle = f.isEnraged ? '#EF4444' : f.bossPhase >= 3 ? '#F43F5E' : '#A855F7';
        ctx.lineWidth = 2.5;
        if (!isMinimalFx) {
          ctx.setLineDash([10, 6]);
          ctx.beginPath();
          ctx.arc(0, -56, 56 * bossScale, time * 2, time * 2 + Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        } else {
          ctx.beginPath();
          ctx.arc(0, -56, 56 * bossScale, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // Rage Aura (minimal ring in potato & low, 1 layer in medium, full concentric glow in high)
    if (f.isRageActive) {
      const auraY = -45 * gokuScale;
      if (isMinimalFx) {
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.7)';
        ctx.lineWidth = 2 * gokuScale;
        ctx.beginPath();
        ctx.arc(0, auraY, 48 * gokuScale, 0, Math.PI * 2);
        ctx.stroke();
      } else if (isMediumFx) {
        const auraPulse = 1 + Math.sin(time * 14) * 0.06;
        ctx.fillStyle = 'rgba(245, 158, 11, 0.22)';
        ctx.beginPath();
        ctx.arc(0, auraY, 50 * gokuScale * auraPulse, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const auraPulse = 1 + Math.sin(time * 14) * 0.08;
        ctx.fillStyle = 'rgba(239, 68, 68, 0.16)';
        ctx.beginPath();
        ctx.arc(0, auraY, 62 * gokuScale * auraPulse, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(245, 158, 11, 0.25)';
        ctx.beginPath();
        ctx.arc(0, auraY, 38 * gokuScale * auraPulse, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Bò Chiến Binh Milk Charge Glow
    if (f.milkCharge > 0) {
      const ratio = Math.min(1, f.milkCharge / 2);
      ctx.strokeStyle = ratio >= 1 ? '#38BDF8' : '#F8FAFC';
      ctx.lineWidth = 3 + ratio * 4;
      ctx.beginPath();
      ctx.arc(0, -46, Math.max(4, 36 + Math.sin(time * 20) * 4), 0, Math.PI * 2 * ratio);
      ctx.stroke();
    }

    // Gojo Limitless Infinity 10s Spatial Barrier
    if (f.infinityTimer > 0) {
      const infPulse = isMinimalFx ? 1 : 1 + Math.sin(time * 10) * 0.04;
      const infRad = 54 * infPulse;
      if (!isMinimalFx) {
        ctx.fillStyle = 'rgba(168, 85, 247, 0.18)';
        ctx.beginPath();
        ctx.arc(0, -46, infRad, 0, Math.PI * 2);
        ctx.fill();
        if (!isMediumFx) {
          ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
          ctx.beginPath();
          ctx.arc(0, -46, infRad * 0.72, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = isMinimalFx ? 2 : 3;
      ctx.beginPath();
      ctx.arc(0, -46, infRad, 0, Math.PI * 2);
      ctx.stroke();
      if (!isMinimalFx && !isMediumFx) {
        ctx.strokeStyle = 'rgba(224, 242, 254, 0.75)';
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.arc(0, -46, infRad + 5, time * 2.5, time * 2.5 + Math.PI * 1.6);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // Hana Free Flight radiant golden wing aura
    if (f.flyTimer > 0 && f.hp > 0) {
      const wingBeat = Math.sin(time * 16) * 8;
      ctx.save();
      ctx.fillStyle = 'rgba(254, 240, 138, 0.34)';
      ctx.strokeStyle = '#FEF08A';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -52);
      ctx.quadraticCurveTo(-48, -94 + wingBeat, -42, -36);
      ctx.lineTo(0, -42);
      ctx.quadraticCurveTo(48, -94 + wingBeat, 42, -36);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Apply Facing + Squash & Stretch + Goku Giant Ape 3x Scale + Boss 1.24x Scale + Vine Swing Tilt
    const bossDrawScale = f.def.id === 'boss_void_emperor' ? 1.24 : 1.0;
    ctx.scale(f.facing * f.squashX * gokuScale * bossDrawScale, f.squashY * gokuScale * bossDrawScale);
    if (f.attachedVineId) {
      ctx.rotate(-f.facing * f.vineAngle * 0.45);
    }
    let spiderSwingTilt = 0;
    if (f.def.id === 'spiderman' && f.spiderSwingTimer > 0 && !f.grounded && Math.abs(f.vx) > 200) {
      const p = 1 - Math.min(1, f.spiderSwingTimer / 0.52);
      spiderSwingTilt = Math.sin(Math.min(1, p * 1.15) * Math.PI) * 0.54 + 0.16;
      ctx.translate(0, -48);
      ctx.rotate(spiderSwingTilt);
      ctx.translate(0, 48);
    }

    // Death / Downed tilt
    if (f.animState === 'death' || f.isDowned) {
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
    } else if (f.bananaBallTimer > 0) {
      // Banana Guy C2: Rolling sphere packed with bananas
      ctx.save();
      ctx.translate(0, -34);
      ctx.rotate(time * 22);
      ctx.fillStyle = '#FACC15';
      ctx.strokeStyle = '#713F12';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 35, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      for (let b = 0; b < 6; b++) {
        ctx.save();
        ctx.rotate((b * Math.PI) / 3);
        ctx.fillStyle = b % 2 === 0 ? '#FEF08A' : '#EAB308';
        ctx.beginPath();
        ctx.ellipse(14, 0, 12, 5, 0.35, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#854D0E';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    } else {
      // Render full procedural character rig
      const bananaOpts =
        f.def.id === 'banana_guy'
          ? {
              bodyMissing: f.bananaBodyMissing,
              bow: f.bananaBowTimer > 0,
              green: f.greenBananaTimer > 0,
              bunchActive: f.bananaBunchActive,
              bunchDepleted: f.bananaBunchDepleted,
            }
          : undefined;
      this.drawCharacterRig(
        ctx,
        f.def.id,
        f.animState,
        f.animTime,
        f.hitFlashTimer > 0,
        f.isRageActive,
        f.team,
        bananaOpts,
        f.skinDef?.useDefaultModel ? null : f.skinDef,
        f.luffyGear4Timer > 0
      );

      // Ryu active animation FX (Comb Hair / Nice Pose / Unsatisfied lightning aura / Granite charge)
      if (f.def.id === 'ryu') {
        if (f.ryuCombTimer > 0) {
          // Animated comb stroking pompadour hair during 2.25s overheat reset
          const combSwing = Math.sin(time * 16) * 8;
          ctx.save();
          ctx.translate(10 + combSwing, -84);
          ctx.rotate(-0.45 + combSwing * 0.04);
          ctx.fillStyle = '#FACC15';
          ctx.strokeStyle = '#78350F';
          ctx.lineWidth = 1.5;
          ctx.fillRect(-12, -3, 24, 6);
          ctx.strokeRect(-12, -3, 24, 6);
          for (let t = -10; t <= 10; t += 4) {
            ctx.fillRect(t, 3, 2, 5);
          }
          ctx.restore();
        }
        if (f.ryuNicePoseTimer > 0) {
          ctx.strokeStyle = '#F472B6';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(0, -52, 46 + Math.sin(time * 18) * 5, 0, Math.PI * 2);
          ctx.stroke();
        }
        if (f.ryuGraniteCharging) {
          const ratio = Math.min(1, f.ryuGraniteHoldTimer / 1.1);
          ctx.fillStyle = `rgba(236, 72, 153, ${0.35 + ratio * 0.45})`;
          ctx.beginPath();
          ctx.arc(14, -76, 8 + ratio * 22, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(14, -76, 4 + ratio * 9, 0, Math.PI * 2);
          ctx.fill();
        }
        if (f.ryuUnsatisfiedTimer > 0) {
          ctx.strokeStyle = '#38BDF8';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(16, -48, 34 + Math.sin(time * 32) * 8, -1.2, 1.2);
          ctx.stroke();
          if (f.ryuUnsatisfiedStep >= 4) {
            ctx.strokeStyle = '#FEF08A';
            ctx.lineWidth = 3.5;
            ctx.beginPath();
            ctx.moveTo(20, -130);
            ctx.lineTo(8, -86);
            ctx.lineTo(28, -72);
            ctx.lineTo(14, -40);
            ctx.lineTo(36, -12);
            ctx.stroke();
          }
        }
      }

      // Luffy (One Piece) active VFX: Gear 4 steam/Haki, Gear 5 Nika clouds, Rocket stretch, Gatling flurry, Lightning Catch, Giant Punch
      if (f.def.id === 'luffy') {
        const g4 = f.luffyGear4Timer > 0;
        const g5 = f.isRageActive;
        if (g4 || g5) {
          ctx.save();
          const pulse = 1 + Math.sin(time * 12) * 0.08;
          const auraGrad = ctx.createRadialGradient(0, -48, 8, 0, -48, 66 * pulse);
          if (g5) {
            auraGrad.addColorStop(0, 'rgba(255, 255, 255, 0.42)');
            auraGrad.addColorStop(0.55, 'rgba(254, 240, 138, 0.24)');
            auraGrad.addColorStop(1, 'rgba(254, 240, 138, 0)');
          } else {
            auraGrad.addColorStop(0, 'rgba(239, 68, 68, 0.34)');
            auraGrad.addColorStop(0.6, 'rgba(15, 23, 42, 0.25)');
            auraGrad.addColorStop(1, 'rgba(220, 38, 38, 0)');
          }
          ctx.fillStyle = auraGrad;
          ctx.beginPath();
          ctx.arc(0, -48, 66 * pulse, 0, Math.PI * 2);
          ctx.fill();
          if (g5) {
            // Iconic Gear 5 floating cloud scarf puffs
            ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
            for (let i = 0; i < 6; i++) {
              const ang = (i / 6) * Math.PI * 2 + time * 1.4;
              const cx = Math.cos(ang) * 34;
              const cy = -58 + Math.sin(ang) * 14;
              ctx.beginPath();
              ctx.arc(cx, cy, 8.5 + (i % 2) * 2.5, 0, Math.PI * 2);
              ctx.fill();
            }
          } else {
            ctx.strokeStyle = 'rgba(254, 202, 202, 0.72)';
            ctx.lineWidth = 3;
            ctx.setLineDash([8, 6]);
            ctx.beginPath();
            ctx.arc(0, -48, 44 * pulse, -time * 5, -time * 5 + Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([]);
          }
          ctx.restore();
        }
        if (f.luffyStretchTimer > 0) {
          ctx.save();
          ctx.scale(f.facing, 1);
          const dx = f.luffyStretchTargetX - f.x;
          const dy = f.luffyStretchTargetY - (f.y - 46);
          ctx.strokeStyle = g5 ? '#F8FAFC' : g4 ? '#1E293B' : '#FDE6C4';
          ctx.lineWidth = 10;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(8, -46);
          ctx.lineTo(dx, dy);
          ctx.stroke();
          ctx.fillStyle = g5 ? '#FEF08A' : '#DC2626';
          ctx.beginPath();
          ctx.arc(dx, dy, 12, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        if (f.luffyGatlingTimer > 0) {
          ctx.save();
          for (let i = 0; i < 4; i++) {
            const ox = 28 + ((Math.sin(time * 38 + i * 1.9) + 1) * 0.5) * 44;
            const oy = -62 + i * 11 + Math.cos(time * 32 + i) * 4;
            ctx.fillStyle = g5 ? 'rgba(254, 240, 138, 0.8)' : 'rgba(239, 68, 68, 0.78)';
            ctx.beginPath();
            ctx.ellipse(ox, oy, 16, 8, 0, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
        if (f.luffyBoltCatchTimer > 0) {
          ctx.save();
          if (f.luffyBoltCatchTimer > 0.5) {
            // Phase 0 (1.0s wait in sky): charging thundercloud warning above Luffy before lightning strikes
            const charge = 1 - Math.min(1, (f.luffyBoltCatchTimer - 0.5) / 1.0);
            ctx.fillStyle = `rgba(51, 65, 85, ${0.45 + charge * 0.4})`;
            ctx.beginPath();
            ctx.ellipse(0, -180, 44 + charge * 18, 16 + charge * 6, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = `rgba(254, 240, 138, ${0.3 + charge * 0.65})`;
            ctx.lineWidth = 2.5;
            ctx.setLineDash([8, 6]);
            ctx.beginPath();
            ctx.moveTo(0, -164);
            ctx.lineTo(0, -76);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.strokeStyle = `rgba(250, 204, 21, ${0.35 + charge * 0.65})`;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(0, -76, 16 * (1 - charge * 0.4), 0, Math.PI * 2);
            ctx.stroke();
          } else if (f.luffyBoltCatchTimer > 0.25) {
            // Phase 1: lightning strikes straight down and Luffy catches the bolt in his hand
            ctx.strokeStyle = '#FEF08A';
            ctx.lineWidth = 6;
            ctx.beginPath();
            ctx.moveTo(0, -320);
            ctx.lineTo(-14, -210);
            ctx.lineTo(12, -145);
            ctx.lineTo(0, -76);
            ctx.stroke();
            ctx.strokeStyle = '#FFFFFF';
            ctx.lineWidth = 2.5;
            ctx.stroke();
            ctx.fillStyle = '#FEF08A';
            ctx.beginPath();
            ctx.arc(0, -76, 18 + Math.sin(time * 40) * 4, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#FFFFFF';
            ctx.beginPath();
            ctx.arc(0, -76, 10 + Math.sin(time * 40) * 2, 0, Math.PI * 2);
            ctx.fill();
          } else {
            // Phase 2: brief residual sparks after throwing the bolt
            const fade = Math.max(0, f.luffyBoltCatchTimer / 0.25);
            ctx.fillStyle = `rgba(254, 240, 138, ${fade * 0.7})`;
            ctx.beginPath();
            ctx.arc(14, -56, 12 * fade, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
        if (f.luffyGiantPunchTimer > 0) {
          ctx.save();
          const tNorm = Math.min(1, f.luffyGiantPunchTimer / 0.44);
          const fistX = 62 + (1 - tNorm) * 42;
          ctx.fillStyle = g5 ? '#F8FAFC' : '#0F172A';
          ctx.strokeStyle = '#FACC15';
          ctx.lineWidth = 4;
          ctx.fillRect(10, -68, fistX - 10, 36);
          ctx.beginPath();
          ctx.arc(fistX + 20, -50, 30, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }

      // Ace (pyra ID) active skill VFX: Entei giant sun overhead, Flame Breath cone, Rapid Combo fire punches
      if (f.def.id === 'pyra') {
        if (f.aceEnteiTimer > 0.42) {
          ctx.save();
          const charge = 1 - Math.min(1, (f.aceEnteiTimer - 0.42) / 0.73);
          const r = 24 + charge * 46;
          const orbY = -120 - charge * 10;
          const grad = ctx.createRadialGradient(0, orbY, r * 0.15, 0, orbY, r * 1.35);
          grad.addColorStop(0, '#FFFFFF');
          grad.addColorStop(0.32, '#FEF08A');
          grad.addColorStop(0.68, '#F97316');
          grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(0, orbY, r * 1.35, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = `rgba(254, 240, 138, ${0.4 + Math.sin(time * 28) * 0.25})`;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(0, orbY, r * (0.95 + Math.sin(time * 22) * 0.06), 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
        if (f.aceBreathTimer > 0) {
          ctx.save();
          const reach = 420 + Math.sin(time * 36) * 32;
          const grad = ctx.createLinearGradient(16, -54, reach, -54);
          grad.addColorStop(0, 'rgba(255, 255, 255, 0.94)');
          grad.addColorStop(0.25, 'rgba(253, 224, 71, 0.88)');
          grad.addColorStop(0.7, 'rgba(249, 115, 22, 0.62)');
          grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(16, -68);
          ctx.lineTo(reach, -142 + Math.sin(time * 28) * 14);
          ctx.lineTo(reach, 34 + Math.cos(time * 28) * 14);
          ctx.lineTo(16, -34);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        if (f.aceComboTimer > 0) {
          ctx.save();
          for (let i = 0; i < 3; i++) {
            const ang = time * 26 + i * 2.1;
            const px = 22 + Math.abs(Math.sin(ang)) * 34;
            const py = -52 + Math.cos(ang * 1.3) * 18;
            ctx.fillStyle = i % 2 === 0 ? 'rgba(249, 115, 22, 0.72)' : 'rgba(254, 240, 138, 0.65)';
            ctx.beginPath();
            ctx.arc(px, py, 11 + (i % 2) * 3, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
      }

      // Combo-Escape Burst expanding shockwave ring
      if (f.burstFxTimer > 0) {
        const p = 1 - Math.min(1, f.burstFxTimer / 0.55);
        ctx.save();
        ctx.strokeStyle = `rgba(56, 189, 248, ${(1 - p) * 0.95})`;
        ctx.lineWidth = Math.max(2, (1 - p) * 14);
        ctx.beginPath();
        ctx.arc(0, -46, 36 + p * 230, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = `rgba(186, 230, 253, ${(1 - p) * 0.3})`;
        ctx.beginPath();
        ctx.arc(0, -46, 28 + p * 160, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Spider-Man active VFX
      if (f.def.id === 'spiderman') {
        const isVenomSkin = f.skinDef?.id === 'skin_spiderman_venom';
        if (f.spiderBuffTimer > 0) {
          const pulse = 0.65 + Math.sin(time * 16) * 0.25;
          ctx.save();
          ctx.strokeStyle = isVenomSkin
            ? `rgba(168, 85, 247, ${pulse})`
            : `rgba(239, 68, 68, ${pulse})`;
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.arc(0, -48, 48 + Math.sin(time * 12) * 3, 0, Math.PI * 2);
          ctx.stroke();
          ctx.strokeStyle = isVenomSkin
            ? `rgba(248, 250, 252, ${pulse * 0.55})`
            : `rgba(59, 130, 246, ${pulse * 0.7})`;
          ctx.lineWidth = 2;
          ctx.setLineDash([7, 5]);
          ctx.beginPath();
          ctx.arc(0, -48, 54, -time * 5, -time * 5 + Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        }
        if (f.spiderSwingTimer > 0) {
          ctx.save();
          const p = 1 - Math.min(1, f.spiderSwingTimer / 0.52);
          const fade = Math.min(1, f.spiderSwingTimer / 0.16);
          const isTrueSwing = !f.grounded && Math.abs(f.vx) > 200;

          // Trailing wind streaks & curved swoosh arc in tilted swing direction
          if (isTrueSwing && !isMinimalFx) {
            ctx.save();
            ctx.globalAlpha = fade * 0.85;
            // Curved aerodynamic swoosh arc behind body
            const arcGrad = ctx.createLinearGradient(-115, -48, 22, -48);
            if (isVenomSkin) {
              arcGrad.addColorStop(0, 'rgba(168, 85, 247, 0)');
              arcGrad.addColorStop(0.55, 'rgba(192, 132, 252, 0.55)');
              arcGrad.addColorStop(1, 'rgba(248, 250, 252, 0.92)');
            } else {
              arcGrad.addColorStop(0, 'rgba(59, 130, 246, 0)');
              arcGrad.addColorStop(0.45, 'rgba(59, 130, 246, 0.48)');
              arcGrad.addColorStop(0.8, 'rgba(239, 68, 68, 0.65)');
              arcGrad.addColorStop(1, 'rgba(255, 255, 255, 0.95)');
            }
            ctx.strokeStyle = arcGrad;
            ctx.lineWidth = 7;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(-108, -14);
            ctx.quadraticCurveTo(-56, -72, 24, -64);
            ctx.stroke();

            // Crisp wind speed streaks
            ctx.lineWidth = 2;
            ctx.strokeStyle = isVenomSkin ? 'rgba(216, 180, 254, 0.72)' : 'rgba(224, 242, 254, 0.82)';
            for (let i = 0; i < 4; i++) {
              const sy = -78 + i * 19;
              const sx = -26 - ((i * 19 + time * 260) % 44);
              const slen = 34 + (i % 2) * 20;
              ctx.beginPath();
              ctx.moveTo(sx, sy);
              ctx.lineTo(sx - slen, sy + 7);
              ctx.stroke();
            }
            ctx.restore();
          }

          // Compute exact wrist position in un-rotated local coordinates
          const wx0 = 16;
          const wy0 = -8;
          const cosT = Math.cos(spiderSwingTilt);
          const sinT = Math.sin(spiderSwingTilt);
          const handX = wx0 * cosT - wy0 * sinT;
          const handY = -48 + wx0 * sinT + wy0 * cosT;

          // Undo body tilt so anchor line locks onto the real world anchor point
          if (spiderSwingTilt !== 0) {
            ctx.translate(0, -48);
            ctx.rotate(-spiderSwingTilt);
            ctx.translate(0, 48);
          }

          const ax = (f.spiderSwingAnchorX - f.x) * f.facing;
          const ay = f.spiderSwingAnchorY - f.y;
          const vx = ax - handX;
          const vy = ay - handY;
          const len = Math.max(1, Math.hypot(vx, vy));
          const nx = -vy / len;
          const ny = vx / len;
          // Whip curve snaps taut quickly after launch
          const sag = (1 - Math.min(1, p * 2.4)) * 20 * Math.sin(time * 28 + p * 6);
          const cpx = (handX + ax) * 0.5 + nx * sag;
          const cpy = (handY + ay) * 0.5 + ny * sag;

          // Outer glow around web cable
          ctx.globalAlpha = fade;
          ctx.lineCap = 'round';
          ctx.strokeStyle = isVenomSkin ? 'rgba(168, 85, 247, 0.45)' : 'rgba(226, 232, 240, 0.42)';
          ctx.lineWidth = isVenomSkin ? 9 : 7;
          ctx.beginPath();
          ctx.moveTo(handX, handY);
          ctx.quadraticCurveTo(cpx, cpy, ax, ay);
          ctx.stroke();

          // Primary taut silk line
          ctx.strokeStyle = isVenomSkin ? '#09090B' : '#FFFFFF';
          ctx.lineWidth = isVenomSkin ? 4.8 : 3.2;
          ctx.beginPath();
          ctx.moveTo(handX, handY);
          ctx.quadraticCurveTo(cpx, cpy, ax, ay);
          ctx.stroke();

          // Intertwined braided helix silk strand (or Venom symbiote tendril)
          const segs = isMinimalFx ? 6 : 14;
          ctx.strokeStyle = isVenomSkin ? '#C084FC' : 'rgba(224, 242, 254, 0.92)';
          ctx.lineWidth = isVenomSkin ? 1.8 : 1.35;
          ctx.beginPath();
          for (let i = 0; i <= segs; i++) {
            const t = i / segs;
            const omt = 1 - t;
            const bx = omt * omt * handX + 2 * omt * t * cpx + t * t * ax;
            const by = omt * omt * handY + 2 * omt * t * cpy + t * t * ay;
            const env = Math.sin(t * Math.PI);
            const wave = isVenomSkin
              ? Math.sin(t * 20 - time * 26) * 5.2 * env
              : Math.sin(t * 16 - time * 22) * 3.1 * env;
            const px = bx + nx * wave;
            const py = by + ny * wave;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();

          // Anchor spider-web rosette locked at (ax, ay)
          ctx.save();
          ctx.translate(ax, ay);
          const webR = 13 + Math.sin(time * 18) * 1.5;
          ctx.fillStyle = isVenomSkin ? 'rgba(192, 132, 252, 0.5)' : 'rgba(255, 255, 255, 0.55)';
          ctx.beginPath();
          ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = isVenomSkin ? '#C084FC' : '#FFFFFF';
          ctx.lineWidth = 1.6;
          for (let s = 0; s < 6; s++) {
            const a = s * (Math.PI / 3) + 0.2;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(Math.cos(a) * webR, Math.sin(a) * webR);
            ctx.stroke();
          }
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(0, 0, webR * 0.62, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();

          // Web-shooter launch puff ring near wrist
          if (p < 0.45) {
            const rp = p / 0.45;
            ctx.strokeStyle = isVenomSkin
              ? `rgba(192, 132, 252, ${1 - rp})`
              : `rgba(255, 255, 255, ${1 - rp})`;
            ctx.lineWidth = 2.4 * (1 - rp * 0.5);
            ctx.beginPath();
            ctx.arc(handX, handY, 6 + rp * 20, 0, Math.PI * 2);
            ctx.stroke();
          }

          // Bright web-shooter glint at wrist
          ctx.fillStyle = isVenomSkin ? '#E9D5FF' : '#FFFFFF';
          ctx.beginPath();
          ctx.arc(handX, handY, 3.6, 0, Math.PI * 2);
          ctx.fill();

          ctx.restore();
        }
        if (f.spiderBarrageTimer > 0) {
          ctx.save();
          const p = f.spiderBarrageTimer / 0.42;
          ctx.strokeStyle = isVenomSkin
            ? `rgba(192, 132, 252, ${p})`
            : `rgba(248, 250, 252, ${p})`;
          ctx.lineWidth = 2.5;
          for (let i = -2; i <= 2; i++) {
            ctx.beginPath();
            ctx.moveTo(20, -48);
            ctx.lineTo(118 + Math.random() * 14, -48 + i * 18);
            ctx.stroke();
          }
          ctx.restore();
        }
        if (f.spiderMaxTimer > 0) {
          ctx.save();
          ctx.strokeStyle = isVenomSkin ? '#C084FC' : '#EF4444';
          ctx.lineWidth = 4;
          ctx.globalAlpha = 0.85;
          for (let i = 0; i < 6; i++) {
            const ang = time * 14 + i * 1.05;
            const len = 70 + (i % 2) * 28;
            ctx.beginPath();
            ctx.moveTo(-Math.cos(ang) * len, -48 - Math.sin(ang) * len);
            ctx.lineTo(Math.cos(ang) * len, -48 + Math.sin(ang) * len);
            ctx.stroke();
          }
          ctx.restore();
        }
      }

      // Victim Web Cocoon / Wall-Pin Overlays
      if (f.spiderWebTrapTimer > 0 || f.spiderWallPinTimer > 0) {
        ctx.save();
        const isWallPin = f.spiderWallPinTimer > 0;
        const rad = isWallPin ? 52 : 34;
        ctx.fillStyle = isWallPin
          ? 'rgba(248, 250, 252, 0.28)'
          : 'rgba(248, 250, 252, 0.22)';
        ctx.beginPath();
        ctx.ellipse(0, -46, rad * (isWallPin ? 1.05 : 0.88), rad * 1.25, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
        ctx.lineWidth = 2.2;
        for (let i = 0; i < 8; i++) {
          const a = (Math.PI * 2 * i) / 8;
          ctx.beginPath();
          ctx.moveTo(0, -46);
          ctx.lineTo(Math.cos(a) * rad * 1.15, -46 + Math.sin(a) * rad * 1.25);
          ctx.stroke();
        }
        for (const ring of [0.42, 0.72, 1.0]) {
          ctx.beginPath();
          ctx.ellipse(0, -46, rad * ring, rad * 1.1 * ring, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Jungle Boy active VFX
      if (f.def.id === 'jungle_boy') {
        if (f.jbSlashTimer > 0) {
          const p = f.jbSlashTimer / 0.36;
          ctx.save();
          ctx.strokeStyle = `rgba(74, 222, 128, ${Math.min(1, p * 1.2)})`;
          ctx.lineWidth = 7 * p;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(10, -86);
          ctx.lineTo(96, -12);
          ctx.moveTo(96, -86);
          ctx.lineTo(10, -12);
          ctx.stroke();
          ctx.strokeStyle = `rgba(220, 252, 231, ${p})`;
          ctx.lineWidth = 3 * p;
          ctx.stroke();
          ctx.restore();
        }
        if (f.jbVineTimer > 0) {
          ctx.save();
          const dx = (f.jbVineTargetX - f.x) * f.facing;
          const dy = f.jbVineTargetY - f.y;
          ctx.strokeStyle = '#16A34A';
          ctx.lineWidth = 7;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(10, -48);
          ctx.quadraticCurveTo(dx * 0.5, dy * 0.5 - 24, dx, dy);
          ctx.stroke();
          ctx.strokeStyle = '#86EFAC';
          ctx.lineWidth = 2.5;
          ctx.setLineDash([8, 6]);
          ctx.stroke();
          ctx.restore();
        }
        if (f.jbTreeTimer > 0) {
          const p = 1 - Math.min(1, f.jbTreeTimer / 1.4);
          ctx.save();
          const reach = Math.min(1, p * 2.2) * 280;
          for (let i = 0; i < 3; i++) {
            const yOff = -28 - i * 24;
            ctx.strokeStyle = i === 1 ? '#713F12' : '#451A03';
            ctx.lineWidth = 14 - i * 2;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(-12, yOff);
            ctx.quadraticCurveTo(reach * 0.45, yOff - 26 + i * 16, reach, yOff + Math.sin(time * 18 + i) * 14);
            ctx.stroke();
            ctx.fillStyle = '#16A34A';
            ctx.beginPath();
            ctx.arc(reach, yOff + Math.sin(time * 18 + i) * 14, 13, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
        if (f.jbCounterTimer > 0) {
          ctx.save();
          const pulse = 1 + Math.sin(time * 18) * 0.08;
          ctx.strokeStyle = '#4ADE80';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(0, -48, 52 * pulse, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = 'rgba(34, 197, 94, 0.18)';
          ctx.fill();
          ctx.restore();
        }
      }

      // Hakari Kinji active VFX: Idle Death Gamble light-green aura, compressed punch burst, Jackpot regen ring
      if (f.def.id === 'hakari') {
        if (f.isRageActive) {
          ctx.save();
          const pulse = 1 + Math.sin(time * 14) * 0.08;
          const auraGrad = ctx.createRadialGradient(0, -48, 8, 0, -48, 60 * pulse);
          auraGrad.addColorStop(0, 'rgba(134, 239, 172, 0.34)');
          auraGrad.addColorStop(0.6, 'rgba(74, 222, 128, 0.2)');
          auraGrad.addColorStop(1, 'rgba(74, 222, 128, 0)');
          ctx.fillStyle = auraGrad;
          ctx.beginPath();
          ctx.arc(0, -48, 60 * pulse, 0, Math.PI * 2);
          ctx.fill();
          const hakariRingColor =
            f.skinDef && !f.skinDef.useDefaultModel ? f.skinDef.auraColor : '#86EFAC';
          ctx.strokeStyle = hakariRingColor;
          ctx.lineWidth = 2.5;
          ctx.setLineDash([10, 8]);
          ctx.beginPath();
          ctx.arc(0, -48, 46 * pulse, time * 4, time * 4 + Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        }
        if (f.hakariPunchFxTimer > 0) {
          const tNorm = Math.min(1, f.hakariPunchFxTimer / 0.28);
          ctx.save();
          ctx.fillStyle = `rgba(134, 239, 172, ${0.45 * tNorm})`;
          ctx.strokeStyle = '#4ADE80';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(14, -52);
          ctx.lineTo(74 + (1 - tNorm) * 28, -52 - 18 * tNorm);
          ctx.lineTo(86 + (1 - tNorm) * 32, -52);
          ctx.lineTo(74 + (1 - tNorm) * 28, -52 + 18 * tNorm);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(16, -52);
          ctx.lineTo(80 + (1 - tNorm) * 28, -52);
          ctx.stroke();
          ctx.restore();
        }
        if (f.hakariJackpotTimer > 0) {
          ctx.save();
          const jpPulse = 1 + Math.sin(time * 10) * 0.06;
          ctx.strokeStyle = '#4ADE80';
          ctx.lineWidth = 3.2;
          ctx.beginPath();
          ctx.ellipse(0, -10, 40 * jpPulse, 11 * jpPulse, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.strokeStyle = '#DCFCE7';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(0, -76, 30 * jpPulse, 7 * jpPulse, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }

      // Hakari Shutter Doors defensive shield (normal C1)
      if (f.hakariShutterTimer > 0) {
        const drawShutterDoor = (dx: number, w: number, h: number) => {
          ctx.fillStyle = 'rgba(148, 163, 184, 0.88)';
          ctx.strokeStyle = '#4ADE80';
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.roundRect(dx - w / 2, -h, w, h, 3);
          ctx.fill();
          ctx.stroke();
          // Horizontal metallic shutter slats
          ctx.strokeStyle = '#334155';
          ctx.lineWidth = 1.6;
          for (let sy = -h + 10; sy < -6; sy += 9) {
            ctx.beginPath();
            ctx.moveTo(dx - w / 2 + 2, sy);
            ctx.lineTo(dx + w / 2 - 2, sy);
            ctx.stroke();
          }
          // Glowing green hazard trim strip
          ctx.fillStyle = '#86EFAC';
          ctx.fillRect(dx - w / 2 + 2, -h + 3, w - 4, 4);
        };
        ctx.save();
        drawShutterDoor(28, 12, 86);
        drawShutterDoor(-28, 12, 86);
        ctx.restore();
      }

      // Hakari clamping shutter doors on ANY enemy (normal C3 clamp both sides; Rage C2 both doors stacked behind target in world coords)
      if (f.hakariClampTimer > 0) {
        ctx.save();
        ctx.scale(f.facing, 1); // un-flip so hakariClampBehindDir aligns with world X
        const drawClampDoor = (dx: number, w: number, h: number) => {
          ctx.fillStyle = 'rgba(71, 85, 105, 0.92)';
          ctx.strokeStyle = '#4ADE80';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.roundRect(dx - w / 2, -h, w, h, 3);
          ctx.fill();
          ctx.stroke();
          ctx.strokeStyle = '#1E293B';
          ctx.lineWidth = 1.8;
          for (let sy = -h + 10; sy < -6; sy += 10) {
            ctx.beginPath();
            ctx.moveTo(dx - w / 2 + 2, sy);
            ctx.lineTo(dx + w / 2 - 2, sy);
            ctx.stroke();
          }
          ctx.fillStyle = '#86EFAC';
          ctx.fillRect(dx - w / 2 + 2, -h + 4, w - 4, 4);
        };
        if (f.hakariClampBehindDir === 1 || f.hakariClampBehindDir === -1) {
          // Rage C2: Two shutter doors stacked behind enemy blocking their flight path
          const dir = f.hakariClampBehindDir;
          drawClampDoor(dir * 26, 12, 96);
          drawClampDoor(dir * 42, 12, 96);
        } else {
          // Normal C3: Shutters clamping tightly on both sides of enemy torso
          drawClampDoor(-22, 12, 90);
          drawClampDoor(22, 12, 90);
        }
        ctx.restore();
      }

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
      if (f.greenBananaTimer > 0) {
        // Banana Guy C3: 70% damage reduction emerald shell glow
        ctx.fillStyle = 'rgba(34, 197, 94, 0.16)';
        ctx.strokeStyle = '#4ADE80';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, -46, 46, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      if (f.bananaPeelArmorTimer > 0) {
        // Banana Guy Rage C3: Giáp Vỏ Chuối counter-stun orbit
        ctx.save();
        ctx.strokeStyle = '#FACC15';
        ctx.lineWidth = 3;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.arc(0, -46, 48, time * 5, time * 5 + Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        for (let k = 0; k < 4; k++) {
          const ang = time * 6 + (k * Math.PI) / 2;
          const ox = Math.cos(ang) * 44;
          const oy = -46 + Math.sin(ang) * 26;
          ctx.fillStyle = '#FACC15';
          ctx.strokeStyle = '#78350F';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.ellipse(ox, oy, 9, 4.5, ang, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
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
        ctx.save();
        ctx.scale(f.facing, 1);
        ctx.fillStyle = '#FACC15';
        for (let s = 0; s < 3; s++) {
          const a = time * 8 + s * 2.1;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * 20, -98 + Math.sin(a) * 5, 4, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      if (f.poisonTimer > 0) {
        ctx.save();
        ctx.fillStyle = '#84CC16';
        for (let p = 0; p < 3; p++) {
          const py = -25 - ((time * 36 + p * 24) % 62);
          const px = Math.sin(time * 5 + p * 2.2) * 16;
          ctx.beginPath();
          ctx.arc(px, py, 3.2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      if (f.antiHealTimer > 0) {
        // Cursed Seal Anti-Heal debuff indicator
        ctx.save();
        ctx.strokeStyle = '#C084FC';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, -48, 34, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#F43F5E';
        for (let d = 0; d < 3; d++) {
          const dy = -78 + ((time * 42 + d * 20) % 52);
          const dx = (d - 1) * 14;
          ctx.beginPath();
          ctx.arc(dx, dy, 3, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      if (f.sleepTimer > 0) {
        const noHeal = Boolean(f.sleepNoHeal);
        ctx.save();
        ctx.scale(f.facing, 1);
        ctx.fillStyle = noHeal ? 'rgba(168, 85, 247, 0.22)' : 'rgba(147, 197, 253, 0.2)';
        ctx.strokeStyle = noHeal ? '#C084FC' : '#60A5FA';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, -44, 42, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.font = '800 13px "JetBrains Mono", monospace';
        ctx.fillStyle = noHeal ? '#E9D5FF' : '#BAE6FD';
        const floatZ = (time * 18) % 18;
        ctx.fillText('Z', 16, -82 - floatZ * 0.4);
        ctx.font = '800 16px "JetBrains Mono", monospace';
        ctx.fillText('Z', 24, -96 - floatZ * 0.7);
        ctx.restore();
      }
      if (f.def.id === 'binh_tubi' && f.binhAnalyzeHits >= 36) {
        ctx.save();
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.75)';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.arc(0, -46, 46, time * 3.5, time * 3.5 + Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.7)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(0, -46, 39, -time * 4.5, -time * 4.5 + Math.PI * 1.4);
        ctx.stroke();
        ctx.restore();
      }
      if (f.def.id === 'goat' && f.hp <= f.maxHp * 0.7) {
        ctx.save();
        ctx.strokeStyle = 'rgba(16, 185, 129, 0.55)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, -45, 36 + Math.sin(time * 12) * 3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    ctx.restore();

    // Downed / Revive Ring Indicator & Raid Marked Tag
    if (f.isDowned) {
      ctx.save();
      ctx.translate(f.x, f.y - 36);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.strokeStyle = '#FB7185';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (f.reviveProgress > 0) {
        ctx.strokeStyle = '#34D399';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(0, 0, 26, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * f.reviveProgress);
        ctx.stroke();
      }
      ctx.font = '800 12px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = f.reviveProgress > 0 ? '#34D399' : '#FDA4AF';
      ctx.fillText(f.reviveProgress > 0 ? 'ĐANG CỨU...' : `CỨU (${Math.ceil(f.downedTimer)}s)`, 0, -34);
      ctx.restore();
    } else if (isRaidMarked && f.hp > 0) {
      ctx.save();
      ctx.translate(f.x, f.y - 134);
      ctx.font = '800 13px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#FACC15';
      ctx.fillText('MỤC TIÊU CHẮN ĐÒN!', 0, 0);
      ctx.restore();
    }

    // Wall Cling Fatigue Meter (Hiển thị thanh độ mệt khi bám/leo tường)
    if (f.wallClingSide !== 0 && f.hp > 0) {
      ctx.save();
      const barX = f.wallClingSide === -1 ? f.x + 28 : f.x - 36;
      const barY = f.y - 78;
      const barW = 8;
      const barH = 54;
      const ratio = Math.max(0, Math.min(1, f.wallStamina));
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(barX, barY, barW, barH, 4);
      ctx.fill();
      ctx.stroke();
      const fillH = Math.max(2, (barH - 4) * ratio);
      ctx.fillStyle = ratio > 0.55 ? '#22C55E' : ratio > 0.25 ? '#FACC15' : '#EF4444';
      ctx.beginPath();
      ctx.roundRect(barX + 2, barY + barH - 2 - fillH, barW - 4, fillH, 2);
      ctx.fill();
      ctx.restore();
    }

    // Ryu Passive: "Đồng hồ quá nhiệt" (0-100%) rendered strictly on the RIGHT side of Ryu in world space
    if (f.def.id === 'ryu' && f.hp > 0) {
      ctx.save();
      const heat = Math.max(0, Math.min(100, Math.round(f.ryuHeat || 0)));
      const ratio = heat / 100;
      const overheated = Boolean(f.ryuOverheated || heat >= 100 || f.ryuCombTimer > 0);
      const gaugeX = f.x + 36;
      const gaugeY = f.y - 84;
      const gaugeW = 10;
      const gaugeH = 58;
      const pulse = overheated && !isMinimalFx ? 0.65 + 0.35 * Math.sin(time * 18) : 1;

      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.strokeStyle = overheated ? `rgba(244, 63, 94, ${pulse})` : '#EC4899';
      ctx.lineWidth = overheated ? 2 : 1.5;
      ctx.beginPath();
      ctx.roundRect(gaugeX, gaugeY, gaugeW, gaugeH, 4);
      ctx.fill();
      ctx.stroke();

      const fillH = Math.max(0, (gaugeH - 4) * ratio);
      if (fillH > 0) {
        ctx.fillStyle = overheated
          ? '#EF4444'
          : ratio >= 0.7
            ? '#F97316'
            : ratio >= 0.4
              ? '#FACC15'
              : '#EC4899';
        ctx.beginPath();
        ctx.roundRect(gaugeX + 2, gaugeY + gaugeH - 2 - fillH, gaugeW - 4, fillH, 2);
        ctx.fill();
      }

      ctx.font = '800 9px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = overheated ? '#FDA4AF' : '#FBCFE8';
      ctx.fillText(overheated ? 'QUÁ!' : `${heat}%`, gaugeX + gaugeW / 2, gaugeY - 5);
      if (f.ryuCombTimer > 0) {
        ctx.fillStyle = '#FACC15';
        ctx.fillText(`CHẢI ${f.ryuCombTimer.toFixed(1)}s`, gaugeX + gaugeW / 2, gaugeY + gaugeH + 10);
      } else if (f.ryuNicePoseTimer > 0) {
        ctx.fillStyle = '#F472B6';
        ctx.fillText('NICE!', gaugeX + gaugeW / 2, gaugeY + gaugeH + 10);
      }
      ctx.restore();
    }

    // Distinct Overhead Player Arrow & Tag (Red Team vs Blue Team / BOT / BOSS)
    const arrowAlpha = isHidden ? (isBotMode && f.team === 0 ? 0.38 : 0) : 0.96;
    if (f.hp > 0 && arrowAlpha > 0) {
      ctx.save();
      const floatY = isMinimalFx ? 0 : Math.sin(time * 5.2 + f.index * Math.PI) * 3.5;
      const tagY = isBigGoku
        ? f.y - 296
        : f.def.id === 'megumi' && f.megumiShadowTimer > 0
          ? f.y - 38
          : f.y - 114;
      ctx.translate(f.x, tagY + floatY);
      ctx.globalAlpha = arrowAlpha;

      const isRedTeam = f.team === 0;
      const fill = isRedTeam
        ? '#EF4444'
        : overheadLabel === 'BOSS'
          ? '#F59E0B'
          : overheadLabel === 'DUMMY'
            ? '#10B981'
            : overheadLabel === 'BOT'
              ? '#06B6D4'
              : '#3B82F6';
      const tagBg = isRedTeam
        ? '#7F1D1D'
        : overheadLabel === 'BOSS'
          ? '#7C2D12'
          : overheadLabel === 'DUMMY'
            ? '#064E3B'
            : overheadLabel === 'BOT'
              ? '#164E63'
              : '#1E3A8A';

      // Tag Box
      ctx.font = '800 12px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const boxW = Math.max(26, Math.ceil(ctx.measureText(overheadLabel).width) + 12);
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
      if (isRedTeam) {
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

  private drawKashimoOrbBeams(
    ctx: CanvasRenderingContext2D,
    f: FighterEntity,
    time: number
  ): void {
    const tx = f.kashimoOrbTargetX || f.x + f.facing * 200;
    const ty = f.kashimoOrbTargetY || f.y - 44;

    ctx.save();
    for (let k = 0; k < 3; k++) {
      const ang = time * 4.5 + (k * Math.PI * 2) / 3;
      const ox = f.x + Math.cos(ang) * 44;
      const oy = f.y - 56 + Math.sin(ang) * 28;

      const dx = tx - ox;
      const dy = ty - oy;
      const dist = Math.hypot(dx, dy) || 1;
      const nx = -dy / dist;
      const ny = dx / dist;

      // Outer electric cyan glow beam
      const drawJagged = (width: number, color: string, amp: number, seedOffset: number) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(ox, oy);
        const segs = 6;
        for (let s = 1; s < segs; s++) {
          const p = s / segs;
          const jitter = Math.sin(time * 38 + s * 2.7 + k * 4.1 + seedOffset) * amp;
          ctx.lineTo(ox + dx * p + nx * jitter, oy + dy * p + ny * jitter);
        }
        ctx.lineTo(tx, ty);
        ctx.stroke();
      };

      drawJagged(9, 'rgba(56, 189, 248, 0.45)', 12, 0);
      drawJagged(4.5, '#FEF08A', 8, 1.3);
      drawJagged(2, '#FFFFFF', 4, 2.6);

      // Orbiting electric orb
      ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
      ctx.beginPath();
      ctx.arc(ox, oy, 15 + Math.sin(time * 16 + k) * 2.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#38BDF8';
      ctx.beginPath();
      ctx.arc(ox, oy, 9, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FEF9C3';
      ctx.beginPath();
      ctx.arc(ox, oy, 4.5, 0, Math.PI * 2);
      ctx.fill();

      // Crackling halo around orb
      ctx.strokeStyle = '#7DD3FC';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(ox, oy, 12.5, time * 8 + k, time * 8 + k + Math.PI * 1.3);
      ctx.stroke();
    }

    // Impact electric burst ring at target
    const pulse = 14 + Math.sin(time * 24) * 4;
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(tx, ty, pulse, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(254, 240, 138, 0.5)';
    ctx.beginPath();
    ctx.arc(tx, ty, pulse * 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawStrangeIllusions(
    ctx: CanvasRenderingContext2D,
    f: FighterEntity,
    fighters: FighterEntity[],
    time: number,
    isMinimalFx: boolean,
    isMediumFx = false
  ): void {
    const elapsed = Math.max(0, 4.0 - f.strangeIllusionTimer);
    const cx = f.strangeIllusionCenterX;
    const skyY = f.strangeIllusionCenterY;
    const enemy = fighters.find((o) => o.index !== f.index && o.team !== f.team && o.hp > 0);
    const focusY = elapsed < 1.05 && enemy ? enemy.y : skyY;

    ctx.save();
    // Multiverse Eldritch arena mandala behind lifted target
    if (!isMinimalFx) {
      ctx.save();
      ctx.translate(cx, focusY - 46);
      ctx.rotate(time * 2.2);
      ctx.strokeStyle = 'rgba(45, 212, 191, 0.38)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 145, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.42)';
      ctx.lineWidth = 2;
      ctx.strokeRect(-96, -96, 192, 192);
      if (!isMediumFx) {
        ctx.rotate(Math.PI * 0.25);
        ctx.strokeRect(-96, -96, 192, 192);
      }
      ctx.restore();
    }

    // Golden-teal levitation tractor rings beneath enemy while pulled up & suspended in sky
    if (elapsed >= 0.35 && elapsed < 3.92) {
      for (let r = 0; r < 3; r++) {
        const ringY = focusY + 12 + r * 26 - ((elapsed * 60) % 26);
        const rad = 36 - r * 7;
        ctx.strokeStyle = r % 2 === 0 ? 'rgba(94, 234, 212, 0.72)' : 'rgba(250, 204, 21, 0.68)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.ellipse(cx, ringY, Math.max(8, rad), 9, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    const totalIllusions = 9;
    if (elapsed < 1.05) {
      // Phase 1: 9 illusions continuously appear & orbit around enemy as enemy is lifted into the sky
      const visibleCount = Math.min(totalIllusions, Math.floor((elapsed / 0.42) * totalIllusions) + 1);
      for (let i = 0; i < visibleCount; i++) {
        const angle = (i / totalIllusions) * Math.PI * 2 + elapsed * 5.1;
        const rx = 158 + Math.sin(elapsed * 6 + i) * 14;
        const ry = 76 + Math.cos(elapsed * 5 + i) * 12;
        const ix = cx + Math.cos(angle) * rx;
        const iy = focusY - 8 + Math.sin(angle) * ry;
        const dir: 1 | -1 = ix <= cx ? 1 : -1;

        if (!isMinimalFx) {
          ctx.strokeStyle = i % 2 === 0 ? 'rgba(45, 212, 191, 0.55)' : 'rgba(250, 204, 21, 0.55)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(ix, iy - 44, 26, 40, 0, 0, Math.PI * 2);
          ctx.stroke();
        }

        ctx.save();
        ctx.translate(ix, iy);
        ctx.scale(dir * 0.84, 0.84);
        ctx.globalAlpha = 0.76;
        this.drawCharacterRig(ctx, 'chronos', 'skill', time + i * 0.35, false, f.isRageActive, f.team);
        ctx.restore();
      }
    } else if (elapsed < 3.85) {
      // Phase 2: 9 illusions teleport back-and-forth 4 times across the suspended enemy!
      const stepFloat = (elapsed - 1.05) / 0.7;
      const step = Math.min(3, Math.floor(stepFloat));
      const p = stepFloat - step;
      const sweepDir: 1 | -1 = step % 2 === 0 ? 1 : -1;
      const travel = (p - 0.5) * 2; // -1 -> +1 across arena sky

      for (let i = 0; i < totalIllusions; i++) {
        const row = (i % 3) - 1;
        const col = Math.floor(i / 3) - 1;
        const ix = cx + sweepDir * (travel * 185 + col * 58);
        const iy = skyY + row * 62 + Math.sin(p * Math.PI * 2 + i * 0.9) * 20;

        // Teleport entry / exit portal rings
        if (!isMinimalFx && (p < 0.2 || p > 0.8)) {
          const portalX = cx + sweepDir * ((p < 0.2 ? -1 : 1) * 185 + col * 58);
          ctx.strokeStyle = i % 2 === 0 ? '#2DD4BF' : '#FACC15';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.ellipse(portalX, iy - 44, 18, 38, 0, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Eldritch attack arc onto suspended enemy while passing near
        if (Math.abs(ix - cx) < 135) {
          ctx.strokeStyle = i % 2 === 0 ? 'rgba(94, 234, 212, 0.78)' : 'rgba(250, 204, 21, 0.78)';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(ix + sweepDir * 24, iy - 48);
          ctx.lineTo(cx, skyY - 46);
          ctx.stroke();
        }

        ctx.save();
        ctx.translate(ix, iy);
        ctx.scale(sweepDir * 0.84, 0.84);
        ctx.globalAlpha = 0.78;
        this.drawCharacterRig(ctx, 'chronos', 'skill', time + i * 0.4 + step * 1.2, false, f.isRageActive, f.team);
        ctx.restore();
      }
    } else {
      // Phase 3: Convergence burst around enemy
      const convT = Math.min(1, (elapsed - 3.85) / 0.15);
      const rad = 140 * (1 - convT) + 32;
      const alpha = Math.max(0, 0.85 * (1 - convT));
      for (let i = 0; i < totalIllusions; i++) {
        const angle = (i / totalIllusions) * Math.PI * 2 + elapsed * 7;
        const ix = cx + Math.cos(angle) * rad;
        const iy = skyY + Math.sin(angle) * (rad * 0.55);
        const dir: 1 | -1 = ix <= cx ? 1 : -1;
        ctx.save();
        ctx.translate(ix, iy);
        ctx.scale(dir * 0.84, 0.84);
        ctx.globalAlpha = alpha;
        this.drawCharacterRig(ctx, 'chronos', 'skill', time + i * 0.35, false, f.isRageActive, f.team);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  public drawCharacterRig(
    ctx: CanvasRenderingContext2D,
    charId: string,
    animState: FighterAnimState,
    animTime: number,
    hitFlash: boolean,
    isRage: boolean,
    playerIdx: 0 | 1,
    bananaOpts?: {
      bodyMissing?: boolean;
      bow?: boolean;
      green?: boolean;
      bunchActive?: boolean;
      bunchDepleted?: boolean;
    },
    skinDef?: CharacterSkinDef | null,
    luffyGear4Active = false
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

    const sp = skinDef?.primaryColor;
    const ss = skinDef?.secondaryColor;
    const sa = skinDef?.accentColor;
    const sid = skinDef?.id || '';

    // Unique Procedural Models per Character + True Model Skins!
    switch (charId) {
      case 'doraemon': {
        const isSakura = sid === 'skin_doraemon_sakura';
        const isCobalt = sid === 'skin_doraemon_cobalt';
        const isCyber = sid === 'skin_doraemon_cyber';
        const isGolden = sid === 'skin_doraemon_golden';

        const bodyColor = isSakura
          ? '#DC2626'
          : isGolden
            ? '#FACC15'
            : isCyber
              ? '#0284C7'
              : '#0EA5E9';
        const bellyColor = isGolden ? '#FFFBEB' : isSakura ? '#FFF1F2' : '#FFFFFF';
        const footColor = isCobalt ? '#CBD5E1' : '#FFFFFF';
        const collarColor = isCyber ? '#0F172A' : '#EF4444';

        drawLegs(bodyColor, footColor);
        drawTorso(34, 34, bodyColor);

        // White/cream belly + 4D pocket
        ctx.fillStyle = bellyColor;
        ctx.beginPath();
        ctx.arc(2, -40 + bob, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = isSakura ? '#9F1239' : '#334155';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(2, -39 + bob, 8, 0, Math.PI);
        ctx.stroke();

        // Steel knee/shoulder plates on Thép Xanh
        if (isCobalt) {
          ctx.fillStyle = '#CBD5E1';
          ctx.strokeStyle = '#334155';
          ctx.lineWidth = 1.5;
          ctx.fillRect(-16, -54 + bob, 7, 10);
          ctx.strokeRect(-16, -54 + bob, 7, 10);
        }

        // Collar + bell
        ctx.fillStyle = collarColor;
        ctx.fillRect(-15, -59 + bob, 30, 5);
        ctx.fillStyle = isCyber ? '#22D3EE' : '#FACC15';
        ctx.beginPath();
        ctx.arc(6, -55 + bob, 4.5, 0, Math.PI * 2);
        ctx.fill();

        // Thế Kỷ 22: Classic Cat Ears! (drawn behind head arc)
        if (isCyber) {
          for (const ex of [-10, 8]) {
            ctx.fillStyle = bodyColor;
            ctx.strokeStyle = outline;
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.moveTo(ex - 6, -80 + bob);
            ctx.lineTo(ex + (ex < 0 ? -3 : 3), -99 + bob);
            ctx.lineTo(ex + 6, -82 + bob);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#22D3EE';
            ctx.beginPath();
            ctx.moveTo(ex - 3, -82 + bob);
            ctx.lineTo(ex + (ex < 0 ? -1.5 : 1.5), -93 + bob);
            ctx.lineTo(ex + 3, -83 + bob);
            ctx.closePath();
            ctx.fill();
          }
        }

        // Head
        drawHead(18, bodyColor, -4);
        ctx.fillStyle = bellyColor;
        ctx.beginPath();
        ctx.arc(3, -69 + bob, 13, 0, Math.PI * 2);
        ctx.fill();

        if (isSakura) {
          // Sakura blossoms tucked by head & collar
          ctx.fillStyle = '#F9A8D4';
          for (let p = 0; p < 5; p++) {
            const ang = (p / 5) * Math.PI * 2;
            ctx.beginPath();
            ctx.arc(-11 + Math.cos(ang) * 4, -84 + bob + Math.sin(ang) * 4, 2.5, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = '#FDE047';
          ctx.beginPath();
          ctx.arc(-11, -84 + bob, 2, 0, Math.PI * 2);
          ctx.fill();
        } else if (isGolden) {
          // Royal Golden Crown crest
          ctx.fillStyle = '#FDE047';
          ctx.strokeStyle = '#92400E';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(-8, -88 + bob);
          ctx.lineTo(-10, -98 + bob);
          ctx.lineTo(-3, -93 + bob);
          ctx.lineTo(0, -100 + bob);
          ctx.lineTo(3, -93 + bob);
          ctx.lineTo(10, -98 + bob);
          ctx.lineTo(8, -88 + bob);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }

        // Nose & eyes (or Cyber visor on Thế Kỷ 22)
        ctx.fillStyle = isCyber ? '#22D3EE' : '#EF4444';
        ctx.beginPath();
        ctx.arc(10, -73 + bob, 3.5, 0, Math.PI * 2);
        ctx.fill();

        if (isCyber) {
          ctx.fillStyle = '#0F172A';
          ctx.fillRect(0, -82 + bob, 14, 6);
          ctx.fillStyle = '#22D3EE';
          ctx.fillRect(2, -80 + bob, 10, 2.5);
        } else {
          ctx.fillStyle = '#0F172A';
          ctx.beginPath();
          ctx.arc(7, -78 + bob, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }

        drawArm(bodyColor, footColor);
        break;
      }

      case 'baoc': {
        drawLegs(ss || '#7C2D12', '#451A03');
        drawTorso(44, 40, sp || '#F97316');
        ctx.fillStyle = '#1E293B';
        ctx.fillRect(-21, -33 + bob, 42, 7);
        ctx.fillStyle = sa || '#FACC15';
        ctx.fillRect(-4, -33 + bob, 10, 7);
        drawHead(16, '#FDBA74', -4);
        ctx.fillStyle = '#1E293B';
        ctx.beginPath();
        ctx.moveTo(-14, -76 + bob);
        ctx.lineTo(-6, -92 + bob);
        ctx.lineTo(2, -84 + bob);
        ctx.lineTo(10, -92 + bob);
        ctx.lineTo(15, -75 + bob);
        ctx.fill();
        ctx.fillStyle = sa || '#EF4444';
        ctx.fillRect(-15, -77 + bob, 30, 5);
        ctx.fillStyle = sp || '#EA580C';
        ctx.strokeStyle = outline;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(20 + armPunch, -48 + bob, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        break;
      }

      case 'ninja': {
        ctx.strokeStyle = sa || '#818CF8';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(-6, -58 + bob);
        ctx.quadraticCurveTo(-24, -62 + Math.sin(t * 10) * 7, -38, -50 + Math.cos(t * 10) * 6);
        ctx.stroke();

        drawLegs(ss || '#0F172A', sp || '#312E81');
        drawTorso(28, 36, sp || '#1E293B');
        ctx.strokeStyle = sa || '#94A3B8';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(-14, -76 + bob);
        ctx.lineTo(14, -30 + bob);
        ctx.stroke();

        drawHead(14, ss || '#0F172A', -3);
        ctx.fillStyle = isRage ? '#F43F5E' : sa || '#818CF8';
        ctx.fillRect(3, -74 + bob, 10, 4);
        drawArm(sp || '#1E293B', ss || '#0F172A');
        ctx.fillStyle = '#E2E8F0';
        ctx.beginPath();
        ctx.moveTo(28 + armPunch, -49 + bob);
        ctx.lineTo(42 + armPunch, -49 + bob);
        ctx.lineTo(28 + armPunch, -45 + bob);
        ctx.fill();
        break;
      }

      case 'bo_chien_binh': {
        drawLegs(ss || '#1E293B', '#0F172A');
        drawTorso(38, 38, sp || '#F8FAFC');
        ctx.fillStyle = ss || '#1E293B';
        ctx.beginPath();
        ctx.arc(-8, -48 + bob, 7, 0, Math.PI * 2);
        ctx.arc(7, -36 + bob, 6, 0, Math.PI * 2);
        ctx.fill();
        drawHead(16, sp || '#F8FAFC', -4);
        ctx.fillStyle = sa || '#FACC15';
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
        ctx.strokeStyle = sa || '#F59E0B';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(13, -67 + bob, 4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = ss || '#334155';
        ctx.fillRect(10, -54 + bob, 22 + armPunch * 0.6, 12);
        break;
      }

      case 'mahoraga': {
        ctx.save();
        ctx.translate(-4, -92 + bob);
        ctx.rotate(t * (isRage ? 4.5 : 1.8));
        ctx.strokeStyle = sa || '#F59E0B';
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

        drawLegs(sp || '#E2E8F0', ss || '#1E293B');
        drawTorso(40, 42, sp || '#F1F5F9');
        ctx.fillStyle = ss || '#1E1B4B';
        ctx.fillRect(-16, -34 + bob, 32, 12);
        drawHead(15, sp || '#F8FAFC', -5);
        ctx.fillStyle = sp || '#E2E8F0';
        ctx.beginPath();
        ctx.moveTo(-12, -73 + bob);
        ctx.lineTo(-26, -82 + bob);
        ctx.lineTo(-10, -68 + bob);
        ctx.fill();
        drawArm(sp || '#F1F5F9', sa || '#D97706');
        ctx.fillStyle = sa || '#FDE047';
        ctx.fillRect(22 + armPunch, -53 + bob, 24, 6);
        break;
      }

      case 'pyra': {
        // Portgas D. Ace (Hỏa Quyền): Cowboy hat with orange beads, shirtless torso with bead necklace, black shorts & flaming fists
        const hatColor = sp || '#EA580C';
        const brimColor = ss || '#9A3412';
        const beadColor = sa || '#FDE047';
        // Black shorts + sturdy boots
        drawLegs('#0F172A', '#1E293B');
        // Muscular bare torso
        drawTorso(30, 34, '#E8B89A');
        // Yellow belt + blue pouch on hip
        ctx.fillStyle = '#FACC15';
        ctx.fillRect(-15, -31 + bob, 30, 5);
        ctx.fillStyle = '#2563EB';
        ctx.fillRect(-14, -29 + bob, 8, 9);
        // Red/orange bead necklace
        ctx.fillStyle = '#EF4444';
        for (let i = -2; i <= 2; i++) {
          ctx.beginPath();
          ctx.arc(i * 4.8, -56 + bob + Math.abs(i) * 0.9, 2.7, 0, Math.PI * 2);
          ctx.fill();
        }
        // Subtle flame aura along shoulders in Rage
        if (isRage) {
          ctx.fillStyle = 'rgba(249, 115, 22, 0.55)';
          ctx.beginPath();
          ctx.arc(0, -48 + bob, 24 + Math.sin(t * 18) * 3, 0, Math.PI * 2);
          ctx.fill();
        }
        // Head + black messy hair under hat
        drawHead(14, '#E8B89A', -2);
        // Freckles across nose
        ctx.fillStyle = '#9A3412';
        ctx.fillRect(3, -64 + bob, 1.8, 1.8);
        ctx.fillRect(7, -64 + bob, 1.8, 1.8);
        // Iconic wide-brimmed cowboy hat
        ctx.fillStyle = brimColor;
        ctx.strokeStyle = outline;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(0, -76 + bob, 25, 5.5, -0.05, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = hatColor;
        ctx.beginPath();
        ctx.roundRect(-12, -89 + bob, 24, 14, 5);
        ctx.fill();
        ctx.stroke();
        // Orange beads band around hat
        ctx.fillStyle = beadColor;
        for (let i = -2; i <= 2; i++) {
          ctx.beginPath();
          ctx.arc(i * 4.5, -79 + bob, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
        // Flaming arm / fist
        drawArm('#E8B89A', isRage ? '#FDE047' : '#F97316');
        ctx.fillStyle = isRage ? '#FEF08A' : '#FB923C';
        ctx.beginPath();
        ctx.arc(17 + armPunch, -46 + bob, isRage ? 10 : 7.5 + Math.sin(t * 20) * 1.5, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'glacius': {
        drawLegs(ss || '#1E1B4B', sp || '#F8FAFC');
        ctx.fillStyle = sp || '#F8FAFC';
        ctx.strokeStyle = outline;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(-17, -28 + bob);
        ctx.lineTo(17, -28 + bob);
        ctx.lineTo(20, -10 + bob);
        ctx.lineTo(-20, -10 + bob);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        drawTorso(34, 38, sp || '#F8FAFC');
        ctx.fillStyle = '#881337';
        ctx.beginPath();
        ctx.moveTo(-6, -63 + bob);
        ctx.lineTo(2, -46 + bob);
        ctx.lineTo(8, -63 + bob);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = ss || '#4C1D95';
        ctx.fillRect(-17, -36 + bob, 34, 8);

        drawHead(15, '#FDECE2', -3);
        ctx.fillStyle = '#F1F5F9';
        ctx.strokeStyle = outline;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, -73 + bob, 16, Math.PI * 0.9, Math.PI * 2.08);
        ctx.lineTo(14, -62 + bob);
        ctx.lineTo(-16, -60 + bob);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = sa || '#9F1239';
        ctx.fillRect(-14, -70 + bob, 9, 10);
        ctx.fillStyle = sa || '#38BDF8';
        ctx.fillRect(5, -72 + bob, 5, 3);
        drawArm(sp || '#F8FAFC', '#E0F2FE');
        ctx.fillStyle = sa || '#7DD3FC';
        ctx.beginPath();
        ctx.moveTo(26 + armPunch, -62 + bob + Math.sin(t * 6) * 3);
        ctx.lineTo(31 + armPunch, -52 + bob + Math.sin(t * 6) * 3);
        ctx.lineTo(26 + armPunch, -42 + bob + Math.sin(t * 6) * 3);
        ctx.lineTo(21 + armPunch, -52 + bob + Math.sin(t * 6) * 3);
        ctx.closePath();
        ctx.fill();
        break;
      }

      case 'volt': {
        drawLegs(ss || '#0F172A', '#E2E8F0');
        drawTorso(30, 35, ss || '#1E293B');
        ctx.fillStyle = sp || '#2DD4BF';
        ctx.fillRect(-15, -34 + bob, 30, 7);
        ctx.fillStyle = '#0F172A';
        ctx.fillRect(-11, -64 + bob, 22, 6);

        drawHead(14, '#FDE6D8', -3);
        ctx.fillStyle = sp || '#22D3EE';
        ctx.strokeStyle = outline;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(-9, -86 + bob, 6.5, 0, Math.PI * 2);
        ctx.arc(7, -86 + bob, 6.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-15, -73 + bob);
        ctx.lineTo(-10, -88 + bob);
        ctx.lineTo(0, -81 + bob);
        ctx.lineTo(10, -88 + bob);
        ctx.lineTo(15, -73 + bob);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = sa || '#06B6D4';
        ctx.fillRect(4, -72 + bob, 6, 3.5);

        drawArm('#FDE6D8', sp || '#22D3EE');
        ctx.strokeStyle = '#CBD5E1';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(16 + armPunch * 0.7, -22 + bob);
        ctx.lineTo(26 + armPunch * 0.7, -82 + bob);
        ctx.stroke();
        ctx.strokeStyle = isRage ? '#FDE047' : sp || '#38BDF8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(26 + armPunch * 0.7, -82 + bob, 5 + Math.sin(t * 18) * 1.5, 0, Math.PI * 2);
        ctx.stroke();
        break;
      }

      case 'seraphina': {
        ctx.fillStyle = sp ? `${sp}E0` : 'rgba(255,255,255,0.88)';
        ctx.strokeStyle = outline;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-8, -52 + bob);
        ctx.quadraticCurveTo(-38, -82 + Math.sin(t * 6) * 6, -34, -36 + bob);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = sa || '#FDE047';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(0, -90 + bob, 13, 4, 0, 0, Math.PI * 2);
        ctx.stroke();

        drawLegs(sp || '#F8FAFC', sa || '#FDE047');
        drawTorso(30, 36, sp || '#FFFFFF');
        ctx.fillStyle = ss || '#10B981';
        ctx.fillRect(-6, -54 + bob, 12, 18);
        drawHead(14, '#FDE68A', -3);
        drawArm(sp || '#FFFFFF', sa || '#FDE047');
        break;
      }

      case 'graviton': {
        ctx.strokeStyle = sa || '#C084FC';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.ellipse(0, -48 + bob, 32, 10, Math.sin(t * 3) * 0.4, 0, Math.PI * 2);
        ctx.stroke();

        drawLegs(ss || '#1E1B4B', sp || '#7C3AED');
        drawTorso(32, 37, sp || '#4C1D95');
        drawHead(15, ss || '#1E1B4B', -3);
        ctx.fillStyle = sa || '#C084FC';
        ctx.beginPath();
        ctx.arc(5, -71 + bob, 5, 0, Math.PI * 2);
        ctx.fill();
        drawArm(sp || '#4C1D95', sa || '#A855F7');
        break;
      }

      case 'boomer': {
        drawLegs(ss || '#0F172A', '#09090B');
        drawTorso(38, 37, sp || '#1E293B');
        ctx.fillStyle = '#475569';
        ctx.fillRect(0, -56 + bob, 3, 24);
        ctx.fillStyle = sa || '#DC2626';
        ctx.beginPath();
        ctx.arc(-8, -53 + bob, 3, 0, Math.PI * 2);
        ctx.fill();

        drawHead(16.5, '#FDBA74', -3);
        ctx.fillStyle = '#09090B';
        ctx.strokeStyle = outline;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-14, -76 + bob);
        ctx.lineTo(-15, -90 + bob);
        ctx.lineTo(4, -92 + bob);
        ctx.lineTo(13, -83 + bob);
        ctx.lineTo(-4, -77 + bob);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#0F172A';
        ctx.fillRect(4, -73 + bob, 6, 2.5);
        ctx.fillRect(5, -70 + bob, 4, 2);

        drawArm(sp || '#1E293B', '#FDBA74');
        ctx.fillStyle = sa || '#DC2626';
        ctx.beginPath();
        ctx.arc(24 + armPunch, -56 + bob, 5, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'chronos': {
        ctx.fillStyle = sp || '#DC2626';
        ctx.strokeStyle = outline;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(-12, -64 + bob);
        ctx.lineTo(-27, -14 + bob + Math.sin(t * 5) * 3);
        ctx.lineTo(-6, -20 + bob);
        ctx.lineTo(2, -62 + bob);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = sp || '#B91C1C';
        ctx.beginPath();
        ctx.moveTo(-16, -60 + bob);
        ctx.lineTo(-20, -78 + bob);
        ctx.lineTo(-6, -64 + bob);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        drawLegs('#0F172A', '#1E293B');
        drawTorso(30, 36, ss || '#1E3A8A');
        ctx.fillStyle = '#92400E';
        ctx.fillRect(-15, -34 + bob, 30, 6);
        ctx.fillStyle = sa || '#FACC15';
        ctx.beginPath();
        ctx.arc(2, -52 + bob, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#22C55E';
        ctx.beginPath();
        ctx.arc(2, -52 + bob, 2.5, 0, Math.PI * 2);
        ctx.fill();

        drawHead(14, '#FDBA74', -3);
        ctx.fillStyle = '#1E293B';
        ctx.beginPath();
        ctx.arc(0, -75 + bob, 14, Math.PI, 0);
        ctx.fill();
        ctx.fillStyle = '#CBD5E1';
        ctx.fillRect(-13, -76 + bob, 5, 6);
        ctx.fillStyle = '#1E293B';
        ctx.fillRect(4, -61 + bob, 6, 4);

        drawArm(ss || '#1E3A8A', '#FDBA74');
        ctx.save();
        ctx.translate(28 + armPunch, -50 + bob);
        ctx.rotate(t * 3.5);
        ctx.strokeStyle = isRage ? '#2DD4BF' : sa || '#F59E0B';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(0, 0, 12, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeRect(-7, -7, 14, 14);
        ctx.restore();
        break;
      }

      case 'kensei': {
        drawLegs('#0F172A', '#1E293B');
        drawTorso(32, 36, '#0F172A');
        const haoriCols = 4;
        const cw = 32 / haoriCols;
        for (let r = 0; r < 3; r++) {
          for (let c = 0; c < haoriCols; c++) {
            ctx.fillStyle = (r + c) % 2 === 0 ? sp || '#10B981' : ss || '#090D16';
            ctx.fillRect(-16 + c * cw, -60 + r * 11 + bob, cw, 11);
          }
        }
        ctx.strokeStyle = outline;
        ctx.lineWidth = 2;
        ctx.strokeRect(-16, -60 + bob, 32, 33);

        drawHead(14, '#FDE68A', -3);
        ctx.fillStyle = '#7F1D1D';
        ctx.beginPath();
        ctx.arc(-1, -74 + bob, 14, Math.PI * 0.85, Math.PI * 2.1);
        ctx.lineTo(12, -78 + bob);
        ctx.lineTo(2, -88 + bob);
        ctx.lineTo(-12, -83 + bob);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = sa || '#DC2626';
        ctx.fillRect(-7, -80 + bob, 6, 4);
        ctx.fillStyle = '#F8FAFC';
        ctx.fillRect(-10, -64 + bob, 4, 7);
        ctx.fillStyle = '#EF4444';
        ctx.fillRect(-9, -63 + bob, 2, 2);

        drawArm(sp || '#10B981', '#FDE68A');
        if (isRage) {
          ctx.fillStyle = '#F97316';
          ctx.fillRect(20 + armPunch, -54 + bob, 44, 6);
          ctx.fillStyle = '#FEF08A';
          ctx.fillRect(22 + armPunch, -52 + bob, 40, 2);
        } else {
          ctx.fillStyle = '#0F172A';
          ctx.fillRect(20 + armPunch, -52 + bob, 38, 4.5);
          ctx.fillStyle = sa || '#38BDF8';
          ctx.fillRect(22 + armPunch, -51 + bob, 34, 1.5);
        }
        break;
      }

      case 'chef_bun_bo': {
        drawLegs(ss || '#1E293B', sp || '#EF4444');
        drawTorso(36, 38, ss || '#FFFFFF');
        ctx.fillStyle = sp || '#EF4444';
        ctx.fillRect(-14, -52 + bob, 28, 28);
        drawHead(15, '#FDBA74', -3);
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = outline;
        ctx.lineWidth = 2.5;
        ctx.fillRect(-12, -92 + bob, 24, 16);
        ctx.strokeRect(-12, -92 + bob, 24, 16);
        ctx.beginPath();
        ctx.arc(0, -93 + bob, 14, Math.PI, 0);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = sa || '#84CC16';
        ctx.fillRect(-14, -78 + bob, 28, 4);
        drawArm(ss || '#FFFFFF', '#FDBA74');
        ctx.fillStyle = '#1E293B';
        ctx.fillRect(20 + armPunch, -51 + bob, 14, 5);
        ctx.beginPath();
        ctx.arc(38 + armPunch, -49 + bob, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = sa || '#475569';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        break;
      }

      case 'steve': {
        const isIron = sid === 'skin_steve_iron';
        const isDiamond = sid === 'skin_steve_redstone';
        const isNetherite = sid === 'skin_steve_netherite';
        const isElytra = sid === 'skin_steve_enchant';
        const isArmored = isIron || isDiamond || isNetherite;

        const armorMain = isIron
          ? '#CBD5E1'
          : isDiamond
            ? '#22D3EE'
            : isNetherite
              ? '#44403C'
              : '';
        const armorTrim = isIron
          ? '#64748B'
          : isDiamond
            ? '#0284C7'
            : isNetherite
              ? '#A855F7'
              : '';
        const armorDark = isIron
          ? '#475569'
          : isDiamond
            ? '#0369A1'
            : isNetherite
              ? '#1C1917'
              : '';

        if (isRage || isElytra) {
          ctx.strokeStyle = isRage ? 'rgba(192, 132, 252, 0.75)' : 'rgba(168, 85, 247, 0.42)';
          ctx.lineWidth = 2;
          ctx.strokeRect(-22, -90 + bob, 44, 90);
        }

        // Steve Elytra Wings mounted on his back!
        if (isElytra && !hitFlash) {
          const flare = isJump || isAtk || isSkill ? 0.52 : 0.14 + Math.sin(t * 5) * 0.04;
          ctx.save();
          ctx.translate(-12, -58 + bob);
          ctx.rotate(-flare);
          ctx.fillStyle = '#475569';
          ctx.strokeStyle = '#C084FC';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(-28, 12);
          ctx.lineTo(-24, 42);
          ctx.lineTo(-4, 34);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          // Enchanted wing membrane sheen
          ctx.fillStyle = 'rgba(129, 140, 248, 0.55)';
          ctx.beginPath();
          ctx.moveTo(-4, 6);
          ctx.lineTo(-22, 15);
          ctx.lineTo(-19, 36);
          ctx.lineTo(-5, 29);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }

        // Blocky Legs (Armored Leggings & Boots when wearing Iron/Diamond/Netherite armor!)
        ctx.strokeStyle = outline;
        ctx.lineWidth = 2.2;
        ctx.fillStyle = hitFlash ? '#FFFFFF' : isArmored ? armorMain : '#2563EB';
        ctx.fillRect(-11 - legSwing * 0.55, -28, 10, 22);
        ctx.strokeRect(-11 - legSwing * 0.55, -28, 10, 22);
        ctx.fillRect(2 + legSwing * 0.55, -28, 10, 22);
        ctx.strokeRect(2 + legSwing * 0.55, -28, 10, 22);
        ctx.fillStyle = isArmored ? armorDark : '#475569';
        ctx.fillRect(-11 - legSwing * 0.55, -8, 11, 8);
        ctx.fillRect(2 + legSwing * 0.55, -8, 11, 8);

        // Blocky Torso (Cyan shirt underneath + Armor Chestplate if armored!)
        ctx.fillStyle = hitFlash ? '#FFFFFF' : isArmored ? armorMain : '#06B6D4';
        ctx.fillRect(-15, -62 + bob, 30, 35);
        ctx.strokeRect(-15, -62 + bob, 30, 35);
        if (isArmored) {
          // Chestplate neck opening showing cyan shirt + armor belt & trim
          ctx.fillStyle = '#06B6D4';
          ctx.fillRect(-4, -62 + bob, 10, 5);
          ctx.fillStyle = armorTrim;
          ctx.fillRect(-15, -36 + bob, 30, 5);
          ctx.fillStyle = armorDark;
          ctx.fillRect(-12, -52 + bob, 24, 4);
        } else {
          ctx.fillStyle = '#0891B2';
          ctx.fillRect(2, -32 + bob, 12, 5);
        }

        // Square Head
        ctx.fillStyle = hitFlash ? '#FFFFFF' : '#E7B18A';
        ctx.fillRect(-14, -89 + bob, 28, 27);
        ctx.strokeRect(-14, -89 + bob, 28, 27);
        // Classic hair (covered cleanly by Helmet if armored)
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

        // Minecraft Armor Helmet (with open face visor & nose bridge!)
        if (isArmored && !hitFlash) {
          ctx.fillStyle = armorMain;
          ctx.strokeStyle = outline;
          ctx.lineWidth = 2;
          // Top dome & back cheek guard
          ctx.fillRect(-15, -93 + bob, 30, 12);
          ctx.strokeRect(-15, -93 + bob, 30, 12);
          ctx.fillRect(-15, -81 + bob, 10, 17);
          ctx.strokeRect(-15, -81 + bob, 10, 17);
          // Nose guard strip between eyes
          ctx.fillStyle = armorTrim;
          ctx.fillRect(3, -83 + bob, 4, 5);
        }

        // Blocky Arm (+ Armored Pauldron if armored)
        ctx.fillStyle = hitFlash ? '#FFFFFF' : isArmored ? armorMain : '#06B6D4';
        ctx.fillRect(6, -59 + bob, 10 + armPunch * 0.5, 10);
        ctx.strokeRect(6, -59 + bob, 10 + armPunch * 0.5, 10);
        if (isArmored && !hitFlash) {
          ctx.fillStyle = armorTrim;
          ctx.fillRect(4, -61 + bob, 10, 6);
          ctx.strokeRect(4, -61 + bob, 10, 6);
        }
        ctx.fillStyle = isArmored ? armorTrim : '#E7B18A';
        ctx.fillRect(16 + armPunch * 0.5, -59 + bob, 9, 10);
        ctx.strokeRect(16 + armPunch * 0.5, -59 + bob, 9, 10);

        // Pixel Sword matching the armor/skin tier!
        ctx.save();
        ctx.translate(23 + armPunch * 0.5, -54 + bob);
        ctx.rotate(isAtk || isSkill ? 0.15 : -0.65);
        ctx.fillStyle = '#78350F';
        ctx.fillRect(-4, -2, 8, 4);
        ctx.fillStyle = isRage || isElytra
          ? '#C084FC'
          : isIron
            ? '#64748B'
            : isNetherite
              ? '#A855F7'
              : '#0E7490';
        ctx.fillRect(4, -7, 4, 14);
        ctx.fillStyle = isIron
          ? '#E2E8F0'
          : isNetherite
            ? '#57534E'
            : '#22D3EE';
        ctx.strokeStyle = isRage || isElytra
          ? '#E879F9'
          : isIron
            ? '#334155'
            : isNetherite
              ? '#C084FC'
              : '#083344';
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
        drawLegs(ss || '#0F172A', '#020617');
        drawTorso(30, 38, sp || '#1E293B');
        ctx.fillStyle = ss || '#0F172A';
        ctx.fillRect(-10, -64 + bob, 20, 8);
        ctx.fillStyle = sa || '#CBD5E1';
        ctx.beginPath();
        ctx.arc(5, -48 + bob, 2.5, 0, Math.PI * 2);
        ctx.fill();

        drawHead(15, '#FDE6D2', -4);
        ctx.fillStyle = '#F8FAFC';
        ctx.strokeStyle = sa || '#94A3B8';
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
          ctx.fillStyle = sa || '#38BDF8';
          ctx.beginPath();
          ctx.arc(5, -73 + bob, 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(6, -73 + bob, 2.2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = ss || '#020617';
          ctx.fillRect(-14, -79 + bob, 29, 9);
        }

        drawArm(sp || '#1E293B', '#FDE6D2');
        if (isRage || isSkill) {
          ctx.fillStyle = isRage ? '#C084FC' : sa || '#38BDF8';
          ctx.beginPath();
          ctx.arc(24 + armPunch, -48 + bob, 6.5, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }

      case 'sukuna': {
        drawLegs(ss || '#18181B', '#09090B');
        drawTorso(34, 38, isRage ? '#FDE6D2' : sp || '#1E1B4B');
        ctx.fillStyle = sa || '#B91C1C';
        ctx.fillRect(-17, -33 + bob, 34, 7);
        if (isRage) {
          ctx.strokeStyle = '#0F172A';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(-13, -55 + bob);
          ctx.lineTo(13, -55 + bob);
          ctx.moveTo(-12, -45 + bob);
          ctx.lineTo(12, -45 + bob);
          ctx.stroke();
        } else {
          ctx.fillStyle = sa || '#DC2626';
          ctx.fillRect(-12, -64 + bob, 24, 5);
        }

        drawHead(15, '#FDE6D2', -4);
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(-6, -80 + bob);
        ctx.lineTo(2, -77 + bob);
        ctx.moveTo(2, -67 + bob);
        ctx.lineTo(10, -65 + bob);
        ctx.stroke();

        ctx.fillStyle = sp ? sa || '#FB7185' : '#FB7185';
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

        ctx.fillStyle = sa || '#DC2626';
        ctx.fillRect(4, -74 + bob, 8, 3.5);
        if (isRage) {
          ctx.fillStyle = '#FACC15';
          ctx.fillRect(3, -69 + bob, 6, 2.5);
        }

        drawArm(isRage ? '#FDE6D2' : sp || '#1E1B4B', '#FDE6D2');
        ctx.fillStyle = '#0F172A';
        ctx.fillRect(14 + armPunch * 0.5, -54 + bob, 4, 10);
        if (isRage || isSkill || isAtk) {
          ctx.strokeStyle = sa || '#EF4444';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(24 + armPunch, -49 + bob, 8, -1.1, 1.1);
          ctx.stroke();
        }
        break;
      }

      case 'megumi': {
        if (isRage) {
          ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
          ctx.strokeStyle = sa || '#38BDF8';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(0, 2, 34 + Math.sin(t * 9) * 4, 8, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          drawLegs(ss || '#0F172A', '#020617');
          drawTorso(30, 38, sp || '#1E293B');
          ctx.fillStyle = ss || '#0F172A';
          ctx.fillRect(-11, -64 + bob, 22, 7);
          ctx.fillStyle = sa || '#38BDF8';
          ctx.beginPath();
          ctx.arc(5, -48 + bob, 2.5, 0, Math.PI * 2);
          ctx.fill();

          drawHead(15, '#FDE6D2', -4);
          ctx.fillStyle = '#020617';
          ctx.strokeStyle = sa || '#38BDF8';
          ctx.lineWidth = 1.6;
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

          ctx.fillStyle = sa || '#38BDF8';
          ctx.fillRect(6, -68 + bob, 5, 3);
          drawArm(sp || '#1E293B', sa || '#38BDF8');
          ctx.strokeStyle = sa || 'rgba(56, 189, 248, 0.75)';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(18 + armPunch, -46 + bob, 11 + Math.sin(t * 14) * 2, 0, Math.PI * 1.4);
          ctx.stroke();
        } else {
          drawLegs(ss || '#0F172A', '#020617');
          drawTorso(30, 38, sp || '#1E293B');
          ctx.fillStyle = ss || '#0F172A';
          ctx.fillRect(-11, -64 + bob, 22, 7);
          ctx.fillStyle = sa || '#94A3B8';
          ctx.beginPath();
          ctx.arc(5, -48 + bob, 2.2, 0, Math.PI * 2);
          ctx.fill();

          drawHead(15, '#FDE6D2', -4);
          ctx.fillStyle = '#0F172A';
          ctx.strokeStyle = sa || '#38BDF8';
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
          ctx.fillStyle = sa || '#059669';
          ctx.fillRect(4, -74 + bob, 6, 3);

          drawArm(sp || '#1E293B', '#FDE6D2');
          if (isSkill || isAtk) {
            ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
            ctx.strokeStyle = sa || '#38BDF8';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(24 + armPunch, -48 + bob, 7.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
        }
        break;
      }

      case 'xi_beo': {
        drawLegs(ss || '#7C2D12', '#1C1917');
        ctx.fillStyle = sp || '#EA580C';
        ctx.beginPath();
        ctx.ellipse(0, -42 + bob, 24, 23, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 2.2;
        ctx.stroke();
        ctx.fillStyle = sa || '#FEF3C7';
        ctx.beginPath();
        ctx.ellipse(4, -39 + bob, 16, 15, 0, 0, Math.PI * 2);
        ctx.fill();
        drawHead(18, '#FDBA74', -2);
        ctx.fillStyle = isRage ? '#FACC15' : ss || '#DC2626';
        ctx.fillRect(-16, -77 + bob, 32, 6);
        ctx.fillStyle = '#FB7185';
        ctx.beginPath();
        ctx.arc(10, -64 + bob, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = isRage ? '#FACC15' : '#1E293B';
        ctx.beginPath();
        ctx.arc(8, -70 + bob, 2.8, 0, Math.PI * 2);
        ctx.fill();
        drawArm('#FDBA74', sp || '#EA580C');
        if (!isAtk) {
          ctx.fillStyle = '#D97706';
          ctx.beginPath();
          ctx.arc(22 + armPunch, -46 + bob, 6, Math.PI, 0);
          ctx.fill();
          ctx.fillStyle = '#22C55E';
          ctx.fillRect(16 + armPunch, -46 + bob, 12, 2);
          ctx.fillStyle = '#78350F';
          ctx.fillRect(16 + armPunch, -44 + bob, 12, 3);
        }
        break;
      }

      case 'goat': {
        drawLegs(ss || '#334155', '#0F172A');
        drawTorso(30, 38, sp ? '#F8FAFC' : '#E2E8F0');
        ctx.fillStyle = isRage ? '#F59E0B' : sp || '#10B981';
        ctx.fillRect(-15, -36 + bob, 30, 7);
        drawHead(15, '#F8FAFC', -3);
        ctx.fillStyle = '#E2E8F0';
        ctx.beginPath();
        ctx.ellipse(14, -63 + bob, 7, 5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#CBD5E1';
        ctx.beginPath();
        ctx.moveTo(11, -59 + bob);
        ctx.lineTo(15, -50 + bob);
        ctx.lineTo(7, -56 + bob);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = isRage ? '#F59E0B' : sa || '#D97706';
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.moveTo(-2, -79 + bob);
        ctx.quadraticCurveTo(-14, -98 + bob, -22, -84 + bob);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(5, -79 + bob);
        ctx.quadraticCurveTo(-5, -97 + bob, -12, -86 + bob);
        ctx.stroke();
        ctx.fillStyle = isRage ? '#F59E0B' : sp || '#10B981';
        ctx.fillRect(7, -70 + bob, 6, 3);
        drawArm('#F8FAFC', ss || '#334155');
        break;
      }

      case 'banana_guy': {
        if (bananaOpts?.bow) {
          ctx.translate(4, -18);
          ctx.rotate(0.56);
          ctx.translate(-4, 18);
        }

        const fruitPrimary = sp || '#FACC15';
        const fruitSecondary = ss || '#78350F';
        const fruitAccent = sa || '#FEF9C3';

        drawLegs(sp || '#CA8A04', fruitSecondary);

        if (bananaOpts?.green) {
          ctx.fillStyle = hitFlash ? '#FFFFFF' : '#4ADE80';
          ctx.strokeStyle = outline;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(-10, -20 + bob);
          ctx.quadraticCurveTo(-22, -55 + bob, -6, -88 + bob);
          ctx.quadraticCurveTo(10, -90 + bob, 14, -76 + bob);
          ctx.quadraticCurveTo(22, -45 + bob, 12, -20 + bob);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#14532D';
          ctx.fillRect(-4, -93 + bob, 9, 7);
          ctx.fillStyle = '#0F172A';
          ctx.fillRect(3, -64 + bob, 8, 3);
        } else if (bananaOpts?.bunchActive) {
          const count = bananaOpts.bunchDepleted ? 0 : 8;
          if (count > 0) {
            for (let b = 0; b < count; b++) {
              const ang = -0.82 + (b / 7) * 1.64;
              ctx.save();
              ctx.translate(0, -46 + bob);
              ctx.rotate(ang);
              ctx.fillStyle = hitFlash ? '#FFFFFF' : b % 2 === 0 ? fruitPrimary : fruitAccent;
              ctx.strokeStyle = fruitSecondary;
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.ellipse(0, -24, 6.5, 22, 0.15, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
              ctx.fillStyle = fruitSecondary;
              ctx.fillRect(-2, -45, 4, 4);
              ctx.restore();
            }
          } else {
            for (let b = 0; b < 4; b++) {
              const ang = -0.55 + b * 0.36;
              ctx.save();
              ctx.translate(0, -38 + bob);
              ctx.rotate(ang);
              ctx.fillStyle = fruitAccent;
              ctx.strokeStyle = fruitSecondary;
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.ellipse(0, -14, 5, 13, 0, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
              ctx.restore();
            }
          }
          ctx.fillStyle = fruitSecondary;
          ctx.strokeStyle = outline;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.roundRect(-14, -46 + bob, 28, 18, 6);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#0F172A';
          ctx.fillRect(-4, -42 + bob, 16, 6);
          ctx.fillStyle = fruitPrimary;
          ctx.fillRect(-1, -40 + bob, 4, 2);
          ctx.fillRect(6, -40 + bob, 4, 2);
        } else {
          ctx.fillStyle = hitFlash ? '#FFFFFF' : sp || '#EAB308';
          ctx.strokeStyle = outline;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.roundRect(-14, -48 + bob, 28, 26, 8);
          ctx.fill();
          ctx.stroke();

          for (const side of [-1, 1]) {
            ctx.fillStyle = hitFlash ? '#FFFFFF' : fruitPrimary;
            ctx.beginPath();
            ctx.moveTo(side * 6, -46 + bob);
            ctx.quadraticCurveTo(side * 24, -42 + bob, side * 22, -26 + bob);
            ctx.quadraticCurveTo(side * 12, -28 + bob, side * 5, -36 + bob);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          }

          if (bananaOpts?.bodyMissing) {
            ctx.fillStyle = fruitAccent;
            ctx.strokeStyle = fruitPrimary;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.ellipse(0, -48 + bob, 11, 5, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = fruitSecondary;
            ctx.beginPath();
            ctx.ellipse(0, -48 + bob, 7, 3, 0, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.fillStyle = hitFlash ? '#FFFFFF' : fruitPrimary;
            ctx.strokeStyle = outline;
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(-11, -44 + bob);
            ctx.quadraticCurveTo(-18, -68 + bob, -4, -90 + bob);
            ctx.quadraticCurveTo(9, -91 + bob, 13, -76 + bob);
            ctx.quadraticCurveTo(17, -56 + bob, 11, -44 + bob);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.strokeStyle = fruitAccent;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(-3, -48 + bob);
            ctx.quadraticCurveTo(-6, -68 + bob, 2, -83 + bob);
            ctx.stroke();
            ctx.fillStyle = fruitSecondary;
            ctx.fillRect(-3, -95 + bob, 8, 7);
            ctx.fillStyle = '#0F172A';
            ctx.fillRect(-1, -72 + bob, 15, 6);
            ctx.fillStyle = isRage ? '#FDE047' : '#FFFFFF';
            ctx.fillRect(2, -70 + bob, 4, 2);
            ctx.fillRect(8, -70 + bob, 4, 2);
          }
        }

        drawArm(fruitPrimary, fruitAccent);
        break;
      }

      case 'binh_tubi': {
        drawLegs(ss || '#1E293B', sp || '#EF4444');
        const scarfWave = Math.sin(t * 10) * 5;
        ctx.fillStyle = isRage ? '#F43F5E' : sp || '#DC2626';
        ctx.strokeStyle = outline;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-6, -54 + bob);
        ctx.quadraticCurveTo(-24, -50 + bob + scarfWave, -32, -32 + bob - scarfWave * 0.5);
        ctx.quadraticCurveTo(-18, -34 + bob, -4, -44 + bob);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        drawTorso(30, 34, ss || '#0F172A');
        ctx.fillStyle = isRage ? '#FCA5A5' : sp || '#EF4444';
        ctx.beginPath();
        ctx.arc(4, -44 + bob, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = sa || '#38BDF8';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(4, -44 + bob, 9.5, 0, Math.PI * 2);
        ctx.stroke();

        drawHead(15, '#FDE68A', -2);
        ctx.fillStyle = '#0F172A';
        ctx.beginPath();
        ctx.arc(-1, -74 + bob, 15, Math.PI * 0.85, Math.PI * 2.05);
        ctx.lineTo(12, -76 + bob);
        ctx.lineTo(3, -86 + bob);
        ctx.lineTo(-10, -82 + bob);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#020617';
        ctx.fillRect(0, -75 + bob, 16, 7);
        ctx.fillStyle = isRage ? '#38BDF8' : sp || '#EF4444';
        ctx.fillRect(3, -73 + bob, 11, 3);

        drawArm(ss || '#1E293B', sp || '#EF4444');
        break;
      }

      case 'chou': {
        if (isRage) {
          ctx.save();
          ctx.strokeStyle = sa || 'rgba(192, 132, 252, 0.72)';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(0, -48 + bob, 44 + Math.sin(t * 14) * 3, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
        drawLegs(ss || (isRage ? '#1E1B4B' : '#1E293B'), sp || (isRage ? '#A855F7' : '#6B21A8'));
        drawTorso(isRage ? 38 : 33, 37, isRage ? '#3B0764' : sp || '#31102F');
        ctx.fillStyle = sa || (isRage ? '#C084FC' : '#F8FAFC');
        ctx.fillRect(-14, -46 + bob, 28, 5);

        ctx.fillStyle = ss || '#1E1B4B';
        ctx.beginPath();
        ctx.moveTo(-12, -74 + bob);
        ctx.lineTo(-28, -42 + bob);
        ctx.lineTo(-10, -46 + bob);
        ctx.closePath();
        ctx.fill();

        drawHead(isRage ? 16 : 15, isRage ? '#DDD6FE' : '#E2E8F0', -3);

        if (isRage) {
          ctx.fillStyle = '#F8FAFC';
          ctx.strokeStyle = outline;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(-10, -80 + bob);
          ctx.lineTo(-22, -98 + bob);
          ctx.lineTo(-4, -84 + bob);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(6, -80 + bob);
          ctx.lineTo(18, -98 + bob);
          ctx.lineTo(11, -83 + bob);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }

        ctx.fillStyle = '#FDE047';
        if (isRage) {
          ctx.fillRect(-2, -79 + bob, 4, 2.5);
          ctx.fillRect(6, -79 + bob, 4, 2.5);
          ctx.fillRect(-1, -73 + bob, 5, 3);
          ctx.fillRect(6, -73 + bob, 5, 3);
          ctx.fillRect(0, -67 + bob, 4, 2.5);
          ctx.fillRect(6, -67 + bob, 4, 2.5);
        } else {
          ctx.fillRect(2, -73 + bob, 5, 3);
          ctx.fillRect(9, -73 + bob, 4, 3);
        }

        drawArm(isRage ? '#3B0764' : sp || '#31102F', isRage ? '#DDD6FE' : '#E2E8F0');
        const bladeLen = isRage ? 68 : 38;
        ctx.fillStyle = isRage ? '#581C87' : sp || '#F8FAFC';
        ctx.strokeStyle = sa || (isRage ? '#F8FAFC' : '#94A3B8');
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(18 + armPunch, -52 + bob);
        ctx.lineTo(18 + armPunch + bladeLen, -55 + bob);
        ctx.lineTo(24 + armPunch + bladeLen, -51 + bob);
        ctx.lineTo(18 + armPunch, -47 + bob);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        if (isRage) {
          ctx.fillStyle = '#FDE047';
          for (let ex = 28; ex < 18 + bladeLen - 8; ex += 14) {
            ctx.beginPath();
            ctx.arc(ex + armPunch, -51 + bob, 2.2, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        break;
      }

      case 'goku': {
        const gokuHair =
          sid === 'skin_goku_ssj'
            ? '#FACC15'
            : sid === 'skin_goku_god'
              ? '#E11D48'
              : sid === 'skin_goku_ui'
                ? '#E2E8F0'
                : '#09090B';
        const giColor = sid === 'skin_goku_ui' ? '#0F172A' : sp || '#F97316';
        const sashColor = sid === 'skin_goku_ui' ? '#38BDF8' : ss || '#1D4ED8';

        if (isRage) {
          ctx.strokeStyle = '#78350F';
          ctx.lineWidth = 6;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-14, -26 + bob);
          ctx.quadraticCurveTo(-36, -24 + Math.sin(t * 7) * 8, -32, -48 + bob);
          ctx.stroke();

          drawLegs('#78350F', '#451A03');
          drawTorso(44, 42, '#78350F');
          ctx.fillStyle = '#B45309';
          ctx.fillRect(-13, -58 + bob, 28, 22);
          ctx.fillStyle = ss || '#1E293B';
          ctx.fillRect(-20, -64 + bob, 40, 8);
          ctx.fillStyle = sa || '#FACC15';
          ctx.fillRect(-20, -62 + bob, 8, 8);
          ctx.fillRect(12, -62 + bob, 8, 8);

          drawHead(18, '#78350F', -6);
          ctx.fillStyle = '#78350F';
          ctx.strokeStyle = outline;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(-12, -80 + bob);
          ctx.lineTo(-24, -88 + bob);
          ctx.lineTo(-10, -70 + bob);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#B45309';
          ctx.beginPath();
          ctx.roundRect(4, -74 + bob, 18, 12, 5);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(10, -66 + bob, 3, 4);
          ctx.fillRect(16, -66 + bob, 3, 4);
          ctx.fillStyle = '#EF4444';
          ctx.fillRect(4, -80 + bob, 6, 3.5);
          ctx.fillRect(12, -80 + bob, 5, 3.5);

          drawArm('#78350F', '#92400E');
        } else {
          drawLegs(giColor, sashColor);
          drawTorso(33, 37, giColor);
          ctx.fillStyle = sashColor;
          ctx.beginPath();
          ctx.moveTo(-7, -64 + bob);
          ctx.lineTo(2, -48 + bob);
          ctx.lineTo(9, -64 + bob);
          ctx.closePath();
          ctx.fill();
          ctx.fillRect(-16, -37 + bob, 32, 7);

          drawHead(15, '#FDBA74', -3);
          ctx.fillStyle = gokuHair;
          ctx.strokeStyle = outline;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(-14, -73 + bob);
          ctx.lineTo(-26, -82 + bob);
          ctx.lineTo(-14, -83 + bob);
          ctx.lineTo(-18, -96 + bob);
          ctx.lineTo(-4, -87 + bob);
          ctx.lineTo(2, -98 + bob);
          ctx.lineTo(10, -86 + bob);
          ctx.lineTo(21, -88 + bob);
          ctx.lineTo(14, -75 + bob);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = sid === 'skin_goku_ui' ? '#38BDF8' : '#0F172A';
          ctx.fillRect(4, -73 + bob, 5, 3);
          drawArm('#FDBA74', sashColor);
        }
        break;
      }

      case 'ryu': {
        // Ishigori Ryu (Jujutsu Kaisen): dark trench coat with white fur collar, iconic pompadour cannon hair
        drawLegs('#0F172A', '#1E293B');
        drawTorso(34, 38, '#1E293B');
        // White inner shirt & pink cursed energy chest crest
        ctx.fillStyle = '#F8FAFC';
        ctx.fillRect(-7, -62 + bob, 14, 24);
        ctx.fillStyle = isRage ? '#F43F5E' : '#EC4899';
        ctx.beginPath();
        ctx.arc(0, -50 + bob, 4, 0, Math.PI * 2);
        ctx.fill();
        // Fur coat collar
        ctx.fillStyle = '#E2E8F0';
        ctx.strokeStyle = outline;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(0, -64 + bob, 18, 5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        drawHead(14, '#FDE6C4', -2);
        // Iconic pompadour cannon hair pointing forward
        ctx.fillStyle = '#0F172A';
        ctx.strokeStyle = '#EC4899';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-14, -74 + bob);
        ctx.lineTo(-10, -90 + bob);
        ctx.lineTo(14, -92 + bob);
        ctx.lineTo(25, -80 + bob);
        ctx.lineTo(12, -73 + bob);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Glowing forehead cannon tip
        ctx.fillStyle = '#F472B6';
        ctx.beginPath();
        ctx.arc(21, -80 + bob, 3.5, 0, Math.PI * 2);
        ctx.fill();
        // Eye
        ctx.fillStyle = '#0F172A';
        ctx.fillRect(4, -74 + bob, 5, 2.8);
        drawArm('#1E293B', '#EC4899');
        break;
      }

      case 'hakari': {
        // Kinji Hakari (Jujutsu Kaisen): supports custom skin palettes (Tokyo, Fever, Crimson Train, 777 Jackpot)
        const isFever = sid === 'skin_hakari_fever';
        const isCrimson = sid === 'skin_hakari_crimson';
        const isJackpot = sid === 'skin_hakari_jackpot';

        const legColor = ss || '#0F172A';
        const shoeColor = isJackpot ? '#FACC15' : isCrimson ? '#9F1239' : isFever ? '#5B21B6' : '#334155';
        const jacketColor = sp || '#1E293B';
        const shirtColor = isFever ? '#FCE7F3' : isCrimson ? '#18181B' : isJackpot ? '#FEF9C3' : '#F8FAFC';
        const energyColor = isRage ? (isJackpot ? '#FDE047' : sa || '#4ADE80') : sa || '#86EFAC';
        const hairBase = isJackpot ? '#064E3B' : isCrimson ? '#450A0A' : isFever ? '#3B0764' : '#1E293B';
        const hairTop = isJackpot ? '#FDE047' : isCrimson ? '#FB7185' : isFever ? '#F472B6' : '#FACC15';
        const eyeGlow = isRage || isJackpot ? (isJackpot ? '#4ADE80' : sa || '#4ADE80') : isFever ? '#E879F9' : isCrimson ? '#FACC15' : '#0F172A';

        drawLegs(legColor, shoeColor);
        // Open Jujutsu jacket over shirt
        drawTorso(35, 38, jacketColor);
        ctx.fillStyle = shirtColor;
        ctx.fillRect(-9, -62 + bob, 18, 25);
        // Cursed energy lapel / Idle Death Gamble glow
        ctx.fillStyle = energyColor;
        ctx.fillRect(-11, -63 + bob, 3, 26);
        ctx.fillRect(8, -63 + bob, 3, 26);
        // Jackpot gold trim & emblem on legendary / crimson skins
        if (isJackpot || isCrimson) {
          ctx.fillStyle = '#FACC15';
          ctx.fillRect(-16, -63 + bob, 32, 3);
          ctx.beginPath();
          ctx.arc(0, -49 + bob, 3.5, 0, Math.PI * 2);
          ctx.fill();
        }
        // Belt buckle
        ctx.fillStyle = isJackpot ? '#FACC15' : '#94A3B8';
        ctx.fillRect(-16, -37 + bob, 32, 5);
        ctx.fillStyle = isRage ? energyColor : isJackpot ? '#4ADE80' : '#E2E8F0';
        ctx.fillRect(-4, -38 + bob, 8, 7);

        drawHead(14, '#FDE6C4', -2);
        // Dark shaved/undercut hair base
        ctx.fillStyle = hairBase;
        ctx.fillRect(-13, -80 + bob, 25, 8);
        // Iconic spiky hair tufts on top
        ctx.fillStyle = hairTop;
        ctx.strokeStyle = isJackpot ? '#4ADE80' : outline;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-14, -77 + bob);
        ctx.lineTo(-17, -89 + bob);
        ctx.lineTo(-7, -84 + bob);
        ctx.lineTo(-3, -95 + bob);
        ctx.lineTo(5, -86 + bob);
        ctx.lineTo(13, -93 + bob);
        ctx.lineTo(18, -81 + bob);
        ctx.lineTo(12, -76 + bob);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Confident smirk & glowing eyes
        ctx.fillStyle = eyeGlow;
        ctx.fillRect(4, -73 + bob, 5, 3);
        ctx.fillStyle = '#F8FAFC';
        ctx.fillRect(5, -66 + bob, 7, 2);
        // Arms with cursed energy wrap
        drawArm('#FDE6C4', energyColor);
        break;
      }

      case 'luffy': {
        // Monkey D. Luffy: supports Gear 2, Gear 3, Gear 4, Gear 5, and Prime skins + live Gear 4/5 transforms!
        const isGear2 = sid === 'skin_luffy_gear2';
        const isGear3 = sid === 'skin_luffy_gear3';
        const isGear4Skin = sid === 'skin_luffy_gear4' || luffyGear4Active;
        const isGear5 = sid === 'skin_luffy_gear5' || isRage;

        const skinTone = isGear5 ? '#F8FAFC' : isGear2 ? '#FBCFE8' : '#FDE6C4';
        const vestColor = isGear5 ? '#FFFFFF' : isGear4Skin ? '#7F1D1D' : sp || '#DC2626';
        const shortsColor = isGear5 ? '#F1F5F9' : ss || '#1E3A8A';
        const sashColor = isGear5 ? '#C084FC' : sa || '#FACC15';
        const armColor = isGear4Skin || isGear3 ? '#18181B' : skinTone;
        const fistTrim = isGear5 ? '#FEF08A' : isGear4Skin ? '#EF4444' : '#FACC15';

        drawLegs(shortsColor, '#92400E');
        // Torso & iconic open red vest
        drawTorso(isGear4Skin ? 40 : 34, 38, vestColor);
        ctx.fillStyle = skinTone;
        ctx.fillRect(-8, -62 + bob, 16, 25);
        // X-shaped chest scar
        ctx.strokeStyle = isGear5 ? '#CBD5E1' : '#B91C1C';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-5, -56 + bob);
        ctx.lineTo(5, -46 + bob);
        ctx.moveTo(5, -56 + bob);
        ctx.lineTo(-5, -46 + bob);
        ctx.stroke();
        // Yellow / purple sash belt
        ctx.fillStyle = sashColor;
        ctx.fillRect(-17, -38 + bob, 34, 6);

        // Gear 5 white floating cloud scarf behind shoulders
        if (isGear5) {
          ctx.fillStyle = 'rgba(255,255,255,0.92)';
          ctx.beginPath();
          ctx.arc(-18, -62 + bob, 8, 0, Math.PI * 2);
          ctx.arc(18, -62 + bob, 8, 0, Math.PI * 2);
          ctx.arc(0, -68 + bob, 7, 0, Math.PI * 2);
          ctx.fill();
        }

        drawHead(14, skinTone, -2);
        // Hair
        ctx.fillStyle = isGear5 ? '#FFFFFF' : '#0F172A';
        ctx.beginPath();
        ctx.arc(0, -78 + bob, 14, Math.PI, Math.PI * 2);
        ctx.fill();
        // Iconic Straw Hat (unless in full Gear 5 cloud hair!)
        if (!isGear5) {
          ctx.fillStyle = '#FACC15';
          ctx.strokeStyle = outline;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.ellipse(0, -82 + bob, 22, 5.5, -0.05, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(0, -83 + bob, 12, Math.PI, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          // Red hat ribbon
          ctx.fillStyle = '#DC2626';
          ctx.fillRect(-12, -85 + bob, 24, 3.5);
        } else {
          // Wild spiky white Nika hair flames
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.moveTo(-14, -78 + bob);
          ctx.lineTo(-18, -94 + bob);
          ctx.lineTo(-6, -88 + bob);
          ctx.lineTo(0, -98 + bob);
          ctx.lineTo(8, -88 + bob);
          ctx.lineTo(18, -93 + bob);
          ctx.lineTo(14, -78 + bob);
          ctx.closePath();
          ctx.fill();
        }
        // Eyes & grin
        ctx.fillStyle = isGear5 ? '#EF4444' : '#0F172A';
        ctx.fillRect(4, -73 + bob, 4.5, 3);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(3, -67 + bob, 8, 2.5);
        drawArm(armColor, fistTrim);
        break;
      }

      case 'jungle_boy': {
        // Jungle Boy: wild tribal warrior with emerald headband, leaf tunic, dual wood blades & jungle Rage aura
        const tunicColor = sp || '#15803D';
        const trimColor = sa || '#84CC16';
        const woodColor = ss || '#78350F';
        const skinTone = '#D9A066';

        drawLegs(woodColor, '#3F6212');
        // Leaf cape / vines swaying behind
        ctx.fillStyle = isRage ? '#22C55E' : '#166534';
        ctx.beginPath();
        ctx.moveTo(-14, -60 + bob);
        ctx.lineTo(-28 - Math.sin(t * 8) * 4, -22 + bob);
        ctx.lineTo(-6, -28 + bob);
        ctx.closePath();
        ctx.fill();

        drawTorso(34, 38, skinTone);
        // Diagonal leaf shoulder sash
        ctx.fillStyle = tunicColor;
        ctx.beginPath();
        ctx.moveTo(-16, -62 + bob);
        ctx.lineTo(-2, -62 + bob);
        ctx.lineTo(17, -28 + bob);
        ctx.lineTo(4, -28 + bob);
        ctx.closePath();
        ctx.fill();
        // Leaf waist skirt
        ctx.fillStyle = trimColor;
        ctx.beginPath();
        ctx.moveTo(-18, -32 + bob);
        ctx.lineTo(18, -32 + bob);
        ctx.lineTo(22, -16 + bob);
        ctx.lineTo(8, -22 + bob);
        ctx.lineTo(0, -14 + bob);
        ctx.lineTo(-8, -22 + bob);
        ctx.lineTo(-22, -16 + bob);
        ctx.closePath();
        ctx.fill();

        drawHead(14, skinTone, -2);
        // Wild messy hair
        ctx.fillStyle = isRage ? '#14532D' : '#451A03';
        ctx.beginPath();
        ctx.moveTo(-16, -78 + bob);
        ctx.lineTo(-20, -90 + bob);
        ctx.lineTo(-8, -86 + bob);
        ctx.lineTo(-2, -97 + bob);
        ctx.lineTo(7, -87 + bob);
        ctx.lineTo(17, -92 + bob);
        ctx.lineTo(15, -78 + bob);
        ctx.closePath();
        ctx.fill();
        // Emerald headband + flying tails
        ctx.fillStyle = isRage ? '#4ADE80' : '#22C55E';
        ctx.fillRect(-14, -81 + bob, 28, 4.5);
        ctx.beginPath();
        ctx.moveTo(-14, -80 + bob);
        ctx.lineTo(-28, -74 + Math.sin(t * 10) * 4 + bob);
        ctx.lineTo(-24, -69 + Math.sin(t * 10) * 4 + bob);
        ctx.lineTo(-14, -76 + bob);
        ctx.closePath();
        ctx.fill();
        // Determined eyes
        ctx.fillStyle = isRage ? '#4ADE80' : '#0F172A';
        ctx.fillRect(4, -73 + bob, 4.5, 3);
        // Arms with wooden claw bracers
        drawArm(skinTone, trimColor);
        ctx.fillStyle = '#E5E7EB';
        ctx.beginPath();
        ctx.moveTo(22, -46 + bob);
        ctx.lineTo(36, -54 + bob);
        ctx.lineTo(28, -42 + bob);
        ctx.closePath();
        ctx.fill();
        break;
      }

      case 'spiderman': {
        const isVenom = skinDef?.id === 'skin_spiderman_venom';
        if (isVenom) {
          // VENOM SYMBIOTE MODEL: bulky obsidian-black alien beast, writhing tendrils, jagged white eyes, fanged grin & white chest spider!
          const symBody = '#09090B';
          const symHighlight = '#1E1B4B';
          // Writhing symbiote tendrils behind shoulders
          ctx.strokeStyle = '#09090B';
          ctx.lineWidth = 4.5;
          ctx.lineCap = 'round';
          for (let i = -1; i <= 1; i++) {
            const wave = Math.sin(t * 7 + i * 2.1) * 7;
            ctx.beginPath();
            ctx.moveTo(-10 + i * 6, -62 + bob);
            ctx.quadraticCurveTo(-28 - i * 6, -78 + wave + bob, -38 - Math.abs(i) * 8, -94 + wave * 1.4 + bob);
            ctx.stroke();
            ctx.strokeStyle = 'rgba(192, 132, 252, 0.55)';
            ctx.lineWidth = 1.4;
            ctx.stroke();
            ctx.strokeStyle = '#09090B';
            ctx.lineWidth = 4.5;
          }
          drawLegs(symBody, symHighlight);
          // Bulky muscular torso
          drawTorso(42, 44, symBody);
          // Glossy purple-blue symbiote highlight along chest rim
          ctx.fillStyle = 'rgba(147, 51, 234, 0.28)';
          ctx.beginPath();
          ctx.ellipse(-6, -54 + bob, 9, 14, -0.35, 0, Math.PI * 2);
          ctx.fill();
          // Jagged iconic white Venom spider emblem on chest
          ctx.fillStyle = '#F8FAFC';
          ctx.beginPath();
          ctx.moveTo(0, -56 + bob);
          ctx.lineTo(5, -48 + bob);
          ctx.lineTo(3, -38 + bob);
          ctx.lineTo(0, -34 + bob);
          ctx.lineTo(-3, -38 + bob);
          ctx.lineTo(-5, -48 + bob);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = '#F8FAFC';
          ctx.lineWidth = 2.2;
          for (const side of [-1, 1]) {
            ctx.beginPath();
            ctx.moveTo(side * 4, -50 + bob);
            ctx.lineTo(side * 15, -59 + bob);
            ctx.moveTo(side * 5, -46 + bob);
            ctx.lineTo(side * 17, -48 + bob);
            ctx.moveTo(side * 4, -42 + bob);
            ctx.lineTo(side * 15, -35 + bob);
            ctx.stroke();
          }
          // Oversized Venom Head (center: 0, -71 + bob, r = 17)
          const venomCy = -71 + bob;
          const venomR = 17;
          drawHead(venomR, symBody, -3);
          ctx.save();
          ctx.beginPath();
          ctx.arc(0, venomCy, venomR - 1.2, 0, Math.PI * 2);
          ctx.clip();
          // Symmetric aggressive sweeping white symbiote eyes
          for (const side of [-1, 1]) {
            ctx.fillStyle = '#FFFFFF';
            ctx.beginPath();
            ctx.moveTo(side * 2, venomCy - 1);
            ctx.lineTo(side * 13.5, venomCy - 9);
            ctx.quadraticCurveTo(side * 14, venomCy - 1, side * 9.5, venomCy + 1.5);
            ctx.quadraticCurveTo(side * 5, venomCy + 2.5, side * 2, venomCy - 1);
            ctx.closePath();
            ctx.fill();
          }
          // Wide symmetric fanged grin
          ctx.fillStyle = '#7F1D1D';
          ctx.beginPath();
          ctx.moveTo(-12, venomCy + 5);
          ctx.quadraticCurveTo(0, venomCy + 13.5, 12, venomCy + 5);
          ctx.lineTo(10.5, venomCy + 11);
          ctx.quadraticCurveTo(0, venomCy + 16, -10.5, venomCy + 11);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          for (let i = -3; i <= 3; i++) {
            const tx = i * 3.1;
            ctx.beginPath();
            ctx.moveTo(tx - 1.2, venomCy + 6.8 + Math.abs(i) * -0.45);
            ctx.lineTo(tx, venomCy + 10.6 - Math.abs(i) * 0.3);
            ctx.lineTo(tx + 1.2, venomCy + 6.8 + Math.abs(i) * -0.45);
            ctx.fill();
          }
          ctx.restore();
          // Whipping Venom tongue
          ctx.strokeStyle = '#EF4444';
          ctx.lineWidth = 3.2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(2, venomCy + 9.5);
          ctx.quadraticCurveTo(16, venomCy + 16 + Math.sin(t * 14) * 4, 24, venomCy + 6 + Math.cos(t * 14) * 5);
          ctx.stroke();
          // Massive clawed arm
          drawArm(symBody, symHighlight);
          ctx.strokeStyle = '#F8FAFC';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(22, -48 + bob);
          ctx.lineTo(31, -50 + bob);
          ctx.moveTo(22, -44 + bob);
          ctx.lineTo(32, -44 + bob);
          ctx.moveTo(22, -40 + bob);
          ctx.lineTo(30, -37 + bob);
          ctx.stroke();
        } else {
          // CLASSIC SPIDER-MAN SUIT (never changes color across Tobey / Andrew / Tom Holland / Prime!)
          const suitRed = '#DC2626';
          const suitBlue = '#1D4ED8';
          const suitDark = '#0F172A';
          drawLegs(suitBlue, suitRed);
          // Red & Blue classic Spider-Man torso
          drawTorso(33, 38, suitRed);
          // Classic blue side panels
          ctx.fillStyle = suitBlue;
          ctx.fillRect(-16, -54 + bob, 7, 25);
          ctx.fillRect(9, -54 + bob, 7, 25);
          // Red belt stripe
          ctx.fillStyle = suitRed;
          ctx.fillRect(-16, -32 + bob, 32, 6);
          // Symmetric chest web grid lines
          ctx.strokeStyle = 'rgba(15, 23, 42, 0.36)';
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          for (const wy of [-59, -51, -43, -36]) {
            ctx.moveTo(-9, wy + bob);
            ctx.lineTo(9, wy + bob);
          }
          for (const wx of [-4.5, 0, 4.5]) {
            ctx.moveTo(wx, -63 + bob);
            ctx.lineTo(wx, -32 + bob);
          }
          ctx.stroke();
          // Crisp black spider emblem on chest
          ctx.fillStyle = suitDark;
          ctx.beginPath();
          ctx.ellipse(0, -49 + bob, 2.8, 4.6, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = suitDark;
          ctx.lineWidth = 1.4;
          for (const side of [-1, 1]) {
            ctx.beginPath();
            ctx.moveTo(side * 2, -52 + bob);
            ctx.lineTo(side * 8, -56 + bob);
            ctx.moveTo(side * 2, -50 + bob);
            ctx.lineTo(side * 9, -50 + bob);
            ctx.moveTo(side * 2, -47 + bob);
            ctx.lineTo(side * 8, -42 + bob);
            ctx.stroke();
          }
          // Classic red Spider-Man mask (true center: hx = 0, hy = -70 + bob, r = 14.5)
          const headCy = -70 + bob;
          const headR = 14.5;
          drawHead(headR, suitRed, -2);
          // Symmetric black web-line grid clipped tightly inside mask circle
          ctx.save();
          ctx.beginPath();
          ctx.arc(0, headCy, headR - 1.2, 0, Math.PI * 2);
          ctx.clip();
          ctx.strokeStyle = 'rgba(15, 23, 42, 0.5)';
          ctx.lineWidth = 0.85;
          // Radial web spokes perfectly centered at (0, headCy)
          ctx.beginPath();
          for (let i = 0; i < 12; i++) {
            const ang = (i * Math.PI) / 6;
            ctx.moveTo(0, headCy);
            ctx.lineTo(Math.cos(ang) * headR, headCy + Math.sin(ang) * headR);
          }
          ctx.stroke();
          // Concentric subtle web rings
          ctx.beginPath();
          ctx.arc(0, headCy, headR * 0.42, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(0, headCy, headR * 0.78, 0, Math.PI * 2);
          ctx.stroke();
          // Subtle mask highlight on forehead for 3D depth
          ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
          ctx.beginPath();
          ctx.ellipse(0, headCy - 7.5, 6.5, 3, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          // Perfectly mirrored, crisp, expressive Spider-Man lenses (identical left & right!)
          for (const side of [-1, 1]) {
            // Bold black lens frame
            ctx.fillStyle = suitDark;
            ctx.beginPath();
            ctx.moveTo(side * 1.6, headCy + 0.2);
            ctx.quadraticCurveTo(side * 5.2, headCy - 5.2, side * 11.4, headCy - 5.4);
            ctx.quadraticCurveTo(side * 12.2, headCy + 2.2, side * 7.6, headCy + 4.3);
            ctx.quadraticCurveTo(side * 3.8, headCy + 4.2, side * 1.6, headCy + 0.2);
            ctx.closePath();
            ctx.fill();
            // Bright white expressive inner lens
            ctx.fillStyle = '#FFFFFF';
            ctx.beginPath();
            ctx.moveTo(side * 3.0, headCy + 0.3);
            ctx.quadraticCurveTo(side * 5.8, headCy - 3.6, side * 10.0, headCy - 3.7);
            ctx.quadraticCurveTo(side * 10.5, headCy + 1.5, side * 7.2, headCy + 3.0);
            ctx.quadraticCurveTo(side * 4.4, headCy + 2.9, side * 3.0, headCy + 0.3);
            ctx.closePath();
            ctx.fill();
            // Subtle cool silver shine inside lower corner
            ctx.fillStyle = 'rgba(148, 163, 184, 0.32)';
            ctx.beginPath();
            ctx.moveTo(side * 4.2, headCy + 1.1);
            ctx.quadraticCurveTo(side * 7.2, headCy + 2.3, side * 9.2, headCy + 0.8);
            ctx.quadraticCurveTo(side * 7.5, headCy + 3.0, side * 4.2, headCy + 1.1);
            ctx.closePath();
            ctx.fill();
          }
          // Agile arm with red glove + web-shooter cuff
          drawArm(suitBlue, suitRed);
          ctx.fillStyle = '#E2E8F0';
          ctx.fillRect(19, -47 + bob, 4, 4);
          if (isRage) {
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(0, -52 + bob, 42 + Math.sin(t * 14) * 3, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
        break;
      }

      case 'boss_void_emperor': {
        // Hắc Đế Hư Không: Armored dark sovereign cloak, horned crown, glowing void runes & abyss blade
        drawLegs('#1E1B4B', '#090D14');
        // Flowing Royal Void Cloak behind torso
        ctx.fillStyle = isRage ? '#450A0A' : '#1E1B4B';
        ctx.strokeStyle = isRage ? '#F43F5E' : '#A855F7';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(-18, -64 + bob);
        ctx.lineTo(-32, -8 + bob);
        ctx.lineTo(14, -8 + bob);
        ctx.lineTo(14, -64 + bob);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        drawTorso(38, 42, '#0F172A');
        // Chestplate Void Core
        ctx.fillStyle = isRage ? '#EF4444' : '#A855F7';
        ctx.beginPath();
        ctx.moveTo(0, -56 + bob);
        ctx.lineTo(10, -45 + bob);
        ctx.lineTo(0, -34 + bob);
        ctx.lineTo(-10, -45 + bob);
        ctx.closePath();
        ctx.fill();

        // Shoulder Pauldrons
        ctx.fillStyle = '#312E81';
        ctx.strokeStyle = '#C084FC';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(-18, -60 + bob, 9, 0, Math.PI * 2);
        ctx.arc(18, -60 + bob, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Head + Horned Obsidian Crown
        drawHead(15, '#1E1B4B', -4);
        ctx.fillStyle = '#090D14';
        ctx.strokeStyle = '#A855F7';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-12, -79 + bob);
        ctx.lineTo(-22, -104 + bob);
        ctx.lineTo(-5, -86 + bob);
        ctx.lineTo(0, -108 + bob);
        ctx.lineTo(6, -86 + bob);
        ctx.lineTo(22, -104 + bob);
        ctx.lineTo(13, -79 + bob);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Glowing Emperor Eyes
        ctx.fillStyle = isRage ? '#FACC15' : '#E879F9';
        ctx.fillRect(2, -75 + bob, 6, 3.5);
        ctx.fillRect(10, -75 + bob, 5, 3.5);

        drawArm('#312E81', '#C084FC');
        // Massive Void Sovereign Greatsword
        ctx.fillStyle = isRage ? '#7F1D1D' : '#3B0764';
        ctx.strokeStyle = isRage ? '#FCA5A5' : '#E879F9';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(18 + armPunch, -54 + bob);
        ctx.lineTo(74 + armPunch, -62 + bob);
        ctx.lineTo(84 + armPunch, -52 + bob);
        ctx.lineTo(72 + armPunch, -43 + bob);
        ctx.lineTo(18 + armPunch, -46 + bob);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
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

  private drawRaidTelegraphs(
    ctx: CanvasRenderingContext2D,
    telegraphs: RaidTelegraphWarning[],
    map: MapDef,
    time: number
  ): void {
    for (const tel of telegraphs) {
      const progress = Math.max(0, Math.min(1, 1 - tel.remaining / Math.max(0.1, tel.duration)));
      const pulse = 0.28 + Math.sin(time * 16) * 0.08;
      ctx.save();

      if (tel.kind === 'cone') {
        ctx.fillStyle = `${tel.color}30`;
        ctx.strokeStyle = tel.color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(tel.x - tel.w * 0.5, tel.y - tel.h * 0.5, tel.w, tel.h, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = `${tel.color}55`;
        ctx.fillRect(tel.x - (tel.w * 0.5) * progress, tel.y - tel.h * 0.5, tel.w * progress, tel.h);
      } else if (tel.kind === 'ring') {
        ctx.fillStyle = `${tel.color}28`;
        ctx.strokeStyle = tel.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(tel.x, tel.y, tel.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = `${tel.color}48`;
        ctx.beginPath();
        ctx.arc(tel.x, tel.y, Math.max(6, tel.radius * progress), 0, Math.PI * 2);
        ctx.fill();
      } else if (tel.kind === 'line') {
        const isFullWidth = tel.w >= map.worldWidth * 0.75;
        ctx.fillStyle = `${tel.color}28`;
        ctx.strokeStyle = tel.color;
        ctx.lineWidth = 2.5;
        if (isFullWidth) {
          ctx.fillRect(0, tel.y - tel.h * 0.5, map.worldWidth, tel.h);
          ctx.strokeRect(0, tel.y - tel.h * 0.5, map.worldWidth, tel.h);
          ctx.fillStyle = `${tel.color}66`;
          ctx.fillRect(0, tel.y - (tel.h * 0.5) * progress, map.worldWidth, tel.h * progress);
        } else {
          const lx = tel.x - tel.w * 0.5;
          const ly = tel.y - tel.h * 0.5;
          ctx.fillRect(lx, ly, tel.w, tel.h);
          ctx.strokeRect(lx, ly, tel.w, tel.h);
          ctx.fillStyle = `${tel.color}66`;
          ctx.fillRect(tel.x - (tel.w * 0.5) * progress, ly, tel.w * progress, tel.h);
        }
      } else if (tel.kind === 'meteor') {
        ctx.fillStyle = `${tel.color}24`;
        ctx.fillRect(tel.x - tel.radius * 0.35, Math.max(0, map.groundY - 260), tel.radius * 0.7, 256);
        ctx.fillStyle = `${tel.color}36`;
        ctx.strokeStyle = tel.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(tel.x, map.groundY - 4, tel.radius, 20, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        const dropY = map.groundY - (1 - progress) * 280;
        ctx.fillStyle = tel.color;
        ctx.beginPath();
        ctx.arc(tel.x, dropY, 20, 0, Math.PI * 2);
        ctx.fill();
      } else if (tel.kind === 'mark') {
        ctx.strokeStyle = '#FACC15';
        ctx.fillStyle = `rgba(250, 204, 21, ${pulse * 0.6})`;
        ctx.lineWidth = 3;
        ctx.setLineDash([10, 6]);
        ctx.beginPath();
        ctx.arc(tel.x, tel.y, tel.radius, time * 3, time * 3 + Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (tel.kind === 'collapse') {
        ctx.fillStyle = `rgba(239, 68, 68, ${0.14 + progress * 0.22})`;
        ctx.fillRect(0, 0, map.worldWidth, map.groundY);
        const safeX = tel.safeX ?? map.worldWidth * 0.5;
        const safeR = tel.safeRadius ?? 115;
        ctx.fillStyle = 'rgba(16, 185, 129, 0.26)';
        ctx.strokeStyle = '#34D399';
        ctx.lineWidth = 3.5;
        ctx.fillRect(safeX - safeR, map.groundY - 220, safeR * 2, 220);
        ctx.strokeRect(safeX - safeR, map.groundY - 220, safeR * 2, 220);
        ctx.font = '800 14px "Barlow Condensed", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#34D399';
        ctx.fillText('VÙNG AN TOÀN', safeX, map.groundY - 230);
      }

      if (tel.kind !== 'collapse' && tel.label && tel.label.trim().length > 0) {
        ctx.font = '800 13px "Barlow Condensed", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(`${tel.label} (${tel.remaining.toFixed(1)}s)`, tel.x, Math.max(90, tel.y - 68));
      }
      ctx.restore();
    }
  }

  private drawRaidPillars(
    ctx: CanvasRenderingContext2D,
    pillars: RaidPillarEntity[],
    time: number
  ): void {
    for (const p of pillars) {
      if (p.hp <= 0) continue;
      ctx.save();
      ctx.translate(p.x, p.y);
      const ratio = Math.max(0, Math.min(1, p.hp / Math.max(1, p.maxHp)));
      const flash = p.hitFlashTimer > 0;

      // Obsidian Crystal Pillar
      ctx.fillStyle = flash ? '#FFFFFF' : '#3B0764';
      ctx.strokeStyle = '#C084FC';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-22, 0);
      ctx.lineTo(-18, -96);
      ctx.lineTo(0, -116 + Math.sin(time * 5) * 4);
      ctx.lineTo(18, -96);
      ctx.lineTo(22, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Glowing Void Core Rune
      ctx.fillStyle = '#E879F9';
      ctx.beginPath();
      ctx.arc(0, -56, 8 + Math.sin(time * 8) * 2, 0, Math.PI * 2);
      ctx.fill();

      // Pillar HP Bar
      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.fillRect(-30, -134, 60, 8);
      ctx.fillStyle = '#C084FC';
      ctx.fillRect(-28, -132, 56 * ratio, 4);
      ctx.font = '800 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#F3E8FF';
      ctx.fillText(`TRỤ ${Math.ceil(p.hp)}`, 0, -142);
      ctx.restore();
    }
  }

  private drawWeatherOverlay(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    time: number,
    weather: WeatherType,
    quality: GraphicsQuality
  ): void {
    this.weatherRenderer.drawOverlay(ctx, w, h, time, weather, quality);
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
      ctx.fillStyle = `${cutin.primaryColor}24`;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(w, h) * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `${cutin.accentColor}2C`;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(w, h) * 0.22, 0, Math.PI * 2);
      ctx.fill();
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

        ctx.strokeStyle = 'rgba(245, 158, 11, 0.3)';
        ctx.lineWidth = 18;
        ctx.beginPath();
        ctx.arc(0, 0, 74, 0, Math.PI * 2);
        ctx.stroke();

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
            ctx.arc(Math.cos(a) * dist, Math.sin(a) * dist, Math.max(0.5, 10 * (1 - k * 0.5)), 0, Math.PI * 2);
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
          ctx.arc(0, 0, Math.max(1, ringR - r * 24), p * (4 + r * 2), p * (4 + r * 2) + Math.PI * 1.55);
          ctx.stroke();
        }
        // Six Eyes pair
        const eyeOpen = Math.max(0.05, Math.min(1, p * 3.2));
        for (const side of [-1, 1]) {
          ctx.save();
          ctx.translate(side * 44, -6);
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.ellipse(0, 0, 26, Math.max(0.5, 14 * eyeOpen), 0, 0, Math.PI * 2);
          ctx.fill();
          if (eyeOpen > 0.25) {
            ctx.fillStyle = '#38BDF8';
            ctx.beginPath();
            ctx.arc(0, 0, Math.max(0.5, 10 * eyeOpen), 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#E0F2FE';
            ctx.beginPath();
            ctx.arc(2, -2, Math.max(0.5, 4 * eyeOpen), 0, Math.PI * 2);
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
        ctx.fillStyle = 'rgba(239, 68, 68, 0.28)';
        ctx.beginPath();
        ctx.arc(0, 0, 92, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#991B1B';
        ctx.beginPath();
        ctx.arc(0, 0, 76, 0, Math.PI * 2);
        ctx.fill();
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

      case 'pyra': {
        // Ace Dai Enkai · Entei: Blazing miniature sun + cowboy hat silhouette
        const sunGrad = ctx.createRadialGradient(0, -10, 12, 0, -10, 92);
        sunGrad.addColorStop(0, '#FFFFFF');
        sunGrad.addColorStop(0.32, '#FEF08A');
        sunGrad.addColorStop(0.68, '#F97316');
        sunGrad.addColorStop(1, 'rgba(220, 38, 38, 0)');
        ctx.fillStyle = sunGrad;
        ctx.beginPath();
        ctx.arc(0, -10, 92 + Math.sin(p * 20) * 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#FEF08A';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.ellipse(0, 26, 68, 12, 0, 0, Math.PI * 2);
        ctx.stroke();
        break;
      }

      case 'glacius': {
        // Uraume Frost Calm: Crystalline ice lotus & jagged freezing lances
        ctx.save();
        ctx.rotate(p * 1.4);
        ctx.strokeStyle = '#BAE6FD';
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
        ctx.strokeStyle = '#9F1239';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, 32, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        break;
      }

      case 'volt': {
        // Kashimo Mythical Beast Amber: Cyan-gold dual lightning halo
        ctx.strokeStyle = '#22D3EE';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(0, 0, 74, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#67E8F9';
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
        // Kim Jong Un Red Alert Strategic Missile Lock & Shockwave
        ctx.strokeStyle = '#EF4444';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(0, 0, 74, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#DC2626';
        ctx.beginPath();
        ctx.moveTo(0, -76);
        ctx.lineTo(22, -16);
        ctx.lineTo(14, 52);
        ctx.lineTo(-14, 52);
        ctx.lineTo(-22, -16);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#FACC15';
        ctx.beginPath();
        ctx.arc(0, 0, 14, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'chronos': {
        // Dr. Strange Rotating Eldritch Mandala & Eye of Agamotto
        ctx.save();
        ctx.rotate(p * 2.2);
        ctx.strokeStyle = '#F59E0B';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(0, 0, 78, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#FEF08A';
        ctx.lineWidth = 3;
        ctx.strokeRect(-48, -48, 96, 96);
        ctx.rotate(Math.PI / 4);
        ctx.strokeRect(-48, -48, 96, 96);
        ctx.restore();
        ctx.fillStyle = '#22C55E';
        ctx.beginPath();
        ctx.arc(0, 0, 16, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'kensei': {
        // Tanjiro Hinokami Kagura Sun Halo + Blazing Fire Slashes
        ctx.save();
        ctx.rotate(p * 1.8);
        ctx.strokeStyle = '#F97316';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.arc(0, 0, 74, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#FEF08A';
        ctx.lineWidth = 3;
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * 52, Math.sin(a) * 52);
          ctx.lineTo(Math.cos(a) * 92, Math.sin(a) * 92);
          ctx.stroke();
        }
        ctx.restore();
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
        // Chimera Shadow Garden: swirling liquid ink pool & 3 exclusive Domain Shikigami eyes/silhouettes!
        ctx.fillStyle = 'rgba(2, 6, 23, 0.92)';
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.ellipse(0, 56, 124 * Math.min(1, p * 2.1), 24, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Expanding shadow domain rings + Shikigami emblems
        for (let r = 0; r < 3; r++) {
          ctx.strokeStyle = r === 0 ? '#38BDF8' : r === 1 ? '#10B981' : '#F43F5E';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(0, 6, 36 + r * 24 + Math.sin(p * Math.PI * 2) * 5, p * 4 + r, p * 4 + r + Math.PI * 1.4);
          ctx.stroke();
        }
        // Central hand-sign shadow core
        ctx.fillStyle = '#0F172A';
        ctx.strokeStyle = '#7DD3FC';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 6, 26, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        break;
      }

      case 'xi_beo': {
        // Golden shockwave rings & floating food energy
        for (let r = 0; r < 3; r++) {
          ctx.strokeStyle = r === 0 ? '#F59E0B' : '#84CC16';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(0, 0, (44 + r * 20) * (0.7 + p * 0.4), 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle = '#FDE047';
        ctx.beginPath();
        ctx.arc(0, 0, 22, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'goat': {
        // Twin curved horn crest & emerald storm aura
        ctx.strokeStyle = '#10B981';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(0, 0, 74, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#F59E0B';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.arc(-22, -12, 46, Math.PI * 0.7, Math.PI * 1.9);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(22, -12, 46, Math.PI * 1.1, Math.PI * 2.3);
        ctx.stroke();
        break;
      }

      case 'banana_guy': {
        // Radiant 8-banana bunch crown silhouette
        for (let b = 0; b < 8; b++) {
          const ang = -1.0 + (b / 7) * 2.0;
          ctx.save();
          ctx.rotate(ang);
          ctx.fillStyle = b % 2 === 0 ? '#FACC15' : '#FEF08A';
          ctx.strokeStyle = '#78350F';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.ellipse(0, -44 * Math.min(1, p * 1.4), 12, 44, 0.15, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
        ctx.strokeStyle = '#FEF08A';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(0, 0, 84, 0, Math.PI * 2);
        ctx.stroke();
        break;
      }

      case 'binh_tubi': {
        // Dual horizontal crimson lasers & cyber targeting reticle
        const beamSpan = 220 * Math.min(1, p * 1.4);
        ctx.fillStyle = 'rgba(239, 68, 68, 0.35)';
        ctx.fillRect(-beamSpan, -18, beamSpan * 2, 36);
        ctx.fillStyle = '#EF4444';
        ctx.fillRect(-beamSpan, -8, beamSpan * 2, 16);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(-beamSpan, -3, beamSpan * 2, 6);
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, 0, 62, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#FCA5A5';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, 82, -0.5, 0.5);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, 82, Math.PI - 0.5, Math.PI + 0.5);
        ctx.stroke();
        break;
      }

      case 'chou': {
        // Blood Moon + 6 Monster Eyes + Colossal Crescent Moon Slashes
        ctx.fillStyle = 'rgba(88, 28, 135, 0.55)';
        ctx.beginPath();
        ctx.arc(0, 0, 84, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#F8FAFC';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(10, 0, 74, -Math.PI * 0.65, Math.PI * 0.65);
        ctx.stroke();
        ctx.fillStyle = '#FDE047';
        for (let row = -1; row <= 1; row++) {
          ctx.beginPath();
          ctx.ellipse(-18, row * 22, 10, 4, 0, 0, Math.PI * 2);
          ctx.ellipse(18, row * 22, 10, 4, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }

      case 'goku': {
        // Full Moon + Colossal Oozaru Silhouette & Glowing Crimson Eyes
        ctx.fillStyle = 'rgba(250, 204, 21, 0.28)';
        ctx.beginPath();
        ctx.arc(0, -6, 86, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FEF08A';
        ctx.beginPath();
        ctx.arc(0, -6, 56, 0, Math.PI * 2);
        ctx.fill();
        // Roaring Ape Head Silhouette
        ctx.fillStyle = '#451A03';
        ctx.beginPath();
        ctx.arc(0, 8, 44, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#EF4444';
        ctx.beginPath();
        ctx.ellipse(-15, 0, 10, 4.5, 0.15, 0, Math.PI * 2);
        ctx.ellipse(15, 0, 10, 4.5, -0.15, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'ryu': {
        // Granite Blast Pompadour Cannon Emblem
        ctx.fillStyle = 'rgba(236, 72, 153, 0.35)';
        ctx.beginPath();
        ctx.arc(0, 0, 82, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#EC4899';
        ctx.beginPath();
        ctx.ellipse(26, 0, 64, 24, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.ellipse(28, 0, 48, 10, 0, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'hakari': {
        // Idle Death Gamble: green glowing pachinko shutter doors + "777" jackpot emblem
        ctx.fillStyle = 'rgba(74, 222, 128, 0.3)';
        ctx.beginPath();
        ctx.arc(0, 0, 84, 0, Math.PI * 2);
        ctx.fill();
        // Left & right metallic shutter doors
        for (const sx of [-38, 38]) {
          ctx.fillStyle = '#475569';
          ctx.strokeStyle = '#86EFAC';
          ctx.lineWidth = 4;
          ctx.fillRect(sx - 18, -56, 36, 112);
          ctx.strokeRect(sx - 18, -56, 36, 112);
          ctx.strokeStyle = '#1E293B';
          ctx.lineWidth = 3;
          for (let sy = -42; sy <= 42; sy += 14) {
            ctx.beginPath();
            ctx.moveTo(sx - 15, sy);
            ctx.lineTo(sx + 15, sy);
            ctx.stroke();
          }
        }
        ctx.fillStyle = '#86EFAC';
        ctx.font = '900 38px "Barlow Condensed", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('777', 0, 2);
        break;
      }

      case 'luffy': {
        // Straw Hat & Gear 5 Sun God emblem
        ctx.fillStyle = 'rgba(250, 204, 21, 0.28)';
        ctx.beginPath();
        ctx.arc(0, 0, 84, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FACC15';
        ctx.strokeStyle = '#92400E';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.ellipse(0, 14, 72, 18, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 10, 42, Math.PI, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#DC2626';
        ctx.fillRect(-42, 0, 84, 12);
        break;
      }

      case 'jungle_boy': {
        // Jungle Boy ancient emerald leaf & roar emblem
        ctx.fillStyle = 'rgba(34, 197, 94, 0.28)';
        ctx.beginPath();
        ctx.arc(0, 0, 86, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#15803D';
        ctx.strokeStyle = '#86EFAC';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(0, -68);
        ctx.quadraticCurveTo(64, -18, 0, 66);
        ctx.quadraticCurveTo(-64, -18, 0, -68);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = '#DCFCE7';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, -48);
        ctx.lineTo(0, 48);
        ctx.stroke();
        break;
      }

      case 'spiderman': {
        // Radial web backdrop + sharp spider silhouette emblem
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.48)';
        ctx.lineWidth = 2.5;
        for (let i = 0; i < 8; i++) {
          const a = (Math.PI * 2 * i) / 8;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a) * 92, Math.sin(a) * 92);
          ctx.stroke();
        }
        for (const r of [30, 56, 82]) {
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle = '#DC2626';
        ctx.strokeStyle = '#F8FAFC';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.ellipse(0, 10, 18, 26, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, -22, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = '#F8FAFC';
        ctx.lineWidth = 5;
        for (const side of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(side * 12, -16);
          ctx.lineTo(side * 44, -42);
          ctx.lineTo(side * 66, -18);
          ctx.moveTo(side * 16, -2);
          ctx.lineTo(side * 58, -16);
          ctx.lineTo(side * 76, 12);
          ctx.moveTo(side * 16, 14);
          ctx.lineTo(side * 54, 24);
          ctx.lineTo(side * 66, 56);
          ctx.moveTo(side * 10, 26);
          ctx.lineTo(side * 34, 52);
          ctx.lineTo(side * 28, 76);
          ctx.stroke();
        }
        break;
      }

      case 'boss_void_emperor': {
        // Void Eclipse & Crown Sovereign Silhouette
        ctx.fillStyle = 'rgba(10, 4, 24, 0.78)';
        ctx.strokeStyle = '#C084FC';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(0, 0, 74, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#A855F7';
        ctx.beginPath();
        ctx.moveTo(-44, 18);
        ctx.lineTo(-56, -42);
        ctx.lineTo(-18, -12);
        ctx.lineTo(0, -68);
        ctx.lineTo(18, -12);
        ctx.lineTo(56, -42);
        ctx.lineTo(44, 18);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#F43F5E';
        ctx.beginPath();
        ctx.arc(-18, 4, 6, 0, Math.PI * 2);
        ctx.arc(18, 4, 6, 0, Math.PI * 2);
        ctx.fill();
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
    ctx.fillText(`${cutin.charName.toUpperCase()} — KÍCH HOẠT NỘ`, 0, -17 * s);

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

const portraitRenderer = new GameRenderer();

export function renderCharacterPortraitToCanvas(
  canvas: HTMLCanvasElement,
  charId: string,
  time: number,
  animState: FighterAnimState = 'idle',
  isRage = false,
  skinDef: CharacterSkinDef | null = null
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

  ctx.save();
  ctx.translate(w * 0.5, h * 0.83);
  const scale = Math.min(w, h) / 145;
  ctx.scale(scale, scale);
  portraitRenderer.drawCharacterRig(
    ctx,
    charId,
    animState,
    time,
    false,
    isRage,
    0,
    undefined,
    skinDef?.useDefaultModel ? null : skinDef
  );
  ctx.restore();
}
