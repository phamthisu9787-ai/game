import { FighterEntity } from './fighterModel';
import { PlayerInputState } from './input';
import { GroundZone } from './particles';
import { BotDifficulty, ControlAction, MapDef, WeatherType } from './types';

function emptyAiInput(): PlayerInputState {
  const actions: ControlAction[] = [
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
  ];
  const justPressed = {} as Record<ControlAction, boolean>;
  const justReleased = {} as Record<ControlAction, boolean>;
  const holdDuration = {} as Record<ControlAction, number>;
  for (const a of actions) {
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

export class BotController {
  private decisionTimer = 0;
  private moveDir: -1 | 0 | 1 = 0;
  private wantJump = false;
  private wantBlock = false;
  private blockTimer = 0;
  private holdingMilkCharge = false;
  private milkHoldElapsed = 0;
  private comboStepCooldown = 0;
  private lastSeenOppX: number | null = null;
  private lastSeenOppY: number | null = null;
  private blindWanderDir: -1 | 1 = 1;
  private bossStrafeTimer = 0;
  private bossStrafeDir: -1 | 1 = 1;
  private prevState = emptyAiInput();

  public reset(): void {
    this.decisionTimer = 0;
    this.moveDir = 0;
    this.wantJump = false;
    this.wantBlock = false;
    this.blockTimer = 0;
    this.holdingMilkCharge = false;
    this.milkHoldElapsed = 0;
    this.comboStepCooldown = 0;
    this.lastSeenOppX = null;
    this.lastSeenOppY = null;
    this.blindWanderDir = 1;
    this.bossStrafeTimer = 0;
    this.bossStrafeDir = 1;
    this.prevState = emptyAiInput();
  }

  public computeInput(
    dt: number,
    self: FighterEntity,
    opp: FighterEntity,
    difficulty: BotDifficulty,
    map: MapDef,
    zones: GroundZone[],
    weather: WeatherType,
    rageEnabled: boolean
  ): PlayerInputState {
    const out = emptyAiInput();
    const oppInvisible = opp.invisTimer > 0;

    // Update last known position ONLY when opponent is visible!
    if (!oppInvisible) {
      this.lastSeenOppX = opp.x;
      this.lastSeenOppY = opp.y;
    }

    const targetX = oppInvisible
      ? (this.lastSeenOppX ?? map.worldWidth * 0.5)
      : opp.x;
    const targetY = oppInvisible
      ? (this.lastSeenOppY ?? map.groundY)
      : opp.y;

    const dx = targetX - self.x;
    const dy = targetY - self.y;
    const dist = Math.abs(dx);
    const dirToOpp: 1 | -1 = dx >= 0 ? 1 : -1;

    this.decisionTimer -= dt;
    this.blockTimer = Math.max(0, this.blockTimer - dt);
    this.comboStepCooldown = Math.max(0, this.comboStepCooldown - dt);
    this.bossStrafeTimer = Math.max(0, this.bossStrafeTimer - dt);

    // Hyper-Intelligent Adaptive Boss Brain
    if (self.def.id === 'boss_void_emperor') {
      const phase = self.bossPhase || 1;

      // 1. Always avoid ground hazards proactively
      let hazardEscapeDir: -1 | 0 | 1 = 0;
      for (const z of zones) {
        if (
          (z.kind === 'lightning_warn' ||
            (z.ownerIndex !== self.index &&
              (z.kind === 'mine' ||
                z.kind === 'delayed_bomb' ||
                z.kind === 'soup_pot' ||
                z.kind === 'gojo_blue'))) &&
          Math.abs(z.x - self.x) < z.radius + 75
        ) {
          hazardEscapeDir = self.x < z.x ? -1 : 1;
          if (self.dashCooldown <= 0) {
            out.dash = true;
          } else if (self.grounded) {
            this.wantJump = true;
          }
          break;
        }
      }

      // 2. Boss never uses Rage (power comes from 4 Phases, speed & arena destruction)

      // 3. Threat Reading & Adaptive Counter-Improvisation
      const oppAttacking =
        !oppInvisible &&
        (opp.animState === 'attack' || opp.animState === 'skill') &&
        dist < 245;
      const oppBlocking =
        !oppInvisible && (opp.isBlocking || opp.animState === 'block') && dist < 185;

      if (oppAttacking && self.actionLockTimer <= 0 && this.blockTimer <= 0) {
        const roll = Math.random();
        const isExpertBoss = difficulty === 'expert';
        if (self.dashCooldown <= 0 && roll < (0.64 + phase * 0.04) * (isExpertBoss ? 1.25 : 1)) {
          // Cross-up behind attacker or burst forward to punish!
          out.dash = true;
          this.moveDir = dirToOpp;
          if (dy < -35 && self.grounded) this.wantJump = true;
        } else if (roll < 0.86) {
          // Tight Just-Guard parry window before immediate counter
          this.wantBlock = true;
          this.blockTimer = isExpertBoss ? 0.2 : 0.16;
        } else if (self.grounded && dy < -35) {
          this.wantJump = true;
        }
      }

      if (this.blockTimer > 0 && this.wantBlock && self.rootTimer <= 0) {
        out.block = true;
      } else {
        this.wantBlock = false;
      }

      // 4. Hyper-aggressive pursuit, platform crushing & relentless combo pressure
      if (this.decisionTimer <= 0 && !out.block) {
        const baseDecision = Math.max(0.025, 0.042 - (phase - 1) * 0.005);
        this.decisionTimer = difficulty === 'expert' ? baseDecision * 0.75 : baseDecision;

        if (hazardEscapeDir !== 0) {
          this.moveDir = hazardEscapeDir;
        } else if (oppInvisible) {
          if (this.bossStrafeTimer <= 0) {
            this.bossStrafeDir = Math.random() < 0.5 ? -1 : 1;
            this.bossStrafeTimer = 0.25;
          }
          this.moveDir = dist > 120 ? dirToOpp : this.bossStrafeDir;
          if (self.dashCooldown <= 0 && dist > 195) out.dash = true;
          if (self.actionLockTimer <= 0 && Math.random() < 0.68) out.attack = true;
        } else if (oppBlocking) {
          // Break guard by dashing behind or leaping over
          this.moveDir = dirToOpp;
          if (self.dashCooldown <= 0) {
            out.dash = true;
          } else if (self.grounded) {
            this.wantJump = true;
          }
        } else {
          const idealDist = 92;
          if (dist > idealDist + 16) {
            this.moveDir = dirToOpp;
            if (dist > 175 && self.dashCooldown <= 0) {
              out.dash = true;
            }
          } else if (dist < 48) {
            if (this.bossStrafeTimer <= 0) {
              this.bossStrafeDir = dirToOpp;
              this.bossStrafeTimer = 0.16;
            }
            this.moveDir = this.bossStrafeDir;
          } else {
            this.moveDir = dirToOpp;
          }

          // Anti-air, platform chase & drop-down hunt
          if (dy < -55 && (self.grounded || self.jumpsUsed < 2)) {
            this.wantJump = true;
          } else if (dy > 85 && self.grounded && self.y < map.groundY - 12) {
            out.down = true;
          } else if (opp.vy < -160 && !opp.grounded && dist < 210 && self.grounded) {
            this.wantJump = true;
          }
        }

        // Edge safety
        if (self.x < 105) this.moveDir = 1;
        if (self.x > map.worldWidth - 105) this.moveDir = -1;

        // Relentless combo strikes & launchers between big phase telegraphs
        if (
          !oppInvisible &&
          (self.actionLockTimer <= 0 || self.canCancelToSkill) &&
          dist < 178 &&
          Math.abs(dy) < 165 &&
          self.attackCooldown <= 0 &&
          this.comboStepCooldown <= 0
        ) {
          out.attack = true;
          if (
            self.attackStep === 2 ||
            (!opp.grounded && dist < 155) ||
            (opp.grounded && self.attackStep === 1 && Math.random() < 0.72)
          ) {
            out.up = true;
          }
          this.comboStepCooldown = 0.055;
        }
      } else if (
        !oppInvisible &&
        !out.block &&
        (self.actionLockTimer <= 0 || self.canCancelToSkill) &&
        dist < 165 &&
        Math.abs(dy) < 155 &&
        self.attackCooldown <= 0 &&
        this.comboStepCooldown <= 0
      ) {
        out.attack = true;
        this.comboStepCooldown = 0.055;
      }

      if (this.moveDir === -1) out.left = true;
      if (this.moveDir === 1) out.right = true;
      if (this.wantJump) {
        out.up = true;
        this.wantJump = false;
      }

      const bossActions: ControlAction[] = [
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
      ];
      for (const a of bossActions) {
        out.justPressed[a] = out[a] && !this.prevState[a];
        out.justReleased[a] = !out[a] && this.prevState[a];
        if (out[a] && a !== 'skill1') {
          out.holdDuration[a] = this.prevState.holdDuration[a] + dt;
        }
        this.prevState[a] = out[a];
        this.prevState.holdDuration[a] = out.holdDuration[a];
      }

      return out;
    }

    const diffScale =
      difficulty === 'easy'
        ? 0.35
        : difficulty === 'normal'
          ? 0.62
          : difficulty === 'hard'
            ? 0.85
            : 1.0;

    // 1. Hazard Avoidance (Thunderstorm warnings, Mines, Boomer bombs, Gojo Blue vortex) on Normal+
    let hazardEscapeDir: -1 | 0 | 1 = 0;
    if (difficulty !== 'easy') {
      for (const z of zones) {
        if (
          (z.kind === 'lightning_warn' ||
            (z.ownerIndex !== self.index &&
              (z.kind === 'mine' ||
                z.kind === 'delayed_bomb' ||
                z.kind === 'soup_pot' ||
                z.kind === 'gojo_blue'))) &&
          Math.abs(z.x - self.x) < z.radius + 55
        ) {
          hazardEscapeDir = self.x < z.x ? -1 : 1;
          if (Math.random() < diffScale * 0.5 && self.dashCooldown <= 0) {
            out.dash = true;
          }
          break;
        }
      }
    }

    // 2. React to opponent attacks ONLY if opponent is visible!
    const oppAttacking =
      !oppInvisible && (opp.animState === 'attack' || opp.animState === 'skill') && dist < 170;
    if (oppAttacking && this.blockTimer <= 0 && self.actionLockTimer <= 0) {
      if (
        self.def.id === 'kensei' &&
        self.isRageActive &&
        self.skillCooldowns[0] <= 0 &&
        Math.random() < 0.58 * diffScale
      ) {
        out.skill1 = true; // Tanjiro Huyễn Nhật Hồng counter-teleport!
      } else if (
        self.def.id === 'doraemon' &&
        self.skillCooldowns[2] <= 0 &&
        Math.random() < 0.5 * diffScale
      ) {
        out.skill3 = true; // Doraemon cape reflect!
      } else if (
        self.def.id === 'sukuna' &&
        !self.isRageActive &&
        self.skillCooldowns[2] <= 0 &&
        Math.random() < 0.55 * diffScale
      ) {
        out.skill3 = true; // Sukuna Counter!
      } else if (
        self.def.id === 'banana_guy' &&
        self.isRageActive &&
        self.skillCooldowns[2] <= 0 &&
        self.bananaPeelArmorTimer <= 0 &&
        Math.random() < 0.6 * diffScale
      ) {
        out.skill3 = true; // Banana Peel Armor counter-stun!
      } else if (
        difficulty !== 'easy' &&
        self.dashCooldown <= 0 &&
        Math.random() < (difficulty === 'expert' ? 0.55 : difficulty === 'hard' ? 0.42 : 0.28)
      ) {
        // Proactive aggressive cross-up dash through attacker instead of sitting idle!
        out.dash = true;
        this.moveDir = dirToOpp;
      } else if (Math.random() < (difficulty === 'easy' ? 0.22 : 0.42 * diffScale)) {
        this.wantBlock = true;
        this.blockTimer =
          difficulty === 'easy'
            ? 0.45
            : difficulty === 'normal'
              ? 0.24
              : difficulty === 'hard'
                ? 0.2
                : 0.15;
      }
    }

    if (this.blockTimer > 0 && this.wantBlock && self.rootTimer <= 0) {
      out.block = true;
    } else {
      this.wantBlock = false;
    }

    // 3. Rage Activation (only when opponent is visible or self HP is low)
    if (rageEnabled && self.rage >= 100 && !self.isRageActive) {
      if (self.hp < self.maxHp * 0.65 || (!oppInvisible && (dist < 480 || difficulty !== 'easy'))) {
        out.rage = true;
      }
    }

    // 4. Special handling for Bò Chiến Binh Milk Beam charge (2s)
    if (self.def.id === 'bo_chien_binh' && this.holdingMilkCharge) {
      this.milkHoldElapsed += dt;
      out.skill1 = true;
      out.holdDuration.skill1 = this.milkHoldElapsed;
      // Release early if visible opponent gets right in face to punch, unless rooted/stunned
      if (
        (!oppInvisible && dist < 95 && opp.stunTimer <= 0 && opp.rootTimer <= 0 && difficulty !== 'easy') ||
        self.stunTimer > 0 ||
        self.boBeamLockTimer > 0 ||
        self.milkCharge >= 2
      ) {
        this.holdingMilkCharge = false;
        this.milkHoldElapsed = 0;
        out.skill1 = false;
      }
    }

    // 5. Periodic tactical movement & skill selection
    if (this.decisionTimer <= 0 && !out.block && !this.holdingMilkCharge) {
      this.decisionTimer =
        difficulty === 'easy'
          ? 0.36
          : difficulty === 'normal'
            ? 0.14
            : difficulty === 'hard'
              ? 0.09
              : 0.055;

      // When opponent is invisible, AI loses sight! Normal+ bots sweep & swing aggressively near last seen spot.
      if (oppInvisible) {
        if (hazardEscapeDir !== 0) {
          this.moveDir = hazardEscapeDir;
        } else {
          if (Math.random() < 0.35) {
            this.blindWanderDir = Math.random() < 0.5 ? -1 : 1;
          }
          this.moveDir = dist > 140 ? dirToOpp : Math.random() < 0.72 ? this.blindWanderDir : dirToOpp;

          if (Math.random() < 0.16 * diffScale) {
            this.wantBlock = true;
            this.blockTimer = 0.25;
          } else if (self.actionLockTimer <= 0 && Math.random() < (difficulty === 'easy' ? 0.22 : 0.45)) {
            // Blindly swing or jump while hunting
            out.attack = true;
          } else if (Math.random() < 0.18) {
            this.wantJump = true;
          }
        }
      } else if (hazardEscapeDir !== 0) {
        this.moveDir = hazardEscapeDir;
      } else {
        const oppBlocking = (opp.isBlocking || opp.animState === 'block') && dist < 150;
        const isRangedSpecialist =
          self.def.id === 'bo_chien_binh' ||
          self.def.id === 'pyra' ||
          self.def.id === 'glacius' ||
          self.def.id === 'boomer';

        // Normal to Expert bots ALWAYS pressure forward rather than backing away or idling
        const preferredRange =
          difficulty === 'easy'
            ? isRangedSpecialist
              ? 240
              : 88
            : isRangedSpecialist
              ? 135
              : 66;

        if (difficulty !== 'easy' && oppBlocking) {
          // Cross behind or jump over blocking players
          this.moveDir = dirToOpp;
          if (self.dashCooldown <= 0) {
            out.dash = true;
          } else if (self.grounded && Math.random() < 0.65) {
            this.wantJump = true;
          }
        } else if (self.invisTimer > 0 || difficulty !== 'easy') {
          this.moveDir = dirToOpp;
          const dashThreshold =
            difficulty === 'expert' ? 185 : difficulty === 'hard' ? 225 : 265;
          const dashChance =
            difficulty === 'expert' ? 0.78 : difficulty === 'hard' ? 0.6 : 0.42;
          if (dist > dashThreshold && self.dashCooldown <= 0 && Math.random() < dashChance) {
            out.dash = true;
          }
        } else if (dist > preferredRange + 35) {
          this.moveDir = dirToOpp;
          if (dist > 460 && self.dashCooldown <= 0 && Math.random() < 0.45 * diffScale) {
            out.dash = true;
          }
        } else if (dist < preferredRange - 55 && self.def.id !== 'baoc') {
          this.moveDir = (-dirToOpp) as -1 | 1;
        } else {
          this.moveDir = Math.random() < 0.7 ? dirToOpp : 0;
        }

        // Jump up to chase elevated targets, or drop through platforms if target is below
        if (dy < -70 && (self.grounded || (difficulty !== 'easy' && self.jumpsUsed < 2))) {
          this.wantJump = true;
        } else if (difficulty !== 'easy' && dy > 90 && self.grounded && self.y < map.groundY - 14) {
          out.down = true;
        } else if (self.grounded && dist < 240 && Math.random() < (difficulty === 'easy' ? 0.05 : 0.16 * diffScale)) {
          this.wantJump = true;
        }
      }

      // Edge safety
      if (self.x < 110) this.moveDir = 1;
      if (self.x > map.worldWidth - 110) this.moveDir = -1;

      // Skill & Attack decision (only tracks and aims when opponent is visible!)
      if (!oppInvisible && (self.actionLockTimer <= 0 || self.canCancelToSkill)) {
        const isBigGoku = self.def.id === 'goku' && self.isRageActive;
        const canPunch = dist < (isBigGoku ? 205 : 118) && Math.abs(dy) < (isBigGoku ? 220 : 102) && self.attackCooldown <= 0;
        const gojoSkillsLocked =
          self.def.id === 'gojo' && self.isRageActive && self.rageRemaining > 5;
        const boBeamSkillsLocked =
          self.def.id === 'bo_chien_binh' && self.boBeamLockTimer > 0;
        const bananaGreenLocked =
          self.def.id === 'banana_guy' && self.greenBananaTimer > 0;
        const bananaRageC1Locked =
          self.def.id === 'banana_guy' && self.isRageActive && self.bananaBunchActive;
        const bananaRageC2Locked =
          self.def.id === 'banana_guy' && self.isRageActive && self.bananaBunchDepleted;
        const skillReady = [
          !gojoSkillsLocked && !boBeamSkillsLocked && !bananaGreenLocked && !bananaRageC1Locked && self.skillCooldowns[0] <= 0,
          !gojoSkillsLocked && !boBeamSkillsLocked && !bananaGreenLocked && !bananaRageC2Locked && self.skillCooldowns[1] <= 0,
          !gojoSkillsLocked && !boBeamSkillsLocked && self.skillCooldowns[2] <= 0,
        ];

        // Character-specific tactical priorities
        let choseSkill = false;
        const skillChance =
          difficulty === 'easy'
            ? 0.24
            : difficulty === 'normal'
              ? 0.65
              : difficulty === 'hard'
                ? 0.80
                : 0.90;

        if (Math.random() < skillChance) {
          // Healers & survival skills when low HP
          if (self.def.id === 'seraphina') {
            if (self.isRageActive) {
              if (skillReady[1] && self.hp < self.maxHp * 0.8 && self.hanaHealAuraTimer <= 0) {
                out.skill2 = true; // Rage C2: 20 HP/s aura!
                choseSkill = true;
              } else if (skillReady[2]) {
                out.skill3 = true; // Rage C3: Jacob's Ladder Ultimate!
                choseSkill = true;
              } else if (skillReady[0] && self.flyTimer <= 0.5) {
                out.skill1 = true; // Rage C1: Fly 10s!
                choseSkill = true;
              }
            } else {
              if (self.hp < self.maxHp * 0.65 && skillReady[1]) {
                out.skill2 = true;
                choseSkill = true;
              } else if (skillReady[0]) {
                out.skill1 = true; // Normal C1: Jacob's Ladder auto-aim!
                choseSkill = true;
              } else if (skillReady[2]) {
                out.skill3 = true;
                choseSkill = true;
              }
            }
          } else if (self.def.id === 'glacius') {
            if (self.isRageActive) {
              if (skillReady[2]) {
                out.skill3 = true; // Rage C3: Ice Meteor full-map freeze!
                choseSkill = true;
              } else if (skillReady[0] && dist < 520) {
                out.skill1 = true; // Rage C1: Maximum Output Frost Calm!
                choseSkill = true;
              } else if (skillReady[1] && dist < 580) {
                out.skill2 = true; // Rage C2: Maximum Output Ice Spikes!
                choseSkill = true;
              }
            } else {
              if (skillReady[2] && self.hp < self.maxHp * 0.72) {
                out.skill3 = true; // Normal C3: Reverse Cursed Technique heal 20%!
                choseSkill = true;
              } else if (skillReady[0] && dist < 440) {
                out.skill1 = true; // Normal C1: Frost Calm!
                choseSkill = true;
              } else if (skillReady[1] && dist < 560) {
                out.skill2 = true; // Normal C2: Ice Spikes!
                choseSkill = true;
              }
            }
          } else if (self.def.id === 'volt' && self.isRageActive) {
            if (skillReady[2] && self.kashimoStormTimer <= 0) {
              out.skill3 = true; // Rage C3: 4s random lightning storm!
              choseSkill = true;
            } else if (skillReady[0] && dist < 560 && self.kashimoOrbTimer <= 0) {
              out.skill1 = true; // Rage C1: 3 Electric Orbs auto-aim beam!
              choseSkill = true;
            } else if (skillReady[1] && dist < 540) {
              out.skill2 = true; // Rage C2: Electric Tiger!
              choseSkill = true;
            }
          } else if (
            self.def.id === 'chronos' &&
            self.hp < self.maxHp * 0.65 &&
            skillReady[0]
          ) {
            out.skill1 = true; // Rewind!
            choseSkill = true;
          } else if (
            self.def.id === 'mahoraga' &&
            self.hp < self.maxHp * 0.7 &&
            skillReady[2]
          ) {
            out.skill3 = true; // Last Man Standing!
            choseSkill = true;
          } else if (
            self.def.id === 'baoc' &&
            self.hp < self.maxHp * 0.75 &&
            skillReady[2] &&
            dist < 220
          ) {
            out.skill3 = true; // Tanker!
            choseSkill = true;
          } else if (
            self.def.id === 'bo_chien_binh' &&
            skillReady[0] &&
            (opp.rootTimer > 0 || opp.stunTimer > 0) &&
            difficulty !== 'easy'
          ) {
            // Rooted opponent -> start charging Milk Beam!
            this.holdingMilkCharge = true;
            this.milkHoldElapsed = 0.05;
            out.skill1 = true;
            choseSkill = true;
          } else if (
            self.def.id === 'doraemon' &&
            skillReady[0] &&
            dist > 220
          ) {
            out.skill1 = true; // Magic door behind!
            choseSkill = true;
          } else if (
            self.def.id === 'ninja' &&
            skillReady[1] &&
            dist > 150
          ) {
            out.skill2 = true; // Clones!
            choseSkill = true;
          } else if (
            self.def.id === 'volt' &&
            skillReady[2] &&
            (weather === 'rain' || dist < 520)
          ) {
            out.skill3 = true; // Instant lightning strike!
            choseSkill = true;
          } else if (
            self.def.id === 'steve' &&
            skillReady[1] &&
            dist < 170
          ) {
            out.skill2 = true; // Place 3-block tower right in front of approaching enemy!
            choseSkill = true;
          } else if (
            self.def.id === 'steve' &&
            skillReady[0] &&
            dist >= 150 &&
            dist < 560
          ) {
            out.skill1 = true; // Push TNT Minecart toward target!
            choseSkill = true;
          } else if (self.def.id === 'gojo') {
            if (skillReady[2] && Math.abs(dy) < 150 && dist < 700 && Math.random() < 0.55) {
              out.skill3 = true; // Hollow Purple sweeps arena & shatters platforms!
              choseSkill = true;
            } else if (skillReady[0] && dist < 540 && Math.random() < 0.6) {
              out.skill1 = true; // Blue orb pull!
              choseSkill = true;
            } else if (skillReady[1] && dist < 600) {
              out.skill2 = true; // Red explosive blast!
              choseSkill = true;
            }
          } else if (self.def.id === 'sukuna') {
            if (self.isRageActive) {
              if (skillReady[1] && dist < 560 && Math.random() < 0.5) {
                out.skill2 = true; // Fire! (Fuga explosion)
                choseSkill = true;
              } else if (skillReady[0] && dist < 240 && Math.random() < 0.65) {
                out.skill1 = true; // Trảm slash barrage!
                choseSkill = true;
              } else if (skillReady[2] && dist < 260) {
                out.skill3 = true; // Thiên Đập Ngục Trảm slam!
                choseSkill = true;
              }
            } else {
              if (self.sukunaDashComboTimer > 0 && skillReady[1] && dist < 135) {
                out.skill2 = true; // Passive Dash -> S2 Grab + Continuous Slash!
                choseSkill = true;
              } else if (
                difficulty !== 'easy' &&
                self.dashCooldown <= 0 &&
                skillReady[1] &&
                dist >= 120 &&
                dist <= 230 &&
                Math.random() < 0.58 * diffScale
              ) {
                out.dash = true;
                this.moveDir = dirToOpp;
                choseSkill = true;
              } else if (skillReady[0] && dist < 230 && Math.random() < 0.6) {
                out.skill1 = true; // Liên Hoàn Quyền!
                choseSkill = true;
              } else if (skillReady[1] && dist < 440) {
                out.skill2 = true; // Hắc Thiểm!
                choseSkill = true;
              }
            }
          } else if (self.def.id === 'megumi') {
            if (self.megumiShadowTimer > 0) {
              // Move underground toward opponent, then emerge close for ambush!
              this.moveDir = dirToOpp;
              if (dist < 110 && self.megumiShadowTimer < 6.1) {
                if (skillReady[2]) {
                  out.skill3 = true;
                  choseSkill = true;
                } else if (skillReady[0]) {
                  out.skill1 = true;
                  choseSkill = true;
                } else {
                  out.attack = true;
                }
              }
            } else if (
              difficulty !== 'easy' &&
              self.grounded &&
              self.megumiShadowCooldown <= 0 &&
              (self.hp < self.maxHp * 0.55 || opp.actionLockTimer > 0.08) &&
              dist < 260 &&
              Math.random() < 0.35 * diffScale
            ) {
              out.down = true; // Submerge into underground shadow!
              choseSkill = true;
            } else if (skillReady[1] && dist > 190 && dist < 560 && Math.random() < 0.55) {
              out.skill2 = true; // Hàm Mô pull!
              choseSkill = true;
            } else if (skillReady[2] && dist < 520 && Math.random() < 0.6) {
              out.skill3 = true; // Nue stun dive!
              choseSkill = true;
            } else if (skillReady[0] && dist < 520) {
              out.skill1 = true; // Thoát Thỏ swarm!
              choseSkill = true;
            }
          } else if (self.def.id === 'xi_beo') {
            if (self.isRageActive) {
              if (skillReady[2] && self.hp < self.maxHp * 0.65 && dist > 160) {
                out.skill3 = true; // Ngủ hồi 30 HP/s
                choseSkill = true;
              } else if (skillReady[1] && dist < 520 && Math.random() < 0.65) {
                out.skill2 = true; // 5x blink!
                choseSkill = true;
              } else if (skillReady[0] && dist < 260) {
                out.skill1 = true; // Võ mồm stun!
                choseSkill = true;
              }
            } else {
              if (skillReady[0] && dist < 300 && Math.random() < 0.58) {
                out.skill1 = true; // Nhảy đè!
                choseSkill = true;
              } else if (skillReady[1] && dist < 240 && Math.random() < 0.6) {
                out.skill2 = true; // Auto-aim xả rắm!
                choseSkill = true;
              } else if (skillReady[2] && dist < 560) {
                out.skill3 = true; // Ném thức ăn!
                choseSkill = true;
              }
            }
          } else if (self.def.id === 'goat') {
            const hasGrass = zones.some((z) => z.kind === 'grass_trap');
            if (
              skillReady[1] &&
              self.hp < self.maxHp * 0.85 &&
              (hasGrass || self.hp < self.maxHp * 0.62)
            ) {
              out.skill2 = true; // Gặm cỏ hồi máu!
              choseSkill = true;
            } else if (skillReady[2] && dist < 380 && Math.random() < 0.62) {
              out.skill3 = true; // Sơn dương húc đẩy lùi & stun cực xa!
              choseSkill = true;
            } else if (skillReady[0] && dist < 560) {
              out.skill1 = true; // Đàn dê con!
              choseSkill = true;
            }
          } else if (self.def.id === 'banana_guy') {
            if (self.isRageActive) {
              if (!self.bananaBunchActive && skillReady[0] && Math.random() < 0.5) {
                out.skill1 = true; // Hóa 1 Nải Chuối!
                choseSkill = true;
              } else if (self.bananaBunchActive && skillReady[1] && dist < 580) {
                out.skill2 = true; // Xả 8 quả chuối!
                choseSkill = true;
              } else if (!self.bananaBunchActive && skillReady[1] && Math.abs(dy) < 95 && dist < 660 && Math.random() < 0.65) {
                out.skill2 = true; // Laser Sữa Chuối Lắc!
                choseSkill = true;
              } else if (skillReady[2] && self.bananaPeelArmorTimer <= 0 && dist < 240) {
                out.skill3 = true; // Giáp Vỏ Chuối!
                choseSkill = true;
              }
            } else {
              const safeToRoll =
                self.x > 250 && self.x < map.worldWidth - 250 && Math.abs(dy) < 88 && dist < 380;
              if (skillReady[2] && self.hp < self.maxHp * 0.55 && dist < 230) {
                out.skill3 = true; // Hóa Chuối Xanh -70% DMG!
                choseSkill = true;
              } else if (skillReady[1] && safeToRoll && Math.random() < 0.52) {
                out.skill2 = true; // Quả Cầu Chuối Lăn!
                choseSkill = true;
              } else if (skillReady[0] && dist < 540) {
                out.skill1 = true; // Bắn Chuối!
                choseSkill = true;
              }
            }
          } else if (self.def.id === 'binh_tubi') {
            if (!self.grounded && self.binhJumpLaserReady && skillReady[1]) {
              out.skill2 = true; // C1 -> C2: Auto-aim laser xuống đối thủ!
              choseSkill = true;
            } else if (self.isRageActive) {
              if (skillReady[2] && dist < 560 && opp.sleepTimer <= 0 && Math.random() < 0.65) {
                out.skill3 = true; // Sóng Ngủ Không Hồi Máu!
                choseSkill = true;
              } else if (skillReady[1] && dist < 310 && self.hp > self.maxHp * 0.55 && Math.random() < 0.6) {
                out.skill2 = true; // Tự Bạo -40% Base HP sát thương cực đại!
                choseSkill = true;
              } else if (skillReady[0] && Math.abs(dy) < 95 && dist < 850) {
                out.skill1 = true; // Laser Đỏ 2 bên!
                choseSkill = true;
              }
            } else {
              if (skillReady[0] && (dist > 220 || Math.random() < 0.55)) {
                out.skill1 = true; // Siêu Nhảy + Sóng Xung Kích toàn map!
                choseSkill = true;
              } else if (skillReady[2] && dist < 520 && Math.random() < 0.62) {
                out.skill3 = true; // Tàng hình ra sau lưng đẩy lùi + choáng!
                choseSkill = true;
              } else if (skillReady[1] && Math.abs(dy) < 85 && dist < 850) {
                out.skill2 = true; // Bắn tia Laser Đỏ thẳng cuối map!
                choseSkill = true;
              }
            }
          } else if (self.def.id === 'kensei') {
            if (self.isRageActive) {
              if (skillReady[2] && dist < 680 && Math.random() < 0.55) {
                out.skill3 = true; // Luyện Ngục Rồng Lửa auto-aim!
                choseSkill = true;
              } else if (skillReady[1] && dist < 340) {
                out.skill2 = true; // Viêm Vũ dịch chuyển chém lửa!
                choseSkill = true;
              } else if (skillReady[0] && dist < 240) {
                out.skill1 = true; // Huyễn Nhật Hồng!
                choseSkill = true;
              }
            } else {
              if (skillReady[2] && dist < 190 && Math.random() < 0.55) {
                out.skill3 = true; // Sinh Sinh Lưu Chuyển hất tung choáng!
                choseSkill = true;
              } else if (skillReady[1] && Math.abs(dy) < 120 && dist < 660) {
                out.skill2 = true; // Long Hải Rồng Nước!
                choseSkill = true;
              } else if (skillReady[0] && dist < 300) {
                out.skill1 = true; // Thủy Trảm!
                choseSkill = true;
              }
            }
          } else if (self.def.id === 'chou') {
            if (skillReady[1] && dist < 320 && Math.random() < 0.58) {
              out.skill2 = true; // Thường Dạ Cô Nguyệt Vô Gian (16 trảm + 32 trăng mini)!
              choseSkill = true;
            } else if (skillReady[2] && dist < 360 && Math.random() < 0.55) {
              out.skill3 = true; // Vạn Nguyệt Trảm!
              choseSkill = true;
            } else if (skillReady[0] && Math.abs(dy) < 130 && dist < 720) {
              out.skill1 = true; // Nguyệt Trảm!
              choseSkill = true;
            }
          } else if (self.def.id === 'goku') {
            if (self.isRageActive) {
              if (skillReady[1] && dist < 920) {
                out.skill2 = true; // Rage C2: Cầm Platform ném vào đối thủ!
                choseSkill = true;
              } else if (skillReady[2] && dist < 520) {
                out.skill3 = true; // Rage C3: Lao tới đập xuống!
                choseSkill = true;
              } else if (skillReady[0] && dist < 440) {
                out.skill1 = true; // Rage C1: Nhảy lên trời đập xuống đất!
                choseSkill = true;
              }
            } else {
              if (skillReady[2] && dist < 420 && Math.random() < 0.6) {
                out.skill3 = true; // C3: Tốc biến 3 bước liên hoàn Choáng!
                choseSkill = true;
              } else if (skillReady[1] && Math.abs(dy) < 130 && dist < 760) {
                out.skill2 = true; // C2: Kamehameha!
                choseSkill = true;
              } else if (skillReady[0] && dist < 520) {
                out.skill1 = true; // C1: Tốc biến ra đằng sau đấm phá Block!
                choseSkill = true;
              }
            }
          } else if (self.def.id === 'boss_void_emperor') {
            // Boss phase skills are dispatched by GameEngine with telegraph warnings!
            choseSkill = false;
          } else {
            // General skill selection by range
            const canMahoCopy =
              self.def.id !== 'mahoraga' ||
              Boolean(self.copiedSkill) ||
              self.copyableSkills.length > 0;
            const candidates: (0 | 1 | 2)[] = [];
            if (skillReady[0] && dist < 560) candidates.push(0);
            if (skillReady[1] && dist < 440 && canMahoCopy) candidates.push(1);
            if (skillReady[2] && dist < 380) candidates.push(2);

            if (candidates.length > 0 && (!canPunch || Math.random() < (difficulty === 'easy' ? 0.52 : 0.78))) {
              const pick = candidates[Math.floor(Math.random() * candidates.length)];
              if (pick === 0) out.skill1 = true;
              if (pick === 1) out.skill2 = true;
              if (pick === 2) out.skill3 = true;
              choseSkill = true;
            }
          }
        }

        // Basic combo chain (Punch -> Punch -> Uppercut Launcher)
        if (!choseSkill && canPunch && this.comboStepCooldown <= 0) {
          out.attack = true;
          if (self.attackStep === 2 || (opp.grounded && self.attackStep === 1 && difficulty !== 'easy')) {
            out.up = true; // Launch!
          }
          this.comboStepCooldown =
            difficulty === 'easy'
              ? 0.36
              : difficulty === 'normal'
                ? 0.14
                : difficulty === 'hard'
                  ? 0.09
                  : 0.06;
        }
      }
    } else if (
      difficulty !== 'easy' &&
      !oppInvisible &&
      !out.block &&
      !this.holdingMilkCharge &&
      (self.actionLockTimer <= 0 || self.canCancelToSkill) &&
      dist < (self.def.id === 'goku' && self.isRageActive ? 205 : 118) &&
      Math.abs(dy) < 102 &&
      self.attackCooldown <= 0 &&
      this.comboStepCooldown <= 0
    ) {
      // Instant close-range punch follow-up even between decision ticks on Normal-Expert!
      out.attack = true;
      if (self.attackStep === 2 || (opp.grounded && self.attackStep === 1)) {
        out.up = true;
      }
      this.comboStepCooldown =
        difficulty === 'normal' ? 0.14 : difficulty === 'hard' ? 0.09 : 0.06;
    }

    // Follow-up jump into aerial skill if visible opponent was launched!
    if (
      !oppInvisible &&
      opp.vy < -150 &&
      !opp.grounded &&
      dist < 170 &&
      self.grounded &&
      difficulty !== 'easy'
    ) {
      this.wantJump = true;
      if (
        !(self.def.id === 'gojo' && self.isRageActive && self.rageRemaining > 5) &&
        !(self.def.id === 'bo_chien_binh' && self.boBeamLockTimer > 0) &&
        !(self.def.id === 'banana_guy' && (self.greenBananaTimer > 0 || (self.isRageActive && self.bananaBunchActive))) &&
        self.skillCooldowns[0] <= 0 &&
        Math.random() < 0.6 * diffScale
      ) {
        out.skill1 = true;
      }
    }

    // If swinging on a vine, pump toward opponent and jump off with momentum!
    if (self.attachedVineId) {
      this.moveDir = dirToOpp;
      if (Math.sign(self.vineAngularVel) === dirToOpp && Math.abs(self.vineAngle) > 0.25) {
        this.wantJump = true;
      } else if (Math.random() < 0.08) {
        this.wantJump = true;
      }
    }

    // If clinging to an arena wall, climb slightly or wall-jump back toward combat
    if (self.wallClingSide !== 0) {
      this.moveDir = (-self.wallClingSide) as -1 | 1;
      this.wantJump = true;
    }

    if (this.moveDir === -1) out.left = true;
    if (this.moveDir === 1) out.right = true;
    if (this.wantJump) {
      out.up = true;
      this.wantJump = false;
    }

    // Compute edge-triggered justPressed / justReleased vs prevState
    const actions: ControlAction[] = [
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
    ];
    for (const a of actions) {
      out.justPressed[a] = out[a] && !this.prevState[a];
      out.justReleased[a] = !out[a] && this.prevState[a];
      if (out[a] && a !== 'skill1') {
        out.holdDuration[a] = this.prevState.holdDuration[a] + dt;
      }
      this.prevState[a] = out[a];
      this.prevState.holdDuration[a] = out.holdDuration[a];
    }

    return out;
  }
}
