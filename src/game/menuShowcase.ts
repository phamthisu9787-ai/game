import { CHARACTERS, getCharacterById } from './characters';
import { GameEngine } from './engine';
import { MAPS } from './maps';
import { DEFAULT_SAVE_DATA, DEFAULT_SETTINGS } from './storage';
import { HudSnapshot, MatchConfig } from './types';
import { WEATHER_CATALOG } from './weather';

export class MenuBattleShowcase {
  private engine: GameEngine | null = null;
  private matchClock = 0;
  private cachedScrimW = 0;
  private cachedScrimGrad: CanvasGradient | null = null;

  private pickPairAndMap(): { mapId: string; p1Id: string; p2Id: string } {
    const map = MAPS[Math.floor(Math.random() * MAPS.length)] || MAPS[0];
    const p1 = CHARACTERS[Math.floor(Math.random() * CHARACTERS.length)] || CHARACTERS[0];
    const others = CHARACTERS.filter((c) => c.id !== p1.id);
    const p2 = others[Math.floor(Math.random() * others.length)] || CHARACTERS[1];
    return { mapId: map.id, p1Id: p1.id, p2Id: p2.id };
  }

  private ensureEngine(canvas: HTMLCanvasElement): GameEngine {
    if (this.engine) return this.engine;
    const { mapId, p1Id, p2Id } = this.pickPairAndMap();
    const config: MatchConfig = {
      mode: 'vs_bot',
      botDifficulty: 'hard',
      mapId,
      p1CharacterId: p1Id,
      p2CharacterId: p2Id,
      p1Accessories: [],
      p2Accessories: [],
      accessoryLevels: {},
      roundTime: 90,
      totalRounds: 3,
      weather: 'random',
      dynamicWeather: true,
      rageEnabled: true,
      weatherEffectsEnabled: true,
    };

    this.engine = new GameEngine(
      canvas,
      config,
      { ...DEFAULT_SETTINGS, soundEnabled: false },
      DEFAULT_SAVE_DATA,
      () => {},
      () => {},
      undefined,
      true
    );
    return this.engine;
  }

  public updateAndDraw(ctx: CanvasRenderingContext2D, w: number, h: number, dt: number): void {
    if (w <= 0 || h <= 0 || !Number.isFinite(dt) || dt <= 0) return;
    const engine = this.ensureEngine(ctx.canvas);
    this.matchClock += dt;

    const hud = engine.stepDemo(dt, w, h);

    // Draw authentic battle HUD overlay onto the video feed
    this.drawBattleHud(ctx, w, h, hud);

    // Subtle cinematic vignette & scrim so menu UI stays crisp while match video shines through
    if (!this.cachedScrimGrad || this.cachedScrimW !== w) {
      this.cachedScrimW = w;
      const scrim = ctx.createLinearGradient(0, 0, w, 0);
      scrim.addColorStop(0, 'rgba(7, 9, 16, 0.52)');
      scrim.addColorStop(0.5, 'rgba(7, 9, 16, 0.24)');
      scrim.addColorStop(1, 'rgba(7, 9, 16, 0.56)');
      this.cachedScrimGrad = scrim;
    }
    ctx.fillStyle = this.cachedScrimGrad;
    ctx.fillRect(0, 0, w, h);

    if (hud.isMatchOver || this.matchClock > 55) {
      this.matchClock = 0;
      const next = this.pickPairAndMap();
      engine.resetDemoMatch(next.mapId, next.p1Id, next.p2Id);
    }
  }

  private drawRoundedRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ): void {
    const radius = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }

  private drawBattleHud(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    hud: HudSnapshot
  ): void {
    ctx.save();
    ctx.globalAlpha = 0.88;

    const maxHudW = Math.min(w - 32, 1180);
    const startX = (w - maxHudW) * 0.5;
    const topY = Math.max(14, Math.min(26, h * 0.03));

    const centerW = Math.max(82, Math.min(110, maxHudW * 0.11));
    const sideW = (maxHudW - centerW - 24) * 0.5;
    const p1X = startX;
    const centerX = startX + sideW + 12;
    const p2X = centerX + centerW + 12;
    const barH = Math.max(14, Math.min(20, h * 0.024));

    // P1 Header (Name + Round dots + HP text)
    ctx.font = '800 16px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#F87171';
    ctx.fillText(hud.p1.name.toUpperCase(), p1X, topY + 12);

    ctx.font = '700 12px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#F8FAFC';
    ctx.fillText(`${hud.p1.hp}/${hud.p1.maxHp}`, p1X + sideW, topY + 12);

    // P1 HP Bar
    const barY = topY + 18;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    this.drawRoundedRect(ctx, p1X, barY, sideW, barH, 4);
    ctx.fill();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const p1DelayPct = Math.max(0, Math.min(1, hud.p1.delayedHp / Math.max(1, hud.p1.maxHp)));
    const p1HpPct = Math.max(0, Math.min(1, hud.p1.hp / Math.max(1, hud.p1.maxHp)));
    if (p1DelayPct > 0) {
      ctx.fillStyle = 'rgba(250, 204, 21, 0.72)';
      ctx.fillRect(p1X + 2, barY + 2, Math.max(0, (sideW - 4) * p1DelayPct), barH - 4);
    }
    if (p1HpPct > 0) {
      const p1Grad = ctx.createLinearGradient(p1X, barY, p1X + sideW, barY);
      p1Grad.addColorStop(0, '#DC2626');
      p1Grad.addColorStop(1, '#FB7185');
      ctx.fillStyle = p1Grad;
      ctx.fillRect(p1X + 2, barY + 2, Math.max(0, (sideW - 4) * p1HpPct), barH - 4);
    }

    // P1 Rage Bar
    const rageY = barY + barH + 5;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(p1X, rageY, sideW * 0.78, 7);
    ctx.fillStyle = hud.p1.isRageActive || hud.p1.rage >= 100 ? '#FACC15' : '#F97316';
    ctx.fillRect(p1X, rageY, sideW * 0.78 * Math.min(1, hud.p1.rage / 100), 7);

    // P2 Header
    ctx.font = '800 16px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#60A5FA';
    ctx.fillText(hud.p2.name.toUpperCase(), p2X + sideW, topY + 12);

    ctx.font = '700 12px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#F8FAFC';
    ctx.fillText(`${hud.p2.hp}/${hud.p2.maxHp}`, p2X, topY + 12);

    // P2 HP Bar (right-aligned)
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    this.drawRoundedRect(ctx, p2X, barY, sideW, barH, 4);
    ctx.fill();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const p2DelayPct = Math.max(0, Math.min(1, hud.p2.delayedHp / Math.max(1, hud.p2.maxHp)));
    const p2HpPct = Math.max(0, Math.min(1, hud.p2.hp / Math.max(1, hud.p2.maxHp)));
    if (p2DelayPct > 0) {
      const dw = (sideW - 4) * p2DelayPct;
      ctx.fillStyle = 'rgba(250, 204, 21, 0.72)';
      ctx.fillRect(p2X + sideW - 2 - dw, barY + 2, dw, barH - 4);
    }
    if (p2HpPct > 0) {
      const hw = (sideW - 4) * p2HpPct;
      const p2Grad = ctx.createLinearGradient(p2X + sideW, barY, p2X, barY);
      p2Grad.addColorStop(0, '#2563EB');
      p2Grad.addColorStop(1, '#38BDF8');
      ctx.fillStyle = p2Grad;
      ctx.fillRect(p2X + sideW - 2 - hw, barY + 2, hw, barH - 4);
    }

    // P2 Rage Bar
    const r2W = sideW * 0.78;
    const r2Fill = r2W * Math.min(1, hud.p2.rage / 100);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(p2X + sideW - r2W, rageY, r2W, 7);
    ctx.fillStyle = hud.p2.isRageActive || hud.p2.rage >= 100 ? '#FACC15' : '#F97316';
    ctx.fillRect(p2X + sideW - r2Fill, rageY, r2Fill, 7);

    // Center Scoreboard & Timer Box
    ctx.fillStyle = 'rgba(20, 24, 36, 0.92)';
    this.drawRoundedRect(ctx, centerX, topY, centerW, 60, 8);
    ctx.fill();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = '700 10px "Inter", sans-serif';
    ctx.fillStyle = '#94A3B8';
    ctx.fillText(`ROUND ${hud.currentRound}/${hud.totalRounds}`, centerX + centerW * 0.5, topY + 13);

    ctx.font = '800 22px "JetBrains Mono", monospace';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(
      hud.timeRemaining < 0 ? '∞' : String(Math.ceil(hud.timeRemaining)),
      centerX + centerW * 0.5,
      topY + 35
    );

    ctx.font = '800 12px "JetBrains Mono", monospace';
    ctx.fillStyle = '#F87171';
    ctx.fillText(String(hud.p1.roundsWon), centerX + centerW * 0.3, topY + 53);
    ctx.fillStyle = '#64748B';
    ctx.fillText('-', centerX + centerW * 0.5, topY + 53);
    ctx.fillStyle = '#60A5FA';
    ctx.fillText(String(hud.p2.roundsWon), centerX + centerW * 0.7, topY + 53);

    // Weather badge under scoreboard
    const wMeta = WEATHER_CATALOG[hud.weather];
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    this.drawRoundedRect(ctx, centerX + 4, topY + 65, centerW - 8, 18, 4);
    ctx.fill();
    ctx.font = '600 10px "Inter", sans-serif';
    ctx.fillStyle = wMeta.color;
    ctx.fillText(wMeta.name, centerX + centerW * 0.5, topY + 77);

    // Combo Callouts
    if (hud.p1.comboCount >= 2) {
      ctx.textAlign = 'left';
      ctx.font = '800 italic 26px "Barlow Condensed", sans-serif';
      ctx.fillStyle = '#FCD34D';
      ctx.fillText(`${hud.p1.comboCount} HITS!`, p1X + 4, rageY + 38);
    }
    if (hud.p2.comboCount >= 2) {
      ctx.textAlign = 'right';
      ctx.font = '800 italic 26px "Barlow Condensed", sans-serif';
      ctx.fillStyle = '#FCD34D';
      ctx.fillText(`${hud.p2.comboCount} HITS!`, p2X + sideW - 4, rageY + 38);
    }

    // Bottom Skill Cards (Left & Right)
    if (w >= 640) {
      const p1Def = getCharacterById(hud.p1.id);
      const p2Def = getCharacterById(hud.p2.id);
      const cardW = 86;
      const cardH = 38;
      const botY = h - cardH - 58;

      const drawSkillRow = (
        skills: typeof p1Def.skills,
        cds: [number, number, number],
        lockedCopy: boolean | undefined,
        skillsLocked: [boolean, boolean, boolean] | undefined,
        isRage: boolean,
        ox: number,
        accent: string
      ) => {
        skills.forEach((sk, idx) => {
          const cx = ox + idx * (cardW + 6);
          const cd = cds[idx];
          const locked = Boolean(skillsLocked?.[idx]) || (idx === 1 && Boolean(lockedCopy));
          ctx.fillStyle = 'rgba(20, 24, 36, 0.86)';
          this.drawRoundedRect(ctx, cx, botY, cardW, cardH, 6);
          ctx.fill();
          ctx.strokeStyle = locked ? '#F43F5E' : cd > 0 ? '#1E293B' : accent;
          ctx.lineWidth = 1;
          ctx.stroke();

          ctx.textAlign = 'left';
          ctx.font = '700 9px "JetBrains Mono", monospace';
          ctx.fillStyle = locked ? '#FB7185' : cd > 0 ? '#94A3B8' : '#E2E8F0';
          ctx.fillText(
            locked ? 'LOCKED' : cd > 0 ? `${cd.toFixed(1)}s` : 'READY',
            cx + 7,
            botY + 14
          );

          ctx.font = '600 10px "Inter", sans-serif';
          ctx.fillStyle = '#FFFFFF';
          const displaySkillName = isRage && sk.rageName ? sk.rageName : sk.name;
          const shortName = displaySkillName.length > 11 ? `${displaySkillName.slice(0, 10)}…` : displaySkillName;
          ctx.fillText(shortName, cx + 7, botY + 29);
        });
      };

      drawSkillRow(p1Def.skills, hud.p1.skillCooldowns, hud.p1.copyLockedThisRound, hud.p1.skillsLocked, hud.p1.isRageActive, p1X, 'rgba(239,68,68,0.65)');
      drawSkillRow(
        p2Def.skills,
        hud.p2.skillCooldowns,
        hud.p2.copyLockedThisRound,
        hud.p2.skillsLocked,
        hud.p2.isRageActive,
        p2X + sideW - (cardW * 3 + 12),
        'rgba(59,130,246,0.65)'
      );
    }

    // Center Round / KO Banner
    if (hud.roundBanner) {
      ctx.textAlign = 'center';
      ctx.font = '900 italic 68px "Barlow Condensed", sans-serif';
      ctx.lineWidth = 6;
      ctx.strokeStyle = 'rgba(9, 13, 20, 0.9)';
      ctx.strokeText(hud.roundBanner, w * 0.5, h * 0.45);
      ctx.fillStyle = '#FBBF24';
      ctx.fillText(hud.roundBanner, w * 0.5, h * 0.45);
    }

    ctx.restore();
  }
}
