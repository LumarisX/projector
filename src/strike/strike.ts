import type {ID, Move} from '@pkmn/data';
import {INERT, consultedIn, edible, engagement, hasAbility, makesContact, scope, selfBuild, selfVitals, terrain, wields} from '../mechanics';
import type {Answering, Endurance, Layer, Mechanics, Order} from '../mechanics';
import {branch, certain, lcm, map, rational, type Distribution, type Rational} from '../probability';
import {refuse} from '../refuse';
import {layeredOver} from '../spec/mechanics';
import type {Battle, Participant, PokemonBuild, PokemonVitals} from '../state';
import {
  NO_BOOSTS,
  buildAt,
  condition,
  conditionSet,
  fainted,
  fieldKey,
  getCondition,
  hasCondition,
  maxhp,
  moveActionAt,
  places,
  pokemonKey,
  samePlace,
  sideBuild,
  sideVitals,
  vitalsAt,
  withActive,
  withBoosts,
  withHp,
  withItemSpent,
  withVitalsAt,
  withoutActive,
} from '../state';
import {shifted} from '../turn/boosts';
import {bystanding} from '../turn/bystanders';
import {ignoresAbility} from '../turn/breaks';
import {critical} from '../turn/crit';
import {damagesAt, typeModOf, weakened} from '../turn/damage';
import {enduring, interceptors, struck} from '../turn/endure';
import {forbidden, halfway, heldBack, recolored, stanceTaken} from '../turn/execute';
import {bonded, bondedHit, declaredHits} from '../turn/hits';
import {mended} from '../turn/heal';
import {immuneByType} from '../turn/immunity';
import {modified} from '../turn/modify';
import {energized} from '../turn/paradox';
import {typeShifted} from '../turn/protean';
import {punished} from '../turn/punish';
import {residuals} from '../turn/residual';
import {actionSpeed} from '../turn/speed';
import {suppressedBy, taken} from '../turn/steal';
import {SPREAD, attacked, doubles, foesOf, spreads} from '../turn/target';
import {SUBSTITUTE, behindSubstitute, tryHit} from '../turn/tryhit';
import {eatenAt, eating, updated} from '../turn/update';
import {CALLING, RANDOM_RESOLUTION, RETARGETING, SCRIPTED, SELF_DAMAGING, declaredMove} from '../turn/variant';
import {AFTER_THE_MOVE, GEMS, GEM_BURST, SEEDS, STRIKE_CONDITIONS, STRIKE_ITEMS} from './items';
import {leftAfterTheHit, leftOnTheHit} from './leaves';
import {
  AFTERMATH_ONLY,
  BEAT_UP,
  CHARGED,
  COUNTS_ITS_USES,
  FAILS,
  FAILS_ONCE_SHIFTED,
  FICKLE,
  FIXED,
  MAGNITUDE,
  MAGNITUDES,
  PRESENT,
  PSYWAVE,
  READS_EXACT_HP,
  RETURNING,
  RISING,
  SCREENS,
  SHATTERS,
  SHELL_SIDE_ARM,
  SPARES,
  STRIKE_MODIFIES,
  STRIKE_POWERS,
  allOut,
  failsAsOneHitKnockout,
  memberPower,
  shellSides,
  type Returning,
} from './moves';

export type Crits = 'guaranteed' | 'rolled';

export type StrikeOptions = {readonly crits?: Crits};

export type KnockoutOptions = StrikeOptions & {readonly within?: number};

export type Knockout = {readonly uses: number; readonly chance: Rational};

const WITHIN = 4;

const WHITE_HERB = 'whiteherb' as ID;

const ENIGMA_BERRY = 'enigmaberry' as ID;

const BOOSTER_ENERGY = 'boosterenergy';

const AIR_BALLOON = 'airballoon' as ID;

const METRONOME = 'metronome' as ID;

const STICKY_BARB = 'stickybarb' as ID;

const CURES_A_BURN: readonly ID[] = ['lumberry', 'rawstberry'] as ID[];

const RIPEN = 'ripen' as ID;

const STELLAR = 'Stellar';

const LAYER: Layer = {
  id: 'strike',
  abilities: {moody: INERT, poisontouch: INERT, synchronize: INERT, toxicchain: INERT, trace: INERT},
  items: STRIKE_ITEMS,
  conditions: STRIKE_CONDITIONS,
  moves: {powers: STRIKE_POWERS, modifies: STRIKE_MODIFIES},
};

const LAYERED = new WeakMap<Mechanics, {readonly [K in Order]: Mechanics[]}>();

function mechanicsAfter(mechanics: Mechanics, repeats: number, order: Order): Mechanics {
  let layered = LAYERED.get(mechanics);
  if (layered === undefined) {
    layered = {speed: [], first: [], last: []};
    LAYERED.set(mechanics, layered);
  }
  return (layered[order][repeats] ??= layeredOver(mechanics, {
    ...LAYER,
    knobs: {repeats, order, unseenActs: false, stellar: repeats === 0 ? 'boosts' : 'spent'},
  }));
}

function repeated(battle: Battle, mechanics: Mechanics, repeats: number, order: Order): Battle {
  return {...battle, build: {...battle.build, mechanics: mechanicsAfter(mechanics, repeats, order)}};
}

const ALIKE: readonly string[] = [MAGNITUDE, PSYWAVE];

const DRAWN: readonly string[] = [FICKLE, MAGNITUDE, PSYWAVE, PRESENT, SHELL_SIDE_ARM];

function answerable(move: Move): void {
  const what = `the move "${move.name}"`;
  const known =
    DRAWN.includes(move.id) || AFTERMATH_ONLY.includes(move.id) || STRIKE_MODIFIES[move.id] !== undefined || STRIKE_POWERS[move.id] !== undefined;
  if (move.category === 'Status') refuse(`${what} deals no damage`);
  if (CALLING.includes(move.id)) refuse(`${what} uses another move drawn at runtime`);
  if (RETURNING[move.id] !== undefined) return;
  if (SELF_DAMAGING.includes(move.id) && FIXED[move.id] === undefined && !DRAWN.includes(move.id))
    refuse(`${what} works out the damage it deals, which this does not model`);
  if (RANDOM_RESOLUTION.includes(move.id) && !DRAWN.includes(move.id)) refuse(`${what} decides at random what it does, which this does not model`);
  if ((SCRIPTED.includes(move.id) || RETARGETING.includes(move.id)) && !known)
    refuse(`${what} carries behaviour the data layer strips, which this does not model`);
}

function certainly(move: Move): readonly NonNullable<Move['secondaries']>[number][] {
  return (move.secondaries ?? []).filter(({chance = 100}) => chance >= 100);
}

const SHEDS_ITS_TYPE: readonly string[] = ['burnup', 'doubleshock'];

function dropsBetweenHits(move: Move): boolean {
  return SHEDS_ITS_TYPE.includes(move.id) || certainly(move).some(({boosts}) => boosts?.def !== undefined || boosts?.spd !== undefined);
}

function afterOneHit(battle: Battle, place: Participant, move: Move): PokemonVitals {
  const own = [move.self?.boosts, ...certainly(move).map(({self}) => self?.boosts)];
  return vitalsAt(
    own.reduce((next, boosts) => (boosts === undefined ? next : shifted(next, place, place, move, boosts).battle), battle),
    place
  );
}

type Variant = {readonly move: Move; readonly weight: bigint; readonly mends?: boolean; readonly deals?: number};

const LEAST_WAVE = 50;

const WAVES = 101;

function variantsOf(battle: Battle, place: Participant, target: Participant, move: Move): readonly Variant[] {
  if (move.id === FICKLE) {
    return [
      {move, weight: 7n},
      {move: allOut(move), weight: 3n},
    ];
  }
  if (move.id === MAGNITUDE) return MAGNITUDES.map(([basePower, weight]) => ({move: {...move, basePower}, weight}));
  if (move.id === PSYWAVE) {
    const {level} = buildAt(battle, place);
    return Array.from({length: WAVES}, (_entry, extra) => ({move, weight: 1n, deals: Math.max(1, Math.floor(((LEAST_WAVE + extra) * level) / 100))}));
  }
  if (move.id === PRESENT) {
    return [
      {move, weight: 2n, mends: true},
      {move: {...move, basePower: 40}, weight: 4n},
      {move: {...move, basePower: 80}, weight: 3n},
      {move: {...move, basePower: 120}, weight: 1n},
    ];
  }
  if (move.id === SHELL_SIDE_ARM) return shellSides(engagement(battle, place, target), move).map(side => ({move: side, weight: 1n}));
  return [{move, weight: 1n}];
}

function lowered({boosts}: PokemonVitals): boolean {
  return Object.values(boosts).some(stages => stages < 0);
}

function restored(battle: Battle, place: Participant): Battle {
  const vitals = vitalsAt(battle, place);
  if (!lowered(vitals) || !wields(scope(battle, place), WHITE_HERB)) return battle;
  const boosts = Object.fromEntries(Object.entries(vitals.boosts).map(([stat, stages]) => [stat, Math.max(0, stages)]));
  return eatenAt(withVitalsAt(battle, place, withBoosts(vitals, boosts)), place);
}

function steady(battle: Battle): void {
  for (const place of places(battle)) {
    const view = scope(battle, place);
    if (fainted(selfVitals(view))) continue;
    const {item} = selfVitals(view);
    if (wields(view, WHITE_HERB) && lowered(selfVitals(view))) refuse(`${selfBuild(view).species.name} would already have used its White Herb`);
    if (item !== null && wields(view, item.id) && SEEDS[item.id] !== undefined && SEEDS[item.id]?.terrain === terrain(view)?.id)
      refuse(`${selfBuild(view).species.name} would already have used its ${item.name}`);
  }
}

function seeded(before: Battle, battle: Battle, place: Participant): Battle {
  const view = scope(battle, place);
  const {item} = selfVitals(view);
  const ground = terrain(view)?.id;
  if (item === null || ground === undefined || ground === before.vitals.field.terrain?.id || fainted(selfVitals(view))) return battle;
  const seed = SEEDS[item.id];
  if (seed === undefined || seed.terrain !== ground || !wields(view, item.id)) return battle;
  return eatenAt(shifted(battle, place, place, null, seed.boosts).battle, place);
}

function burst(battle: Battle, place: Participant, move: Move): Battle {
  const vitals = vitalsAt(battle, place);
  const {item} = vitals;
  if (item === null || GEMS[item.id] !== move.type || move.flags['pledgecombo'] === 1 || !wields(scope(battle, place), item.id)) return battle;
  return withVitalsAt(battle, place, {...withItemSpent(vitals), volatiles: conditionSet([...vitals.volatiles, condition(GEM_BURST, {})])});
}

function stripped(battle: Battle, target: Participant): Battle {
  const vitals = vitalsAt(battle, target);
  const raised = Object.entries(vitals.boosts).filter(([, stages]) => stages > 0);
  if (raised.length === 0) return battle;
  return withVitalsAt(battle, target, withBoosts(vitals, Object.fromEntries(raised.map(([stat]) => [stat, 0]))));
}

function robbed(battle: Battle, place: Participant, target: Participant): Battle {
  const stolen = Object.fromEntries(Object.entries(vitalsAt(battle, target).boosts).filter(([, stages]) => stages > 0));
  return stripped(shifted(battle, place, place, null, stolen).battle, target);
}

function shattered(battle: Battle, target: Participant): Battle {
  const side = sideVitals(battle, target.side);
  const conditions = side.conditions.filter(({id}) => !SCREENS.includes(id));
  if (conditions.length === side.conditions.length) return battle;
  const cleared = {...side, conditions};
  const sides = target.side === 0 ? ([cleared, battle.vitals.sides[1]] as const) : ([battle.vitals.sides[0], cleared] as const);
  return {...battle, vitals: {...battle.vitals, sides}};
}

function charged(battle: Battle, place: Participant, move: Move): Battle {
  const raised = CHARGED[move.id];
  if (raised === undefined) return battle;
  return shifted(battle, place, place, move, raised).battle;
}

function aimedAtOne(battle: Battle, place: Participant, move: Move): Move {
  if (RETURNING[move.id] !== undefined) return {...move, target: 'normal', ignoreImmunity: false} as Move;
  if (!doubles(battle)) return move;
  if (SPREAD.includes(move.target) && !spreads(battle, place, move)) return {...move, target: 'normal', tracksTarget: true} as Move;
  if (move.smartTarget === true) return {...move, smartTarget: false} as Move;
  return move.target === 'randomNormal' ? {...move, target: 'normal'} : move;
}

function chargedOnEntry(battle: Battle, place: Participant): Battle {
  const vitals = vitalsAt(battle, place);
  if (vitals.item?.id !== BOOSTER_ENERGY) return energized(battle, place);
  const charged = energized(withVitalsAt(battle, place, {...vitals, boosts: NO_BOOSTS}), place);
  return withVitalsAt(charged, place, {...vitalsAt(charged, place), boosts: vitals.boosts});
}

function escapes(battle: Battle, place: Participant, move: Move, target: Participant): boolean {
  return tryHit(battle, place, move, target).stopped || immuneByType(engagement(battle, place, target), move);
}

function partnerDraws(battle: Battle, place: Participant, move: Move, target: Participant): boolean {
  if (!doubles(battle)) return false;
  const partner = foesOf(battle, place).find(foe => !samePlace(foe, target));
  return partner === undefined || !(fainted(vitalsAt(battle, partner)) || escapes(battle, place, move, partner));
}

type Opened = {
  readonly battle: Battle;
  readonly move: Move;
  readonly target: Participant;
  readonly mechanics: Mechanics;
  readonly order: Order;
  readonly returns: Distribution<number> | null;
};

function viewed(battle: Battle, place: Participant, move: Move, against: Participant | null): Participant | null {
  const declared = moveActionAt(battle.commitment, place).declaredTarget;
  if (SPREAD.includes(move.target)) {
    const foes = foesOf(battle, place);
    return against ?? declared ?? foes.find(foe => !fainted(vitalsAt(battle, foe))) ?? foes[0] ?? null;
  }
  const target = attacked(battle, place, move);
  return declared === null || samePlace(declared, target) || fainted(vitalsAt(battle, declared)) ? target : null;
}

const NOTHING_LANDS_THIS_TURN = 'futuremove';

function returned({over, times}: Returning, taken: number): number {
  if (taken === 0) return 0;
  return over === 'total' ? taken * times : Math.max(1, Math.floor((taken - 1) * times));
}

type Answered = {readonly battle: Battle; readonly returns: Distribution<number>};

function answered(declared: Battle, place: Participant, target: Participant, move: Move, crits: Crits): Answered | null {
  const returning = RETURNING[move.id]!;
  const foe = buildAt(declared, target).species.name;
  const hit = declaredMove(declared, target);
  if (hit.category === 'Status' || RETURNING[hit.id] !== undefined)
    refuse(`the move "${move.name}" returns the damage its user took, and "${hit.name}" from ${foe} deals none; name the move it answers`);
  if (hit.flags[NOTHING_LANDS_THIS_TURN] === 1 || hit.selfdestruct !== undefined) return null;
  const strike = opened(declared, target, crits, returning.over === 'total' ? 'last' : 'first', place);
  if (strike === null || !samePlace(strike.target, place)) return null;
  const striking = new Striking(strike, target, crits, returning.over);
  if (returning.answers !== null && striking.category() !== returning.answers) return null;
  const {types} = vitalsAt(strike.battle, target);
  return {
    battle: withVitalsAt(declared, target, {...vitalsAt(declared, target), types}),
    returns: map(striking.taken(returning.over === 'total' ? 2 : 1), String, taken => returned(returning, taken)),
  };
}

function opened(before: Battle, place: Participant, crits: Crits, order: Order = 'speed', against: Participant | null = null): Opened | null {
  let declared = before;
  const base = declaredMove(declared, place);
  answerable(base);
  steady(declared);
  let returns: Distribution<number> | null = null;
  if (RETURNING[base.id] !== undefined) {
    const prepared = repeated(declared, declared.build.mechanics, 0, order);
    const target = viewed(prepared, place, aimedAtOne(prepared, place, base), against);
    const answer = target === null ? null : answered(declared, place, target, base, crits);
    if (answer === null) return null;
    ({battle: declared, returns} = answer);
  }
  const entered = places(declared).reduce(chargedOnEntry, repeated(declared, declared.build.mechanics, 0, order));
  const stood = stanceTaken(charged(entered, place, base), place, base);
  bystanding(stood);
  const move = aimedAtOne(stood, place, modified(stood, place, base));
  const target = viewed(stood, place, move, against);
  if (target === null) return null;
  const later = order === 'speed' ? actionSpeed(stood, target) <= actionSpeed(stood, place) : order === 'first';
  let battle = withActive(stood, {user: place, ignoresAbility: ignoresAbility(stood, place, move), standing: [], pending: later ? [target] : []});
  if (fainted(vitalsAt(battle, target))) refuse(`there is nothing standing for "${move.name}" to hit`);
  const view = engagement(battle, place, target);
  if (FAILS[move.id]?.(view) === true || failsAsOneHitKnockout(view, move) || heldBack(battle, place, move) || forbidden(battle, place, move))
    return null;
  battle = typeShifted(battle, place, move);
  if (FAILS_ONCE_SHIFTED[move.id]?.(engagement(battle, place, target)) === true) return null;
  if (escapes(battle, place, move, target)) return null;
  if (SHATTERS.includes(move.id)) battle = shattered(battle, target);
  if (move.stealsBoosts === true) battle = robbed(battle, place, target);
  const aimed = base.smartTarget === true && partnerDraws(battle, place, move, target) ? ({...move, multihit: 1} as Move) : move;
  return {battle: burst(battle, place, aimed), move: aimed, target, mechanics: declared.build.mechanics, order, returns};
}

type Damage = {
  readonly amount: number;
  readonly weight: bigint;
  readonly eats: boolean;
  readonly strong: boolean;
  readonly mends: boolean;
  readonly slot: number;
  readonly move: Move;
};

type Damages = {readonly options: readonly Damage[]; readonly total: bigint; readonly chain: readonly Answering<'hit'>[] | null};

type Standing = {readonly index: number; readonly battle: Battle};

type Spot = {readonly standing: Standing; readonly hp: number; readonly dealt: number; readonly cover: number};

type Reached = {readonly standing: Standing; readonly healed: number};

type Rested = {readonly options: readonly (Reached & {readonly weight: bigint})[]; readonly total: bigint};

type Cloud = {readonly spots: ReadonlyMap<number, {readonly spot: Spot; readonly weight: bigint}>; readonly fallen: bigint; readonly total: bigint};

const FULL = 3;

const HPS = 2048;

const DEALS = 16384;

const COVERS = 1024;

const BROKEN = -1;

function coverOf(battle: Battle, place: Participant, target: Participant, move: Move): number {
  if (!behindSubstitute(battle, place, target, move)) return 0;
  const {volatiles} = vitalsAt(battle, target);
  const hp = getCondition(volatiles, SUBSTITUTE)?.state['hp'] ?? Math.max(1, Math.floor(buildAt(battle, target).stats.hp / 4));
  if (typeof hp !== 'number' || !Number.isInteger(hp) || hp < 1 || hp >= COVERS - 1) refuse(`a Substitute cannot have ${String(hp)} HP`);
  return hp;
}

function bandOf(hp: number, max: number): number {
  if (hp >= max) return FULL;
  if (hp * 2 > max) return 2;
  return hp * 4 > max ? 1 : 0;
}

function pooled(
  reached: readonly {readonly cloud: Cloud; readonly weight: bigint}[],
  total: bigint,
  ending: (spot: Spot) => Spot = spot => spot
): Cloud {
  const common = reached.reduce((sofar, {cloud}) => lcm(sofar, cloud.total), 1n);
  const gather = new Gather(common * total);
  for (const {cloud, weight} of reached) {
    const scale = weight * (common / cloud.total);
    gather.fell(cloud.fallen * scale);
    for (const {spot, weight: share} of cloud.spots.values()) gather.add(ending(spot), share * scale);
  }
  return gather.done();
}

class Gather {
  private readonly spots = new Map<number, {spot: Spot; weight: bigint}>();
  private fallen = 0n;

  constructor(private readonly total: bigint) {}

  add(spot: Spot, weight: bigint): void {
    if (spot.hp <= 0) {
      this.fallen += weight;
      return;
    }
    const key = ((spot.standing.index * HPS + spot.hp) * DEALS + spot.dealt) * COVERS + spot.cover - BROKEN;
    const held = this.spots.get(key);
    if (held === undefined) this.spots.set(key, {spot, weight});
    else held.weight += weight;
  }

  fell(weight: bigint): void {
    this.fallen += weight;
  }

  done(): Cloud {
    return {spots: this.spots, fallen: this.fallen, total: this.total};
  }
}

type Counts = 'dealt' | 'last' | 'total';

class Striking {
  private readonly place: Participant;
  private readonly target: Participant;
  private readonly move: Move;
  private readonly max: number;
  private readonly crits: Crits;
  private readonly mechanics: Mechanics;
  private readonly order: Order;
  private readonly returns: Distribution<number> | null;
  private readonly counts: Counts;
  private returned: number | null = null;
  private readonly wearsOut: boolean;
  private readonly members: readonly PokemonBuild[];
  private attacker: PokemonVitals;
  private repeats = 0;
  private readonly bond: boolean;
  private readonly second: PokemonVitals;
  private readonly several: boolean;
  private readonly exact: boolean;
  private readonly standings = new Map<string, Standing>();
  private readonly damages = new Map<string, Damages>();
  private readonly settles = new Map<number, Reached>();
  private readonly ends = new Map<number, Rested>();
  private readonly answering = new Map<number, boolean>();
  private readonly shielded = new Map<number, Standing>();
  private readonly cover: number;
  private readonly declared: Distribution<number>;
  readonly opening: Standing;
  readonly hp: number;

  constructor({battle, move, target, mechanics, order, returns}: Opened, place: Participant, crits: Crits, counts: Counts = 'dealt') {
    this.order = order;
    this.returns = returns;
    this.counts = counts;
    this.place = place;
    this.target = target;
    this.move = move;
    this.crits = crits;
    this.max = buildAt(battle, target).stats.hp;
    this.attacker = vitalsAt(battle, place);
    this.mechanics = mechanics;
    this.wearsOut =
      COUNTS_ITS_USES.includes(move.id) ||
      hasCondition(this.attacker.volatiles, GEM_BURST) ||
      this.attacker.terastallized === STELLAR ||
      wields(scope(battle, place), METRONOME);
    this.members = move.id === BEAT_UP ? joining(battle, place) : [];
    this.bond = bonded(battle, place, move);
    if (this.bond && dropsBetweenHits(move))
      refuse(`"${move.name}" changes a defence or a type between the two hits of Parental Bond, which this does not model`);
    this.second = this.bond ? afterOneHit(battle, place, move) : this.attacker;
    this.exact = READS_EXACT_HP.includes(move.id);
    this.declared =
      move.id === BEAT_UP
        ? certain(this.members.length, String)
        : spreads(battle, place, move)
          ? certain(1, String)
          : declaredHits(battle, place, move.multiaccuracy === true ? ({...move, multiaccuracy: false} as Move) : move);
    this.opening = this.standingAt(battle);
    this.several = [...this.declared.outcomes.values()].some(({value}) => value > 1);
    this.hp = vitalsAt(battle, target).hp;
    this.cover = coverOf(battle, place, target, move);
  }

  private standingAt(battle: Battle): Standing {
    const vitals = vitalsAt(battle, this.target);
    const {field} = battle.vitals;
    const conditions = sideVitals(battle, this.target.side).conditions.map(({id, state}) => `${id}${JSON.stringify(state)}`);
    const {status, ability} = vitalsAt(battle, this.place);
    const key = `${this.repeats}~${status?.id ?? ''}~${ability.id}~${pokemonKey(withHp(vitals, 1))}~${fieldKey(field)}~${conditions.join()}`;
    const known = this.standings.get(key);
    if (known !== undefined) return known;
    const standing = {index: this.standings.size, battle};
    this.standings.set(key, standing);
    return standing;
  }

  private at(standing: Standing, hp: number): Battle {
    const vitals = vitalsAt(standing.battle, this.target);
    return vitals.hp === hp ? standing.battle : withVitalsAt(standing.battle, this.target, withHp(vitals, hp));
  }

  private marked(battle: Battle): PokemonVitals {
    const now = vitalsAt(battle, this.place);
    const {ability} = now;
    const view = scope(battle, this.place);
    const cured = now.item !== null && CURES_A_BURN.includes(now.item.id) && wields(view, now.item.id) && edible(view);
    const status = cured ? this.attacker.status : now.status;
    return status === this.attacker.status && ability === this.attacker.ability ? this.attacker : {...this.attacker, status, ability};
  }

  private kept(battle: Battle, before: PokemonVitals, attacker = this.attacker): Battle {
    const vitals = vitalsAt(battle, this.target);
    const steady = {...vitals, hurtThisTurn: false, activeTurns: before.activeTurns, lastMove: before.lastMove, pp: before.pp};
    return withVitalsAt(withVitalsAt(battle, this.target, steady), this.place, attacker);
  }

  private only(outcomes: Iterable<Battle>, before: PokemonVitals, what: string, attacker = this.attacker): Battle {
    let found: Battle | null = null;
    let key = '';
    for (const outcome of outcomes) {
      const battle = this.kept(outcome, before, attacker);
      const next = `${vitalsAt(battle, this.target).hp}@${this.standingAt(battle).index}`;
      if (found !== null && next !== key) refuse(`what ${what} leaves behind is random, which repeated uses of "${this.move.name}" do not model`);
      found = battle;
      key = next;
    }
    if (found === null) throw new Error(`${what} reached no state`);
    return found;
  }

  private hit(index: number): Move {
    if (this.move.id === BEAT_UP)
      return memberPower(this.opening.battle.build.gen, {...this.move, multihit: this.members.length}, this.members[index]!);
    if (RISING.includes(this.move.id)) return {...this.move, basePower: this.move.basePower * (index + 1)};
    return this.bond && index > 0 ? bondedHit(this.move) : this.move;
  }

  private damagesFrom(start: Spot, spot: Spot, index: number): Damages {
    const band = (held: Spot): string => `${held.standing.index}:${this.exact ? held.hp : bandOf(held.hp, this.max)}`;
    const key = `${band(start)}|${band(spot)}|${index}|${this.returned}`;
    const known = this.damages.get(key);
    if (known !== undefined) return known;
    const found = this.damagesBetween(this.at(start.standing, start.hp), this.at(spot.standing, spot.hp), index);
    this.damages.set(key, found);
    return found;
  }

  private damagesBetween(first: Battle, stood: Battle, hitting: number): Damages {
    const battle = this.bond && hitting > 0 ? this.bonding(stood, this.covers(first)) : stood;
    const substitute = this.covers(battle);
    const view = engagement(battle, this.place, this.target);
    const interceptions = interceptors(view).filter(entry => entry.damageTaken !== undefined);
    const chain = interceptions.length === 0 || substitute ? null : interceptions;
    const options: Damage[] = [];
    let total = 0n;
    for (const [index, {move, weight, mends = false, deals}] of variantsOf(battle, this.place, this.target, this.hit(hitting)).entries()) {
      const slot = ALIKE.includes(move.id) ? 0 : index;
      const fixed = mends ? 0 : (deals ?? this.fixed(battle, move));
      if (fixed !== null) {
        const share = weight * ROLLS * (mends ? this.critShare(battle, move) : 1n);
        options.push({amount: fixed, weight: share, eats: false, strong: false, mends, slot, move});
        total += share;
        continue;
      }
      const typeMod = typeModOf(battle, this.place, move, this.target, first);
      const chances = critical(battle, this.place, move, this.target);
      const certainly = chances.outcomes.size === 1;
      for (const crit of chances.outcomes.values()) {
        if (!certainly && this.crits === 'guaranteed' && crit.value) continue;
        const rolls = damagesAt(battle, this.place, move, {crit: crit.value, typeMod, substitute}, this.target);
        const eats = weakened(view, move, {crit: crit.value, typeMod, substitute});
        const scale = (weight * (this.crits === 'guaranteed' ? 1n : crit.weight) * ROLLS) / rolls.total;
        for (const roll of rolls.outcomes.values()) {
          options.push({amount: roll.value, weight: roll.weight * scale, eats, strong: typeMod > 0, mends, slot, move});
          total += roll.weight * scale;
        }
      }
    }
    return {options, total, chain};
  }

  private covers(battle: Battle): boolean {
    return behindSubstitute(battle, this.place, this.target, this.move);
  }

  private bonding(battle: Battle, spared: boolean): Battle {
    return withVitalsAt(withVitalsAt(battle, this.place, {...vitalsAt(battle, this.place), boosts: this.second.boosts}), this.target, {
      ...vitalsAt(battle, this.target),
      hurtThisTurn: !spared,
    });
  }

  private critShare(battle: Battle, move: Move): bigint {
    return this.crits === 'guaranteed' ? 1n : critical(battle, this.place, move, this.target).total;
  }

  private fixed(battle: Battle, move: Move): number | null {
    if (this.returned !== null) return this.returned;
    if (move.ohko !== undefined) return this.max;
    const own = FIXED[move.id];
    if (own !== undefined) return own(engagement(battle, this.place, this.target));
    if (typeof move.damage === 'number') return move.damage;
    return move.damage === 'level' ? buildAt(battle, this.place).level : null;
  }

  private uncovered(standing: Standing, broken: boolean): Standing {
    const slot = standing.index * 2 + (broken ? 1 : 0);
    let next = this.shielded.get(slot);
    if (next === undefined) {
      const {battle} = standing;
      const vitals = vitalsAt(battle, this.target);
      const pops = wields(scope(battle, this.target), AIR_BALLOON);
      next = this.standingAt(
        withVitalsAt(battle, this.target, {
          ...vitals,
          item: pops ? null : vitals.item,
          volatiles: broken ? vitals.volatiles.filter(({id}) => id !== SUBSTITUTE) : vitals.volatiles,
        })
      );
      this.shielded.set(slot, next);
    }
    return next;
  }

  private absorbed(spot: Spot, amount: number): Spot {
    const cover = spot.cover - amount;
    return {
      ...spot,
      standing: this.uncovered(spot.standing, cover <= 0),
      dealt: this.counts === 'dealt' ? spot.dealt + amount : this.counts === 'last' ? 0 : spot.dealt,
      cover: cover <= 0 ? BROKEN : cover,
    };
  }

  private struckBy(spot: Spot, damage: Damage, chain: Damages['chain'], index: number): Spot {
    if (damage.mends) return {...spot, hp: Math.min(this.max, spot.hp + Math.round(this.max / 4))};
    if (spot.cover > 0) return this.absorbed(spot, damage.amount);
    const {move} = damage;
    const endurance: Endurance =
      chain === null
        ? {damage: damage.amount, consumesItem: false}
        : enduring(chain, engagement(this.at(spot.standing, spot.hp), this.place, this.target), move, damage.amount);
    const taken = SPARES.includes(move.id) ? Math.min(endurance.damage, spot.hp - 1) : endurance.damage;
    const left = spot.hp - taken;
    const dealt = this.counts === 'dealt' ? spot.dealt + damage.amount : this.counts === 'last' ? taken + 1 : spot.dealt + taken;
    if (left <= 0) return {standing: spot.standing, hp: 0, dealt, cover: 0};
    const busts = endurance.busts === true;
    const flags =
      (endurance.consumesItem ? 1 : 0) + (busts ? 2 : 0) + (damage.eats ? 4 : 0) + (taken > 0 ? 8 : 0) + (damage.strong ? 16 : 0) + damage.slot * 32;
    const band = bandOf(left, this.max);
    const key = ((spot.standing.index * 4 + band) * MOST_HITS + index) * FLAGS + flags;
    const settle = (at: number): Reached => {
      let settled = this.settles.get(at);
      if (settled === undefined) {
        settled = this.settledAfter(this.at(spot.standing, spot.hp), {...endurance, damage: taken}, damage);
        this.settles.set(at, settled);
      }
      return settled;
    };
    let settled = settle(key);
    if (settled.healed > 0 && band > 1) settled = settle((left + 1) * EXACTLY + key);
    return {standing: settled.standing, hp: Math.min(this.max, left + settled.healed), dealt, cover: 0};
  }

  private settledAfter(battle: Battle, endurance: Endurance, {eats, strong, move}: Damage): Reached {
    const before = vitalsAt(battle, this.target);
    const fed = eats ? eatenAt(battle, this.target) : battle;
    const bare = struck(fed, this.target, endurance);
    const left = vitalsAt(bare, this.target).hp;
    const marked = leftOnTheHit(bare, this.place, this.target, move);
    const hurt = this.barbed(strong ? this.enigmatic(marked) : marked, move);
    const responses = [...punished(hurt, this.place, this.target, move, endurance.damage, battle).outcomes.values()].map(({value}) => value);
    const carries = this.several && new Set(responses.map(value => this.scars(value))).size === 1;
    const answered = responses.map(value =>
      updated(
        this.kept(seeded(battle, leftAfterTheHit(value, this.place, this.target, move), this.target), before, this.marked(carries ? value : battle))
      )
    );
    const after = this.only(answered, before, 'the hit', this.marked(carries ? answered[0]! : battle));
    return {standing: this.standingAt(after), healed: vitalsAt(after, this.target).hp - left};
  }

  private scarred({battle}: Standing): boolean {
    return this.several && this.marked(battle) !== this.attacker;
  }

  private scars(battle: Battle): string {
    const {status, ability} = vitalsAt(battle, this.place);
    return `${status?.id ?? ''}~${ability.id}`;
  }

  private enigmatic(battle: Battle): Battle {
    const view = scope(battle, this.target);
    if (!wields(view, ENIGMA_BERRY) || !edible(view)) return battle;
    const share = maxhp(selfBuild(view)) / 4;
    return eatenAt(mended(battle, this.target, hasAbility(view, RIPEN) ? Math.trunc(share) * 2 : share), this.target);
  }

  private barbed(battle: Battle, move: Move): Battle {
    return makesContact(move) && wields(scope(battle, this.target), STICKY_BARB) ? taken(battle, this.target, this.place) : battle;
  }

  private sideTaken(battle: Battle): Move['category'] {
    if (this.move.id !== SHELL_SIDE_ARM) return this.move.category;
    const [side, other] = shellSides(engagement(battle, this.place, this.target), this.move);
    if (other !== undefined) refuse(`"${this.move.name}" could strike on either side here, and only one sets off the berry`);
    return side!.category;
  }

  private bolstered(battle: Battle): Battle {
    const view = scope(battle, this.target);
    const {item} = selfVitals(view);
    const berry = item === null ? undefined : AFTER_THE_MOVE[item.id];
    if (berry === undefined || !wields(view, item!.id) || suppressedBy(battle, this.place, this.move)) return battle;
    if (berry.category !== this.sideTaken(battle) || !edible(view)) return battle;
    return eating(battle, this.target, {eaten: () => ({kind: 'boost', boosts: berry.boosts, state: null})});
  }

  private afterwards(start: Spot, spot: Spot): Spot {
    if (spot.cover !== 0) return {...spot, cover: Math.max(0, spot.cover)};
    if (!this.answers(spot.standing) && !this.scarred(spot.standing)) return spot;
    const battle = this.at(spot.standing, spot.hp);
    const turned = recolored(halfway(battle, this.place, this.target, this.move, start.hp - spot.hp), this.place, this.target, this.move);
    const after = this.kept(restored(this.bolstered(turned), this.target), vitalsAt(battle, this.target));
    return {...spot, standing: this.standingAt(after), hp: vitalsAt(after, this.target).hp};
  }

  private answers({index, battle}: Standing): boolean {
    let known = this.answering.get(index);
    if (known === undefined) {
      const {item} = vitalsAt(battle, this.target);
      known =
        (item !== null && (item.id === WHITE_HERB || AFTER_THE_MOVE[item.id] !== undefined)) ||
        consultedIn(engagement(battle, this.place, this.target), 'hit').some(
          ({role, entry}) => role === 'target' && (entry.halfway !== undefined || entry.recolors !== undefined)
        );
      this.answering.set(index, known);
    }
    return known;
  }

  private begun(): Spot {
    return {standing: this.opening, hp: this.hp, dealt: 0, cover: this.cover};
  }

  opened(): Cloud {
    const gather = new Gather(1n);
    gather.add(this.begun(), 1n);
    return gather.done();
  }

  private stepped(start: Spot, cloud: Cloud, index: number, lives: boolean): Cloud {
    const steps = [...cloud.spots.values()].map(({spot, weight}) => ({spot, weight, from: this.damagesFrom(start, spot, index)}));
    const common = steps.reduce((sofar, {from}) => lcm(sofar, from.total), 1n);
    const gather = new Gather(cloud.total * common);
    gather.fell(cloud.fallen * common);
    for (const {spot, weight, from} of steps) {
      const scale = weight * (common / from.total);
      for (const damage of from.options) {
        const next = this.struckBy(spot, damage, from.chain, index);
        gather.add(lives && next.hp <= 0 ? {...next, hp: 1} : next, scale * damage.weight);
      }
    }
    return gather.done();
  }

  private usedFrom(start: Spot, opening: Cloud, lives: boolean): Cloud {
    if (this.returns === null) return this.landed(start, opening, lives);
    const reached = [...this.returns.outcomes.values()].map(({value, weight}) => {
      this.returned = value;
      return {cloud: value === 0 ? opening : this.landed(start, opening, lives), weight};
    });
    this.returned = null;
    return pooled(reached, this.returns.total);
  }

  private landed(start: Spot, opening: Cloud, lives: boolean): Cloud {
    const counts = [...this.declared.outcomes.values()].sort((a, b) => a.value - b.value);
    const most = counts[counts.length - 1]!.value;
    const reached: {readonly cloud: Cloud; readonly weight: bigint}[] = [];
    let cloud = opening;
    for (let index = 0; index < most; index++) {
      cloud = this.stepped(start, cloud, index, lives);
      const stopping = counts.find(({value}) => value === index + 1);
      if (stopping !== undefined) reached.push({cloud, weight: stopping.weight});
    }
    return pooled(reached, this.declared.total, spot => (lives ? spot : this.afterwards(start, spot)));
  }

  category(): Move['category'] {
    return this.sideTaken(this.opening.battle);
  }

  taken(uses: number): Distribution<number> {
    let cloud = this.opened();
    for (let use = 0; use < uses; use++) cloud = this.used(use === 0 ? cloud : this.rested(cloud));
    const held = [...cloud.spots.values()].map(({spot, weight}) => ({value: spot.dealt, weight}));
    return branch(cloud.fallen > 0n ? [...held, {value: 0, weight: cloud.fallen}] : held, String);
  }

  dealtOnce(): Distribution<number> {
    const start = this.begun();
    const once = [...this.declared.outcomes.values()];
    if (this.returns === null && once.length === 1 && once[0]!.value === 1) {
      return branch(
        this.damagesFrom(start, start, 0).options.map(({amount, weight}) => ({value: amount, weight})),
        String
      );
    }
    const cloud = this.usedFrom(start, this.opened(), true);
    return branch(
      [...cloud.spots.values()].map(({spot, weight}) => ({value: spot.dealt, weight})),
      String
    );
  }

  private alike(cloud: Cloud): readonly {readonly start: Spot; readonly held: Cloud}[] {
    const groups = new Map<number, {start: Spot; gather: Gather}>();
    for (const {spot, weight} of cloud.spots.values()) {
      const {index} = spot.standing;
      const own = this.exact || this.answers(spot.standing);
      const key = index * HPS + (own ? HPS / 2 + spot.hp : bandOf(spot.hp, this.max));
      let group = groups.get(key);
      if (group === undefined) {
        group = {start: spot, gather: new Gather(cloud.total)};
        groups.set(key, group);
      }
      group.gather.add(spot, weight);
    }
    return [...groups.values()].map(({start, gather}) => ({start, held: gather.done()}));
  }

  private stripping(cloud: Cloud): Cloud {
    if (this.move.stealsBoosts !== true) return cloud;
    const gather = new Gather(cloud.total);
    gather.fell(cloud.fallen);
    for (const {spot, weight} of cloud.spots.values())
      gather.add({...spot, standing: this.standingAt(stripped(spot.standing.battle, this.target))}, weight);
    return gather.done();
  }

  used(cloud: Cloud): Cloud {
    const uses = this.alike(this.stripping(cloud)).map(({start, held}) => this.usedFrom(start, held, false));
    const common = uses.reduce((sofar, {total}) => lcm(sofar, total), cloud.total);
    const gather = new Gather(common);
    gather.fell(cloud.fallen * (common / cloud.total));
    for (const from of uses) {
      const scale = common / from.total;
      gather.fell(from.fallen * scale);
      for (const {spot, weight} of from.spots.values()) gather.add(this.counts === 'dealt' ? {...spot, dealt: 0} : spot, weight * scale);
    }
    return gather.done();
  }

  rested(cloud: Cloud): Cloud {
    const rests = [...cloud.spots.values()].map(({spot, weight}) => ({spot, weight, ended: this.endedAt(spot)}));
    const common = rests.reduce((sofar, {ended}) => lcm(sofar, ended.total), 1n);
    const gather = new Gather(cloud.total * common);
    gather.fell(cloud.fallen * common);
    for (const {spot, weight, ended} of rests) {
      const scale = weight * (common / ended.total);
      for (const {standing, healed, weight: share} of ended.options) {
        gather.add({...spot, standing, hp: Math.min(this.max, spot.hp + healed)}, scale * share);
      }
    }
    return this.wearsOut ? this.worn(gather.done()) : gather.done();
  }

  private worn(cloud: Cloud): Cloud {
    this.repeats += 1;
    this.attacker = {...this.attacker, volatiles: this.attacker.volatiles.filter(({id}) => id !== GEM_BURST)};
    const gather = new Gather(cloud.total);
    gather.fell(cloud.fallen);
    for (const {spot, weight} of cloud.spots.values()) {
      const battle = withVitalsAt(this.at(spot.standing, spot.hp), this.place, this.attacker);
      gather.add({...spot, standing: this.standingAt(repeated(battle, this.mechanics, this.repeats, this.order))}, weight);
    }
    return gather.done();
  }

  private endedAt(spot: Spot): Rested {
    const band = bandOf(spot.hp, this.max);
    const probed = this.endedFrom(spot.standing, band, (PROBED[band] ?? ((max: number) => max))(this.max));
    if (probed.options.every(({healed, standing}) => healed === 0 && standing === spot.standing)) return probed;
    const berry = vitalsAt(spot.standing.battle, this.target).item?.isBerry === true;
    return berry ? this.endedFrom(spot.standing, FULL + spot.hp, spot.hp) : probed;
  }

  private endedFrom(standing: Standing, slot: number, hp: number): Rested {
    const key = standing.index * HPS + slot;
    const known = this.ends.get(key);
    if (known !== undefined) return known;
    const {active} = standing.battle;
    const battle = withoutActive(this.at(standing, hp));
    const before = vitalsAt(battle, this.target);
    const {outcomes, total} = residuals(battle);
    const options = [...outcomes.values()].map(({value, weight}) => {
      const after = this.kept(value, before);
      const left = vitalsAt(after, this.target).hp;
      return {
        standing: left <= 0 ? standing : this.standingAt(active === undefined ? after : withActive(after, active)),
        healed: left - hp,
        weight,
      };
    });
    const rested = {options, total};
    this.ends.set(key, rested);
    return rested;
  }
}

const ROLLS = 16n;

const MOST_HITS = 16;

const FLAGS = 128;

const EXACTLY = 2 ** 36;

function joining(battle: Battle, place: Participant): readonly PokemonBuild[] {
  const {pokemon, active} = sideVitals(battle, place.side);
  const {team} = sideBuild(battle, place.side);
  return team.filter((_build, index) => {
    const vitals = pokemon[index]!;
    return index === active[place.position] || (!fainted(vitals) && vitals.status === null);
  });
}

const PROBED: readonly ((max: number) => number)[] = [
  max => Math.max(1, Math.floor(max / 4)),
  max => Math.max(1, Math.floor(max / 2)),
  max => Math.max(1, Math.floor((max * 3) / 4)),
];

export function strikeTarget(battle: Battle, place: Participant): Participant {
  const strike = opened(battle, place, 'guaranteed');
  const foes = foesOf(battle, place);
  return strike?.target ?? moveActionAt(battle.commitment, place).declaredTarget ?? foes.find(foe => !fainted(vitalsAt(battle, foe))) ?? foes[0]!;
}

export function strikeDamage(battle: Battle, place: Participant, options: StrikeOptions = {}): Distribution<number> {
  const crits = options.crits ?? 'guaranteed';
  const strike = opened(battle, place, crits);
  if (strike === null) return certain(0, String);
  return new Striking(strike, place, crits).dealtOnce();
}

export function knockout(battle: Battle, place: Participant, options: KnockoutOptions = {}): Knockout | null {
  const crits = options.crits ?? 'guaranteed';
  const strike = opened(battle, place, crits);
  if (strike === null || SPARES.includes(strike.move.id)) return null;
  const striking = new Striking(strike, place, crits);
  const within = options.within ?? WITHIN;
  let cloud = striking.opened();
  for (let uses = 1; uses <= within; uses++) {
    cloud = striking.used(cloud);
    if (cloud.fallen > 0n) return {uses, chance: rational(cloud.fallen, cloud.total)};
    if (uses < within) cloud = striking.rested(cloud);
  }
  return null;
}
