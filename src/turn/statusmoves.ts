import type {Ability, ID, Move} from '@pkmn/data';
import {POWDER, SLEEP, acrossSides, defending, engagement, hasAbility, knobsOf, modify, movesOf, plusOrMinus, scope, selfVitals, statusStates, typeBlocks} from '../mechanics';
import type {BoostTable, Engagement} from '../mechanics';
import type {Distribution} from '../probability';
import {certain, evenly, flatMap, map} from '../probability';
import type {Battle, ConditionScalar, Participant} from '../state';
import {
  borneAt,
  buildAt,
  clearAt,
  condition,
  fainted,
  hasCondition,
  maxhp,
  moveActionAt,
  places,
  pp,
  samePlace,
  sameSlot,
  slotAt,
  vitalsAt,
  withReorder,
  withVitalsAt,
  writeAt,
} from '../state';
import {refuse} from '../refuse';
import {lands} from './accuracy';
import {abilitiesSwapped, abilitySet, flagged} from './abilitychange';
import {allySwitched} from './allyswitch';
import {forcesSwitch, pulled, switchable} from './drag';
import {ejectingAsBefore} from './eject';
import {canPivot, selfSwitches} from './pivot';
import {shifted} from './boosts';
import {
  boostingOf,
  chargingOf,
  healingOf,
  inflictingOf,
  opened,
  sets,
  settingOf,
  startedState,
  volatileOpened,
  volatilingOf,
  type Share,
} from './conditions';
import {executionKey, landedAmong, noTarget, settled, type Execution} from './execution';
import {mended} from './heal';
import {immuneByType} from './immunity';
import {stallRaised, stalled, type Queued} from './protect';
import {typeShifted} from './protean';
import {afflicted, battleStateKey, puppeted, takesStatus, takesVolatile, volatileStates} from './secondary';
import {attacked, crewOf, doubles, struckBy, targeting} from './target';
import {failsToTry} from './try';
import {SUBSTITUTE, tryHit} from './tryhit';
import {declaredMove} from './variant';

export const NO_EFFECT: readonly string[] = ['celebrate', 'holdhands', 'splash'];

function boostMove(battle: Battle, place: Participant, move: Move, wanted: BoostTable): Distribution<Execution> {
  const target = attacked(battle, place, move);
  if (fainted(vitalsAt(battle, target))) return noTarget(battle);
  const tried = tryHit(battle, place, move);
  if (tried.stopped) return settled(tried.battle, false);
  if (immuneToPowder(engagement(battle, place, target), move)) return settled(battle, false);
  return flatMap(lands(battle, place, move), executionKey, landed => {
    if (!landed) return settled(battle, false);
    const shift = shifted(battle, place, target, move, wanted);
    return settled(shift.battle, shift.moved);
  });
}

function immuneToPowder(view: Engagement, move: Move): boolean {
  if (move.flags['powder'] !== 1 || !acrossSides(view)) return false;
  return typeBlocks(knobsOf(view.state), POWDER, selfVitals(defending(view)).types);
}

function stateKey(state: {readonly [key: string]: ConditionScalar}): string {
  return JSON.stringify(state);
}

function inflictMove(battle: Battle, place: Participant, move: Move, status: ID): Distribution<Execution> {
  const target = attacked(battle, place, move);
  if (fainted(vitalsAt(battle, target))) return noTarget(battle);
  const tried = tryHit(battle, place, move);
  if (tried.stopped) return settled(tried.battle, false);
  const view = engagement(battle, place, target);
  if (immuneByType(view, move) || immuneToPowder(view, move)) return settled(battle, false);
  return flatMap(lands(battle, place, move), executionKey, landed => {
    if (!landed || !takesStatus(view, move, status)) return settled(battle, false);
    return flatMap(evenly(statusStates(knobsOf(battle), status), stateKey), executionKey, state =>
      flatMap(
        evenly(puppeted(afflicted(battle, target, status, state, place, `the move "${move.name}"`), place, target, status, move), battleStateKey),
        executionKey,
        after => settled(after, true)
      )
    );
  });
}

type State = {readonly [key: string]: ConditionScalar};

function stillToMove(battle: Battle, target: Participant, queued: Queued): boolean {
  const pending = battle.active?.pending;
  return pending === undefined ? queued === true : pending.some(place => samePlace(place, target));
}

function opening(battle: Battle, target: Participant, volatile: ID, state: State, queued: Queued): State | null {
  const source = battle.active?.user;
  if (source === undefined) throw new Error(`the volatile "${volatile}" opened outside a move`);
  return startedState(battle, target, volatile, state, {stillToMove: stillToMove(battle, target, queued), moving: false, source});
}

const RESTARTED: readonly string[] = ['helpinghand'];

function volatileMove(battle: Battle, place: Participant, move: Move, volatile: ID, queued: Queued): Distribution<Execution> {
  const target = attacked(battle, place, move);
  if (fainted(vitalsAt(battle, target))) return noTarget(battle);
  const tried = tryHit(battle, place, move);
  if (tried.stopped) return settled(tried.battle, false);
  if (RESTARTED.includes(volatile) && hasCondition(vitalsAt(battle, target).volatiles, volatile)) {
    refuse(`the move "${move.name}" restarts "${volatile}" on a Pokemon that already has it, which this does not model`);
  }
  const view = engagement(battle, place, target);
  if (immuneToPowder(view, move)) return settled(battle, false);
  return flatMap(lands(battle, place, move), executionKey, landed => {
    if (!landed || !takesVolatile(view, move, volatile)) return settled(battle, false);
    const started = opened(battle, target, volatile);
    return flatMap(evenly(volatileStates(started, volatile), stateKey), executionKey, state => {
      const begun = opening(started, target, volatile, state, queued);
      if (begun === null) return settled(battle, false);
      return settled(writeAt(started, borneAt('volatile', target), condition(volatile, begun), `the move "${move.name}"`), true);
    });
  });
}

function phaseMove(battle: Battle, place: Participant, move: Move): Distribution<Execution> {
  const target = attacked(battle, place, move);
  if (fainted(vitalsAt(battle, target))) return noTarget(battle);
  const tried = tryHit(battle, place, move);
  if (tried.stopped) return settled(tried.battle, false);
  return flatMap(lands(battle, place, move), executionKey, landed => {
    if (!landed || switchable(battle, target.side).length === 0) return settled(battle, false);
    const pull = pulled(battle, place, target);
    return settled(pull.battle, pull.anchor !== 'fails');
  });
}

const PARTING_SHOT = 'partingshot';

const CHILLY_RECEPTION = 'chillyreception';

const TELEPORT = 'teleport';

const BATON_PASS = 'batonpass';

const SHED_TAIL = 'shedtail';

export const PIVOTED: readonly string[] = [PARTING_SHOT, CHILLY_RECEPTION, TELEPORT, BATON_PASS, SHED_TAIL];

const MIRROR_ARMOR = 'mirrorarmor' as ID;

const PARTING_DROPS: BoostTable = {atk: -1, spa: -1};

function partingShot(battle: Battle, place: Participant, move: Move): Distribution<Execution> {
  const target = attacked(battle, place, move);
  if (fainted(vitalsAt(battle, target))) return noTarget(battle);
  const tried = tryHit(battle, place, move);
  if (tried.stopped) return settled(tried.battle, false);
  return flatMap(lands(battle, place, move), executionKey, landed => {
    if (!landed) return settled(battle, false);
    const shift = shifted(battle, place, target, move, PARTING_DROPS);
    return settled(ejectingAsBefore(shift.battle, battle), shift.moved || hasAbility(scope(battle, target), MIRROR_ARMOR));
  });
}

function shedTail(battle: Battle, place: Participant): Distribution<Execution> {
  const vitals = vitalsAt(battle, place);
  const max = maxhp(buildAt(battle, place));
  if (!canPivot(battle, place) || hasCondition(vitals.volatiles, SUBSTITUTE) || vitals.hp <= Math.ceil(max / 2)) return settled(battle, false);
  const covered = writeAt(battle, borneAt('volatile', place), condition(SUBSTITUTE, {hp: Math.floor(max / 4)}), 'Shed Tail');
  return settled(withVitalsAt(covered, place, {...vitalsAt(covered, place), hp: vitals.hp - Math.ceil(max / 2)}), true);
}

function pivotMove(battle: Battle, place: Participant, move: Move): Distribution<Execution> {
  switch (move.id) {
    case PARTING_SHOT:
      return partingShot(battle, place, move);
    case TELEPORT:
    case BATON_PASS:
      return settled(battle, canPivot(battle, place));
    case SHED_TAIL:
      return shedTail(battle, place);
    case CHILLY_RECEPTION: {
      const setting = settingOf(move);
      if (setting === null) throw new Error('Chilly Reception sets no weather');
      const after = sets(battle, targeting(battle, place, move).at, move, setting, place);
      return settled(after ?? battle, canPivot(battle, place));
    }
    default:
      refuse(`the move "${move.name}" switches its user out in a way this does not model`);
  }
}

type AbilityMove = {
  readonly fails: (battle: Battle, user: Participant, target: Participant) => boolean;
  readonly lands: (battle: Battle, user: Participant, target: Participant) => Battle | null;
};

function abilityOf(battle: Battle, place: Participant): Ability {
  return vitalsAt(battle, place).ability;
}

function named(battle: Battle, id: string): Ability {
  const ability = battle.build.gen.abilities.get(id);
  if (ability === undefined) refuse(`this generation has no ability "${id}"`);
  return ability;
}

function unsuppressable(battle: Battle, place: Participant): boolean {
  return flagged(abilityOf(battle, place), 'cantsuppress');
}

function holdsAbility(battle: Battle, place: Participant, ...ids: readonly string[]): boolean {
  return ids.includes(abilityOf(battle, place).id);
}

function sharing(battle: Battle, user: Participant, target: Participant): boolean {
  return abilityOf(battle, user).id === abilityOf(battle, target).id;
}

function wokenBySeed(battle: Battle, target: Participant): Battle | null {
  const set = abilitySet(battle, target, named(battle, 'insomnia'));
  if (set === null) return null;
  const status = vitalsAt(set, target).status;
  return status !== null && status.id === SLEEP ? clearAt(set, borneAt('status', target), status.id, 'the move "Worry Seed"') : set;
}

function doodled(battle: Battle, user: Participant, target: Participant): Battle | null {
  const copied = abilityOf(battle, target);
  if (flagged(copied, 'failroleplay')) return null;
  let next = battle;
  let changed = false;
  for (const place of places(battle)) {
    if (place.side !== user.side || fainted(vitalsAt(next, place))) continue;
    if (abilityOf(next, place).id === copied.id || unsuppressable(next, place)) continue;
    const set = abilitySet(next, place, copied);
    if (set === null) continue;
    next = set;
    changed = true;
  }
  return changed ? next : null;
}

function abilityMove(battle: Battle, place: Participant, move: Move, changing: AbilityMove): Distribution<Execution> {
  const target = attacked(battle, place, move);
  if (fainted(vitalsAt(battle, target))) return noTarget(battle);
  const tried = tryHit(battle, place, move);
  if (tried.stopped) return settled(tried.battle, false);
  if (changing.fails(battle, place, target)) return settled(battle, false);
  return flatMap(lands(battle, place, move), executionKey, landed => {
    if (!landed) return settled(battle, false);
    const after = changing.lands(battle, place, target);
    return after === null ? settled(battle, false) : settled(after, true);
  });
}

const INSTRUCTED_ORDER = 3;

const UNREPEATABLE: readonly string[] = ['failinstruct', 'charge', 'recharge'];

function queueMove(battle: Battle, place: Participant, move: Move, order: number): Distribution<Execution> {
  const target = attacked(battle, place, move);
  if (fainted(vitalsAt(battle, target))) return noTarget(battle);
  const tried = tryHit(battle, place, move);
  if (tried.stopped) return settled(tried.battle, false);
  return flatMap(lands(battle, place, move), executionKey, landed => {
    if (!landed || !doubles(battle) || !stillToMove(battle, target, null)) return settled(battle, false);
    return settled(withReorder(battle, {slot: slotAt(battle, target), order, repeat: false}), true);
  });
}

function instructMove(battle: Battle, place: Participant, move: Move): Distribution<Execution> {
  const target = attacked(battle, place, move);
  if (fainted(vitalsAt(battle, target))) return noTarget(battle);
  const tried = tryHit(battle, place, move);
  if (tried.stopped) return settled(tried.battle, false);
  const slot = slotAt(battle, target);
  const last = vitalsAt(battle, target).lastMove;
  const repeated = declaredMove(battle, target);
  if (last !== null && last !== repeated.id) {
    refuse(`the move "${move.name}" repeats "${last}", which is not the move its target chose this turn, and this queues no other action`);
  }
  const moved = battle.moved?.some(done => sameSlot(done, slot)) ?? false;
  if (last !== null && !moved && doubles(battle)) {
    refuse(`the move "${move.name}" repeats a move used before the projection, aimed where it was aimed then, which this does not track`);
  }
  const flags = repeated.flags as unknown as {readonly [flag: string]: number | undefined};
  const left = pp(vitalsAt(battle, target), moveActionAt(battle.commitment, target).slot);
  return flatMap(lands(battle, place, move), executionKey, landed => {
    if (!landed || last === null || UNREPEATABLE.some(flag => flags[flag] === 1) || left <= 0) return settled(battle, false);
    return settled(withReorder(battle, {slot, order: INSTRUCTED_ORDER, repeat: true}), true);
  });
}

const PERISHING = 'perishsong' as ID;

function perishMove(battle: Battle, place: Participant, move: Move): Distribution<Execution> {
  let next = battle;
  let answered = false;
  for (const target of places(battle)) {
    if (fainted(vitalsAt(next, target))) continue;
    const tried = tryHit(next, place, move, target);
    next = tried.battle;
    if (tried.stopped) {
      answered = true;
      continue;
    }
    if (hasCondition(vitalsAt(next, target).volatiles, PERISHING)) continue;
    next = volatileOpened(next, target, PERISHING);
    answered = true;
  }
  return settled(next, answered);
}

const JUNGLE_HEALING = 'junglehealing';

const FLUX: BoostTable = {def: 1, spd: 1};

function healed(battle: Battle, target: Participant, share: Share): Battle {
  const full = maxhp(buildAt(battle, target));
  if (vitalsAt(battle, target).hp >= full) return battle;
  return mended(battle, target, Math.round((full * share[0]) / share[1]));
}

function jungleHealed(battle: Battle, target: Participant, cause: string): Battle {
  const mendedBattle = mended(battle, target, modify(maxhp(buildAt(battle, target)), 1, 4));
  const status = vitalsAt(mendedBattle, target).status;
  return status === null ? mendedBattle : clearAt(mendedBattle, borneAt('status', target), status.id, cause);
}

function healMove(battle: Battle, place: Participant, move: Move, share: Share): Distribution<Execution> {
  const target = attacked(battle, place, move);
  if (fainted(vitalsAt(battle, target))) return noTarget(battle);
  const tried = tryHit(battle, place, move);
  if (tried.stopped) return settled(tried.battle, false);
  return flatMap(lands(battle, place, move), executionKey, landed => {
    if (!landed) return settled(battle, false);
    const after = healed(battle, target, share);
    return settled(after, after !== battle);
  });
}

function fluxMove(battle: Battle, place: Participant, move: Move): Distribution<Execution> {
  const charged = places(battle).filter(held => held.side === place.side && !fainted(vitalsAt(battle, held)) && plusOrMinus(scope(battle, held)));
  if (charged.length === 0) return settled(battle, false);
  let next = battle;
  let moved = false;
  for (const held of charged) {
    const shift = shifted(next, place, held, move, FLUX);
    next = shift.battle;
    moved = moved || shift.moved;
  }
  return settled(next, moved);
}

function affectedBy(battle: Battle, place: Participant, target: Participant, move: Move, queued: Queued): Distribution<Battle> {
  const cause = `the move "${move.name}"`;
  const wanted = boostingOf(move);
  if (wanted !== null) return certain(shifted(battle, place, target, move, wanted).battle, battleStateKey);
  const share = healingOf(move);
  if (share !== null) return certain(healed(battle, target, share), battleStateKey);
  if (move.id === JUNGLE_HEALING) return certain(jungleHealed(battle, target, cause), battleStateKey);
  const view = engagement(battle, place, target);
  const status = inflictingOf(move);
  if (status !== null) {
    if (!takesStatus(view, move, status)) return certain(battle, battleStateKey);
    return flatMap(evenly(statusStates(knobsOf(battle), status), stateKey), battleStateKey, state =>
      evenly(puppeted(afflicted(battle, target, status, state, place, cause), place, target, status, move), battleStateKey)
    );
  }
  const volatile = volatilingOf(move);
  if (volatile === null) refuse(`the status move "${move.name}" reaches more than one Pokemon with an effect this does not model yet`);
  if (!takesVolatile(view, move, volatile)) return certain(battle, battleStateKey);
  const started = opened(battle, target, volatile);
  return map(evenly(volatileStates(started, volatile), stateKey), battleStateKey, state => {
    const begun = opening(started, target, volatile, state, queued);
    return begun === null ? battle : writeAt(started, borneAt('volatile', target), condition(volatile, begun), cause);
  });
}

function spreadStatus(battle: Battle, place: Participant, move: Move, targets: readonly Participant[], queued: Queued): Distribution<Execution> {
  let tried = battle;
  const open: Participant[] = [];
  for (const target of targets) {
    const attempt = tryHit(tried, place, move, target);
    tried = attempt.battle;
    const view = engagement(tried, place, target);
    if (!attempt.stopped && !immuneByType(view, move) && !immuneToPowder(view, move)) open.push(target);
  }
  if (open.length === 0) return settled(tried, false);
  return flatMap(landedAmong(tried, place, move, open), executionKey, landed => {
    if (landed.length === 0) return settled(tried, false);
    let running = certain(tried, battleStateKey);
    for (const target of landed) running = flatMap(running, battleStateKey, next => affectedBy(next, place, target, move, queued));
    return flatMap(running, executionKey, next => settled(next, true));
  });
}

function stallMove(battle: Battle, place: Participant, move: Move, queued: Queued): Distribution<Execution> {
  return flatMap(stalled(battle, place, move, queued), executionKey, stalling =>
    settled(stalling.held ? typeShifted(stalling.battle, place, move) : stalling.battle, stalling.held)
  );
}

function guardMove(battle: Battle, place: Participant, move: Move, queued: Queued): Distribution<Execution> {
  if (queued === null) refuse(`the move "${move.name}" fails if nothing moves after it, and in doubles what moves last is outside the projection`);
  if (!queued) return settled(battle, false);
  const setting = settingOf(move);
  if (setting === null) refuse(`the move "${move.name}" names no side condition to set`);
  const prepared = typeShifted(battle, place, move);
  const after = sets(prepared, targeting(prepared, place, move).at, move, setting, place);
  if (after === null) refuse(`the move "${move.name}" is already up on its user's side, and whether a second one still raises the stall counter is not modelled`);
  return settled(stallRaised(after, place, move), true);
}

function allySwitchMove(battle: Battle, place: Participant, move: Move): Distribution<Execution> {
  return flatMap(allySwitched(battle, place, move), executionKey, switching => settled(switching.battle, switching.swapped));
}

export type Performer = (battle: Battle, place: Participant, move: Move, queued: Queued) => Distribution<Execution>;

export type Performed = {
  readonly covers: readonly string[];
  readonly perform?: Performer;
  readonly preparesItself?: boolean;
};

function reordering(order: number): Performer {
  return (battle, place, move) => queueMove(battle, place, move, order);
}

function changingAbility(changing: AbilityMove): Performer {
  return (battle, place, move) => abilityMove(battle, place, move, changing);
}

export const PERFORMED: {readonly [id: string]: Performed} = {
  wideguard: {covers: ['onTry', 'onHitSide'], perform: guardMove, preparesItself: true},
  quickguard: {covers: ['onTry', 'onHitSide'], perform: guardMove, preparesItself: true},
  allyswitch: {covers: ['onPrepareHit', 'onHit'], perform: allySwitchMove, preparesItself: true},
  magneticflux: {covers: ['onHitSide'], perform: fluxMove},
  afteryou: {covers: ['onHit'], perform: reordering(3)},
  quash: {covers: ['onHit'], perform: reordering(201)},
  instruct: {covers: ['onHit'], perform: instructMove},
  perishsong: {covers: ['onHitField'], perform: perishMove},
  junglehealing: {covers: ['onHit']},
  worryseed: {
    covers: ['onTryImmunity', 'onTryHit', 'onHit'],
    perform: changingAbility({
      fails: (battle, _user, target) => unsuppressable(battle, target) || holdsAbility(battle, target, 'truant', 'insomnia'),
      lands: (battle, _user, target) => wokenBySeed(battle, target),
    }),
  },
  simplebeam: {
    covers: ['onTryHit', 'onHit'],
    perform: changingAbility({
      fails: (battle, _user, target) => unsuppressable(battle, target) || holdsAbility(battle, target, 'simple', 'truant'),
      lands: (battle, _user, target) => abilitySet(battle, target, named(battle, 'simple')),
    }),
  },
  entrainment: {
    covers: ['onTryHit', 'onHit'],
    perform: changingAbility({
      fails: (battle, user, target) =>
        sharing(battle, user, target) ||
        unsuppressable(battle, target) ||
        holdsAbility(battle, target, 'truant') ||
        flagged(abilityOf(battle, user), 'noentrain'),
      lands: (battle, user, target) => abilitySet(battle, target, abilityOf(battle, user)),
    }),
  },
  roleplay: {
    covers: ['onTryHit', 'onHit'],
    perform: changingAbility({
      fails: (battle, user, target) => sharing(battle, user, target) || flagged(abilityOf(battle, target), 'failroleplay') || unsuppressable(battle, user),
      lands: (battle, user, target) => abilitySet(battle, user, abilityOf(battle, target)),
    }),
  },
  skillswap: {
    covers: ['onHit'],
    perform: changingAbility({fails: () => false, lands: (battle, user, target) => abilitiesSwapped(battle, user, target)}),
  },
  doodle: {
    covers: ['onHit'],
    perform: changingAbility({fails: () => false, lands: doodled}),
  },
};

export function preparesItself(battle: Battle, move: Move): boolean {
  return move.stallingMove === true || movesOf(battle).performed[move.id]?.preparesItself === true;
}

export function statusMove(battle: Battle, place: Participant, move: Move, queued: Queued): Distribution<Execution> {
  if (move.stallingMove === true) return stallMove(battle, place, move, queued);
  if (failsToTry(battle, place, move)) return settled(battle, false);
  const own = movesOf(battle).performed[move.id]?.perform;
  if (own !== undefined) return own(battle, place, move, queued);
  if (selfSwitches(move)) return pivotMove(battle, place, move);
  const spread = struckBy(battle, place, move);
  if (spread.length > 1) return spreadStatus(battle, place, move, spread, queued);
  const crew = crewOf(battle, place, move);
  if (crew.length > 0) return spreadStatus(battle, place, move, crew, queued);
  if (forcesSwitch(move)) return phaseMove(battle, place, move);
  const share = healingOf(move);
  if (share !== null) return healMove(battle, place, move, share);
  const at = targeting(battle, place, move).at;
  const setting = settingOf(move);
  if (setting !== null) {
    const after = sets(battle, at, move, setting, place);
    return after === null ? settled(battle, false) : settled(after, true);
  }
  const charging = chargingOf(move);
  if (charging !== null) {
    return map(boostMove(battle, place, move, charging.boosts), executionKey, execution => ({
      battle: volatileOpened(execution.battle, place, charging.volatile),
      landed: true,
    }));
  }
  const wanted = boostingOf(move);
  if (wanted !== null) return boostMove(battle, place, move, wanted);
  const inflicted = inflictingOf(move);
  if (inflicted !== null) return inflictMove(battle, place, move, inflicted);
  const volatile = volatilingOf(move);
  if (volatile !== null) return volatileMove(battle, place, move, volatile, queued);
  if (!NO_EFFECT.includes(move.id)) refuse(`the move "${move.name}" changes the battle in ways this does not model`);
  return settled(battle, true);
}
