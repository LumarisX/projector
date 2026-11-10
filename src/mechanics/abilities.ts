import type {BoostID, ID, Move, TypeName} from '@pkmn/data';
import {modify} from './arithmetic';
import {CONDITIONS} from './conditions';
import {
  ALWAYS,
  CURE,
  HOOKS,
  damages,
  heals,
  INERT,
  chained,
  raises,
  fixed,
  makesContact,
  type Absorption,
  type AccuracyEffect,
  type Adjustment,
  type Affliction,
  type BasePowerHook,
  type BlocksBoostHook,
  type BlocksStatusHook,
  type BlocksVolatileHook,
  type BoostTable,
  type Chance,
  type Retort,
  type DamageStat,
  type Endurance,
  type Participation,
  type Table,
} from './hooks';
import {fainted, hasCondition, places, samePlace, sideVitals, vitalsAt} from '../state';
import {refuse} from '../refuse';
import {
  acrossSides,
  attacking,
  defending,
  grounded,
  hasAbility,
  holds,
  plusOrMinus,
  scope,
  selfBuild,
  selfDirected,
  selfVitals,
  terrain,
  weather,
  type Engagement,
  type Scope,
} from './scope';
import {BURN, FREEZE, HAIL, PARALYSIS, POISON, POWDER, PRANKSTER, RAIN, SAND, SANDSTORM, SLEEP, SNOW, SUN, TOXIC, typeBlocks} from './status';
import {CHAMPIONS_UNSEEN_FIST, playsChampions} from './rules';

const CONFUSION = 'confusion' as ID;

const FLINCH = 'flinch' as ID;

const FLASH_FIRE = 'flashfire' as ID;

const ATTRACT = 'attract' as ID;

const TAUNT = 'taunt' as ID;

const OBLIVIOUS_TO: readonly ID[] = ['attract', 'captivate', 'taunt'] as ID[];

const SHIELD_DUST = 'shielddust' as ID;

const FLING = 'fling' as ID;

function curing(...cured: readonly ID[]) {
  return (_view: Scope, held: ID) => cured.includes(held);
}

function immuneTo(...statuses: readonly ID[]): Participation {
  return {blocksStatus: (_view, _move, status) => statuses.includes(status), cures: curing(...statuses)};
}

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
  return (view: Engagement, move: Move): Retort | null =>
    makesContact(move) ? {kind: 'hurt', amount: selfBuild(attacking(view)).stats.hp / share} : null;
}

function retaliatesWith(boosts: BoostTable, when: (move: Move) => boolean): Participation {
  return {damagingHit: (_view, move) => (when(move) ? {kind: 'boost', boosts} : null)};
}

function typedAs(...types: readonly string[]) {
  return (move: Move) => types.includes(move.type);
}

const SLOWS_ON_CONTACT: Participation = {
  damagingHit: (_view, move) => (makesContact(move) ? {kind: 'foeBoost', boosts: {spe: -1}} : null),
};

function contactStatus(...afflictions: readonly Affliction[]): Participation {
  return {damagingHit: (_view, move) => (makesContact(move) ? {kind: 'inflict', afflictions} : null)};
}

const THIRTY: Chance = [3, 10];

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

function flagged(flag: string, damageOrder: number, numerator: number): Participation {
  return {damageOrder, basePower: (_view, move) => (move.flags[flag as keyof Move['flags']] ? chained(numerator) : null)};
}

function typed(type: string, numerator: number): Participation {
  return {
    damageOrder: 5,
    modifyStat: (_view, move, stat) => ((stat === 'atk' || stat === 'spa') && move.type === type ? chained(numerator) : null),
  };
}

function toughened(stat: DamageStat, numerator: number, when: (view: Engagement) => boolean = () => true): Participation {
  return {damageOrder: 6, modifyStat: (view, _move, modified) => (modified === stat && when(view) ? chained(numerator) : null)};
}

function softensSuperEffective(): Participation {
  return {foeModifyDamage: (_view, _move, landing) => (landing.typeMod > 0 ? chained(0xc00) : null)};
}

function atFullHealth(view: Engagement): boolean {
  const target = defending(view);
  return selfVitals(target).hp >= selfBuild(target).stats.hp;
}

const SHIELDED: Participation = {foeModifyDamage: view => (atFullHealth(view) ? chained(0x800) : null)};

const NEUTRAL = ['noability', 'naturalcure', 'levitate', 'regenerator', 'magnetpull', 'earlybird', 'frisk'];

const ACTS_ON_ENTRY: Participation = {unreviewed: ['start']};

function bringsWeather(id: string): Participation {
  return {startsWeather: () => id as ID};
}

function bringsTerrain(id: string): Participation {
  return {startsTerrain: () => id as ID};
}

const ELECTRIC_TERRAIN = 'electricterrain';

const UTILITY_UMBRELLA = 'utilityumbrella' as ID;

const ENGINE_BOOST = 5461;

function sunnyFor(view: Scope): boolean {
  const sky = weather(view)?.id;
  return sky !== undefined && SUN.includes(sky) && !holds(view, UTILITY_UMBRELLA);
}

const INTIMIDATED = ['scrappy', 'oblivious', 'owntempo', 'innerfocus'];

const intimidated: {[id: string]: Participation} = {};
for (const id of INTIMIDATED) intimidated[id] = {unreviewed: ['boost']};

export const UNSHAKEABLE: Participation = {blocksBoost: (view, _move, _stat, stages) => stages < 0 && !selfDirected(view)};

function guards(guarded: BoostID): Participation {
  return {blocksBoost: (view, _move, stat, stages) => stat === guarded && stages < 0 && !selfDirected(view)};
}

const CLEAR_SIGHTED: Participation = {...guards('accuracy'), ignoresEvasion: () => true};

const SEES_GHOSTS: Participation = {ignoresImmunity: (_view, move) => move.type === 'Normal' || move.type === 'Fighting'};

function RETALIATES(stat: 'atk' | 'spa'): Participation {
  return {answersBoost: (view, _move, _boosted, stages) => (stages < 0 && acrossSides(view) ? {[stat]: 2} : null)};
}

function absorbing(type: string, absorption: (view: Engagement) => Absorption): Participation {
  return {absorbs: (view, move) => (move.type === type ? absorption(view) : null)};
}

const STEELED: BasePowerHook = (_view, move) => (move.type === 'Steel' ? chained(0x1800) : null);

const KEEPS_AWAKE: BlocksStatusHook = (_view, _move, status) => status === SLEEP;

const SOOTHED: readonly string[] = ['attract', 'disable', 'encore', 'healblock', 'taunt', 'torment'];

const SOOTHES: BlocksVolatileHook = (_view, _move, volatile) => SOOTHED.includes(volatile);

const KEEPS_ITS_TYPE: readonly string[] = ['judgment', 'multiattack', 'naturalgift', 'revelationdance', 'technoblast', 'terrainpulse', 'weatherball'];

const NORMALIZE_KEEPS: readonly string[] = [...KEEPS_ITS_TYPE, 'hiddenpower', 'struggle'];

const TYPE_CHANGER_BOOST = 4915;

const TERA_BLAST = 'terablast';

function teraBlasting(view: Scope, move: Move): boolean {
  return move.id === TERA_BLAST && selfVitals(view).terastallized !== null;
}

export function typeChangedBy(move: Move): string | undefined {
  return (move as unknown as {readonly typeChangedBy?: string}).typeChangedBy;
}

function changing(id: string, into: (view: Scope, move: Move) => TypeName | null): Participation {
  return {
    changesType: into,
    damageOrder: 23,
    basePower: (_view, move) => (typeChangedBy(move) === id ? chained(TYPE_CHANGER_BOOST) : null),
  };
}

function ating(id: string, type: TypeName): Participation {
  return changing(id, (view, move) => (move.type === 'Normal' && !KEEPS_ITS_TYPE.includes(move.id) && !teraBlasting(view, move) ? type : null));
}

const DOUBLES_SIDE = 2;

function movesLast(view: Engagement): boolean {
  const {state} = view;
  if ((state.active?.pending.length ?? 0) > 0) return false;
  const outside = state.build.gameType === 'doubles' && ([0, 1] as const).some(side => sideVitals(state, side).active.length < DOUBLES_SIDE);
  if (outside) refuse(`Analytic asks whether anything still moves, and in doubles a Pokemon outside the projection might`);
  return true;
}

const GENDERLESS = 'N';

function rivalled(view: Engagement): Adjustment | null {
  const mine = selfBuild(attacking(view)).gender;
  const theirs = selfBuild(defending(view)).gender;
  if (mine === GENDERLESS || theirs === GENDERLESS) return null;
  return mine === theirs ? chained(0x1400) : chained(0xc00);
}

const BEST_STAT_ORDER: readonly BoostID[] = ['atk', 'def', 'spa', 'spd', 'spe'];

function bestStat(view: Scope): BoostID {
  const stats = selfBuild(view).stats;
  let best: BoostID = 'atk';
  for (const stat of BEST_STAT_ORDER) if (stats[stat as keyof typeof stats] > stats[best as keyof typeof stats]) best = stat;
  return best;
}

function partneredByCharge(view: Engagement): boolean {
  const {state, attacker} = view;
  return places(state).some(
    held => held.side === attacker.side && !samePlace(held, attacker) && !fainted(vitalsAt(state, held)) && plusOrMinus(scope(state, held))
  );
}

const CHARGED: Participation = {damageOrder: 5, modifyStat: (view, _move, stat) => (stat === 'spa' && partneredByCharge(view) ? chained(0x1800) : null)};

function veiled(view: Engagement): boolean {
  return !selfDirected(view) && selfVitals(defending(view)).types.includes('Grass');
}

const VEILS_DROPS: BlocksBoostHook = (view, _move, _stat, stages) => stages < 0 && veiled(view);

const VEILS_STATUS: BlocksStatusHook = view => veiled(view);

const DRAWN_AS_NORMAL: readonly string[] = ['randomNormal', 'adjacentFoe'];

function drawing(type: string): Participation {
  return {
    redirects: (_view, _user, move) =>
      move.type === type && move.flags['pledgecombo'] !== 1 ? {priority: 0, aim: DRAWN_AS_NORMAL.includes(move.target) ? 'normal' : move.target} : null,
  };
}

function quarterHeal(view: Engagement): Absorption {
  return {kind: 'heal', amount: selfBuild(defending(view)).stats.hp / 4};
}

function raising(boosts: BoostTable): () => Absorption {
  return () => ({kind: 'boost', boosts});
}

function flagBlocks(flag: string): Participation {
  return {blocksMove: (_view, move) => move.flags[flag as keyof Move['flags']] === 1};
}

export type Matchup = {
  readonly steps: number;
  readonly immune: boolean;
};

export function matchup(view: Engagement, move: Move): Matchup {
  const chart = view.state.build.gen.types.get(move.type);
  if (chart === undefined) refuse(`this generation has no type "${move.type}"`);
  const target = defending(view);
  let immune = move.type === 'Ground' && !grounded(target);
  let steps = 0;
  for (const type of selfVitals(target).types) {
    const value = chart.effectiveness[type];
    if (value === 0) immune = true;
    steps += value === 2 ? 1 : value === 0.5 ? -1 : 0;
  }
  return {steps, immune};
}

function outlastsWonderGuard(view: Engagement, move: Move): boolean {
  const {steps, immune} = matchup(view, move);
  if (steps <= 0) return false;
  if (immune) refuse(`a super-effective hit passes Wonder Guard only if the attacker ignores an immunity, which this does not model`);
  return true;
}

const BREAKS_ABILITIES: Participation = {breaksAbilities: () => true};

const neutral: {[id: string]: typeof INERT} = {};
for (const id of NEUTRAL) neutral[id] = INERT;

const BLOCKS_WEATHER = (source: ID): Participation => ({blocksResidual: (_view, cause) => cause === source});

export const ABILITIES: Table = {
  ...neutral,
  ...intimidated,
  scrappy: {unreviewed: ['boost'], ...SEES_GHOSTS},
  sandstream: bringsWeather('sandstorm'),
  drizzle: bringsWeather('raindance'),
  drought: bringsWeather('sunnyday'),
  electricsurge: bringsTerrain('electricterrain'),
  grassysurge: bringsTerrain('grassyterrain'),
  mistysurge: bringsTerrain('mistyterrain'),
  psychicsurge: bringsTerrain('psychicterrain'),
  hadronengine: {
    ...bringsTerrain(ELECTRIC_TERRAIN),
    damageOrder: 5,
    modifyStat: (view, _move, stat) => (stat === 'spa' && terrain(attacking(view))?.id === ELECTRIC_TERRAIN ? chained(ENGINE_BOOST) : null),
  },
  orichalcumpulse: {
    ...bringsWeather('sunnyday'),
    damageOrder: 5,
    modifyStat: (view, _move, stat) => (stat === 'atk' && sunnyFor(attacking(view)) ? chained(ENGINE_BOOST) : null),
  },
  protosynthesis: {unreviewed: ['start', 'end']},
  quarkdrive: {unreviewed: ['start', 'end']},
  airlock: {unreviewed: ['start', 'end']},
  cloudnine: {unreviewed: ['start', 'end']},
  anticipation: ACTS_ON_ENTRY,
  costar: ACTS_ON_ENTRY,
  curiousmedicine: ACTS_ON_ENTRY,
  dauntlessshield: ACTS_ON_ENTRY,
  download: ACTS_ON_ENTRY,
  intrepidsword: ACTS_ON_ENTRY,
  embodyaspectcornerstone: ACTS_ON_ENTRY,
  embodyaspecthearthflame: ACTS_ON_ENTRY,
  embodyaspectteal: ACTS_ON_ENTRY,
  embodyaspectwellspring: ACTS_ON_ENTRY,
  forewarn: ACTS_ON_ENTRY,
  hospitality: ACTS_ON_ENTRY,
  screencleaner: ACTS_ON_ENTRY,
  supersweetsyrup: ACTS_ON_ENTRY,
  intimidate: ACTS_ON_ENTRY,
  neutralizinggas: {unreviewed: ['end']},
  innerfocus: {unreviewed: ['boost'], blocksVolatile: (_view, _move, volatile) => volatile === FLINCH},
  owntempo: {unreviewed: ['boost'], blocksVolatile: (_view, _move, volatile) => volatile === CONFUSION, cures: curing(CONFUSION)},
  oblivious: {unreviewed: ['boost'], blocksMove: (_view, move) => OBLIVIOUS_TO.includes(move.id), cures: curing(ATTRACT, TAUNT)},
  clearbody: UNSHAKEABLE,
  whitesmoke: UNSHAKEABLE,
  fullmetalbody: UNSHAKEABLE,
  hypercutter: guards('atk'),
  bigpecks: guards('def'),
  keeneye: CLEAR_SIGHTED,
  illuminate: CLEAR_SIGHTED,
  mindseye: {...CLEAR_SIGHTED, ...SEES_GHOSTS},
  contrary: {changesBoost: (_view, _move, _stat, stages) => -stages},
  simple: {changesBoost: (_view, _move, _stat, stages) => stages * 2},
  defiant: RETALIATES('atk'),
  competitive: RETALIATES('spa'),
  protean: {unreviewed: [...HOOKS]},
  libero: {unreviewed: [...HOOKS]},
  waterabsorb: absorbing('Water', quarterHeal),
  voltabsorb: absorbing('Electric', quarterHeal),
  eartheater: absorbing('Ground', quarterHeal),
  motordrive: absorbing('Electric', raising({spe: 1})),
  lightningrod: {...absorbing('Electric', raising({spa: 1})), ...drawing('Electric')},
  stormdrain: {...absorbing('Water', raising({spa: 1})), ...drawing('Water')},
  sapsipper: absorbing('Grass', raising({atk: 1})),
  battery: {damageOrder: 22, basePower: () => null, allyBasePower: (_view, move) => (move.category === 'Special' ? chained(5325) : null)},
  powerspot: {damageOrder: 22, basePower: () => null, allyBasePower: () => chained(5325)},
  steelyspirit: {damageOrder: 22, basePower: STEELED, allyBasePower: STEELED},
  sweetveil: {blocksStatus: KEEPS_AWAKE, allyBlocksStatus: KEEPS_AWAKE},
  aromaveil: {blocksVolatile: SOOTHES, allyBlocksVolatile: SOOTHES},
  flowergift: {modifyStat: () => null, unreviewed: ['start']},
  receiver: {inheritsAbility: true},
  powerofalchemy: {inheritsAbility: true},
  opportunist: {copiesBoosts: true, residual: () => null, answersBoost: () => null, unreviewed: ['end']},
  parentalbond: {bondsHits: true},
  swordofruin: {ruins: 'def'},
  beadsofruin: {ruins: 'spd'},
  tabletsofruin: {ruins: 'atk'},
  vesselofruin: {ruins: 'spa'},
  aerilate: ating('aerilate', 'Flying'),
  dragonize: ating('dragonize', 'Dragon'),
  galvanize: ating('galvanize', 'Electric'),
  pixilate: ating('pixilate', 'Fairy'),
  refrigerate: ating('refrigerate', 'Ice'),
  normalize: changing('normalize', (view, move) => (!NORMALIZE_KEEPS.includes(move.id) && !teraBlasting(view, move) ? 'Normal' : null)),
  megasol: {claimsWeather: true, weatherModifyDamage: (view, move, landing, damage) => CONDITIONS.sunnyday?.weatherModifyDamage?.(view, move, landing, damage) ?? null},
  plus: CHARGED,
  minus: CHARGED,
  symbiosis: {givesItem: () => true},
  flowerveil: {blocksBoost: VEILS_DROPS, allyBlocksBoost: VEILS_DROPS, blocksStatus: VEILS_STATUS, allyBlocksStatus: VEILS_STATUS},
  wellbakedbody: absorbing('Fire', raising({def: 2})),
  flashfire: {...absorbing('Fire', () => ({kind: 'volatile', id: FLASH_FIRE})), unreviewed: ['end']},
  bulletproof: flagBlocks('bullet'),
  soundproof: flagBlocks('sound'),
  goodasgold: {blocksMove: (_view, move) => move.category === 'Status'},
  telepathy: {blocksMove: (view, move) => !acrossSides(view) && move.category !== 'Status'},
  wonderguard: {blocksMove: (view, move) => move.category !== 'Status' && !outlastsWonderGuard(view, move)},
  infiltrator: {unreviewed: ['damage', 'status']},
  serenegrace: {scalesSecondary: () => 2},
  synchronize: {reflectsStatus: (_view, status) => status !== SLEEP && status !== FREEZE},
  healer: {unreviewed: ['residual']},
  chlorophyll: {speed: inWeather(SUN)},
  swiftswim: {speed: inWeather(RAIN)},
  sandrush: {speed: inWeather(SAND), ...BLOCKS_WEATHER(SANDSTORM)},
  slushrush: {speed: inWeather(SNOW)},
  surgesurfer: {speed: view => (terrain(view)?.id === ('electricterrain' as ID) ? chained(0x2000) : null)},
  quickfeet: {speed: view => (selfVitals(view).status !== null ? chained(0x1800) : null)},
  galewings: {
    priority: (view, move, priority) => (move.type === 'Flying' && selfVitals(view).hp === selfBuild(view).stats.hp ? priority + 1 : priority),
  },
  triage: {priority: (_view, move, priority) => (move.flags['heal'] ? priority + 3 : priority)},
  stall: {fractionalPriority: () => ({value: -0.1, chance: ALWAYS})},
  stench: {addsSecondary: (_view, move) => (move.category === 'Status' ? null : {chance: 10, volatileStatus: FLINCH})},
  moldbreaker: BREAKS_ABILITIES,
  teravolt: BREAKS_ABILITIES,
  turboblaze: BREAKS_ABILITIES,
  myceliummight: {
    breaksAbilities: (_view, move) => move.category === 'Status',
    fractionalOrder: -1,
    fractionalPriority: (_view, move) => (move.category === 'Status' ? {value: -0.1, chance: ALWAYS} : null),
  },
  quickdraw: {
    fractionalOrder: -1,
    fractionalPriority: (_view, move) => (move.category === 'Status' ? null : {value: 0.1, chance: [3, 10]}),
  },
  prankster: {
    priority: (_view, move, priority) => (move.category === 'Status' ? priority + 1 : priority),
    turnsAway: (view, move) =>
      move.category === 'Status' && acrossSides(view) && typeBlocks(view.state.build.gen.num, PRANKSTER, selfVitals(defending(view)).types),
  },
  compoundeyes: {accuracyOrder: -1, sourceAccuracy: () => chained(0x14cd)},
  hustle: {
    accuracyOrder: -1,
    sourceAccuracy: (_view, move) => (move.category === 'Physical' ? chained(0xccd) : null),
    damageOrder: 5,
    modifyStat: (_view, _move, stat, value) => (stat === 'atk' ? fixed(modify(value, 3, 2)) : null),
  },
  victorystar: {accuracyOrder: -1, sourceAccuracy: () => chained(0x119a), allyAccuracy: () => chained(0x119a)},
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
  multiscale: SHIELDED,
  shadowshield: SHIELDED,
  megalauncher: flagged('pulse', 19, 0x1800),
  strongjaw: flagged('bite', 19, 0x1800),
  sharpness: flagged('slicing', 19, 0x1800),
  toughclaws: flagged('contact', 21, 0x14cd),
  punkrock: {
    ...flagged('sound', 7, 0x14cd),
    foeModifyDamage: (_view, move) => (move.flags['sound'] ? chained(0x800) : null),
  },
  reckless: {damageOrder: 23, basePower: (_view, move) => (move.recoil !== undefined || move.hasCrashDamage ? chained(0x1333) : null)},
  flareboost: {
    damageOrder: 19,
    basePower: (view, move) => (selfVitals(attacking(view)).status?.id === BURN && move.category === 'Special' ? chained(0x1800) : null),
  },
  toxicboost: {
    damageOrder: 19,
    basePower: (view, move) =>
      POISONED.includes(selfVitals(attacking(view)).status?.id ?? ('' as ID)) && move.category === 'Physical' ? chained(0x1800) : null,
  },
  sandforce: {
    damageOrder: 21,
    basePower: (view, move) =>
      weather(attacking(view))?.id === SANDSTORM && ['Rock', 'Ground', 'Steel'].includes(move.type) ? chained(0x14cd) : null,
    ...BLOCKS_WEATHER(SANDSTORM),
  },
  rockypayload: typed('Rock', 0x1800),
  steelworker: typed('Steel', 0x1800),
  dragonsmaw: typed('Dragon', 0x1800),
  transistor: typed('Electric', 0x14cd),
  purepower: {damageOrder: 5, modifyStat: (_v, _m, stat) => (stat === 'atk' ? chained(0x2000) : null)},
  defeatist: {
    damageOrder: 5,
    modifyStat: (view, _move, stat) => {
      const attacker = attacking(view);
      return (stat === 'atk' || stat === 'spa') && selfVitals(attacker).hp * 2 <= selfBuild(attacker).stats.hp ? chained(0x800) : null;
    },
  },
  furcoat: toughened('def', 0x2000),
  marvelscale: toughened('def', 0x1800, view => selfVitals(defending(view)).status !== null),
  grasspelt: toughened('def', 0x1800, view => terrain(defending(view))?.id === ('grassyterrain' as ID)),
  tintedlens: {modifyDamage: (_view, _move, landing) => (landing.typeMod < 0 ? chained(0x2000) : null)},
  sniper: {modifyDamage: (_view, _move, landing) => (landing.crit ? chained(0x1800) : null)},
  neuroforce: {modifyDamage: (_view, _move, landing) => (landing.typeMod > 0 ? chained(0x1400) : null)},
  filter: softensSuperEffective(),
  solidrock: softensSuperEffective(),
  prismarmor: softensSuperEffective(),
  fluffy: {
    foeModifyDamage: (_view, move) => {
      const burns = move.type === 'Fire';
      const soft = makesContact(move);
      if (burns === soft) return null;
      return burns ? chained(0x2000) : chained(0x800);
    },
  },
  icescales: {foeModifyDamage: (_view, move) => (move.category === 'Special' ? chained(0x800) : null)},
  waterbubble: {
    damageOrder: 25,
    basePower: (_view, move) => (move.type === 'Water' ? chained(0x2000) : null),
    foeModifyDamage: (_view, move) => (move.type === 'Fire' ? chained(0x800) : null),
    ...immuneTo(BURN),
  },
  immunity: immuneTo(POISON, TOXIC),
  pastelveil: {...immuneTo(POISON, TOXIC), allyBlocksStatus: (_view, _move, status) => status === POISON || status === TOXIC, unreviewed: ['start']},
  insomnia: immuneTo(SLEEP),
  vitalspirit: immuneTo(SLEEP),
  limber: immuneTo(PARALYSIS),
  waterveil: immuneTo(BURN),
  magmaarmor: immuneTo(FREEZE),
  leafguard: {blocksStatus: view => SUN.includes(weather(defending(view))?.id ?? ('' as ID))},
  icebody: {
    weathered: (view, active) => (SNOW.includes(active) ? heals(selfBuild(view).stats.hp / 16) : null),
    ...BLOCKS_WEATHER(HAIL),
  },
  raindish: {weathered: (view, active) => (RAIN.includes(active) ? heals(selfBuild(view).stats.hp / 16) : null)},
  dryskin: {
    ...absorbing('Water', quarterHeal),
    damageOrder: 17,
    foeBasePower: (_view, move) => (move.type === 'Fire' ? chained(0x1400) : null),
    weathered: (view, active) => {
      if (RAIN.includes(active)) return heals(selfBuild(view).stats.hp / 8);
      return SUN.includes(active) ? damages(selfBuild(view).stats.hp / 8) : null;
    },
  },
  solarpower: {
    damageOrder: 5,
    modifyStat: (view, _move, stat) => (stat === 'spa' && SUN.includes(weather(attacking(view))?.id ?? ('' as ID)) ? chained(0x1800) : null),
    weathered: (view, active) => (SUN.includes(active) ? damages(selfBuild(view).stats.hp / 8) : null),
  },
  poisonheal: {
    convertsResidual: (view, source) => (POISONED.includes(source) ? selfBuild(view).stats.hp / 8 : null),
    damageTaken: () => null,
    blocksBacklash: () => false,
  },
  hydration: {residual: view => (selfVitals(view).status !== null && RAIN.includes(weather(view)?.id ?? ('' as ID)) ? CURE : null)},
  speedboost: {residual: view => (selfVitals(view).activeTurns > 0 ? raises({spe: 1}) : null)},
  purifyingsalt: {
    blocksStatus: () => true,
    damageOrder: 6,
    foeModifyStat: (_view, move, stat) => ((stat === 'atk' || stat === 'spa') && move.type === 'Ghost' ? chained(0x800) : null),
  },
  friendguard: {foeModifyDamage: () => null, allyFoeModifyDamage: () => chained(0xc00)},
  adaptability: {modifySTAB: (view, move, stab) => (selfVitals(attacking(view)).types.includes(move.type) ? (stab === 2 ? 2.25 : 2) : null)},
  roughskin: {damagingHitOrder: 1, damagingHit: barbed(8)},
  ironbarbs: {damagingHitOrder: 1, damagingHit: barbed(8)},
  aftermath: {
    damagingHitOrder: 1,
    damagingHit: (view, move) =>
      makesContact(move) && selfVitals(defending(view)).hp === 0 ? {kind: 'hurt', amount: selfBuild(attacking(view)).stats.hp / 4} : null,
  },
  shielddust: {shieldsSecondary: () => true},
  pickpocket: {stealsWhenHit: (view, move) => makesContact(move) && !selfDirected(view)},
  magician: {stealsOnHit: (_view, move) => move.category !== 'Status' && move.id !== FLING},
  snowwarning: {startsWeather: view => (view.state.build.gen.num >= 9 ? 'snowscape' : 'hail') as ID},
  moxie: {knocksOut: () => ({atk: 1})},
  unnerve: {forbidsEating: () => true, unreviewed: ['start', 'end']},
  beastboost: {knocksOut: view => ({[bestStat(view)]: 1})},
  analytic: {damageOrder: 21, basePower: view => (movesLast(view) ? chained(5325) : null)},
  rivalry: {damageOrder: 24, basePower: view => rivalled(view)},
  stakeout: {
    damageOrder: 5,
    modifyStat: (view, _move, stat) => ((stat === 'atk' || stat === 'spa') && selfVitals(defending(view)).activeTurns === 0 ? chained(0x2000) : null),
  },
  chillingneigh: {knocksOut: () => ({atk: 1})},
  grimneigh: {knocksOut: () => ({spa: 1})},
  asoneglastrier: {forbidsEating: () => true, knocksOut: () => ({atk: 1}), unreviewed: ['start', 'end']},
  asonespectrier: {forbidsEating: () => true, knocksOut: () => ({spa: 1}), unreviewed: ['start', 'end']},
  gluttony: {unreviewed: ['start']},
  unseenfist: {
    piercesProtect: (view, move) => (makesContact(move) ? (playsChampions(view.state.build.gen) ? CHAMPIONS_UNSEEN_FIST : 'whole') : null),
  },
  piercingdrill: {piercesProtect: (_view, move) => (makesContact(move) ? 'quarter' : null)},
  poisontouch: {
    sourceDamagingHit: (view, move) =>
      makesContact(move) && !hasAbility(defending(view), SHIELD_DUST) ? {kind: 'inflict', afflictions: [{status: POISON, chance: THIRTY}]} : null,
  },
  static: contactStatus({status: PARALYSIS, chance: THIRTY}),
  flamebody: contactStatus({status: BURN, chance: THIRTY}),
  poisonpoint: contactStatus({status: POISON, chance: THIRTY}),
  effectspore: {
    damagingHit: (view, move) =>
      makesContact(move) && !typeBlocks(view.state.build.gen.num, POWDER, selfVitals(attacking(view)).types)
        ? {
            kind: 'inflict',
            afflictions: [
              {status: SLEEP, chance: [11, 100]},
              {status: PARALYSIS, chance: [10, 100]},
              {status: POISON, chance: [9, 100]},
            ],
          }
        : null,
  },
  justified: retaliatesWith({atk: 1}, typedAs('Dark')),
  stamina: retaliatesWith({def: 1}, () => true),
  weakarmor: retaliatesWith({def: -1, spe: 2}, move => move.category === 'Physical'),
  watercompaction: retaliatesWith({def: 2}, typedAs('Water')),
  steamengine: retaliatesWith({spe: 6}, typedAs('Water', 'Fire')),
  thermalexchange: {...retaliatesWith({atk: 1}, typedAs('Fire')), ...immuneTo(BURN)},
  gooey: SLOWS_ON_CONTACT,
  tanglinghair: SLOWS_ON_CONTACT,
  cottondown: {damagingHit: () => ({kind: 'foeBoost', boosts: {spe: -1}})},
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
