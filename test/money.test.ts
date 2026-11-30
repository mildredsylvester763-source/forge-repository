import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  addMoney,
  allocateMoney,
  compareMoney,
  isZeroMoney,
  money,
  negateMoney,
  scaleByBasisPoints,
  subtractMoney,
} from '../src/kernel/money.ts';

describe('money', () => {
  it('builds frozen values and normalises negative zero', () => {
    const value = money(-0, 'NGN');
    assert.equal(Object.is(value.amountMinor, 0), true);
    assert.equal(Object.isFrozen(value), true);
  });

  it('rejects decimals, non-numbers, unsafe integers and bad currency codes', () => {
    assert.throws(() => money(10.5, 'NGN'), RangeError);
    assert.throws(() => money(Number.NaN, 'NGN'), RangeError);
    assert.throws(() => money(Number.POSITIVE_INFINITY, 'NGN'), RangeError);
    assert.throws(() => money(Number.MAX_SAFE_INTEGER + 1, 'NGN'), RangeError);
    assert.throws(() => money('100' as unknown as number, 'NGN'), RangeError);
    assert.throws(() => money(100, 'ngn'), TypeError);
    assert.throws(() => money(100, 'NG'), TypeError);
    assert.throws(() => money(100, ''), TypeError);
  });

  it('adds, subtracts, negates and compares exactly', () => {
    assert.deepEqual(addMoney(money(100, 'USD'), money(250, 'USD')), money(350, 'USD'));
    assert.deepEqual(subtractMoney(money(100, 'USD'), money(250, 'USD')), money(-150, 'USD'));
    assert.deepEqual(negateMoney(money(5, 'USD')), money(-5, 'USD'));
    assert.equal(compareMoney(money(1, 'USD'), money(2, 'USD')), -1);
    assert.equal(compareMoney(money(2, 'USD'), money(2, 'USD')), 0);
    assert.equal(compareMoney(money(3, 'USD'), money(2, 'USD')), 1);
    assert.equal(isZeroMoney(money(0, 'USD')), true);
    assert.equal(isZeroMoney(money(1, 'USD')), false);
  });

  it('never mixes currencies', () => {
    assert.throws(() => addMoney(money(1, 'USD'), money(1, 'NGN')), TypeError);
    assert.throws(() => subtractMoney(money(1, 'USD'), money(1, 'GHS')), TypeError);
    assert.throws(() => compareMoney(money(1, 'USD'), money(1, 'NGN')), TypeError);
  });

  it('throws instead of leaving the safe integer range', () => {
    const max = money(Number.MAX_SAFE_INTEGER, 'USD');
    assert.throws(() => addMoney(max, money(1, 'USD')), RangeError);
    assert.throws(() => subtractMoney(money(-Number.MAX_SAFE_INTEGER, 'USD'), money(1, 'USD')), RangeError);
  });
});

describe('scaleByBasisPoints', () => {
  it('is exact when there is no fraction', () => {
    assert.deepEqual(scaleByBasisPoints(money(20_000, 'NGN'), 750, 'half_even'), money(1_500, 'NGN'));
  });

  it('resolves exact halves to the even neighbour in half_even mode', () => {
    // 1005 x 50% = 502.5 -> 502 (even); 1015 x 50% = 507.5 -> 508 (even); 1001 x 50% = 500.5 -> 500 (even)
    assert.deepEqual(scaleByBasisPoints(money(1_005, 'USD'), 5_000, 'half_even'), money(502, 'USD'));
    assert.deepEqual(scaleByBasisPoints(money(1_015, 'USD'), 5_000, 'half_even'), money(508, 'USD'));
    assert.deepEqual(scaleByBasisPoints(money(1_001, 'USD'), 5_000, 'half_even'), money(500, 'USD'));
  });

  it('rounds above and below the half correctly in half_even mode', () => {
    // 1001 x 51% = 510.51 -> 511; 1001 x 49% = 490.49 -> 490; 999 x 40% = 399.6 -> 400
    assert.deepEqual(scaleByBasisPoints(money(1_001, 'USD'), 5_100, 'half_even'), money(511, 'USD'));
    assert.deepEqual(scaleByBasisPoints(money(1_001, 'USD'), 4_900, 'half_even'), money(490, 'USD'));
    assert.deepEqual(scaleByBasisPoints(money(999, 'USD'), 4_000, 'half_even'), money(400, 'USD'));
  });

  it('honours toward_zero and away_from_zero', () => {
    assert.deepEqual(scaleByBasisPoints(money(999, 'USD'), 1, 'toward_zero'), money(0, 'USD'));
    assert.deepEqual(scaleByBasisPoints(money(999, 'USD'), 1, 'away_from_zero'), money(1, 'USD'));
    assert.deepEqual(scaleByBasisPoints(money(-999, 'USD'), 1, 'away_from_zero'), money(-1, 'USD'));
    assert.deepEqual(scaleByBasisPoints(money(-1_005, 'USD'), 5_000, 'half_even'), money(-502, 'USD'));
  });

  it('stays exact on amounts a floating point multiply would corrupt', () => {
    const big = money(9_007_199_254_740_000, 'USD');
    assert.deepEqual(scaleByBasisPoints(big, 10_000, 'half_even'), big);
  });

  it('rejects bad basis points and unknown rounding', () => {
    assert.throws(() => scaleByBasisPoints(money(1, 'USD'), -1, 'half_even'), RangeError);
    assert.throws(() => scaleByBasisPoints(money(1, 'USD'), 1.5, 'half_even'), RangeError);
    assert.throws(() => scaleByBasisPoints(money(999, 'USD'), 1, 'sideways' as never), TypeError);
  });
});

describe('allocateMoney', () => {
  const sum = (parts: readonly { amountMinor: number }[]) => parts.reduce((total, part) => total + part.amountMinor, 0);

  it('splits evenly and gives the leftover to the lowest index on ties', () => {
    assert.deepEqual(allocateMoney(money(100, 'USD'), [1, 1, 1]), [money(34, 'USD'), money(33, 'USD'), money(33, 'USD')]);
  });

  it('gives leftover units to the largest remainders', () => {
    assert.deepEqual(allocateMoney(money(10, 'USD'), [1, 2]), [money(3, 'USD'), money(7, 'USD')]);
  });

  it('always sums to exactly the total', () => {
    for (const total of [0, 1, 7, 99, 100, 12_345, 1_000_001]) {
      const parts = allocateMoney(money(total, 'NGN'), [3, 5, 11, 0, 2]);
      assert.equal(sum(parts), total);
      assert.equal(parts[3]?.amountMinor, 0);
    }
  });

  it('handles negative totals symmetrically', () => {
    assert.deepEqual(allocateMoney(money(-100, 'USD'), [1, 1, 1]), [money(-34, 'USD'), money(-33, 'USD'), money(-33, 'USD')]);
  });

  it('rejects empty, negative, fractional and all-zero weights', () => {
    assert.throws(() => allocateMoney(money(100, 'USD'), []), RangeError);
    assert.throws(() => allocateMoney(money(100, 'USD'), [1, -1]), RangeError);
    assert.throws(() => allocateMoney(money(100, 'USD'), [1, 0.5]), RangeError);
    assert.throws(() => allocateMoney(money(100, 'USD'), [0, 0]), RangeError);
  });
});
