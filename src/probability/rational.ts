import {refuse} from '../refuse';

export type Rational = {readonly numerator: bigint; readonly denominator: bigint};

export const ZERO: Rational = {numerator: 0n, denominator: 1n};

export const ONE: Rational = {numerator: 1n, denominator: 1n};

export function gcd(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) {
    const next = x % y;
    x = y;
    y = next;
  }
  return x === 0n ? 1n : x;
}

export function lcm(a: bigint, b: bigint): bigint {
  return (a / gcd(a, b)) * b;
}

export function reduce(value: Rational): Rational {
  const divisor = gcd(value.numerator, value.denominator);
  return {numerator: value.numerator / divisor, denominator: value.denominator / divisor};
}

export function rational(numerator: bigint, denominator: bigint): Rational {
  if (denominator === 0n) refuse('a probability over a denominator of zero');
  if (denominator < 0n) return reduce({numerator: -numerator, denominator: -denominator});
  return reduce({numerator, denominator});
}

export function multiply(a: Rational, b: Rational): Rational {
  return reduce({numerator: a.numerator * b.numerator, denominator: a.denominator * b.denominator});
}

export function add(a: Rational, b: Rational): Rational {
  return reduce({
    numerator: a.numerator * b.denominator + b.numerator * a.denominator,
    denominator: a.denominator * b.denominator,
  });
}

export function equals(a: Rational, b: Rational): boolean {
  return a.numerator * b.denominator === b.numerator * a.denominator;
}

export function compare(a: Rational, b: Rational): number {
  const left = a.numerator * b.denominator;
  const right = b.numerator * a.denominator;
  return left < right ? -1 : left > right ? 1 : 0;
}

export function toNumber(value: Rational): number {
  return Number(value.numerator) / Number(value.denominator);
}
