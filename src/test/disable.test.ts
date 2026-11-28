import type {ActionSpec, BattleSpec, PokemonSpec} from '../spec';
import {resolve} from '../spec';
import {projectTurn} from '../turn';
import {turnDifference} from './comparison';
import {gen} from './dex';

const TIMEOUT = 300_000;

const DRAGAPULT: PokemonSpec = {species: 'Dragapult', ability: 'Natural Cure'};

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure'};

const GARCHOMP: PokemonSpec = {species: 'Garchomp', ability: 'Natural Cure'};

const REGISTEEL: PokemonSpec = {species: 'Registeel', ability: 'Clear Body'};

const CURSED: PokemonSpec = {...BLISSEY, ability: 'Cursed Body'};

const DISABLER: PokemonSpec = {...DRAGAPULT, moves: ['Disable', 'Tackle']};

const SLOW_DISABLER: PokemonSpec = {...BLISSEY, moves: ['Disable', 'Tackle']};

type Pair = readonly [PokemonSpec, PokemonSpec];

type Actions = readonly [ActionSpec | string, ActionSpec | string];

function knows(pokemon: PokemonSpec, ...moves: readonly string[]): PokemonSpec {
  return {...pokemon, moves};
}

function disabled(pokemon: PokemonSpec, move: string, duration = 3): PokemonSpec {
  return {...pokemon, lastMove: move, volatiles: [{id: 'disable', state: {duration, move}}]};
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

const TARGET = {...knows(BLISSEY, 'Tackle', 'Ice Beam'), lastMove: 'Tackle'};

const CASES: {readonly [name: string]: BattleSpec} = {
  'a faster disable stops the move its target used last': singles(DISABLER, 'Disable', TARGET, 'Tackle'),
  'a faster disable leaves a different move to go ahead': singles(DISABLER, 'Disable', TARGET, 'Ice Beam'),
  'disable fails on a target that has not moved': singles(DISABLER, 'Disable', knows(BLISSEY, 'Tackle'), 'Tackle'),
  'a slower disable takes the move its target just used': singles(SLOW_DISABLER, 'Disable', knows(DRAGAPULT, 'Tackle', 'Dragon Darts'), 'Tackle'),
  'a slower disable takes the older move when paralysis stopped the newer one': singles(
    SLOW_DISABLER,
    'Disable',
    {...knows(DRAGAPULT, 'Tackle', 'Dragon Darts'), lastMove: 'Dragon Darts', status: 'par'},
    'Tackle'
  ),
  'disable fails when the last move has no pp left': singles(DISABLER, 'Disable', {...TARGET, pp: [0, 16]}, 'Ice Beam'),
  'disable fails on a target already disabled': singles(DISABLER, 'Disable', disabled(knows(BLISSEY, 'Tackle', 'Ice Beam'), 'icebeam'), 'Tackle'),
  'aroma veil keeps disable off its holder': singles(DISABLER, 'Disable', {...TARGET, ability: 'Aroma Veil'}, 'Tackle'),
  'a mental herb shakes off a disable before the disabled move': singles(DISABLER, 'Disable', {...TARGET, item: 'Mental Herb'}, 'Tackle'),
  'a standing disable counts down': singles(DRAGAPULT, 'Tackle', disabled(knows(BLISSEY, 'Tackle', 'Ice Beam'), 'tackle'), 'Ice Beam'),
  'a standing disable runs out': singles(DRAGAPULT, 'Tackle', disabled(knows(BLISSEY, 'Tackle', 'Ice Beam'), 'tackle', 1), 'Ice Beam'),
  'disable in doubles on a target still to move': pairs([DISABLER, REGISTEEL], [{move: 'Disable', target: {side: 1, position: 0}}, 'Splash'], [TARGET, GARCHOMP], [
    'Tackle',
    'Splash',
  ]),
  'cursed body may disable the move that hit it': singles(knows(DRAGAPULT, 'Tackle'), 'Tackle', CURSED),
  'cursed body may disable a slower attacker': singles(knows(BLISSEY, 'Ice Beam'), 'Ice Beam', {...DRAGAPULT, ability: 'Cursed Body'}),
  'cursed body may disable a move that does not make contact': singles(knows(DRAGAPULT, 'Dragon Pulse'), 'Dragon Pulse', CURSED),
  'cursed body leaves an attacker already disabled alone': singles(disabled(knows(DRAGAPULT, 'Tackle', 'Shadow Ball'), 'shadowball'), 'Tackle', CURSED),
  'cursed body still disables when its holder is knocked out': singles(knows(DRAGAPULT, 'Tackle'), 'Tackle', {...CURSED, hp: 1}),
  'cursed body rolls again on each hit until it lands': singles(knows(DRAGAPULT, 'Dual Wingbeat'), 'Dual Wingbeat', CURSED),
  'cursed body cannot disable a move used with its last pp': singles({...knows(DRAGAPULT, 'Tackle'), pp: [1]}, 'Tackle', CURSED),
  'a mental herb shakes off a cursed body disable': singles({...knows(DRAGAPULT, 'Tackle'), item: 'Mental Herb'}, 'Tackle', CURSED),
  'cursed body is kept off by the attacker aroma veil': singles({...knows(DRAGAPULT, 'Tackle'), ability: 'Aroma Veil'}, 'Tackle', CURSED),
};

describe('disable and cursed body answer the way the sim does', () => {
  for (const [name, spec] of Object.entries(CASES)) it(name, () => expect(turnDifference(spec)).toBeNull(), TIMEOUT);
});

describe('disable refuses what it cannot follow', () => {
  it('refuses choosing the disabled move', () => {
    const spec = singles(DRAGAPULT, 'Tackle', disabled(knows(BLISSEY, 'Tackle', 'Ice Beam'), 'icebeam'), 'Ice Beam');
    expect(() => projectTurn(resolve(spec))).toThrow(/could not have chosen "Ice Beam"/);
  });

  it('refuses a disable that names no move', () => {
    const spec = singles(DRAGAPULT, 'Tackle', {...knows(BLISSEY, 'Tackle'), lastMove: 'Tackle', volatiles: [{id: 'disable', state: {duration: 3}}]}, 'Tackle');
    expect(() => projectTurn(resolve(spec))).toThrow(/disable that names no move/);
  });

  it('refuses a last move the pokemon does not know', () => {
    expect(() => resolve(singles(DRAGAPULT, 'Tackle', {...BLISSEY, lastMove: 'Ice Beam'}))).toThrow(/does not know/);
  });
});
