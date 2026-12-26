import type { PlayerInputState } from '../input';
import type { ControlAction, RemoteInputFlags, RemoteInputPacket } from '../types';

export const ALL_CONTROL_ACTIONS: readonly ControlAction[] = [
  'up',
  'down',
  'left',
  'right',
  'attack',
  'skill1',
  'skill2',
  'skill3',
  'block',
  'dash',
  'rage',
  'burst',
];

export function createEmptyInputState(): PlayerInputState {
  return {
    up: false,
    down: false,
    left: false,
    right: false,
    attack: false,
    skill1: false,
    skill2: false,
    skill3: false,
    block: false,
    dash: false,
    rage: false,
    burst: false,
    doubleTapDashDir: 0,
    justPressed: {
      up: false,
      down: false,
      left: false,
      right: false,
      attack: false,
      skill1: false,
      skill2: false,
      skill3: false,
      block: false,
      dash: false,
      rage: false,
      burst: false,
    },
    justReleased: {
      up: false,
      down: false,
      left: false,
      right: false,
      attack: false,
      skill1: false,
      skill2: false,
      skill3: false,
      block: false,
      dash: false,
      rage: false,
      burst: false,
    },
    holdDuration: {
      up: 0,
      down: 0,
      left: 0,
      right: 0,
      attack: 0,
      skill1: 0,
      skill2: 0,
      skill3: 0,
      block: 0,
      dash: 0,
      rage: 0,
      burst: 0,
    },
  };
}

export function extractInputFlags(state: PlayerInputState): RemoteInputFlags {
  return {
    up: Boolean(state.up),
    down: Boolean(state.down),
    left: Boolean(state.left),
    right: Boolean(state.right),
    attack: Boolean(state.attack),
    skill1: Boolean(state.skill1),
    skill2: Boolean(state.skill2),
    skill3: Boolean(state.skill3),
    block: Boolean(state.block),
    dash: Boolean(state.dash),
    rage: Boolean(state.rage),
    burst: Boolean(state.burst),
  };
}

export function buildInputStateFromFlags(
  flags: RemoteInputFlags,
  prev: PlayerInputState,
  doubleTapDashDir: -1 | 0 | 1 = 0
): PlayerInputState {
  const justPressed = {} as Record<ControlAction, boolean>;
  const justReleased = {} as Record<ControlAction, boolean>;
  const holdDuration = {} as Record<ControlAction, number>;
  for (const act of ALL_CONTROL_ACTIONS) {
    const down = Boolean(flags[act]);
    const wasDown = Boolean(prev[act]);
    justPressed[act] = down && !wasDown;
    justReleased[act] = !down && wasDown;
    holdDuration[act] = down ? (prev.holdDuration?.[act] || 0) : 0;
  }
  return {
    ...flags,
    doubleTapDashDir,
    justPressed,
    justReleased,
    holdDuration,
  };
}

export function normalizeRemotePacket(packet: RemoteInputPacket): RemoteInputFlags {
  const raw = packet.actions || ({} as RemoteInputFlags);
  return {
    up: Boolean(raw.up),
    down: Boolean(raw.down),
    left: Boolean(raw.left),
    right: Boolean(raw.right),
    attack: Boolean(raw.attack),
    skill1: Boolean(raw.skill1),
    skill2: Boolean(raw.skill2),
    skill3: Boolean(raw.skill3),
    block: Boolean(raw.block),
    dash: Boolean(raw.dash),
    rage: Boolean(raw.rage),
    burst: Boolean(raw.burst),
  };
}

export function inputsEqual(a: RemoteInputFlags, b: RemoteInputFlags): boolean {
  for (const act of ALL_CONTROL_ACTIONS) {
    if (Boolean(a[act]) !== Boolean(b[act])) return false;
  }
  return true;
}
