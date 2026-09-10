import type {ID, Move} from '@pkmn/data';
import type {Distribution} from '../probability';
import {refuse} from '../refuse';
import type {Engagement, Scope} from './scope';

export type Modifier = readonly [numerator: number, denominator: number];

export type Chain = {readonly kind: 'chain'; readonly modifier: Modifier};

export type SpeedEffect = Chain | {readonly kind: 'after'; readonly apply: (speed: number) => number};

export type Adjustment = Chain | {readonly kind: 'set'; readonly value: number};

export type AccuracyEffect = Adjustment;

export function chained(numerator: number, denominator = 1): Chain {
  return {kind: 'chain', modifier: [numerator, denominator]};
}

export function afterwards(apply: (speed: number) => number): SpeedEffect {
  return {kind: 'after', apply};
}

export function fixed(value: number): Adjustment {
  return {kind: 'set', value};
}

export const HOOKS = ['speed', 'priority', 'accuracy', 'hits', 'crit', 'damage', 'hit'] as const;

export type Hook = (typeof HOOKS)[number];

export type HitDeclaration = {
  readonly multihit: number | readonly number[] | null;
  readonly multiaccuracy: boolean;
};

export type SpeedHook = (view: Scope) => SpeedEffect | null;

export type PriorityHook = (view: Scope, move: Move, priority: number) => number;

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

export type DamageTakenHook = (view: Engagement, move: Move, damage: number) => Endurance | null;

export type BlocksCritHook = (view: Engagement, move: Move) => boolean;

export type Participation = {
  readonly reviewed: readonly Hook[];
  readonly speed?: SpeedHook;
  readonly speedOrder?: number;
  readonly priority?: PriorityHook;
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
};

export type Table = {readonly [id: string]: Participation};

export const INERT: Participation = {reviewed: [...HOOKS]};

export function participation(table: Table, kind: string, id: ID, hook: Hook): Participation {
  const entry = table[id];
  if (entry === undefined) refuse(`the ${kind} "${id}" is not supported`);
  if (!entry.reviewed.includes(hook)) refuse(`the ${kind} "${id}" has not been reviewed for ${hook}`);
  return entry;
}

export function declaredHooks(entry: Participation): readonly Hook[] {
  const declared: Hook[] = [];
  if (entry.speed !== undefined) declared.push('speed');
  if (entry.priority !== undefined) declared.push('priority');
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
  return declared;
}
