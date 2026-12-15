import React, { useEffect, useRef, useState } from 'react';

export type CanvasIconVariant = 'passive' | 'skill' | 'rage';

interface CanvasIconButtonProps {
  variant: CanvasIconVariant;
  accentColor?: string;
  onClick: () => void;
  title: string;
  size?: number;
}

export const CanvasIconButton: React.FC<CanvasIconButtonProps> = ({
  variant,
  accentColor,
  onClick,
  title,
  size = 40,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hovered, setHovered] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    let lastDraw = 0;
    const frameInterval = hovered ? 33 : 66;

    const baseColor =
      variant === 'rage'
        ? '#F59E0B'
        : variant === 'passive'
          ? '#38BDF8'
          : accentColor || '#38BDF8';
    const secColor =
      variant === 'rage' ? '#EF4444' : variant === 'passive' ? '#818CF8' : '#0EA5E9';

    const drawFrame = (now: number) => {
      const t = now * 0.001;
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, size, size);

      const cx = size * 0.5;
      const cy = size * 0.5;
      const r = size * 0.42;

      // Glowing canvas button plate (concentric fill instead of per-frame radial gradient)
      ctx.fillStyle = '#0B0F1A';
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = hovered ? `${baseColor}44` : `${baseColor}22`;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.84, 0, Math.PI * 2);
      ctx.fill();

      // Rotating dashed outer ring
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(t * (hovered ? 2.2 : 0.7));
      ctx.strokeStyle = hovered ? '#FFFFFF' : baseColor;
      ctx.lineWidth = hovered ? 2 : 1.5;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, r - 1.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // Variant-specific vector icon drawn purely on Canvas
      ctx.save();
      ctx.translate(cx, cy);
      if (variant === 'passive') {
        const pulse = 1 + Math.sin(t * 4) * 0.08;
        ctx.scale(pulse, pulse);
        ctx.fillStyle = baseColor;
        ctx.strokeStyle = '#E0F2FE';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(0, -8);
        ctx.lineTo(7, 0);
        ctx.lineTo(0, 8);
        ctx.lineTo(-7, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        const a = t * 3;
        ctx.fillStyle = secColor;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 10, Math.sin(a) * 10, 2.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (variant === 'rage') {
        const flicker = Math.sin(t * 9) * 1.1;
        ctx.fillStyle = '#F59E0B';
        ctx.beginPath();
        ctx.moveTo(0, -10 + flicker * 0.5);
        ctx.quadraticCurveTo(8, -2, 6, 6);
        ctx.quadraticCurveTo(0, 11, -6, 6);
        ctx.quadraticCurveTo(-8, -2, 0, -10 + flicker * 0.5);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#FEF08A';
        ctx.beginPath();
        ctx.arc(0, 2.5, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(0, 3, 2.2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const pulse = hovered ? 1.1 : 1 + Math.sin(t * 3.5) * 0.05;
        ctx.scale(pulse, pulse);
        ctx.fillStyle = hovered ? '#FFFFFF' : baseColor;
        ctx.strokeStyle = secColor;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(-4, -6.5);
        ctx.lineTo(7.5, 0);
        ctx.lineTo(-4, 6.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
      ctx.restore();
    };

    drawFrame(performance.now());
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (document.hidden || now - lastDraw < frameInterval) return;
      lastDraw = now;
      drawFrame(now);
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [variant, accentColor, hovered, size]);

  return (
    <button
      type="button"
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      title={title}
      aria-label={title}
      className="shrink-0 rounded-full p-0.5 transition-transform active:scale-90 hover:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
    >
      <canvas
        ref={canvasRef}
        style={{ width: size, height: size }}
        className="block rounded-full"
      />
    </button>
  );
};
