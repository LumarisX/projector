import type {ID} from '@pkmn/data';
import {buildAt, counter, fainted, getCondition, maxhp, places, vitalsAt, type ConditionState, type Participant} from '../state';
import {refuse} from '../refuse';
import {modify} from './arithmetic';
import {
  ALWAYS,
  NEVER,
  afterwards,
  chained,
  governedBy,
  damages,
  fixed,
  heals,
  type Arrival,
  type Chance,
  type ConditionFields,
  type Interference,
  type Opening,
  type Participation,
  type Residue,
  type Table,
} from './hooks';
import {
  acrossSides,
  attacking,
  defending,
  grounded,
  hasAbility,
  ignoringAbility,
  itemIgnored,
  ownConditions,
  selfBuild,
  selfDirected,
  selfVitals,
  skyOver,
  skyOverTarget,
  skyOverUser,
  weatherSuppressed,
  powderProof,
  scope,
  wields,
  type Engagement,
  type Scope,
} from './scope';
import {CONFUSION, FREEZE, HAIL, POISON, SANDSTORM, SLEEP, TOXIC, typeBlocks} from './status';
import {knobsOf} from './layers';

const WEAKENED_BY_GRASS: readonly string[] = ['earthquake', 'bulldoze', 'magnitude'];

const SPREAD_AIMS: readonly string[] = ['allAdjacent', 'allAdjacentFoes'];

const OFFENSIVE_STATS: readonly string[] = ['atk', 'spa'];

const PARADOX_BOOST = 5325;

function paradoxBest(view: Scope, id: ID): unknown {
  if (ignoringAbility(view)) return null;
  return getCondition(selfVitals(view).volatiles, id)?.state['bestStat'] ?? null;
}

function paradoxical(id: ID): Participation {
  return {
    damageOrder: 5,
    modifyStat: (view, _move, stat) => {
      const holder = OFFENSIVE_STATS.includes(stat) ? attacking(view) : defending(view);
      return paradoxBest(holder, id) === stat ? chained(PARADOX_BOOST) : null;
    },
    speed: view => (paradoxBest(view, id) === 'spe' ? chained(0x1800) : null),
  };
}
const HELPING_HAND = 'helpinghand' as ID;

const CHARGE = 'charge' as ID;

const HELPED = 1.5;

function helped(view: Engagement): number {
  return counter(getCondition(selfVitals(attacking(view)).volatiles, HELPING_HAND), 'multiplier') ?? HELPED;
}

const REFLECT = 'reflect' as ID;

const LIGHT_SCREEN = 'lightscreen' as ID;

const HYDRO_STEAM = 'hydrosteam' as ID;

const DOUBLES_SCREEN = 0xaac;

function screened(view: {readonly state: Scope['state']}) {
  return chained(view.state.build.gameType === 'doubles' ? DOUBLES_SCREEN : 0x800);
}

function SCREEN(category: 'Physical' | 'Special'): Participation {
  return {foeModifyDamage: (view, move, landing) => (move.category === category && !landing.crit && !move.infiltrates ? screened(view) : null)};
}

const QUICK_FEET = 'quickfeet' as ID;

const FLASH_FIRE = 'flashfire' as ID;

const EARLY_BIRD = 'earlybird' as ID;

const SELF_HIT: Chance = [33, 100];

const CONFUSION_POWER = 40;

const PARALYSIS: Participation = {
  speedOrder: -101,
  speed: view => (hasAbility(view, QUICK_FEET) ? null : afterwards(speed => Math.floor((speed * 50) / 100))),
  prevents: view => ({stops: knobsOf(view.state).fullParalysis}),
};

function countdown(view: Scope, entry: ConditionState | null | undefined, what: string): number {
  const time = counter(entry, 'time');
  if (time === undefined) refuse(`"${what}" on ${selfBuild(view).species.name} carries no turn count to read`);
  return time;
}

const ASLEEP: Participation = {
  prevents: (view, move) => {
    const left = countdown(view, selfVitals(view).status, 'slp') - (hasAbility(view, EARLY_BIRD) ? 2 : 1);
    if (left <= 0) return {stops: NEVER, ends: true};
    return {stops: move.sleepUsable === true ? NEVER : ALWAYS, state: {time: left}};
  },
};

const POLAR_FLARE = 'polarflare' as ID;

function thawing(view: Scope, staysFrozen: Chance): Interference {
  const left = countdown(view, selfVitals(view).status, 'frz') - 1;
  if (left <= 0) return {stops: NEVER, ends: true};
  return {stops: staysFrozen, ends: true, state: {time: left}};
}

const FROZEN: Participation = {
  prevents: (view, move) => {
    if (move.flags['defrost'] === 1) return {stops: NEVER, ends: true};
    const freeze = knobsOf(view.state).freeze;
    return freeze.kind === 'countdown' ? thawing(view, freeze.staysFrozen) : {stops: freeze.staysFrozen, ends: true};
  },
  damagingHit: (_view, move) => (move.type === 'Fire' && move.category !== 'Status' && move.id !== POLAR_FLARE ? {kind: 'cure'} : null),
};

const CONFUSED: Participation = {
  prevents: view => {
    const left = countdown(view, getCondition(selfVitals(view).volatiles, CONFUSION), 'confusion') - 1;
    if (left <= 0) return {stops: NEVER, ends: true};
    return {stops: SELF_HIT, state: {time: left}, hurts: CONFUSION_POWER};
  },
};

const MAX_TOXIC_STAGE = 15;

function chip(share: number): Participation {
  return {residual: view => damages(maxhp(selfBuild(view)) / share)};
}

function weatherChip(source: ID, share: number): Participation {
  return {
    upkeep: view => {
      const vitals = selfVitals(view);
      if (weatherSuppressed(view.state)) return null;
      return typeBlocks(knobsOf(view.state), source, vitals.types) ? null : damages(maxhp(selfBuild(view)) / share);
    },
  };
}

function stung(view: Scope): Residue {
  const stage = Math.min(MAX_TOXIC_STAGE, (counter(selfVitals(view).status, 'stage') ?? 0) + 1);
  return damages(Math.max(1, Math.floor(maxhp(selfBuild(view)) / 16)) * stage, {stage});
}

const CHOICE_LOCK = 'choicelock' as ID;

const ME_FIRST = 'mefirst' as ID;

function tauntedOut(move: {readonly category: string; readonly id: ID}): boolean {
  return move.category === 'Status' && move.id !== ME_FIRST;
}

function lockedOut(view: Scope, wanted: string): boolean {
  const held = selfVitals(view).item;
  const name = selfBuild(view).species.name;
  if (held === null || view.state.build.gen.items.get(held.id)?.isChoice !== true) {
    refuse(`${name} carries a choice lock without a choice item, which the sim drops before ${name} next moves, and this does not model`);
  }
  const locked = getCondition(selfVitals(view).volatiles, CHOICE_LOCK)?.state['move'];
  if (typeof locked !== 'string') refuse(`${name} carries a choice lock that names no move`);
  if (!selfBuild(view).moves.some(slot => slot.move.id === locked)) {
    refuse(`${name} is locked into "${locked}", which it does not know, and the sim drops such a lock, which this does not model`);
  }
  return wanted !== locked && !itemIgnored(view);
}

const DISABLE = 'disable' as ID;

function disabledMove(view: Scope): ID {
  const named = getCondition(selfVitals(view).volatiles, DISABLE)?.state['move'];
  if (typeof named !== 'string') refuse(`${selfBuild(view).species.name} carries a disable that names no move`);
  return named as ID;
}

function disabling(view: Scope, opened: ConditionFields, opening: Opening): ConditionFields | null {
  const vitals = selfVitals(view);
  const last = vitals.lastMove;
  if (last === null) return null;
  const slot = selfBuild(view).moves.findIndex(held => held.move.id === last);
  if (slot >= 0 && vitals.pp[slot] === 0) return null;
  const spent = opening.stillToMove || opening.moving ? 1 : 0;
  return {...opened, duration: Number(opened['duration']) - spent, move: last};
}

const ATTRACT = 'attract' as ID;

function placeKey(place: Participant): string {
  return `${place.side}:${place.position}`;
}

function smitten(view: Scope, opened: ConditionFields, opening: Opening): ConditionFields | null {
  const own = selfBuild(view).gender;
  const theirs = buildAt(view.state, opening.source).gender;
  if (!((own === 'M' && theirs === 'F') || (own === 'F' && theirs === 'M'))) return null;
  return {...opened, source: placeKey(opening.source)};
}

function attractedBy(view: Scope): Participant {
  const named = getCondition(selfVitals(view).volatiles, ATTRACT)?.state['source'];
  const found = places(view.state).find(place => placeKey(place) === named);
  if (found === undefined) refuse(`${selfBuild(view).species.name} is infatuated with no Pokemon on the field`);
  return found;
}

const HEAVY_DUTY_BOOTS = 'heavydutyboots' as ID;

function booted(view: Scope): boolean {
  return wields(view, HEAVY_DUTY_BOOTS);
}

function rockSteps(view: Scope): number {
  const chart = view.state.build.gen.types.get('Rock');
  if (chart === undefined) refuse(`this generation has no Rock type for Stealth Rock to hit with`);
  const steps = selfVitals(view).types.reduce((sum, type) => {
    const value = chart.effectiveness[type];
    return sum + (value === 2 ? 1 : value === 0.5 ? -1 : 0);
  }, 0);
  return Math.max(-6, Math.min(6, steps));
}

const SPIKES_ID = 'spikes' as ID;

const TOXIC_SPIKES_ID = 'toxicspikes' as ID;

const SPIKES: readonly number[] = [0, 3, 4, 6];

function layersOf(view: Scope, id: ID): number {
  const layers = counter(getCondition(ownConditions(view), id), 'layers');
  if (layers === undefined) refuse(`the side condition "${id}" names no layers, which it always has once set`);
  return layers;
}

function toxicSpikes(view: Scope): Arrival | null {
  if (!grounded(view)) return null;
  const types = selfVitals(view).types;
  if (types.includes('Poison')) return {kind: 'absorbed'};
  if (types.includes('Steel') || booted(view)) return null;
  return {kind: 'poison', status: (layersOf(view, TOXIC_SPIKES_ID) >= 2 ? TOXIC : POISON) as ID};
}

const neutral: {[id: string]: Participation} = {
  trickroom: governedBy('turn/speed'),
  stealthrock: {entering: view => (booted(view) ? null : {kind: 'damage', amount: (maxhp(selfBuild(view)) * 2 ** rockSteps(view)) / 8})},
  spikes: {entering: view => (!grounded(view) || booted(view) ? null : {kind: 'damage', amount: (SPIKES[layersOf(view, SPIKES_ID)] ?? 0) * maxhp(selfBuild(view)) / 24})},
  toxicspikes: {entering: toxicSpikes},
  stickyweb: {entering: view => (!grounded(view) || booted(view) ? null : {kind: 'lowered', boosts: {spe: -1}})},
  gastroacid: governedBy('mechanics/scope'),
  stall: governedBy('turn/protect'),
  allyswitch: governedBy('turn/allyswitch'),
  commanding: {pins: true, anchors: 'fails'},
  commanded: {pins: true, anchors: 'fails'},
};

export const CONDITIONS: Table = {
  ...neutral,
  mist: {blocksBoost: (view, move, _stat, stages) => stages < 0 && !selfDirected(view) && !(move?.infiltrates ?? false)},
  brn: chip(16),
  psn: chip(8),
  tox: {residual: stung, resetsOnEntry: ['stage']},
  par: PARALYSIS,
  frz: FROZEN,
  slp: ASLEEP,
  confusion: CONFUSED,
  flinch: {prevents: () => ({stops: ALWAYS, flinches: true})},
  followme: {redirects: (view, user, move) => (user.side !== view.self.side ? {priority: 1, aim: move.target} : null)},
  ragepowder: {
    redirects: (view, user, move) =>
      user.side !== view.self.side && !powderProof(scope(view.state, user))
        ? {priority: 1, aim: move.target}
        : null,
  },
  helpinghand: {damageOrder: 10, basePower: view => chained(Math.trunc(helped(view) * 4096))},
  protosynthesis: paradoxical('protosynthesis' as ID),
  quarkdrive: paradoxical('quarkdrive' as ID),
  taunt: {
    disables: (_view, move) => tauntedOut(move),
    prevents: (_view, move) => (tauntedOut(move) ? {stops: ALWAYS} : null),
    opens: (view, opened, opening) =>
      selfVitals(view).activeTurns > 0 && !opening.stillToMove ? {...opened, duration: Number(opened['duration']) + 1} : opened,
  },
  disable: {
    disables: (view, move) => move.id === disabledMove(view),
    prevents: (view, move) => (move.id === disabledMove(view) ? {stops: ALWAYS} : null),
    opens: disabling,
  },
  perishsong: {faintsAtEnd: true},
  zenmode: governedBy('mechanics/abilities'),
  attract: {
    prevents: () => ({stops: [1, 2]}),
    opens: smitten,
    cures: (view, held) => held === ATTRACT && fainted(vitalsAt(view.state, attractedBy(view))),
  },
  choicelock: {disables: (view, move) => lockedOut(view, move.id)},
  tailwind: {speed: () => chained(0x2000)},
  gravity: {
    accuracy: () => chained(0x1ab8),
    disables: (_view, move) => move.flags['gravity'] === 1,
    prevents: (_view, move) => (move.flags['gravity'] === 1 ? {stops: ALWAYS} : null),
  },
  sunnyday: {
    weatherModifyDamage: (view, move) => {
      if (move.id === HYDRO_STEAM && skyOverUser(attacking(view)) === 'sunnyday') return chained(0x1800);
      if (skyOverTarget(view) !== 'sunnyday') return null;
      return move.type === 'Fire' ? chained(0x1800) : move.type === 'Water' ? chained(0x800) : null;
    },
    blocksStatus: (view, _move, status) => status === FREEZE && skyOver(defending(view)) === 'sunnyday',
    upkeep: () => null,
  },
  safeguard: {
    blocksStatus: (view, move) => !(move?.infiltrates ?? false) && !selfDirected(view),
    blocksVolatile: (view, move, volatile) => volatile === CONFUSION && !move.infiltrates && !selfDirected(view),
  },
  raindance: {
    weatherModifyDamage: (view, move) => {
      if (skyOverTarget(view) !== 'raindance') return null;
      return move.type === 'Water' ? chained(0x1800) : move.type === 'Fire' ? chained(0x800) : null;
    },
    upkeep: () => null,
  },
  desolateland: {
    weatherModifyDamage: (view, move) => (move.type === 'Fire' && skyOverTarget(view) === 'desolateland' ? chained(0x1800) : null),
    blocksStatus: (view, _move, status) => status === FREEZE && skyOver(defending(view)) === 'desolateland',
    forbidsMove: (_view, move) => move.type === 'Water' && move.category !== 'Status',
    upkeep: () => null,
  },
  primordialsea: {
    weatherModifyDamage: (view, move) => (move.type === 'Water' && skyOverTarget(view) === 'primordialsea' ? chained(0x1800) : null),
    forbidsMove: (_view, move) => move.type === 'Fire' && move.category !== 'Status',
    upkeep: () => null,
  },
  deltastream: {sheltersFlying: true, upkeep: () => null},
  truant: governedBy('turn/start'),
  unburden: {speed: view => (selfVitals(view).item === null && !ignoringAbility(view) ? chained(0x2000) : null)},
  sandstorm: {
    damageOrder: 10,
    modifyStat: (view, _move, stat, value) =>
      stat === 'spd' && skyOverUser(attacking(view)) === SANDSTORM && selfVitals(defending(view)).types.includes('Rock') ? fixed(modify(value, 3, 2)) : null,
    ...weatherChip(SANDSTORM, 16),
  },
  snowscape: {
    damageOrder: 10,
    modifyStat: (view, _move, stat, value) =>
      stat === 'def' && skyOverUser(attacking(view)) === 'snowscape' && selfVitals(defending(view)).types.includes('Ice') ? fixed(modify(value, 3, 2)) : null,
    upkeep: () => null,
  },
  hail: weatherChip(HAIL, 16),
  magicroom: governedBy('mechanics/scope'),
  wonderroom: governedBy('mechanics/scope'),
  electricterrain: {
    damageOrder: 6,
    basePower: (view, move) => (move.type === 'Electric' && grounded(attacking(view)) ? chained(0x14cd) : null),
    blocksStatus: (view, _move, status) => status === SLEEP && grounded(defending(view)),
  },
  substitute: {intercepts: true},
  protect: {shields: (_view, move) => move.flags['protect'] === 1},
  wideguard: {shields: (_view, move) => move.flags['protect'] === 1 && SPREAD_AIMS.includes(move.target)},
  quickguard: {shields: (_view, move, priority) => move.flags['protect'] === 1 && priority > 0},  psychicterrain: {
    blocksMove: (view, move, priority) => acrossSides(view) && priority > 0 && move.target !== 'self' && grounded(defending(view)),
    damageOrder: 6,
    basePower: (view, move) => (move.type === 'Psychic' && grounded(attacking(view)) ? chained(0x14cd) : null),
  },
  mistyterrain: {
    damageOrder: 6,
    basePower: (view, move) => (move.type === 'Dragon' && grounded(defending(view)) ? chained(0x800) : null),
    blocksStatus: view => grounded(defending(view)),
    blocksVolatile: (view, _move, volatile) => volatile === CONFUSION && grounded(defending(view)),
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
      return screened(view);
    },
  },
  flashfire: {
    damageOrder: 5,
    modifyStat: (view, move, stat) =>
      (stat === 'atk' || stat === 'spa') && move.type === 'Fire' && hasAbility(attacking(view), FLASH_FIRE) ? chained(0x1800) : null,
  },
  charge: {
    damageOrder: 9,
    basePower: (_view, move) => (move.type === 'Electric' ? chained(0x2000) : null),
    expires: (_view, move) => move.type === 'Electric' && move.id !== CHARGE,
  },
  focusenergy: {critRatio: (_view, _move, ratio) => ratio + 2},
  laserfocus: {critRatio: () => 5},
  luckychant: {blocksCrit: () => true},
};
