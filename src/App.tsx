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
import { CHARACTERS } from './game/characters';
import { loadSaveData, persistSaveData, STARTER_CHARACTER_IDS } from './game/storage';
import { soundEngine } from './game/audio';
import { onlineClient } from './game/onlineClient';
import {
  ACCESSORIES,
  ACHIEVEMENTS,
  getAccessoryUpgradeCost,
  MAX_ACCESSORY_LEVEL,
} from './game/shopData';
import {
  applyMatchToMissions,
  countClaimableMissions,
  DAILY_MISSIONS,
  syncMissionPeriods,
  WEEKLY_MISSIONS,
} from './game/missions';
import {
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
        <div className="min-h-screen bg-[#0B0D14] text-slate-100 flex items-center justify-center p-6">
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
  const [activeMatchConfig, setActiveMatchConfig] = useState<MatchConfig | null>(null);
  const [onlineNames, setOnlineNames] = useState<{ hostName: string; guestName: string } | undefined>(
    undefined
  );

  // Clean ?room= param from URL bar once read
  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.search.includes('room=')) {
      const cleanUrl = `${window.location.pathname}${window.location.hash}`;
      window.history.replaceState({}, '', cleanUrl);
    }
  }, []);

  // Subscribe to online match start & return-to-lobby events
  useEffect(() => {
    const unsubStart = onlineClient.onEvent<OnlineRoomState>('room:match_start', (room) => {
      if (!room.guest) return;
      const role = onlineClient.getState().role;
      const mode =
        role === 'host'
          ? 'online_host'
          : role === 'guest'
            ? 'online_guest'
            : 'online_spectator';
      soundEngine.unlock();
      setOnlineNames({ hostName: room.host.name, guestName: room.guest.name });
      setActiveMatchConfig({
        mode,
        onlineVariant: room.rules.variant,
        botDifficulty: 'normal',
        mapId: room.rules.mapId,
        p1CharacterId: room.host.characterId,
        p2CharacterId: room.guest.characterId,
        p1Accessories: room.host.accessories,
        p2Accessories: room.guest.accessories,
        accessoryLevels: {
          ...room.host.accessoryLevels,
          ...room.guest.accessoryLevels,
        },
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
        stats: {
          ...prev.stats,
          totalCoinsEarned: prev.stats.totalCoinsEarned + bonusCoins,
          unlockedAchievements: nextAch,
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
    setSaveData((prev) => {
      const nextAch = Array.from(
        new Set([...prev.stats.unlockedAchievements, ...result.unlockedAchievements])
      );
      const countBotProgress =
        result.mode !== 'local_1v1' &&
        result.mode !== 'online_host' &&
        result.mode !== 'online_guest' &&
        result.mode !== 'online_spectator' &&
        result.botDifficulty !== 'easy';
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
          bestSurvivalWave: result.survivalWave
            ? Math.max(prev.stats.bestSurvivalWave, result.survivalWave)
            : prev.stats.bestSurvivalWave,
          kothWins:
            prev.stats.kothWins +
            (countBotProgress && result.mode === 'koth' && result.winner === 'p1' ? 1 : 0),
          chaosWins:
            prev.stats.chaosWins +
            (countBotProgress && result.mode === 'random_chaos' && result.winner === 'p1' ? 1 : 0),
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

      const nextMissions = {
        ...synced,
        dailyClaimed: frequency === 'daily' ? [...synced.dailyClaimed, missionId] : synced.dailyClaimed,
        weeklyClaimed: frequency === 'weekly' ? [...synced.weeklyClaimed, missionId] : synced.weeklyClaimed,
      };

      return {
        ...prev,
        coins: prev.coins + def.reward,
        stats: {
          ...prev.stats,
          totalCoinsEarned: prev.stats.totalCoinsEarned + def.reward,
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

      const newlyClaimed: string[] = [];
      let totalReward = 0;

      for (const m of list) {
        if ((progressMap[m.id] || 0) >= m.target && !claimedList.includes(m.id)) {
          newlyClaimed.push(m.id);
          totalReward += m.reward;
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
          unlockedCharacters={saveData.unlockedCharacters}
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
          unlockedAccessories={saveData.unlockedAccessories}
          accessoryLevels={saveData.accessoryLevels}
          equippedP1={saveData.equippedP1Accessories}
          equippedP2={saveData.equippedP2Accessories}
          onBuyCharacter={handleBuyCharacter}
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
          onBack={() => setScreen('menu')}
        />
      );
    }

    return (
      <MainMenu
        coins={saveData.coins}
        claimableMissionsCount={countClaimableMissions(saveData.missions)}
        soundEnabled={saveData.settings.soundEnabled}
        onToggleSound={handleToggleSound}
        onNavigate={setScreen}
      />
    );
  };

  return (
    <ErrorBoundary onResetScreen={() => setScreen('menu')}>
      {renderScreen()}
    </ErrorBoundary>
  );
}
