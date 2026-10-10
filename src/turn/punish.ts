import type {Move} from '@pkmn/data';
import {LAST_ORDER, consultedIn, engagement, statusStates} from '../mechanics';
import type {Affliction, BoostTable, Engagement, Participation, Retort} from '../mechanics';
import type {Distribution} from '../probability';
import {branch, certain, flatMap} from '../probability';
import type {Battle, Participant} from '../state';
import {borneAt, clearAt, fainted, vitalsAt, withVitalsAt} from '../state';
import {shifted} from './boosts';
import {afflicted, battleStateKey, takesStatus} from './secondary';
import {hurt} from './self';

export function punishers(view: Engagement): readonly Participation[] {
  return consultedIn(view, 'damagingHit')
    .map(({entry}) => entry)
    .sort((a, b) => (a.damagingHitOrder ?? LAST_ORDER) - (b.damagingHitOrder ?? LAST_ORDER));
}

function lcm(left: bigint, right: bigint): bigint {
  let a = left;
  let b = right;
  while (b !== 0n) [a, b] = [b, a % b];
  return (left / a) * right;
}

function inflicted(battle: Battle, holder: Participant, attacker: Participant, move: Move, afflictions: readonly Affliction[]): Distribution<Battle> {
  const view = engagement(battle, holder, attacker);
  const arms = afflictions.map(({status, chance}) => ({
    status,
    chance,
    states: takesStatus(view, move, status) ? statusStates(status) : null,
  }));
  let denominator = 1n;
  let spread = 1n;
  for (const {chance, states} of arms) {
    denominator = lcm(denominator, BigInt(chance[1]));
    spread = lcm(spread, BigInt(states === null ? 1 : states.length));
  }
  const options: {value: Battle; weight: bigint}[] = [];
  let untouched = denominator;
  for (const {status, chance, states} of arms) {
    const share = (BigInt(chance[0]) * denominator) / BigInt(chance[1]);
    untouched -= share;
    if (states === null) {
      options.push({value: battle, weight: share * spread});
      continue;
    }
    const each = (share * spread) / BigInt(states.length);
    for (const state of states) options.push({value: afflicted(battle, attacker, status, state, holder, `the move "${move.name}"`), weight: each});
  }
  options.push({value: battle, weight: untouched * spread});
  return branch(options, battleStateKey);
}

function cured(battle: Battle, holder: Participant, move: Move): Battle {
  const status = vitalsAt(battle, holder).status;
  return status === null ? battle : clearAt(battle, borneAt('status', holder), status.id, `the move "${move.name}"`);
}

function usedUp(battle: Battle, holder: Participant, move: Move): Battle {
  const item = vitalsAt(battle, holder).item;
  if (item === null || fainted(vitalsAt(battle, holder))) return battle;
  const boosts = (item as unknown as {readonly boosts?: BoostTable}).boosts;
  const boosted = boosts === undefined ? battle : shifted(battle, holder, holder, move, boosts).battle;
  const vitals = vitalsAt(boosted, holder);
  return withVitalsAt(boosted, holder, {...vitals, item: null, lastItem: item});
}

function retorted(battle: Battle, holder: Participant, attacker: Participant, move: Move, retort: Retort): Distribution<Battle> {
  const standing = !fainted(vitalsAt(battle, attacker));
  switch (retort.kind) {
    case 'hurt':
      return certain(standing ? hurt(battle, attacker, move, 'punishment', retort.amount) : battle, battleStateKey);
    case 'boost':
      return certain(shifted(battle, holder, holder, move, retort.boosts).battle, battleStateKey);
    case 'foeBoost':
      return certain(standing ? shifted(battle, holder, attacker, move, retort.boosts).battle : battle, battleStateKey);
    case 'inflict':
      return standing ? inflicted(battle, holder, attacker, move, retort.afflictions) : certain(battle, battleStateKey);
    case 'cure':
      return certain(cured(battle, holder, move), battleStateKey);
    case 'useItem':
      return certain(usedUp(battle, holder, move), battleStateKey);
  }
}

export function punished(battle: Battle, place: Participant, target: Participant, move: Move, dealt: number): Distribution<Battle> {
  let running = certain(battle, battleStateKey);
  for (const entry of punishers(engagement(battle, place, target))) {
    running = flatMap(running, battleStateKey, next => {
      const retort = entry.damagingHit?.(engagement(next, place, target), move, dealt) ?? null;
      return retort === null ? certain(next, battleStateKey) : retorted(next, target, place, move, retort);
    });
  }
  return running;
}
