import type {Ability, BoostID, BoostsTable, Item, TypeName} from '@pkmn/data';
import type {ConditionSet, ConditionState} from './conditions';
import {NO_CONDITIONS} from './conditions';

export const BOOST_IDS: readonly BoostID[] = ['atk', 'def', 'spa', 'spd', 'spe', 'accuracy', 'evasion'];

export const NO_BOOSTS: BoostsTable = {atk: 0, def: 0, spa: 0, spd: 0, spe: 0, accuracy: 0, evasion: 0};

export type PokemonVitals = {
  readonly hp: number;
  readonly status: ConditionState | null;
  readonly boosts: BoostsTable;
  readonly ability: Ability;
  readonly item: Item | null;
  readonly lastItem: Item | null;
  readonly types: readonly TypeName[];
  readonly terastallized: TypeName | null;
  readonly volatiles: ConditionSet;
  readonly pp: readonly number[];
};

export type SideVitals = {
  readonly active: readonly number[];
  readonly pokemon: readonly PokemonVitals[];
  readonly conditions: ConditionSet;
};

export type FieldVitals = {
  readonly weather: ConditionState | null;
  readonly terrain: ConditionState | null;
  readonly pseudoWeather: ConditionSet;
};

export type BattleVitals = {
  readonly turn: number;
  readonly field: FieldVitals;
  readonly sides: readonly [SideVitals, SideVitals];
};

export const CLEAR_FIELD: FieldVitals = {weather: null, terrain: null, pseudoWeather: NO_CONDITIONS};

export function fainted(vitals: PokemonVitals): boolean {
  return vitals.hp <= 0;
}

export function pp(vitals: PokemonVitals, slot: number): number {
  const remaining = vitals.pp[slot];
  if (remaining === undefined) throw new Error(`no pp tracked for move slot ${slot}`);
  return remaining;
}

export function withBoosts(vitals: PokemonVitals, boosts: Partial<BoostsTable>): PokemonVitals {
  return {...vitals, boosts: {...vitals.boosts, ...boosts}};
}

export function withHp(vitals: PokemonVitals, hp: number): PokemonVitals {
  return hp === vitals.hp ? vitals : {...vitals, hp};
}

export function withStatus(vitals: PokemonVitals, status: ConditionState | null): PokemonVitals {
  return {...vitals, status};
}

export function withVolatiles(vitals: PokemonVitals, volatiles: ConditionSet): PokemonVitals {
  return {...vitals, volatiles};
}

export function withConditions(side: SideVitals, conditions: ConditionSet): SideVitals {
  return {...side, conditions};
}

export function withWeather(field: FieldVitals, weather: ConditionState | null): FieldVitals {
  return {...field, weather};
}

export function withTerrain(field: FieldVitals, terrain: ConditionState | null): FieldVitals {
  return {...field, terrain};
}

export function withPseudoWeather(field: FieldVitals, pseudoWeather: ConditionSet): FieldVitals {
  return {...field, pseudoWeather};
}

export function withPp(vitals: PokemonVitals, slot: number, remaining: number): PokemonVitals {
  const next = [...vitals.pp];
  if (next[slot] === undefined) throw new Error(`no pp tracked for move slot ${slot}`);
  next[slot] = remaining;
  return {...vitals, pp: next};
}
