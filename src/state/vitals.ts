import type {Ability, BoostID, BoostsTable, ID, Item, TypeName} from '@pkmn/data';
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
  readonly megaEvolved: boolean;
  readonly activeTurns: number;
  readonly hurtThisTurn: boolean;
  readonly usedItemThisTurn: boolean;
  readonly chewing: Chewing | null;
  readonly lastMove: ID | null;
  readonly forme: Forme | null;
  readonly busted: boolean;
  readonly spent: readonly ID[];
  readonly abilityState: AbilityState;
  readonly volatiles: ConditionSet;
  readonly pp: readonly number[];
};

export type AbilityState = {readonly [key: string]: string | number | boolean};

export const NO_ABILITY_STATE: AbilityState = {};

export type Forme = {
  readonly id: ID;
  readonly permanent: boolean;
};

export type Chewing = {
  readonly berry: Item;
  readonly counter: number;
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
  let moved = false;
  for (const [stat, stage] of Object.entries(boosts)) {
    if (vitals.boosts[stat as keyof BoostsTable] !== stage) moved = true;
  }
  return moved ? {...vitals, boosts: {...vitals.boosts, ...boosts}} : vitals;
}

export function withHp(vitals: PokemonVitals, hp: number): PokemonVitals {
  if (hp === vitals.hp) return vitals;
  if (hp > 0) return {...vitals, hp};
  return {...vitals, hp, volatiles: NO_CONDITIONS, boosts: NO_BOOSTS, lastMove: null, hurtThisTurn: false};
}

export function withLastMove(vitals: PokemonVitals, lastMove: ID): PokemonVitals {
  return vitals.lastMove === lastMove ? vitals : {...vitals, lastMove};
}

export function withDamage(vitals: PokemonVitals, damage: number): PokemonVitals {
  if (damage <= 0) return vitals;
  const hp = Math.max(0, vitals.hp - damage);
  const after = withHp(vitals, hp);
  const hurtThisTurn = hp > 0;
  return after.hurtThisTurn === hurtThisTurn ? after : {...after, hurtThisTurn};
}

export function withoutHurt(vitals: PokemonVitals): PokemonVitals {
  return vitals.hurtThisTurn ? {...vitals, hurtThisTurn: false} : vitals;
}

export function withoutItemUse(vitals: PokemonVitals): PokemonVitals {
  return vitals.usedItemThisTurn ? {...vitals, usedItemThisTurn: false} : vitals;
}

export function withItemSpent(vitals: PokemonVitals): PokemonVitals {
  if (vitals.item === null) return vitals;
  return {...vitals, item: null, lastItem: vitals.item, usedItemThisTurn: true};
}

export function withAbility(vitals: PokemonVitals, ability: Ability): PokemonVitals {
  return {...vitals, ability, chewing: null, busted: false, abilityState: NO_ABILITY_STATE};
}

export function withAbilityState(vitals: PokemonVitals, changes: {readonly [key: string]: string | number | boolean | null}): PokemonVitals {
  const next: {[key: string]: string | number | boolean} = {...vitals.abilityState};
  for (const [key, value] of Object.entries(changes)) {
    if (value === null) delete next[key];
    else next[key] = value;
  }
  return {...vitals, abilityState: next};
}

export function withBusted(vitals: PokemonVitals, busted: boolean): PokemonVitals {
  return vitals.busted === busted ? vitals : {...vitals, busted};
}

export function withSpent(vitals: PokemonVitals, id: ID): PokemonVitals {
  return vitals.spent.includes(id) ? vitals : {...vitals, spent: [...vitals.spent, id].sort()};
}

export function withChewing(vitals: PokemonVitals, chewing: Chewing | null): PokemonVitals {
  return {...vitals, chewing};
}

export function withStatus(vitals: PokemonVitals, status: ConditionState | null): PokemonVitals {
  return status === vitals.status ? vitals : {...vitals, status};
}

export function withVolatiles(vitals: PokemonVitals, volatiles: ConditionSet): PokemonVitals {
  return volatiles === vitals.volatiles ? vitals : {...vitals, volatiles};
}

export function withConditions(side: SideVitals, conditions: ConditionSet): SideVitals {
  return conditions === side.conditions ? side : {...side, conditions};
}

export function withWeather(field: FieldVitals, weather: ConditionState | null): FieldVitals {
  return weather === field.weather ? field : {...field, weather};
}

export function withTerrain(field: FieldVitals, terrain: ConditionState | null): FieldVitals {
  return terrain === field.terrain ? field : {...field, terrain};
}

export function withPseudoWeather(field: FieldVitals, pseudoWeather: ConditionSet): FieldVitals {
  return pseudoWeather === field.pseudoWeather ? field : {...field, pseudoWeather};
}

export function withPp(vitals: PokemonVitals, slot: number, remaining: number): PokemonVitals {
  const current = vitals.pp[slot];
  if (current === undefined) throw new Error(`no pp tracked for move slot ${slot}`);
  if (current === remaining) return vitals;
  const next = [...vitals.pp];
  next[slot] = remaining;
  return {...vitals, pp: next};
}
