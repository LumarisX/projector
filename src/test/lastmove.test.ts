import type {BattleSpec, PokemonSpec} from '../spec';
import {resolve} from '../spec';
import {projectTurn} from '../turn';
import {turnDifference} from './comparison';
import {gen} from './dex';

const TIMEOUT = 300_000;

const DRAGAPULT: PokemonSpec = {species: 'Dragapult', ability: 'Natural Cure'};

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure'};

const TINKATON: PokemonSpec = {species: 'Tinkaton', ability: 'Mold Breaker', moves: ['Gigaton Hammer', 'Play Rough']};

const BLOODMOON: PokemonSpec = {species: 'Ursaluna-Bloodmoon', ability: "Mind's Eye", moves: ['Blood Moon', 'Earth Power']};

const INSTRUCTOR: PokemonSpec = {...DRAGAPULT, moves: ['Instruct']};

function singles(p1: PokemonSpec, p1Action: string, p2: PokemonSpec, p2Action = 'Splash'): BattleSpec {
  return {gen, p1: {team: p1, action: p1Action}, p2: {team: p2, action: p2Action}};
}

const CASES: {readonly [name: string]: BattleSpec} = {
  'gigaton hammer leaves itself disabled for the next turn': singles(TINKATON, 'Gigaton Hammer', BLISSEY),
  'gigaton hammer after another move goes ahead': singles({...TINKATON, lastMove: 'Play Rough'}, 'Gigaton Hammer', BLISSEY),
  'another move after gigaton hammer frees it again': singles({...TINKATON, lastMove: 'Gigaton Hammer'}, 'Play Rough', BLISSEY),
  'blood moon leaves itself disabled for the next turn': singles(BLOODMOON, 'Blood Moon', BLISSEY),
  'gigaton hammer stopped by full paralysis stays free': singles({...TINKATON, status: 'par'}, 'Gigaton Hammer', BLISSEY),
  'instruct repeats a gigaton hammer used this turn': singles(TINKATON, 'Gigaton Hammer', {...BLISSEY, moves: ['Instruct']}, 'Instruct'),
  'instruct repeats a move its target used before the projection': singles(INSTRUCTOR, 'Instruct', {...BLISSEY, moves: ['Tackle'], lastMove: 'Tackle'}, 'Tackle'),
  'instruct fails on a target full paralysis stopped before it ever moved': singles(
    {...DRAGAPULT, status: 'par', moves: ['Howl']},
    'Howl',
    {...BLISSEY, moves: ['Instruct']},
    'Instruct'
  ),
  'instruct fails on a target that has never moved': singles(INSTRUCTOR, 'Instruct', {...BLISSEY, moves: ['Tackle']}, 'Tackle'),
  'instruct fails on a last move its target just spent its last pp on': singles({...DRAGAPULT, moves: ['Tackle'], pp: [1]}, 'Tackle', {...BLISSEY, moves: ['Instruct']}, 'Instruct'),
};

describe('the last move a pokemon used answers the way the sim does', () => {
  for (const [name, spec] of Object.entries(CASES)) it(name, () => expect(turnDifference(spec)).toBeNull(), TIMEOUT);
});

describe('the last move refuses what it cannot follow', () => {
  it('refuses choosing gigaton hammer right after using it', () => {
    expect(() => projectTurn(resolve(singles({...TINKATON, lastMove: 'Gigaton Hammer'}, 'Gigaton Hammer', BLISSEY)))).toThrow(
      /could not have chosen it again/
    );
  });

  it('refuses instruct repeating a move other than the one its target chose', () => {
    const spec = singles(INSTRUCTOR, 'Instruct', {...BLISSEY, moves: ['Tackle', 'Ice Beam'], lastMove: 'Ice Beam'}, 'Tackle');
    expect(() => projectTurn(resolve(spec))).toThrow(/not the move its target chose/);
  });
});
