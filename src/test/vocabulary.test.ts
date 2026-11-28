import {gen} from './dex';
import {resolve} from '../spec';
import type {BattleSnapshot, FieldSnapshot, MoveSlotSnapshot, OracleScenario, PokemonSnapshot, SideSnapshot} from './oracle';
import {oracleScenario, runTurn} from './oracle';
import type {BattleVitals, FieldVitals, PokemonVitals, SideVitals} from '../state';

type Home<V> = keyof V | readonly (keyof V)[] | 'build' | 'derived' | 'elsewhere';

type Origin<T, V> = {readonly [K in keyof T]-?: Home<V>};

const POKEMON: Origin<PokemonSnapshot, PokemonVitals> = {
  species: ['megaEvolved', 'forme'],
  maxhp: 'build',
  fainted: 'derived',
  active: 'elsewhere',
  moves: 'elsewhere',
  hp: 'hp',
  status: 'status',
  statusState: 'status',
  boosts: 'boosts',
  ability: 'ability',
  item: 'item',
  lastItem: 'lastItem',
  types: 'types',
  terastallized: 'terastallized',
  volatiles: 'volatiles',
  activeTurns: 'activeTurns',
  hurtThisTurn: 'hurtThisTurn',
  usedItemThisTurn: 'usedItemThisTurn',
  chewing: 'chewing',
  lastMove: 'lastMove',
  busted: 'busted',
  spent: 'spent',
  abilityState: 'abilityState',
};

const MOVE_SLOT: Origin<MoveSlotSnapshot, Pick<PokemonVitals, 'pp'>> = {
  id: 'build',
  maxpp: 'build',
  disabled: 'derived',
  pp: 'pp',
};

const SIDE: Origin<SideSnapshot, SideVitals> = {
  id: 'build',
  pokemon: 'pokemon',
  conditions: 'conditions',
};

const FIELD: Origin<FieldSnapshot, FieldVitals> = {
  weather: 'weather',
  terrain: 'terrain',
  pseudoWeather: 'pseudoWeather',
};

const BATTLE: Origin<BattleSnapshot, BattleVitals> = {
  ended: 'derived',
  winner: 'derived',
  turn: 'turn',
  field: 'field',
  sides: 'sides',
};

const POKEMON_VITALS: {readonly [K in keyof PokemonVitals]-?: true} = {
  hp: true,
  status: true,
  boosts: true,
  ability: true,
  item: true,
  lastItem: true,
  types: true,
  terastallized: true,
  megaEvolved: true,
  activeTurns: true,
  hurtThisTurn: true,
  usedItemThisTurn: true,
  chewing: true,
  lastMove: true,
  forme: true,
  busted: true,
  spent: true,
  abilityState: true,
  volatiles: true,
  pp: true,
};

const SIDE_VITALS: {readonly [K in keyof SideVitals]-?: true} = {active: true, pokemon: true, conditions: true};

const FIELD_VITALS: {readonly [K in keyof FieldVitals]-?: true} = {weather: true, terrain: true, pseudoWeather: true};

const BATTLE_VITALS: {readonly [K in keyof BattleVitals]-?: true} = {turn: true, field: true, sides: true};

const ELSEWHERE = new Set(['build', 'derived', 'elsewhere']);

type Homes = {readonly [key: string]: string | readonly string[]};

function unclassified(value: object, origin: Homes): string[] {
  return Object.keys(value).filter(name => origin[name] === undefined);
}

function targets(...origins: Homes[]): Set<string> {
  const named = new Set<string>();
  for (const origin of origins) {
    for (const home of Object.values(origin)) {
      for (const each of typeof home === 'string' ? [home] : home) if (!ELSEWHERE.has(each)) named.add(each);
    }
  }
  return named;
}

function unreached(modelled: object, ...origins: Homes[]): string[] {
  const named = targets(...origins);
  return Object.keys(modelled).filter(name => !named.has(name));
}

const scenario: OracleScenario = oracleScenario(
  resolve({
    gen,
    p1: {team: {species: 'Dragapult'}, action: 'Tackle'},
    p2: {team: {species: 'Blissey'}, action: 'Splash'},
  })
);

describe('the state model and the turn the sim finishes speak the same vocabulary', () => {
  const snapshot = runTurn(scenario).snapshot;
  const side = snapshot.sides[0]!;
  const pokemon = side.pokemon[0]!;
  const slot = pokemon.moves[0]!;

  it('gives every field a finished turn carries a home', () => {
    expect(unclassified(snapshot, BATTLE)).toEqual([]);
    expect(unclassified(snapshot.field, FIELD)).toEqual([]);
    expect(unclassified(side, SIDE)).toEqual([]);
    expect(unclassified(pokemon, POKEMON)).toEqual([]);
    expect(unclassified(slot, MOVE_SLOT)).toEqual([]);
  });

  it('varies nothing the oracle cannot see vary', () => {
    expect(unreached(POKEMON_VITALS, POKEMON, MOVE_SLOT)).toEqual([]);
    expect(unreached(FIELD_VITALS, FIELD)).toEqual([]);
    expect(unreached(BATTLE_VITALS, BATTLE)).toEqual([]);
  });

  it('places the active on the side, which is where switching will change it', () => {
    expect(unreached(SIDE_VITALS, SIDE)).toEqual(['active']);
    expect(POKEMON.active).toBe('elsewhere');
  });
});
