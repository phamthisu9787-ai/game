import React, { useEffect, useRef } from 'react';
import { Flame, Play, RotateCcw, Sparkles, X } from 'lucide-react';
import { getCharacterById } from '../game/characters';
import { GameEngine } from '../game/engine';
import { DEFAULT_SAVE_DATA, DEFAULT_SETTINGS } from '../game/storage';
import { MatchConfig } from '../game/types';

export type PreviewTarget =
  | { kind: 'passive' }
  | { kind: 'skill'; slot: 0 | 1 | 2 }
  | { kind: 'rage' };

interface CanvasSkillPreviewProps {
  charId: string;
  target: PreviewTarget;
  isRage: boolean;
  onChangeTarget: (target: PreviewTarget) => void;
  onToggleRage: () => void;
  onClose: () => void;
}

export const CanvasSkillPreview: React.FC<CanvasSkillPreviewProps> = ({
  charId,
  target,
  isRage,
  onChangeTarget,
  onToggleRage,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const charDef = getCharacterById(charId);
  const activeSlot: 0 | 1 | 2 = target.kind === 'skill' ? target.slot : 0;
  const skillDef = charDef.skills[activeSlot];
  const effectiveRage = target.kind === 'rage' ? true : isRage;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const previewConfig: MatchConfig = {
      mode: 'vs_bot',
      botDifficulty: 'easy',
      mapId: 'colosseum',
      p1CharacterId: charId,
      p2CharacterId: charId === 'baoc' ? 'doraemon' : 'baoc',
      p1Accessories: [],
      p2Accessories: [],
      roundTime: 0,
      totalRounds: 1,
      weather: 'sunny',
      dynamicWeather: false,
      rageEnabled: true,
      weatherEffectsEnabled: false,
    };

    const previewSettings = {
      ...DEFAULT_SETTINGS,
      combatEffects: true,
      cameraShake: true,
      screenFlash: true,
      soundEnabled: false,
    };

    const engine = new GameEngine(
      canvas,
      previewConfig,
      previewSettings,
      DEFAULT_SAVE_DATA,
      () => {},
      () => {},
      undefined,
      true
    );
    engineRef.current = engine;
    engine.configureSkillPreview(charId, activeSlot, effectiveRage, target.kind);

    let raf = 0;
    let last = performance.now();

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (document.hidden) {
        last = now;
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      engine.stepSkillPreview(dt, canvas.width, canvas.height);
    };

    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      engine.destroy();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    engineRef.current?.configureSkillPreview(charId, activeSlot, effectiveRage, target.kind);
  }, [charId, activeSlot, effectiveRage, target.kind]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const headerSubtitle =
    target.kind === 'passive'
      ? `Nội Tại · ${charDef.name}`
      : target.kind === 'rage'
        ? `Hoạt Ảnh Kích Hoạt Nộ · ${charDef.name}`
        : `Kỹ Năng · ${charDef.name}`;

  const headerTitle =
    target.kind === 'passive'
      ? charDef.passiveName
      : target.kind === 'rage'
        ? charDef.rageName
        : `Skill ${activeSlot + 1}: ${isRage && skillDef.rageName ? skillDef.rageName : skillDef.name}`;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-[#141824] border border-slate-700 rounded-2xl max-w-3xl w-full max-h-[92dvh] overflow-y-auto shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 border-b border-slate-800 bg-[#0F131F]">
          <div className="min-w-0">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-400 truncate">
              {headerSubtitle}
            </div>
            <h3 className="font-display text-xl sm:text-2xl font-bold uppercase text-white leading-tight truncate">
              {headerTitle}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors shrink-0"
            aria-label="Đóng"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3 sm:p-4 bg-[#0B0D14]">
          <div className="relative rounded-xl overflow-hidden border border-slate-800 bg-black">
            <canvas
              ref={canvasRef}
              width={720}
              height={320}
              className="w-full h-auto block"
            />
            <div className="pointer-events-none absolute top-2.5 left-2.5 flex items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-black/70 border border-slate-700 text-[11px] font-mono-num text-slate-200 flex items-center gap-1">
                <Play className="w-3 h-3 text-sky-400" />
                AUTO-LOOP
              </span>
              {effectiveRage && (
                <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/60 text-[11px] font-mono-num font-bold text-amber-300">
                  RAGE ACTIVE
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="px-4 sm:px-5 py-3.5 space-y-3 border-t border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => onChangeTarget({ kind: 'passive' })}
                className={`flex items-center gap-1 px-2.5 min-h-[36px] rounded-lg text-xs font-semibold border transition-colors ${
                  target.kind === 'passive'
                    ? 'bg-sky-500 border-sky-400 text-slate-950'
                    : 'bg-[#0F131F] border-slate-700 text-sky-300 hover:border-sky-500/60'
                }`}
              >
                <Sparkles className="w-3 h-3" />
                Nội tại
              </button>
              {charDef.skills.map((sk, idx) => {
                const active = target.kind === 'skill' && target.slot === idx;
                return (
                  <button
                    key={sk.id}
                    type="button"
                    onClick={() => onChangeTarget({ kind: 'skill', slot: idx as 0 | 1 | 2 })}
                    className={`px-2.5 min-h-[36px] rounded-lg text-xs font-semibold border transition-colors ${
                      active
                        ? 'bg-sky-500 border-sky-400 text-slate-950'
                        : 'bg-[#0F131F] border-slate-700 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    S{idx + 1}: {isRage && sk.rageName ? sk.rageName : sk.name}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => onChangeTarget({ kind: 'rage' })}
                className={`flex items-center gap-1 px-2.5 min-h-[36px] rounded-lg text-xs font-semibold border transition-colors ${
                  target.kind === 'rage'
                    ? 'bg-amber-500 border-amber-400 text-slate-950'
                    : 'bg-[#0F131F] border-slate-700 text-amber-400 hover:border-amber-500/60'
                }`}
              >
                <Flame className="w-3 h-3" />
                Nộ Animation
              </button>
            </div>

            <div className="flex items-center gap-2">
              {target.kind === 'skill' && (
                <button
                  type="button"
                  onClick={onToggleRage}
                  className={`flex items-center gap-1.5 px-3 min-h-[36px] rounded-lg text-xs font-semibold border transition-colors ${
                    isRage
                      ? 'bg-amber-500 border-amber-400 text-slate-950'
                      : 'bg-[#0F131F] border-slate-700 text-amber-400 hover:border-amber-500/60'
                  }`}
                >
                  <Flame className="w-3.5 h-3.5" />
                  Rage Mode
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  engineRef.current?.configureSkillPreview(charId, activeSlot, effectiveRage, target.kind)
                }
                className="flex items-center gap-1.5 px-3 min-h-[36px] rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Replay
              </button>
            </div>
          </div>

          <div className="bg-[#0F131F] border border-slate-800 rounded-lg p-3 space-y-1">
            {target.kind === 'passive' ? (
              <p className="text-xs text-sky-200">{charDef.passiveDesc}</p>
            ) : target.kind === 'rage' ? (
              <p className="text-xs text-amber-200">{charDef.rageDesc}</p>
            ) : (
              <>
                <p className="text-xs text-slate-200">{skillDef.description}</p>
                <p className="text-[11px] text-amber-300/90">
                  Rage{skillDef.rageName ? ` (${skillDef.rageName})` : ''}: {skillDef.rageDescription}
                </p>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
