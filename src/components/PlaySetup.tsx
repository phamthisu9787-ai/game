import React, { useState } from 'react';
import { ArrowLeft, Swords, Lock, Bot, Users, CloudSun, Shuffle, Flame, Target, ShieldAlert, Star, Play, Trash2 } from 'lucide-react';
import { CHARACTERS, getCharacterById } from '../game/characters';
import { MAPS, PRACTICE_MAP } from '../game/maps';
import { RAID_BOSS_DEF, RAID_BOSS_ID, RAID_BOSS_SKILL_LIST } from '../game/raidBoss';
import { ACCESSORIES, resolveAccessorySynergy } from '../game/shopData';
import { formatSkinBuffSummary, getSkinById } from '../game/skins';
import { WEATHER_CATALOG } from '../game/weather';
import { soundEngine } from '../game/audio';
import { TOWER_ENTRY_FEE_COINS, type TowerBattleResumeSnapshot } from '../game/tower';
import { BotAntiFarmState, BotDifficulty, GameMode, GameSettings, MatchConfig, WeatherType } from '../game/types';
import { CanvasCharacterPreview } from './CanvasCharacterPreview';

interface PlaySetupProps {
  unlockedCharacters: string[];
  characterLevels: Record<string, number>;
  unlockedAccessories: string[];
  accessoryLevels: Record<string, number>;
  accessorySlots?: number;
  equippedP1: string[];
  equippedP2: string[];
  equippedSkins: Record<string, string>;
  settings: GameSettings;
  bossAttemptsLeft?: number;
  bossAttemptsLimit?: number;
  towerAttemptsLeft?: number;
  towerAttemptsLimit?: number;
  favoriteCharacters?: string[];
  botAntiFarm?: BotAntiFarmState;
  onToggleFavorite?: (charId: string) => void;
  onStartBattle: (config: MatchConfig) => void;
  onStartTower?: (characterId: string) => void;
  savedTowerResume?: TowerBattleResumeSnapshot | null;
  onResumeTower?: () => void;
  onDiscardTowerResume?: () => void;
  onBack: () => void;
}

export const PlaySetup: React.FC<PlaySetupProps> = ({
  unlockedCharacters,
  characterLevels,
  unlockedAccessories,
  accessoryLevels,
  accessorySlots = 2,
  equippedP1,
  equippedP2,
  equippedSkins,
  settings,
  bossAttemptsLeft = 3,
  bossAttemptsLimit = 3,
  towerAttemptsLeft = 2,
  towerAttemptsLimit = 2,
  favoriteCharacters = [],
  botAntiFarm,
  onToggleFavorite,
  onStartBattle,
  onStartTower,
  savedTowerResume,
  onResumeTower,
  onDiscardTowerResume,
  onBack,
}) => {
  const [mode, setMode] = useState<GameMode>('vs_bot');
  const [botDifficulty, setBotDifficulty] = useState<BotDifficulty>('normal');
  const [mapId, setMapId] = useState<string>('random');
  const [p1Id, setP1Id] = useState<string>(() => {
    const firstFav = favoriteCharacters.find((id) => unlockedCharacters.includes(id));
    return firstFav || unlockedCharacters[0] || 'doraemon';
  });
  const [p2Id, setP2Id] = useState<string>('random');
  const [roundTime, setRoundTime] = useState<number>(90);
  const [totalRounds, setTotalRounds] = useState<number>(3);
  const [weather, setWeather] = useState<WeatherType | 'random'>('random');
  const [dynamicWeather, setDynamicWeather] = useState<boolean>(true);
  const [rageEnabled, setRageEnabled] = useState<boolean>(settings.rageEnabled);
  const [weatherEffectsEnabled, setWeatherEffectsEnabled] = useState<boolean>(settings.weatherEffectsEnabled);
  const [selectingFor, setSelectingFor] = useState<0 | 1>(0);
  const [p1Acc, setP1Acc] = useState<string[]>(equippedP1);
  const [p2Acc, setP2Acc] = useState<string[]>(equippedP2);

  const bossLocked = mode === 'boss' && bossAttemptsLeft <= 0;
  const p1IsRandom = p1Id === 'random';
  const p2IsRandom = mode !== 'boss' && p2Id === 'random';
  const p1Def = p1IsRandom ? null : getCharacterById(p1Id);
  const p2Def = mode === 'boss' ? RAID_BOSS_DEF : p2IsRandom ? null : getCharacterById(p2Id);
  const p1Skin = p1Def && equippedSkins[p1Def.id] ? getSkinById(equippedSkins[p1Def.id]) : null;
  const selectedMap = mapId === 'random' ? null : (MAPS.find((m) => m.id === mapId) || MAPS[0]);

  const toggleAcc = (player: 0 | 1, accId: string) => {
    const setter = player === 0 ? setP1Acc : setP2Acc;
    setter((prev) => {
      if (prev.includes(accId)) return prev.filter((id) => id !== accId);
      if (prev.length >= accessorySlots) return [...prev.slice(1), accId];
      return [...prev, accId];
    });
  };

  const handleLaunch = () => {
    if (bossLocked) return;
    soundEngine.unlock();
    soundEngine.playSfx('rage');

    const pickRandomFrom = (pool: string[], fallback: string): string => {
      if (pool.length === 0) return fallback;
      return pool[Math.floor(Math.random() * pool.length)];
    };

    const isPractice = mode === 'practice';
    const resolvedMapId = isPractice
      ? PRACTICE_MAP.id
      : mapId === 'random'
        ? MAPS[Math.floor(Math.random() * MAPS.length)].id
        : mapId;

    const resolvedP1Id =
      p1Id === 'random'
        ? pickRandomFrom(
            mode === 'local_1v1' ? CHARACTERS.map((c) => c.id) : unlockedCharacters,
            'doraemon'
          )
        : p1Id;

    const nowMs = Date.now();
    const bannedMap = botAntiFarm?.bannedUntilByChar || {};
    const isCharBannedForBot = (cid: string) => (bannedMap[cid] || 0) > nowMs;
    const nonBannedPool = CHARACTERS.map((c) => c.id).filter((id) => !isCharBannedForBot(id));

    let resolvedP2Id =
      mode === 'boss'
        ? RAID_BOSS_ID
        : p2Id === 'random'
          ? pickRandomFrom(mode === 'vs_bot' && nonBannedPool.length > 0 ? nonBannedPool : CHARACTERS.map((c) => c.id), 'doraemon')
          : p2Id;

    if (mode === 'vs_bot' && isCharBannedForBot(resolvedP2Id)) {
      resolvedP2Id = pickRandomFrom(nonBannedPool.length > 0 ? nonBannedPool : CHARACTERS.map((c) => c.id), 'doraemon');
    }

    const triggerBotRage =
      mode === 'vs_bot' &&
      Boolean(botAntiFarm && botAntiFarm.charId === resolvedP2Id && botAntiFarm.streak >= 20);

    onStartBattle({
      mode,
      botDifficulty,
      botRageActive: triggerBotRage,
      mapId: resolvedMapId,
      p1CharacterId: resolvedP1Id,
      p2CharacterId: resolvedP2Id,
      p1CharacterLevel: Math.max(1, characterLevels[resolvedP1Id] || 1),
      p2CharacterLevel: mode === 'local_1v1' ? Math.max(1, characterLevels[resolvedP2Id] || 1) : 1,
      p1SkinId: equippedSkins?.[resolvedP1Id] ?? null,
      p2SkinId: mode === 'local_1v1' ? (equippedSkins?.[resolvedP2Id] ?? null) : null,
      p1Accessories: p1Acc,
      p2Accessories: isPractice || mode === 'boss' ? [] : p2Acc,
      accessoryLevels,
      characterLevels,
      roundTime: isPractice ? 0 : mode === 'boss' ? 0 : roundTime,
      totalRounds: isPractice || mode === 'boss' ? 1 : totalRounds,
      weather: isPractice ? 'sunny' : weather,
      dynamicWeather: isPractice ? false : dynamicWeather,
      rageEnabled,
      weatherEffectsEnabled: isPractice ? false : weatherEffectsEnabled,
    });
  };

  return (
    <div className="min-h-[100dvh] bg-[#0B0D14] text-slate-100 p-3.5 sm:p-6 md:p-8 pb-24 sm:pb-8 max-w-7xl mx-auto flex flex-col gap-4 sm:gap-6">
      <header className="flex flex-wrap items-center justify-between gap-3 pb-3 sm:pb-4 border-b border-slate-800">
        <div className="flex items-center gap-3 sm:gap-4 min-w-0">
          <button
            onClick={() => {
              soundEngine.playSfx('click');
              onBack();
            }}
            className="flex items-center gap-2 px-3.5 sm:px-4 min-h-[44px] bg-[#141824] hover:bg-[#1E2436] active:scale-95 border border-slate-700 rounded-lg text-sm font-medium transition-all shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            Quay Lại
          </button>
          <div className="min-w-0">
            <h1 className="font-display text-2xl sm:text-3xl font-bold uppercase tracking-wide text-white truncate">
              Thiết Lập Trận Đấu
            </h1>
            <p className="text-[11px] sm:text-xs text-slate-400 truncate">
              Chọn chế độ, bản đồ, chiến binh &amp; quy tắc
            </p>
          </div>
        </div>

        <button
          onClick={handleLaunch}
          disabled={bossLocked}
          className="hidden sm:flex items-center gap-2.5 px-7 py-3 bg-red-600 hover:bg-red-500 text-white font-display text-2xl font-bold uppercase tracking-wide rounded-lg shadow-lg shadow-red-600/20 transition-all active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-red-600 disabled:active:scale-100"
        >
          <Swords className="w-5 h-5" />
          {bossLocked ? 'Hết Lượt Boss' : 'Vào Trận'}
        </button>
      </header>

      {/* Top Row: Match Mode, Rules, Weather */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        <div className="lg:col-span-4 bg-[#141824] border border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
          <h2 className="font-display text-lg font-bold uppercase text-slate-200">
            1. Chế Độ & Quy Tắc
          </h2>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-2">
            {(
              [
                { id: 'vs_bot', label: '1P vs Bot', icon: Bot, activeClass: 'bg-red-600 border-red-500 text-white' },
                { id: 'boss', label: 'Boss', icon: Flame, activeClass: 'bg-orange-600 border-orange-400 text-white' },
                { id: 'local_1v1', label: '1v1 Đối Kháng', icon: Users, activeClass: 'bg-blue-600 border-blue-500 text-white' },
                { id: 'practice', label: 'Luyện Tập', icon: Target, activeClass: 'bg-emerald-600 border-emerald-400 text-white' },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = mode === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    soundEngine.playSfx('click');
                    setMode(item.id);
                    if (item.id === 'boss') {
                      setSelectingFor(0);
                    }
                    if (item.id !== 'local_1v1' && p1Id !== 'random' && !unlockedCharacters.includes(p1Id)) {
                      setP1Id(unlockedCharacters[0] || 'doraemon');
                    }
                  }}
                  className={`flex items-center justify-center gap-1.5 py-2.5 px-2 min-h-[44px] rounded-lg text-xs font-semibold border transition-all active:scale-95 ${
                    active
                      ? item.activeClass
                      : 'bg-[#0F131F] border-slate-800 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>

          {onStartTower && (
            <button
              type="button"
              disabled={towerAttemptsLeft <= 0}
              onClick={() => {
                if (towerAttemptsLeft <= 0) return;
                soundEngine.playSfx('click');
                const chosen =
                  p1Id === 'random'
                    ? unlockedCharacters[Math.floor(Math.random() * unlockedCharacters.length)] || 'doraemon'
                    : p1Id;
                onStartTower(chosen);
              }}
              className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg border transition-all ${
                towerAttemptsLeft <= 0
                  ? 'bg-slate-900/70 border-rose-500/40 text-rose-300 opacity-75 cursor-not-allowed'
                  : 'bg-gradient-to-r from-amber-600/25 via-emerald-600/20 to-cyan-600/25 hover:from-amber-500/35 hover:to-cyan-500/35 border-amber-500/45 text-amber-200 active:scale-[0.99]'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <ShieldAlert className={`w-4 h-4 shrink-0 ${towerAttemptsLeft <= 0 ? 'text-rose-400' : 'text-amber-400'}`} />
                <div className="text-left min-w-0">
                  <div className={`font-display text-sm font-bold uppercase tracking-wide leading-tight ${towerAttemptsLeft <= 0 ? 'text-rose-300' : 'text-amber-200'}`}>
                    Leo Tháp 10 Tầng
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span
                  className={`text-[10px] font-mono-num font-bold px-2 py-0.5 rounded border ${
                    towerAttemptsLeft > 0
                      ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                      : 'bg-rose-500/20 border-rose-500/50 text-rose-300'
                  }`}
                >
                  {towerAttemptsLeft}/{towerAttemptsLimit} lượt
                </span>
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-200">
                  {towerAttemptsLeft > 0
                    ? `${TOWER_ENTRY_FEE_COINS.toLocaleString()} Xu · Vào Tháp`
                    : 'Hết lượt'}
                </span>
              </div>
            </button>
          )}

          {savedTowerResume && onResumeTower && (
            <div className="w-full flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playSfx('click');
                  onResumeTower();
                }}
                className="flex-1 flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-gradient-to-r from-emerald-600/30 via-teal-600/25 to-cyan-600/30 hover:from-emerald-500/40 hover:to-cyan-500/40 border border-emerald-400/60 text-emerald-100 transition-all active:scale-[0.99]"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Play className="w-4 h-4 text-emerald-300 shrink-0 fill-emerald-300" />
                  <span className="font-display text-sm font-bold uppercase tracking-wide truncate">
                    Chơi tiếp Tầng {savedTowerResume.run.currentFloor}
                  </span>
                </div>
                <span className="text-[10px] font-mono-num font-bold px-2 py-0.5 rounded bg-emerald-500/25 border border-emerald-400/50 text-emerald-100 shrink-0">
                  {Math.max(1, Math.ceil(savedTowerResume.timeRemaining))}s
                </span>
              </button>
              {onDiscardTowerResume && (
                <button
                  type="button"
                  title="Bỏ trận đã lưu"
                  onClick={() => {
                    soundEngine.playSfx('click');
                    onDiscardTowerResume();
                  }}
                  className="p-2.5 min-h-[42px] rounded-lg bg-[#0F131F] hover:bg-rose-950/60 border border-slate-700 hover:border-rose-500/60 text-slate-400 hover:text-rose-300 transition-colors shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          )}

          <div className="text-[11px] text-slate-400 bg-[#0F131F] border border-slate-800 rounded-lg px-3 py-2 leading-snug">
            {mode === 'vs_bot' && 'Đấu đối kháng tiêu chuẩn với Bot AI theo thể thức BO.'}
            {mode === 'boss' && 'Khiêu chiến Hắc Đế Hư Không (4 Pha theo ngưỡng HP, 3 tuyệt kỹ mỗi Pha kèm cảnh báo né đòn & Cuồng Nộ khi quá giờ).'}
            {mode === 'local_1v1' && 'Hai người chơi cùng chiến đấu trên một bàn phím hoặc màn hình (mở khóa toàn bộ nhân vật!).'}
            {mode === 'practice' && 'Luyện tập combo tự do với Dummy 4.000 HP bất tử trên sàn phẳng.'}
          </div>

          {mode === 'boss' && (
            <div
              className={`text-[11px] rounded-lg px-3 py-2 leading-snug border ${
                bossLocked
                  ? 'bg-rose-950/40 border-rose-700/60 text-rose-200'
                  : 'bg-amber-950/30 border-amber-700/50 text-amber-200'
              }`}
            >
              {bossLocked
                ? `Bạn đã dùng hết ${bossAttemptsLimit}/${bossAttemptsLimit} lượt đánh Boss hôm nay. Lượt mới sẽ được làm mới vào 00:00.`
                : `Lượt đánh Boss hôm nay: còn ${bossAttemptsLeft}/${bossAttemptsLimit} (thắng hay thua đều tính 1 lượt).`}
            </div>
          )}

          {mode !== 'local_1v1' && mode !== 'practice' && (
            <div className="space-y-1.5">
              <label className="text-xs text-slate-400 font-medium">Độ khó Bot / Boss AI</label>
              <div className="grid grid-cols-4 gap-1.5">
                {(['easy', 'normal', 'hard', 'expert'] as BotDifficulty[]).map((d) => (
                  <button
                    key={d}
                    onClick={() => setBotDifficulty(d)}
                    className={`min-h-[40px] text-xs font-semibold rounded capitalize border transition-all active:scale-95 ${
                      botDifficulty === d
                        ? 'bg-amber-500 border-amber-400 text-slate-950'
                        : 'bg-[#0F131F] border-slate-800 text-slate-300'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>
          )}

          {mode !== 'practice' && mode !== 'boss' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs text-slate-400 font-medium">Số Round</label>
                  <span className="text-[10px] font-mono-num text-sky-300">
                    Chạm {Math.floor(totalRounds / 2) + 1}/{totalRounds}
                  </span>
                </div>
                <div className="space-y-1.5">
                  <div className="flex gap-1">
                    {[1, 3, 5, 7].map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setTotalRounds(r)}
                        className={`flex-1 min-h-[38px] text-[11px] font-mono-num font-bold rounded border active:scale-95 ${
                          totalRounds === r
                            ? 'bg-sky-500 border-sky-400 text-slate-950'
                            : 'bg-[#0F131F] border-slate-800 text-slate-300'
                        }`}
                      >
                        BO{r}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-slate-400 mr-1">Custom:</span>
                    <button
                      type="button"
                      onClick={() => setTotalRounds((v) => Math.max(1, v - 1))}
                      className="w-9 h-9 rounded bg-[#0F131F] border border-slate-700 hover:border-slate-500 text-sm font-bold text-slate-200"
                    >
                      -
                    </button>
                    <input
                      type="number"
                      min={1}
                      max={15}
                      value={totalRounds}
                      onChange={(e) => {
                        const n = Math.floor(Number(e.target.value));
                        if (Number.isFinite(n)) {
                          setTotalRounds(Math.max(1, Math.min(15, n)));
                        }
                      }}
                      className="w-14 h-9 text-center bg-[#0B0D14] border border-slate-700 focus:border-sky-400 rounded text-base sm:text-xs font-mono-num font-bold text-white outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setTotalRounds((v) => Math.min(15, v + 1))}
                      className="w-9 h-9 rounded bg-[#0F131F] border border-slate-700 hover:border-slate-500 text-sm font-bold text-slate-200"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs text-slate-400 font-medium">Thời gian</label>
                <select
                  value={roundTime}
                  onChange={(e) => setRoundTime(Number(e.target.value))}
                  className="w-full min-h-[40px] py-2 px-2.5 bg-[#0F131F] border border-slate-700 rounded text-base sm:text-xs font-mono-num text-white"
                >
                  <option value={60}>60 giây</option>
                  <option value={90}>90 giây</option>
                  <option value={120}>120 giây</option>
                  <option value={180}>180 giây</option>
                  <option value={0}>Không giới hạn</option>
                </select>
              </div>
            </div>
          )}

          <div className="space-y-1 pt-1 border-t border-slate-800">
            <label className="flex items-center justify-between min-h-[40px] text-xs text-slate-300 cursor-pointer">
              <span>Hệ thống Nộ (Rage Mode)</span>
              <input
                type="checkbox"
                checked={rageEnabled}
                onChange={(e) => setRageEnabled(e.target.checked)}
                className="accent-amber-500 w-5 h-5"
              />
            </label>
            {mode !== 'practice' && (
              <>
                <label className="flex items-center justify-between min-h-[40px] text-xs text-slate-300 cursor-pointer">
                  <span>Thời tiết ảnh hưởng Gameplay</span>
                  <input
                    type="checkbox"
                    checked={weatherEffectsEnabled}
                    onChange={(e) => setWeatherEffectsEnabled(e.target.checked)}
                    className="accent-sky-500 w-5 h-5"
                  />
                </label>
                <label className="flex items-center justify-between min-h-[40px] text-xs text-slate-300 cursor-pointer">
                  <span>Thời tiết biến đổi trong trận</span>
                  <input
                    type="checkbox"
                    checked={dynamicWeather}
                    onChange={(e) => setDynamicWeather(e.target.checked)}
                    className="accent-emerald-500 w-5 h-5"
                  />
                </label>
              </>
            )}
            <div className="pt-1 text-[11px] text-amber-300/90 leading-snug">
              {mode === 'practice'
                ? 'Chế độ Luyện Tập không tính thành tích, nhiệm vụ hay thưởng xu.'
                : 'Hoàn thành Bot/Boss Expert để mở khóa thành tựu Hoàn Hảo, Máu Thấp & Danh Hiệu!'}
            </div>
          </div>
        </div>

        {/* Map & Weather Selection */}
        <div className="lg:col-span-8 bg-[#141824] border border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold uppercase text-slate-200">
              2. Đấu Trường & Thời Tiết
            </h2>
            {mode !== 'practice' && (
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <CloudSun className="w-4 h-4 text-sky-400 shrink-0" />
                <select
                  value={weather}
                  onChange={(e) => setWeather(e.target.value as WeatherType | 'random')}
                  className="flex-1 sm:flex-none min-h-[40px] py-1.5 px-3 bg-[#0F131F] border border-slate-700 rounded-lg text-base sm:text-xs font-medium text-white"
                >
                  <option value="random">Ngẫu nhiên theo Map</option>
                  {(Object.keys(WEATHER_CATALOG) as WeatherType[]).map((w) => (
                    <option key={w} value={w}>
                      {WEATHER_CATALOG[w].name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {mode === 'practice' ? (
            <div className="bg-[#0F131F] border border-emerald-500/40 rounded-xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div
                  className="w-20 h-14 rounded-lg border border-emerald-400/40 shrink-0"
                  style={{
                    background: `linear-gradient(180deg, ${PRACTICE_MAP.skyTop} 0%, ${PRACTICE_MAP.skyBottom} 70%, ${PRACTICE_MAP.groundColor} 100%)`,
                  }}
                />
                <div className="space-y-1">
                  <div className="font-display text-xl font-bold uppercase text-emerald-300">
                    {PRACTICE_MAP.name}
                  </div>
                  <p className="text-xs text-slate-300">
                    {PRACTICE_MAP.subtitle} · Không có platform · Thời gian ∞
                  </p>
                </div>
              </div>
              <div className="px-3 py-1.5 rounded-lg bg-emerald-950/70 border border-emerald-500/40 text-xs font-mono-num font-bold text-emerald-300 shrink-0">
                DUMMY 4.000 HP
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5">
                <button
                  onClick={() => {
                    soundEngine.playSfx('click');
                    setMapId('random');
                  }}
                  className={`p-2.5 sm:p-3 rounded-lg border text-left transition-all active:scale-95 flex flex-col justify-between gap-2 ${
                    mapId === 'random'
                      ? 'border-amber-400 bg-[#1D2436]'
                      : 'border-slate-800 bg-[#0F131F] hover:border-slate-600'
                  }`}
                >
                  <div className="h-10 w-full rounded border border-dashed border-amber-400/50 bg-gradient-to-br from-amber-500/20 via-purple-600/20 to-sky-500/20 flex items-center justify-center">
                    <Shuffle className="w-5 h-5 text-amber-300" />
                  </div>
                  <div className="font-semibold text-xs text-amber-300 leading-tight">Ngẫu nhiên</div>
                </button>

                {MAPS.map((m) => {
                  const active = m.id === mapId;
                  return (
                    <button
                      key={m.id}
                      onClick={() => {
                        soundEngine.playSfx('click');
                        setMapId(m.id);
                      }}
                      className={`p-2.5 sm:p-3 rounded-lg border text-left transition-all active:scale-95 flex flex-col justify-between gap-2 ${
                        active
                          ? 'border-amber-400 bg-[#1D2436]'
                          : 'border-slate-800 bg-[#0F131F] hover:border-slate-600'
                      }`}
                    >
                      <div
                        className="h-10 w-full rounded border border-white/10"
                        style={{
                          background: `linear-gradient(180deg, ${m.skyTop} 0%, ${m.skyBottom} 70%, ${m.groundColor} 100%)`,
                        }}
                      />
                      <div className="font-semibold text-xs text-white leading-tight truncate w-full">{m.name}</div>
                    </button>
                  );
                })}
              </div>

              <div className="bg-[#0F131F] border border-slate-800 rounded-lg p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-300">
                  {selectedMap ? (
                    <>
                      <strong className="text-white">{selectedMap.name}:</strong> {selectedMap.subtitle}
                    </>
                  ) : (
                    <>
                      <strong className="text-amber-300">Ngẫu nhiên Map:</strong> Chọn ngẫu nhiên 1 trong {MAPS.length} bản đồ!
                    </>
                  )}
                </span>
                <span className="text-sky-400">
                  {weather === 'random'
                    ? selectedMap
                      ? `Thời tiết phù hợp: ${selectedMap.allowedWeathers.map((w) => WEATHER_CATALOG[w].name).join(', ')}`
                      : 'Thời tiết phù hợp tự động theo Map được chọn'
                    : WEATHER_CATALOG[weather].effectSummary}
                </span>
              </div>

              {mode === 'boss' && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-950/20 p-3.5 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-rose-300">
                    <ShieldAlert className="w-4 h-4 text-rose-400" />
                    Bộ Kỹ Năng 4 Pha Độc Quyền — {RAID_BOSS_DEF.name}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                    {[1, 2, 3, 4].map((ph) => {
                      const pSkills = RAID_BOSS_SKILL_LIST.filter((s) => s.phase === ph);
                      return (
                        <div key={ph} className="rounded-lg border border-white/10 bg-[#0B0D14]/80 p-2 space-y-1">
                          <div className="font-bold text-amber-300">Pha {ph} (3 chiêu)</div>
                          {pSkills.map((sk) => (
                            <div key={sk.id} className="text-slate-300 truncate">• {sk.name}</div>
                          ))}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Bottom Row: Fighter Selection + Preview */}
      <div className="grid grid-cols-2 lg:grid-cols-12 gap-3 sm:gap-5">
        {/* P1 Preview Card */}
        <div
          onClick={() => setSelectingFor(0)}
          className={`col-span-1 lg:col-span-3 lg:order-1 bg-[#141824] rounded-xl p-3 sm:p-4 border-2 cursor-pointer transition-all space-y-2.5 sm:space-y-3 ${
            selectingFor === 0 ? 'border-red-500' : 'border-slate-800'
          }`}
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-red-400">
              Player 1
            </span>
            <span className="text-[10px] sm:text-[11px] text-slate-400 truncate">
              {selectingFor === 0 ? 'Đang chọn' : 'Nhấn đổi'}
            </span>
          </div>
          <div className="flex flex-col sm:flex-row items-center sm:items-center gap-2 sm:gap-3 text-center sm:text-left">
            <div className="bg-[#0B0D14] rounded-lg p-1 border border-slate-800 w-[72px] h-[72px] sm:w-[94px] sm:h-[94px] flex items-center justify-center shrink-0">
              {p1Def ? (
                <CanvasCharacterPreview
                  charId={p1Def.id}
                  skinId={p1Skin?.id || null}
                  width={70}
                  height={70}
                />
              ) : (
                <Shuffle className="w-8 h-8 sm:w-10 sm:h-10 text-amber-400" />
              )}
            </div>
            <div className="min-w-0 w-full">
              <div className="flex items-center justify-center sm:justify-start gap-1.5 flex-wrap">
                <h3 className="font-display text-lg sm:text-2xl font-bold uppercase text-white truncate">
                  {p1Def ? p1Def.name : 'Ngẫu Nhiên'}
                </h3>
                {p1Def && (
                  <span className="font-mono-num text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300">
                    Lv.{Math.max(1, characterLevels[p1Def.id] || 1)}
                  </span>
                )}
              </div>
              <p className="text-[11px] sm:text-xs text-slate-400 truncate">
                {p1Def
                  ? p1Def.archetype
                  : mode === 'local_1v1'
                    ? `${CHARACTERS.length} nhân vật`
                    : `${unlockedCharacters.length} nhân vật`}
              </p>
              {p1Skin && (
                <div className="mt-1 text-[10px] font-bold text-purple-300 line-clamp-2">
                  Skin: {p1Skin.name} ({formatSkinBuffSummary(p1Skin)})
                </div>
              )}
            </div>
          </div>
          {unlockedAccessories.length > 0 && (
            <div className="pt-2 border-t border-slate-800 space-y-1.5">
              <div className="text-[10px] sm:text-[11px] text-slate-400">Phụ kiện P1 ({p1Acc.length}/{accessorySlots}):</div>
              <div className="flex flex-wrap gap-1.5">
                {unlockedAccessories.map((accId) => {
                  const acc = ACCESSORIES.find((a) => a.id === accId);
                  if (!acc) return null;
                  const on = p1Acc.includes(accId);
                  return (
                    <button
                      key={accId}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleAcc(0, accId);
                      }}
                      className={`px-2 py-1 text-[10px] sm:text-[11px] rounded border active:scale-95 ${
                        on
                          ? 'bg-red-600/25 border-red-400 text-white'
                          : 'bg-slate-900 border-slate-700 text-slate-400'
                      }`}
                    >
                      {acc.name} Lv.{accessoryLevels[accId] || 1}
                    </button>
                  );
                })}
              </div>
              {(() => {
                const syn = resolveAccessorySynergy(p1Acc);
                if (!syn) return null;
                return (
                  <div className="px-2 py-1 rounded bg-fuchsia-500/15 border border-fuchsia-400/50 text-[10px] text-fuchsia-200 font-semibold leading-tight">
                    Cặp Tuyệt Thế: <span className="text-fuchsia-100 font-bold">{syn.label}</span> ({syn.detail})
                  </div>
                );
              })()}
            </div>
          )}
        </div>

        {/* P2 / Bot / Boss Preview Card */}
        <div
          onClick={() => {
            if (mode !== 'boss') setSelectingFor(1);
          }}
          className={`col-span-1 lg:col-span-3 lg:order-3 bg-[#141824] rounded-xl p-3 sm:p-4 border-2 transition-all space-y-2.5 sm:space-y-3 ${
            mode === 'boss' ? 'border-rose-500/70 cursor-default' : selectingFor === 1 ? 'border-blue-500 cursor-pointer' : 'border-slate-800 cursor-pointer'
          }`}
        >
          <div className="flex items-center justify-between gap-1">
            <span
              className={`text-[11px] sm:text-xs font-bold uppercase tracking-wider truncate ${
                mode === 'boss'
                  ? 'text-rose-400'
                  : mode === 'practice'
                    ? 'text-emerald-400'
                    : 'text-blue-400'
              }`}
            >
              {mode === 'boss'
                ? 'BOSS ĐỘC QUYỀN'
                : mode === 'practice'
                  ? 'Dummy (4000 HP)'
                  : mode !== 'local_1v1'
                    ? 'Bot'
                    : 'Player 2'}
            </span>
            <span className="text-[10px] sm:text-[11px] text-slate-400 truncate">
              {mode === 'boss' ? '4 Giai Đoạn' : selectingFor === 1 ? 'Đang chọn' : 'Nhấn đổi'}
            </span>
          </div>
          <div className="flex flex-col sm:flex-row items-center sm:items-center gap-2 sm:gap-3 text-center sm:text-left">
            <div className="bg-[#0B0D14] rounded-lg p-1 border border-slate-800 w-[72px] h-[72px] sm:w-[94px] sm:h-[94px] flex items-center justify-center shrink-0">
              {p2Def ? (
                <CanvasCharacterPreview charId={p2Def.id} width={70} height={70} />
              ) : (
                <Shuffle className="w-8 h-8 sm:w-10 sm:h-10 text-sky-400" />
              )}
            </div>
            <div className="min-w-0 w-full">
              <div className="flex items-center justify-center sm:justify-start gap-1.5 flex-wrap">
                <h3 className="font-display text-lg sm:text-2xl font-bold uppercase text-white truncate">
                  {p2Def ? p2Def.name : 'Ngẫu Nhiên'}
                </h3>
                {p2Def && mode === 'local_1v1' && (
                  <span className="font-mono-num text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300">
                    Lv.{Math.max(1, characterLevels[p2Def.id] || 1)}
                  </span>
                )}
              </div>
              <p className="text-[11px] sm:text-xs text-slate-400 truncate">
                {p2Def ? p2Def.archetype : `${CHARACTERS.length} nhân vật`}
              </p>
              {mode === 'vs_bot' && p2Def && botAntiFarm?.charId === p2Def.id && botAntiFarm.streak > 0 && (
                <div className={`mt-1 text-[10px] font-bold ${botAntiFarm.streak >= 20 ? 'text-rose-400' : 'text-amber-300'}`}>
                  {botAntiFarm.streak >= 20
                    ? '⚠ Trận tới Bot NỔI ĐIÊN (x2 HP/DMG, -50% CD)!'
                    : `Chuỗi ép Bot ${p2Def.name}: ${botAntiFarm.streak}/20`}
                </div>
              )}
            </div>
          </div>
          {unlockedAccessories.length > 0 && mode !== 'boss' && (
            <div className="pt-2 border-t border-slate-800 space-y-1.5">
              <div className="text-[10px] sm:text-[11px] text-slate-400">Phụ kiện P2 ({p2Acc.length}/{accessorySlots}):</div>
              <div className="flex flex-wrap gap-1.5">
                {unlockedAccessories.map((accId) => {
                  const acc = ACCESSORIES.find((a) => a.id === accId);
                  if (!acc) return null;
                  const on = p2Acc.includes(accId);
                  return (
                    <button
                      key={accId}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleAcc(1, accId);
                      }}
                      className={`px-2 py-1 text-[10px] sm:text-[11px] rounded border active:scale-95 ${
                        on
                          ? 'bg-blue-600/25 border-blue-400 text-white'
                          : 'bg-slate-900 border-slate-700 text-slate-400'
                      }`}
                    >
                      {acc.name} Lv.{accessoryLevels[accId] || 1}
                    </button>
                  );
                })}
              </div>
              {(() => {
                const syn = resolveAccessorySynergy(p2Acc);
                if (!syn) return null;
                return (
                  <div className="px-2 py-1 rounded bg-fuchsia-500/15 border border-fuchsia-400/50 text-[10px] text-fuchsia-200 font-semibold leading-tight">
                    Cặp Tuyệt Thế: <span className="text-fuchsia-100 font-bold">{syn.label}</span> ({syn.detail})
                  </div>
                );
              })()}
            </div>
          )}
        </div>

        {/* Center Character Roster Picker */}
        <div className="col-span-2 lg:col-span-6 lg:order-2 bg-[#141824] border border-slate-800 rounded-xl p-3.5 sm:p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base sm:text-lg font-bold uppercase text-white truncate">
              3. Chọn Chiến Binh{' '}
              <span className={selectingFor === 0 ? 'text-red-400' : 'text-blue-400'}>
                (
                {selectingFor === 0
                  ? 'Player 1'
                  : mode === 'practice'
                    ? 'Dummy P2'
                    : mode !== 'local_1v1'
                      ? 'Bot P2'
                      : 'Player 2'}
                )
              </span>
            </h2>
            <div className="flex gap-1.5 shrink-0">
              <button
                onClick={() => setSelectingFor(0)}
                className={`px-3 min-h-[36px] text-xs font-semibold rounded active:scale-95 ${
                  selectingFor === 0 ? 'bg-red-600 text-white' : 'bg-slate-800 text-slate-300'
                }`}
              >
                P1
              </button>
              <button
                disabled={mode === 'boss'}
                onClick={() => setSelectingFor(1)}
                className={`px-3 min-h-[36px] text-xs font-semibold rounded active:scale-95 disabled:opacity-40 ${
                  selectingFor === 1 ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300'
                }`}
              >
                {mode === 'boss' ? 'Boss' : 'P2'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-4 gap-2 max-h-[280px] sm:max-h-[250px] overflow-y-auto pr-1">
            {!(selectingFor === 1 && mode === 'boss') && (
              <button
                onClick={() => {
                  soundEngine.playSfx('click');
                  if (selectingFor === 0) setP1Id('random');
                  else setP2Id('random');
                }}
                className={`relative p-2 rounded-lg border flex flex-col items-center justify-center gap-1 transition-all active:scale-95 min-h-[84px] ${
                  p1IsRandom && p2IsRandom
                    ? 'border-amber-400 bg-[#1D2436]'
                    : (selectingFor === 0 && p1IsRandom) || (selectingFor === 1 && p2IsRandom)
                      ? 'border-amber-400 bg-amber-950/30'
                      : p1IsRandom
                        ? 'border-red-500 bg-red-950/30'
                        : p2IsRandom
                          ? 'border-blue-500 bg-blue-950/30'
                          : 'border-slate-800 bg-[#0F131F] hover:border-slate-600'
                }`}
              >
                <div className="w-[52px] h-[52px] rounded-md bg-gradient-to-br from-amber-500/20 to-purple-500/20 border border-amber-400/40 flex items-center justify-center">
                  <Shuffle className="w-6 h-6 text-amber-300" />
                </div>
                <span className="text-[11px] font-semibold text-amber-300 truncate w-full text-center">
                  Ngẫu nhiên
                </span>
              </button>
            )}

            {CHARACTERS.map((char) => {
              const isLocal1v1 = mode === 'local_1v1';
              const owned = unlockedCharacters.includes(char.id);
              const unlockedForMode = owned || isLocal1v1;
              const isP1 = !p1IsRandom && p1Id === char.id;
              const isP2 = !p2IsRandom && mode !== 'boss' && p2Id === char.id;
              const isFav = favoriteCharacters.includes(char.id);
              const bannedUntil = mode === 'vs_bot' && selectingFor === 1 ? (botAntiFarm?.bannedUntilByChar?.[char.id] || 0) : 0;
              const banMinsLeft = bannedUntil > Date.now() ? Math.ceil((bannedUntil - Date.now()) / 60000) : 0;
              const isBannedForBot = banMinsLeft > 0;
              const selectable =
                selectingFor === 1 && mode === 'boss'
                  ? false
                  : isBannedForBot
                    ? false
                    : unlockedForMode || selectingFor === 1;

              return (
                <div key={char.id} className="relative">
                  <button
                    type="button"
                    disabled={!selectable}
                    onClick={() => {
                      soundEngine.playSfx('click');
                      if (selectingFor === 0) setP1Id(char.id);
                      else setP2Id(char.id);
                    }}
                    className={`w-full h-full relative p-2 rounded-lg border flex flex-col items-center gap-1 transition-all active:scale-95 min-h-[84px] ${
                      isBannedForBot
                        ? 'border-rose-600/60 bg-rose-950/35 opacity-60 cursor-not-allowed'
                        : isP1 && isP2
                          ? 'border-amber-400 bg-[#1D2436]'
                          : isP1
                            ? 'border-red-500 bg-red-950/30'
                            : isP2
                              ? 'border-blue-500 bg-blue-950/30'
                              : selectable
                                ? 'border-slate-800 bg-[#0F131F] hover:border-slate-600'
                                : 'border-slate-900 bg-[#0B0D14] opacity-45 cursor-not-allowed'
                    }`}
                  >
                    <CanvasCharacterPreview
                      charId={char.id}
                      skinId={owned ? equippedSkins[char.id] || null : null}
                      width={52}
                      height={52}
                    />
                    <span className="text-[11px] font-semibold text-white truncate w-full text-center">
                      {char.name}
                    </span>
                    <div className="absolute top-1 left-1 flex items-center gap-1">
                      {isBannedForBot ? (
                        <span className="font-mono-num text-[9px] font-bold px-1 rounded bg-rose-600 text-white">
                          Cấm {banMinsLeft}p
                        </span>
                      ) : unlockedForMode ? (
                        <span className="font-mono-num text-[9px] font-bold px-1 rounded bg-amber-500/20 text-amber-300">
                          Lv.{Math.max(1, characterLevels[char.id] || 1)}
                        </span>
                      ) : null}
                      {equippedSkins[char.id] && !isBannedForBot && (
                        <span className="w-2.5 h-2.5 rounded-full bg-purple-400 ring-2 ring-[#0B0D14]" />
                      )}
                    </div>
                    {!unlockedForMode && (
                      <Lock className="w-3 h-3 text-slate-400 absolute bottom-7 right-1.5" />
                    )}
                  </button>
                  {onToggleFavorite && (
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playSfx('click');
                        onToggleFavorite(char.id);
                      }}
                      title={isFav ? 'Bỏ tướng yêu thích' : 'Đặt làm tướng yêu thích'}
                      aria-label={isFav ? 'Bỏ tướng yêu thích' : 'Đặt làm tướng yêu thích'}
                      className={`absolute top-1 right-1 z-10 w-5 h-5 rounded-full border flex items-center justify-center transition-all active:scale-90 ${
                        isFav
                          ? 'bg-amber-500/25 border-amber-400 text-amber-300'
                          : 'bg-[#0B0D14]/80 border-slate-700 text-slate-500 hover:text-amber-300'
                      }`}
                    >
                      <Star className={`w-2.5 h-2.5 ${isFav ? 'fill-amber-400 text-amber-300' : ''}`} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Mobile Sticky Bottom Start Battle CTA (< sm) */}
      <div className="sm:hidden fixed bottom-0 inset-x-0 z-30 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-gradient-to-t from-[#0B0D14] via-[#0B0D14]/95 to-transparent">
        <button
          onClick={handleLaunch}
          disabled={bossLocked}
          className="w-full h-12 bg-red-600 hover:bg-red-500 text-white font-display text-xl font-bold uppercase tracking-wide rounded-xl shadow-lg shadow-red-600/30 flex items-center justify-center gap-2 active:scale-[0.95] transition-transform disabled:opacity-40 disabled:cursor-not-allowed disabled:active:scale-100"
        >
          <Swords className="w-5 h-5" />
          {bossLocked ? 'Hết Lượt Boss' : 'Vào Trận'}
        </button>
      </div>
    </div>
  );
};
