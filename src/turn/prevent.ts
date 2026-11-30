import type {ID, Move} from '@pkmn/data';
import {consultedBy, engagement, knobsOf, scope, storedStat, truncate, unselectableByRule, usedTwiceInARow} from '../mechanics';
import type {Answering, ConditionFields, Interference, Site} from '../mechanics';
import type {Distribution} from '../probability';
import {branch, certain, evenly, flatMap, map} from '../probability';
import {refuse} from '../refuse';
import type {Battle, Participant, Where} from '../state';
import {borneAt, moveActionAt, buildAt, clearAt, condition, fresh, hasCondition, pp, readAt, vitalsAt, vitalsKey, writeAt} from '../state';
import {damageKey} from './damage';
import {endured, struck} from './endure';
import {boosted} from './speed';
import {shifted} from './boosts';
import {holdsHealingBerry} from './update';

const ROLLS = 16;

export type Attempt = {
  readonly battle: Battle;
  readonly acts: boolean;
};

export function attemptKey(attempt: Attempt): string {
  return `${attempt.acts ? 'acts' : 'stopped'}|${vitalsKey(attempt.battle.vitals)}`;
}

export type Interferer = {
  readonly id: ID;
  readonly site: Site;
  readonly entry: Answering<'prevent'>;
  readonly priority: number;
};

function priorityOf(battle: Battle, site: Site, id: ID): number {
  const gen = battle.build.gen;
  const found = site === 'ability' ? gen.abilities.get(id) : site === 'item' ? gen.items.get(id) : gen.conditions.get(id);
  if (found === undefined) refuse(`this generation has no effect "${id}"`);
  const declared = (found as unknown as {readonly [key: string]: unknown})['onBeforeMovePriority'];
  return typeof declared === 'number' ? declared : 0;
}

export function interferers(battle: Battle, place: Participant): readonly Interferer[] {
  const found: Interferer[] = [];
  for (const {site, id, entry} of consultedBy(scope(battle, place), 'prevent')) {
    if (entry.prevents === undefined && entry.disables === undefined) continue;
    found.push({id, site, entry, priority: priorityOf(battle, site, id)});
  }
  const ordered = [...found].sort((a, b) => b.priority - a.priority);
  for (let index = 1; index < ordered.length; index++) {
    const earlier = ordered[index - 1]!;
    const later = ordered[index]!;
    if (earlier.priority === later.priority) {
      refuse(`"${earlier.id}" and "${later.id}" would both be asked at the same point, and this does not model which goes first`);
    }
  }
  return ordered;
}

const BEFORE_MOVE = 'the before-move step';

function addressOf(interferer: Interferer, place: Participant): Where {
  const site = interferer.site;
  if (site === 'status' || site === 'volatile' || site === 'ability' || site === 'item') return borneAt(site, place);
  throw new Error(`the ${site} "${interferer.id}" carries no state ${BEFORE_MOVE} can write`);
}

function rewritten(battle: Battle, place: Participant, interferer: Interferer, fields: ConditionFields): Battle {
  const where = addressOf(interferer, place);
  const current = readAt(battle, where, interferer.id);
  if (current === null) return battle;
  return writeAt(battle, where, condition(interferer.id, {...current.state, ...fields}), BEFORE_MOVE);
}

function cleared(battle: Battle, place: Participant, interferer: Interferer): Battle {
  const where = addressOf(interferer, place);
  if (readAt(battle, where, interferer.id) === null) return battle;
  return clearAt(battle, where, interferer.id, BEFORE_MOVE);
}

export function confusionDamages(battle: Battle, place: Participant, power: number): Distribution<number> {
  const build = buildAt(battle, place);
  const vitals = vitalsAt(battle, place);
  const view = scope(battle, place);
  const attack = boosted(storedStat(view, 'atk'), vitals.boosts.atk);
  const defense = boosted(storedStat(view, 'def'), vitals.boosts.def);
  const base = truncate(truncate(truncate(truncate((2 * build.level) / 5 + 2) * power * attack) / defense) / 50) + 2;
  const capped = truncate(base, 16);
  const damages: number[] = [];
  for (let roll = 0; roll < ROLLS; roll++) damages.push(Math.max(1, truncate(truncate(capped * (100 - roll)) / 100)));
  return evenly(damages, damageKey);
}

function hurt(battle: Battle, place: Participant, power: number): Distribution<Attempt> {
  if (holdsHealingBerry(battle, place)) {
    refuse(`hurting itself in confusion leaves ${buildAt(battle, place).species.name}'s healing berry held back until a later point this does not track`);
  }
  const view = engagement(battle, place, place);
  return map(confusionDamages(battle, place, power), attemptKey, damage => ({
    battle: struck(battle, place, endured(view, null, damage)),
    acts: false,
  }));
}

function marked(battle: Battle, place: Participant, effect: Interference): Battle {
  const mark = effect.marks;
  if (mark === undefined || hasCondition(vitalsAt(battle, place).volatiles, mark.id) === mark.present) return battle;
  const where = borneAt('volatile', place);
  return mark.present ? writeAt(battle, where, fresh(battle.build.gen, mark.id), BEFORE_MOVE) : clearAt(battle, where, mark.id, BEFORE_MOVE);
}

function flinched(battle: Battle, place: Participant): Battle {
  const view = scope(battle, place);
  return consultedBy(view, 'prevent').reduce(
    (next, {id, entry}) => (entry.flinchBoost === undefined ? next : shifted(next, place, place, null, entry.flinchBoost, false, id).battle),
    battle
  );
}

function interfered(battle: Battle, place: Participant, interferer: Interferer, effect: Interference): Distribution<Attempt> {
  const written = marked(effect.state === undefined ? battle : rewritten(battle, place, interferer, effect.state), place, effect);
  const [stops, outOf] = effect.stops;
  const acts = outOf - stops;
  if (stops < 0 || acts < 0) refuse(`"${interferer.id}" declared a chance of ${stops} in ${outOf}, which is not a chance`);
  const halted = effect.flinches === true ? flinched(written, place) : written;
  const stopped = (): Distribution<Attempt> =>
    effect.hurts === undefined ? certain({battle: halted, acts: false}, attemptKey) : hurt(halted, place, effect.hurts);
  const proceeding = (): Distribution<Attempt> => {
    const next = effect.ends === true ? cleared(written, place, interferer) : written;
    return certain({battle: next, acts: true}, attemptKey);
  };
  if (acts === 0) return stopped();
  if (stops === 0) return proceeding();
  return flatMap(
    branch(
      [
        {value: true, weight: BigInt(stops)},
        {value: false, weight: BigInt(acts)},
      ],
      String
    ),
    attemptKey,
    prevented => (prevented ? stopped() : proceeding())
  );
}

export function chosen(battle: Battle, place: Participant, move: Move): void {
  if (pp(vitalsAt(battle, place), moveActionAt(battle.commitment, place).slot) === 0) {
    refuse(`the move "${move.name}" has no pp left, so it could not have been chosen; a Pokemon out of pp Struggles, which this does not model`);
  }
  if (unselectableByRule(knobsOf(battle), move, vitalsAt(battle, place).activeTurns)) {
    refuse(`"${move.name}" can be chosen only on its user's first turn out under these rules, which this refuses rather than answering anyway`);
  }
  if (usedTwiceInARow(move, vitalsAt(battle, place).lastMove)) {
    refuse(`a Pokemon that just used "${move.name}" could not have chosen it again, which this refuses rather than answering anyway`);
  }
  const view = scope(battle, place);
  for (const interferer of interferers(battle, place)) {
    if (interferer.entry.disables?.(view, move) ?? false) {
      refuse(`a Pokemon under "${interferer.id}" could not have chosen "${move.name}", which this refuses rather than answering anyway`);
    }
  }
}

export function attempted(battle: Battle, place: Participant, move: Move): Distribution<Attempt> {
  let running: Distribution<Attempt> = certain({battle, acts: true}, attemptKey);
  for (const interferer of interferers(battle, place)) {
    if (interferer.entry.prevents === undefined) continue;
    running = flatMap(running, attemptKey, attempt => {
      if (!attempt.acts) return certain(attempt, attemptKey);
      const effect = interferer.entry.prevents?.(scope(attempt.battle, place), move) ?? null;
      return effect === null ? certain(attempt, attemptKey) : interfered(attempt.battle, place, interferer, effect);
    });
  }
  return running;
}
