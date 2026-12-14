import React, { useState } from 'react';
import { ArrowLeft, Swords, Lock, Bot, Users, CloudSun, Crown, ShieldAlert, Shuffle, Skull } from 'lucide-react';
import { CHARACTERS, getCharacterById } from '../game/characters';
import { MAPS } from '../game/maps';
import { ACCESSORIES } from '../game/shopData';
import { WEATHER_CATALOG } from '../game/weather';
import { soundEngine } from '../game/audio';
import { BotDifficulty, GameMode, GameSettings, MatchConfig, WeatherType } from '../game/types';
import { CanvasCharacterPreview } from './CanvasCharacterPreview';

interface PlaySetupProps {
  unlockedCharacters: string[];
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

  const p1Def = getCharacterById(p1Id);
  const p2Def = getCharacterById(p2Id);
  const selectedMap = MAPS.find((m) => m.id === mapId) || MAPS[0];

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
    onStartBattle({
      mode,
      botDifficulty,
      mapId,
      p1CharacterId: p1Id,
      p2CharacterId: p2Id,
      p1Accessories: p1Acc,
      p2Accessories: p2Acc,
      accessoryLevels,
      roundTime,
      totalRounds,
      weather,
      dynamicWeather,
      rageEnabled,
      weatherEffectsEnabled,
    });
  };

  return (
    <div className="min-h-screen bg-[#0B0D14] text-slate-100 p-6 md:p-8 max-w-7xl mx-auto flex flex-col gap-6">
      <header className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-800">
        <div className="flex items-center gap-4">
          <button
            onClick={() => {
              soundEngine.playSfx('click');
              onBack();
            }}
            className="flex items-center gap-2 px-4 py-2 bg-[#141824] hover:bg-[#1E2436] border border-slate-700 rounded-lg text-sm font-medium transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>
          <div>
            <h1 className="font-display text-3xl font-bold uppercase tracking-wide text-white">
              Match Setup
            </h1>
            <p className="text-xs text-slate-400">
              Chọn chế độ, bản đồ, chiến binh, thời tiết và quy tắc trận đấu
            </p>
          </div>
        </div>

        <button
          onClick={handleLaunch}
          className="flex items-center gap-2.5 px-7 py-3 bg-red-600 hover:bg-red-500 text-white font-display text-2xl font-bold uppercase tracking-wide rounded-lg shadow-lg shadow-red-600/20 transition-all active:scale-[0.98]"
        >
          <Swords className="w-5 h-5" />
          Start Battle
        </button>
      </header>

      {/* Top Row: Match Mode, Rules, Weather */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-4 bg-[#141824] border border-slate-800 rounded-xl p-5 space-y-4">
          <h2 className="font-display text-lg font-bold uppercase text-slate-200">
            1. Mode & Rules
          </h2>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {(
              [
                { id: 'vs_bot', label: '1P vs Bot', icon: Bot, activeClass: 'bg-red-600 border-red-500 text-white' },
                { id: 'local_1v1', label: '1v1 Đối Kháng', icon: Users, activeClass: 'bg-blue-600 border-blue-500 text-white' },
                { id: 'koth', label: 'King of the Hill', icon: Crown, activeClass: 'bg-amber-500 border-amber-400 text-slate-950' },
                { id: 'survival', label: 'Survival', icon: ShieldAlert, activeClass: 'bg-emerald-600 border-emerald-500 text-white' },
                { id: 'random_chaos', label: 'Random Chaos', icon: Shuffle, activeClass: 'bg-purple-600 border-purple-500 text-white' },
                { id: 'sudden_death', label: 'Tử Chiến', icon: Skull, activeClass: 'bg-rose-600 border-rose-500 text-white' },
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
                  }}
                  className={`flex items-center justify-center gap-1.5 py-2.5 px-2.5 rounded-lg text-xs font-semibold border transition-colors ${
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
            {mode === 'local_1v1' && 'Hai người chơi cùng chiến đấu trên một bàn phím hoặc màn hình.'}
            {mode === 'koth' && 'Chiếm giữ vùng Vương Miện phát sáng đạt 100% hoặc hạ gục đối thủ để thắng Round.'}
            {mode === 'survival' && 'Đối đầu liên tiếp vô tận các Wave kẻ địch mạnh dần với hồi +32% HP mỗi Wave.'}
            {mode === 'random_chaos' && 'Mỗi 12 giây sàn đấu biến đổi ngẫu nhiên: Trọng lực thấp, Siêu tốc, Bão chí mạng hoặc Mưa thiên thạch!'}
            {mode === 'sudden_death' && 'Khởi đầu chỉ còn 45% Máu tối đa và sát thương tăng gấp 2.0 lần!'}
          </div>

          {mode !== 'local_1v1' && (
            <div className="space-y-1.5">
              <label className="text-xs text-slate-400 font-medium">Độ khó Bot AI</label>
              <div className="grid grid-cols-4 gap-1.5">
                {(['easy', 'normal', 'hard', 'expert'] as BotDifficulty[]).map((d) => (
                  <button
                    key={d}
                    onClick={() => setBotDifficulty(d)}
                    className={`py-1.5 text-xs font-semibold rounded capitalize border transition-colors ${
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

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs text-slate-400 font-medium">Số Round</label>
              {mode === 'survival' ? (
                <div className="py-1.5 px-2.5 bg-[#0F131F] border border-emerald-500/40 rounded text-xs font-mono-num text-emerald-300 text-center font-bold">
                  Vô tận (Wave)
                </div>
              ) : (
                <div className="flex gap-1.5">
                  {[1, 3, 5].map((r) => (
                    <button
                      key={r}
                      onClick={() => setTotalRounds(r)}
                      className={`flex-1 py-1.5 text-xs font-mono-num font-bold rounded border ${
                        totalRounds === r
                          ? 'bg-sky-500 border-sky-400 text-slate-950'
                          : 'bg-[#0F131F] border-slate-800 text-slate-300'
                      }`}
                    >
                      BO{r}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs text-slate-400 font-medium">Thời gian</label>
              <select
                value={roundTime}
                onChange={(e) => setRoundTime(Number(e.target.value))}
                className="w-full py-1.5 px-2.5 bg-[#0F131F] border border-slate-700 rounded text-xs font-mono-num text-white"
              >
                <option value={60}>60 giây</option>
                <option value={90}>90 giây</option>
                <option value={120}>120 giây</option>
                <option value={180}>180 giây</option>
                <option value={0}>Không giới hạn</option>
              </select>
            </div>
          </div>

          <div className="space-y-2 pt-1 border-t border-slate-800">
            <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
              <span>Hệ thống Nộ (Rage Mode)</span>
              <input
                type="checkbox"
                checked={rageEnabled}
                onChange={(e) => setRageEnabled(e.target.checked)}
                className="accent-amber-500 w-4 h-4"
              />
            </label>
            <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
              <span>Thời tiết ảnh hưởng Gameplay</span>
              <input
                type="checkbox"
                checked={weatherEffectsEnabled}
                onChange={(e) => setWeatherEffectsEnabled(e.target.checked)}
                className="accent-sky-500 w-4 h-4"
              />
            </label>
            <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
              <span>Thời tiết biến đổi trong trận</span>
              <input
                type="checkbox"
                checked={dynamicWeather}
                onChange={(e) => setDynamicWeather(e.target.checked)}
                className="accent-emerald-500 w-4 h-4"
              />
            </label>
            <div className="pt-1.5 text-[11px] text-amber-300/90 leading-snug">
              Lưu ý: Chỉ đấu Bot Normal trở lên mới tính nhiệm vụ &amp; thưởng xu trọn vẹn (1v1 Đối Kháng không thưởng xu).
            </div>
          </div>
        </div>

        {/* Map & Weather Selection */}
        <div className="lg:col-span-8 bg-[#141824] border border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold uppercase text-slate-200">
              2. Arena Map & Weather
            </h2>
            <div className="flex items-center gap-2">
              <CloudSun className="w-4 h-4 text-sky-400" />
              <select
                value={weather}
                onChange={(e) => setWeather(e.target.value as WeatherType | 'random')}
                className="py-1.5 px-3 bg-[#0F131F] border border-slate-700 rounded-lg text-xs font-medium text-white"
              >
                <option value="random">Ngẫu nhiên theo Map</option>
                {(Object.keys(WEATHER_CATALOG) as WeatherType[]).map((w) => (
                  <option key={w} value={w}>
                    {WEATHER_CATALOG[w].name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
            {MAPS.map((m) => {
              const active = m.id === mapId;
              return (
                <button
                  key={m.id}
                  onClick={() => {
                    soundEngine.playSfx('click');
                    setMapId(m.id);
                  }}
                  className={`p-3 rounded-lg border text-left transition-all flex flex-col justify-between gap-2 ${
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
                  <div className="font-semibold text-xs text-white leading-tight">{m.name}</div>
                </button>
              );
            })}
          </div>

          <div className="bg-[#0F131F] border border-slate-800 rounded-lg p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-300">
              <strong className="text-white">{selectedMap.name}:</strong> {selectedMap.subtitle}
            </span>
            <span className="text-sky-400">
              {weather === 'random'
                ? `Thời tiết phù hợp: ${selectedMap.allowedWeathers.map((w) => WEATHER_CATALOG[w].name).join(', ')}`
                : WEATHER_CATALOG[weather].effectSummary}
            </span>
          </div>
        </div>
      </div>

      {/* Bottom Row: Fighter Selection + Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* P1 Preview Card */}
        <div
          onClick={() => setSelectingFor(0)}
          className={`lg:col-span-3 bg-[#141824] rounded-xl p-4 border-2 cursor-pointer transition-all space-y-3 ${
            selectingFor === 0 ? 'border-red-500' : 'border-slate-800'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-red-400">
              Player 1
            </span>
            <span className="text-[11px] text-slate-400">
              {selectingFor === 0 ? 'Đang chọn...' : 'Nhấn để đổi'}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <div className="bg-[#0B0D14] rounded-lg p-1 border border-slate-800">
              <CanvasCharacterPreview charId={p1Def.id} width={86} height={86} />
            </div>
            <div>
              <h3 className="font-display text-2xl font-bold uppercase text-white">
                {p1Def.name}
              </h3>
              <p className="text-xs text-slate-400">{p1Def.archetype}</p>
            </div>
          </div>
          {unlockedAccessories.length > 0 && (
            <div className="pt-2 border-t border-slate-800 space-y-1.5">
              <div className="text-[11px] text-slate-400">Phụ kiện P1 ({p1Acc.length}/2):</div>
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
                      className={`px-2 py-1 text-[11px] rounded border ${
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

        {/* Center Character Roster Picker */}
        <div className="lg:col-span-6 bg-[#141824] border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold uppercase text-white">
              3. Select Fighter for{' '}
              <span className={selectingFor === 0 ? 'text-red-400' : 'text-blue-400'}>
                {selectingFor === 0 ? 'Player 1' : mode !== 'local_1v1' ? 'Bot (P2)' : 'Player 2'}
              </span>
            </h2>
            <div className="flex gap-1.5">
              <button
                onClick={() => setSelectingFor(0)}
                className={`px-2.5 py-1 text-xs font-semibold rounded ${
                  selectingFor === 0 ? 'bg-red-600 text-white' : 'bg-slate-800 text-slate-300'
                }`}
              >
                P1
              </button>
              <button
                onClick={() => setSelectingFor(1)}
                className={`px-2.5 py-1 text-xs font-semibold rounded ${
                  selectingFor === 1 ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300'
                }`}
              >
                P2
              </button>
            </div>
          </div>

          <div className="grid grid-cols-4 sm:grid-cols-8 lg:grid-cols-4 gap-2 max-h-[250px] overflow-y-auto pr-1">
            {CHARACTERS.map((char) => {
              const owned = unlockedCharacters.includes(char.id);
              const isP1 = p1Id === char.id;
              const isP2 = p2Id === char.id;
              // Bot can pick any character in AI modes so you can fight against shop bosses too, or player can pick owned chars!
              const selectable = owned || (selectingFor === 1 && mode !== 'local_1v1');

              return (
                <button
                  key={char.id}
                  disabled={!selectable}
                  onClick={() => {
                    soundEngine.playSfx('click');
                    if (selectingFor === 0) setP1Id(char.id);
                    else setP2Id(char.id);
                  }}
                  className={`relative p-2 rounded-lg border flex flex-col items-center gap-1 transition-all ${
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
                  {!owned && (
                    <Lock className="w-3 h-3 text-slate-400 absolute top-1.5 right-1.5" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* P2 / Bot Preview Card */}
        <div
          onClick={() => setSelectingFor(1)}
          className={`lg:col-span-3 bg-[#141824] rounded-xl p-4 border-2 cursor-pointer transition-all space-y-3 ${
            selectingFor === 1 ? 'border-blue-500' : 'border-slate-800'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-blue-400">
              {mode !== 'local_1v1' ? `Bot (${botDifficulty})` : 'Player 2'}
            </span>
            <span className="text-[11px] text-slate-400">
              {selectingFor === 1 ? 'Đang chọn...' : 'Nhấn để đổi'}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <div className="bg-[#0B0D14] rounded-lg p-1 border border-slate-800">
              <CanvasCharacterPreview charId={p2Def.id} width={86} height={86} />
            </div>
            <div>
              <h3 className="font-display text-2xl font-bold uppercase text-white">
                {p2Def.name}
              </h3>
              <p className="text-xs text-slate-400">{p2Def.archetype}</p>
            </div>
          </div>
          {unlockedAccessories.length > 0 && (
            <div className="pt-2 border-t border-slate-800 space-y-1.5">
              <div className="text-[11px] text-slate-400">Phụ kiện P2 ({p2Acc.length}/2):</div>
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
                      className={`px-2 py-1 text-[11px] rounded border ${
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
      </div>
    </div>
  );
};
