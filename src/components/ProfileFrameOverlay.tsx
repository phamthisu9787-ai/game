import React from 'react';
import { DiscordFrameEffect } from '../game/cosmetics';

interface ProfileFrameOverlayProps {
  effect?: DiscordFrameEffect;
  compact?: boolean;
  zIndexClass?: string;
}

/**
 * Purely visual animated overlay inspired by Discord Profile Effects & Avatar Decorations.
 * Always pointer-events-none so underlying buttons/scroll remain 100% interactive.
 */
export const ProfileFrameOverlay: React.FC<ProfileFrameOverlayProps> = ({
  effect,
  compact = false,
  zIndexClass = 'z-[1]',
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

    case 'holly_garland':
      if (!compact) {
        return (
          <div className={`pointer-events-none absolute -inset-x-2 -top-6 -bottom-4 overflow-visible ${zIndexClass}`}>
            {/* Outer pine garland border hugging the exact popup edges */}
            <div className="absolute inset-x-2 top-6 bottom-4 rounded-2xl border-[3px] border-emerald-700/85 shadow-[0_0_24px_rgba(22,163,74,0.34),0_0_0_2px_rgba(5,46,22,0.85)]" />

            {/* Top stretching pine & red-ribbon rail */}
            <svg viewBox="0 0 400 32" preserveAspectRatio="none" className="absolute top-[10px] inset-x-8 h-8 w-[calc(100%-4rem)] drop-shadow-[0_4px_10px_rgba(0,0,0,0.6)]" fill="none">
              <defs>
                <linearGradient id="hgPine" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#4d7c0f" />
                  <stop offset="50%" stopColor="#166534" />
                  <stop offset="100%" stopColor="#052e16" />
                </linearGradient>
                <linearGradient id="hgBow" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#f87171" />
                  <stop offset="45%" stopColor="#dc2626" />
                  <stop offset="100%" stopColor="#7f1d1d" />
                </linearGradient>
                <linearGradient id="hgGold" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#fef3c7" />
                  <stop offset="50%" stopColor="#f59e0b" />
                  <stop offset="100%" stopColor="#92400e" />
                </linearGradient>
              </defs>
              <path d="M0 16 Q100 8 200 16 T400 16" stroke="url(#hgPine)" strokeWidth="18" strokeLinecap="round" />
              <path d="M0 16 Q100 10 200 16 T400 16" stroke="#65a30d" strokeWidth="6" strokeDasharray="10 8" opacity="0.72" />
              <path d="M0 18 Q50 4 100 18 T200 18 T300 18 T400 18" stroke="url(#hgBow)" strokeWidth="4" strokeLinecap="round" />
            </svg>

            {/* Bottom stretching pine rail */}
            <svg viewBox="0 0 400 28" preserveAspectRatio="none" className="absolute bottom-[4px] inset-x-8 h-7 w-[calc(100%-4rem)] drop-shadow-[0_4px_10px_rgba(0,0,0,0.6)]" fill="none">
              <path d="M0 14 Q100 22 200 14 T400 14" stroke="url(#hgPine)" strokeWidth="16" strokeLinecap="round" />
              <path d="M0 14 Q100 20 200 14 T400 14" stroke="#65a30d" strokeWidth="5" strokeDasharray="10 8" opacity="0.7" />
              <path d="M0 14 Q65 24 130 14 T265 14 T400 14" stroke="url(#hgBow)" strokeWidth="3.2" strokeLinecap="round" opacity="0.88" />
            </svg>

            {/* Top-left corner pine drape, holly berries & golden bell */}
            <svg viewBox="0 0 76 76" className="absolute top-[6px] left-0 w-[68px] h-[68px] drop-shadow-[0_6px_12px_rgba(0,0,0,0.65)]" fill="none">
              <path d="M12 72 C6 36, 14 14, 72 14 L72 28 C28 28, 22 36, 24 72 Z" fill="url(#hgPine)" stroke="#052e16" strokeWidth="1.1" />
              <circle cx="28" cy="24" r="4" fill="#ef4444" stroke="#7f1d1d" strokeWidth="0.8" />
              <circle cx="37" cy="29" r="3.4" fill="#ef4444" stroke="#7f1d1d" strokeWidth="0.8" />
              <circle cx="22" cy="36" r="3.2" fill="#ef4444" stroke="#7f1d1d" strokeWidth="0.8" />
              <g transform="translate(18 30) rotate(24)">
                <path d="M-10 12 C-9 0, -5 -8, 0 -8 C5 -8, 9 0, 10 12 Z" fill="url(#hgGold)" stroke="#78350f" strokeWidth="1.1" />
                <ellipse cx="0" cy="12" rx="10.5" ry="3" fill="#d97706" />
                <circle cx="0" cy="14.5" r="2.8" fill="#fef3c7" />
              </g>
            </svg>

            {/* Top-right corner pine drape, holly berries & golden bell */}
            <svg viewBox="0 0 76 76" className="absolute top-[6px] right-0 w-[68px] h-[68px] drop-shadow-[0_6px_12px_rgba(0,0,0,0.65)]" fill="none">
              <path d="M64 72 C70 36, 62 14, 4 14 L4 28 C48 28, 54 36, 52 72 Z" fill="url(#hgPine)" stroke="#052e16" strokeWidth="1.1" />
              <circle cx="48" cy="24" r="4" fill="#ef4444" stroke="#7f1d1d" strokeWidth="0.8" />
              <circle cx="39" cy="29" r="3.4" fill="#ef4444" stroke="#7f1d1d" strokeWidth="0.8" />
              <circle cx="54" cy="36" r="3.2" fill="#ef4444" stroke="#7f1d1d" strokeWidth="0.8" />
              <g transform="translate(58 30) rotate(-24)">
                <path d="M-10 12 C-9 0, -5 -8, 0 -8 C5 -8, 9 0, 10 12 Z" fill="url(#hgGold)" stroke="#78350f" strokeWidth="1.1" />
                <ellipse cx="0" cy="12" rx="10.5" ry="3" fill="#d97706" />
                <circle cx="0" cy="14.5" r="2.8" fill="#fef3c7" />
              </g>
            </svg>

            {/* Bottom-left & bottom-right pine corner accents */}
            <svg viewBox="0 0 64 64" className="absolute bottom-[2px] left-0 w-[56px] h-[56px] drop-shadow-[0_4px_10px_rgba(0,0,0,0.65)]" fill="none">
              <path d="M12 4 C8 34, 16 50, 60 50 L60 36 C28 36, 22 28, 24 4 Z" fill="url(#hgPine)" stroke="#052e16" strokeWidth="1.1" />
              <circle cx="24" cy="40" r="3.5" fill="#ef4444" stroke="#7f1d1d" strokeWidth="0.7" />
              <circle cx="33" cy="44" r="3" fill="#ef4444" stroke="#7f1d1d" strokeWidth="0.7" />
            </svg>
            <svg viewBox="0 0 64 64" className="absolute bottom-[2px] right-0 w-[56px] h-[56px] drop-shadow-[0_4px_10px_rgba(0,0,0,0.65)]" fill="none">
              <path d="M52 4 C56 34, 48 50, 4 50 L4 36 C36 36, 42 28, 40 4 Z" fill="url(#hgPine)" stroke="#052e16" strokeWidth="1.1" />
              <circle cx="40" cy="40" r="3.5" fill="#ef4444" stroke="#7f1d1d" strokeWidth="0.7" />
              <circle cx="31" cy="44" r="3" fill="#ef4444" stroke="#7f1d1d" strokeWidth="0.7" />
            </svg>

            {/* Center oversized red satin bow perched directly ABOVE the popup top edge */}
            <svg viewBox="0 0 160 88" className="absolute -top-2 left-1/2 -translate-x-1/2 w-[142px] sm:w-[164px] h-[78px] sm:h-[90px] drop-shadow-[0_8px_14px_rgba(0,0,0,0.7)]" fill="none">
              <path d="M74 34 C56 54, 42 66, 30 78 L48 78 C57 66, 67 52, 76 38 Z" fill="url(#hgBow)" stroke="#7f1d1d" strokeWidth="1" />
              <path d="M86 34 C104 54, 118 66, 130 78 L112 78 C103 66, 93 52, 84 38 Z" fill="url(#hgBow)" stroke="#7f1d1d" strokeWidth="1" />
              <path d="M75 28 C52 0, 18 6, 22 30 C25 48, 52 45, 74 34 Z" fill="url(#hgBow)" stroke="#7f1d1d" strokeWidth="1.3" />
              <path d="M85 28 C108 0, 142 6, 138 30 C135 48, 108 45, 86 34 Z" fill="url(#hgBow)" stroke="#7f1d1d" strokeWidth="1.3" />
              <path d="M36 20 Q52 14 68 26" stroke="#fecaca" strokeWidth="2.1" strokeLinecap="round" opacity="0.75" />
              <path d="M124 20 Q108 14 92 26" stroke="#fecaca" strokeWidth="2.1" strokeLinecap="round" opacity="0.75" />
              <ellipse cx="80" cy="31" rx="11.5" ry="10" fill="#dc2626" stroke="#7f1d1d" strokeWidth="1.3" />
            </svg>

            {/* Warm fairy gold sparkles orbiting outside border */}
            {[
              ['14%', '2%'], ['32%', '1%'], ['68%', '1%'], ['86%', '2%'],
              ['22%', '98%'], ['50%', '99%'], ['78%', '98%'],
            ].map(([left, top], i) => (
              <span
                key={i}
                className="floral-twinkle absolute text-amber-200 leading-none"
                style={{ left, top, fontSize: i % 2 === 0 ? '11px' : '9px', animationDelay: `${i * 0.34}s`, textShadow: '0 0 8px #fde047' }}
              >
                ✦
              </span>
            ))}
          </div>
        );
      }

      return (
        <div className={`pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] ${zIndexClass}`}>
          <div className="absolute inset-x-0 top-0 h-12 bg-gradient-to-b from-emerald-950/50 via-emerald-950/15 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-emerald-950/50 via-emerald-950/15 to-transparent" />

          {/* Top pine garland, red satin bow center & golden corner bells */}
          <svg
            viewBox="0 0 420 76"
            preserveAspectRatio="xMidYMin slice"
            className="absolute top-0 inset-x-0 w-full h-10"
            fill="none"
          >
            <defs>
              <linearGradient id="hgPineCompact" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#3f6212" />
                <stop offset="50%" stopColor="#166534" />
                <stop offset="100%" stopColor="#052e16" />
              </linearGradient>
              <linearGradient id="hgBowCompact" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#f87171" />
                <stop offset="45%" stopColor="#dc2626" />
                <stop offset="100%" stopColor="#7f1d1d" />
              </linearGradient>
              <linearGradient id="hgGoldCompact" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#fef3c7" />
                <stop offset="50%" stopColor="#f59e0b" />
                <stop offset="100%" stopColor="#92400e" />
              </linearGradient>
            </defs>

            <path
              d="M0 44 C10 18, 22 10, 56 12 C120 15, 298 15, 364 12 C398 10, 410 18, 420 44 L420 0 L0 0 Z"
              fill="url(#hgPineCompact)"
              opacity="0.96"
            />
            <path
              d="M4 38 C16 20, 46 18, 92 22 C156 26, 264 26, 328 22 C374 18, 404 20, 416 38"
              stroke="#4d7c0f"
              strokeWidth="4"
              strokeDasharray="6 4"
              strokeLinecap="round"
              opacity="0.72"
            />
            <path
              d="M28 16 Q98 30 162 12 Q210 20 258 12 Q322 30 392 16"
              stroke="url(#hgBowCompact)"
              strokeWidth="4"
              strokeLinecap="round"
              opacity="0.9"
            />
            {[
              [42, 16], [52, 20], [84, 15], [124, 19], [148, 12],
              [274, 13], [296, 19], [336, 14], [368, 20], [382, 16],
            ].map(([bx, by], i) => (
              <circle key={i} cx={bx} cy={by} r={i % 2 === 0 ? 3.2 : 2.6} fill="#ef4444" stroke="#7f1d1d" strokeWidth="0.6" />
            ))}
            {[
              { x: 18, y: 24, r: 22 },
              { x: 402, y: 24, r: -22 },
            ].map((bl, i) => (
              <g key={i} transform={`translate(${bl.x} ${bl.y}) rotate(${bl.r})`}>
                <path d="M-8 10 C-7 0, -4 -6, 0 -6 C4 -6, 7 0, 8 10 Z" fill="url(#hgGoldCompact)" stroke="#78350f" strokeWidth="0.9" />
                <ellipse cx="0" cy="10" rx="8.5" ry="2.5" fill="#d97706" />
                <circle cx="0" cy="12" r="2.2" fill="#fef3c7" />
              </g>
            ))}
            <g transform="translate(210 18)">
              <path d="M-6 4 C-18 16, -24 22, -30 28 L-18 28 C-14 22, -8 14, -2 6 Z" fill="url(#hgBowCompact)" />
              <path d="M6 4 C18 16, 24 22, 30 28 L18 28 C14 22, 8 14, 2 6 Z" fill="url(#hgBowCompact)" />
              <path d="M-4 0 C-18 -18, -38 -14, -36 2 C-34 14, -18 12, -4 4 Z" fill="url(#hgBowCompact)" stroke="#7f1d1d" strokeWidth="1" />
              <path d="M4 0 C18 -18, 38 -14, 36 2 C34 14, 18 12, 4 4 Z" fill="url(#hgBowCompact)" stroke="#7f1d1d" strokeWidth="1" />
              <ellipse cx="0" cy="1" rx="7.5" ry="6.5" fill="#dc2626" stroke="#7f1d1d" strokeWidth="1" />
            </g>
          </svg>

          <svg
            viewBox="0 0 420 50"
            preserveAspectRatio="xMidYMax slice"
            className="absolute bottom-0 inset-x-0 w-full h-6"
            fill="none"
          >
            <path
              d="M0 16 C12 34, 24 38, 62 36 C126 32, 294 32, 358 36 C396 38, 408 34, 420 16 L420 50 L0 50 Z"
              fill="url(#hgPineCompact)"
              opacity="0.96"
            />
            {[
              [56, 38], [94, 42], [148, 39], [210, 41], [272, 39], [326, 42], [364, 38],
            ].map(([bx, by], i) => (
              <circle key={i} cx={bx} cy={by} r={2.8} fill="#ef4444" stroke="#7f1d1d" strokeWidth="0.6" />
            ))}
          </svg>
        </div>
      );

    case 'silver_briar': {
      const renderWhiteRose = (cx: number, cy: number, r: number, key: string) => (
        <g key={key} transform={`translate(${cx} ${cy})`}>
          <circle r={r * 1.4} fill="#E0E7FF" fillOpacity="0.28" />
          {/* Outer ivory petals */}
          {[0, 60, 120, 180, 240, 300].map((deg) => (
            <ellipse
              key={deg}
              cx={Math.cos((deg * Math.PI) / 180) * r * 0.48}
              cy={Math.sin((deg * Math.PI) / 180) * r * 0.48}
              rx={r * 0.56}
              ry={r * 0.42}
              transform={`rotate(${deg})`}
              fill="#F8FAFC"
              stroke="#C7D2FE"
              strokeWidth="0.8"
            />
          ))}
          {/* Inner cupped petals */}
          {[30, 120, 210, 300].map((deg) => (
            <ellipse
              key={`in-${deg}`}
              cx={Math.cos((deg * Math.PI) / 180) * r * 0.24}
              cy={Math.sin((deg * Math.PI) / 180) * r * 0.24}
              rx={r * 0.34}
              ry={r * 0.26}
              transform={`rotate(${deg})`}
              fill="#FFFFFF"
              stroke="#CBD5E1"
              strokeWidth="0.6"
            />
          ))}
          <circle r={r * 0.18} fill="#E2E8F0" />
          <circle r={r * 0.08} fill="#FEF9C3" />
        </g>
      );
      if (!compact) {
        return (
          <div className={`pointer-events-none absolute -inset-x-2 -top-6 -bottom-5 overflow-visible ${zIndexClass}`}>
            {/* Outer silver-lavender filigree border hugging popup edges */}
            <div className="absolute inset-x-2 top-6 bottom-5 rounded-2xl border-[2.5px] border-indigo-200/85 shadow-[0_0_26px_rgba(199,210,254,0.42),0_0_0_1px_rgba(255,255,255,0.65)]" />

            {/* Top stretching silver briar rail */}
            <svg viewBox="0 0 400 32" preserveAspectRatio="none" className="absolute top-[10px] inset-x-10 h-8 w-[calc(100%-5rem)] drop-shadow-[0_4px_10px_rgba(15,23,42,0.7)]" fill="none">
              <path d="M0 16 C60 6, 140 24, 200 14 C260 4, 340 24, 400 16" stroke="#F8FAFC" strokeWidth="3.2" strokeLinecap="round" />
              <path d="M0 22 C80 12, 140 26, 200 20 C260 14, 320 26, 400 22" stroke="#C7D2FE" strokeWidth="2.1" strokeLinecap="round" />
            </svg>

            {/* Bottom stretching silver briar rail */}
            <svg viewBox="0 0 400 28" preserveAspectRatio="none" className="absolute bottom-[4px] inset-x-10 h-7 w-[calc(100%-5rem)] drop-shadow-[0_4px_10px_rgba(15,23,42,0.7)]" fill="none">
              <path d="M0 12 C60 22, 140 4, 200 14 C260 24, 340 4, 400 12" stroke="#F8FAFC" strokeWidth="3" strokeLinecap="round" />
              <path d="M0 18 C80 24, 140 12, 200 18 C260 24, 320 12, 400 18" stroke="#C7D2FE" strokeWidth="2" strokeLinecap="round" />
            </svg>

            {/* Top-left ornate silver curl & white rose bouquet */}
            <svg viewBox="0 0 112 112" className="absolute top-0 left-0 w-[96px] h-[96px] sm:w-[112px] sm:h-[112px] drop-shadow-[0_6px_16px_rgba(15,23,42,0.75)]" fill="none">
              <path d="M12 104 C8 46, 24 22, 108 22" stroke="#F8FAFC" strokeWidth="3.4" strokeLinecap="round" />
              <path d="M22 92 C20 48, 34 32, 104 32" stroke="#C7D2FE" strokeWidth="2" strokeLinecap="round" />
              <path d="M18 68 C2 82, 6 98, 22 104" stroke="#E0E7FF" strokeWidth="2" strokeLinecap="round" />
              <path d="M52 24 C66 44, 88 44, 100 22" stroke="#E0E7FF" strokeWidth="1.9" strokeLinecap="round" />
              <path d="M0 0 C8 -8, 20 -6, 26 0 C20 6, 8 8, 0 0 Z" fill="#F1F5F9" stroke="#A5B4FC" strokeWidth="0.9" transform="translate(18 46) rotate(-42) scale(1.05)" />
              <path d="M0 0 C8 -8, 20 -6, 26 0 C20 6, 8 8, 0 0 Z" fill="#F1F5F9" stroke="#A5B4FC" strokeWidth="0.9" transform="translate(64 18) rotate(22) scale(1.0)" />
              {renderWhiteRose(42, 30, 19.5, 'sb_tl1')}
              {renderWhiteRose(84, 24, 11, 'sb_tl2')}
            </svg>

            {/* Top-right ornate silver curl & white rose bouquet */}
            <svg viewBox="0 0 112 112" className="absolute top-0 right-0 w-[96px] h-[96px] sm:w-[112px] sm:h-[112px] drop-shadow-[0_6px_16px_rgba(15,23,42,0.75)]" fill="none">
              <path d="M100 104 C104 46, 88 22, 4 22" stroke="#F8FAFC" strokeWidth="3.4" strokeLinecap="round" />
              <path d="M90 92 C92 48, 78 32, 8 32" stroke="#C7D2FE" strokeWidth="2" strokeLinecap="round" />
              <path d="M94 68 C110 82, 106 98, 90 104" stroke="#E0E7FF" strokeWidth="2" strokeLinecap="round" />
              <path d="M60 24 C46 44, 24 44, 12 22" stroke="#E0E7FF" strokeWidth="1.9" strokeLinecap="round" />
              <path d="M0 0 C8 -8, 20 -6, 26 0 C20 6, 8 8, 0 0 Z" fill="#F1F5F9" stroke="#A5B4FC" strokeWidth="0.9" transform="translate(94 46) rotate(222) scale(1.05)" />
              <path d="M0 0 C8 -8, 20 -6, 26 0 C20 6, 8 8, 0 0 Z" fill="#F1F5F9" stroke="#A5B4FC" strokeWidth="0.9" transform="translate(48 18) rotate(158) scale(1.0)" />
              {renderWhiteRose(70, 30, 18.5, 'sb_tr1')}
              {renderWhiteRose(28, 24, 10.5, 'sb_tr2')}
            </svg>

            {/* Top center white rose crest */}
            <svg viewBox="0 0 120 64" className="absolute -top-1 left-1/2 -translate-x-1/2 w-[112px] h-[60px] drop-shadow-[0_6px_14px_rgba(15,23,42,0.75)]" fill="none">
              <path d="M10 34 C32 10, 88 10, 110 34" stroke="#F8FAFC" strokeWidth="2.8" strokeLinecap="round" />
              <path d="M26 30 C44 46, 76 46, 94 30" stroke="#C7D2FE" strokeWidth="1.9" strokeLinecap="round" />
              {renderWhiteRose(60, 26, 15.5, 'sb_tc')}
              {renderWhiteRose(32, 32, 8.5, 'sb_tcl')}
              {renderWhiteRose(88, 32, 8.5, 'sb_tcr')}
            </svg>

            {/* Bottom-left & bottom-right silver briar corner cradles */}
            <svg viewBox="0 0 88 76" className="absolute bottom-0 left-0 w-[76px] h-[66px] drop-shadow-[0_6px_14px_rgba(15,23,42,0.75)]" fill="none">
              <path d="M12 4 C10 42, 26 58, 84 58" stroke="#F8FAFC" strokeWidth="3.2" strokeLinecap="round" />
              <path d="M22 14 C24 42, 38 50, 84 50" stroke="#C7D2FE" strokeWidth="2" strokeLinecap="round" />
              {renderWhiteRose(34, 52, 11, 'sb_bl')}
            </svg>
            <svg viewBox="0 0 88 76" className="absolute bottom-0 right-0 w-[76px] h-[66px] drop-shadow-[0_6px_14px_rgba(15,23,42,0.75)]" fill="none">
              <path d="M76 4 C78 42, 62 58, 4 58" stroke="#F8FAFC" strokeWidth="3.2" strokeLinecap="round" />
              <path d="M66 14 C64 42, 50 50, 4 50" stroke="#C7D2FE" strokeWidth="2" strokeLinecap="round" />
              {renderWhiteRose(54, 52, 11, 'sb_br')}
            </svg>

            {/* Bottom center sculpted white rose */}
            <svg viewBox="0 0 112 60" className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-[108px] h-[58px] drop-shadow-[0_6px_14px_rgba(15,23,42,0.75)]" fill="none">
              <path d="M14 28 C34 48, 78 48, 98 28" stroke="#E0E7FF" strokeWidth="2.2" strokeLinecap="round" />
              {renderWhiteRose(56, 36, 17, 'sb_bc')}
              {renderWhiteRose(28, 38, 8.5, 'sb_bcl')}
              {renderWhiteRose(84, 38, 8.5, 'sb_bcr')}
            </svg>

            {/* Shimmering starlight motes orbiting outer frame */}
            {[
              ['18%', '2%'], ['36%', '0%'], ['64%', '0%'], ['82%', '2%'],
              ['24%', '98%'], ['76%', '98%'],
            ].map(([left, top], i) => (
              <span
                key={i}
                className="floral-twinkle absolute text-indigo-100 leading-none"
                style={{ left, top, fontSize: '11px', animationDelay: `${i * 0.4}s`, textShadow: '0 0 10px #E0E7FF' }}
              >
                ✦
              </span>
            ))}
          </div>
        );
      }

      return (
        <div className={`pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] ${zIndexClass}`}>
          <div className="absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-indigo-200/20 via-indigo-300/8 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-indigo-200/20 via-indigo-300/8 to-transparent" />
          <svg
            viewBox="0 0 420 82"
            preserveAspectRatio="xMidYMin slice"
            className="absolute top-0 inset-x-0 w-full h-10"
            fill="none"
          >
            <path d="M4 70 Q12 10 82 10 L338 10 Q408 10 416 70 L416 0 L4 0 Z" fill="#6366F1" fillOpacity="0.14" />
            <path d="M6 74 C4 26, 20 8, 74 8 C144 8, 174 14, 210 10 C246 14, 276 8, 346 8 C400 8, 416 26, 414 74" stroke="#F8FAFC" strokeWidth="2.8" strokeLinecap="round" />
            <path d="M16 64 C16 28, 32 18, 76 18 C132 18, 176 22, 210 18 C244 22, 288 18, 344 18 C388 18, 404 28, 404 64" stroke="#C7D2FE" strokeWidth="1.8" strokeLinecap="round" />
            {renderWhiteRose(64, 20, 15.5, 'tr1')}
            {renderWhiteRose(178, 22, 10.5, 'tr3')}
            {renderWhiteRose(348, 18, 14.0, 'tr5')}
          </svg>
          <svg
            viewBox="0 0 420 64"
            preserveAspectRatio="xMidYMax slice"
            className="absolute bottom-0 inset-x-0 w-full h-8"
            fill="none"
          >
            <path d="M6 12 C6 42, 22 56, 74 56 L346 56 C398 56, 414 42, 414 12" stroke="#F8FAFC" strokeWidth="2.8" strokeLinecap="round" />
            {renderWhiteRose(210, 44, 13.5, 'br1')}
          </svg>
        </div>
      );
    }

    case 'starlight_lace':
      return (
        <div className={`pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] ${zIndexClass}`}>
          <div className="absolute inset-0 bg-gradient-to-b from-purple-200/12 via-transparent to-indigo-200/12" />
          <svg
            viewBox="0 0 420 54"
            preserveAspectRatio="xMidYMin slice"
            className={`absolute top-0 inset-x-0 w-full ${compact ? 'h-6' : 'h-12'}`}
            fill="none"
          >
            <path
              d="M0 10 Q35 28 70 10 Q105 28 140 10 Q175 28 210 10 Q245 28 280 10 Q315 28 350 10 Q385 28 420 10"
              stroke="#E9D5FF"
              strokeWidth="1.6"
              opacity="0.82"
            />
            {[70, 140, 210, 280, 350].map((cx, i) => (
              <g key={i} className="floral-twinkle" style={{ animationDelay: `${i * 0.35}s` }}>
                <line x1={cx} y1="10" x2={cx} y2={i % 2 === 0 ? 28 : 22} stroke="#E0E7FF" strokeWidth="0.9" opacity="0.7" />
                <circle cx={cx} cy={i % 2 === 0 ? 29 : 23} r={i % 2 === 0 ? 2.4 : 1.7} fill="#FFFFFF" />
              </g>
            ))}
          </svg>
          <div className="absolute bottom-1.5 left-2 w-5 h-5 border-b-2 border-l-2 rounded-bl-lg border-indigo-200/80" />
          <div className="absolute bottom-1.5 right-2 w-5 h-5 border-b-2 border-r-2 rounded-br-lg border-indigo-200/80" />
        </div>
      );

    case 'mythical_exclusive': {
      const renderBlossom = (cx: number, cy: number, r: number, key: string) => (
        <g key={key}>
          <circle cx={cx} cy={cy} r={r * 1.45} fill="#FEF9C3" fillOpacity="0.24" />
          {[0, 72, 144, 216, 288].map((deg) => {
            const rad = (deg * Math.PI) / 180;
            const px = cx + Math.cos(rad) * r * 0.66;
            const py = cy + Math.sin(rad) * r * 0.66;
            return (
              <ellipse
                key={deg}
                cx={px}
                cy={py}
                rx={r * 0.62}
                ry={r * 0.48}
                transform={`rotate(${deg} ${px} ${py})`}
                fill="#FEFCE8"
                stroke="#FEF08A"
                strokeWidth="0.6"
                strokeOpacity="0.7"
              />
            );
          })}
          <circle cx={cx} cy={cy} r={r * 0.42} fill="#FDE047" />
          <circle cx={cx} cy={cy} r={r * 0.22} fill="#FEF9C3" />
        </g>
      );
      if (!compact) {
        return (
          <div className={`pointer-events-none absolute -inset-x-2 -top-6 -bottom-5 overflow-visible ${zIndexClass}`}>
            {/* Outer emerald botanical vine border hugging popup edges */}
            <div className="absolute inset-x-2 top-6 bottom-5 rounded-2xl border-[2.5px] border-emerald-400/75 shadow-[0_0_24px_rgba(74,222,128,0.32),0_0_0_1px_rgba(46,93,70,0.9)]" />

            {/* Top stretching vine rail */}
            <svg viewBox="0 0 400 28" preserveAspectRatio="none" className="absolute top-[12px] inset-x-10 h-7 w-[calc(100%-5rem)] drop-shadow-[0_4px_10px_rgba(0,0,0,0.6)]" fill="none">
              <path d="M0 14 C60 22, 130 4, 200 14 C270 24, 340 6, 400 14" stroke="#5A9A78" strokeWidth="3.6" strokeLinecap="round" />
              <path d="M0 18 C75 6, 145 24, 210 14 C275 4, 340 22, 400 14" stroke="#74B894" strokeWidth="2.1" strokeLinecap="round" opacity="0.88" />
            </svg>

            {/* Bottom stretching vine rail */}
            <svg viewBox="0 0 400 28" preserveAspectRatio="none" className="absolute bottom-[5px] inset-x-10 h-7 w-[calc(100%-5rem)] drop-shadow-[0_4px_10px_rgba(0,0,0,0.6)]" fill="none">
              <path d="M0 14 C60 6, 130 22, 200 14 C270 4, 340 22, 400 14" stroke="#5A9A78" strokeWidth="3.5" strokeLinecap="round" />
              <path d="M0 18 C70 24, 140 8, 210 16 C280 24, 340 8, 400 14" stroke="#74B894" strokeWidth="2" strokeLinecap="round" opacity="0.85" />
            </svg>

            {/* Side trailing vines down middle-left and middle-right edges */}
            <svg viewBox="0 0 28 220" className="absolute -left-0.5 top-1/2 -translate-y-1/2 w-7 h-44 drop-shadow-[0_4px_8px_rgba(0,0,0,0.6)]" fill="none">
              <path d="M14 0 C2 48, 24 96, 12 148 C6 176, 18 198, 14 220" stroke="#5A9A78" strokeWidth="3" strokeLinecap="round" />
              <path d="M0 0 C8 -8, 18 -6, 22 0 C18 6, 8 8, 0 0 Z" fill="#5B9E7B" stroke="#2E5D46" strokeWidth="0.9" transform="translate(8 68) rotate(32) scale(0.95)" />
              <path d="M0 0 C8 -8, 18 -6, 22 0 C18 6, 8 8, 0 0 Z" fill="#74B894" stroke="#2E5D46" strokeWidth="0.9" transform="translate(12 132) rotate(-28) scale(0.9)" />
            </svg>
            <svg viewBox="0 0 28 220" className="absolute -right-0.5 top-1/2 -translate-y-1/2 w-7 h-44 drop-shadow-[0_4px_8px_rgba(0,0,0,0.6)]" fill="none">
              <path d="M14 0 C26 48, 4 96, 16 148 C22 176, 10 198, 14 220" stroke="#5A9A78" strokeWidth="3" strokeLinecap="round" />
              <path d="M0 0 C8 -8, 18 -6, 22 0 C18 6, 8 8, 0 0 Z" fill="#5B9E7B" stroke="#2E5D46" strokeWidth="0.9" transform="translate(20 68) rotate(148) scale(0.95)" />
              <path d="M0 0 C8 -8, 18 -6, 22 0 C18 6, 8 8, 0 0 Z" fill="#74B894" stroke="#2E5D46" strokeWidth="0.9" transform="translate(16 132) rotate(-152) scale(0.9)" />
            </svg>

            {/* Top-left botanical vine & white blossoms */}
            <svg viewBox="0 0 112 112" className="absolute top-0 left-0 w-[96px] h-[96px] sm:w-[112px] sm:h-[112px] drop-shadow-[0_6px_14px_rgba(0,0,0,0.7)]" fill="none">
              <path d="M12 104 C6 48, 20 22, 108 22" stroke="#5A9A78" strokeWidth="3.6" strokeLinecap="round" />
              <path d="M18 32 C2 58, 22 76, 14 102" stroke="#68AD87" strokeWidth="2.4" strokeLinecap="round" />
              {[
                { x: 18, y: 26, r: -30, s: 1.2, c: '#5B9E7B' },
                { x: 64, y: 20, r: 22, s: 1.2, c: '#488264' },
                { x: 16, y: 68, r: -108, s: 1.1, c: '#74B894' },
              ].map((lf, i) => (
                <path key={i} d="M0 0 C8 -10, 22 -8, 28 0 C22 8, 8 10, 0 0 Z" fill={lf.c} stroke="#2E5D46" strokeWidth="1" transform={`translate(${lf.x} ${lf.y}) rotate(${lf.r}) scale(${lf.s})`} />
              ))}
              {renderBlossom(40, 26, 15.5, 'mv_tl1')}
              {renderBlossom(84, 24, 10.5, 'mv_tl2')}
            </svg>

            {/* Top-right botanical vine & white blossoms */}
            <svg viewBox="0 0 112 112" className="absolute top-0 right-0 w-[96px] h-[96px] sm:w-[112px] sm:h-[112px] drop-shadow-[0_6px_14px_rgba(0,0,0,0.7)]" fill="none">
              <path d="M100 104 C106 48, 92 22, 4 22" stroke="#5A9A78" strokeWidth="3.6" strokeLinecap="round" />
              <path d="M94 32 C110 58, 90 76, 98 102" stroke="#68AD87" strokeWidth="2.4" strokeLinecap="round" />
              {[
                { x: 94, y: 26, r: 210, s: 1.2, c: '#5B9E7B' },
                { x: 48, y: 20, r: 158, s: 1.2, c: '#488264' },
                { x: 96, y: 68, r: 108, s: 1.1, c: '#74B894' },
              ].map((lf, i) => (
                <path key={i} d="M0 0 C8 -10, 22 -8, 28 0 C22 8, 8 10, 0 0 Z" fill={lf.c} stroke="#2E5D46" strokeWidth="1" transform={`translate(${lf.x} ${lf.y}) rotate(${lf.r}) scale(${lf.s})`} />
              ))}
              {renderBlossom(72, 26, 15.5, 'mv_tr1')}
              {renderBlossom(28, 24, 10.5, 'mv_tr2')}
            </svg>

            {/* Top center blossom crest */}
            <svg viewBox="0 0 128 60" className="absolute -top-1 left-1/2 -translate-x-1/2 w-[120px] h-[58px] drop-shadow-[0_6px_14px_rgba(0,0,0,0.7)]" fill="none">
              <path d="M14 26 C38 14, 90 14, 114 26" stroke="#5A9A78" strokeWidth="3.2" strokeLinecap="round" />
              <path d="M0 0 C8 -10, 22 -8, 28 0 C22 8, 8 10, 0 0 Z" fill="#5B9E7B" stroke="#2E5D46" strokeWidth="1" transform="translate(34 22) rotate(-22) scale(1.1)" />
              <path d="M0 0 C8 -10, 22 -8, 28 0 C22 8, 8 10, 0 0 Z" fill="#74B894" stroke="#2E5D46" strokeWidth="1" transform="translate(94 22) rotate(202) scale(1.1)" />
              {renderBlossom(64, 24, 15.5, 'mv_tc')}
              {renderBlossom(34, 28, 9, 'mv_tcl')}
              {renderBlossom(94, 28, 9, 'mv_tcr')}
            </svg>

            {/* Bottom-left & bottom-right vine corners */}
            <svg viewBox="0 0 88 76" className="absolute bottom-0 left-0 w-[76px] h-[66px] drop-shadow-[0_6px_14px_rgba(0,0,0,0.7)]" fill="none">
              <path d="M12 4 C8 40, 24 58, 84 58" stroke="#5A9A78" strokeWidth="3.4" strokeLinecap="round" />
              <path d="M0 0 C8 -10, 22 -8, 28 0 C22 8, 8 10, 0 0 Z" fill="#488264" stroke="#2E5D46" strokeWidth="1" transform="translate(22 48) rotate(-145) scale(1.1)" />
              {renderBlossom(36, 52, 11.5, 'mv_bl')}
            </svg>
            <svg viewBox="0 0 88 76" className="absolute bottom-0 right-0 w-[76px] h-[66px] drop-shadow-[0_6px_14px_rgba(0,0,0,0.7)]" fill="none">
              <path d="M76 4 C80 40, 64 58, 4 58" stroke="#5A9A78" strokeWidth="3.4" strokeLinecap="round" />
              <path d="M0 0 C8 -10, 22 -8, 28 0 C22 8, 8 10, 0 0 Z" fill="#488264" stroke="#2E5D46" strokeWidth="1" transform="translate(66 48) rotate(-35) scale(1.1)" />
              {renderBlossom(52, 52, 11.5, 'mv_br')}
            </svg>

            {/* Bottom center glowing blossom cluster */}
            <svg viewBox="0 0 124 60" className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-[116px] h-[56px] drop-shadow-[0_6px_14px_rgba(0,0,0,0.7)]" fill="none">
              <path d="M14 34 C38 46, 86 46, 110 34" stroke="#5A9A78" strokeWidth="3.2" strokeLinecap="round" />
              <path d="M0 0 C8 -10, 22 -8, 28 0 C22 8, 8 10, 0 0 Z" fill="#74B894" stroke="#2E5D46" strokeWidth="1" transform="translate(32 42) rotate(-165) scale(1.1)" />
              <path d="M0 0 C8 -10, 22 -8, 28 0 C22 8, 8 10, 0 0 Z" fill="#5B9E7B" stroke="#2E5D46" strokeWidth="1" transform="translate(92 42) rotate(-15) scale(1.1)" />
              {renderBlossom(62, 36, 16, 'mv_bc')}
              {renderBlossom(32, 38, 9, 'mv_bcl')}
              {renderBlossom(92, 38, 9, 'mv_bcr')}
            </svg>

            {/* Twinkling fairy-light sparkles floating outside border */}
            {[
              ['18%', '2%'], ['40%', '0%'], ['62%', '0%'], ['82%', '2%'],
              ['24%', '98%'], ['50%', '100%'], ['76%', '98%'],
            ].map(([left, top], i) => (
              <span
                key={i}
                className="floral-twinkle absolute text-yellow-50 leading-none"
                style={{ left, top, fontSize: '12px', animationDelay: `${i * 0.38}s`, textShadow: '0 0 10px #FEF9C3' }}
              >
                ✦
              </span>
            ))}
          </div>
        );
      }

      return (
        <div className={`pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] ${zIndexClass}`}>
          {/* Subtle forest mist along top & bottom borders */}
          <div className="absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-emerald-900/35 via-emerald-950/10 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-emerald-900/35 via-emerald-950/10 to-transparent" />

          {/* Top Botanical Vine & White Blossom Garland */}
          <svg
            viewBox="0 0 420 74"
            preserveAspectRatio="xMidYMin slice"
            className="absolute top-0 inset-x-0 w-full h-9"
            fill="none"
          >
            {/* Main vine stem & curling corner tendrils */}
            <path
              d="M0 10 C40 24, 95 6, 155 18 C215 30, 275 6, 345 18 C380 24, 405 12, 420 8"
              stroke="#5A9A78"
              strokeWidth="2.8"
              strokeLinecap="round"
            />
            <path
              d="M6 12 C-2 32, 16 40, 12 56 C10 64, 2 64, 4 58"
              stroke="#68AD87"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <path
              d="M20 14 C28 32, 14 48, 26 60"
              stroke="#4D8B6B"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
            <path
              d="M414 10 C422 30, 404 42, 408 58 C410 66, 418 65, 416 58"
              stroke="#68AD87"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <path
              d="M398 14 C390 32, 402 48, 392 60"
              stroke="#4D8B6B"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
            {/* Soft looping vine curls */}
            <path
              d="M90 12 C110 26, 130 22, 126 10 C123 3, 114 8, 120 14"
              stroke="#68AD87"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
            <path
              d="M280 12 C298 28, 322 24, 316 12 C312 5, 304 10, 310 16"
              stroke="#68AD87"
              strokeWidth="1.8"
              strokeLinecap="round"
            />

            {/* Lush sage & emerald leaves */}
            {[
              { x: 16, y: 12, r: -28, s: 1.05, c: '#5B9E7B' },
              { x: 64, y: 16, r: 22, s: 1.15, c: '#488264' },
              { x: 102, y: 18, r: -18, s: 1.0, c: '#74B894' },
              { x: 146, y: 14, r: 30, s: 1.2, c: '#5B9E7B' },
              { x: 184, y: 16, r: -24, s: 1.25, c: '#4C8A6A' },
              { x: 222, y: 18, r: 16, s: 1.15, c: '#74B894' },
              { x: 256, y: 14, r: -30, s: 1.15, c: '#4C8A6A' },
              { x: 308, y: 18, r: 24, s: 1.1, c: '#5B9E7B' },
              { x: 356, y: 14, r: -22, s: 1.1, c: '#74B894' },
              { x: 398, y: 14, r: 34, s: 1.0, c: '#488264' },
            ].map((lf, i) => (
              <path
                key={`tl-${i}`}
                d="M0 0 C8 -10, 22 -8, 28 0 C22 8, 8 10, 0 0 Z"
                fill={lf.c}
                stroke="#2E5D46"
                strokeWidth="0.9"
                transform={`translate(${lf.x} ${lf.y}) rotate(${lf.r}) scale(${lf.s})`}
              />
            ))}

            {/* Glowing cream-white flowers with warm yellow centers */}
            {renderBlossom(42, 18, 12.5, 'tf1')}
            {renderBlossom(122, 17, 11.5, 'tf2')}
            {renderBlossom(84, 29, 7.5, 'tf3')}
            {renderBlossom(238, 19, 13.5, 'tf4')}
            {renderBlossom(202, 24, 7.0, 'tf5')}
            {renderBlossom(336, 20, 12.0, 'tf6')}
            {renderBlossom(378, 17, 9.5, 'tf7')}
          </svg>

          {/* Bottom Botanical Vine & White Blossom Garland */}
          <svg
            viewBox="0 0 420 68"
            preserveAspectRatio="xMidYMax slice"
            className={`absolute bottom-0 inset-x-0 w-full ${compact ? 'h-8' : 'h-16'}`}
            fill="none"
          >
            <path
              d="M0 58 C55 42, 115 62, 185 48 C255 36, 320 60, 385 46 C402 42, 412 50, 420 56"
              stroke="#5A9A78"
              strokeWidth="2.8"
              strokeLinecap="round"
            />
            <path
              d="M8 56 C0 38, 18 28, 12 12 C10 6, 4 10, 8 16"
              stroke="#68AD87"
              strokeWidth="2.1"
              strokeLinecap="round"
            />
            <path
              d="M412 56 C420 38, 402 28, 408 12 C410 6, 416 10, 412 16"
              stroke="#68AD87"
              strokeWidth="2.1"
              strokeLinecap="round"
            />
            {[
              { x: 24, y: 52, r: -145, s: 1.05, c: '#5B9E7B' },
              { x: 96, y: 48, r: -165, s: 1.15, c: '#488264' },
              { x: 158, y: 52, r: -135, s: 1.25, c: '#74B894' },
              { x: 224, y: 54, r: -160, s: 1.2, c: '#5B9E7B' },
              { x: 282, y: 46, r: -140, s: 1.15, c: '#4C8A6A' },
              { x: 344, y: 52, r: -162, s: 1.1, c: '#74B894' },
              { x: 398, y: 52, r: -138, s: 1.0, c: '#488264' },
            ].map((lf, i) => (
              <path
                key={`bl-${i}`}
                d="M0 0 C8 -10, 22 -8, 28 0 C22 8, 8 10, 0 0 Z"
                fill={lf.c}
                stroke="#2E5D46"
                strokeWidth="0.9"
                transform={`translate(${lf.x} ${lf.y}) rotate(${lf.r}) scale(${lf.s})`}
              />
            ))}
            {renderBlossom(64, 51, 11.5, 'bf1')}
            {renderBlossom(122, 46, 8.2, 'bf2')}
            {renderBlossom(210, 50, 14.0, 'bf3')}
            {renderBlossom(314, 49, 10.5, 'bf4')}
            {renderBlossom(368, 48, 8.5, 'bf5')}
          </svg>

          {/* Twinkling fairy-light sparkles */}
          {[
            [18, 12],
            [42, 6],
            [74, 10],
            [86, 16],
            [26, 92],
            [52, 94],
            [78, 91],
          ].map(([x, y], i) => (
            <span
              key={i}
              className="floral-twinkle absolute text-yellow-50 leading-none"
              style={{
                left: `${x}%`,
                top: `${y}%`,
                fontSize: compact ? '7px' : '11px',
                animationDelay: `${i * 0.38}s`,
                textShadow: '0 0 8px #FEF9C3',
              }}
            >
              ✦
            </span>
          ))}
        </div>
      );
    }

    case 'duck_exclusive':
      return (
        <div className={`pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] ${zIndexClass}`}>
          {/* Underwater blue gradient fading smoothly down so profile text remains readable */}
          <div
            className={`absolute inset-x-0 top-0 ${compact ? 'h-full' : 'h-40'}`}
            style={{
              background:
                'linear-gradient(180deg, rgba(165,243,252,0.42) 0%, rgba(56,189,248,0.30) 18%, rgba(14,116,144,0.20) 46%, rgba(15,43,76,0.10) 76%, rgba(15,23,42,0) 100%)',
            }}
          />

          {/* Diagonal sunbeams piercing down through the water */}
          <svg
            viewBox="0 0 400 180"
            preserveAspectRatio="none"
            className={`absolute inset-x-0 top-0 w-full ${compact ? 'h-full' : 'h-44'} opacity-70`}
            fill="none"
          >
            <polygon points="155,14 235,14 140,180 55,180" fill="url(#pondRay)" />
            <polygon points="245,14 315,14 275,180 190,180" fill="url(#pondRay)" />
            <polygon points="325,14 378,14 360,180 300,180" fill="url(#pondRay)" />
            <defs>
              <linearGradient id="pondRay" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#E0F2FE" stopOpacity="0.42" />
                <stop offset="55%" stopColor="#7DD3FC" stopOpacity="0.14" />
                <stop offset="100%" stopColor="#0C4A6E" stopOpacity="0" />
              </linearGradient>
            </defs>
          </svg>

          {/* Sunlit aqua surface band with rippling highlights & lily pads */}
          <div className={`pond-shimmer absolute inset-x-[-6%] top-0 ${compact ? 'h-5' : 'h-8'}`}>
            <svg viewBox="0 0 420 40" preserveAspectRatio="none" className="w-full h-full" fill="none">
              {/* Bright sunlit water plane */}
              <rect x="0" y="0" width="420" height="28" fill="url(#waterTop)" />
              {/* Sparkling white-cyan ripple highlights */}
              <ellipse cx="145" cy="9" rx="58" ry="4" fill="#FFFFFF" fillOpacity="0.7" />
              <ellipse cx="265" cy="12" rx="68" ry="4.5" fill="#E0F2FE" fillOpacity="0.78" />
              <ellipse cx="355" cy="18" rx="44" ry="3.5" fill="#FFFFFF" fillOpacity="0.6" />
              <ellipse cx="95" cy="20" rx="54" ry="3.2" fill="#BAE6FD" fillOpacity="0.6" />
              <path
                d="M0 24 Q55 30 110 24 T220 24 T330 24 T420 25"
                stroke="#E0F2FE"
                strokeWidth="2"
                strokeOpacity="0.68"
              />
              {/* Green lily pads floating on the left */}
              <ellipse cx="32" cy="14" rx="28" ry="5" fill="#4D7C56" />
              <ellipse cx="78" cy="22" rx="34" ry="4.5" fill="#3F704B" />
              <ellipse cx="122" cy="26" rx="18" ry="3" fill="#5C8F66" />
              <defs>
                <linearGradient id="waterTop" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#E0F2FE" stopOpacity="0.92" />
                  <stop offset="55%" stopColor="#67E8F9" stopOpacity="0.68" />
                  <stop offset="100%" stopColor="#0284C7" stopOpacity="0.18" />
                </linearGradient>
              </defs>
            </svg>
          </div>

          {/* Adorable white duck DIVING head-first straight down into the pond */}
          <svg
            viewBox="0 0 110 120"
            className={`duck-bob absolute ${
              compact ? 'right-5 top-0 w-14 h-16' : 'right-10 sm:right-20 top-0 w-28 h-32'
            } drop-shadow-[0_6px_14px_rgba(12,74,110,0.45)]`}
            fill="none"
          >
            {/* Fluffy white body floating near surface */}
            <path
              d="M42 16 C40 4, 82 2, 92 16 C96 22, 86 30, 74 30 C64 30, 56 26, 42 16 Z"
              fill="#FFFDF5"
              stroke="#E2E8F0"
              strokeWidth="1.2"
            />
            {/* Waterline splash curve across body */}
            <path
              d="M36 16 Q58 20 96 15"
              stroke="#E0F2FE"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeOpacity="0.9"
            />
            {/* Cute orange webbed feet kicking playfully at the surface */}
            <path
              d="M84 22 L91 34 M91 34 L86 39 M91 34 L94 40 M91 34 L98 36"
              stroke="#F59E0B"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Graceful slender white neck curving straight down underwater */}
            <path
              d="M52 17 C42 26, 30 40, 32 54 C33 63, 48 64, 52 54 C56 44, 62 32, 68 22 Z"
              fill="#FEFCE8"
            />
            {/* Soft blue underwater shading along the duck neck */}
            <path
              d="M50 22 C43 32, 34 44, 34 55"
              stroke="#BAE6FD"
              strokeWidth="3.2"
              strokeOpacity="0.45"
              strokeLinecap="round"
            />
            {/* Head tilted downward */}
            <ellipse cx="42" cy="59" rx="11.5" ry="13.5" transform="rotate(-10 42 59)" fill="#FFFBEB" />
            {/* Peaceful closed eye while diving */}
            <path d="M39 55 Q41.5 58 44 55.5" stroke="#475569" strokeWidth="1.8" strokeLinecap="round" />
            {/* Warm orange-yellow bill pointing straight down */}
            <path
              d="M38 69 C38 69, 39 89, 43.5 92 C48 94.5, 52 91, 51.5 85 C51 77, 49.5 70, 47 68 Z"
              fill="url(#duckBill)"
              stroke="#D97706"
              strokeWidth="0.9"
            />
            <circle cx="44" cy="75" r="1" fill="#B45309" fillOpacity="0.55" />
            <circle cx="47.5" cy="75" r="1" fill="#B45309" fillOpacity="0.55" />
            <defs>
              <linearGradient id="duckBill" x1="38" y1="68" x2="50" y2="92" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#FCD34D" />
                <stop offset="100%" stopColor="#F59E0B" />
              </linearGradient>
            </defs>
          </svg>

          {/* Rising underwater bubble trail beside the duck */}
          {[
            { right: compact ? '38%' : '26%', top: compact ? '46%' : '42px', s: compact ? 3 : 6, d: '0s' },
            { right: compact ? '43%' : '29%', top: compact ? '56%' : '56px', s: compact ? 2.5 : 4.5, d: '0.55s' },
            { right: compact ? '35%' : '24%', top: compact ? '34%' : '32px', s: compact ? 4 : 7, d: '1.1s' },
            { right: compact ? '47%' : '31%', top: compact ? '66%' : '74px', s: compact ? 2 : 4, d: '1.65s' },
            { right: compact ? '60%' : '54%', top: compact ? '52%' : '62px', s: compact ? 2.5 : 4.5, d: '0.85s' },
          ].map((b, i) => (
            <span
              key={i}
              className="duck-bubble absolute rounded-full border border-white/75 bg-white/30"
              style={{
                right: b.right,
                top: b.top,
                width: `${b.s}px`,
                height: `${b.s}px`,
                animationDelay: b.d,
              }}
            />
          ))}
        </div>
      );

    case 'burning_eclipse':
      if (!compact) {
        return (
          <div className={`pointer-events-none absolute -inset-x-3 -top-10 -bottom-6 overflow-visible ${zIndexClass}`}>
            {/* Subtle fiery outer frame glow hugging popup */}
            <div className="absolute inset-x-3 top-10 bottom-6 rounded-2xl border-2 border-amber-500/70 shadow-[0_0_28px_rgba(245,158,11,0.38),0_0_16px_rgba(154,52,18,0.45)]" />

            {/* Top billowing fiery cloud crest + blazing total solar eclipse ring */}
            <svg
              viewBox="0 0 420 96"
              preserveAspectRatio="xMidYMax meet"
              className="absolute top-0 inset-x-0 w-full h-[68px] sm:h-[78px] drop-shadow-[0_6px_14px_rgba(0,0,0,0.75)]"
              fill="none"
            >
              <defs>
                <radialGradient id="beCloudCore" cx="56%" cy="56%" r="52%">
                  <stop offset="0%" stopColor="#fef08a" />
                  <stop offset="28%" stopColor="#f59e0b" />
                  <stop offset="62%" stopColor="#9a3412" />
                  <stop offset="100%" stopColor="#3b0e05" />
                </radialGradient>
                <linearGradient id="beCloudDark" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#5c1a08" />
                  <stop offset="55%" stopColor="#2e0b04" />
                  <stop offset="100%" stopColor="#140402" />
                </linearGradient>
                <radialGradient id="beRingGlow" cx="50%" cy="50%" r="50%">
                  <stop offset="58%" stopColor="#ffffff" stopOpacity="1" />
                  <stop offset="72%" stopColor="#fde047" stopOpacity="0.95" />
                  <stop offset="86%" stopColor="#f97316" stopOpacity="0.7" />
                  <stop offset="100%" stopColor="#f97316" stopOpacity="0" />
                </radialGradient>
              </defs>

              {/* Back dark storm plumes */}
              <path
                d="M12 88 C6 62, 24 44, 52 52 C68 28, 108 26, 128 46 C152 12, 206 16, 224 44 C244 20, 294 20, 316 42 C340 28, 376 34, 392 56 C408 58, 412 72, 408 88 Z"
                fill="url(#beCloudDark)"
              />
              {/* Total solar eclipse orb perched in the billowing clouds */}
              <g className="eclipse-corona-glow" transform="translate(262 42)">
                <circle r="38" fill="url(#beRingGlow)" />
                <circle r="26" fill="#0d0402" stroke="#fde68a" strokeWidth="3.2" />
                <circle r="23.5" fill="#040201" />
              </g>
              {/* Foreground illuminated amber-orange clouds hugging top edge */}
              <path
                d="M16 92 C28 66, 62 56, 86 68 C108 42, 152 38, 174 58 C196 36, 232 42, 244 64 C272 60, 292 64, 304 52 C326 36, 360 44, 374 64 C392 62, 402 74, 404 92 Z"
                fill="url(#beCloudCore)"
                opacity="0.92"
              />
              {/* Molten top highlight edges */}
              <path
                d="M118 52 C142 36, 176 38, 194 56 C214 44, 232 48, 242 64"
                stroke="#fde68a"
                strokeWidth="2"
                strokeLinecap="round"
                opacity="0.7"
              />
              <path
                d="M294 60 C318 42, 348 44, 368 62"
                stroke="#fed7aa"
                strokeWidth="1.8"
                strokeLinecap="round"
                opacity="0.65"
              />
            </svg>

            {/* Bottom billowing smoldering amber clouds */}
            <svg
              viewBox="0 0 420 68"
              preserveAspectRatio="xMidYMin meet"
              className="absolute bottom-0 inset-x-0 w-full h-[50px] drop-shadow-[0_-4px_12px_rgba(0,0,0,0.7)]"
              fill="none"
            >
              <path
                d="M10 6 C14 28, 32 38, 56 32 C76 52, 118 56, 146 38 C172 62, 226 60, 252 40 C278 58, 318 54, 342 38 C368 50, 398 40, 410 6 Z"
                fill="url(#beCloudDark)"
              />
              <path
                d="M18 4 C34 26, 68 32, 92 20 C122 44, 168 42, 192 24 C218 46, 264 46, 290 26 C318 42, 358 36, 378 20 C392 24, 400 16, 402 4 Z"
                fill="url(#beCloudCore)"
                opacity="0.88"
              />
            </svg>

            {/* Drifting glowing ember sparks */}
            {[
              ['20%', '6%'], ['38%', '2%'], ['76%', '4%'],
              ['26%', '95%'], ['56%', '97%'], ['82%', '94%'],
            ].map(([left, top], i) => (
              <span
                key={i}
                className="discord-ember absolute rounded-full bg-amber-300 shadow-[0_0_8px_#f97316]"
                style={{
                  left,
                  top,
                  width: '4px',
                  height: '4px',
                  animationDelay: `${i * 0.45}s`,
                }}
              />
            ))}
          </div>
        );
      }

      return (
        <div className={`pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] ${zIndexClass}`}>
          <div className="absolute inset-0 bg-gradient-to-b from-amber-600/20 via-transparent to-orange-900/28" />
          <svg
            viewBox="0 0 240 120"
            preserveAspectRatio="xMidYMin slice"
            className="absolute inset-x-0 top-0 w-full h-14"
            fill="none"
          >
            <defs>
              <radialGradient id="beCompactCloud" cx="62%" cy="40%" r="58%">
                <stop offset="0%" stopColor="#fde047" />
                <stop offset="35%" stopColor="#c2410c" />
                <stop offset="100%" stopColor="#2c0b04" />
              </radialGradient>
            </defs>
            <path d="M0 0 L240 0 L240 28 C214 46, 178 30, 152 44 C118 52, 92 32, 62 42 C32 48, 12 36, 0 26 Z" fill="#2b0a04" opacity="0.95" />
            <g className="eclipse-corona-glow" transform="translate(154 24)">
              <circle r="22" fill="#f97316" fillOpacity="0.4" />
              <circle r="15" fill="#080201" stroke="#fde68a" strokeWidth="2.4" />
            </g>
            <path d="M0 0 L122 0 C114 26, 86 30, 62 24 C38 34, 16 26, 0 18 Z" fill="url(#beCompactCloud)" opacity="0.88" />
            <path d="M180 0 L240 0 L240 22 C222 30, 198 28, 184 18 Z" fill="url(#beCompactCloud)" opacity="0.82" />
          </svg>
          <svg
            viewBox="0 0 240 44"
            preserveAspectRatio="xMidYMax slice"
            className="absolute inset-x-0 bottom-0 w-full h-7"
            fill="none"
          >
            <path d="M0 44 L0 18 C28 6, 56 26, 92 14 C126 2, 162 22, 194 10 C216 4, 232 14, 240 22 L240 44 Z" fill="#2c0b04" opacity="0.95" />
            <path d="M0 44 L0 26 C34 16, 62 32, 102 22 C138 14, 168 30, 206 18 C222 14, 232 22, 240 28 L240 44 Z" fill="#b45309" opacity="0.72" />
          </svg>
        </div>
      );

    case 'moonlight_wolf':
      return (
        <div className={`pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] ${zIndexClass}`}>
          {/* Twilight violet night sky backdrop fading gently down */}
          <div
            className="absolute inset-0"
            style={{
              background: compact
                ? 'linear-gradient(180deg, #2d2847 0%, #3a345a 46%, #454256 76%, #312f3d 100%)'
                : 'linear-gradient(180deg, rgba(44,38,72,0.72) 0%, rgba(56,50,88,0.45) 42%, rgba(44,41,60,0.22) 78%, rgba(20,19,28,0.38) 100%)',
            }}
          />

          <svg
            viewBox="0 0 220 320"
            preserveAspectRatio="xMidYMid slice"
            className="absolute inset-0 w-full h-full"
            fill="none"
          >
            <defs>
              <radialGradient id="mwMoonHalo" cx="50%" cy="29%" r="44%">
                <stop offset="0%" stopColor="#ffffff" stopOpacity="0.95" />
                <stop offset="38%" stopColor="#e9d5ff" stopOpacity="0.45" />
                <stop offset="72%" stopColor="#818cf8" stopOpacity="0.16" />
                <stop offset="100%" stopColor="#2d2847" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="mwMoonDisc" cx="44%" cy="38%" r="55%">
                <stop offset="0%" stopColor="#ffffff" />
                <stop offset="68%" stopColor="#f5f0ff" />
                <stop offset="100%" stopColor="#dcd2f2" />
              </radialGradient>
              <linearGradient id="mwWolfFur" x1="0" y1="0" x2="0.6" y2="1">
                <stop offset="0%" stopColor="#ffffff" />
                <stop offset="56%" stopColor="#f5f0fb" />
                <stop offset="88%" stopColor="#d8cce8" />
                <stop offset="100%" stopColor="#9c93b0" />
              </linearGradient>
              <linearGradient id="mwMist" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#d8d2e6" stopOpacity="0.55" />
                <stop offset="45%" stopColor="#757087" stopOpacity="0.62" />
                <stop offset="100%" stopColor="#393645" stopOpacity="0.9" />
              </linearGradient>
              <filter id="mwSoftGlow" x="-30%" y="-30%" width="160%" height="160%">
                <feGaussianBlur stdDeviation="5" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* Luminous full moon & radiant lavender halo */}
            <rect x="0" y="0" width="220" height="230" fill="url(#mwMoonHalo)" className="wolf-aura-pulse" />
            <circle cx="110" cy="92" r="78" fill="url(#mwMoonDisc)" opacity={compact ? 0.98 : 0.78} />
            {/* Subtle moon surface craters */}
            <circle cx="88" cy="70" r="14" fill="#d8cce8" opacity="0.28" />
            <circle cx="132" cy="82" r="11" fill="#d8cce8" opacity="0.24" />
            <circle cx="102" cy="112" r="18" fill="#cfc3e3" opacity="0.22" />
            <circle cx="72" cy="108" r="9" fill="#d8cce8" opacity="0.2" />

            {/* Twinkling stars across the upper twilight sky */}
            {[
              { x: 26, y: 24, s: 2.2, d: '0.1s' },
              { x: 54, y: 14, s: 1.5, d: '0.8s' },
              { x: 168, y: 16, s: 2.8, d: '1.2s' },
              { x: 194, y: 38, s: 2.0, d: '0.4s' },
              { x: 18, y: 82, s: 1.8, d: '1.5s' },
              { x: 200, y: 98, s: 2.6, d: '0.9s' },
              { x: 28, y: 146, s: 2.2, d: '0.3s' },
              { x: 186, y: 168, s: 3.2, d: '1.1s' },
              { x: 46, y: 196, s: 1.6, d: '0.6s' },
            ].map((st, i) => (
              <path
                key={i}
                className="floral-twinkle"
                d={`M${st.x} ${st.y - st.s} L${st.x + st.s * 0.25} ${st.y - st.s * 0.25} L${st.x + st.s} ${st.y} L${st.x + st.s * 0.25} ${st.y + st.s * 0.25} L${st.x} ${st.y + st.s} L${st.x - st.s * 0.25} ${st.y + st.s * 0.25} L${st.x - st.s} ${st.y} L${st.x - st.s * 0.25} ${st.y - st.s * 0.25} Z`}
                fill="#ffffff"
                style={{ animationDelay: st.d }}
              />
            ))}

            {/* Back moonlit misty cloud bank */}
            <path
              d="M0 198 C24 182, 54 196, 86 218 L220 228 L220 320 L0 320 Z"
              fill="url(#mwMist)"
              opacity={compact ? 0.9 : 0.45}
            />

            {/* Glowing pure-white howling wolf looking up at the full moon */}
            <g filter="url(#mwSoftGlow)" opacity={compact ? 1 : 0.56}>
              <path
                d="M114 96
                   L104 98 L94 114 L92 126 C88 134, 86 144, 84 156
                   L72 172 L78 176 L64 196 L72 200 L60 222 L72 224
                   L64 246 L82 254 L182 254 L184 226
                   C182 204, 174 182, 162 162
                   C156 150, 148 138, 138 130
                   L142 114 L128 118 C126 112, 122 104, 114 96 Z"
                fill="url(#mwWolfFur)"
              />
              {/* Fluffy fur crest shading & serene closed eye */}
              <path d="M98 118 C102 116, 108 118, 110 122" stroke="#6d6484" strokeWidth="1.6" strokeLinecap="round" opacity="0.6" />
              <path d="M108 136 C114 142, 120 144, 126 142" stroke="#312b42" strokeWidth="1.8" strokeLinecap="round" />
              {/* Dark snout nose & open howling mouth */}
              <path d="M104 96 L112 95 L110 101 Z" fill="#2c263b" />
              <path d="M96 110 L106 108 L104 115 Z" fill="#3a334a" opacity="0.85" />
              {/* Layered soft lavender chest fur tufts */}
              <path d="M94 176 Q106 184 102 202" stroke="#c8bcdf" strokeWidth="2.4" strokeLinecap="round" opacity="0.7" />
              <path d="M114 184 Q124 196 120 218" stroke="#c8bcdf" strokeWidth="2.4" strokeLinecap="round" opacity="0.7" />
              <path d="M138 176 Q152 192 148 214" stroke="#bdb0d8" strokeWidth="2.6" strokeLinecap="round" opacity="0.68" />
            </g>

            {/* Foreground drifting clouds cradling the wolf */}
            <path
              d="M0 244 C32 232, 62 246, 94 236 C128 224, 162 234, 192 222 C204 218, 214 220, 220 226 L220 320 L0 320 Z"
              fill="url(#mwMist)"
              opacity={compact ? 0.96 : 0.42}
            />
          </svg>
        </div>
      );
  }
};
