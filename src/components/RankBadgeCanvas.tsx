import React, { useEffect, useRef } from 'react';
import { drawRankBadgeToCanvas } from '../game/ranks';

interface RankBadgeCanvasProps {
  points: number;
  size?: number;
  animate?: boolean;
  className?: string;
}

export const RankBadgeCanvas: React.FC<RankBadgeCanvasProps> = ({
  points,
  size = 48,
  animate = false,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (!animate) {
      drawRankBadgeToCanvas(ctx, points, size, 0);
      return;
    }

    let rafId = 0;
    const start = performance.now();
    const render = () => {
      const t = (performance.now() - start) / 1000;
      drawRankBadgeToCanvas(ctx, points, size, t);
      rafId = requestAnimationFrame(render);
    };
    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [points, size, animate]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: size, height: size }}
      className={`shrink-0 ${className}`}
    />
  );
};
