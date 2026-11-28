import type {ActionSpec, BattleSpec, PokemonSpec} from '../spec';
import {turnDifference} from './comparison';
import {gen} from './dex';

const TIMEOUT = 300_000;

const DRAGAPULT: PokemonSpec = {species: 'Dragapult', ability: 'Natural Cure'};

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure'};

const GARCHOMP: PokemonSpec = {species: 'Garchomp', ability: 'Natural Cure'};

const REGISTEEL: PokemonSpec = {species: 'Registeel', ability: 'Clear Body'};

const CHARGED: PokemonSpec = {...DRAGAPULT, volatiles: ['charge']};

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
  'charge stays through a move of another type': singles(CHARGED, 'Tackle', BLISSEY),
  'charge is spent when its electric move misses': singles(knows(CHARGED, 'Zap Cannon'), 'Zap Cannon', BLISSEY),
  'charge is spent when full paralysis stops its electric move': singles({...CHARGED, status: 'par'}, 'Thunderbolt', BLISSEY),
  'charge stays when full paralysis stops a move of another type': singles({...CHARGED, status: 'par'}, 'Tackle', BLISSEY),
  'charge powers and is spent by a move galvanize made electric': singles({...CHARGED, ability: 'Galvanize'}, 'Tackle', BLISSEY),
  'charge neither powers nor is spent by a move normalize made normal': singles({...CHARGED, ability: 'Normalize'}, 'Thunderbolt', BLISSEY),
  'charge on the target does nothing for the attacker': singles(knows(DRAGAPULT, 'Thunderbolt'), 'Thunderbolt', {...BLISSEY, volatiles: ['charge']}),
  'the move charge charges and raises special defence': singles(knows(DRAGAPULT, 'Charge'), 'Charge', BLISSEY),
  'the move charge used again keeps its charge and still raises': singles(knows(CHARGED, 'Charge'), 'Charge', BLISSEY),
  'the move charge at full special defence still charges': singles({...knows(DRAGAPULT, 'Charge'), boosts: {spd: 6}}, 'Charge', BLISSEY),
  'charging then a slower electric move spends it the same turn': singles(knows(BLISSEY, 'Charge'), 'Charge', knows(DRAGAPULT, 'Thunderbolt'), 'Thunderbolt'),
  'electromorphosis does not charge a holder the hit knocked out': singles(DRAGAPULT, 'Tackle', {...BLISSEY, ability: 'Electromorphosis', hp: 1}),
  'electromorphosis already charged stays charged': singles(DRAGAPULT, 'Tackle', {...BLISSEY, ability: 'Electromorphosis', volatiles: ['charge']}),
  'wind power ignores a move that is not wind': singles(DRAGAPULT, 'Tackle', {...BLISSEY, ability: 'Wind Power'}),
  'wind power charges when its holder sets tailwind': singles(knows({...DRAGAPULT, ability: 'Wind Power'}, 'Tailwind'), 'Tailwind', BLISSEY),
  'wind power charges when its partner sets tailwind': pairs([GARCHOMP, {...DRAGAPULT, ability: 'Wind Power'}], ['Tailwind', 'Splash'], [BLISSEY, REGISTEEL], [
    'Splash',
    'Splash',
  ]),
  'wind power ignores a tailwind on the other side': singles(knows(DRAGAPULT, 'Tailwind'), 'Tailwind', {...BLISSEY, ability: 'Wind Power'}),
};

describe('charge and the abilities that charge answer the way the sim does', () => {
  for (const [name, spec] of Object.entries(CASES)) it(name, () => expect(turnDifference(spec)).toBeNull(), TIMEOUT);
});
