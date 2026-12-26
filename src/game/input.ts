import { ControlAction, PlayerKeyBindings, RemoteInputFlags, RemoteInputPacket } from './types';

export interface PlayerInputState {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  attack: boolean;
  skill1: boolean;
  skill2: boolean;
  skill3: boolean;
  block: boolean;
  dash: boolean;
  rage: boolean;
  burst: boolean;
  justPressed: Record<ControlAction, boolean>;
  justReleased: Record<ControlAction, boolean>;
  holdDuration: Record<ControlAction, number>;
  doubleTapDashDir: -1 | 0 | 1;
}

const ACTIONS: ControlAction[] = [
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

function createEmptyState(): PlayerInputState {
  const justPressed = {} as Record<ControlAction, boolean>;
  const justReleased = {} as Record<ControlAction, boolean>;
  const holdDuration = {} as Record<ControlAction, number>;
  for (const a of ACTIONS) {
    justPressed[a] = false;
    justReleased[a] = false;
    holdDuration[a] = 0;
  }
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
    justPressed,
    justReleased,
    holdDuration,
    doubleTapDashDir: 0,
  };
}

export class InputManager {
  private downKeys = new Set<string>();
  private virtualActions: [Set<ControlAction>, Set<ControlAction>] = [new Set(), new Set()];
  private latchedLocalPress: [Set<ControlAction>, Set<ControlAction>] = [new Set(), new Set()];
  private prevState: [PlayerInputState, PlayerInputState] = [createEmptyState(), createEmptyState()];
  private currState: [PlayerInputState, PlayerInputState] = [createEmptyState(), createEmptyState()];
  private lastTapTime: [{ left: number; right: number }, { left: number; right: number }] = [
    { left: 0, right: 0 },
    { left: 0, right: 0 },
  ];
  private pendingDoubleTap: [-1 | 0 | 1, -1 | 0 | 1] = [0, 0];
  private remoteOverride: [RemoteInputFlags | null, RemoteInputFlags | null] = [null, null];
  private remoteLatched: [Set<ControlAction>, Set<ControlAction>] = [new Set(), new Set()];
  private remoteDoubleTap: [-1 | 0 | 1, -1 | 0 | 1] = [0, 0];
  private exportDoubleTap: [-1 | 0 | 1, -1 | 0 | 1] = [0, 0];
  private onLocalInputChanged?: () => void;
  private remoteFighters = new Map<
    number,
    {
      override: RemoteInputFlags | null;
      latchedPress: Set<ControlAction>;
      doubleTap: -1 | 0 | 1;
      prev: PlayerInputState;
      curr: PlayerInputState;
    }
  >();

  private bindings: [PlayerKeyBindings, PlayerKeyBindings];

  constructor(p1: PlayerKeyBindings, p2: PlayerKeyBindings) {
    this.bindings = [p1, p2];
  }

  public setOnLocalInputChanged(cb?: () => void): void {
    this.onLocalInputChanged = cb;
  }

  private isTextInputElement(target: EventTarget | null): boolean {
    if (!target || typeof target !== 'object') return false;
    const el = target as { tagName?: string; isContentEditable?: boolean };
    if (el.isContentEditable) return true;
    const tag = el.tagName?.toUpperCase();
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }

  public updateBindings(p1: PlayerKeyBindings, p2: PlayerKeyBindings): void {
    this.bindings = [p1, p2];
  }

  public setVirtualAction(player: 0 | 1, action: ControlAction, pressed: boolean): void {
    const set = this.virtualActions[player];
    if (pressed) {
      if (!set.has(action)) {
        set.add(action);
        this.latchedLocalPress[player].add(action);
        const now = performance.now();
        if (action === 'left') {
          if (now - this.lastTapTime[player].left < 240) {
            this.pendingDoubleTap[player] = -1;
            this.exportDoubleTap[player] = -1;
          }
          this.lastTapTime[player].left = now;
        } else if (action === 'right') {
          if (now - this.lastTapTime[player].right < 240) {
            this.pendingDoubleTap[player] = 1;
            this.exportDoubleTap[player] = 1;
          }
          this.lastTapTime[player].right = now;
        }
        this.onLocalInputChanged?.();
      }
    } else {
      if (set.delete(action)) {
        this.onLocalInputChanged?.();
      }
    }
  }

  public setRemoteInput(player: 0 | 1, packet: RemoteInputPacket): void {
    this.remoteOverride[player] = packet.actions;
    for (const action of ACTIONS) {
      if (packet.actions[action]) {
        this.remoteLatched[player].add(action);
      }
    }
    if (packet.doubleTapDashDir === -1 || packet.doubleTapDashDir === 1) {
      this.remoteDoubleTap[player] = packet.doubleTapDashDir;
    }
  }

  public setRemoteFighterInput(fighterIndex: number, packet: RemoteInputPacket): void {
    let slot = this.remoteFighters.get(fighterIndex);
    if (!slot) {
      slot = {
        override: null,
        latchedPress: new Set(),
        doubleTap: 0,
        prev: createEmptyState(),
        curr: createEmptyState(),
      };
      this.remoteFighters.set(fighterIndex, slot);
    }
    slot.override = packet.actions;
    for (const action of ACTIONS) {
      if (packet.actions[action]) {
        slot.latchedPress.add(action);
      }
    }
    if (packet.doubleTapDashDir === -1 || packet.doubleTapDashDir === 1) {
      slot.doubleTap = packet.doubleTapDashDir;
    }
    if (fighterIndex === 0 || fighterIndex === 1) {
      this.setRemoteInput(fighterIndex, packet);
    }
  }

  public exportLocalActions(player: 0 | 1): {
    actions: RemoteInputFlags;
    doubleTapDashDir: -1 | 0 | 1;
  } {
    const b = this.bindings[player];
    const actions = {} as RemoteInputFlags;
    const latched = this.latchedLocalPress[player];
    for (const action of ACTIONS) {
      actions[action] =
        this.downKeys.has(b[action]) ||
        this.virtualActions[player].has(action) ||
        latched.has(action);
    }
    latched.clear();
    const dtd = this.exportDoubleTap[player];
    this.exportDoubleTap[player] = 0;
    return { actions, doubleTapDashDir: dtd };
  }

  public handleKeyDown = (e: KeyboardEvent): void => {
    if (
      this.isTextInputElement(e.target) ||
      this.isTextInputElement(typeof document !== 'undefined' ? document.activeElement : null)
    ) {
      return;
    }
    // Prevent browser scrolling on game keys
    if (e.code.startsWith('Arrow') || e.code === 'Space') {
      e.preventDefault();
    }
    if (!this.downKeys.has(e.code)) {
      this.downKeys.add(e.code);
      const now = performance.now();
      let boundMatched = false;
      for (let idx = 0; idx < 2; idx++) {
        const b = this.bindings[idx];
        for (const action of ACTIONS) {
          if (e.code === b[action]) {
            this.latchedLocalPress[idx].add(action);
            boundMatched = true;
          }
        }
        if (e.code === b.left) {
          if (now - this.lastTapTime[idx].left < 230) {
            this.pendingDoubleTap[idx] = -1;
            this.exportDoubleTap[idx] = -1;
          }
          this.lastTapTime[idx].left = now;
        } else if (e.code === b.right) {
          if (now - this.lastTapTime[idx].right < 230) {
            this.pendingDoubleTap[idx] = 1;
            this.exportDoubleTap[idx] = 1;
          }
          this.lastTapTime[idx].right = now;
        }
      }
      if (boundMatched) {
        this.onLocalInputChanged?.();
      }
    }
  };

  public handleKeyUp = (e: KeyboardEvent): void => {
    if (this.downKeys.delete(e.code)) {
      for (let idx = 0; idx < 2; idx++) {
        const b = this.bindings[idx];
        for (const action of ACTIONS) {
          if (e.code === b[action]) {
            this.onLocalInputChanged?.();
            return;
          }
        }
      }
    }
  };

  public clearKeys(): void {
    this.downKeys.clear();
    this.virtualActions[0].clear();
    this.virtualActions[1].clear();
    this.latchedLocalPress[0].clear();
    this.latchedLocalPress[1].clear();
    this.exportDoubleTap = [0, 0];
    this.onLocalInputChanged?.();
  }

  public poll(dt: number): void {
    for (let idx = 0; idx < 2; idx++) {
      const prev = this.prevState[idx];
      const curr = this.currState[idx];
      const b = this.bindings[idx];
      const remote = this.remoteOverride[idx];
      const remoteLatched = this.remoteLatched[idx];

      for (const action of ACTIONS) {
        const isDown = remote
          ? Boolean(remote[action]) || remoteLatched.has(action)
          : this.downKeys.has(b[action]) || this.virtualActions[idx].has(action);
        const wasDown = prev[action];
        curr[action] = isDown;
        curr.justPressed[action] = isDown && !wasDown;
        curr.justReleased[action] = !isDown && wasDown;
        if (isDown) {
          curr.holdDuration[action] = prev.holdDuration[action] + dt;
        } else {
          curr.holdDuration[action] = 0;
        }
      }
      remoteLatched.clear();
      if (remote) {
        curr.doubleTapDashDir = this.remoteDoubleTap[idx];
        this.remoteDoubleTap[idx] = 0;
      } else {
        curr.doubleTapDashDir = this.pendingDoubleTap[idx];
        this.pendingDoubleTap[idx] = 0;
      }

      // Copy current to prev for next frame
      for (const action of ACTIONS) {
        prev[action] = curr[action];
        prev.holdDuration[action] = curr.holdDuration[action];
      }
    }

    for (const slot of this.remoteFighters.values()) {
      const remote = slot.override;
      for (const action of ACTIONS) {
        const isDown = remote ? Boolean(remote[action]) || slot.latchedPress.has(action) : false;
        const wasDown = slot.prev[action];
        slot.curr[action] = isDown;
        slot.curr.justPressed[action] = isDown && !wasDown;
        slot.curr.justReleased[action] = !isDown && wasDown;
        slot.curr.holdDuration[action] = isDown ? slot.prev.holdDuration[action] + dt : 0;
      }
      slot.latchedPress.clear();
      slot.curr.doubleTapDashDir = slot.doubleTap;
      slot.doubleTap = 0;
      for (const action of ACTIONS) {
        slot.prev[action] = slot.curr[action];
        slot.prev.holdDuration[action] = slot.curr.holdDuration[action];
      }
    }
  }

  public getPlayerInput(index: 0 | 1): PlayerInputState {
    return this.currState[index];
  }

  public getRemoteFighterInput(fighterIndex: number): PlayerInputState {
    return this.remoteFighters.get(fighterIndex)?.curr || createEmptyState();
  }
}
