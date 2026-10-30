import type {ID, Move} from '@pkmn/data';
import {consultedBy, engagement, scope, truncate, unselectableByRule} from '../mechanics';
import type {ConditionFields, Interference, Participation, Site} from '../mechanics';
import type {Distribution} from '../probability';
import {branch, certain, evenly, flatMap, map} from '../probability';
import {refuse} from '../refuse';
import type {Battle, Participant, Where} from '../state';
import {actionAt, borneAt, buildAt, clearAt, condition, pp, readAt, vitalsAt, vitalsKey, writeAt} from '../state';
import {damageKey} from './damage';
import {endured, struck} from './endure';
import {boosted} from './speed';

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
  readonly entry: Participation;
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
  const attack = boosted(build.stats.atk, vitals.boosts.atk);
  const defense = boosted(build.stats.def, vitals.boosts.def);
  const base = truncate(truncate(truncate(truncate((2 * build.level) / 5 + 2) * power * attack) / defense) / 50) + 2;
  const capped = truncate(base, 16);
  const damages: number[] = [];
  for (let roll = 0; roll < ROLLS; roll++) damages.push(Math.max(1, truncate(truncate(capped * (100 - roll)) / 100)));
  return evenly(damages, damageKey);
}

function hurt(battle: Battle, place: Participant, power: number): Distribution<Attempt> {
  const view = engagement(battle, place, place);
  return map(confusionDamages(battle, place, power), attemptKey, damage => ({
    battle: struck(battle, place, endured(view, null, damage)),
    acts: false,
  }));
}

function interfered(battle: Battle, place: Participant, interferer: Interferer, effect: Interference): Distribution<Attempt> {
  const written = effect.state === undefined ? battle : rewritten(battle, place, interferer, effect.state);
  const [stops, outOf] = effect.stops;
  const acts = outOf - stops;
  if (stops < 0 || acts < 0) refuse(`"${interferer.id}" declared a chance of ${stops} in ${outOf}, which is not a chance`);
  const stopped = (): Distribution<Attempt> =>
    effect.hurts === undefined ? certain({battle: written, acts: false}, attemptKey) : hurt(written, place, effect.hurts);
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
  if (pp(vitalsAt(battle, place), actionAt(battle.commitment, place).slot) === 0) {
    refuse(`the move "${move.name}" has no pp left, so it could not have been chosen; a Pokemon out of pp Struggles, which this does not model`);
  }
  if (unselectableByRule(battle.build.gen, move, vitalsAt(battle, place).activeTurns)) {
    refuse(`"${move.name}" can be chosen only on its user's first turn out under these rules, which this refuses rather than answering anyway`);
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
