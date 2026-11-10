import type {ID} from '@pkmn/data';
import {ABILITIES, CONDITIONS, ITEMS, consultedBy, engagement, ignoringAbility, participation, scope, statusStates, weatherSuppressed} from '../mechanics';
import type {ConditionFields, Participation, Residue, Scope, Table} from '../mechanics';
import type {Distribution} from '../probability';
import {certain, evenly, flatMap, map} from '../probability';
import type {Battle, BattleState, ConditionState, Participant, Where} from '../state';
import {
  SIDE_INDICES,
  battleKey,
  borneAt,
  clearAt,
  condition,
  counter,
  fainted,
  places,
  readAt,
  sideVitals,
  vitalsAt,
  withDamage,
  withTurn,
  withVitalsAt,
  withoutHurt,
  writeAt,
} from '../state';
import {refuse} from '../refuse';
import {permutations} from './order';
import {restarted} from './restart';
import {afflicted, takesStatus} from './secondary';
import {mended} from './heal';
import {updated} from './update';
import {released} from './release';
import {actionSpeed} from './speed';
import {shifted} from './boosts';
import {unseen} from './target';

const UNORDERED = 4294967296;

type Role = 'held' | 'ambient' | 'upkeep';

export type Residual = {
  readonly index: number;
  readonly id: ID;
  readonly where: Where;
  readonly role: Role;
  readonly entry: Participation;
  readonly at: Participant | null;
  readonly order: number;
  readonly subOrder: number;
  readonly speed: number;
};

function holderOf(where: Where): Participant | null {
  return 'place' in where ? where.place : null;
}

type Declared = {readonly [key: string]: unknown};

function declaredNumber(effect: object, name: string): number | undefined {
  const value = (effect as Declared)[name];
  return typeof value === 'number' ? value : undefined;
}

function defaultSubOrder(where: Where, effectType: string): number {
  if (effectType === 'Ability') return 7;
  if (effectType === 'Item') return 8;
  if (effectType === 'Weather') return 5;
  if (effectType !== 'Condition') return 0;
  if (where.site === 'side') return 4;
  return where.site === 'terrain' || where.site === 'pseudoWeather' ? 5 : 2;
}

function prefixOf(where: Where, role: Role): string {
  if (role !== 'upkeep') return 'onResidual';
  return where.site === 'side' ? 'onSideResidual' : 'onFieldResidual';
}

function effectFor(battle: Battle, where: Where, id: ID): object {
  const gen = battle.build.gen;
  const found = where.site === 'ability' ? gen.abilities.get(id) : where.site === 'item' ? gen.items.get(id) : gen.conditions.get(id);
  if (found === undefined) refuse(`this generation has no effect "${id}"`);
  return found as unknown as object;
}

function tableFor(where: Where): {readonly table: Table; readonly kind: string} {
  if (where.site === 'ability') return {table: ABILITIES, kind: 'ability'};
  if (where.site === 'item') return {table: ITEMS, kind: 'item'};
  return {table: CONDITIONS, kind: where.site === 'side' ? 'side condition' : where.site};
}

export function gathered(battle: Battle): readonly Residual[] {
  const found: Residual[] = [];
  const field = battle.vitals.field;
  const ambient: {readonly where: Where; readonly state: ConditionState}[] = [];

  for (const entry of field.pseudoWeather) ambient.push({where: {site: 'pseudoWeather'}, state: entry});
  if (field.weather !== null) ambient.push({where: {site: 'weather'}, state: field.weather});
  if (field.terrain !== null) ambient.push({where: {site: 'terrain'}, state: field.terrain});
  for (const side of SIDE_INDICES) {
    for (const entry of sideVitals(battle, side).conditions) ambient.push({where: {site: 'side', side}, state: entry});
  }

  const add = (where: Where, id: ID, role: Role, state: ConditionState | null, at: Participant | null): void => {
    const {table, kind} = tableFor(where);
    const entry = participation(table, kind, id, 'residual', battle.build.gen);
    const hook = role === 'upkeep' ? entry.upkeep : entry.residual;
    const lasting = role !== 'ambient' && (counter(state, 'duration') ?? 0) > 0;
    if (hook === undefined && !lasting) return;
    const effect = effectFor(battle, where, id);
    found.push({
      index: found.length,
      id,
      where,
      role,
      entry,
      at,
      order: declaredNumber(effect, `${prefixOf(where, role)}Order`) ?? UNORDERED,
      subOrder:
        declaredNumber(effect, `${prefixOf(where, role)}SubOrder`) ?? defaultSubOrder(where, String((effect as Declared)['effectType'] ?? '')),
      speed: at === null ? 0 : actionSpeed(battle, at),
    });
  };

  for (const {where, state} of ambient) add(where, state.id, 'upkeep', state, null);

  for (const place of places(battle)) {
    const vitals = vitalsAt(battle, place);
    if (vitals.status !== null) add(borneAt('status', place), vitals.status.id, 'held', vitals.status, place);
    for (const volatile of vitals.volatiles) add(borneAt('volatile', place), volatile.id, 'held', volatile, place);
    if (!ignoringAbility(scope(battle, place))) add(borneAt('ability', place), vitals.ability.id, 'held', null, place);
    if (vitals.item !== null) add(borneAt('item', place), vitals.item.id, 'held', null, place);
    for (const {where, state} of ambient) {
      if (where.site === 'side' && where.side !== place.side) continue;
      add(where, state.id, 'ambient', state, place);
    }
  }

  return found;
}

function blockers(view: Scope): readonly Participation[] {
  return consultedBy(view, 'residual').map(({entry}) => entry);
}

function worn(battle: Battle, place: Participant, source: ID, amount: number): Battle {
  const view = scope(battle, place);
  for (const entry of blockers(view)) {
    const healing = entry.convertsResidual?.(view, source) ?? null;
    if (healing !== null) return mended(battle, place, healing);
  }
  if (blockers(view).some(entry => entry.blocksResidual?.(view, source) ?? false)) return battle;
  return withVitalsAt(battle, place, withDamage(vitalsAt(battle, place), Math.max(1, Math.floor(amount))));
}

function recorded(battle: Battle, residual: Residual, fields: ConditionFields): Battle {
  const current = readAt(battle, residual.where, residual.id);
  if (current === null) return battle;
  return writeAt(battle, residual.where, condition(residual.id, {...current.state, ...fields}), 'a residual');
}

function cured(battle: Battle, place: Participant): Battle {
  const status = vitalsAt(battle, place).status;
  return status === null ? battle : clearAt(battle, borneAt('status', place), status.id, 'a residual');
}

function settledResidue(battle: Battle, place: Participant, source: ID, residue: Residue): Battle {
  switch (residue.kind) {
    case 'cure':
      return cured(battle, place);
    case 'heal':
      return mended(battle, place, residue.amount);
    case 'damage':
      return worn(battle, place, source, residue.amount);
    case 'status':
      return inflictedOn(battle, place, residue.status);
    case 'boost':
      return shifted(battle, place, place, null, residue.boosts).battle;
  }
}

function inflictedOn(battle: Battle, place: Participant, status: ID): Battle {
  if (!takesStatus(engagement(battle, place, place), null, status)) return battle;
  const states = statusStates(battle.build.gen, status);
  const only = states[0];
  if (states.length !== 1 || only === undefined) refuse(`a residual that inflicts "${status}" would branch over its length, which this does not model`);
  return afflicted(battle, place, status, only, null, 'a residual');
}

function weatheredAt(battle: Battle, weather: ID, place: Participant): Battle {
  let next = battle;
  for (const {id, entry} of consultedBy(scope(battle, place), 'residual')) {
    if (fainted(vitalsAt(next, place))) break;
    const residue = entry.weathered?.(scope(next, place), weather) ?? null;
    if (residue !== null) next = settledResidue(next, place, id, residue);
  }
  return next;
}

function ran(battle: Battle, residual: Residual, place: Participant): Battle {
  const hook = residual.role === 'upkeep' ? residual.entry.upkeep : residual.entry.residual;
  let next = battle;
  const residue: Residue | null = hook === undefined ? null : hook(scope(battle, place));
  if (residue !== null) {
    const recordedState = residue.state === null ? next : recorded(next, residual, residue.state);
    next = settledResidue(recordedState, place, residual.id, residue);
  }
  if (residual.role === 'upkeep' && residual.where.site === 'weather' && !fainted(vitalsAt(next, place)) && !weatherSuppressed(next)) {
    next = weatheredAt(next, residual.id, place);
  }
  return next;
}

function reached(battle: Battle, residual: Residual): readonly Participant[] {
  if (residual.at !== null) return [residual.at];
  const where = residual.where;
  const wanted = places(battle).filter(place => where.site !== 'side' || place.side === where.side);
  return [...wanted].sort((a, b) => actionSpeed(battle, b) - actionSpeed(battle, a));
}

export function wipedOut(battle: Battle): boolean {
  return ([0, 1] as const).some(side => !unseen(battle, side) && sideVitals(battle, side).pokemon.every(vitals => fainted(vitals)));
}

function applied(battle: Battle, residual: Residual): Battle {
  if (wipedOut(battle)) return battle;
  const current = readAt(battle, residual.where, residual.id);
  if (current === null) return battle;
  const holder = holderOf(residual.where);
  if (holder !== null && fainted(vitalsAt(battle, holder))) return battle;
  let next = battle;
  if (residual.role !== 'ambient') {
    const left = counter(current, 'duration');
    if (left !== undefined && left > 0) {
      if (left === 1) return clearAt(battle, residual.where, residual.id, 'a residual');
      next = writeAt(battle, residual.where, condition(residual.id, {...current.state, duration: left - 1}), 'a residual');
    }
  }
  for (const place of reached(next, residual)) {
    if (fainted(vitalsAt(next, place))) continue;
    next = restarted(ran(next, residual, place), 'residual');
  }
  return weatherUpdates(next, residual) ? settledUpdate(next) : next;
}

const WEATHER_UPDATES = 7;

function weatherUpdates(battle: Battle, residual: Residual): boolean {
  return residual.role === 'upkeep' && residual.where.site === 'weather' && battle.build.gen.num >= WEATHER_UPDATES;
}

function settledUpdate(battle: Battle): Battle {
  return wipedOut(battle) ? battle : updated(battle);
}

function precedes(a: Residual, b: Residual): number {
  return a.order - b.order || b.speed - a.speed || a.subOrder - b.subOrder;
}

function tiedGroups(entries: readonly Residual[]): readonly (readonly Residual[])[] {
  const sorted = [...entries].sort(precedes);
  const groups: Residual[][] = [];
  for (const entry of sorted) {
    const last = groups[groups.length - 1];
    if (last !== undefined && last[0] !== undefined && precedes(last[0], entry) === 0) last.push(entry);
    else groups.push([entry]);
  }
  return groups;
}

function sequenceKey(sequence: readonly Residual[]): string {
  return sequence.map(entry => entry.index).join(',');
}

export function residualOrder(battle: Battle): Distribution<readonly Residual[]> {
  let distribution = certain<readonly Residual[]>([], sequenceKey);
  for (const group of tiedGroups(gathered(battle))) {
    distribution = flatMap(distribution, sequenceKey, prefix =>
      evenly(
        permutations(group).map(order => [...prefix, ...order]),
        sequenceKey
      )
    );
  }
  return distribution;
}

function replaceable(battle: BattleState, place: Participant): boolean {
  const side = sideVitals(battle, place.side);
  return side.pokemon.some((vitals, index) => !side.active.includes(index) && !fainted(vitals));
}

export function awaitingReplacement(battle: BattleState): boolean {
  const doubles = battle.build.gameType === 'doubles';
  return places(battle).some(place => fainted(vitalsAt(battle, place)) && (!doubles || replaceable(battle, place)));
}

function stayedIn(battle: Battle): Battle {
  return places(battle).reduce((next, place) => {
    const vitals = vitalsAt(next, place);
    return fainted(vitals) ? next : withVitalsAt(next, place, {...vitals, activeTurns: vitals.activeTurns + 1});
  }, battle);
}

function unhurt(battle: Battle): Battle {
  return places(battle).reduce((next, place) => withVitalsAt(next, place, withoutHurt(vitalsAt(next, place))), battle);
}

function advanced(battle: Battle): Battle {
  if (awaitingReplacement(battle)) return battle;
  return withTurn(unhurt(stayedIn(released(battle))), battle.vitals.turn + 1);
}

export function residuals(battle: Battle): Distribution<Battle> {
  if (wipedOut(battle)) return certain(battle, battleKey);
  if (awaitingReplacement(battle) && battle.build.gameType !== 'doubles') return certain(battle, battleKey);
  return map(residualOrder(battle), battleKey, sequence => advanced(settledUpdate(sequence.reduce(applied, battle))));
}
