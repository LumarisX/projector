import type {BattleSpec, PokemonSpec} from '../spec';
import {resolve} from '../spec';
import {projectTurn} from '../turn';
import {turnDifference} from './comparison';
import {gen} from './dex';

const TIMEOUT = 300_000;

const GARCHOMP: PokemonSpec = {species: 'Garchomp', ability: 'Rough Skin'};

const DRAGAPULT: PokemonSpec = {species: 'Dragapult', ability: 'Natural Cure'};

const MIMIKYU: PokemonSpec = {species: 'Mimikyu', ability: 'Disguise'};

const BUSTED: PokemonSpec = {species: 'Mimikyu-Busted', ability: 'Disguise'};

function knows(pokemon: PokemonSpec, ...moves: readonly string[]): PokemonSpec {
  return {...pokemon, moves};
}

function singles(p1: PokemonSpec, p1Action: string, p2: PokemonSpec, p2Action = 'Splash'): BattleSpec {
  return {gen, p1: {team: p1, action: p1Action}, p2: {team: p2, action: p2Action}};
}

const QUAKE = knows(GARCHOMP, 'Earthquake');

const CASES: {readonly [name: string]: BattleSpec} = {
  'disguise takes a hit and breaks': singles(QUAKE, 'Earthquake', MIMIKYU),
  'disguise blocks the critical hit too': singles(knows(DRAGAPULT, 'Shadow Claw'), 'Shadow Claw', MIMIKYU),
  'disguise takes the first hit of a multi-hit move only': singles(knows(DRAGAPULT, 'Dragon Darts'), 'Dragon Darts', {...MIMIKYU, species: 'Mimikyu'}),
  'disguise ignores a status move': singles(knows(DRAGAPULT, 'Thunder Wave'), 'Thunder Wave', MIMIKYU),
  'mold breaker hits through disguise': singles({...QUAKE, ability: 'Mold Breaker'}, 'Earthquake', MIMIKYU),
  'disguise keeps a resist berry uneaten': singles(knows(DRAGAPULT, 'Shadow Ball'), 'Shadow Ball', {...MIMIKYU, item: 'Kasib Berry'}),
  'disguise still lets rocky helmet answer the contact': singles(knows(DRAGAPULT, 'Shadow Claw'), 'Shadow Claw', {...MIMIKYU, item: 'Rocky Helmet'}),
  'breaking disguise can knock out a worn mimikyu': singles(QUAKE, 'Earthquake', {...MIMIKYU, hp: 10}),
  'breaking disguise can drop mimikyu into sitrus range': singles(QUAKE, 'Earthquake', {...MIMIKYU, item: 'Sitrus Berry', hp: 150}),
  'a broken disguise takes the hit': singles(QUAKE, 'Earthquake', BUSTED),
  'disguise does not stop a fixed-damage move': singles(knows(DRAGAPULT, 'Seismic Toss'), 'Seismic Toss', MIMIKYU),
  'disguise lets confusion hurt': singles(DRAGAPULT, 'Splash', {...knows(MIMIKYU, 'Swords Dance'), volatiles: [{id: 'confusion', state: {time: 3}}]}, 'Swords Dance'),
  'a life orb attacker into disguise': singles({...QUAKE, item: 'Life Orb'}, 'Earthquake', MIMIKYU),
  'a broken mimikyu attacks after': singles(QUAKE, 'Earthquake', knows(MIMIKYU, 'Play Rough'), 'Play Rough'),
};

describe('disguise answers the way the sim does', () => {
  for (const [name, spec] of Object.entries(CASES)) it(name, () => expect(turnDifference(spec)).toBeNull(), TIMEOUT);
});

describe('disguise refuses what it cannot check', () => {
  it('refuses a terastallized mimikyu breaking its disguise', () => {
    const spec = singles(QUAKE, 'Earthquake', {...MIMIKYU, teraType: 'Fairy', terastallized: true});
    expect(() => projectTurn(resolve(spec))).toThrow(/while terastallized/);
  });
});
