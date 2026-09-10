import type {Modifier} from './hooks';

export function truncate(value: number, bits = 0): number {
  return bits ? (value >>> 0) % 2 ** bits : value >>> 0;
}

export function modify(value: number, numerator: number, denominator = 1): number {
  const modifier = truncate((numerator * 4096) / denominator);
  return truncate((truncate(value * modifier) + 2048 - 1) / 4096);
}

export function chain(modifier: number, [numerator, denominator]: Modifier): number {
  const previous = truncate(modifier * 4096);
  const next = truncate((numerator * 4096) / denominator);
  return ((previous * next + 2048) >> 12) / 4096;
}
