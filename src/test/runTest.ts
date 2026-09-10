import {Generations, type Dex as DexInterface} from '@pkmn/data';
import {Dex} from '@pkmn/dex';
import {add, buildAt, executeMove, maxhp, participant, resolve, support, toNumber, vitalsAt, type Rational} from '@pdz/projector';

const gen = new Generations(Dex as unknown as DexInterface).get(9);

const battle = resolve({
  gen,
  p1: {team: {species: 'Garchomp'}, action: 'Scale Shot'},
  p2: {team: {species: 'Blissey'}, action: 'Splash'},
});

const attacker = participant(0, 0);
const defender = participant(1, 0);

const outcomes = support(executeMove(battle, attacker))
  .map(entry => ({hp: vitalsAt(entry.value.battle, defender).hp, probability: entry.probability}))
  .sort((a, b) => a.hp - b.hp);

for (const {hp, probability} of outcomes) {
  console.log(`${hp}\t${probability.numerator}/${probability.denominator}\t${(toNumber(probability) * 100).toFixed(2)}%`);
}

const ZERO: Rational = {numerator: 0n, denominator: 1n};
const BAR_WIDTH = 50;

const cap = maxhp(buildAt(battle, defender));
// const width = Math.max(1, Math.ceil(cap / BINS));
const width = 1;
const digits = String(cap).length;

let fainted = ZERO;
let sawFainted = false;
const buckets = new Map<number, Rational>();
for (const {hp, probability} of outcomes) {
  if (hp === 0) {
    fainted = add(fainted, probability);
    sawFainted = true;
    continue;
  }
  const bucket = Math.floor((hp - 1) / width);
  buckets.set(bucket, add(buckets.get(bucket) ?? ZERO, probability));
}

const maxBucket = Math.floor((cap - 1) / width);
const rows = [];

for (let bucket = 0; bucket <= maxBucket; bucket++) {
  const probability = buckets.get(bucket) ?? ZERO;
  rows.push({
    low: bucket * width + 1,
    high: Math.min(cap, bucket * width + width),
    share: toNumber(probability),
  });
}

if (sawFainted) rows.unshift({low: 0, high: 0, share: toNumber(fainted)});
const peak = Math.max(...rows.map(row => row.share));

console.log(`\nhp out of ${cap}, in bins of ${width}`);
for (const {low, high, share} of rows) {
  const range = (low === high ? String(low) : `${low}-${high}`).padStart(digits * 2 + 1);
  const bar = '#'.repeat(Math.round((share / peak) * BAR_WIDTH)).padEnd(BAR_WIDTH);
  console.log(`${range}  ${bar}  ${(share * 100).toFixed(2)}%`);
}
