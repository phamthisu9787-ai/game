import React, { useEffect, useRef } from 'react';
import { renderCharacterPortraitToCanvas } from '../game/renderer';
import { FighterAnimState } from '../game/types';

interface CanvasCharacterPreviewProps {
  charId: string;
  width?: number;
  height?: number;
  animState?: FighterAnimState;
  isRage?: boolean;
  className?: string;
}

export const CanvasCharacterPreview: React.FC<CanvasCharacterPreviewProps> = ({
  charId,
  width = 160,
  height = 160,
  animState = 'idle',
  isRage = false,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let raf = 0;
    let isVisible = true;
    const start = performance.now();
    let lastDraw = 0;
    const FRAME_INTERVAL_MS = 50; // ~20fps for crisp UI cards with ~3x less CPU

    renderCharacterPortraitToCanvas(canvas, charId, 0, animState, isRage);

    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          isVisible = entries[0]?.isIntersecting ?? true;
        },
        { threshold: 0.05 }
      );
      observer.observe(canvas);
    }

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      if (!isVisible || document.hidden) return;
      if (now - lastDraw < FRAME_INTERVAL_MS) return;
      lastDraw = now;
      const elapsed = (now - start) / 1000;
      renderCharacterPortraitToCanvas(canvas, charId, elapsed, animState, isRage);
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      observer?.disconnect();
    };
  }, [charId, animState, isRage]);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      className={className}
    />
  );
};
