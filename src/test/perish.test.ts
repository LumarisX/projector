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

const SINGER: PokemonSpec = {...DRAGAPULT, moves: ['Perish Song']};

const BODY: PokemonSpec = {...BLISSEY, ability: 'Perish Body'};

type Pair = readonly [PokemonSpec, PokemonSpec];

type Actions = readonly [ActionSpec | string, ActionSpec | string];

function knows(pokemon: PokemonSpec, ...moves: readonly string[]): PokemonSpec {
  return {...pokemon, moves};
}

function perishing(pokemon: PokemonSpec, duration: number): PokemonSpec {
  return {...pokemon, volatiles: [{id: 'perishsong', state: {duration}}]};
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
  'perish song starts the count on both sides': singles(SINGER, 'Perish Song', BLISSEY),
  'soundproof keeps perish song off its holder only': singles(SINGER, 'Perish Song', {...BLISSEY, ability: 'Soundproof'}),
  'perish song leaves a count already running alone': singles(SINGER, 'Perish Song', perishing(BLISSEY, 2)),
  'perish song on a user already counting still reaches the target': singles(perishing(SINGER, 3), 'Perish Song', BLISSEY),
  'perish song with both already counting does nothing': singles(perishing(SINGER, 3), 'Perish Song', perishing(BLISSEY, 2)),
  'a running count ticks down': singles(DRAGAPULT, 'Splash', perishing(BLISSEY, 3)),
  'the last count faints its holder': singles(DRAGAPULT, 'Splash', perishing(BLISSEY, 1)),
  'the last count faints after leftovers heals': singles(DRAGAPULT, 'Tackle', {...perishing(BLISSEY, 1), item: 'Leftovers'}),
  'the last count faints through magic guard': singles(DRAGAPULT, 'Splash', {...perishing(BLISSEY, 1), ability: 'Magic Guard'}),
  'the last count faints both sides together': singles(perishing(DRAGAPULT, 1), 'Splash', perishing(BLISSEY, 1)),
  'a count ending on a holder that took on another ability faints it as that ability': singles(
    knows(DRAGAPULT, 'Skill Swap'),
    'Skill Swap',
    {...perishing(BLISSEY, 1), ability: 'Speed Boost'}
  ),
  'perish song in doubles reaches every active pokemon but soundproof': pairs([SINGER, REGISTEEL], ['Perish Song', 'Splash'], [
    {...BLISSEY, ability: 'Soundproof'},
    GARCHOMP,
  ], ['Splash', 'Splash']),
  'perish body counts down both on a contact hit': singles(knows(DRAGAPULT, 'Tackle'), 'Tackle', BODY),
  'perish body ignores a hit without contact': singles(knows(DRAGAPULT, 'Dragon Pulse'), 'Dragon Pulse', BODY),
  'perish body does nothing to an attacker already counting': singles(perishing(knows(DRAGAPULT, 'Tackle'), 3), 'Tackle', BODY),
  'perish body knocked out still starts the attacker count': singles(knows(DRAGAPULT, 'Tackle'), 'Tackle', {...BODY, hp: 1}),
  'perish body already counting keeps its own count': singles(knows(DRAGAPULT, 'Tackle'), 'Tackle', perishing(BODY, 2)),
};

describe('perish song and perish body answer the way the sim does', () => {
  for (const [name, spec] of Object.entries(CASES)) it(name, () => expect(turnDifference(spec)).toBeNull(), TIMEOUT);
});

describe('a count that ends refuses what it cannot settle', () => {
  it('refuses a later residual on the pokemon whose count just ended, before its faint is settled', () => {
    const spec = singles(DRAGAPULT, 'Splash', {...perishing(BLISSEY, 1), ability: 'Speed Boost'});
    expect(() => projectTurn(resolve(spec))).toThrow(/before its faint is settled/);
  });
});
