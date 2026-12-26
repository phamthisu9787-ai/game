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
  | 'magician_vanish'
  | 'gold_fireworks'
  | 'sakura_petals'
  | 'void_rift'
  | 'angelic_light';

export const FINISHER_KINDS: readonly FinisherKind[] = [
  'lightning_strike',
  'confetti_burst',
  'butterflies',
  'magician_vanish',
  'gold_fireworks',
  'sakura_petals',
  'void_rift',
  'angelic_light',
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
  /** Đã kích hoạt rung/chớp màn hình ở thời điểm cao trào chưa */
  struck: boolean;
}

export interface VictimTransform {
  dx: number;
  dy: number;
  scale: number;
  rotation: number;
  alpha: number;
  glowColor?: string;
  glowAlpha?: number;
}

/** Mốc thời gian (giây) cho các điểm cao trào */
export const LIGHTNING_FIRST_STRIKE = 0.28;
export const MAGICIAN_POOF_AT = 0.34;
export const FIREWORK_BURST_AT = 0.42;
export const VOID_RIFT_SWALLOW_AT = 1.48;
export const VOID_RIFT_PULL_START = 0.38;
export const ANGELIC_ASCEND_START = 0.42;
export const ANGELIC_VANISH_AT = 1.85;
export const SAKURA_GUST_AT = 0.2;

export function createFinisherFx(
  kind: FinisherKind,
  x: number,
  y: number,
  victimIndex: number,
  primary: string,
  secondary: string
): FinisherFxState {
  let duration = 2.4;
  if (kind === 'magician_vanish') duration = 2.6;
  else if (kind === 'butterflies') duration = 3.2;
  else if (kind === 'gold_fireworks') duration = 3.2;
  else if (kind === 'sakura_petals') duration = 3.0;
  else if (kind === 'void_rift') duration = 2.6;
  else if (kind === 'angelic_light') duration = 2.85;

  return {
    kind,
    x,
    y,
    victimIndex,
    t: 0,
    duration,
    seed: Math.floor(Math.random() * 100000),
    primary,
    secondary,
    struck: false,
  };
}

/** Renderer dùng để ẩn nạn nhân sau khi biến mất (ảo thuật / hư không / lên thiên đường) */
export function isVictimHidden(fx: FinisherFxState | null, fighterIndex: number): boolean {
  if (!fx || fx.victimIndex !== fighterIndex) return false;
  if (fx.kind === 'magician_vanish') return fx.t >= MAGICIAN_POOF_AT;
  if (fx.kind === 'void_rift') return fx.t >= VOID_RIFT_SWALLOW_AT;
  if (fx.kind === 'angelic_light') return fx.t >= ANGELIC_VANISH_AT;
  return false;
}

/** Biến đổi hình học của đối thủ thua cuộc (hút vào vết nứt hư không / bay lên thiên đường) */
export function getVictimTransform(
  fx: FinisherFxState | null,
  fighterIndex: number
): VictimTransform | null {
  if (!fx || fx.victimIndex !== fighterIndex) return null;
  const t = fx.t;

  if (fx.kind === 'void_rift') {
    if (t < VOID_RIFT_PULL_START || t >= VOID_RIFT_SWALLOW_AT) return null;
    const p = clamp01((t - VOID_RIFT_PULL_START) / (VOID_RIFT_SWALLOW_AT - VOID_RIFT_PULL_START));
    const easeIn = p * p * (1.2 - 0.2 * p);
    const riftOffsetY = -88;
    const wobble = Math.sin(t * 28) * (1 - p) * 6;
    return {
      dx: wobble,
      dy: riftOffsetY * easeIn,
      scale: Math.max(0.04, 1 - Math.pow(p, 1.35) * 0.96),
      rotation: Math.pow(p, 1.25) * Math.PI * 2.8,
      alpha: Math.max(0, 1 - Math.pow(p, 2.2)),
      glowColor: '#C084FC',
      glowAlpha: 0.45 * p,
    };
  }

  if (fx.kind === 'angelic_light') {
    if (t < ANGELIC_ASCEND_START || t >= ANGELIC_VANISH_AT) return null;
    const p = clamp01((t - ANGELIC_ASCEND_START) / (ANGELIC_VANISH_AT - ANGELIC_ASCEND_START));
    const easeUp = Math.pow(p, 1.45);
    const sway = Math.sin(t * 4.5) * 7 * (1 - p * 0.5);
    return {
      dx: sway,
      dy: -easeUp * 460,
      scale: 1 - easeUp * 0.22,
      rotation: Math.sin(t * 3.2) * 0.05,
      alpha: p < 0.55 ? 1 : clamp01(1 - (p - 0.55) / 0.45),
      glowColor: '#FEF9C3',
      glowAlpha: 0.7 * clamp01(p * 1.4),
    };
  }

  return null;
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

  if (t < first + 0.05) {
    const p = clamp01(t / first);
    ctx.globalAlpha = 0.25 + 0.5 * p;
    ctx.strokeStyle = fx.primary;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(fx.x, fx.y, 70 - p * 22, 16 - p * 5, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  for (let i = 0; i < STRIKE_TIMES.length; i++) {
    const dt = t - STRIKE_TIMES[i];
    if (dt < 0 || dt > 0.13) continue;
    drawBolt(ctx, fx, i, 1 - dt / 0.16);
  }

  if (t >= first) {
    const a = t - first;
    if (a < 0.4) {
      ctx.globalAlpha = (1 - a / 0.4) * 0.8;
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(fx.x, fx.y, 40 + a * 160, 12 + a * 40, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    const ring = a * 560;
    ctx.globalAlpha = clamp01(1 - a / 0.9) * 0.9;
    ctx.strokeStyle = fx.primary;
    ctx.lineWidth = 5 * clamp01(1 - a / 0.9) + 1;
    ctx.beginPath();
    ctx.ellipse(fx.x, fx.y, ring, ring * 0.22, 0, 0, Math.PI * 2);
    ctx.stroke();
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

  if (a < 0.22) {
    ctx.globalAlpha = (1 - a / 0.22) * 0.9;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.ellipse(fx.x, fx.y - 44, 54 + a * 200, 76 + a * 120, 0, 0, Math.PI * 2);
    ctx.fill();
  }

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

  if (a > 0.28) {
    const h = clamp01((a - 0.28) / 0.35);
    const hatY = fx.y - (1 - h * h) * 260;
    const bounce = h >= 1 ? Math.sin((a - 0.63) * 14) * Math.max(0, 6 - (a - 0.63) * 9) : 0;
    ctx.globalAlpha = fade;
    drawTopHat(ctx, fx.x, hatY - Math.abs(bounce), (1 - h) * 0.5);
  }

  ctx.fillStyle = fx.secondary;
  for (let i = 0; i < 9; i++) {
    const s = fx.seed + i * 4.4;
    const tw = Math.abs(Math.sin(a * 5 + i));
    ctx.globalAlpha = tw * fade;
    sparkle(ctx, fx.x + (rnd(s) - 0.5) * 120, fx.y - 20 - rnd(s + 1) * 100 - a * 40, 3 + tw * 4, a * 3 + i);
  }
}

// ---------------------------------------------------------------- PHÁO HOA HOÀNG KIM (3 HƯỚNG + VỤN RƠI CHẬM)
interface FireworkSpec {
  targetDx: number;
  targetDy: number;
  launchAt: number;
  flightDur: number;
  color: string;
}

const FIREWORK_SPECS: FireworkSpec[] = [
  { targetDx: -155, targetDy: -215, launchAt: 0.06, flightDur: 0.42, color: '#FDE047' },
  { targetDx: 0, targetDy: -275, launchAt: 0.0, flightDur: 0.42, color: '#FACC15' },
  { targetDx: 155, targetDy: -225, launchAt: 0.14, flightDur: 0.42, color: '#FB923C' },
];

function drawGoldFireworks(ctx: CanvasRenderingContext2D, fx: FinisherFxState, quality: GraphicsQuality): void {
  const t = fx.t;
  const rays = quality === 'potato' ? 14 : quality === 'low' ? 20 : quality === 'medium' ? 28 : 36;
  const embersPerBurst = quality === 'potato' ? 10 : quality === 'low' ? 16 : 24;
  const ox = fx.x;
  const oy = fx.y - 36;

  // Vòng sáng phóng tại chân đối thủ
  if (t < 0.35) {
    const p = t / 0.35;
    ctx.globalAlpha = (1 - p) * 0.75;
    ctx.strokeStyle = '#FEF08A';
    ctx.lineWidth = 4 * (1 - p) + 1;
    ctx.beginPath();
    ctx.ellipse(fx.x, fx.y - 2, 22 + p * 72, 6 + p * 18, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  for (let b = 0; b < FIREWORK_SPECS.length; b++) {
    const spec = FIREWORK_SPECS[b];
    const burstAt = spec.launchAt + spec.flightDur;
    const tx = ox + spec.targetDx;
    const ty = oy + spec.targetDy;

    // Giai đoạn tên lửa phóng lên 3 phía
    if (t >= spec.launchAt && t < burstAt) {
      const p = clamp01((t - spec.launchAt) / spec.flightDur);
      const ease = 1 - Math.pow(1 - p, 2);
      const rx = ox + spec.targetDx * ease;
      const ry = oy + spec.targetDy * ease;

      // Vệt sáng đuôi tên lửa
      const trailStart = Math.max(0, ease - 0.32);
      const sx = ox + spec.targetDx * trailStart;
      const sy = oy + spec.targetDy * trailStart;
      const grad = ctx.createLinearGradient(sx, sy, rx, ry);
      grad.addColorStop(0, 'rgba(250,204,21,0)');
      grad.addColorStop(0.65, 'rgba(251,146,60,0.75)');
      grad.addColorStop(1, '#FFFBEB');
      ctx.globalAlpha = 0.95;
      ctx.strokeStyle = grad;
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(rx, ry);
      ctx.stroke();

      // Đầu tên lửa chói sáng
      ctx.fillStyle = '#FFFFFF';
      sparkle(ctx, rx, ry, 10, t * 8 + b);
      continue;
    }

    // Giai đoạn nổ bung & vụn pháo hoa rơi từ từ
    if (t < burstAt) continue;
    const a = t - burstAt;
    const life = fx.duration - burstAt;
    const fade = clamp01((life - a) / 0.95);

    // Chớp sáng trung tâm lúc nổ
    if (a < 0.28) {
      const fp = a / 0.28;
      ctx.globalAlpha = (1 - fp) * 0.9;
      const glow = ctx.createRadialGradient(tx, ty, 2, tx, ty, 44 + fp * 95);
      glow.addColorStop(0, '#FFFFFF');
      glow.addColorStop(0.35, spec.color);
      glow.addColorStop(1, 'rgba(250,204,21,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(tx, ty, 44 + fp * 95, 0, Math.PI * 2);
      ctx.fill();
    }

    // Các tia pháo hoa tỏa tròn rồi cong xuống
    for (let i = 0; i < rays; i++) {
      const s = fx.seed + b * 173 + i * 11.7;
      const ang = (i / rays) * Math.PI * 2 + (rnd(s) - 0.5) * 0.14;
      const speed = 135 + rnd(s + 1) * 145;
      const drag = 1 - Math.exp(-a * 2.2);
      const px = tx + Math.cos(ang) * speed * drag * 0.65;
      const py = ty + Math.sin(ang) * speed * drag * 0.65 + 42 * a * a;
      const prevA = Math.max(0, a - 0.08);
      const prevDrag = 1 - Math.exp(-prevA * 2.2);
      const ppx = tx + Math.cos(ang) * speed * prevDrag * 0.65;
      const ppy = ty + Math.sin(ang) * speed * prevDrag * 0.65 + 42 * prevA * prevA;

      const twinkle = 0.55 + 0.45 * Math.sin(a * 16 + i * 2.1);
      ctx.globalAlpha = clamp01(1 - a / 1.45) * twinkle;
      ctx.strokeStyle = i % 3 === 0 ? '#FFFFFF' : i % 2 === 0 ? spec.color : '#F59E0B';
      ctx.lineWidth = i % 4 === 0 ? 3 : 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ppx, ppy);
      ctx.lineTo(px, py);
      ctx.stroke();

      if (quality !== 'potato' && a < 1.15 && i % 3 === 0) {
        ctx.fillStyle = '#FFFBEB';
        ctx.beginPath();
        ctx.arc(px, py, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Vụn pháo hoa hoàng kim rơi chậm lơ lửng xuống mặt đất
    for (let i = 0; i < embersPerBurst; i++) {
      const s = fx.seed + b * 409 + i * 23.1;
      const ang = rnd(s) * Math.PI * 2;
      const r0 = 28 + rnd(s + 1) * 115;
      const driftX = (rnd(s + 2) - 0.5) * 34;
      const fallSpeed = 36 + rnd(s + 3) * 44; // rơi từ từ
      const sway = Math.sin(a * (2.2 + rnd(s + 4) * 2.5) + i) * 14;
      const ex = tx + Math.cos(ang) * r0 * clamp01(a / 0.45) + driftX * a + sway;
      const ey = ty + Math.sin(ang) * r0 * 0.72 * clamp01(a / 0.45) + fallSpeed * a + 18 * a * a;
      const clampedY = Math.min(fx.y - 3, ey);
      const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(a * (5 + rnd(s + 5) * 7) + i));
      const sz = 2.2 + rnd(s + 6) * 2.8;
      ctx.globalAlpha = fade * twinkle * clamp01((a - 0.12) / 0.3);
      ctx.fillStyle = i % 3 === 0 ? '#FFFFFF' : i % 2 === 0 ? '#FDE047' : '#FB923C';
      if (i % 4 === 0) {
        sparkle(ctx, ex, clampedY, sz * 1.65, a * 2 + i);
      } else {
        ctx.beginPath();
        ctx.arc(ex, clampedY, sz, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

// ---------------------------------------------------------------- CÁNH HOA ANH ĐÀO (CƠN GIÓ THỔI QUA)
function drawSakuraPetalShape(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  rot: number,
  flip: number,
  color: string
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(1, 0.32 + 0.68 * flip);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-w * 0.6, 0);
  ctx.bezierCurveTo(-w * 0.25, -h, w * 0.65, -h * 0.7, w * 0.7, 0);
  ctx.lineTo(w * 0.35, 0);
  ctx.lineTo(w * 0.7, h * 0.15);
  ctx.bezierCurveTo(w * 0.55, h * 0.9, -w * 0.25, h, -w * 0.6, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawSakuraWind(ctx: CanvasRenderingContext2D, fx: FinisherFxState, quality: GraphicsQuality): void {
  const t = fx.t;
  const gustStart = SAKURA_GUST_AT;
  const petalCount = quality === 'potato' ? 26 : quality === 'low' ? 42 : quality === 'medium' ? 68 : 96;
  const ribbonCount = quality === 'potato' ? 4 : 7;
  const fadeOut = clamp01((fx.duration - t) / 0.75);

  // Dải gió uốn lượn thổi mạnh ngang qua đối thủ thua cuộc
  const gustAlpha = clamp01(t / 0.25) * fadeOut;
  if (gustAlpha > 0) {
    for (let r = 0; r < ribbonCount; r++) {
      const s = fx.seed + r * 53.7;
      const baseY = fx.y - 18 - r * 30 - rnd(s) * 18;
      const progress = clamp01((t - r * 0.09) / 1.45);
      if (progress <= 0) continue;
      const headX = fx.x - 440 + progress * 980;
      const tailLen = 210 + rnd(s + 1) * 140;
      const tailX = headX - tailLen;
      const ribbonFade = Math.sin(progress * Math.PI);

      ctx.save();
      ctx.globalAlpha = gustAlpha * ribbonFade * (0.28 + (r % 2) * 0.14);
      const grad = ctx.createLinearGradient(tailX, baseY, headX, baseY);
      grad.addColorStop(0, 'rgba(255,241,242,0)');
      grad.addColorStop(0.5, r % 2 === 0 ? '#FBCFE8' : '#FFFFFF');
      grad.addColorStop(1, 'rgba(244,114,182,0)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = r % 2 === 0 ? 4.5 : 2.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      const segs = 12;
      for (let i = 0; i <= segs; i++) {
        const k = i / segs;
        const px = tailX + tailLen * k;
        const py = baseY + Math.sin(k * Math.PI * 2 + t * 5 + r) * (10 + r * 2.5) - k * 18;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  // Hàng chục cánh hoa anh đào bị cơn gió cuốn ngang qua
  const colors = ['#F472B6', '#F9A8D4', '#FBCFE8', '#FCE7F3', '#FFFFFF'];
  for (let i = 0; i < petalCount; i++) {
    const s = fx.seed + i * 17.3;
    const delay = rnd(s) * 0.95;
    const localT = t - (gustStart * 0.4 + delay);
    if (localT < 0) continue;

    const windSpeed = 290 + rnd(s + 1) * 320;
    const startX = fx.x - 360 - rnd(s + 2) * 140;
    const startY = fx.y - 10 - rnd(s + 3) * 215;
    const x = startX + windSpeed * localT;
    const swirl = Math.sin(localT * (4.5 + rnd(s + 4) * 3.5) + i) * (20 + rnd(s + 5) * 18);
    const lift = -localT * (18 + (rnd(s + 6) - 0.38) * 58);
    const y = Math.min(fx.y + 4, startY + swirl + lift);

    if (x > fx.x + 560) continue;
    const appear = clamp01(localT / 0.16);
    const distFade = clamp01((fx.x + 520 - x) / 170);
    const rot = localT * (5 + rnd(s + 7) * 7) * (i % 2 === 0 ? 1 : -1);
    const flip = Math.abs(Math.cos(localT * (6 + rnd(s + 8) * 6) + i));
    const w = 8 + rnd(s + 9) * 8;
    const h = 4.5 + rnd(s + 10) * 4.5;

    ctx.globalAlpha = appear * distFade * fadeOut * 0.92;
    drawSakuraPetalShape(ctx, x, y, w, h, rot, flip, colors[i % colors.length]);
  }

  // Luồng sáng hồng phấn quét nhẹ tại vị trí nạn nhân khi cơn gió ập đến
  if (t >= gustStart && t < gustStart + 0.9) {
    const p = (t - gustStart) / 0.9;
    ctx.globalAlpha = Math.sin(p * Math.PI) * 0.36;
    const g = ctx.createRadialGradient(fx.x, fx.y - 52, 8, fx.x, fx.y - 52, 130 + p * 60);
    g.addColorStop(0, '#FBCFE8');
    g.addColorStop(1, 'rgba(244,114,182,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(fx.x, fx.y - 52, 130 + p * 60, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ---------------------------------------------------------------- VẾT NỨT HƯ KHÔNG (HÚT ĐỐI THỦ VÀO)
function drawVoidRift(ctx: CanvasRenderingContext2D, fx: FinisherFxState, quality: GraphicsQuality): void {
  const t = fx.t;
  const cx = fx.x;
  const cy = fx.y - 90;

  // Hệ số mở / đóng của vết nứt
  const openIn = clamp01(t / 0.34);
  const closeOut = t > VOID_RIFT_SWALLOW_AT + 0.1 ? clamp01(1 - (t - VOID_RIFT_SWALLOW_AT - 0.1) / 0.65) : 1;
  const sizeMul = Math.sin(openIn * Math.PI * 0.5) * closeOut;
  if (sizeMul <= 0.01) return;

  const rx = 68 * sizeMul;
  const ry = 108 * sizeMul;

  // Quầng hút tím đậm phía sau
  ctx.globalAlpha = 0.72 * sizeMul;
  const aura = ctx.createRadialGradient(cx, cy, 8, cx, cy, Math.max(20, ry * 1.45));
  aura.addColorStop(0, 'rgba(15, 3, 35, 0.95)');
  aura.addColorStop(0.42, 'rgba(109, 40, 217, 0.6)');
  aura.addColorStop(0.75, 'rgba(192, 132, 252, 0.22)');
  aura.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(cx, cy, Math.max(20, ry * 1.45), 0, Math.PI * 2);
  ctx.fill();

  // Hình vết nứt răng cưa đen sâu thẳm
  const pts = 18;
  const buildRiftPath = (scaleX: number, scaleY: number, jitterAmp: number) => {
    ctx.beginPath();
    for (let i = 0; i <= pts; i++) {
      const ang = (i / pts) * Math.PI * 2;
      const jag = 1 + Math.sin(ang * 5 + t * 11 + fx.seed) * jitterAmp + Math.cos(ang * 3 - t * 7) * (jitterAmp * 0.6);
      const px = cx + Math.cos(ang) * scaleX * jag;
      const py = cy + Math.sin(ang) * scaleY * jag;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  };

  // Viền phát sáng tím neon ngoài cùng
  ctx.save();
  ctx.globalAlpha = 0.85 * sizeMul;
  ctx.fillStyle = '#C084FC';
  buildRiftPath(rx * 1.12, ry * 1.08, 0.14);
  ctx.fill();

  ctx.globalAlpha = 0.95 * sizeMul;
  ctx.fillStyle = '#5B21B6';
  buildRiftPath(rx * 0.94, ry * 0.94, 0.12);
  ctx.fill();

  // Lõi đen tuyền hư không
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#04020B';
  buildRiftPath(rx * 0.72, ry * 0.78, 0.08);
  ctx.fill();
  ctx.restore();

  // Vòng xoáy hút vào trong vết nứt
  const swirls = quality === 'potato' ? 3 : 6;
  ctx.strokeStyle = '#E9D5FF';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  for (let i = 0; i < swirls; i++) {
    const startAng = t * 6.5 + (i * Math.PI * 2) / swirls;
    ctx.globalAlpha = 0.65 * sizeMul;
    ctx.beginPath();
    for (let step = 0; step <= 10; step++) {
      const k = step / 10;
      const radX = (1.35 - k * 1.05) * rx;
      const radY = (1.28 - k * 1.02) * ry;
      const a = startAng + k * 1.35;
      const px = cx + Math.cos(a) * radX;
      const py = cy + Math.sin(a) * radY;
      if (step === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  // Các hạt năng lượng bị hút từ xung quanh lao thẳng vào tâm vết nứt
  if (quality !== 'potato') {
    const motes = quality === 'low' ? 10 : 20;
    for (let i = 0; i < motes; i++) {
      const s = fx.seed + i * 29.3;
      const phase = ((t * 1.85 + rnd(s)) % 1);
      const inv = 1 - phase;
      const ang = rnd(s + 1) * Math.PI * 2 + phase * 1.6;
      const dist = 42 + inv * 175;
      const px = cx + Math.cos(ang) * dist;
      const py = cy + Math.sin(ang) * dist * 0.78;
      ctx.globalAlpha = Math.sin(phase * Math.PI) * 0.9 * sizeMul;
      ctx.fillStyle = i % 2 === 0 ? '#E879F9' : '#38BDF8';
      ctx.beginPath();
      ctx.arc(px, py, 1.8 + phase * 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Tia sét hư không nứt quanh viền
  if (t < VOID_RIFT_SWALLOW_AT + 0.25) {
    ctx.strokeStyle = '#F0ABFC';
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.78 * sizeMul;
    const cracks = quality === 'potato' ? 2 : 5;
    for (let i = 0; i < cracks; i++) {
      const ang = rnd(fx.seed + i * 19 + Math.floor(t * 14)) * Math.PI * 2;
      const x0 = cx + Math.cos(ang) * rx * 0.95;
      const y0 = cy + Math.sin(ang) * ry * 0.95;
      const x1 = cx + Math.cos(ang + 0.14) * (rx * 1.42);
      const y1 = cy + Math.sin(ang + 0.14) * (ry * 1.38);
      const x2 = cx + Math.cos(ang - 0.1) * (rx * 1.72);
      const y2 = cy + Math.sin(ang - 0.1) * (ry * 1.62);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
  }

  // Sóng xung kích tím chói khi vết nứt nuốt chửng đối thủ và đóng sầm lại
  if (t >= VOID_RIFT_SWALLOW_AT) {
    const a = t - VOID_RIFT_SWALLOW_AT;
    if (a < 0.65) {
      const p = a / 0.65;
      ctx.globalAlpha = (1 - p) * 0.95;
      ctx.strokeStyle = '#F0ABFC';
      ctx.lineWidth = 6 * (1 - p) + 1;
      ctx.beginPath();
      ctx.arc(cx, cy, 18 + p * 145, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

// ---------------------------------------------------------------- ÁNH SÁNG THIÊN ĐƯỜNG (NẤC THANG JACOB HÚT LÊN TRỜI)
function drawAngelicLight(ctx: CanvasRenderingContext2D, fx: FinisherFxState, quality: GraphicsQuality): void {
  const t = fx.t;
  const openIn = clamp01(t / 0.36);
  const fadeOut = t > ANGELIC_VANISH_AT + 0.15 ? clamp01(1 - (t - ANGELIC_VANISH_AT - 0.15) / 0.85) : 1;
  const intensity = openIn * fadeOut;
  if (intensity <= 0.01) return;

  const topY = fx.y - 1050;
  const cx = fx.x;
  const groundY = fx.y + 4;
  const beamHalfW = (76 + Math.sin(t * 5) * 6) * (0.4 + 0.6 * openIn);

  // Nền trời hửng sáng vàng trắng phía trên (cánh cổng thiên đường)
  const portalGrad = ctx.createRadialGradient(cx, topY + 260, 20, cx, topY + 260, 320);
  portalGrad.addColorStop(0, `rgba(255, 255, 255, ${0.85 * intensity})`);
  portalGrad.addColorStop(0.45, `rgba(254, 240, 138, ${0.35 * intensity})`);
  portalGrad.addColorStop(1, 'rgba(254, 240, 138, 0)');
  ctx.globalAlpha = 1;
  ctx.fillStyle = portalGrad;
  ctx.beginPath();
  ctx.arc(cx, topY + 260, 320, 0, Math.PI * 2);
  ctx.fill();

  // Cột sáng chính chiếu thẳng xuống đối thủ
  const colGrad = ctx.createLinearGradient(cx - beamHalfW, 0, cx + beamHalfW, 0);
  colGrad.addColorStop(0, 'rgba(254, 249, 195, 0)');
  colGrad.addColorStop(0.2, `rgba(254, 240, 138, ${0.32 * intensity})`);
  colGrad.addColorStop(0.5, `rgba(255, 255, 255, ${0.68 * intensity})`);
  colGrad.addColorStop(0.8, `rgba(254, 240, 138, ${0.32 * intensity})`);
  colGrad.addColorStop(1, 'rgba(254, 249, 195, 0)');
  ctx.fillStyle = colGrad;
  ctx.beginPath();
  ctx.moveTo(cx - beamHalfW * 0.62, topY);
  ctx.lineTo(cx + beamHalfW * 0.62, topY);
  ctx.lineTo(cx + beamHalfW * 1.48, groundY);
  ctx.lineTo(cx - beamHalfW * 1.48, groundY);
  ctx.closePath();
  ctx.fill();

  // Các nấc thang Jacob rực rỡ xếp dọc từ mặt đất dẫn lên trời
  const rays = quality === 'potato' ? 4 : 7;
  ctx.save();
  ctx.globalAlpha = 0.45 * intensity;
  for (let i = 0; i < rays; i++) {
    const spread = (i / (rays - 1) - 0.5) * 2;
    const xTop = cx + spread * 46;
    const xBot = cx + spread * 255;
    const rayGrad = ctx.createLinearGradient(xTop, topY + 120, xBot, groundY);
    rayGrad.addColorStop(0, 'rgba(255,255,255,0.65)');
    rayGrad.addColorStop(0.6, 'rgba(254,240,138,0.22)');
    rayGrad.addColorStop(1, 'rgba(254,240,138,0)');
    ctx.strokeStyle = rayGrad;
    ctx.lineWidth = i % 2 === 0 ? 12 : 6;
    ctx.beginPath();
    ctx.moveTo(xTop, topY + 120);
    ctx.lineTo(xBot, groundY);
    ctx.stroke();
  }
  ctx.restore();

  // Các bậc thang ánh sáng (Jacob's Ladder steps) cuộn dần lên trời
  const steps = quality === 'potato' ? 6 : 11;
  for (let i = 0; i < steps; i++) {
    const cycle = ((i / steps + t * 0.42) % 1);
    const sy = groundY - cycle * 640;
    const stepW = beamHalfW * (1.28 - cycle * 0.55);
    const stepAlpha = Math.sin(cycle * Math.PI) * 0.85 * intensity;
    ctx.globalAlpha = stepAlpha;
    ctx.strokeStyle = i % 2 === 0 ? '#FFFFFF' : '#FEF08A';
    ctx.lineWidth = 4 - cycle * 1.6;
    ctx.beginPath();
    ctx.ellipse(cx, sy, stepW, 8 + (1 - cycle) * 8, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Hào quang tròn dưới chân nơi đối thủ bắt đầu bay lên
  ctx.globalAlpha = 0.9 * intensity;
  const floorGlow = ctx.createRadialGradient(cx, groundY, 6, cx, groundY, beamHalfW * 1.7);
  floorGlow.addColorStop(0, '#FFFFFF');
  floorGlow.addColorStop(0.45, 'rgba(254,240,138,0.65)');
  floorGlow.addColorStop(1, 'rgba(254,240,138,0)');
  ctx.fillStyle = floorGlow;
  ctx.beginPath();
  ctx.ellipse(cx, groundY, beamHalfW * 1.7, 22, 0, 0, Math.PI * 2);
  ctx.fill();

  // Bụi ánh sáng và sao 4 cánh bay lên theo đối thủ
  if (quality !== 'potato') {
    const motes = quality === 'low' ? 12 : 24;
    for (let i = 0; i < motes; i++) {
      const s = fx.seed + i * 31.7;
      const cycle = ((rnd(s) + t * (0.48 + rnd(s + 1) * 0.35)) % 1);
      const mx = cx + (rnd(s + 2) - 0.5) * beamHalfW * 2.1 + Math.sin(t * 3.5 + i) * 10;
      const my = groundY - cycle * 580;
      ctx.globalAlpha = Math.sin(cycle * Math.PI) * intensity * 0.95;
      ctx.fillStyle = i % 2 === 0 ? '#FFFFFF' : '#FEF08A';
      if (i % 3 === 0) {
        sparkle(ctx, mx, my, 4 + rnd(s + 3) * 5, t * 2.5 + i);
      } else {
        ctx.beginPath();
        ctx.arc(mx, my, 2 + rnd(s + 3) * 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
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
    case 'gold_fireworks':
      drawGoldFireworks(ctx, fx, quality);
      break;
    case 'sakura_petals':
      drawSakuraWind(ctx, fx, quality);
      break;
    case 'void_rift':
      drawVoidRift(ctx, fx, quality);
      break;
    case 'angelic_light':
      drawAngelicLight(ctx, fx, quality);
      break;
  }
  ctx.restore();
}
