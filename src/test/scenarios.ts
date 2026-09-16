import {toID} from '@pkmn/data';
import type {BattleSpec, ConditionSpec, FieldSpec, PokemonSpec, SideSpec} from '../spec';
import {CONTROL_MOD, CONTROL_SPECIES, controlGen} from './control';
import {gen} from './dex';

const NEUTRAL = 'Natural Cure';

const ALTERNATE = 'Regenerator';

export type Coverage = {
  readonly spec?: BattleSpec;
  readonly mod?: string;
  readonly inert?: string;
  readonly refuses?: string;
  readonly mismatch?: string;
  readonly awaits?: string;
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

function unreviewed(id: string): string {
  return `"${id}" has not been reviewed`;
}

const DISABLED = 'could not have chosen';

const ABILITY_SCENARIOS: {readonly [id: string]: Coverage} = {
  adaptability: {spec: attacks('Dragon Claw', {ability: 'Adaptability'})},
  aftermath: {spec: attacked('Tackle', {ability: 'Aftermath', hp: 1})},
  battlearmor: {spec: attacked('Tackle', {ability: 'Battle Armor'})},
  blaze: {spec: attacks('Flamethrower', {ability: 'Blaze', hp: 30})},
  chlorophyll: {spec: race({ability: 'Chlorophyll'}, MID, {weather: 'sunnyday'})},
  clearbody: {spec: attacked('Growl', {ability: 'Clear Body'})},
  competitive: {spec: attacked('Growl', {ability: 'Competitive'})},
  compoundeyes: {spec: attacks('Megahorn', {ability: 'Compound Eyes'})},
  defiant: {spec: attacked('Growl', {ability: 'Defiant'})},
  earlybird: {spec: attacks('Tackle', {ability: 'Early Bird', status: {id: 'slp', state: {time: 2, startTime: 3}}})},
  flamebody: {spec: attacks('Tackle', {ability: 'Flame Body'}), inert: 'refuses damagingHit, so only an unhit holder can appear'},
  flashfire: {spec: attacks('Tackle', {ability: 'Flash Fire'}), refuses: unreviewed('flashfire')},
  friendguard: {spec: attacked('Tackle', {ability: 'Friend Guard'}), inert: 'reduces damage to an ally, and singles has none'},
  guts: {spec: attacks('Tackle', {ability: 'Guts', status: 'brn'})},
  healer: {spec: attacks('Tackle', {ability: 'Healer'}), refuses: unreviewed('healer')},
  hugepower: {spec: attacks('Tackle', {ability: 'Huge Power'})},
  hustle: {spec: attacks('Tackle', {ability: 'Hustle'})},
  immunity: {spec: attacked('Poison Jab', {ability: 'Immunity'})},
  infiltrator: {spec: attacks('Tackle', {ability: 'Infiltrator'}), refuses: unreviewed('infiltrator')},
  innerfocus: {spec: attacks('Tackle', {ability: 'Inner Focus'}), inert: 'declines only Intimidate, which needs a switch'},
  insomnia: {awaits: 'nothing modelled can put a target to sleep — every sleep move is a status move, and Relic Song is refused'},
  intimidate: {awaits: 'the oracle cannot build a battle in which an entry ability has not already fired'},
  ironbarbs: {spec: attacked('Tackle', {ability: 'Iron Barbs'})},
  ironfist: {spec: attacks('Mach Punch', {ability: 'Iron Fist'})},
  levitate: {spec: attacked('Earthquake', {ability: 'Levitate'}), refuses: 'Ground does not affect a target that is not grounded'},
  libero: {spec: attacks('Tackle', {ability: 'Libero'}), refuses: unreviewed('libero')},
  limber: {spec: attacked('Body Slam', {ability: 'Limber'})},
  magicguard: {spec: attacks('Tackle', {ability: 'Magic Guard', status: 'brn'})},
  magnetpull: {spec: attacks('Tackle', {ability: 'Magnet Pull'}), inert: 'traps a foe, and nothing switches'},
  merciless: {spec: attacks('Tackle', {ability: 'Merciless'}, {status: 'psn'})},
  moxie: {spec: attacks('Tackle', {ability: 'Moxie'}), inert: 'boosts on a knockout, which this scenario does not reach'},
  multiscale: {spec: attacked('Dragon Claw', {ability: 'Multiscale'}, {hp: 100})},
  naturalcure: {spec: attacks('Tackle', {ability: 'Natural Cure', status: 'brn'}), inert: 'cures on switch-out, and nothing switches'},
  noability: {
    spec: {gen: controlGen, p1: side(CONTROL_SPECIES, 'Tackle', {ability: 'No Ability'}), p2: side(SLOW, 'Splash')},
    mod: CONTROL_MOD,
    inert: 'the absence of an ability cannot change an answer',
  },
  noguard: {spec: attacks('Megahorn', {ability: 'No Guard'})},
  oblivious: {spec: attacks('Tackle', {ability: 'Oblivious'}), inert: 'declines only Intimidate, which needs a switch'},
  overgrow: {spec: attacks('Leaf Blade', {ability: 'Overgrow', hp: 30})},
  owntempo: {spec: attacks('Tackle', {ability: 'Own Tempo'}), inert: 'declines only Intimidate, which needs a switch'},
  pressure: {spec: attacked('Tackle', {ability: 'Pressure'})},
  protean: {spec: attacks('Tackle', {ability: 'Protean'}), refuses: unreviewed('protean')},
  quickfeet: {spec: race({ability: 'Quick Feet', status: 'par'}, MID)},
  regenerator: {spec: attacks('Tackle', {ability: 'Regenerator'}), inert: 'heals on switch-out, and nothing switches'},
  rockhead: {spec: attacks('Double-Edge', {ability: 'Rock Head'})},
  roughskin: {spec: attacked('Tackle', {ability: 'Rough Skin'})},
  sandrush: {spec: race({ability: 'Sand Rush'}, MID, {weather: 'sandstorm'})},
  sandstream: {awaits: 'the oracle cannot build a battle in which an entry ability has not already fired'},
  sandveil: {spec: attacked('Megahorn', {ability: 'Sand Veil'}, {}, {weather: 'sandstorm'})},
  scrappy: {spec: attacks('Tackle', {ability: 'Scrappy'}), inert: 'declines only Intimidate, which needs a switch'},
  serenegrace: {spec: attacks('Tackle', {ability: 'Serene Grace'}), refuses: unreviewed('serenegrace')},
  sheerforce: {spec: attacks('Poison Jab', {ability: 'Sheer Force'})},
  shellarmor: {spec: attacked('Tackle', {ability: 'Shell Armor'})},
  skilllink: {awaits: 'a five-hit move enumerates 32^5 leaves, past the oracle budget; hits.test.ts compares the declared spread instead'},
  slushrush: {spec: race({ability: 'Slush Rush'}, MID, {weather: 'snowscape'})},
  snowcloak: {spec: attacked('Megahorn', {ability: 'Snow Cloak'}, {}, {weather: 'snowscape'})},
  static: {spec: attacks('Tackle', {ability: 'Static'}), inert: 'refuses damagingHit, so only an unhit holder can appear'},
  sturdy: {spec: attacked('Dragon Claw', {ability: 'Sturdy'}, {boosts: {atk: 6}, hp: 100})},
  superluck: {spec: attacks('Tackle', {ability: 'Super Luck'})},
  surgesurfer: {spec: race({ability: 'Surge Surfer'}, MID, {terrain: 'electricterrain'})},
  swarm: {spec: attacks('X-Scissor', {ability: 'Swarm', hp: 30})},
  swiftswim: {spec: race({ability: 'Swift Swim'}, MID, {weather: 'raindance'})},
  synchronize: {spec: attacks('Tackle', {ability: 'Synchronize'}), refuses: unreviewed('synchronize')},
  tangledfeet: {
    spec: battle(side(SLOW, 'Tackle', {ability: 'Tangled Feet', volatiles: [{id: 'confusion', state: {time: 3}}]}), side(MID, 'Megahorn')),
  },
  technician: {spec: attacks('Tackle', {ability: 'Technician'})},
  thickfat: {spec: attacked('Ice Shard', {ability: 'Thick Fat'})},
  torrent: {spec: attacks('Surf', {ability: 'Torrent', hp: 30})},
  unaware: {spec: attacked('Tackle', {ability: 'Unaware'}, {boosts: {atk: 2}})},
  unseenfist: {spec: attacks('Tackle', {ability: 'Unseen Fist'}), inert: 'reaches through Protect, and nothing here is protected'},
  victorystar: {spec: attacks('Megahorn', {ability: 'Victory Star'})},
  voltabsorb: {spec: attacks('Tackle', {ability: 'Volt Absorb'}), refuses: unreviewed('voltabsorb')},
  waterabsorb: {spec: attacks('Tackle', {ability: 'Water Absorb'}), refuses: unreviewed('waterabsorb')},
  waterbubble: {spec: attacks('Surf', {ability: 'Water Bubble'})},
  wonderskin: {spec: attacked('Growl', {ability: 'Wonder Skin'})},
};

const SLOWEST = 'Toxapex';

const PAST_GENERATION = 'the table covers it for an older generation, and gen 9 has no such item';

const CHOICE_LOCK = 'choicelock';

const LAYERED: readonly string[] = ['spikes', 'toxicspikes'];

function layered(id: string): ConditionSpec {
  return LAYERED.includes(id) ? {id, state: {duration: 0, layers: 1}} : {id, state: {duration: 0}};
}

function shielded(move: string, conditions: readonly ConditionSpec[], target: Member = {}): BattleSpec {
  return battle(side(SLOW, 'Splash', target, conditions), side(FAST, move));
}

function weighted(item: string): Coverage {
  return {spec: race({item}, SLOWEST)};
}

const ITEM_SCENARIOS: {readonly [id: string]: Coverage} = {
  airballoon: {spec: attacks('Tackle', {item: 'Air Balloon'}), refuses: unreviewed('airballoon')},
  assaultvest: {spec: battle(side(SLOW, 'Tackle', {item: 'Assault Vest'}), side(MID, 'Surf'))},
  blacksludge: {spec: attacks('Tackle', {item: 'Black Sludge', hp: 100})},
  brightpowder: {spec: attacked('Megahorn', {item: 'BrightPowder'})},
  choiceband: {spec: attacks('Tackle', {item: 'Choice Band'}), mismatch: CHOICE_LOCK},
  choicescarf: {spec: race({item: 'Choice Scarf'}, MID), mismatch: CHOICE_LOCK},
  choicespecs: {spec: attacks('Surf', {item: 'Choice Specs'}), mismatch: CHOICE_LOCK},
  eviolite: {spec: battle(side(FAST, 'Tackle'), side('Chansey', 'Splash', {item: 'Eviolite'}))},
  expertbelt: {spec: battle(side(FAST, 'Poison Jab', {item: 'Expert Belt'}), side(MID, 'Splash'))},
  focussash: {spec: attacked('Dragon Claw', {item: 'Focus Sash'}, {boosts: {atk: 6}, hp: 100})},
  heavydutyboots: {spec: attacks('Tackle', {item: 'Heavy-Duty Boots'}), inert: 'ignores hazards, and nothing switches into any'},
  laxincense: {awaits: PAST_GENERATION},
  leek: {awaits: PAST_GENERATION},
  leftovers: {spec: attacks('Tackle', {item: 'Leftovers', hp: 100})},
  lifeorb: {spec: attacks('Tackle', {item: 'Life Orb'})},
  loadeddice: {awaits: 'a four-to-five hit move enumerates past the oracle budget; hits.test.ts compares the declared spread instead'},
  luckypunch: {awaits: PAST_GENERATION},
  machobrace: {awaits: PAST_GENERATION},
  mentalherb: {spec: attacks('Tackle', {item: 'Mental Herb'}), inert: 'cures an effect nothing here can apply'},
  poweranklet: weighted('Power Anklet'),
  powerband: weighted('Power Band'),
  powerbelt: weighted('Power Belt'),
  powerbracer: weighted('Power Bracer'),
  powerlens: weighted('Power Lens'),
  powerweight: weighted('Power Weight'),
  razorclaw: {spec: attacks('Tackle', {item: 'Razor Claw'})},
  rockyhelmet: {spec: attacked('Tackle', {item: 'Rocky Helmet'})},
  scopelens: {spec: attacks('Tackle', {item: 'Scope Lens'})},
  sitrusberry: {spec: attacks('Tackle', {item: 'Sitrus Berry'}), inert: 'is eaten below half, and nothing here falls that far'},
  stick: {awaits: PAST_GENERATION},
  weaknesspolicy: {spec: attacks('Tackle', {item: 'Weakness Policy'}), inert: 'refuses damagingHit, so only an unhit holder can appear'},
  widelens: {spec: attacks('Megahorn', {item: 'Wide Lens'})},
};

const CONDITION_SCENARIOS: {readonly [id: string]: Coverage} = {
  auroraveil: {spec: shielded('Tackle', ['auroraveil'])},
  brn: {spec: attacks('Tackle', {status: 'brn', hp: 100})},
  confusion: {spec: attacks('Tackle', {volatiles: [{id: 'confusion', state: {time: 3}}]})},
  electricterrain: {spec: attacks('Wild Charge', {}, {}, {terrain: 'electricterrain'})},
  flinch: {spec: attacks('Tackle', {volatiles: ['flinch']})},
  focusenergy: {spec: attacks('Tackle', {volatiles: ['focusenergy']})},
  frz: {spec: attacks('Tackle', {status: 'frz'})},
  grassyterrain: {spec: attacks('Tackle', {hp: 100}, {}, {terrain: 'grassyterrain'})},
  gravity: {spec: battle(side(MID, 'Megahorn'), side(SLOW, 'Tackle'), {pseudoWeather: ['gravity']})},
  hail: {spec: attacks('Tackle', {}, {}, {weather: 'hail'})},
  laserfocus: {spec: attacks('Tackle', {volatiles: ['laserfocus']})},
  lightscreen: {spec: shielded('Surf', ['lightscreen'])},
  luckychant: {spec: shielded('Tackle', ['luckychant'])},
  magicroom: {spec: attacks('Tackle', {}, {}, {pseudoWeather: ['magicroom']}), refuses: unreviewed('magicroom')},
  mist: {spec: shielded('Growl', ['mist'])},
  mistyterrain: {spec: attacks('Dragon Claw', {}, {}, {terrain: 'mistyterrain'})},
  par: {spec: attacks('Tackle', {status: 'par'})},
  protect: {spec: attacks('Tackle', {volatiles: ['protect']}), inert: 'refuses hit, so only an unhit holder can appear'},
  psn: {spec: attacks('Tackle', {status: 'psn', hp: 100})},
  psychicterrain: {spec: attacks('Tackle', {}, {}, {terrain: 'psychicterrain'}), refuses: unreviewed('psychicterrain')},
  raindance: {spec: attacks('Surf', {}, {}, {weather: 'raindance'})},
  reflect: {spec: shielded('Tackle', ['reflect'])},
  safeguard: {spec: shielded('Poison Jab', ['safeguard'])},
  sandstorm: {spec: attacks('Tackle', {}, {}, {weather: 'sandstorm'})},
  slp: {spec: attacks('Tackle', {status: {id: 'slp', state: {time: 2, startTime: 3}}})},
  snowscape: {spec: attacks('Tackle', {}, {}, {weather: 'snowscape'})},
  spikes: {spec: shielded('Tackle', [layered('spikes')]), inert: 'is walked into, and nothing switches'},
  stealthrock: {spec: shielded('Tackle', [layered('stealthrock')]), inert: 'is walked into, and nothing switches'},
  stickyweb: {spec: shielded('Tackle', [layered('stickyweb')]), inert: 'is walked into, and nothing switches'},
  substitute: {
    spec: attacks('Tackle', {volatiles: [{id: 'substitute', state: {hp: 100}}]}),
    inert: 'refuses hit, so only an unhit holder can appear',
  },
  sunnyday: {spec: attacks('Flamethrower', {}, {}, {weather: 'sunnyday'})},
  tailwind: {spec: race({}, MID, undefined, ['tailwind'])},
  taunt: {spec: attacks('Growl', {volatiles: ['taunt']}), refuses: DISABLED},
  tox: {spec: attacks('Tackle', {status: 'tox', hp: 100})},
  toxicspikes: {spec: shielded('Tackle', [layered('toxicspikes')]), inert: 'is walked into, and nothing switches'},
  trickroom: {spec: race({}, MID, {pseudoWeather: ['trickroom']})},
  wonderroom: {spec: attacks('Tackle', {}, {}, {pseudoWeather: ['wonderroom']}), refuses: unreviewed('wonderroom')},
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
