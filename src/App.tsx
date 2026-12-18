import { Component, ErrorInfo, ReactNode, useEffect, useState } from 'react';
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
import { CHARACTERS } from './game/characters';
import { loadSaveData, persistSaveData, STARTER_CHARACTER_IDS } from './game/storage';
import { soundEngine } from './game/audio';
import { onlineClient } from './game/onlineClient';
import { GiftCodeEntry, socialClient } from './game/socialClient';
import {
  applyDailyWheelReward,
  canSpinDailyWheel,
  WheelSegmentDef,
} from './game/dailyWheel';
import {
  ACCESSORIES,
  ACHIEVEMENTS,
  EMPTY_CHARACTER_UPGRADE_PROGRESS,
  getAccessoryUpgradeCost,
  getCharacterUpgradeCost,
  getExpertWinsForChar,
  hasAffordableAccessory,
  hasAffordableCharacter,
  isCharacterUpgradeMissionComplete,
  MAX_ACCESSORY_LEVEL,
  MAX_CHARACTER_LEVEL,
  REQUIRED_EXPERT_WINS_TO_UNLOCK,
} from './game/shopData';
import {
  applyMatchToMissions,
  countClaimableMissions,
  DAILY_MISSIONS,
  syncMissionPeriods,
  WEEKLY_MISSIONS,
} from './game/missions';
import {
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

export default function App() {
  const [saveData, setSaveData] = useState<SaveData>(() => loadSaveData());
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
  const [activeMatchConfig, setActiveMatchConfig] = useState<MatchConfig | null>(null);
  const [onlineNames, setOnlineNames] = useState<{ hostName: string; guestName: string } | undefined>(
    undefined
  );
  const [latestHighlights, setLatestHighlights] = useState<ComboHighlightClip[]>([]);
  const [showHighlightModal, setShowHighlightModal] = useState(false);
  const [showDailyWheel, setShowDailyWheel] = useState(false);
  const [showAdminModal, setShowAdminModal] = useState(false);
  const [x2CoinBoost, setX2CoinBoost] = useState<boolean>(
    () => socialClient.getState().events.x2CoinBoost
  );
  const [showWhatsNew, setShowWhatsNew] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      const code = new URLSearchParams(window.location.search).get('room');
      if (code && code.trim().length >= 4) return false;
      return localStorage.getItem('chaos_arena_whats_new_v6') !== '1';
    } catch {
      return false;
    }
  });

  const closeWhatsNew = () => {
    setShowWhatsNew(false);
    try {
      localStorage.setItem('chaos_arena_whats_new_v6', '1');
    } catch {
      // Ignore storage errors
    }
  };

  // Clean ?room= param from URL bar once read & initialize social socket client
  useEffect(() => {
    socialClient.init();
    const unsubSocial = socialClient.subscribe((snap) => {
      setX2CoinBoost(snap.events.x2CoinBoost);
    });
    if (typeof window !== 'undefined' && window.location.search.includes('room=')) {
      const cleanUrl = `${window.location.pathname}${window.location.hash}`;
      window.history.replaceState({}, '', cleanUrl);
    }
    return () => {
      unsubSocial();
    };
  }, []);

  // Subscribe to online match start & return-to-lobby events
  useEffect(() => {
    const unsubStart = onlineClient.onEvent<OnlineRoomState>('room:match_start', (room) => {
      const redTeam = room.teamRed && room.teamRed.length > 0 ? room.teamRed : [room.host];
      const blueTeam =
        room.teamBlue && room.teamBlue.length > 0
          ? room.teamBlue
          : room.guest
            ? [room.guest]
            : [];
      if (redTeam.length === 0 || blueTeam.length === 0) return;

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

      const mergedLevels: Record<string, number> = {};
      for (const p of seatedOrder) {
        if (p.accessoryLevels) {
          Object.assign(mergedLevels, p.accessoryLevels);
        }
      }

      const teamFighters = seatedOrder.map((p, idx) => ({
        memberId: p.id,
        name: p.name,
        team: (idx < redTeam.length ? 0 : 1) as 0 | 1,
        characterId: p.characterId,
        characterLevel: p.characterLevel || 1,
        accessories: p.accessories,
        accessoryLevels: p.accessoryLevels,
      }));

      const p1Anchor = redTeam[0];
      const p2Anchor = blueTeam[0];

      soundEngine.unlock();
      setOnlineNames({
        hostName: redTeam.length > 1 ? `Đội Đỏ (${redTeam.length})` : p1Anchor.name,
        guestName: blueTeam.length > 1 ? `Đội Xanh (${blueTeam.length})` : p2Anchor.name,
      });
      setActiveMatchConfig({
        mode,
        onlineVariant: room.rules.variant,
        onlineTeamSize: room.rules.teamSize,
        teamFighters,
        localPlayerIndex,
        botDifficulty: 'normal',
        mapId: room.rules.mapId,
        p1CharacterId: p1Anchor.characterId,
        p2CharacterId: p2Anchor.characterId,
        p1CharacterLevel: p1Anchor.characterLevel || 1,
        p2CharacterLevel: p2Anchor.characterLevel || 1,
        p1Accessories: p1Anchor.accessories,
        p2Accessories: p2Anchor.accessories,
        accessoryLevels: mergedLevels,
        roundTime: room.rules.roundTime,
        totalRounds: room.rules.totalRounds,
        weather: room.rules.weather,
        dynamicWeather: room.rules.dynamicWeather,
        rageEnabled: room.rules.rageEnabled,
        weatherEffectsEnabled: room.rules.weatherEffectsEnabled,
      });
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

  // Persist saveData whenever it changes
  useEffect(() => {
    persistSaveData(saveData);
  }, [saveData]);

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
      soundEngine.playMusic('battle');
    } else {
      soundEngine.playMusic('menu');
    }
  }, [screen]);

  const handleToggleSound = () => {
    setSaveData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        soundEnabled: !prev.settings.soundEnabled,
      },
    }));
  };

  const handleBuyCharacter = (charId: string, price: number) => {
    setSaveData((prev) => {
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
    setSaveData((prev) => {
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
      return {
        ...prev,
        coins: prev.coins - cost,
        characterLevels: {
          ...prev.characterLevels,
          [charId]: currentLevel + 1,
        },
      };
    });
  };

  const handleBuyAccessory = (accId: string, price: number) => {
    setSaveData((prev) => {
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
    setSaveData((prev) => {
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
    setSaveData((prev) => {
      const key = player === 0 ? 'equippedP1Accessories' : 'equippedP2Accessories';
      const current = prev[key];
      let next: string[];
      if (current.includes(accId)) {
        next = current.filter((id) => id !== accId);
      } else if (current.length >= 2) {
        next = [current[1], accId];
      } else {
        next = [...current, accId];
      }
      return { ...prev, [key]: next };
    });
  };

  const handleSettingsChange = (nextSettings: GameSettings) => {
    setSaveData((prev) => ({ ...prev, settings: nextSettings }));
  };

  const handleStartBattle = (config: MatchConfig) => {
    setOnlineNames(undefined);
    setActiveMatchConfig(config);
    setScreen('battle');
  };

  const handleMatchFinishSave = (result: MatchResult) => {
    if (result.mode === 'practice') {
      return;
    }
    if (result.highlights && result.highlights.length > 0) {
      setLatestHighlights(result.highlights);
    }
    setSaveData((prev) => {
      const nextAch = Array.from(
        new Set([...prev.stats.unlockedAchievements, ...result.unlockedAchievements])
      );
      const isBotMode = result.mode === 'vs_bot' || result.mode === 'boss';
      const countBotProgress =
        result.mode !== 'local_1v1' &&
        result.mode !== 'online_host' &&
        result.mode !== 'online_guest' &&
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
      return {
        ...prev,
        coins: prev.coins + result.coinsEarned,
        stats: {
          matchesPlayed: prev.stats.matchesPlayed + 1,
          matchesWon: prev.stats.matchesWon + (countBotProgress && result.winner === 'p1' ? 1 : 0),
          totalKills: prev.stats.totalKills + (countBotProgress ? result.p1Stats.kills : 0),
          highestCombo: countBotProgress
            ? Math.max(prev.stats.highestCombo, result.p1Stats.maxCombo)
            : prev.stats.highestCombo,
          totalDamageDealt: prev.stats.totalDamageDealt + result.p1Stats.damageDealt,
          totalCrits: prev.stats.totalCrits + (countBotProgress ? result.p1Stats.critsLanded : 0),
          totalCoinsEarned: prev.stats.totalCoinsEarned + result.coinsEarned,
          unlockedAchievements: nextAch,
          expertWinsByChar: nextExpertWins,
          expertWins: nextTotalExpertWins,
          bossExpertWins: nextBossExpertWins,
          characterUpgradeProgress: nextUpgradeProgress,
        },
        missions: applyMatchToMissions(prev.missions, result),
      };
    });
  };

  const handleClaimMission = (missionId: string, frequency: MissionFrequency) => {
    setSaveData((prev) => {
      const synced = syncMissionPeriods(prev.missions);
      const list = frequency === 'daily' ? DAILY_MISSIONS : WEEKLY_MISSIONS;
      const def = list.find((m) => m.id === missionId);
      if (!def) return prev;

      const progressMap = frequency === 'daily' ? synced.dailyProgress : synced.weeklyProgress;
      const claimedList = frequency === 'daily' ? synced.dailyClaimed : synced.weeklyClaimed;

      if ((progressMap[missionId] || 0) < def.target || claimedList.includes(missionId)) {
        return prev;
      }

      const reward = def.reward * (x2CoinBoost ? 2 : 1);
      const nextMissions = {
        ...synced,
        dailyClaimed: frequency === 'daily' ? [...synced.dailyClaimed, missionId] : synced.dailyClaimed,
        weeklyClaimed: frequency === 'weekly' ? [...synced.weeklyClaimed, missionId] : synced.weeklyClaimed,
      };

      return {
        ...prev,
        coins: prev.coins + reward,
        stats: {
          ...prev.stats,
          totalCoinsEarned: prev.stats.totalCoinsEarned + reward,
        },
        missions: nextMissions,
      };
    });
  };

  const handleClaimAllMissions = (frequency: MissionFrequency) => {
    setSaveData((prev) => {
      const synced = syncMissionPeriods(prev.missions);
      const list = frequency === 'daily' ? DAILY_MISSIONS : WEEKLY_MISSIONS;
      const progressMap = frequency === 'daily' ? synced.dailyProgress : synced.weeklyProgress;
      const claimedList = frequency === 'daily' ? synced.dailyClaimed : synced.weeklyClaimed;

      const rewardMult = x2CoinBoost ? 2 : 1;
      const newlyClaimed: string[] = [];
      let totalReward = 0;

      for (const m of list) {
        if ((progressMap[m.id] || 0) >= m.target && !claimedList.includes(m.id)) {
          newlyClaimed.push(m.id);
          totalReward += m.reward * rewardMult;
        }
      }

      if (newlyClaimed.length === 0) return prev;

      const nextMissions = {
        ...synced,
        dailyClaimed: frequency === 'daily' ? [...synced.dailyClaimed, ...newlyClaimed] : synced.dailyClaimed,
        weeklyClaimed: frequency === 'weekly' ? [...synced.weeklyClaimed, ...newlyClaimed] : synced.weeklyClaimed,
      };

      return {
        ...prev,
        coins: prev.coins + totalReward,
        stats: {
          ...prev.stats,
          totalCoinsEarned: prev.stats.totalCoinsEarned + totalReward,
        },
        missions: nextMissions,
      };
    });
  };

  const handleDailyWheelSpin = (segment: WheelSegmentDef): DailyWheelOutcome => {
    const mult = x2CoinBoost ? 2 : 1;
    const applied = applyDailyWheelReward(saveData, segment, new Date(), mult);
    setSaveData((prev) => {
      if (!canSpinDailyWheel(prev.dailyWheel)) return prev;
      // Preserve any concurrent non-wheel state while applying exact rolled outcome
      if (prev === saveData) return applied.nextSave;
      return applyDailyWheelReward(prev, segment, new Date(), mult).nextSave;
    });
    return {
      headline: applied.headline,
      detail: applied.detail,
      isJackpot: applied.isJackpot,
    };
  };

  const handleRedeemCustomGiftCode = (gift: GiftCodeEntry) => {
    setSaveData((prev) => {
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
          config={activeMatchConfig}
          settings={saveData.settings}
          saveData={saveData}
          onlineNames={onlineNames}
          onFinishSave={handleMatchFinishSave}
          onUpdateSettings={handleSettingsChange}
          onSpendCoin={(amount) =>
            setSaveData((prev) => ({ ...prev, coins: Math.max(0, prev.coins - amount) }))
          }
          onOnlineReturnLobby={() => setScreen('online_lobby')}
          onOnlineLeave={handleOnlineLeave}
          onExitMenu={() => setScreen('menu')}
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
          equippedP1={saveData.equippedP1Accessories}
          settings={saveData.settings}
          initialJoinCode={initialRoomCode}
          onClearInitialJoinCode={() => setInitialRoomCode(null)}
          onBack={() => {
            const role = onlineClient.getState().role;
            if (role === 'host') onlineClient.closeRoom();
            else if (role === 'guest' || role === 'spectator') onlineClient.leaveRoom();
            setScreen('menu');
          }}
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
          equippedP1={saveData.equippedP1Accessories}
          equippedP2={saveData.equippedP2Accessories}
          settings={saveData.settings}
          onStartBattle={handleStartBattle}
          onBack={() => setScreen('menu')}
        />
      );
    }

    if (screen === 'characters') {
      return (
        <CharacterGallery
          unlockedCharacters={saveData.unlockedCharacters}
          characterLevels={saveData.characterLevels}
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
          equippedP1={saveData.equippedP1Accessories}
          equippedP2={saveData.equippedP2Accessories}
          onBuyCharacter={handleBuyCharacter}
          onUpgradeCharacter={handleUpgradeCharacter}
          onBuyAccessory={handleBuyAccessory}
          onUpgradeAccessory={handleUpgradeAccessory}
          onToggleEquipAccessory={handleToggleEquipAccessory}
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
          missions={saveData.missions}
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
            setSaveData((prev) => ({
              ...prev,
              coins: prev.coins + amount,
              stats: {
                ...prev.stats,
                totalCoinsEarned: prev.stats.totalCoinsEarned + amount,
              },
            }))
          }
          onRedeemCode={(code, reward) =>
            setSaveData((prev) => {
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
            setSaveData((prev) => {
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
          onOpenAdmin={() => setShowAdminModal(true)}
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
        claimableMissionsCount={countClaimableMissions(saveData.missions)}
        canSpinDailyWheel={canSpinDailyWheel(saveData.dailyWheel)}
        hasAffordableShopItem={hasAffordableShopItem}
        showcasePaused={showWhatsNew || showHighlightModal || showDailyWheel || showAdminModal}
        soundEnabled={saveData.settings.soundEnabled}
        latestHighlightsCount={latestHighlights.length}
        onOpenHighlights={() => setShowHighlightModal(true)}
        onOpenWhatsNew={() => setShowWhatsNew(true)}
        onOpenDailyWheel={() => setShowDailyWheel(true)}
        onToggleSound={handleToggleSound}
        onNavigate={setScreen}
      />
    );
  };

  return (
    <ErrorBoundary onResetScreen={() => setScreen('menu')}>
      {renderScreen()}
      {showDailyWheel && screen !== 'battle' && (
        <DailyWheelModal
          coins={saveData.coins}
          dailyWheel={saveData.dailyWheel}
          x2CoinBoost={x2CoinBoost}
          onSpinComplete={handleDailyWheelSpin}
          onClose={() => setShowDailyWheel(false)}
        />
      )}
      {showWhatsNew && screen !== 'battle' && (
        <WhatsNewModal
          onClose={closeWhatsNew}
          onGoToCredits={() => {
            closeWhatsNew();
            setScreen('credits');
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
        <AdminModal onClose={() => setShowAdminModal(false)} />
      )}
      <SocialPanel hidden={screen === 'battle'} onJoinInvite={handleJoinInvite} />
    </ErrorBoundary>
  );
}
