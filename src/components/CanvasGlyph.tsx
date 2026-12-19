import React, { useEffect, useRef } from 'react';

/**
 * Icon HUD vẽ hoàn toàn bằng Canvas 2D (không emoji, không SVG, không font icon).
 * Lưới vẽ 24x24, nét bo tròn. Màu lấy từ CSS `color` của phần tử nên các class
 * `text-*` / style={{ color }} dùng y như trước.
 */
export type GlyphName =
  | 'pause' | 'play' | 'rotate' | 'home' | 'flame' | 'cloud' | 'coins' | 'gamepad'
  | 'sliders' | 'wifi' | 'wifiOff' | 'film' | 'zap' | 'message' | 'send' | 'x'
  | 'alert' | 'shield' | 'skull' | 'timer' | 'crown' | 'crosshair' | 'star'
  | 'chevUp' | 'chevDown';

type Ctx = CanvasRenderingContext2D;

const line = (c: Ctx, pts: [number, number][], close = false) => {
  c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  if (close) c.closePath();
};
const circle = (c: Ctx, x: number, y: number, r: number) => {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
};
const rrect = (c: Ctx, x: number, y: number, w: number, h: number, r: number) => {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
};

const DRAW: Record<GlyphName, (c: Ctx) => void> = {
  pause: (c) => {
    rrect(c, 6, 4, 4, 16, 1); c.fill();
    rrect(c, 14, 4, 4, 16, 1); c.fill();
  },
  play: (c) => {
    line(c, [[7, 4], [20, 12], [7, 20]], true); c.fill(); c.stroke();
  },
  rotate: (c) => {
    c.beginPath(); c.arc(12, 12, 8, Math.PI * 0.9, Math.PI * 2.55); c.stroke();
    line(c, [[3, 4], [3, 10], [9, 10]]); c.stroke();
  },
  home: (c) => {
    line(c, [[3, 11], [12, 3], [21, 11]]); c.stroke();
    line(c, [[5, 10], [5, 21], [10, 21], [10, 15], [14, 15], [14, 21], [19, 21], [19, 10]]); c.stroke();
  },
  flame: (c) => {
    c.beginPath();
    c.moveTo(12, 2);
    c.quadraticCurveTo(19, 8, 18, 15);
    c.quadraticCurveTo(17, 22, 12, 22);
    c.quadraticCurveTo(6, 22, 6, 15);
    c.quadraticCurveTo(6, 11, 9, 9);
    c.quadraticCurveTo(9, 12, 11, 12);
    c.quadraticCurveTo(10, 7, 12, 2);
    c.closePath(); c.stroke();
  },
  cloud: (c) => {
    c.beginPath();
    c.moveTo(7, 19);
    c.arc(7, 14.5, 4.5, Math.PI * 0.5, Math.PI * 1.5);
    c.arc(12.5, 9.5, 5.5, Math.PI * 1.1, Math.PI * 1.9);
    c.arc(17, 14.5, 4.5, Math.PI * 1.5, Math.PI * 0.5);
    c.closePath(); c.fill(); c.stroke();
  },
  coins: (c) => {
    circle(c, 9, 9, 6); c.stroke();
    c.beginPath(); c.arc(15, 15, 6, -Math.PI * 0.2, Math.PI * 1.2); c.stroke();
    line(c, [[8, 7], [8, 11]]); c.stroke();
  },
  gamepad: (c) => {
    rrect(c, 2, 7, 20, 11, 5); c.stroke();
    line(c, [[7, 10], [7, 15]]); c.stroke();
    line(c, [[4.5, 12.5], [9.5, 12.5]]); c.stroke();
    circle(c, 15.5, 11.5, 1.1); c.fill();
    circle(c, 18.5, 14, 1.1); c.fill();
  },
  sliders: (c) => {
    line(c, [[3, 7], [21, 7]]); c.stroke();
    line(c, [[3, 12], [21, 12]]); c.stroke();
    line(c, [[3, 17], [21, 17]]); c.stroke();
    circle(c, 8, 7, 2.4); c.fill();
    circle(c, 16, 12, 2.4); c.fill();
    circle(c, 10, 17, 2.4); c.fill();
  },
  wifi: (c) => {
    for (const r of [5, 9, 13]) {
      c.beginPath(); c.arc(12, 19, r, Math.PI * 1.25, Math.PI * 1.75); c.stroke();
    }
    circle(c, 12, 19, 1.4); c.fill();
  },
  wifiOff: (c) => {
    for (const r of [5, 9, 13]) {
      c.beginPath(); c.arc(12, 19, r, Math.PI * 1.25, Math.PI * 1.75); c.stroke();
    }
    circle(c, 12, 19, 1.4); c.fill();
    line(c, [[3, 3], [21, 21]]); c.stroke();
  },
  film: (c) => {
    rrect(c, 3, 4, 18, 16, 2); c.stroke();
    line(c, [[8, 4], [8, 20]]); c.stroke();
    line(c, [[16, 4], [16, 20]]); c.stroke();
    for (const y of [8, 12, 16]) { line(c, [[3, y], [8, y]]); c.stroke(); line(c, [[16, y], [21, y]]); c.stroke(); }
  },
  zap: (c) => {
    line(c, [[13, 2], [4, 14], [11, 14], [10, 22], [20, 9], [13, 9]], true); c.fill(); c.stroke();
  },
  message: (c) => {
    c.beginPath();
    c.moveTo(4, 5); c.lineTo(20, 5); c.arcTo(21, 5, 21, 6, 1);
    c.lineTo(21, 16); c.arcTo(21, 17, 20, 17, 1);
    c.lineTo(10, 17); c.lineTo(5, 21); c.lineTo(5, 17);
    c.lineTo(4, 17); c.arcTo(3, 17, 3, 16, 1);
    c.lineTo(3, 6); c.arcTo(3, 5, 4, 5, 1);
    c.closePath(); c.stroke();
  },
  send: (c) => {
    line(c, [[21, 3], [3, 10], [10, 13], [13, 20]], true); c.stroke();
    line(c, [[21, 3], [10, 13]]); c.stroke();
  },
  x: (c) => {
    line(c, [[5, 5], [19, 19]]); c.stroke();
    line(c, [[19, 5], [5, 19]]); c.stroke();
  },
  alert: (c) => {
    c.lineJoin = 'round';
    line(c, [[12, 3], [22, 20], [2, 20]], true); c.stroke();
    line(c, [[12, 9], [12, 14]]); c.stroke();
    circle(c, 12, 17, 1.1); c.fill();
  },
  shield: (c) => {
    c.beginPath();
    c.moveTo(12, 2.5); c.lineTo(20, 5.5); c.lineTo(20, 12);
    c.quadraticCurveTo(20, 18.5, 12, 21.5);
    c.quadraticCurveTo(4, 18.5, 4, 12);
    c.lineTo(4, 5.5); c.closePath(); c.stroke();
  },
  skull: (c) => {
    c.beginPath(); c.arc(12, 10, 8, Math.PI * 0.8, Math.PI * 0.2 + Math.PI * 2);
    c.lineTo(16, 20); c.lineTo(8, 20); c.closePath(); c.stroke();
    circle(c, 9, 10.5, 1.8); c.fill();
    circle(c, 15, 10.5, 1.8); c.fill();
    line(c, [[10.5, 20], [10.5, 16.5]]); c.stroke();
    line(c, [[13.5, 20], [13.5, 16.5]]); c.stroke();
  },
  timer: (c) => {
    line(c, [[9, 2], [15, 2]]); c.stroke();
    circle(c, 12, 14, 8); c.stroke();
    line(c, [[12, 14], [12, 9]]); c.stroke();
    line(c, [[18, 7], [19.5, 5.5]]); c.stroke();
  },
  crown: (c) => {
    line(c, [[3, 18], [3, 7], [8, 12], [12, 5], [16, 12], [21, 7], [21, 18]], true); c.fill(); c.stroke();
  },
  crosshair: (c) => {
    circle(c, 12, 12, 7.5); c.stroke();
    line(c, [[12, 1.5], [12, 7]]); c.stroke();
    line(c, [[12, 17], [12, 22.5]]); c.stroke();
    line(c, [[1.5, 12], [7, 12]]); c.stroke();
    line(c, [[17, 12], [22.5, 12]]); c.stroke();
    circle(c, 12, 12, 1.3); c.fill();
  },
  star: (c) => {
    const pts: [number, number][] = [];
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 ? 4.8 : 10.5;
      pts.push([12 + Math.cos(a) * r, 12.8 + Math.sin(a) * r]);
    }
    line(c, pts, true); c.fill();
  },
  chevUp: (c) => { line(c, [[5, 15], [12, 8], [19, 15]]); c.stroke(); },
  chevDown: (c) => { line(c, [[5, 9], [12, 16], [19, 9]]); c.stroke(); },
};

interface GlyphProps {
  className?: string;
  style?: React.CSSProperties;
}

const GlyphBase: React.FC<GlyphProps & { name: GlyphName }> = ({ name, className, style }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const draw = () => {
      const rect = canvas.getBoundingClientRect();
      const size = rect.width > 0 ? rect.width : 14;
      const dpr = Math.min(3, window.devicePixelRatio || 1);
      const px = Math.max(8, Math.round(size * dpr));
      if (canvas.width !== px || canvas.height !== px) {
        canvas.width = px;
        canvas.height = px;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const color = getComputedStyle(canvas).color || '#cbd5e1';
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, px, px);
      ctx.scale(px / 24, px / 24);
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      DRAW[name](ctx);
    };
    draw();
    // Màu đổi theo hover/transition của nút cha → vẽ lại sau khi CSS đổi màu xong.
    const host = canvas.closest('button') || canvas.parentElement;
    let timer = 0;
    const redraw = () => {
      draw();
      window.clearTimeout(timer);
      timer = window.setTimeout(draw, 220);
    };
    host?.addEventListener('pointerenter', redraw);
    host?.addEventListener('pointerleave', redraw);
    host?.addEventListener('focus', redraw, true);
    host?.addEventListener('blur', redraw, true);
    return () => {
      window.clearTimeout(timer);
      host?.removeEventListener('pointerenter', redraw);
      host?.removeEventListener('pointerleave', redraw);
      host?.removeEventListener('focus', redraw, true);
      host?.removeEventListener('blur', redraw, true);
    };
    // Chỉ vẽ lại khi icon/kích thước/màu thay đổi — KHÔNG chạy mỗi lần HUD render (20 lần/giây),
    // vì getComputedStyle + getBoundingClientRect ép layout và làm tụt FPS.
  }, [name, className, style?.color]);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className={className}
      style={{ display: 'inline-block', verticalAlign: '-0.15em', ...style }}
    />
  );
};

const Glyph = React.memo(GlyphBase, (a, b) => a.name === b.name && a.className === b.className && a.style?.color === b.style?.color);

const make = (name: GlyphName) => {
  const C: React.FC<GlyphProps> = (p) => <Glyph name={name} {...p} />;
  C.displayName = `Glyph(${name})`;
  return C;
};

export const Pause = make('pause');
export const Play = make('play');
export const RotateCcw = make('rotate');
export const Home = make('home');
export const Flame = make('flame');
export const Cloud = make('cloud');
export const Coins = make('coins');
export const Gamepad2 = make('gamepad');
export const SlidersHorizontal = make('sliders');
export const Wifi = make('wifi');
export const WifiOff = make('wifiOff');
export const Film = make('film');
export const Zap = make('zap');
export const MessageSquare = make('message');
export const Send = make('send');
export const X = make('x');
export const AlertTriangle = make('alert');
export const Shield = make('shield');
export const Skull = make('skull');
export const Timer = make('timer');
export const Crown = make('crown');
export const Crosshair = make('crosshair');
export const Star = make('star');
export const ChevronUp = make('chevUp');
export const ChevronDown = make('chevDown');
