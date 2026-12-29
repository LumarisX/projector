import {toID} from '@pkmn/data';
import type {BattleSpec, ConditionSpec, FieldSpec, PokemonSpec, SideSpec} from '../spec';
import {CONTROL_MOD, CONTROL_SPECIES, controlGen} from './control';
import {capGen, futureGen, gen, pastGen} from './dex';

const NEUTRAL = 'Natural Cure';

const ALTERNATE = 'Regenerator';

export type Coverage = {
  readonly spec?: BattleSpec;
  readonly mod?: string;
  readonly inert?: string;
  readonly refuses?: string;
  readonly mismatch?: string;
  readonly awaits?: string;
  readonly paired?: string;
};

type Member = Partial<PokemonSpec>;

function omit<T extends object>(value: T, key: string): T {
  const copy = {...(value as {[name: string]: unknown})};
  delete copy[key];
  return copy as T;
}

function idOf(condition: ConditionSpec): string {
  return toID(typeof condition === 'string' ? condition : condition.id);
}

function strippedMember(member: PokemonSpec, kind: string, id: string): PokemonSpec {
  let left = member;
  if (kind === 'ability' && left.ability !== undefined && toID(left.ability) === id) {
    left = {...left, ability: id === toID(NEUTRAL) ? ALTERNATE : NEUTRAL};
  }
  if (kind === 'item' && left.item !== undefined && toID(left.item) === id) left = omit(left, 'item');
  if (kind === 'condition') {
    if (left.status !== undefined && idOf(left.status) === id) left = omit(left, 'status');
    if (left.volatiles !== undefined) {
      const kept = left.volatiles.filter(volatile => idOf(volatile) !== id);
      if (kept.length !== left.volatiles.length) left = {...left, volatiles: kept};
    }
  }
  return left;
}

function strippedSide(side: SideSpec, kind: string, id: string): SideSpec {
  const team = (Array.isArray(side.team) ? side.team : [side.team as PokemonSpec]).map(member => strippedMember(member, kind, id));
  let left: SideSpec = {...side, team};
  if (kind === 'condition' && left.conditions !== undefined) {
    const kept = left.conditions.filter(condition => idOf(condition) !== id);
    if (kept.length !== left.conditions.length) left = {...left, conditions: kept};
  }
  return left;
}

function strippedField(field: FieldSpec, id: string): FieldSpec {
  let left = field;
  if (left.weather !== undefined && idOf(left.weather) === id) left = omit(left, 'weather');
  if (left.terrain !== undefined && idOf(left.terrain) === id) left = omit(left, 'terrain');
  if (left.pseudoWeather !== undefined) {
    const kept = left.pseudoWeather.filter(condition => idOf(condition) !== id);
    if (kept.length !== left.pseudoWeather.length) left = {...left, pseudoWeather: kept};
  }
  return left;
}

export function without(spec: BattleSpec, kind: string, id: string): BattleSpec {
  const left: BattleSpec = {...spec, p1: strippedSide(spec.p1, kind, id), p2: strippedSide(spec.p2, kind, id)};
  if (kind !== 'condition' || spec.field === undefined) return left;
  return {...left, field: strippedField(spec.field, id)};
}

const FAST = 'Dragapult';

const SLOW = 'Blissey';

const MID = 'Clefable';

function side(species: string, action: string, member: Member = {}, conditions?: readonly ConditionSpec[]): SideSpec {
  const team: PokemonSpec = {species, ability: NEUTRAL, ...member};
  return conditions === undefined ? {team, action} : {team, action, conditions};
}

function battle(p1: SideSpec, p2: SideSpec, field?: FieldSpec): BattleSpec {
  return field === undefined ? {gen, p1, p2} : {gen, p1, p2, field};
}

function attacks(move: string, attacker: Member = {}, target: Member = {}, field?: FieldSpec): BattleSpec {
  return battle(side(FAST, move, attacker), side(SLOW, 'Splash', target), field);
}

function attacked(move: string, target: Member = {}, attacker: Member = {}, field?: FieldSpec): BattleSpec {
  return battle(side(FAST, move, attacker), side(SLOW, 'Splash', target), field);
}

function race(holder: Member, rival: string, field?: FieldSpec, conditions?: readonly ConditionSpec[]): BattleSpec {
  return battle(side(SLOW, 'Tackle', holder, conditions), side(rival, 'Tackle', {hp: 1}), field);
}

function jumps(move: string, holder: Member): BattleSpec {
  return battle(side(SLOW, move, holder), side(MID, 'Tackle', {hp: 1}));
}

function lags(holder: Member): BattleSpec {
  return battle(side(MID, 'Tackle', holder), side(SLOW, 'Tackle', {hp: 1}));
}


const DISABLED = 'could not have chosen';

function embodiedAsGasEnds(species: string, ability: string, teraType: string): BattleSpec {
  return battle(side(species, 'Tackle', {ability, teraType, terastallized: true}), {
    team: [
      {species: 'Weezing-Galar', ability: 'Neutralizing Gas', hp: 1},
      {species: MID, ability: NEUTRAL, moves: ['Splash']},
    ],
    action: 'Splash',
  });
}

const PARADOX_PAIRED =
  'reads its weather or terrain and Booster Energy, and the oracle fires those before it applies boosts, so it is compared in src/test/paradox.test.ts rather than scattered';

function knocksOutWith(ability: string, move = 'Tackle'): BattleSpec {
  return battle(side(FAST, move, {ability}), {
    team: [
      {species: SLOW, ability: NEUTRAL, hp: 1},
      {species: MID, ability: NEUTRAL, moves: ['Splash']},
    ],
    action: 'Splash',
  });
}

function swapsInto(entering: string, holder: string): BattleSpec {
  return battle(side(FAST, 'Skill Swap', {ability: entering}), side(SLOW, 'Splash', {ability: holder}));
}

function handedOver(entering: string, field: FieldSpec): BattleSpec {
  return battle(side(FAST, 'Skill Swap', {ability: entering}), side(SLOW, 'Splash'), field);
}

function alliedSwap(entering: string, partner: Member): BattleSpec {
  return {
    gen,
    gameType: 'doubles',
    p1: {
      team: [
        {species: FAST, ability: entering},
        {species: MID, ability: NEUTRAL},
      ],
      active: [0, 1],
      action: [{move: 'Skill Swap', target: {side: 1, position: 0}}, 'Splash'],
    },
    p2: {
      team: [
        {species: SLOW, ability: NEUTRAL},
        {species: 'Snorlax', ability: NEUTRAL, ...partner},
      ],
      active: [0, 1],
      action: ['Splash', 'Splash'],
    },
  };
}

function switchesIn(incoming: Member, conditions?: readonly ConditionSpec[], outgoing: Member = {}): BattleSpec {
  const p1: SideSpec = {
    team: [
      {species: SLOW, ability: NEUTRAL, moves: ['Splash'], ...outgoing},
      {species: MID, ability: NEUTRAL, moves: ['Splash'], ...incoming},
    ],
    action: {switch: 1},
  };
  return battle(conditions === undefined ? p1 : {...p1, conditions}, side(FAST, 'Tackle'));
}

function trappedBy(species: string, ability: string, trapped: string): BattleSpec {
  return battle(
    {
      team: [
        {species: trapped, ability: NEUTRAL, moves: ['Splash']},
        {species: MID, ability: NEUTRAL, moves: ['Splash']},
      ],
      action: {switch: 1},
    },
    side(species, 'Splash', {ability})
  );
}

function hurtToHalf(ability: string): BattleSpec {
  return {
    gen,
    p1: {team: {species: 'Garchomp', ability: 'Rough Skin', moves: ['Tackle']}, action: 'Tackle'},
    p2: {
      team: [
        {species: 'Garchomp', ability, hp: 200, moves: ['Splash']},
        {species: 'Blissey', ability: 'Natural Cure', moves: ['Splash']},
      ],
      action: 'Splash',
    },
  };
}

function drawnAway(move: string, holder: string, drawer: Member, drawerAction = 'Splash'): BattleSpec {
  return {
    gen,
    gameType: 'doubles',
    p1: {
      team: [
        {species: FAST, ability: holder},
        {species: MID, ability: NEUTRAL},
      ],
      active: [0, 1],
      action: [{move, target: {side: 1, position: 1}}, 'Splash'],
    },
    p2: {
      team: [
        {species: SLOW, ability: NEUTRAL, ...drawer},
        {species: 'Snorlax', ability: NEUTRAL},
      ],
      active: [0, 1],
      action: [drawerAction, 'Splash'],
    },
  };
}

const ABILITY_SCENARIOS: {readonly [id: string]: Coverage} = {
  adaptability: {spec: attacks('Dragon Claw', {ability: 'Adaptability'})},
  aftermath: {spec: attacked('Tackle', {ability: 'Aftermath', hp: 1})},
  battlearmor: {spec: attacked('Tackle', {ability: 'Battle Armor'})},
  battery: {spec: attacks('Surf', {ability: 'Battery'}), inert: "boosts only its partner's moves, which src/test/allies.test.ts compares"},
  powerspot: {spec: attacks('Tackle', {ability: 'Power Spot'}), inert: "boosts only its partner's moves, which src/test/allies.test.ts compares"},
  steelyspirit: {spec: attacks('Flash Cannon', {ability: 'Steely Spirit'})},
  sweetveil: {spec: attacked('Spore', {ability: 'Sweet Veil'})},
  aromaveil: {spec: attacked('Taunt', {ability: 'Aroma Veil'})},
  flowergift: {
    spec: attacks('Tackle', {ability: 'Flower Gift'}, {}, {weather: 'sunnyday'}),
    inert: 'does anything only for a Cherrim, which src/test/formes.test.ts compares in a generation with past species',
  },
  flowerveil: {spec: attacked('Growl', {species: 'Rillaboom', ability: 'Flower Veil'})},
  plus: {spec: attacks('Surf', {ability: 'Plus'}), inert: 'needs a partner with Plus or Minus, which src/test/allies.test.ts compares'},
  minus: {spec: attacks('Surf', {ability: 'Minus'}), inert: 'needs a partner with Plus or Minus, which src/test/allies.test.ts compares'},
  symbiosis: {spec: attacks('Tackle', {ability: 'Symbiosis'}), inert: 'gives its item only to a partner, which src/test/allies.test.ts compares'},
  bigpecks: {spec: attacked('Leer', {ability: 'Big Pecks'})},
  blaze: {spec: attacks('Flamethrower', {ability: 'Blaze', hp: 30})},
  chlorophyll: {spec: race({ability: 'Chlorophyll'}, MID, {weather: 'sunnyday'})},
  clearbody: {spec: attacked('Growl', {ability: 'Clear Body'})},
  competitive: {spec: attacked('Growl', {ability: 'Competitive'})},
  compoundeyes: {spec: attacks('Megahorn', {ability: 'Compound Eyes'})},
  contrary: {spec: attacked('Growl', {ability: 'Contrary'})},
  defiant: {spec: attacked('Growl', {ability: 'Defiant'})},
  earlybird: {spec: attacks('Tackle', {ability: 'Early Bird', status: {id: 'slp', state: {time: 2, startTime: 3}}})},
  flamebody: {spec: attacked('Tackle', {ability: 'Flame Body'})},
  flashfire: {spec: attacked('Flamethrower', {ability: 'Flash Fire'})},
  friendguard: {spec: attacked('Tackle', {ability: 'Friend Guard'}), inert: 'reduces damage to an ally, and singles has none'},
  fullmetalbody: {spec: attacked('Growl', {ability: 'Full Metal Body'})},
  galewings: {spec: jumps('Wing Attack', {ability: 'Gale Wings'})},
  guts: {spec: attacks('Tackle', {ability: 'Guts', status: 'brn'})},
  healer: {spec: attacks('Tackle', {ability: 'Healer'}), inert: 'cures only a partner, which src/test/residuals.test.ts compares'},
  hugepower: {spec: attacks('Tackle', {ability: 'Huge Power'})},
  hustle: {spec: attacks('Tackle', {ability: 'Hustle'})},
  hypercutter: {spec: attacked('Growl', {ability: 'Hyper Cutter'})},
  illuminate: {spec: attacks('Megahorn', {ability: 'Illuminate'}, {boosts: {evasion: 2}})},
  immunity: {spec: attacked('Poison Jab', {ability: 'Immunity'})},
  infiltrator: {spec: battle(side(FAST, 'Tackle', {ability: 'Infiltrator'}), side(SLOW, 'Splash', {}, ['reflect']))},
  innerfocus: {spec: swapsInto('Intimidate', 'Inner Focus')},
  insomnia: {spec: attacked('Spore', {ability: 'Insomnia'})},
  intimidate: {spec: battle(side(FAST, 'Skill Swap', {ability: 'Intimidate'}), side(SLOW, 'Splash', {boosts: {atk: -1}}))},
  ironbarbs: {spec: attacked('Tackle', {ability: 'Iron Barbs'})},
  keeneye: {spec: attacked('Sand Attack', {ability: 'Keen Eye'})},
  ironfist: {spec: attacks('Mach Punch', {ability: 'Iron Fist'})},
  levitate: {spec: attacked('Earthquake', {ability: 'Levitate'})},
  libero: {spec: attacks('Tackle', {ability: 'Libero'})},
  limber: {spec: attacked('Body Slam', {ability: 'Limber'})},
  magicguard: {spec: attacks('Tackle', {ability: 'Magic Guard', status: 'brn'})},
  magnetpull: {spec: trappedBy('Magnezone', 'Magnet Pull', 'Metagross'), refuses: 'is trapped, so it could not have chosen to switch'},
  merciless: {spec: attacks('Tackle', {ability: 'Merciless'}, {status: 'psn'})},
  mindseye: {spec: attacked('Sand Attack', {ability: "Mind's Eye"})},
  moxie: {spec: knocksOutWith('Moxie')},
  beastboost: {spec: knocksOutWith('Beast Boost')},
  eelevate: {spec: {...knocksOutWith('Eelevate'), gen: futureGen}},
  analytic: {spec: battle(side(SLOW, 'Dragon Claw', {ability: 'Analytic'}), side(FAST, 'Splash'))},
  rivalry: {spec: attacks('Tackle', {ability: 'Rivalry', gender: 'M'}, {gender: 'F'})},
  stakeout: {
    spec: battle(side(FAST, 'Tackle', {ability: 'Stakeout'}), {
      team: [
        {species: SLOW, ability: NEUTRAL, moves: ['Splash']},
        {species: MID, ability: NEUTRAL, moves: ['Splash']},
      ],
      action: {switch: 1},
    }),
  },
  chillingneigh: {spec: knocksOutWith('Chilling Neigh')},
  grimneigh: {spec: knocksOutWith('Grim Neigh')},
  asoneglastrier: {spec: knocksOutWith('As One (Glastrier)')},
  asonespectrier: {spec: knocksOutWith('As One (Spectrier)')},
  multiscale: {spec: attacked('Dragon Claw', {ability: 'Multiscale'}, {hp: 100})},
  naturalcure: {spec: switchesIn({}, undefined, {ability: 'Natural Cure', status: 'brn'})},
  noability: {
    spec: {gen: controlGen, p1: side(CONTROL_SPECIES, 'Tackle', {ability: 'No Ability'}), p2: side(SLOW, 'Splash')},
    mod: CONTROL_MOD,
    inert: 'the absence of an ability cannot change an answer',
  },
  noguard: {spec: attacks('Megahorn', {ability: 'No Guard'})},
  oblivious: {spec: attacked('Taunt', {ability: 'Oblivious'})},
  opportunist: {spec: battle(side(FAST, 'Splash', {ability: 'Opportunist'}), side(SLOW, 'Swords Dance'))},
  receiver: {spec: attacks('Tackle', {ability: 'Receiver'}), inert: "takes a fainted partner's ability, which src/test/abilitychange.test.ts compares"},
  powerofalchemy: {
    spec: attacks('Tackle', {ability: 'Power of Alchemy'}),
    inert: "takes a fainted partner's ability, which src/test/abilitychange.test.ts compares",
  },
  overgrow: {spec: attacks('Leaf Blade', {ability: 'Overgrow', hp: 30})},
  owntempo: {spec: attacked('Confuse Ray', {ability: 'Own Tempo'})},
  prankster: {spec: jumps('Growl', {ability: 'Prankster'})},
  pressure: {spec: attacked('Tackle', {ability: 'Pressure'})},
  protean: {spec: attacks('Tackle', {ability: 'Protean'})},
  quickdraw: {spec: jumps('Tackle', {ability: 'Quick Draw'})},
  quickfeet: {spec: race({ability: 'Quick Feet', status: 'par'}, MID)},
  regenerator: {spec: switchesIn({}, undefined, {ability: 'Regenerator', hp: 300})},
  rockhead: {spec: attacks('Double-Edge', {ability: 'Rock Head'})},
  roughskin: {spec: attacked('Tackle', {ability: 'Rough Skin'})},
  sandrush: {spec: race({ability: 'Sand Rush'}, MID, {weather: 'sandstorm'})},
  sandstream: {spec: handedOver('Sand Stream', {weather: 'sunnyday'})},
  drizzle: {spec: handedOver('Drizzle', {weather: 'sunnyday'})},
  electricsurge: {spec: handedOver('Electric Surge', {terrain: 'grassyterrain'})},
  grassysurge: {spec: handedOver('Grassy Surge', {terrain: 'electricterrain'})},
  mistysurge: {spec: handedOver('Misty Surge', {terrain: 'electricterrain'})},
  psychicsurge: {spec: handedOver('Psychic Surge', {terrain: 'electricterrain'})},
  anticipation: {spec: swapsInto('Anticipation', NEUTRAL), inert: 'only tells its holder something on entry'},
  costar: {spec: alliedSwap('Costar', {boosts: {atk: 2}, volatiles: ['focusenergy']})},
  curiousmedicine: {spec: alliedSwap('Curious Medicine', {boosts: {atk: 2}})},
  dauntlessshield: {spec: battle(side(FAST, 'Skill Swap', {ability: 'Dauntless Shield', boosts: {def: 1}}), side(SLOW, 'Splash'))},
  download: {spec: battle(side(FAST, 'Skill Swap', {ability: 'Download', boosts: {atk: 1}}), side(SLOW, 'Splash'))},
  intrepidsword: {spec: battle(side(FAST, 'Skill Swap', {ability: 'Intrepid Sword', boosts: {atk: 1}}), side(SLOW, 'Splash'))},
  embodyaspectcornerstone: {spec: embodiedAsGasEnds('Ogerpon-Cornerstone-Tera', 'Embody Aspect (Cornerstone)', 'Rock')},
  embodyaspecthearthflame: {spec: embodiedAsGasEnds('Ogerpon-Hearthflame-Tera', 'Embody Aspect (Hearthflame)', 'Fire')},
  embodyaspectteal: {spec: embodiedAsGasEnds('Ogerpon-Teal-Tera', 'Embody Aspect (Teal)', 'Grass')},
  embodyaspectwellspring: {spec: embodiedAsGasEnds('Ogerpon-Wellspring-Tera', 'Embody Aspect (Wellspring)', 'Water')},
  forewarn: {spec: swapsInto('Forewarn', NEUTRAL), inert: 'only tells its holder something on entry'},
  hospitality: {spec: alliedSwap('Hospitality', {hp: 200})},
  screencleaner: {spec: battle(side(FAST, 'Skill Swap', {ability: 'Screen Cleaner'}), side(SLOW, 'Splash', {}, ['reflect']))},
  supersweetsyrup: {spec: battle(side(FAST, 'Skill Swap', {ability: 'Supersweet Syrup'}), side(SLOW, 'Splash', {boosts: {evasion: -1}}))},
  airlock: {spec: attacks('Flamethrower', {ability: 'Air Lock'}, {}, {weather: 'sunnyday'})},
  protosynthesis: {
    spec: attacks('Moonblast', {species: 'Flutter Mane', ability: 'Protosynthesis'}, {}, {weather: 'sunnyday'}),
    paired: PARADOX_PAIRED,
  },
  quarkdrive: {
    spec: attacks('Ice Beam', {species: 'Iron Bundle', ability: 'Quark Drive', boosts: {spe: -1}}, {}, {terrain: 'electricterrain'}),
    paired: PARADOX_PAIRED,
  },
  cloudnine: {spec: attacks('Tackle', {ability: 'Cloud Nine'}, {}, {weather: 'sandstorm'})},
  hadronengine: {spec: attacks('Thunderbolt', {ability: 'Hadron Engine'}, {}, {terrain: 'electricterrain'})},
  orichalcumpulse: {spec: attacks('Tackle', {ability: 'Orichalcum Pulse'}, {}, {weather: 'sunnyday'})},
  drought: {spec: handedOver('Drought', {weather: 'raindance'})},
  sandveil: {spec: attacked('Megahorn', {ability: 'Sand Veil'}, {}, {weather: 'sandstorm'})},
  scrappy: {spec: swapsInto('Intimidate', 'Scrappy')},
  serenegrace: {spec: attacks('Body Slam', {ability: 'Serene Grace'})},
  sheerforce: {spec: attacks('Poison Jab', {ability: 'Sheer Force'})},
  shellarmor: {spec: attacked('Tackle', {ability: 'Shell Armor'})},
  simple: {spec: attacked('Growl', {ability: 'Simple'})},
  skilllink: {awaits: 'a five-hit move enumerates 32^5 leaves, past the oracle budget; hits.test.ts compares the declared spread instead'},
  slushrush: {spec: race({ability: 'Slush Rush'}, MID, {weather: 'snowscape'})},
  snowcloak: {spec: attacked('Megahorn', {ability: 'Snow Cloak'}, {}, {weather: 'snowscape'})},
  stall: {spec: lags({ability: 'Stall'})},
  static: {spec: attacked('Tackle', {ability: 'Static'})},
  sturdy: {spec: attacked('Dragon Claw', {ability: 'Sturdy'}, {boosts: {atk: 6}, hp: 100})},
  superluck: {spec: attacks('Tackle', {ability: 'Super Luck'})},
  surgesurfer: {spec: race({ability: 'Surge Surfer'}, MID, {terrain: 'electricterrain'})},
  swarm: {spec: attacks('X-Scissor', {ability: 'Swarm', hp: 30})},
  swiftswim: {spec: race({ability: 'Swift Swim'}, MID, {weather: 'raindance'})},
  synchronize: {spec: attacked('Thunder Wave', {ability: 'Synchronize'})},
  tangledfeet: {
    spec: battle(side(SLOW, 'Tackle', {ability: 'Tangled Feet', volatiles: [{id: 'confusion', state: {time: 3}}]}), side(MID, 'Megahorn')),
  },
  technician: {spec: attacks('Tackle', {ability: 'Technician'})},
  thickfat: {spec: attacked('Ice Shard', {ability: 'Thick Fat'})},
  torrent: {spec: attacks('Surf', {ability: 'Torrent', hp: 30})},
  triage: {spec: jumps('Giga Drain', {ability: 'Triage'})},
  unaware: {spec: attacked('Tackle', {ability: 'Unaware'}, {boosts: {atk: 2}})},
  unseenfist: {spec: battle(side(FAST, 'Tackle', {ability: 'Unseen Fist'}), side(SLOW, 'Protect'))},
  piercingdrill: {spec: {gen: futureGen, p1: side(FAST, 'Tackle', {ability: 'Piercing Drill'}), p2: side(SLOW, 'Protect')}},
  parentalbond: {spec: attacks('Tackle', {ability: 'Parental Bond'})},
  swordofruin: {spec: attacks('Tackle', {ability: 'Sword of Ruin'})},
  beadsofruin: {spec: attacks('Surf', {ability: 'Beads of Ruin'})},
  tabletsofruin: {spec: attacked('Tackle', {ability: 'Tablets of Ruin'})},
  vesselofruin: {spec: attacked('Surf', {ability: 'Vessel of Ruin'})},
  aerilate: {spec: attacks('Tackle', {ability: 'Aerilate'})},
  galvanize: {spec: attacks('Tackle', {ability: 'Galvanize'})},
  pixilate: {spec: attacks('Tackle', {ability: 'Pixilate'})},
  refrigerate: {spec: attacks('Tackle', {ability: 'Refrigerate'})},
  normalize: {spec: attacks('Dragon Claw', {ability: 'Normalize'})},
  dragonize: {spec: {gen: futureGen, p1: side(FAST, 'Tackle', {ability: 'Dragonize'}), p2: side(SLOW, 'Splash')}},
  megasol: {spec: {gen: futureGen, p1: side(FAST, 'Flamethrower', {ability: 'Mega Sol'}), p2: side(SLOW, 'Splash'), field: {weather: 'raindance'}}},
  victorystar: {spec: attacks('Megahorn', {ability: 'Victory Star'})},
  voltabsorb: {spec: attacked('Thunderbolt', {ability: 'Volt Absorb', hp: 100})},
  waterabsorb: {spec: attacked('Surf', {ability: 'Water Absorb', hp: 100})},
  eartheater: {spec: attacked('Earthquake', {ability: 'Earth Eater', hp: 100})},
  motordrive: {spec: attacked('Thunderbolt', {ability: 'Motor Drive'})},
  lightningrod: {spec: attacked('Thunderbolt', {ability: 'Lightning Rod'})},
  stormdrain: {spec: attacked('Surf', {ability: 'Storm Drain'})},
  sapsipper: {spec: attacked('Leaf Blade', {ability: 'Sap Sipper'})},
  wellbakedbody: {spec: attacked('Flamethrower', {ability: 'Well-Baked Body'})},
  bulletproof: {spec: attacked('Seed Bomb', {ability: 'Bulletproof'})},
  soundproof: {spec: attacked('Hyper Voice', {ability: 'Soundproof'})},
  goodasgold: {spec: attacked('Growl', {ability: 'Good as Gold'})},
  wonderguard: {spec: attacked('Tackle', {ability: 'Wonder Guard'})},
  telepathy: {spec: attacked('Tackle', {ability: 'Telepathy'}), inert: 'turns away only an ally, and singles has none'},
  pastelveil: {spec: attacked('Poison Jab', {ability: 'Pastel Veil'})},
  vitalspirit: {spec: attacked('Spore', {ability: 'Vital Spirit'})},
  waterveil: {spec: attacked('Flamethrower', {ability: 'Water Veil'})},
  magmaarmor: {spec: attacked('Ice Beam', {ability: 'Magma Armor'})},
  leafguard: {spec: attacked('Will-O-Wisp', {ability: 'Leaf Guard'}, {}, {weather: 'sunnyday'})},
  purifyingsalt: {spec: battle(side(FAST, 'Shadow Ball'), side(MID, 'Splash', {ability: 'Purifying Salt'}))},
  poisonpoint: {spec: attacked('Tackle', {ability: 'Poison Point'})},
  poisontouch: {spec: attacks('Tackle', {ability: 'Poison Touch'})},
  shielddust: {spec: attacked('Poison Jab', {ability: 'Shield Dust'})},
  unnerve: {spec: attacks('Tackle', {ability: 'Unnerve'}, {item: 'Sitrus Berry', hp: 360})},
  gluttony: {
    spec: attacked('Tackle', {ability: 'Gluttony', item: 'Sitrus Berry', hp: 360}),
    inert: 'hastens only the berries eaten at a quarter, and none of those is supported',
  },
  pickpocket: {spec: attacked('Tackle', {ability: 'Pickpocket'}, {item: 'Leftovers', hp: 100})},
  magician: {spec: attacks('Tackle', {ability: 'Magician'}, {item: 'Leftovers', hp: 300})},
  frisk: {spec: attacks('Tackle', {ability: 'Frisk'}, {item: 'Leftovers'}), inert: "reveals the foe's item on entry, which changes nothing"},
  snowwarning: {spec: handedOver('Snow Warning', {weather: 'sunnyday'})},
  stench: {spec: attacks('Tackle', {ability: 'Stench'})},
  moldbreaker: {spec: attacks('Dragon Claw', {ability: 'Mold Breaker'}, {ability: 'Multiscale'})},
  teravolt: {spec: attacks('Dragon Claw', {ability: 'Teravolt'}, {ability: 'Multiscale'})},
  turboblaze: {spec: attacks('Dragon Claw', {ability: 'Turboblaze'}, {ability: 'Multiscale'})},
  myceliummight: {spec: battle(side(MID, 'Thunder Wave', {ability: 'Mycelium Might'}), side(SLOW, 'Thunder Wave'))},
  neutralizinggas: {spec: attacks('Tackle', {ability: 'Guts', status: 'brn'}, {ability: 'Neutralizing Gas'})},
  icebody: {spec: attacked('Tackle', {ability: 'Ice Body', hp: 400}, {}, {weather: 'snowscape'})},
  raindish: {spec: attacked('Tackle', {ability: 'Rain Dish', hp: 400}, {}, {weather: 'raindance'})},
  dryskin: {spec: attacked('Surf', {ability: 'Dry Skin', hp: 100})},
  solarpower: {spec: attacks('Flamethrower', {ability: 'Solar Power'}, {}, {weather: 'sunnyday'})},
  poisonheal: {spec: attacked('Tackle', {ability: 'Poison Heal', status: 'psn', hp: 400})},
  hydration: {spec: attacked('Tackle', {ability: 'Hydration', status: 'brn'}, {}, {weather: 'raindance'})},
  speedboost: {spec: attacked('Tackle', {ability: 'Speed Boost'})},
  shedskin: {spec: attacked('Tackle', {ability: 'Shed Skin', status: 'brn'})},
  baddreams: {spec: attacks('Tackle', {ability: 'Bad Dreams'}, {status: {id: 'slp', state: {time: 2, startTime: 3}}})},
  moody: {spec: attacked('Tackle', {ability: 'Moody'})},
  harvest: {spec: attacked('Tackle', {ability: 'Harvest', item: 'Sitrus Berry', hp: 360})},
  pickup: {spec: attacks('Tackle', {ability: 'Pickup'}, {item: 'Sitrus Berry', hp: 360})},
  cudchew: {spec: attacked('Tackle', {ability: 'Cud Chew', item: 'Sitrus Berry', hp: 360})},
  cheekpouch: {spec: attacked('Tackle', {ability: 'Cheek Pouch', item: 'Sitrus Berry', hp: 360})},
  liquidooze: {spec: attacked('Giga Drain', {ability: 'Liquid Ooze'}, {hp: 200})},
  toxicchain: {spec: attacks('Tackle', {ability: 'Toxic Chain'})},
  sandspit: {spec: attacked('Tackle', {ability: 'Sand Spit'})},
  seedsower: {spec: attacked('Tackle', {ability: 'Seed Sower', hp: 400})},
  toxicdebris: {spec: attacked('Tackle', {ability: 'Toxic Debris'})},
  mummy: {spec: attacked('Tackle', {ability: 'Mummy'}, {ability: 'Speed Boost'})},
  lingeringaroma: {spec: attacked('Tackle', {ability: 'Lingering Aroma'}, {ability: 'Speed Boost'})},
  wanderingspirit: {spec: attacked('Tackle', {ability: 'Wandering Spirit'}, {ability: 'Speed Boost'})},
  rattled: {spec: attacked('Crunch', {ability: 'Rattled'})},
  cursedbody: {spec: attacked('Tackle', {ability: 'Cursed Body'})},
  perishbody: {spec: attacked('Tackle', {ability: 'Perish Body'})},
  cutecharm: {spec: attacked('Tackle', {ability: 'Cute Charm'}, {gender: 'M'})},
  disguise: {spec: attacked('Earthquake', {species: 'Mimikyu', ability: 'Disguise'})},
  iceface: {spec: attacked('Earthquake', {species: 'Eiscue', ability: 'Ice Face'})},
  gulpmissile: {spec: attacked('Shadow Ball', {species: 'Cramorant-Gulping', ability: 'Gulp Missile'})},
  heatproof: {spec: attacked('Flamethrower', {ability: 'Heatproof'})},
  overcoat: {spec: attacked('Spore', {ability: 'Overcoat'})},
  windrider: {spec: attacked('Icy Wind', {ability: 'Wind Rider'})},
  damp: {spec: attacked('Tackle', {species: 'Snorlax', ability: 'Aftermath', hp: 1}, {ability: 'Damp'})},
  darkaura: {spec: attacked('Crunch', {}, {ability: 'Dark Aura'})},
  fairyaura: {spec: attacked('Moonblast', {}, {ability: 'Fairy Aura'})},
  aurabreak: {spec: attacked('Crunch', {ability: 'Aura Break'}, {ability: 'Dark Aura'})},
  angerpoint: {spec: attacked('Stone Edge', {species: 'Snorlax', ability: 'Anger Point'})},
  berserk: {spec: attacked('Dragon Claw', {species: 'Snorlax', ability: 'Berserk', hp: 260})},
  angershell: {spec: attacked('Dragon Claw', {species: 'Snorlax', ability: 'Anger Shell', hp: 260})},
  ripen: {spec: attacked('Dragon Claw', {species: 'Snorlax', ability: 'Ripen', item: 'Sitrus Berry', hp: 300})},
  magicbounce: {spec: attacked('Toxic', {ability: 'Magic Bounce'})},
  rebound: {
    spec: {...attacked('Toxic', {ability: 'Rebound'}), gen: capGen},
    inert: 'bounces only on the turn its holder came in, and nothing comes in within a turn',
  },
  mountaineer: {
    spec: {...attacked('Rock Slide', {ability: 'Mountaineer'}), gen: capGen},
    inert: 'turns Rock moves and Stealth Rock aside only on the turn its holder came in, and nothing comes in within a turn',
  },
  illusion: {
    spec: battle(side(FAST, 'Tackle'), {
      team: [
        {species: 'Zoroark', ability: 'Illusion'},
        {species: MID, ability: NEUTRAL, moves: ['Splash']},
      ],
      action: 'Splash',
    }),
    inert: 'its disguise changes only what the foe is shown, and Transform, which is refused',
  },
  gorillatactics: {spec: attacks('Earthquake', {species: 'Garchomp', ability: 'Gorilla Tactics'})},
  slowstart: {spec: attacks('Tackle', {species: 'Regigigas', ability: 'Slow Start'})},
  supremeoverlord: {spec: attacks('Iron Head', {species: 'Kingambit', ability: 'Supreme Overlord', abilityState: {fallen: 3}})},
  schooling: {spec: {...attacks('Tackle', {}, {species: 'Wishiwashi', ability: 'Schooling', hp: 65}), gen: pastGen}},
  shieldsdown: {spec: attacked('Toxic', {species: 'Minior', ability: 'Shields Down'})},
  zenmode: {spec: {...attacks('Splash', {}, {species: 'Darmanitan', ability: 'Zen Mode', hp: 150}), gen: pastGen}},
  powerconstruct: {spec: {...attacked('Dragon Claw', {species: 'Zygarde', ability: 'Power Construct', hp: 200}), gen: pastGen}},
  hungerswitch: {spec: attacks('Tackle', {species: 'Morpeko', ability: 'Hunger Switch'})},
  forecast: {spec: {...attacks('Sunny Day', {species: 'Castform', ability: 'Forecast'}), gen: pastGen}},
  stancechange: {spec: {...attacks('Shadow Ball', {species: 'Aegislash', ability: 'Stance Change'}), gen: pastGen}},
  zerotohero: {spec: switchesIn({}, undefined, {species: 'Palafin', ability: 'Zero to Hero'})},
  terashift: {spec: attacked('Tackle', {species: 'Terapagos-Terastal', ability: 'Tera Shift'}), inert: 'acts as its holder enters, and nothing enters within a turn'},
  battlebond: {awaits: 'a knockout that rewards needs a second Pokemon on the bench; src/test/abilitystate.test.ts checks it'},
  guarddog: {spec: battle(side(FAST, 'Skill Swap', {ability: 'Guard Dog', boosts: {atk: 1}}), side(SLOW, 'Splash', {ability: 'Intimidate'}))},
  mirrorarmor: {spec: attacked('Growl', {ability: 'Mirror Armor'})},
  soulheart: {spec: knocksOutWith('Soul-Heart')},
  liquidvoice: {spec: attacks('Hyper Voice', {species: 'Primarina', ability: 'Liquid Voice'})},
  comatose: {spec: attacked('Spore', {ability: 'Comatose'})},
  poisonpuppeteer: {spec: attacks('Toxic', {species: 'Pecharunt', ability: 'Poison Puppeteer'})},
  desolateland: {spec: attacked('Tackle', {species: 'Groudon', ability: 'Desolate Land', hp: 1}, {}, {weather: 'desolateland'})},
  primordialsea: {spec: attacked('Tackle', {species: 'Kyogre', ability: 'Primordial Sea', hp: 1}, {}, {weather: 'primordialsea'})},
  deltastream: {spec: attacked('Tackle', {species: 'Rayquaza', ability: 'Delta Stream', hp: 1}, {}, {weather: 'deltastream'})},
  truant: {spec: attacks('Tackle', {species: 'Slaking', ability: 'Truant', volatiles: ['truant']})},
  unburden: {spec: battle(side(FAST, 'Close Combat'), side(SLOW, 'Gyro Ball', {ability: 'Unburden', item: 'Focus Sash'}))},
  klutz: {spec: attacks('Tackle', {ability: 'Klutz', item: 'Life Orb'})},
  mimicry: {spec: {...attacked('Thunderbolt', {species: 'Stunfisk-Galar', ability: 'Mimicry'}, {}, {terrain: 'electricterrain'}), gen: pastGen}},
  trace: {spec: battle(side(FAST, 'Worry Seed', {ability: 'Trace'}), side(SLOW, 'Spore', {ability: 'Trace'}))},
  commander: {
    spec: attacks('Tackle', {species: 'Tatsugiri', ability: 'Commander'}),
    inert: 'commands only an allied Dondozo; src/test/abilities.test.ts compares a commanding pair',
  },
  innardsout: {spec: attacked('Tackle', {ability: 'Innards Out', hp: 100})},
  electromorphosis: {spec: attacked('Tackle', {ability: 'Electromorphosis'})},
  windpower: {spec: attacked('Icy Wind', {ability: 'Wind Power'})},
  effectspore: {spec: attacked('Tackle', {ability: 'Effect Spore'})},
  justified: {spec: attacked('Crunch', {ability: 'Justified'})},
  stamina: {spec: attacked('Tackle', {ability: 'Stamina'})},
  weakarmor: {spec: attacked('Tackle', {ability: 'Weak Armor'})},
  watercompaction: {spec: attacked('Surf', {ability: 'Water Compaction'})},
  steamengine: {spec: attacked('Surf', {ability: 'Steam Engine'})},
  thermalexchange: {spec: attacked('Flamethrower', {ability: 'Thermal Exchange'})},
  gooey: {spec: attacked('Tackle', {ability: 'Gooey'})},
  tanglinghair: {spec: attacked('Tackle', {ability: 'Tangling Hair'})},
  cottondown: {spec: attacked('Surf', {ability: 'Cotton Down'})},
  waterbubble: {spec: attacks('Surf', {ability: 'Water Bubble'})},
  whitesmoke: {spec: attacked('Growl', {ability: 'White Smoke'})},
  wonderskin: {spec: attacked('Growl', {ability: 'Wonder Skin'})},
  defeatist: {spec: attacks('Tackle', {ability: 'Defeatist', hp: 30})},
  dragonsmaw: {spec: attacks('Dragon Claw', {ability: "Dragon's Maw"})},
  firemane: {spec: {...attacks('Flamethrower', {ability: 'Fire Mane'}), gen: futureGen}},
  filter: {spec: attacked('Aura Sphere', {ability: 'Filter'})},
  flareboost: {spec: attacks('Flamethrower', {ability: 'Flare Boost', status: 'brn'})},
  fluffy: {spec: attacked('Tackle', {ability: 'Fluffy'})},
  furcoat: {spec: attacked('Tackle', {ability: 'Fur Coat'})},
  grasspelt: {spec: attacked('Tackle', {ability: 'Grass Pelt'}, {}, {terrain: 'grassyterrain'})},
  icescales: {spec: attacked('Surf', {ability: 'Ice Scales'})},
  marvelscale: {spec: attacked('Tackle', {ability: 'Marvel Scale', status: 'psn'})},
  megalauncher: {spec: attacks('Aura Sphere', {ability: 'Mega Launcher'})},
  neuroforce: {spec: attacks('Aura Sphere', {ability: 'Neuroforce'})},
  prismarmor: {spec: attacked('Aura Sphere', {ability: 'Prism Armor'})},
  punkrock: {spec: attacks('Hyper Voice', {ability: 'Punk Rock'})},
  purepower: {spec: attacks('Tackle', {ability: 'Pure Power'})},
  reckless: {spec: attacks('Double-Edge', {ability: 'Reckless'})},
  rockypayload: {spec: attacks('Stone Edge', {ability: 'Rocky Payload'})},
  sandforce: {spec: attacks('Stone Edge', {ability: 'Sand Force'}, {}, {weather: 'sandstorm'})},
  shadowshield: {spec: attacked('Dragon Claw', {ability: 'Shadow Shield'}, {hp: 100})},
  sharpness: {spec: attacks('Leaf Blade', {ability: 'Sharpness'})},
  sniper: {spec: attacks('Tackle', {ability: 'Sniper'})},
  solidrock: {spec: attacked('Aura Sphere', {ability: 'Solid Rock'})},
  steelworker: {spec: attacks('Flash Cannon', {ability: 'Steelworker'})},
  strongjaw: {spec: attacks('Crunch', {ability: 'Strong Jaw'})},
  tintedlens: {spec: battle(side(FAST, 'X-Scissor', {ability: 'Tinted Lens'}), side(MID, 'Splash'))},
  toughclaws: {spec: attacks('Tackle', {ability: 'Tough Claws'})},
  toxicboost: {spec: attacks('Tackle', {ability: 'Toxic Boost', status: 'psn'})},
  transistor: {spec: attacks('Thunderbolt', {ability: 'Transistor'})},
  armortail: {spec: attacked('Quick Attack', {ability: 'Armor Tail'})},
  queenlymajesty: {spec: attacked('Thunder Wave', {ability: 'Queenly Majesty'}, {ability: 'Prankster'})},
  dazzling: {spec: attacked('Quick Attack', {ability: 'Dazzling'})},
  stalwart: {spec: drawnAway('Tackle', 'Stalwart', {}, 'Follow Me')},
  propellertail: {spec: drawnAway('Thunderbolt', 'Propeller Tail', {ability: 'Lightning Rod'})},
  longreach: {spec: attacks('Tackle', {ability: 'Long Reach'}, {ability: 'Rough Skin'})},
  stickyhold: {spec: attacked('Tackle', {ability: 'Sticky Hold', item: 'Leftovers'}, {ability: 'Magician'})},
  corrosion: {spec: attacks('Toxic', {ability: 'Corrosion'}, {species: 'Skarmory'})},
  spicyspray: {spec: {...attacked('Surf', {ability: 'Spicy Spray'}), gen: futureGen}},
  auraguard: {spec: {...attacked('Tackle', {ability: 'Aura Guard'}), gen: futureGen}},
  steadfast: {spec: attacked('Fake Out', {ability: 'Steadfast'})},
  colorchange: {spec: attacked('Flamethrower', {ability: 'Color Change'})},
  heavymetal: {spec: attacks('Heavy Slam', {ability: 'Heavy Metal'})},
  lightmetal: {spec: attacked('Low Kick', {ability: 'Light Metal'})},
  arenatrap: {spec: trappedBy('Dugtrio', 'Arena Trap', SLOW), refuses: 'is trapped, so it could not have chosen to switch'},
  shadowtag: {spec: trappedBy('Gothitelle', 'Shadow Tag', SLOW), refuses: 'is trapped, so it could not have chosen to switch'},
  runaway: {spec: attacked('Tackle', {ability: 'Run Away'}), inert: 'lets its holder flee a wild battle, and a projection has none'},
  ballfetch: {spec: attacked('Tackle', {ability: 'Ball Fetch'}), inert: 'fetches a thrown Poke Ball, which only a wild battle throws'},
  honeygather: {spec: attacked('Tackle', {ability: 'Honey Gather'}), inert: 'finds Honey after a battle, never during one'},
  multitype: {
    spec: attacked('Close Combat', {species: 'Arceus-Fire', ability: 'Multitype', item: 'Flame Plate'}),
    inert: "gives Arceus its plate's type, which the forme already names; src/test/abilities.test.ts shows a mismatch refusing",
  },
  rkssystem: {
    spec: {...attacked('Close Combat', {species: 'Silvally', ability: 'RKS System'}), gen: pastGen},
    inert: "gives Silvally its memory's type, which the forme already names; src/test/abilities.test.ts shows a mismatch refusing",
  },
  suctioncups: {spec: attacked('Tackle', {ability: 'Suction Cups'}), inert: 'stops only a forced switch, which src/test/forced.test.ts compares'},
  teraformzero: {
    spec: attacked('Tackle', {ability: 'Teraform Zero'}, {}, {weather: 'raindance'}),
    inert: 'clears the field as Terapagos terastallizes into its Stellar forme, which a turn does not model',
  },
  terashell: {spec: attacked('Close Combat', {species: 'Terapagos-Terastal', ability: 'Tera Shell'})},
  dancer: {spec: battle(side(FAST, 'Swords Dance'), side(SLOW, 'Splash', {ability: 'Dancer'}))},
  persistent: {spec: {...attacks('Tailwind', {ability: 'Persistent'}), gen: capGen}},
  imposter: {spec: attacked('Tackle', {ability: 'Imposter'}), refuses: 'transforms its holder as it comes in'},
  emergencyexit: {spec: hurtToHalf('Emergency Exit')},
  wimpout: {spec: hurtToHalf('Wimp Out')},
};

const SLOWEST = 'Toxapex';

const PAST_GENERATION = 'the table covers it for an older generation, and gen 9 has no such item';

const LAYERED: readonly string[] = ['spikes', 'toxicspikes'];

function layered(id: string): ConditionSpec {
  return LAYERED.includes(id) ? {id, state: {duration: 0, layers: 1}} : {id, state: {duration: 0}};
}

function shielded(move: string, conditions: readonly ConditionSpec[], target: Member = {}): BattleSpec {
  return battle(side(SLOW, 'Splash', target, conditions), side(FAST, move));
}

const TYPE_MOVES: {readonly [type: string]: string} = {
  Bug: 'X-Scissor',
  Dark: 'Crunch',
  Dragon: 'Dragon Claw',
  Electric: 'Thunderbolt',
  Fairy: 'Moonblast',
  Fighting: 'Aura Sphere',
  Fire: 'Flamethrower',
  Flying: 'Drill Peck',
  Ghost: 'Shadow Ball',
  Grass: 'Leaf Blade',
  Ground: 'Earthquake',
  Ice: 'Ice Beam',
  Normal: 'Tackle',
  Poison: 'Poison Jab',
  Psychic: 'Psychic',
  Rock: 'Stone Edge',
  Steel: 'Flash Cannon',
  Water: 'Surf',
};

function typedHit(species: string, type: string, holder: Member): BattleSpec {
  const move = TYPE_MOVES[type];
  if (move === undefined) throw new Error(`no scenario move for the type "${type}"`);
  return battle(side(species, move, holder), side(type === 'Ghost' ? MID : SLOW, 'Splash'));
}

function boostedBy(item: string): Coverage {
  const type = gen.items.get(item)?.onPlate ?? BOOSTER_TYPES[item];
  if (type === undefined) throw new Error(`no type for the item "${item}"`);
  return {spec: typedHit(FAST, type, {item})};
}

const BOOSTER_TYPES: {readonly [id: string]: string} = {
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

const PLATE_IDS = [...gen.items]
  .filter(item => item.onPlate !== undefined && !item.isNonstandard)
  .map(item => item.id as string);

const boosterScenarios: {[id: string]: Coverage} = {};
for (const id of [...Object.keys(BOOSTER_TYPES), ...PLATE_IDS]) boosterScenarios[id] = boostedBy(id);

function weighted(item: string): Coverage {
  return {spec: race({item}, SLOWEST)};
}

const WEAK_TO: {readonly [type: string]: string} = {
  Bug: 'Espeon',
  Dark: 'Espeon',
  Dragon: 'Garchomp',
  Electric: 'Gyarados',
  Fairy: 'Garchomp',
  Fighting: 'Tyranitar',
  Fire: 'Venusaur',
  Flying: 'Conkeldurr',
  Ghost: 'Espeon',
  Grass: 'Quagsire',
  Ground: 'Arcanine',
  Ice: 'Garchomp',
  Normal: 'Blissey',
  Poison: 'Clefable',
  Psychic: 'Conkeldurr',
  Rock: 'Charizard',
  Steel: 'Clefable',
  Water: 'Arcanine',
};

function resistedBy(item: string): Coverage {
  const type = RESISTED[item];
  const move = type === undefined ? undefined : TYPE_MOVES[type];
  const target = type === undefined ? undefined : WEAK_TO[type];
  if (move === undefined || target === undefined) throw new Error(`no scenario for the berry "${item}"`);
  return {spec: battle(side(FAST, move), side(target, 'Splash', {item}))};
}

const RESISTED: {readonly [id: string]: string} = {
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

const berryScenarios: {[id: string]: Coverage} = {};
for (const id of Object.keys(RESISTED)) berryScenarios[id] = resistedBy(id);

function lengthens(setter: string, item: string): Coverage {
  return {spec: battle(side(FAST, setter, {item}), side(SLOW, 'Splash'))};
}

const ITEM_SCENARIOS: {readonly [id: string]: Coverage} = {
  boosterenergy: {spec: attacks('Moonblast', {species: 'Flutter Mane', ability: 'Protosynthesis', item: 'Booster Energy'}), paired: PARADOX_PAIRED},
  ...boosterScenarios,
  ...berryScenarios,
  lightclay: lengthens('Reflect', 'Light Clay'),
  heatrock: lengthens('Sunny Day', 'Heat Rock'),
  damprock: lengthens('Rain Dance', 'Damp Rock'),
  smoothrock: lengthens('Sandstorm', 'Smooth Rock'),
  icyrock: lengthens('Snowscape', 'Icy Rock'),
  terrainextender: lengthens('Electric Terrain', 'Terrain Extender'),
  souldew: {spec: typedHit('Latios', 'Dragon', {item: 'Soul Dew'})},
  adamantorb: {spec: typedHit('Dialga', 'Steel', {item: 'Adamant Orb'})},
  lustrousorb: {spec: typedHit('Palkia', 'Water', {item: 'Lustrous Orb'})},
  griseousorb: {spec: typedHit('Giratina', 'Ghost', {item: 'Griseous Orb'})},
  muscleband: {spec: attacks('Tackle', {item: 'Muscle Band'})},
  wiseglasses: {spec: attacks('Surf', {item: 'Wise Glasses'})},
  lightball: {spec: typedHit('Pikachu', 'Electric', {item: 'Light Ball'})},
  laggingtail: {spec: lags({item: 'Lagging Tail'})},
  abilityshield: {spec: attacks('Tackle', {ability: 'Guts', status: 'brn', item: 'Ability Shield'}, {ability: 'Neutralizing Gas'})},
  airballoon: {spec: attacked('Earthquake', {item: 'Air Balloon'})},
  assaultvest: {spec: battle(side(SLOW, 'Tackle', {item: 'Assault Vest'}), side(MID, 'Surf'))},
  blacksludge: {spec: attacks('Tackle', {item: 'Black Sludge', hp: 100})},
  brightpowder: {spec: attacked('Megahorn', {item: 'BrightPowder'})},
  choiceband: {spec: attacks('Tackle', {item: 'Choice Band'})},
  choicescarf: {spec: race({item: 'Choice Scarf'}, MID)},
  choicespecs: {spec: attacks('Surf', {item: 'Choice Specs'})},
  clearamulet: {spec: attacked('Growl', {item: 'Clear Amulet'})},
  eviolite: {spec: battle(side(FAST, 'Tackle'), side('Chansey', 'Splash', {item: 'Eviolite'}))},
  expertbelt: {spec: battle(side(FAST, 'Poison Jab', {item: 'Expert Belt'}), side(MID, 'Splash'))},
  focussash: {spec: attacked('Dragon Claw', {item: 'Focus Sash'}, {boosts: {atk: 6}, hp: 100})},
  heavydutyboots: {spec: switchesIn({item: 'Heavy-Duty Boots'}, ['stealthrock'])},
  shedshell: {
    spec: battle(
      {
        team: [
          {species: SLOW, ability: NEUTRAL, moves: ['Splash'], item: 'Shed Shell'},
          {species: MID, ability: NEUTRAL, moves: ['Splash']},
        ],
        action: {switch: 1},
      },
      side('Gothitelle', 'Splash', {ability: 'Shadow Tag'})
    ),
  },
  laxincense: {awaits: PAST_GENERATION},
  leek: {awaits: PAST_GENERATION},
  leftovers: {spec: attacks('Tackle', {item: 'Leftovers', hp: 100})},
  lifeorb: {spec: attacks('Tackle', {item: 'Life Orb'})},
  loadeddice: {awaits: 'a four-to-five hit move enumerates past the oracle budget; hits.test.ts compares the declared spread instead'},
  luckypunch: {awaits: PAST_GENERATION},
  machobrace: {awaits: PAST_GENERATION},
  mentalherb: {spec: attacks('Tackle', {item: 'Mental Herb', volatiles: ['taunt']})},
  poweranklet: weighted('Power Anklet'),
  powerband: weighted('Power Band'),
  powerbelt: weighted('Power Belt'),
  powerbracer: weighted('Power Bracer'),
  powerlens: weighted('Power Lens'),
  powerweight: weighted('Power Weight'),
  quickclaw: {spec: jumps('Tackle', {item: 'Quick Claw'})},
  razorclaw: {spec: attacks('Tackle', {item: 'Razor Claw'})},
  rockyhelmet: {spec: attacked('Tackle', {item: 'Rocky Helmet'})},
  scopelens: {spec: attacks('Tackle', {item: 'Scope Lens'})},
  sitrusberry: {spec: attacked('Tackle', {item: 'Sitrus Berry', hp: 360})},
  stick: {awaits: PAST_GENERATION},
  weaknesspolicy: {spec: attacked('Aura Sphere', {item: 'Weakness Policy'})},
  absorbbulb: {spec: attacked('Surf', {item: 'Absorb Bulb'})},
  cellbattery: {spec: attacked('Thunderbolt', {item: 'Cell Battery'})},
  luminousmoss: {spec: attacked('Surf', {item: 'Luminous Moss'})},
  snowball: {spec: attacked('Ice Beam', {item: 'Snowball'})},
  shellbell: {spec: attacks('Tackle', {item: 'Shell Bell', hp: 100})},
  redcard: {
    spec: {
      gen,
      p1: {team: [{species: 'Garchomp', ability: 'Rough Skin', moves: ['Tackle']}, {species: 'Blissey', ability: 'Natural Cure', moves: ['Splash']}], action: 'Tackle'},
      p2: {team: {species: 'Snorlax', ability: 'Thick Fat', item: 'Red Card', moves: ['Splash']}, action: 'Splash'},
    },
  },
  ejectbutton: {
    spec: {
      gen,
      p1: {team: {species: 'Garchomp', ability: 'Rough Skin', moves: ['Tackle']}, action: 'Tackle'},
      p2: {
        team: [{species: 'Snorlax', ability: 'Thick Fat', item: 'Eject Button', moves: ['Splash']}, {species: 'Blissey', ability: 'Natural Cure', moves: ['Splash']}],
        action: 'Splash',
      },
    },
  },
  ejectpack: {
    spec: {
      gen,
      p1: {team: [{species: 'Garchomp', ability: 'Rough Skin', item: 'Eject Pack', moves: ['Close Combat']}, {species: 'Blissey', ability: 'Natural Cure', moves: ['Splash']}], action: 'Close Combat'},
      p2: {team: {species: 'Snorlax', ability: 'Thick Fat', moves: ['Splash']}, action: 'Splash'},
    },
  },
  kingsrock: {spec: attacks('Tackle', {item: "King's Rock"})},
  razorfang: {spec: attacks('Tackle', {item: 'Razor Fang'})},
  flameorb: {spec: attacks('Tackle', {item: 'Flame Orb'})},
  toxicorb: {spec: attacks('Tackle', {item: 'Toxic Orb'})},
  widelens: {spec: attacks('Megahorn', {item: 'Wide Lens'})},
};

const COMMANDED_BOOSTS = {atk: 2, def: 2, spa: 2, spd: 2, spe: 2};

function commandingPair(): BattleSpec {
  return {
    gen,
    gameType: 'doubles',
    p1: {
      team: [
        {species: 'Tatsugiri', ability: 'Commander', volatiles: ['commanding']},
        {species: 'Dondozo', ability: 'Oblivious', volatiles: ['commanded'], boosts: COMMANDED_BOOSTS},
      ],
      active: [0, 1],
      action: ['Splash', {move: 'Tackle', target: {side: 1, position: 0}}],
    },
    p2: {
      team: [
        {species: FAST, ability: NEUTRAL},
        {species: SLOW, ability: NEUTRAL},
      ],
      active: [0, 1],
      action: [{move: 'Tackle', target: {side: 0, position: 0}}, 'Splash'],
    },
  };
}

const CONDITION_SCENARIOS: {readonly [id: string]: Coverage} = {
  commanding: {spec: commandingPair(), paired: 'exists only as a Tatsugiri commanding an allied Dondozo'},
  commanded: {spec: commandingPair(), paired: 'exists only as a Dondozo commanded by an allied Tatsugiri'},
  allyswitch: {spec: battle(side(FAST, 'Ally Switch', {volatiles: [{id: 'allyswitch', state: {counter: 3}}]}), side(SLOW, 'Tackle'))},
  protosynthesis: {
    spec: attacks('Moonblast', {species: 'Flutter Mane', volatiles: [{id: 'protosynthesis', state: {bestStat: 'spa'}}]}),
    paired: PARADOX_PAIRED,
  },
  quarkdrive: {
    spec: attacks('Ice Beam', {species: 'Iron Bundle', volatiles: [{id: 'quarkdrive', state: {bestStat: 'spa'}}]}),
    paired: PARADOX_PAIRED,
  },
  auroraveil: {spec: shielded('Tackle', ['auroraveil'])},
  brn: {spec: attacks('Tackle', {status: 'brn', hp: 100})},
  choicelock: {
    spec: attacks('Dragon Claw', {item: 'Choice Band', moves: ['Tackle', 'Dragon Claw'], volatiles: [{id: 'choicelock', state: {move: 'tackle'}}]}),
    refuses: DISABLED,
    paired: 'names one move and needs a choice item, so it cannot be scattered onto any Pokemon',
  },
  confusion: {spec: attacks('Tackle', {volatiles: [{id: 'confusion', state: {time: 3}}]})},
  electricterrain: {spec: attacks('Wild Charge', {}, {}, {terrain: 'electricterrain'})},
  flashfire: {spec: attacks('Flamethrower', {ability: 'Flash Fire', volatiles: ['flashfire']})},
  flinch: {spec: attacks('Tackle', {volatiles: ['flinch']})},
  focusenergy: {spec: attacks('Tackle', {volatiles: ['focusenergy']})},
  charge: {spec: attacks('Thunderbolt', {volatiles: ['charge']})},
  followme: {awaits: "is set only by its holder's own move, which a starting state cannot say; src/test/redirect.test.ts compares it in doubles"},
  frz: {spec: attacks('Tackle', {status: 'frz'})},
  gastroacid: {spec: attacks('Tackle', {ability: 'Guts', status: 'brn', volatiles: ['gastroacid']})},
  grassyterrain: {spec: attacks('Tackle', {hp: 100}, {}, {terrain: 'grassyterrain'})},
  gravity: {spec: battle(side(MID, 'Megahorn'), side(SLOW, 'Tackle'), {pseudoWeather: ['gravity']})},
  hail: {spec: attacks('Tackle', {}, {}, {weather: 'hail'})},
  helpinghand: {spec: attacks('Tackle', {volatiles: [{id: 'helpinghand', state: {multiplier: 2.25}}]})},
  laserfocus: {spec: attacks('Tackle', {volatiles: ['laserfocus']})},
  lightscreen: {spec: shielded('Surf', ['lightscreen'])},
  luckychant: {spec: shielded('Tackle', ['luckychant'])},
  magicroom: {spec: attacks('Tackle', {item: 'Life Orb'}, {}, {pseudoWeather: ['magicroom']})},
  mist: {spec: shielded('Growl', ['mist'])},
  mistyterrain: {spec: attacks('Dragon Claw', {}, {}, {terrain: 'mistyterrain'})},
  par: {spec: attacks('Tackle', {status: 'par'})},
  protect: {spec: attacks('Tackle', {}, {volatiles: ['protect']})},
  quickguard: {spec: shielded('Quick Attack', ['quickguard'])},
  stall: {spec: battle(side(FAST, 'Tackle'), side(SLOW, 'Protect', {volatiles: [{id: 'stall', state: {counter: 3}}]}))},
  psn: {spec: attacks('Tackle', {status: 'psn', hp: 100})},
  psychicterrain: {spec: attacks('Quick Attack', {}, {}, {terrain: 'psychicterrain'})},
  ragepowder: {awaits: "is set only by its holder's own move, which a starting state cannot say; src/test/redirect.test.ts compares it in doubles"},
  raindance: {spec: attacks('Surf', {}, {}, {weather: 'raindance'})},
  reflect: {spec: shielded('Tackle', ['reflect'])},
  safeguard: {spec: shielded('Poison Jab', ['safeguard'])},
  sandstorm: {spec: attacks('Tackle', {}, {}, {weather: 'sandstorm'})},
  slp: {spec: attacks('Tackle', {status: {id: 'slp', state: {time: 2, startTime: 3}}})},
  snowscape: {spec: attacks('Tackle', {}, {}, {weather: 'snowscape'})},
  spikes: {spec: switchesIn({}, [layered('spikes')])},
  stealthrock: {spec: switchesIn({}, [layered('stealthrock')])},
  stickyweb: {spec: switchesIn({}, [layered('stickyweb')])},
  substitute: {spec: attacked('Tackle', {volatiles: [{id: 'substitute', state: {hp: 100}}]})},
  sunnyday: {spec: attacks('Flamethrower', {}, {}, {weather: 'sunnyday'})},
  tailwind: {spec: race({}, MID, undefined, ['tailwind'])},
  taunt: {spec: attacks('Growl', {volatiles: ['taunt']}), refuses: DISABLED},
  attract: {awaits: 'the oracle cannot start a turn on an infatuation, which depends on its source; src/test/attract.test.ts applies it mid-turn'},
  zenmode: {
    spec: {...attacks('Splash', {}, {species: 'Darmanitan', ability: 'Zen Mode', hp: 150}), gen: pastGen},
    inert: 'only marks a Zen Mode Darmanitan, whose forme src/test/formes.test.ts compares',
  },
  perishsong: {spec: attacks('Tackle', {}, {volatiles: [{id: 'perishsong', state: {duration: 1}}]})},
  desolateland: {spec: attacks('Surf', {}, {species: 'Groudon', ability: 'Desolate Land'}, {weather: 'desolateland'})},
  primordialsea: {spec: attacks('Flamethrower', {}, {species: 'Kyogre', ability: 'Primordial Sea'}, {weather: 'primordialsea'})},
  deltastream: {spec: attacks('Ice Beam', {}, {species: 'Rayquaza', ability: 'Delta Stream'}, {weather: 'deltastream'})},
  truant: {spec: attacks('Tackle', {species: 'Slaking', ability: 'Truant', volatiles: ['truant']})},
  unburden: {spec: race({ability: 'Unburden', volatiles: ['unburden']}, MID)},
  disable: {spec: attacks('Tackle', {lastMove: 'Tackle', volatiles: [{id: 'disable', state: {duration: 3, move: 'tackle'}}]}), refuses: DISABLED},
  tox: {spec: attacks('Tackle', {status: 'tox', hp: 100})},
  toxicspikes: {spec: switchesIn({}, [layered('toxicspikes')])},
  trickroom: {spec: race({}, MID, {pseudoWeather: ['trickroom']})},
  wideguard: {spec: shielded('Hyper Voice', ['wideguard'])},
  wonderroom: {spec: attacks('Tackle', {}, {}, {pseudoWeather: ['wonderroom']})},
};

export const SCENARIOS: {readonly [kind: string]: {readonly [id: string]: Coverage}} = {
  ability: ABILITY_SCENARIOS,
  item: ITEM_SCENARIOS,
  condition: CONDITION_SCENARIOS,
};

export type Gap = {
  readonly kind: string;
  readonly id: string;
  readonly standing: 'no scenario' | 'known mismatch';
  readonly why: string;
};

export function settledEntries(kind: string): readonly string[] {
  const covered = SCENARIOS[kind] ?? {};
  return Object.keys(covered)
    .filter(id => {
      const coverage = covered[id]!;
      return coverage.spec !== undefined && coverage.inert === undefined && coverage.refuses === undefined && coverage.mismatch === undefined;
    })
    .sort();
}

export type Site = 'status' | 'volatile' | 'side' | 'weather' | 'terrain' | 'pseudoWeather';

export type Placement = {
  readonly id: string;
  readonly site: Site;
  readonly spec: ConditionSpec;
};

function firstMember(side: SideSpec): PokemonSpec {
  return Array.isArray(side.team) ? (side.team[0] as PokemonSpec) : (side.team as PokemonSpec);
}

function placedIn(spec: BattleSpec, id: string): Placement | null {
  for (const side of [spec.p1, spec.p2]) {
    const member = firstMember(side);
    if (member.status !== undefined && idOf(member.status) === id) return {id, site: 'status', spec: member.status};
    const volatile = member.volatiles?.find(entry => idOf(entry) === id);
    if (volatile !== undefined) return {id, site: 'volatile', spec: volatile};
    const carried = side.conditions?.find(entry => idOf(entry) === id);
    if (carried !== undefined) return {id, site: 'side', spec: carried};
  }
  const field = spec.field;
  if (field === undefined) return null;
  if (field.weather !== undefined && idOf(field.weather) === id) return {id, site: 'weather', spec: field.weather};
  if (field.terrain !== undefined && idOf(field.terrain) === id) return {id, site: 'terrain', spec: field.terrain};
  const pseudo = field.pseudoWeather?.find(entry => idOf(entry) === id);
  return pseudo === undefined ? null : {id, site: 'pseudoWeather', spec: pseudo};
}

export function settledPlacements(): readonly Placement[] {
  const found: Placement[] = [];
  for (const id of settledEntries('condition')) {
    if (CONDITION_SCENARIOS[id]!.paired !== undefined) continue;
    const placed = placedIn(CONDITION_SCENARIOS[id]!.spec!, id);
    if (placed !== null) found.push(placed);
  }
  return found;
}

export function coverageGaps(): readonly Gap[] {
  const found: Gap[] = [];
  for (const [kind, covered] of Object.entries(SCENARIOS)) {
    for (const [id, coverage] of Object.entries(covered)) {
      if (coverage.awaits !== undefined) found.push({kind, id, standing: 'no scenario', why: coverage.awaits});
      else if (coverage.mismatch !== undefined)
        found.push({kind, id, standing: 'known mismatch', why: `the sim keeps "${coverage.mismatch}" and this does not`});
    }
  }
  return found.sort((a, b) => a.standing.localeCompare(b.standing) || a.kind.localeCompare(b.kind) || a.id.localeCompare(b.id));
}
