import type {ID} from '@pkmn/data';
import {counter, maxhp} from '../state';
import {modify} from './arithmetic';
import {HOOKS, INERT, afterwards, chained, damages, fixed, heals, type Participation, type Residue, type Table} from './hooks';
import {attacking, defending, grounded, hasAbility, ownConditions, selfBuild, selfVitals, type Scope} from './scope';
import {FREEZE, HAIL, SANDSTORM, SLEEP, typeBlocks} from './status';

const WEAKENED_BY_GRASS: readonly string[] = ['earthquake', 'bulldoze', 'magnitude'];

const REFLECT = 'reflect' as ID;

const LIGHT_SCREEN = 'lightscreen' as ID;

function SCREEN(category: 'Physical' | 'Special'): Participation {
  return {foeModifyDamage: (_view, move, landing) => (move.category === category && !landing.crit && !move.infiltrates ? chained(0x800) : null)};
}

const QUICK_FEET = 'quickfeet' as ID;

const PARALYSIS: Participation = {
  speedOrder: -101,
  speed: view => (hasAbility(view, QUICK_FEET) ? null : afterwards(speed => Math.floor((speed * 50) / 100))),
};

const MAX_TOXIC_STAGE = 15;

function chip(share: number): Participation {
  return {residual: view => damages(maxhp(selfBuild(view)) / share)};
}

function weatherChip(source: ID, share: number): Participation {
  return {
    upkeep: view => {
      const vitals = selfVitals(view);
      return typeBlocks(view.state.build.gen.num, source, vitals.types) ? null : damages(maxhp(selfBuild(view)) / share);
    },
  };
}

function stung(view: Scope): Residue {
  const stage = Math.min(MAX_TOXIC_STAGE, (counter(selfVitals(view).status, 'stage') ?? 0) + 1);
  return damages(Math.max(1, Math.floor(maxhp(selfBuild(view)) / 16)) * stage, {stage});
}

const NEUTRAL = [
  'slp',
  'confusion',
  'substitute',
  'taunt',
  'flinch',
  'protect',
  'trickroom',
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
  brn: chip(16),
  psn: chip(8),
  tox: {residual: stung},
  par: PARALYSIS,
  frz: {unreviewed: ['damagingHit']},
  tailwind: {speed: () => chained(0x2000)},
  gravity: {accuracy: () => chained(0x1ab8)},
  sunnyday: {
    weatherModifyDamage: (_view, move) => (move.type === 'Fire' ? chained(0x1800) : move.type === 'Water' ? chained(0x800) : null),
    blocksStatus: (_view, _move, status) => status === FREEZE,
    upkeep: () => null,
  },
  safeguard: {blocksStatus: (_view, move) => !move.infiltrates},
  raindance: {
    weatherModifyDamage: (_view, move) => (move.type === 'Water' ? chained(0x1800) : move.type === 'Fire' ? chained(0x800) : null),
    upkeep: () => null,
  },
  sandstorm: {
    damageOrder: 10,
    modifyStat: (view, _move, stat, value) =>
      stat === 'spd' && selfVitals(defending(view)).types.includes('Rock') ? fixed(modify(value, 3, 2)) : null,
    ...weatherChip(SANDSTORM, 16),
  },
  snowscape: {
    damageOrder: 10,
    modifyStat: (view, _move, stat, value) =>
      stat === 'def' && selfVitals(defending(view)).types.includes('Ice') ? fixed(modify(value, 3, 2)) : null,
    upkeep: () => null,
  },
  hail: weatherChip(HAIL, 16),
  magicroom: {unreviewed: [...HOOKS]},
  wonderroom: {unreviewed: [...HOOKS]},
  electricterrain: {
    damageOrder: 6,
    basePower: (view, move) => (move.type === 'Electric' && grounded(attacking(view)) ? chained(0x14cd) : null),
    blocksStatus: (view, _move, status) => status === SLEEP && grounded(defending(view)),
  },
  psychicterrain: {damageOrder: 6, basePower: (view, move) => (move.type === 'Psychic' && grounded(attacking(view)) ? chained(0x14cd) : null)},
  mistyterrain: {
    damageOrder: 6,
    basePower: (view, move) => (move.type === 'Dragon' && grounded(defending(view)) ? chained(0x800) : null),
    blocksStatus: view => grounded(defending(view)),
  },
  grassyterrain: {
    damageOrder: 6,
    residual: view => (grounded(view) ? heals(maxhp(selfBuild(view)) / 16) : null),
    basePower: (view, move) => {
      if (WEAKENED_BY_GRASS.includes(move.id) && grounded(defending(view))) return chained(0x800);
      return move.type === 'Grass' && grounded(attacking(view)) ? chained(0x14cd) : null;
    },
  },
  reflect: SCREEN('Physical'),
  lightscreen: SCREEN('Special'),
  auroraveil: {
    foeModifyDamage: (view, move, landing) => {
      if (landing.crit || move.infiltrates) return null;
      const covering = ownConditions(defending(view));
      if (covering.some(condition => condition.id === (move.category === 'Physical' ? REFLECT : LIGHT_SCREEN))) return null;
      return chained(0x800);
    },
  },
  focusenergy: {critRatio: (_view, _move, ratio) => ratio + 2},
  laserfocus: {critRatio: () => 5},
  luckychant: {blocksCrit: () => true},
};
