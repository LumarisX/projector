import type {BattleSpec, PokemonSpec} from '../spec';
import {turnDifference} from './comparison';
import {gen} from './dex';

const TIMEOUT = 300_000;

const GARCHOMP: PokemonSpec = {species: 'Garchomp', ability: 'Rough Skin'};

const DRAGAPULT: PokemonSpec = {species: 'Dragapult', ability: 'Natural Cure'};

const EISCUE: PokemonSpec = {species: 'Eiscue', ability: 'Ice Face'};

const NOICE: PokemonSpec = {species: 'Eiscue-Noice', ability: 'Ice Face'};

function knows(pokemon: PokemonSpec, ...moves: readonly string[]): PokemonSpec {
  return {...pokemon, moves};
}

function singles(p1: PokemonSpec, p1Action: string, p2: PokemonSpec, p2Action = 'Splash', weather?: string): BattleSpec {
  const base: BattleSpec = {gen, p1: {team: p1, action: p1Action}, p2: {team: p2, action: p2Action}};
  return weather === undefined ? base : {...base, field: {weather}};
}

const QUAKE = knows(GARCHOMP, 'Earthquake');

const CASES: {readonly [name: string]: BattleSpec} = {
  'ice face takes a physical hit and breaks': singles(QUAKE, 'Earthquake', EISCUE),
  'ice face lets a special hit through': singles(knows(DRAGAPULT, 'Shadow Ball'), 'Shadow Ball', EISCUE),
  'mold breaker hits through ice face': singles({...QUAKE, ability: 'Mold Breaker'}, 'Earthquake', EISCUE),
  'ice face takes the first hit of a multi-hit move only': singles(knows(DRAGAPULT, 'Dragon Darts'), 'Dragon Darts', EISCUE),
  'ice face keeps a resist berry uneaten': singles(knows(GARCHOMP, 'Fire Punch'), 'Fire Punch', {...EISCUE, item: 'Occa Berry'}),
  'ice face lets confusion hurt': singles(DRAGAPULT, 'Splash', {...knows(EISCUE, 'Swords Dance'), volatiles: [{id: 'confusion', state: {time: 3}}]}, 'Swords Dance'),
  'ice face broken under snow already falling stays broken': singles(QUAKE, 'Earthquake', EISCUE, 'Splash', 'snowscape'),
  'snow starting restores ice face': singles(knows(DRAGAPULT, 'Snowscape'), 'Snowscape', NOICE),
  'rain starting does not restore ice face': singles(knows(DRAGAPULT, 'Rain Dance'), 'Rain Dance', NOICE),
  'ice face broken then restored in one turn': singles(QUAKE, 'Earthquake', knows(EISCUE, 'Snowscape'), 'Snowscape'),
};

describe('ice face answers the way the sim does', () => {
  for (const [name, spec] of Object.entries(CASES)) it(name, () => expect(turnDifference(spec)).toBeNull(), TIMEOUT);
});
