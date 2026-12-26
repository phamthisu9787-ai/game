import React, { useEffect, useRef, useState } from 'react';
import { Swords, Users, ShoppingBag, Settings, BarChart3, Info, Coins, Volume2, VolumeX, ClipboardCheck, Globe, Film, Sparkles, Gift, UserCircle2, MessageSquare, Trophy, Ticket, Play, ShieldCheck, GraduationCap, Timer } from 'lucide-react';
import { soundEngine } from '../game/audio';
import { CHARACTERS } from '../game/characters';
import { MenuBattleShowcase } from '../game/menuShowcase';
import { getCosmeticById } from '../game/cosmetics';
import { getTitleById } from '../game/ranks';
import { socialClient, SocialSnapshot } from '../game/socialClient';
import { NameplateArt } from './NameplateCard';
import { RankBadgeCanvas } from './RankBadgeCanvas';

export type ScreenName =
  | 'menu'
  | 'play_setup'
  | 'online_lobby'
  | 'leaderboard'
  | 'characters'
  | 'shop'
  | 'missions'
  | 'settings'
  | 'statistics'
  | 'credits'
  | 'battle';

interface MainMenuProps {
  coins: number;
  skinTickets?: number;
  rankPoints?: number;
  equippedTitle?: string;
  equippedNameplate?: string | null;
  claimableMissionsCount: number;
  canSpinDailyWheel?: boolean;
  hasAffordableShopItem?: boolean;
  unreadLobbyChat?: number;
  showcasePaused?: boolean;
  soundEnabled: boolean;
  latestHighlightsCount?: number;
  savedTowerFloor?: number | null;
  onResumeTower?: () => void;
  onOpenHighlights?: () => void;
  onOpenWhatsNew?: () => void;
  onOpenDailyWheel?: () => void;
  onOpenOwnProfile?: () => void;
  onOpenAdminShortcut?: () => void;
  onOpenTutorial?: () => void;
  tutorialCompleted?: boolean;
  onOpenWeeklyChallenge?: () => void;
  weeklyChallengeWeekKey?: string;
  onToggleSound: () => void;
  onNavigate: (screen: ScreenName) => void;
}

export const MainMenu: React.FC<MainMenuProps> = ({
  coins,
  skinTickets = 0,
  rankPoints = 1000,
  equippedTitle = 'title_rookie',
  equippedNameplate = null,
  claimableMissionsCount,
  canSpinDailyWheel = false,
  hasAffordableShopItem = false,
  unreadLobbyChat = 0,
  showcasePaused = false,
  soundEnabled,
  latestHighlightsCount = 0,
  savedTowerFloor = null,
  onResumeTower,
  onOpenHighlights,
  onOpenWhatsNew,
  onOpenDailyWheel,
  onOpenOwnProfile,
  onOpenAdminShortcut,
  onOpenTutorial,
  tutorialCompleted = false,
  onOpenWeeklyChallenge,
  weeklyChallengeWeekKey,
  onToggleSound,
  onNavigate,
}) => {
  const bgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pausedRef = useRef(showcasePaused);
  pausedRef.current = showcasePaused;
  const [social, setSocial] = useState<SocialSnapshot>(() => socialClient.getState());

  useEffect(() => {
    soundEngine.bindAutoUnlock();
    return socialClient.subscribe(setSocial);
  }, []);

  // Live choreographed character battle animation on Main Menu background (capped ~30fps & paused when hidden/modal open)
  useEffect(() => {
    const canvas = bgCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const showcase = new MenuBattleShowcase();
    let raf = 0;
    let lastDraw = performance.now();
    let drewOnce = false;
    const FRAME_INTERVAL_MS = 33;

    const render = (now: number) => {
      raf = requestAnimationFrame(render);
      if (document.hidden || (pausedRef.current && drewOnce)) {
        lastDraw = now;
        return;
      }
      const elapsedMs = now - lastDraw;
      if (drewOnce && elapsedMs < FRAME_INTERVAL_MS) return;

      const dt = Math.min(0.05, Math.max(0.001, elapsedMs / 1000));
      lastDraw = now;
      drewOnce = true;

      if (canvas.width !== window.innerWidth || canvas.height !== window.innerHeight) {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
      }

      showcase.updateAndDraw(ctx, canvas.width, canvas.height, dt);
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
    <div className="relative min-h-[100dvh] w-full overflow-x-hidden flex flex-col justify-between p-4 sm:p-6 md:p-10 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
      <canvas ref={bgCanvasRef} className="fixed inset-0 pointer-events-none z-0" />

      {/* Top Utility Row */}
      <header className="relative z-10 flex items-center justify-end max-w-7xl w-full mx-auto">
        <div className="flex items-center gap-2 sm:gap-3 flex-wrap justify-end">
          {social.user && onOpenOwnProfile && (() => {
            const pts = social.cloudProfile?.rankPoints ?? rankPoints;
            const tDef = getTitleById(social.cloudProfile?.equippedTitle ?? equippedTitle);
            const npDef = getCosmeticById(social.cloudProfile?.equippedNameplate ?? equippedNameplate);
            return (
              <button
                type="button"
                onClick={() => {
                  soundEngine.unlock();
                  soundEngine.playSfx('click');
                  onOpenOwnProfile();
                }}
                className="relative overflow-hidden flex items-center gap-2 px-3 min-h-[44px] bg-[#141824]/95 hover:bg-[#1C2233] border border-amber-500/40 rounded-lg text-slate-100 text-xs font-semibold transition-all active:scale-95"
                title="Mở Hồ Sơ & Chọn Danh Hiệu"
              >
                {npDef?.nameplateStyle && (
                  <NameplateArt style={npDef.nameplateStyle} className="opacity-90" />
                )}
                <div className="relative z-[1] flex items-center gap-2">
                  <RankBadgeCanvas points={pts} size={26} />
                  <div className="text-left leading-tight drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                    <div className="font-bold text-white truncate max-w-[110px]">
                      {social.user.username}
                    </div>
                    <div className="text-[10px] font-bold" style={{ color: tDef.color }}>
                      {tDef.name}
                    </div>
                  </div>
                </div>
              </button>
            );
          })()}

          {social.user?.isSoleAdmin && onOpenAdminShortcut && (
            <button
              type="button"
              onClick={() => {
                soundEngine.unlock();
                soundEngine.playSfx('click');
                onOpenAdminShortcut();
              }}
              className="flex items-center gap-1.5 px-3 min-h-[44px] bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/60 rounded-lg text-amber-200 text-xs sm:text-sm font-bold transition-all active:scale-95"
              title="Mở nhanh Menu Quản Trị Admin"
            >
              <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0" />
              <span>Admin</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              soundEngine.unlock();
              soundEngine.playSfx('click');
              window.dispatchEvent(
                new CustomEvent('frx:open-social', {
                  detail: social.totalUnreadDm > 0 ? { tab: 'chat' } : undefined,
                })
              );
            }}
            className="flex items-center gap-1.5 px-3 min-h-[44px] bg-[#141824]/95 hover:bg-[#1C2233] border border-slate-700 hover:border-sky-500/60 rounded-lg text-slate-100 text-xs sm:text-sm font-semibold transition-all active:scale-95"
          >
            <UserCircle2 className="w-4 h-4 text-sky-400 shrink-0" />
            <span>{social.user ? 'Bạn bè' : 'Đăng nhập / Đăng ký'}</span>
            {social.totalUnreadDm > 0 && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-600 text-white font-mono-num text-[10px] font-extrabold animate-pulse">
                <MessageSquare className="w-2.5 h-2.5" />
                {social.totalUnreadDm > 99 ? '99+' : social.totalUnreadDm}
              </span>
            )}
            {social.incoming.length > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-red-600 text-white font-mono-num text-[10px] font-extrabold">
                {social.incoming.length}
              </span>
            )}
          </button>
          {onOpenWhatsNew && (
            <button
              onClick={() => {
                soundEngine.unlock();
                soundEngine.playSfx('click');
                onOpenWhatsNew();
              }}
              className="flex items-center gap-1.5 px-3 min-h-[44px] bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/50 rounded-lg text-amber-200 text-xs sm:text-sm font-semibold transition-all active:scale-95"
            >
              <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
              <span>Có gì mới?</span>
            </button>
          )}
          <div className="flex items-center gap-1.5 px-3 min-h-[44px] bg-fuchsia-950/60 border border-fuchsia-500/40 rounded-lg">
            <Ticket className="w-4 h-4 text-fuchsia-300" />
            <span className="font-mono-num text-sm font-bold text-fuchsia-200">
              {(social.cloudProfile?.skinTickets ?? skinTickets).toLocaleString()}
            </span>
          </div>
          <div className="flex items-center gap-2 px-3.5 min-h-[44px] bg-[#141824]/95 border border-slate-800 rounded-lg">
            <Coins className="w-4 h-4 text-amber-400" />
            <span className="font-mono-num text-sm font-bold text-amber-300">{coins.toLocaleString()}</span>
            <span className="text-xs text-slate-400">Xu</span>
            {social.events.x2CoinBoost && (
              <span className="px-1.5 py-0.5 rounded bg-emerald-500 text-slate-950 font-mono-num text-[10px] font-extrabold">
                ⚡ x2
              </span>
            )}
          </div>
          <button
            onClick={() => {
              soundEngine.unlock();
              onToggleSound();
            }}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center bg-[#141824]/95 border border-slate-800 rounded-lg text-slate-300 hover:text-white hover:border-slate-600 transition-colors"
            title={soundEnabled ? 'Tắt âm thanh' : 'Bật âm thanh'}
          >
            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4 text-slate-500" />}
          </button>
        </div>
      </header>

      {/* Main Focal Center */}
      <main className="relative z-10 max-w-7xl w-full mx-auto my-auto grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-8 lg:gap-10 items-center py-4 sm:py-8">
        <div className="lg:col-span-7 space-y-4 sm:space-y-6">
          <div>
            <h1 className="font-display text-5xl sm:text-6xl md:text-7xl font-extrabold italic tracking-tight text-white leading-[0.92]">
              Frx <span className="text-red-500">Battlegrounds</span>
            </h1>
          </div>

          <div className="pt-1 sm:pt-2 grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5 sm:gap-4">
            <button
              onClick={() => navClick('play_setup')}
              className="group flex items-center justify-center gap-2 sm:gap-3 px-4 sm:px-8 py-3.5 sm:py-4 min-h-[52px] bg-red-600 hover:bg-red-500 text-white font-display text-xl sm:text-2xl font-bold tracking-wide uppercase rounded-lg shadow-lg shadow-red-600/25 transition-all active:scale-[0.98] whitespace-nowrap"
            >
              <Swords className="w-5 h-5 sm:w-6 sm:h-6 transition-transform group-hover:rotate-12 shrink-0" />
              Play Battle
            </button>

            <button
              onClick={() => navClick('online_lobby')}
              className="relative flex items-center justify-center gap-2 sm:gap-2.5 px-4 sm:px-6 py-3.5 sm:py-4 min-h-[52px] bg-sky-600 hover:bg-sky-500 text-white font-display text-xl sm:text-2xl font-bold tracking-wide uppercase rounded-lg shadow-lg shadow-sky-600/20 transition-all active:scale-[0.96] whitespace-nowrap"
            >
              <Globe className="w-5 h-5 shrink-0" />
              Play Online
              {unreadLobbyChat > 0 && (
                <span className="absolute -top-2 -right-2 px-1.5 py-0.5 rounded-full bg-red-600 text-white font-mono-num text-[10px] font-black shadow">
                  {unreadLobbyChat > 9 ? '9+' : unreadLobbyChat}
                </span>
              )}
            </button>

            <button
              onClick={() => navClick('characters')}
              className={`flex items-center justify-center gap-2 px-4 sm:px-6 py-3.5 sm:py-4 min-h-[48px] bg-[#141824] hover:bg-[#1C2233] border border-slate-700 text-slate-100 text-sm sm:text-base font-semibold rounded-lg transition-colors whitespace-nowrap ${
                latestHighlightsCount > 0 && onOpenHighlights ? '' : 'col-span-2 sm:col-span-1'
              }`}
            >
              <Users className="w-4 h-4 sm:w-5 sm:h-5 text-sky-400 shrink-0" />
              Characters ({CHARACTERS.length})
            </button>

            {latestHighlightsCount > 0 && onOpenHighlights && (
              <button
                onClick={() => {
                  soundEngine.unlock();
                  soundEngine.playSfx('click');
                  onOpenHighlights();
                }}
                className="flex items-center justify-center gap-2 px-4 sm:px-6 py-3.5 sm:py-4 min-h-[48px] bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/60 text-amber-200 text-sm sm:text-base font-semibold rounded-lg transition-colors whitespace-nowrap"
              >
                <Film className="w-4 h-4 sm:w-5 sm:h-5 text-amber-400 shrink-0" />
                Best Combo ({latestHighlightsCount})
              </button>
            )}
            {savedTowerFloor && onResumeTower && (
              <button
                onClick={() => {
                  soundEngine.unlock();
                  soundEngine.playSfx('click');
                  onResumeTower();
                }}
                className="col-span-2 sm:col-span-1 flex items-center justify-center gap-2 px-4 sm:px-6 py-3.5 sm:py-4 min-h-[48px] bg-emerald-600/25 hover:bg-emerald-500/35 border border-emerald-400/70 text-emerald-100 text-sm sm:text-base font-bold rounded-lg transition-colors whitespace-nowrap shadow-lg shadow-emerald-950/40"
              >
                <Play className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-300 fill-emerald-300 shrink-0" />
                Chơi tiếp Tháp T{savedTowerFloor}
              </button>
            )}
          </div>
        </div>

        {/* Clean Menu Navigation Panel */}
        <div className="lg:col-span-5 bg-[#141824]/95 border border-slate-800 rounded-xl p-4 sm:p-6 space-y-2.5 sm:space-y-3">
          <h2 className="font-display text-lg sm:text-xl font-bold uppercase tracking-wider text-slate-300 pb-2 border-b border-slate-800">
            Arena Directory
          </h2>

          <button
            onClick={() => navClick('leaderboard')}
            className="w-full flex items-center justify-between px-3.5 sm:px-4 py-3 sm:py-3.5 min-h-[48px] bg-[#1A2030] hover:bg-[#222A3E] border border-amber-500/35 hover:border-amber-400 rounded-lg transition-all active:scale-[0.98] text-left"
          >
            <div className="flex items-center gap-3 min-w-0">
              <Trophy className="w-5 h-5 text-amber-400 shrink-0" />
              <div className="font-semibold text-sm sm:text-base text-white truncate">
                Bảng Xếp Hạng Server
              </div>
            </div>
            <span className="font-mono-num text-xs font-bold text-amber-300 shrink-0 ml-2">
              TOP RANK
            </span>
          </button>

          {onOpenWeeklyChallenge && (
            <button
              type="button"
              onClick={() => {
                soundEngine.unlock();
                soundEngine.playSfx('click');
                onOpenWeeklyChallenge();
              }}
              className="w-full flex items-center justify-between px-3.5 sm:px-4 py-3 sm:py-3.5 min-h-[48px] bg-gradient-to-r from-[#142033] to-[#1A2030] hover:from-[#1A2A42] hover:to-[#222A3E] border border-cyan-500/45 hover:border-cyan-400 rounded-lg transition-all active:scale-[0.98] text-left"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Timer className="w-5 h-5 text-cyan-400 shrink-0" />
                <div className="min-w-0">
                  <div className="font-semibold text-sm sm:text-base text-white truncate">
                    Thử Thách Tuần
                  </div>
                  <div className="text-[10px] text-cyan-300/80 truncate">
                    Cùng tướng · Cùng map · Đua tốc độ BXH
                  </div>
                </div>
              </div>
              <span className="font-mono-num text-[11px] font-extrabold px-2 py-0.5 rounded bg-cyan-500/20 border border-cyan-400/50 text-cyan-200 shrink-0 ml-2">
                {weeklyChallengeWeekKey || 'TUẦN NÀY'}
              </span>
            </button>
          )}

          {onOpenTutorial && (
            <button
              type="button"
              onClick={() => {
                soundEngine.unlock();
                soundEngine.playSfx('click');
                onOpenTutorial();
              }}
              className="w-full flex items-center justify-between px-3.5 sm:px-4 py-3 sm:py-3.5 min-h-[48px] bg-[#1A2030] hover:bg-[#222A3E] border border-sky-500/35 hover:border-sky-400 rounded-lg transition-all active:scale-[0.98] text-left"
            >
              <div className="flex items-center gap-3 min-w-0">
                <GraduationCap className="w-5 h-5 text-sky-400 shrink-0" />
                <div className="font-semibold text-sm sm:text-base text-white truncate">
                  Hướng Dẫn Tân Thủ
                </div>
              </div>
              {tutorialCompleted ? (
                <span className="font-mono-num text-xs font-bold text-emerald-400 shrink-0 ml-2">
                  ĐÃ HỌC
                </span>
              ) : (
                <span className="font-mono-num text-xs font-bold px-2 py-0.5 rounded bg-amber-400 text-slate-950 shrink-0 ml-2">
                  +300 XU
                </span>
              )}
            </button>
          )}

          {onOpenDailyWheel && (
            <button
              onClick={() => {
                soundEngine.unlock();
                soundEngine.playSfx('click');
                onOpenDailyWheel();
              }}
              className="w-full flex items-center justify-between px-3.5 sm:px-4 py-3 sm:py-3.5 min-h-[48px] bg-[#1A2030] hover:bg-[#222A3E] border border-slate-800 hover:border-amber-500/60 rounded-lg transition-colors text-left"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Gift className="w-5 h-5 text-amber-400 shrink-0" />
                <div className="font-semibold text-sm sm:text-base text-white truncate">
                  Vòng Quay May Mắn
                </div>
              </div>
              {canSpinDailyWheel ? (
                <span className="font-mono-num text-xs font-bold px-2 py-0.5 rounded bg-amber-400 text-slate-950 shrink-0 ml-2">
                  MIỄN PHÍ
                </span>
              ) : (
                <span className="font-mono-num text-xs font-semibold text-slate-400 shrink-0 ml-2">
                  ĐÃ QUAY
                </span>
              )}
            </button>
          )}

          <button
            onClick={() => navClick('missions')}
            className="w-full flex items-center justify-between px-3.5 sm:px-4 py-3 sm:py-3.5 min-h-[48px] bg-[#1A2030] hover:bg-[#222A3E] border border-slate-800 hover:border-emerald-500/50 rounded-lg transition-colors text-left"
          >
            <div className="flex items-center gap-3 min-w-0">
              <ClipboardCheck className="w-5 h-5 text-emerald-400 shrink-0" />
              <div className="font-semibold text-sm sm:text-base text-white truncate">Daily &amp; Weekly Missions</div>
            </div>
            {claimableMissionsCount > 0 ? (
              <span className="font-mono-num text-xs font-bold px-2 py-0.5 rounded bg-emerald-500 text-slate-950 shrink-0 ml-2">
                {claimableMissionsCount} READY
              </span>
            ) : (
              <span className="font-mono-num text-xs font-semibold text-emerald-400 shrink-0 ml-2">QUESTS</span>
            )}
          </button>

          <button
            onClick={() => navClick('shop')}
            className="w-full flex items-center justify-between px-3.5 sm:px-4 py-3 sm:py-3.5 min-h-[48px] bg-[#1A2030] hover:bg-[#222A3E] border border-slate-800 hover:border-amber-500/50 rounded-lg transition-colors text-left"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="relative shrink-0">
                <ShoppingBag className="w-5 h-5 text-amber-400" />
                {hasAffordableShopItem && (
                  <span
                    aria-label="Có vật phẩm đủ tiền mua"
                    className="absolute -top-1.5 -right-2 w-4 h-4 rounded-full bg-red-600 text-white font-mono-num text-[10px] font-black flex items-center justify-center ring-2 ring-[#1A2030] animate-pulse"
                  >
                    !
                  </span>
                )}
              </div>
              <div className="font-semibold text-sm sm:text-base text-white truncate">Shop &amp; Accessories</div>
            </div>
            <div className="flex items-center gap-2 shrink-0 ml-2">
              {hasAffordableShopItem && (
                <span className="w-5 h-5 rounded-full bg-red-600 text-white font-mono-num text-xs font-black flex items-center justify-center shadow-sm shadow-red-600/50">
                  !
                </span>
              )}
              <span className="font-mono-num text-xs font-semibold text-amber-400">OPEN</span>
            </div>
          </button>

          <button
            onClick={() => navClick('settings')}
            className="w-full flex items-center justify-between px-3.5 sm:px-4 py-3 sm:py-3.5 min-h-[48px] bg-[#1A2030] hover:bg-[#222A3E] border border-slate-800 hover:border-sky-500/50 rounded-lg transition-colors text-left"
          >
            <div className="flex items-center gap-3 min-w-0">
              <Settings className="w-5 h-5 text-sky-400 shrink-0" />
              <div className="font-semibold text-sm sm:text-base text-white truncate">Settings &amp; Controls</div>
            </div>
            <span className="font-mono-num text-xs font-semibold text-slate-400 shrink-0 ml-2">CONFIG</span>
          </button>

          <button
            onClick={() => navClick('statistics')}
            className="w-full flex items-center justify-between px-3.5 sm:px-4 py-3 sm:py-3.5 min-h-[48px] bg-[#1A2030] hover:bg-[#222A3E] border border-slate-800 hover:border-emerald-500/50 rounded-lg transition-colors text-left"
          >
            <div className="flex items-center gap-3 min-w-0">
              <BarChart3 className="w-5 h-5 text-emerald-400 shrink-0" />
              <div className="font-semibold text-sm sm:text-base text-white truncate">Statistics &amp; Achievements</div>
            </div>
            <span className="font-mono-num text-xs font-semibold text-slate-400 shrink-0 ml-2">STATS</span>
          </button>

          <button
            onClick={() => navClick('credits')}
            className="w-full flex items-center justify-between px-3.5 sm:px-4 py-3 sm:py-3.5 min-h-[48px] bg-[#1A2030] hover:bg-[#222A3E] border border-slate-800 hover:border-slate-600 rounded-lg transition-colors text-left"
          >
            <div className="flex items-center gap-3 min-w-0">
              <Info className="w-5 h-5 text-slate-300 shrink-0" />
              <div className="font-semibold text-sm sm:text-base text-white truncate">Credits &amp; Guide</div>
            </div>
            <span className="font-mono-num text-xs font-semibold text-slate-400 shrink-0 ml-2">INFO</span>
          </button>
        </div>
      </main>

      <footer className="relative z-10 max-w-7xl w-full mx-auto hidden md:flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500 border-t border-slate-800/80 pt-4">
        <span>P1: WASD + Z (Đấm) + X C V (Kỹ năng) + Q (Block) + E (Dash) + R (Nộ)</span>
        <span>P2: Mũi tên + P (Đấm) + L K J (Kỹ năng) + O (Block) + I (Dash) + U (Nộ)</span>
      </footer>
    </div>
  );
};
