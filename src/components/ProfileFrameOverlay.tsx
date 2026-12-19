import React from 'react';
import { DiscordFrameEffect } from '../game/cosmetics';

interface ProfileFrameOverlayProps {
  effect?: DiscordFrameEffect;
  compact?: boolean;
}

/**
 * Purely visual animated overlay inspired by Discord Profile Effects & Avatar Decorations.
 * Always pointer-events-none so underlying buttons/scroll remain 100% interactive.
 */
export const ProfileFrameOverlay: React.FC<ProfileFrameOverlayProps> = ({
  effect,
  compact = false,
}) => {
  if (!effect) return null;

  switch (effect) {
    case 'sakura':
      return (
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] z-[1]">
          <div className="absolute inset-0 bg-gradient-to-b from-pink-400/15 via-transparent to-pink-500/10" />
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <span
              key={i}
              className="discord-petal absolute -top-2 rounded-full bg-pink-300/85 shadow-[0_0_8px_rgba(244,114,182,0.8)]"
              style={{
                left: `${10 + i * 16}%`,
                width: compact ? '6px' : '9px',
                height: compact ? '4px' : '6px',
                animationDelay: `${i * 0.65}s`,
                animationDuration: `${3.6 + (i % 3) * 0.7}s`,
              }}
            />
          ))}
        </div>
      );

    case 'galaxy':
      return (
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] z-[1]">
          <div className="absolute inset-0 bg-gradient-to-tr from-indigo-950/35 via-transparent to-sky-400/20" />
          {[
            [12, 20],
            [28, 65],
            [45, 16],
            [62, 74],
            [78, 28],
            [88, 58],
            [22, 44],
            [72, 14],
          ].map(([x, y], i) => (
            <span
              key={i}
              className="discord-star absolute rounded-full bg-white shadow-[0_0_8px_rgba(129,140,248,0.95)]"
              style={{
                left: `${x}%`,
                top: `${y}%`,
                width: compact ? '3px' : '4px',
                height: compact ? '3px' : '4px',
                animationDelay: `${i * 0.28}s`,
              }}
            />
          ))}
        </div>
      );

    case 'cat_ears':
      return (
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] z-[1]">
          <div className="absolute inset-0 bg-gradient-to-b from-fuchsia-500/18 via-transparent to-purple-500/15" />
          <svg
            viewBox="0 0 120 32"
            className={`absolute left-1/2 -translate-x-1/2 top-0 ${compact ? 'w-16 h-5' : 'w-28 h-8'}`}
            fill="none"
          >
            <path
              d="M12 28 L24 4 L42 26 Z"
              fill="#EC4899"
              fillOpacity="0.35"
              stroke="#F472B6"
              strokeWidth="2.5"
            />
            <path
              d="M108 28 L96 4 L78 26 Z"
              fill="#A855F7"
              fillOpacity="0.35"
              stroke="#E879F9"
              strokeWidth="2.5"
            />
            <path d="M19 24 L25 11 L35 23 Z" fill="#FBCFE8" fillOpacity="0.55" />
            <path d="M101 24 L95 11 L85 23 Z" fill="#FBCFE8" fillOpacity="0.55" />
          </svg>
        </div>
      );

    case 'angel':
      return (
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] z-[1]">
          <div className="absolute inset-0 bg-gradient-to-b from-amber-100/20 via-transparent to-yellow-200/10" />
          <div
            className={`absolute left-1/2 -translate-x-1/2 rounded-full border-2 border-yellow-100/90 shadow-[0_0_16px_rgba(254,240,138,0.95)] ${
              compact ? 'top-1 w-14 h-3.5' : 'top-1.5 w-24 h-5'
            }`}
          />
          {[18, 50, 82].map((x, i) => (
            <span
              key={i}
              className="discord-star absolute rounded-full bg-yellow-100"
              style={{
                left: `${x}%`,
                top: `${compact ? 65 : 22}%`,
                width: '4px',
                height: '4px',
                animationDelay: `${i * 0.4}s`,
              }}
            />
          ))}
        </div>
      );

    case 'devil':
      return (
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] z-[1]">
          <div className="absolute inset-0 bg-gradient-to-t from-red-600/22 via-transparent to-rose-900/25" />
          <svg
            viewBox="0 0 120 32"
            className={`absolute left-1/2 -translate-x-1/2 top-0 ${compact ? 'w-16 h-5' : 'w-28 h-8'}`}
            fill="none"
          >
            <path
              d="M28 28 Q14 16 18 3 Q32 10 38 26 Z"
              fill="#EF4444"
              fillOpacity="0.65"
              stroke="#FCA5A5"
              strokeWidth="2"
            />
            <path
              d="M92 28 Q106 16 102 3 Q88 10 82 26 Z"
              fill="#EF4444"
              fillOpacity="0.65"
              stroke="#FCA5A5"
              strokeWidth="2"
            />
          </svg>
          {[14, 34, 66, 86].map((x, i) => (
            <span
              key={i}
              className="discord-ember absolute bottom-0 rounded-full bg-red-400 shadow-[0_0_8px_#EF4444]"
              style={{
                left: `${x}%`,
                width: compact ? '4px' : '6px',
                height: compact ? '4px' : '6px',
                animationDelay: `${i * 0.55}s`,
              }}
            />
          ))}
        </div>
      );

    case 'cyberpunk':
      return (
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] z-[1]">
          <div className="absolute inset-0 bg-gradient-to-r from-cyan-500/12 via-transparent to-rose-500/15" />
          <div className="discord-scanline absolute inset-x-0 h-5 bg-gradient-to-b from-transparent via-cyan-300/35 to-transparent" />
          <div className="absolute top-1 left-2 right-2 h-[2px] bg-gradient-to-r from-cyan-400 via-transparent to-rose-500 opacity-75" />
          <div className="absolute bottom-1 left-2 right-2 h-[2px] bg-gradient-to-r from-rose-500 via-transparent to-cyan-400 opacity-75" />
        </div>
      );

    case 'lightning':
      return (
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] z-[1]">
          <div className="absolute inset-0 bg-gradient-to-br from-sky-400/15 via-transparent to-yellow-300/15" />
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="discord-bolt absolute inset-0 w-full h-full"
            fill="none"
          >
            <path d="M18 0 L10 34 L22 38 L8 100" stroke="#38BDF8" strokeWidth="2.5" />
            <path d="M84 0 L76 42 L90 46 L74 100" stroke="#FACC15" strokeWidth="2.5" />
          </svg>
        </div>
      );

    case 'aurora':
      return (
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] z-[1]">
          <div className="discord-aurora absolute -inset-x-10 top-0 h-2/3 bg-gradient-to-r from-emerald-400/25 via-cyan-300/30 to-indigo-400/25 blur-md" />
          <div
            className="discord-aurora absolute -inset-x-10 bottom-0 h-1/2 bg-gradient-to-r from-sky-400/15 via-emerald-300/20 to-teal-300/15 blur-md"
            style={{ animationDelay: '1.6s' }}
          />
        </div>
      );

    case 'hellfire':
      return (
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] z-[1]">
          <div className="absolute inset-0 bg-gradient-to-t from-orange-500/28 via-red-500/8 to-transparent" />
          {[8, 22, 38, 54, 70, 86].map((x, i) => (
            <span
              key={i}
              className="discord-ember absolute bottom-0 rounded-full bg-amber-300 shadow-[0_0_10px_#F97316]"
              style={{
                left: `${x}%`,
                width: compact ? '4px' : '7px',
                height: compact ? '4px' : '7px',
                animationDelay: `${i * 0.42}s`,
                animationDuration: `${2.1 + (i % 3) * 0.5}s`,
              }}
            />
          ))}
        </div>
      );

    case 'dragon':
      return (
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] z-[1]">
          <div
            className="discord-aurora absolute -inset-8 bg-gradient-to-r from-emerald-400/22 via-amber-400/22 to-emerald-500/18 blur-md"
          />
          <div className="absolute top-1.5 left-2 w-4 h-4 border-t-2 border-l-2 border-amber-300/90" />
          <div className="absolute top-1.5 right-2 w-4 h-4 border-t-2 border-r-2 border-amber-300/90" />
          <div className="absolute bottom-1.5 left-2 w-4 h-4 border-b-2 border-l-2 border-emerald-300/90" />
          <div className="absolute bottom-1.5 right-2 w-4 h-4 border-b-2 border-r-2 border-emerald-300/90" />
        </div>
      );

    case 'butterfly':
      return (
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] z-[1]">
          <div className="absolute inset-0 bg-gradient-to-br from-purple-400/16 via-transparent to-cyan-300/18" />
          {[
            [16, 28, '#C084FC'],
            [78, 22, '#67E8F9'],
            [28, 72, '#E879F9'],
            [82, 68, '#A5F3FC'],
          ].map(([x, y, color], i) => (
            <span
              key={i}
              className="discord-star absolute text-xs font-bold"
              style={{
                left: `${x}%`,
                top: `${y}%`,
                color: String(color),
                animationDelay: `${i * 0.45}s`,
              }}
            >
              ✦
            </span>
          ))}
        </div>
      );

    case 'nitro_prism':
      return (
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] z-[1]">
          <div
            className="discord-prism-bg absolute inset-0 opacity-22"
            style={{
              backgroundImage:
                'linear-gradient(120deg, #EC4899, #A855F7, #38BDF8, #34D399, #FACC15, #EC4899)',
            }}
          />
          <div
            className="discord-prism-bg absolute top-0 inset-x-0 h-[3px]"
            style={{
              backgroundImage:
                'linear-gradient(90deg, #EC4899, #A855F7, #38BDF8, #34D399, #FACC15, #EC4899)',
            }}
          />
          <div
            className="discord-prism-bg absolute bottom-0 inset-x-0 h-[3px]"
            style={{
              backgroundImage:
                'linear-gradient(90deg, #FACC15, #34D399, #38BDF8, #A855F7, #EC4899, #FACC15)',
            }}
          />
        </div>
      );
  }
};
