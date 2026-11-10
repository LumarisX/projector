import type {BoostID, BoostsTable, Generation, ID, Move, StatID, TypeName} from '@pkmn/data';
import type {Distribution} from '../probability';
import {refuse} from '../refuse';
import type {ConditionScalar, Participant} from '../state';
import type {Engagement, Scope} from './scope';

export type Modifier = readonly [numerator: number, denominator: number];

export type Chain = {readonly kind: 'chain'; readonly modifier: Modifier};

export type SpeedEffect = Chain | {readonly kind: 'after'; readonly apply: (speed: number) => number};

export type Adjustment = Chain | {readonly kind: 'set'; readonly value: number};

export type AccuracyEffect = Adjustment;

export function chained(numerator: number, denominator = 0x1000): Chain {
  return {kind: 'chain', modifier: [numerator, denominator]};
}

export function afterwards(apply: (speed: number) => number): SpeedEffect {
  return {kind: 'after', apply};
}

export function fixed(value: number): Adjustment {
  return {kind: 'set', value};
}

export function makesContact(move: Move): boolean {
  return move.flags['contact'] === 1;
}

export const HOOKS = [
  'speed',
  'priority',
  'prevent',
  'pp',
  'accuracy',
  'hits',
  'crit',
  'damage',
  'hit',
  'immunity',
  'redirect',
  'allied',
  'copy',
  'inherit',
  'type',
  'damagingHit',
  'status',
  'boost',
  'self',
  'residual',
  'update',
  'breaks',
  'start',
  'end',
] as const;

export type Hook = (typeof HOOKS)[number];

export type HitDeclaration = {
  readonly multihit: number | readonly number[] | null;
  readonly multiaccuracy: boolean;
};

export type SpeedHook = (view: Scope) => SpeedEffect | null;

export type PriorityHook = (view: Scope, move: Move, priority: number) => number;

export type Fraction = {
  readonly value: number;
  readonly chance: Chance;
};

export type FractionalPriorityHook = (view: Scope, move: Move, fraction: number) => Fraction | null;

export type DeductPPHook = (view: Engagement, move: Move) => number | null;

export type AccuracyHook = (view: Engagement, move: Move, accuracy: number) => AccuracyEffect | null;

export type NeverMissHook = (view: Engagement, move: Move) => boolean;

export type IgnoresBoostsHook = (view: Engagement) => boolean;

export type IgnoresEvasionHook = (view: Engagement, move: Move) => boolean;

export type TurnsAwayHook = (view: Engagement, move: Move) => boolean;

export type BlocksMoveHook = (view: Engagement, move: Move, priority: number) => boolean;

export type ShieldsHook = (view: Engagement, move: Move, priority: number) => boolean;

export type Breach = 'whole' | 'quarter';

export type PiercesProtectHook = (view: Engagement, move: Move) => Breach | null;

export type Absorption =
  | {readonly kind: 'heal'; readonly amount: number}
  | {readonly kind: 'boost'; readonly boosts: Partial<BoostsTable>}
  | {readonly kind: 'volatile'; readonly id: ID};

export type AbsorbsHook = (view: Engagement, move: Move) => Absorption | null;

export type DeclaresHook = (view: Engagement, move: Move, declared: HitDeclaration) => HitDeclaration | null;

export type HitsHook = (view: Engagement, declared: HitDeclaration, rolled: Distribution<number>) => Distribution<number> | null;

export function hitsKey(count: number): string {
  return String(count);
}

export type CritRatioHook = (view: Engagement, move: Move, ratio: number) => number;

export type OffensiveStat = 'atk' | 'spa';

export type DefensiveStat = 'def' | 'spd';

export type DamageStat = OffensiveStat | DefensiveStat;

export type Landing = {
  readonly crit: boolean;
  readonly typeMod: number;
};

export type BasePowerHook = (view: Engagement, move: Move, power: number) => Adjustment | null;

export type StatHook = (view: Engagement, move: Move, stat: DamageStat, value: number) => Adjustment | null;

export type DamageHook = (view: Engagement, move: Move, landing: Landing, damage: number) => Adjustment | null;

export type StabHook = (view: Engagement, move: Move, stab: number) => number | null;

export type Endurance = {
  readonly damage: number;
  readonly consumesItem: boolean;
};

export type DamageTakenHook = (view: Engagement, move: Move | null, damage: number) => Endurance | null;

export type BlocksCritHook = (view: Engagement, move: Move) => boolean;

export type Affliction = {
  readonly status: ID;
  readonly chance: Chance;
};

export type Retort =
  | {readonly kind: 'hurt'; readonly amount: number}
  | {readonly kind: 'boost'; readonly boosts: Partial<BoostsTable>}
  | {readonly kind: 'foeBoost'; readonly boosts: Partial<BoostsTable>}
  | {readonly kind: 'inflict'; readonly afflictions: readonly Affliction[]}
  | {readonly kind: 'cure'}
  | {readonly kind: 'useItem'};

export type DamagingHitHook = (view: Engagement, move: Move, damage: number) => Retort | null;

export type BlocksStatusHook = (view: Engagement, move: Move | null, status: ID) => boolean;

export type ReflectsStatusHook = (view: Engagement, status: ID) => boolean;

export type SuppressesSecondaryHook = (view: Engagement, move: Move) => boolean;

export type ShieldsSecondaryHook = (view: Engagement, move: Move) => boolean;

export type StealsHook = (view: Engagement, move: Move) => boolean;

export type AddedSecondary = {
  readonly chance: number;
  readonly volatileStatus: ID;
};

export type AddsSecondaryHook = (view: Engagement, move: Move) => AddedSecondary | null;

export type ScalesSecondaryHook = (view: Engagement, move: Move) => number;

export type BlocksVolatileHook = (view: Engagement, move: Move, volatile: ID) => boolean;

export type BoostTable = Partial<BoostsTable>;

export type ChangesBoostHook = (view: Engagement, move: Move | null, stat: BoostID, stages: number) => number | null;

export type BlocksBoostHook = (view: Engagement, move: Move | null, stat: BoostID, stages: number) => boolean;

export type AnswersBoostHook = (view: Engagement, move: Move | null, stat: BoostID, stages: number) => BoostTable | null;

export const LAST_ORDER = Number.MAX_SAFE_INTEGER;

export type Backlash = 'recoil' | 'crash' | 'item' | 'punishment';

export type BacklashHook = (view: Scope, move: Move) => number | null;

export type BlocksBacklashHook = (view: Scope, move: Move, cause: Backlash) => boolean;

export type SuppressesBacklashHook = (view: Scope, move: Move) => boolean;

export type RestoresHook = (view: Scope, move: Move, dealt: number) => number | null;

export type KnocksOutHook = (view: Scope, move: Move) => BoostTable | null;

export type ConditionFields = {readonly [key: string]: ConditionScalar};

export type Chance = readonly [numerator: number, denominator: number];

export const ALWAYS: Chance = [1, 1];

export const NEVER: Chance = [0, 1];

export type Interference = {
  readonly stops: Chance;
  readonly state?: ConditionFields;
  readonly ends?: boolean;
  readonly hurts?: number;
};

export type PreventHook = (view: Scope, move: Move) => Interference | null;

export type DisablesHook = (view: Scope, move: Move) => boolean;

export type Residue =
  | {
      readonly kind: 'damage' | 'heal';
      readonly amount: number;
      readonly state: ConditionFields | null;
    }
  | {readonly kind: 'cure'; readonly state: null}
  | {readonly kind: 'status'; readonly status: ID; readonly state: null}
  | {readonly kind: 'boost'; readonly boosts: BoostTable; readonly state: null};

export function damages(amount: number, state: ConditionFields | null = null): Residue {
  return {kind: 'damage', amount, state};
}

export function heals(amount: number, state: ConditionFields | null = null): Residue {
  return {kind: 'heal', amount, state};
}

export const CURE: Residue = {kind: 'cure', state: null};

export function inflicts(status: ID): Residue {
  return {kind: 'status', status, state: null};
}

export function raises(boosts: BoostTable): Residue {
  return {kind: 'boost', boosts, state: null};
}

export type ResidualHook = (view: Scope) => Residue | null;

export type WeatheredHook = (view: Scope, weather: ID) => Residue | null;

export type BlocksResidualHook = (view: Scope, source: ID) => boolean;

export type ConvertsResidualHook = (view: Scope, source: ID) => number | null;

export type CuresHook = (view: Scope, held: ID) => boolean;

export type EatsWhenHook = (view: Scope) => boolean;

export type EatenHook = (view: Scope) => Residue;

export type ForbidsEatingHook = (view: Scope) => boolean;

export type WeakensHook = (view: Engagement, move: Move, landing: Landing) => boolean;

export type LengthensHook = (view: Scope, set: ID) => number | null;

export type LocksChoiceHook = (view: Scope, move: Move) => boolean;

export type BreaksAbilitiesHook = (view: Scope, move: Move) => boolean;

export type IgnoresImmunityHook = (view: Engagement, move: Move) => boolean;

export type GivesItemHook = (view: Engagement) => boolean;

export type ChangesTypeHook = (view: Scope, move: Move) => TypeName | null;

export type Redirection = {
  readonly priority: number;
  readonly aim: string;
};

export type RedirectsHook = (view: Scope, user: Participant, move: Move) => Redirection | null;

export type StartsWeatherHook = (view: Scope) => ID | null;

export type StartsTerrainHook = (view: Scope) => ID | null;

export type OpensHook = (view: Scope, opened: ConditionFields, stillToMove: boolean) => ConditionFields;

export type Reach = 'ally' | 'field';

export type Participation = {
  readonly unreviewed?: readonly Hook[];
  readonly reaches?: Reach;
  readonly speed?: SpeedHook;
  readonly speedOrder?: number;
  readonly priority?: PriorityHook;
  readonly fractionalPriority?: FractionalPriorityHook;
  readonly fractionalOrder?: number;
  readonly prevents?: PreventHook;
  readonly disables?: DisablesHook;
  readonly deductPP?: DeductPPHook;
  readonly accuracy?: AccuracyHook;
  readonly sourceAccuracy?: AccuracyHook;
  readonly accuracyOrder?: number;
  readonly neverMisses?: NeverMissHook;
  readonly ignoresBoosts?: IgnoresBoostsHook;
  readonly ignoresEvasion?: IgnoresEvasionHook;
  readonly turnsAway?: TurnsAwayHook;
  readonly ignoresImmunity?: IgnoresImmunityHook;
  readonly redirects?: RedirectsHook;
  readonly allyAccuracy?: AccuracyHook;
  readonly allyFoeModifyDamage?: DamageHook;
  readonly allyBlocksStatus?: BlocksStatusHook;
  readonly allyBasePower?: BasePowerHook;
  readonly allyBlocksVolatile?: BlocksVolatileHook;
  readonly allyBlocksBoost?: BlocksBoostHook;
  readonly givesItem?: GivesItemHook;
  readonly copiesBoosts?: boolean;
  readonly inheritsAbility?: boolean;
  readonly changesType?: ChangesTypeHook;
  readonly bondsHits?: boolean;
  readonly ruins?: StatID;
  readonly energizes?: boolean;
  readonly declares?: DeclaresHook;
  readonly hits?: HitsHook;
  readonly critRatio?: CritRatioHook;
  readonly blocksCrit?: BlocksCritHook;
  readonly basePower?: BasePowerHook;
  readonly foeBasePower?: BasePowerHook;
  readonly modifyStat?: StatHook;
  readonly foeModifyStat?: StatHook;
  readonly modifyDamage?: DamageHook;
  readonly foeModifyDamage?: DamageHook;
  readonly weatherModifyDamage?: DamageHook;
  readonly claimsWeather?: boolean;
  readonly modifySTAB?: StabHook;
  readonly damageOrder?: number;
  readonly blocksMove?: BlocksMoveHook;
  readonly shields?: ShieldsHook;
  readonly piercesProtect?: PiercesProtectHook;
  readonly absorbs?: AbsorbsHook;
  readonly damageTaken?: DamageTakenHook;
  readonly hitOrder?: number;
  readonly damagingHit?: DamagingHitHook;
  readonly sourceDamagingHit?: DamagingHitHook;
  readonly damagingHitOrder?: number;
  readonly stealsWhenHit?: StealsHook;
  readonly stealsOnHit?: StealsHook;
  readonly blocksStatus?: BlocksStatusHook;
  readonly blocksVolatile?: BlocksVolatileHook;
  readonly reflectsStatus?: ReflectsStatusHook;
  readonly suppressesSecondary?: SuppressesSecondaryHook;
  readonly shieldsSecondary?: ShieldsSecondaryHook;
  readonly addsSecondary?: AddsSecondaryHook;
  readonly scalesSecondary?: ScalesSecondaryHook;
  readonly changesBoost?: ChangesBoostHook;
  readonly blocksBoost?: BlocksBoostHook;
  readonly answersBoost?: AnswersBoostHook;
  readonly backlash?: BacklashHook;
  readonly blocksBacklash?: BlocksBacklashHook;
  readonly suppressesBacklash?: SuppressesBacklashHook;
  readonly restores?: RestoresHook;
  readonly knocksOut?: KnocksOutHook;
  readonly residual?: ResidualHook;
  readonly upkeep?: ResidualHook;
  readonly blocksResidual?: BlocksResidualHook;
  readonly weathered?: WeatheredHook;
  readonly convertsResidual?: ConvertsResidualHook;
  readonly cures?: CuresHook;
  readonly eatsWhen?: EatsWhenHook;
  readonly eaten?: EatenHook;
  readonly forbidsEating?: ForbidsEatingHook;
  readonly weakens?: WeakensHook;
  readonly lengthens?: LengthensHook;
  readonly locksChoice?: LocksChoiceHook;
  readonly breaksAbilities?: BreaksAbilitiesHook;
  readonly startsWeather?: StartsWeatherHook;
  readonly startsTerrain?: StartsTerrainHook;
  readonly opens?: OpensHook;
};

export type Table = {readonly [id: string]: Participation};

export const INERT: Participation = {};

export function heldOnlyToEvolve(gen: Generation, kind: string, id: ID): boolean {
  if (kind !== 'item') return false;
  return (gen.items.get(id) as unknown as {readonly megaStone?: unknown} | undefined)?.megaStone !== undefined;
}

export function participation(table: Table, kind: string, id: ID, hook: Hook, gen?: Generation): Participation {
  if (gen !== undefined && heldOnlyToEvolve(gen, kind, id)) return INERT;
  const entry = table[id];
  if (entry === undefined) refuse(`the ${kind} "${id}" is not supported`);
  if (entry.unreviewed?.includes(hook)) refuse(`the ${kind} "${id}" has not been reviewed for ${hook}`);
  return entry;
}

export function declaredHooks(entry: Participation): readonly Hook[] {
  const declared: Hook[] = [];
  if (entry.speed !== undefined) declared.push('speed');
  if (entry.priority !== undefined || entry.fractionalPriority !== undefined) declared.push('priority');
  if (entry.prevents !== undefined || entry.disables !== undefined) declared.push('prevent');
  if (entry.deductPP !== undefined) declared.push('pp');
  if (
    entry.accuracy !== undefined ||
    entry.sourceAccuracy !== undefined ||
    entry.neverMisses !== undefined ||
    entry.ignoresBoosts !== undefined ||
    entry.ignoresEvasion !== undefined ||
    entry.turnsAway !== undefined
  ) {
    declared.push('accuracy');
  }
  if (entry.declares !== undefined || entry.hits !== undefined || entry.bondsHits !== undefined) declared.push('hits');
  if (entry.critRatio !== undefined || entry.blocksCrit !== undefined) declared.push('crit');
  if (
    entry.ignoresBoosts !== undefined ||
    entry.basePower !== undefined ||
    entry.foeBasePower !== undefined ||
    entry.modifyStat !== undefined ||
    entry.foeModifyStat !== undefined ||
    entry.modifyDamage !== undefined ||
    entry.foeModifyDamage !== undefined ||
    entry.weatherModifyDamage !== undefined ||
    entry.modifySTAB !== undefined ||
    entry.piercesProtect !== undefined ||
    entry.weakens !== undefined ||
    entry.ruins !== undefined
  ) {
    declared.push('damage');
  }
  if (entry.damageTaken !== undefined || entry.blocksMove !== undefined || entry.absorbs !== undefined || entry.shields !== undefined) {
    declared.push('hit');
  }
  if (entry.damagingHit !== undefined || entry.sourceDamagingHit !== undefined || entry.stealsWhenHit !== undefined) declared.push('damagingHit');
  if (
    entry.blocksStatus !== undefined ||
    entry.blocksVolatile !== undefined ||
    entry.reflectsStatus !== undefined ||
    entry.suppressesSecondary !== undefined ||
    entry.shieldsSecondary !== undefined ||
    entry.addsSecondary !== undefined ||
    entry.scalesSecondary !== undefined ||
    entry.opens !== undefined
  ) {
    declared.push('status');
  }
  if (entry.changesBoost !== undefined || entry.blocksBoost !== undefined || entry.answersBoost !== undefined) declared.push('boost');
  if (
    entry.backlash !== undefined ||
    entry.blocksBacklash !== undefined ||
    entry.suppressesBacklash !== undefined ||
    entry.restores !== undefined ||
    entry.stealsOnHit !== undefined ||
    entry.knocksOut !== undefined ||
    entry.lengthens !== undefined ||
    entry.locksChoice !== undefined
  ) {
    declared.push('self');
  }
  if (
    entry.residual !== undefined ||
    entry.upkeep !== undefined ||
    entry.blocksResidual !== undefined ||
    entry.weathered !== undefined ||
    entry.convertsResidual !== undefined
  ) {
    declared.push('residual');
  }
  if (
    entry.cures !== undefined ||
    entry.eatsWhen !== undefined ||
    entry.eaten !== undefined ||
    entry.forbidsEating !== undefined ||
    entry.energizes !== undefined
  ) {
    declared.push('update');
  }
  if (entry.ignoresImmunity !== undefined) declared.push('immunity');
  if (entry.redirects !== undefined) declared.push('redirect');
  if (entry.copiesBoosts !== undefined) declared.push('copy');
  if (entry.inheritsAbility !== undefined) declared.push('inherit');
  if (entry.changesType !== undefined) declared.push('type');
  if (
    entry.allyAccuracy !== undefined ||
    entry.allyFoeModifyDamage !== undefined ||
    entry.allyBlocksStatus !== undefined ||
    entry.allyBasePower !== undefined ||
    entry.allyBlocksVolatile !== undefined ||
    entry.allyBlocksBoost !== undefined ||
    entry.givesItem !== undefined
  ) {
    declared.push('allied');
  }
  if (entry.breaksAbilities !== undefined) declared.push('breaks');
  if (entry.startsWeather !== undefined || entry.startsTerrain !== undefined) declared.push('start');
  return declared;
}
