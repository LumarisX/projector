import type {ID, Move, Specie} from '@pkmn/data';
import {ABILITIES as MECHANIC_ABILITIES, CONDITIONS, ITEMS as MECHANIC_ITEMS, STRONG_WEATHERS, typeBlocks} from '../mechanics';
import type {BattleSpec, ConditionSpec, FieldSpec, PokemonSpec, SideSpec} from '../spec';
import {inferredLayers, mechanicsOf, resolve} from '../spec';
import {participant} from '../state';
import {actsOnStart, executeMove} from '../turn';
import {gen} from './dex';
import {SCENARIOS, settledEntries, settledPlacements, type Placement, type Site} from './scenarios';

export type Draw = {
  readonly seed: number;
  readonly spec: BattleSpec;
  readonly describes: string;
};

export function stream(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let drawn = Math.imul(state ^ (state >>> 15), 1 | state);
    drawn = (drawn + Math.imul(drawn ^ (drawn >>> 7), 61 | drawn)) ^ drawn;
    return ((drawn ^ (drawn >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(next: () => number, options: readonly T[]): T {
  return options[Math.floor(next() * options.length) % options.length]!;
}

function chance(next: () => number, numerator: number, denominator: number): boolean {
  return next() * denominator < numerator;
}

const ATTACKER = participant(0, 0);

const NEUTRAL = 'Natural Cure';

function answers(spec: BattleSpec): boolean {
  try {
    executeMove(resolve(spec), ATTACKER);
    return true;
  } catch {
    return false;
  }
}

const PROBED = 'Blissey';

function probe(species: string, move: string): BattleSpec {
  return {
    gen,
    p1: {team: {species, ability: NEUTRAL}, action: move},
    p2: {team: {species: PROBED, ability: NEUTRAL}, action: 'Splash'},
  };
}

function reachesProbe(move: Move): boolean {
  const probed = gen.species.get(PROBED);
  return probed !== undefined && hits(move, probed);
}

function plainly(move: Move): boolean {
  return (
    move.category !== 'Status' &&
    move.basePower > 0 &&
    move.target === 'normal' &&
    move.priority === 0 &&
    move.accuracy === 100 &&
    move.multihit === undefined &&
    (move.secondaries ?? []).length === 0 &&
    move.self === undefined &&
    move.selfBoost === undefined &&
    move.drain === undefined &&
    move.recoil === undefined &&
    move.flags['gravity'] !== 1 &&
    move.type !== 'Ground' &&
    (move as unknown as {readonly ignoreAbility?: boolean}).ignoreAbility !== true
  );
}

export const MOVES: readonly Move[] = [...gen.moves].filter(move => plainly(move) && reachesProbe(move) && answers(probe('Mew', move.name)));

function usable(species: Specie): boolean {
  return species.num > 0 && !species.isNonstandard && species.nfe === false && !species.name.includes('-');
}

function spread(candidates: readonly Specie[]): readonly Specie[] {
  const bySpeed = new Map<number, Specie>();
  for (const species of candidates) if (!bySpeed.has(species.baseStats.spe)) bySpeed.set(species.baseStats.spe, species);
  return [...bySpeed.values()].sort((a, b) => a.baseStats.spe - b.baseStats.spe);
}

export const SPECIES: readonly Specie[] = spread([...gen.species].filter(usable).filter(species => answers(probe(species.name, 'Tackle'))));

function firesOnEntry(id: string): boolean {
  const entry = MECHANIC_ABILITIES[id];
  return entry !== undefined && (actsOnStart(entry) || entry.oncePerBattle === true || entry.transformsOnEntry === true);
}

export const ABILITIES: readonly string[] = settledEntries('ability').filter(
  id => MECHANIC_ABILITIES[id]?.unreviewed === undefined && !firesOnEntry(id) && gen.abilities.get(id) !== undefined
);

export const ITEMS: readonly string[] = settledEntries('item').filter(
  id => MECHANIC_ITEMS[id]?.unreviewed === undefined && SCENARIOS['item']?.[id]?.paired === undefined
);

export const PLACEMENTS: readonly Placement[] = settledPlacements().filter(
  placement =>
    CONDITIONS[placement.id]?.unreviewed === undefined &&
    !STRONG_WEATHERS.includes(placement.id as ID) &&
    SCENARIOS['condition']?.[placement.id]?.paired === undefined
);

function hits(move: Move, target: Specie): boolean {
  const chart = gen.types.get(move.type);
  if (chart === undefined) return false;
  return target.types.every(type => chart.effectiveness[type] !== 0);
}

function two<T>(next: () => number, options: readonly T[]): readonly [T, T] {
  const first = Math.floor(next() * options.length) % options.length;
  let second = Math.floor(next() * (options.length - 1)) % (options.length - 1);
  if (second >= first) second += 1;
  return [options[first]!, options[second]!];
}

function held(next: () => number, quiet: boolean, turn: number): {readonly item?: string} {
  return chance(next, 1, 2) ? {item: strata(quiet ? MUTE_ITEMS : ITEMS, turn)} : {};
}

function hurt(next: () => number, species: Specie): {readonly hp?: number} {
  if (!chance(next, 1, 2)) return {};
  const full = gen.stats.calc('hp', species.baseStats.hp, 31, 0, 100);
  return {hp: Math.max(1, Math.floor(full * (0.25 + next() * 0.5)))};
}

function borne(placements: readonly Placement[], site: Site): readonly ConditionSpec[] {
  return placements.filter(placement => placement.site === site).map(placement => placement.spec);
}

function settles(species: Specie, placement: Placement): boolean {
  return placement.site !== 'status' || !typeBlocks(mechanicsOf(inferredLayers(gen)).knobs, placement.id as ID, species.types);
}

const TOLERANT: readonly string[] = ABILITIES.filter(id => MECHANIC_ABILITIES[id]?.blocksStatus === undefined);

const UNCURING: readonly string[] = ABILITIES.filter(id => MECHANIC_ABILITIES[id]?.cures === undefined);

const IDLE_AT_END: readonly string[] = ABILITIES.filter(id => MECHANIC_ABILITIES[id]?.residual === undefined);

function countsDown(placements: readonly Placement[]): boolean {
  return placements.some(placement => CONDITIONS[placement.id]?.faintsAtEnd === true);
}

function strata<T>(options: readonly T[], turn: number): T {
  return options[((turn % options.length) + options.length) % options.length]!;
}

function member(next: () => number, species: Specie, borneHere: readonly Placement[], quiet: boolean, turn: number): PokemonSpec {
  const placements = borneHere.filter(placement => settles(species, placement));
  const status = borne(placements, 'status')[0];
  const volatiles = borne(placements, 'volatile');
  const open = quiet ? MUTE_ABILITIES : ABILITIES;
  const statusTolerated = status === undefined ? open : open.filter(id => TOLERANT.includes(id));
  const tolerated = status === undefined && volatiles.length === 0 ? statusTolerated : statusTolerated.filter(id => UNCURING.includes(id));
  const abilities = countsDown(placements) ? tolerated.filter(id => IDLE_AT_END.includes(id)) : tolerated;
  return {
    species: species.name,
    ability: strata(abilities, turn),
    ...held(next, quiet, turn),
    ...hurt(next, species),
    ...(status === undefined ? {} : {status}),
    ...(volatiles.length === 0 ? {} : {volatiles}),
  };
}

function sideOf(next: () => number, species: Specie, action: string, placements: readonly Placement[], quiet: boolean, turn: number): SideSpec {
  const carried = borne(placements, 'side');
  const built: SideSpec = {team: member(next, species, placements, quiet, turn), action};
  return carried.length === 0 ? built : {...built, conditions: carried};
}

function fieldOf(placements: readonly Placement[]): FieldSpec | undefined {
  const weather = borne(placements, 'weather')[0];
  const terrain = borne(placements, 'terrain')[0];
  const pseudoWeather = borne(placements, 'pseudoWeather');
  if (weather === undefined && terrain === undefined && pseudoWeather.length === 0) return undefined;
  return {
    ...(weather === undefined ? {} : {weather}),
    ...(terrain === undefined ? {} : {terrain}),
    ...(pseudoWeather.length === 0 ? {} : {pseudoWeather}),
  };
}

const QUIET = 'Splash';

function speaks(entry: {readonly disables?: unknown} | undefined): boolean {
  return entry?.disables !== undefined;
}

const MUTE_ABILITIES: readonly string[] = ABILITIES.filter(id => !speaks(MECHANIC_ABILITIES[id]));

const MUTE_ITEMS: readonly string[] = ITEMS.filter(id => !speaks(MECHANIC_ITEMS[id]));

const MUTE_PLACEMENTS: readonly Placement[] = PLACEMENTS.filter(placement => !speaks(CONDITIONS[placement.id]));

const CONDITIONS_PER_BATTLE = 2;

type Scattered = {readonly p1: readonly Placement[]; readonly p2: readonly Placement[]; readonly field: readonly Placement[]};

function scatter(next: () => number, quiet: boolean): Scattered {
  const p1: Placement[] = [];
  const p2: Placement[] = [];
  const field: Placement[] = [];
  const taken = new Set<string>();
  const pool = quiet ? MUTE_PLACEMENTS : PLACEMENTS;
  for (let i = 0; i < CONDITIONS_PER_BATTLE; i++) {
    if (!chance(next, 1, 2)) continue;
    const placement = pick(next, pool);
    if (taken.has(placement.id)) continue;
    taken.add(placement.id);
    if (placement.site === 'weather' || placement.site === 'terrain' || placement.site === 'pseudoWeather') field.push(placement);
    else (chance(next, 1, 2) ? p1 : p2).push(placement);
  }
  return {p1, p2, field};
}

function aimedAt(next: () => number, attacker: Specie, target: Specie, sameType: boolean): string {
  const legal = MOVES.filter(move => hits(move, target));
  const stab = legal.filter(move => attacker.types.includes(move.type));
  return pick(next, sameType && stab.length > 0 ? stab : legal).name;
}

export function draw(seed: number): Draw {
  const next = stream(seed);
  const quiet = !chance(next, 1, 4);
  const sameType = seed % 2 === 0;
  const [first, second] = two(next, SPECIES);
  const scattered = scatter(next, quiet);
  const p1move = aimedAt(next, first, second, sameType);
  const p2move = quiet ? QUIET : aimedAt(next, second, first, sameType);
  const p1 = sideOf(next, first, p1move, scattered.p1, false, seed);
  const p2 = sideOf(next, second, p2move, scattered.p2, quiet, seed * STRIDE);
  const field = fieldOf(scattered.field);
  const spec: BattleSpec = field === undefined ? {gen, p1, p2} : {gen, p1, p2, field};
  return {seed, spec, describes: describe(spec)};
}

const STRIDE = 7;

function nameOf(condition: ConditionSpec): string {
  return typeof condition === 'string' ? condition : condition.id;
}

function describeSide(side: SideSpec): string {
  const team = Array.isArray(side.team) ? (side.team[0] as PokemonSpec) : (side.team as PokemonSpec);
  const worn = [
    team.ability,
    team.item,
    team.hp === undefined ? undefined : `${team.hp} hp`,
    team.status === undefined ? undefined : nameOf(team.status),
    ...(team.volatiles ?? []).map(nameOf),
    ...(side.conditions ?? []).map(nameOf),
  ].filter(entry => entry !== undefined);
  return `${team.species} [${worn.join(', ')}] ${String(side.action)}`;
}

export function describe(spec: BattleSpec): string {
  const field = spec.field;
  const around = [field?.weather, field?.terrain, ...(field?.pseudoWeather ?? [])].filter(entry => entry !== undefined).map(nameOf);
  return `${describeSide(spec.p1)} vs ${describeSide(spec.p2)}${around.length === 0 ? '' : ` in ${around.join(', ')}`}`;
}
