import {toID} from '@pkmn/data';
import {HOOKS, INERT, chained, hitsKey, type Participation, type Table} from './hooks';
import {attacking, defending, selfBuild, type Engagement} from './scope';
import {endures} from './abilities';
import {certain, evenly, flatMap} from '../probability';

const LOADED: readonly number[] = [4, 5, 6, 7, 8, 9, 10];

const KEENER: Participation = {reviewed: [...HOOKS], critRatio: (_view, _move, ratio) => ratio + 1};

function heldBy(names: readonly string[]): Participation {
  const wanted = names.map(toID);
  return {
    reviewed: [...HOOKS],
    critRatio: (view: Engagement, _move, ratio) => (wanted.includes(toID(selfBuild(attacking(view)).species.baseSpecies)) ? ratio + 2 : ratio),
  };
}

const HALVED: Participation = {reviewed: [...HOOKS], speed: () => chained(1, 2)};

const EVASIVE: Participation = {reviewed: [...HOOKS], accuracyOrder: -2, accuracy: () => chained(3686, 4096)};

const NEUTRAL = ['leftovers', 'sitrusberry', 'heavydutyboots', 'rockyhelmet', 'blacksludge', 'weaknesspolicy', 'airballoon', 'mentalherb'];

const neutral: {[id: string]: Participation} = {};
for (const id of NEUTRAL) neutral[id] = INERT;

export const ITEMS: Table = {
  ...neutral,
  choicescarf: {reviewed: [...HOOKS], speed: () => chained(3, 2)},
  machobrace: HALVED,
  poweranklet: HALVED,
  powerband: HALVED,
  powerbelt: HALVED,
  powerbracer: HALVED,
  powerlens: HALVED,
  powerweight: HALVED,
  brightpowder: EVASIVE,
  laxincense: EVASIVE,
  widelens: {reviewed: [...HOOKS], accuracyOrder: -2, sourceAccuracy: () => chained(4505, 4096)},
  choiceband: {reviewed: [...HOOKS], damageOrder: 1, modifyStat: (_v, _m, stat) => (stat === 'atk' ? chained(3, 2) : null)},
  choicespecs: {reviewed: [...HOOKS], damageOrder: 1, modifyStat: (_v, _m, stat) => (stat === 'spa' ? chained(3, 2) : null)},
  assaultvest: {reviewed: [...HOOKS], damageOrder: 1, modifyStat: (_v, _m, stat) => (stat === 'spd' ? chained(3, 2) : null)},
  eviolite: {
    reviewed: [...HOOKS],
    damageOrder: 2,
    modifyStat: (view, _move, stat) => ((stat === 'def' || stat === 'spd') && selfBuild(defending(view)).species.nfe ? chained(3, 2) : null),
  },
  lifeorb: {reviewed: [...HOOKS], modifyDamage: () => chained(5324, 4096)},
  expertbelt: {reviewed: [...HOOKS], modifyDamage: (_view, _move, landing) => (landing.typeMod > 0 ? chained(4915, 4096) : null)},
  focussash: {reviewed: [...HOOKS], hitOrder: -40, damageTaken: endures(true)},
  scopelens: KEENER,
  razorclaw: KEENER,
  leek: heldBy(['Farfetch’d', 'Sirfetch’d']),
  stick: heldBy(['Farfetch’d']),
  luckypunch: heldBy(['Chansey']),
  loadeddice: {
    reviewed: [...HOOKS],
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
