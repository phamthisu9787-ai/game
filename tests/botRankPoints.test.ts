import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getBotWinRankPoints } from '../src/game/ranks';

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
