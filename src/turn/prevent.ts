import type {ID, Move} from '@pkmn/data';
import {ABILITIES, CONDITIONS, ITEMS, engagement, participation, scope, truncate} from '../mechanics';
import type {ConditionFields, Interference, Participation, Table} from '../mechanics';
import type {Distribution} from '../probability';
import {branch, certain, evenly, flatMap, map} from '../probability';
import {refuse} from '../refuse';
import type {Battle, ConditionState, Participant} from '../state';
import {
  buildAt,
  condition,
  getCondition,
  sideVitals,
  vitalsAt,
  vitalsKey,
  withCondition,
  withStatus,
  withVitalsAt,
  withVolatiles,
  withoutCondition,
} from '../state';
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

type Site = 'status' | 'volatile' | 'ability' | 'item' | 'side condition' | 'weather' | 'terrain' | 'field condition';

export type Interferer = {
  readonly id: ID;
  readonly site: Site;
  readonly entry: Participation;
  readonly priority: number;
};

function tableFor(site: Site): Table {
  if (site === 'ability') return ABILITIES;
  return site === 'item' ? ITEMS : CONDITIONS;
}

function priorityOf(battle: Battle, site: Site, id: ID): number {
  const gen = battle.build.gen;
  const found = site === 'ability' ? gen.abilities.get(id) : site === 'item' ? gen.items.get(id) : gen.conditions.get(id);
  if (found === undefined) refuse(`this generation has no effect "${id}"`);
  const declared = (found as unknown as {readonly [key: string]: unknown})['onBeforeMovePriority'];
  return typeof declared === 'number' ? declared : 0;
}

function borne(battle: Battle, place: Participant): readonly {readonly site: Site; readonly id: ID}[] {
  const vitals = vitalsAt(battle, place);
  const field = battle.vitals.field;
  const carried: {site: Site; id: ID}[] = [{site: 'ability', id: vitals.ability.id}];
  if (vitals.item !== null) carried.push({site: 'item', id: vitals.item.id});
  if (vitals.status !== null) carried.push({site: 'status', id: vitals.status.id});
  for (const volatile of vitals.volatiles) carried.push({site: 'volatile', id: volatile.id});
  for (const own of sideVitals(battle, place.side).conditions) carried.push({site: 'side condition', id: own.id});
  if (field.weather !== null) carried.push({site: 'weather', id: field.weather.id});
  if (field.terrain !== null) carried.push({site: 'terrain', id: field.terrain.id});
  for (const ambient of field.pseudoWeather) carried.push({site: 'field condition', id: ambient.id});
  return carried;
}

export function interferers(battle: Battle, place: Participant): readonly Interferer[] {
  const found: Interferer[] = [];
  for (const {site, id} of borne(battle, place)) {
    const entry = participation(tableFor(site), site, id, 'prevent');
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

function carried(battle: Battle, place: Participant, interferer: Interferer): ConditionState | null {
  const vitals = vitalsAt(battle, place);
  if (interferer.site === 'status') return vitals.status !== null && vitals.status.id === interferer.id ? vitals.status : null;
  if (interferer.site === 'volatile') return getCondition(vitals.volatiles, interferer.id) ?? null;
  throw new Error(`the ${interferer.site} "${interferer.id}" carries no state the before-move step can write`);
}

function rewritten(battle: Battle, place: Participant, interferer: Interferer, fields: ConditionFields): Battle {
  const current = carried(battle, place, interferer);
  if (current === null) return battle;
  const written = condition(interferer.id, {...current.state, ...fields});
  const vitals = vitalsAt(battle, place);
  const next = interferer.site === 'status' ? withStatus(vitals, written) : withVolatiles(vitals, withCondition(vitals.volatiles, written));
  return {...battle, ...withVitalsAt(battle, place, next)};
}

function cleared(battle: Battle, place: Participant, interferer: Interferer): Battle {
  if (carried(battle, place, interferer) === null) return battle;
  const vitals = vitalsAt(battle, place);
  const next = interferer.site === 'status' ? withStatus(vitals, null) : withVolatiles(vitals, withoutCondition(vitals.volatiles, interferer.id));
  return {...battle, ...withVitalsAt(battle, place, next)};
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
  const view = scope(battle, place);
  for (const interferer of interferers(battle, place)) {
    if (interferer.entry.disables?.(view, move) ?? false) {
      refuse(`a Pokemon under "${interferer.id}" could not have chosen "${move.name}", which this refuses rather than answering anyway`);
    }
  }
}

export function attempted(battle: Battle, place: Participant, move: Move): Distribution<Attempt> {
  chosen(battle, place, move);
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
