import type {BoostID, BoostsTable, ID, Move} from '@pkmn/data';
import type {Distribution} from '../probability';
import {refuse} from '../refuse';
import type {ConditionScalar} from '../state';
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
  'damagingHit',
  'status',
  'boost',
  'self',
  'residual',
] as const;

export type Hook = (typeof HOOKS)[number];

export type HitDeclaration = {
  readonly multihit: number | readonly number[] | null;
  readonly multiaccuracy: boolean;
};

export type SpeedHook = (view: Scope) => SpeedEffect | null;

export type PriorityHook = (view: Scope, move: Move, priority: number) => number;

export type DeductPPHook = (view: Engagement, move: Move) => number | null;

export type AccuracyHook = (view: Engagement, move: Move, accuracy: number) => AccuracyEffect | null;

export type NeverMissHook = (view: Engagement, move: Move) => boolean;

export type IgnoresBoostsHook = (view: Engagement) => boolean;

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

export type DamagingHitHook = (view: Engagement, move: Move, damage: number) => number | null;

export type BlocksStatusHook = (view: Engagement, move: Move, status: ID) => boolean;

export type SuppressesSecondaryHook = (view: Engagement, move: Move) => boolean;

export type BoostTable = Partial<BoostsTable>;

export type BlocksBoostHook = (view: Engagement, move: Move, stat: BoostID, stages: number) => boolean;

export type AnswersBoostHook = (view: Engagement, move: Move, stat: BoostID, stages: number) => BoostTable | null;

export const LAST_ORDER = Number.MAX_SAFE_INTEGER;

export type Backlash = 'recoil' | 'crash' | 'item' | 'punishment';

export type BacklashHook = (view: Scope, move: Move) => number | null;

export type BlocksBacklashHook = (view: Scope, move: Move, cause: Backlash) => boolean;

export type SuppressesBacklashHook = (view: Scope, move: Move) => boolean;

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

export type Residue = {
  readonly kind: 'damage' | 'heal';
  readonly amount: number;
  readonly state: ConditionFields | null;
};

export function damages(amount: number, state: ConditionFields | null = null): Residue {
  return {kind: 'damage', amount, state};
}

export function heals(amount: number, state: ConditionFields | null = null): Residue {
  return {kind: 'heal', amount, state};
}

export type ResidualHook = (view: Scope) => Residue | null;

export type BlocksResidualHook = (view: Scope, source: ID) => boolean;

export type Participation = {
  readonly unreviewed?: readonly Hook[];
  readonly speed?: SpeedHook;
  readonly speedOrder?: number;
  readonly priority?: PriorityHook;
  readonly prevents?: PreventHook;
  readonly disables?: DisablesHook;
  readonly deductPP?: DeductPPHook;
  readonly accuracy?: AccuracyHook;
  readonly sourceAccuracy?: AccuracyHook;
  readonly accuracyOrder?: number;
  readonly neverMisses?: NeverMissHook;
  readonly ignoresBoosts?: IgnoresBoostsHook;
  readonly declares?: DeclaresHook;
  readonly hits?: HitsHook;
  readonly critRatio?: CritRatioHook;
  readonly blocksCrit?: BlocksCritHook;
  readonly basePower?: BasePowerHook;
  readonly modifyStat?: StatHook;
  readonly foeModifyStat?: StatHook;
  readonly modifyDamage?: DamageHook;
  readonly foeModifyDamage?: DamageHook;
  readonly weatherModifyDamage?: DamageHook;
  readonly modifySTAB?: StabHook;
  readonly damageOrder?: number;
  readonly damageTaken?: DamageTakenHook;
  readonly hitOrder?: number;
  readonly damagingHit?: DamagingHitHook;
  readonly damagingHitOrder?: number;
  readonly blocksStatus?: BlocksStatusHook;
  readonly suppressesSecondary?: SuppressesSecondaryHook;
  readonly blocksBoost?: BlocksBoostHook;
  readonly answersBoost?: AnswersBoostHook;
  readonly backlash?: BacklashHook;
  readonly blocksBacklash?: BlocksBacklashHook;
  readonly suppressesBacklash?: SuppressesBacklashHook;
  readonly residual?: ResidualHook;
  readonly upkeep?: ResidualHook;
  readonly blocksResidual?: BlocksResidualHook;
};

export type Table = {readonly [id: string]: Participation};

export const INERT: Participation = {};

export function participation(table: Table, kind: string, id: ID, hook: Hook): Participation {
  const entry = table[id];
  if (entry === undefined) refuse(`the ${kind} "${id}" is not supported`);
  if (entry.unreviewed?.includes(hook)) refuse(`the ${kind} "${id}" has not been reviewed for ${hook}`);
  return entry;
}

export function declaredHooks(entry: Participation): readonly Hook[] {
  const declared: Hook[] = [];
  if (entry.speed !== undefined) declared.push('speed');
  if (entry.priority !== undefined) declared.push('priority');
  if (entry.prevents !== undefined || entry.disables !== undefined) declared.push('prevent');
  if (entry.deductPP !== undefined) declared.push('pp');
  if (entry.accuracy !== undefined || entry.sourceAccuracy !== undefined || entry.neverMisses !== undefined || entry.ignoresBoosts !== undefined) {
    declared.push('accuracy');
  }
  if (entry.declares !== undefined || entry.hits !== undefined) declared.push('hits');
  if (entry.critRatio !== undefined || entry.blocksCrit !== undefined) declared.push('crit');
  if (
    entry.ignoresBoosts !== undefined ||
    entry.basePower !== undefined ||
    entry.modifyStat !== undefined ||
    entry.foeModifyStat !== undefined ||
    entry.modifyDamage !== undefined ||
    entry.foeModifyDamage !== undefined ||
    entry.weatherModifyDamage !== undefined ||
    entry.modifySTAB !== undefined
  ) {
    declared.push('damage');
  }
  if (entry.damageTaken !== undefined) declared.push('hit');
  if (entry.damagingHit !== undefined) declared.push('damagingHit');
  if (entry.blocksStatus !== undefined || entry.suppressesSecondary !== undefined) declared.push('status');
  if (entry.blocksBoost !== undefined || entry.answersBoost !== undefined) declared.push('boost');
  if (entry.backlash !== undefined || entry.blocksBacklash !== undefined || entry.suppressesBacklash !== undefined) declared.push('self');
  if (entry.residual !== undefined || entry.upkeep !== undefined || entry.blocksResidual !== undefined) declared.push('residual');
  return declared;
}
