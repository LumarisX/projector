import type {ID} from '@pkmn/data';
import {shownBuild} from './battle';
import type {PokemonBuild} from './build';
import {NO_CONDITIONS, type ConditionState} from './conditions';
import {NO_BOOSTS, type AbilityState, type PokemonVitals} from './vitals';

const TOXIC = 'tox' as ID;

const TOXIC_STAGE = 'stage';

type Leaving<K extends keyof PokemonVitals> = 'kept' | ((left: PokemonVitals, member: PokemonBuild, outlasting: readonly string[]) => PokemonVitals[K]);

function standing(left: PokemonVitals, member: PokemonBuild): PokemonBuild {
  return shownBuild(member, {...left, forme: left.forme?.permanent === true ? left.forme : null});
}

function restung(status: ConditionState | null): ConditionState | null {
  if (status?.id !== TOXIC || status.state[TOXIC_STAGE] === undefined) return status;
  const {[TOXIC_STAGE]: _stage, ...rest} = status.state;
  return {...status, state: rest};
}

function outlasted(state: AbilityState, outlasting: readonly string[]): AbilityState {
  const kept = Object.entries(state).filter(([key]) => outlasting.includes(key));
  return kept.length === Object.keys(state).length ? state : Object.fromEntries(kept);
}

export const ON_LEAVING: {readonly [K in keyof PokemonVitals]-?: Leaving<K>} = {
  hp: 'kept',
  status: left => restung(left.status),
  boosts: () => NO_BOOSTS,
  ability: (left, member) => standing(left, member).baseAbility,
  item: 'kept',
  lastItem: 'kept',
  types: (left, member) => (left.terastallized === null ? standing(left, member).species.types : [left.terastallized]),
  terastallized: 'kept',
  megaEvolved: 'kept',
  activeTurns: () => 0,
  hurtThisTurn: () => false,
  usedItemThisTurn: () => false,
  chewing: () => null,
  lastMove: () => null,
  forme: left => (left.forme?.permanent === true ? left.forme : null),
  busted: () => false,
  spent: 'kept',
  abilityState: (left, _member, outlasting) => outlasted(left.abilityState, outlasting),
  volatiles: () => NO_CONDITIONS,
  pp: 'kept',
};

export function leftField(left: PokemonVitals, member: PokemonBuild, outlasting: readonly string[] = []): PokemonVitals {
  const next: {[key: string]: unknown} = {};
  for (const [key, leaving] of Object.entries(ON_LEAVING) as readonly [keyof PokemonVitals, Leaving<keyof PokemonVitals>][]) {
    next[key] = leaving === 'kept' ? left[key] : leaving(left, member, outlasting);
  }
  return next as PokemonVitals;
}
