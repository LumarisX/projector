import {Generations} from '@pkmn/data';
import {Dex} from '@pkmn/dex';
import {Dex as SimDex} from '@pkmn/sim';
import {resolve} from '../../spec';
import {oracleScenario} from './adapt';
import {SOURCE_DEPENDENT, buildBattle} from './scenario';
import {snapshotBattle} from './snapshot';

const gen = new Generations(Dex).get(9);
const sim = SimDex.forGen(9);

const READS_A_SOURCE = /effectState\.source\b|effectState\.target\b/;

function handlerSource(condition: object): string {
  return Object.values(condition)
    .filter((value): value is (...args: unknown[]) => unknown => typeof value === 'function')
    .map(String)
    .join('\n');
}

function census(): readonly string[] {
  const found = new Set<string>();
  for (const move of sim.moves.all()) {
    if (move.condition && READS_A_SOURCE.test(handlerSource(move.condition))) found.add(move.id);
  }
  for (const id of Object.keys(sim.data.Conditions)) {
    const condition = sim.conditions.get(id);
    if (condition.exists && READS_A_SOURCE.test(handlerSource(condition))) found.add(condition.id);
  }
  return [...found].sort();
}

function setUp(volatiles: readonly string[]) {
  return buildBattle(
    oracleScenario(
      resolve({
        gen,
        p1: {team: {species: 'Greninja', volatiles}, action: 'Water Gun'},
        p2: {team: {species: 'Blissey'}, action: 'Splash'},
      })
    )
  );
}

describe('the list of volatiles the oracle will not set up is derived, not remembered', () => {
  it('matches a fresh scan of everything that reads a stored source or target', () => {
    expect(census()).toEqual([...SOURCE_DEPENDENT].sort());
  });

  it('finds enough of them to be worth asserting over', () => {
    expect(SOURCE_DEPENDENT.length).toBeGreaterThan(15);
  });
});

describe('a volatile a scenario asks for reaches the battle the sim builds', () => {
  it('applies it and reads it back', () => {
    const snapshot = snapshotBattle(setUp(['focusenergy']));
    expect(snapshot.sides[0]!.pokemon[0]!.volatiles.map(entry => entry.id)).toEqual(['focusenergy']);
  });

  it('carries the counters the spec set', () => {
    const battle = buildBattle(
      oracleScenario(
        resolve({
          gen,
          p1: {team: {species: 'Greninja', volatiles: [{id: 'confusion', state: {time: 3}}]}, action: 'Water Gun'},
          p2: {team: {species: 'Blissey'}, action: 'Splash'},
        })
      )
    );
    const confusion = snapshotBattle(battle).sides[0]!.pokemon[0]!.volatiles.find(entry => entry.id === 'confusion');
    expect(confusion?.state['time']).toBe(3);
  });

  it('refuses one whose behaviour depends on who applied it', () => {
    expect(() => setUp(['attract'])).toThrow(/depending on who applied it/);
  });

  it('refuses one this generation does not have', () => {
    expect(() => setUp(['focusenergy', 'notavolatile'])).toThrow(/no volatile "notavolatile"/);
  });
});
