import type {Ability, ID, Move} from '@pkmn/data';
import {
  CONDITIONS,
  FREEZE,
  POWDER,
  SLEEP,
  acrossSides,
  consultedBy,
  consultedIn,
  defending,
  engagement,
  modify,
  plusOrMinus,
  scope,
  selfVitals,
  statusStates,
  typeBlocks,
} from '../mechanics';
import type {BoostTable, Engagement, Landing, Participation} from '../mechanics';
import type {Distribution} from '../probability';
import {certain, evenly, flatMap, label, map} from '../probability';
import type {Battle, ConditionScalar, Participant} from '../state';
import {
  actionAt,
  borneAt,
  buildAt,
  clearAt,
  condition,
  fainted,
  hasCondition,
  maxhp,
  samePlace,
  sameSlot,
  slotAt,
  withMoved,
  withReorder,
  places,
  pp,
  vitalsAt,
  vitalsKey,
  withActive,
  withPp,
  withStanding,
  withVitalsAt,
  withoutActive,
  writeAt,
} from '../state';
import {enduring, interceptors, struck} from './endure';
import {critical} from './crit';
import {damagesAt, typeModOf, weakened} from './damage';
import {eatenAt, updated} from './update';
import {bonded, bondedHit, declaredHits} from './hits';
import {lands} from './accuracy';
import {refuse} from '../refuse';
import {punished, punishedAll} from './punish';
import {backlashed, drained, recoiled, selfDropped, selfEffects, selfRaised, tolled, type SelfEffects} from './self';
import {pickpocketed, pilfered} from './steal';
import {inherited, knockedOut} from './faint';
import {stallRaised, stalled, type Queued} from './protect';
import {declaredMove, resolvedMoves} from './variant';
import {attacked, crewOf, doubles, struckBy, targeting} from './target';
import {boostingOf, carriedToTarget, declares, healingOf, inflictingOf, opened, sets, settingOf, volatilingOf, type Share} from './conditions';
import {mended} from './heal';
import {attempted, chosen} from './prevent';
import {failsToTry} from './try';
import {afflicted, battleStateKey, secondaries, takesStatus, takesVolatile, volatileStates} from './secondary';
import {copiesApplied, shifted} from './boosts';
import {tryHit} from './tryhit';
import {restarted} from './restart';
import {bystanding} from './bystanders';
import {immuneByType} from './immunity';
import {ignoresAbility} from './breaks';
import {ALLY_SWITCH, allySwitched} from './allyswitch';
import {abilitiesSwapped, abilitySet, flagged} from './abilitychange';

export type Execution = {
  readonly battle: Battle;
  readonly landed: boolean;
};

export function executionKey(execution: Execution): string {
  return `${execution.landed ? 'hit' : 'missed'}|${vitalsKey(execution.battle.vitals)}`;
}

function oneHit(battle: Battle, place: Participant, target: Participant, move: Move): Distribution<Execution> {
  const typeMod = typeModOf(battle, place, move);
  const view = engagement(battle, place, target);
  const chain = interceptors(view);
  return label(
    flatMap(critical(battle, place, move), executionKey, crit =>
      label(
        map(damagesAt(battle, place, move, {crit, typeMod}), executionKey, damage => ({
          battle: struck(weakenedBattle(battle, view, move, {crit, typeMod}), target, enduring(chain, view, move, damage)),
          landed: true,
        })),
        'crits',
        crit ? 1 : 0
      )
    ),
    'hits',
    1
  );
}

function weakenedBattle(battle: Battle, view: Engagement, move: Move, landing: Landing): Battle {
  return weakened(view, move, landing) ? eatenAt(battle, view.target) : battle;
}

function dealtTo(before: Battle, after: Battle, target: Participant): number {
  return vitalsAt(before, target).hp - vitalsAt(after, target).hp;
}

function deliver(
  battle: Battle,
  place: Participant,
  target: Participant,
  move: Move,
  declared: number,
  effects: SelfEffects
): Distribution<Execution> {
  let running: Distribution<Execution> = certain({battle, landed: true}, executionKey);
  const bond = bonded(battle, place, move);
  for (let hit = 0; hit < declared; hit++) {
    const striking = bond && hit > 0 ? bondedHit(move) : move;
    running = flatMap(running, executionKey, execution =>
      fainted(vitalsAt(execution.battle, target)) || fainted(vitalsAt(execution.battle, place))
        ? certain(execution, executionKey)
        : flatMap(oneHit(execution.battle, place, target, striking), executionKey, struck => {
            const dealt = dealtTo(execution.battle, struck.battle, target);
            const healed = drained(struck.battle, place, effects, dealt);
            const dropped = selfDropped(healed, place, effects);
            return map(
              flatMap(secondaries(dropped, place, target, move), battleStateKey, after => punished(after, place, target, move, dealt)),
              executionKey,
              after => ({...struck, battle: updated(after)})
            );
          })
    );
  }
  return running;
}

function placesKey(held: readonly Participant[]): string {
  return held.map(place => `${place.side}:${place.position}`).join(',');
}

function landedAmong(battle: Battle, place: Participant, move: Move, targets: readonly Participant[]): Distribution<readonly Participant[]> {
  let running: Distribution<readonly Participant[]> = certain([], placesKey);
  for (const target of targets) {
    running = flatMap(running, placesKey, hit => map(lands(battle, place, move, target), placesKey, landed => (landed ? [...hit, target] : hit)));
  }
  return running;
}

function strikes(start: Battle, battle: Battle, place: Participant, move: Move, targets: readonly Participant[], crits: number): Distribution<Execution> {
  const [target, ...rest] = targets;
  if (target === undefined) return label(certain({battle, landed: true}, executionKey), 'crits', crits);
  const typeMod = typeModOf(start, place, move, target);
  const view = engagement(start, place, target);
  const chain = interceptors(view);
  return flatMap(critical(start, place, move, target), executionKey, crit =>
    flatMap(damagesAt(start, place, move, {crit, typeMod}, target), executionKey, damage => {
      const hit = struck(weakenedBattle(battle, view, move, {crit, typeMod}), target, enduring(chain, view, move, damage));
      return strikes(start, hit, place, move, rest, crits + (crit ? 1 : 0));
    })
  );
}

function spreadHit(battle: Battle, place: Participant, move: Move, landed: readonly Participant[], effects: SelfEffects): Distribution<Execution> {
  const start = withStanding(
    battle,
    places(battle).filter(held => !fainted(vitalsAt(battle, held)))
  );
  return label(
    flatMap(strikes(start, start, place, move, landed, 0), executionKey, hit => {
      const hits = landed.map(target => ({target, dealt: dealtTo(start, hit.battle, target)}));
      const total = hits.reduce((sum, {dealt}) => sum + dealt, 0);
      const healed = hits.reduce((running, {dealt}) => drained(running, place, effects, dealt), hit.battle);
      let running = certain(selfDropped(healed, place, effects), battleStateKey);
      for (const target of landed) running = flatMap(running, battleStateKey, next => secondaries(next, place, target, move));
      return map(
        flatMap(running, battleStateKey, next => punishedAll(next, place, move, hits)),
        executionKey,
        after => {
          const done = restarted(withStanding(updated(after), []), 'hits');
          const recoil = updated(recoiled(done, place, effects, total));
          return {battle: selfRaised(tolled(recoil, place, effects, total), place, effects), landed: true};
        }
      );
    }),
    'hits',
    1
  );
}

function stealsInSpread(battle: Battle, place: Participant, targets: readonly Participant[], move: Move): void {
  for (const target of targets) {
    if (pickpocketed(battle, place, target, move) !== battle || pilfered(battle, place, target, move) !== battle) {
      refuse(`an item changes hands from "${move.name}" hitting more than one Pokemon, and which goes first is an order this does not model`);
    }
  }
}

function spreadPerformed(battle: Battle, place: Participant, move: Move, targets: readonly Participant[]): Distribution<Execution> {
  if (move.multihit !== undefined) refuse(`the move "${move.name}" hits more than once and more than one Pokemon, which this does not model`);
  for (const target of targets) {
    const carried = unmodelledEffect(battle, target, move);
    if (carried !== null) refuse(`the move "${move.name}" also applies "${carried}" to its target, which this does not model`);
  }
  stealsInSpread(battle, place, targets, move);
  const effects = selfEffects(move);
  if (failsToTry(battle, place, move)) return failed(battle, place, effects);
  let tried = battle;
  const open: Participant[] = [];
  for (const target of targets) {
    const attempt = tryHit(tried, place, move, target);
    tried = attempt.battle;
    if (!attempt.stopped && !immuneByType(engagement(tried, place, target), move)) open.push(target);
  }
  if (open.length === 0) return failed(tried, place, effects);
  return flatMap(landedAmong(tried, place, move, open), executionKey, landed =>
    landed.length === 0 ? failed(tried, place, effects) : spreadHit(tried, place, move, landed, effects)
  );
}

function delivered(
  battle: Battle,
  place: Participant,
  target: Participant,
  move: Move,
  declared: number,
  effects: SelfEffects
): Distribution<Execution> {
  const standing = places(battle).filter(held => !fainted(vitalsAt(battle, held)));
  return map(deliver(withStanding(battle, standing), place, target, move, declared, effects), executionKey, execution => ({
    ...execution,
    battle: restarted(withStanding(execution.battle, []), 'hits'),
  }));
}

export const NO_EFFECT: readonly string[] = ['celebrate', 'holdhands', 'splash'];

const PROTECT = 'protect' as ID;

function disablesItself(move: Move): boolean {
  return (move.flags as unknown as {readonly [flag: string]: number | undefined})['cantusetwice'] === 1;
}

function unmodelledEffect(battle: Battle, target: Participant, move: Move): string | null {
  const carried = carriedToTarget(move);
  if (carried !== null) return carried;
  const vitals = vitalsAt(battle, target);
  if (declares(move, 'thawsTarget') && vitals.status?.id === FREEZE) return 'thawsTarget';
  return declares(move, 'breaksProtect') && hasCondition(vitals.volatiles, PROTECT) ? 'breaksProtect' : null;
}

function settled(battle: Battle, landed: boolean): Distribution<Execution> {
  return label(label(certain({battle, landed}, executionKey), 'hits', 0), 'crits', 0);
}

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
  return typeBlocks(view.state.build.gen.num, POWDER, selfVitals(defending(view)).types);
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
    return flatMap(evenly(statusStates(battle.build.gen, status), stateKey), executionKey, state =>
      settled(afflicted(battle, target, status, state, place, `the move "${move.name}"`), true)
    );
  });
}

type State = {readonly [key: string]: ConditionScalar};

function stillToMove(battle: Battle, target: Participant, queued: Queued): boolean {
  const pending = battle.active?.pending;
  return pending === undefined ? queued === true : pending.some(place => samePlace(place, target));
}

function opening(battle: Battle, target: Participant, volatile: ID, state: State, queued: Queued): State {
  return CONDITIONS[volatile]?.opens?.(scope(battle, target), state, stillToMove(battle, target, queued)) ?? state;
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
    return flatMap(evenly(volatileStates(started, volatile), stateKey), executionKey, state =>
      settled(writeAt(started, borneAt('volatile', target), condition(volatile, opening(started, target, volatile, state, queued)), `the move "${move.name}"`), true)
    );
  });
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

export const ABILITY_MOVES: {readonly [id: string]: AbilityMove} = {
  worryseed: {
    fails: (battle, _user, target) => unsuppressable(battle, target) || holdsAbility(battle, target, 'truant', 'insomnia'),
    lands: (battle, _user, target) => wokenBySeed(battle, target),
  },
  simplebeam: {
    fails: (battle, _user, target) => unsuppressable(battle, target) || holdsAbility(battle, target, 'simple', 'truant'),
    lands: (battle, _user, target) => abilitySet(battle, target, named(battle, 'simple')),
  },
  entrainment: {
    fails: (battle, user, target) =>
      sharing(battle, user, target) ||
      unsuppressable(battle, target) ||
      holdsAbility(battle, target, 'truant') ||
      flagged(abilityOf(battle, user), 'noentrain'),
    lands: (battle, user, target) => abilitySet(battle, target, abilityOf(battle, user)),
  },
  roleplay: {
    fails: (battle, user, target) => sharing(battle, user, target) || flagged(abilityOf(battle, target), 'failroleplay') || unsuppressable(battle, user),
    lands: (battle, user, target) => abilitySet(battle, user, abilityOf(battle, target)),
  },
  skillswap: {
    fails: () => false,
    lands: (battle, user, target) => abilitiesSwapped(battle, user, target),
  },
  doodle: {
    fails: () => false,
    lands: doodled,
  },
};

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

export const HAND_MODELLED: readonly string[] = ['junglehealing', 'magneticflux', 'afteryou', 'quash', 'instruct'];

const QUEUE_ORDERS: {readonly [id: string]: number} = {afteryou: 3, quash: 201};

const INSTRUCT = 'instruct';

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
  if (!(battle.moved?.some(moved => sameSlot(moved, slot)) ?? false)) {
    refuse(`the move "${move.name}" repeats its target's last move, and that move was used before the projection`);
  }
  const repeated = declaredMove(battle, target);
  const flags = repeated.flags as unknown as {readonly [flag: string]: number | undefined};
  const left = pp(vitalsAt(battle, target), actionAt(battle.commitment, target).slot);
  return flatMap(lands(battle, place, move), executionKey, landed => {
    if (!landed || UNREPEATABLE.some(flag => flags[flag] === 1) || left <= 0) return settled(battle, false);
    return settled(withReorder(battle, {slot, order: INSTRUCTED_ORDER, repeat: true}), true);
  });
}

const JUNGLE_HEALING = 'junglehealing';

const MAGNETIC_FLUX = 'magneticflux';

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
    return map(evenly(statusStates(battle.build.gen, status), stateKey), battleStateKey, state => afflicted(battle, target, status, state, place, cause));
  }
  const volatile = volatilingOf(move);
  if (volatile === null) refuse(`the status move "${move.name}" reaches more than one Pokemon with an effect this does not model yet`);
  if (!takesVolatile(view, move, volatile)) return certain(battle, battleStateKey);
  const started = opened(battle, target, volatile);
  return map(evenly(volatileStates(started, volatile), stateKey), battleStateKey, state =>
    writeAt(started, borneAt('volatile', target), condition(volatile, opening(started, target, volatile, state, queued)), cause)
  );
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
  return flatMap(stalled(battle, place, move, queued), executionKey, stalling => settled(stalling.battle, stalling.held));
}

export const GUARDS: readonly string[] = ['wideguard', 'quickguard'];

function guardMove(battle: Battle, place: Participant, move: Move, queued: Queued): Distribution<Execution> {
  if (queued === null) refuse(`the move "${move.name}" fails if nothing moves after it, and in doubles what moves last is outside the projection`);
  if (!queued) return settled(battle, false);
  const setting = settingOf(move);
  if (setting === null) refuse(`the move "${move.name}" names no side condition to set`);
  const after = sets(battle, targeting(battle, place, move).at, move, setting, place);
  if (after === null) refuse(`the move "${move.name}" is already up on its user's side, and whether a second one still raises the stall counter is not modelled`);
  return settled(stallRaised(after, place, move), true);
}

function statusMove(battle: Battle, place: Participant, move: Move, queued: Queued): Distribution<Execution> {
  if (move.stallingMove === true) return stallMove(battle, place, move, queued);
  if (failsToTry(battle, place, move)) return settled(battle, false);
  if (GUARDS.includes(move.id)) return guardMove(battle, place, move, queued);
  if (move.id === ALLY_SWITCH) return flatMap(allySwitched(battle, place, move), executionKey, switching => settled(switching.battle, switching.swapped));
  if (move.id === MAGNETIC_FLUX) return fluxMove(battle, place, move);
  const order = QUEUE_ORDERS[move.id];
  if (order !== undefined) return queueMove(battle, place, move, order);
  if (move.id === INSTRUCT) return instructMove(battle, place, move);
  const changing = ABILITY_MOVES[move.id];
  if (changing !== undefined) return abilityMove(battle, place, move, changing);
  const spread = struckBy(battle, place, move);
  if (spread.length > 1) return spreadStatus(battle, place, move, spread, queued);
  const crew = crewOf(battle, place, move);
  if (crew.length > 0) return spreadStatus(battle, place, move, crew, queued);
  const share = healingOf(move);
  if (share !== null) return healMove(battle, place, move, share);
  const at = targeting(battle, place, move).at;
  const setting = settingOf(move);
  if (setting !== null) {
    const after = sets(battle, at, move, setting, place);
    return after === null ? settled(battle, false) : settled(after, true);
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

function failed(battle: Battle, place: Participant, effects: SelfEffects): Distribution<Execution> {
  return settled(backlashed(battle, place, effects, false, 0), false);
}

function noTarget(battle: Battle): Distribution<Execution> {
  return settled(battle, false);
}

function deductors(view: Engagement): readonly Participation[] {
  return consultedIn(view, 'pp').map(({entry}) => entry);
}

export function ppCost(battle: Battle, place: Participant): number {
  const move = declaredMove(battle, place);
  let cost = 1;
  for (const pressured of targeting(battle, place, move).pressured) {
    const view = engagement(battle, place, pressured);
    for (const entry of deductors(view)) cost += entry.deductPP?.(view, move) ?? 0;
  }
  return cost;
}

function spend(battle: Battle, place: Participant): Battle {
  const action = actionAt(battle.commitment, place);
  const vitals = vitalsAt(battle, place);
  const remaining = pp(vitals, action.slot);
  if (remaining === 0) {
    const move = declaredMove(battle, place);
    refuse(`the move "${move.name}" has no pp left, and a Pokemon out of pp Struggles, which this does not model`);
  }
  const left = Math.max(0, remaining - ppCost(battle, place));
  return withVitalsAt(battle, place, withPp(vitals, action.slot, left));
}

const CHOICE_LOCK = 'choicelock' as ID;

function locked(battle: Battle, place: Participant, move: Move): Battle {
  const view = scope(battle, place);
  if (!consultedBy(view, 'self').some(({entry}) => entry.locksChoice?.(view, move) ?? false)) return battle;
  if (hasCondition(vitalsAt(battle, place).volatiles, CHOICE_LOCK)) return battle;
  return writeAt(battle, borneAt('volatile', place), condition(CHOICE_LOCK, {move: move.id}), `the move "${move.name}"`);
}

function used(battle: Battle, place: Participant, queued: Queued, pending: readonly Participant[]): Distribution<Execution> {
  return flatMap(resolvedMoves(battle, place), executionKey, move => {
    const active = withActive(locked(battle, place, move), {user: place, ignoresAbility: ignoresAbility(battle, place, move), standing: [], pending});
    return map(performed(active, place, move, queued), executionKey, execution => ({
      ...execution,
      battle: copiesApplied(
        withMoved(inherited(battle, knockedOut(battle, restarted(withoutActive(execution.battle), 'action'), place, move)), slotAt(battle, place))
      ),
    }));
  });
}

function performed(battle: Battle, place: Participant, move: Move, queued: Queued): Distribution<Execution> {
  if (disablesItself(move)) refuse(`the move "${move.name}" cannot be used twice in a row, and this models no disabled move slot`);
  if (move.category === 'Status') return statusMove(battle, place, move, queued);
  if (settingOf(move) !== null)
    refuse(`the move "${move.name}" sets something on a side or the field as well as dealing damage, which this does not model`);
  const spread = struckBy(battle, place, move);
  if (spread.length > 1) return spreadPerformed(battle, place, move, spread);
  const target = attacked(battle, place, move);
  if (fainted(vitalsAt(battle, target))) return noTarget(battle);
  const carried = unmodelledEffect(battle, target, move);
  if (carried !== null) refuse(`the move "${move.name}" also applies "${carried}" to its target, which this does not model`);
  const effects = selfEffects(move);
  if (failsToTry(battle, place, move)) return failed(battle, place, effects);
  const tried = tryHit(battle, place, move);
  if (tried.stopped) return failed(tried.battle, place, effects);
  if (immuneByType(engagement(battle, place, target), move)) return failed(battle, place, effects);
  return flatMap(lands(battle, place, move), executionKey, landed =>
    landed
      ? flatMap(declaredHits(battle, place, move), executionKey, declared =>
          map(delivered(battle, place, target, move, declared, effects), executionKey, execution => {
            const dealt = dealtTo(battle, execution.battle, target);
            const picked = pickpocketed(updated(recoiled(execution.battle, place, effects, dealt)), place, target, move);
            const after = pilfered(tolled(picked, place, effects, dealt), place, target, move);
            return {...execution, battle: selfRaised(after, place, effects)};
          })
        )
      : failed(battle, place, effects)
  );
}

export function executeMove(battle: Battle, place: Participant, queued: Queued = true): Distribution<Execution> {
  bystanding(battle);
  chosen(battle, place, declaredMove(battle, place));
  return carriedOut(battle, place, queued);
}

export function carriedOut(battle: Battle, place: Participant, queued: Queued, pending: readonly Participant[] = []): Distribution<Execution> {
  const declared = declaredMove(battle, place);
  return flatMap(attempted(battle, place, declared), executionKey, attempt =>
    attempt.acts ? used(spend(attempt.battle, place), place, queued, pending) : settled(attempt.battle, false)
  );
}
