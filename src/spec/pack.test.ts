import {Refused} from '../refuse';
import {Generations} from '@pkmn/data';
import {gen, generations, pastGen} from '../test/dex';
import {championsGen} from '../test/champions';
import {projectTurn} from '../turn';
import {knockout, strikeDamage} from '../strike';
import {participant, resolvedKey} from '../state';
import {support} from '../probability';
import {packGeneration, unpackGeneration} from './pack';
import {resolve} from './resolve';
import type {Generation} from '@pkmn/data';
import type {BattleSpec, PokemonSpec} from './types';

const ATTACKER = participant(0, 0);

const BATTLE_ONLY: readonly string[] = ['Mimikyu-Busted', 'Eiscue-Noice', 'Minior-Meteor', 'Terapagos-Terastal', 'Terapagos-Stellar'];

function carried(from: Generation): Generation {
  return unpackGeneration(JSON.parse(JSON.stringify(packGeneration(from))));
}

const ROUTES: readonly (readonly [string, Generation])[] = [
  ['generation 9', gen],
  ['generation 9 with past moves', pastGen],
  ['Champions', championsGen],
];

const PAIRS: readonly (readonly [PokemonSpec, PokemonSpec])[] = [
  [
    {species: 'Garchomp', item: 'Life Orb'},
    {species: 'Corviknight', item: 'Leftovers'},
  ],
  [
    {species: 'Scizor', ability: 'Technician', item: 'Choice Band'},
    {species: 'Dragonite', ability: 'Multiscale', item: 'Sitrus Berry'},
  ],
];

describe('a ruleset that lists only the forme a player picks', () => {
  const listed = generations(data => Generations.DEFAULT_EXISTS(data) && !BATTLE_ONLY.includes((data as {readonly name?: string}).name ?? '')).get(9);
  const fight = (dex: Generation, species: string): BattleSpec => ({
    gen: dex,
    p1: {team: {species: 'Garchomp'}, action: 'Earthquake'},
    p2: {team: {species}, action: 'Splash'},
  });

  it('still follows it into the formes it takes in battle', () => {
    expect(listed.species.get('Mimikyu-Busted')).toBeUndefined();
    for (const species of ['Mimikyu', 'Eiscue', 'Minior', 'Terapagos']) {
      const whole = knockout(resolve(fight(gen, species)), ATTACKER);
      expect(knockout(resolve(fight(listed, species)), ATTACKER)).toEqual(whole);
      expect(knockout(resolve(fight(carried(listed), species)), ATTACKER)).toEqual(whole);
    }
  });

  it('does not let in a species the ruleset leaves out', () => {
    expect(() => resolve(fight(gen, 'Aegislash'))).toThrow(/Aegislash/);
  });
});

function shown(run: () => unknown): string {
  try {
    return JSON.stringify(run(), (_key, value: unknown) => (typeof value === 'bigint' ? String(value) : value));
  } catch (error) {
    if (!(error instanceof Refused)) throw error;
    return error.message;
  }
}

function struck(dex: Generation, [attacker, defender]: (typeof PAIRS)[number], move: string): string {
  const spec: BattleSpec = {gen: dex, p1: {team: attacker, action: move}, p2: {team: defender, action: 'Protect'}};
  return shown(() => {
    const battle = resolve(spec);
    const dealt = support(strikeDamage(battle, ATTACKER)).map(({value, probability}) => [value, probability]);
    return [dealt, knockout(battle, ATTACKER)];
  });
}

describe.each(ROUTES)('%s answers the same after a trip through JSON', (_name, original) => {
  const unpacked = carried(original);

  it.each(PAIRS)('strikes alike with every damaging move', (...pair) => {
    const moves = [...original.moves].filter(move => move.category !== 'Status' && !move.isZ && !move.isMax && !Array.isArray(move.multihit));
    expect(moves.length).toBeGreaterThan(300);
    const apart = moves.filter(({name}) => struck(original, pair, name) !== struck(unpacked, pair, name)).map(({name}) => name);
    expect(apart).toEqual([]);
  });

  it('carries the battle formes a ruleset does not list', () => {
    const broken = (dex: Generation): string =>
      shown(() => {
        const spec: BattleSpec = {
          gen: dex,
          p1: {team: {species: 'Garchomp'}, action: 'Earthquake'},
          p2: {team: {species: 'Mimikyu', ability: 'Disguise'}, action: 'Protect'},
        };
        return knockout(resolve(spec), ATTACKER);
      });
    expect(broken(unpacked)).toBe(broken(original));
  });

  it('projects a whole turn alike', () => {
    const turn = (dex: Generation): string =>
      shown(() =>
        support(
          projectTurn(
            resolve({
              gen: dex,
              p1: {team: {species: 'Garchomp', item: 'Leftovers', status: 'brn'}, action: 'Dragon Claw'},
              p2: {team: {species: 'Corviknight', item: 'Leftovers', status: 'psn'}, action: 'Iron Defense'},
              field: {weather: 'Sandstorm'},
            })
          )
        ).map(({value, probability}) => [resolvedKey(value), probability])
      );
    expect(turn(unpacked)).toBe(turn(original));
  });
});
