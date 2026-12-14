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
    const start = performance.now();

    const draw = (now: number) => {
      const elapsed = (now - start) / 1000;
      renderCharacterPortraitToCanvas(canvas, charId, elapsed, animState, isRage);
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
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
