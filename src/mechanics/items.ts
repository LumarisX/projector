import {toID, type ID, type Move} from '@pkmn/data';
import {maxhp} from '../state';
import {ALWAYS, chained, damages, governedBy, heals, hitsKey, inflicts, type Participation, type Retort, type Table} from './hooks';
import {knobsOf} from './layers';
import {attacking, defending, hasAbility, selfBuild, selfVitals, type Engagement} from './scope';
import {UNSHAKEABLE, barbed, endures, matchup} from './abilities';
import {certain, evenly, flatMap} from '../probability';

const LOADED: readonly number[] = [4, 5, 6, 7, 8, 9, 10];

const MYCELIUM_MIGHT = 'myceliummight' as ID;

const KEENER: Participation = {critRatio: (_view, _move, ratio) => ratio + 1};

function heldBy(names: readonly string[]): Participation {
  const wanted = names.map(toID);
  return {critRatio: (view: Engagement, _move, ratio) => (wanted.includes(toID(selfBuild(attacking(view)).species.baseSpecies)) ? ratio + 2 : ratio)};
}

const HALVED: Participation = {speed: () => chained(0x800)};

const EVASIVE: Participation = {accuracyOrder: -2, accuracy: () => chained(0xe66)};

const TYPE_BOOSTERS: {readonly [id: string]: string} = {
  blackbelt: 'Fighting',
  blackglasses: 'Dark',
  charcoal: 'Fire',
  dragonfang: 'Dragon',
  fairyfeather: 'Fairy',
  hardstone: 'Rock',
  magnet: 'Electric',
  metalcoat: 'Steel',
  miracleseed: 'Grass',
  mysticwater: 'Water',
  nevermeltice: 'Ice',
  poisonbarb: 'Poison',
  sharpbeak: 'Flying',
  silkscarf: 'Normal',
  silverpowder: 'Bug',
  softsand: 'Ground',
  spelltag: 'Ghost',
  twistedspoon: 'Psychic',
};

const PLATES = [
  'dracoplate',
  'dreadplate',
  'earthplate',
  'fistplate',
  'flameplate',
  'icicleplate',
  'insectplate',
  'ironplate',
  'meadowplate',
  'mindplate',
  'pixieplate',
  'skyplate',
  'splashplate',
  'spookyplate',
  'stoneplate',
  'toxicplate',
  'zapplate',
];

const BOOSTED = 0x1333;

function boostsType(type: string): Participation {
  return {damageOrder: 15, basePower: (_view, move) => (move.type === type ? chained(BOOSTED) : null)};
}

const PLATED: Participation = {
  damageOrder: 15,
  basePower: (view, move) => {
    const held = selfVitals(attacking(view)).item;
    const plate = held === null ? undefined : view.state.build.gen.items.get(held.id)?.onPlate;
    return plate === move.type ? chained(BOOSTED) : null;
  },
};

function signature(species: readonly number[], types: readonly string[]): Participation {
  return {
    damageOrder: 15,
    basePower: (view, move) =>
      species.includes(selfBuild(attacking(view)).species.num) && types.includes(move.type) ? chained(BOOSTED) : null,
  };
}

const LATIS: readonly number[] = [380, 381];

const DEW_SIGNATURE = signature(LATIS, ['Psychic', 'Dragon']);

const SOUL_DEW: Participation = {
  damageOrder: 15,
  basePower: (view, move, power) => (knobsOf(view.state).soulDewBoostsMoves ? (DEW_SIGNATURE.basePower?.(view, move, power) ?? null) : null),
  modifyStat: (view, _move, stat) => {
    if (knobsOf(view.state).soulDewBoostsMoves || (stat !== 'spa' && stat !== 'spd')) return null;
    const holder = stat === 'spa' ? attacking(view) : defending(view);
    return LATIS.includes(selfBuild(holder).species.num) ? chained(0x1800) : null;
  },
};

function categorised(category: Move['category']): Participation {
  return {damageOrder: 16, basePower: (_view, move) => (move.category === category ? chained(0x1199) : null)};
}

const boosters: {[id: string]: Participation} = {};
for (const [id, type] of Object.entries(TYPE_BOOSTERS)) boosters[id] = boostsType(type);
for (const id of PLATES) boosters[id] = PLATED;

const USE_ITEM: Retort = {kind: 'useItem'};

function usedWhenHitBy(type: string): Participation {
  return {damagingHit: (_view, move) => (move.type === type ? USE_ITEM : null)};
}

const FLINCHES: Participation = {
  addsSecondary: (_view, move) => (move.category === 'Status' ? null : {chance: 10, volatileStatus: 'flinch' as ID}),
};

function selfInflicts(status: string): Participation {
  return {residual: () => inflicts(status as ID)};
}

const RESIST_BERRIES: {readonly [id: string]: string} = {
  babiriberry: 'Steel',
  chartiberry: 'Rock',
  chilanberry: 'Normal',
  chopleberry: 'Fighting',
  cobaberry: 'Flying',
  colburberry: 'Dark',
  habanberry: 'Dragon',
  kasibberry: 'Ghost',
  kebiaberry: 'Poison',
  occaberry: 'Fire',
  passhoberry: 'Water',
  payapaberry: 'Psychic',
  rindoberry: 'Grass',
  roseliberry: 'Fairy',
  shucaberry: 'Ground',
  tangaberry: 'Bug',
  wacanberry: 'Electric',
  yacheberry: 'Ice',
};

const EVEN_WHEN_NOT_WEAK = 'Normal';

function resists(type: string): Participation {
  return {weakens: (_view, move, landing) => move.type === type && (type === EVEN_WHEN_NOT_WEAK || landing.typeMod > 0)};
}

const berries: {[id: string]: Participation} = {};
for (const [id, type] of Object.entries(RESIST_BERRIES)) berries[id] = resists(type);

const LENGTHENED = 8;

function lengthening(conditions: readonly string[]): Participation {
  return {lengthens: (_view, set) => (conditions.includes(set) ? LENGTHENED : null)};
}

const CHOICE_LOCK = 'choicelock' as ID;

function locking(item: Participation): Participation {
  return {...item, locksChoice: () => true, startClears: CHOICE_LOCK};
}

const neutral: {[id: string]: Participation} = {
  shedshell: {frees: true},
  heavydutyboots: governedBy('mechanics/conditions'),
  abilityshield: governedBy('mechanics/scope'),
};

const MENTAL: readonly ID[] = ['attract', 'taunt', 'encore', 'torment', 'disable', 'healblock'] as ID[];

export const ITEMS: Table = {
  ...neutral,
  ...boosters,
  ...berries,
  sitrusberry: {eatsWhen: view => selfVitals(view).hp <= maxhp(selfBuild(view)) / 2, eaten: view => heals(maxhp(selfBuild(view)) / 4)},
  lightclay: lengthening(['reflect', 'lightscreen', 'auroraveil']),
  heatrock: lengthening(['sunnyday']),
  damprock: lengthening(['raindance']),
  smoothrock: lengthening(['sandstorm']),
  icyrock: lengthening(['hail', 'snowscape']),
  terrainextender: lengthening(['electricterrain', 'grassyterrain', 'mistyterrain', 'psychicterrain']),
  mentalherb: {cures: (_view, held) => MENTAL.includes(held)},
  souldew: SOUL_DEW,
  adamantorb: signature([483], ['Steel', 'Dragon']),
  lustrousorb: signature([484], ['Water', 'Dragon']),
  griseousorb: signature([487], ['Ghost', 'Dragon']),
  muscleband: categorised('Physical'),
  wiseglasses: categorised('Special'),
  lightball: {
    damageOrder: 1,
    modifyStat: (view, _move, stat) =>
      (stat === 'atk' || stat === 'spa') && selfBuild(attacking(view)).species.baseSpecies === 'Pikachu' ? chained(0x2000) : null,
  },
  laggingtail: {fractionalPriority: () => ({value: -0.1, chance: ALWAYS})},
  leftovers: {residual: view => heals(maxhp(selfBuild(view)) / 16)},
  boosterenergy: {energizes: true},
  blacksludge: {
    residual: view => (selfVitals(view).types.includes('Poison') ? heals(maxhp(selfBuild(view)) / 16) : damages(maxhp(selfBuild(view)) / 8)),
  },
  choicescarf: locking({speed: () => chained(0x1800)}),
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
  choiceband: locking({damageOrder: 1, modifyStat: (_v, _m, stat) => (stat === 'atk' ? chained(0x1800) : null)}),
  choicespecs: locking({damageOrder: 1, modifyStat: (_v, _m, stat) => (stat === 'spa' ? chained(0x1800) : null)}),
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
  clearamulet: UNSHAKEABLE,
  quickclaw: {
    fractionalOrder: -2,
    fractionalPriority: (view, move, fraction) =>
      fraction > 0 || (move.category === 'Status' && hasAbility(view, MYCELIUM_MIGHT)) ? null : {value: 0.1, chance: [1, 5]},
  },
  weaknesspolicy: {damagingHit: (view, move) => (move.damage === undefined && matchup(view, move).steps > 0 ? USE_ITEM : null)},
  absorbbulb: usedWhenHitBy('Water'),
  cellbattery: usedWhenHitBy('Electric'),
  luminousmoss: usedWhenHitBy('Water'),
  snowball: usedWhenHitBy('Ice'),
  redcard: {ejectsAttacker: true},
  ejectbutton: {ejectsHolder: true},
  ejectpack: {ejectsWhenLowered: true},
  shellbell: {restores: (_view, _move, dealt) => (dealt > 0 ? dealt / 8 : null)},
  kingsrock: FLINCHES,
  razorfang: FLINCHES,
  flameorb: selfInflicts('brn'),
  toxicorb: selfInflicts('tox'),
  airballoon: {damagingHit: () => ({kind: 'pop'}), popsBehindSubstitute: true},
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
