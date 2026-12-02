/**
 * Plan Hook 7: money is a whole number of the smallest currency unit (kobo, cents,
 * pesewas) together with its currency code. There are no decimals anywhere.
 *
 * Every operation is exact integer arithmetic. Anything that would leave the safe
 * integer range throws instead of silently losing precision, and mixing two
 * currencies throws instead of guessing a conversion.
 */
export interface Money {
  readonly amountMinor: number;
  readonly currency: string;
}

/** How a fractional minor unit is resolved. Always stated by the caller; there is no default. */
export type RoundingMode = 'half_even' | 'toward_zero' | 'away_from_zero';

const CURRENCY_CODE = /^[A-Z]{3}$/;
const MAX_ALLOCATION_PARTS = 10_000;
const BIG_ZERO = BigInt(0);
const BIG_ONE = BigInt(1);
const BIG_TWO = BigInt(2);
const BASIS_POINTS_PER_WHOLE = BigInt(10_000);
const BIG_MAX_SAFE = BigInt(Number.MAX_SAFE_INTEGER);
const BIG_MIN_SAFE = BigInt(Number.MIN_SAFE_INTEGER);

function toSafeNumber(value: bigint): number {
  if (value > BIG_MAX_SAFE || value < BIG_MIN_SAFE) {
    throw new RangeError('money amount is outside the safe integer range');
  }
  return Number(value);
}

/** Builds a validated, frozen Money value. */
export function money(amountMinor: number, currency: string): Money {
  if (typeof amountMinor !== 'number' || !Number.isSafeInteger(amountMinor)) {
    throw new RangeError('money amount must be a safe integer count of minor units');
  }
  if (typeof currency !== 'string' || !CURRENCY_CODE.test(currency)) {
    throw new TypeError('currency must be a three-letter uppercase code');
  }
  // Adding zero turns negative zero into positive zero.
  return Object.freeze({ amountMinor: amountMinor + 0, currency });
}

function requireSameCurrency(a: Money, b: Money): void {
  if (a.currency !== b.currency) {
    throw new TypeError('money values in different currencies cannot be combined');
  }
}

export function addMoney(a: Money, b: Money): Money {
  requireSameCurrency(a, b);
  return money(toSafeNumber(BigInt(a.amountMinor) + BigInt(b.amountMinor)), a.currency);
}

export function subtractMoney(a: Money, b: Money): Money {
  requireSameCurrency(a, b);
  return money(toSafeNumber(BigInt(a.amountMinor) - BigInt(b.amountMinor)), a.currency);
}

export function negateMoney(value: Money): Money {
  return money(-value.amountMinor, value.currency);
}

/** Returns -1, 0 or 1. Different currencies are never comparable. */
export function compareMoney(a: Money, b: Money): -1 | 0 | 1 {
  requireSameCurrency(a, b);
  if (a.amountMinor === b.amountMinor) return 0;
  return a.amountMinor < b.amountMinor ? -1 : 1;
}

export function isZeroMoney(value: Money): boolean {
  return value.amountMinor === 0;
}

/**
 * Multiplies by a whole number of basis points (100 basis points is 1 percent),
 * resolving any fraction of a minor unit with the stated rounding mode.
 * Used for taxes, fees and revenue splits.
 */
export function scaleByBasisPoints(value: Money, basisPoints: number, rounding: RoundingMode): Money {
  if (!Number.isSafeInteger(basisPoints) || basisPoints < 0) {
    throw new RangeError('basis points must be a non-negative safe integer');
  }
  const negative = value.amountMinor < 0;
  const scaled = BigInt(Math.abs(value.amountMinor)) * BigInt(basisPoints);
  const quotient = scaled / BASIS_POINTS_PER_WHOLE;
  const remainder = scaled % BASIS_POINTS_PER_WHOLE;

  let rounded = quotient;
  if (remainder !== BIG_ZERO) {
    if (rounding === 'away_from_zero') {
      rounded = quotient + BIG_ONE;
    } else if (rounding === 'half_even') {
      const twice = remainder * BIG_TWO;
      const roundUp = twice > BASIS_POINTS_PER_WHOLE ||
        (twice === BASIS_POINTS_PER_WHOLE && quotient % BIG_TWO === BIG_ONE);
      if (roundUp) rounded = quotient + BIG_ONE;
    } else if (rounding !== 'toward_zero') {
      throw new TypeError('unknown rounding mode');
    }
  }
  return money(toSafeNumber(negative ? -rounded : rounded), value.currency);
}

/**
 * Splits a total in proportion to whole-number weights so the parts always add up
 * to exactly the total. Leftover minor units go one each to the largest fractional
 * remainders; ties go to the lowest index, so the result is deterministic.
 */
export function allocateMoney(total: Money, weights: readonly number[]): Money[] {
  if (weights.length === 0 || weights.length > MAX_ALLOCATION_PARTS) {
    throw new RangeError(`allocation needs between 1 and ${MAX_ALLOCATION_PARTS} weights`);
  }
  let weightSum = BIG_ZERO;
  for (const weight of weights) {
    if (!Number.isSafeInteger(weight) || weight < 0) {
      throw new RangeError('allocation weights must be non-negative safe integers');
    }
    weightSum += BigInt(weight);
  }
  if (weightSum === BIG_ZERO) throw new RangeError('at least one allocation weight must be positive');

  const negative = total.amountMinor < 0;
  const magnitude = BigInt(Math.abs(total.amountMinor));
  const shares = weights.map((weight) => (magnitude * BigInt(weight)) / weightSum);
  const remainders = weights.map((weight) => (magnitude * BigInt(weight)) % weightSum);

  let leftover = magnitude;
  for (const share of shares) leftover -= share;

  const order = weights.map((_, index) => index).sort((a, b) => {
    const ra = remainders[a] as bigint;
    const rb = remainders[b] as bigint;
    if (ra === rb) return a - b;
    return rb > ra ? 1 : -1;
  });
  for (const index of order) {
    if (leftover === BIG_ZERO) break;
    shares[index] = (shares[index] as bigint) + BIG_ONE;
    leftover -= BIG_ONE;
  }

  return shares.map((share) => money(toSafeNumber(negative ? -share : share), total.currency));
}
