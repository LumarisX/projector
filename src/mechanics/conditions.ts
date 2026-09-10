import type {ID} from '@pkmn/data';
import {modify} from './arithmetic';
import {HOOKS, INERT, afterwards, chained, fixed, type Participation, type Table} from './hooks';
import {attacking, defending, grounded, hasAbility, ownConditions, selfVitals} from './scope';

const WEAKENED_BY_GRASS: readonly string[] = ['earthquake', 'bulldoze', 'magnitude'];

const REFLECT = 'reflect' as ID;

const LIGHT_SCREEN = 'lightscreen' as ID;

function SCREEN(category: 'Physical' | 'Special'): Participation {
  return {
    reviewed: [...HOOKS],
    foeModifyDamage: (_view, move, landing) => (move.category === category && !landing.crit && !move.infiltrates ? chained(1, 2) : null),
  };
}

const QUICK_FEET = 'quickfeet' as ID;

const PARALYSIS: Participation = {
  reviewed: [...HOOKS],
  speedOrder: -101,
  speed: view => (hasAbility(view, QUICK_FEET) ? null : afterwards(speed => Math.floor((speed * 50) / 100))),
};

const NEUTRAL = [
  'brn',
  'psn',
  'tox',
  'slp',
  'frz',
  'confusion',
  'substitute',
  'taunt',
  'flinch',
  'protect',
  'hail',
  'trickroom',
  'magicroom',
  'wonderroom',
  'safeguard',
  'mist',
  'stealthrock',
  'spikes',
  'toxicspikes',
  'stickyweb',
];

const neutral: {[id: string]: Participation} = {};
for (const id of NEUTRAL) neutral[id] = INERT;

export const CONDITIONS: Table = {
  ...neutral,
  par: PARALYSIS,
  tailwind: {reviewed: [...HOOKS], speed: () => chained(2)},
  gravity: {reviewed: [...HOOKS], accuracy: () => chained(6840, 4096)},
  sunnyday: {
    reviewed: [...HOOKS],
    weatherModifyDamage: (_view, move) => (move.type === 'Fire' ? chained(3, 2) : move.type === 'Water' ? chained(1, 2) : null),
  },
  raindance: {
    reviewed: [...HOOKS],
    weatherModifyDamage: (_view, move) => (move.type === 'Water' ? chained(3, 2) : move.type === 'Fire' ? chained(1, 2) : null),
  },
  sandstorm: {
    reviewed: [...HOOKS],
    damageOrder: 10,
    modifyStat: (view, _move, stat, value) =>
      stat === 'spd' && selfVitals(defending(view)).types.includes('Rock') ? fixed(modify(value, 3, 2)) : null,
  },
  snowscape: {
    reviewed: [...HOOKS],
    damageOrder: 10,
    modifyStat: (view, _move, stat, value) =>
      stat === 'def' && selfVitals(defending(view)).types.includes('Ice') ? fixed(modify(value, 3, 2)) : null,
  },
  hail: INERT,
  electricterrain: {
    reviewed: [...HOOKS],
    damageOrder: 6,
    basePower: (view, move) => (move.type === 'Electric' && grounded(attacking(view)) ? chained(5325, 4096) : null),
  },
  psychicterrain: {
    reviewed: [...HOOKS],
    damageOrder: 6,
    basePower: (view, move) => (move.type === 'Psychic' && grounded(attacking(view)) ? chained(5325, 4096) : null),
  },
  mistyterrain: {
    reviewed: [...HOOKS],
    damageOrder: 6,
    basePower: (view, move) => (move.type === 'Dragon' && grounded(defending(view)) ? chained(1, 2) : null),
  },
  grassyterrain: {
    reviewed: [...HOOKS],
    damageOrder: 6,
    basePower: (view, move) => {
      if (WEAKENED_BY_GRASS.includes(move.id) && grounded(defending(view))) return chained(1, 2);
      return move.type === 'Grass' && grounded(attacking(view)) ? chained(5325, 4096) : null;
    },
  },
  reflect: SCREEN('Physical'),
  lightscreen: SCREEN('Special'),
  auroraveil: {
    reviewed: [...HOOKS],
    foeModifyDamage: (view, move, landing) => {
      if (landing.crit || move.infiltrates) return null;
      const covering = ownConditions(defending(view));
      if (covering.some(condition => condition.id === (move.category === 'Physical' ? REFLECT : LIGHT_SCREEN))) return null;
      return chained(1, 2);
    },
  },
  focusenergy: {reviewed: [...HOOKS], critRatio: (_view, _move, ratio) => ratio + 2},
  laserfocus: {reviewed: [...HOOKS], critRatio: () => 5},
  luckychant: {reviewed: [...HOOKS], blocksCrit: () => true},
};
