import type {BoostID, BoostsTable, Generation, ID, Move, StatID, TypeName} from '@pkmn/data';
import type {Distribution} from '../probability';
import {refuse} from '../refuse';
import type {ConditionScalar, Participant, Target} from '../state';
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
  'weight',
  'take',
  'leave',
  'enter',
  'trap',
  'drag',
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

export type BouncesHook = (view: Engagement) => boolean;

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
  readonly substitute?: boolean;
};

export type BasePowerHook = (view: Engagement, move: Move, power: number) => Adjustment | null;

export type StatHook = (view: Engagement, move: Move, stat: DamageStat, value: number) => Adjustment | null;

export type DamageHook = (view: Engagement, move: Move, landing: Landing, damage: number) => Adjustment | null;

export type StabHook = (view: Engagement, move: Move, stab: number) => number | null;

export type Endurance = {
  readonly damage: number;
  readonly consumesItem: boolean;
  readonly busts?: boolean;
};

export type NeutralizesHook = (view: Engagement, move: Move) => boolean;

export type FormeShift = {
  readonly forme: ID | null;
  readonly permanent: boolean;
  readonly busted?: boolean;
  readonly damage: number;
  readonly keepsAbility?: boolean;
  readonly opens?: ID;
  readonly closes?: ID;
};

export type StanceHook = (view: Scope, move: Move) => FormeShift | null;

export type TransformsHook = (view: Scope) => FormeShift | null;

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
  | {readonly kind: 'useItem'}
  | {readonly kind: 'pop'}
  | {readonly kind: 'weather'; readonly id: ID}
  | {readonly kind: 'terrain'; readonly id: ID}
  | {readonly kind: 'layer'; readonly id: ID; readonly most: number}
  | {readonly kind: 'foeAbility'; readonly id: ID}
  | {readonly kind: 'swapAbilities'}
  | {readonly kind: 'volatile'; readonly id: ID}
  | {readonly kind: 'foeVolatile'; readonly id: ID; readonly chance: Chance}
  | {readonly kind: 'mutualVolatile'; readonly id: ID}
  | {readonly kind: 'forme'; readonly forme: ID | null}
  | {readonly kind: 'sequence'; readonly steps: readonly Retort[]};

export type PrimaryHitHook = (view: Engagement, move: Move) => FormeShift | null;

export type CritTakenHook = (view: Engagement, move: Move) => Partial<BoostsTable> | null;

export type HalfwayHook = (view: Engagement, move: Move) => Partial<BoostsTable> | null;

export type ScalesResidualHook = (view: Scope, source: ID) => number | null;

export type FieldBasePowerHook = (view: Engagement, move: Move) => Adjustment | null;

export type SideStart = {readonly kind: 'volatile'; readonly id: ID} | {readonly kind: 'boost'; readonly boosts: Partial<BoostsTable>};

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

export type BoostCause = ID | null;

export type ChangesBoostHook = (view: Engagement, move: Move | null, stat: BoostID, stages: number) => number | null;

export type BlocksBoostHook = (view: Engagement, move: Move | null, stat: BoostID, stages: number, cause: BoostCause) => boolean;

export type AnswersBoostHook = (view: Engagement, move: Move | null, stat: BoostID, stages: number, cause: BoostCause) => BoostTable | null;

export type TurnsBoostHook = (view: Engagement, stat: BoostID, stages: number, cause: BoostCause) => BoostTable | null;

export type ReflectsBoostHook = (view: Engagement, stat: BoostID, stages: number, cause: BoostCause) => boolean;

export type ForbidsMoveHook = (view: Scope, move: Move) => boolean;

export type ForbidsFoeMoveHook = (view: Scope, aimed: Target, move: Move, priority: number) => boolean;

export type ReshapesHook = (view: Scope, move: Move) => Move | null;

export type RecolorsHook = (view: Engagement, move: Move) => TypeName | null;

export type KeepsItemHook = (view: Scope, taker: Participant | null) => boolean;

export type WeighsHook = (view: Scope, weight: number) => number;

export type ShellsHook = (view: Engagement, move: Move, typeMod: number) => boolean;

export type TerrainTypesHook = (view: Scope) => readonly TypeName[] | null;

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
  readonly flinches?: boolean;
  readonly marks?: {readonly id: ID; readonly present: boolean};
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
  | {readonly kind: 'boost'; readonly boosts: BoostTable; readonly state: null}
  | {readonly kind: 'recover'; readonly from: Participant; readonly state: null}
  | {readonly kind: 'chew'; readonly state: null}
  | {readonly kind: 'chance'; readonly chance: Chance; readonly then: Residue; readonly state: null}
  | {readonly kind: 'sample'; readonly among: readonly Residue[]; readonly state: null}
  | {readonly kind: 'onto'; readonly at: Participant; readonly then: Residue; readonly state: null}
  | {readonly kind: 'sequence'; readonly steps: readonly Residue[]; readonly state: null}
  | {readonly kind: 'track'; readonly changes: {readonly [key: string]: string | number | boolean | null}; readonly state: null}
  | {readonly kind: 'forme'; readonly shift: FormeShift; readonly state: null};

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

export function recovers(from: Participant): Residue {
  return {kind: 'recover', from, state: null};
}

export const CHEW: Residue = {kind: 'chew', state: null};

export function perhaps(chance: Chance, then: Residue): Residue {
  return {kind: 'chance', chance, then, state: null};
}

export function sampled(among: readonly Residue[]): Residue | null {
  if (among.length === 0) return null;
  return among.length === 1 ? among[0]! : {kind: 'sample', among, state: null};
}

export function onto(at: Participant, then: Residue): Residue {
  return {kind: 'onto', at, then, state: null};
}

export function inSequence(steps: readonly Residue[]): Residue | null {
  if (steps.length === 0) return null;
  return steps.length === 1 ? steps[0]! : {kind: 'sequence', steps, state: null};
}

export type ResidualHook = (view: Scope) => Residue | null;

export type LeavingHook = (view: Scope) => Residue | null;

export type Arrival =
  | {readonly kind: 'damage'; readonly amount: number}
  | {readonly kind: 'poison'; readonly status: ID}
  | {readonly kind: 'lowered'; readonly boosts: BoostTable}
  | {readonly kind: 'absorbed'};

export type EnteringHook = (view: Scope) => Arrival | null;

export type TrapsHook = (view: Engagement) => boolean;

export type Anchor = 'holds' | 'fails';

export type WeatheredHook = (view: Scope, weather: ID) => Residue | null;

export type BlocksResidualHook = (view: Scope, source: ID) => boolean;

export type ConvertsResidualHook = (view: Scope, source: ID) => number | null;

export type CuresHook = (view: Scope, held: ID) => boolean;

export type EatsWhenHook = (view: Scope) => boolean;

export type EatenHook = (view: Scope) => Residue;

export type AteHook = (view: Scope) => Residue | null;

export type ForbidsEatingHook = (view: Scope) => boolean;

export type WeakensHook = (view: Engagement, move: Move, landing: Landing) => boolean;

export type LengthensHook = (view: Scope, set: ID) => number | null;

export type LocksChoiceHook = (view: Scope, move: Move) => boolean;

export type ExpiresHook = (view: Scope, move: Move) => boolean;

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

export type SideStartedHook = (view: Scope, started: ID) => SideStart | null;

export type Opening = {
  readonly stillToMove: boolean;
  readonly moving: boolean;
  readonly source: Participant;
};

export type OpensHook = (view: Scope, opened: ConditionFields, opening: Opening) => ConditionFields | null;

export type Reach = 'ally' | 'field';

export const AWAITED = ['S1', 'S2', 'S3', 'S4', 'S5', 'Stellar Tera', 'quarter-health berries'] as const;

export type Awaited = (typeof AWAITED)[number];

export type Participation = {
  readonly unreviewed?: readonly Hook[];
  readonly reaches?: Reach;
  readonly governedBy?: string;
  readonly awaits?: Awaited;
  readonly outlasting?: readonly string[];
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
  readonly neutralizes?: NeutralizesHook;
  readonly transforms?: TransformsHook;
  readonly weatherChanges?: TransformsHook;
  readonly entryForme?: TransformsHook;
  readonly stance?: StanceHook;
  readonly sourcePrimaryHit?: PrimaryHitHook;
  readonly critTaken?: CritTakenHook;
  readonly halfway?: HalfwayHook;
  readonly holdsHealingBerries?: boolean;
  readonly scalesResidual?: ScalesResidualHook;
  readonly fieldBasePower?: FieldBasePowerHook;
  readonly breaksAuras?: boolean;
  readonly dampens?: boolean;
  readonly tracks?: {readonly [key: string]: string | number | boolean | null};
  readonly locksAbility?: boolean;
  readonly ripens?: boolean;
  readonly bounces?: BouncesHook;
  readonly knocksOutMarks?: {readonly [key: string]: string | number | boolean | null};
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
  readonly turnsBoost?: TurnsBoostHook;
  readonly reflectsBoost?: ReflectsBoostHook;
  readonly faintBoosts?: BoostTable;
  readonly puppeteers?: boolean;
  readonly forbidsMove?: ForbidsMoveHook;
  readonly forbidsFoeMove?: ForbidsFoeMoveHook;
  readonly flinchBoost?: BoostTable;
  readonly reshapes?: ReshapesHook;
  readonly recolors?: RecolorsHook;
  readonly corrodes?: boolean;
  readonly keepsItem?: KeepsItemHook;
  readonly weighs?: WeighsHook;
  readonly shells?: ShellsHook;
  readonly shiftsType?: string;
  readonly popsBehindSubstitute?: boolean;
  readonly intercepts?: boolean;
  readonly infiltrates?: boolean;
  readonly dances?: boolean;
  readonly transformsOnEntry?: boolean;
  readonly embodies?: {readonly species: string; readonly boosts: BoostTable};
  readonly typedBy?: {readonly species: string; readonly field: string};
  readonly leavesWhenHurt?: boolean;
  readonly holdsWeather?: ID;
  readonly entryDrops?: BoostTable;
  readonly entryBoost?: BoostTable;
  readonly downloads?: boolean;
  readonly oncePerBattle?: boolean;
  readonly copiesAlly?: boolean;
  readonly clearsAllies?: boolean;
  readonly hostsAllies?: number;
  readonly clearsScreens?: readonly ID[];
  readonly curesOnEntry?: readonly ID[];
  readonly suppressesWeather?: boolean;
  readonly announces?: boolean;
  readonly endsVolatile?: ID;
  readonly paradox?: boolean;
  readonly wakes?: boolean;
  readonly traces?: boolean;
  readonly loafs?: boolean;
  readonly unburdens?: boolean;
  readonly suppressesItem?: boolean;
  readonly terrainTypes?: TerrainTypesHook;
  readonly commands?: boolean;
  readonly sheltersFlying?: boolean;
  readonly backlash?: BacklashHook;
  readonly blocksBacklash?: BlocksBacklashHook;
  readonly suppressesBacklash?: SuppressesBacklashHook;
  readonly restores?: RestoresHook;
  readonly oozes?: boolean;
  readonly knocksOut?: KnocksOutHook;
  readonly residual?: ResidualHook;
  readonly faintsAtEnd?: boolean;
  readonly upkeep?: ResidualHook;
  readonly blocksResidual?: BlocksResidualHook;
  readonly weathered?: WeatheredHook;
  readonly convertsResidual?: ConvertsResidualHook;
  readonly cures?: CuresHook;
  readonly eatsWhen?: EatsWhenHook;
  readonly eaten?: EatenHook;
  readonly forbidsEating?: ForbidsEatingHook;
  readonly ate?: AteHook;
  readonly chews?: boolean;
  readonly weakens?: WeakensHook;
  readonly lengthens?: LengthensHook;
  readonly locksChoice?: LocksChoiceHook;
  readonly expires?: ExpiresHook;
  readonly breaksAbilities?: BreaksAbilitiesHook;
  readonly startsWeather?: StartsWeatherHook;
  readonly startsTerrain?: StartsTerrainHook;
  readonly sideStarted?: SideStartedHook;
  readonly opens?: OpensHook;
  readonly leaving?: LeavingHook;
  readonly entering?: EnteringHook;
  readonly resetsOnEntry?: readonly string[];
  readonly startClears?: ID;
  readonly trapsFoe?: TrapsHook;
  readonly trapsHolder?: TrapsHook;
  readonly frees?: boolean;
  readonly pins?: boolean;
  readonly anchors?: Anchor;
  readonly ejectsAttacker?: boolean;
  readonly ejectsHolder?: boolean;
  readonly ejectsWhenLowered?: boolean;
};

export type Table = {readonly [id: string]: Participation};

export const INERT: Participation = {};

export function governedBy(source: string): Participation {
  return {governedBy: source};
}

export function awaiting(what: Awaited): Participation {
  return {awaits: what};
}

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

