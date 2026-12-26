import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  Flame,
  Move,
  RotateCcw,
  Shield,
  Swords,
  Zap,
} from 'lucide-react';
import { soundEngine } from '../game/audio';
import {
  DEFAULT_TOUCH_CONTROLS,
  DEFAULT_TOUCH_POSITIONS,
  PORTRAIT_TOUCH_POSITIONS,
} from '../game/storage';
import {
  CharacterDef,
  ControlAction,
  FighterHudSnapshot,
  TouchControlId,
  TouchControlsSettings,
} from '../game/types';

interface MobileTouchControlsProps {
  touchSettings: TouchControlsSettings;
  activeTouchDef: CharacterDef;
  activeTouchHud: FighterHudSnapshot;
  rageEnabled: boolean;
  editing: boolean;
  onVirtualInput: (action: ControlAction, pressed: boolean) => void;
  onChangeTouchSettings: (next: TouchControlsSettings) => void;
  onFinishEditing: () => void;
}

const CONTROL_LABELS: Record<TouchControlId, string> = {
  move: 'Di chuyển (Joystick / Mũi tên)',
  attack: 'Đấm thường',
  skill1: 'Kỹ năng 1',
  skill2: 'Kỹ năng 2',
  skill3: 'Kỹ năng 3',
  block: 'Đỡ đòn',
  dash: 'Lướt / Né',
  rage: 'Kích hoạt Nộ',
  burst: 'Burst (Choáng 3s · 100 DMG)',
};

export const MobileTouchControls: React.FC<MobileTouchControlsProps> = ({
  touchSettings,
  activeTouchDef,
  activeTouchHud,
  rageEnabled,
  editing,
  onVirtualInput,
  onChangeTouchSettings,
  onFinishEditing,
}) => {
  const [selectedId, setSelectedId] = useState<TouchControlId>('move');
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [pressedKeys, setPressedKeys] = useState<Record<string, boolean>>({});
  const [panelAtBottom, setPanelAtBottom] = useState(false);
  const [viewport, setViewport] = useState<{ w: number; h: number }>(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 800,
    h: typeof window !== 'undefined' ? window.innerHeight : 450,
  }));

  const setBtnPressed = (key: string, down: boolean) => {
    setPressedKeys((prev) => {
      if (Boolean(prev[key]) === down) return prev;
      return { ...prev, [key]: down };
    });
  };

  useEffect(() => {
    const syncVp = () => {
      setViewport({
        w: window.visualViewport?.width || window.innerWidth,
        h: window.visualViewport?.height || window.innerHeight,
      });
    };
    window.addEventListener('resize', syncVp);
    window.addEventListener('orientationchange', syncVp);
    window.visualViewport?.addEventListener('resize', syncVp);
    return () => {
      window.removeEventListener('resize', syncVp);
      window.removeEventListener('orientationchange', syncVp);
      window.visualViewport?.removeEventListener('resize', syncVp);
    };
  }, []);

  const isPortraitNarrow = viewport.w < 560 && viewport.h > viewport.w;
  const usingUneditedLandscapeDefaults = (Object.keys(DEFAULT_TOUCH_POSITIONS) as TouchControlId[]).every(
    (k) =>
      Math.abs((touchSettings.positions[k]?.xPct ?? 0) - DEFAULT_TOUCH_POSITIONS[k].xPct) < 0.5 &&
      Math.abs((touchSettings.positions[k]?.yPct ?? 0) - DEFAULT_TOUCH_POSITIONS[k].yPct) < 0.5
  );
  const effectivePositions =
    !editing && isPortraitNarrow && usingUneditedLandscapeDefaults
      ? PORTRAIT_TOUCH_POSITIONS
      : touchSettings.positions;

  const joystickRef = useRef<HTMLDivElement | null>(null);
  const joyPointerIdRef = useRef<number | null>(null);
  const prevJoyDirsRef = useRef<{ left: boolean; right: boolean; up: boolean; down: boolean }>({
    left: false,
    right: false,
    up: false,
    down: false,
  });

  const dragRef = useRef<{
    id: TouchControlId;
    pointerId: number;
    startX: number;
    startY: number;
    origXPct: number;
    origYPct: number;
  } | null>(null);

  const clearJoystickDirs = () => {
    const prev = prevJoyDirsRef.current;
    if (prev.left) onVirtualInput('left', false);
    if (prev.right) onVirtualInput('right', false);
    if (prev.up) onVirtualInput('up', false);
    if (prev.down) onVirtualInput('down', false);
    prevJoyDirsRef.current = { left: false, right: false, up: false, down: false };
    setKnobOffset({ x: 0, y: 0 });
    joyPointerIdRef.current = null;
  };

  // Clear stuck virtual directions if entering edit mode or switching moveMode
  useEffect(() => {
    if (editing) {
      clearJoystickDirs();
      setPressedKeys({});
      onVirtualInput('attack', false);
      onVirtualInput('skill1', false);
      onVirtualInput('skill2', false);
      onVirtualInput('skill3', false);
      onVirtualInput('block', false);
      onVirtualInput('dash', false);
      onVirtualInput('rage', false);
      onVirtualInput('burst', false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, touchSettings.moveMode]);

  useEffect(() => {
    if (!editing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.stopPropagation();
        onFinishEditing();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [editing, onFinishEditing]);

  useEffect(() => {
    return () => {
      clearJoystickDirs();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const getScale = (id: TouchControlId): number => {
    const base = id === 'move' ? touchSettings.joystickScale : touchSettings.buttonScale;
    const indiv = touchSettings.individualScales[id] ?? 1;
    const isShortLandscape = viewport.h < 460 && viewport.w > viewport.h;
    const fit = isPortraitNarrow ? 0.8 : isShortLandscape ? 0.84 : 0.94;
    return Math.max(0.54, Math.min(1.42, base * indiv * fit));
  };

  // Play-mode button pointer handlers
  const bindPlayButton = (action: ControlAction) => ({
    onPointerDown: (e: React.PointerEvent) => {
      if (editing) return;
      e.preventDefault();
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture unavailable
      }
      soundEngine.unlock();
      setBtnPressed(action, true);
      onVirtualInput(action, true);
    },
    onPointerUp: (e: React.PointerEvent) => {
      if (editing) return;
      e.preventDefault();
      setBtnPressed(action, false);
      onVirtualInput(action, false);
    },
    onPointerCancel: () => {
      setBtnPressed(action, false);
      if (!editing) onVirtualInput(action, false);
    },
    onPointerLeave: () => {
      if (!editing) setBtnPressed(action, false);
    },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });

  // Play-mode virtual joystick handlers
  const moveScale = getScale('move');
  const joyDiameter = Math.round(94 * moveScale);
  const joyMaxRadius = Math.round(35 * moveScale);
  const knobDiameter = Math.round(38 * moveScale);

  const updateJoystickFromClient = (clientX: number, clientY: number) => {
    const el = joystickRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > joyMaxRadius && dist > 0) {
      dx = (dx / dist) * joyMaxRadius;
      dy = (dy / dist) * joyMaxRadius;
    }
    setKnobOffset({ x: dx, y: dy });

    const nextDirs = {
      left: dx < -joyMaxRadius * 0.25,
      right: dx > joyMaxRadius * 0.25,
      up: dy < -joyMaxRadius * 0.42,
      down: dy > joyMaxRadius * 0.48,
    };

    const prev = prevJoyDirsRef.current;
    if (nextDirs.left !== prev.left) onVirtualInput('left', nextDirs.left);
    if (nextDirs.right !== prev.right) onVirtualInput('right', nextDirs.right);
    if (nextDirs.up !== prev.up) onVirtualInput('up', nextDirs.up);
    if (nextDirs.down !== prev.down) onVirtualInput('down', nextDirs.down);
    prevJoyDirsRef.current = nextDirs;
  };

  // Edit-mode drag handlers
  const beginDragControl = (id: TouchControlId, e: React.PointerEvent) => {
    if (!editing) return;
    e.preventDefault();
    e.stopPropagation();
    setSelectedId(id);
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    const pos = touchSettings.positions[id];
    dragRef.current = {
      id,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origXPct: pos.xPct,
      origYPct: pos.yPct,
    };
  };

  const moveDragControl = (id: TouchControlId, e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!editing || !drag || drag.id !== id || drag.pointerId !== e.pointerId) return;
    e.preventDefault();
    const vw = Math.max(320, window.innerWidth);
    const vh = Math.max(240, window.innerHeight);
    const dxPct = ((e.clientX - drag.startX) / vw) * 100;
    const dyPct = ((e.clientY - drag.startY) / vh) * 100;
    const xPct = Math.round(Math.max(5, Math.min(95, drag.origXPct + dxPct)) * 10) / 10;
    const yPct = Math.round(Math.max(14, Math.min(94, drag.origYPct + dyPct)) * 10) / 10;

    onChangeTouchSettings({
      ...touchSettings,
      positions: {
        ...touchSettings.positions,
        [id]: { xPct, yPct },
      },
    });
  };

  const endDragControl = (id: TouchControlId, e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (drag && drag.id === id && drag.pointerId === e.pointerId) {
      dragRef.current = null;
    }
  };

  const wrapControlStyle = (id: TouchControlId): React.CSSProperties => {
    const pos = effectivePositions[id] || touchSettings.positions[id];
    return {
      left: `${pos.xPct}%`,
      top: `${pos.yPct}%`,
      transform: 'translate(-50%, -50%)',
      opacity: editing ? Math.max(0.88, touchSettings.opacity) : touchSettings.opacity,
    };
  };

  const editHighlightClass = (id: TouchControlId) =>
    editing
      ? selectedId === id
        ? 'ring-2 ring-amber-400 ring-offset-2 ring-offset-black/60 cursor-grab active:cursor-grabbing'
        : 'ring-1 ring-dashed ring-white/50 cursor-grab active:cursor-grabbing'
      : '';

  const s1Size = Math.max(44, Math.round(48 * getScale('skill1')));
  const s2Size = Math.max(44, Math.round(48 * getScale('skill2')));
  const s3Size = Math.max(44, Math.round(48 * getScale('skill3')));
  const attackSize = Math.max(54, Math.round(62 * getScale('attack')));
  const blockSize = Math.max(42, Math.round(46 * getScale('block')));
  const dashSize = Math.max(42, Math.round(46 * getScale('dash')));
  const rageSize = Math.max(42, Math.round(46 * getScale('rage')));
  const burstSize = Math.max(42, Math.round(46 * getScale('burst')));
  const arrowBtnSize = Math.max(40, Math.round(42 * moveScale));

  const renderSkillButton = (slot: 0 | 1 | 2) => {
    const id: TouchControlId = slot === 0 ? 'skill1' : slot === 1 ? 'skill2' : 'skill3';
    const action: ControlAction = id;
    const sk = activeTouchDef.skills[slot];
    const locked = Boolean(activeTouchHud.skillsLocked?.[slot]) || (slot === 1 && Boolean(activeTouchHud.copyLockedThisRound));
    const cd = activeTouchHud.skillCooldowns[slot];
    const ready = !locked && cd <= 0;
    const size = slot === 0 ? s1Size : slot === 1 ? s2Size : s3Size;

    const pressed = Boolean(pressedKeys[action]);

    return (
      <div
        key={id}
        style={wrapControlStyle(id)}
        onPointerDown={(e) => beginDragControl(id, e)}
        onPointerMove={(e) => moveDragControl(id, e)}
        onPointerUp={(e) => endDragControl(id, e)}
        onPointerCancel={(e) => endDragControl(id, e)}
        className={`pointer-events-auto fixed z-20 touch-none select-none rounded-full ${editHighlightClass(id)}`}
      >
        <button
          type="button"
          {...bindPlayButton(action)}
          style={{ width: size, height: size }}
          className={`rounded-full border flex flex-col items-center justify-center shadow-lg transition-all duration-75 active:scale-90 touch-none px-1 ${
            pressed ? 'scale-90 brightness-125 ring-2 ring-white/85 shadow-inner' : ''
          } ${
            locked
              ? 'bg-[#141824]/85 border-rose-500/60 text-rose-400'
              : ready
                ? 'bg-[#141824]/90 active:bg-amber-500/35 border-amber-400/80 text-white'
                : 'bg-[#141824]/80 border-slate-700 text-slate-400'
          }`}
        >
          <span className="font-mono-num text-[11px] font-extrabold leading-none">
            {locked ? 'LOCK' : cd > 0 ? `${cd.toFixed(1)}s` : `S${slot + 1}`}
          </span>
          <span className="text-[8px] font-medium truncate max-w-full opacity-85 leading-tight mt-0.5">
            {activeTouchHud.isRageActive && sk.rageName ? sk.rageName : sk.name}
          </span>
        </button>
      </div>
    );
  };

  const selectedIndividualScale = touchSettings.individualScales[selectedId] ?? 1;

  return (
    <>
      {editing && (
        <div className="fixed inset-0 z-20 bg-slate-950/45 pointer-events-none" />
      )}

      {/* Move Control: Virtual Joystick or Compact Arrow Buttons */}
      <div
        style={wrapControlStyle('move')}
        onPointerDown={(e) => beginDragControl('move', e)}
        onPointerMove={(e) => moveDragControl('move', e)}
        onPointerUp={(e) => endDragControl('move', e)}
        onPointerCancel={(e) => endDragControl('move', e)}
        className={`pointer-events-auto fixed z-20 touch-none select-none ${
          touchSettings.moveMode === 'joystick' ? 'rounded-full' : 'rounded-xl'
        } ${editHighlightClass('move')}`}
      >
        {touchSettings.moveMode === 'joystick' ? (
          <div
            ref={joystickRef}
            onPointerDown={(e) => {
              if (editing) return;
              e.preventDefault();
              if (joyPointerIdRef.current !== null) return;
              joyPointerIdRef.current = e.pointerId;
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // Ignore
              }
              soundEngine.unlock();
              updateJoystickFromClient(e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (editing || joyPointerIdRef.current !== e.pointerId) return;
              e.preventDefault();
              updateJoystickFromClient(e.clientX, e.clientY);
            }}
            onPointerUp={(e) => {
              if (editing || joyPointerIdRef.current !== e.pointerId) return;
              e.preventDefault();
              clearJoystickDirs();
            }}
            onPointerCancel={(e) => {
              if (!editing && joyPointerIdRef.current === e.pointerId) {
                clearJoystickDirs();
              }
            }}
            onContextMenu={(e) => e.preventDefault()}
            style={{ width: joyDiameter, height: joyDiameter }}
            className="relative rounded-full bg-[#0F131F]/70 border-2 border-slate-500/60 shadow-xl flex items-center justify-center touch-none"
          >
            {/* Subtle directional ticks */}
            <ArrowUp className="w-3 h-3 text-slate-400/70 absolute top-1.5" />
            <ArrowDown className="w-3 h-3 text-slate-400/60 absolute bottom-1.5" />
            <ArrowLeft className="w-3 h-3 text-slate-400/70 absolute left-1.5" />
            <ArrowRight className="w-3 h-3 text-slate-400/70 absolute right-1.5" />

            {/* Thumbstick Knob */}
            <div
              style={{
                width: knobDiameter,
                height: knobDiameter,
                transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0)`,
              }}
              className={`rounded-full border-2 shadow-md transition-colors pointer-events-none ${
                knobOffset.x !== 0 || knobOffset.y !== 0
                  ? 'bg-sky-400/90 border-white'
                  : 'bg-slate-200/80 border-slate-400'
              }`}
            />
          </div>
        ) : (
          <div className="flex flex-col items-center gap-1 touch-none">
            <button
              type="button"
              {...bindPlayButton('up')}
              style={{ width: arrowBtnSize, height: arrowBtnSize }}
              className={`rounded-lg border text-white flex items-center justify-center shadow-lg active:scale-90 transition-all duration-75 touch-none ${
                pressedKeys.up
                  ? 'scale-90 brightness-125 bg-sky-500/40 border-sky-300 ring-2 ring-white/75'
                  : 'bg-[#141824]/85 active:bg-slate-700 border-slate-500/75'
              }`}
              aria-label="Nhảy"
            >
              <ArrowUp className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-1">
              <button
                type="button"
                {...bindPlayButton('left')}
                style={{ width: arrowBtnSize, height: arrowBtnSize }}
                className={`rounded-lg border text-white flex items-center justify-center shadow-lg active:scale-90 transition-all duration-75 touch-none ${
                  pressedKeys.left
                    ? 'scale-90 brightness-125 bg-sky-500/40 border-sky-300 ring-2 ring-white/75'
                    : 'bg-[#141824]/85 active:bg-slate-700 border-slate-500/75'
                }`}
                aria-label="Trái"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                {...bindPlayButton('down')}
                style={{ width: arrowBtnSize, height: arrowBtnSize }}
                className={`rounded-lg border text-slate-300 flex items-center justify-center shadow-lg active:scale-90 transition-all duration-75 touch-none ${
                  pressedKeys.down
                    ? 'scale-90 brightness-125 bg-sky-500/40 border-sky-300 ring-2 ring-white/75 text-white'
                    : 'bg-[#141824]/85 active:bg-slate-700 border-slate-500/75'
                }`}
                aria-label="Xuống"
              >
                <ArrowDown className="w-4 h-4" />
              </button>
              <button
                type="button"
                {...bindPlayButton('right')}
                style={{ width: arrowBtnSize, height: arrowBtnSize }}
                className={`rounded-lg border text-white flex items-center justify-center shadow-lg active:scale-90 transition-all duration-75 touch-none ${
                  pressedKeys.right
                    ? 'scale-90 brightness-125 bg-sky-500/40 border-sky-300 ring-2 ring-white/75'
                    : 'bg-[#141824]/85 active:bg-slate-700 border-slate-500/75'
                }`}
                aria-label="Phải"
              >
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 3 Skill Buttons */}
      {renderSkillButton(0)}
      {renderSkillButton(1)}
      {renderSkillButton(2)}

      {/* Block Button */}
      <div
        style={wrapControlStyle('block')}
        onPointerDown={(e) => beginDragControl('block', e)}
        onPointerMove={(e) => moveDragControl('block', e)}
        onPointerUp={(e) => endDragControl('block', e)}
        onPointerCancel={(e) => endDragControl('block', e)}
        className={`pointer-events-auto fixed z-20 touch-none select-none rounded-full ${editHighlightClass('block')}`}
      >
        <button
          type="button"
          {...bindPlayButton('block')}
          style={{ width: blockSize, height: blockSize }}
          className={`rounded-full border text-sky-200 flex flex-col items-center justify-center shadow-lg active:scale-90 transition-all duration-75 touch-none ${
            pressedKeys.block
              ? 'scale-90 brightness-125 bg-sky-500/50 border-sky-200 ring-2 ring-white/80'
              : 'bg-[#141824]/85 active:bg-sky-600/40 border-sky-500/70'
          }`}
        >
          <Shield className="w-4 h-4" />
          <span className="text-[9px] font-bold leading-none mt-0.5">ĐỠ</span>
        </button>
      </div>

      {/* Dash Button */}
      <div
        style={wrapControlStyle('dash')}
        onPointerDown={(e) => beginDragControl('dash', e)}
        onPointerMove={(e) => moveDragControl('dash', e)}
        onPointerUp={(e) => endDragControl('dash', e)}
        onPointerCancel={(e) => endDragControl('dash', e)}
        className={`pointer-events-auto fixed z-20 touch-none select-none rounded-full ${editHighlightClass('dash')}`}
      >
        <button
          type="button"
          {...bindPlayButton('dash')}
          style={{ width: dashSize, height: dashSize }}
          className={`rounded-full border flex flex-col items-center justify-center shadow-lg active:scale-90 transition-all duration-75 touch-none ${
            pressedKeys.dash ? 'scale-90 brightness-125 ring-2 ring-white/80 shadow-inner' : ''
          } ${
            activeTouchHud.dashCooldown <= 0
              ? 'bg-[#141824]/85 active:bg-emerald-600/40 border-emerald-500/70 text-emerald-200'
              : 'bg-[#141824]/80 border-slate-700 text-slate-400'
          }`}
        >
          <Zap className="w-4 h-4" />
          <span className="font-mono-num text-[9px] font-bold leading-none mt-0.5">
            {activeTouchHud.dashCooldown > 0
              ? `${activeTouchHud.dashCooldown.toFixed(1)}s`
              : 'LƯỚT'}
          </span>
        </button>
      </div>

      {/* Rage Button */}
      {(rageEnabled || editing) && (
        <div
          style={wrapControlStyle('rage')}
          onPointerDown={(e) => beginDragControl('rage', e)}
          onPointerMove={(e) => moveDragControl('rage', e)}
          onPointerUp={(e) => endDragControl('rage', e)}
          onPointerCancel={(e) => endDragControl('rage', e)}
          className={`pointer-events-auto fixed z-20 touch-none select-none rounded-full ${editHighlightClass('rage')}`}
        >
          <button
            type="button"
            {...bindPlayButton('rage')}
            style={{ width: rageSize, height: rageSize }}
            className={`rounded-full border flex flex-col items-center justify-center shadow-lg active:scale-90 transition-all duration-75 touch-none ${
              pressedKeys.rage ? 'scale-90 brightness-125 ring-2 ring-white/80 shadow-inner' : ''
            } ${
              activeTouchHud.isRageActive
                ? 'bg-amber-500/40 border-amber-300 text-amber-200'
                : activeTouchHud.rage >= 100
                  ? 'bg-amber-500 border-amber-200 text-slate-950'
                  : 'bg-[#141824]/80 border-slate-700 text-slate-400'
            }`}
          >
            <Flame className="w-4 h-4" />
            <span className="font-mono-num text-[8px] font-extrabold leading-none mt-0.5">
              {activeTouchHud.isRageActive
                ? `${activeTouchHud.rageRemaining.toFixed(0)}s`
                : activeTouchHud.rage >= 100
                  ? 'NỘ'
                  : `${activeTouchHud.rage}%`}
            </span>
          </button>
        </div>
      )}

      {/* Burst Button (customizable position & scale like other mobile controls) */}
      {(rageEnabled || editing) && (
        <div
          style={wrapControlStyle('burst')}
          onPointerDown={(e) => beginDragControl('burst', e)}
          onPointerMove={(e) => moveDragControl('burst', e)}
          onPointerUp={(e) => endDragControl('burst', e)}
          onPointerCancel={(e) => endDragControl('burst', e)}
          className={`pointer-events-auto fixed z-20 touch-none select-none rounded-full ${editHighlightClass('burst')}`}
        >
          <button
            type="button"
            {...bindPlayButton('burst')}
            style={{ width: burstSize, height: burstSize }}
            className={`rounded-full border flex flex-col items-center justify-center shadow-lg active:scale-90 transition-all duration-75 touch-none ${
              pressedKeys.burst ? 'scale-90 brightness-125 ring-2 ring-white/80 shadow-inner' : ''
            } ${
              activeTouchHud.canBurst
                ? 'bg-sky-500 border-sky-200 text-slate-950 shadow-[0_0_16px_rgba(56,189,248,0.6)]'
                : 'bg-[#141824]/80 border-slate-700 text-slate-400'
            }`}
          >
            <Zap className="w-4 h-4" />
            <span className="font-mono-num text-[7.5px] font-extrabold leading-none mt-0.5">
              BURST
            </span>
          </button>
        </div>
      )}

      {/* Primary Attack Button */}
      <div
        style={wrapControlStyle('attack')}
        onPointerDown={(e) => beginDragControl('attack', e)}
        onPointerMove={(e) => moveDragControl('attack', e)}
        onPointerUp={(e) => endDragControl('attack', e)}
        onPointerCancel={(e) => endDragControl('attack', e)}
        className={`pointer-events-auto fixed z-20 touch-none select-none rounded-full ${editHighlightClass('attack')}`}
      >
        <button
          type="button"
          {...bindPlayButton('attack')}
          style={{ width: attackSize, height: attackSize }}
          className={`rounded-full border-2 border-red-300 text-white flex flex-col items-center justify-center shadow-xl shadow-red-600/30 active:scale-90 transition-all duration-75 touch-none ${
            pressedKeys.attack
              ? 'scale-90 brightness-125 bg-red-500 ring-2 ring-white/90 shadow-inner'
              : 'bg-red-600/90 active:bg-red-500'
          }`}
        >
          <Swords className="w-5 h-5" />
          <span className="text-[10px] font-extrabold tracking-wide leading-none mt-0.5">
            ĐẤM
          </span>
        </button>
      </div>

      {/* Layout Customizer Floating Panel */}
      {editing && (
        <div
          className={`fixed left-1/2 -translate-x-1/2 z-30 w-[94vw] max-w-md max-h-[80dvh] overflow-y-auto bg-[#141824]/95 border border-slate-700 rounded-xl p-3 shadow-2xl space-y-2.5 pointer-events-auto ${
            panelAtBottom
              ? 'bottom-[max(0.75rem,env(safe-area-inset-bottom))]'
              : 'top-[max(0.75rem,env(safe-area-inset-top))]'
          }`}
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2">
            <div className="min-w-0">
              <div className="text-xs font-bold text-white flex items-center gap-1.5">
                <Move className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                Kéo nút để đổi vị trí
              </div>
              <div className="text-[11px] text-amber-300 truncate">
                Đang chọn: {CONTROL_LABELS[selectedId]} ({Math.round(getScale(selectedId) * 100)}%)
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setPanelAtBottom((b) => !b)}
                className="px-2.5 min-h-[36px] rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-300 border border-slate-700"
              >
                {panelAtBottom ? 'Lên trên' : 'Xuống dưới'}
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playSfx('click');
                  onChangeTouchSettings(structuredClone(DEFAULT_TOUCH_CONTROLS));
                }}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded bg-slate-800 hover:bg-slate-700 text-amber-400 border border-slate-700"
                title="Đặt lại mặc định"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playSfx('click');
                  onFinishEditing();
                }}
                className="flex items-center gap-1 px-3 min-h-[36px] rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold"
              >
                <Check className="w-3.5 h-3.5" />
                Xong
              </button>
            </div>
          </div>

          {/* Mode switch + Orientation Presets */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-slate-300 font-medium">Di chuyển</span>
              <div className="flex items-center gap-1 p-0.5 bg-[#0B0D14] border border-slate-800 rounded-lg">
                {(['joystick', 'arrows'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => {
                      soundEngine.playSfx('click');
                      onChangeTouchSettings({ ...touchSettings, moveMode: mode });
                    }}
                    className={`px-2.5 py-1.5 rounded-md text-[11px] font-semibold transition-colors ${
                      touchSettings.moveMode === mode
                        ? 'bg-sky-500 text-slate-950'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {mode === 'joystick' ? 'Joystick' : 'Mũi tên'}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playSfx('click');
                  onChangeTouchSettings({
                    ...touchSettings,
                    positions: structuredClone(DEFAULT_TOUCH_POSITIONS),
                  });
                }}
                className="px-2 py-1.5 rounded bg-[#0B0D14] hover:bg-slate-800 border border-slate-700 text-[10px] font-semibold text-slate-300"
              >
                Mẫu Ngang
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playSfx('click');
                  onChangeTouchSettings({
                    ...touchSettings,
                    positions: structuredClone(PORTRAIT_TOUCH_POSITIONS),
                  });
                }}
                className="px-2 py-1.5 rounded bg-[#0B0D14] hover:bg-slate-800 border border-slate-700 text-[10px] font-semibold text-slate-300"
              >
                Mẫu Dọc
              </button>
            </div>
          </div>

          {/* Global Button Scale & Individual Scale & Opacity */}
          <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-[11px]">
            <label className="space-y-0.5">
              <div className="flex justify-between text-slate-300">
                <span>Cỡ nút chung</span>
                <span className="font-mono-num text-white">
                  {Math.round(touchSettings.buttonScale * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.65}
                max={1.3}
                step={0.05}
                value={touchSettings.buttonScale}
                onChange={(e) =>
                  onChangeTouchSettings({
                    ...touchSettings,
                    buttonScale: Number(e.target.value),
                  })
                }
                className="w-full accent-sky-500"
              />
            </label>

            <label className="space-y-0.5">
              <div className="flex justify-between text-slate-300">
                <span>Cỡ di chuyển</span>
                <span className="font-mono-num text-white">
                  {Math.round(touchSettings.joystickScale * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.65}
                max={1.35}
                step={0.05}
                value={touchSettings.joystickScale}
                onChange={(e) =>
                  onChangeTouchSettings({
                    ...touchSettings,
                    joystickScale: Number(e.target.value),
                  })
                }
                className="w-full accent-emerald-500"
              />
            </label>

            <label className="space-y-0.5">
              <div className="flex justify-between text-slate-300">
                <span>Cỡ nút đang chọn</span>
                <span className="font-mono-num text-amber-300">
                  {Math.round(selectedIndividualScale * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.7}
                max={1.4}
                step={0.05}
                value={selectedIndividualScale}
                onChange={(e) =>
                  onChangeTouchSettings({
                    ...touchSettings,
                    individualScales: {
                      ...touchSettings.individualScales,
                      [selectedId]: Number(e.target.value),
                    },
                  })
                }
                className="w-full accent-amber-500"
              />
            </label>

            <label className="space-y-0.5">
              <div className="flex justify-between text-slate-300">
                <span>Độ mờ nút</span>
                <span className="font-mono-num text-white">
                  {Math.round(touchSettings.opacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.4}
                max={1.0}
                step={0.05}
                value={touchSettings.opacity}
                onChange={(e) =>
                  onChangeTouchSettings({
                    ...touchSettings,
                    opacity: Number(e.target.value),
                  })
                }
                className="w-full accent-slate-400"
              />
            </label>
          </div>
        </div>
      )}
    </>
  );
};
