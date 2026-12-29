import type {ID, Move, TypeName} from '@pkmn/data';
import {
  COMATOSE,
  attacking,
  chained,
  consultedBy,
  defending,
  grounded,
  hasAbility,
  knobsOf,
  pseudoWeather,
  selfBuild,
  selfVitals,
  terrain,
} from '../mechanics';
import type {Adjustment, Engagement, Scope} from '../mechanics';
import {refuse} from '../refuse';
import {BOOST_IDS, recalled} from '../state';
import {statSpeed} from './speed';

export type Power = {
  readonly power?: (view: Engagement, move: Move) => number;
  readonly basePower?: (view: Engagement, move: Move, typeMod: number) => Adjustment | null;
  readonly ignoresBurn?: (view: Engagement) => boolean;
  readonly typeSteps?: (view: Engagement, type: TypeName, steps: number) => number;
};

const POISONED: readonly ID[] = ['psn', 'tox'] as ID[];

const ELECTRIC_TERRAIN = 'electricterrain' as ID;

const GRAVITY = 'gravity' as ID;

function doubledWhen(when: (view: Engagement) => boolean): Power {
  return {power: (view, move) => (when(view) ? move.basePower * 2 : move.basePower)};
}

function chainedWhen(numerator: number, when: (view: Engagement, typeMod: number) => boolean): Power {
  return {basePower: (view, _move, typeMod) => (when(view, typeMod) ? chained(numerator) : null)};
}

function statused(view: Scope): boolean {
  return selfVitals(view).status !== null || hasAbility(view, COMATOSE);
}

function poisoned(view: Scope): boolean {
  return POISONED.includes(selfVitals(view).status?.id ?? ('' as ID));
}

function positiveBoosts(view: Scope): number {
  const boosts = selfVitals(view).boosts;
  let total = 0;
  for (const id of BOOST_IDS) if (boosts[id] > 0) total += boosts[id];
  return total;
}

function hpShare(view: Scope, top: number): number {
  return (top * selfVitals(view).hp) / selfBuild(view).stats.hp;
}

function flailed(view: Engagement): number {
  const attacker = attacking(view);
  const ratio = Math.max(Math.floor((selfVitals(attacker).hp * 48) / selfBuild(attacker).stats.hp), 1);
  if (ratio < 2) return 200;
  if (ratio < 5) return 150;
  if (ratio < 10) return 100;
  if (ratio < 17) return 80;
  if (ratio < 33) return 40;
  return 20;
}

export function squeezed(top: number) {
  return (view: Engagement): number => {
    const target = defending(view);
    const share = Math.floor((selfVitals(target).hp * 4096) / selfBuild(target).stats.hp);
    return Math.floor(Math.floor((top * (100 * share) + 2048 - 1) / 4096) / 100) || 1;
  };
}

export function weightOf(view: Scope): number {
  const changers = consultedBy(view, 'weight').filter(({entry}) => entry.weighs !== undefined);
  if (changers.length > 1)
    refuse(`${changers.length} effects change ${selfBuild(view).species.name}'s weight, and the order they apply in is not modelled`);
  const base = Math.round(selfBuild(view).species.weightkg * 10);
  return Math.max(
    1,
    changers.reduce((weight, {entry}) => entry.weighs?.(view, weight) ?? weight, base)
  );
}

function byTargetWeight(view: Engagement): number {
  const weight = weightOf(defending(view));
  if (weight >= 2000) return 120;
  if (weight >= 1000) return 100;
  if (weight >= 500) return 80;
  if (weight >= 250) return 60;
  if (weight >= 100) return 40;
  return 20;
}

function byWeightRatio(view: Engagement): number {
  const target = weightOf(defending(view));
  const user = weightOf(attacking(view));
  if (user >= target * 5) return 120;
  if (user >= target * 4) return 100;
  if (user >= target * 3) return 80;
  if (user >= target * 2) return 60;
  return 40;
}

function gyro(view: Engagement): number {
  const power = Math.floor((25 * statSpeed(view.state, view.target)) / statSpeed(view.state, view.attacker)) + 1;
  return Number.isFinite(power) ? Math.min(150, power) : 1;
}

function electro(view: Engagement): number {
  const ratio = Math.floor(statSpeed(view.state, view.attacker) / statSpeed(view.state, view.target));
  const tier = Number.isFinite(ratio) ? Math.min(ratio, 4) : 0;
  return [40, 60, 80, 120, 150][tier] ?? 40;
}

const SPOUTING: Power = {power: (view, move) => hpShare(attacking(view), move.basePower)};

const BOOSTED: Power = {power: (view, move) => move.basePower + 20 * positiveBoosts(attacking(view))};

const HEXING: Power = doubledWhen(view => statused(defending(view)));

const VENOMOUS: Power = chainedWhen(0x2000, view => poisoned(defending(view)));

const SUPER_EFFECTIVE: Power = chainedWhen(5461, (_view, typeMod) => typeMod > 0);

export const POWERS: {readonly [id: string]: Power} = {
  acrobatics: doubledWhen(view => selfVitals(attacking(view)).item === null),
  assurance: doubledWhen(view => selfVitals(defending(view)).hurtThisTurn),
  hex: HEXING,
  infernalparade: HEXING,
  storedpower: BOOSTED,
  powertrip: BOOSTED,
  eruption: SPOUTING,
  waterspout: SPOUTING,
  dragonenergy: SPOUTING,
  flail: {power: flailed},
  reversal: {power: flailed},
  crushgrip: {power: squeezed(120)},
  hardpress: {power: squeezed(100)},
  gyroball: {power: gyro},
  electroball: {power: electro},
  lowkick: {power: byTargetWeight},
  grassknot: {power: byTargetWeight},
  heavyslam: {power: byWeightRatio},
  heatcrash: {power: byWeightRatio},
  risingvoltage: doubledWhen(view => terrain(attacking(view))?.id === ELECTRIC_TERRAIN && grounded(defending(view))),
  facade: {
    ...chainedWhen(0x2000, view => {
      const status = selfVitals(attacking(view)).status;
      return status !== null && status.id !== ('slp' as ID);
    }),
    ignoresBurn: view => knobsOf(view.state).facadeIgnoresBurn,
  },
  venoshock: VENOMOUS,
  barbbarrage: VENOMOUS,
  brine: chainedWhen(0x2000, view => {
    const target = defending(view);
    return selfVitals(target).hp * 2 <= selfBuild(target).stats.hp;
  }),
  psyblade: chainedWhen(0x1800, view => terrain(attacking(view))?.id === ELECTRIC_TERRAIN),
  gravapple: chainedWhen(0x1800, view => pseudoWeather(attacking(view)).some(condition => condition.id === GRAVITY)),
  pursuit: doubledWhen(view => recalled(view.state, view.target)),
  freezedry: {typeSteps: (_view, type, steps) => (type === 'Water' ? 1 : steps)},
  flyingpress: {
    typeSteps: (view, type, steps) => {
      const value = view.state.build.gen.types.get('Flying')?.effectiveness[type];
      return steps + (value === 2 ? 1 : value === 0.5 ? -1 : 0);
    },
  },
  collisioncourse: SUPER_EFFECTIVE,
  electrodrift: SUPER_EFFECTIVE,
};
