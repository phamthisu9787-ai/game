import React, { useEffect, useRef } from 'react';
import { Swords, Users, ShoppingBag, Settings, BarChart3, Info, Coins, Volume2, VolumeX, ClipboardCheck, Globe } from 'lucide-react';
import { soundEngine } from '../game/audio';
import { CHARACTERS } from '../game/characters';
import { MenuBattleShowcase } from '../game/menuShowcase';

export type ScreenName =
  | 'menu'
  | 'play_setup'
  | 'online_lobby'
  | 'characters'
  | 'shop'
  | 'missions'
  | 'settings'
  | 'statistics'
  | 'credits'
  | 'battle';

interface MainMenuProps {
  coins: number;
  claimableMissionsCount: number;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onNavigate: (screen: ScreenName) => void;
}

export const MainMenu: React.FC<MainMenuProps> = ({
  coins,
  claimableMissionsCount,
  soundEnabled,
  onToggleSound,
  onNavigate,
}) => {
  const bgCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Live choreographed character battle animation on Main Menu background
  useEffect(() => {
    const canvas = bgCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const showcase = new MenuBattleShowcase();
    let raf = 0;
    let lastTime = performance.now();

    const render = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      if (canvas.width !== window.innerWidth || canvas.height !== window.innerHeight) {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
      }

      showcase.updateAndDraw(ctx, canvas.width, canvas.height, dt);
      raf = requestAnimationFrame(render);
    };

    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, []);

  const navClick = (screen: ScreenName) => {
    soundEngine.unlock();
    soundEngine.playSfx('click');
    onNavigate(screen);
  };

  return (
    <div className="relative min-h-screen w-full overflow-hidden flex flex-col justify-between p-6 md:p-10">
      <canvas ref={bgCanvasRef} className="fixed inset-0 pointer-events-none z-0" />

      {/* Top Utility Row */}
      <header className="relative z-10 flex items-center justify-end max-w-7xl w-full mx-auto">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 px-3.5 py-2 bg-[#141824] border border-slate-800 rounded-lg">
            <Coins className="w-4 h-4 text-amber-400" />
            <span className="font-mono-num text-sm font-bold text-amber-300">{coins.toLocaleString()}</span>
            <span className="text-xs text-slate-400">Coins</span>
          </div>
          <button
            onClick={() => {
              soundEngine.unlock();
              onToggleSound();
            }}
            className="p-2.5 bg-[#141824] border border-slate-800 rounded-lg text-slate-300 hover:text-white hover:border-slate-600 transition-colors"
            title={soundEnabled ? 'Tắt âm thanh' : 'Bật âm thanh'}
          >
            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4 text-slate-500" />}
          </button>
        </div>
      </header>

      {/* Main Focal Center */}
      <main className="relative z-10 max-w-7xl w-full mx-auto my-auto grid grid-cols-1 lg:grid-cols-12 gap-10 items-center py-8">
        <div className="lg:col-span-7 space-y-6">
          <div>
            <h1 className="font-display text-6xl sm:text-7xl md:text-8xl font-extrabold italic tracking-tight text-white leading-[0.92]">
              Frx <span className="text-red-500">Arena!</span>
            </h1>
          </div>

          <div className="pt-2 flex flex-wrap items-center gap-4">
            <button
              onClick={() => navClick('play_setup')}
              className="group flex items-center gap-3 px-8 py-4 bg-red-600 hover:bg-red-500 text-white font-display text-2xl font-bold tracking-wide uppercase rounded-lg shadow-lg shadow-red-600/25 transition-all active:scale-[0.98] whitespace-nowrap"
            >
              <Swords className="w-6 h-6 transition-transform group-hover:rotate-12" />
              Play Battle
            </button>

            <button
              onClick={() => navClick('online_lobby')}
              className="flex items-center gap-2.5 px-6 py-4 bg-sky-600 hover:bg-sky-500 text-white font-display text-2xl font-bold tracking-wide uppercase rounded-lg shadow-lg shadow-sky-600/20 transition-all active:scale-[0.98] whitespace-nowrap"
            >
              <Globe className="w-5 h-5" />
              Play Online
            </button>

            <button
              onClick={() => navClick('characters')}
              className="flex items-center gap-2.5 px-6 py-4 bg-[#141824] hover:bg-[#1C2233] border border-slate-700 text-slate-100 font-semibold rounded-lg transition-colors whitespace-nowrap"
            >
              <Users className="w-5 h-5 text-sky-400" />
              Characters ({CHARACTERS.length})
            </button>
          </div>
        </div>

        {/* Clean Menu Navigation Panel */}
        <div className="lg:col-span-5 bg-[#141824]/95 border border-slate-800 rounded-xl p-6 space-y-3">
          <h2 className="font-display text-xl font-bold uppercase tracking-wider text-slate-300 pb-2 border-b border-slate-800">
            Arena Directory
          </h2>

          <button
            onClick={() => navClick('missions')}
            className="w-full flex items-center justify-between px-4 py-3.5 bg-[#1A2030] hover:bg-[#222A3E] border border-slate-800 hover:border-emerald-500/50 rounded-lg transition-colors text-left"
          >
            <div className="flex items-center gap-3">
              <ClipboardCheck className="w-5 h-5 text-emerald-400 shrink-0" />
              <div className="font-semibold text-white">Daily &amp; Weekly Missions</div>
            </div>
            {claimableMissionsCount > 0 ? (
              <span className="font-mono-num text-xs font-bold px-2 py-0.5 rounded bg-emerald-500 text-slate-950">
                {claimableMissionsCount} READY
              </span>
            ) : (
              <span className="font-mono-num text-xs font-semibold text-emerald-400">QUESTS</span>
            )}
          </button>

          <button
            onClick={() => navClick('shop')}
            className="w-full flex items-center justify-between px-4 py-3.5 bg-[#1A2030] hover:bg-[#222A3E] border border-slate-800 hover:border-amber-500/50 rounded-lg transition-colors text-left"
          >
            <div className="flex items-center gap-3">
              <ShoppingBag className="w-5 h-5 text-amber-400 shrink-0" />
              <div className="font-semibold text-white">Shop &amp; Accessories</div>
            </div>
            <span className="font-mono-num text-xs font-semibold text-amber-400">OPEN</span>
          </button>

          <button
            onClick={() => navClick('settings')}
            className="w-full flex items-center justify-between px-4 py-3.5 bg-[#1A2030] hover:bg-[#222A3E] border border-slate-800 hover:border-sky-500/50 rounded-lg transition-colors text-left"
          >
            <div className="flex items-center gap-3">
              <Settings className="w-5 h-5 text-sky-400 shrink-0" />
              <div className="font-semibold text-white">Settings &amp; Keybinds</div>
            </div>
            <span className="font-mono-num text-xs font-semibold text-slate-400">CONFIG</span>
          </button>

          <button
            onClick={() => navClick('statistics')}
            className="w-full flex items-center justify-between px-4 py-3.5 bg-[#1A2030] hover:bg-[#222A3E] border border-slate-800 hover:border-emerald-500/50 rounded-lg transition-colors text-left"
          >
            <div className="flex items-center gap-3">
              <BarChart3 className="w-5 h-5 text-emerald-400 shrink-0" />
              <div className="font-semibold text-white">Statistics &amp; Achievements</div>
            </div>
            <span className="font-mono-num text-xs font-semibold text-slate-400">STATS</span>
          </button>

          <button
            onClick={() => navClick('credits')}
            className="w-full flex items-center justify-between px-4 py-3.5 bg-[#1A2030] hover:bg-[#222A3E] border border-slate-800 hover:border-slate-600 rounded-lg transition-colors text-left"
          >
            <div className="flex items-center gap-3">
              <Info className="w-5 h-5 text-slate-300 shrink-0" />
              <div className="font-semibold text-white">Credits &amp; Guide</div>
            </div>
            <span className="font-mono-num text-xs font-semibold text-slate-400">INFO</span>
          </button>
        </div>
      </main>

      <footer className="relative z-10 max-w-7xl w-full mx-auto flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500 border-t border-slate-800/80 pt-4">
        <span>P1: WASD + Z (Đấm) + X C V (Kỹ năng) + Q (Block) + E (Dash) + R (Nộ)</span>
        <span>P2: Mũi tên + P (Đấm) + L K J (Kỹ năng) + O (Block) + I (Dash) + U (Nộ)</span>
      </footer>
    </div>
  );
};
