import {resolve} from '../spec';
import type {BattleSpec} from '../spec';
import {add, equals, map, reduce, support, toNumber, type Rational} from '../probability';
import type {Move} from '@pkmn/data';
import {consultedBy, knobsOf, scope, unselectableByRule, usedTwiceInARow} from '../mechanics';
import {BOOST_IDS, participant, shownBuild, vitalsAt} from '../state';
import type {BattleState, ConditionSet, ConditionState, Participant, PokemonBuild, PokemonVitals} from '../state';
import {executeMove, projectTurn} from '../turn';
import {cachedEnumeration, oracleScenario, stableStringify} from './oracle';
import type {BattleSnapshot, BoostsSnapshot, EffectSnapshot, PokemonSnapshot, SideSnapshot} from './oracle';

export const ATTACKER = participant(0, 0);

export const DEFENDER = participant(1, 0);

const MAX_RUNS = 400_000;

export function tallied(entries: Iterable<readonly [string, Rational]>): string {
  const totals = new Map<string, Rational>();
  for (const [state, share] of entries) totals.set(state, add(totals.get(state) ?? {numerator: 0n, denominator: 1n}, share));
  return [...totals]
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([state, share]) => `${state}@${toNumber(share).toFixed(10)}`)
    .join(' ');
}

function readback(vitals: PokemonVitals): string {
  return `${vitals.hp}:${vitals.item?.id ?? '-'}:${vitals.lastItem?.id ?? '-'}`;
}

function reported(pokemon: PokemonSnapshot): string {
  return `${pokemon.hp}:${pokemon.item || '-'}:${pokemon.lastItem || '-'}`;
}

export function projected(spec: BattleSpec): string {
  const reached = map(
    executeMove(resolve(spec), ATTACKER),
    String,
    execution => `${readback(vitalsAt(execution.battle, ATTACKER))}/${readback(vitalsAt(execution.battle, DEFENDER))}`
  );
  return tallied(support(reached).map(entry => [entry.value, entry.probability] as const));
}

export function simulated(spec: BattleSpec, mod?: string): string {
  const distribution = cachedEnumeration(oracleScenario(resolve(spec), mod), {maxRuns: MAX_RUNS});
  return tallied(
    distribution.outcomes.map(outcome => {
      const attacker = outcome.snapshot.sides[0]!.pokemon[0]!;
      const defender = outcome.snapshot.sides[1]!.pokemon[0]!;
      return [`${reported(attacker)}/${reported(defender)}`, outcome.probability] as const;
    })
  );
}

function effect(entry: ConditionState): EffectSnapshot {
  return {id: entry.id, state: entry.state, opaque: []};
}

function effects(set: ConditionSet): readonly EffectSnapshot[] {
  return set.map(effect);
}

function boosts(vitals: PokemonVitals): BoostsSnapshot {
  const table = {} as {[K in (typeof BOOST_IDS)[number]]: number};
  for (const id of BOOST_IDS) table[id] = vitals.boosts[id];
  return table as BoostsSnapshot;
}

function disabledIn(state: BattleState, place: Participant, move: Move): boolean {
  if (unselectableByRule(knobsOf(state), move, vitalsAt(state, place).activeTurns)) return true;
  if (usedTwiceInARow(move, vitalsAt(state, place).lastMove)) return true;
  const view = scope(state, place);
  return consultedBy(view, 'prevent').some(({entry}) => entry.disables?.(view, move) ?? false);
}

function snapshotPokemon(build: PokemonBuild, vitals: PokemonVitals, active: boolean, disabled: (move: Move) => boolean): PokemonSnapshot {
  const down = vitals.hp <= 0;
  return {
    species: build.species.name,
    active: active && !down,
    hp: vitals.hp,
    maxhp: build.stats.hp,
    fainted: down,
    status: vitals.status?.id ?? '',
    statusState: vitals.status === null ? null : effect(vitals.status),
    boosts: boosts(vitals),
    ability: vitals.ability.id,
    item: vitals.item?.id ?? '',
    lastItem: vitals.lastItem?.id ?? '',
    types: vitals.types,
    terastallized: vitals.terastallized,
    volatiles: effects(vitals.volatiles),
    activeTurns: vitals.activeTurns,
    hurtThisTurn: vitals.hurtThisTurn,
    usedItemThisTurn: vitals.usedItemThisTurn,
    chewing: vitals.chewing === null ? '' : `${vitals.chewing.berry.id}:${vitals.chewing.counter}`,
    lastMove: vitals.lastMove ?? '',
    busted: vitals.busted,
    spent: vitals.spent,
    abilityState: vitals.abilityState,
    moves: build.moves.map((slot, index) => ({
      id: slot.move.id,
      pp: vitals.pp[index]!,
      maxpp: slot.maxpp,
      disabled: active && !down && disabled(slot.move),
    })),
  };
}

function snapshotSide(state: BattleState, side: 0 | 1, requested: boolean): SideSnapshot {
  const build = state.build.sides[side];
  const vitals = state.vitals.sides[side];
  const order = [...vitals.active, ...build.team.map((_member, index) => index).filter(index => !vitals.active.includes(index))];
  return {
    id: build.id,
    pokemon: order.map(index => {
      const member = build.team[index]!;
      const held = vitals.pokemon[index]!;
      const shown = shownBuild(member, held);
      const position = vitals.active.indexOf(index);
      const asked = (move: Move) => requested && position >= 0 && disabledIn(state, {side, position}, move);
      return snapshotPokemon(shown, held, position >= 0, asked);
    }),
    conditions: effects(vitals.conditions),
  };
}

export function snapshotOf(state: BattleState, requested = false): BattleSnapshot {
  return {
    turn: state.vitals.turn,
    ended: false,
    winner: null,
    field: {
      weather: state.vitals.field.weather === null ? null : effect(state.vitals.field.weather),
      terrain: state.vitals.field.terrain === null ? null : effect(state.vitals.field.terrain),
      pseudoWeather: effects(state.vitals.field.pseudoWeather),
    },
    sides: [snapshotSide(state, 0, requested), snapshotSide(state, 1, requested)],
  };
}

const UNMODELLED = {ended: false, winner: null};

function awaitingReplacement(pokemon: PokemonSnapshot): PokemonSnapshot {
  return pokemon.fainted ? {...pokemon, status: '', statusState: null} : pokemon;
}

function benchOrdered(pokemon: readonly PokemonSnapshot[]): readonly PokemonSnapshot[] {
  const fielded = pokemon.filter(member => member.active);
  const benched = pokemon.filter(member => !member.active).sort((a, b) => (a.species < b.species ? -1 : a.species > b.species ? 1 : 0));
  return [...fielded, ...benched];
}

function comparable(snapshot: BattleSnapshot): string {
  const sides = snapshot.sides.map(side => ({...side, pokemon: benchOrdered(side.pokemon.map(awaitingReplacement))}));
  return stableStringify({...snapshot, ...UNMODELLED, sides});
}

type Tally = ReadonlyMap<string, Rational>;

function tallyOf(entries: Iterable<readonly [string, Rational]>): Tally {
  const totals = new Map<string, Rational>();
  for (const [state, share] of entries) totals.set(state, add(totals.get(state) ?? {numerator: 0n, denominator: 1n}, share));
  return totals;
}

function projectedTally(spec: BattleSpec): Tally {
  const opening = resolve(spec);
  const reached = support(projectTurn(opening));
  return tallyOf(
    reached.map(entry => [comparable(snapshotOf(entry.value, entry.value.vitals.turn > opening.vitals.turn)), entry.probability] as const)
  );
}

function simulatedTally(spec: BattleSpec, mod?: string): Tally {
  const distribution = cachedEnumeration(oracleScenario(resolve(spec), mod), {maxRuns: MAX_RUNS});
  return tallyOf(distribution.outcomes.map(outcome => [comparable(outcome.snapshot), outcome.probability] as const));
}

function flatten(value: unknown, path: string, into: Map<string, string>): void {
  if (value === null || typeof value !== 'object') {
    into.set(path, JSON.stringify(value) ?? 'null');
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((entry, index) => flatten(entry, `${path}[${index}]`, into));
    return;
  }
  for (const [name, entry] of Object.entries(value as {[key: string]: unknown})) flatten(entry, `${path}.${name}`, into);
}

function fields(snapshot: string): Map<string, string> {
  const flat = new Map<string, string>();
  flatten(JSON.parse(snapshot), '', flat);
  return flat;
}

function differingFields(mine: string, theirs: string): readonly string[] {
  const left = fields(mine);
  const right = fields(theirs);
  const named: string[] = [];
  for (const path of new Set([...left.keys(), ...right.keys()])) {
    const a = left.get(path) ?? 'absent';
    const b = right.get(path) ?? 'absent';
    if (a !== b) named.push(`${path}: projected ${a}, sim ${b}`);
  }
  return named.sort();
}

function nearest(wanted: string, options: Iterable<string>): string | null {
  let best: string | null = null;
  let fewest = Infinity;
  for (const option of options) {
    const apart = differingFields(wanted, option).length;
    if (apart < fewest) {
      fewest = apart;
      best = option;
    }
  }
  return best;
}

export function turnDifference(spec: BattleSpec, mod?: string): string | null {
  const mine = projectedTally(spec);
  const theirs = simulatedTally(spec, mod);
  for (const [state, share] of mine) {
    const found = theirs.get(state);
    if (found === undefined) {
      const closest = nearest(state, theirs.keys());
      const apart = closest === null ? ['nothing to compare against'] : differingFields(state, closest);
      return `projected a state the sim never reached (${toFixed(share)}):\n  ${apart.join('\n  ')}`;
    }
    if (!equals(found, share)) return `a state the sim weighs ${exactly(found)} was projected at ${exactly(share)}`;
  }
  for (const [state, share] of theirs) {
    if (mine.has(state)) continue;
    const closest = nearest(state, mine.keys());
    const apart = closest === null ? ['nothing to compare against'] : differingFields(closest, state);
    return `the sim reached a state that was never projected (${toFixed(share)}):\n  ${apart.join('\n  ')}`;
  }
  return null;
}

function toFixed(share: Rational): string {
  return toNumber(share).toFixed(10);
}

function exactly(share: Rational): string {
  const reduced = reduce(share);
  return `${reduced.numerator}/${reduced.denominator}`;
}

export function attackerHps(spec: BattleSpec): readonly number[] {
  const seen = new Set<number>();
  for (const entry of support(executeMove(resolve(spec), ATTACKER))) seen.add(vitalsAt(entry.value.battle, ATTACKER).hp);
  return [...seen].sort((a, b) => a - b);
}
