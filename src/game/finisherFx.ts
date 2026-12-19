import type { GraphicsQuality } from './types';

/**
 * Hiệu ứng kết liễu: chạy tại vị trí đối thủ bị hạ gục khi KO một hiệp.
 * Vẽ hoàn toàn bằng Canvas 2D theo công thức theo thời gian (không giữ mảng hạt,
 * không cấp phát mỗi frame, không emoji).
 */
export type FinisherKind =
  | 'lightning_strike'
  | 'confetti_burst'
  | 'butterflies'
  | 'magician_vanish';

export const FINISHER_KINDS: readonly FinisherKind[] = [
  'lightning_strike',
  'confetti_burst',
  'butterflies',
  'magician_vanish',
];

export function isFinisherKind(k: string | undefined | null): k is FinisherKind {
  return !!k && (FINISHER_KINDS as readonly string[]).includes(k);
}

export interface FinisherFxState {
  kind: FinisherKind;
  /** Tọa độ thế giới: x giữa thân, y chân nạn nhân */
  x: number;
  y: number;
  victimIndex: number;
  t: number;
  duration: number;
  seed: number;
  primary: string;
  secondary: string;
  /** Đã kích hoạt rung/chớp màn hình ở thời điểm đòn đánh chưa */
  struck: boolean;
}

/** Mốc thời gian (giây) sét giáng xuống đầu tiên và thời điểm ảo thuật gia biến mất */
export const LIGHTNING_FIRST_STRIKE = 0.28;
export const MAGICIAN_POOF_AT = 0.34;

export function createFinisherFx(
  kind: FinisherKind,
  x: number,
  y: number,
  victimIndex: number,
  primary: string,
  secondary: string
): FinisherFxState {
  return {
    kind,
    x,
    y,
    victimIndex,
    t: 0,
    duration: kind === 'magician_vanish' ? 2.6 : kind === 'butterflies' ? 3.2 : 2.4,
    seed: Math.floor(Math.random() * 100000),
    primary,
    secondary,
    struck: false,
  };
}

/** Renderer dùng để ẩn nạn nhân sau khi ảo thuật gia "biến mất" */
export function isVictimHidden(fx: FinisherFxState | null, fighterIndex: number): boolean {
  return (
    !!fx &&
    fx.kind === 'magician_vanish' &&
    fx.victimIndex === fighterIndex &&
    fx.t >= MAGICIAN_POOF_AT
  );
}

const rnd = (s: number): number => {
  const v = Math.sin(s * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

function sparkle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rot: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.quadraticCurveTo(r * 0.12, -r * 0.12, r, 0);
  ctx.quadraticCurveTo(r * 0.12, r * 0.12, 0, r);
  ctx.quadraticCurveTo(-r * 0.12, r * 0.12, -r, 0);
  ctx.quadraticCurveTo(-r * 0.12, -r * 0.12, 0, -r);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// ---------------------------------------------------------------- SÉT ĐÁNH XUỐNG
const STRIKE_TIMES = [LIGHTNING_FIRST_STRIKE, 0.46, 0.62];

function drawBolt(
  ctx: CanvasRenderingContext2D,
  fx: FinisherFxState,
  strikeIdx: number,
  alpha: number
): void {
  const topY = fx.y - 1100;
  const segs = 11;
  const pts: [number, number][] = [];
  const startX = fx.x + (rnd(fx.seed + strikeIdx * 17) - 0.5) * 220;
  for (let i = 0; i <= segs; i++) {
    const k = i / segs;
    const baseX = startX + (fx.x - startX) * k;
    const jitter = i === segs ? 0 : (rnd(fx.seed + strikeIdx * 101 + i * 7) - 0.5) * 120 * (1 - k * 0.55);
    pts.push([baseX + jitter, topY + (fx.y - topY) * k]);
  }
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const trace = () => {
    ctx.beginPath();
    pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
  };
  ctx.globalAlpha = alpha * 0.28;
  ctx.strokeStyle = fx.secondary;
  ctx.lineWidth = 34;
  trace();
  ctx.stroke();
  ctx.globalAlpha = alpha * 0.7;
  ctx.strokeStyle = fx.primary;
  ctx.lineWidth = 13;
  trace();
  ctx.stroke();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 4.5;
  trace();
  ctx.stroke();
  // Nhánh phụ
  ctx.lineWidth = 2.5;
  for (let b = 0; b < 3; b++) {
    const from = pts[3 + b * 2];
    const dir = rnd(fx.seed + strikeIdx * 31 + b) > 0.5 ? 1 : -1;
    ctx.beginPath();
    ctx.moveTo(from[0], from[1]);
    ctx.lineTo(from[0] + dir * (40 + rnd(fx.seed + b) * 50), from[1] + 50 + rnd(fx.seed + b * 3) * 40);
    ctx.stroke();
  }
}

function drawLightning(ctx: CanvasRenderingContext2D, fx: FinisherFxState, quality: GraphicsQuality): void {
  const t = fx.t;
  const first = STRIKE_TIMES[0];

  // Điềm báo: vòng sáng nhấp nháy dưới chân nạn nhân
  if (t < first + 0.05) {
    const p = clamp01(t / first);
    ctx.globalAlpha = 0.25 + 0.5 * p;
    ctx.strokeStyle = fx.primary;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(fx.x, fx.y, 70 - p * 22, 16 - p * 5, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Các tia sét
  for (let i = 0; i < STRIKE_TIMES.length; i++) {
    const dt = t - STRIKE_TIMES[i];
    if (dt < 0 || dt > 0.13) continue;
    drawBolt(ctx, fx, i, 1 - dt / 0.16);
  }

  if (t >= first) {
    const a = t - first;
    // Quầng sáng trắng tại điểm đánh
    if (a < 0.4) {
      ctx.globalAlpha = (1 - a / 0.4) * 0.8;
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(fx.x, fx.y, 40 + a * 160, 12 + a * 40, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Sóng xung kích
    const ring = a * 560;
    ctx.globalAlpha = clamp01(1 - a / 0.9) * 0.9;
    ctx.strokeStyle = fx.primary;
    ctx.lineWidth = 5 * clamp01(1 - a / 0.9) + 1;
    ctx.beginPath();
    ctx.ellipse(fx.x, fx.y, ring, ring * 0.22, 0, 0, Math.PI * 2);
    ctx.stroke();
    // Tia lửa điện tỏa ra
    if (quality !== 'potato' && a < 1.3) {
      const n = quality === 'low' ? 8 : 16;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.globalAlpha = clamp01(1 - a / 1.3);
      for (let i = 0; i < n; i++) {
        const ang = rnd(fx.seed + i * 5) * Math.PI * 2;
        const sp = 120 + rnd(fx.seed + i * 9) * 260;
        const d0 = sp * a;
        const d1 = d0 + 14;
        const lift = a * 140 - 300 * a * a;
        ctx.beginPath();
        ctx.moveTo(fx.x + Math.cos(ang) * d0, fx.y - 8 - lift + Math.sin(ang) * d0 * 0.2);
        ctx.lineTo(fx.x + Math.cos(ang) * d1, fx.y - 8 - lift + Math.sin(ang) * d1 * 0.2);
        ctx.stroke();
      }
    }
    // Vết cháy xém trên nền
    const scorch = clamp01(a / 0.2) * clamp01((fx.duration - t) / 0.9);
    ctx.globalAlpha = scorch * 0.5;
    ctx.fillStyle = '#05070D';
    ctx.beginPath();
    ctx.ellipse(fx.x, fx.y + 2, 54, 11, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ---------------------------------------------------------------- NỔ CONFETI
const CONFETTI_COLORS = ['#F472B6', '#FACC15', '#38BDF8', '#4ADE80', '#F97316', '#C084FC'];

function drawConfetti(ctx: CanvasRenderingContext2D, fx: FinisherFxState, quality: GraphicsQuality): void {
  const t = fx.t;
  const count = quality === 'potato' ? 24 : quality === 'low' ? 38 : quality === 'medium' ? 64 : 96;
  const ox = fx.x;
  const oy = fx.y - 46;

  // Vòng nổ ban đầu
  if (t < 0.35) {
    const p = t / 0.35;
    ctx.globalAlpha = (1 - p) * 0.85;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 6 * (1 - p) + 1;
    ctx.beginPath();
    ctx.arc(ox, oy, 12 + p * 90, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = fx.primary;
    ctx.globalAlpha = (1 - p) * 0.9;
    sparkle(ctx, ox, oy, 46 * (1 - p) + 10, p * 1.2);
  }

  const fade = clamp01((fx.duration - t) / 0.6);
  for (let i = 0; i < count; i++) {
    const s = fx.seed + i * 13.37;
    const ang = -Math.PI / 2 + (rnd(s) - 0.5) * 2.5;
    const speed = 260 + rnd(s + 1) * 560;
    const vx = Math.cos(ang) * speed;
    const vy = Math.sin(ang) * speed;
    const drag = 1 - Math.min(0.8, t * 0.55);
    const x = ox + vx * t * drag + Math.sin(t * 4 + i) * 10 * t;
    const y = oy + vy * t * drag + 0.5 * 520 * t * t;
    const spin = (rnd(s + 2) - 0.5) * 18;
    const flip = Math.abs(Math.cos(t * (6 + rnd(s + 3) * 8) + i));
    const w = 6 + rnd(s + 4) * 5;
    const h = 3.5 + rnd(s + 5) * 3;
    ctx.globalAlpha = fade;
    ctx.fillStyle = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(spin * t);
    ctx.fillRect(-w / 2, (-h / 2) * flip, w, h * flip);
    ctx.restore();
  }
}

// ---------------------------------------------------------------- BƯƠM BƯỚM BAY
const BUTTERFLY_COLORS: [string, string][] = [
  ['#F472B6', '#FBCFE8'],
  ['#38BDF8', '#E0F2FE'],
  ['#FACC15', '#FEF9C3'],
  ['#C084FC', '#F3E8FF'],
  ['#4ADE80', '#DCFCE7'],
];

function drawButterfly(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  flap: number,
  tilt: number,
  c1: string,
  c2: string
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  ctx.scale(size, size);
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side * (0.2 + 0.8 * flap), 1);
    ctx.fillStyle = c1;
    ctx.beginPath();
    ctx.ellipse(7, -5, 8.5, 6, -0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(5.5, 4.5, 5.5, 4, 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = c2;
    ctx.beginPath();
    ctx.arc(8, -5, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(6, 4.5, 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = '#1E1B2E';
  ctx.beginPath();
  ctx.ellipse(0, 0, 1.6, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1E1B2E';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(0, -5);
  ctx.quadraticCurveTo(-3, -10, -5, -11);
  ctx.moveTo(0, -5);
  ctx.quadraticCurveTo(3, -10, 5, -11);
  ctx.stroke();
  ctx.restore();
}

function drawButterflies(ctx: CanvasRenderingContext2D, fx: FinisherFxState, quality: GraphicsQuality): void {
  const t = fx.t;
  const count = quality === 'potato' ? 7 : quality === 'low' ? 10 : quality === 'medium' ? 14 : 18;
  const appear = clamp01(t / 0.35);
  const fade = clamp01((fx.duration - t) / 0.8);
  for (let i = 0; i < count; i++) {
    const s = fx.seed + i * 19.7;
    const phase = rnd(s) * Math.PI * 2;
    const startX = fx.x + (rnd(s + 1) - 0.5) * 70;
    const rise = 44 + rnd(s + 2) * 64;
    const bx = startX + Math.sin(t * (1.3 + rnd(s + 3)) + phase) * (36 + rnd(s + 4) * 46) + (rnd(s + 5) - 0.5) * 90 * t;
    const by = fx.y - 26 - t * rise + Math.sin(t * 2.4 + phase) * 15;
    const flap = Math.abs(Math.sin(t * (9 + rnd(s + 6) * 5) + phase));
    const tilt = Math.cos(t * 1.3 + phase) * 0.35;
    const [c1, c2] = BUTTERFLY_COLORS[i % BUTTERFLY_COLORS.length];
    ctx.globalAlpha = appear * fade;
    drawButterfly(ctx, bx, by, 0.85 + rnd(s + 7) * 0.7, flap, tilt, c1, c2);
  }
  // Bụi sáng lấp lánh bên dưới
  if (quality !== 'potato') {
    ctx.fillStyle = '#FFFFFF';
    for (let i = 0; i < 8; i++) {
      const s = fx.seed + i * 3.3;
      const tw = Math.abs(Math.sin(t * 3 + i));
      ctx.globalAlpha = tw * 0.7 * fade;
      sparkle(ctx, fx.x + (rnd(s) - 0.5) * 140, fx.y - 20 - rnd(s + 1) * 110 - t * 20, 3 + tw * 3, t * 2 + i);
    }
  }
}

// ---------------------------------------------------------------- ẢO THUẬT GIA BIẾN MẤT
function drawTopHat(ctx: CanvasRenderingContext2D, x: number, y: number, tilt: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  ctx.fillStyle = '#0B0B14';
  ctx.beginPath();
  ctx.ellipse(0, 0, 30, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(-19, -40, 38, 40);
  ctx.beginPath();
  ctx.ellipse(0, -40, 19, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#DC2626';
  ctx.fillRect(-19, -13, 38, 7);
  ctx.strokeStyle = '#27272A';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(0, -40, 19, 5.5, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawMagician(ctx: CanvasRenderingContext2D, fx: FinisherFxState, quality: GraphicsQuality): void {
  const t = fx.t;
  const poof = MAGICIAN_POOF_AT;
  const fade = clamp01((fx.duration - t) / 0.7);

  // Vòng ma thuật xoay dưới chân
  const circleAlpha = clamp01(t / 0.15) * clamp01((poof + 0.9 - t) / 0.5);
  if (circleAlpha > 0) {
    ctx.globalAlpha = circleAlpha * 0.9;
    ctx.strokeStyle = fx.primary;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(fx.x, fx.y, 62, 15, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(fx.x, fx.y, 44, 10.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = fx.secondary;
    for (let i = 0; i < 6; i++) {
      const a = t * 2.4 + (i * Math.PI) / 3;
      sparkle(ctx, fx.x + Math.cos(a) * 53, fx.y + Math.sin(a) * 12.5, 5, a);
    }
  }

  if (t < poof) return;
  const a = t - poof;

  // Chớp trắng lúc biến mất
  if (a < 0.22) {
    ctx.globalAlpha = (1 - a / 0.22) * 0.9;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.ellipse(fx.x, fx.y - 44, 54 + a * 200, 76 + a * 120, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Khói
  const puffs = quality === 'potato' ? 6 : 11;
  for (let i = 0; i < puffs; i++) {
    const s = fx.seed + i * 7.1;
    const ang = rnd(s) * Math.PI * 2;
    const dist = (20 + rnd(s + 1) * 52) * clamp01(a / 0.5);
    const r = 18 + rnd(s + 2) * 20 + a * 46;
    ctx.globalAlpha = clamp01(1 - a / 1.25) * 0.6;
    ctx.fillStyle = i % 2 ? '#6B5B95' : '#9CA3AF';
    ctx.beginPath();
    ctx.arc(fx.x + Math.cos(ang) * dist, fx.y - 40 + Math.sin(ang) * dist * 0.7 - a * 34, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Lá bài bay tung tóe
  const cards = quality === 'potato' ? 4 : 8;
  for (let i = 0; i < cards; i++) {
    const s = fx.seed + i * 11.9;
    const ang = -Math.PI / 2 + (rnd(s) - 0.5) * 3;
    const sp = 180 + rnd(s + 1) * 260;
    const cx = fx.x + Math.cos(ang) * sp * a;
    const cy = fx.y - 44 + Math.sin(ang) * sp * a + 0.5 * 420 * a * a;
    const flip = Math.abs(Math.cos(a * (7 + rnd(s + 2) * 6) + i));
    ctx.save();
    ctx.globalAlpha = fade * clamp01(1.5 - a);
    ctx.translate(cx, cy);
    ctx.rotate((rnd(s + 3) - 0.5) * 9 * a);
    ctx.scale(1, 0.25 + 0.75 * flip);
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(-7, -10, 14, 20);
    ctx.fillStyle = i % 2 ? '#DC2626' : '#111827';
    ctx.fillRect(-4.5, -7, 9, 14);
    ctx.restore();
  }

  // Mũ ảo thuật rơi xuống đúng chỗ nạn nhân vừa biến mất
  if (a > 0.28) {
    const h = clamp01((a - 0.28) / 0.35);
    const hatY = fx.y - (1 - h * h) * 260;
    const bounce = h >= 1 ? Math.sin((a - 0.63) * 14) * Math.max(0, 6 - (a - 0.63) * 9) : 0;
    ctx.globalAlpha = fade;
    drawTopHat(ctx, fx.x, hatY - Math.abs(bounce), (1 - h) * 0.5);
  }

  // Tia sáng lấp lánh bay lên
  ctx.fillStyle = fx.secondary;
  for (let i = 0; i < 9; i++) {
    const s = fx.seed + i * 4.4;
    const tw = Math.abs(Math.sin(a * 5 + i));
    ctx.globalAlpha = tw * fade;
    sparkle(ctx, fx.x + (rnd(s) - 0.5) * 120, fx.y - 20 - rnd(s + 1) * 100 - a * 40, 3 + tw * 4, a * 3 + i);
  }
}

export function drawFinisherFx(
  ctx: CanvasRenderingContext2D,
  fx: FinisherFxState,
  quality: GraphicsQuality
): void {
  if (fx.t < 0 || fx.t > fx.duration) return;
  ctx.save();
  switch (fx.kind) {
    case 'lightning_strike':
      drawLightning(ctx, fx, quality);
      break;
    case 'confetti_burst':
      drawConfetti(ctx, fx, quality);
      break;
    case 'butterflies':
      drawButterflies(ctx, fx, quality);
      break;
    case 'magician_vanish':
      drawMagician(ctx, fx, quality);
      break;
  }
  ctx.restore();
}
