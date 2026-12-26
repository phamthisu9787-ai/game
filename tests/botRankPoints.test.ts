import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  getBossLossRankPoints,
  getBossWinRankPoints,
  getBotLossRankPoints,
  getBotWinRankPoints,
} from '../src/game/ranks';

describe('RP thắng Bot theo thể thức', () => {
  it('Bo3 giữ đúng mức chuẩn cũ', () => {
    assert.equal(getBotWinRankPoints('normal', 3), 5);
    assert.equal(getBotWinRankPoints('hard', 3), 10);
    assert.equal(getBotWinRankPoints('expert', 3), 20);
  });
  it('Bo1 ít hơn, Bo5 nhiều hơn Bo3', () => {
    for (const d of ['normal', 'hard', 'expert']) {
      assert.ok(getBotWinRankPoints(d, 1) < getBotWinRankPoints(d, 3));
      assert.ok(getBotWinRankPoints(d, 5) > getBotWinRankPoints(d, 3));
    }
    assert.equal(getBotWinRankPoints('expert', 1), 10);
    assert.equal(getBotWinRankPoints('expert', 5), 30);
  });
  it('Bo15 không cày thêm so với Bo5; Easy luôn 0 RP', () => {
    assert.equal(getBotWinRankPoints('expert', 15), getBotWinRankPoints('expert', 5));
    assert.equal(getBotWinRankPoints('easy', 5), 0);
  });
  it('Không truyền số hiệp thì coi như Bo3', () => {
    assert.equal(getBotWinRankPoints('hard'), 10);
  });
});

describe('RP thua Bot & Boss theo độ khó và BO', () => {
  it('Thua Bot trừ RP theo độ khó và BO; Easy luôn 0 RP', () => {
    assert.equal(getBotLossRankPoints('easy', 3), 0);
    assert.equal(getBotLossRankPoints('normal', 3), -3);
    assert.equal(getBotLossRankPoints('hard', 3), -6);
    assert.equal(getBotLossRankPoints('expert', 3), -10);
    assert.ok(getBotLossRankPoints('expert', 1) > getBotLossRankPoints('expert', 3));
    assert.ok(getBotLossRankPoints('expert', 5) < getBotLossRankPoints('expert', 3));
    assert.equal(getBotLossRankPoints('expert', 1), -5);
    assert.equal(getBotLossRankPoints('expert', 5), -15);
    assert.equal(getBotLossRankPoints('expert', 15), getBotLossRankPoints('expert', 5));
  });
  it('Thua Boss trừ RP theo độ khó (và nhân BO khi nhiều hiệp)', () => {
    assert.equal(getBossLossRankPoints('easy'), -5);
    assert.equal(getBossLossRankPoints('normal'), -15);
    assert.equal(getBossLossRankPoints('hard'), -30);
    assert.equal(getBossLossRankPoints('expert'), -50);
    assert.equal(getBossLossRankPoints('expert', 5), -75);
    assert.ok(getBossWinRankPoints('expert', false) > Math.abs(getBossLossRankPoints('expert')));
  });
});
