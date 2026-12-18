import type {ID} from '@pkmn/data';
import {
  consultedBy,
  engagement,
  ignoringAbility,
  itemIgnored,
  knobsOf,
  participation,
  scope,
  statusStates,
  tablesOf,
  weatherSuppressed,
} from '../mechanics';
import type {Answering, Chance, ConditionFields, Residue, Scope, Table, Tables} from '../mechanics';
import type {Distribution} from '../probability';
import {branch, certain, evenly, flatMap, map} from '../probability';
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
  samePlace,
  sideVitals,
  vitalsAt,
  withAbilityState,
  withDamage,
  withHp,
  withTurn,
  withVitalsAt,
  withoutHurt,
  withoutItemUse,
  writeAt,
} from '../state';
import {refuse} from '../refuse';
import {permutations} from './order';
import {restarted} from './restart';
import {afflicted, takesStatus} from './secondary';
import {mended} from './heal';
import {chewed, updated} from './update';
import {regressed} from './regress';
import {formeShifted, terrainChanged, weatherChanged} from './forme';
import {fallen} from './faint';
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
  readonly entry: Answering<'residual'>;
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

function tableFor(tables: Tables, where: Where): {readonly table: Table; readonly kind: string} {
  if (where.site === 'ability') return {table: tables.abilities, kind: 'ability'};
  if (where.site === 'item') return {table: tables.items, kind: 'item'};
  return {table: tables.conditions, kind: where.site === 'side' ? 'side condition' : where.site};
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
    const {table, kind} = tableFor(tablesOf(battle), where);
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
    if (vitals.item !== null && !itemIgnored(scope(battle, place))) add(borneAt('item', place), vitals.item.id, 'held', null, place);
    for (const {where, state} of ambient) {
      if (where.site === 'side' && where.side !== place.side) continue;
      add(where, state.id, 'ambient', state, place);
    }
  }

  return found;
}

function blockers(view: Scope): readonly Answering<'residual'>[] {
  return consultedBy(view, 'residual').map(({entry}) => entry);
}

function worn(battle: Battle, place: Participant, source: ID, amount: number): Battle {
  const view = scope(battle, place);
  for (const entry of blockers(view)) {
    const healing = entry.convertsResidual?.(view, source) ?? null;
    if (healing !== null) return mended(battle, place, healing);
  }
  if (blockers(view).some(entry => entry.blocksResidual?.(view, source) ?? false)) return battle;
  const dealt = blockers(view).reduce((sofar, entry) => {
    const scale = entry.scalesResidual?.(view, source) ?? null;
    return scale === null ? sofar : Math.max(1, Math.floor(sofar * scale));
  }, Math.max(1, Math.floor(amount)));
  return withVitalsAt(battle, place, withDamage(vitalsAt(battle, place), dealt));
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

function chanced(battle: Battle, chance: Chance, then: () => Distribution<Battle>): Distribution<Battle> {
  const [numerator, denominator] = chance;
  if (numerator >= denominator) return then();
  if (numerator <= 0) return certain(battle, battleKey);
  const taken = then();
  return flatMap(
    branch(
      [
        {value: true, weight: BigInt(numerator)},
        {value: false, weight: BigInt(denominator - numerator)},
      ],
      String
    ),
    battleKey,
    fires => (fires ? taken : certain(battle, battleKey))
  );
}

function recovered(battle: Battle, place: Participant, from: Participant): Battle {
  const spent = vitalsAt(battle, from).lastItem;
  if (vitalsAt(battle, place).item !== null || spent === null) return battle;
  const emptied = withVitalsAt(battle, from, {...vitalsAt(battle, from), lastItem: null});
  return withVitalsAt(emptied, place, {...vitalsAt(emptied, place), item: spent});
}

export function settledResidue(battle: Battle, place: Participant, source: ID, residue: Residue): Distribution<Battle> {
  switch (residue.kind) {
    case 'cure':
      return certain(cured(battle, place), battleKey);
    case 'heal':
      return certain(mended(battle, place, residue.amount), battleKey);
    case 'damage':
      return certain(worn(battle, place, source, residue.amount), battleKey);
    case 'status':
      return certain(inflictedOn(battle, place, residue.status), battleKey);
    case 'boost':
      return certain(shifted(battle, place, place, null, residue.boosts).battle, battleKey);
    case 'recover':
      return certain(recovered(battle, place, residue.from), battleKey);
    case 'chew':
      return certain(chewed(battle, place), battleKey);
    case 'track':
      return certain(withVitalsAt(battle, place, withAbilityState(vitalsAt(battle, place), residue.changes)), battleKey);
    case 'forme':
      return certain(formeShifted(battle, place, residue.shift), battleKey);
    case 'chance':
      return chanced(battle, residue.chance, () => settledResidue(battle, place, source, residue.then));
    case 'sample':
      return flatMap(evenly(residue.among.keys(), String), battleKey, index => settledResidue(battle, place, source, residue.among[index]!));
    case 'onto':
      return fainted(vitalsAt(battle, residue.at)) ? certain(battle, battleKey) : settledResidue(battle, residue.at, source, residue.then);
    case 'sequence':
      return residue.steps.reduce<Distribution<Battle>>(
        (sofar, step) => flatMap(sofar, battleKey, next => (wipedOut(next) ? certain(next, battleKey) : settledResidue(next, place, source, step))),
        certain(battle, battleKey)
      );
  }
}

function inflictedOn(battle: Battle, place: Participant, status: ID): Battle {
  if (!takesStatus(engagement(battle, place, place), null, status)) return battle;
  const states = statusStates(knobsOf(battle), status);
  const only = states[0];
  if (states.length !== 1 || only === undefined) refuse(`a residual that inflicts "${status}" would branch over its length, which this does not model`);
  return afflicted(battle, place, status, only, null, 'a residual');
}

function weatheredAt(battle: Battle, weather: ID, place: Participant): Distribution<Battle> {
  let next = certain(battle, battleKey);
  for (const {id, entry} of consultedBy(scope(battle, place), 'residual')) {
    next = flatMap(next, battleKey, current => {
      if (fainted(vitalsAt(current, place))) return certain(current, battleKey);
      const residue = entry.weathered?.(scope(current, place), weather) ?? null;
      return residue === null ? certain(current, battleKey) : settledResidue(current, place, id, residue);
    });
  }
  return next;
}

function ran(battle: Battle, residual: Residual, place: Participant): Distribution<Battle> {
  const hook = residual.role === 'upkeep' ? residual.entry.upkeep : residual.entry.residual;
  const residue: Residue | null = hook === undefined ? null : hook(scope(battle, place));
  const settled =
    residue === null
      ? certain(battle, battleKey)
      : settledResidue(residue.state === null ? battle : recorded(battle, residual, residue.state), place, residual.id, residue);
  if (residual.role !== 'upkeep' || residual.where.site !== 'weather') return settled;
  return flatMap(settled, battleKey, next =>
    fainted(vitalsAt(next, place)) || weatherSuppressed(next) ? certain(next, battleKey) : weatheredAt(next, residual.id, place)
  );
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

function ended(battle: Battle, residual: Residual, holder: Participant | null): Battle {
  if (residual.entry.faintsAtEnd !== true) return battle;
  if (holder === null) refuse(`"${residual.id}" faints its holder when it ends, and it is held by no Pokemon`);
  return withVitalsAt(battle, holder, withHp(vitalsAt(battle, holder), 0));
}

type Pass = {
  readonly battle: Battle;
  readonly unsettled: readonly Participant[];
};

function passKey(pass: Pass): string {
  return `${battleKey(pass.battle)}|${pass.unsettled.map(place => `${place.side}:${place.position}`).join(',')}`;
}

function settledPass(battle: Battle): Pass {
  return {battle, unsettled: []};
}

function passed(pass: Pass, residual: Residual): Distribution<Pass> {
  const {battle, unsettled} = pass;
  if (wipedOut(battle) && unsettled.length === 0) return certain(pass, passKey);
  const current = readAt(battle, residual.where, residual.id);
  if (current === null) return certain(pass, passKey);
  const holder = holderOf(residual.where);
  if (holder !== null && unsettled.some(place => samePlace(place, holder))) {
    refuse(`"${residual.id}" would run on a Pokemon whose count ended this turn before its faint is settled, which this does not model`);
  }
  if (holder !== null && fainted(vitalsAt(battle, holder))) return certain(pass, passKey);
  if (residual.role !== 'ambient' && counter(current, 'duration') === 1) {
    const cleared = ended(clearAt(battle, residual.where, residual.id, 'a residual'), residual, holder);
    const after = residual.where.site === 'weather' ? weatherChanged(cleared) : residual.where.site === 'terrain' ? terrainChanged(cleared) : cleared;
    const fell = holder !== null && fainted(vitalsAt(after, holder)) ? [holder] : [];
    if (fell.length > 0 && fallen(battle, after) !== after) {
      refuse(`"${residual.id}" faints its holder as it ends, and the sim settles what that faint sets off at a later point this does not model`);
    }
    return certain({battle: after, unsettled: [...unsettled, ...fell]}, passKey);
  }
  return map(applied(battle, residual, current), passKey, settledPass);
}

function applied(battle: Battle, residual: Residual, current: ConditionState): Distribution<Battle> {
  let start = battle;
  if (residual.role !== 'ambient') {
    const left = counter(current, 'duration');
    if (left !== undefined && left > 0) {
      start = writeAt(battle, residual.where, condition(residual.id, {...current.state, duration: left - 1}), 'a residual');
    }
  }
  let next = certain(start, battleKey);
  for (const place of reached(start, residual)) {
    next = flatMap(next, battleKey, sofar =>
      fainted(vitalsAt(sofar, place))
        ? certain(sofar, battleKey)
        : map(ran(sofar, residual, place), battleKey, ranOut => restarted(fallen(sofar, ranOut), 'residual'))
    );
  }
  return weatherUpdates(start, residual) ? map(next, battleKey, settledUpdate) : next;
}

function weatherUpdates(battle: Battle, residual: Residual): boolean {
  return residual.role === 'upkeep' && residual.where.site === 'weather' && knobsOf(battle).weatherUpdates;
}

function settledUpdate(battle: Battle): Battle {
  return wipedOut(battle) ? battle : updated(battle, 'residuals');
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
  return places(battle).reduce((next, place) => withVitalsAt(next, place, withoutItemUse(withoutHurt(vitalsAt(next, place)))), battle);
}

function advanced(battle: Battle): Battle {
  if (awaitingReplacement(battle)) return battle;
  return withTurn(unhurt(stayedIn(released(battle))), battle.vitals.turn + 1);
}

export function residuals(battle: Battle): Distribution<Battle> {
  if (wipedOut(battle)) return certain(battle, battleKey);
  return flatMap(residualOrder(battle), battleKey, sequence =>
    map(
      sequence.reduce<Distribution<Pass>>((sofar, residual) => flatMap(sofar, passKey, next => passed(next, residual)), certain(settledPass(battle), passKey)),
      battleKey,
      settled => advanced(settledUpdate(regressed(battle, settled.battle)))
    )
  );
}
