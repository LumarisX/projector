import type {ID, Move} from '@pkmn/data';
import {modify} from './arithmetic';
import {
  HOOKS,
  INERT,
  chained,
  fixed,
  makesContact,
  type AccuracyEffect,
  type Adjustment,
  type DamageStat,
  type Endurance,
  type Participation,
  type Table,
} from './hooks';
import {hasCondition} from '../state';
import {acrossSides, attacking, defending, selfBuild, selfDirected, selfVitals, terrain, weather, type Engagement} from './scope';
import {BURN, HAIL, PARALYSIS, POISON, SANDSTORM, SLEEP, TOXIC} from './status';

const SUN: readonly ID[] = ['sunnyday', 'desolateland'] as ID[];
const RAIN: readonly ID[] = ['raindance', 'primordialsea'] as ID[];
const SAND: readonly ID[] = ['sandstorm'] as ID[];
const SNOW: readonly ID[] = ['hail', 'snowscape'] as ID[];

const CONFUSION = 'confusion' as ID;

const POISONED: readonly ID[] = ['psn', 'tox'] as ID[];

function inWeather(kinds: readonly ID[]) {
  return (view: Parameters<typeof weather>[0]) => {
    const active = weather(view);
    return active !== null && kinds.includes(active.id) ? chained(0x2000) : null;
  };
}

function evasiveInWeather(kinds: readonly ID[]) {
  return (view: Engagement): AccuracyEffect | null => {
    const active = weather(defending(view));
    return active !== null && kinds.includes(active.id) ? chained(0xccd) : null;
  };
}

export function endures(consumesItem: boolean) {
  return (view: Engagement, _move: Move | null, damage: number): Endurance | null => {
    const target = defending(view);
    const vitals = selfVitals(target);
    if (vitals.hp !== selfBuild(target).stats.hp || damage < vitals.hp) return null;
    return {damage: vitals.hp - 1, consumesItem};
  };
}

export function barbed(share: number) {
  return (view: Engagement, move: Move): number | null => (makesContact(move) ? selfBuild(attacking(view)).stats.hp / share : null);
}

function hasSecondaries(move: Move): boolean {
  return (move.secondaries ?? []).length > 0;
}

function pinch(type: string) {
  return (view: Engagement, move: Move, stat: DamageStat): Adjustment | null => {
    if (move.type !== type || (stat !== 'atk' && stat !== 'spa')) return null;
    const attacker = attacking(view);
    return selfVitals(attacker).hp * 3 <= selfBuild(attacker).stats.hp ? chained(0x1800) : null;
  };
}

const NEUTRAL = ['noability', 'naturalcure', 'levitate', 'moxie', 'regenerator', 'sandstream', 'magnetpull', 'intimidate', 'unseenfist', 'earlybird'];

const INTIMIDATED = ['scrappy', 'oblivious', 'owntempo', 'innerfocus'];

const intimidated: {[id: string]: Participation} = {};
for (const id of INTIMIDATED) intimidated[id] = {unreviewed: ['boost']};

const UNSHAKEABLE: Participation = {blocksBoost: (view, _move, _stat, stages) => stages < 0 && !selfDirected(view)};

function RETALIATES(stat: 'atk' | 'spa'): Participation {
  return {answersBoost: (view, _move, _boosted, stages) => (stages < 0 && acrossSides(view) ? {[stat]: 2} : null)};
}

const neutral: {[id: string]: typeof INERT} = {};
for (const id of NEUTRAL) neutral[id] = INERT;

const BLOCKS_WEATHER = (source: ID): Participation => ({blocksResidual: (_view, cause) => cause === source});

export const ABILITIES: Table = {
  ...neutral,
  ...intimidated,
  clearbody: UNSHAKEABLE,
  defiant: RETALIATES('atk'),
  competitive: RETALIATES('spa'),
  protean: {unreviewed: [...HOOKS]},
  libero: {unreviewed: [...HOOKS]},
  waterabsorb: {unreviewed: [...HOOKS]},
  voltabsorb: {unreviewed: [...HOOKS]},
  flashfire: {unreviewed: [...HOOKS]},
  infiltrator: {unreviewed: ['damage', 'status']},
  serenegrace: {unreviewed: ['status']},
  synchronize: {unreviewed: ['status']},
  healer: {unreviewed: ['residual']},
  chlorophyll: {speed: inWeather(SUN)},
  swiftswim: {speed: inWeather(RAIN)},
  sandrush: {speed: inWeather(SAND), ...BLOCKS_WEATHER(SANDSTORM)},
  slushrush: {speed: inWeather(SNOW)},
  surgesurfer: {speed: view => (terrain(view)?.id === ('electricterrain' as ID) ? chained(0x2000) : null)},
  quickfeet: {speed: view => (selfVitals(view).status !== null ? chained(0x1800) : null)},
  compoundeyes: {accuracyOrder: -1, sourceAccuracy: () => chained(0x14cd)},
  hustle: {
    accuracyOrder: -1,
    sourceAccuracy: (_view, move) => (move.category === 'Physical' ? chained(0xccd) : null),
    damageOrder: 5,
    modifyStat: (_view, _move, stat, value) => (stat === 'atk' ? fixed(modify(value, 3, 2)) : null),
  },
  victorystar: {accuracyOrder: -1, sourceAccuracy: () => chained(0x119a)},
  sandveil: {accuracyOrder: -1, accuracy: evasiveInWeather(SAND), ...BLOCKS_WEATHER(SANDSTORM)},
  snowcloak: {accuracyOrder: -1, accuracy: evasiveInWeather(SNOW), ...BLOCKS_WEATHER(HAIL)},
  tangledfeet: {accuracyOrder: -1, accuracy: view => (hasCondition(selfVitals(defending(view)).volatiles, CONFUSION) ? chained(0x800) : null)},
  wonderskin: {accuracyOrder: 10, accuracy: (_view, move) => (move.category === 'Status' ? fixed(50) : null)},
  pressure: {deductPP: view => (view.attacker.side === view.target.side ? null : 1)},
  noguard: {neverMisses: () => true},
  unaware: {ignoresBoosts: () => true},
  superluck: {critRatio: (_view, _move, ratio) => ratio + 1},
  merciless: {critRatio: (view, _move, ratio) => (POISONED.includes(selfVitals(defending(view)).status?.id ?? ('' as ID)) ? 5 : ratio)},
  battlearmor: {blocksCrit: () => true},
  shellarmor: {blocksCrit: () => true},
  technician: {damageOrder: 30, basePower: (_view, _move, power) => (power <= 60 ? chained(0x1800) : null)},
  ironfist: {damageOrder: 23, basePower: (_view, move) => (move.flags['punch'] ? chained(0x1333) : null)},
  sheerforce: {
    damageOrder: 21,
    basePower: (_view, move) => (hasSecondaries(move) ? chained(0x14cd) : null),
    suppressesBacklash: (_view, move) => hasSecondaries(move),
    suppressesSecondary: (_view, move) => hasSecondaries(move),
  },
  hugepower: {damageOrder: 5, modifyStat: (_v, _m, stat) => (stat === 'atk' ? chained(0x2000) : null)},
  guts: {damageOrder: 5, modifyStat: (view, _move, stat) => (stat === 'atk' && selfVitals(attacking(view)).status !== null ? chained(0x1800) : null)},
  overgrow: {damageOrder: 5, modifyStat: pinch('Grass')},
  blaze: {damageOrder: 5, modifyStat: pinch('Fire')},
  torrent: {damageOrder: 5, modifyStat: pinch('Water')},
  swarm: {damageOrder: 5, modifyStat: pinch('Bug')},
  thickfat: {
    damageOrder: 6,
    foeModifyStat: (_view, move, stat) =>
      (stat === 'atk' || stat === 'spa') && (move.type === 'Ice' || move.type === 'Fire') ? chained(0x800) : null,
  },
  multiscale: {foeModifyDamage: view => (selfVitals(defending(view)).hp >= selfBuild(defending(view)).stats.hp ? chained(0x800) : null)},
  waterbubble: {
    damageOrder: 25,
    basePower: (_view, move) => (move.type === 'Water' ? chained(0x2000) : null),
    foeModifyDamage: (_view, move) => (move.type === 'Fire' ? chained(0x800) : null),
    blocksStatus: (_view, _move, status) => status === BURN,
  },
  immunity: {blocksStatus: (_view, _move, status) => status === POISON || status === TOXIC},
  insomnia: {blocksStatus: (_view, _move, status) => status === SLEEP},
  limber: {blocksStatus: (_view, _move, status) => status === PARALYSIS},
  friendguard: {foeModifyDamage: () => null},
  adaptability: {modifySTAB: (view, move, stab) => (selfVitals(attacking(view)).types.includes(move.type) ? (stab === 2 ? 2.25 : 2) : null)},
  roughskin: {damagingHitOrder: 1, damagingHit: barbed(8)},
  ironbarbs: {damagingHitOrder: 1, damagingHit: barbed(8)},
  aftermath: {
    damagingHitOrder: 1,
    damagingHit: (view, move) => (makesContact(move) && selfVitals(defending(view)).hp === 0 ? selfBuild(attacking(view)).stats.hp / 4 : null),
  },
  static: {unreviewed: ['damagingHit']},
  flamebody: {unreviewed: ['damagingHit']},
  sturdy: {hitOrder: -30, damageTaken: endures(false), blocksBacklash: () => false, blocksResidual: () => false},
  magicguard: {damageTaken: () => null, blocksBacklash: () => true, blocksResidual: () => true},
  rockhead: {damageTaken: () => null, blocksBacklash: (_view, _move, cause) => cause === 'recoil', blocksResidual: () => false},
  skilllink: {
    declares: (_view, _move, declared) => {
      const multihit = Array.isArray(declared.multihit) ? declared.multihit[1] : declared.multihit;
      return multihit === declared.multihit && !declared.multiaccuracy ? null : {multihit, multiaccuracy: false};
    },
  },
};
