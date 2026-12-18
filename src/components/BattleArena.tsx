import React, { useEffect, useRef, useState } from 'react';
import {
  Pause,
  Play,
  RotateCcw,
  Home,
  Flame,
  Cloud,
  Coins,
  Gamepad2,
  SlidersHorizontal,
  Wifi,
  WifiOff,
  Film,
  Zap,
} from 'lucide-react';
import { GameEngine } from '../game/engine';
import { getCharacterById } from '../game/characters';
import { formatKeyCode } from '../game/storage';
import { WEATHER_CATALOG } from '../game/weather';
import { soundEngine } from '../game/audio';
import { MobileTouchControls } from './MobileTouchControls';
import { ComboHighlightModal } from './ComboHighlightModal';
import {
  onlineClient,
  OnlineConnectionSnapshot,
  PeerDisconnectNotice,
  PeerLeftNotice,
  RoomClosedNotice,
} from '../game/onlineClient';
import { socialClient } from '../game/socialClient';
import {
  ControlAction,
  GameSettings,
  HudSnapshot,
  MatchConfig,
  MatchResult,
  NetBattleSnapshot,
  RemoteInputFlags,
  RemoteInputPacket,
  SaveData,
  TouchControlsSettings,
} from '../game/types';

interface BattleArenaProps {
  config: MatchConfig;
  settings: GameSettings;
  saveData: SaveData;
  onlineNames?: { hostName: string; guestName: string };
  onFinishSave: (result: MatchResult) => void;
  onUpdateSettings: (next: GameSettings) => void;
  onSpendCoin: (amount: number) => void;
  onOnlineReturnLobby?: () => void;
  onOnlineLeave?: () => void;
  onExitMenu: () => void;
}

export const BattleArena: React.FC<BattleArenaProps> = ({
  config,
  settings,
  saveData,
  onlineNames,
  onFinishSave,
  onUpdateSettings,
  onSpendCoin,
  onOnlineReturnLobby,
  onOnlineLeave,
  onExitMenu,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const matchEndedRef = useRef(false);

  const isOnlineHost = config.mode === 'online_host';
  const isOnlineGuest = config.mode === 'online_guest';
  const isOnlineSpectator = config.mode === 'online_spectator';
  const isOnline = isOnlineHost || isOnlineGuest || isOnlineSpectator;

  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [paused, setPaused] = useState(false);
  const [matchResult, setMatchResult] = useState<MatchResult | null>(null);
  const [showHighlightModal, setShowHighlightModal] = useState(false);
  const [rematchCounter, setRematchCounter] = useState(0);
  const [onlineConn, setOnlineConn] = useState<OnlineConnectionSnapshot>(() =>
    onlineClient.getState()
  );
  const [netAlert, setNetAlert] = useState<{ fatal: boolean; text: string } | null>(null);
  const [showTouchControls, setShowTouchControls] = useState<boolean>(() =>
    typeof window !== 'undefined' &&
    ('ontouchstart' in window || navigator.maxTouchPoints > 0 || window.innerWidth < 1024)
  );
  const [editingTouchLayout, setEditingTouchLayout] = useState(false);
  const [touchPlayer, setTouchPlayer] = useState<0 | 1>(0);

  const localFighterIdx = config.localPlayerIndex ?? (isOnlineGuest ? 1 : 0);
  const localTeamCfg = config.teamFighters?.[localFighterIdx];
  const localTeam: 0 | 1 = localTeamCfg?.team ?? (isOnlineGuest ? 1 : 0);
  const p1Def = getCharacterById(config.p1CharacterId);
  const p2Def = getCharacterById(config.p2CharacterId);
  const localDef = localTeamCfg
    ? getCharacterById(localTeamCfg.characterId)
    : isOnlineGuest
      ? p2Def
      : p1Def;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const resize = () => {
      const vw = window.visualViewport?.width || window.innerWidth;
      const vh = window.visualViewport?.height || window.innerHeight;
      canvas.width = Math.max(320, Math.round(vw));
      canvas.height = Math.max(240, Math.round(vh));
    };
    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('orientationchange', resize);
    window.visualViewport?.addEventListener('resize', resize);

    setPaused(false);
    setMatchResult(null);
    setShowHighlightModal(false);
    setNetAlert(null);
    matchEndedRef.current = false;

    let engine: GameEngine | null = null;
    try {
      engine = new GameEngine(
        canvas,
        config,
        settings,
        saveData,
        (snapshot) => setHud(snapshot),
        (result) => {
          matchEndedRef.current = true;
          if (isOnlineHost && engine) {
            onlineClient.sendSnapshot(engine.exportNetSnapshot());
            onlineClient.sendMatchOver({ ...result, highlights: undefined });
          }
          let finalResult = result;
          if (socialClient.getState().events.x2CoinBoost && result.coinsEarned > 0) {
            finalResult = {
              ...result,
              coinsEarned: result.coinsEarned * 2,
              coinBreakdown: [
                ...result.coinBreakdown,
                { label: '⚡ Sự kiện x2 Coin Boost', amount: result.coinsEarned },
              ],
            };
          }
          setMatchResult(finalResult);
          onFinishSave(finalResult);
        },
        onSpendCoin
      );
      engineRef.current = engine;
      engine.setCompactMobileView(showTouchControls);
      engine.start();
    } catch {
      onExitMenu();
      return () => {
        window.removeEventListener('resize', resize);
      };
    }

    let snapshotTimer: ReturnType<typeof setInterval> | null = null;
    let inputTimer: ReturnType<typeof setInterval> | null = null;
    const unsubs: (() => void)[] = [];

    if (isOnline && engine) {
      unsubs.push(onlineClient.subscribeState(setOnlineConn));
      unsubs.push(
        onlineClient.onEvent<PeerDisconnectNotice>('room:peer_disconnected', (p) => {
          setNetAlert({
            fatal: false,
            text: `${p.name} mất kết nối. Đang chờ kết nối lại (${p.graceSeconds}s)...`,
          });
        })
      );
      unsubs.push(
        onlineClient.onEvent<{ name: string }>('room:peer_reconnected', () => {
          setNetAlert(null);
        })
      );
      unsubs.push(
        onlineClient.onEvent<PeerLeftNotice>('room:peer_left', (p) => {
          setNetAlert({ fatal: true, text: p.message });
        })
      );
      unsubs.push(
        onlineClient.onEvent<RoomClosedNotice>('room:closed', (c) => {
          setNetAlert({ fatal: true, text: c.message });
        })
      );

      if (isOnlineHost) {
        unsubs.push(
          onlineClient.onEvent<RemoteInputPacket>('battle:input', (pkt) => {
            engine?.setRemoteInput(pkt);
          })
        );
        snapshotTimer = setInterval(() => {
          if (!engine || matchEndedRef.current) return;
          onlineClient.sendSnapshot(engine.exportNetSnapshot());
        }, 40);
      } else if (isOnlineGuest || isOnlineSpectator) {
        let seq = 0;
        let lastSentAt = 0;
        let prevActions: RemoteInputFlags | null = null;

        const cachedSnap = onlineClient.getLastSnapshot();
        if (cachedSnap) {
          engine.applyNetSnapshot(cachedSnap);
        }

        unsubs.push(
          onlineClient.onEvent<NetBattleSnapshot>('battle:snapshot', (snap) => {
            engine?.applyNetSnapshot(snap);
          })
        );
        unsubs.push(
          onlineClient.onEvent<MatchResult>('battle:match_over', (res) => {
            engine?.applyAuthoritativeMatchResult(res);
          })
        );

        if (isOnlineGuest) {
          inputTimer = setInterval(() => {
            if (!engine || matchEndedRef.current) return;
            const { actions, doubleTapDashDir } = engine.exportLocalInput();
            const now = performance.now();
            let changed = prevActions === null || doubleTapDashDir !== 0;
            if (!changed && prevActions) {
              for (const k of Object.keys(actions) as ControlAction[]) {
                if (actions[k] !== prevActions[k]) {
                  changed = true;
                  break;
                }
              }
            }
            if (changed || now - lastSentAt >= 50) {
              prevActions = { ...actions };
              lastSentAt = now;
              onlineClient.sendInput({
                seq: ++seq,
                actions,
                doubleTapDashDir,
                fighterIndex: config.localPlayerIndex,
              });
            }
          }, 16);
        }
      }
    }

    const onEsc = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && engine) {
        setPaused((prev) => {
          const next = !prev;
          if (!isOnline) {
            engine.setPaused(next);
          }
          return next;
        });
      }
    };
    window.addEventListener('keydown', onEsc);

    return () => {
      if (snapshotTimer) clearInterval(snapshotTimer);
      if (inputTimer) clearInterval(inputTimer);
      for (const u of unsubs) u();
      window.removeEventListener('resize', resize);
      window.removeEventListener('orientationchange', resize);
      window.visualViewport?.removeEventListener('resize', resize);
      window.removeEventListener('keydown', onEsc);
      engine?.destroy();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rematchCounter]);

  useEffect(() => {
    engineRef.current?.updateSettings(settings);
  }, [settings]);

  useEffect(() => {
    engineRef.current?.setCompactMobileView(showTouchControls);
  }, [showTouchControls]);

  const togglePause = () => {
    if (editingTouchLayout) {
      setEditingTouchLayout(false);
      if (!isOnline) engineRef.current?.setPaused(false);
      return;
    }
    const next = !paused;
    setPaused(next);
    if (!isOnline) {
      engineRef.current?.setPaused(next);
    }
  };

  const openTouchEditor = () => {
    soundEngine.playSfx('click');
    setShowTouchControls(true);
    setPaused(false);
    if (!isOnline) {
      engineRef.current?.setPaused(true);
    }
    setEditingTouchLayout(true);
  };

  const closeTouchEditor = () => {
    setEditingTouchLayout(false);
    if (!isOnline) {
      engineRef.current?.setPaused(false);
    }
  };

  const handleTouchSettingsChange = (nextTouch: TouchControlsSettings) => {
    onUpdateSettings({
      ...settings,
      touchControls: nextTouch,
    });
  };

  const activeTouchPlayer: 0 | 1 = config.mode === 'local_1v1' ? touchPlayer : 0;

  const sendVirtual = (action: ControlAction, pressed: boolean) => {
    engineRef.current?.setVirtualInput(activeTouchPlayer, action, pressed);
  };

  const compactHud = showTouchControls;
  const weatherMeta = hud ? WEATHER_CATALOG[hud.weather] : WEATHER_CATALOG.sunny;
  const activeTouchDef = isOnline
    ? localDef
    : activeTouchPlayer === 0
      ? p1Def
      : p2Def;
  const localOnlineHud = hud
    ? [...(hud.teamRed || []), ...(hud.teamBlue || [])].find(
        (t) => t.fighterIndex === (hud.localFighterIndex ?? localFighterIdx)
      ) || (localTeam === 1 ? hud.p2 : hud.p1)
    : null;
  const activeTouchHud = hud
    ? isOnline
      ? localOnlineHud
      : activeTouchPlayer === 0
        ? hud.p1
        : hud.p2
    : null;

  return (
    <div className="relative w-full h-[100dvh] overflow-hidden bg-[#0B0D14] select-none touch-none">
      {/* Main 60FPS HTML5 Canvas */}
      <canvas ref={canvasRef} className="block w-full h-full touch-none" />

      {/* Top Fighting HUD (auto-scales down in mobile/touch mode so arena stays unobstructed) */}
      {hud && (
        <div
          className={`pointer-events-none fixed inset-x-0 top-0 z-20 mx-auto transition-opacity ${
            compactHud
              ? 'pt-[max(6px,env(safe-area-inset-top))] pl-[max(8px,env(safe-area-inset-left))] pr-[max(8px,env(safe-area-inset-right))] pb-1 sm:p-2.5 max-w-4xl'
              : 'p-3 md:p-5 max-w-7xl'
          } ${editingTouchLayout ? 'opacity-45' : 'opacity-100'}`}
        >
          <div
            className={`grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start ${
              compactHud ? 'gap-1.5 sm:gap-2.5' : 'gap-2 md:gap-4'
            }`}
          >
            {/* PLAYER 1 BAR */}
            <div className={`${compactHud ? 'space-y-0.5 sm:space-y-1' : 'space-y-1.5'} min-w-0`}>
              <div className={`flex items-center justify-between font-bold ${compactHud ? 'text-[10px] sm:text-xs' : 'text-xs md:text-sm'}`}>
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className={`text-red-400 uppercase font-display tracking-wide truncate ${
                      compactHud ? 'text-xs sm:text-sm md:text-base' : 'text-base md:text-xl'
                    }`}
                  >
                    {onlineNames ? `${onlineNames.hostName} (${hud.p1.name})` : hud.p1.name}
                  </span>
                  <div className="flex gap-0.5 sm:gap-1 shrink-0">
                    {hud.mode !== 'practice' && (() => {
                      const roundsNeeded = Math.floor(hud.totalRounds / 2) + 1;
                      if (roundsNeeded > 6) {
                        return (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/50 text-amber-300 font-mono-num text-[10px] font-bold">
                            ★ {hud.p1.roundsWon}/{roundsNeeded}
                          </span>
                        );
                      }
                      return Array.from({ length: roundsNeeded }).map((_, i) => (
                        <span
                          key={i}
                          className={`rounded-full border border-amber-400 ${
                            compactHud ? 'w-1.5 h-1.5 sm:w-2 sm:h-2' : 'w-2.5 h-2.5'
                          } ${i < hud.p1.roundsWon ? 'bg-amber-400' : 'bg-transparent'}`}
                        />
                      ));
                    })()}
                  </div>
                </div>
                <span className="font-mono-num text-white shrink-0 ml-1">
                  {hud.p1.hp}/{hud.p1.maxHp}
                </span>
              </div>

              {/* P1 HP Bar with Delayed Damage Trail */}
              <div
                className={`relative bg-slate-900/90 border-slate-700 rounded skew-x-[-10deg] overflow-hidden ${
                  compactHud ? 'h-2.5 sm:h-3.5 border' : 'h-5 md:h-6 border-2'
                }`}
              >
                <div
                  className="absolute inset-y-0 left-0 bg-amber-400/75"
                  style={{ width: `${Math.max(0, (hud.p1.delayedHp / hud.p1.maxHp) * 100)}%` }}
                />
                <div
                  className="absolute inset-y-0 left-0 bg-gradient-to-r from-red-600 to-rose-400"
                  style={{ width: `${Math.max(0, (hud.p1.hp / hud.p1.maxHp) * 100)}%` }}
                />
              </div>

              {/* P1 Rage Bar + Buffs */}
              <div className="flex items-center gap-1.5">
                <div
                  className={`flex-1 bg-slate-900/90 border border-slate-700 rounded-sm overflow-hidden ${
                    compactHud ? 'h-1.5 sm:h-2' : 'h-2.5'
                  }`}
                >
                  <div
                    className={`h-full transition-all ${
                      hud.p1.rage >= 100 || hud.p1.isRageActive
                        ? 'bg-amber-400'
                        : 'bg-orange-500'
                    }`}
                    style={{ width: `${hud.p1.rage}%` }}
                  />
                </div>
                <span className={`font-mono-num font-bold text-amber-300 ${compactHud ? 'text-[9px] sm:text-[10px]' : 'text-[11px]'}`}>
                  {hud.p1.isRageActive
                    ? `RAGE ${hud.p1.rageRemaining.toFixed(1)}s`
                    : hud.p1.rage >= 100
                      ? compactHud
                        ? 'READY'
                        : `READY (${formatKeyCode(settings.p1Keys.rage)})`
                      : `${hud.p1.rage}%`}
                </span>
              </div>

              {/* P1 Buffs / Character Specials */}
              <div
                className={`flex flex-wrap gap-1 ${
                  compactHud ? 'text-[9px] sm:text-[10px] max-h-[34px] overflow-hidden' : 'text-[11px] gap-1.5'
                }`}
              >
                {hud.p1.buffs.map((b) => (
                  <span
                    key={b.id}
                    className="px-1.5 py-0.5 rounded bg-slate-900/85 border border-slate-700 font-medium"
                    style={{ color: b.color }}
                  >
                    {b.name} {b.remaining.toFixed(1)}s
                  </span>
                ))}
                {hud.p1.milkCharge > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-sky-950 border border-sky-400 text-sky-200 font-mono-num">
                    Beam: {Math.round((hud.p1.milkCharge / 2) * 100)}%
                  </span>
                )}
                {hud.p1.copiedSkillName && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-950 border border-amber-400 text-amber-200">
                    Copied: {hud.p1.copiedSkillName}
                  </span>
                )}
                {!hud.p1.copiedSkillName && hud.p1.copyReadySkills && hud.p1.copyReadySkills.length > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-emerald-950 border border-emerald-400 text-emerald-200">
                    Copy: {hud.p1.copyReadySkills.join(', ')}
                  </span>
                )}
                {hud.p1.adaptedSkillNames.length > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-yellow-950 border border-yellow-400 text-yellow-200">
                    Adapted: {hud.p1.adaptedSkillNames[0]}
                  </span>
                )}
                {hud.p1.id === 'binh_tubi' && (
                  <span
                    className={`px-1.5 py-0.5 rounded border font-mono-num font-bold ${
                      hud.p1.binhAnalyzeReady
                        ? 'bg-rose-950 border-rose-400 text-rose-200'
                        : 'bg-slate-900/90 border-cyan-500/60 text-cyan-200'
                    }`}
                  >
                    {hud.p1.binhAnalyzeReady
                      ? hud.p1.binhReflectedSkillName
                        ? `PHẢN: ${hud.p1.binhReflectedSkillName}`
                        : 'PHẢN CHIÊU (36/36)'
                      : `Phân tích: ${hud.p1.binhAnalyzeHits ?? 0}/36`}
                  </span>
                )}
              </div>
              {hud.teamRed && hud.teamRed.length > 1 && (
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {hud.teamRed.map((tm, ti) => {
                    const isMe = (hud.localFighterIndex ?? localFighterIdx) === tm.fighterIndex;
                    return (
                      <div
                        key={`r_${tm.fighterIndex ?? ti}`}
                        className={`px-1.5 py-0.5 rounded bg-slate-900/90 border text-[9px] font-mono-num min-w-[74px] ${
                          tm.hp <= 0
                            ? 'border-slate-800 opacity-45'
                            : isMe
                              ? 'border-amber-400/90'
                              : 'border-red-500/40'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 text-slate-200 truncate">
                          <span className="truncate font-semibold">
                            {tm.playerName || tm.name}
                            {isMe ? ' ★' : ''}
                          </span>
                          <span className={tm.hp <= 0 ? 'text-rose-400 font-bold' : 'text-slate-300'}>
                            {tm.hp <= 0 ? 'KO' : tm.hp}
                          </span>
                        </div>
                        <div className="h-1 bg-slate-800 rounded-full overflow-hidden mt-0.5">
                          <div
                            className="h-full bg-red-500"
                            style={{ width: `${Math.max(0, (tm.hp / Math.max(1, tm.maxHp)) * 100)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* CENTER SCOREBOARD, TIMER & WEATHER */}
            <div className="flex flex-col items-center gap-0.5 sm:gap-1 shrink-0">
              <div
                className={`bg-[#141824]/95 border-slate-700 rounded-lg text-center shadow-lg ${
                  compactHud
                    ? 'border px-2 py-0.5 min-w-[58px] sm:min-w-[74px]'
                    : 'border-2 px-3 py-1.5 min-w-[92px]'
                }`}
              >
                <div className={`uppercase tracking-wider ${hud.mode === 'practice' ? 'text-emerald-400 font-bold' : 'text-slate-400'} ${compactHud ? 'text-[8px] sm:text-[9px]' : 'text-[10px]'}`}>
                  {hud.mode === 'practice' ? 'LUYỆN TẬP' : `R${hud.currentRound}/${hud.totalRounds}`}
                </div>
                <div
                  className={`font-mono-num font-extrabold text-white leading-none my-0.5 ${
                    compactHud ? 'text-base sm:text-xl' : 'text-2xl md:text-3xl'
                  }`}
                >
                  {hud.timeRemaining < 0 ? '∞' : Math.ceil(hud.timeRemaining)}
                </div>
                {hud.mode === 'practice' ? (
                  <div className="pt-0.5 mt-0.5 border-t border-slate-700/80 text-[9px] sm:text-[10px] font-bold text-emerald-300">
                    COMBO LAB
                  </div>
                ) : (
                  <div
                    className={`flex items-center justify-center gap-1 pt-0.5 mt-0.5 border-t border-slate-700/80 font-mono-num font-extrabold leading-none ${
                      compactHud ? 'text-[11px] sm:text-xs' : 'text-sm md:text-base pt-1 mt-1 gap-1.5'
                    }`}
                  >
                    <span className="text-red-400">{hud.p1.roundsWon}</span>
                    <span className="text-slate-500 text-[10px]">-</span>
                    <span className="text-blue-400">{hud.p2.roundsWon}</span>
                  </div>
                )}
              </div>
              {hud.mode !== 'practice' && (
                <div
                  className={`flex items-center gap-1 rounded bg-slate-900/85 border border-slate-700 font-medium whitespace-nowrap ${
                    compactHud ? 'px-1.5 py-0 text-[9px]' : 'px-2 py-0.5 text-[10px]'
                  }`}
                >
                  <Cloud className={compactHud ? 'w-2.5 h-2.5' : 'w-3 h-3'} style={{ color: weatherMeta.color }} />
                  <span style={{ color: weatherMeta.color }}>{weatherMeta.name}</span>
                </div>
              )}
              {hud.mode === 'practice' && (
                <div className="pointer-events-auto flex items-center gap-1 flex-wrap justify-center">
                  <button
                    onClick={() => {
                      soundEngine.playSfx('click');
                      engineRef.current?.resetPracticeDummy();
                    }}
                    className="px-2 py-1 rounded bg-emerald-950/90 hover:bg-emerald-900 border border-emerald-500/60 text-emerald-200 text-[10px] font-bold flex items-center gap-1 whitespace-nowrap"
                    title="Đặt lại Dummy 4.000 HP về vị trí tập"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset Dummy
                  </button>
                  <button
                    onClick={() => {
                      soundEngine.playSfx('rage');
                      engineRef.current?.fillPracticeRage();
                    }}
                    className="px-2 py-1 rounded bg-amber-950/90 hover:bg-amber-900 border border-amber-500/60 text-amber-200 text-[10px] font-bold flex items-center gap-1 whitespace-nowrap"
                    title="Làm đầy 100% Nộ và hồi toàn bộ chiêu"
                  >
                    <Zap className="w-3 h-3" />
                    Max Nộ / 0 CD
                  </button>
                </div>
              )}
              {isOnline && (
                <div
                  className={`flex items-center gap-1 px-1.5 py-0.5 rounded border font-mono-num font-bold whitespace-nowrap ${
                    compactHud ? 'text-[9px]' : 'text-[10px] px-2'
                  } ${
                    onlineConn.connected
                      ? 'bg-emerald-950/85 border-emerald-500/40 text-emerald-300'
                      : 'bg-red-950/85 border-red-500/40 text-red-300'
                  }`}
                >
                  {onlineConn.connected ? (
                    <Wifi className="w-2.5 h-2.5" />
                  ) : (
                    <WifiOff className="w-2.5 h-2.5" />
                  )}
                  {onlineConn.connected
                    ? `${onlineConn.pingMs ?? '--'}ms`
                    : 'RECONNECTING'}
                </div>
              )}
              {isOnlineSpectator && (
                <div className="px-2 py-0.5 rounded bg-sky-950/90 border border-sky-400/70 text-[9px] sm:text-[10px] font-bold text-sky-200 whitespace-nowrap">
                  KHÁN GIẢ LIVE
                </div>
              )}
              {hud.mode === 'boss' && (
                <div className="px-1.5 py-0.5 rounded bg-orange-950/90 border border-orange-400/70 text-[9px] sm:text-[10px] font-bold text-orange-200 whitespace-nowrap">
                  BOSS · x2 HP/DMG
                </div>
              )}
              <div className="pointer-events-auto flex items-center gap-1 mt-0.5">
                <button
                  onClick={togglePause}
                  className={`rounded bg-slate-900/85 hover:bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center ${
                    compactHud ? 'w-7 h-7 sm:w-8 sm:h-8' : 'p-1.5'
                  }`}
                  title="Tạm dừng (ESC)"
                >
                  <Pause className={compactHud ? 'w-3.5 h-3.5' : 'w-3.5 h-3.5'} />
                </button>
                <button
                  onClick={() => setShowTouchControls((prev) => !prev)}
                  className={`rounded border transition-colors flex items-center justify-center ${
                    compactHud ? 'w-7 h-7 sm:w-8 sm:h-8' : 'p-1.5'
                  } ${
                    showTouchControls
                      ? 'bg-sky-500/25 border-sky-400 text-sky-300'
                      : 'bg-slate-900/85 hover:bg-slate-800 border-slate-700 text-slate-400'
                  }`}
                  title="Bật/Tắt nút bấm Mobile"
                >
                  <Gamepad2 className={compactHud ? 'w-3.5 h-3.5' : 'w-3.5 h-3.5'} />
                </button>
                {showTouchControls && !editingTouchLayout && (
                  <button
                    onClick={openTouchEditor}
                    className={`rounded border bg-slate-900/85 hover:bg-slate-800 border-amber-500/60 text-amber-300 transition-colors flex items-center justify-center ${
                      compactHud ? 'w-7 h-7 sm:w-8 sm:h-8' : 'p-1.5'
                    }`}
                    title="Tùy chỉnh vị trí & kích cỡ nút bấm"
                  >
                    <SlidersHorizontal className={compactHud ? 'w-3.5 h-3.5' : 'w-3.5 h-3.5'} />
                  </button>
                )}
                {showTouchControls && config.mode === 'local_1v1' && (
                  <button
                    onClick={() => setTouchPlayer((p) => (p === 0 ? 1 : 0))}
                    className={`px-2 h-7 sm:h-8 rounded border text-[10px] font-bold ${
                      touchPlayer === 0
                        ? 'bg-red-600/30 border-red-400 text-red-200'
                        : 'bg-blue-600/30 border-blue-400 text-blue-200'
                    }`}
                  >
                    {touchPlayer === 0 ? 'P1' : 'P2'}
                  </button>
                )}
              </div>
            </div>

            {/* PLAYER 2 BAR */}
            <div className={`${compactHud ? 'space-y-0.5 sm:space-y-1' : 'space-y-1.5'} min-w-0`}>
              <div className={`flex items-center justify-between font-bold ${compactHud ? 'text-[10px] sm:text-xs' : 'text-xs md:text-sm'}`}>
                <span className="font-mono-num text-white shrink-0 mr-1">
                  {hud.p2.hp}/{hud.p2.maxHp}
                </span>
                <div className="flex items-center gap-1.5 min-w-0">
                  <div className="flex gap-0.5 sm:gap-1 shrink-0">
                    {hud.mode !== 'practice' && (() => {
                      const roundsNeeded = Math.floor(hud.totalRounds / 2) + 1;
                      if (roundsNeeded > 6) {
                        return (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/50 text-amber-300 font-mono-num text-[10px] font-bold">
                            ★ {hud.p2.roundsWon}/{roundsNeeded}
                          </span>
                        );
                      }
                      return Array.from({ length: roundsNeeded }).map((_, i) => (
                        <span
                          key={i}
                          className={`rounded-full border border-amber-400 ${
                            compactHud ? 'w-1.5 h-1.5 sm:w-2 sm:h-2' : 'w-2.5 h-2.5'
                          } ${i < hud.p2.roundsWon ? 'bg-amber-400' : 'bg-transparent'}`}
                        />
                      ));
                    })()}
                  </div>
                  {hud.mode === 'boss' && (
                    <span className="px-1.5 py-0.5 rounded bg-orange-600/30 border border-orange-400/70 text-orange-300 text-[9px] sm:text-[10px] font-extrabold uppercase shrink-0">
                      BOSS
                    </span>
                  )}
                  {hud.mode === 'practice' && (
                    <span className="px-1.5 py-0.5 rounded bg-emerald-600/30 border border-emerald-400/70 text-emerald-300 text-[9px] sm:text-[10px] font-extrabold uppercase shrink-0">
                      DUMMY
                    </span>
                  )}
                  <span
                    className={`${
                      hud.mode === 'boss'
                        ? 'text-orange-300'
                        : hud.mode === 'practice'
                          ? 'text-emerald-300'
                          : 'text-blue-400'
                    } uppercase font-display tracking-wide truncate ${
                      compactHud ? 'text-xs sm:text-sm md:text-base' : 'text-base md:text-xl'
                    }`}
                  >
                    {onlineNames ? `${onlineNames.guestName} (${hud.p2.name})` : hud.p2.name}
                  </span>
                </div>
              </div>

              {/* P2 HP Bar (right-aligned drain) */}
              <div
                className={`relative bg-slate-900/90 border-slate-700 rounded skew-x-[10deg] overflow-hidden ${
                  compactHud ? 'h-2.5 sm:h-3.5 border' : 'h-5 md:h-6 border-2'
                }`}
              >
                <div
                  className="absolute inset-y-0 right-0 bg-amber-400/75"
                  style={{ width: `${Math.max(0, (hud.p2.delayedHp / hud.p2.maxHp) * 100)}%` }}
                />
                <div
                  className="absolute inset-y-0 right-0 bg-gradient-to-l from-blue-600 to-sky-400"
                  style={{ width: `${Math.max(0, (hud.p2.hp / hud.p2.maxHp) * 100)}%` }}
                />
              </div>

              {/* P2 Rage Bar */}
              <div className="flex items-center gap-1.5">
                <span className={`font-mono-num font-bold text-amber-300 ${compactHud ? 'text-[9px] sm:text-[10px]' : 'text-[11px]'}`}>
                  {hud.p2.isRageActive
                    ? `RAGE ${hud.p2.rageRemaining.toFixed(1)}s`
                    : hud.p2.rage >= 100
                      ? compactHud
                        ? 'READY'
                        : `READY (${formatKeyCode(settings.p2Keys.rage)})`
                      : `${hud.p2.rage}%`}
                </span>
                <div
                  className={`flex-1 bg-slate-900/90 border border-slate-700 rounded-sm overflow-hidden ${
                    compactHud ? 'h-1.5 sm:h-2' : 'h-2.5'
                  }`}
                >
                  <div
                    className={`h-full ml-auto transition-all ${
                      hud.p2.rage >= 100 || hud.p2.isRageActive
                        ? 'bg-amber-400'
                        : 'bg-orange-500'
                    }`}
                    style={{ width: `${hud.p2.rage}%` }}
                  />
                </div>
              </div>

              {/* P2 Buffs */}
              <div
                className={`flex flex-wrap justify-end gap-1 ${
                  compactHud ? 'text-[9px] sm:text-[10px] max-h-[34px] overflow-hidden' : 'text-[11px] gap-1.5'
                }`}
              >
                {hud.p2.buffs.map((b) => (
                  <span
                    key={b.id}
                    className="px-1.5 py-0.5 rounded bg-slate-900/85 border border-slate-700 font-medium"
                    style={{ color: b.color }}
                  >
                    {b.name} {b.remaining.toFixed(1)}s
                  </span>
                ))}
                {hud.p2.milkCharge > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-sky-950 border border-sky-400 text-sky-200 font-mono-num">
                    Beam: {Math.round((hud.p2.milkCharge / 2) * 100)}%
                  </span>
                )}
                {hud.p2.copiedSkillName && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-950 border border-amber-400 text-amber-200">
                    Copied: {hud.p2.copiedSkillName}
                  </span>
                )}
                {!hud.p2.copiedSkillName && hud.p2.copyReadySkills && hud.p2.copyReadySkills.length > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-emerald-950 border border-emerald-400 text-emerald-200">
                    Copy: {hud.p2.copyReadySkills.join(', ')}
                  </span>
                )}
                {hud.p2.adaptedSkillNames.length > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-yellow-950 border border-yellow-400 text-yellow-200">
                    Adapted: {hud.p2.adaptedSkillNames[0]}
                  </span>
                )}
                {hud.p2.id === 'binh_tubi' && (
                  <span
                    className={`px-1.5 py-0.5 rounded border font-mono-num font-bold ${
                      hud.p2.binhAnalyzeReady
                        ? 'bg-rose-950 border-rose-400 text-rose-200'
                        : 'bg-slate-900/90 border-cyan-500/60 text-cyan-200'
                    }`}
                  >
                    {hud.p2.binhAnalyzeReady
                      ? hud.p2.binhReflectedSkillName
                        ? `PHẢN: ${hud.p2.binhReflectedSkillName}`
                        : 'PHẢN CHIÊU (36/36)'
                      : `Phân tích: ${hud.p2.binhAnalyzeHits ?? 0}/36`}
                  </span>
                )}
              </div>
              {hud.teamBlue && hud.teamBlue.length > 1 && (
                <div className="flex flex-wrap justify-end gap-1 pt-0.5">
                  {hud.teamBlue.map((tm, ti) => {
                    const isMe = (hud.localFighterIndex ?? localFighterIdx) === tm.fighterIndex;
                    return (
                      <div
                        key={`b_${tm.fighterIndex ?? ti}`}
                        className={`px-1.5 py-0.5 rounded bg-slate-900/90 border text-[9px] font-mono-num min-w-[74px] ${
                          tm.hp <= 0
                            ? 'border-slate-800 opacity-45'
                            : isMe
                              ? 'border-amber-400/90'
                              : 'border-blue-500/40'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 text-slate-200 truncate">
                          <span className="truncate font-semibold">
                            {tm.playerName || tm.name}
                            {isMe ? ' ★' : ''}
                          </span>
                          <span className={tm.hp <= 0 ? 'text-rose-400 font-bold' : 'text-slate-300'}>
                            {tm.hp <= 0 ? 'KO' : tm.hp}
                          </span>
                        </div>
                        <div className="h-1 bg-slate-800 rounded-full overflow-hidden mt-0.5">
                          <div
                            className="h-full bg-blue-500 ml-auto"
                            style={{ width: `${Math.max(0, (tm.hp / Math.max(1, tm.maxHp)) * 100)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Combo Counters */}
          <div className={`flex justify-between px-1 ${compactHud ? 'pt-1' : 'pt-4 px-2'}`}>
            <div>
              {hud.p1.comboCount >= 2 && (
                <div className={`bg-red-950/80 border border-red-500/60 rounded-lg inline-block ${compactHud ? 'px-2 py-0.5' : 'px-3 py-1.5'}`}>
                  <div className={`font-display font-extrabold italic text-amber-300 leading-none ${compactHud ? 'text-lg sm:text-xl' : 'text-3xl'}`}>
                    {hud.p1.comboCount} HITS!
                  </div>
                  <div className={`font-mono-num text-slate-200 ${compactHud ? 'text-[9px]' : 'text-[11px]'}`}>
                    {hud.p1.comboMultiplier}x
                  </div>
                </div>
              )}
            </div>
            <div>
              {hud.p2.comboCount >= 2 && (
                <div className={`bg-blue-950/80 border border-blue-500/60 rounded-lg inline-block text-right ${compactHud ? 'px-2 py-0.5' : 'px-3 py-1.5'}`}>
                  <div className={`font-display font-extrabold italic text-amber-300 leading-none ${compactHud ? 'text-lg sm:text-xl' : 'text-3xl'}`}>
                    {hud.p2.comboCount} HITS!
                  </div>
                  <div className={`font-mono-num text-slate-200 ${compactHud ? 'text-[9px]' : 'text-[11px]'}`}>
                    {hud.p2.comboMultiplier}x
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Center Round / KO Banner */}
      {hud?.roundBanner && (
        <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center px-4">
          <div className="font-display text-5xl sm:text-7xl md:text-9xl font-extrabold italic uppercase tracking-wider text-amber-400 drop-shadow-[0_6px_24px_rgba(0,0,0,0.9)] text-center">
            {hud.roundBanner}
          </div>
        </div>
      )}

      {/* Bottom Skill Cooldown Bars (Desktop mode) */}
      {hud && !showTouchControls && !isOnlineSpectator && (
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 p-3 md:p-4 max-w-7xl mx-auto flex items-end justify-between gap-4">
          {isOnline && localOnlineHud ? (
            <div className="flex items-center gap-2">
              {localDef.skills.map((sk, idx) => {
                const locked =
                  Boolean(localOnlineHud.skillsLocked?.[idx]) ||
                  (idx === 1 && Boolean(localOnlineHud.copyLockedThisRound));
                const cd = localOnlineHud.skillCooldowns[idx];
                const keyLabel = formatKeyCode(
                  idx === 0
                    ? settings.p1Keys.skill1
                    : idx === 1
                      ? settings.p1Keys.skill2
                      : settings.p1Keys.skill3
                );
                return (
                  <div
                    key={sk.id}
                    className={`relative w-20 md:w-24 p-2 rounded-lg border bg-[#141824]/90 ${
                      locked
                        ? 'border-rose-500/50 opacity-60'
                        : cd > 0
                          ? 'border-slate-800 opacity-70'
                          : localTeam === 0
                            ? 'border-red-500/60'
                            : 'border-blue-500/60'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[10px] font-mono-num text-slate-400">
                      <span className="font-bold text-white">{keyLabel}</span>
                      <span className={locked ? 'text-rose-400 font-bold' : ''}>
                        {locked ? 'LOCKED' : cd > 0 ? `${cd.toFixed(1)}s` : 'READY'}
                      </span>
                    </div>
                    <div className="text-[11px] font-semibold text-white truncate mt-0.5">
                      {localOnlineHud.isRageActive && sk.rageName ? sk.rageName : sk.name}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <>
              {/* P1 Skills */}
              <div className="flex items-center gap-2">
                {p1Def.skills.map((sk, idx) => {
                  const locked = Boolean(hud.p1.skillsLocked?.[idx]) || (idx === 1 && Boolean(hud.p1.copyLockedThisRound));
                  const cd = hud.p1.skillCooldowns[idx];
                  const keyLabel = formatKeyCode(
                    idx === 0
                      ? settings.p1Keys.skill1
                      : idx === 1
                        ? settings.p1Keys.skill2
                        : settings.p1Keys.skill3
                  );
                  return (
                    <div
                      key={sk.id}
                      className={`relative w-20 md:w-24 p-2 rounded-lg border bg-[#141824]/90 ${
                        locked
                          ? 'border-rose-500/50 opacity-60'
                          : cd > 0
                            ? 'border-slate-800 opacity-70'
                            : 'border-red-500/60'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[10px] font-mono-num text-slate-400">
                        <span className="font-bold text-white">{keyLabel}</span>
                        <span className={locked ? 'text-rose-400 font-bold' : ''}>
                          {locked ? 'LOCKED' : cd > 0 ? `${cd.toFixed(1)}s` : 'READY'}
                        </span>
                      </div>
                      <div className="text-[11px] font-semibold text-white truncate mt-0.5">
                        {hud.p1.isRageActive && sk.rageName ? sk.rageName : sk.name}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* P2 Skills */}
              <div className="flex items-center gap-2">
                {p2Def.skills.map((sk, idx) => {
                  const locked = Boolean(hud.p2.skillsLocked?.[idx]) || (idx === 1 && Boolean(hud.p2.copyLockedThisRound));
                  const cd = hud.p2.skillCooldowns[idx];
                  const keyLabel = formatKeyCode(
                    idx === 0
                      ? settings.p2Keys.skill1
                      : idx === 1
                        ? settings.p2Keys.skill2
                        : settings.p2Keys.skill3
                  );
                  return (
                    <div
                      key={sk.id}
                      className={`relative w-20 md:w-24 p-2 rounded-lg border bg-[#141824]/90 ${
                        locked
                          ? 'border-rose-500/50 opacity-60'
                          : cd > 0
                            ? 'border-slate-800 opacity-70'
                            : 'border-blue-500/60'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[10px] font-mono-num text-slate-400">
                        <span className="font-bold text-white">{keyLabel}</span>
                        <span className={locked ? 'text-rose-400 font-bold' : ''}>
                          {locked ? 'LOCKED' : cd > 0 ? `${cd.toFixed(1)}s` : 'READY'}
                        </span>
                      </div>
                      <div className="text-[11px] font-semibold text-white truncate mt-0.5">
                        {hud.p2.isRageActive && sk.rageName ? sk.rageName : sk.name}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* Mobile Touch Controls (Customizable Joystick / Arrows + Ergonomic Arc Buttons) */}
      {hud && activeTouchHud && showTouchControls && !isOnlineSpectator && !paused && !matchResult && (
        <MobileTouchControls
          touchSettings={settings.touchControls}
          activeTouchDef={activeTouchDef}
          activeTouchHud={activeTouchHud}
          rageEnabled={config.rageEnabled}
          editing={editingTouchLayout}
          onVirtualInput={sendVirtual}
          onChangeTouchSettings={handleTouchSettingsChange}
          onFinishEditing={closeTouchEditor}
        />
      )}

      {/* Online Reconnect / Disconnect Alerts */}
      {isOnline && netAlert && !matchResult && (
        <div className="fixed inset-x-0 top-28 z-40 flex justify-center px-4">
          <div
            className={`max-w-md w-full rounded-xl border px-4 py-3 shadow-2xl text-center space-y-2.5 ${
              netAlert.fatal
                ? 'bg-[#141824]/95 border-red-500 text-red-200'
                : 'bg-[#141824]/95 border-amber-500 text-amber-200'
            }`}
          >
            <div className="text-sm font-semibold">{netAlert.text}</div>
            {netAlert.fatal && (
              <button
                onClick={() => {
                  onOnlineLeave?.();
                }}
                className="px-5 py-2 bg-red-600 hover:bg-red-500 text-white text-xs font-bold uppercase rounded-lg"
              >
                Quay lại sảnh
              </button>
            )}
          </div>
        </div>
      )}

      {/* Pause Modal */}
      {paused && !matchResult && (
        <div className="fixed inset-0 z-30 bg-black/75 flex items-center justify-center p-3 sm:p-4">
          <div className="bg-[#141824] border border-slate-700 rounded-xl p-5 sm:p-6 w-full max-w-sm max-h-[92dvh] overflow-y-auto space-y-4 text-center">
            <h2 className="font-display text-3xl sm:text-4xl font-extrabold uppercase text-white">
              {isOnline ? 'Online Match' : 'Paused'}
            </h2>
            <div className="space-y-2.5">
              <button
                onClick={togglePause}
                className="w-full py-3 min-h-[44px] bg-red-600 hover:bg-red-500 text-white font-semibold rounded-lg flex items-center justify-center gap-2"
              >
                <Play className="w-4 h-4" />
                Tiếp tục trận đấu
              </button>
              <button
                onClick={openTouchEditor}
                className="w-full py-3 min-h-[44px] bg-sky-600/25 hover:bg-sky-600/35 border border-sky-500/50 text-sky-200 font-semibold rounded-lg flex items-center justify-center gap-2"
              >
                <SlidersHorizontal className="w-4 h-4" />
                Chỉnh nút Mobile (Joystick / Vị trí)
              </button>
              {!isOnline && (
                <button
                  onClick={() => {
                    soundEngine.playSfx('click');
                    setRematchCounter((c) => c + 1);
                  }}
                  className="w-full py-3 min-h-[44px] bg-slate-800 hover:bg-slate-700 text-white font-semibold rounded-lg flex items-center justify-center gap-2"
                >
                  <RotateCcw className="w-4 h-4" />
                  Đấu lại từ đầu
                </button>
              )}
              <button
                onClick={() => {
                  soundEngine.playSfx('click');
                  if (isOnline && onOnlineLeave) {
                    onOnlineLeave();
                  } else {
                    onExitMenu();
                  }
                }}
                className="w-full py-3 min-h-[44px] bg-[#0F131F] hover:bg-slate-800 border border-slate-700 text-slate-300 font-semibold rounded-lg flex items-center justify-center gap-2"
              >
                <Home className="w-4 h-4" />
                {isOnline ? (isOnlineHost ? 'Đóng phòng & Thoát' : 'Rời phòng đấu') : 'Thoát về Menu'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Post-Match Victory / Defeat Summary Modal */}
      {matchResult && (
        <div className="fixed inset-0 z-30 bg-black/80 flex items-center justify-center p-3 sm:p-4">
          <div className="bg-[#141824] border border-slate-700 rounded-2xl p-4 sm:p-6 md:p-8 w-full max-w-2xl max-h-[92dvh] overflow-y-auto space-y-4 sm:space-y-6">
            <div className="text-center space-y-1">
              <div className="text-xs uppercase tracking-widest text-slate-400">
                Match Completed · {matchResult.durationSeconds}s
              </div>
              <h2
                className={`font-display text-4xl sm:text-5xl md:text-6xl font-extrabold italic uppercase ${
                  isOnlineSpectator
                    ? 'text-amber-400'
                    : (matchResult.winnerTeam ?? (matchResult.winner === 'p1' ? 0 : matchResult.winner === 'p2' ? 1 : 'draw')) === localTeam
                      ? 'text-amber-400'
                      : (matchResult.winner === 'draw' || matchResult.winnerTeam === 'draw')
                        ? 'text-slate-200'
                        : 'text-red-400'
                }`}
              >
                {isOnlineSpectator
                  ? matchResult.winner === 'p1'
                    ? `${onlineNames?.hostName || 'PLAYER 1'} WINS!`
                    : matchResult.winner === 'p2'
                      ? `${onlineNames?.guestName || 'PLAYER 2'} WINS!`
                      : 'DRAW!'
                  : isOnline
                    ? (matchResult.winnerTeam ?? (matchResult.winner === 'p1' ? 0 : matchResult.winner === 'p2' ? 1 : 'draw')) === localTeam
                      ? 'VICTORY!'
                      : (matchResult.winner === 'draw' || matchResult.winnerTeam === 'draw')
                        ? 'DRAW!'
                        : 'DEFEAT!'
                    : matchResult.mode !== 'local_1v1'
                      ? matchResult.winner === 'p1'
                        ? 'VICTORY!'
                        : matchResult.winner === 'p2'
                          ? 'DEFEAT!'
                          : 'DRAW!'
                      : matchResult.winner === 'p1'
                        ? 'PLAYER 1 WINS!'
                        : matchResult.winner === 'p2'
                          ? 'PLAYER 2 WINS!'
                          : 'DRAW!'}
              </h2>
              <div className="font-mono-num text-sm text-slate-300">
                Tỉ số Round: {matchResult.p1Rounds} — {matchResult.p2Rounds}
              </div>
              {matchResult.teamRedNames && matchResult.teamRedNames.length > 1 && (
                <div className="text-[11px] text-slate-400">
                  <span className="text-red-400 font-semibold">{matchResult.teamRedNames.join(', ')}</span>
                  {' vs '}
                  <span className="text-blue-400 font-semibold">{matchResult.teamBlueNames?.join(', ')}</span>
                </div>
              )}
            </div>

            {/* Stats Comparison */}
            <div className="grid grid-cols-3 gap-2 bg-[#0F131F] border border-slate-800 rounded-xl p-4 text-center text-xs">
              <div className="font-bold text-red-400 text-sm">
                {matchResult.teamRedNames && matchResult.teamRedNames.length > 1 ? 'Đội Đỏ' : p1Def.name}
              </div>
              <div className="text-slate-500 font-semibold">THỐNG KÊ</div>
              <div className="font-bold text-blue-400 text-sm">
                {matchResult.teamBlueNames && matchResult.teamBlueNames.length > 1 ? 'Đội Xanh' : p2Def.name}
              </div>

              <div className="font-mono-num text-white font-semibold">{matchResult.p1Stats.damageDealt}</div>
              <div className="text-slate-400">Sát thương gây ra</div>
              <div className="font-mono-num text-white font-semibold">{matchResult.p2Stats.damageDealt}</div>

              <div className="font-mono-num text-white font-semibold">{matchResult.p1Stats.maxCombo}</div>
              <div className="text-slate-400">Combo cao nhất</div>
              <div className="font-mono-num text-white font-semibold">{matchResult.p2Stats.maxCombo}</div>

              <div className="font-mono-num text-white font-semibold">{matchResult.p1Stats.critsLanded}</div>
              <div className="text-slate-400">Đòn Chí mạng</div>
              <div className="font-mono-num text-white font-semibold">{matchResult.p2Stats.critsLanded}</div>

              <div className="font-mono-num text-white font-semibold">{matchResult.p1Stats.kills}</div>
              <div className="text-slate-400">Số lần hạ gục</div>
              <div className="font-mono-num text-white font-semibold">{matchResult.p2Stats.kills}</div>
            </div>

            {/* Coins Breakdown */}
            <div className="bg-[#0F131F] border border-slate-800 rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between text-sm font-bold text-amber-300">
                <span className="flex items-center gap-2">
                  <Coins className="w-4 h-4 text-amber-400" />
                  Phần thưởng nhận được
                </span>
                <span className="font-mono-num">+{matchResult.coinsEarned} Coins</span>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">
                {matchResult.coinBreakdown.map((b, i) => (
                  <span key={i}>
                    {b.label}: <strong className="text-slate-200">+{b.amount}</strong>
                  </span>
                ))}
              </div>
              {matchResult.unlockedAchievements.length > 0 && (
                <div className="pt-1 flex items-center gap-1.5 text-xs text-emerald-400 font-semibold">
                  <Flame className="w-3.5 h-3.5" />
                  Mở khóa {matchResult.unlockedAchievements.length} thành tích mới!
                </div>
              )}
            </div>

            {matchResult.highlights && matchResult.highlights.length > 0 && (
              <button
                onClick={() => {
                  soundEngine.playSfx('click');
                  setShowHighlightModal(true);
                }}
                className="w-full py-3 px-4 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-display text-xl font-extrabold uppercase rounded-xl flex items-center justify-center gap-2.5 shadow-lg shadow-amber-500/20 transition-all"
              >
                <Film className="w-5 h-5" />
                Xem Trực Tiếp Best Combo ({matchResult.highlights[0].peakHits} Hits · {matchResult.highlights[0].totalDamage} DMG)
              </button>
            )}

            <div className="flex flex-wrap gap-3">
              {isOnline ? (
                <>
                  {isOnlineHost ? (
                    <button
                      onClick={() => {
                        soundEngine.playSfx('click');
                        onlineClient.returnToLobby();
                        onOnlineReturnLobby?.();
                      }}
                      className="flex-1 py-3 bg-red-600 hover:bg-red-500 text-white font-display text-xl font-bold uppercase rounded-lg flex items-center justify-center gap-2"
                    >
                      <RotateCcw className="w-4 h-4" />
                      Quay lại Phòng Chờ
                    </button>
                  ) : (
                    <div className="flex-1 py-3 px-4 bg-[#0F131F] border border-slate-700 text-amber-300 text-sm font-semibold rounded-lg flex items-center justify-center">
                      Đang chờ Host quay lại phòng chờ...
                    </div>
                  )}
                  <button
                    onClick={() => {
                      soundEngine.playSfx('click');
                      onOnlineLeave?.();
                    }}
                    className="flex-1 py-3 bg-slate-800 hover:bg-slate-700 text-white font-display text-xl font-bold uppercase rounded-lg flex items-center justify-center gap-2"
                  >
                    <Home className="w-4 h-4" />
                    {isOnlineHost ? 'Đóng Phòng' : 'Rời Phòng'}
                  </button>
                </>
              ) : (
                <>
                  <button
                    onClick={() => {
                      soundEngine.playSfx('click');
                      setRematchCounter((c) => c + 1);
                    }}
                    className="flex-1 py-3 bg-red-600 hover:bg-red-500 text-white font-display text-xl font-bold uppercase rounded-lg flex items-center justify-center gap-2"
                  >
                    <RotateCcw className="w-4 h-4" />
                    Rematch
                  </button>
                  <button
                    onClick={() => {
                      soundEngine.playSfx('click');
                      onExitMenu();
                    }}
                    className="flex-1 py-3 bg-slate-800 hover:bg-slate-700 text-white font-display text-xl font-bold uppercase rounded-lg flex items-center justify-center gap-2"
                  >
                    <Home className="w-4 h-4" />
                    Back to Menu
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {showHighlightModal && matchResult?.highlights && matchResult.highlights.length > 0 && (
        <ComboHighlightModal
          clips={matchResult.highlights}
          graphicsQuality={settings.graphicsQuality}
          onClose={() => setShowHighlightModal(false)}
        />
      )}
    </div>
  );
};
