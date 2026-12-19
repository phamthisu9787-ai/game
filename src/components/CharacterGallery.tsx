import React, { useState } from 'react';
import { ArrowLeft, Lock, CheckCircle2, Flame, Star } from 'lucide-react';
import { CHARACTERS } from '../game/characters';
import { getCharacterLevelScale, MAX_CHARACTER_LEVEL } from '../game/shopData';
import { FighterAnimState } from '../game/types';
import { soundEngine } from '../game/audio';
import { CanvasCharacterPreview } from './CanvasCharacterPreview';
import { CanvasIconButton } from './CanvasIconButton';
import { CanvasSkillPreview, PreviewTarget } from './CanvasSkillPreview';

interface CharacterGalleryProps {
  unlockedCharacters: string[];
  characterLevels?: Record<string, number>;
  favoriteCharacters?: string[];
  onToggleFavorite?: (charId: string) => void;
  onBack: () => void;
  onGoToShop: () => void;
}

export const CharacterGallery: React.FC<CharacterGalleryProps> = ({
  unlockedCharacters,
  characterLevels = {},
  favoriteCharacters = [],
  onToggleFavorite,
  onBack,
  onGoToShop,
}) => {
  const [selectedId, setSelectedId] = useState(CHARACTERS[0].id);
  const [previewAnim, setPreviewAnim] = useState<FighterAnimState>('idle');
  const [previewRage, setPreviewRage] = useState(false);
  const [previewTarget, setPreviewTarget] = useState<PreviewTarget | null>(null);

  const selected = CHARACTERS.find((c) => c.id === selectedId) || CHARACTERS[0];
  const isUnlocked = unlockedCharacters.includes(selected.id);
  const selectedLevel = isUnlocked
    ? Math.max(1, Math.min(MAX_CHARACTER_LEVEL, characterLevels[selected.id] || 1))
    : 1;
  const selectedScale = getCharacterLevelScale(selectedLevel);

  return (
    <div className="min-h-[100dvh] bg-[#0B0D14] text-slate-100 p-3.5 sm:p-6 md:p-8 pb-[max(1rem,env(safe-area-inset-bottom))] flex flex-col max-w-7xl mx-auto">
      <header className="flex flex-wrap items-center justify-between gap-3 pb-4 sm:pb-6 border-b border-slate-800">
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
              Character Roster
            </h1>
            <p className="text-[11px] sm:text-xs text-slate-400">
              {unlockedCharacters.length} / {CHARACTERS.length} Chiến binh đã mở khóa
            </p>
          </div>
        </div>

        <button
          onClick={() => {
            soundEngine.playSfx('click');
            onGoToShop();
          }}
          className="px-4 min-h-[44px] bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs sm:text-sm rounded-lg transition-colors shrink-0"
        >
          Mở khóa thêm tại Shop
        </button>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 pt-4 sm:pt-6 flex-1">
        {/* Roster Grid (Horizontal swipe strip on mobile, 2-col scrollable grid on desktop) */}
        <div className="lg:col-span-5 flex flex-row lg:grid lg:grid-cols-2 gap-2.5 sm:gap-3 content-start overflow-x-auto lg:overflow-x-visible lg:max-h-[75vh] lg:overflow-y-auto pb-2 lg:pb-0 lg:pr-1 snap-x no-scrollbar">
          {CHARACTERS.map((char) => {
            const owned = unlockedCharacters.includes(char.id);
            const active = char.id === selected.id;
            const isFav = favoriteCharacters.includes(char.id);
            return (
              <div
                key={char.id}
                className="relative min-w-[164px] sm:min-w-[180px] lg:min-w-0 shrink-0 snap-start"
              >
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playSfx('click');
                    setSelectedId(char.id);
                  }}
                  className={`w-full flex items-center gap-2.5 sm:gap-3 p-2.5 sm:p-3 ${
                    onToggleFavorite ? 'pr-8' : ''
                  } rounded-lg border text-left transition-all ${
                    active
                      ? 'bg-[#1D2436] border-amber-400'
                      : 'bg-[#141824] border-slate-800 hover:border-slate-600'
                  }`}
                >
                  <div
                    className="w-11 h-11 rounded-md flex items-center justify-center shrink-0 border border-slate-700"
                    style={{ backgroundColor: `${char.primaryColor}22` }}
                  >
                    <CanvasCharacterPreview charId={char.id} width={44} height={44} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-semibold text-sm text-white truncate">{char.name}</span>
                      {owned ? (
                        <div className="flex items-center gap-1 shrink-0">
                          <span className="font-mono-num text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300">
                            Lv.{Math.max(1, Math.min(MAX_CHARACTER_LEVEL, characterLevels[char.id] || 1))}
                          </span>
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                        </div>
                      ) : (
                        <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">{char.archetype}</div>
                  </div>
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
                    className={`absolute top-1.5 right-1.5 w-6 h-6 rounded-md border flex items-center justify-center transition-all active:scale-90 ${
                      isFav
                        ? 'bg-amber-500/20 border-amber-400/70 text-amber-300'
                        : 'bg-[#0B0D14]/85 border-slate-700 text-slate-500 hover:text-amber-300'
                    }`}
                  >
                    <Star className={`w-3 h-3 ${isFav ? 'fill-amber-400 text-amber-300' : ''}`} />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Large Character Showcase */}
        <div className="lg:col-span-7 bg-[#141824] border border-slate-800 rounded-xl p-4 sm:p-6 space-y-5 sm:space-y-6">
          <div className="flex flex-col sm:flex-row gap-4 sm:gap-6 items-center sm:items-start">
            <div className="bg-[#0B0D14] border border-slate-800 rounded-xl p-3 flex flex-col items-center gap-3 shrink-0 w-full sm:w-auto">
              <CanvasCharacterPreview
                charId={selected.id}
                width={170}
                height={170}
                animState={previewAnim}
                isRage={previewRage}
              />
              <div className="flex flex-wrap gap-1.5 justify-center">
                {(['idle', 'run', 'attack', 'skill'] as FighterAnimState[]).map((st) => (
                  <button
                    key={st}
                    onClick={() => setPreviewAnim(st)}
                    className={`px-2.5 min-h-[34px] text-xs font-medium rounded capitalize transition-colors ${
                      previewAnim === st
                        ? 'bg-sky-500 text-slate-950'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {st}
                  </button>
                ))}
                <button
                  onClick={() => setPreviewRage((r) => !r)}
                  className={`px-2.5 min-h-[34px] text-xs font-medium rounded flex items-center gap-1 transition-colors ${
                    previewRage
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-slate-800 text-amber-400 hover:bg-slate-700'
                  }`}
                >
                  <Flame className="w-3 h-3" />
                  Rage
                </button>
              </div>
            </div>

            <div className="flex-1 space-y-4 w-full">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-medium text-slate-400 flex items-center gap-2">
                    <span>
                      {selected.archetype} · {isUnlocked ? 'Đã sở hữu' : `Chưa mở khóa (${selected.price} Coins)`}
                    </span>
                    {isUnlocked && (
                      <span className="font-mono-num text-[11px] font-bold px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300">
                        Lv.{selectedLevel}/{MAX_CHARACTER_LEVEL}
                      </span>
                    )}
                  </div>
                  <h2 className="font-display text-4xl font-extrabold uppercase text-white">
                    {selected.name}
                  </h2>
                  <p className="text-sm text-amber-400 font-medium">{selected.title}</p>
                </div>
                {onToggleFavorite && (
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playSfx('click');
                      onToggleFavorite(selected.id);
                    }}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 shrink-0 transition-all active:scale-95 ${
                      favoriteCharacters.includes(selected.id)
                        ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                        : 'bg-[#0B0D14] border-slate-700 text-slate-300 hover:border-amber-400/60 hover:text-amber-300'
                    }`}
                  >
                    <Star
                      className={`w-3.5 h-3.5 ${
                        favoriteCharacters.includes(selected.id) ? 'fill-amber-400 text-amber-300' : ''
                      }`}
                    />
                    {favoriteCharacters.includes(selected.id) ? 'Yêu thích' : 'Thích'}
                  </button>
                )}
              </div>

              {/* Stats Bars */}
              <div className="grid grid-cols-2 gap-3 pt-1">
                {[
                  {
                    label: 'HP',
                    val: Math.round(selected.stats.hp * selectedScale.hpMult),
                    max: 2800,
                    display: `${Math.round(selected.stats.hp * selectedScale.hpMult)}`,
                    color: 'bg-emerald-500',
                  },
                  {
                    label: 'Damage',
                    val: Math.round(selected.stats.damage * selectedScale.dmgMult),
                    max: 75,
                    display: `${Math.round(selected.stats.damage * selectedScale.dmgMult)}`,
                    color: 'bg-red-500',
                  },
                  {
                    label: 'Defense',
                    val: Math.round(selected.stats.defense * selectedScale.defMult),
                    max: 42,
                    display: `${Math.round(selected.stats.defense * selectedScale.defMult)}`,
                    color: 'bg-sky-500',
                  },
                  {
                    label: 'Speed',
                    val: Math.round(selected.stats.speed * selectedScale.spdMult),
                    max: 460,
                    display: `${Math.round(selected.stats.speed * selectedScale.spdMult)}`,
                    color: 'bg-amber-400',
                  },
                  {
                    label: 'Crit Rate',
                    val: selected.stats.critRate * 100,
                    max: 35,
                    display: `${Math.round(selected.stats.critRate * 100)}%`,
                    color: 'bg-purple-400',
                  },
                ].map((st) => (
                  <div key={st.label} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-400">{st.label}</span>
                      <span className="font-mono-num font-semibold text-white">{st.display}</span>
                    </div>
                    <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className={`h-full ${st.color}`}
                        style={{ width: `${Math.min(100, (st.val / st.max) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Passive & Rage (with Canvas-only preview icon buttons) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-800">
            <div className="bg-[#0F131F] border border-slate-800 rounded-lg p-3.5 flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-sky-400 mb-1">
                  Nội tại · {selected.passiveName}
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">{selected.passiveDesc}</p>
              </div>
              <CanvasIconButton
                variant="passive"
                accentColor={selected.primaryColor}
                title={`Xem nội tại: ${selected.passiveName}`}
                onClick={() => {
                  soundEngine.playSfx('click');
                  setPreviewTarget({ kind: 'passive' });
                }}
              />
            </div>

            <div className="bg-[#0F131F] border border-slate-800 rounded-lg p-3.5 flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-amber-400 mb-1">
                  Rage Mode · {selected.rageName}
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">{selected.rageDesc}</p>
              </div>
              <CanvasIconButton
                variant="rage"
                accentColor={selected.accentColor}
                title={`Xem hoạt ảnh Nộ: ${selected.rageName}`}
                onClick={() => {
                  soundEngine.playSfx('click');
                  setPreviewTarget({ kind: 'rage' });
                }}
              />
            </div>
          </div>

          {/* 3 Skills (with Canvas-only preview icon buttons) */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Bộ 3 Kỹ Năng Đặc Biệt
            </h3>
            <div className="grid grid-cols-1 gap-2.5">
              {selected.skills.map((sk, idx) => (
                <div
                  key={sk.id}
                  className="bg-[#0F131F] border border-slate-800 rounded-lg p-3.5 flex items-center justify-between gap-3"
                >
                  <div className="space-y-1 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-num text-xs font-bold px-1.5 py-0.5 rounded bg-slate-800 text-slate-200">
                        Skill {idx + 1}
                      </span>
                      <span className="font-semibold text-sm text-white">{sk.name}</span>
                      <span className="text-xs text-slate-400">
                        · CD {sk.cooldown}s · DMG {sk.damage}
                      </span>
                    </div>
                    <p className="text-xs text-slate-300">{sk.description}</p>
                    <p className="text-[11px] text-amber-300/90">
                      Rage{sk.rageName ? ` (${sk.rageName})` : ''}: {sk.rageDescription}
                    </p>
                  </div>
                  <CanvasIconButton
                    variant="skill"
                    accentColor={selected.primaryColor}
                    title={`Xem kỹ năng ${idx + 1}: ${sk.name}`}
                    onClick={() => {
                      soundEngine.playSfx('click');
                      setPreviewTarget({ kind: 'skill', slot: idx as 0 | 1 | 2 });
                    }}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {previewTarget !== null && (
        <CanvasSkillPreview
          charId={selected.id}
          target={previewTarget}
          isRage={previewRage}
          onChangeTarget={(t) => setPreviewTarget(t)}
          onToggleRage={() => setPreviewRage((r) => !r)}
          onClose={() => setPreviewTarget(null)}
        />
      )}
    </div>
  );
};
