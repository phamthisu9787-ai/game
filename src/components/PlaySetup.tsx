import React, { useState } from 'react';
import { ArrowLeft, Swords, Lock, Bot, Users, CloudSun, Shuffle, Flame, Target } from 'lucide-react';
import { CHARACTERS, getCharacterById } from '../game/characters';
import { MAPS, PRACTICE_MAP } from '../game/maps';
import { ACCESSORIES } from '../game/shopData';
import { WEATHER_CATALOG } from '../game/weather';
import { soundEngine } from '../game/audio';
import { BotDifficulty, GameMode, GameSettings, MatchConfig, WeatherType } from '../game/types';
import { CanvasCharacterPreview } from './CanvasCharacterPreview';

const BOSS_CHAR_IDS = ['gojo', 'sukuna', 'doraemon'] as const;

interface PlaySetupProps {
  unlockedCharacters: string[];
  characterLevels: Record<string, number>;
  unlockedAccessories: string[];
  accessoryLevels: Record<string, number>;
  equippedP1: string[];
  equippedP2: string[];
  settings: GameSettings;
  onStartBattle: (config: MatchConfig) => void;
  onBack: () => void;
}

export const PlaySetup: React.FC<PlaySetupProps> = ({
  unlockedCharacters,
  characterLevels,
  unlockedAccessories,
  accessoryLevels,
  equippedP1,
  equippedP2,
  settings,
  onStartBattle,
  onBack,
}) => {
  const [mode, setMode] = useState<GameMode>('vs_bot');
  const [botDifficulty, setBotDifficulty] = useState<BotDifficulty>('normal');
  const [mapId, setMapId] = useState<string>(MAPS[0].id);
  const [p1Id, setP1Id] = useState<string>(unlockedCharacters[0] || 'doraemon');
  const [p2Id, setP2Id] = useState<string>('mahoraga');
  const [roundTime, setRoundTime] = useState<number>(90);
  const [totalRounds, setTotalRounds] = useState<number>(3);
  const [weather, setWeather] = useState<WeatherType | 'random'>('random');
  const [dynamicWeather, setDynamicWeather] = useState<boolean>(true);
  const [rageEnabled, setRageEnabled] = useState<boolean>(settings.rageEnabled);
  const [weatherEffectsEnabled, setWeatherEffectsEnabled] = useState<boolean>(settings.weatherEffectsEnabled);
  const [selectingFor, setSelectingFor] = useState<0 | 1>(0);
  const [p1Acc, setP1Acc] = useState<string[]>(equippedP1);
  const [p2Acc, setP2Acc] = useState<string[]>(equippedP2);

  const p1IsRandom = p1Id === 'random';
  const p2IsRandom = p2Id === 'random';
  const p1Def = p1IsRandom ? null : getCharacterById(p1Id);
  const p2Def = p2IsRandom ? null : getCharacterById(p2Id);
  const selectedMap = mapId === 'random' ? null : (MAPS.find((m) => m.id === mapId) || MAPS[0]);

  const toggleAcc = (player: 0 | 1, accId: string) => {
    const setter = player === 0 ? setP1Acc : setP2Acc;
    setter((prev) => {
      if (prev.includes(accId)) return prev.filter((id) => id !== accId);
      if (prev.length >= 2) return [prev[1], accId];
      return [...prev, accId];
    });
  };

  const handleLaunch = () => {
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
        ? pickRandomFrom(unlockedCharacters, 'doraemon')
        : p1Id;

    // Boss mode allows only Gojo / Sukuna / Doraemon
    const isAllowedBoss = BOSS_CHAR_IDS.includes(p2Id as (typeof BOSS_CHAR_IDS)[number]);
    const resolvedP2Id =
      mode === 'boss'
        ? isAllowedBoss
          ? p2Id
          : pickRandomFrom([...BOSS_CHAR_IDS], 'gojo')
        : p2Id === 'random' && mode !== 'local_1v1'
          ? pickRandomFrom(CHARACTERS.map((c) => c.id), 'mahoraga')
          : p2Id === 'random'
            ? pickRandomFrom(unlockedCharacters, 'doraemon')
            : p2Id;

    onStartBattle({
      mode,
      botDifficulty,
      mapId: resolvedMapId,
      p1CharacterId: resolvedP1Id,
      p2CharacterId: resolvedP2Id,
      p1CharacterLevel: Math.max(1, characterLevels[resolvedP1Id] || 1),
      p2CharacterLevel: mode === 'local_1v1' ? Math.max(1, characterLevels[resolvedP2Id] || 1) : 1,
      p1Accessories: p1Acc,
      p2Accessories: isPractice ? [] : p2Acc,
      accessoryLevels,
      characterLevels,
      roundTime: isPractice ? 0 : roundTime,
      totalRounds: isPractice ? 1 : totalRounds,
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
            className="flex items-center gap-2 px-3.5 sm:px-4 min-h-[44px] bg-[#141824] hover:bg-[#1E2436] border border-slate-700 rounded-lg text-sm font-medium transition-colors shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>
          <div className="min-w-0">
            <h1 className="font-display text-2xl sm:text-3xl font-bold uppercase tracking-wide text-white truncate">
              Match Setup
            </h1>
            <p className="text-[11px] sm:text-xs text-slate-400 truncate">
              Chọn chế độ, bản đồ, chiến binh &amp; quy tắc
            </p>
          </div>
        </div>

        <button
          onClick={handleLaunch}
          className="hidden sm:flex items-center gap-2.5 px-7 py-3 bg-red-600 hover:bg-red-500 text-white font-display text-2xl font-bold uppercase tracking-wide rounded-lg shadow-lg shadow-red-600/20 transition-all active:scale-[0.98]"
        >
          <Swords className="w-5 h-5" />
          Start Battle
        </button>
      </header>

      {/* Top Row: Match Mode, Rules, Weather */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        <div className="lg:col-span-4 bg-[#141824] border border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
          <h2 className="font-display text-lg font-bold uppercase text-slate-200">
            1. Mode & Rules
          </h2>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-2">
            {(
              [
                { id: 'vs_bot', label: '1P vs Bot', icon: Bot, activeClass: 'bg-red-600 border-red-500 text-white' },
                { id: 'boss', label: 'Đấu Boss', icon: Flame, activeClass: 'bg-orange-600 border-orange-400 text-white' },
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
                    if (
                      item.id === 'boss' &&
                      !BOSS_CHAR_IDS.includes(p2Id as (typeof BOSS_CHAR_IDS)[number]) &&
                      p2Id !== 'random'
                    ) {
                      setP2Id('gojo');
                    }
                  }}
                  className={`flex items-center justify-center gap-1.5 py-2.5 px-2 min-h-[44px] rounded-lg text-xs font-semibold border transition-colors ${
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

          <div className="text-[11px] text-slate-400 bg-[#0F131F] border border-slate-800 rounded-lg px-3 py-2 leading-snug">
            {mode === 'vs_bot' && 'Đấu đối kháng tiêu chuẩn với Bot AI theo thể thức BO.'}
            {mode === 'boss' && 'Đấu với Boss (Gojo, Sukuna hoặc Doraemon): Boss có x2 Máu, x2 Sát Thương, -50% Tốc Độ & -50% Tích Nộ!'}
            {mode === 'local_1v1' && 'Hai người chơi cùng chiến đấu trên một bàn phím hoặc màn hình.'}
            {mode === 'practice' && 'Luyện tập combo tự do với Dummy 4.000 HP bất tử trên sàn phẳng không có platform (tự hồi máu sau 2.5s).'}
          </div>

          {mode !== 'local_1v1' && mode !== 'practice' && (
            <div className="space-y-1.5">
              <label className="text-xs text-slate-400 font-medium">Độ khó Bot AI</label>
              <div className="grid grid-cols-4 gap-1.5">
                {(['easy', 'normal', 'hard', 'expert'] as BotDifficulty[]).map((d) => (
                  <button
                    key={d}
                    onClick={() => setBotDifficulty(d)}
                    className={`min-h-[40px] text-xs font-semibold rounded capitalize border transition-colors ${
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

          {mode !== 'practice' && (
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
                        className={`flex-1 min-h-[38px] text-[11px] font-mono-num font-bold rounded border ${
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
                ? 'Chế độ Luyện Tập không tính điểm thành tích, nhiệm vụ hay thưởng xu.'
                : 'Lưu ý: Chỉ đấu Bot Normal trở lên mới tính nhiệm vụ & thưởng xu trọn vẹn (1v1 Đối Kháng không thưởng xu).'}
            </div>
          </div>
        </div>

        {/* Map & Weather Selection */}
        <div className="lg:col-span-8 bg-[#141824] border border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold uppercase text-slate-200">
              2. Arena Map & Weather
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
                    {PRACTICE_MAP.subtitle} · Không có platform · Thời gian ∞ · Không hiệu ứng thời tiết
                  </p>
                </div>
              </div>
              <div className="px-3 py-1.5 rounded-lg bg-emerald-950/70 border border-emerald-500/40 text-xs font-mono-num font-bold text-emerald-300 shrink-0">
                DUMMY 4.000 HP
              </div>
            </div>
          ) : (
            <>
              <div className="flex sm:grid sm:grid-cols-4 lg:grid-cols-8 gap-2.5 overflow-x-auto pb-1 sm:pb-0 snap-x no-scrollbar">
                <button
                  onClick={() => {
                    soundEngine.playSfx('click');
                    setMapId('random');
                  }}
                  className={`min-w-[108px] sm:min-w-0 shrink-0 snap-start p-2.5 sm:p-3 rounded-lg border text-left transition-all flex flex-col justify-between gap-2 ${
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
                      className={`min-w-[116px] sm:min-w-0 shrink-0 snap-start p-2.5 sm:p-3 rounded-lg border text-left transition-all flex flex-col justify-between gap-2 ${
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
                      <strong className="text-amber-300">Ngẫu nhiên Map:</strong> Hệ thống sẽ chọn ngẫu nhiên 1 trong {MAPS.length} bản đồ khi bắt đầu trận!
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
            </>
          )}
        </div>
      </div>

      {/* Bottom Row: Fighter Selection + Preview (On mobile: P1 & P2 side-by-side above Roster Picker) */}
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
                <CanvasCharacterPreview charId={p1Def.id} width={70} height={70} />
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
                  : `${unlockedCharacters.length} nhân vật`}
              </p>
            </div>
          </div>
          {unlockedAccessories.length > 0 && (
            <div className="pt-2 border-t border-slate-800 space-y-1.5">
              <div className="text-[10px] sm:text-[11px] text-slate-400">Phụ kiện P1 ({p1Acc.length}/2):</div>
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
                      className={`px-2 py-1 text-[10px] sm:text-[11px] rounded border ${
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
            </div>
          )}
        </div>

        {/* P2 / Bot Preview Card (col-span-1 beside P1 on mobile, order-3 on desktop) */}
        <div
          onClick={() => setSelectingFor(1)}
          className={`col-span-1 lg:col-span-3 lg:order-3 bg-[#141824] rounded-xl p-3 sm:p-4 border-2 cursor-pointer transition-all space-y-2.5 sm:space-y-3 ${
            selectingFor === 1 ? 'border-blue-500' : 'border-slate-800'
          }`}
        >
          <div className="flex items-center justify-between gap-1">
            <span
              className={`text-[11px] sm:text-xs font-bold uppercase tracking-wider truncate ${
                mode === 'boss'
                  ? 'text-orange-400'
                  : mode === 'practice'
                    ? 'text-emerald-400'
                    : 'text-blue-400'
              }`}
            >
              {mode === 'boss'
                ? 'BOSS'
                : mode === 'practice'
                  ? 'Dummy (4000 HP)'
                  : mode !== 'local_1v1'
                    ? 'Bot'
                    : 'Player 2'}
            </span>
            <span className="text-[10px] sm:text-[11px] text-slate-400 truncate">
              {selectingFor === 1 ? 'Đang chọn' : 'Nhấn đổi'}
            </span>
          </div>
          <div className="flex flex-col sm:flex-row items-center sm:items-center gap-2 sm:gap-3 text-center sm:text-left">
            <div className="bg-[#0B0D14] rounded-lg p-1 border border-slate-800 w-[72px] h-[72px] sm:w-[94px] sm:h-[94px] flex items-center justify-center shrink-0">
              {p2Def ? (
                <CanvasCharacterPreview charId={p2Def.id} width={70} height={70} />
              ) : mode === 'boss' ? (
                <Flame className="w-8 h-8 sm:w-10 sm:h-10 text-orange-400" />
              ) : (
                <Shuffle className="w-8 h-8 sm:w-10 sm:h-10 text-sky-400" />
              )}
            </div>
            <div className="min-w-0 w-full">
              <div className="flex items-center justify-center sm:justify-start gap-1.5 flex-wrap">
                <h3 className="font-display text-lg sm:text-2xl font-bold uppercase text-white truncate">
                  {p2Def ? p2Def.name : mode === 'boss' ? 'Boss Random' : 'Ngẫu Nhiên'}
                </h3>
                {p2Def && mode === 'local_1v1' && (
                  <span className="font-mono-num text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300">
                    Lv.{Math.max(1, characterLevels[p2Def.id] || 1)}
                  </span>
                )}
              </div>
              <p className="text-[11px] sm:text-xs text-slate-400 truncate">
                {p2Def
                  ? p2Def.archetype
                  : mode === 'boss'
                    ? 'Gojo, Sukuna, Doraemon'
                    : mode !== 'local_1v1'
                      ? `${CHARACTERS.length} nhân vật`
                      : `${unlockedCharacters.length} nhân vật`}
              </p>
            </div>
          </div>
          {unlockedAccessories.length > 0 && (
            <div className="pt-2 border-t border-slate-800 space-y-1.5">
              <div className="text-[10px] sm:text-[11px] text-slate-400">Phụ kiện P2 ({p2Acc.length}/2):</div>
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
                      className={`px-2 py-1 text-[10px] sm:text-[11px] rounded border ${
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
            </div>
          )}
        </div>

        {/* Center Character Roster Picker */}
        <div className="col-span-2 lg:col-span-6 lg:order-2 bg-[#141824] border border-slate-800 rounded-xl p-3.5 sm:p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base sm:text-lg font-bold uppercase text-white truncate">
              3. Select Fighter{' '}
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
                className={`px-3 min-h-[36px] text-xs font-semibold rounded ${
                  selectingFor === 0 ? 'bg-red-600 text-white' : 'bg-slate-800 text-slate-300'
                }`}
              >
                P1
              </button>
              <button
                onClick={() => setSelectingFor(1)}
                className={`px-3 min-h-[36px] text-xs font-semibold rounded ${
                  selectingFor === 1 ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300'
                }`}
              >
                P2
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-4 gap-2 max-h-[280px] sm:max-h-[250px] overflow-y-auto pr-1">
            <button
              onClick={() => {
                soundEngine.playSfx('click');
                if (selectingFor === 0) setP1Id('random');
                else setP2Id('random');
              }}
              className={`relative p-2 rounded-lg border flex flex-col items-center justify-center gap-1 transition-all min-h-[84px] ${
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
                {selectingFor === 1 && mode === 'boss'
                  ? 'Random (3 Boss)'
                  : selectingFor === 1 && mode !== 'local_1v1'
                    ? 'Ngẫu nhiên'
                    : 'Ngẫu nhiên'}
              </span>
            </button>

            {CHARACTERS.map((char) => {
              const owned = unlockedCharacters.includes(char.id);
              const isP1 = !p1IsRandom && p1Id === char.id;
              const isP2 = !p2IsRandom && p2Id === char.id;
              const isBossAllowed = BOSS_CHAR_IDS.includes(char.id as (typeof BOSS_CHAR_IDS)[number]);
              // Boss mode restricts P2 to Gojo / Sukuna / Doraemon; regular Bot modes allow any character
              const selectable =
                selectingFor === 1 && mode === 'boss'
                  ? isBossAllowed
                  : owned || (selectingFor === 1 && mode !== 'local_1v1');

              return (
                <button
                  key={char.id}
                  disabled={!selectable}
                  onClick={() => {
                    soundEngine.playSfx('click');
                    if (selectingFor === 0) setP1Id(char.id);
                    else setP2Id(char.id);
                  }}
                  className={`relative p-2 rounded-lg border flex flex-col items-center gap-1 transition-all min-h-[84px] ${
                    isP1 && isP2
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
                  <CanvasCharacterPreview charId={char.id} width={52} height={52} />
                  <span className="text-[11px] font-semibold text-white truncate w-full text-center">
                    {char.name}
                  </span>
                  {owned && (
                    <span className="font-mono-num text-[9px] font-bold px-1 rounded bg-amber-500/20 text-amber-300 absolute top-1 left-1">
                      Lv.{Math.max(1, characterLevels[char.id] || 1)}
                    </span>
                  )}
                  {!owned && (
                    <Lock className="w-3 h-3 text-slate-400 absolute top-1.5 right-1.5" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Mobile Sticky Bottom Start Battle CTA (< sm) */}
      <div className="sm:hidden fixed bottom-0 inset-x-0 z-30 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-gradient-to-t from-[#0B0D14] via-[#0B0D14]/95 to-transparent">
        <button
          onClick={handleLaunch}
          className="w-full h-12 bg-red-600 hover:bg-red-500 text-white font-display text-xl font-bold uppercase tracking-wide rounded-xl shadow-lg shadow-red-600/30 flex items-center justify-center gap-2 active:scale-[0.98] transition-transform"
        >
          <Swords className="w-5 h-5" />
          Start Battle
        </button>
      </div>
    </div>
  );
};
