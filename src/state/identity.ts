import type {BoostsTable, TypeName} from '@pkmn/data';
import type {Battle, ResolvedBattle} from './battle';
import type {ConditionSet, ConditionState} from './conditions';
import type {Classification} from './role';
import {INVARIANT, TELEMETRY, keyEncoder, keyed} from './role';
import type {BattleVitals, FieldVitals, PokemonVitals, SideVitals} from './vitals';
import {BOOST_IDS} from './vitals';

const ABSENT = '-';

function encodeCondition(entry: ConditionState): string {
  const fields = Object.keys(entry.state)
    .sort()
    .map(name => `${name}=${String(entry.state[name] ?? '')}`);
  return fields.length === 0 ? entry.id : `${entry.id}(${fields.join(',')})`;
}

function encodeOptionalCondition(entry: ConditionState | null): string {
  return entry === null ? ABSENT : encodeCondition(entry);
}

function encodeConditions(set: ConditionSet): string {
  return set.length === 0 ? ABSENT : set.map(encodeCondition).join(',');
}

function encodeBoosts(boosts: BoostsTable): string {
  return BOOST_IDS.map(id => boosts[id]).join('/');
}

function encodeTypes(types: readonly TypeName[]): string {
  return types.join('/');
}

const POKEMON: Classification<PokemonVitals> = {
  hp: keyed(String),
  status: keyed(encodeOptionalCondition),
  boosts: keyed(encodeBoosts),
  ability: keyed(ability => ability.id),
  item: keyed(item => item?.id ?? ABSENT),
  lastItem: keyed(item => item?.id ?? ABSENT),
  types: keyed(encodeTypes),
  terastallized: keyed(type => type ?? ABSENT),
  volatiles: keyed(encodeConditions),
  pp: keyed(remaining => remaining.join(',')),
};

export const pokemonKey = keyEncoder(POKEMON);

const SIDE: Classification<SideVitals> = {
  active: keyed(active => active.join(',')),
  pokemon: keyed(team => team.map(pokemonKey).join(';')),
  conditions: keyed(encodeConditions),
};

export const sideKey = keyEncoder(SIDE);

const FIELD: Classification<FieldVitals> = {
  weather: keyed(encodeOptionalCondition),
  terrain: keyed(encodeOptionalCondition),
  pseudoWeather: keyed(encodeConditions),
};

export const fieldKey = keyEncoder(FIELD);

const VITALS: Classification<BattleVitals> = {
  turn: keyed(String),
  field: keyed(fieldKey),
  sides: keyed(sides => sides.map(sideKey).join('#')),
};

export const vitalsKey = keyEncoder(VITALS);

const BATTLE: Classification<Battle> = {
  build: INVARIANT,
  vitals: keyed(vitalsKey),
  commitment: TELEMETRY,
};

export const battleKey = keyEncoder(BATTLE);

const RESOLVED: Classification<ResolvedBattle> = {
  build: INVARIANT,
  vitals: keyed(vitalsKey),
  producedBy: TELEMETRY,
};

export const resolvedKey = keyEncoder(RESOLVED);
