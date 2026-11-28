import {Dex as SimDex} from '@pkmn/sim';
import {gen} from '../test/dex';
import {UNKNOWN_ABILITY, unknownGen} from '../test/unknown';
import {resolve} from '../spec';
import type {BattleSpec, PokemonSpec, SideSpec} from '../spec';
import {participant} from '../state';
import {buildBattle, oracleScenario} from '../test/oracle';
import {modify, truncate} from '../mechanics';
import {actionSpeed} from './speed';

function side(team: PokemonSpec, conditions?: readonly string[]): SideSpec {
  return conditions === undefined ? {team, action: 'Tackle'} : {team, action: 'Tackle', conditions};
}

function reading(spec: BattleSpec): {projected: readonly number[]; sim: readonly number[]} {
  const battle = resolve(spec);
  const simulated = buildBattle(oracleScenario(battle));
  return {
    projected: [actionSpeed(battle, participant(0, 0)), actionSpeed(battle, participant(1, 0))],
    sim: [simulated.p1.active[0]!.getActionSpeed(), simulated.p2.active[0]!.getActionSpeed()],
  };
}

const PLAIN: PokemonSpec = {species: 'Dragapult'};
const SLOW: PokemonSpec = {species: 'Blissey'};

const cases: readonly {readonly name: string; readonly spec: BattleSpec}[] = [
  {name: 'no modifiers at all', spec: {gen, p1: side(PLAIN), p2: side(SLOW)}},
  {name: 'a positive speed boost', spec: {gen, p1: side({...PLAIN, boosts: {spe: 2}}), p2: side(SLOW)}},
  {name: 'a negative speed boost', spec: {gen, p1: side({...PLAIN, boosts: {spe: -1}}), p2: side(SLOW)}},
  {name: 'the boost ceiling', spec: {gen, p1: side({...PLAIN, boosts: {spe: 6}}), p2: side({...SLOW, boosts: {spe: -6}})}},
  {name: 'paralysis', spec: {gen, p1: side({...PLAIN, status: 'par'}), p2: side(SLOW)}},
  {name: 'a Choice Scarf', spec: {gen, p1: side({...PLAIN, item: 'Choice Scarf'}), p2: side(SLOW)}},
  {name: 'paralysis under a Choice Scarf', spec: {gen, p1: side({...PLAIN, item: 'Choice Scarf', status: 'par'}), p2: side(SLOW)}},
  {name: 'a Power Anklet', spec: {gen, p1: side({...PLAIN, item: 'Power Anklet'}), p2: side(SLOW)}},
  {
    name: 'paralysis applying after a Choice Scarf rather than inside its chain',
    spec: {gen, p1: side({...SLOW, item: 'Choice Scarf', status: 'par', boosts: {spe: -1}}), p2: side(PLAIN)},
  },
  {
    name: 'paralysis applying after a Power Anklet rather than inside its chain',
    spec: {gen, p1: side({...SLOW, item: 'Power Anklet', status: 'par', boosts: {spe: -1}}), p2: side(PLAIN)},
  },
  {name: 'a boost under a Choice Scarf', spec: {gen, p1: side({...PLAIN, item: 'Choice Scarf', boosts: {spe: 1}}), p2: side(SLOW)}},
  {
    name: 'Chlorophyll out of the sun',
    spec: {gen, p1: side({species: 'Bulbasaur', ability: 'Chlorophyll'}), p2: side(SLOW)},
  },
  {
    name: 'Chlorophyll in the sun',
    spec: {gen, p1: side({species: 'Bulbasaur', ability: 'Chlorophyll'}), p2: side(SLOW), field: {weather: 'sunnyday'}},
  },
  {
    name: 'Swift Swim in the rain',
    spec: {gen, p1: side({species: 'Psyduck', ability: 'Swift Swim'}), p2: side(SLOW), field: {weather: 'raindance'}},
  },
  {
    name: 'Sand Rush in a sandstorm',
    spec: {gen, p1: side({species: 'Sandshrew', ability: 'Sand Rush'}), p2: side(SLOW), field: {weather: 'sandstorm'}},
  },
  {
    name: 'Slush Rush in snow',
    spec: {gen, p1: side({species: 'Sandshrew-Alola', ability: 'Slush Rush'}), p2: side(SLOW), field: {weather: 'snowscape'}},
  },
  {
    name: 'Surge Surfer on electric terrain',
    spec: {gen, p1: side({species: 'Raichu-Alola', ability: 'Surge Surfer'}), p2: side(SLOW), field: {terrain: 'electricterrain'}},
  },
  {
    name: 'Quick Feet with a burn',
    spec: {gen, p1: side({species: 'Jolteon', ability: 'Quick Feet', status: 'brn'}), p2: side(SLOW)},
  },
  {
    name: 'Quick Feet ignoring its own paralysis',
    spec: {gen, p1: side({species: 'Jolteon', ability: 'Quick Feet', status: 'par'}), p2: side(SLOW)},
  },
  {name: 'Tailwind', spec: {gen, p1: side(PLAIN, ['tailwind']), p2: side(SLOW)}},
  {
    name: 'Tailwind stacked with a Choice Scarf and a boost',
    spec: {gen, p1: side({...PLAIN, item: 'Choice Scarf', boosts: {spe: 1}}, ['tailwind']), p2: side(SLOW)},
  },
  {name: 'Trick Room', spec: {gen, p1: side(PLAIN), p2: side(SLOW), field: {pseudoWeather: ['trickroom']}}},
  {
    name: 'Trick Room with a boost and paralysis',
    spec: {
      gen,
      p1: side({...PLAIN, boosts: {spe: 2}}),
      p2: side({...SLOW, status: 'par'}),
      field: {pseudoWeather: ['trickroom']},
    },
  },
];

describe('effective speed is the number the sim orders on', () => {
  it('agrees with getActionSpeed in every case swept', () => {
    const disagreed = cases
      .map(entry => ({name: entry.name, ...reading(entry.spec)}))
      .filter(entry => entry.projected.join(',') !== entry.sim.join(','))
      .map(entry => `${entry.name}: projected ${entry.projected.join('/')} but the sim says ${entry.sim.join('/')}`);
    expect(disagreed).toEqual([]);
  });

  it('sweeps something rather than passing on an empty list', () => {
    expect(cases.length).toBeGreaterThan(15);
    expect(new Set(cases.flatMap(entry => reading(entry.spec).projected)).size).toBeGreaterThan(8);
  });

  it('refuses an ability it has never been shown', () => {
    const battle = resolve({gen: unknownGen, p1: side({species: 'Flutter Mane', ability: UNKNOWN_ABILITY}), p2: side(SLOW)});
    expect(() => actionSpeed(battle, participant(0, 0))).toThrow(/ability "unmodelledtrait" is not supported/);
  });

  it('refuses an item it has never been shown', () => {
    expect(() => reading({gen, p1: side({...PLAIN, item: 'Utility Umbrella'}), p2: side(SLOW)})).toThrow(/item "utilityumbrella" is not supported/);
  });
});

describe('the sim arithmetic this is built on', () => {
  const battle = buildBattle(oracleScenario(resolve({gen, p1: side(PLAIN), p2: side(SLOW)})));

  it('truncates the way the sim does', () => {
    for (const value of [0, 1, 5.9, 4095, 4096, 9000, 10000, 65535]) {
      expect(truncate(value)).toBe(SimDex.trunc(value));
      expect(truncate(value, 13)).toBe(SimDex.trunc(value, 13));
    }
  });

  it('applies a modifier the way the sim does', () => {
    for (const value of [1, 31, 100, 142, 317, 651, 999]) {
      for (const [numerator, denominator] of [
        [2, 1],
        [1, 2],
        [3, 2],
        [4096, 4096],
        [8192, 4096],
        [6144, 4096],
      ] as const) {
        expect(modify(value, numerator, denominator)).toBe(battle.modify(value, numerator, denominator));
      }
    }
  });
});
