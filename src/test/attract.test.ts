import type {ActionSpec, BattleSpec, PokemonSpec} from '../spec';
import {turnDifference} from './comparison';
import {gen} from './dex';

const TIMEOUT = 300_000;

const DRAGAPULT: PokemonSpec = {species: 'Dragapult', ability: 'Natural Cure', gender: 'M'};

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure'};

const GARCHOMP: PokemonSpec = {species: 'Garchomp', ability: 'Natural Cure', gender: 'M'};

const REGISTEEL: PokemonSpec = {species: 'Registeel', ability: 'Clear Body'};

const CHARMER: PokemonSpec = {...DRAGAPULT, moves: ['Attract']};

const SLOW_CHARMER: PokemonSpec = {...BLISSEY, moves: ['Attract']};

const TARGET: PokemonSpec = {...BLISSEY, moves: ['Tackle']};

const CUTE: PokemonSpec = {...BLISSEY, ability: 'Cute Charm'};

type Pair = readonly [PokemonSpec, PokemonSpec];

type Actions = readonly [ActionSpec | string, ActionSpec | string];

function knows(pokemon: PokemonSpec, ...moves: readonly string[]): PokemonSpec {
  return {...pokemon, moves};
}

function singles(p1: PokemonSpec, p1Action: string, p2: PokemonSpec, p2Action = 'Splash'): BattleSpec {
  return {gen, p1: {team: p1, action: p1Action}, p2: {team: p2, action: p2Action}};
}

function pairs(p1: Pair, p1Actions: Actions, p2: Pair, p2Actions: Actions): BattleSpec {
  return {
    gen,
    gameType: 'doubles',
    p1: {team: [...p1], active: [0, 1], action: [...p1Actions]},
    p2: {team: [...p2], active: [0, 1], action: [...p2Actions]},
  };
}

const CASES: {readonly [name: string]: BattleSpec} = {
  'a faster attract may stop its target moving': singles(CHARMER, 'Attract', TARGET, 'Tackle'),
  'a slower attract lands after its target moved': singles(knows(GARCHOMP, 'Tackle'), 'Tackle', {...SLOW_CHARMER}, 'Attract'),
  'attract fails between two of the same gender': singles(CHARMER, 'Attract', knows(GARCHOMP, 'Tackle'), 'Tackle'),
  'attract fails on a genderless target': singles(CHARMER, 'Attract', knows(REGISTEEL, 'Tackle'), 'Tackle'),
  'oblivious keeps attract off': singles(CHARMER, 'Attract', {...TARGET, ability: 'Oblivious'}, 'Tackle'),
  'aroma veil keeps attract off': singles(CHARMER, 'Attract', {...TARGET, ability: 'Aroma Veil'}, 'Tackle'),
  'a mental herb shakes off attract at once': singles(CHARMER, 'Attract', {...TARGET, item: 'Mental Herb'}, 'Tackle'),
  'mold breaker attract through oblivious is cured once the move ends': singles(
    {...CHARMER, ability: 'Mold Breaker'},
    'Attract',
    {...TARGET, ability: 'Oblivious'},
    'Tackle'
  ),
  'attract ends when the one it is for faints': singles({...CHARMER, hp: 1}, 'Attract', TARGET, 'Tackle'),
  'cute charm may infatuate a contact attacker': singles(knows(DRAGAPULT, 'Tackle'), 'Tackle', CUTE),
  'cute charm ignores a hit without contact': singles(knows(DRAGAPULT, 'Dragon Pulse'), 'Dragon Pulse', CUTE),
  'cute charm leaves an attacker of the same gender alone': singles(knows({...DRAGAPULT, gender: 'F'}, 'Tackle'), 'Tackle', CUTE),
  'cute charm is kept off an oblivious attacker': singles(knows({...DRAGAPULT, ability: 'Oblivious'}, 'Tackle'), 'Tackle', CUTE),
  'cute charm knocked out leaves an infatuation for no one': singles(knows(DRAGAPULT, 'Tackle'), 'Tackle', {...CUTE, hp: 1}),
  'attract in doubles reaches only its target': pairs([CHARMER, REGISTEEL], [{move: 'Attract', target: {side: 1, position: 0}}, 'Splash'], [
    TARGET,
    {...GARCHOMP, gender: 'F', moves: ['Tackle']},
  ], [{move: 'Tackle', target: {side: 0, position: 1}}, {move: 'Tackle', target: {side: 0, position: 1}}]),
};

describe('attract and cute charm answer the way the sim does', () => {
  for (const [name, spec] of Object.entries(CASES)) it(name, () => expect(turnDifference(spec)).toBeNull(), TIMEOUT);
});
