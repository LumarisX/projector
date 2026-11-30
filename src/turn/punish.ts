import type {ID, Move} from '@pkmn/data';
import {LAST_ORDER, consultedIn, engagement, knobsOf, statusStates} from '../mechanics';
import type {Affliction, Answering, BoostTable, Chance, Engagement, Retort} from '../mechanics';
import type {Distribution} from '../probability';
import {branch, certain, flatMap} from '../probability';
import {known, refuse} from '../refuse';
import type {Battle, Participant} from '../state';
import {borneAt, clearAt, fainted, opposing, vitalsAt, withItemSpent, withVitalsAt} from '../state';
import {abilitiesSwapped, abilitySet} from './abilitychange';
import {layerAdded, volatileOpened} from './conditions';
import {terrainBrought, weatherBrought} from './start';
import {formeChanged} from './forme';
import {shifted} from './boosts';
import {afflicted, battleStateKey, takesStatus, takesVolatile} from './secondary';
import {hurt} from './self';
import {symbiotic} from './symbiosis';

export function punishers(view: Engagement): readonly Answering<'damagingHit'>[] {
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
    states: takesStatus(view, move, status) ? statusStates(knobsOf(battle), status) : null,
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
  return symbiotic(withVitalsAt(boosted, holder, withItemSpent(vitals)), holder);
}

function popped(battle: Battle, holder: Participant): Battle {
  const vitals = vitalsAt(battle, holder);
  if (vitals.item === null) return battle;
  return symbiotic(withVitalsAt(battle, holder, {...vitals, item: null}), holder);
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
    case 'pop':
      return certain(popped(battle, holder), battleStateKey);
    case 'weather':
      return certain(weatherBrought(battle, holder, retort.id), battleStateKey);
    case 'terrain':
      return certain(terrainBrought(battle, holder, retort.id), battleStateKey);
    case 'layer': {
      const side = attacker.side === holder.side ? opposing(attacker.side) : attacker.side;
      return certain(layerAdded(battle, side, retort.id, retort.most), battleStateKey);
    }
    case 'foeAbility': {
      const ability = known(battle.build.gen.abilities.get(retort.id), `ability "${retort.id}"`);
      return certain(abilitySet(battle, attacker, ability) ?? battle, battleStateKey);
    }
    case 'swapAbilities':
      return certain(abilitiesSwapped(battle, attacker, holder) ?? battle, battleStateKey);
    case 'volatile':
      return certain(volatileOpened(battle, holder, retort.id), battleStateKey);
    case 'foeVolatile':
      return standing ? openedOnFoe(battle, holder, attacker, move, retort.id, retort.chance) : certain(battle, battleStateKey);
    case 'mutualVolatile':
      return certain(volatileOpened(volatileOpened(battle, attacker, retort.id), holder, retort.id), battleStateKey);
    case 'forme':
      return certain(formeChanged(battle, holder, retort.forme, false), battleStateKey);
    case 'sequence':
      return retort.steps.reduce<Distribution<Battle>>(
        (sofar, step) => flatMap(sofar, battleStateKey, next => retorted(next, holder, attacker, move, step)),
        certain(battle, battleStateKey)
      );
  }
}

function openedOnFoe(battle: Battle, holder: Participant, attacker: Participant, move: Move, id: ID, chance: Chance): Distribution<Battle> {
  if (!takesVolatile(engagement(battle, holder, attacker), move, id)) return certain(battle, battleStateKey);
  const [lands, outOf] = chance;
  return branch(
    [
      {value: volatileOpened(battle, attacker, id, {stillToMove: false, moving: true, source: holder}), weight: BigInt(lands)},
      {value: battle, weight: BigInt(outOf - lands)},
    ],
    battleStateKey
  );
}

export type Dealt = {
  readonly target: Participant;
  readonly dealt: number;
};

type Placed = Punisher & Dealt & {readonly index: number};

function placed(before: Battle, battle: Battle, place: Participant, move: Move, hits: readonly Dealt[]): readonly Placed[] {
  const found: Placed[] = [];
  for (const [index, {target, dealt}] of hits.entries()) {
    const view = engagement(battle, place, target);
    const ordered = answering(engagement(before, place, target));
    if (contested(ordered, punisher => punisher.answer(view, move, dealt) !== null)) {
      refuse(`both sides answer the hit from "${move.name}" at the same point, and which goes first is decided by speed, which this does not model`);
    }
    for (const punisher of ordered) found.push({...punisher, target, dealt, index});
  }
  return found.sort((a, b) => a.order - b.order || a.index - b.index);
}

export function punishedAll(battle: Battle, place: Participant, move: Move, hits: readonly Dealt[], before: Battle = battle): Distribution<Battle> {
  let running = certain(battle, battleStateKey);
  for (const punisher of placed(before, battle, place, move, hits)) {
    const {target, dealt} = punisher;
    running = flatMap(running, battleStateKey, next => {
      const retort = punisher.answer(engagement(next, place, target), move, dealt);
      if (retort === null) return certain(next, battleStateKey);
      return punisher.holder === 'target' ? retorted(next, target, place, move, retort) : retorted(next, place, target, move, retort);
    });
  }
  return running;
}

export function punished(battle: Battle, place: Participant, target: Participant, move: Move, dealt: number, before: Battle = battle): Distribution<Battle> {
  return punishedAll(battle, place, move, [{target, dealt}], before);
}
