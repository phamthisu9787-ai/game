import type {
  ControlAction,
  NetBattleMetaPacket,
  NetBattleSnapshot,
  NetFighterMeta,
  NetFighterState,
  RemoteInputFlags,
  RemoteInputPacket,
} from '../types';

const CONTROL_ACTION_ORDER: ControlAction[] = [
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

const WIRE_MAGIC_0 = 0x46; // 'F'
const WIRE_MAGIC_1 = 0x52; // 'R'
const WIRE_VERSION = 1;
const KIND_INPUT = 1;
const KIND_SNAPSHOT = 2;

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

/**
 * Packs a RemoteInputPacket into a fixed 9-byte binary frame:
 * [magic0, magic1, version/kind, seq(u32), actionsMask(u16), fighterIdx|dtd|flags(u8)...]
 */
export function encodeInputPacketBinary(packet: RemoteInputPacket): Uint8Array {
  const buf = new ArrayBuffer(10);
  const view = new DataView(buf);
  view.setUint8(0, WIRE_MAGIC_0);
  view.setUint8(1, WIRE_MAGIC_1);
  view.setUint8(2, (WIRE_VERSION << 4) | KIND_INPUT);
  view.setUint32(3, Math.max(0, packet.seq >>> 0), true);

  let mask = 0;
  for (let i = 0; i < CONTROL_ACTION_ORDER.length; i++) {
    if (packet.actions[CONTROL_ACTION_ORDER[i]]) {
      mask |= 1 << i;
    }
  }
  if (packet.isHeartbeat) {
    mask |= 1 << 15;
  }
  view.setUint16(7, mask, true);

  const dtdBits =
    packet.doubleTapDashDir === -1 ? 1 : packet.doubleTapDashDir === 1 ? 2 : 0;
  const fIdx = Math.max(0, Math.min(15, packet.fighterIndex ?? 0));
  view.setUint8(9, (fIdx & 0x0f) | ((dtdBits & 0x03) << 4));
  return new Uint8Array(buf);
}

export function decodeInputPacketBinary(raw: unknown): RemoteInputPacket | null {
  let bytes: Uint8Array | null = null;
  if (raw instanceof Uint8Array) {
    bytes = raw;
  } else if (raw instanceof ArrayBuffer) {
    bytes = new Uint8Array(raw);
  } else if (ArrayBuffer.isView(raw)) {
    bytes = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
  }
  if (!bytes || bytes.byteLength < 10) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint8(0) !== WIRE_MAGIC_0 || view.getUint8(1) !== WIRE_MAGIC_1) {
    return null;
  }
  const vk = view.getUint8(2);
  if ((vk >> 4) !== WIRE_VERSION || (vk & 0x0f) !== KIND_INPUT) return null;

  const seq = view.getUint32(3, true);
  const mask = view.getUint16(7, true);
  const meta = view.getUint8(9);

  const actions = {} as RemoteInputFlags;
  for (let i = 0; i < CONTROL_ACTION_ORDER.length; i++) {
    actions[CONTROL_ACTION_ORDER[i]] = Boolean(mask & (1 << i));
  }
  const isHeartbeat = Boolean(mask & (1 << 15));
  const fIdx = meta & 0x0f;
  const dtdBits = (meta >> 4) & 0x03;
  const doubleTapDashDir: -1 | 0 | 1 = dtdBits === 1 ? -1 : dtdBits === 2 ? 1 : 0;

  return {
    seq,
    actions,
    doubleTapDashDir,
    fighterIndex: fIdx,
    isHeartbeat,
  };
}

/**
 * Strips heavy/static metadata fields out of a NetFighterState for high-frequency wire snapshots.
 * Those fields are synced via low-frequency/event-driven `battle:meta` packets instead.
 */
export function stripFighterForStateDelta(nf: NetFighterState): NetFighterState {
  const out: NetFighterState = {
    index: nf.index,
    team: nf.team,
    id: nf.id,
    playerName: nf.playerName,
    x: nf.x,
    y: nf.y,
    vx: nf.vx,
    vy: nf.vy,
    facing: nf.facing,
    grounded: nf.grounded,
    hp: nf.hp,
    maxHp: nf.maxHp,
    delayedHp: nf.delayedHp,
    rage: nf.rage,
    isRageActive: nf.isRageActive,
    rageRemaining: nf.rageRemaining,
    animState: nf.animState,
    animTime: nf.animTime,
    actionLockTimer: nf.actionLockTimer,
    hitFlashTimer: nf.hitFlashTimer,
    squashX: nf.squashX,
    squashY: nf.squashY,
    attackStep: nf.attackStep,
    skillCooldowns: nf.skillCooldowns,
    dashCooldown: nf.dashCooldown,
    comboCount: nf.comboCount,
    comboMultiplier: nf.comboMultiplier,
  };
  if (nf.isDowned) out.isDowned = true;
  if (nf.downedTimer) out.downedTimer = nf.downedTimer;
  if (nf.reviveProgress) out.reviveProgress = nf.reviveProgress;
  if (nf.bossPhase && nf.bossPhase !== 1) out.bossPhase = nf.bossPhase;
  if (nf.isEnraged) out.isEnraged = true;
  if (nf.activeHitbox?.active) out.activeHitbox = nf.activeHitbox;
  if (nf.isBlocking) out.isBlocking = true;
  if (nf.invulnTimer) out.invulnTimer = nf.invulnTimer;
  if (nf.stunTimer) out.stunTimer = nf.stunTimer;
  if (nf.rootTimer) out.rootTimer = nf.rootTimer;
  if (nf.slowTimer) out.slowTimer = nf.slowTimer;
  if (nf.burnTimer) out.burnTimer = nf.burnTimer;
  if (nf.poisonTimer) out.poisonTimer = nf.poisonTimer;
  if (nf.sleepTimer) out.sleepTimer = nf.sleepTimer;
  if (nf.sleepNoHeal) out.sleepNoHeal = true;
  if (nf.freezeTimer) out.freezeTimer = nf.freezeTimer;
  if (nf.timeStopTimer) out.timeStopTimer = nf.timeStopTimer;
  if (nf.tankerTimer) out.tankerTimer = nf.tankerTimer;
  if (nf.reflectTimer) out.reflectTimer = nf.reflectTimer;
  if (nf.parryTimer) out.parryTimer = nf.parryTimer;
  if (nf.invisTimer) out.invisTimer = nf.invisTimer;
  if (nf.infinityTimer) out.infinityTimer = nf.infinityTimer;
  if (nf.sukunaCounterTimer) out.sukunaCounterTimer = nf.sukunaCounterTimer;
  if (nf.sukunaBarrageKind) out.sukunaBarrageKind = nf.sukunaBarrageKind;
  if (nf.megumiShadowTimer) out.megumiShadowTimer = nf.megumiShadowTimer;
  if (nf.attachedVineId) out.attachedVineId = nf.attachedVineId;
  if (nf.vineAngle) out.vineAngle = nf.vineAngle;
  if (nf.vineAngularVel) out.vineAngularVel = nf.vineAngularVel;
  if (nf.wallClingSide) out.wallClingSide = nf.wallClingSide;
  if (nf.wallStamina !== undefined && nf.wallStamina !== 1) out.wallStamina = nf.wallStamina;
  if (nf.wallCooldown) out.wallCooldown = nf.wallCooldown;
  if (nf.lmsTimer) out.lmsTimer = nf.lmsTimer;
  if (nf.chiliTimer) out.chiliTimer = nf.chiliTimer;
  if (nf.rollingTimer) out.rollingTimer = nf.rollingTimer;
  if (nf.milkCharge) out.milkCharge = nf.milkCharge;
  if (nf.antiHealTimer) out.antiHealTimer = nf.antiHealTimer;
  if (nf.antiHealFactor) out.antiHealFactor = nf.antiHealFactor;
  if (nf.bossWeakenTimer) out.bossWeakenTimer = nf.bossWeakenTimer;
  if (nf.bossSlayerTimer) out.bossSlayerTimer = nf.bossSlayerTimer;
  if (nf.bananaBodyMissing) out.bananaBodyMissing = true;
  if (nf.bananaBowTimer) out.bananaBowTimer = nf.bananaBowTimer;
  if (nf.bananaBallTimer) out.bananaBallTimer = nf.bananaBallTimer;
  if (nf.greenBananaTimer) out.greenBananaTimer = nf.greenBananaTimer;
  if (nf.bananaBunchActive) out.bananaBunchActive = true;
  if (nf.bananaBunchDepleted) out.bananaBunchDepleted = true;
  if (nf.bananaPeelArmorTimer) out.bananaPeelArmorTimer = nf.bananaPeelArmorTimer;
  if (nf.binhAnalyzeHits) out.binhAnalyzeHits = nf.binhAnalyzeHits;
  if (nf.binhReflectedSkillName) out.binhReflectedSkillName = nf.binhReflectedSkillName;
  if (nf.flyTimer) out.flyTimer = nf.flyTimer;
  if (nf.hanaHealAuraTimer) out.hanaHealAuraTimer = nf.hanaHealAuraTimer;
  if (nf.kashimoOrbTimer) {
    out.kashimoOrbTimer = nf.kashimoOrbTimer;
    out.kashimoOrbTargetX = nf.kashimoOrbTargetX;
    out.kashimoOrbTargetY = nf.kashimoOrbTargetY;
  }
  if (nf.kashimoStormTimer) out.kashimoStormTimer = nf.kashimoStormTimer;
  if (nf.ryuHeat) out.ryuHeat = nf.ryuHeat;
  if (nf.ryuOverheated) out.ryuOverheated = true;
  if (nf.ryuCombTimer) out.ryuCombTimer = nf.ryuCombTimer;
  if (nf.ryuNicePoseTimer) out.ryuNicePoseTimer = nf.ryuNicePoseTimer;
  if (nf.ryuGraniteChargeTimer) out.ryuGraniteChargeTimer = nf.ryuGraniteChargeTimer;
  if (nf.ryuUnsatisfiedTimer) out.ryuUnsatisfiedTimer = nf.ryuUnsatisfiedTimer;
  if (nf.ryuRageBeamTimer) out.ryuRageBeamTimer = nf.ryuRageBeamTimer;
  if (nf.hakariShutterTimer) out.hakariShutterTimer = nf.hakariShutterTimer;
  if (nf.hakariClampTimer) out.hakariClampTimer = nf.hakariClampTimer;
  if (nf.hakariClampBehindDir) out.hakariClampBehindDir = nf.hakariClampBehindDir;
  if (nf.hakariPunchFxTimer) out.hakariPunchFxTimer = nf.hakariPunchFxTimer;
  if (nf.hakariKickTimer) out.hakariKickTimer = nf.hakariKickTimer;
  if (nf.hakariJackpotTimer) out.hakariJackpotTimer = nf.hakariJackpotTimer;
  if (nf.luffyGear4Timer) out.luffyGear4Timer = nf.luffyGear4Timer;
  if (nf.luffyStretchTimer) out.luffyStretchTimer = nf.luffyStretchTimer;
  if (nf.luffyStretchTargetX !== undefined) out.luffyStretchTargetX = nf.luffyStretchTargetX;
  if (nf.luffyStretchTargetY !== undefined) out.luffyStretchTargetY = nf.luffyStretchTargetY;
  if (nf.luffyGatlingTimer) out.luffyGatlingTimer = nf.luffyGatlingTimer;
  if (nf.luffyBoltCatchTimer) out.luffyBoltCatchTimer = nf.luffyBoltCatchTimer;
  if (nf.luffyGiantPunchTimer) out.luffyGiantPunchTimer = nf.luffyGiantPunchTimer;
  if (nf.luffyWallSlamTimer) out.luffyWallSlamTimer = nf.luffyWallSlamTimer;
  if (nf.aceEnteiTimer) out.aceEnteiTimer = nf.aceEnteiTimer;
  if (nf.aceComboTimer) out.aceComboTimer = nf.aceComboTimer;
  if (nf.aceBreathTimer) out.aceBreathTimer = nf.aceBreathTimer;
  if (nf.burstUsedThisRound) out.burstUsedThisRound = true;
  if (nf.burstFxTimer) out.burstFxTimer = nf.burstFxTimer;
  if (nf.jbSlashTimer) out.jbSlashTimer = nf.jbSlashTimer;
  if (nf.jbSlamTimer) out.jbSlamTimer = nf.jbSlamTimer;
  if (nf.jbVineTimer) {
    out.jbVineTimer = nf.jbVineTimer;
    out.jbVineTargetX = nf.jbVineTargetX;
    out.jbVineTargetY = nf.jbVineTargetY;
  }
  if (nf.jbTreeTimer) out.jbTreeTimer = nf.jbTreeTimer;
  if (nf.jbCounterTimer) out.jbCounterTimer = nf.jbCounterTimer;
  if (nf.spiderWebTrapTimer) out.spiderWebTrapTimer = nf.spiderWebTrapTimer;
  if (nf.spiderWallPinTimer) out.spiderWallPinTimer = nf.spiderWallPinTimer;
  if (nf.spiderSwingTimer) {
    out.spiderSwingTimer = nf.spiderSwingTimer;
    out.spiderSwingAnchorX = nf.spiderSwingAnchorX;
    out.spiderSwingAnchorY = nf.spiderSwingAnchorY;
  }
  if (nf.spiderBarrageTimer) out.spiderBarrageTimer = nf.spiderBarrageTimer;
  if (nf.spiderBuffTimer) out.spiderBuffTimer = nf.spiderBuffTimer;
  if (nf.spiderMaxTimer) out.spiderMaxTimer = nf.spiderMaxTimer;
  if (nf.strangeIllusion) out.strangeIllusion = nf.strangeIllusion;
  if (nf.activeBeam) out.activeBeam = nf.activeBeam;
  if (nf.copiedSkillName) out.copiedSkillName = nf.copiedSkillName;
  if (nf.copyLockedThisRound) out.copyLockedThisRound = true;
  if (nf.juggleHitsTaken) out.juggleHitsTaken = nf.juggleHitsTaken;
  if (nf.jumpsUsed) out.jumpsUsed = nf.jumpsUsed;
  if (nf.dashTimer) out.dashTimer = nf.dashTimer;
  if (nf.dropThroughTimer) out.dropThroughTimer = nf.dropThroughTimer;
  return out;
}

export function extractFighterMeta(nf: NetFighterState): NetFighterMeta {
  const meta: NetFighterMeta = {
    index: nf.index,
    roundsWon: nf.roundsWon ?? 0,
    damageDealt: nf.damageDealt ?? 0,
    maxCombo: nf.maxCombo ?? 0,
    critsLanded: nf.critsLanded ?? 0,
    kills: nf.kills ?? 0,
    skillsUsed: nf.skillsUsed ?? 0,
  };
  if (nf.playerName !== undefined) meta.playerName = nf.playerName;
  if (nf.skinId !== undefined) meta.skinId = nf.skinId;
  if (nf.modelSwapId !== undefined) meta.modelSwapId = nf.modelSwapId;
  if (nf.skillMaxCooldowns) meta.skillMaxCooldowns = nf.skillMaxCooldowns;
  if (nf.copyReadySkills && nf.copyReadySkills.length > 0) meta.copyReadySkills = nf.copyReadySkills;
  if (nf.adaptedSkillNames && nf.adaptedSkillNames.length > 0) {
    meta.adaptedSkillNames = nf.adaptedSkillNames;
  }
  if (nf.buffs && nf.buffs.length > 0) meta.buffs = nf.buffs;
  return meta;
}

export function encodeSnapshotMetaPacket(snap: NetBattleSnapshot): NetBattleMetaPacket {
  return {
    tick: snap.tick,
    fighters: snap.fighters.map(extractFighterMeta),
  };
}

/**
 * Compact binary snapshot envelope:
 * [magic0, magic1, version|kind, tick(u32), flags(u8), globalTime(f32), timeRemaining(f32),
 *  fighterCount(u8), ackSeqs(i32 * fighterCount), compactJsonUtf8Bytes...]
 * Fixed numeric header allows instant sequence/ack inspection before decoding tail JSON.
 * Falls back cleanly to plain JSON snapshots on older listeners.
 */
export function encodeSnapshotBinary(snap: NetBattleSnapshot): Uint8Array {
  const stripped: NetBattleSnapshot = {
    ...snap,
    fighters: snap.fighters.map(stripFighterForStateDelta),
  };
  // Use shorter wire representation by stripping header fields already in binary prefix
  const tailPayload: Record<string, unknown> = {
    ri: stripped.roundIntroTimer,
    re: stripped.roundEndTimer,
    cr: stripped.currentRound,
    tr: stripped.totalRounds,
    w: stripped.weather,
    f: stripped.fighters,
  };
  if (stripped.rageCutin) tailPayload.rc = stripped.rageCutin;
  if (stripped.projectiles.length > 0) tailPayload.p = stripped.projectiles;
  if (stripped.zones.length > 0) tailPayload.z = stripped.zones;
  if (stripped.minions.length > 0) tailPayload.m = stripped.minions;
  if (stripped.brokenPlatforms && stripped.brokenPlatforms.some((t) => t > 0)) {
    tailPayload.bp = stripped.brokenPlatforms;
  }
  if (stripped.vineAngles && stripped.vineAngles.length > 0) {
    tailPayload.va = stripped.vineAngles;
  }
  if (stripped.raidTelegraphs && stripped.raidTelegraphs.length > 0) {
    tailPayload.rt = stripped.raidTelegraphs;
  }
  if (stripped.raidPillars && stripped.raidPillars.length > 0) {
    tailPayload.rp = stripped.raidPillars;
  }
  if (stripped.raidState) tailPayload.rs = stripped.raidState;
  if (stripped.towerFloor !== undefined) tailPayload.tf = stripped.towerFloor;
  if (stripped.towerSpawnedCount !== undefined) tailPayload.ts = stripped.towerSpawnedCount;
  if (stripped.towerTotalMonsters !== undefined) tailPayload.tt = stripped.towerTotalMonsters;
  if (stripped.towerDefeatedCount !== undefined) tailPayload.td = stripped.towerDefeatedCount;
  if (stripped.events.length > 0) tailPayload.ev = stripped.events;

  const tailBytes = textEncoder.encode(JSON.stringify(tailPayload));
  const ackSeqs = stripped.ackSeqs ?? [];
  const fCount = Math.min(255, ackSeqs.length);
  const headerLen = 17 + fCount * 4;
  const out = new Uint8Array(headerLen + tailBytes.byteLength);
  const view = new DataView(out.buffer);
  view.setUint8(0, WIRE_MAGIC_0);
  view.setUint8(1, WIRE_MAGIC_1);
  view.setUint8(2, (WIRE_VERSION << 4) | KIND_SNAPSHOT);
  view.setUint32(3, Math.max(0, stripped.tick >>> 0), true);
  view.setUint8(7, stripped.isMatchOver ? 1 : 0);
  view.setFloat32(8, stripped.globalTime, true);
  view.setFloat32(12, stripped.timeRemaining, true);
  view.setUint8(16, fCount);
  for (let i = 0; i < fCount; i++) {
    view.setInt32(17 + i * 4, Math.floor(ackSeqs[i] ?? -1), true);
  }
  out.set(tailBytes, headerLen);
  return out;
}

export function decodeSnapshotBinary(raw: unknown): NetBattleSnapshot | null {
  if (raw && typeof raw === 'object' && !(raw instanceof Uint8Array) && !(raw instanceof ArrayBuffer) && !ArrayBuffer.isView(raw)) {
    // Plain JSON fallback
    const maybe = raw as NetBattleSnapshot;
    return typeof maybe.tick === 'number' && Array.isArray(maybe.fighters) ? maybe : null;
  }
  let bytes: Uint8Array | null = null;
  if (raw instanceof Uint8Array) {
    bytes = raw;
  } else if (raw instanceof ArrayBuffer) {
    bytes = new Uint8Array(raw);
  } else if (ArrayBuffer.isView(raw)) {
    bytes = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
  }
  if (!bytes || bytes.byteLength < 17) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint8(0) !== WIRE_MAGIC_0 || view.getUint8(1) !== WIRE_MAGIC_1) return null;
  const vk = view.getUint8(2);
  if ((vk >> 4) !== WIRE_VERSION || (vk & 0x0f) !== KIND_SNAPSHOT) return null;

  const tick = view.getUint32(3, true);
  const isMatchOver = Boolean(view.getUint8(7) & 1);
  const globalTime = view.getFloat32(8, true);
  const timeRemaining = view.getFloat32(12, true);
  const fCount = view.getUint8(16);
  const headerLen = 17 + fCount * 4;
  if (bytes.byteLength < headerLen) return null;

  const ackSeqs: number[] = [];
  for (let i = 0; i < fCount; i++) {
    ackSeqs.push(view.getInt32(17 + i * 4, true));
  }
  try {
    const tailText = textDecoder.decode(bytes.subarray(headerLen));
    const t = JSON.parse(tailText) as Record<string, unknown>;
    return {
      tick,
      globalTime,
      timeRemaining,
      isMatchOver,
      ackSeqs,
      roundIntroTimer: Number(t.ri ?? 0),
      roundEndTimer: Number(t.re ?? 0),
      currentRound: Number(t.cr ?? 1),
      totalRounds: Number(t.tr ?? 3),
      weather: (t.w as NetBattleSnapshot['weather']) ?? 'sunny',
      rageCutin: (t.rc as NetBattleSnapshot['rageCutin']) ?? null,
      fighters: Array.isArray(t.f) ? (t.f as NetFighterState[]) : [],
      projectiles: Array.isArray(t.p) ? (t.p as NetBattleSnapshot['projectiles']) : [],
      zones: Array.isArray(t.z) ? (t.z as NetBattleSnapshot['zones']) : [],
      minions: Array.isArray(t.m) ? (t.m as NetBattleSnapshot['minions']) : [],
      brokenPlatforms: Array.isArray(t.bp) ? (t.bp as number[]) : [],
      vineAngles: Array.isArray(t.va) ? (t.va as number[]) : undefined,
      raidTelegraphs: Array.isArray(t.rt) ? (t.rt as NetBattleSnapshot['raidTelegraphs']) : undefined,
      raidPillars: Array.isArray(t.rp) ? (t.rp as NetBattleSnapshot['raidPillars']) : undefined,
      raidState: (t.rs as NetBattleSnapshot['raidState']) ?? undefined,
      towerFloor: typeof t.tf === 'number' ? t.tf : undefined,
      towerSpawnedCount: typeof t.ts === 'number' ? t.ts : undefined,
      towerTotalMonsters: typeof t.tt === 'number' ? t.tt : undefined,
      towerDefeatedCount: typeof t.td === 'number' ? t.td : undefined,
      events: Array.isArray(t.ev) ? (t.ev as NetBattleSnapshot['events']) : [],
    };
  } catch {
    return null;
  }
}

export function peekSnapshotTick(raw: unknown): number | null {
  let bytes: Uint8Array | null = null;
  if (raw instanceof Uint8Array) bytes = raw;
  else if (raw instanceof ArrayBuffer) bytes = new Uint8Array(raw);
  else if (ArrayBuffer.isView(raw)) {
    bytes = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
  }
  if (!bytes || bytes.byteLength < 7) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint8(0) !== WIRE_MAGIC_0 || view.getUint8(1) !== WIRE_MAGIC_1) return null;
  return view.getUint32(3, true);
}
