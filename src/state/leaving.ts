import {shownBuild} from './battle';
import type {PokemonBuild} from './build';
import {NO_CONDITIONS} from './conditions';
import {NO_BOOSTS, type AbilityState, type PokemonVitals} from './vitals';

type Leaving<K extends keyof PokemonVitals> = 'kept' | ((left: PokemonVitals, member: PokemonBuild) => PokemonVitals[K]);

function standing(left: PokemonVitals, member: PokemonBuild): PokemonBuild {
  return shownBuild(member, {...left, forme: left.forme?.permanent === true ? left.forme : null});
}

export const ON_LEAVING: {readonly [K in keyof PokemonVitals]-?: Leaving<K>} = {
  hp: 'kept',
  status: 'kept',
  boosts: () => NO_BOOSTS,
  ability: (left, member) => standing(left, member).baseAbility,
  item: 'kept',
  lastItem: 'kept',
  types: (left, member) => (left.terastallized === null ? standing(left, member).species.types : [left.terastallized]),
  terastallized: 'kept',
  megaEvolved: 'kept',
  activeTurns: 'kept',
  hurtThisTurn: () => false,
  usedItemThisTurn: () => false,
  chewing: 'kept',
  lastMove: () => null,
  forme: left => (left.forme?.permanent === true ? left.forme : null),
  busted: 'kept',
  spent: 'kept',
  abilityState: 'kept',
  volatiles: () => NO_CONDITIONS,
  pp: 'kept',
};

export function leftField(left: PokemonVitals, member: PokemonBuild): PokemonVitals {
  const next: {[key: string]: unknown} = {};
  for (const [key, leaving] of Object.entries(ON_LEAVING) as readonly [keyof PokemonVitals, Leaving<keyof PokemonVitals>][]) {
    next[key] = leaving === 'kept' ? left[key] : leaving(left, member);
  }
  return next as PokemonVitals;
}

export function cameIn(vitals: PokemonVitals, initial: AbilityState, outlasting: readonly string[]): PokemonVitals {
  const kept = Object.entries(vitals.abilityState).filter(([key]) => outlasting.includes(key));
  return {...vitals, activeTurns: 0, chewing: null, busted: false, abilityState: {...initial, ...Object.fromEntries(kept)}};
}
