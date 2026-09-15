import {toID} from '@pkmn/data';
import {maxhp} from '../state';
import {INERT, chained, damages, heals, hitsKey, type Participation, type Table} from './hooks';
import {attacking, defending, selfBuild, selfVitals, type Engagement} from './scope';
import {barbed, endures} from './abilities';
import {certain, evenly, flatMap} from '../probability';

const LOADED: readonly number[] = [4, 5, 6, 7, 8, 9, 10];

const KEENER: Participation = {critRatio: (_view, _move, ratio) => ratio + 1};

function heldBy(names: readonly string[]): Participation {
  const wanted = names.map(toID);
  return {critRatio: (view: Engagement, _move, ratio) => (wanted.includes(toID(selfBuild(attacking(view)).species.baseSpecies)) ? ratio + 2 : ratio)};
}

const HALVED: Participation = {speed: () => chained(0x800)};

const EVASIVE: Participation = {accuracyOrder: -2, accuracy: () => chained(0xe66)};

const NEUTRAL = ['sitrusberry', 'heavydutyboots', 'mentalherb'];

const neutral: {[id: string]: Participation} = {};
for (const id of NEUTRAL) neutral[id] = INERT;

export const ITEMS: Table = {
  ...neutral,
  leftovers: {residual: view => heals(maxhp(selfBuild(view)) / 16)},
  blacksludge: {
    residual: view => (selfVitals(view).types.includes('Poison') ? heals(maxhp(selfBuild(view)) / 16) : damages(maxhp(selfBuild(view)) / 8)),
  },
  choicescarf: {speed: () => chained(0x1800)},
  machobrace: HALVED,
  poweranklet: HALVED,
  powerband: HALVED,
  powerbelt: HALVED,
  powerbracer: HALVED,
  powerlens: HALVED,
  powerweight: HALVED,
  brightpowder: EVASIVE,
  laxincense: EVASIVE,
  widelens: {accuracyOrder: -2, sourceAccuracy: () => chained(0x1199)},
  choiceband: {damageOrder: 1, modifyStat: (_v, _m, stat) => (stat === 'atk' ? chained(0x1800) : null)},
  choicespecs: {damageOrder: 1, modifyStat: (_v, _m, stat) => (stat === 'spa' ? chained(0x1800) : null)},
  assaultvest: {
    damageOrder: 1,
    modifyStat: (_v, _m, stat) => (stat === 'spd' ? chained(0x1800) : null),
    disables: (_view, move) => move.category === 'Status',
  },
  eviolite: {
    damageOrder: 2,
    modifyStat: (view, _move, stat) => ((stat === 'def' || stat === 'spd') && selfBuild(defending(view)).species.nfe ? chained(0x1800) : null),
  },
  lifeorb: {modifyDamage: () => chained(0x14cc), backlash: view => selfBuild(view).stats.hp / 10},
  expertbelt: {modifyDamage: (_view, _move, landing) => (landing.typeMod > 0 ? chained(0x1333) : null)},
  focussash: {hitOrder: -40, damageTaken: endures(true), blocksBacklash: () => false, blocksResidual: () => false},
  rockyhelmet: {damagingHitOrder: 2, damagingHit: barbed(6)},
  weaknesspolicy: {unreviewed: ['damagingHit']},
  airballoon: {unreviewed: ['damage', 'hit', 'damagingHit']},
  scopelens: KEENER,
  razorclaw: KEENER,
  leek: heldBy(['Farfetch’d', 'Sirfetch’d']),
  stick: heldBy(['Farfetch’d']),
  luckypunch: heldBy(['Chansey']),
  loadeddice: {
    declares: (_view, _move, declared) => (declared.multiaccuracy ? {...declared, multiaccuracy: false} : null),
    hits: (_view, declared, rolled) => {
      const multihit = declared.multihit;
      if (Array.isArray(multihit) && multihit[0] === 2 && multihit[1] === 5) {
        return flatMap(rolled, hitsKey, count => (count < 4 ? evenly([4, 5], hitsKey) : certain(count, hitsKey)));
      }
      return multihit === 10 ? evenly(LOADED, hitsKey) : null;
    },
  },
};
