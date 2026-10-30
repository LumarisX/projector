import type {Move} from '@pkmn/data';
import {LAST_ORDER, consultedIn, engagement, statusStates} from '../mechanics';
import type {Affliction, BoostTable, Engagement, Participation, Retort} from '../mechanics';
import type {Distribution} from '../probability';
import {branch, certain, flatMap} from '../probability';
import {refuse} from '../refuse';
import type {Battle, Participant} from '../state';
import {borneAt, clearAt, fainted, vitalsAt, withVitalsAt} from '../state';
import {shifted} from './boosts';
import {afflicted, battleStateKey, takesStatus} from './secondary';
import {hurt} from './self';
import {symbiotic} from './symbiosis';

export function punishers(view: Engagement): readonly Participation[] {
  return consultedIn(view, 'damagingHit')
    .filter(({role, entry}) => role !== 'attacker' && entry.damagingHit !== undefined)
    .map(({entry}) => entry)
    .sort((a, b) => (a.damagingHitOrder ?? LAST_ORDER) - (b.damagingHitOrder ?? LAST_ORDER));
}

type Punisher = {
  readonly order: number;
  readonly holder: 'attacker' | 'target';
  readonly answer: (view: Engagement, move: Move, damage: number) => Retort | null;
};

function answering(view: Engagement): readonly Punisher[] {
  const found: Punisher[] = [];
  for (const {role, entry} of consultedIn(view, 'damagingHit')) {
    const order = entry.damagingHitOrder ?? LAST_ORDER;
    const answer = role === 'attacker' ? entry.sourceDamagingHit : entry.damagingHit;
    if (answer !== undefined) found.push({order, holder: role === 'attacker' ? 'attacker' : 'target', answer});
  }
  return found.sort((a, b) => a.order - b.order);
}

function contested(punishers: readonly Punisher[], fired: (punisher: Punisher) => boolean): boolean {
  return punishers.some(
    first => first.holder === 'attacker' && fired(first) && punishers.some(other => other.holder === 'target' && other.order === first.order && fired(other))
  );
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
    states: takesStatus(view, move, status) ? statusStates(battle.build.gen, status) : null,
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
  return symbiotic(withVitalsAt(boosted, holder, {...vitals, item: null, lastItem: item}), holder);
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

export type Dealt = {
  readonly target: Participant;
  readonly dealt: number;
};

type Placed = Punisher & Dealt & {readonly index: number};

function placed(battle: Battle, place: Participant, move: Move, hits: readonly Dealt[]): readonly Placed[] {
  const found: Placed[] = [];
  for (const [index, {target, dealt}] of hits.entries()) {
    const view = engagement(battle, place, target);
    const ordered = answering(view);
    if (contested(ordered, punisher => punisher.answer(view, move, dealt) !== null)) {
      refuse(`both sides answer the hit from "${move.name}" at the same point, and which goes first is decided by speed, which this does not model`);
    }
    for (const punisher of ordered) found.push({...punisher, target, dealt, index});
  }
  return found.sort((a, b) => a.order - b.order || a.index - b.index);
}

export function punishedAll(battle: Battle, place: Participant, move: Move, hits: readonly Dealt[]): Distribution<Battle> {
  let running = certain(battle, battleStateKey);
  for (const punisher of placed(battle, place, move, hits)) {
    const {target, dealt} = punisher;
    running = flatMap(running, battleStateKey, next => {
      const retort = punisher.answer(engagement(next, place, target), move, dealt);
      if (retort === null) return certain(next, battleStateKey);
      return punisher.holder === 'target' ? retorted(next, target, place, move, retort) : retorted(next, place, target, move, retort);
    });
  }
  return running;
}

export function punished(battle: Battle, place: Participant, target: Participant, move: Move, dealt: number): Distribution<Battle> {
  return punishedAll(battle, place, move, [{target, dealt}]);
}
