import type {ID} from '@pkmn/data';
import {ABILITIES, CONDITIONS, ITEMS, borneBy, onField, ownConditions, participation, scope} from '../mechanics';
import type {ConditionFields, Participation, Residue, Scope, Table} from '../mechanics';
import type {Distribution} from '../probability';
import {certain, evenly, flatMap, map} from '../probability';
import type {Battle, ConditionState, Participant, SideIndex} from '../state';
import {
  SIDE_INDICES,
  battleKey,
  buildAt,
  condition,
  counter,
  fainted,
  getCondition,
  maxhp,
  places,
  sideVitals,
  vitalsAt,
  withCondition,
  withConditions,
  withField,
  withHp,
  withPseudoWeather,
  withSideVitals,
  withStatus,
  withTerrain,
  withTurn,
  withVitalsAt,
  withVolatiles,
  withWeather,
  withoutCondition,
} from '../state';
import {refuse} from '../refuse';
import {permutations} from './order';
import {actionSpeed} from './speed';

const UNORDERED = 4294967296;

type Site =
  | {readonly kind: 'status'; readonly place: Participant}
  | {readonly kind: 'volatile'; readonly place: Participant}
  | {readonly kind: 'ability'; readonly place: Participant}
  | {readonly kind: 'item'; readonly place: Participant}
  | {readonly kind: 'side'; readonly side: SideIndex}
  | {readonly kind: 'weather'}
  | {readonly kind: 'terrain'}
  | {readonly kind: 'pseudoWeather'};

type Role = 'held' | 'ambient' | 'upkeep';

export type Residual = {
  readonly index: number;
  readonly id: ID;
  readonly site: Site;
  readonly role: Role;
  readonly entry: Participation;
  readonly at: Participant | null;
  readonly order: number;
  readonly subOrder: number;
  readonly speed: number;
};

function holderOf(site: Site): Participant | null {
  return site.kind === 'status' || site.kind === 'volatile' || site.kind === 'ability' || site.kind === 'item' ? site.place : null;
}

function present(id: ID, carried: boolean): ConditionState | null {
  return carried ? condition(id) : null;
}

function held(battle: Battle, site: Site, id: ID): ConditionState | null {
  switch (site.kind) {
    case 'status': {
      const status = vitalsAt(battle, site.place).status;
      return status !== null && status.id === id ? status : null;
    }
    case 'volatile':
      return getCondition(vitalsAt(battle, site.place).volatiles, id) ?? null;
    case 'ability':
      return present(id, vitalsAt(battle, site.place).ability.id === id);
    case 'item':
      return present(id, vitalsAt(battle, site.place).item?.id === id);
    case 'side':
      return getCondition(sideVitals(battle, site.side).conditions, id) ?? null;
    case 'weather': {
      const weather = battle.vitals.field.weather;
      return weather !== null && weather.id === id ? weather : null;
    }
    case 'terrain': {
      const terrain = battle.vitals.field.terrain;
      return terrain !== null && terrain.id === id ? terrain : null;
    }
    case 'pseudoWeather':
      return getCondition(battle.vitals.field.pseudoWeather, id) ?? null;
  }
}

function stored(battle: Battle, site: Site, entry: ConditionState): Battle {
  switch (site.kind) {
    case 'status':
      return {...battle, ...withVitalsAt(battle, site.place, withStatus(vitalsAt(battle, site.place), entry))};
    case 'volatile': {
      const vitals = vitalsAt(battle, site.place);
      return {...battle, ...withVitalsAt(battle, site.place, withVolatiles(vitals, withCondition(vitals.volatiles, entry)))};
    }
    case 'ability':
    case 'item':
      throw new Error(`the ${site.kind} "${entry.id}" carries no state a residual can write`);
    case 'side': {
      const vitals = sideVitals(battle, site.side);
      return {...battle, ...withSideVitals(battle, site.side, withConditions(vitals, withCondition(vitals.conditions, entry)))};
    }
    case 'weather':
      return {...battle, ...withField(battle, withWeather(battle.vitals.field, entry))};
    case 'terrain':
      return {...battle, ...withField(battle, withTerrain(battle.vitals.field, entry))};
    case 'pseudoWeather':
      return {...battle, ...withField(battle, withPseudoWeather(battle.vitals.field, withCondition(battle.vitals.field.pseudoWeather, entry)))};
  }
}

function lifted(battle: Battle, site: Site, id: ID): Battle {
  switch (site.kind) {
    case 'status':
      return {...battle, ...withVitalsAt(battle, site.place, withStatus(vitalsAt(battle, site.place), null))};
    case 'volatile': {
      const vitals = vitalsAt(battle, site.place);
      return {...battle, ...withVitalsAt(battle, site.place, withVolatiles(vitals, withoutCondition(vitals.volatiles, id)))};
    }
    case 'ability':
    case 'item':
      throw new Error(`the ${site.kind} "${id}" carries no duration a residual can end`);
    case 'side': {
      const vitals = sideVitals(battle, site.side);
      return {...battle, ...withSideVitals(battle, site.side, withConditions(vitals, withoutCondition(vitals.conditions, id)))};
    }
    case 'weather':
      return {...battle, ...withField(battle, withWeather(battle.vitals.field, null))};
    case 'terrain':
      return {...battle, ...withField(battle, withTerrain(battle.vitals.field, null))};
    case 'pseudoWeather':
      return {...battle, ...withField(battle, withPseudoWeather(battle.vitals.field, withoutCondition(battle.vitals.field.pseudoWeather, id)))};
  }
}

type Declared = {readonly [key: string]: unknown};

function declaredNumber(effect: object, name: string): number | undefined {
  const value = (effect as Declared)[name];
  return typeof value === 'number' ? value : undefined;
}

function defaultSubOrder(site: Site, effectType: string): number {
  if (effectType === 'Ability') return 7;
  if (effectType === 'Item') return 8;
  if (effectType === 'Weather') return 5;
  if (effectType !== 'Condition') return 0;
  if (site.kind === 'side') return 4;
  return site.kind === 'terrain' || site.kind === 'pseudoWeather' ? 5 : 2;
}

function prefixOf(site: Site, role: Role): string {
  if (role !== 'upkeep') return 'onResidual';
  return site.kind === 'side' ? 'onSideResidual' : 'onFieldResidual';
}

function effectFor(battle: Battle, site: Site, id: ID): object {
  const gen = battle.build.gen;
  const found = site.kind === 'ability' ? gen.abilities.get(id) : site.kind === 'item' ? gen.items.get(id) : gen.conditions.get(id);
  if (found === undefined) refuse(`this generation has no effect "${id}"`);
  return found as unknown as object;
}

function tableFor(site: Site): {readonly table: Table; readonly kind: string} {
  if (site.kind === 'ability') return {table: ABILITIES, kind: 'ability'};
  if (site.kind === 'item') return {table: ITEMS, kind: 'item'};
  return {table: CONDITIONS, kind: site.kind === 'side' ? 'side condition' : site.kind};
}

export function gathered(battle: Battle): readonly Residual[] {
  const found: Residual[] = [];
  const field = battle.vitals.field;
  const ambient: {readonly site: Site; readonly state: ConditionState}[] = [];

  for (const entry of field.pseudoWeather) ambient.push({site: {kind: 'pseudoWeather'}, state: entry});
  if (field.weather !== null) ambient.push({site: {kind: 'weather'}, state: field.weather});
  if (field.terrain !== null) ambient.push({site: {kind: 'terrain'}, state: field.terrain});
  for (const side of SIDE_INDICES) {
    for (const entry of sideVitals(battle, side).conditions) ambient.push({site: {kind: 'side', side}, state: entry});
  }

  const add = (site: Site, id: ID, role: Role, state: ConditionState | null, at: Participant | null): void => {
    const {table, kind} = tableFor(site);
    const entry = participation(table, kind, id, 'residual');
    const hook = role === 'upkeep' ? entry.upkeep : entry.residual;
    const lasting = role !== 'ambient' && (counter(state, 'duration') ?? 0) > 0;
    if (hook === undefined && !lasting) return;
    const effect = effectFor(battle, site, id);
    found.push({
      index: found.length,
      id,
      site,
      role,
      entry,
      at,
      order: declaredNumber(effect, `${prefixOf(site, role)}Order`) ?? UNORDERED,
      subOrder: declaredNumber(effect, `${prefixOf(site, role)}SubOrder`) ?? defaultSubOrder(site, String((effect as Declared)['effectType'] ?? '')),
      speed: at === null ? 0 : actionSpeed(battle, at),
    });
  };

  for (const {site, state} of ambient) add(site, state.id, 'upkeep', state, null);

  for (const place of places(battle)) {
    const vitals = vitalsAt(battle, place);
    if (vitals.status !== null) add({kind: 'status', place}, vitals.status.id, 'held', vitals.status, place);
    for (const volatile of vitals.volatiles) add({kind: 'volatile', place}, volatile.id, 'held', volatile, place);
    add({kind: 'ability', place}, vitals.ability.id, 'held', null, place);
    if (vitals.item !== null) add({kind: 'item', place}, vitals.item.id, 'held', null, place);
    for (const {site, state} of ambient) {
      if (site.kind === 'side' && site.side !== place.side) continue;
      add(site, state.id, 'ambient', state, place);
    }
  }

  return found;
}

function blockers(view: Scope): readonly Participation[] {
  const consulted: Participation[] = [...borneBy(view, 'residual')];
  for (const entry of ownConditions(view)) consulted.push(participation(CONDITIONS, 'side condition', entry.id, 'residual'));
  consulted.push(...onField(view, 'residual'));
  return consulted;
}

function worn(battle: Battle, place: Participant, source: ID, amount: number): Battle {
  const view = scope(battle, place);
  if (blockers(view).some(entry => entry.blocksResidual?.(view, source) ?? false)) return battle;
  const vitals = vitalsAt(battle, place);
  return {...battle, ...withVitalsAt(battle, place, withHp(vitals, Math.max(0, vitals.hp - Math.max(1, Math.floor(amount)))))};
}

function mended(battle: Battle, place: Participant, amount: number): Battle {
  const raw = Math.trunc(amount > 0 && amount <= 1 ? 1 : amount);
  if (raw <= 0) return battle;
  const vitals = vitalsAt(battle, place);
  const full = maxhp(buildAt(battle, place));
  if (vitals.hp === 0 || vitals.hp >= full) return battle;
  return {...battle, ...withVitalsAt(battle, place, withHp(vitals, Math.min(full, vitals.hp + raw)))};
}

function recorded(battle: Battle, residual: Residual, fields: ConditionFields): Battle {
  const current = held(battle, residual.site, residual.id);
  if (current === null) return battle;
  return stored(battle, residual.site, condition(residual.id, {...current.state, ...fields}));
}

function ran(battle: Battle, residual: Residual, place: Participant): Battle {
  const hook = residual.role === 'upkeep' ? residual.entry.upkeep : residual.entry.residual;
  if (hook === undefined) return battle;
  const residue: Residue | null = hook(scope(battle, place));
  if (residue === null) return battle;
  const next = residue.state === null ? battle : recorded(battle, residual, residue.state);
  return residue.kind === 'heal' ? mended(next, place, residue.amount) : worn(next, place, residual.id, residue.amount);
}

function reached(battle: Battle, residual: Residual): readonly Participant[] {
  if (residual.at !== null) return [residual.at];
  const site = residual.site;
  const wanted = places(battle).filter(place => site.kind !== 'side' || place.side === site.side);
  return [...wanted].sort((a, b) => actionSpeed(battle, b) - actionSpeed(battle, a));
}

function applied(battle: Battle, residual: Residual): Battle {
  const current = held(battle, residual.site, residual.id);
  if (current === null) return battle;
  const holder = holderOf(residual.site);
  if (holder !== null && fainted(vitalsAt(battle, holder))) return battle;
  let next = battle;
  if (residual.role !== 'ambient') {
    const left = counter(current, 'duration');
    if (left !== undefined && left > 0) {
      if (left === 1) return lifted(battle, residual.site, residual.id);
      next = stored(battle, residual.site, condition(residual.id, {...current.state, duration: left - 1}));
    }
  }
  for (const place of reached(next, residual)) {
    if (fainted(vitalsAt(next, place))) continue;
    next = ran(next, residual, place);
  }
  return next;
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

export function awaitingReplacement(battle: Battle): boolean {
  return places(battle).some(place => fainted(vitalsAt(battle, place)));
}

function advanced(battle: Battle): Battle {
  if (awaitingReplacement(battle)) return battle;
  return {...battle, ...withTurn(battle, battle.vitals.turn + 1)};
}

export function residuals(battle: Battle): Distribution<Battle> {
  if (awaitingReplacement(battle)) return certain(battle, battleKey);
  return map(residualOrder(battle), battleKey, sequence => advanced(sequence.reduce(applied, battle)));
}
