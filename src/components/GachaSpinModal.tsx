import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { soundEngine } from '../game/audio';
import { getCachedSkinPortrait } from '../game/preloader';
import { CHARACTER_SKINS, SKIN_BALANCE } from '../game/skins';
import { CharacterSkinDef } from '../game/types';

export interface GachaSpinResultItem {
  skin: CharacterSkinDef;
  isNew: boolean;
  duplicateCoins: number;
}

interface GachaSpinModalProps {
  results: GachaSpinResultItem[];
  isDemo: boolean;
  onComplete: () => void;
}

interface ReelRowRuntime {
  rowIndex: number;
  globalIndex: number;
  result: GachaSpinResultItem;
  strip: CharacterSkinDef[];
  targetIdx: number;
  startIdx: number;
  finalOffset: number;
  isLegendary: boolean;
  durationMs: number;
  locked: boolean;
  snapTriggered: boolean;
  snapFlash: number;
  lockFlash: number;
  lastTickIndex: number;
}

interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

const REEL_TOTAL_CARDS = 148;
const REEL_TARGET_IDX = 132;

function buildStripForWinner(winner: GachaSpinResultItem): CharacterSkinDef[] {
  const legendPool = CHARACTER_SKINS.filter((s) => s.rarity === 'legendary');
  const epicPool = CHARACTER_SKINS.filter((s) => s.rarity === 'epic');
  const commonPool = CHARACTER_SKINS.filter((s) => s.rarity === 'common');
  const rarePool = CHARACTER_SKINS.filter((s) => s.rarity === 'rare');

  const pickFrom = (pool: CharacterSkinDef[]) =>
    pool[Math.floor(Math.random() * pool.length)] || CHARACTER_SKINS[0];

  const isLeg = winner.skin.rarity === 'legendary' || winner.skin.rarity === 'mythical';
  const nearMissOnLeft = Math.random() < 0.55;

  return Array.from({ length: REEL_TOTAL_CARDS }, (_, idx) => {
    if (idx === REEL_TARGET_IDX) return winner.skin;

    if (isLeg) {
      // Legendary fake-out strip: needle nearly crosses past Legendary into a common/rare bait card, then snaps back!
      if (idx === REEL_TARGET_IDX + 1) {
        return pickFrom(Math.random() < 0.65 ? commonPool : rarePool);
      }
      if (idx === REEL_TARGET_IDX - 1) {
        return pickFrom(epicPool);
      }
    } else {
      // High-tension near-misses flanking the winning slot
      if (idx === REEL_TARGET_IDX - 1) {
        return nearMissOnLeft ? pickFrom(legendPool) : pickFrom(epicPool);
      }
      if (idx === REEL_TARGET_IDX + 1) {
        return !nearMissOnLeft ? pickFrom(legendPool) : pickFrom(epicPool);
      }
    }

    // Sprinkle a few exciting gold/purple glimpses mid-roll
    if (idx > 14 && idx < REEL_TARGET_IDX - 5 && idx % 13 === 0) {
      return pickFrom(Math.random() < 0.4 ? legendPool : epicPool);
    }

    return pickFrom(CHARACTER_SKINS);
  });
}

function evalNormalRowPos(
  t: number,
  startIdx: number,
  targetIdx: number,
  finalOffset: number
): number {
  const totalDist = targetIdx + finalOffset - startIdx;
  if (t <= 0) return startIdx;
  if (t >= 1) return targetIdx + finalOffset;

  let progress = 0;
  if (t < 0.08) {
    // Explosive launch
    const u = t / 0.08;
    progress = 0.05 * u * u;
  } else if (t < 0.42) {
    // Blazing 3x high-speed rush
    const u = (t - 0.08) / 0.34;
    progress = 0.05 + 0.72 * (u * (1.28 - 0.28 * u));
  } else {
    // Long, smooth gradual deceleration
    const u = (t - 0.42) / 0.58;
    progress = 0.77 + 0.23 * (1 - Math.pow(1 - u, 4.2));
  }
  return startIdx + totalDist * progress;
}

function evalLegendaryRowPos(
  t: number,
  startIdx: number,
  targetIdx: number
): { pos: number; inEdgeHold: boolean; snappingBack: boolean; didJustSnap: boolean } {
  const overshoot = 0.63; // nearly crossing past Legendary onto the bait card beside it
  const distToTarget = targetIdx - startIdx;
  if (t <= 0) return { pos: startIdx, inEdgeHold: false, snappingBack: false, didJustSnap: false };
  if (t >= 1) return { pos: targetIdx, inEdgeHold: false, snappingBack: false, didJustSnap: true };

  if (t < 0.08) {
    const u = t / 0.08;
    const progress = 0.05 * u * u;
    return {
      pos: startIdx + distToTarget * progress,
      inEdgeHold: false,
      snappingBack: false,
      didJustSnap: false,
    };
  }
  if (t < 0.42) {
    const u = (t - 0.08) / 0.34;
    const progress = 0.05 + 0.72 * (u * (1.28 - 0.28 * u));
    return {
      pos: startIdx + distToTarget * progress,
      inEdgeHold: false,
      snappingBack: false,
      didJustSnap: false,
    };
  }
  if (t < 0.81) {
    // Long gradual deceleration across Legendary and right up to the danger edge (+0.63)
    const u = (t - 0.42) / 0.39;
    const eased = 1 - Math.pow(1 - u, 4.2);
    const pos = startIdx + 0.77 * distToTarget + (0.23 * distToTarget + overshoot) * eased;
    return {
      pos,
      inEdgeHold: pos > targetIdx + 0.22,
      snappingBack: false,
      didJustSnap: false,
    };
  }
  if (t < 0.87) {
    // Razor-edge breath hold with nervous micro-tremor
    const u = (t - 0.81) / 0.06;
    const tremor = Math.sin(u * Math.PI * 6) * 0.014;
    return {
      pos: targetIdx + overshoot + tremor,
      inEdgeHold: true,
      snappingBack: false,
      didJustSnap: false,
    };
  }
  if (t < 0.955) {
    // Mechanical "TẠCH TRỞ LẠI!" elastic snap-back onto dead-center of Legendary
    const u = (t - 0.87) / 0.085;
    const spring = 1 - Math.pow(1 - u, 3) * Math.cos(u * Math.PI * 1.35);
    return {
      pos: targetIdx + overshoot * (1 - spring),
      inEdgeHold: false,
      snappingBack: true,
      didJustSnap: true,
    };
  }
  return {
    pos: targetIdx,
    inEdgeHold: false,
    snappingBack: false,
    didJustSnap: true,
  };
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export const GachaSpinModal: React.FC<GachaSpinModalProps> = ({
  results,
  isDemo,
  onComplete,
}) => {
  const waves = useMemo(() => {
    if (results.length <= 5) return [results];
    const out: GachaSpinResultItem[][] = [];
    for (let i = 0; i < results.length; i += 5) {
      out.push(results.slice(i, i + 5));
    }
    return out;
  }, [results]);

  const [waveIdx, setWaveIdx] = useState(0);
  const [wavePhaseLabel, setWavePhaseLabel] = useState(
    'Khởi động vòng quay định mệnh...'
  );
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const currentWave = waves[waveIdx] || waves[0] || [];
  const pastResults = useMemo(
    () => waves.slice(0, waveIdx).flat(),
    [waves, waveIdx]
  );

  const handleSkip = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    soundEngine.playSfx('click');
    onCompleteRef.current();
  };

  useEffect(() => {
    if (completedRef.current || currentWave.length === 0) return;

    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const isTwoWaves = waves.length > 1;
    const rowCount = currentWave.length;

    // Build all reel rows + synchronously ensure every portrait is cached BEFORE rAF begins
    const rows: ReelRowRuntime[] = currentWave.map((item, rIdx) => {
      const strip = buildStripForWinner(item);
      for (let i = 0; i < strip.length; i++) {
        getCachedSkinPortrait(strip[i]);
      }
      const isLeg = item.skin.rarity === 'legendary' || item.skin.rarity === 'mythical';
      let durationMs: number;
      if (rowCount === 1) {
        durationMs = 10000;
      } else if (isTwoWaves) {
        // 10-spin: 2 waves (~4.7s wave 1 + 0.65s pause + ~4.7s wave 2 ≈ 10.05s total)
        durationMs = isLeg ? 4700 : 3500 + rIdx * 300;
      } else {
        // 5-spin: 5 simultaneous rows finishing at 10s
        durationMs = isLeg ? 10000 : 7200 + rIdx * 700;
      }

      return {
        rowIndex: rIdx,
        globalIndex: waveIdx * 5 + rIdx,
        result: item,
        strip,
        targetIdx: REEL_TARGET_IDX,
        startIdx: 2.0 + rIdx * 0.2,
        finalOffset: isLeg ? 0 : (Math.random() - 0.5) * 0.24,
        isLegendary: isLeg,
        durationMs,
        locked: false,
        snapTriggered: false,
        snapFlash: 0,
        lockFlash: 0,
        lastTickIndex: -1,
      };
    });

    setWavePhaseLabel(
      isTwoWaves
        ? `Đợt ${waveIdx + 1}/${waves.length} · 5 hàng quay đồng loạt — hồi hộp chờ kết quả!`
        : rowCount === 5
          ? '5 hàng triệu hồi đồng loạt — từng ô sắp khóa đích!'
          : 'Đang tăng tốc vòng quay kho báu...'
    );

    const sparks: SparkParticle[] = [];
    const spawnBurst = (cx: number, cy: number, color: string, count: number) => {
      for (let i = 0; i < count; i++) {
        const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
        const spd = 70 + Math.random() * 210;
        sparks.push({
          x: cx,
          y: cy,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          life: 0,
          maxLife: 0.45 + Math.random() * 0.45,
          color,
          size: 2 + Math.random() * 3,
        });
      }
    };

    const syncCanvasMetrics = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssW = Math.max(300, Math.floor(container.clientWidth || 760));
      const compact = cssW < 560;
      const rowH =
        rowCount === 1
          ? compact
            ? 164
            : 184
          : compact
            ? 66
            : 80;
      const rowGap = rowCount === 1 ? 0 : compact ? 6 : 8;
      const padY = rowCount === 1 ? 10 : 8;
      const cssH = padY * 2 + rowCount * rowH + Math.max(0, rowCount - 1) * rowGap;

      if (
        canvas.width !== Math.round(cssW * dpr) ||
        canvas.height !== Math.round(cssH * dpr)
      ) {
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
        canvas.style.width = `${cssW}px`;
        canvas.style.height = `${cssH}px`;
      }
      return { dpr, cssW, cssH, rowH, rowGap, padY, compact };
    };

    // Prime canvas dimensions synchronously before the animation starts
    syncCanvasMetrics();
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let waveSettledAt: number | null = null;
    let startTime: number | null = null;
    let lastFrameTime = 0;
    let shakePower = 0;
    let tensionLabelUpdated = false;
    let edgeLabelUpdated = false;

    const tickSoundCooldown = { lastAt: -999 };

    const frame = (now: number) => {
      if (completedRef.current) return;
      if (startTime === null) {
        startTime = now;
        lastFrameTime = now;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000));
      lastFrameTime = now;
      const elapsedMs = now - startTime;

      const { dpr, cssW, cssH, rowH, rowGap, padY, compact } = syncCanvasMetrics();

      const cardW =
        rowCount === 1
          ? compact
            ? 108
            : 126
          : compact
            ? 74
            : 92;
      const cardGap = rowCount === 1 ? 10 : compact ? 6 : 8;
      const cardStep = cardW + cardGap;
      const cardH = rowH - (rowCount === 1 ? 16 : 10);

      if (shakePower > 0) {
        shakePower = Math.max(0, shakePower - dt * 26);
      }
      const shakeX = shakePower > 0 ? (Math.random() - 0.5) * shakePower : 0;
      const shakeY = shakePower > 0 ? (Math.random() - 0.5) * shakePower : 0;

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);
      ctx.translate(shakeX, shakeY);

      let allLocked = true;
      let anyInTension = false;
      let anyInEdgeHold = false;
      let bestTickRowPos = 0;
      let slowestUncappedT = 1;

      for (let r = 0; r < rows.length; r++) {
        const row = rows[r];
        const rowY = padY + r * (rowH + rowGap);
        const rawT = Math.min(1, elapsedMs / row.durationMs);
        if (rawT < slowestUncappedT) slowestUncappedT = rawT;

        let curPos = row.targetIdx + row.finalOffset;
        let inEdgeHold = false;

        if (row.isLegendary) {
          const res = evalLegendaryRowPos(rawT, row.startIdx, row.targetIdx);
          curPos = res.pos;
          inEdgeHold = res.inEdgeHold;
          if (inEdgeHold) anyInEdgeHold = true;
          if (res.didJustSnap && !row.snapTriggered) {
            row.snapTriggered = true;
            row.snapFlash = 1.0;
            shakePower = Math.max(shakePower, 10);
            soundEngine.playSfx('gacha_snap_back');
            spawnBurst(
              cssW * 0.5,
              rowY + rowH * 0.5,
              row.result.skin.rarity === 'mythical' ? '#F43F5E' : '#FACC15',
              row.result.skin.rarity === 'mythical' ? 32 : 24
            );
            setWavePhaseLabel(
              row.result.skin.rarity === 'mythical'
                ? 'TẠCH TRỞ LẠI!! KHÓA ĐÚNG SKIN MYTHICAL PRIME!!'
                : 'TẠCH TRỞ LẠI!! KHOÁ ĐÚNG SKIN LEGEND!!'
            );
          }
        } else {
          curPos = evalNormalRowPos(rawT, row.startIdx, row.targetIdx, row.finalOffset);
        }

        if (rawT >= 0.65 && rawT < 1) {
          anyInTension = true;
        }

        if (rawT >= 1 && !row.locked) {
          row.locked = true;
          row.lockFlash = 1.0;
          const rMeta = SKIN_BALANCE.RARITY_META[row.result.skin.rarity];
          spawnBurst(
            cssW * 0.5,
            rowY + rowH * 0.5,
            rMeta.color,
            row.isLegendary ? 28 : row.result.skin.rarity === 'epic' ? 16 : 9
          );
          if (row.isLegendary) {
            soundEngine.playSfx('gacha_reveal_legendary');
          } else if (row.result.skin.rarity === 'epic') {
            soundEngine.playSfx('gacha_reveal_epic');
          } else {
            soundEngine.playSfx('gacha_row_lock');
          }
        }

        if (!row.locked) {
          allLocked = false;
        }

        row.snapFlash = Math.max(0, row.snapFlash - dt * 2.1);
        row.lockFlash = Math.max(0, row.lockFlash - dt * 2.3);

        // Unified tick audio from the most prominent active row (or slowest crawling row)
        const cardUnderPin = Math.floor(curPos + 0.5);
        if (cardUnderPin !== row.lastTickIndex) {
          row.lastTickIndex = cardUnderPin;
          if (!row.locked && (r === rows.length - 1 || row.isLegendary || rawT > 0.72)) {
            if (now - tickSoundCooldown.lastAt >= 48) {
              tickSoundCooldown.lastAt = now;
              soundEngine.playSfx('gacha_spin_tick');
            }
          }
        }
        bestTickRowPos = curPos;

        // Draw row track frame
        ctx.save();
        drawRoundedRectPath(ctx, 0, rowY, cssW, rowH, 10);
        ctx.clip();

        ctx.fillStyle = '#070910';
        ctx.fillRect(0, rowY, cssW, rowH);

        // Edge danger / snap glow inside track
        if (inEdgeHold || row.snapFlash > 0) {
          const glowAlpha = inEdgeHold
            ? 0.24 + Math.sin(elapsedMs * 0.035) * 0.1
            : row.snapFlash * 0.45;
          const grad = ctx.createRadialGradient(
            cssW * 0.5,
            rowY + rowH * 0.5,
            8,
            cssW * 0.5,
            rowY + rowH * 0.5,
            cssW * 0.42
          );
          grad.addColorStop(0, `rgba(250, 204, 21, ${Math.max(0, glowAlpha)})`);
          grad.addColorStop(1, 'rgba(250, 204, 21, 0)');
          ctx.fillStyle = grad;
          ctx.fillRect(0, rowY, cssW, rowH);
        } else if (row.lockFlash > 0) {
          const winColor = SKIN_BALANCE.RARITY_META[row.result.skin.rarity].color;
          ctx.fillStyle = winColor;
          ctx.globalAlpha = row.lockFlash * 0.22;
          ctx.fillRect(0, rowY, cssW, rowH);
          ctx.globalAlpha = 1;
        }

        // Only draw cards visible within viewport bounds
        const centerX = cssW * 0.5;
        const firstVisible = Math.max(
          0,
          Math.floor(curPos - (centerX + cardW) / cardStep)
        );
        const lastVisible = Math.min(
          row.strip.length - 1,
          Math.ceil(curPos + (centerX + cardW) / cardStep)
        );
        const cardY = rowY + (rowH - cardH) * 0.5;

        for (let idx = firstVisible; idx <= lastVisible; idx++) {
          const skin = row.strip[idx];
          const meta = SKIN_BALANCE.RARITY_META[skin.rarity];
          const cx = centerX + (idx - curPos) * cardStep;
          const cardX = cx - cardW * 0.5;
          const isWinnerCard = row.locked && idx === row.targetIdx;

          // Card background
          drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, 8);
          ctx.fillStyle =
            skin.rarity === 'mythical'
              ? '#2E0B1A'
              : skin.rarity === 'legendary'
                ? '#241B0A'
                : skin.rarity === 'epic'
                  ? '#1C122B'
                  : skin.rarity === 'rare'
                    ? '#0E1C2D'
                    : '#131723';
          ctx.fill();

          // Card border
          ctx.lineWidth =
            isWinnerCard
              ? 2.4
              : skin.rarity === 'mythical'
                ? 2.1
                : skin.rarity === 'legendary'
                  ? 1.8
                  : 1.1;
          ctx.strokeStyle = isWinnerCard
            ? skin.rarity === 'mythical'
              ? `hsl(${(elapsedMs * 0.24) % 360}, 95%, 65%)`
              : meta.color
            : skin.rarity === 'mythical'
              ? `hsl(${(elapsedMs * 0.24 + idx * 35) % 360}, 92%, 62%)`
              : skin.rarity === 'legendary'
                ? 'rgba(250, 204, 21, 0.85)'
                : skin.rarity === 'epic'
                  ? 'rgba(192, 132, 252, 0.72)'
                  : skin.rarity === 'rare'
                    ? 'rgba(56, 189, 248, 0.55)'
                    : 'rgba(71, 85, 105, 0.65)';
          ctx.stroke();

          // Pre-cached fighter skin portrait bitmap (zero frame lag!)
          const portrait = getCachedSkinPortrait(skin);
          const sprSize =
            rowCount === 1
              ? compact
                ? 76
                : 92
              : compact
                ? 36
                : 46;
          const sprX = cx - sprSize * 0.5;
          const sprY = cardY + (rowCount === 1 ? 10 : 3);
          ctx.drawImage(portrait, sprX, sprY, sprSize, sprSize);

          // Rarity bar at bottom & label
          ctx.fillStyle = meta.color;
          ctx.fillRect(cardX + 6, cardY + cardH - 3, cardW - 12, 2);

          if (rowCount === 1) {
            ctx.font = '700 11px "Plus Jakarta Sans", sans-serif';
            ctx.fillStyle = '#F8FAFC';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'alphabetic';
            const shortName =
              skin.name.length > 17 ? `${skin.name.slice(0, 15)}…` : skin.name;
            ctx.fillText(shortName, cx, cardY + cardH - 22);

            ctx.font = '800 10px "JetBrains Mono", monospace';
            ctx.fillStyle = meta.color;
            ctx.fillText(meta.label.toUpperCase(), cx, cardY + cardH - 8);
          } else {
            ctx.font = compact
              ? '800 8px "JetBrains Mono", monospace'
              : '800 9px "JetBrains Mono", monospace';
            ctx.fillStyle = meta.color;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'alphabetic';
            ctx.fillText(meta.label.toUpperCase(), cx, cardY + cardH - 6);
          }
        }

        // Left/Right track edge vignettes
        const vigW = Math.min(72, cssW * 0.14);
        const vigL = ctx.createLinearGradient(0, 0, vigW, 0);
        vigL.addColorStop(0, 'rgba(7, 9, 16, 0.94)');
        vigL.addColorStop(1, 'rgba(7, 9, 16, 0)');
        ctx.fillStyle = vigL;
        ctx.fillRect(0, rowY, vigW, rowH);

        const vigR = ctx.createLinearGradient(cssW - vigW, 0, cssW, 0);
        vigR.addColorStop(0, 'rgba(7, 9, 16, 0)');
        vigR.addColorStop(1, 'rgba(7, 9, 16, 0.94)');
        ctx.fillStyle = vigR;
        ctx.fillRect(cssW - vigW, rowY, vigW, rowH);

        // Row label badge (#1..#10)
        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        drawRoundedRectPath(ctx, 6, rowY + 5, 28, 17, 4);
        ctx.fill();
        ctx.font = '700 10px "JetBrains Mono", monospace';
        ctx.fillStyle = row.locked
          ? SKIN_BALANCE.RARITY_META[row.result.skin.rarity].color
          : '#CBD5E1';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`#${row.globalIndex + 1}`, 20, rowY + 13.5);

        // Center target pin line & triangular markers
        const pinColor = row.locked
          ? SKIN_BALANCE.RARITY_META[row.result.skin.rarity].color
          : inEdgeHold
            ? '#EF4444'
            : '#FACC15';
        ctx.fillStyle = pinColor;
        ctx.fillRect(centerX - 1.5, rowY, 3, rowH);

        ctx.beginPath();
        ctx.moveTo(centerX - 7, rowY);
        ctx.lineTo(centerX + 7, rowY);
        ctx.lineTo(centerX, rowY + 7);
        ctx.closePath();
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(centerX - 7, rowY + rowH);
        ctx.lineTo(centerX + 7, rowY + rowH);
        ctx.lineTo(centerX, rowY + rowH - 7);
        ctx.closePath();
        ctx.fill();

        // Row border
        ctx.restore();
        ctx.lineWidth = row.locked ? 1.8 : 1;
        ctx.strokeStyle = row.locked
          ? SKIN_BALANCE.RARITY_META[row.result.skin.rarity].color
          : 'rgba(51, 65, 85, 0.85)';
        drawRoundedRectPath(ctx, 0.5, rowY + 0.5, cssW - 1, rowH - 1, 10);
        ctx.stroke();

        // Locked winner quick pill on right
        if (row.locked) {
          const winMeta = SKIN_BALANCE.RARITY_META[row.result.skin.rarity];
          ctx.save();
          const badgeText = `${row.result.skin.name} · ${winMeta.label.toUpperCase()}`;
          ctx.font = compact
            ? '700 10px "Plus Jakarta Sans", sans-serif'
            : '700 11px "Plus Jakarta Sans", sans-serif';
          const tw = Math.min(cssW * 0.42, ctx.measureText(badgeText).width + 16);
          const bx = cssW - tw - 6;
          const by = rowY + 5;
          drawRoundedRectPath(ctx, bx, by, tw, 18, 5);
          ctx.fillStyle = 'rgba(8, 10, 16, 0.9)';
          ctx.fill();
          ctx.strokeStyle = winMeta.color;
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.fillStyle = winMeta.color;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(badgeText, bx + tw * 0.5, by + 9.5, tw - 8);
          ctx.restore();
        }
      }

      // Draw celebration sparks
      for (let i = sparks.length - 1; i >= 0; i--) {
        const sp = sparks[i];
        sp.life += dt;
        if (sp.life >= sp.maxLife) {
          sparks.splice(i, 1);
          continue;
        }
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.vx *= 0.94;
        sp.vy *= 0.94;
        const alpha = 1 - sp.life / sp.maxLife;
        ctx.globalAlpha = alpha;
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.size * (0.5 + alpha * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      ctx.restore();

      if (anyInEdgeHold && !edgeLabelUpdated) {
        edgeLabelUpdated = true;
        setWavePhaseLabel('CHỜ ĐÃ!! SẮP TRƯỢT KHỎI LEGEND RỒI...!!');
      } else if (anyInTension && !tensionLabelUpdated && bestTickRowPos > 0) {
        tensionLabelUpdated = true;
        setWavePhaseLabel('Đang giảm tốc — từng ô định mệnh lướt qua kim chỉ!');
      }

      if (allLocked) {
        if (waveSettledAt === null) {
          waveSettledAt = now;
        }
        const holdDuration = waveIdx + 1 < waves.length ? 650 : 580;
        if (now - waveSettledAt >= holdDuration) {
          if (waveIdx + 1 < waves.length) {
            setWaveIdx((prev) => prev + 1);
          } else if (!completedRef.current) {
            completedRef.current = true;
            onCompleteRef.current();
          }
          return;
        }
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [currentWave, waveIdx, waves]);

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-lg flex items-center justify-center p-2.5 sm:p-5">
      <div className="relative w-full max-w-4xl rounded-2xl border border-slate-700/90 bg-[#0E121D]/95 p-3.5 sm:p-5 space-y-3 shadow-2xl shadow-black/80 overflow-hidden">
        {/* Header */}
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-2.5">
          <div className="space-y-0.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs sm:text-sm font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 animate-spin" />
                {isDemo
                  ? `Quay Thử Demo (${results.length} Lượt)`
                  : `Triệu Hồi Kho Báu (${results.length} Lượt)`}
              </span>
              {waves.length > 1 && (
                <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-amber-200 text-[11px] font-mono-num font-bold">
                  Đợt {waveIdx + 1}/{waves.length} · {waveIdx === 0 ? 'Lượt 1–5' : 'Lượt 6–10'}
                </span>
              )}
            </div>
            <p className="text-[11px] sm:text-xs text-slate-300 font-medium truncate">
              {wavePhaseLabel}
            </p>
          </div>

          <button
            type="button"
            onClick={handleSkip}
            className="px-4 min-h-[38px] rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs sm:text-sm font-semibold text-slate-100 whitespace-nowrap shrink-0 transition-colors"
          >
            Bỏ qua
          </button>
        </div>

        {/* Compact Wave 1 Summary Chips while Wave 2 is spinning */}
        {pastResults.length > 0 && (
          <div className="relative z-10 rounded-xl border border-slate-800 bg-[#090C14] px-3 py-2 flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-bold uppercase text-slate-400 mr-1">
              Đợt 1 đã mở:
            </span>
            {pastResults.map((item, idx) => {
              const meta = SKIN_BALANCE.RARITY_META[item.skin.rarity];
              return (
                <span
                  key={`past_${item.skin.id}_${idx}`}
                  className="text-[10px] font-semibold px-2 py-0.5 rounded border bg-[#141824] truncate max-w-[155px]"
                  style={{ borderColor: `${meta.color}88`, color: meta.color }}
                >
                  #{idx + 1} {item.skin.name}
                </span>
              );
            })}
          </div>
        )}

        {/* Zero-Lag Single-Canvas Multi-Row Spin Stage */}
        <div
          ref={containerRef}
          className="relative z-10 w-full rounded-xl overflow-hidden bg-[#070910]"
        >
          <canvas ref={canvasRef} className="block w-full" />
        </div>
      </div>
    </div>
  );
};
