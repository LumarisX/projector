import type {ID, Move} from '@pkmn/data';
import {modify} from './arithmetic';
import {HOOKS, INERT, chained, fixed, type AccuracyEffect, type Adjustment, type DamageStat, type Endurance, type Table} from './hooks';
import {hasCondition} from '../state';
import {attacking, defending, selfBuild, selfVitals, terrain, weather, type Engagement} from './scope';

const SUN: readonly ID[] = ['sunnyday', 'desolateland'] as ID[];
const RAIN: readonly ID[] = ['raindance', 'primordialsea'] as ID[];
const SAND: readonly ID[] = ['sandstorm'] as ID[];
const SNOW: readonly ID[] = ['hail', 'snowscape'] as ID[];

const CONFUSION = 'confusion' as ID;

const POISONED: readonly ID[] = ['psn', 'tox'] as ID[];

function inWeather(kinds: readonly ID[]) {
  return (view: Parameters<typeof weather>[0]) => {
    const active = weather(view);
    return active !== null && kinds.includes(active.id) ? chained(2) : null;
  };
}

function evasiveInWeather(kinds: readonly ID[]) {
  return (view: Engagement): AccuracyEffect | null => {
    const active = weather(defending(view));
    return active !== null && kinds.includes(active.id) ? chained(3277, 4096) : null;
  };
}

export function endures(consumesItem: boolean) {
  return (view: Engagement, _move: Move, damage: number): Endurance | null => {
    const target = defending(view);
    const vitals = selfVitals(target);
    if (vitals.hp !== selfBuild(target).stats.hp || damage < vitals.hp) return null;
    return {damage: vitals.hp - 1, consumesItem};
  };
}

function pinch(type: string) {
  return (view: Engagement, move: Move, stat: DamageStat): Adjustment | null => {
    if (move.type !== type || (stat !== 'atk' && stat !== 'spa')) return null;
    const attacker = attacking(view);
    return selfVitals(attacker).hp * 3 <= selfBuild(attacker).stats.hp ? chained(3, 2) : null;
  };
}

const NEUTRAL = [
  'clearbody',
  'naturalcure',
  'infiltrator',
  'roughskin',
  'serenegrace',
  'healer',
  'levitate',
  'static',
  'flamebody',
  'pressure',
  'moxie',
  'competitive',
  'defiant',
  'regenerator',
  'synchronize',
  'immunity',
  'insomnia',
  'limber',
  'waterabsorb',
  'voltabsorb',
  'flashfire',
  'protean',
  'libero',
  'scrappy',
  'oblivious',
  'owntempo',
  'innerfocus',
  'sandstream',
  'magnetpull',
  'intimidate',
  'unseenfist',
  'earlybird',
];

const neutral: {[id: string]: typeof INERT} = {};
for (const id of NEUTRAL) neutral[id] = INERT;

export const ABILITIES: Table = {
  ...neutral,
  chlorophyll: {reviewed: [...HOOKS], speed: inWeather(SUN)},
  swiftswim: {reviewed: [...HOOKS], speed: inWeather(RAIN)},
  sandrush: {reviewed: [...HOOKS], speed: inWeather(SAND)},
  slushrush: {reviewed: [...HOOKS], speed: inWeather(SNOW)},
  surgesurfer: {
    reviewed: [...HOOKS],
    speed: view => (terrain(view)?.id === ('electricterrain' as ID) ? chained(2) : null),
  },
  quickfeet: {
    reviewed: [...HOOKS],
    speed: view => (selfVitals(view).status !== null ? chained(3, 2) : null),
  },
  compoundeyes: {reviewed: [...HOOKS], accuracyOrder: -1, sourceAccuracy: () => chained(5325, 4096)},
  hustle: {
    reviewed: [...HOOKS],
    accuracyOrder: -1,
    sourceAccuracy: (_view, move) => (move.category === 'Physical' ? chained(3277, 4096) : null),
    damageOrder: 5,
    modifyStat: (_view, _move, stat, value) => (stat === 'atk' ? fixed(modify(value, 3, 2)) : null),
  },
  victorystar: {reviewed: [...HOOKS], accuracyOrder: -1, sourceAccuracy: () => chained(4506, 4096)},
  sandveil: {reviewed: [...HOOKS], accuracyOrder: -1, accuracy: evasiveInWeather(SAND)},
  snowcloak: {reviewed: [...HOOKS], accuracyOrder: -1, accuracy: evasiveInWeather(SNOW)},
  tangledfeet: {
    reviewed: [...HOOKS],
    accuracyOrder: -1,
    accuracy: view => (hasCondition(selfVitals(defending(view)).volatiles, CONFUSION) ? chained(1, 2) : null),
  },
  wonderskin: {
    reviewed: [...HOOKS],
    accuracyOrder: 10,
    accuracy: (_view, move) => (move.category === 'Status' ? fixed(50) : null),
  },
  noguard: {reviewed: [...HOOKS], neverMisses: () => true},
  unaware: {reviewed: [...HOOKS], ignoresBoosts: () => true},
  superluck: {reviewed: [...HOOKS], critRatio: (_view, _move, ratio) => ratio + 1},
  merciless: {
    reviewed: [...HOOKS],
    critRatio: (view, _move, ratio) => (POISONED.includes(selfVitals(defending(view)).status?.id ?? ('' as ID)) ? 5 : ratio),
  },
  battlearmor: {reviewed: [...HOOKS], blocksCrit: () => true},
  shellarmor: {reviewed: [...HOOKS], blocksCrit: () => true},
  technician: {
    reviewed: [...HOOKS],
    damageOrder: 30,
    basePower: (_view, _move, power) => (power <= 60 ? chained(3, 2) : null),
  },
  ironfist: {
    reviewed: [...HOOKS],
    damageOrder: 23,
    basePower: (_view, move) => (move.flags['punch'] ? chained(4915, 4096) : null),
  },
  sheerforce: {
    reviewed: [...HOOKS],
    damageOrder: 21,
    basePower: (_view, move) => ((move.secondaries ?? []).length > 0 ? chained(5325, 4096) : null),
  },
  hugepower: {reviewed: [...HOOKS], damageOrder: 5, modifyStat: (_v, _m, stat) => (stat === 'atk' ? chained(2) : null)},
  guts: {
    reviewed: [...HOOKS],
    damageOrder: 5,
    modifyStat: (view, _move, stat) => (stat === 'atk' && selfVitals(attacking(view)).status !== null ? chained(3, 2) : null),
  },
  overgrow: {reviewed: [...HOOKS], damageOrder: 5, modifyStat: pinch('Grass')},
  blaze: {reviewed: [...HOOKS], damageOrder: 5, modifyStat: pinch('Fire')},
  torrent: {reviewed: [...HOOKS], damageOrder: 5, modifyStat: pinch('Water')},
  swarm: {reviewed: [...HOOKS], damageOrder: 5, modifyStat: pinch('Bug')},
  thickfat: {
    reviewed: [...HOOKS],
    damageOrder: 6,
    foeModifyStat: (_view, move, stat) =>
      (stat === 'atk' || stat === 'spa') && (move.type === 'Ice' || move.type === 'Fire') ? chained(1, 2) : null,
  },
  multiscale: {
    reviewed: [...HOOKS],
    foeModifyDamage: view => (selfVitals(defending(view)).hp >= selfBuild(defending(view)).stats.hp ? chained(1, 2) : null),
  },
  friendguard: {reviewed: [...HOOKS], foeModifyDamage: () => null},
  adaptability: {
    reviewed: [...HOOKS],
    modifySTAB: (view, move, stab) => (selfVitals(attacking(view)).types.includes(move.type) ? (stab === 2 ? 2.25 : 2) : null),
  },
  sturdy: {reviewed: [...HOOKS], hitOrder: -30, damageTaken: endures(false)},
  magicguard: {reviewed: [...HOOKS], damageTaken: () => null},
  skilllink: {
    reviewed: [...HOOKS],
    declares: (_view, _move, declared) => {
      const multihit = Array.isArray(declared.multihit) ? declared.multihit[1] : declared.multihit;
      return multihit === declared.multihit && !declared.multiaccuracy ? null : {multihit, multiaccuracy: false};
    },
  },
};
