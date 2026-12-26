import { Component, ErrorInfo, ReactNode, useEffect, useRef, useState } from 'react';
import { Award, BellRing, MessageSquare, ShieldAlert, Sparkles, X } from 'lucide-react';
import { MainMenu, ScreenName } from './components/MainMenu';
import { PlaySetup } from './components/PlaySetup';
import { CharacterGallery } from './components/CharacterGallery';
import { ShopScreen } from './components/ShopScreen';
import { SettingsScreen } from './components/SettingsScreen';
import { CreditsScreen, StatisticsScreen } from './components/StatsAndCredits';
import { MissionsScreen } from './components/MissionsScreen';
import { BattleArena } from './components/BattleArena';
import { OnlineLobby } from './components/OnlineLobby';
import { SocialPanel } from './components/SocialPanel';
import { ComboHighlightModal } from './components/ComboHighlightModal';
import { WhatsNewModal } from './components/WhatsNewModal';
import { DailyWheelModal, DailyWheelOutcome } from './components/DailyWheelModal';
import { AdminModal } from './components/AdminModal';
import { LeaderboardScreen } from './components/LeaderboardScreen';
import { PlayerProfileModal } from './components/PlayerProfileModal';
import { LoadingScreen } from './components/LoadingScreen';
import { ButtonFxLayer } from './components/ButtonFxLayer';
import { TowerModal, TowerRunState } from './components/TowerModal';
import { BountyModal } from './components/BountyModal';
import { PRACTICE_MAP } from './game/maps';
import {
  TOWER_HEAL_RATIO,
  TOWER_ENTRY_FEE_COINS,
  TOWER_ROUND_TIME_SEC,
  TOWER_TOTAL_FLOORS,
  TowerBattleResumeSnapshot,
  TowerDifficulty,
  buildTowerAccessoryLevelsMap,
  clearTowerResumeSnapshot,
  getTowerFloorDifficulty,
  getTowerTotalRewardsForClearedFloor,
  isTowerBossFloor,
  loadTowerResumeSnapshot,
  rollRandomTowerMapId,
  rollTowerAccessoryChoices,
  saveTowerResumeSnapshot,
} from './game/tower';
import { isGameAssetsPreloaded } from './game/preloader';
import { CHARACTERS } from './game/characters';
import { getAuthToken } from './game/authToken';
import {
  createDefaultSaveWithSettings,
  loadDeviceSettings,
  loadSaveData,
  persistDeviceSettings,
  persistSaveData,
  STARTER_CHARACTER_IDS,
} from './game/storage';
import { soundEngine } from './game/audio';
import { onlineClient } from './game/onlineClient';
import { CloudProfileSyncData, GiftCodeEntry, socialClient } from './game/socialClient';
import { RAID_BOSS_ID } from './game/raidBoss';
import { BOSS_DAILY_LIMIT, canFightBossToday, consumeBossAttempt, getBossAttemptsLeft, sanitizeBossDaily } from './game/bossDaily';
import { TOWER_DAILY_LIMIT, canClimbTowerToday, consumeTowerAttempt, getTowerAttemptsLeft, sanitizeTowerDaily } from './game/towerDaily';
import {
  RANK_BALANCE,
  TITLES_CATALOG,
  getBossLossRankPoints,
  getBossWinRankPoints,
  getBotLossRankPoints,
  getBotWinRankPoints,
} from './game/ranks';
import { computeBestEquippedSkins, sanitizeEquippedSkins, sanitizeOwnedSkins, sanitizeShowcaseSkins } from './game/skins';
import {
  evaluateAllCharsMaxLevelAchievement,
  evaluateCollectionAchievements,
  evaluateOnlineAchievements,
} from './game/achievementEvaluator';
import { trimClipToNearKo } from './game/comboHighlight';
import {
  getCosmeticById,
  sanitizeEquippedCosmetic,
  sanitizeOwnedCosmetics,
} from './game/cosmetics';
import {
  applyDailyWheelReward,
  canSpinDailyWheel,
  WheelSegmentDef,
} from './game/dailyWheel';
import {
  ACCESSORIES,
  ACHIEVEMENTS,
  DEFAULT_ACCESSORY_SLOTS,
  EMPTY_CHARACTER_UPGRADE_PROGRESS,
  getAccessorySlotUpgradeCost,
  getAccessoryUpgradeCost,
  getCharacterUpgradeCost,
  getExpertWinsForChar,
  hasAffordableAccessory,
  hasAffordableCharacter,
  isCharacterUpgradeMissionComplete,
  MAX_ACCESSORY_LEVEL,
  MAX_ACCESSORY_SLOTS,
  MAX_CHARACTER_LEVEL,
  REQUIRED_EXPERT_WINS_TO_UNLOCK,
  sanitizeAccessorySlots,
} from './game/shopData';
import {
  applyMatchToMissions,
  countClaimableMissions,
  getDailyMissions,
  getWeeklyMissions,
  syncMissionPeriods,
} from './game/missions';
import {
  CharacterSkinDef,
  ComboHighlightClip,
  GameSettings,
  MatchConfig,
  MatchResult,
  MissionFrequency,
  OnlineRoomState,
  SaveData,
} from './game/types';

interface ErrorBoundaryProps {
  children: ReactNode;
  onResetScreen?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = { hasError: false };

  public static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  public componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Prevent unhandled crash from unmounting the entire UI cleanly
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[100dvh] bg-[#0B0D14] text-slate-100 flex items-center justify-center p-4 sm:p-6">
          <div className="bg-[#141824] border border-slate-700 rounded-2xl p-6 max-w-md w-full text-center space-y-4">
            <h1 className="font-display text-3xl font-bold uppercase text-amber-400">
              Frx Arena!
            </h1>
            <p className="text-sm text-slate-300">
              Trò chơi vừa gặp sự cố tạm thời và đã tự động bảo vệ dữ liệu của bạn.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => {
                  this.props.onResetScreen?.();
                  this.setState({ hasError: false });
                }}
                className="flex-1 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold rounded-lg text-sm"
              >
                Quay về Menu
              </button>
              <button
                onClick={() => window.location.reload()}
                className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-700 text-white font-semibold rounded-lg text-sm"
              >
                Tải lại trang
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function cloudProfileToSaveData(
  cp: CloudProfileSyncData,
  currentSettings: GameSettings
): SaveData {
  const ownedSkins = sanitizeOwnedSkins(cp.ownedSkins);
  const equippedSkins = sanitizeEquippedSkins(cp.equippedSkins || {}, ownedSkins);
  const unlockedCharacters = Array.from(
    new Set([...STARTER_CHARACTER_IDS, ...(cp.unlockedCharacters || [])])
  );
  const unlockedAccessories = Array.from(new Set(cp.unlockedAccessories || []));
  const characterLevels: Record<string, number> = {};
  for (const cid of unlockedCharacters) {
    const rawLvl = Number(cp.characterLevels?.[cid]);
    characterLevels[cid] = Number.isFinite(rawLvl)
      ? Math.max(1, Math.min(MAX_CHARACTER_LEVEL, Math.floor(rawLvl)))
      : 1;
  }
  const accessoryLevels: Record<string, number> = {};
  for (const aid of unlockedAccessories) {
    const rawLvl = Number(cp.accessoryLevels?.[aid]);
    accessoryLevels[aid] = Number.isFinite(rawLvl)
      ? Math.max(1, Math.min(MAX_ACCESSORY_LEVEL, Math.floor(rawLvl)))
      : 1;
  }
  const validTitles = new Set(TITLES_CATALOG.map((t) => t.id));
  const unlockedTitles = Array.from(
    new Set([
      'title_rookie',
      ...(cp.unlockedTitles || []).filter((id) => validTitles.has(id)),
    ])
  );
  const equippedTitle =
    cp.equippedTitle && unlockedTitles.includes(cp.equippedTitle)
      ? cp.equippedTitle
      : 'title_rookie';
  const mergedAchievements = Array.from(
    new Set([
      ...(cp.unlockedAchievements || []),
      ...(cp.stats?.unlockedAchievements || []),
    ])
  );

  const accessorySlots = sanitizeAccessorySlots(cp.accessorySlots);
  const ownedCosmetics = sanitizeOwnedCosmetics(cp.ownedCosmetics);

  return {
    coins: Math.max(0, Math.floor(Number(cp.coins ?? 0))),
    unlockedCharacters,
    characterLevels,
    unlockedAccessories,
    accessoryLevels,
    accessorySlots,
    equippedP1Accessories: (cp.equippedP1Accessories || [])
      .filter((id) => unlockedAccessories.includes(id))
      .slice(0, accessorySlots),
    equippedP2Accessories: (cp.equippedP2Accessories || [])
      .filter((id) => unlockedAccessories.includes(id))
      .slice(0, accessorySlots),
    ownedCosmetics,
    equippedProfileFrame: sanitizeEquippedCosmetic(
      cp.equippedProfileFrame,
      ownedCosmetics,
      'profile_frame'
    ),
    equippedNameplate: sanitizeEquippedCosmetic(
      cp.equippedNameplate,
      ownedCosmetics,
      'nameplate'
    ),
    equippedVictoryEffect: sanitizeEquippedCosmetic(
      cp.equippedVictoryEffect,
      ownedCosmetics,
      'victory_effect'
    ),
    equippedModelSwap: null,
    favoriteCharacters: Array.isArray(cp.favoriteCharacters)
      ? cp.favoriteCharacters.filter((id) => unlockedCharacters.includes(id)).slice(-1)
      : [],
    showcaseSkins: sanitizeShowcaseSkins(cp.showcaseSkins, ownedSkins),
    settings: currentSettings,
    stats: {
      matchesPlayed: Math.max(0, Number(cp.stats?.matchesPlayed ?? (cp.wins || 0) + (cp.losses || 0))),
      matchesWon: Math.max(0, Number(cp.stats?.matchesWon ?? cp.wins ?? 0)),
      totalKills: Math.max(0, Number(cp.stats?.totalKills ?? 0)),
      highestCombo: Math.max(0, Number(cp.stats?.highestCombo ?? 0), Number(cp.highestCombo ?? 0)),
      totalDamageDealt: Math.max(0, Number(cp.stats?.totalDamageDealt ?? 0)),
      totalCrits: Math.max(0, Number(cp.stats?.totalCrits ?? 0)),
      totalCoinsEarned: Math.max(0, Number(cp.stats?.totalCoinsEarned ?? 0)),
      unlockedAchievements: mergedAchievements,
      expertWinsByChar: { ...(cp.stats?.expertWinsByChar || {}) },
      expertWins: Math.max(0, Number(cp.stats?.expertWins ?? 0)),
      bossExpertWins: Math.max(0, Number(cp.stats?.bossExpertWins ?? 0)),
      onlineMatchesPlayed: Math.max(0, Number(cp.stats?.onlineMatchesPlayed ?? 0)),
      onlineWins: Math.max(0, Number(cp.stats?.onlineWins ?? 0)),
      onlineWinStreak: Math.max(0, Number(cp.stats?.onlineWinStreak ?? 0)),
      onlineBestWinStreak: Math.max(0, Number(cp.stats?.onlineBestWinStreak ?? 0)),
      characterUpgradeProgress: { ...(cp.stats?.characterUpgradeProgress || {}) },
    },
    missions: syncMissionPeriods(cp.missions),
    redeemedCodes: Array.isArray(cp.redeemedCodes) ? [...cp.redeemedCodes] : [],
    dailyWheel: cp.dailyWheel
      ? {
          lastSpinDate: cp.dailyWheel.lastSpinDate || '',
          totalSpins: Math.max(0, Number(cp.dailyWheel.totalSpins || 0)),
          history: Array.isArray(cp.dailyWheel.history) ? [...cp.dailyWheel.history] : [],
        }
      : { lastSpinDate: '', totalSpins: 0, history: [] },
    bossDaily: sanitizeBossDaily(cp.bossDaily),
    towerDaily: sanitizeTowerDaily(cp.towerDaily),
    ownedSkins,
    equippedSkins,
    skinTickets: Math.max(0, Math.floor(Number(cp.skinTickets ?? 0))),
    skinGachaPity: Math.max(0, Math.floor(Number(cp.skinGachaPity ?? 0))),
    skinGachaLegendaryPity: Math.max(0, Math.floor(Number(cp.skinGachaLegendaryPity ?? 0))),
    skinGachaMythicalPity: Math.max(0, Math.floor(Number(cp.skinGachaMythicalPity ?? 0))),
    unlockedTitles,
    equippedTitle,
    profileHidden: Boolean(cp.profileHidden),
    profileVisibility:
      cp.profileVisibility === 'friends' || cp.profileVisibility === 'private'
        ? cp.profileVisibility
        : cp.profileHidden
          ? 'private'
          : 'public',
    activeBoosts: cp.activeBoosts
      ? {
          luckUntil: Math.max(0, Number(cp.activeBoosts.luckUntil || 0)),
          coinUntil: Math.max(0, Number(cp.activeBoosts.coinUntil || 0)),
          damageUntil: Math.max(0, Number(cp.activeBoosts.damageUntil || 0)),
          regenUntil: Math.max(0, Number(cp.activeBoosts.regenUntil || 0)),
        }
      : { luckUntil: 0, coinUntil: 0, damageUntil: 0, regenUntil: 0 },
    rankPoints: Number.isFinite(cp.rankPoints) ? cp.rankPoints : RANK_BALANCE.INITIAL_POINTS,
    fastestRaidMs: cp.fastestRaidMs ?? null,
    charMatchStats: cp.charStats ? { ...cp.charStats } : {},
    recentMatches: Array.isArray(cp.recentMatches) ? [...cp.recentMatches] : [],
  };
}

export default function App() {
  const [saveData, setSaveData] = useState<SaveData>(() => {
    const deviceSettings = loadDeviceSettings();
    if (getAuthToken()) {
      return createDefaultSaveWithSettings(deviceSettings);
    }
    const localSave = loadSaveData();
    return { ...localSave, settings: deviceSettings };
  });
  const [initialRoomCode, setInitialRoomCode] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const code = new URLSearchParams(window.location.search).get('room');
    return code ? code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '') : null;
  });
  const [screen, setScreen] = useState<ScreenName>(() => {
    if (typeof window === 'undefined') return 'menu';
    const code = new URLSearchParams(window.location.search).get('room');
    return code && code.trim().length >= 4 ? 'online_lobby' : 'menu';
  });
  const [lobbyInstanceKey, setLobbyInstanceKey] = useState(0);
  const [matchInstanceKey, setMatchInstanceKey] = useState(0);
  const [activeMatchConfig, setActiveMatchConfig] = useState<MatchConfig | null>(null);
  const [onlineNames, setOnlineNames] = useState<{ hostName: string; guestName: string } | undefined>(
    undefined
  );
  const [latestHighlights, setLatestHighlights] = useState<ComboHighlightClip[]>([]);
  const [showHighlightModal, setShowHighlightModal] = useState(false);
  const [showDailyWheel, setShowDailyWheel] = useState(false);
  const [showAdminModal, setShowAdminModal] = useState(false);
  const [adminInitialTab, setAdminInitialTab] = useState<'overview' | 'codes' | 'users' | 'broadcast'>('overview');
  const [profileTarget, setProfileTarget] = useState<{ userId?: string; username?: string } | null>(
    null
  );
  const [towerRun, setTowerRun] = useState<TowerRunState | null>(null);
  const [towerEntryError, setTowerEntryError] = useState<string | null>(null);
  const [towerPayingEntry, setTowerPayingEntry] = useState(false);
  const [savedTowerResume, setSavedTowerResume] = useState<TowerBattleResumeSnapshot | null>(() =>
    loadTowerResumeSnapshot()
  );
  const [activeTowerResumeSnap, setActiveTowerResumeSnap] =
    useState<TowerBattleResumeSnapshot | null>(null);
  const [showBountyModal, setShowBountyModal] = useState(false);
  const [socialSnap, setSocialSnap] = useState(() => socialClient.getState());
  const [onlineSnap, setOnlineSnap] = useState(() => onlineClient.getState());
  const [x2CoinBoost, setX2CoinBoost] = useState<boolean>(
    () => socialClient.getState().events.x2CoinBoost
  );
  const [assetsReady, setAssetsReady] = useState<boolean>(() => isGameAssetsPreloaded());
  const [achToasts, setAchToasts] = useState<
    Array<{ key: string; id: string; title: string; rewardCoins: number; rewardTickets: number; exiting: boolean }>
  >([]);
  const prevAchSetRef = useRef<Set<string> | null>(null);
  const prevAchUserIdRef = useRef<string | null>(socialClient.getState().user?.id ?? null);
  const achToastTimersRef = useRef<number[]>([]);
  const saveDataRef = useRef<SaveData>(saveData);
  saveDataRef.current = saveData;
  const wasLoggedInRef = useRef<boolean>(Boolean(getAuthToken()));
  const lastSyncedUserIdRef = useRef<string | null>(null);
  const inFlightPushCountRef = useRef<number>(0);
  const pendingSyncRef = useRef<Promise<unknown> | null>(null);
  // Bản cloudProfile mới nhất đã "xử lý" (áp dụng hoặc đang chờ) – tránh áp lại bản clone cũ ở mỗi lần emit.
  const lastCloudSeqRef = useRef<number>(0);
  // Bản server gửi về trong lúc đang đẩy dữ liệu: giữ lại, áp dụng khi hàng đợi đẩy đã xong.
  const pendingCloudRef = useRef<CloudProfileSyncData | null>(null);

  // Corner achievement unlock banner: display for 5s then smoothly fade out
  useEffect(() => {
    const curUserId = socialSnap.user?.id ?? null;
    const unlocked = Array.isArray(saveData.stats.unlockedAchievements)
      ? saveData.stats.unlockedAchievements
      : [];

    if (prevAchSetRef.current === null || prevAchUserIdRef.current !== curUserId) {
      prevAchUserIdRef.current = curUserId;
      prevAchSetRef.current = new Set(unlocked);
      return;
    }

    const prevSet = prevAchSetRef.current;
    const newlyUnlocked = unlocked.filter((id) => !prevSet.has(id));
    unlocked.forEach((id) => prevSet.add(id));

    if (newlyUnlocked.length === 0) return;

    const added = newlyUnlocked
      .map((id) => {
        const def = ACHIEVEMENTS.find((a) => a.id === id);
        if (!def) return null;
        return {
          key: `${id}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          id,
          title: def.title,
          rewardCoins: Math.max(0, def.reward || 0),
          rewardTickets: Math.max(0, def.ticketReward || 0),
          exiting: false,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    if (added.length === 0) return;
    soundEngine.playSfx('buy');
    setAchToasts((prev) => [...prev.slice(-3), ...added]);

    for (const item of added) {
      const fadeTimer = window.setTimeout(() => {
        setAchToasts((prev) =>
          prev.map((t) => (t.key === item.key ? { ...t, exiting: true } : t))
        );
      }, 5000);
      const removeTimer = window.setTimeout(() => {
        setAchToasts((prev) => prev.filter((t) => t.key !== item.key));
      }, 5620);
      achToastTimersRef.current.push(fadeTimer, removeTimer);
    }
  }, [saveData.stats.unlockedAchievements, socialSnap.user?.id]);

  useEffect(() => {
    return () => {
      achToastTimersRef.current.forEach((tid) => window.clearTimeout(tid));
      achToastTimersRef.current = [];
    };
  }, []);

  const applyCloudProfile = (cp: CloudProfileSyncData) => {
    const synced = cloudProfileToSaveData(cp, saveDataRef.current.settings);
    // Lượt Boss trong ngày chỉ được tăng (client có thể vừa tiêu lượt chưa kịp đẩy lên).
    const local = saveDataRef.current.bossDaily;
    const remote = synced.bossDaily;
    if (local && remote && local.date === remote.date && local.count > remote.count) {
      synced.bossDaily = { date: remote.date, count: local.count };
    }
    const localTower = saveDataRef.current.towerDaily;
    const remoteTower = synced.towerDaily;
    if (localTower && remoteTower && localTower.date === remoteTower.date && localTower.count > remoteTower.count) {
      synced.towerDaily = { date: remoteTower.date, count: localTower.count };
    }
    if (saveDataRef.current.botAntiFarm) {
      synced.botAntiFarm = saveDataRef.current.botAntiFarm;
    }
    saveDataRef.current = synced;
    setSaveData(synced);
  };

  const WHATS_NEW_HIDE_UNTIL_KEY = 'chaos_arena_whats_new_hide_until';
  const WHATS_NEW_HIDE_DURATION_MS = 60 * 60 * 1000;

  const [showWhatsNew, setShowWhatsNew] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      const code = new URLSearchParams(window.location.search).get('room');
      if (code && code.trim().length >= 4) return false;
      const hideUntil = Number(localStorage.getItem(WHATS_NEW_HIDE_UNTIL_KEY) || 0);
      if (Number.isFinite(hideUntil) && Date.now() < hideUntil) {
        return false;
      }
      return true;
    } catch {
      return true;
    }
  });

  const closeWhatsNew = () => {
    setShowWhatsNew(false);
  };

  const hideWhatsNewForOneHour = () => {
    setShowWhatsNew(false);
    try {
      localStorage.setItem(
        WHATS_NEW_HIDE_UNTIL_KEY,
        String(Date.now() + WHATS_NEW_HIDE_DURATION_MS)
      );
    } catch {
      // Ignore storage errors
    }
  };

  // Clean ?room= param from URL bar once read & initialize social + audio unlock + subscriptions
  useEffect(() => {
    soundEngine.bindAutoUnlock();
    socialClient.init();
    const unsubOnline = onlineClient.subscribeState(setOnlineSnap);
    const unsubSocial = socialClient.subscribe((snap) => {
      setSocialSnap(snap);
      setX2CoinBoost(snap.events.x2CoinBoost);

      if (!snap.user?.id) {
        if (snap.authChecked && wasLoggedInRef.current) {
          wasLoggedInRef.current = false;
          lastSyncedUserIdRef.current = null;
          inFlightPushCountRef.current = 0;
          pendingSyncRef.current = null;
          pendingCloudRef.current = null;
          lastCloudSeqRef.current = 0;
          const guestSave = {
            ...loadSaveData(),
            settings: saveDataRef.current.settings,
          };
          saveDataRef.current = guestSave;
          setSaveData(guestSave);
        }
        return;
      }

      wasLoggedInRef.current = true;

      if (snap.cloudProfile) {
        const cp = snap.cloudProfile;
        const userId = snap.user.id;
        const isFirstLoginSync = lastSyncedUserIdRef.current !== userId;
        lastSyncedUserIdRef.current = userId;

        if (isFirstLoginSync) {
          // Đăng nhập / đổi tài khoản: luôn lấy dữ liệu của tài khoản này từ server.
          pendingCloudRef.current = null;
          inFlightPushCountRef.current = 0;
          pendingSyncRef.current = null;
          lastCloudSeqRef.current = snap.cloudProfileSeq;
          applyCloudProfile(cp);
        } else if (snap.cloudProfileSeq !== lastCloudSeqRef.current) {
          lastCloudSeqRef.current = snap.cloudProfileSeq;
          if (inFlightPushCountRef.current === 0) {
            applyCloudProfile(cp);
          } else {
            pendingCloudRef.current = cp;
          }
        }
      }
    });

    if (typeof window !== 'undefined' && window.location.search.includes('room=')) {
      const cleanUrl = `${window.location.pathname}${window.location.hash}`;
      window.history.replaceState({}, '', cleanUrl);
    }
    return () => {
      unsubOnline();
      unsubSocial();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Subscribe to online match start & return-to-lobby events
  useEffect(() => {
    const unsubStart = onlineClient.onEvent<OnlineRoomState>('room:match_start', (room) => {
      const isRaidBoss = room.rules.variant === 'raid_boss';
      const isTowerCoop = room.rules.variant === 'tower';
      const isCoop = isRaidBoss || isTowerCoop;
      const seenMemberIds = new Set<string>();
      const seenUserIds = new Set<string>();
      const dedupTeam = (arr: OnlineRoomState['teamRed']) =>
        arr.filter((p) => {
          if (!p?.id || seenMemberIds.has(p.id)) return false;
          if (p.userId && seenUserIds.has(p.userId)) return false;
          seenMemberIds.add(p.id);
          if (p.userId) seenUserIds.add(p.userId);
          return true;
        });
      const redTeam = dedupTeam(
        room.teamRed && room.teamRed.length > 0 ? room.teamRed : [room.host]
      );
      const blueTeam = dedupTeam(
        room.teamBlue && room.teamBlue.length > 0
          ? room.teamBlue
          : room.guest
            ? [room.guest]
            : []
      );
      if (redTeam.length === 0 || (!isCoop && blueTeam.length === 0)) return;

      const connState = onlineClient.getState();
      const role = connState.role;
      const myMemberId = connState.memberId;
      const seatedOrder = [...redTeam, ...blueTeam];
      const foundIdx = myMemberId ? seatedOrder.findIndex((p) => p.id === myMemberId) : -1;
      const localPlayerIndex =
        foundIdx >= 0 ? foundIdx : role === 'host' ? 0 : redTeam.length;

      const mode =
        role === 'host'
          ? 'online_host'
          : role === 'guest'
            ? 'online_guest'
            : 'online_spectator';

      if (isRaidBoss && mode !== 'online_spectator') {
        commitSave(
          (prev) => ({ ...prev, bossDaily: consumeBossAttempt(prev.bossDaily) }),
          { syncCloud: false }
        );
      }

      const mergedLevels: Record<string, number> = {};
      for (const p of seatedOrder) {
        if (p.accessoryLevels) {
          Object.assign(mergedLevels, p.accessoryLevels);
        }
      }

      const teamFighters = seatedOrder.map((p, idx) => ({
        memberId: p.id,
        userId: p.userId,
        name: p.name,
        team: (idx < redTeam.length ? 0 : 1) as 0 | 1,
        characterId: p.characterId,
        characterLevel: p.characterLevel || 1,
        skinId: p.skinId || null,
        accessories: p.accessories,
        accessoryLevels: p.accessoryLevels,
      }));

      const p1Anchor = redTeam[0];
      const p2Anchor = blueTeam[0];

      const towerFloor = isTowerCoop ? Math.max(1, Math.min(TOWER_TOTAL_FLOORS, Math.floor(room.rules.towerFloor || 1))) : undefined;
      const towerDifficulty = isTowerCoop ? (room.rules.towerDifficulty || 'normal') : undefined;
      const isTowerBoss = Boolean(isTowerCoop && towerFloor && isTowerBossFloor(towerFloor));

      soundEngine.unlock();
      setOnlineNames({
        hostName: redTeam.length > 1 ? `Đội Đỏ (${redTeam.length})` : p1Anchor.name,
        guestName: isTowerCoop
          ? isTowerBoss
            ? `BOSS Tầng ${towerFloor} · Hắc Đế`
            : `Đội Quân Tháp Tầng ${towerFloor}/${TOWER_TOTAL_FLOORS}`
          : isRaidBoss
            ? 'Hắc Đế Hư Không (Raid Boss)'
            : blueTeam.length > 1
              ? `Đội Xanh (${blueTeam.length})`
              : p2Anchor?.name || 'Đội Xanh',
      });
      setActiveMatchConfig({
        mode,
        onlineVariant: room.rules.variant,
        onlineTeamSize: room.rules.teamSize,
        teamFighters,
        localPlayerIndex,
        botDifficulty: isRaidBoss
          ? 'expert'
          : isTowerCoop && towerFloor
            ? getTowerFloorDifficulty(towerFloor, towerDifficulty)
            : 'normal',
        towerFloor,
        towerDifficulty,
        isTowerEasyBoss: isTowerBoss,
        mapId: room.rules.mapId,
        p1CharacterId: p1Anchor.characterId,
        p2CharacterId: isRaidBoss || isTowerBoss ? RAID_BOSS_ID : p2Anchor?.characterId || 'doraemon',
        p1CharacterLevel: p1Anchor.characterLevel || 1,
        p2CharacterLevel: isCoop ? 1 : p2Anchor?.characterLevel || 1,
        p1SkinId: p1Anchor.skinId || null,
        p2SkinId: isCoop ? null : p2Anchor?.skinId || null,
        p1Accessories: p1Anchor.accessories,
        p2Accessories: isCoop ? [] : p2Anchor?.accessories || [],
        accessoryLevels: mergedLevels,
        roundTime: isTowerCoop ? TOWER_ROUND_TIME_SEC : room.rules.roundTime,
        totalRounds: isCoop ? 1 : room.rules.totalRounds,
        weather: room.rules.weather,
        dynamicWeather: room.rules.dynamicWeather,
        rageEnabled: room.rules.rageEnabled,
        weatherEffectsEnabled: room.rules.weatherEffectsEnabled,
      });
      setMatchInstanceKey((k) => k + 1);
      setScreen('battle');
    });

    const unsubLobby = onlineClient.onEvent('room:returned_lobby', () => {
      setScreen('online_lobby');
    });

    return () => {
      unsubStart();
      unsubLobby();
    };
  }, []);

  // Track room chat visibility outside BattleArena (BattleArena controls its own drawer visibility)
  useEffect(() => {
    if (screen !== 'battle') {
      onlineClient.setRoomChatVisible(screen === 'online_lobby');
    }
  }, [screen]);

  // Persist device hardware settings always; persist full saveData to localStorage ONLY in guest mode
  useEffect(() => {
    persistDeviceSettings(saveData.settings);
    if (socialSnap.authChecked && !socialSnap.user && !getAuthToken()) {
      persistSaveData(saveData);
    }
  }, [saveData, socialSnap.authChecked, socialSnap.user]);

  // Sync audio settings & screen music
  useEffect(() => {
    soundEngine.configure(
      saveData.settings.soundEnabled,
      saveData.settings.musicVolume,
      saveData.settings.sfxVolume
    );
  }, [saveData.settings]);

  useEffect(() => {
    if (screen === 'shop') {
      soundEngine.playMusic('shop');
    } else if (screen === 'battle') {
      const isBossBattle =
        activeMatchConfig?.mode === 'boss' || activeMatchConfig?.onlineVariant === 'raid_boss';
      soundEngine.playMusic(isBossBattle ? 'boss' : 'battle');
    } else {
      soundEngine.playMusic('menu');
    }
  }, [screen, activeMatchConfig]);

  const pushCloudSnapshot = (
    next: SaveData,
    options: { includeCoins?: boolean } = {}
  ): Promise<unknown> | undefined => {
    if (!socialClient.getState().user) return undefined;
    const includeCoins = options.includeCoins !== false;
    inFlightPushCountRef.current += 1;
    const p = socialClient
      .syncPushProfile({
        ...(includeCoins ? { coins: next.coins } : {}),
        unlockedCharacters: next.unlockedCharacters,
        characterLevels: next.characterLevels,
        unlockedAccessories: next.unlockedAccessories,
        accessoryLevels: next.accessoryLevels,
        accessorySlots: sanitizeAccessorySlots(next.accessorySlots),
        equippedP1Accessories: next.equippedP1Accessories,
        equippedP2Accessories: next.equippedP2Accessories,
        ownedCosmetics: sanitizeOwnedCosmetics(next.ownedCosmetics),
        equippedProfileFrame: next.equippedProfileFrame ?? null,
        equippedNameplate: next.equippedNameplate ?? null,
        equippedVictoryEffect: next.equippedVictoryEffect ?? null,
        equippedModelSwap: next.equippedModelSwap ?? null,
        favoriteCharacters: (next.favoriteCharacters || []).slice(-1),
        showcaseSkins: next.showcaseSkins || [],
        equippedSkins: next.equippedSkins,
        stats: next.stats,
        missions: next.missions,
        redeemedCodes: next.redeemedCodes,
        dailyWheel: next.dailyWheel,
        bossDaily: next.bossDaily,
        towerDaily: next.towerDaily,
        unlockedAchievements: next.stats.unlockedAchievements,
      })
      .finally(() => {
        inFlightPushCountRef.current = Math.max(0, inFlightPushCountRef.current - 1);
        if (pendingSyncRef.current === p) {
          pendingSyncRef.current = null;
        }
        if (inFlightPushCountRef.current === 0 && pendingCloudRef.current) {
          const latest = pendingCloudRef.current;
          pendingCloudRef.current = null;
          if (socialClient.getState().user) applyCloudProfile(latest);
        }
      });
    pendingSyncRef.current = p;
    return p;
  };

  const commitSave = (
    updater: (prev: SaveData) => SaveData,
    options: { syncCloud?: boolean; includeCoins?: boolean } = {}
  ): { changed: boolean; next: SaveData; pushPromise?: Promise<unknown> } => {
    const prev = saveDataRef.current;
    const next = updater(prev);
    if (next === prev) {
      return { changed: false, next: prev };
    }
    saveDataRef.current = next;
    setSaveData(next);
    const pushPromise =
      options.syncCloud !== false
        ? pushCloudSnapshot(next, { includeCoins: options.includeCoins })
        : undefined;
    return { changed: true, next, pushPromise };
  };

  const handleToggleSound = () => {
    commitSave(
      (prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          soundEnabled: !prev.settings.soundEnabled,
        },
      }),
      { syncCloud: false }
    );
  };

  const handleBuyCharacter = (charId: string, price: number) => {
    commitSave((prev) => {
      if (prev.coins < price || prev.unlockedCharacters.includes(charId)) return prev;
      if (
        price > 0 &&
        getExpertWinsForChar(prev.stats.expertWinsByChar, charId) < REQUIRED_EXPERT_WINS_TO_UNLOCK
      ) {
        return prev;
      }
      const nextUnlocked = [...prev.unlockedCharacters, charId];
      const nextAch = [...prev.stats.unlockedAchievements];
      let bonusCoins = 0;

      const shopOwnedCount = nextUnlocked.filter((id) => !STARTER_CHARACTER_IDS.includes(id)).length;
      if (shopOwnedCount >= 3 && !nextAch.includes('ach_collector_3')) {
        const ach = ACHIEVEMENTS.find((a) => a.id === 'ach_collector_3');
        if (ach) {
          nextAch.push(ach.id);
          bonusCoins += ach.reward;
        }
      }
      if (nextUnlocked.length >= CHARACTERS.length && !nextAch.includes('ach_full_roster')) {
        const ach = ACHIEVEMENTS.find((a) => a.id === 'ach_full_roster');
        if (ach) {
          nextAch.push(ach.id);
          bonusCoins += ach.reward;
        }
      }

      return {
        ...prev,
        coins: prev.coins - price + bonusCoins,
        unlockedCharacters: nextUnlocked,
        characterLevels: {
          ...prev.characterLevels,
          [charId]: Math.max(1, prev.characterLevels[charId] || 1),
        },
        stats: {
          ...prev.stats,
          totalCoinsEarned: prev.stats.totalCoinsEarned + bonusCoins,
          unlockedAchievements: nextAch,
        },
      };
    });
  };

  const handleUpgradeCharacter = (charId: string) => {
    const char = CHARACTERS.find((c) => c.id === charId);
    if (!char) return;
    commitSave((prev) => {
      if (!prev.unlockedCharacters.includes(charId)) return prev;
      const currentLevel = Math.max(1, prev.characterLevels[charId] || 1);
      if (currentLevel >= MAX_CHARACTER_LEVEL) return prev;
      if (
        !isCharacterUpgradeMissionComplete(
          charId,
          currentLevel,
          prev.stats.characterUpgradeProgress?.[charId]
        )
      ) {
        return prev;
      }
      const cost = getCharacterUpgradeCost(char, currentLevel);
      if (prev.coins < cost) return prev;
      const nextCharLevels = {
        ...prev.characterLevels,
        [charId]: currentLevel + 1,
      };
      const maxLvEval = evaluateAllCharsMaxLevelAchievement(
        CHARACTERS.map((c) => c.id),
        nextCharLevels,
        MAX_CHARACTER_LEVEL,
        prev.stats.unlockedAchievements
      );
      const nextUnlocked =
        maxLvEval.newlyUnlocked.length > 0
          ? Array.from(new Set([...prev.stats.unlockedAchievements, ...maxLvEval.newlyUnlocked]))
          : prev.stats.unlockedAchievements;
      return {
        ...prev,
        coins: prev.coins - cost + maxLvEval.coinsReward,
        skinTickets: (prev.skinTickets || 0) + maxLvEval.ticketsReward,
        characterLevels: nextCharLevels,
        stats: {
          ...prev.stats,
          totalCoinsEarned: prev.stats.totalCoinsEarned + maxLvEval.coinsReward,
          unlockedAchievements: nextUnlocked,
        },
      };
    });
  };

  const handleBuyAccessory = (accId: string, price: number) => {
    commitSave((prev) => {
      if (prev.coins < price || prev.unlockedAccessories.includes(accId)) return prev;
      return {
        ...prev,
        coins: prev.coins - price,
        unlockedAccessories: [...prev.unlockedAccessories, accId],
        accessoryLevels: {
          ...prev.accessoryLevels,
          [accId]: Math.max(1, prev.accessoryLevels[accId] || 1),
        },
      };
    });
  };

  const handleUpgradeAccessory = (accId: string) => {
    const acc = ACCESSORIES.find((a) => a.id === accId);
    if (!acc) return;
    commitSave((prev) => {
      if (!prev.unlockedAccessories.includes(accId)) return prev;
      const currentLevel = Math.max(1, prev.accessoryLevels[accId] || 1);
      if (currentLevel >= MAX_ACCESSORY_LEVEL) return prev;
      const cost = getAccessoryUpgradeCost(acc, currentLevel);
      if (prev.coins < cost) return prev;
      const nextLevel = currentLevel + 1;
      const nextAch = [...prev.stats.unlockedAchievements];
      let bonusCoins = 0;
      if (nextLevel >= MAX_ACCESSORY_LEVEL && !nextAch.includes('ach_max_acc_10')) {
        const ach = ACHIEVEMENTS.find((a) => a.id === 'ach_max_acc_10');
        if (ach) {
          nextAch.push(ach.id);
          bonusCoins += ach.reward;
        }
      }
      return {
        ...prev,
        coins: prev.coins - cost + bonusCoins,
        accessoryLevels: {
          ...prev.accessoryLevels,
          [accId]: nextLevel,
        },
        stats: {
          ...prev.stats,
          totalCoinsEarned: prev.stats.totalCoinsEarned + bonusCoins,
          unlockedAchievements: nextAch,
        },
      };
    });
  };

  const handleToggleEquipAccessory = (player: 0 | 1, accId: string) => {
    commitSave(
      (prev) => {
        const key = player === 0 ? 'equippedP1Accessories' : 'equippedP2Accessories';
        const maxSlots = sanitizeAccessorySlots(prev.accessorySlots);
        const current = prev[key];
        let next: string[];
        if (current.includes(accId)) {
          next = current.filter((id) => id !== accId);
        } else if (current.length >= maxSlots) {
          next = [...current.slice(1), accId];
        } else {
          next = [...current, accId];
        }
        return { ...prev, [key]: next };
      },
      { includeCoins: false }
    );
  };

  const handleUpgradeAccessorySlots = () => {
    commitSave((prev) => {
      const curSlots = sanitizeAccessorySlots(prev.accessorySlots);
      const cost = getAccessorySlotUpgradeCost(curSlots);
      if (cost === null || curSlots >= MAX_ACCESSORY_SLOTS || prev.coins < cost) return prev;
      return {
        ...prev,
        coins: prev.coins - cost,
        accessorySlots: curSlots + 1,
      };
    });
  };

  const handleBuyCosmetic = (cosmeticId: string) => {
    const def = getCosmeticById(cosmeticId);
    if (!def || def.exclusive) return;
    commitSave((prev) => {
      const owned = sanitizeOwnedCosmetics(prev.ownedCosmetics);
      if (owned.includes(def.id) || prev.coins < def.price) return prev;
      const nextOwned = [...owned, def.id];
      const evalRes = evaluateCollectionAchievements(
        prev.ownedSkins,
        nextOwned,
        prev.stats.unlockedAchievements
      );
      const isLoggedIn = Boolean(socialClient.getState().user);
      const nextOwnedWithRewards = Array.from(
        new Set([...nextOwned, ...evalRes.cosmeticRewards])
      );
      const nextTitles = Array.from(
        new Set([...(prev.unlockedTitles || ['title_rookie']), ...evalRes.titleRewards])
      );
      const nextAch = Array.from(
        new Set([...prev.stats.unlockedAchievements, ...evalRes.newlyUnlocked])
      );
      return {
        ...prev,
        coins: prev.coins - def.price + (isLoggedIn ? 0 : evalRes.coinsReward),
        skinTickets: isLoggedIn
          ? prev.skinTickets
          : Math.min(999, (prev.skinTickets || 0) + evalRes.ticketsReward),
        ownedCosmetics: nextOwnedWithRewards,
        unlockedTitles: nextTitles,
        stats: {
          ...prev.stats,
          totalCoinsEarned:
            prev.stats.totalCoinsEarned + (isLoggedIn ? 0 : evalRes.coinsReward),
          unlockedAchievements: nextAch,
        },
      };
    });
  };

  const handleEquipCosmetic = (cosmeticId: string | null, category: 'profile_frame' | 'nameplate' | 'victory_effect') => {
    commitSave(
      (prev) => {
        const owned = sanitizeOwnedCosmetics(prev.ownedCosmetics);
        const resolved = cosmeticId ? sanitizeEquippedCosmetic(cosmeticId, owned, category) : null;
        if (category === 'profile_frame') return { ...prev, equippedProfileFrame: resolved };
        if (category === 'nameplate') return { ...prev, equippedNameplate: resolved };
        return { ...prev, equippedVictoryEffect: resolved };
      },
      { includeCoins: false }
    );
  };

  const handleToggleFavoriteCharacter = (charId: string) => {
    commitSave(
      (prev) => {
        const current = prev.favoriteCharacters || [];
        const next = current.includes(charId) ? [] : [charId];
        return { ...prev, favoriteCharacters: next };
      },
      { includeCoins: false }
    );
  };

  const handleSettingsChange = (nextSettings: GameSettings) => {
    commitSave((prev) => ({ ...prev, settings: nextSettings }), { syncCloud: false });
  };

  const handleStartBattle = (config: MatchConfig) => {
    soundEngine.unlock();

    // Giới hạn Boss: mỗi ngày tối đa BOSS_DAILY_LIMIT lượt (thắng/thua/thoát giữa chừng đều tính).
    if (config.mode === 'boss') {
      if (!canFightBossToday(saveDataRef.current.bossDaily)) {
        soundEngine.playSfx('click');
        return;
      }
      commitSave((prev) => ({ ...prev, bossDaily: consumeBossAttempt(prev.bossDaily) }));
    }
    const shouldVerifyWithServer =
      Boolean(socialClient.getState().user) &&
      (config.mode === 'vs_bot' || config.mode === 'boss');

    const curSave = saveDataRef.current;
    const enrichedConfig: MatchConfig = {
      ...config,
      p1ModelSwap: config.p1ModelSwap ?? curSave.equippedModelSwap ?? null,
      p1VictoryEffect: config.p1VictoryEffect ?? curSave.equippedVictoryEffect ?? null,
    };

    if (!shouldVerifyWithServer) {
      setOnlineNames(undefined);
      setActiveMatchConfig(enrichedConfig);
      setMatchInstanceKey((k) => k + 1);
      setScreen('battle');
      return;
    }

    void (async () => {
      let matchToken: string | undefined;
      try {
        const res = await Promise.race([
          socialClient.issueMatchToken(),
          new Promise<{ ok: false }>((resolve) => setTimeout(() => resolve({ ok: false }), 2500)),
        ]);
        if ('matchToken' in res && res.ok && res.matchToken) {
          matchToken = res.matchToken;
        }
      } catch {
        // Fallback smoothly without blocking match launch
      }
      setOnlineNames(undefined);
      setActiveMatchConfig({ ...enrichedConfig, matchToken });
      setMatchInstanceKey((k) => k + 1);
      setScreen('battle');
    })();
  };

  const handleStartTower = (characterId: string, isOnline = false) => {
    soundEngine.playSfx('click');
    if (!canClimbTowerToday(saveDataRef.current.towerDaily)) {
      return;
    }
    setTowerEntryError(null);
    setTowerRun({
      active: true,
      isOnline,
      characterId,
      difficulty: 'normal',
      currentFloor: 1,
      highestClearedFloor: 0,
      hpRatio: 1,
      rage: 0,
      pickedAccessories: [],
      phase: 'pick_map',
      accessoryChoices: [],
      entryPaid: false,
    });
  };

  const handleTowerChangeDifficulty = (difficulty: TowerDifficulty) => {
    setTowerEntryError(null);
    setTowerRun((prev) => (prev ? { ...prev, difficulty } : null));
  };

  const handleTowerStartFloor = async () => {
    if (!towerRun || towerPayingEntry) return;
    const floor = towerRun.currentFloor;
    const curSave = saveDataRef.current;

    if (floor === 1 && !towerRun.entryPaid) {
      setTowerEntryError(null);
      if (!canClimbTowerToday(curSave.towerDaily)) {
        setTowerEntryError(
          `Bạn đã hết lượt Leo Tháp hôm nay (${TOWER_DAILY_LIMIT}/${TOWER_DAILY_LIMIT})! Hãy quay lại vào ngày mai.`
        );
        return;
      }
      if (socialClient.getState().user) {
        setTowerPayingEntry(true);
        try {
          const res = await socialClient.payTowerEntry();
          if (!res.ok) {
            setTowerEntryError(
              res.error ||
                `Bạn không đủ ${TOWER_ENTRY_FEE_COINS.toLocaleString()} Xu phí tham gia Leo Tháp!`
            );
            return;
          }
          if (res.cloudProfile) {
            applyCloudProfile(res.cloudProfile);
          } else {
            commitSave(
              (prev) => ({
                ...prev,
                coins: typeof res.coins === 'number' ? res.coins : prev.coins,
                towerDaily: consumeTowerAttempt(prev.towerDaily),
              }),
              { syncCloud: false }
            );
          }
        } catch {
          setTowerEntryError('Không thể kết nối máy chủ để thu phí vào tháp.');
          return;
        } finally {
          setTowerPayingEntry(false);
        }
      } else {
        if (curSave.coins < TOWER_ENTRY_FEE_COINS) {
          setTowerEntryError(
            `Bạn không đủ ${TOWER_ENTRY_FEE_COINS.toLocaleString()} Xu phí tham gia Leo Tháp!`
          );
          return;
        }
        commitSave(
          (prev) => ({
            ...prev,
            coins: Math.max(0, prev.coins - TOWER_ENTRY_FEE_COINS),
            towerDaily: consumeTowerAttempt(prev.towerDaily),
          }),
          { syncCloud: false }
        );
      }
    }

    const isBoss = isTowerBossFloor(floor);
    const pool = CHARACTERS.filter((c) => c.id !== RAID_BOSS_ID);
    const botChar = isBoss
      ? RAID_BOSS_ID
      : pool[Math.floor(Math.random() * pool.length)]?.id || 'doraemon';
    const accLevels = buildTowerAccessoryLevelsMap(towerRun.pickedAccessories);
    const randomMapId = rollRandomTowerMapId();

    const cfg: MatchConfig = {
      mode: isBoss ? 'boss' : 'vs_bot',
      botDifficulty: getTowerFloorDifficulty(floor, towerRun.difficulty),
      towerDifficulty: towerRun.difficulty,
      mapId: randomMapId,
      p1CharacterId: towerRun.characterId,
      p2CharacterId: botChar,
      p1CharacterLevel: curSave.characterLevels?.[towerRun.characterId] || 1,
      p1SkinId: curSave.equippedSkins?.[towerRun.characterId] || null,
      p1VictoryEffect: curSave.equippedVictoryEffect ?? null,
      p1Accessories: [...towerRun.pickedAccessories],
      p2Accessories: [],
      accessoryLevels: { ...curSave.accessoryLevels, ...accLevels },
      characterLevels: curSave.characterLevels,
      roundTime: TOWER_ROUND_TIME_SEC,
      totalRounds: 1,
      weather: 'random',
      dynamicWeather: false,
      rageEnabled: true,
      weatherEffectsEnabled: curSave.settings.weatherEffectsEnabled,
      onlineVariant: towerRun.isOnline ? 'tower' : undefined,
      towerFloor: floor,
      startHpRatio: towerRun.hpRatio,
      startRage: floor > 1 ? towerRun.rage : undefined,
      isTowerEasyBoss: isBoss,
    };

    clearTowerResumeSnapshot();
    setSavedTowerResume(null);
    setActiveTowerResumeSnap(null);
    setTowerRun((prev) => (prev ? { ...prev, active: false, entryPaid: true } : null));
    setOnlineNames(undefined);
    setActiveMatchConfig(cfg);
    setMatchInstanceKey((k) => k + 1);
    setScreen('battle');
  };

  const handleResumeTower = () => {
    const snap = savedTowerResume || loadTowerResumeSnapshot();
    if (!snap) return;
    soundEngine.playSfx('click');
    setTowerEntryError(null);
    setTowerRun({
      active: false,
      isOnline: false,
      characterId: snap.run.characterId,
      difficulty: snap.run.difficulty,
      currentFloor: snap.run.currentFloor,
      highestClearedFloor: snap.run.highestClearedFloor,
      hpRatio: snap.run.hpRatio,
      pickedAccessories: [...snap.run.pickedAccessories],
      phase: 'pick_map',
      accessoryChoices: [],
      entryPaid: true,
    });
    setActiveTowerResumeSnap(snap);
    setOnlineNames(undefined);
    setActiveMatchConfig(snap.matchConfig);
    setMatchInstanceKey((k) => k + 1);
    setScreen('battle');
  };

  const handleDiscardTowerResume = () => {
    clearTowerResumeSnapshot();
    setSavedTowerResume(null);
    setActiveTowerResumeSnap(null);
  };

  const handleTowerPickAccessory = (accId: string) => {
    setTowerRun((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        pickedAccessories: [...prev.pickedAccessories, accId],
        phase: 'pick_map',
        accessoryChoices: [],
      };
    });
  };

  const handleTowerCloseAndClaim = () => {
    const run = towerRun;
    setTowerEntryError(null);
    setTowerRun(null);
    clearTowerResumeSnapshot();
    setSavedTowerResume(null);
    setActiveTowerResumeSnap(null);
    if (!run || run.highestClearedFloor <= 0 || run.rewardsClaimed) return;
    const total = getTowerTotalRewardsForClearedFloor(run.highestClearedFloor, run.difficulty);
    if (socialSnap.user) {
      void socialClient.claimTowerReward(run.highestClearedFloor, run.difficulty).then((res) => {
        if (res.ok && res.cloudProfile) {
          applyCloudProfile(res.cloudProfile);
        }
      });
    } else {
      commitSave((prev) => ({
        ...prev,
        coins: prev.coins + total.coins,
        skinTickets: (prev.skinTickets || 0) + total.skinTickets,
        rankPoints: prev.rankPoints + total.rankPoints,
      }));
    }
  };

  const handleMatchFinishSave = (result: MatchResult) => {
    if (result.mode === 'practice') {
      return;
    }

    // Intercept Solo Tower Mode floor result cleanly (Online Tower is handled by the server room flow)
    if (activeMatchConfig?.towerFloor && activeMatchConfig.onlineVariant !== 'tower') {
      clearTowerResumeSnapshot();
      setSavedTowerResume(null);
      setActiveTowerResumeSnap(null);
      const floor = activeMatchConfig.towerFloor;
      const won = result.winner === 'p1';
      if (won) {
        const endRatio = Math.max(0.25, Math.min(0.75, 0.7 - Math.min(0.45, (result.durationSeconds || 30) * 0.004)));
        const healedRatio = Math.min(1, endRatio + TOWER_HEAL_RATIO);
        const endRage =
          typeof result.towerEndRage === 'number' && Number.isFinite(result.towerEndRage)
            ? Math.max(0, Math.min(100, result.towerEndRage))
            : 0;
        const clearedAll = floor >= TOWER_TOTAL_FLOORS;
        setTowerRun((prev) => {
          const base: TowerRunState = prev || {
            active: true,
            isOnline: activeMatchConfig.onlineVariant === 'tower',
            characterId: activeMatchConfig.p1CharacterId,
            difficulty: activeMatchConfig.towerDifficulty || 'normal',
            currentFloor: floor,
            highestClearedFloor: 0,
            hpRatio: healedRatio,
            rage: endRage,
            pickedAccessories: activeMatchConfig.p1Accessories || [],
            phase: 'pick_map',
            accessoryChoices: [],
          };
          return {
            ...base,
            active: true,
            highestClearedFloor: Math.max(base.highestClearedFloor, floor),
            currentFloor: clearedAll ? TOWER_TOTAL_FLOORS : floor + 1,
            hpRatio: healedRatio,
            rage: endRage,
            phase: clearedAll ? 'victory' : 'pick_accessory',
            accessoryChoices: clearedAll ? [] : rollTowerAccessoryChoices(base.pickedAccessories),
          };
        });
      } else {
        setTowerRun((prev) =>
          prev
            ? { ...prev, active: true, phase: 'defeat' }
            : {
                active: true,
                isOnline: activeMatchConfig.onlineVariant === 'tower',
                characterId: activeMatchConfig.p1CharacterId,
                difficulty: activeMatchConfig.towerDifficulty || 'normal',
                currentFloor: floor,
                highestClearedFloor: Math.max(0, floor - 1),
                hpRatio: 0.1,
                pickedAccessories: activeMatchConfig.p1Accessories || [],
                phase: 'defeat',
                accessoryChoices: [],
              }
        );
      }
      return;
    }
    if (result.highlights && result.highlights.length > 0) {
      setLatestHighlights(result.highlights);
    }

    const isVerifiedSolo =
      Boolean(result.matchToken) &&
      Boolean(socialClient.getState().user) &&
      (result.mode === 'vs_bot' || result.mode === 'boss');
    const isVerifiedOnline =
      Boolean(socialClient.getState().user) &&
      (result.mode === 'online_host' ||
        result.mode === 'online_guest' ||
        result.mode === 'online_server');
    const isServerValidatedMatch = isVerifiedSolo || isVerifiedOnline;

    const bestClip = result.highlights && result.highlights.length > 0 ? result.highlights[0] : null;
    const nearKoClip =
      result.koHighlight ?? (bestClip ? trimClipToNearKo(bestClip) : null);
    const verifiedSubmissionPromise =
      isVerifiedSolo && result.matchToken
        ? socialClient
            .submitVerifiedMatchResult({
              matchToken: result.matchToken,
              mode: result.mode,
              botDifficulty: result.botDifficulty,
              totalRounds: result.totalRounds,
              p1CharId: result.p1CharId,
              p2CharId: result.p2CharId,
              won: result.winner === 'p1',
              durationSeconds: Math.max(2, result.durationSeconds),
              maxCombo: result.p1Stats.maxCombo || 0,
              p1MinHpPct: result.p1MinHpPct,
              p1WasHit: result.p1WasHit,
              roundPerfectExpert: result.roundPerfectExpert,
              roundWonAtLowHp3: result.roundWonAtLowHp3,
              bossNoHpLost: result.bossNoHpLost,
              coinsEarned: result.coinsEarned,
            })
            .then((res) => {
              if (res.ok && res.matchId && nearKoClip) {
                void socialClient.uploadMatchComboClip(res.matchId, nearKoClip);
              }
              return res;
            })
        : null;

    if (!isVerifiedSolo && isVerifiedOnline && result.matchId && nearKoClip) {
      void socialClient.uploadMatchComboClip(result.matchId, nearKoClip);
    }

    const { next: savedNext } = commitSave(
      (prev) => {
        const nextAch = Array.from(
          new Set([...prev.stats.unlockedAchievements, ...result.unlockedAchievements])
        );
        const nextTitles = new Set(prev.unlockedTitles || ['title_rookie']);
        for (const achId of nextAch) {
          const achDef = ACHIEVEMENTS.find((a) => a.id === achId);
          if (achDef?.titleRewardId) {
            nextTitles.add(achDef.titleRewardId);
          }
        }

        const isBotMode = result.mode === 'vs_bot' || result.mode === 'boss';
        const countBotProgress =
          result.mode !== 'local_1v1' &&
          result.mode !== 'online_host' &&
          result.mode !== 'online_guest' &&
          result.mode !== 'online_server' &&
          result.mode !== 'online_spectator' &&
          result.botDifficulty !== 'easy';
        const nextExpertWins = { ...(prev.stats.expertWinsByChar || {}) };
        const wonExpertBotOrBoss =
          isBotMode && result.botDifficulty === 'expert' && result.winner === 'p1';
        if (wonExpertBotOrBoss && result.p2CharId) {
          nextExpertWins[result.p2CharId] = (nextExpertWins[result.p2CharId] || 0) + 1;
        }
        const nextTotalExpertWins = (prev.stats.expertWins || 0) + (wonExpertBotOrBoss ? 1 : 0);
        const nextBossExpertWins =
          (prev.stats.bossExpertWins || 0) + (wonExpertBotOrBoss && result.mode === 'boss' ? 1 : 0);
        const nextUpgradeProgress = { ...(prev.stats.characterUpgradeProgress || {}) };
        if (isBotMode && result.botDifficulty !== 'easy' && result.p1CharId) {
          const cur = nextUpgradeProgress[result.p1CharId] || EMPTY_CHARACTER_UPGRADE_PROGRESS;
          const isWin = result.winner === 'p1';
          const isHardPlus = result.botDifficulty === 'hard' || result.botDifficulty === 'expert';
          nextUpgradeProgress[result.p1CharId] = {
            winsNormalPlus: cur.winsNormalPlus + (isWin ? 1 : 0),
            winsHardPlus: cur.winsHardPlus + (isWin && isHardPlus ? 1 : 0),
            winsExpert: cur.winsExpert + (isWin && result.botDifficulty === 'expert' ? 1 : 0),
            kills: cur.kills + (result.p1Stats.kills || 0),
            damageDealt: cur.damageDealt + (result.p1Stats.damageDealt || 0),
            skillsUsed: cur.skillsUsed + (result.p1Stats.skillsUsed || 0),
            rageUsed: cur.rageUsed + (result.p1Stats.rageUsed || 0),
            bestCombo: Math.max(cur.bestCombo, result.p1Stats.maxCombo || 0),
            critsLanded: cur.critsLanded + (result.p1Stats.critsLanded || 0),
            blocksLanded: cur.blocksLanded + (result.p1Stats.blocksLanded || 0),
            flawlessHardPlus:
              cur.flawlessHardPlus +
              (isWin && isHardPlus && result.flawlessWin && result.p1Rounds >= 2 ? 1 : 0),
            bossWins: cur.bossWins + (isWin && result.mode === 'boss' ? 1 : 0),
          };
        }

        const isRaidCoop = result.onlineVariant === 'raid_boss';
        const nextFastestRaidMs =
          isRaidCoop && result.winner === 'p1' && typeof result.raidClearTimeMs === 'number'
            ? prev.fastestRaidMs
              ? Math.min(prev.fastestRaidMs, result.raidClearTimeMs)
              : result.raidClearTimeMs
            : prev.fastestRaidMs;

        let localRankDelta = 0;
        if (result.mode === 'boss') {
          if (result.winner === 'p1') {
            // Boss solo: RP tăng theo độ khó (Easy → Expert), thêm thưởng nếu không mất máu
            localRankDelta = getBossWinRankPoints(result.botDifficulty, Boolean(result.bossNoHpLost));
          } else if (result.winner === 'p2') {
            localRankDelta = getBossLossRankPoints(result.botDifficulty, result.totalRounds);
          }
        } else if (result.mode === 'vs_bot' && result.botDifficulty !== 'easy') {
          if (result.winner === 'p1') {
            localRankDelta = getBotWinRankPoints(result.botDifficulty, result.totalRounds);
          } else if (result.winner === 'p2') {
            localRankDelta = getBotLossRankPoints(result.botDifficulty, result.totalRounds);
          }
        }

        const nextCharMatchStats = { ...(prev.charMatchStats || {}) };
        if ((countBotProgress || isRaidCoop) && result.p1CharId) {
          const curStat = nextCharMatchStats[result.p1CharId] || { matches: 0, wins: 0 };
          nextCharMatchStats[result.p1CharId] = {
            matches: curStat.matches + 1,
            wins: curStat.wins + (result.winner === 'p1' ? 1 : 0),
          };
        }

        const nextRecent =
          countBotProgress || isRaidCoop
            ? [
                {
                  id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                  mode: isRaidCoop ? 'raid_boss' : result.mode,
                  charId: result.p1CharId,
                  oppCharId: result.p2CharId,
                  won: result.winner === 'p1',
                  durationSec: Math.round(result.durationSeconds),
                  maxCombo: result.p1Stats.maxCombo || 0,
                  timestamp: Date.now(),
                  isRaid: isRaidCoop,
                },
                ...(prev.recentMatches || []),
              ].slice(0, 20)
            : prev.recentMatches || [];

        const isOnlineOrRaidMatch =
          result.mode === 'online_host' ||
          result.mode === 'online_guest' ||
          result.mode === 'online_server' ||
          isRaidCoop;
        const nextOnlineMatches =
          (prev.stats.onlineMatchesPlayed || 0) + (isOnlineOrRaidMatch ? 1 : 0);
        const nextOnlineWins =
          (prev.stats.onlineWins || 0) + (isOnlineOrRaidMatch && result.winner === 'p1' ? 1 : 0);
        const nextOnlineStreak = isOnlineOrRaidMatch
          ? result.winner === 'p1'
            ? (prev.stats.onlineWinStreak || 0) + 1
            : 0
          : prev.stats.onlineWinStreak || 0;
        const nextOnlineBestStreak = Math.max(
          prev.stats.onlineBestWinStreak || 0,
          nextOnlineStreak
        );

        const localOnlineEval =
          isOnlineOrRaidMatch && !isServerValidatedMatch
            ? evaluateOnlineAchievements(
                {
                  onlineMatchesPlayed: nextOnlineMatches,
                  onlineWins: nextOnlineWins,
                  onlineWinStreak: nextOnlineStreak,
                  onlineBestWinStreak: nextOnlineBestStreak,
                },
                nextAch
              )
            : { newlyUnlocked: [], coinsReward: 0, ticketsReward: 0, titleRewards: [], cosmeticRewards: [] };
        const mergedAchFinal = Array.from(new Set([...nextAch, ...localOnlineEval.newlyUnlocked]));

        const achievementTickets = result.unlockedAchievements.reduce(
          (sum, achId) => sum + (ACHIEVEMENTS.find((a) => a.id === achId)?.ticketReward || 0),
          0
        );
        const matchTickets = Math.max(0, Math.floor(result.ticketsEarned || 0));

          const nextBotAntiFarm = (() => {
            if (result.mode !== 'vs_bot' || !result.p2CharId) return prev.botAntiFarm;
            const cur = prev.botAntiFarm || { charId: '', streak: 0, bannedUntilByChar: {} };
            const nowMs = Date.now();
            const bannedUntilByChar: Record<string, number> = {};
            for (const [k, v] of Object.entries(cur.bannedUntilByChar || {})) {
              if (Number(v) > nowMs) bannedUntilByChar[k] = Number(v);
            }
            if (result.botRageActive) {
              if (result.winner === 'p1') {
                bannedUntilByChar[result.p2CharId] = nowMs + 60 * 60 * 1000;
              }
              return { charId: '', streak: 0, bannedUntilByChar };
            }
            const streak = cur.charId === result.p2CharId ? cur.streak + 1 : 1;
            return { charId: result.p2CharId, streak, bannedUntilByChar };
          })();

          return {
          ...prev,
          botAntiFarm: nextBotAntiFarm,
          coins: prev.coins + result.coinsEarned + localOnlineEval.coinsReward,
          skinTickets: Math.min(
            999,
            (prev.skinTickets || 0) + achievementTickets + matchTickets + localOnlineEval.ticketsReward
          ),
          unlockedTitles: Array.from(nextTitles),
          rankPoints: Math.max(
            RANK_BALANCE.MIN_POINTS,
            (prev.rankPoints ?? RANK_BALANCE.INITIAL_POINTS) + localRankDelta
          ),
          fastestRaidMs: nextFastestRaidMs ?? null,
          charMatchStats: nextCharMatchStats,
          recentMatches: nextRecent,
          stats: {
            matchesPlayed: prev.stats.matchesPlayed + 1,
            matchesWon: prev.stats.matchesWon + (countBotProgress && result.winner === 'p1' ? 1 : 0),
            totalKills: prev.stats.totalKills + (countBotProgress ? result.p1Stats.kills : 0),
            highestCombo: countBotProgress
              ? Math.max(prev.stats.highestCombo, result.p1Stats.maxCombo)
              : prev.stats.highestCombo,
            totalDamageDealt: prev.stats.totalDamageDealt + result.p1Stats.damageDealt,
            totalCrits: prev.stats.totalCrits + (countBotProgress ? result.p1Stats.critsLanded : 0),
            totalCoinsEarned:
              prev.stats.totalCoinsEarned + result.coinsEarned + localOnlineEval.coinsReward,
            unlockedAchievements: mergedAchFinal,
            expertWinsByChar: nextExpertWins,
            expertWins: nextTotalExpertWins,
            bossExpertWins: nextBossExpertWins,
            onlineMatchesPlayed: nextOnlineMatches,
            onlineWins: nextOnlineWins,
            onlineWinStreak: nextOnlineStreak,
            onlineBestWinStreak: nextOnlineBestStreak,
            characterUpgradeProgress: nextUpgradeProgress,
          },
          missions: applyMatchToMissions(prev.missions, result, prev.unlockedCharacters),
        };
      },
      { syncCloud: !verifiedSubmissionPromise, includeCoins: !isServerValidatedMatch }
    );

    if (verifiedSubmissionPromise) {
      void verifiedSubmissionPromise.finally(() => {
        if (socialClient.getState().user) {
          void pushCloudSnapshot(savedNext, { includeCoins: false });
        }
      });
    }
  };

  const handleClaimMission = (missionId: string, frequency: MissionFrequency) => {
    let ticketBonus = 0;
    const { changed, pushPromise } = commitSave((prev) => {
      const synced = syncMissionPeriods(prev.missions);
      const list =
        frequency === 'daily'
          ? getDailyMissions(synced.dailyPeriodKey, prev.unlockedCharacters)
          : getWeeklyMissions(synced.weeklyPeriodKey, prev.unlockedCharacters);
      const def = list.find((m) => m.id === missionId);
      if (!def) return prev;

      const progressMap = frequency === 'daily' ? synced.dailyProgress : synced.weeklyProgress;
      const claimedList = frequency === 'daily' ? synced.dailyClaimed : synced.weeklyClaimed;

      if ((progressMap[missionId] || 0) < def.target || claimedList.includes(missionId)) {
        return prev;
      }

      const reward = def.reward * (x2CoinBoost ? 2 : 1);
      const tickets = def.ticketReward || 0;
      ticketBonus = tickets;
      const nextMissions = {
        ...synced,
        dailyClaimed:
          frequency === 'daily' ? [...synced.dailyClaimed, missionId] : synced.dailyClaimed,
        weeklyClaimed:
          frequency === 'weekly' ? [...synced.weeklyClaimed, missionId] : synced.weeklyClaimed,
      };

      return {
        ...prev,
        coins: prev.coins + reward,
        skinTickets: (prev.skinTickets || 0) + tickets,
        stats: {
          ...prev.stats,
          totalCoinsEarned: prev.stats.totalCoinsEarned + reward,
        },
        missions: nextMissions,
      };
    });

    if (changed && ticketBonus > 0 && socialClient.getState().user) {
      void (async () => {
        if (pushPromise) await pushPromise;
        await socialClient.grantMissionTicket(ticketBonus);
      })();
    }
  };

  const handleClaimAllMissions = (frequency: MissionFrequency) => {
    let totalTicketsEarned = 0;
    const { changed, pushPromise } = commitSave((prev) => {
      const synced = syncMissionPeriods(prev.missions);
      const list =
        frequency === 'daily'
          ? getDailyMissions(synced.dailyPeriodKey, prev.unlockedCharacters)
          : getWeeklyMissions(synced.weeklyPeriodKey, prev.unlockedCharacters);
      const progressMap = frequency === 'daily' ? synced.dailyProgress : synced.weeklyProgress;
      const claimedList = frequency === 'daily' ? synced.dailyClaimed : synced.weeklyClaimed;

      const rewardMult = x2CoinBoost ? 2 : 1;
      const newlyClaimed: string[] = [];
      let totalReward = 0;
      let totalTickets = 0;

      for (const m of list) {
        if ((progressMap[m.id] || 0) >= m.target && !claimedList.includes(m.id)) {
          newlyClaimed.push(m.id);
          totalReward += m.reward * rewardMult;
          totalTickets += m.ticketReward || 0;
        }
      }

      if (newlyClaimed.length === 0) return prev;
      totalTicketsEarned = totalTickets;

      const nextMissions = {
        ...synced,
        dailyClaimed:
          frequency === 'daily' ? [...synced.dailyClaimed, ...newlyClaimed] : synced.dailyClaimed,
        weeklyClaimed:
          frequency === 'weekly'
            ? [...synced.weeklyClaimed, ...newlyClaimed]
            : synced.weeklyClaimed,
      };

      return {
        ...prev,
        coins: prev.coins + totalReward,
        skinTickets: (prev.skinTickets || 0) + totalTickets,
        stats: {
          ...prev.stats,
          totalCoinsEarned: prev.stats.totalCoinsEarned + totalReward,
        },
        missions: nextMissions,
      };
    });

    if (changed && totalTicketsEarned > 0 && socialClient.getState().user) {
      void (async () => {
        if (pushPromise) await pushPromise;
        await socialClient.grantMissionTicket(totalTicketsEarned);
      })();
    }
  };

  const handleRollSkinGacha = async (
    count: 1 | 5 | 10,
    currency: 'tickets' | 'coins' = 'tickets'
  ): Promise<{
    ok: boolean;
    error?: string;
    coinCost?: number;
    totalRefundCoins?: number;
    results?: { skin: CharacterSkinDef; isNew: boolean; duplicateCoins: number }[];
  }> => {
    if (pendingSyncRef.current) {
      await pendingSyncRef.current;
    }
    const res = await socialClient.rollSkinGacha(count, currency, saveDataRef.current.coins);
    if (!res.ok) {
      return { ok: false, error: res.error || 'Quay Gacha Skin thất bại.' };
    }
    const coinCost = res.coinCost || 0;
    const dupeCoinsTotal =
      typeof res.totalRefundCoins === 'number'
        ? res.totalRefundCoins
        : (res.gachaResults || []).reduce((sum, r) => sum + (r.duplicateCoins || 0), 0);
    const cp = res.cloudProfile;
    if (cp) {
      const synced = cloudProfileToSaveData(cp, saveDataRef.current.settings);
      saveDataRef.current = synced;
      setSaveData(synced);
    } else {
      commitSave(
        (prev) => {
          const nextOwned = res.ownedSkins
            ? Array.from(new Set([...(prev.ownedSkins || []), ...res.ownedSkins]))
            : prev.ownedSkins || [];
          return {
            ...prev,
            coins: Math.max(0, prev.coins - coinCost + dupeCoinsTotal),
            ownedSkins: nextOwned,
            equippedSkins: sanitizeEquippedSkins(prev.equippedSkins || {}, nextOwned),
            skinTickets:
              typeof res.skinTickets === 'number'
                ? res.skinTickets
                : currency === 'tickets'
                  ? Math.max(0, (prev.skinTickets || 0) - count)
                  : prev.skinTickets,
          };
        },
        { syncCloud: false }
      );
    }
    soundEngine.playSfx('gacha_charge');
    return {
      ok: true,
      coinCost,
      totalRefundCoins: dupeCoinsTotal,
      results: res.gachaResults,
    };
  };

  const handleEquipSkin = (charId: string, skinId: string | null) => {
    const isLoggedIn = Boolean(socialClient.getState().user);
    commitSave(
      (prev) => {
        const owned = prev.ownedSkins || [];
        const nextMap = { ...(prev.equippedSkins || {}) };
        if (!skinId) {
          delete nextMap[charId];
        } else if (owned.includes(skinId)) {
          nextMap[charId] = skinId;
        }
        return {
          ...prev,
          equippedSkins: sanitizeEquippedSkins(nextMap, owned),
        };
      },
      { syncCloud: false }
    );
    if (isLoggedIn) {
      void socialClient.equipSkin(charId, skinId);
    }
  };

  const handleEquipBestSkins = (onlyCharId?: string): { changedCount: number; totalEquipped: number } => {
    const isLoggedIn = Boolean(socialClient.getState().user);
    const cur = saveDataRef.current;
    const computed = computeBestEquippedSkins(
      cur.ownedSkins || [],
      cur.equippedSkins || {},
      onlyCharId
    );
    commitSave(
      (prev) => ({
        ...prev,
        equippedSkins: computeBestEquippedSkins(
          prev.ownedSkins || [],
          prev.equippedSkins || {},
          onlyCharId
        ).equipped,
      }),
      { syncCloud: false }
    );
    if (isLoggedIn) {
      void socialClient.equipBestSkins(onlyCharId);
    }
    return {
      changedCount: computed.changedCount,
      totalEquipped: computed.totalEquipped,
    };
  };

  const handleDailyWheelSpin = (segment: WheelSegmentDef): DailyWheelOutcome => {
    const mult = x2CoinBoost ? 2 : 1;
    let ticketsAdded = 0;
    let outcome: DailyWheelOutcome = {
      headline: segment.label,
      detail: '',
      isJackpot: (segment.tickets || 0) >= 5,
    };
    const { changed, pushPromise } = commitSave((prev) => {
      if (!canSpinDailyWheel(prev.dailyWheel)) return prev;
      const applied = applyDailyWheelReward(prev, segment, new Date(), mult);
      ticketsAdded = applied.ticketsAdded;
      outcome = {
        headline: applied.headline,
        detail: applied.detail,
        isJackpot: applied.isJackpot,
      };
      return applied.nextSave;
    });
    if (changed && ticketsAdded > 0 && socialClient.getState().user) {
      void (async () => {
        if (pushPromise) await pushPromise;
        await socialClient.grantMissionTicket(ticketsAdded);
      })();
    }
    return outcome;
  };

  const handleRedeemCustomGiftCode = (gift: GiftCodeEntry) => {
    commitSave((prev) => {
      const prevCodes = prev.redeemedCodes || [];
      if (prevCodes.includes(gift.code)) return prev;

      const validCharIds = new Set(CHARACTERS.map((c) => c.id));
      const charsToAdd = gift.unlockCharacters.includes('all')
        ? CHARACTERS.map((c) => c.id)
        : gift.unlockCharacters.filter((id) => validCharIds.has(id));
      const nextUnlockedChars = Array.from(new Set([...prev.unlockedCharacters, ...charsToAdd]));
      const nextCharLevels = { ...prev.characterLevels };
      for (const id of charsToAdd) {
        nextCharLevels[id] = Math.max(1, nextCharLevels[id] || 1);
      }

      const validAccIds = new Set(ACCESSORIES.map((a) => a.id));
      const accsToAdd = gift.unlockAccessories.includes('all')
        ? ACCESSORIES.map((a) => a.id)
        : gift.unlockAccessories.filter((id) => validAccIds.has(id));
      const nextUnlockedAccs = Array.from(new Set([...prev.unlockedAccessories, ...accsToAdd]));
      const nextAccLevels = { ...prev.accessoryLevels };
      for (const id of accsToAdd) {
        nextAccLevels[id] = Math.max(1, nextAccLevels[id] || 1);
      }

      const nextAch = [...prev.stats.unlockedAchievements];
      let bonusCoins = 0;
      const shopOwnedCount = nextUnlockedChars.filter((id) => !STARTER_CHARACTER_IDS.includes(id)).length;
      if (shopOwnedCount >= 3 && !nextAch.includes('ach_collector_3')) {
        const ach = ACHIEVEMENTS.find((a) => a.id === 'ach_collector_3');
        if (ach) {
          nextAch.push(ach.id);
          bonusCoins += ach.reward;
        }
      }
      if (nextUnlockedChars.length >= CHARACTERS.length && !nextAch.includes('ach_full_roster')) {
        const ach = ACHIEVEMENTS.find((a) => a.id === 'ach_full_roster');
        if (ach) {
          nextAch.push(ach.id);
          bonusCoins += ach.reward;
        }
      }

      const gainedCoins = Math.max(0, gift.coins || 0) + bonusCoins;
      return {
        ...prev,
        coins: prev.coins + gainedCoins,
        unlockedCharacters: nextUnlockedChars,
        characterLevels: nextCharLevels,
        unlockedAccessories: nextUnlockedAccs,
        accessoryLevels: nextAccLevels,
        redeemedCodes: [...prevCodes, gift.code],
        stats: {
          ...prev.stats,
          totalCoinsEarned: prev.stats.totalCoinsEarned + gainedCoins,
          unlockedAchievements: nextAch,
        },
      };
    });
  };

  const handleOnlineLeave = () => {
    const role = onlineClient.getState().role;
    if (role === 'host') {
      onlineClient.closeRoom();
    } else {
      onlineClient.leaveRoom();
    }
    setOnlineNames(undefined);
    setScreen('online_lobby');
  };

  const handleJoinInvite = (code: string) => {
    const clean = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (clean.length < 4) return;
    const connState = onlineClient.getState();
    if (connState.room) {
      if (connState.role === 'host') {
        onlineClient.closeRoom();
      } else {
        onlineClient.leaveRoom();
      }
    }
    setOnlineNames(undefined);
    setInitialRoomCode(clean);
    setLobbyInstanceKey((k) => k + 1);
    setScreen('online_lobby');
  };

  const renderScreen = () => {
    if (screen === 'battle' && activeMatchConfig) {
      return (
        <BattleArena
          key={matchInstanceKey}
          config={activeMatchConfig}
          settings={saveData.settings}
          saveData={saveData}
          onlineNames={onlineNames}
          towerResumeSnapshot={activeTowerResumeSnap}
          towerResumeRun={
            activeMatchConfig?.towerFloor && towerRun && !towerRun.isOnline
              ? {
                  isOnline: false,
                  characterId: towerRun.characterId,
                  difficulty: towerRun.difficulty,
                  currentFloor: activeMatchConfig.towerFloor,
                  highestClearedFloor: towerRun.highestClearedFloor,
                  hpRatio: towerRun.hpRatio,
                  pickedAccessories: [...towerRun.pickedAccessories],
                }
              : null
          }
          onTowerSaveResume={(snap) => {
            saveTowerResumeSnapshot(snap);
            setSavedTowerResume(snap);
          }}
          onFinishSave={handleMatchFinishSave}
          onUpdateSettings={handleSettingsChange}
          onSpendCoin={(amount) =>
            commitSave((prev) => ({ ...prev, coins: Math.max(0, prev.coins - amount) }))
          }
          onConsumeBossAttempt={() =>
            commitSave((prev) => ({ ...prev, bossDaily: consumeBossAttempt(prev.bossDaily) }))
          }
          onOnlineReturnLobby={() => setScreen('online_lobby')}
          onOnlineLeave={handleOnlineLeave}
          onTutorialComplete={(rewardCoins) => {
            commitSave((prev) => {
              if (prev.tutorialCompleted) return prev;
              return {
                ...prev,
                coins: prev.coins + rewardCoins,
                tutorialCompleted: true,
                stats: {
                  ...prev.stats,
                  totalCoinsEarned: prev.stats.totalCoinsEarned + rewardCoins,
                },
              };
            });
          }}
          onExitMenu={(savedTowerMidMatch) => {
            setActiveTowerResumeSnap(null);
            if (savedTowerMidMatch) {
              setTowerRun((prev) => (prev ? { ...prev, active: false } : null));
              setScreen('menu');
              return;
            }
            if (activeMatchConfig?.towerFloor && towerRun && activeMatchConfig.onlineVariant !== 'tower') {
              setTowerRun((prev) => (prev ? { ...prev, active: true } : null));
              setScreen(towerRun.isOnline ? 'online_lobby' : 'play_setup');
              return;
            }
            setScreen('menu');
          }}
        />
      );
    }

    if (screen === 'online_lobby') {
      return (
        <OnlineLobby
          key={lobbyInstanceKey}
          unlockedCharacters={saveData.unlockedCharacters}
          characterLevels={saveData.characterLevels}
          unlockedAccessories={saveData.unlockedAccessories}
          accessoryLevels={saveData.accessoryLevels}
          accessorySlots={sanitizeAccessorySlots(saveData.accessorySlots ?? DEFAULT_ACCESSORY_SLOTS)}
          equippedP1={saveData.equippedP1Accessories}
          equippedSkins={saveData.equippedSkins || {}}
          equippedVictoryEffect={saveData.equippedVictoryEffect ?? null}
          rankPoints={saveData.rankPoints}
          settings={saveData.settings}
          bossAttemptsLeft={getBossAttemptsLeft(saveData.bossDaily)}
          bossAttemptsLimit={BOSS_DAILY_LIMIT}
          towerAttemptsLeft={getTowerAttemptsLeft(saveData.towerDaily)}
          towerAttemptsLimit={TOWER_DAILY_LIMIT}
          favoriteCharacters={saveData.favoriteCharacters || []}
          onToggleFavorite={handleToggleFavoriteCharacter}
          initialJoinCode={initialRoomCode}
          onClearInitialJoinCode={() => setInitialRoomCode(null)}
          onOpenProfile={(target) => setProfileTarget(target)}
          onOpenBounty={() => setShowBountyModal(true)}
          onStartTowerOnline={(charId) => handleStartTower(charId, true)}
          onBack={() => {
            const role = onlineClient.getState().role;
            if (role === 'host') onlineClient.closeRoom();
            else if (role === 'guest' || role === 'spectator') onlineClient.leaveRoom();
            setScreen('menu');
          }}
        />
      );
    }

    if (screen === 'leaderboard') {
      return (
        <LeaderboardScreen
          onBack={() => setScreen('menu')}
          onOpenProfile={(target) => setProfileTarget(target)}
        />
      );
    }

    if (screen === 'play_setup') {
      return (
        <PlaySetup
          unlockedCharacters={saveData.unlockedCharacters}
          characterLevels={saveData.characterLevels}
          unlockedAccessories={saveData.unlockedAccessories}
          accessoryLevels={saveData.accessoryLevels}
          accessorySlots={sanitizeAccessorySlots(saveData.accessorySlots ?? DEFAULT_ACCESSORY_SLOTS)}
          equippedP1={saveData.equippedP1Accessories}
          equippedP2={saveData.equippedP2Accessories}
          equippedSkins={saveData.equippedSkins || {}}
          settings={saveData.settings}
          bossAttemptsLeft={getBossAttemptsLeft(saveData.bossDaily)}
          bossAttemptsLimit={BOSS_DAILY_LIMIT}
          towerAttemptsLeft={getTowerAttemptsLeft(saveData.towerDaily)}
          towerAttemptsLimit={TOWER_DAILY_LIMIT}
          favoriteCharacters={saveData.favoriteCharacters || []}
          botAntiFarm={saveData.botAntiFarm}
          onToggleFavorite={handleToggleFavoriteCharacter}
          onStartBattle={handleStartBattle}
          onStartTower={(charId) => handleStartTower(charId, false)}
          savedTowerResume={savedTowerResume}
          onResumeTower={handleResumeTower}
          onDiscardTowerResume={handleDiscardTowerResume}
          onBack={() => setScreen('menu')}
        />
      );
    }

    if (screen === 'characters') {
      return (
        <CharacterGallery
          unlockedCharacters={saveData.unlockedCharacters}
          characterLevels={saveData.characterLevels}
          favoriteCharacters={saveData.favoriteCharacters || []}
          onToggleFavorite={handleToggleFavoriteCharacter}
          onBack={() => setScreen('menu')}
          onGoToShop={() => setScreen('shop')}
        />
      );
    }

    if (screen === 'shop') {
      return (
        <ShopScreen
          coins={saveData.coins}
          unlockedCharacters={saveData.unlockedCharacters}
          characterLevels={saveData.characterLevels}
          expertWinsByChar={saveData.stats.expertWinsByChar || {}}
          characterUpgradeProgress={saveData.stats.characterUpgradeProgress || {}}
          unlockedAccessories={saveData.unlockedAccessories}
          accessoryLevels={saveData.accessoryLevels}
          accessorySlots={sanitizeAccessorySlots(saveData.accessorySlots ?? DEFAULT_ACCESSORY_SLOTS)}
          equippedP1={saveData.equippedP1Accessories}
          equippedP2={saveData.equippedP2Accessories}
          ownedCosmetics={sanitizeOwnedCosmetics(saveData.ownedCosmetics)}
          equippedProfileFrame={saveData.equippedProfileFrame ?? null}
          equippedNameplate={saveData.equippedNameplate ?? null}
          equippedVictoryEffect={saveData.equippedVictoryEffect ?? null}
          skinTickets={saveData.skinTickets || 0}
          ownedSkins={saveData.ownedSkins || []}
          equippedSkins={saveData.equippedSkins || {}}
          skinGachaPity={saveData.skinGachaPity || 0}
          skinGachaLegendaryPity={saveData.skinGachaLegendaryPity || 0}
          skinGachaMythicalPity={saveData.skinGachaMythicalPity || 0}
          favoriteCharacters={saveData.favoriteCharacters || []}
          isLoggedIn={Boolean(socialSnap.user)}
          onBuyCharacter={handleBuyCharacter}
          onUpgradeCharacter={handleUpgradeCharacter}
          onBuyAccessory={handleBuyAccessory}
          onUpgradeAccessory={handleUpgradeAccessory}
          onUpgradeAccessorySlots={handleUpgradeAccessorySlots}
          onToggleEquipAccessory={handleToggleEquipAccessory}
          onBuyCosmetic={handleBuyCosmetic}
          onEquipCosmetic={handleEquipCosmetic}
          onToggleFavorite={handleToggleFavoriteCharacter}
          onRollSkinGacha={handleRollSkinGacha}
          onEquipSkin={handleEquipSkin}
          onEquipBestSkins={handleEquipBestSkins}
          dailyShop={socialSnap.dailyShop}
          activeBoosts={socialSnap.cloudProfile?.activeBoosts || saveData.activeBoosts}
          onBuyDailyShopItem={(itemId) => socialClient.buyDailyShopItem(itemId)}
          onBragSkin={(skinId) => socialClient.bragGachaSkin(skinId)}
          onBack={() => setScreen('menu')}
        />
      );
    }

    if (screen === 'settings') {
      return (
        <SettingsScreen
          settings={saveData.settings}
          onChange={handleSettingsChange}
          onBack={() => setScreen('menu')}
        />
      );
    }

    if (screen === 'statistics') {
      return (
        <StatisticsScreen stats={saveData.stats} onBack={() => setScreen('menu')} />
      );
    }

    if (screen === 'missions') {
      return (
        <MissionsScreen
          coins={saveData.coins}
          skinTickets={saveData.skinTickets || 0}
          missions={saveData.missions}
          unlockedCharacters={saveData.unlockedCharacters}
          x2CoinBoost={x2CoinBoost}
          onClaimMission={handleClaimMission}
          onClaimAll={handleClaimAllMissions}
          onBack={() => setScreen('menu')}
        />
      );
    }

    if (screen === 'credits') {
      return (
        <CreditsScreen
          coins={saveData.coins}
          redeemedCodes={saveData.redeemedCodes || []}
          onAddCoins={(amount) =>
            commitSave((prev) => ({
              ...prev,
              coins: prev.coins + amount,
              stats: {
                ...prev.stats,
                totalCoinsEarned: prev.stats.totalCoinsEarned + amount,
              },
            }))
          }
          onRedeemCode={(code, reward) =>
            commitSave((prev) => {
              const prevCodes = prev.redeemedCodes || [];
              if (prevCodes.includes(code)) return prev;
              return {
                ...prev,
                coins: prev.coins + reward,
                redeemedCodes: [...prevCodes, code],
                stats: {
                  ...prev.stats,
                  totalCoinsEarned: prev.stats.totalCoinsEarned + reward,
                },
              };
            })
          }
          onUnlockAllCharacters={(code) =>
            commitSave((prev) => {
              const prevCodes = prev.redeemedCodes || [];
              if (prevCodes.includes(code)) return prev;
              const nextUnlocked = Array.from(
                new Set([...prev.unlockedCharacters, ...CHARACTERS.map((c) => c.id)])
              );
              const nextLevels = { ...prev.characterLevels };
              for (const c of CHARACTERS) {
                nextLevels[c.id] = Math.max(1, nextLevels[c.id] || 1);
              }
              const nextAch = [...prev.stats.unlockedAchievements];
              let bonusCoins = 0;
              const shopOwnedCount = nextUnlocked.filter((id) => !STARTER_CHARACTER_IDS.includes(id)).length;
              if (shopOwnedCount >= 3 && !nextAch.includes('ach_collector_3')) {
                const ach = ACHIEVEMENTS.find((a) => a.id === 'ach_collector_3');
                if (ach) {
                  nextAch.push(ach.id);
                  bonusCoins += ach.reward;
                }
              }
              if (nextUnlocked.length >= CHARACTERS.length && !nextAch.includes('ach_full_roster')) {
                const ach = ACHIEVEMENTS.find((a) => a.id === 'ach_full_roster');
                if (ach) {
                  nextAch.push(ach.id);
                  bonusCoins += ach.reward;
                }
              }
              return {
                ...prev,
                coins: prev.coins + bonusCoins,
                unlockedCharacters: nextUnlocked,
                characterLevels: nextLevels,
                redeemedCodes: [...prevCodes, code],
                stats: {
                  ...prev.stats,
                  totalCoinsEarned: prev.stats.totalCoinsEarned + bonusCoins,
                  unlockedAchievements: nextAch,
                },
              };
            })
          }
          onOpenAdmin={() => {
            setAdminInitialTab('codes');
            setShowAdminModal(true);
          }}
          onRedeemCustomGiftCode={handleRedeemCustomGiftCode}
          onBack={() => setScreen('menu')}
        />
      );
    }

    const hasAffordableShopItem =
      hasAffordableCharacter(
        saveData.coins,
        saveData.unlockedCharacters,
        CHARACTERS,
        saveData.stats.expertWinsByChar || {}
      ) ||
      hasAffordableAccessory(saveData.coins, saveData.unlockedAccessories);

    return (
      <MainMenu
        coins={saveData.coins}
        skinTickets={saveData.skinTickets || 0}
        rankPoints={saveData.rankPoints ?? 100}
        equippedTitle={saveData.equippedTitle || 'title_rookie'}
        equippedNameplate={saveData.equippedNameplate ?? null}
        claimableMissionsCount={countClaimableMissions(saveData.missions, saveData.unlockedCharacters)}
        canSpinDailyWheel={canSpinDailyWheel(saveData.dailyWheel)}
        hasAffordableShopItem={hasAffordableShopItem}
        unreadLobbyChat={onlineSnap.unreadChatCount}
        showcasePaused={
          !assetsReady ||
          showWhatsNew ||
          showHighlightModal ||
          showDailyWheel ||
          showAdminModal ||
          Boolean(profileTarget)
        }
        soundEnabled={saveData.settings.soundEnabled}
        latestHighlightsCount={latestHighlights.length}
        savedTowerFloor={savedTowerResume?.run.currentFloor ?? null}
        onResumeTower={handleResumeTower}
        onOpenHighlights={() => setShowHighlightModal(true)}
        onOpenWhatsNew={() => setShowWhatsNew(true)}
        onOpenDailyWheel={() => setShowDailyWheel(true)}
        onOpenTutorial={() => {
          soundEngine.unlock();
          const curSave = saveDataRef.current;
          handleStartBattle({
            mode: 'practice',
            isTutorial: true,
            botDifficulty: 'normal',
            mapId: PRACTICE_MAP.id,
            p1CharacterId: 'doraemon',
            p2CharacterId: 'bo_chien_binh',
            p1CharacterLevel: curSave.characterLevels?.doraemon || 1,
            p2CharacterLevel: 1,
            p1SkinId: curSave.equippedSkins?.doraemon || null,
            p2SkinId: null,
            p1Accessories: [],
            p2Accessories: [],
            accessoryLevels: curSave.accessoryLevels,
            characterLevels: curSave.characterLevels,
            roundTime: 0,
            totalRounds: 1,
            weather: 'sunny',
            dynamicWeather: false,
            rageEnabled: true,
            weatherEffectsEnabled: false,
          });
        }}
        tutorialCompleted={Boolean(saveData.tutorialCompleted)}
        onOpenOwnProfile={() => {
          if (socialSnap.user) {
            setProfileTarget({ userId: socialSnap.user.id, username: socialSnap.user.username });
          }
        }}
        onOpenAdminShortcut={() => {
          void socialClient.openAdminDirect().then((res) => {
            if (res.ok) {
              setAdminInitialTab('overview');
              setShowAdminModal(true);
            } else if (res.error) {
              socialClient.pushNotice('error', res.error);
            }
          });
        }}
        onToggleSound={handleToggleSound}
        onNavigate={setScreen}
      />
    );
  };

  return (
    <ErrorBoundary onResetScreen={() => setScreen('menu')}>
      {renderScreen()}
      {!assetsReady && <LoadingScreen onComplete={() => setAssetsReady(true)} />}
      {assetsReady && showDailyWheel && screen !== 'battle' && (
        <DailyWheelModal
          coins={saveData.coins}
          dailyWheel={saveData.dailyWheel}
          x2CoinBoost={x2CoinBoost}
          onSpinComplete={handleDailyWheelSpin}
          onClose={() => setShowDailyWheel(false)}
        />
      )}
      {assetsReady && showWhatsNew && screen !== 'battle' && (
        <WhatsNewModal
          onClose={closeWhatsNew}
          onHideForOneHour={hideWhatsNewForOneHour}
          onGoToCredits={() => {
            closeWhatsNew();
            setScreen('credits');
          }}
          onOpenAdminEditor={() => {
            closeWhatsNew();
            setAdminInitialTab('broadcast');
            setShowAdminModal(true);
          }}
        />
      )}
      {showHighlightModal && latestHighlights.length > 0 && (
        <ComboHighlightModal
          clips={latestHighlights}
          graphicsQuality={saveData.settings.graphicsQuality}
          onClose={() => setShowHighlightModal(false)}
        />
      )}
      {showAdminModal && screen !== 'battle' && (
        <AdminModal
          initialTab={adminInitialTab}
          onClose={() => setShowAdminModal(false)}
        />
      )}
      {profileTarget && (
        <PlayerProfileModal
          target={profileTarget}
          saveData={saveData}
          isInRoom={Boolean(onlineSnap.room)}
          onUpdateSaveData={(updater) => {
            commitSave(updater, { syncCloud: false });
          }}
          onClose={() => setProfileTarget(null)}
        />
      )}
      <SocialPanel
        hidden={screen === 'battle'}
        onJoinInvite={handleJoinInvite}
        onOpenProfile={(target) => setProfileTarget(target)}
      />

      {/* Server-wide 4s Admin Alert Popup */}
      {socialSnap.activeAlert && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[95] w-[92vw] max-w-lg px-2 pointer-events-auto animate-in fade-in slide-in-from-top-4 duration-200">
          <div className="relative overflow-hidden rounded-2xl border-2 border-amber-400/80 bg-gradient-to-r from-amber-950/95 via-[#181B29]/95 to-rose-950/95 backdrop-blur-md shadow-2xl shadow-amber-500/25 px-4 py-3 flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center shrink-0">
              <BellRing className="w-5 h-5 text-amber-300 animate-bounce" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold uppercase tracking-widest px-1.5 py-0.5 rounded bg-amber-500/25 text-amber-200 border border-amber-400/40">
                  THÔNG BÁO HỆ THỐNG
                </span>
                <span className="text-[11px] text-amber-300/80 font-medium">
                  {socialSnap.activeAlert.senderName}
                </span>
              </div>
              <p className="text-sm font-semibold text-white mt-1 leading-snug break-words">
                {socialSnap.activeAlert.message}
              </p>
            </div>
            <button
              onClick={() => socialClient.dismissAlert()}
              aria-label="Đóng thông báo"
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/70 transition-all active:scale-90"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Corner Achievement Unlock Toast Banner (shows for 5s then fades out) */}
      {achToasts.length > 0 && (
        <div className="fixed top-4 right-4 z-[96] flex flex-col gap-2 w-[88vw] max-w-xs pointer-events-none">
          {achToasts.map((toast) => (
            <div
              key={toast.key}
              className={`pointer-events-auto rounded-2xl border border-amber-400/75 bg-gradient-to-r from-[#1A160B]/95 via-[#171A26]/95 to-[#121622]/95 backdrop-blur-md shadow-2xl shadow-amber-500/20 px-3.5 py-3 flex items-center gap-3 ${
                toast.exiting ? 'ach-toast-exit' : 'ach-toast-enter'
              }`}
            >
              <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-400/50 flex items-center justify-center shrink-0">
                <Award className="w-5 h-5 text-amber-300" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-widest text-amber-300">
                  Mở Khóa Thành Tựu
                </div>
                <div className="text-sm font-extrabold text-white truncate">
                  {toast.title}
                </div>
                {(toast.rewardCoins > 0 || toast.rewardTickets > 0) && (
                  <div className="text-[11px] font-semibold text-emerald-300 mt-0.5">
                    {toast.rewardCoins > 0 ? `+${toast.rewardCoins.toLocaleString()} xu` : ''}
                    {toast.rewardCoins > 0 && toast.rewardTickets > 0 ? ' · ' : ''}
                    {toast.rewardTickets > 0 ? `+${toast.rewardTickets} vé` : ''}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Global Button Click/Tap Ripple Effect */}
      <ButtonFxLayer enabled={saveData.settings.buttonClickFx !== false} />

      {/* Unread Online Room Chat Popup Notification */}
      {onlineSnap.latestUnreadPopup &&
        screen !== 'online_lobby' &&
        screen !== 'battle' && (
          <div className="fixed bottom-4 left-4 z-[88] w-[88vw] max-w-sm pointer-events-auto animate-in fade-in slide-in-from-bottom-3 duration-200">
            <div className="rounded-xl border border-indigo-400/50 bg-[#141826]/95 backdrop-blur-md shadow-2xl p-3 flex items-start gap-2.5">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playSfx('click');
                  onlineClient.dismissUnreadChatPopup();
                  setScreen('online_lobby');
                }}
                className="flex-1 min-w-0 flex items-start gap-2.5 text-left active:scale-[0.98] transition-transform"
              >
                <div className="w-8 h-8 rounded-lg bg-indigo-500/25 border border-indigo-400/40 flex items-center justify-center shrink-0 mt-0.5">
                  <MessageSquare className="w-4 h-4 text-indigo-300" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-bold text-indigo-300 truncate">
                      {onlineSnap.latestUnreadPopup.senderName}
                    </span>
                    <span className="text-[10px] text-slate-400 uppercase tracking-wider">
                      • Tin nhắn phòng
                    </span>
                  </div>
                  <p className="text-xs text-slate-100 mt-0.5 line-clamp-2 break-words">
                    {onlineSnap.latestUnreadPopup.text}
                  </p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => onlineClient.dismissUnreadChatPopup()}
                aria-label="Đóng tin nhắn"
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/70 active:scale-90 transition-all"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Friend Gacha Brag Popup (Legendary / Mythical) */}
        {socialSnap.gachaBragPopup && (
          <div className="fixed bottom-4 right-4 z-[96] w-[92vw] max-w-sm">
            <div
              className={`relative overflow-hidden rounded-2xl border-2 p-4 shadow-2xl backdrop-blur-md space-y-2 ${
                socialSnap.gachaBragPopup.rarity === 'mythical'
                  ? 'border-rose-400 bg-gradient-to-br from-[#350D24]/95 via-[#171226]/95 to-[#0E182B]/95 skin-glint-mythical'
                  : 'border-amber-400 bg-gradient-to-br from-[#2B1F0A]/95 to-[#141824]/95 skin-glint-legendary'
              }`}
            >
              <div className="relative z-10 flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Sparkles className="w-5 h-5 text-amber-300 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                      {socialSnap.gachaBragPopup.rarity === 'mythical' ? 'Khoe Mythical!' : 'Khoe Legend!'}
                    </div>
                    <div className="text-sm font-extrabold text-white truncate">
                      {socialSnap.gachaBragPopup.fromUsername}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => socialClient.dismissGachaBrag()}
                  className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/10"
                  aria-label="Đóng thông báo khoe"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="relative z-10 text-xs text-slate-100 leading-relaxed">
                Vừa quay trúng skin{' '}
                <strong className="text-amber-300">{socialSnap.gachaBragPopup.skinName}</strong> (
                {CHARACTERS.find((c) => c.id === socialSnap.gachaBragPopup?.charId)?.name ||
                  socialSnap.gachaBragPopup.charId}
                )!
              </p>
            </div>
          </div>
        )}

        {/* Leo Tháp 10 Tầng Modal */}
        {towerRun && towerRun.active && (
          <TowerModal
            run={towerRun}
            coins={saveData.coins}
            towerAttemptsLeft={getTowerAttemptsLeft(saveData.towerDaily)}
            towerAttemptsLimit={TOWER_DAILY_LIMIT}
            entryError={towerEntryError}
            payingEntry={towerPayingEntry}
            onChangeDifficulty={handleTowerChangeDifficulty}
            onStartFloor={handleTowerStartFloor}
            onPickAccessory={handleTowerPickAccessory}
            onCloseAndClaim={handleTowerCloseAndClaim}
          />
        )}

        {/* Bảng Truy Nã (Bounty) Modal */}
        {showBountyModal && (
          <BountyModal
            myUserId={socialSnap.user?.id}
            myCoins={saveData.coins}
            onCoinsChanged={(coins) => commitSave((prev) => ({ ...prev, coins }))}
            onClose={() => setShowBountyModal(false)}
          />
        )}

        {/* Banned Account Notice Modal */}
        {socialSnap.bannedNotice && (
          <div className="fixed inset-0 z-[120] bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
            <div className="w-full max-w-md rounded-2xl border-2 border-rose-500/80 bg-[#190D12] p-6 text-center space-y-4 shadow-2xl shadow-rose-950/80">
              <div className="w-12 h-12 mx-auto rounded-full bg-rose-600/20 border border-rose-400/50 flex items-center justify-center text-rose-300">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <h2 className="font-display text-2xl font-extrabold uppercase text-rose-300">
                Tài Khoản Đã Bị Khóa
              </h2>
              <p className="text-sm text-slate-100 leading-relaxed bg-rose-950/40 border border-rose-500/30 rounded-xl px-4 py-3">
                {socialSnap.bannedNotice}
              </p>
              <button
                type="button"
                onClick={() => socialClient.dismissBanNotice()}
                className="w-full min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-sm"
              >
                Đã hiểu
              </button>
            </div>
          </div>
        )}
    </ErrorBoundary>
  );
}
