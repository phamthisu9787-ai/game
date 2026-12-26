import React, { useEffect, useState } from 'react';

interface RippleItem {
  id: number;
  x: number;
  y: number;
  size: number;
  color: string;
}

interface ButtonFxLayerProps {
  enabled?: boolean;
}

/**
 * Global click/tap burst effect for ALL <button> elements across the app.
 * Renders a lightweight fixed pointer-events-none overlay so buttons keep clean layouts
 * while every tap gets immediate tactile visual feedback.
 */
export const ButtonFxLayer: React.FC<ButtonFxLayerProps> = ({ enabled = true }) => {
  const [ripples, setRipples] = useState<RippleItem[]>([]);

  useEffect(() => {
    document.body.classList.toggle('no-btn-fx', !enabled);
    if (!enabled) {
      setRipples([]);
      return () => {
        document.body.classList.remove('no-btn-fx');
      };
    }

    let nextId = 1;
    const timers: number[] = [];

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      const btn = target?.closest('button');
      if (!btn || btn.hasAttribute('disabled') || btn.getAttribute('aria-disabled') === 'true') {
        return;
      }

      const rect = btn.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      // Sample subtle accent hue from button background if bright, otherwise warm sky-white spark
      const bg = getComputedStyle(btn).backgroundColor;
      let color = 'rgba(255, 255, 255, 0.72)';
      const m = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
      if (m) {
        const r = Number(m[1]);
        const g = Number(m[2]);
        const b = Number(m[3]);
        const isDark = r + g + b < 180;
        if (!isDark) {
          color = 'rgba(255, 255, 255, 0.85)';
        } else {
          color = 'rgba(125, 211, 252, 0.72)';
        }
      }

      const id = nextId++;
      const size = Math.max(42, Math.min(86, Math.max(rect.width, rect.height) * 0.65));
      setRipples((prev) => [...prev.slice(-10), { id, x: e.clientX, y: e.clientY, size, color }]);

      const tid = window.setTimeout(() => {
        setRipples((prev) => prev.filter((item) => item.id !== id));
      }, 460);
      timers.push(tid);
    };

    document.addEventListener('pointerdown', handlePointerDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      timers.forEach((tid) => window.clearTimeout(tid));
      document.body.classList.remove('no-btn-fx');
    };
  }, [enabled]);

  if (!enabled || ripples.length === 0) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-[120] overflow-hidden" aria-hidden="true">
      {ripples.map((r) => (
        <span
          key={r.id}
          className="global-btn-ripple absolute rounded-full"
          style={{
            left: `${r.x}px`,
            top: `${r.y}px`,
            width: `${r.size}px`,
            height: `${r.size}px`,
            borderColor: r.color,
            background: `radial-gradient(circle, ${r.color} 0%, transparent 68%)`,
          }}
        />
      ))}
    </div>
  );
};
