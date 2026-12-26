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
  MessageSquare,
  Send,
  X,
  AlertTriangle,
  Shield,
  Skull,
  Timer,
  Crown,
  Crosshair,
  Star,
  ChevronUp,
  ChevronDown,
} from './CanvasGlyph';
import { GameEngine } from '../game/engine';
import { getCharacterById } from '../game/characters';
import { getCosmeticById } from '../game/cosmetics';
import { RAID_BOSS_ID, RAID_BOSS_PHASE_SKILLS } from '../game/raidBoss';
import { getBossAttemptsLeft } from '../game/bossDaily';
import {
  getBossLossRankPoints,
  getBossWinRankPoints,
  getBotLossRankPoints,
  getBotWinRankPoints,
} from '../game/ranks';
import { formatKeyCode } from '../game/storage';
import { WEATHER_CATALOG } from '../game/weather';
import { soundEngine } from '../game/audio';
import { MobileTouchControls } from './MobileTouchControls';
import { ComboHighlightModal } from './ComboHighlightModal';
import { CanvasCharacterPreview } from './CanvasCharacterPreview';
import { PracticeTutorialHud } from './PracticeTutorialHud';
import {
  onlineClient,
  OnlineConnectionSnapshot,
  PeerDisconnectNotice,
  PeerLeftNotice,
  RoomClosedNotice,
} from '../game/onlineClient';
import { socialClient } from '../game/socialClient';
import { decodeSnapshotBinary } from '../game/systems/netCodec';
import type { TowerBattleResumeSnapshot } from '../game/tower';
import {
  EMOTE_PALETTE,
  QUICK_CHAT_PHRASES,
  OnlineEmoteEvent,
  getSuggestedEmotes,
  recordEmoteUsage,
} from '../game/quickChat';
import { computeNearestGoals } from '../game/goalTracker';
import {
  ControlAction,
  GameSettings,
  HudSnapshot,
  MatchConfig,
  MatchResult,
  NetBattleMetaPacket,
  NetBattleSnapshot,
  OnlineChatMessage,
  SaveData,
  TouchControlsSettings,
  TrainingDummyBehavior,
  TrainingOptions,
} from '../game/types';

interface BattleArenaProps {
  config: MatchConfig;
  settings: GameSettings;
  saveData: SaveData;
  onlineNames?: { hostName: string; guestName: string };
  towerResumeSnapshot?: TowerBattleResumeSnapshot | null;
  towerResumeRun?: TowerBattleResumeSnapshot['run'] | null;
  onTowerSaveResume?: (snap: TowerBattleResumeSnapshot) => void;
  onFinishSave: (result: MatchResult) => void;
  onUpdateSettings: (next: GameSettings) => void;
  onSpendCoin: (amount: number) => void;
  onConsumeBossAttempt?: () => void;
  onOnlineReturnLobby?: () => void;
  onOnlineLeave?: () => void;
  onTutorialComplete?: (rewardCoins: number) => void;
  onExitMenu: (savedTowerMidMatch?: boolean) => void;
}

export const BattleArena: React.FC<BattleArenaProps> = ({
  config,
  settings,
  saveData,
  onlineNames,
  towerResumeSnapshot,
  towerResumeRun,
  onTowerSaveResume,
  onFinishSave,
  onUpdateSettings,
  onSpendCoin,
  onConsumeBossAttempt,
  onOnlineReturnLobby,
  onOnlineLeave,
  onTutorialComplete,
  onExitMenu,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const matchEndedRef = useRef(false);

  const isOnlineHost = config.mode === 'online_host';
  const isOnlineGuest = config.mode === 'online_guest';
  const isOnlineSpectator = config.mode === 'online_spectator';
  const isOnlinePlayer = isOnlineHost || isOnlineGuest;
  const isOnline = isOnlinePlayer || isOnlineSpectator;

  // Boss solo: mỗi lần đấu lại cũng tính 1 lượt trong giới hạn mỗi ngày.
  const isSoloBoss = config.mode === 'boss';
  const isSoloVerifiedMode = config.mode === 'vs_bot' || config.mode === 'boss';
  const matchTokenRef = useRef<string | undefined>(config.matchToken);
  useEffect(() => {
    matchTokenRef.current = config.matchToken;
  }, [config.matchToken]);
  const bossRematchBlocked = isSoloBoss && getBossAttemptsLeft(saveData.bossDaily) <= 0;
  const requestRematch = () => {
    if (bossRematchBlocked) return;
    if (isSoloBoss) onConsumeBossAttempt?.();
    if (isSoloVerifiedMode && socialClient.getState().user) {
      void (async () => {
        try {
          const res = await Promise.race([
            socialClient.issueMatchToken(),
            new Promise<{ ok: false }>((resolve) => setTimeout(() => resolve({ ok: false }), 2000)),
          ]);
          if ('matchToken' in res && res.ok && res.matchToken) {
            matchTokenRef.current = res.matchToken;
          }
        } catch {
          // Keep proceeding with rematch even if token request fails
        }
        setRematchCounter((c) => c + 1);
      })();
      return;
    }
    setRematchCounter((c) => c + 1);
  };

  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [paused, setPaused] = useState(false);
  const [botRageIntroOpen, setBotRageIntroOpen] = useState(
    Boolean(config.mode === 'vs_bot' && config.botRageActive)
  );
  const [matchResult, setMatchResult] = useState<MatchResult | null>(null);
  const [showHighlightModal, setShowHighlightModal] = useState(false);
  const [rematchCounter, setRematchCounter] = useState(0);
  const [onlineConn, setOnlineConn] = useState<OnlineConnectionSnapshot>(() =>
    onlineClient.getState()
  );
  const [netAlert, setNetAlert] = useState<{ fatal: boolean; text: string } | null>(null);
  const [fps, setFps] = useState<number>(60);
  const [chatOpen, setChatOpen] = useState(false);
  const [showPingModal, setShowPingModal] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [unreadChat, setUnreadChat] = useState(0);
  const [liveChatToasts, setLiveChatToasts] = useState<OnlineChatMessage[]>([]);
  const [emoteOpen, setEmoteOpen] = useState(false);
  const [suggestedEmotes, setSuggestedEmotes] = useState<string[]>(() => getSuggestedEmotes(5));
  const [floatingEmotes, setFloatingEmotes] = useState<OnlineEmoteEvent[]>([]);
  const emoteTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const graphicsQualityRef = useRef(settings.graphicsQuality);
  graphicsQualityRef.current = settings.graphicsQuality;
  const chatOpenRef = useRef(false);
  chatOpenRef.current = chatOpen;
  const pausedRef = useRef(false);
  pausedRef.current = paused;
  const matchResultRef = useRef<MatchResult | null>(null);
  matchResultRef.current = matchResult;
  const editingTouchRef = useRef(false);
  const chatInputRef = useRef<HTMLInputElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const lastSeenChatIdRef = useRef<string | null>(
    onlineClient.getState().chatMessages.slice(-1)[0]?.id ?? null
  );
  const toastTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const [practiceToolsOpen, setPracticeToolsOpen] = useState<boolean | null>(null);
  const [trainingOpts, setTrainingOpts] = useState<TrainingOptions>({
    showHitboxes: false,
    showFrameData: true,
    dummyBehavior: 'idle',
    autoRegenHp: true,
    infiniteRage: false,
    noCooldowns: false,
  });
  const [finisherCooldown, setFinisherCooldown] = useState(false);
  const [finisherNotice, setFinisherNotice] = useState<string | null>(null);
  const updateTrainingOpt = (patch: Partial<TrainingOptions>) => {
    setTrainingOpts((prev) => {
      const next = { ...prev, ...patch };
      engineRef.current?.setTrainingOptions(patch);
      return next;
    });
  };
  const triggerMyFinisher = () => {
    if (finisherCooldown) return;
    const fxId = saveData.equippedVictoryEffect || 'victory_gold_fireworks';
    onlineClient.triggerFinisher(fxId);
    engineRef.current?.triggerOnlineFinisherById(fxId);
    setFinisherCooldown(true);
    setTimeout(() => setFinisherCooldown(false), 2600);
  };
  const centerHudRef = useRef<HTMLDivElement | null>(null);
  const centerHudFadedRef = useRef(false);
  const [centerHudFaded, setCenterHudFaded] = useState(false);
  const raidHudRef = useRef<HTMLDivElement | null>(null);
  const raidHudFadedRef = useRef(false);
  const [raidHudFaded, setRaidHudFaded] = useState(false);
  const [showTouchControls, setShowTouchControls] = useState<boolean>(() =>
    typeof window !== 'undefined' &&
    ('ontouchstart' in window || navigator.maxTouchPoints > 0 || window.innerWidth < 1024)
  );
  const [editingTouchLayout, setEditingTouchLayout] = useState(false);
  editingTouchRef.current = editingTouchLayout;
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
      const scale = graphicsQualityRef.current === 'potato' ? 0.65 : 1;
      canvas.width = Math.max(320, Math.round(vw * scale));
      canvas.height = Math.max(240, Math.round(vh * scale));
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
        isSoloVerifiedMode ? { ...config, matchToken: matchTokenRef.current } : config,
        settings,
        saveData,
        (snapshot) => setHud(snapshot),
        (result) => {
          matchEndedRef.current = true;
          let finalResult =
            isSoloVerifiedMode && matchTokenRef.current && !result.matchToken
              ? { ...result, matchToken: matchTokenRef.current }
              : result;
          if (socialClient.getState().events.x2CoinBoost && finalResult.coinsEarned > 0) {
            finalResult = {
              ...finalResult,
              coinsEarned: finalResult.coinsEarned * 2,
              coinBreakdown: [
                ...finalResult.coinBreakdown,
                { label: 'Sự kiện x2 Coin Boost', amount: finalResult.coinsEarned },
              ],
            };
          }
          if (
            (saveData.activeBoosts?.coinUntil || 0) > Date.now() &&
            finalResult.coinsEarned > 0
          ) {
            const bonus = Math.max(1, Math.round(finalResult.coinsEarned * 0.25));
            finalResult = {
              ...finalResult,
              coinsEarned: finalResult.coinsEarned + bonus,
              coinBreakdown: [
                ...finalResult.coinBreakdown,
                { label: 'Boost Coin (+25%)', amount: bonus },
              ],
            };
          }
          const endWinTeam =
            finalResult.winnerTeam ??
            (finalResult.winner === 'p1' ? 0 : finalResult.winner === 'p2' ? 1 : 'draw');
          if (endWinTeam === localTeam && config.p1VictoryEffect) {
            const vCos = getCosmeticById(config.p1VictoryEffect);
            if (vCos?.victoryKind === 'blue_lightning') {
              soundEngine.playFinisherSfx('blue_lightning');
            }
          }
          setMatchResult(finalResult);
          onFinishSave(finalResult);
        },
        onSpendCoin
      );
      engineRef.current = engine;
      if (towerResumeSnapshot && rematchCounter === 0) {
        engine.applyTowerResumeSnapshot(towerResumeSnapshot);
      }
      engine.setCompactMobileView(showTouchControls);
      soundEngine.playMusic(
        config.mode === 'boss' || config.onlineVariant === 'raid_boss' ? 'boss' : 'battle'
      );
      engine.start();
      if (config.mode === 'vs_bot' && config.botRageActive && rematchCounter === 0) {
        engine.setPaused(true);
        setBotRageIntroOpen(true);
        soundEngine.playSfx('rage');
      }
    } catch {
      onExitMenu();
      return () => {
        window.removeEventListener('resize', resize);
      };
    }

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

      const cachedSnap = onlineClient.getLastSnapshot();
      if (
        cachedSnap &&
        !cachedSnap.isMatchOver &&
        cachedSnap.fighters.some((f) => f.hp > 0)
      ) {
        engine.applyNetSnapshot(cachedSnap);
      }

      unsubs.push(
        onlineClient.onEvent<unknown>('battle:bin', (raw) => {
          const snap = decodeSnapshotBinary(raw);
          if (snap) engine?.applyNetSnapshot(snap);
        })
      );
      unsubs.push(
        onlineClient.onEvent<NetBattleSnapshot>('battle:snapshot', (snap) => {
          engine?.applyNetSnapshot(snap);
        })
      );
      unsubs.push(
        onlineClient.onEvent<NetBattleMetaPacket>('battle:meta', (meta) => {
          engine?.applyNetMeta(meta);
        })
      );
      unsubs.push(
        onlineClient.onEvent<MatchResult>('battle:match_over', (res) => {
          engine?.applyAuthoritativeMatchResult(res);
        })
      );
      unsubs.push(
        onlineClient.onEvent<{
          memberId: string;
          name: string;
          team: number;
          victoryEffectId: string;
        }>('battle:finisher', (ev) => {
          engine?.triggerOnlineFinisherById(ev.victoryEffectId);
          setFinisherNotice(`${ev.name} kích hoạt kết liễu!`);
          setTimeout(() => setFinisherNotice(null), 2600);
        })
      );

      if (isOnlinePlayer) {
        engine.setLocalRttMs(onlineClient.getState().pingMs);
        engine.setOnLocalInputTick((nextSeq, actions, doubleTapDashDir, isHeartbeat) => {
          if (!engine || matchEndedRef.current) return;
          engine.setLocalRttMs(onlineClient.getState().pingMs);
          onlineClient.sendInput({
            seq: nextSeq,
            actions,
            doubleTapDashDir,
            fighterIndex: config.localPlayerIndex,
            isHeartbeat,
          });
        });
      }
    }

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as { tagName?: string; isContentEditable?: boolean } | null;
      const active = (typeof document !== 'undefined' ? document.activeElement : null) as
        | { tagName?: string; isContentEditable?: boolean }
        | null;
      const isTyping =
        Boolean(target?.isContentEditable || active?.isContentEditable) ||
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName?.toUpperCase() || '') ||
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(active?.tagName?.toUpperCase() || '');

      if (isTyping) {
        if (e.code === 'Escape' && isOnline && chatOpenRef.current) {
          e.preventDefault();
          chatInputRef.current?.blur();
          setChatOpen(false);
        }
        return;
      }

      if (e.code === 'Escape' && engine) {
        if (isOnline && chatOpenRef.current) {
          e.preventDefault();
          setChatOpen(false);
          return;
        }
        setPaused((prev) => {
          const next = !prev;
          if (!isOnline) {
            engine.setPaused(next);
          }
          return next;
        });
      } else if (
        isOnline &&
        e.code === 'KeyT' &&
        !pausedRef.current &&
        !matchResultRef.current &&
        !editingTouchRef.current &&
        !chatOpenRef.current
      ) {
        e.preventDefault();
        engine?.clearInputs();
        setChatOpen(true);
      } else if (
        isOnline &&
        e.code === 'Tab' &&
        !matchResultRef.current &&
        !editingTouchRef.current &&
        !chatOpenRef.current
      ) {
        e.preventDefault();
        setShowPingModal((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      engine?.setOnLocalInputTick(undefined);
      engine?.setOnHostSnapshot(undefined);
      for (const u of unsubs) u();
      window.removeEventListener('resize', resize);
      window.removeEventListener('orientationchange', resize);
      window.visualViewport?.removeEventListener('resize', resize);
      window.removeEventListener('keydown', onKeyDown);
      engine?.destroy();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rematchCounter]);

  useEffect(() => {
    engineRef.current?.updateSettings(settings);
    const canvas = canvasRef.current;
    if (canvas) {
      const vw = window.visualViewport?.width || window.innerWidth;
      const vh = window.visualViewport?.height || window.innerHeight;
      const scale = settings.graphicsQuality === 'potato' ? 0.65 : 1;
      const targetW = Math.max(320, Math.round(vw * scale));
      const targetH = Math.max(240, Math.round(vh * scale));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
    }
  }, [settings]);

  useEffect(() => {
    if (!settings.showFps) return;
    let rafId = 0;
    let frames = 0;
    let lastSample = performance.now();
    const tick = (now: number) => {
      frames += 1;
      const elapsed = now - lastSample;
      if (elapsed >= 500) {
        setFps(Math.max(1, Math.round((frames * 1000) / elapsed)));
        frames = 0;
        lastSample = now;
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [settings.showFps]);

  useEffect(() => {
    engineRef.current?.setCompactMobileView(showTouchControls);
  }, [showTouchControls]);

  // HUD giữa (bảng điểm + thanh Boss/Raid) tự mờ khi nhân vật đi vào vùng bị che.
  // Có hysteresis để không nhấp nháy. Cảnh báo né đòn (telegraph) KHÔNG bao giờ bị mờ.
  const hudAutoFadeOn = settings.hudAutoFade !== false;
  useEffect(() => {
    const targets = [
      { ref: centerHudRef, flag: centerHudFadedRef, set: setCenterHudFaded },
      { ref: raidHudRef, flag: raidHudFadedRef, set: setRaidHudFaded },
    ];
    if (!hudAutoFadeOn) {
      targets.forEach((t) => {
        t.flag.current = false;
        t.set(false);
      });
      return;
    }
    const id = setInterval(() => {
      const engine = engineRef.current;
      const canvas = canvasRef.current;
      if (!engine || !canvas) return;
      const cr = canvas.getBoundingClientRect();
      if (cr.width <= 0 || cr.height <= 0) return;
      const boxes = engine.getFighterScreenBoxes();
      targets.forEach((t) => {
        const el = t.ref.current;
        if (!el) {
          if (t.flag.current) {
            t.flag.current = false;
            t.set(false);
          }
          return;
        }
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0) return;
        const pad = t.flag.current ? 46 : 14; // cần ra xa hơn mới hiện lại
        const overlap = boxes.some((b) => {
          const px = cr.left + b.x * cr.width;
          const top = cr.top + b.yTop * cr.height;
          const bottom = cr.top + b.yBottom * cr.height;
          return (
            px >= rect.left - pad - 24 &&
            px <= rect.right + pad + 24 &&
            top <= rect.bottom + pad &&
            bottom >= rect.top - pad
          );
        });
        if (overlap !== t.flag.current) {
          t.flag.current = overlap;
          t.set(overlap);
        }
      });
    }, 120);
    return () => clearInterval(id);
  }, [hudAutoFadeOn, rematchCounter]);

  // Track unread room chat & non-blocking auto-fading live message feed during combat
  useEffect(() => {
    if (!isOnline) return;
    const msgs = onlineConn.chatMessages;
    if (msgs.length === 0) {
      lastSeenChatIdRef.current = null;
      return;
    }

    const lastIdx = lastSeenChatIdRef.current
      ? msgs.findIndex((m) => m.id === lastSeenChatIdRef.current)
      : -1;
    const fresh = lastIdx >= 0 ? msgs.slice(lastIdx + 1) : msgs.slice(-3);
    lastSeenChatIdRef.current = msgs[msgs.length - 1].id;

    if (fresh.length > 0 && !chatOpen) {
      setUnreadChat((c) => Math.min(99, c + fresh.length));
      setLiveChatToasts((prev) => [...prev, ...fresh].slice(-3));
      for (const m of fresh) {
        const oldTimer = toastTimersRef.current.get(m.id);
        if (oldTimer) clearTimeout(oldTimer);
        const t = setTimeout(() => {
          toastTimersRef.current.delete(m.id);
          setLiveChatToasts((prev) => prev.filter((item) => item.id !== m.id));
        }, 5000);
        toastTimersRef.current.set(m.id, t);
      }
    }
  }, [isOnline, onlineConn.chatMessages, chatOpen]);

  useEffect(() => {
    if (!isOnline) {
      onlineClient.setRoomChatVisible(false);
      return;
    }
    onlineClient.setRoomChatVisible(chatOpen);
    return () => {
      onlineClient.setRoomChatVisible(false);
    };
  }, [isOnline, chatOpen]);

  useEffect(() => {
    if (!chatOpen) return;
    setUnreadChat(0);
    setLiveChatToasts([]);
    engineRef.current?.clearInputs();
    const t = setTimeout(() => {
      chatInputRef.current?.focus();
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, 20);
    return () => clearTimeout(t);
  }, [chatOpen]);

  useEffect(() => {
    if (chatOpen) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatOpen, onlineConn.chatMessages.length]);

  useEffect(() => {
    return () => {
      for (const t of toastTimersRef.current.values()) {
        clearTimeout(t);
      }
      toastTimersRef.current.clear();
    };
  }, []);

  const handleSendRoomChat = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = chatInput.trim();
    if (!clean) return;
    onlineClient.sendChat(clean);
    setChatInput('');
    chatInputRef.current?.blur();
  };

  const handleQuickChat = (phrase: string) => {
    soundEngine.playSfx('click');
    onlineClient.sendChat(phrase);
    chatInputRef.current?.blur();
  };

  useEffect(() => {
    if (!isOnline) return;
    const unsub = onlineClient.onEvent<OnlineEmoteEvent>('room:emote', (ev) => {
      if (!ev || !ev.id || !ev.value) return;
      setFloatingEmotes((prev) => [...prev.slice(-4), ev]);
      const oldTimer = emoteTimersRef.current.get(ev.id);
      if (oldTimer) clearTimeout(oldTimer);
      const t = setTimeout(() => {
        emoteTimersRef.current.delete(ev.id);
        setFloatingEmotes((prev) => prev.filter((item) => item.id !== ev.id));
      }, 3200);
      emoteTimersRef.current.set(ev.id, t);
    });
    return () => {
      unsub();
      for (const t of emoteTimersRef.current.values()) {
        clearTimeout(t);
      }
      emoteTimersRef.current.clear();
    };
  }, [isOnline]);

  const handleSendEmote = (kind: 'emoji' | 'text', value: string) => {
    soundEngine.playSfx('click');
    if (kind === 'emoji') {
      recordEmoteUsage(value);
      setSuggestedEmotes(getSuggestedEmotes(5));
    }
    onlineClient.sendEmote(kind, value);
    setEmoteOpen(false);
  };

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
  // Trên mobile mặc định thu gọn công cụ luyện tập để không che giữa map
  const practiceToolsVisible = practiceToolsOpen ?? !compactHud;
  const slimHud = (settings.hudStyle ?? 'compact') === 'compact';
  const showWeatherChip = settings.showWeatherChip !== false;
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

  const onlineRosterPlayers = isOnline && onlineConn.room
    ? [onlineConn.room.host, ...onlineConn.room.members]
    : [];
  const getMemberPing = (m: (typeof onlineRosterPlayers)[number]): number | null => {
    if (m.id === onlineConn.memberId) {
      return onlineConn.pingMs ?? onlineConn.peerPings[m.id] ?? m.pingMs ?? null;
    }
    return onlineConn.peerPings[m.id] ?? m.pingMs ?? null;
  };
  const getMemberJitter = (m: (typeof onlineRosterPlayers)[number]): number | null => {
    if (m.id === onlineConn.memberId) {
      return onlineConn.jitterMs ?? onlineConn.peerJitters[m.id] ?? m.jitterMs ?? null;
    }
    return onlineConn.peerJitters[m.id] ?? m.jitterMs ?? null;
  };
  const getPeerPing = (team: 0 | 1, playerName?: string): number | null => {
    if (!isOnline || onlineRosterPlayers.length === 0) return null;
    const match =
      (playerName
        ? onlineRosterPlayers.find((p) => p.team === team && p.name === playerName)
        : undefined) || onlineRosterPlayers.find((p) => p.team === team);
    if (!match) return null;
    return getMemberPing(match);
  };
  const p1PingMs = getPeerPing(0, onlineNames?.hostName);
  const p2PingMs = getPeerPing(1, onlineNames?.guestName);
  const pingChipTone = (ms: number | null) => {
    if (ms === null) return 'bg-slate-900/85 border-slate-700 text-slate-300';
    if (ms <= 80) return 'bg-emerald-950/85 border-emerald-500/45 text-emerald-300';
    if (ms <= 150) return 'bg-amber-950/85 border-amber-500/45 text-amber-300';
    return 'bg-rose-950/85 border-rose-500/45 text-rose-300';
  };

  return (
    <div className="relative w-full h-[100dvh] overflow-hidden bg-[#0B0D14] select-none touch-none">
      {/* Main 60FPS HTML5 Canvas */}
      <canvas ref={canvasRef} className="block w-full h-full touch-none" />

      {/* Top Fighting HUD (auto-scales down in mobile/touch mode so arena stays unobstructed) */}
      {hud && (() => {
        const fadeCls = `transition-opacity duration-200 ${centerHudFaded ? 'opacity-25' : 'opacity-100'}`;

        const classicCard = (
              <div
                ref={centerHudRef}
                className={`${fadeCls} bg-[#141824]/95 border-slate-700 rounded-lg text-center shadow-lg ${
                  compactHud
                    ? 'border px-1.5 py-0.5 min-w-[50px] sm:min-w-[68px]'
                    : 'border-2 px-3 py-1.5 min-w-[92px]'
                }`}
              >
                <div className={`uppercase tracking-wider leading-none ${hud.mode === 'practice' ? 'text-emerald-400 font-bold' : 'text-slate-400'} ${compactHud ? 'text-[7px] sm:text-[9px]' : 'text-[10px]'}`}>
                  {hud.mode === 'practice' ? 'LUYỆN TẬP' : `R${hud.currentRound}/${hud.totalRounds}`}
                </div>
                <div
                  className={`font-mono-num font-extrabold text-white leading-none my-0.5 ${
                    compactHud ? 'text-sm sm:text-lg' : 'text-2xl md:text-3xl'
                  }`}
                >
                  {hud.timeRemaining < 0 ? '∞' : Math.ceil(hud.timeRemaining)}
                </div>
                {hud.mode === 'practice' ? (
                  <div className="pt-0.5 mt-0.5 border-t border-slate-700/80 text-[8px] sm:text-[9px] font-bold text-emerald-300 leading-none">
                    COMBO LAB
                  </div>
                ) : (
                  <div
                    className={`flex items-center justify-center gap-1 pt-0.5 mt-0.5 border-t border-slate-700/80 font-mono-num font-extrabold leading-none ${
                      compactHud ? 'text-[10px] sm:text-xs' : 'text-sm md:text-base pt-1 mt-1 gap-1.5'
                    }`}
                  >
                    <span className="text-red-400">{hud.p1.roundsWon}</span>
                    <span className="text-slate-500 text-[10px]">-</span>
                    <span className="text-blue-400">{hud.p2.roundsWon}</span>
                  </div>
                )}
              </div>
        );

        const slimCard = (
          <div
            ref={centerHudRef}
            className={`${fadeCls} bg-[#141824]/95 border border-slate-700 rounded-full shadow-lg flex items-center justify-center gap-1.5 whitespace-nowrap ${
              compactHud ? 'px-2.5 py-0.5 text-[10px]' : 'px-4 py-1 text-xs'
            }`}
          >
            {hud.mode === 'practice' ? (
              <span className="text-emerald-400 font-bold uppercase tracking-wider">LUYỆN TẬP</span>
            ) : (
              <span className="text-slate-300 font-bold font-mono-num">
                R{hud.currentRound}/{hud.totalRounds}
              </span>
            )}
            <span className="text-slate-600">·</span>
            <span className={`font-mono-num font-extrabold text-white leading-none ${compactHud ? 'text-sm' : 'text-lg'}`}>
              {hud.timeRemaining < 0 ? '∞' : Math.ceil(hud.timeRemaining)}
            </span>
            {hud.mode !== 'practice' && (
              <>
                <span className="text-slate-600">·</span>
                <span className="font-mono-num font-extrabold">
                  <span className="text-red-400">{hud.p1.roundsWon}</span>
                  <span className="text-slate-500 mx-0.5">-</span>
                  <span className="text-blue-400">{hud.p2.roundsWon}</span>
                </span>
                {showWeatherChip && (
                  <span title={weatherMeta.name} className="flex items-center">
                    <Cloud className="w-3 h-3" style={{ color: weatherMeta.color }} />
                  </span>
                )}
              </>
            )}
          </div>
        );

        const weatherChip = (hud.mode !== 'practice' && showWeatherChip && (
                <div
                  className={`${fadeCls} flex items-center gap-1 rounded bg-slate-900/85 border border-slate-700 font-medium whitespace-nowrap ${
                    compactHud ? 'px-1.5 py-0 text-[9px]' : 'px-2 py-0.5 text-[10px]'
                  }`}
                >
                  <Cloud className={compactHud ? 'w-2.5 h-2.5' : 'w-3 h-3'} style={{ color: weatherMeta.color }} />
                  <span style={{ color: weatherMeta.color }}>{weatherMeta.name}</span>
                </div>
              ));

        const practiceTools = (
          <>
              {hud.mode === 'practice' && compactHud && (
                <button
                  type="button"
                  onClick={() => setPracticeToolsOpen(!practiceToolsVisible)}
                  className="pointer-events-auto px-2 py-0.5 rounded bg-emerald-950/90 border border-emerald-500/60 text-emerald-200 text-[9px] font-bold whitespace-nowrap"
                >
                  {practiceToolsVisible ? <>Ẩn công cụ <ChevronUp className="w-2.5 h-2.5" /></> : <>Công cụ luyện <ChevronDown className="w-2.5 h-2.5" /></>}
                </button>
              )}
              {hud.mode === 'practice' && practiceToolsVisible && (
                <div
                  className={`pointer-events-auto flex items-center gap-1 flex-wrap justify-center max-w-[92vw] sm:max-w-xl bg-[#141824]/92 p-1.5 rounded-lg border border-slate-700/80 shadow-lg ${
                    compactHud
                      ? `absolute top-full mt-1 z-30 ${
                        slimHud ? 'left-0' : 'left-1/2 -translate-x-1/2'
                      }`
                      : ''
                  }`}
                >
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
                      soundEngine.playSfx('click');
                      engineRef.current?.resetPracticePositions();
                    }}
                    className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 text-[10px] font-bold whitespace-nowrap"
                  >
                    Reset Vị Trí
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
                  <button
                    onClick={() => {
                      soundEngine.playSfx('click');
                      updateTrainingOpt({ showHitboxes: !trainingOpts.showHitboxes });
                    }}
                    className={`px-2 py-1 rounded border text-[10px] font-bold whitespace-nowrap ${
                      trainingOpts.showHitboxes
                        ? 'bg-rose-600/30 border-rose-400 text-rose-200'
                        : 'bg-slate-900 border-slate-700 text-slate-300'
                    }`}
                  >
                    Hitbox: {trainingOpts.showHitboxes ? 'BẬT' : 'TẮT'}
                  </button>
                  <button
                    onClick={() => {
                      soundEngine.playSfx('click');
                      updateTrainingOpt({ showFrameData: !trainingOpts.showFrameData });
                    }}
                    className={`px-2 py-1 rounded border text-[10px] font-bold whitespace-nowrap ${
                      trainingOpts.showFrameData
                        ? 'bg-sky-600/30 border-sky-400 text-sky-200'
                        : 'bg-slate-900 border-slate-700 text-slate-300'
                    }`}
                  >
                    Frame Data
                  </button>
                  <select
                    value={trainingOpts.dummyBehavior}
                    onChange={(e) =>
                      updateTrainingOpt({ dummyBehavior: e.target.value as TrainingDummyBehavior })
                    }
                    className="px-1.5 py-1 rounded bg-[#0B0D14] border border-slate-700 text-[10px] font-semibold text-slate-200 outline-none"
                    title="Hành vi Dummy"
                  >
                    <option value="idle">Dummy: Đứng yên</option>
                    <option value="stand_block">Dummy: Tự đỡ đòn</option>
                    <option value="auto_jump">Dummy: Tự nhảy</option>
                    <option value="strafe">Dummy: Di chuyển</option>
                    <option value="attack_spam">Dummy: Đánh liên tục</option>
                    <option value="ai_normal">Dummy: AI Thường</option>
                    <option value="ai_expert">Dummy: AI Cao thủ</option>
                  </select>
                  <label className="flex items-center gap-1 px-1.5 py-0.5 text-[10px] text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={trainingOpts.autoRegenHp}
                      onChange={(e) => updateTrainingOpt({ autoRegenHp: e.target.checked })}
                    />
                    Tự hồi HP
                  </label>
                  <label className="flex items-center gap-1 px-1.5 py-0.5 text-[10px] text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={trainingOpts.infiniteRage}
                      onChange={(e) => updateTrainingOpt({ infiniteRage: e.target.checked })}
                    />
                    Vô hạn Nộ
                  </label>
                  <label className="flex items-center gap-1 px-1.5 py-0.5 text-[10px] text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={trainingOpts.noCooldowns}
                      onChange={(e) => updateTrainingOpt({ noCooldowns: e.target.checked })}
                    />
                    0 CD
                  </label>
                </div>
              )}
              {hud.mode === 'practice' && trainingOpts.showFrameData && hud.frameData && (
                <div className="pointer-events-none fixed bottom-3 left-3 z-20 bg-[#0B0D14]/90 border border-sky-500/40 rounded-lg px-2.5 py-1.5 text-[10px] font-mono-num text-slate-200 shadow-lg space-y-0.5 hidden sm:block">
                  <div className="font-bold text-sky-300 uppercase tracking-wider flex items-center justify-between gap-3">
                    <span>{hud.frameData.lastMoveName}</span>
                    <span className="text-amber-300">{hud.frameData.lastMoveDamage > 0 ? `${hud.frameData.lastMoveDamage} DMG` : `${hud.frameData.distancePx}px`}</span>
                  </div>
                  <div className="flex items-center gap-2 text-slate-300">
                    <span>S:{hud.frameData.startupFrames}f</span>
                    <span>A:{hud.frameData.activeFrames}f</span>
                    <span>R:{hud.frameData.recoveryFrames}f</span>
                    <span className={hud.frameData.frameAdvantage >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                      Adv:{hud.frameData.frameAdvantage >= 0 ? `+${hud.frameData.frameAdvantage}` : hud.frameData.frameAdvantage}
                    </span>
                    <span className="text-slate-400">
                      Box:{hud.frameData.activeHitboxCount}
                    </span>
                  </div>
                </div>
              )}
          </>
        );

        const fpsPingRow = ((isOnline || settings.showFps) && (
                <div className="flex items-center justify-center gap-1 flex-wrap">
                  {isOnline && (
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playSfx('click');
                        setShowPingModal((prev) => !prev);
                      }}
                      title="Nhấn hoặc bấm Tab để xem ping của tất cả người chơi"
                      className={`pointer-events-auto flex items-center gap-1 px-1.5 py-0.5 rounded border font-mono-num font-bold whitespace-nowrap transition-colors hover:brightness-110 ${
                        compactHud ? 'text-[9px]' : 'text-[10px] px-2'
                      } ${
                        !onlineConn.connected
                          ? 'bg-red-950/85 border-red-500/40 text-red-300'
                          : pingChipTone(onlineConn.pingMs)
                      }`}
                    >
                      {onlineConn.connected ? (
                        <Wifi className="w-2.5 h-2.5" />
                      ) : (
                        <WifiOff className="w-2.5 h-2.5" />
                      )}
                      {onlineConn.connected
                        ? `Server ${onlineConn.pingMs ?? '--'}ms`
                        : 'RECONNECTING'}
                    </button>
                  )}
                  {isOnlineGuest && hud.netcodeStats?.badNetwork && (
                    <div
                      title={`Cảnh báo mạng yếu · Jitter: ${Math.round(hud.netcodeStats.jitterMs ?? 0)}ms · Mất gói: ${Math.round(hud.netcodeStats.packetLossPct ?? 0)}% · Đệm nội suy: ${Math.round(hud.netcodeStats.interpDelayMs ?? 0)}ms`}
                      className={`flex items-center gap-1 px-1.5 py-0.5 rounded border border-rose-500/70 bg-rose-950/90 text-rose-200 font-mono-num font-bold whitespace-nowrap animate-pulse ${
                        compactHud ? 'text-[9px]' : 'text-[10px] px-2'
                      }`}
                    >
                      <AlertTriangle className="w-2.5 h-2.5 text-rose-300" />
                      MẠNG YẾU {Math.round(hud.netcodeStats.packetLossPct ?? 0)}%
                    </div>
                  )}
                  {isOnlineGuest && hud.netcodeStats && (
                    <div
                      title={`Rollback Netcode · RB: ${hud.netcodeStats.rollbacks} | Action RB: ${hud.netcodeStats.actionRollbacks ?? 0} | Pred: ${hud.netcodeStats.predictedFrames}f | Jitter: ${Math.round(hud.netcodeStats.jitterMs ?? 0)}ms | Loss: ${Math.round(hud.netcodeStats.packetLossPct ?? 0)}% | Interp: ${Math.round(hud.netcodeStats.interpDelayMs ?? 0)}ms`}
                      className={`px-1.5 py-0.5 rounded border font-mono-num font-bold whitespace-nowrap ${
                        compactHud ? 'text-[9px]' : 'text-[10px] px-2'
                      } ${
                        hud.netcodeStats.badNetwork
                          ? 'border-amber-500/60 bg-amber-950/80 text-amber-200'
                          : 'border-indigo-500/40 bg-indigo-950/70 text-indigo-200'
                      }`}
                    >
                      RB:{hud.netcodeStats.rollbacks}
                      {(hud.netcodeStats.actionRollbacks ?? 0) > 0 ? `/${hud.netcodeStats.actionRollbacks}` : ''}
                      {' · '}P:{hud.netcodeStats.predictedFrames}f
                      {' · '}J:{Math.round(hud.netcodeStats.jitterMs ?? 0)}ms
                      {(hud.netcodeStats.packetLossPct ?? 0) >= 1 ? ` · L:${Math.round(hud.netcodeStats.packetLossPct ?? 0)}%` : ''}
                    </div>
                  )}
                  {settings.showFps && (
                    <div
                      className={`px-1.5 py-0.5 rounded border font-mono-num font-bold whitespace-nowrap ${
                        compactHud ? 'text-[9px]' : 'text-[10px] px-2'
                      } ${
                        fps >= 50
                          ? 'bg-slate-900/90 border-emerald-500/40 text-emerald-300'
                          : fps >= 30
                            ? 'bg-slate-900/90 border-amber-500/40 text-amber-300'
                            : 'bg-slate-900/90 border-rose-500/40 text-rose-300'
                      }`}
                    >
                      {fps} FPS
                    </div>
                  )}
                </div>
              ));

        const badgeRow = (
          <>
              {isOnlineSpectator && (
                <div className="px-2 py-0.5 rounded bg-sky-950/90 border border-sky-400/70 text-[9px] sm:text-[10px] font-bold text-sky-200 whitespace-nowrap">
                  KHÁN GIẢ LIVE
                </div>
              )}
              {hud.onlineQueueMode && isOnline && (
                <div
                  className={`px-2 py-0.5 rounded border text-[9px] sm:text-[10px] font-bold whitespace-nowrap ${
                    hud.onlineQueueMode === 'ranked'
                      ? 'bg-amber-950/90 border-amber-400/70 text-amber-200'
                      : 'bg-slate-900/90 border-slate-600 text-slate-300'
                  }`}
                >
                  {hud.onlineQueueMode === 'ranked' ? 'RANKED' : 'UNRANKED'}
                </div>
              )}
              {finisherNotice && (
                <div className="px-2 py-0.5 rounded bg-fuchsia-950/90 border border-fuchsia-400/70 text-[10px] font-bold text-fuchsia-200 whitespace-nowrap animate-pulse">
                  {finisherNotice}
                </div>
              )}
              {(hud.mode === 'boss' || hud.raidState?.isCoopRaid) && (
                <div className="px-1.5 py-0.5 rounded bg-orange-950/90 border border-orange-400/70 text-[9px] sm:text-[10px] font-bold text-orange-200 whitespace-nowrap">
                  {hud.raidState?.isCoopRaid
                    ? `CO-OP BOSS · x${hud.raidState.coopDifficultyMult ?? 2} (${hud.raidState.coopPlayerCount ?? 2}P)`
                    : 'BOSS · x2 HP/DMG'}
                </div>
              )}
          </>
        );

        const controlRow = (
              <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-1 mt-0.5">
                <button
                  onClick={togglePause}
                  className={`rounded bg-slate-900/85 hover:bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center ${
                    compactHud ? 'w-7 h-7 sm:w-8 sm:h-8' : 'p-1.5'
                  }`}
                  title="Tạm dừng (ESC)"
                >
                  <Pause className={compactHud ? 'w-3.5 h-3.5' : 'w-3.5 h-3.5'} />
                </button>
                {isOnline && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playSfx('click');
                        setEmoteOpen((prev) => !prev);
                        setChatOpen(false);
                      }}
                      className={`relative rounded border transition-colors flex items-center justify-center text-sm ${
                        compactHud ? 'w-7 h-7 sm:w-8 sm:h-8' : 'p-1.5'
                      } ${
                        emoteOpen
                          ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                          : 'bg-slate-900/85 hover:bg-slate-800 border-slate-700 text-slate-200'
                      }`}
                      title="Emote & Chat nhanh"
                    >
                      <span className="leading-none">😄</span>
                    </button>
                    <button
                      onClick={() => {
                        soundEngine.playSfx('click');
                        setChatOpen((prev) => !prev);
                        setEmoteOpen(false);
                      }}
                      className={`relative rounded border transition-colors flex items-center justify-center ${
                        compactHud ? 'w-7 h-7 sm:w-8 sm:h-8' : 'p-1.5'
                      } ${
                        chatOpen
                          ? 'bg-emerald-500/25 border-emerald-400 text-emerald-300'
                          : 'bg-slate-900/85 hover:bg-slate-800 border-slate-700 text-slate-300'
                      }`}
                      title="Chat phòng (T)"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      {unreadChat > 0 && !chatOpen && (
                        <span className="absolute -top-1.5 -right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white font-mono-num text-[9px] font-extrabold flex items-center justify-center">
                          {unreadChat > 9 ? '9+' : unreadChat}
                        </span>
                      )}
                    </button>
                  </>
                )}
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
        );

        return (
        <div
          className={`pointer-events-none fixed inset-x-0 top-0 z-20 mx-auto transition-opacity ${
            compactHud
              ? 'pt-[max(4px,env(safe-area-inset-top))] pl-[max(6px,env(safe-area-inset-left))] pr-[max(6px,env(safe-area-inset-right))] pb-0.5 sm:p-2 max-w-4xl'
              : 'p-3 md:p-5 max-w-7xl'
          } ${editingTouchLayout ? 'opacity-45' : 'opacity-100'}`}
        >
          <div
            className={`grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start ${
              compactHud ? 'gap-1 sm:gap-2' : 'gap-2 md:gap-4'
            }`}
          >
            {/* PLAYER 1 BAR */}
            <div className={`${compactHud ? 'space-y-0.5' : 'space-y-1.5'} min-w-0`}>
              <div className={`flex items-center justify-between font-bold leading-tight ${compactHud ? 'text-[9px] sm:text-[11px]' : 'text-xs md:text-sm'}`}>
                <div className="flex items-center gap-1 min-w-0">
                  <span
                    className={`text-red-400 uppercase font-display tracking-wide truncate ${
                      compactHud ? 'text-[11px] sm:text-sm' : 'text-base md:text-xl'
                    }`}
                  >
                    {onlineNames ? `${onlineNames.hostName} (${hud.p1.name})` : hud.p1.name}
                  </span>
                  {isOnline && p1PingMs !== null && (
                    <span
                      className={`font-mono-num text-[9px] sm:text-[10px] font-bold px-1 py-0.2 rounded border shrink-0 ${
                        p1PingMs <= 80
                          ? 'bg-emerald-950/75 border-emerald-500/40 text-emerald-300'
                          : p1PingMs <= 150
                            ? 'bg-amber-950/75 border-amber-500/40 text-amber-300'
                            : 'bg-rose-950/75 border-rose-500/40 text-rose-300'
                      }`}
                    >
                      {p1PingMs}ms
                    </span>
                  )}
                  <div className="flex gap-0.5 sm:gap-1 shrink-0">
                    {hud.mode !== 'practice' && (() => {
                      const roundsNeeded = Math.floor(hud.totalRounds / 2) + 1;
                      if (roundsNeeded > 6) {
                        return (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/50 text-amber-300 font-mono-num text-[10px] font-bold">
                            <Star className="w-2.5 h-2.5" /> {hud.p1.roundsWon}/{roundsNeeded}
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
                  compactHud ? 'h-2 sm:h-3 border' : 'h-5 md:h-6 border-2'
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
                  compactHud ? 'text-[8px] sm:text-[9px] max-h-[20px] overflow-hidden' : 'text-[11px] gap-1.5'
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
                            {isMe ? <Star className="w-2.5 h-2.5 ml-0.5" /> : null}
                          </span>
                          <span className="flex items-center gap-1 shrink-0">
                            {isOnline && (() => {
                              const pMs = getPeerPing(0, tm.playerName);
                              return pMs !== null ? (
                                <span className="text-[8px] text-emerald-300">{pMs}ms</span>
                              ) : null;
                            })()}
                            <span className={tm.hp <= 0 ? 'text-rose-400 font-bold' : 'text-slate-300'}>
                              {tm.hp <= 0 ? 'KO' : tm.hp}
                            </span>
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
              {slimHud && (
                <div className="relative flex flex-wrap items-center gap-1 pt-0.5">
                  {fpsPingRow}
                  {badgeRow}
                  {practiceTools}
                </div>
              )}
            </div>

            {/* CENTER SCOREBOARD, TIMER & WEATHER */}
            <div className="relative flex flex-col items-center gap-0.5 sm:gap-1 shrink-0">
              {slimHud ? (
                slimCard
              ) : (
                <>
                  {classicCard}
                  {weatherChip}
                  {practiceTools}
                  {fpsPingRow}
                  {badgeRow}
                  {controlRow}
                </>
              )}
            </div>

            {/* PLAYER 2 BAR */}
            <div className={`${compactHud ? 'space-y-0.5' : 'space-y-1.5'} min-w-0`}>
              <div className={`flex items-center justify-between font-bold leading-tight ${compactHud ? 'text-[9px] sm:text-[11px]' : 'text-xs md:text-sm'}`}>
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
                            <Star className="w-2.5 h-2.5" /> {hud.p2.roundsWon}/{roundsNeeded}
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
                  {isOnline && p2PingMs !== null && (
                    <span
                      className={`font-mono-num text-[9px] sm:text-[10px] font-bold px-1 py-0.2 rounded border shrink-0 ${
                        p2PingMs <= 80
                          ? 'bg-emerald-950/75 border-emerald-500/40 text-emerald-300'
                          : p2PingMs <= 150
                            ? 'bg-amber-950/75 border-amber-500/40 text-amber-300'
                            : 'bg-rose-950/75 border-rose-500/40 text-rose-300'
                      }`}
                    >
                      {p2PingMs}ms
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
                      compactHud ? 'text-[11px] sm:text-sm' : 'text-base md:text-xl'
                    }`}
                  >
                    {onlineNames ? `${onlineNames.guestName} (${hud.p2.name})` : hud.p2.name}
                  </span>
                </div>
              </div>

              {/* P2 HP Bar (right-aligned drain) */}
              <div
                className={`relative bg-slate-900/90 border-slate-700 rounded skew-x-[10deg] overflow-hidden ${
                  compactHud ? 'h-2 sm:h-3 border' : 'h-5 md:h-6 border-2'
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

              {/* P2 Rage Bar (hidden for Boss since Boss has no Rage) */}
              {hud.p2.id === RAID_BOSS_ID || hud.mode === 'boss' || hud.onlineVariant === 'raid_boss' ? (
                <div className="flex items-center justify-end gap-1.5">
                  <span
                    className={`font-mono-num font-bold uppercase tracking-wider text-purple-300 ${
                      compactHud ? 'text-[9px] sm:text-[10px]' : 'text-[11px]'
                    }`}
                  >
                    KHÔNG NỘ · PHÁ PLATFORM
                  </span>
                </div>
              ) : (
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
              )}

              {/* P2 Buffs */}
              <div
                className={`flex flex-wrap justify-end gap-1 ${
                  compactHud ? 'text-[8px] sm:text-[9px] max-h-[20px] overflow-hidden' : 'text-[11px] gap-1.5'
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
                            {isMe ? <Star className="w-2.5 h-2.5 ml-0.5" /> : null}
                          </span>
                          <span className="flex items-center gap-1 shrink-0">
                            {isOnline && (() => {
                              const pMs = getPeerPing(1, tm.playerName);
                              return pMs !== null ? (
                                <span className="text-[8px] text-sky-300">{pMs}ms</span>
                              ) : null;
                            })()}
                            <span className={tm.hp <= 0 ? 'text-rose-400 font-bold' : 'text-slate-300'}>
                              {tm.hp <= 0 ? 'KO' : tm.hp}
                            </span>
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
              {slimHud && (
                <div className="flex justify-end">{controlRow}</div>
              )}
            </div>
          </div>

          {/* Boss 4-Phase & Co-op Raid Status + Dodge Telegraph Banner */}
          {hud.raidState?.isRaidOrBoss && slimHud && (() => {
            const rs = hud.raidState!;
            const tele =
              rs.activeTelegraph && rs.activeTelegraph.label && rs.activeTelegraph.label.trim().length > 0
                ? rs.activeTelegraph
                : null;
            const chip = compactHud ? 'px-1 py-0 text-[9px]' : 'px-1.5 py-0.5 text-[10px]';
            return (
              <div className="mt-1 flex flex-col items-center gap-1">
                {/* Một thanh ngang: pha · enrage · mục tiêu · trạng thái co-op */}
                <div
                  ref={raidHudRef}
                  className={`${raidHudFaded ? 'opacity-25' : 'opacity-100'} transition-opacity duration-200 inline-flex max-w-full items-center gap-1.5 whitespace-nowrap overflow-hidden rounded-full bg-[#0E1320]/90 border shadow-lg ${
                    compactHud ? 'px-2 py-0.5 text-[9px]' : 'px-2.5 py-0.5 text-[10px] sm:text-xs'
                  }`}
                  style={{ borderColor: `${rs.phaseColor}88` }}
                >
                  <span
                    className="px-1.5 rounded font-mono-num font-extrabold uppercase text-slate-950 shrink-0"
                    style={{ backgroundColor: rs.phaseColor }}
                    title={`Pha ${rs.phase}/4: ${rs.phaseName}`}
                  >
                    P{rs.phase}/4
                  </span>
                  <span className="font-bold text-white truncate max-w-[120px] hidden sm:inline">{rs.phaseName}</span>
                  <span
                    title="Thời gian đến Cuồng Nộ (Enrage)"
                    className={`flex items-center gap-0.5 font-mono-num font-bold shrink-0 ${
                      rs.isEnraged
                        ? 'text-rose-400 animate-pulse'
                        : rs.enrageRemaining <= 30
                          ? 'text-amber-300'
                          : 'text-slate-300'
                    }`}
                  >
                    <Timer className="w-3 h-3" />
                    {rs.isEnraged ? 'ENRAGE!' : `${Math.max(0, Math.ceil(rs.enrageRemaining))}s`}
                  </span>
                  {rs.isCoopRaid && (
                    <>
                      <span
                        title={`Boss đang nhắm: ${rs.aggroTargetName}`}
                        className="flex items-center gap-0.5 text-rose-300 font-semibold min-w-0"
                      >
                        <Crosshair className="w-3 h-3 shrink-0" />
                        <strong className="text-white truncate max-w-[72px]">{rs.aggroTargetName}</strong>
                      </span>
                      {rs.pillarsRemaining > 0 && (
                        <span
                          title="Phá các Trụ trước khi hết giờ"
                          className={`${chip} shrink-0 rounded bg-fuchsia-950/90 border border-fuchsia-400/70 text-fuchsia-200 font-bold font-mono-num animate-pulse`}
                        >
                          Trụ {rs.pillarsRemaining} · {Math.ceil(rs.pillarCountdown)}s
                        </span>
                      )}
                      {rs.markedTargetName && (
                        <span
                          title={`Chắn đòn cho ${rs.markedTargetName}`}
                          className={`${chip} shrink-0 rounded bg-amber-950/90 border border-amber-400/70 text-amber-200 font-bold font-mono-num`}
                        >
                          Chắn {rs.markedTargetName} · {Math.ceil(rs.markedCountdown)}s
                        </span>
                      )}
                      {rs.downedCount > 0 && (
                        <span
                          title="Đứng gần đồng đội ngã để cứu"
                          className={`${chip} shrink-0 rounded bg-emerald-950/90 border border-emerald-400/70 text-emerald-200 font-bold flex items-center gap-0.5`}
                        >
                          <Shield className="w-3 h-3" />
                          Cứu {rs.downedCount}
                        </span>
                      )}
                      <span
                        title={`Chết: ${rs.teamDeaths} · Hồi sinh còn: ${rs.revivesRemaining}`}
                        className="flex items-center gap-0.5 font-mono-num text-slate-300 shrink-0"
                      >
                        <Skull className="w-3 h-3 text-slate-400" />
                        {rs.teamDeaths}·{rs.revivesRemaining}
                      </span>
                    </>
                  )}
                </div>

                {/* Telegraph: một dòng mỏng, luôn rõ nét (không tự mờ) */}
                {tele && (
                  <div
                    className="relative max-w-sm w-full overflow-hidden px-2.5 py-0.5 rounded-lg bg-[#140B1A]/95 border-2 shadow-xl animate-pulse"
                    style={{ borderColor: tele.color }}
                  >
                    <div className="flex items-center justify-between gap-2 text-[10px] sm:text-xs font-extrabold uppercase tracking-wide text-white pb-0.5">
                      <span className="flex items-center gap-1 min-w-0">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                        <span className="truncate">NÉ: {tele.label}</span>
                      </span>
                      <span className="font-mono-num text-amber-300 shrink-0">
                        {Math.max(0, tele.remaining).toFixed(1)}s
                      </span>
                    </div>
                    <div
                      className="absolute left-0 bottom-0 h-[3px] transition-all"
                      style={{
                        backgroundColor: tele.color,
                        width: `${Math.max(0, Math.min(100, (tele.remaining / Math.max(0.1, tele.duration)) * 100))}%`,
                      }}
                    />
                  </div>
                )}
              </div>
            );
          })()}

          {hud.raidState?.isRaidOrBoss && !slimHud && (
            <div className="mt-1.5 flex flex-col items-center gap-1">
              <div
                className="flex flex-wrap items-center justify-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0E1320]/90 border text-[10px] sm:text-xs shadow-lg"
                style={{ borderColor: `${hud.raidState.phaseColor}88` }}
              >
                <span
                  className="px-1.5 py-0.5 rounded font-mono-num font-extrabold uppercase text-slate-950"
                  style={{ backgroundColor: hud.raidState.phaseColor }}
                >
                  PHA {hud.raidState.phase}/4
                </span>
                <span className="font-bold text-white">{hud.raidState.phaseName}</span>
                <span className="text-slate-600">·</span>
                <span
                  className={`flex items-center gap-1 font-mono-num font-bold ${
                    hud.raidState.isEnraged
                      ? 'text-rose-400 animate-pulse'
                      : hud.raidState.enrageRemaining <= 30
                        ? 'text-amber-300'
                        : 'text-slate-300'
                  }`}
                >
                  <Timer className="w-3 h-3" />
                  {hud.raidState.isEnraged
                    ? 'CUỒNG NỘ (ENRAGE)!'
                    : `Enrage ${Math.max(0, Math.ceil(hud.raidState.enrageRemaining))}s`}
                </span>
                {hud.raidState.isCoopRaid && (
                  <>
                    <span className="text-slate-600">·</span>
                    <span className="px-1.5 py-0.5 rounded bg-orange-950/90 border border-orange-400/70 text-orange-200 font-bold">
                      Độ khó x{hud.raidState.coopDifficultyMult ?? 2} ({hud.raidState.coopPlayerCount ?? 2} người)
                    </span>
                    <span className="text-slate-600">·</span>
                    <span className="text-rose-300 font-semibold">
                      Mục tiêu: <strong className="text-white">{hud.raidState.aggroTargetName}</strong>
                    </span>
                    {hud.raidState.pillarsRemaining > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-fuchsia-950/90 border border-fuchsia-400/70 text-fuchsia-200 font-bold animate-pulse">
                        Phá {hud.raidState.pillarsRemaining} Trụ ({Math.ceil(hud.raidState.pillarCountdown)}s)
                      </span>
                    )}
                    {hud.raidState.markedTargetName && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-950/90 border border-amber-400/70 text-amber-200 font-bold">
                        Chắn đòn cho {hud.raidState.markedTargetName} ({Math.ceil(hud.raidState.markedCountdown)}s)
                      </span>
                    )}
                    {hud.raidState.downedCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-950/90 border border-emerald-400/70 text-emerald-200 font-bold flex items-center gap-1">
                        <Shield className="w-3 h-3" />
                        Đứng gần để cứu ({hud.raidState.downedCount})
                      </span>
                    )}
                    <span className="text-[10px] font-mono-num text-slate-300 flex items-center gap-1">
                      <Skull className="w-3 h-3 text-slate-400" />
                      Chết: {hud.raidState.teamDeaths} · Hồi sinh còn: {hud.raidState.revivesRemaining}
                    </span>
                  </>
                )}
              </div>

              {hud.raidState.activeTelegraph &&
                hud.raidState.activeTelegraph.label &&
                hud.raidState.activeTelegraph.label.trim().length > 0 && (
                <div
                  className="max-w-md w-full px-3 py-1.5 rounded-lg bg-[#140B1A]/95 border-2 shadow-xl animate-pulse"
                  style={{ borderColor: hud.raidState.activeTelegraph.color }}
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-extrabold uppercase tracking-wide text-white">
                    <span className="flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
                      CẢNH BÁO NÉ ĐÒN: {hud.raidState.activeTelegraph.label}
                    </span>
                    <span className="font-mono-num text-amber-300">
                      {Math.max(0, hud.raidState.activeTelegraph.remaining).toFixed(1)}s
                    </span>
                  </div>
                  <div className="h-1 bg-slate-900 rounded-full overflow-hidden mt-1">
                    <div
                      className="h-full transition-all"
                      style={{
                        backgroundColor: hud.raidState.activeTelegraph.color,
                        width: `${Math.max(
                          0,
                          Math.min(
                            100,
                            (hud.raidState.activeTelegraph.remaining /
                              Math.max(0.1, hud.raidState.activeTelegraph.duration)) *
                              100
                          )
                        )}%`,
                      }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}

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
        );
      })()}

      {/* Center Round / KO Banner */}
      {hud?.roundBanner && (
        <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center px-4">
          <div className="font-display text-5xl sm:text-7xl md:text-9xl font-extrabold italic uppercase tracking-wider text-amber-400 drop-shadow-[0_6px_24px_rgba(0,0,0,0.9)] text-center">
            {hud.roundBanner}
          </div>
        </div>
      )}

      {/* Tower Mode Floor & Monster Bot Counter Badge */}
      {hud?.towerFloor && !hud.isMatchOver && (
        <div className="pointer-events-none fixed top-14 left-1/2 -translate-x-1/2 z-20 px-3.5 py-1 rounded-full bg-amber-950/85 border border-amber-400/50 text-amber-200 font-display text-xs sm:text-sm font-bold uppercase tracking-wider shadow-lg whitespace-nowrap">
          Tháp Tầng {hud.towerFloor}/10{' '}
          {hud.towerFloor === 5 || hud.towerFloor === 10
            ? '· BOSS NORMAL'
            : hud.towerTotalMonsters
              ? `· ĐÃ HẠ ${hud.towerDefeatedCount ?? 0}/${hud.towerTotalMonsters} · TRÊN SÀN: ${hud.towerAliveCount ?? 0}`
              : ''}
        </div>
      )}

      {/* Bottom Skill Cooldown Bars (Desktop mode) */}
      {hud && !showTouchControls && !isOnlineSpectator && (
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 p-3 md:p-4 max-w-7xl mx-auto flex items-end justify-between gap-4">
          {isOnline && localOnlineHud ? (
            <>
              <div className="flex items-center gap-2">
                {localDef.skills.map((sk, idx) => {
                  const locked =
                    Boolean(localOnlineHud.skillsLocked?.[idx]) ||
                    (idx === 1 && Boolean(localOnlineHud.copyLockedThisRound));
                  const cd = localOnlineHud.skillCooldowns[idx] ?? 0;
                  const maxCd = Math.max(0.1, localOnlineHud.skillMaxCooldowns?.[idx] || sk.cooldown || 1);
                  const cdRatio = cd > 0 ? Math.min(1, cd / maxCd) : 0;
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
                      className={`relative overflow-hidden w-20 md:w-24 p-2 rounded-lg border bg-[#141824]/90 ${
                        locked
                          ? 'border-rose-500/50 opacity-60'
                          : cd > 0
                            ? 'border-slate-700'
                            : localTeam === 0
                              ? 'border-red-500/60'
                              : 'border-blue-500/60'
                      }`}
                    >
                      {cd > 0 && !locked && (
                        <div
                          className="absolute inset-y-0 left-0 bg-amber-500/15 transition-all duration-75"
                          style={{ width: `${cdRatio * 100}%` }}
                        />
                      )}
                      <div className="relative flex items-center justify-between text-[10px] font-mono-num text-slate-400">
                        <span className="font-bold text-white">{keyLabel}</span>
                        <span
                          className={
                            locked
                              ? 'text-rose-400 font-bold'
                              : cd > 0
                                ? 'text-amber-300 font-bold'
                                : 'text-emerald-400 font-semibold'
                          }
                        >
                          {locked ? 'LOCKED' : cd > 0 ? `${cd.toFixed(1)}s` : 'READY'}
                        </span>
                      </div>
                      <div className="relative text-[11px] font-semibold text-white truncate mt-0.5">
                        {localOnlineHud.isRageActive && sk.rageName ? sk.rageName : sk.name}
                      </div>
                    </div>
                  );
                })}
              </div>

              {hud.raidState?.isCoopRaid && hud.teamBlue?.[0] && (
                <div className="flex items-center gap-2">
                  {(RAID_BOSS_PHASE_SKILLS[hud.raidState.phase] || RAID_BOSS_PHASE_SKILLS[1]).map((bsk, idx) => {
                    const bossHud = hud.teamBlue![0];
                    const cd = bossHud.skillCooldowns[idx] ?? 0;
                    const maxCd = Math.max(0.1, bossHud.skillMaxCooldowns?.[idx] || bsk.cooldown || 1);
                    const cdRatio = cd > 0 ? Math.min(1, cd / maxCd) : 0;
                    return (
                      <div
                        key={bsk.id}
                        className={`relative overflow-hidden w-24 md:w-28 p-2 rounded-lg border bg-[#141824]/90 ${
                          cd > 0 ? 'border-purple-500/40' : 'border-rose-500/60'
                        }`}
                      >
                        {cd > 0 && (
                          <div
                            className="absolute inset-y-0 left-0 bg-purple-500/20 transition-all duration-75"
                            style={{ width: `${cdRatio * 100}%` }}
                          />
                        )}
                        <div className="relative flex items-center justify-between text-[10px] font-mono-num text-slate-400">
                          <span className="font-bold text-purple-300">B{idx + 1}</span>
                          <span className={cd > 0 ? 'text-amber-300 font-bold' : 'text-rose-400 font-semibold'}>
                            {cd > 0 ? `${cd.toFixed(1)}s` : 'READY'}
                          </span>
                        </div>
                        <div className="relative text-[11px] font-semibold text-white truncate mt-0.5">
                          {bsk.name}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <>
              {/* P1 Skills */}
              <div className="flex items-center gap-2">
                {p1Def.skills.map((sk, idx) => {
                  const locked = Boolean(hud.p1.skillsLocked?.[idx]) || (idx === 1 && Boolean(hud.p1.copyLockedThisRound));
                  const cd = hud.p1.skillCooldowns[idx] ?? 0;
                  const maxCd = Math.max(0.1, hud.p1.skillMaxCooldowns?.[idx] || sk.cooldown || 1);
                  const cdRatio = cd > 0 ? Math.min(1, cd / maxCd) : 0;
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
                      className={`relative overflow-hidden w-20 md:w-24 p-2 rounded-lg border bg-[#141824]/90 ${
                        locked
                          ? 'border-rose-500/50 opacity-60'
                          : cd > 0
                            ? 'border-slate-700'
                            : 'border-red-500/60'
                      }`}
                    >
                      {cd > 0 && !locked && (
                        <div
                          className="absolute inset-y-0 left-0 bg-amber-500/15 transition-all duration-75"
                          style={{ width: `${cdRatio * 100}%` }}
                        />
                      )}
                      <div className="relative flex items-center justify-between text-[10px] font-mono-num text-slate-400">
                        <span className="font-bold text-white">{keyLabel}</span>
                        <span
                          className={
                            locked
                              ? 'text-rose-400 font-bold'
                              : cd > 0
                                ? 'text-amber-300 font-bold'
                                : 'text-emerald-400 font-semibold'
                          }
                        >
                          {locked ? 'LOCKED' : cd > 0 ? `${cd.toFixed(1)}s` : 'READY'}
                        </span>
                      </div>
                      <div className="relative text-[11px] font-semibold text-white truncate mt-0.5">
                        {hud.p1.isRageActive && sk.rageName ? sk.rageName : sk.name}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* P2 / Boss Skills */}
              <div className="flex items-center gap-2">
                {(() => {
                  const isBossP2 = hud.p2.id === RAID_BOSS_ID || hud.mode === 'boss';
                  const bossPhaseSkills = isBossP2
                    ? RAID_BOSS_PHASE_SKILLS[hud.raidState?.phase || 1] || RAID_BOSS_PHASE_SKILLS[1]
                    : null;
                  return p2Def.skills.map((sk, idx) => {
                    const locked = Boolean(hud.p2.skillsLocked?.[idx]) || (idx === 1 && Boolean(hud.p2.copyLockedThisRound));
                    const cd = hud.p2.skillCooldowns[idx] ?? 0;
                    const bossMeta = bossPhaseSkills?.[idx];
                    const maxCd = Math.max(
                      0.1,
                      hud.p2.skillMaxCooldowns?.[idx] || bossMeta?.cooldown || sk.cooldown || 1
                    );
                    const cdRatio = cd > 0 ? Math.min(1, cd / maxCd) : 0;
                    const keyLabel = isBossP2
                      ? `B${idx + 1}`
                      : formatKeyCode(
                          idx === 0
                            ? settings.p2Keys.skill1
                            : idx === 1
                              ? settings.p2Keys.skill2
                              : settings.p2Keys.skill3
                        );
                    const skillName = isBossP2 && bossMeta
                      ? bossMeta.name
                      : hud.p2.isRageActive && sk.rageName
                        ? sk.rageName
                        : sk.name;
                    return (
                      <div
                        key={bossMeta?.id || sk.id}
                        className={`relative overflow-hidden ${isBossP2 ? 'w-24 md:w-28' : 'w-20 md:w-24'} p-2 rounded-lg border bg-[#141824]/90 ${
                          locked
                            ? 'border-rose-500/50 opacity-60'
                            : cd > 0
                              ? isBossP2
                                ? 'border-purple-500/40'
                                : 'border-slate-700'
                              : isBossP2
                                ? 'border-rose-500/60'
                                : 'border-blue-500/60'
                        }`}
                      >
                        {cd > 0 && !locked && (
                          <div
                            className={`absolute inset-y-0 left-0 transition-all duration-75 ${
                              isBossP2 ? 'bg-purple-500/20' : 'bg-sky-500/15'
                            }`}
                            style={{ width: `${cdRatio * 100}%` }}
                          />
                        )}
                        <div className="relative flex items-center justify-between text-[10px] font-mono-num text-slate-400">
                          <span className={`font-bold ${isBossP2 ? 'text-purple-300' : 'text-white'}`}>
                            {keyLabel}
                          </span>
                          <span
                            className={
                              locked
                                ? 'text-rose-400 font-bold'
                                : cd > 0
                                  ? 'text-amber-300 font-bold'
                                  : isBossP2
                                    ? 'text-rose-400 font-semibold'
                                    : 'text-emerald-400 font-semibold'
                            }
                          >
                            {locked ? 'LOCKED' : cd > 0 ? `${cd.toFixed(1)}s` : 'READY'}
                          </span>
                        </div>
                        <div className="relative text-[11px] font-semibold text-white truncate mt-0.5">
                          {skillName}
                        </div>
                      </div>
                    );
                  });
                })()}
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

      {/* Bot Anti-Farm Rage Intro Overlay (Match 21) */}
      {botRageIntroOpen && !matchResult && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl border-2 border-rose-500/80 bg-[#140A0E]/95 p-6 shadow-2xl shadow-rose-950/80 text-center space-y-4">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-600/25 border border-rose-400/60 text-rose-200 text-xs font-extrabold uppercase tracking-wider">
              <Flame className="w-3.5 h-3.5 text-rose-400" />
              Cảnh báo — Bot nổi điên (Trận 21)
            </div>
            <div className="mx-auto w-28 h-28 rounded-2xl border border-rose-500/60 bg-[#0B0609] flex items-center justify-center shadow-inner shadow-rose-500/20">
              <CanvasCharacterPreview
                charId={config.p2CharacterId}
                skinId={config.p2SkinId || null}
                width={100}
                height={100}
              />
            </div>
            <div className="space-y-1.5">
              <div className="font-display text-2xl font-extrabold uppercase text-rose-300">
                Bot {getCharacterById(config.p2CharacterId).name}
              </div>
              <p className="text-sm sm:text-base font-bold text-white leading-relaxed bg-rose-950/50 border border-rose-500/30 rounded-xl px-4 py-3">
                “Này đừng có cày 1 cách mất dạy như vậy chứ, đm. Trận này t không tha đâu!”
              </p>
            </div>
            <div className="text-xs font-mono-num font-bold text-amber-300">
              Buff Bot: Máu x2 · Sát thương x2 · Giảm 50% hồi chiêu
            </div>
            <button
              type="button"
              onClick={() => {
                soundEngine.playSfx('rage');
                setBotRageIntroOpen(false);
                engineRef.current?.setPaused(false);
              }}
              className="w-full min-h-[46px] rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-display text-xl font-extrabold uppercase tracking-wide transition-colors"
            >
              Chấp Nhận — Vào Trận!
            </button>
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
              {isOnline && (
                <button
                  onClick={() => {
                    soundEngine.playSfx('click');
                    setShowPingModal((prev) => !prev);
                  }}
                  className="w-full py-2.5 min-h-[44px] bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/45 text-emerald-200 font-semibold rounded-lg flex items-center justify-center gap-2 text-sm"
                >
                  <Wifi className="w-4 h-4" />
                  Xem Ping Mọi Người (Tab)
                </button>
              )}
              <button
                onClick={openTouchEditor}
                className="w-full py-3 min-h-[44px] bg-sky-600/25 hover:bg-sky-600/35 border border-sky-500/50 text-sky-200 font-semibold rounded-lg flex items-center justify-center gap-2"
              >
                <SlidersHorizontal className="w-4 h-4" />
                Chỉnh nút Mobile (Joystick / Vị trí)
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => {
                    soundEngine.playSfx('click');
                    onUpdateSettings({ ...settings, showFps: !settings.showFps });
                  }}
                  className={`py-2.5 min-h-[44px] rounded-lg border text-xs font-semibold transition-colors ${
                    settings.showFps
                      ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                      : 'bg-[#0F131F] border-slate-700 text-slate-300'
                  }`}
                >
                  FPS: {settings.showFps ? 'Bật' : 'Tắt'}
                </button>
                <button
                  onClick={() => {
                    soundEngine.playSfx('click');
                    const order = ['potato', 'low', 'medium', 'high'] as const;
                    const idx = order.indexOf(settings.graphicsQuality);
                    const nextQ = order[(idx + 1) % order.length];
                    onUpdateSettings({ ...settings, graphicsQuality: nextQ });
                  }}
                  className={`py-2.5 min-h-[44px] rounded-lg border text-xs font-semibold transition-colors ${
                    settings.graphicsQuality === 'potato'
                      ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                      : 'bg-[#0F131F] border-slate-700 text-slate-200'
                  }`}
                >
                  Đồ họa: {settings.graphicsQuality.toUpperCase()}
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <button
                  onClick={() => {
                    soundEngine.playSfx('click');
                    onUpdateSettings({ ...settings, hudStyle: slimHud ? 'classic' : 'compact' });
                  }}
                  className={`py-2.5 min-h-[44px] rounded-lg border text-[11px] font-semibold transition-colors ${
                    slimHud
                      ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                      : 'bg-[#0F131F] border-slate-700 text-slate-300'
                  }`}
                >
                  HUD: {slimHud ? 'Gọn' : 'Cổ điển'}
                </button>
                <button
                  onClick={() => {
                    soundEngine.playSfx('click');
                    onUpdateSettings({ ...settings, showWeatherChip: !showWeatherChip });
                  }}
                  className={`py-2.5 min-h-[44px] rounded-lg border text-[11px] font-semibold transition-colors ${
                    showWeatherChip
                      ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                      : 'bg-[#0F131F] border-slate-700 text-slate-300'
                  }`}
                >
                  Thời tiết: {showWeatherChip ? 'Hiện' : 'Ẩn'}
                </button>
                <button
                  onClick={() => {
                    soundEngine.playSfx('click');
                    onUpdateSettings({ ...settings, hudAutoFade: !hudAutoFadeOn });
                  }}
                  className={`py-2.5 min-h-[44px] rounded-lg border text-[11px] font-semibold transition-colors ${
                    hudAutoFadeOn
                      ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                      : 'bg-[#0F131F] border-slate-700 text-slate-300'
                  }`}
                >
                  Tự mờ: {hudAutoFadeOn ? 'Bật' : 'Tắt'}
                </button>
              </div>
              {!isOnline && (
                <button
                  onClick={() => {
                    soundEngine.playSfx('click');
                    requestRematch();
                  }}
                  disabled={bossRematchBlocked}
                  className="w-full py-3 min-h-[44px] bg-slate-800 hover:bg-slate-700 text-white font-semibold rounded-lg flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <RotateCcw className="w-4 h-4" />
                  {bossRematchBlocked ? 'Hết lượt Boss hôm nay' : 'Đấu lại từ đầu'}
                </button>
              )}
              <button
                onClick={() => {
                  soundEngine.playSfx('click');
                  if (isOnline && onOnlineLeave) {
                    onOnlineLeave();
                  } else if (
                    config.towerFloor &&
                    !isOnline &&
                    !matchResult &&
                    towerResumeRun &&
                    engineRef.current &&
                    onTowerSaveResume
                  ) {
                    const snap = engineRef.current.exportTowerResumeSnapshot(towerResumeRun);
                    if (snap) {
                      onTowerSaveResume(snap);
                      onExitMenu(true);
                      return;
                    }
                    onExitMenu(false);
                  } else {
                    onExitMenu(false);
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
      {matchResult && (() => {
        const localWon =
          !isOnlineSpectator &&
          (matchResult.winnerTeam ??
            (matchResult.winner === 'p1' ? 0 : matchResult.winner === 'p2' ? 1 : 'draw')) === localTeam;
        const victoryCosmetic = localWon ? getCosmeticById(config.p1VictoryEffect) : undefined;
        return (
        <div
          className="fixed inset-0 z-30 bg-black/80 flex items-center justify-center p-3 sm:p-4"
          style={
            victoryCosmetic
              ? {
                  background: `radial-gradient(circle at center, ${victoryCosmetic.primaryColor}33 0%, rgba(0,0,0,0.88) 70%)`,
                }
              : undefined
          }
        >
          <div
            className="bg-[#141824] border rounded-2xl p-4 sm:p-6 md:p-8 w-full max-w-2xl max-h-[92dvh] overflow-y-auto space-y-4 sm:space-y-6"
            style={
              victoryCosmetic
                ? {
                    borderColor: victoryCosmetic.primaryColor,
                    boxShadow: `0 0 42px ${victoryCosmetic.primaryColor}45`,
                  }
                : { borderColor: '#334155' }
            }
          >
            <div className="text-center space-y-1">
              {victoryCosmetic && (
                <div
                  className="inline-block px-2.5 py-0.5 mb-1 rounded text-[10px] font-bold uppercase tracking-widest border"
                  style={{
                    color: victoryCosmetic.primaryColor,
                    borderColor: `${victoryCosmetic.primaryColor}66`,
                    backgroundColor: `${victoryCosmetic.primaryColor}18`,
                  }}
                >
                  {victoryCosmetic.victoryKind === 'blue_lightning' ? 'Hiệu ứng thắng' : 'Hiệu ứng kết liễu'}: {victoryCosmetic.name.replace(/^Kết Liễu:\s*/i, '')}
                </div>
              )}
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
                <div className="flex items-center gap-3 font-mono-num">
                  <span>+{matchResult.coinsEarned} Coins</span>
                  {(matchResult.ticketsEarned || 0) > 0 && (
                    <span className="text-fuchsia-300">+{matchResult.ticketsEarned} Vé Gacha</span>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">
                {matchResult.coinBreakdown.map((b, i) => (
                  <span key={i}>
                    {b.amount > 0 ? (
                      <>
                        {b.label}: <strong className="text-slate-200">+{b.amount}</strong>
                      </>
                    ) : (
                      b.label
                    )}
                  </span>
                ))}
              </div>
              {matchResult.mode === 'boss' && matchResult.winner === 'p1' && (
                <div className="text-xs font-bold text-fuchsia-300">
                  +{getBossWinRankPoints(matchResult.botDifficulty, Boolean(matchResult.bossNoHpLost))} RP
                  <span className="font-normal text-slate-400">
                    {' '}
                    (Boss {String(matchResult.botDifficulty).toUpperCase()}
                    {matchResult.bossNoHpLost ? ' · Không mất máu' : ''})
                  </span>
                </div>
              )}
              {matchResult.mode === 'boss' && matchResult.winner === 'p2' && (
                <div className="text-xs font-bold text-rose-400">
                  {getBossLossRankPoints(matchResult.botDifficulty, matchResult.totalRounds)} RP
                  <span className="font-normal text-slate-400">
                    {' '}
                    (Thua Boss {String(matchResult.botDifficulty).toUpperCase()}
                    {(matchResult.totalRounds ?? 1) >= 4 ? ` · Bo${matchResult.totalRounds}` : ''})
                  </span>
                </div>
              )}
              {matchResult.mode === 'vs_bot' &&
                matchResult.winner === 'p1' &&
                getBotWinRankPoints(matchResult.botDifficulty, matchResult.totalRounds) > 0 && (
                  <div className="text-xs font-bold text-sky-300">
                    +{getBotWinRankPoints(matchResult.botDifficulty, matchResult.totalRounds)} RP
                    <span className="font-normal text-slate-400">
                      {' '}
                      (Thắng Bot {String(matchResult.botDifficulty).toUpperCase()} · Bo{matchResult.totalRounds ?? 3})
                    </span>
                  </div>
                )}
              {matchResult.mode === 'vs_bot' &&
                matchResult.winner === 'p2' &&
                getBotLossRankPoints(matchResult.botDifficulty, matchResult.totalRounds) < 0 && (
                  <div className="text-xs font-bold text-rose-400">
                    {getBotLossRankPoints(matchResult.botDifficulty, matchResult.totalRounds)} RP
                    <span className="font-normal text-slate-400">
                      {' '}
                      (Thua Bot {String(matchResult.botDifficulty).toUpperCase()} · Bo{matchResult.totalRounds ?? 3})
                    </span>
                  </div>
                )}
              {(matchResult.mode === 'online_host' || matchResult.mode === 'online_guest') &&
                matchResult.onlineQueueMode === 'ranked' &&
                typeof matchResult.rankDelta === 'number' && (
                  <div
                    className={`text-xs font-bold font-mono-num ${
                      matchResult.rankDelta >= 0 ? 'text-emerald-300' : 'text-rose-300'
                    }`}
                  >
                    RANKED: {matchResult.rankDelta >= 0 ? `+${matchResult.rankDelta}` : matchResult.rankDelta} RP
                  </div>
                )}
              {(matchResult.mode === 'online_host' || matchResult.mode === 'online_guest') &&
                matchResult.onlineQueueMode === 'unranked' && (
                  <div className="text-xs font-semibold text-slate-400">
                    UNRANKED: Không cộng/trừ điểm RP
                  </div>
                )}
              {matchResult.unlockedAchievements.length > 0 && (
                <div className="pt-1 flex items-center gap-1.5 text-xs text-emerald-400 font-semibold">
                  <Flame className="w-3.5 h-3.5" />
                  Mở khóa {matchResult.unlockedAchievements.length} thành tích mới!
                </div>
              )}
            </div>

            {/* Co-op Raid Boss Contribution Rewards */}
            {matchResult.raidContributions && matchResult.raidContributions.length > 0 && (
              <div className="bg-[#0F131F] border border-fuchsia-500/40 rounded-xl p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs sm:text-sm font-bold uppercase tracking-wide text-fuchsia-300">
                    <Crown className="w-4 h-4 text-amber-400" />
                    Tổng kết đóng góp Raid Boss
                  </span>
                  <span className="text-[10px] font-mono-num text-slate-400">
                    {matchResult.raidClearTimeMs
                      ? `Clear: ${(matchResult.raidClearTimeMs / 1000).toFixed(1)}s · `
                      : ''}
                    Chia theo % Sát Thương · Trần tổng 4.000 Xu
                  </span>
                </div>
                <div className="space-y-1.5">
                  {matchResult.raidContributions.map((rc) => (
                    <div
                      key={`${rc.fighterIndex}_${rc.playerName}`}
                      className="grid grid-cols-[minmax(0,1fr)_auto_auto] sm:grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 px-2.5 py-2 rounded-lg bg-[#141824] border border-slate-800 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-white truncate">{rc.playerName}</span>
                          <span
                            className={`px-1.5 py-0.2 rounded text-[9px] font-bold ${
                              rc.survived
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-rose-500/20 text-rose-300'
                            }`}
                          >
                            {rc.survived ? 'Sống' : 'Gục'}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono-num">
                          DMG: {rc.damageDealt.toLocaleString()} · Cơ chế: {rc.mechanicScore} · Hỗ trợ: {rc.supportScore}
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-fuchsia-500/15 border border-fuchsia-500/35 text-fuchsia-200 font-mono-num text-[11px] font-bold">
                        {Math.round(rc.shareRatio * 100)}%
                      </span>
                      <div className="font-mono-num font-bold text-right min-w-[78px] leading-tight">
                        <div className="text-amber-300">+{rc.coinsAwarded} Xu</div>
                        {(rc.ticketsAwarded || 0) > 0 && (
                          <div className="text-[10px] text-fuchsia-300">+{rc.ticketsAwarded} Vé</div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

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

            {/* Nearest Goal Progress Card */}
            {(() => {
              const { primary, secondary } = computeNearestGoals(saveData, matchResult);
              if (!primary) return null;
              return (
                <div className="bg-[#0F131F] border border-slate-700/80 rounded-xl p-3.5 sm:p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="px-1.5 py-0.5 rounded text-[10px] font-extrabold uppercase tracking-wider shrink-0"
                        style={{
                          color: primary.accentColor,
                          backgroundColor: `${primary.accentColor}22`,
                          border: `1px solid ${primary.accentColor}55`,
                        }}
                      >
                        {primary.badge}
                      </span>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 truncate">
                        Mục tiêu gần nhất
                      </span>
                    </div>
                    <span className="font-mono-num text-[11px] font-semibold text-slate-300 shrink-0">
                      {primary.detail}
                    </span>
                  </div>
                  <div className="text-sm font-bold text-white leading-snug">
                    {primary.headline}
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${Math.max(4, Math.round(primary.progress * 100))}%`,
                        backgroundColor: primary.accentColor,
                      }}
                    />
                  </div>
                  {secondary && (
                    <div className="text-[11px] text-slate-400 pt-0.5 truncate">
                      Tiếp theo: <span className="text-slate-200 font-semibold">{secondary.headline}</span>
                    </div>
                  )}
                </div>
              );
            })()}

            <div className="flex flex-wrap gap-3">
              {isOnline ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playSfx('click');
                      setChatOpen((prev) => !prev);
                    }}
                    className="relative px-4 py-3 bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-500/50 text-emerald-200 font-display text-lg font-bold uppercase rounded-lg flex items-center justify-center gap-2"
                  >
                    <MessageSquare className="w-4 h-4" />
                    Chat Phòng
                    {unreadChat > 0 && !chatOpen && (
                      <span className="px-1.5 py-0.5 rounded-full bg-red-600 text-white font-mono-num text-[10px] font-extrabold">
                        {unreadChat}
                      </span>
                    )}
                  </button>
                  {isOnlinePlayer && (
                    <button
                      type="button"
                      disabled={finisherCooldown}
                      onClick={triggerMyFinisher}
                      className="px-4 py-3 bg-fuchsia-600/25 hover:bg-fuchsia-600/40 disabled:opacity-50 border border-fuchsia-400/60 text-fuchsia-200 font-display text-lg font-bold uppercase rounded-lg flex items-center justify-center gap-2"
                      title="Cả người thắng lẫn người thua đều có thể kích hoạt hiệu ứng kết liễu!"
                    >
                      <Star className="w-4 h-4" />
                      {finisherCooldown ? 'Đang kích hoạt...' : 'Hiệu ứng kết liễu'}
                    </button>
                  )}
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
                      requestRematch();
                    }}
                    disabled={bossRematchBlocked}
                    className="flex-1 py-3 bg-red-600 hover:bg-red-500 text-white font-display text-xl font-bold uppercase rounded-lg flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-red-600"
                  >
                    <RotateCcw className="w-4 h-4" />
                    {bossRematchBlocked ? 'Hết lượt Boss' : 'Đánh tiếp ngay'}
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
        );
      })()}

      {/* Live Network & All-Players Ping Inspector (Tab or Click Ping Pill) */}
      {isOnline && showPingModal && !matchResult && (
        <div
          className="fixed inset-0 z-40 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
          onClick={() => setShowPingModal(false)}
        >
          <div
            className="bg-[#101421]/95 border border-slate-700 rounded-2xl w-full max-w-lg max-h-[85dvh] overflow-hidden shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-2 bg-[#141824]">
              <div className="flex items-center gap-2 min-w-0">
                <Wifi className="w-4 h-4 text-emerald-400 shrink-0" />
                <div className="min-w-0">
                  <div className="font-display text-lg font-bold uppercase text-white leading-none">
                    Bảng Ping & Kết Nối ({onlineRosterPlayers.length})
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                    Phòng #{onlineConn.room?.code || '---'} · Nhấn Tab hoặc ra ngoài để đóng
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPingModal(false)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white"
                aria-label="Đóng bảng ping"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 space-y-2 overflow-y-auto">
              {onlineRosterPlayers.map((m) => {
                const isSelf = m.id === onlineConn.memberId;
                const isRoomHost = onlineConn.room?.host.id === m.id;
                const pingVal = getMemberPing(m);
                const jitterVal = getMemberJitter(m);
                const qualityLabel =
                  !m.connected
                    ? 'Mất kết nối'
                    : pingVal === null
                      ? 'Đang đo...'
                      : pingVal <= 60
                        ? 'Rất mượt'
                        : pingVal <= 110
                          ? 'Ổn định'
                          : pingVal <= 160
                            ? 'Hơi lag'
                            : 'Lag cao';

                return (
                  <div
                    key={m.id}
                    className={`px-3 py-2.5 rounded-xl border flex items-center justify-between gap-3 ${
                      isSelf
                        ? 'bg-amber-500/10 border-amber-500/40'
                        : 'bg-[#0B0D14] border-slate-800'
                    }`}
                  >
                    <div className="min-w-0 flex items-center gap-2.5">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase shrink-0 ${
                          m.team === 0
                            ? 'bg-red-500/20 text-red-300 border border-red-500/30'
                            : m.team === 1
                              ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                              : 'bg-violet-500/20 text-violet-300 border border-violet-500/30'
                        }`}
                      >
                        {m.team === 0 ? 'ĐỘI ĐỎ' : m.team === 1 ? 'ĐỘI XANH' : 'KHÁN GIẢ'}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-white truncate">
                          {isRoomHost && <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                          <span className="truncate">{m.name}</span>
                          {isSelf && (
                            <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 font-bold">
                              BẠN
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400 flex flex-wrap items-center gap-x-2">
                          <span>{qualityLabel}</span>
                          {jitterVal !== null && m.connected && (
                            <span className="font-mono-num text-slate-500">
                              Dao động ±{jitterVal}ms
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`font-mono-num text-xs font-extrabold px-2.5 py-1 rounded-lg border ${
                          !m.connected
                            ? 'bg-red-950/75 border-red-500/40 text-red-300'
                            : pingChipTone(pingVal)
                        }`}
                      >
                        {!m.connected
                          ? 'OFFLINE'
                          : pingVal !== null
                            ? `${pingVal} ms`
                            : '-- ms'}
                      </span>
                    </div>
                  </div>
                );
              })}

              {onlineConn.pingMs !== null && (
                <div className="p-2.5 rounded-xl bg-emerald-950/35 border border-emerald-500/30 text-[11px] text-emerald-200 flex items-center justify-between gap-2">
                  <span>Máy chủ xử lý trận đấu trực tiếp (Công bằng Host &amp; Guest):</span>
                  <span className="font-mono-num font-extrabold text-white">
                    Ping của bạn ~{onlineConn.pingMs} ms
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Non-blocking Floating Emote & Quick-Chat Bubbles */}
      {isOnline && floatingEmotes.length > 0 && (
        <div className="pointer-events-none fixed inset-x-0 top-20 sm:top-24 z-30 flex flex-col items-center gap-1.5 px-3">
          {floatingEmotes.map((ev) => {
            const isRed = ev.senderTeam === 0;
            const isBlue = ev.senderTeam === 1;
            const borderCls = isRed
              ? 'border-red-400/70 bg-red-950/75'
              : isBlue
                ? 'border-sky-400/70 bg-sky-950/75'
                : 'border-violet-400/70 bg-violet-950/75';
            return (
              <div
                key={ev.id}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-full border backdrop-blur-md shadow-xl animate-in fade-in zoom-in-95 duration-200 ${borderCls}`}
              >
                <span className={`text-[11px] font-bold ${isRed ? 'text-red-200' : isBlue ? 'text-sky-200' : 'text-violet-200'}`}>
                  {ev.senderName}
                </span>
                {ev.kind === 'emoji' ? (
                  <span className="text-2xl leading-none">{ev.value}</span>
                ) : (
                  <span className="text-xs sm:text-sm font-bold text-white">{ev.value}</span>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Online Emote (Emoji w/ Suggested) & Quick-Chat Popover */}
      {isOnline && emoteOpen && (
        <div className="fixed right-3 top-20 sm:right-4 sm:top-24 z-40 w-[calc(100%-1.5rem)] max-w-xs rounded-2xl border border-amber-400/50 bg-[#101421]/95 backdrop-blur-md shadow-2xl p-3 space-y-2.5 touch-auto">
          <div className="flex items-center justify-between gap-2">
            <span className="font-display text-base font-bold uppercase text-amber-300">
              Emote &amp; Chat Nhanh
            </span>
            <button
              type="button"
              onClick={() => setEmoteOpen(false)}
              className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
              aria-label="Đóng bảng emote"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="space-y-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300/80">
              Đề xuất hay dùng
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {suggestedEmotes.map((emoji) => (
                <button
                  key={`sug_${emoji}`}
                  type="button"
                  onClick={() => handleSendEmote('emoji', emoji)}
                  className="h-10 rounded-xl bg-amber-500/15 hover:bg-amber-500/30 border border-amber-400/40 text-xl flex items-center justify-center active:scale-90 transition-transform"
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Tất cả Emote
            </div>
            <div className="grid grid-cols-8 gap-1">
              {EMOTE_PALETTE.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => handleSendEmote('emoji', emoji)}
                  className="h-8 rounded-lg bg-[#1A2030] hover:bg-slate-700 text-lg flex items-center justify-center active:scale-90 transition-transform"
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1 pt-1 border-t border-slate-800">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Câu chat nhanh
            </div>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_CHAT_PHRASES.map((phrase) => (
                <button
                  key={phrase}
                  type="button"
                  onClick={() => handleSendEmote('text', phrase)}
                  className="px-2.5 py-1.5 rounded-lg bg-[#1A2030] hover:bg-emerald-600/30 border border-slate-700 hover:border-emerald-400/60 text-xs font-semibold text-slate-100 active:scale-95 transition-all"
                >
                  {phrase}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Non-blocking Live Floating Chat Feed while Chat Drawer is closed */}
      {isOnline && !chatOpen && liveChatToasts.length > 0 && !matchResult && (
        <div className="pointer-events-none fixed left-3 bottom-24 sm:bottom-20 z-20 max-w-xs space-y-1">
          {liveChatToasts.map((msg) => (
            <div
              key={msg.id}
              className="bg-[#0B0D14]/82 backdrop-blur-sm border border-slate-700/80 rounded-lg px-2.5 py-1.5 text-xs shadow-lg break-words"
            >
              <span
                className={`font-bold mr-1.5 ${
                  msg.senderTeam === 0 || msg.senderRole === 'host'
                    ? 'text-red-400'
                    : msg.senderTeam === 1 || msg.senderRole === 'guest'
                      ? 'text-sky-400'
                      : 'text-violet-300'
                }`}
              >
                {msg.senderName}:
              </span>
              <span className="text-slate-100">{msg.text}</span>
            </div>
          ))}
        </div>
      )}

      {/* Live In-Match Online Room Chat Drawer */}
      {isOnline && chatOpen && (
        <div className="fixed right-3 bottom-3 sm:right-4 sm:bottom-4 z-40 w-[calc(100%-1.5rem)] max-w-sm max-h-[54dvh] bg-[#101421]/95 backdrop-blur-md border border-slate-700 rounded-xl shadow-2xl flex flex-col overflow-hidden select-text touch-auto">
          <div className="px-3.5 py-2.5 border-b border-slate-800 flex items-center justify-between gap-2 bg-[#141824]/95">
            <div className="flex items-center gap-2 min-w-0">
              <MessageSquare className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="font-display text-base font-bold uppercase text-white truncate">
                Chat Phòng {onlineConn.room ? `#${onlineConn.room.code}` : ''}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setChatOpen(false)}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white"
              aria-label="Đóng chat phòng"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex-1 min-h-[140px] max-h-60 overflow-y-auto py-2 px-1.5 space-y-0.5 text-xs bg-[#1E212B]">
            {onlineConn.chatMessages.length === 0 ? (
              <div className="text-slate-500 italic text-center py-6 px-3">
                Chưa có tin nhắn. Nhấn nút nhanh hoặc nhập tin nhắn bên dưới!
              </div>
            ) : (
              onlineConn.chatMessages.map((msg, idx) => {
                const prev = idx > 0 ? onlineConn.chatMessages[idx - 1] : null;
                const sameSender =
                  prev &&
                  (prev.senderId || prev.senderName) === (msg.senderId || msg.senderName) &&
                  msg.timestamp - prev.timestamp < 180000;
                const timeStr = new Date(msg.timestamp).toLocaleTimeString('vi-VN', {
                  hour: '2-digit',
                  minute: '2-digit',
                });
                const isRed = msg.senderTeam === 0 || msg.senderRole === 'host';
                const isBlue = msg.senderTeam === 1 || msg.senderRole === 'guest';
                const nameColor = isRed
                  ? 'text-rose-400'
                  : isBlue
                    ? 'text-sky-400'
                    : 'text-violet-300';
                const avatarBg = isRed
                  ? 'bg-rose-600'
                  : isBlue
                    ? 'bg-sky-600'
                    : 'bg-violet-600';
                const roleTag =
                  msg.senderRole === 'host'
                    ? 'HOST'
                    : msg.senderRole === 'spectator'
                      ? 'SPEC'
                      : isRed
                        ? 'ĐỎ'
                        : 'XANH';

                if (sameSender) {
                  return (
                    <div
                      key={msg.id}
                      className="group flex items-baseline gap-2.5 pl-[42px] pr-2 py-0.5 rounded hover:bg-[#262A36] transition-colors"
                    >
                      <span className="text-[13px] text-slate-100 leading-snug break-words flex-1">
                        {msg.text}
                      </span>
                      <span className="opacity-0 group-hover:opacity-100 font-mono-num text-[9px] text-slate-500 shrink-0">
                        {timeStr}
                      </span>
                    </div>
                  );
                }

                return (
                  <div
                    key={msg.id}
                    className={`flex items-start gap-2.5 px-2 py-1 rounded hover:bg-[#262A36] transition-colors ${
                      idx > 0 ? 'mt-2' : ''
                    }`}
                  >
                    <div
                      className={`w-7 h-7 rounded-full ${avatarBg} text-white font-display font-bold text-xs flex items-center justify-center shrink-0 mt-0.5 shadow`}
                    >
                      {(msg.senderName || '?').charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap leading-none mb-0.5">
                        <span className={`font-bold text-xs ${nameColor}`}>{msg.senderName}</span>
                        <span className="px-1 py-0.2 rounded bg-slate-800 border border-slate-700 text-[8px] font-mono-num font-bold text-slate-300">
                          {roleTag}
                        </span>
                        <span className="font-mono-num text-[9px] text-slate-500">{timeStr}</span>
                      </div>
                      <div className="text-[13px] text-slate-100 leading-snug break-words">
                        {msg.text}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
            <div ref={chatEndRef} />
          </div>

          <div className="px-3 pt-2 pb-1.5 border-t border-slate-800/80 flex flex-wrap gap-1.5 bg-[#101421]">
            {QUICK_CHAT_PHRASES.map((phrase) => (
              <button
                key={phrase}
                type="button"
                onClick={() => handleQuickChat(phrase)}
                className="px-2 py-1 rounded bg-[#1A2030] hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold text-slate-200 transition-colors"
              >
                {phrase}
              </button>
            ))}
          </div>

          <form onSubmit={handleSendRoomChat} className="p-2.5 pt-1 flex items-center gap-2 bg-[#101421]">
            <input
              ref={chatInputRef}
              type="text"
              maxLength={200}
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Nhắn tin (Enter gửi)..."
              className="flex-1 min-h-[38px] px-3 py-1.5 bg-[#0B0D14] border border-slate-700 focus:border-emerald-500 rounded-lg text-sm sm:text-xs text-white outline-none"
            />
            <button
              type="submit"
              disabled={!chatInput.trim()}
              className="px-3 min-h-[38px] bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white rounded-lg text-xs font-bold flex items-center gap-1 shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              Gửi
            </button>
          </form>
        </div>
      )}

      {hud && config.mode === 'practice' && config.isTutorial && !matchResult && (
        <PracticeTutorialHud
          hud={hud}
          settings={settings}
          alreadyCompleted={Boolean(saveData.tutorialCompleted)}
          onFillRage={() => engineRef.current?.fillPracticeRage()}
          onSetDummyBehavior={(behavior) => updateTrainingOpt({ dummyBehavior: behavior })}
          onResetPositions={() => engineRef.current?.resetPracticePositions()}
          onComplete={(rewardCoins) => onTutorialComplete?.(rewardCoins)}
          onExitMenu={() => onExitMenu(false)}
        />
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
