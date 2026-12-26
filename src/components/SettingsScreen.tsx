import React, { useEffect, useState } from 'react';
import { ArrowLeft, RotateCcw } from 'lucide-react';
import {
  DEFAULT_P1_KEYS,
  DEFAULT_P2_KEYS,
  DEFAULT_SETTINGS,
  DEFAULT_TOUCH_CONTROLS,
  formatKeyCode,
} from '../game/storage';
import { soundEngine } from '../game/audio';
import { ControlAction, GameSettings, GraphicsQuality } from '../game/types';

interface SettingsScreenProps {
  settings: GameSettings;
  onChange: (next: GameSettings) => void;
  onBack: () => void;
}

const ACTION_LABELS: { action: ControlAction; label: string }[] = [
  { action: 'up', label: 'Nhảy / Lên' },
  { action: 'down', label: 'Xuống' },
  { action: 'left', label: 'Sang Trái' },
  { action: 'right', label: 'Sang Phải' },
  { action: 'attack', label: 'Đấm Thường' },
  { action: 'skill1', label: 'Kỹ Năng 1' },
  { action: 'skill2', label: 'Kỹ Năng 2' },
  { action: 'skill3', label: 'Kỹ Năng 3' },
  { action: 'block', label: 'Đỡ Đòn (Block)' },
  { action: 'dash', label: 'Lướt / Né (Dash)' },
  { action: 'rage', label: 'Kích Hoạt Nộ (Rage)' },
  { action: 'burst', label: 'Burst (-50% Nộ / -25% TG khi bật Nộ · 100 DMG · Choáng 3s)' },
];

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  settings,
  onChange,
  onBack,
}) => {
  const [listening, setListening] = useState<{ player: 0 | 1; action: ControlAction } | null>(null);
  const [conflictMsg, setConflictMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!listening) return;

    const handleKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setListening(null);
        return;
      }

      const code = e.code;
      // Check key conflict across both P1 & P2 bindings
      const allP1 = Object.entries(settings.p1Keys);
      const allP2 = Object.entries(settings.p2Keys);
      for (const [act, k] of allP1) {
        if (k === code && !(listening.player === 0 && act === listening.action)) {
          setConflictMsg(`Phím ${formatKeyCode(code)} đang được dùng cho P1 (${act}).`);
          setListening(null);
          return;
        }
      }
      for (const [act, k] of allP2) {
        if (k === code && !(listening.player === 1 && act === listening.action)) {
          setConflictMsg(`Phím ${formatKeyCode(code)} đang được dùng cho P2 (${act}).`);
          setListening(null);
          return;
        }
      }

      setConflictMsg(null);
      const next = structuredClone(settings);
      if (listening.player === 0) {
        next.p1Keys[listening.action] = code;
      } else {
        next.p2Keys[listening.action] = code;
      }
      soundEngine.playSfx('click');
      onChange(next);
      setListening(null);
    };

    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [listening, settings, onChange]);

  const resetKeys = () => {
    soundEngine.playSfx('click');
    setConflictMsg(null);
    onChange({
      ...settings,
      p1Keys: { ...DEFAULT_P1_KEYS },
      p2Keys: { ...DEFAULT_P2_KEYS },
    });
  };

  return (
    <div className="min-h-[100dvh] bg-[#0B0D14] text-slate-100 p-3.5 sm:p-6 md:p-8 pb-[max(1rem,env(safe-area-inset-bottom))] max-w-6xl mx-auto flex flex-col gap-4 sm:gap-6">
      <header className="flex flex-wrap items-center justify-between gap-3 pb-4 sm:pb-5 border-b border-slate-800">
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
              Settings & Controls
            </h1>
            <p className="text-[11px] sm:text-xs text-slate-400 truncate">
              Nút bấm Mobile, âm thanh, đồ họa &amp; phím tắt
            </p>
          </div>
        </div>

        <button
          onClick={resetKeys}
          className="flex items-center gap-2 px-3.5 min-h-[44px] bg-[#141824] hover:bg-[#1E2436] border border-slate-700 rounded-lg text-xs font-semibold text-amber-400 transition-colors shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset Phím Mặc Định
        </button>
      </header>

      {conflictMsg && (
        <div className="bg-red-950/50 border border-red-500/60 text-red-200 px-4 py-2.5 rounded-lg text-sm">
          {conflictMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
        {/* P1 & P2 Keybindings (Shown second on mobile so Mobile Touch & Audio/Visuals appear first) */}
        <div className="order-2 lg:order-1 lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
          {([0, 1] as const).map((pIdx) => {
            const keys = pIdx === 0 ? settings.p1Keys : settings.p2Keys;
            return (
              <div
                key={pIdx}
                className="bg-[#141824] border border-slate-800 rounded-xl p-4 space-y-2"
              >
                <h2
                  className={`font-display text-xl font-bold uppercase pb-2 border-b border-slate-800 ${
                    pIdx === 0 ? 'text-red-400' : 'text-blue-400'
                  }`}
                >
                  Player {pIdx + 1} Keybinds
                </h2>
                {ACTION_LABELS.map(({ action, label }) => {
                  const isListening =
                    listening?.player === pIdx && listening?.action === action;
                  return (
                    <div
                      key={action}
                      className="flex items-center justify-between text-xs py-0.5 min-h-[40px]"
                    >
                      <span className="text-slate-300">{label}</span>
                      <button
                        onClick={() => setListening({ player: pIdx, action })}
                        className={`min-w-[88px] min-h-[38px] px-2.5 rounded font-mono-num font-bold border transition-colors ${
                          isListening
                            ? 'bg-amber-500 border-amber-400 text-slate-950'
                            : 'bg-[#0F131F] border-slate-700 text-white hover:border-slate-500'
                        }`}
                      >
                        {isListening ? 'Nhấn phím...' : formatKeyCode(keys[action])}
                      </button>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>

        {/* Visuals, Audio & Mobile Touch Controls (Shown first on mobile) */}
        <div className="order-1 lg:order-2 lg:col-span-5 space-y-4 sm:space-y-5">
          <div className="bg-[#141824] border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3 sm:space-y-4">
            <h2 className="font-display text-xl font-bold uppercase text-white pb-2 border-b border-slate-800">
              Visuals & Gameplay
            </h2>

            {[
              { key: 'combatEffects', label: 'Hiệu ứng chiến đấu & Particle' },
              { key: 'cameraShake', label: 'Rung Camera khi trúng đòn (Camera Shake)' },
              { key: 'screenFlash', label: 'Chớp màn hình (Screen Flash)' },
              { key: 'rageEnabled', label: 'Mặc định bật Rage Mode' },
              { key: 'weatherEffectsEnabled', label: 'Mặc định bật ảnh hưởng Thời tiết' },
              { key: 'showFps', label: 'Hiển thị FPS trong trận (FPS Counter)' },
              { key: 'showWeatherChip', label: 'Hiện biểu tượng Thời tiết trên HUD', defaultOn: true },
              { key: 'hudAutoFade', label: 'HUD giữa tự mờ khi nhân vật đến gần', defaultOn: true },
              { key: 'buttonClickFx', label: 'Hiệu ứng khi bấm nút (Nhấn & sóng sáng)', defaultOn: true },
            ].map((item) => {
              const k = item.key as keyof GameSettings;
              return (
                <label
                  key={item.key}
                  className="flex items-center justify-between min-h-[40px] text-sm text-slate-200 cursor-pointer gap-3"
                >
                  <span>{item.label}</span>
                  <input
                    type="checkbox"
                    checked={settings[k] === undefined ? Boolean(item.defaultOn) : Boolean(settings[k])}
                    onChange={(e) =>
                      onChange({ ...settings, [k]: e.target.checked })
                    }
                    className="accent-amber-500 w-5 h-5 shrink-0"
                  />
                </label>
              );
            })}

            <div className="pt-1 space-y-1.5">
              <label className="text-xs text-slate-400 font-medium">
                Kiểu HUD trong trận
              </label>
              <div className="grid grid-cols-2 gap-2">
                {([
                  { id: 'compact', label: 'Gọn (thanh ngang)' },
                  { id: 'classic', label: 'Cổ điển (bảng lớn)' },
                ] as { id: 'compact' | 'classic'; label: string }[]).map((opt) => (
                  <button
                    key={opt.id}
                    onClick={() => onChange({ ...settings, hudStyle: opt.id })}
                    className={`min-h-[44px] text-xs font-semibold rounded border transition-colors ${
                      (settings.hudStyle ?? 'compact') === opt.id
                        ? 'bg-sky-500 border-sky-400 text-slate-950 font-bold'
                        : 'bg-[#0F131F] border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-2 space-y-1.5">
              <label className="text-xs text-slate-400 font-medium">
                Chất lượng đồ họa Canvas
              </label>
              <div className="grid grid-cols-4 gap-2">
                {([
                  { id: 'potato', label: 'Potato' },
                  { id: 'low', label: 'Low' },
                  { id: 'medium', label: 'Medium' },
                  { id: 'high', label: 'High' },
                ] as { id: GraphicsQuality; label: string }[]).map((q) => (
                  <button
                    key={q.id}
                    onClick={() => onChange({ ...settings, graphicsQuality: q.id })}
                    className={`min-h-[44px] text-xs font-semibold rounded border transition-colors ${
                      settings.graphicsQuality === q.id
                        ? q.id === 'potato'
                          ? 'bg-amber-500 border-amber-400 text-slate-950 font-bold'
                          : 'bg-sky-500 border-sky-400 text-slate-950 font-bold'
                        : 'bg-[#0F131F] border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    {q.label}
                  </button>
                ))}
              </div>
              {settings.graphicsQuality === 'potato' && (
                <p className="text-[11px] text-amber-300/90 leading-snug pt-0.5">
                  Chế độ Potato: giảm độ phân giải render, tắt toàn bộ bóng đổ, vệt chém, chớp màn hình, thời tiết và hiệu ứng hạt để tối đa FPS trên máy yếu.
                </p>
              )}
              {settings.graphicsQuality === 'low' && (
                <p className="text-[11px] text-sky-300/90 leading-snug pt-0.5">
                  Chế độ Low: giữ độ nét nhân vật và tắt gần hết hiệu ứng phụ (hạt va chạm, vết máu, vệt chém, chớp màn hình, bóng đổ, mưa/tuyết rơi).
                </p>
              )}
              {settings.graphicsQuality === 'medium' && (
                <p className="text-[11px] text-sky-300/90 leading-snug pt-0.5">
                  Chế độ Medium: giảm khoảng 50% mật độ hạt, thời tiết, chớp màn hình và bỏ lớp hiệu ứng phụ giúp cân bằng đẹp và mượt.
                </p>
              )}
              {settings.graphicsQuality === 'high' && (
                <p className="text-[11px] text-emerald-300/90 leading-snug pt-0.5">
                  Chế độ High: giữ nguyên toàn bộ hiệu ứng chiến đấu, hào quang, ánh sáng, vết máu và thời tiết ở mức tối đa.
                </p>
              )}
            </div>
          </div>

          <div className="bg-[#141824] border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3 sm:space-y-4">
            <h2 className="font-display text-xl font-bold uppercase text-white pb-2 border-b border-slate-800">
              Audio Settings
            </h2>

            <label className="flex items-center justify-between min-h-[40px] text-sm text-slate-200 cursor-pointer">
              <span>Bật âm thanh</span>
              <input
                type="checkbox"
                checked={settings.soundEnabled}
                onChange={(e) =>
                  onChange({ ...settings, soundEnabled: e.target.checked })
                }
                className="accent-emerald-500 w-5 h-5"
              />
            </label>

            <div className="space-y-1">
              <div className="flex justify-between text-xs text-slate-400">
                <span>Âm lượng Nhạc nền</span>
                <span className="font-mono-num text-white">
                  {Math.round(settings.musicVolume * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.musicVolume}
                onChange={(e) =>
                  onChange({ ...settings, musicVolume: Number(e.target.value) })
                }
                className="w-full accent-amber-500"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs text-slate-400">
                <span>Âm lượng Hiệu ứng (SFX)</span>
                <span className="font-mono-num text-white">
                  {Math.round(settings.sfxVolume * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.sfxVolume}
                onChange={(e) =>
                  onChange({ ...settings, sfxVolume: Number(e.target.value) })
                }
                className="w-full accent-sky-500"
              />
            </div>

            <button
              onClick={() => onChange(structuredClone(DEFAULT_SETTINGS))}
              className="w-full min-h-[42px] text-xs font-semibold text-slate-300 bg-[#0F131F] hover:bg-slate-800 border border-slate-700 rounded-lg transition-colors"
            >
              Khôi phục toàn bộ cài đặt mặc định
            </button>
          </div>

          <div className="bg-[#141824] border border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <h2 className="font-display text-xl font-bold uppercase text-white">
                Mobile Touch Controls
              </h2>
              <button
                onClick={() =>
                  onChange({
                    ...settings,
                    touchControls: structuredClone(DEFAULT_TOUCH_CONTROLS),
                  })
                }
                className="text-xs font-semibold text-amber-400 hover:text-amber-300 min-h-[36px] px-2"
              >
                Reset vị trí
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="text-slate-200">Kiểu di chuyển</span>
              <div className="flex items-center gap-1 p-1 bg-[#0F131F] border border-slate-800 rounded-lg">
                {(['joystick', 'arrows'] as const).map((mode) => (
                  <button
                    key={mode}
                    onClick={() =>
                      onChange({
                        ...settings,
                        touchControls: { ...settings.touchControls, moveMode: mode },
                      })
                    }
                    className={`px-3 min-h-[36px] rounded text-xs font-semibold transition-colors ${
                      settings.touchControls.moveMode === mode
                        ? 'bg-sky-500 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {mode === 'joystick' ? 'Joystick' : 'Arrow Buttons'}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs text-slate-400">
                <span>Kích cỡ nút bấm</span>
                <span className="font-mono-num text-white">
                  {Math.round(settings.touchControls.buttonScale * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.65}
                max={1.3}
                step={0.05}
                value={settings.touchControls.buttonScale}
                onChange={(e) =>
                  onChange({
                    ...settings,
                    touchControls: {
                      ...settings.touchControls,
                      buttonScale: Number(e.target.value),
                    },
                  })
                }
                className="w-full accent-sky-500"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs text-slate-400">
                <span>Kích cỡ Joystick / Mũi tên</span>
                <span className="font-mono-num text-white">
                  {Math.round(settings.touchControls.joystickScale * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.65}
                max={1.35}
                step={0.05}
                value={settings.touchControls.joystickScale}
                onChange={(e) =>
                  onChange({
                    ...settings,
                    touchControls: {
                      ...settings.touchControls,
                      joystickScale: Number(e.target.value),
                    },
                  })
                }
                className="w-full accent-emerald-500"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs text-slate-400">
                <span>Độ mờ nút bấm</span>
                <span className="font-mono-num text-white">
                  {Math.round(settings.touchControls.opacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.4}
                max={1.0}
                step={0.05}
                value={settings.touchControls.opacity}
                onChange={(e) =>
                  onChange({
                    ...settings,
                    touchControls: {
                      ...settings.touchControls,
                      opacity: Number(e.target.value),
                    },
                  })
                }
                className="w-full accent-amber-500"
              />
            </div>

            <p className="text-[11px] text-slate-400">
              Bạn cũng có thể kéo thả vị trí từng nút và chỉnh cỡ riêng ngay trong trận đấu bằng nút Chỉnh nút.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
