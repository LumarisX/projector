import type {Generation, ID, Move, TypeName} from '@pkmn/data';
import {
  RAIN,
  SAND,
  SNOW,
  attacking,
  chained,
  dampened,
  defending,
  grounded,
  hasAbility,
  itemIgnored,
  knobsOf,
  selfBuild,
  selfVitals,
  skyOverUser,
  storedStat,
  terrain,
} from '../mechanics';
import type {Engagement, Scope} from '../mechanics';
import {refuse} from '../refuse';
import {fainted, hasCondition, samePlace, sideVitals} from '../state';
import type {Participant, PokemonBuild} from '../state';
import type {Modify} from '../turn/modify';
import {squeezed, weightOf, type Power} from '../turn/power';
import {actionSpeed, boosted} from '../turn/speed';
import {takeable} from '../turn/steal';
import {SUBSTITUTE} from '../turn/tryhit';

export const AFTERMATH_ONLY: readonly string[] = [
  'axekick',
  'beakblast',
  'belch',
  'bleakwindstorm',
  'bounce',
  'brickbreak',
  'bugbite',
  'ceaselessedge',
  'clearsmog',
  'coreenforcer',
  'covet',
  'dig',
  'dive',
  'doomdesire',
  'doubleshock',
  'dreameater',
  'echoedvoice',
  'electroshot',
  'endeavor',
  'falseswipe',
  'fellstinger',
  'firepledge',
  'flameburst',
  'fly',
  'freezeshock',
  'fusionbolt',
  'fusionflare',
  'futuresight',
  'grasspledge',
  'hyperspacefury',
  'iceball',
  'iceburn',
  'icespinner',
  'incinerate',
  'jawlock',
  'lashout',
  'lastresort',
  'meteorbeam',
  'mindblown',
  'mortalspin',
  'orderup',
  'phantomforce',
  'pluck',
  'pollenpuff',
  'poltergeist',
  'psychicfangs',
  'rapidspin',
  'razorwind',
  'relicsong',
  'retaliate',
  'rollout',
  'round',
  'sandsearstorm',
  'secretpower',
  'shadowforce',
  'shelltrap',
  'skullbash',
  'skydrop',
  'skyattack',
  'snore',
  'sparklingaria',
  'splinteredstormshards',
  'steelbeam',
  'steelroller',
  'stoneaxe',
  'struggle',
  'suckerpunch',
  'synchronoise',
  'thief',
  'thousandarrows',
  'thousandwaves',
  'thunderclap',
  'upperhand',
  'uproar',
  'waterpledge',
  'wildboltstorm',
];

export const FICKLE = 'ficklebeam';

const PLAIN: Power = {};

const STELLAR = 'Stellar';

export const BEAT_UP = 'beatup';

export const PRESENT = 'present';

export const MAGNITUDE = 'magnitude';

export const MAGNITUDES: readonly (readonly [power: number, weight: bigint])[] = [
  [10, 5n],
  [30, 10n],
  [50, 20n],
  [70, 30n],
  [90, 20n],
  [110, 10n],
  [150, 5n],
];

export const PSYWAVE = 'psywave';

export const SHELL_SIDE_ARM = 'shellsidearm';

const STOCKPILE = 'stockpile';

function perUse(powers: readonly number[]): Power {
  return {power: view => powers[Math.min(knobsOf(view.state).repeats, powers.length - 1)]!};
}

export const COUNTS_ITS_USES: readonly string[] = ['echoedvoice', 'furycutter', 'iceball', 'rollout', 'trumpcard'];

const ROLLING = perUse([30, 60, 120, 240, 480]);

export function memberPower(gen: Generation, move: Move, {species}: PokemonBuild): Move {
  const {battleOnly, isMega} = species as unknown as {readonly battleOnly?: unknown; readonly isMega?: boolean};
  const home = typeof battleOnly === 'string' ? battleOnly : isMega === true ? species.baseSpecies : species.name;
  return {...move, memberPower: 5 + Math.floor((gen.species.get(home) ?? species).baseStats.atk / 10)} as Move;
}

function layersOf(view: Scope): number {
  const held = selfVitals(view).volatiles.find(({id}) => id === STOCKPILE);
  return Number((held?.state as {readonly layers?: number} | undefined)?.layers ?? 0);
}

function giftOf(view: Scope): {readonly basePower: number; readonly type: TypeName} | null {
  const {item} = selfVitals(view);
  return item === null || itemIgnored(view) ? null : (item.naturalGift ?? null);
}

const TRUMPS: readonly number[] = [200, 80, 60, 50, 40];

function trump(view: Engagement, move: Move): number {
  const user = attacking(view);
  const slot = selfBuild(user).moves.findIndex(entry => entry.move.id === move.id);
  const left = (selfVitals(user).pp[slot] ?? TRUMPS.length) - 1 - knobsOf(view.state).repeats;
  return TRUMPS[Math.max(0, Math.min(left, TRUMPS.length - 1))]!;
}

function punishing(view: Engagement): number {
  const raised = Object.values(selfVitals(defending(view)).boosts).filter(stages => stages > 0);
  return Math.min(200, 60 + 20 * raised.reduce((sum, stages) => sum + stages, 0));
}

function flung(view: Scope): number | null {
  const {item} = selfVitals(view);
  if (item === null || itemIgnored(view)) return null;
  const {species} = selfBuild(view);
  if (!takeable(view.state.build.gen, item, species, species)) return null;
  return (item as unknown as {readonly fling?: {readonly basePower: number}}).fling?.basePower || null;
}

function doubledIf(when: (view: Engagement) => boolean): Power {
  return {power: (view, move) => (when(view) ? move.basePower * 2 : move.basePower)};
}

function chainedIf(numerator: number, when: (view: Engagement, move: Move) => boolean): Power {
  return {basePower: (view, move) => (when(view, move) ? chained(numerator) : null)};
}

function precedes(view: Engagement, one: Participant, other: Participant): boolean {
  const {order} = knobsOf(view.state);
  if (order === 'speed') return actionSpeed(view.state, one) > actionSpeed(view.state, other);
  return (order === 'first') === samePlace(one, view.attacker);
}

const MOVES_FIRST = doubledIf(view => precedes(view, view.attacker, view.target));

const MOVES_LAST = doubledIf(view => precedes(view, view.target, view.attacker));

const DIMS_A_SOLAR_MOVE: readonly ID[] = [...RAIN, ...SAND, ...SNOW];

const SOLAR = chainedIf(0x800, view => {
  const sky = skyOverUser(attacking(view));
  return sky !== null && DIMS_A_SOLAR_MOVE.includes(sky);
});

function over(ground: string) {
  return (view: Scope): boolean => terrain(view)?.id === ground && grounded(view);
}

const overPsychic = over('psychicterrain');

const overMisty = over('mistyterrain');

function removable(view: Engagement): boolean {
  const {item} = selfVitals(defending(view));
  if (item === null) return false;
  const species = selfBuild(defending(view)).species;
  return takeable(view.state.build.gen, item, species, species);
}

function fallenAllies(view: Engagement): number {
  return sideVitals(view.state, view.attacker.side).pokemon.filter(fainted).length;
}

export function allOut(move: Move): Move {
  return {...move, allOut: true} as Move;
}

function goesAllOut(move: Move): boolean {
  return (move as unknown as {readonly allOut?: boolean}).allOut === true;
}

export const STRIKE_POWERS: {readonly [id: string]: Power} = {
  avalanche: PLAIN,
  beatup: {power: (_view, move) => (move as unknown as {readonly memberPower: number}).memberPower},
  boltbeak: MOVES_FIRST,
  echoedvoice: perUse([40, 80, 120, 160, 200]),
  expandingforce: chainedIf(0x1800, view => overPsychic(attacking(view))),
  ficklebeam: chainedIf(0x2000, (_view, move) => goesAllOut(move)),
  firepledge: PLAIN,
  fishiousrend: MOVES_FIRST,
  frustration: {power: view => Math.floor(((255 - selfBuild(attacking(view)).happiness) * 10) / 25) || 1},
  furycutter: perUse([40, 80, 160]),
  fusionbolt: PLAIN,
  fusionflare: PLAIN,
  grasspledge: PLAIN,
  iceball: ROLLING,
  knockoff: chainedIf(0x1800, removable),
  lashout: PLAIN,
  lastrespects: {power: (view, move) => move.basePower + 50 * fallenAllies(view)},
  mistyexplosion: chainedIf(0x1800, view => overMisty(attacking(view))),
  payback: MOVES_LAST,
  punishment: {power: punishing},
  ragefist: PLAIN,
  retaliate: PLAIN,
  return: {power: view => Math.floor((selfBuild(attacking(view)).happiness * 10) / 25) || 1},
  revenge: PLAIN,
  rollout: ROLLING,
  round: PLAIN,
  smellingsalts: doubledIf(view => selfVitals(defending(view)).status?.id === 'par'),
  solarbeam: SOLAR,
  solarblade: SOLAR,
  spitup: {power: view => 100 * layersOf(attacking(view))},
  stompingtantrum: PLAIN,
  temperflare: PLAIN,
  terablast: {power: (view, move) => (selfVitals(attacking(view)).terastallized === STELLAR ? 100 : move.basePower)},
  tripleaxel: PLAIN,
  triplekick: PLAIN,
  trumpcard: {power: trump},
  wakeupslap: doubledIf(view => sleeps(defending(view))),
  waterpledge: PLAIN,
  watershuriken: {
    power: (view, move) => {
      if (selfBuild(attacking(view)).species.name === 'Greninja-Ash')
        refuse(`the move "${move.name}" is stronger for Ash's Greninja, which this does not model`);
      return move.basePower;
    },
  },
  wringout: {power: squeezed(120)},
};

function strongerPhysically(view: Scope): boolean {
  const {boosts} = selfVitals(view);
  return boosted(storedStat(view, 'atk'), boosts.atk) > boosted(storedStat(view, 'spa'), boosts.spa);
}

const byHigherStat: Modify = (move, _sky, view) => (strongerPhysically(view) ? {...move, category: 'Physical'} : move);

const landsLater: Modify = (move, _sky, view) => ({
  ...move,
  ignoreImmunity: false,
  ...(hasAbility(view, NORMALIZE) && {type: 'Normal'}),
});

function byForme(types: {readonly [forme: string]: TypeName}): Modify {
  return (move, _sky, view) => {
    const name = selfBuild(view).species.name;
    const forme = Object.keys(types).find(id => name.startsWith(id));
    return forme === undefined ? move : {...move, type: types[forme]!};
  };
}

function byItem(field: string): Modify {
  return (move, _sky, view) => {
    const {item} = selfVitals(view);
    if (item === null || itemIgnored(view) || item.zMove !== undefined) return move;
    const type = (item as unknown as {readonly [field: string]: TypeName | undefined})[field];
    return type === undefined ? move : {...move, type};
  };
}

const TERRAIN_TYPES: {readonly [ground: string]: TypeName} = {
  electricterrain: 'Electric',
  grassyterrain: 'Grass',
  mistyterrain: 'Fairy',
  psychicterrain: 'Psychic',
};

const takesTheTerrain: Modify = (move, _sky, view) => {
  const ground = terrain(view);
  const type = ground === null || !grounded(view) ? undefined : TERRAIN_TYPES[ground.id];
  return type === undefined ? move : {...move, type, basePower: move.basePower * 2};
};

const teraBlasted: Modify = (move, sky, view) => {
  const {terastallized} = selfVitals(view);
  if (terastallized === null) return move;
  return byHigherStat({...move, type: terastallized}, sky, view);
};

const HIDDEN_TYPES: readonly TypeName[] = [
  'Fighting',
  'Flying',
  'Poison',
  'Ground',
  'Rock',
  'Bug',
  'Ghost',
  'Steel',
  'Fire',
  'Water',
  'Grass',
  'Electric',
  'Psychic',
  'Ice',
  'Dragon',
  'Dark',
];

const HIDDEN_ORDER = ['hp', 'atk', 'def', 'spe', 'spa', 'spd'] as const;

const hidden: Modify = (move, _sky, view) => {
  if (move.name !== 'Hidden Power') return move;
  const {ivs} = selfBuild(view);
  const odd = HIDDEN_ORDER.reduce((sum, stat, bit) => sum + (ivs[stat] % 2) * 2 ** bit, 0);
  return {...move, type: HIDDEN_TYPES[Math.floor((odd * 15) / 63)]!};
};

export const STRIKE_MODIFIES: {readonly [id: string]: Modify} = {
  aurawheel: (move, _sky, view) => (selfBuild(view).species.name === 'Morpeko-Hangry' ? {...move, type: 'Dark'} : move),
  doomdesire: landsLater,
  expandingforce: (move, _sky, view) => (overPsychic(view) ? {...move, target: 'allAdjacentFoes'} : move),
  fling: (move, _sky, view) => ({...move, basePower: flung(view) ?? 0}),
  futuresight: landsLater,
  hiddenpower: hidden,
  ivycudgel: byForme({'Ogerpon-Wellspring': 'Water', 'Ogerpon-Hearthflame': 'Fire', 'Ogerpon-Cornerstone': 'Rock'}),
  judgment: byItem('onPlate'),
  lightthatburnsthesky: byHigherStat,
  multiattack: byItem('onMemory'),
  naturalgift: (move, _sky, view) => {
    const gift = giftOf(view);
    return gift === null ? move : {...move, basePower: gift.basePower, type: gift.type};
  },
  photongeyser: byHigherStat,
  ragingbull: byForme({'Tauros-Paldea-Combat': 'Fighting', 'Tauros-Paldea-Blaze': 'Fire', 'Tauros-Paldea-Aqua': 'Water'}),
  revelationdance: (move, _sky, view) => ({...move, type: selfVitals(view).types[0] ?? '???'}),
  struggle: move => ({...move, type: '???'}),
  technoblast: byItem('onDrive'),
  terablast: teraBlasted,
  terastarstorm: (move, sky, view) => {
    if (selfBuild(view).species.name !== 'Terapagos-Stellar') return move;
    const turned: Move = {...move, type: STELLAR as TypeName, target: 'allAdjacentFoes'};
    return selfVitals(view).terastallized === null ? turned : byHigherStat(turned, sky, view);
  },
  terrainpulse: takesTheTerrain,
};

export const CHARGED: {readonly [id: string]: {readonly spa?: number; readonly def?: number}} = {
  electroshot: {spa: 1},
  meteorbeam: {spa: 1},
  skullbash: {def: 1},
};

export const SHATTERS: readonly string[] = ['brickbreak', 'psychicfangs', 'ragingbull'];

export const SCREENS: readonly string[] = ['reflect', 'lightscreen', 'auroraveil'];

const NORMALIZE = 'normalize' as ID;

const COMATOSE = 'comatose' as ID;

const SLEEP = 'slp' as ID;

const MORPEKO = 'Morpeko';

function sleeps(view: Scope): boolean {
  return selfVitals(view).status?.id === SLEEP || hasAbility(view, COMATOSE);
}

export function failsAsOneHitKnockout(view: Engagement, move: Move): boolean {
  const type = move.ohko as string | boolean | undefined;
  if (type === undefined || type === false) return false;
  if (selfBuild(defending(view)).level > selfBuild(attacking(view)).level) return true;
  return typeof type === 'string' && selfVitals(defending(view)).types.includes(type as TypeName);
}

function unsteady(view: Engagement, attack: 'atk' | 'spa', defense: 'def' | 'spd'): number {
  const user = attacking(view);
  const target = defending(view);
  const offence = boosted(storedStat(user, attack), selfVitals(user).boosts[attack]);
  const defence = boosted(storedStat(target, defense), selfVitals(target).boosts[defense]);
  return Math.floor(Math.floor((Math.floor((2 * selfBuild(user).level) / 5 + 2) * 90 * offence) / defence) / 50);
}

export function shellSides(view: Engagement, move: Move): readonly Move[] {
  const physical = unsteady(view, 'atk', 'def');
  const special = unsteady(view, 'spa', 'spd');
  const swung: Move = {...move, category: 'Physical', flags: {...move.flags, contact: 1}};
  if (physical === special) return [move, swung];
  return [physical > special ? swung : move];
}

const TOO_HEAVY_TO_LIFT = 2000;

export const FAILS: {readonly [id: string]: (view: Engagement) => boolean} = {
  endeavor: view => selfVitals(attacking(view)).hp >= selfVitals(defending(view)).hp,
  explosion: dampened,
  mindblown: dampened,
  mistyexplosion: dampened,
  selfdestruct: dampened,
  aurawheel: view => selfBuild(attacking(view)).species.baseSpecies !== MORPEKO,
  doubleshock: view => !selfVitals(attacking(view)).types.includes('Electric'),
  burnup: view => !selfVitals(attacking(view)).types.includes('Fire'),
  dreameater: view => !sleeps(defending(view)),
  fling: view => flung(attacking(view)) === null,
  naturalgift: view => giftOf(attacking(view)) === null,
  poltergeist: view => selfVitals(defending(view)).item === null,
  skydrop: view => {
    const {types, volatiles} = selfVitals(defending(view));
    return weightOf(defending(view)) >= TOO_HEAVY_TO_LIFT || types.includes('Flying') || hasCondition(volatiles, SUBSTITUTE);
  },
  snore: view => !sleeps(attacking(view)),
  spitup: view => layersOf(attacking(view)) === 0,
  steelroller: view => view.state.vitals.field.terrain === null,
};

export const FAILS_ONCE_SHIFTED: {readonly [id: string]: (view: Engagement) => boolean} = {
  synchronoise: view => !selfVitals(attacking(view)).types.some(type => type !== '???' && selfVitals(defending(view)).types.includes(type)),
};

export type Returning = {
  readonly times: number;
  readonly answers: Move['category'] | null;
  readonly over: 'last' | 'total';
};

export const RETURNING: {readonly [id: string]: Returning} = {
  bide: {times: 2, answers: null, over: 'total'},
  comeuppance: {times: 1.5, answers: null, over: 'last'},
  counter: {times: 2, answers: 'Physical', over: 'last'},
  metalburst: {times: 1.5, answers: null, over: 'last'},
  mirrorcoat: {times: 2, answers: 'Special', over: 'last'},
};

export const FIXED: {readonly [id: string]: (view: Engagement) => number} = {
  endeavor: view => Math.max(0, selfVitals(defending(view)).hp - selfVitals(attacking(view)).hp),
  finalgambit: view => selfVitals(attacking(view)).hp,
  naturesmadness: view => Math.max(1, Math.floor(selfVitals(defending(view)).hp / 2)),
  ruination: view => Math.max(1, Math.floor(selfVitals(defending(view)).hp / 2)),
  superfang: view => Math.max(1, Math.floor(selfVitals(defending(view)).hp / 2)),
};

export const SPARES: readonly string[] = ['falseswipe', 'holdback'];

export const READS_EXACT_HP: readonly string[] = ['crushgrip', 'endeavor', 'hardpress', 'naturesmadness', 'ruination', 'superfang', 'wringout'];

export const RISING: readonly string[] = ['tripleaxel', 'triplekick'];
