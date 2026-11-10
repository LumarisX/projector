import {resolve} from '../spec';
import type {ActionSpec, BattleSpec, PokemonSpec} from '../spec';
import {projectTurn} from '../turn';
import {turnDifference} from './comparison';
import {gen} from './dex';

const TIMEOUT = 300_000;

const GARCHOMP: PokemonSpec = {species: 'Garchomp', ability: 'Rough Skin'};

const ARCANINE: PokemonSpec = {species: 'Arcanine', ability: 'Natural Cure'};

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Serene Grace'};

const REGISTEEL: PokemonSpec = {species: 'Registeel', ability: 'Clear Body'};

function single(user: PokemonSpec, move: string, target: PokemonSpec, reply = 'Splash'): BattleSpec {
  return {gen, p1: {team: user, action: move}, p2: {team: target, action: reply}};
}

type Pair = readonly [PokemonSpec, PokemonSpec];

type Actions = readonly [ActionSpec | string, ActionSpec | string];

function pairs(p1: Pair, p1Actions: Actions, p2: Pair, p2Actions: Actions): BattleSpec {
  return {
    gen,
    gameType: 'doubles',
    p1: {team: [...p1], active: [0, 1], action: [...p1Actions]},
    p2: {team: [...p2], active: [0, 1], action: [...p2Actions]},
  };
}

function at(move: string, side: 0 | 1, position: number): ActionSpec {
  return {move, target: {side, position}};
}

const ASLEEP: PokemonSpec = {...BLISSEY, status: {id: 'slp', state: {time: 2, startTime: 3}}};

const CASES: {readonly [name: string]: BattleSpec} = {
  'worry seed gives insomnia': single(GARCHOMP, 'Worry Seed', BLISSEY),
  'worry seed wakes a sleeping target': single(GARCHOMP, 'Worry Seed', ASLEEP),
  'worry seed fails on insomnia': single(GARCHOMP, 'Worry Seed', {...BLISSEY, ability: 'Insomnia'}),
  'simple beam takes hold before the target moves': single(GARCHOMP, 'Simple Beam', BLISSEY, 'Swords Dance'),
  'entrainment passes its user\'s ability on': single(GARCHOMP, 'Entrainment', BLISSEY),
  'role play copies its target\'s ability': single(GARCHOMP, 'Role Play', BLISSEY),
  'skill swap swaps the two abilities': single(GARCHOMP, 'Skill Swap', BLISSEY),
  'skill swap starts the weather an ability brings': single({...GARCHOMP, ability: 'Drought'}, 'Skill Swap', BLISSEY),
  'skill swap starts the terrain an ability brings': single({...GARCHOMP, ability: 'Psychic Surge'}, 'Skill Swap', BLISSEY),
  'doodle copies a foe\'s ability onto its user and its partner': pairs([GARCHOMP, ARCANINE], [at('Doodle', 1, 0), 'Splash'], [BLISSEY, REGISTEEL], [
    'Splash',
    'Splash',
  ]),
  'receiver takes the ability of a partner that faints': pairs(
    [
      {...GARCHOMP, hp: 1},
      {...ARCANINE, ability: 'Receiver'},
    ],
    ['Splash', 'Splash'],
    [{...BLISSEY, ability: 'Natural Cure'}, REGISTEEL],
    [at('Tackle', 0, 0), 'Splash']
  ),
};

function refusal(spec: BattleSpec): string {
  try {
    projectTurn(resolve(spec));
    return 'answered';
  } catch (error) {
    return (error as Error).message;
  }
}

describe('a move that changes an ability changes it the way the sim does', () => {
  for (const [name, spec] of Object.entries(CASES)) it(name, () => expect(turnDifference(spec)).toBeNull(), TIMEOUT);
});

describe('an ability change this cannot follow is refused', () => {
  it('refuses passing on an ability that acts on entry', () => {
    expect(refusal(single({...GARCHOMP, ability: 'Intimidate'}, 'Entrainment', BLISSEY))).toMatch(/reviewed for start/);
  });
});
