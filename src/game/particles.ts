import { ElementType, GraphicsQuality, NetCombatEvent } from './types';

type OmitSeq<T> = T extends unknown ? Omit<T, 'seq'> : never;
export type PoolCombatEvent = OmitSeq<NetCombatEvent>;

export interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  gravity: number;
  shape: 'circle' | 'spark' | 'ring' | 'shard' | 'smoke' | 'slash';
  angle: number;
  spin: number;
}

export interface FloatingText {
  active: boolean;
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  scale: number;
  life: number;
  maxLife: number;
  isCrit: boolean;
}

export interface Projectile {
  active: boolean;
  id: string;
  ownerIndex: number;
  skillId: string;
  element: ElementType;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  knockbackX: number;
  knockbackY: number;
  life: number;
  maxLife: number;
  color: string;
  kind:
    | 'air_cannon'
    | 'milk_shot'
    | 'fireball'
    | 'ice_lance'
    | 'lightning_bolt'
    | 'holy_orb'
    | 'bomb'
    | 'missile'
    | 'sword_wave'
    | 'pan_boomerang'
    | 'money_bill'
    | 'dora_portal_blast'
    | 'chain_hook'
    | 'safe_drop'
    | 'tnt_minecart'
    | 'diamond_sword'
    | 'gojo_red'
    | 'gojo_purple'
    | 'volcano_magma'
    | 'sukuna_fireball'
    | 'megumi_rabbit'
    | 'megumi_toad'
    | 'megumi_nue'
    | 'megumi_elephant'
    | 'megumi_serpent'
    | 'megumi_ox'
    | 'food_proj'
    | 'fart_cloud'
    | 'goat_kid'
    | 'mouth_wave'
    | 'banana_proj'
    | 'banana_splat'
    | 'shockwave'
    | 'binh_sleep_wave'
    | 'ice_spike'
    | 'ice_meteor'
    | 'electric_tiger'
    | 'electric_fire'
    | 'tanjiro_water_dragon'
    | 'tanjiro_fire_dragon'
    | 'chou_crescent'
    | 'chou_mini_moon'
    | 'goku_kameha'
    | 'goku_platform'
    | 'ryu_granite_beam'
    | 'hakari_steel_ball'
    | 'spider_web_shot'
    | 'spider_barrage_web';
  gravity: number;
  bounces: number;
  piercing: boolean;
  hitTargets: number; // bitmask: 1=p1, 2=p2
  returning?: boolean;
  angle: number;
  stunDuration?: number;
  slowDuration?: number;
  burnDuration?: number;
  poisonDuration?: number;
  freezeDuration?: number;
  postFreezeSlowDuration?: number;
  sleepDuration?: number;
  sleepNoHeal?: boolean;
  antiHealDuration?: number;
  antiHealFactor?: number;
  bossWeakenDuration?: number;
  pullToOwner?: boolean;
  grabThrow?: boolean;
  homing?: boolean;
  originX?: number;
  guardBreak?: boolean;
  explodeRadius?: number;
  forceCrit?: boolean;
  reflectCount?: number;
  breaksPlatforms?: boolean;
  sweepsEntities?: boolean;
  castId?: number;
  hitMinionIds?: string[];
  tigerFireTick?: number;
  wavePhase?: number;
  waveAmp?: number;
  baseY?: number;
  miniMoonCount?: number;
  traveledDist?: number;
  maxDistance?: number;
  closeKnockbackDist?: number;
}

export interface GroundZone {
  id: string;
  ownerIndex: number;
  kind:
    | 'puddle'
    | 'ice_patch'
    | 'grass_trap'
    | 'heal_zone'
    | 'gravity_field'
    | 'black_hole'
    | 'mine'
    | 'soup_pot'
    | 'blizzard_zone'
    | 'lightning_warn'
    | 'delayed_bomb'
    | 'steve_block'
    | 'gojo_blue'
    | 'banana_peel'
    | 'jacob_ladder'
    | 'hana_heal_aura'
    | 'lightning_bolt_strike'
    | 'uraume_frost_mist'
    | 'boss_blessing_orb';
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
  tickTimer: number;
  damagePerTick: number;
  color: string;
  triggered?: boolean;
  hitTargets?: number;
  castId?: number;
  guardBreak?: boolean;
  isUltimate?: boolean;
  followOwner?: boolean;
  vx?: number;
  freezeDuration?: number;
  postFreezeSlowDuration?: number;
  healPerSec?: number;
  healTextAccum?: number;
  hitMinionIds?: string[];
}

export interface BloodStain {
  active: boolean;
  x: number;
  y: number;
  rx: number;
  ry: number;
  life: number;
  maxLife: number;
}

export interface MinionEntity {
  id: string;
  ownerIndex: number;
  kind: 'shadow_clone' | 'soldier';
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  damage: number;
  life: number;
  attackCooldown: number;
  facing: 1 | -1;
  color: string;
  grounded?: boolean;
  castId?: number;
  weight?: number;
  stunTimer?: number;
  rootTimer?: number;
  slowTimer?: number;
  burnTimer?: number;
  burnDps?: number;
  freezeTimer?: number;
  freezeEndSlowDuration?: number;
  timeStopTimer?: number;
  hitFlashTimer?: number;
  invulnTimer?: number;
  squashX?: number;
  squashY?: number;
}

export class ParticlePool {
  public particles: Particle[];
  public floatingTexts: FloatingText[];
  public projectiles: Projectile[];
  public bloodStains: BloodStain[];
  private maxParticles: number;
  private particleCursor = 0;
  public activeParticleCount = 0;
  public activeTextCount = 0;
  public activeStainCount = 0;
  public onEvent?: (ev: PoolCombatEvent) => void;

  constructor(maxParticles = 320) {
    this.maxParticles = maxParticles;
    this.particles = Array.from({ length: maxParticles }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      size: 4,
      color: '#fff',
      alpha: 1,
      life: 0,
      maxLife: 1,
      gravity: 0,
      shape: 'circle',
      angle: 0,
      spin: 0,
    }));

    this.floatingTexts = Array.from({ length: 64 }, () => ({
      active: false,
      x: 0,
      y: 0,
      vy: -60,
      text: '',
      color: '#fff',
      scale: 1,
      life: 0,
      maxLife: 0.85,
      isCrit: false,
    }));

    this.projectiles = Array.from({ length: 80 }, () => ({
      active: false,
      id: '',
      ownerIndex: 0,
      skillId: '',
      element: 'physical',
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 12,
      damage: 0,
      knockbackX: 0,
      knockbackY: 0,
      life: 0,
      maxLife: 1,
      color: '#fff',
      kind: 'air_cannon',
      gravity: 0,
      bounces: 0,
      piercing: false,
      hitTargets: 0,
      angle: 0,
    }));

    this.bloodStains = Array.from({ length: 36 }, () => ({
      active: false,
      x: 0,
      y: 0,
      rx: 14,
      ry: 4,
      life: 0,
      maxLife: 4.5,
    }));
  }

  public clearAll(): void {
    for (const p of this.particles) p.active = false;
    for (const t of this.floatingTexts) t.active = false;
    for (const pr of this.projectiles) pr.active = false;
    for (const bs of this.bloodStains) bs.active = false;
    this.activeParticleCount = 0;
    this.activeTextCount = 0;
    this.activeStainCount = 0;
    this.particleCursor = 0;
  }

  public spawnParticle(
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    color: string,
    maxLife: number,
    shape: Particle['shape'] = 'circle',
    gravity = 0,
    angle = 0,
    spin = 0
  ): void {
    if (this.activeParticleCount >= this.maxParticles) return;
    for (let n = 0; n < this.maxParticles; n++) {
      const idx = (this.particleCursor + n) % this.maxParticles;
      const p = this.particles[idx];
      if (!p.active) {
        p.active = true;
        p.x = x;
        p.y = y;
        p.vx = vx;
        p.vy = vy;
        p.size = size;
        p.color = color;
        p.alpha = 1;
        p.life = maxLife;
        p.maxLife = maxLife;
        p.gravity = gravity;
        p.shape = shape;
        p.angle = angle;
        p.spin = spin;
        this.activeParticleCount++;
        this.particleCursor = (idx + 1) % this.maxParticles;
        return;
      }
    }
  }

  public spawnBurst(
    x: number,
    y: number,
    count: number,
    color: string,
    speedMin: number,
    speedMax: number,
    sizeMin: number,
    sizeMax: number,
    life: number,
    quality: GraphicsQuality,
    shape: Particle['shape'] = 'spark',
    gravity = 260,
    emitNet = true
  ): void {
    if (emitNet && this.onEvent) {
      this.onEvent({ kind: 'burst', x, y, count, color, speedMin, speedMax, sizeMin, sizeMax, life, shape, gravity });
    }
    if (quality === 'potato') return;
    if (quality === 'low') {
      const totalLow = Math.min(2, Math.max(1, Math.round(count * 0.12)));
      for (let i = 0; i < totalLow; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = speedMin + Math.random() * (speedMax - speedMin);
        const sz = sizeMin + Math.random() * (sizeMax - sizeMin);
        this.spawnParticle(
          x,
          y,
          Math.cos(a) * spd,
          Math.sin(a) * spd,
          sz,
          color,
          life * 0.6,
          shape === 'smoke' ? 'circle' : shape,
          gravity,
          a,
          0
        );
      }
      return;
    }
    const mult = quality === 'medium' ? 0.5 : 1;
    const loadThrottle = this.activeParticleCount > this.maxParticles * 0.72 ? 0.45 : 1;
    const total = Math.max(1, Math.round(count * mult * loadThrottle));
    for (let i = 0; i < total; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = speedMin + Math.random() * (speedMax - speedMin);
      const sz = sizeMin + Math.random() * (sizeMax - sizeMin);
      this.spawnParticle(
        x,
        y,
        Math.cos(a) * spd,
        Math.sin(a) * spd,
        sz,
        color,
        life * (0.7 + Math.random() * 0.5),
        shape,
        gravity,
        a,
        (Math.random() - 0.5) * 10
      );
    }
  }

  public spawnHitEffect(x: number, y: number, color: string, isCrit: boolean, quality: GraphicsQuality, emitNet = true): void {
    if (emitNet && this.onEvent) {
      this.onEvent({ kind: 'hit', x, y, color, isCrit });
    }
    if (quality === 'potato') return;
    if (quality === 'low') {
      // Minimal single spark on hit for Low quality
      this.spawnBurst(x, y, isCrit ? 6 : 3, color, 120, isCrit ? 320 : 220, 2.5, 4.5, 0.2, quality, 'spark', 140, false);
      return;
    }
    // Expanding shock ring
    this.spawnParticle(x, y, 0, 0, isCrit ? 62 : 40, color, 0.24, 'ring', 0, 0, 0);
    // Impact sparks
    this.spawnBurst(x, y, isCrit ? 18 : 10, color, 140, isCrit ? 520 : 340, 3, 7, 0.36, quality, 'spark', 180, false);
  }

  public spawnBloodStain(x: number, y: number, rx: number, ry: number, maxLife = 4.6): void {
    let oldestIdx = 0;
    let oldestRatio = 2;
    for (let i = 0; i < this.bloodStains.length; i++) {
      const bs = this.bloodStains[i];
      if (!bs.active) {
        bs.active = true;
        bs.x = x;
        bs.y = y;
        bs.rx = rx;
        bs.ry = ry;
        bs.life = maxLife;
        bs.maxLife = maxLife;
        this.activeStainCount++;
        return;
      }
      const r = bs.life / Math.max(0.1, bs.maxLife);
      if (r < oldestRatio) {
        oldestRatio = r;
        oldestIdx = i;
      }
    }
    const target = this.bloodStains[oldestIdx];
    target.active = true;
    target.x = x;
    target.y = y;
    target.rx = rx;
    target.ry = ry;
    target.life = maxLife;
    target.maxLife = maxLife;
  }

  public spawnBloodEffect(
    x: number,
    y: number,
    dirX: number,
    intensity: number,
    isFatal: boolean,
    quality: GraphicsQuality,
    groundY: number,
    emitNet = true
  ): void {
    if (emitNet && this.onEvent) {
      this.onEvent({ kind: 'blood', x, y, dirX, intensity, isFatal, groundY });
    }
    if (quality === 'potato' || quality === 'low') return;
    const mult = quality === 'medium' ? 0.5 : 1.0;
    const baseCount = isFatal ? 26 : Math.round(12 * intensity);
    const total = Math.max(3, Math.round(baseCount * mult));
    const shades = ['#DC2626', '#B91C1C', '#991B1B', '#EF4444', '#7F1D1D'];
    const dir = dirX >= 0 ? 1 : -1;

    // Directional crimson blood spray
    for (let i = 0; i < total; i++) {
      const sprayBias = Math.random() < 0.72 ? dir : -dir;
      const vx = sprayBias * (85 + Math.random() * (isFatal ? 390 : 250) * intensity);
      const vy = -70 - Math.random() * (isFatal ? 340 : 220);
      const sz = (2.4 + Math.random() * (isFatal ? 5.2 : 3.8)) * Math.min(1.4, intensity);
      const color = shades[i % shades.length];
      const shape = i % 3 === 0 ? 'spark' : 'circle';
      this.spawnParticle(
        x + (Math.random() - 0.5) * 16,
        y + (Math.random() - 0.5) * 20,
        vx,
        vy,
        sz,
        color,
        0.38 + Math.random() * 0.34,
        shape,
        840,
        0,
        (Math.random() - 0.5) * 8
      );
    }

    // Fine blood mist burst (High only)
    if (quality === 'high') {
      this.spawnParticle(x, y, 0, 0, isFatal ? 46 : 26 * intensity, 'rgba(220, 38, 38, 0.75)', 0.22, 'ring', 0, 0, 0);
    }

    // Floor blood splatter decal(s)
    if (y >= groundY - 140) {
      const rx = (isFatal ? 30 : 14 + Math.random() * 10) * Math.min(1.35, intensity);
      const ry = Math.max(3.5, rx * 0.26);
      this.spawnBloodStain(x + dir * (10 + Math.random() * 24), groundY + 1, rx, ry, isFatal ? 6.5 : 4.5);
      if (isFatal && quality === 'high') {
        this.spawnBloodStain(x - dir * 18, groundY + 2, rx * 0.75, ry * 0.8, 6.5);
      }
    }
  }

  public spawnExplosion(x: number, y: number, radius: number, color: string, quality: GraphicsQuality, emitNet = true): void {
    if (emitNet && this.onEvent) {
      this.onEvent({ kind: 'explosion', x, y, radius, color });
    }
    if (quality === 'potato') return;
    this.spawnParticle(x, y, 0, 0, radius * 1.15, color, 0.34, 'ring', 0, 0, 0);
    if (quality === 'low') return;
    this.spawnBurst(x, y, 24, color, 160, 560, 5, 13, 0.48, quality, 'circle', 120, false);
    this.spawnBurst(x, y, 14, '#FEF08A', 200, 620, 3, 8, 0.35, quality, 'spark', 80, false);
    if (quality === 'high') {
      this.spawnBurst(x, y, 10, '#475569', 40, 180, 12, 24, 0.65, quality, 'smoke', -60, false);
    }
  }

  public spawnSlashTrail(
    x: number,
    y: number,
    angle: number,
    size: number,
    color: string,
    emitNet = true,
    quality?: GraphicsQuality
  ): void {
    if (emitNet && this.onEvent) {
      this.onEvent({ kind: 'slash', x, y, angle, size, color });
    }
    if (quality === 'potato' || quality === 'low') return;
    this.spawnParticle(x, y, 0, 0, size, color, 0.22, 'slash', 0, angle, 0);
  }

  public spawnFloatingText(
    x: number,
    y: number,
    text: string,
    color: string,
    isCrit = false,
    scale = 1,
    emitNet = true
  ): void {
    if (emitNet && this.onEvent) {
      this.onEvent({ kind: 'text', x, y, text, color, isCrit, scale });
    }
    for (let i = 0; i < this.floatingTexts.length; i++) {
      const t = this.floatingTexts[i];
      if (!t.active) {
        t.active = true;
        t.x = x + (Math.random() - 0.5) * 24;
        t.y = y;
        t.vy = isCrit ? -95 : -68;
        t.text = text;
        t.color = color;
        t.scale = isCrit ? scale * 1.35 : scale;
        t.life = isCrit ? 0.95 : 0.78;
        t.maxLife = t.life;
        t.isCrit = isCrit;
        this.activeTextCount++;
        return;
      }
    }
  }

  public spawnProjectile(cfg: Omit<Projectile, 'active' | 'hitTargets'>): Projectile | null {
    for (let i = 0; i < this.projectiles.length; i++) {
      const pr = this.projectiles[i];
      if (!pr.active) {
        pr.returning = false;
        pr.stunDuration = undefined;
        pr.slowDuration = undefined;
        pr.burnDuration = undefined;
        pr.poisonDuration = undefined;
        pr.freezeDuration = undefined;
        pr.postFreezeSlowDuration = undefined;
        pr.sleepDuration = undefined;
        pr.sleepNoHeal = false;
        pr.antiHealDuration = undefined;
        pr.antiHealFactor = undefined;
        pr.bossWeakenDuration = undefined;
        pr.pullToOwner = false;
        pr.grabThrow = false;
        pr.homing = false;
        pr.originX = undefined;
        pr.guardBreak = false;
        pr.explodeRadius = undefined;
        pr.forceCrit = false;
        pr.reflectCount = 0;
        pr.breaksPlatforms = false;
        pr.sweepsEntities = false;
        pr.castId = undefined;
        pr.hitMinionIds = undefined;
        pr.tigerFireTick = undefined;
        Object.assign(pr, cfg);
        pr.active = true;
        pr.hitTargets = 0;
        return pr;
      }
    }
    return null;
  }

  public update(dt: number): void {
    if (this.activeParticleCount > 0) {
      for (let i = 0; i < this.maxParticles; i++) {
        const p = this.particles[i];
        if (!p.active) continue;
        p.life -= dt;
        if (p.life <= 0) {
          p.active = false;
          this.activeParticleCount = Math.max(0, this.activeParticleCount - 1);
          continue;
        }
        p.vy += p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.angle += p.spin * dt;
        p.alpha = Math.max(0, p.life / p.maxLife);
      }
    }

    if (this.activeTextCount > 0) {
      for (let i = 0; i < this.floatingTexts.length; i++) {
        const t = this.floatingTexts[i];
        if (!t.active) continue;
        t.life -= dt;
        if (t.life <= 0) {
          t.active = false;
          this.activeTextCount = Math.max(0, this.activeTextCount - 1);
          continue;
        }
        t.y += t.vy * dt;
        t.vy *= 0.94;
      }
    }

    if (this.activeStainCount > 0) {
      for (let i = 0; i < this.bloodStains.length; i++) {
        const bs = this.bloodStains[i];
        if (!bs.active) continue;
        bs.life -= dt;
        if (bs.life <= 0) {
          bs.active = false;
          this.activeStainCount = Math.max(0, this.activeStainCount - 1);
        }
      }
    }
  }
}
