import type {ID, Move, StatID, TypeName} from '@pkmn/data';
import {INERT, attacking, chained, damages, defending, governedBy, hasAbility, heals, knobsOf, raises, selfBuild, selfVitals} from '../mechanics';
import type {BoostTable, Engagement, Participation, Scope} from '../mechanics';
import {maxhp} from '../state';

const NOTHING_IN_BATTLE: readonly string[] = [
  'aloraichiumz',
  'armorfossil',
  'auspiciousarmor',
  'beastball',
  'belueberry',
  'berrysweet',
  'bignugget',
  'bindingband',
  'blukberry',
  'blunderpolicy',
  'bottlecap',
  'buginiumz',
  'cherishball',
  'chippedpot',
  'clawfossil',
  'cloversweet',
  'cornnberry',
  'coverfossil',
  'crackedpot',
  'darkiniumz',
  'dawnstone',
  'decidiumz',
  'diveball',
  'domefossil',
  'dragoniumz',
  'dragonscale',
  'dreamball',
  'dubiousdisc',
  'durinberry',
  'duskball',
  'duskstone',
  'eeviumz',
  'electirizer',
  'electriumz',
  'fairiumz',
  'fastball',
  'fightiniumz',
  'firestone',
  'firiumz',
  'flowersweet',
  'flyiniumz',
  'fossilizedbird',
  'fossilizeddino',
  'fossilizeddrake',
  'fossilizedfish',
  'friendball',
  'fullincense',
  'galaricacuff',
  'galaricawreath',
  'ghostiumz',
  'goldbottlecap',
  'grassiumz',
  'greatball',
  'grepaberry',
  'gripclaw',
  'groundiumz',
  'healball',
  'heavyball',
  'helixfossil',
  'hondewberry',
  'icestone',
  'iciumz',
  'inciniumz',
  'jawfossil',
  'kelpsyberry',
  'kommoniumz',
  'leafstone',
  'levelball',
  'loveball',
  'lovesweet',
  'lunaliumz',
  'lureball',
  'luxuryball',
  'lycaniumz',
  'magmarizer',
  'magostberry',
  'maliciousarmor',
  'marshadiumz',
  'masterball',
  'masterpieceteacup',
  'metalalloy',
  'mewniumz',
  'mimikiumz',
  'moonball',
  'moonstone',
  'nanabberry',
  'nestball',
  'netball',
  'nomelberry',
  'normaliumz',
  'oldamber',
  'ovalstone',
  'pamtreberry',
  'parkball',
  'pikaniumz',
  'pikashuniumz',
  'pinapberry',
  'plumefossil',
  'poisoniumz',
  'pokeball',
  'pomegberry',
  'premierball',
  'prettyfeather',
  'primariumz',
  'prismscale',
  'protectivepads',
  'protector',
  'psychiumz',
  'qualotberry',
  'quickball',
  'rabutaberry',
  'rarebone',
  'razzberry',
  'reapercloth',
  'repeatball',
  'ribbonsweet',
  'rockiumz',
  'rootfossil',
  'sachet',
  'safariball',
  'sailfossil',
  'shinystone',
  'skullfossil',
  'snorliumz',
  'solganiumz',
  'spelonberry',
  'sportball',
  'starsweet',
  'steeliumz',
  'strangeball',
  'strawberrysweet',
  'sunstone',
  'sweetapple',
  'syrupyapple',
  'tamatoberry',
  'tapuniumz',
  'tartapple',
  'thunderstone',
  'timerball',
  'ultraball',
  'ultranecroziumz',
  'unremarkableteacup',
  'upgrade',
  'wateriumz',
  'waterstone',
  'watmelberry',
  'wepearberry',
  'whippeddream',
];

const ONLY_KEPT_BY_ITS_OWNER: readonly string[] = [
  'bugmemory',
  'burndrive',
  'chilldrive',
  'darkmemory',
  'dousedrive',
  'dragonmemory',
  'electricmemory',
  'fairymemory',
  'fightingmemory',
  'firememory',
  'flyingmemory',
  'ghostmemory',
  'grassmemory',
  'groundmemory',
  'icememory',
  'poisonmemory',
  'psychicmemory',
  'rockmemory',
  'rustedshield',
  'rustedsword',
  'shockdrive',
  'steelmemory',
  'watermemory',
];

export const BESIDE_A_STRIKE: readonly string[] = [
  'adrenalineorb',
  'aspearberry',
  'bigroot',
  'cheriberry',
  'chestoberry',
  'covertcloak',
  'custapberry',
  'destinyknot',
  'jabocaberry',
  'lansatberry',
  'leppaberry',
  'lumberry',
  'micleberry',
  'mirrorherb',
  'pechaberry',
  'persimberry',
  'powerherb',
  'rawstberry',
  'roomservice',
  'rowapberry',
  'safetygoggles',
  'throatspray',
  'whiteherb',
  'zoomlens',
];

const RECORDS = 100;

const records = Array.from({length: RECORDS}, (_entry, index) => `tr${String(index).padStart(2, '0')}`);

export const IDLE: readonly string[] = [...NOTHING_IN_BATTLE, ...ONLY_KEPT_BY_ITS_OWNER, ...records];

const BOOSTED = 0x1333;

function signature(species: number, types: readonly string[]): Participation {
  return {
    damageOrder: 15,
    basePower: (view, move) => (selfBuild(attacking(view)).species.num === species && types.includes(move.type) ? chained(BOOSTED) : null),
  };
}

function doubles(stat: StatID, damageOrder: number, when: (view: Engagement) => boolean): Participation {
  return {damageOrder, modifyStat: (view, _move, wanted) => (wanted === stat && when(view) ? chained(0x2000) : null)};
}

function mask(forme: string): Participation {
  return {damageOrder: 15, basePower: view => (selfBuild(attacking(view)).species.name.startsWith(forme) ? chained(BOOSTED) : null)};
}

const GLUTTONY = 'gluttony' as ID;

function pinched(view: Scope): boolean {
  return selfVitals(view).hp <= maxhp(selfBuild(view)) / (hasAbility(view, GLUTTONY) ? 2 : 4);
}

const PINCH_BERRY: Participation = {eatsWhen: pinched, eaten: view => heals(maxhp(selfBuild(view)) / 3)};

function pinchBoost(boosts: BoostTable): Participation {
  return {eatsWhen: pinched, eaten: () => raises(boosts)};
}

export const GEMS: {readonly [id: string]: TypeName} = {
  buggem: 'Bug',
  darkgem: 'Dark',
  dragongem: 'Dragon',
  electricgem: 'Electric',
  fairygem: 'Fairy',
  fightinggem: 'Fighting',
  firegem: 'Fire',
  flyinggem: 'Flying',
  ghostgem: 'Ghost',
  grassgem: 'Grass',
  groundgem: 'Ground',
  icegem: 'Ice',
  normalgem: 'Normal',
  poisongem: 'Poison',
  psychicgem: 'Psychic',
  rockgem: 'Rock',
  steelgem: 'Steel',
  watergem: 'Water',
};

export const GEM_BURST = 'gem' as ID;

export const STRIKE_CONDITIONS: {readonly [id: string]: Participation} = {
  smackdown: governedBy('mechanics/scope'),
  [GEM_BURST]: {damageOrder: 14, basePower: () => chained(5325)},
};

export const SEEDS: {readonly [id: string]: {readonly terrain: string; readonly boosts: BoostTable}} = {
  electricseed: {terrain: 'electricterrain', boosts: {def: 1}},
  grassyseed: {terrain: 'grassyterrain', boosts: {def: 1}},
  mistyseed: {terrain: 'mistyterrain', boosts: {spd: 1}},
  psychicseed: {terrain: 'psychicterrain', boosts: {spd: 1}},
};

export const AFTER_THE_MOVE: {readonly [id: string]: {readonly category: Move['category']; readonly boosts: BoostTable}} = {
  keeberry: {category: 'Physical', boosts: {def: 1}},
  marangaberry: {category: 'Special', boosts: {spd: 1}},
};

const METRONOME: readonly number[] = [4096, 4915, 5734, 6553, 7372, 8192];

const HERE = governedBy('strike/strike');

const LEFT_TO_CHANCE: readonly string[] = ['focusband', 'starfberry'];

const PUNCHING_GLOVE: Participation = {
  damageOrder: 23,
  basePower: (_view, move) => (move.flags['punch'] === 1 ? chained(4506) : null),
};

const entries: {[id: string]: Participation} = {
  adamantcrystal: signature(483, ['Steel', 'Dragon']),
  lustrousglobe: signature(484, ['Water', 'Dragon']),
  griseouscore: signature(487, ['Ghost', 'Dragon']),
  cornerstonemask: mask('Ogerpon-Cornerstone'),
  hearthflamemask: mask('Ogerpon-Hearthflame'),
  wellspringmask: mask('Ogerpon-Wellspring'),
  punchingglove: PUNCHING_GLOVE,
  floatstone: {weighs: (_view, weight) => Math.trunc(weight / 2)},
  oranberry: {eatsWhen: view => selfVitals(view).hp <= maxhp(selfBuild(view)) / 2, eaten: () => heals(10)},
  apicotberry: pinchBoost({spd: 1}),
  ganlonberry: pinchBoost({def: 1}),
  liechiberry: pinchBoost({atk: 1}),
  petayaberry: pinchBoost({spa: 1}),
  salacberry: pinchBoost({spe: 1}),
  ironball: {speed: () => chained(0x800)},
  ringtarget: governedBy('mechanics/scope'),
  blueorb: governedBy('spec/formes'),
  redorb: governedBy('spec/formes'),
  thickclub: doubles('atk', 1, view => ['Cubone', 'Marowak'].includes(selfBuild(attacking(view)).species.baseSpecies)),
  deepseatooth: doubles('spa', 1, view => selfBuild(attacking(view)).species.name === 'Clamperl'),
  deepseascale: doubles('spd', 2, view => selfBuild(defending(view)).species.name === 'Clamperl'),
  metalpowder: doubles('def', 2, view => selfBuild(defending(view)).species.name === 'Ditto'),
  quickpowder: {speed: view => (selfBuild(view).species.name === 'Ditto' ? chained(0x2000) : null)},
  metronome: {
    modifyDamage: view => {
      const {repeats} = knobsOf(view.state);
      return repeats === 0 ? null : chained(METRONOME[Math.min(repeats, METRONOME.length - 1)]!);
    },
  },
  stickybarb: {residual: view => damages(maxhp(selfBuild(view)) / 8)},
  enigmaberry: HERE,
  utilityumbrella: HERE,
  aguavberry: PINCH_BERRY,
  figyberry: PINCH_BERRY,
  iapapaberry: PINCH_BERRY,
  magoberry: PINCH_BERRY,
  wikiberry: PINCH_BERRY,
};

for (const id of [...IDLE, ...BESIDE_A_STRIKE, ...LEFT_TO_CHANCE]) entries[id] = INERT;

for (const id of [...Object.keys(GEMS), ...Object.keys(SEEDS), ...Object.keys(AFTER_THE_MOVE)]) entries[id] = HERE;

export const STRIKE_ITEMS: {readonly [id: string]: Participation} = entries;
