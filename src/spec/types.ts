import type {BoostsTable, GenderName, Generation, StatsTable} from '@pkmn/data';
import type {ConditionScalar, GameType, SideIndex} from '../state';

export type ConditionSpec = string | {readonly id: string; readonly state?: {readonly [key: string]: ConditionScalar}};

export type PokemonSpec = {
  readonly species: string;
  readonly level?: number;
  readonly nature?: string;
  readonly evs?: Partial<StatsTable>;
  readonly ivs?: Partial<StatsTable>;
  readonly gender?: GenderName;
  readonly happiness?: number;
  readonly ability?: string;
  readonly teraType?: string;
  readonly moves?: readonly string[];
  readonly item?: string;
  readonly lastItem?: string;
  readonly chewing?: {readonly berry: string; readonly counter: number};
  readonly lastMove?: string;
  readonly abilityState?: {readonly [key: string]: string | number | boolean};
  readonly spent?: readonly string[];
  readonly hp?: number;
  readonly status?: ConditionSpec;
  readonly boosts?: Partial<BoostsTable>;
  readonly volatiles?: readonly ConditionSpec[];
  readonly pp?: readonly number[];
  readonly terastallized?: boolean;
  readonly activeTurns?: number;
};

export type TargetSpec = {
  readonly side: SideIndex;
  readonly position?: number;
};

export type ActionSpec = {
  readonly move: string;
  readonly target?: TargetSpec;
  readonly mega?: boolean;
};

export type SideActionSpec = ActionSpec | string | readonly (ActionSpec | string)[];

export type SideSpec = {
  readonly team: PokemonSpec | readonly PokemonSpec[];
  readonly active?: readonly number[];
  readonly conditions?: readonly ConditionSpec[];
  readonly action: SideActionSpec;
};

export type TurnSpec = {
  readonly p1: SideActionSpec;
  readonly p2: SideActionSpec;
};

export type FieldSpec = {
  readonly weather?: ConditionSpec;
  readonly terrain?: ConditionSpec;
  readonly pseudoWeather?: readonly ConditionSpec[];
};

export type BattleSpec = {
  readonly gen: Generation;
  readonly gameType?: GameType;
  readonly p1: SideSpec;
  readonly p2: SideSpec;
  readonly field?: FieldSpec;
  readonly turn?: number;
};
