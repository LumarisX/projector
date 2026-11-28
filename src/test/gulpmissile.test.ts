import type {BattleSpec, PokemonSpec} from '../spec';
import {turnDifference} from './comparison';
import {gen} from './dex';

const TIMEOUT = 300_000;

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure'};

const DRAGAPULT: PokemonSpec = {species: 'Dragapult', ability: 'Natural Cure'};

const CRAMORANT: PokemonSpec = {species: 'Cramorant', ability: 'Gulp Missile', moves: ['Surf']};

const GULPING: PokemonSpec = {species: 'Cramorant-Gulping', ability: 'Gulp Missile'};

const GORGING: PokemonSpec = {species: 'Cramorant-Gorging', ability: 'Gulp Missile'};

function knows(pokemon: PokemonSpec, ...moves: readonly string[]): PokemonSpec {
  return {...pokemon, moves};
}

function singles(p1: PokemonSpec, p1Action: string, p2: PokemonSpec, p2Action = 'Splash'): BattleSpec {
  return {gen, p1: {team: p1, action: p1Action}, p2: {team: p2, action: p2Action}};
}

const TACKLER = knows(DRAGAPULT, 'Shadow Ball');

const CASES: {readonly [name: string]: BattleSpec} = {
  'surf fills the gulp': singles(CRAMORANT, 'Surf', BLISSEY),
  'surf at half health gorges': singles({...CRAMORANT, hp: 100}, 'Surf', BLISSEY),
  'surf into protect fills nothing': singles(CRAMORANT, 'Surf', knows(BLISSEY, 'Protect'), 'Protect'),
  'a gulping cramorant spits and lowers defence': singles(TACKLER, 'Shadow Ball', GULPING),
  'a gorging cramorant spits and paralyses': singles(TACKLER, 'Shadow Ball', GORGING),
  'a gorging cramorant cannot paralyse an electric attacker': singles(knows({species: 'Raichu', ability: 'Static'}, 'Thunderbolt'), 'Thunderbolt', GORGING),
  'magic guard takes no spit damage but still drops': singles({...TACKLER, ability: 'Magic Guard'}, 'Shadow Ball', GULPING),
  'a spit that knocks out drops nothing': singles({...TACKLER, hp: 1}, 'Shadow Ball', GULPING),
  'a gulping cramorant knocked out still spits': singles(TACKLER, 'Shadow Ball', {...GULPING, hp: 1}),
  'a cramorant without gulp missile keeps its shape': singles({...CRAMORANT, ability: 'Natural Cure'}, 'Surf', BLISSEY),
  'gulping then spitting in one turn': singles(knows(DRAGAPULT, 'Shadow Ball'), 'Shadow Ball', CRAMORANT, 'Surf'),
};

describe('gulp missile answers the way the sim does', () => {
  for (const [name, spec] of Object.entries(CASES)) it(name, () => expect(turnDifference(spec)).toBeNull(), TIMEOUT);
});
