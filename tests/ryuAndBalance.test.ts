import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getCharacterById } from '../src/game/characters';
import { COSMETICS_CATALOG, sanitizeEquippedCosmetic, sanitizeOwnedCosmetics } from '../src/game/cosmetics';
import {
  RYU_CONSTANTS,
  addRyuHeat,
  canRyuUseSkill,
  clampRyuHeat,
  createInitialRyuHeatState,
  getRyuRequiredActionLock,
  getRyuSkillLocks,
  stepRyuTimers,
  triggerRyuHairComb,
  triggerRyuNicePose,
  triggerRyuRage,
} from '../src/game/ryuLogic';
import {
  ACCESSORIES,
  ACCESSORY_SLOT_UPGRADE_COSTS,
  DEFAULT_ACCESSORY_SLOTS,
  MAX_ACCESSORY_SLOTS,
  getAccessorySlotUpgradeCost,
  sanitizeAccessorySlots,
} from '../src/game/shopData';
import {
  CHARACTER_SKINS,
  SKIN_BALANCE,
  getSkinMaxBuffSpread,
  getSkinTotalBuffValue,
} from '../src/game/skins';

describe('Ryu Overheat, Cooldowns, Skill Locks & Action Locks', () => {
  it('defines Ryu in character roster with exact skill cooldowns and damages', () => {
    const ryu = getCharacterById('ryu');
    assert.equal(ryu.id, 'ryu');
    assert.equal(ryu.skills.length, 3);

    // Skill 1 - Granite Blast (x1.25)
    assert.equal(ryu.skills[0].id, 'ryu_granite_blast');
    assert.equal(ryu.skills[0].damage, 46.875);
    assert.equal(ryu.skills[0].cooldown, 0.5);

    // Skill 2 - Unsatisfied (x1.25)
    assert.equal(ryu.skills[1].id, 'ryu_unsatisfied');
    assert.equal(ryu.skills[1].damage, 375);
    assert.equal(ryu.skills[1].cooldown, 10.0);

    // Skill 3 - Appetizer (x1.25)
    assert.equal(ryu.skills[2].id, 'ryu_appetizer');
    assert.equal(ryu.skills[2].damage, 48.75);
    assert.equal(ryu.skills[2].cooldown, 8.0);
  });

  it('clamps overheat gauge strictly within 0..100%', () => {
    assert.equal(clampRyuHeat(-30), 0);
    assert.equal(clampRyuHeat(0), 0);
    assert.equal(clampRyuHeat(45), 45);
    assert.equal(clampRyuHeat(140), 100);
    assert.equal(clampRyuHeat(Number.NaN), 0);
  });

  it('adds +20% heat for Granite Blast, +30% for Appetizer, and enters overheat at 100% without auto-combing', () => {
    const state = createInitialRyuHeatState();

    // 2x Granite Blast (+20 each = 40)
    assert.equal(addRyuHeat(state, RYU_CONSTANTS.GRANITE_BLAST_HEAT).triggeredOverheat, false);
    assert.equal(state.heat, 20);
    assert.equal(addRyuHeat(state, RYU_CONSTANTS.GRANITE_BLAST_HEAT).triggeredOverheat, false);
    assert.equal(state.heat, 40);

    // 2x Appetizer (+30 each = 100 -> overheat, NO auto comb!)
    assert.equal(addRyuHeat(state, RYU_CONSTANTS.APPETIZER_HEAT).triggeredOverheat, false);
    assert.equal(state.heat, 70);
    const over = addRyuHeat(state, RYU_CONSTANTS.APPETIZER_HEAT);
    assert.equal(over.triggeredOverheat, true);
    assert.equal(over.actionLockSec, 0);
    assert.equal(state.heat, 100);
    assert.equal(state.overheated, true);
    assert.equal(state.combTimer, 0);
  });

  it('Granite Blast Tap costs only +5% heat while Hold costs +20%', () => {
    const state = createInitialRyuHeatState();
    addRyuHeat(state, RYU_CONSTANTS.GRANITE_TAP_HEAT);
    assert.equal(state.heat, 5);
    addRyuHeat(state, RYU_CONSTANTS.GRANITE_HOLD_HEAT);
    assert.equal(state.heat, 25);
  });

  it('locks Skill 1 and Skill 3 when overheated, and unlocks them after manual double-jump hair-comb finishes', () => {
    const state = createInitialRyuHeatState();
    addRyuHeat(state, 100);

    const [lock1, lock2, lock3] = getRyuSkillLocks(state);
    assert.equal(lock1, true);
    assert.equal(lock2, false);
    assert.equal(lock3, true);

    // Cannot trigger comb on ground or single jump
    assert.equal(triggerRyuHairComb(state, { grounded: true, jumpsUsed: 2, actionLockTimer: 0 }).ok, false);
    assert.equal(triggerRyuHairComb(state, { grounded: false, jumpsUsed: 1, actionLockTimer: 0 }).ok, false);

    // Double-jump airborne -> starts 2.25s comb reset!
    const combRes = triggerRyuHairComb(state, { grounded: false, jumpsUsed: 2, actionLockTimer: 0 });
    assert.equal(combRes.ok, true);
    assert.equal(combRes.actionLockSec, 2.25);
    assert.equal(state.combTimer, 2.25);
    assert.equal(getRyuRequiredActionLock(state), 2.25);

    // During comb animation, ALL actions/skills are locked for 2.25s
    assert.equal(canRyuUseSkill(state, 0, 0, state.combTimer), false);
    assert.equal(canRyuUseSkill(state, 1, 0, state.combTimer), false);
    assert.equal(canRyuUseSkill(state, 2, 0, state.combTimer), false);

    // Advance 1.5s -> still combing
    const mid = stepRyuTimers(state, 1.5);
    assert.equal(mid.finishedCombReset, false);
    assert.equal(state.overheated, true);
    assert.equal(getRyuRequiredActionLock(state), state.combTimer);
    assert.equal(canRyuUseSkill(state, 0, 0, state.combTimer), false);

    // Advance remaining 0.75s -> comb finishes, heat resets to 0%, skills unlocked
    const end = stepRyuTimers(state, 0.75);
    assert.equal(end.finishedCombReset, true);
    assert.equal(state.heat, 0);
    assert.equal(state.overheated, false);
    assert.deepEqual(getRyuSkillLocks(state), [false, false, false]);
    assert.equal(canRyuUseSkill(state, 0, 0, 0), true);
    assert.equal(canRyuUseSkill(state, 1, 0, 0), true);
    assert.equal(canRyuUseSkill(state, 2, 0, 0), true);
  });

  it('respects cooldown checks for all 3 skills', () => {
    const state = createInitialRyuHeatState();
    assert.equal(canRyuUseSkill(state, 0, RYU_CONSTANTS.GRANITE_TAP_COOLDOWN, 0), false);
    assert.equal(canRyuUseSkill(state, 1, RYU_CONSTANTS.UNSATISFIED_COOLDOWN, 0), false);
    assert.equal(canRyuUseSkill(state, 2, RYU_CONSTANTS.APPETIZER_COOLDOWN, 0), false);
    assert.equal(canRyuUseSkill(state, 0, 0, 0), true);
  });

  it('triggers "tạo dáng nice!" only after double-jump in air (-60% heat, 1.0s lock)', () => {
    const state = createInitialRyuHeatState();
    state.heat = 80;

    // Grounded -> rejected
    assert.equal(triggerRyuNicePose(state, { grounded: true, jumpsUsed: 2, actionLockTimer: 0 }).ok, false);
    // Only single jump -> rejected
    assert.equal(triggerRyuNicePose(state, { grounded: false, jumpsUsed: 1, actionLockTimer: 0 }).ok, false);
    // Double jump + airborne -> accepted!
    const okRes = triggerRyuNicePose(state, { grounded: false, jumpsUsed: 2, actionLockTimer: 0 });
    assert.equal(okRes.ok, true);
    assert.equal(okRes.heatBefore, 80);
    assert.equal(okRes.heatAfter, 20);
    assert.equal(okRes.actionLockSec, 1.0);
    assert.equal(getRyuRequiredActionLock(state), 1.0);
    // Cannot cast skills while in 1.0s pose animation
    assert.equal(canRyuUseSkill(state, 0, 0, state.nicePoseTimer), false);
  });

  it('handles Rage beam (3.0s, 0 rage, 100% heat) without auto-comb until triggered manually', () => {
    const state = createInitialRyuHeatState();
    const res = triggerRyuRage(state);
    assert.equal(res.rageAfter, 0);
    assert.equal(res.heatAfter, 100);
    assert.equal(res.beamDurationSec, 3.0);
    assert.equal(res.actionLockSec, 3.0);
    assert.equal(getRyuRequiredActionLock(state), 3.0);
    assert.equal(state.pendingCombAfterRage, false);

    // Finish 3.0s beam -> stays overheated at 100%, does NOT auto-comb
    const afterBeam = stepRyuTimers(state, 3.0);
    assert.equal(afterBeam.startedCombAfterRage, false);
    assert.equal(state.combTimer, 0);
    assert.equal(state.heat, 100);
    assert.equal(state.overheated, true);

    // Manual double-jump + attack triggers 2.25s comb reset to 0%
    const comb = triggerRyuHairComb(state, { grounded: false, jumpsUsed: 2, actionLockTimer: 0 });
    assert.equal(comb.ok, true);
    const afterComb = stepRyuTimers(state, 2.25);
    assert.equal(afterComb.finishedCombReset, true);
    assert.equal(state.heat, 0);
    assert.equal(state.overheated, false);
  });

  it('keeps Granite Hold charge, Unsatisfied total damage, and animation locks exact', () => {
    assert.equal(RYU_CONSTANTS.GRANITE_TAP_DAMAGE, 46.875);
    assert.equal(RYU_CONSTANTS.GRANITE_HOLD_DAMAGE, 93.75);
    assert.equal(RYU_CONSTANTS.GRANITE_HOLD_CHARGE_SEC, 1.1);
    assert.equal(RYU_CONSTANTS.GRANITE_TAP_COOLDOWN, 0.5);
    assert.equal(RYU_CONSTANTS.GRANITE_HOLD_COOLDOWN, 0.5);

    const hitSum = RYU_CONSTANTS.UNSATISFIED_HIT_DAMAGES.reduce((a, b) => a + b, 0);
    assert.equal(RYU_CONSTANTS.UNSATISFIED_HIT_DAMAGES.length, 4);
    assert.equal(hitSum, 375);
    assert.equal(RYU_CONSTANTS.UNSATISFIED_ANIM_SEC, 1.0);
    assert.equal(RYU_CONSTANTS.UNSATISFIED_STUN_SEC, 1.0);
    assert.equal(RYU_CONSTANTS.UNSATISFIED_COOLDOWN, 10.0);

    assert.equal(RYU_CONSTANTS.APPETIZER_BEAM_DAMAGE, 48.75);
    assert.equal(RYU_CONSTANTS.APPETIZER_BEAM_COUNT, 3);
    assert.equal(RYU_CONSTANTS.APPETIZER_COOLDOWN, 8.0);
  });
});

describe('Economy, Cosmetics, Accessory Slots & Skin Buff Balance', () => {
  it('enforces default 2 accessory slots, max 4 slots, and exact upgrade costs (1000 / 2000)', () => {
    assert.equal(DEFAULT_ACCESSORY_SLOTS, 2);
    assert.equal(MAX_ACCESSORY_SLOTS, 4);
    assert.equal(ACCESSORY_SLOT_UPGRADE_COSTS[2], 1000);
    assert.equal(ACCESSORY_SLOT_UPGRADE_COSTS[3], 2000);
    assert.equal(getAccessorySlotUpgradeCost(2), 1000);
    assert.equal(getAccessorySlotUpgradeCost(3), 2000);
    assert.equal(getAccessorySlotUpgradeCost(4), null);
    assert.equal(sanitizeAccessorySlots(undefined), 2);
    assert.equal(sanitizeAccessorySlots(1), 2);
    assert.equal(sanitizeAccessorySlots(3), 3);
    assert.equal(sanitizeAccessorySlots(9), 4);
  });

  it('requires every accessory to specify explicit strength, weakness, and numerical trade-off', () => {
    assert.ok(ACCESSORIES.length > 0);
    for (const acc of ACCESSORIES) {
      assert.ok(acc.strength && acc.strength.trim().length > 0, `${acc.id} missing strength`);
      assert.ok(acc.weakness && acc.weakness.trim().length > 0, `${acc.id} missing weakness`);
      const values = Object.values(acc.bonuses).filter((v): v is number => typeof v === 'number');
      assert.ok(values.some((v) => v > 0), `${acc.id} should have a positive strength bonus`);
      assert.ok(values.some((v) => v < 0), `${acc.id} should have a negative weakness penalty`);
    }
  });

  it('assigns exact per-stat skin buffs by rarity (1% / 2% / 3% / 5% / 7%)', () => {
    assert.equal(SKIN_BALANCE.MAX_BUFF_PCT, 0.07);
    const expectedByRarity: Record<string, number> = {
      common: 0.01,
      rare: 0.02, // Uncommon
      epic: 0.03, // Rare
      legendary: 0.05, // Legend
      mythical: 0.07, // Mythical
    };
    for (const skin of CHARACTER_SKINS) {
      const expected = expectedByRarity[skin.rarity];
      assert.equal(skin.buffValue, expected, `Skin ${skin.id} primary buff mismatch`);
      for (const b of skin.buffs) {
        assert.equal(b.value, expected, `Skin ${skin.id} stat ${b.stat} buff mismatch`);
      }
    }
    const spread = getSkinMaxBuffSpread(CHARACTER_SKINS);
    assert.ok(spread <= SKIN_BALANCE.MAX_SKIN_BUFF_SPREAD + 1e-9, `Skin buff spread exceeds max: ${spread}`);
  });

  it('provides pure coin-buyable cosmetics across all 3 categories with unique IDs', () => {
    const ids = new Set<string>();
    const categories = new Set<string>();
    for (const item of COSMETICS_CATALOG) {
      assert.ok(!ids.has(item.id), `Duplicate cosmetic id: ${item.id}`);
      ids.add(item.id);
      categories.add(item.category);
      assert.ok(item.price > 0, `Cosmetic ${item.id} must cost coins > 0`);
    }
    assert.ok(categories.has('profile_frame'));
    assert.ok(categories.has('nameplate'));
    assert.ok(categories.has('victory_effect'));

    const owned = sanitizeOwnedCosmetics(['frame_royal_gold', 'nonexistent_item']);
    assert.deepEqual(owned, ['frame_royal_gold']);
    assert.equal(sanitizeEquippedCosmetic('frame_royal_gold', owned, 'profile_frame'), 'frame_royal_gold');
    assert.equal(sanitizeEquippedCosmetic('frame_royal_gold', owned, 'victory_effect'), null);
    assert.equal(sanitizeEquippedCosmetic('frame_blood_moon', owned, 'profile_frame'), null);

    const discordFrames = COSMETICS_CATALOG.filter(
      (c) => c.category === 'profile_frame' && Boolean(c.discordEffect)
    );
    assert.equal(discordFrames.length, 12);
    assert.equal(new Set(discordFrames.map((f) => f.discordEffect)).size, 12);
  });
});
