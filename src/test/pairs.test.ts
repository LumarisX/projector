import {resolve} from '../spec';
import type {ActionSpec, BattleSpec, PokemonSpec} from '../spec';
import {projectTurn} from '../turn';
import {turnDifference} from './comparison';
import {gen} from './dex';
import {UNKNOWN_ABILITY, unknownGen} from './unknown';

const TIMEOUT = 300_000;

const GARCHOMP: PokemonSpec = {species: 'Garchomp', ability: 'Natural Cure'};

const ARCANINE: PokemonSpec = {species: 'Arcanine', ability: 'Natural Cure'};

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure'};

const REGISTEEL: PokemonSpec = {species: 'Registeel', ability: 'Clear Body'};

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

const OURS: Pair = [GARCHOMP, ARCANINE];

const THEIRS: Pair = [BLISSEY, REGISTEEL];

const CASES: {readonly [name: string]: BattleSpec} = {
  'two moves aimed at different foes': pairs(OURS, [at('Dragon Claw', 1, 1), 'Splash'], THEIRS, ['Splash', at('Tackle', 0, 1)]),
  'a move aimed at its own ally': pairs(OURS, [at('Dragon Claw', 0, 1), 'Splash'], THEIRS, ['Splash', 'Splash']),
  'a move turned to the other foe once its chosen one faints': pairs(
    [{...GARCHOMP, boosts: {spe: -1}}, ARCANINE],
    [at('Dragon Claw', 1, 0), at('Extreme Speed', 1, 0)],
    [{...BLISSEY, hp: 1}, REGISTEEL],
    ['Splash', 'Splash']
  ),
  'a move aimed at an ally that has fainted fails': pairs(
    [{...GARCHOMP, hp: 1}, ARCANINE],
    ['Splash', at('Dragon Claw', 0, 0)],
    THEIRS,
    ['Splash', at('Extreme Speed', 0, 0)]
  ),
  'a spread move left with one foe hits it whole': pairs(
    OURS,
    ['Hyper Voice', at('Extreme Speed', 1, 0)],
    [{...BLISSEY, hp: 1}, REGISTEEL],
    ['Splash', 'Splash']
  ),
  'a spread move hits both foes, each with its own crit and roll': pairs(OURS, ['Hyper Voice', 'Splash'], THEIRS, ['Splash', 'Splash']),
  'assurance doubles on a foe its partner already hit': pairs(OURS, [at('Dragon Claw', 1, 1), at('Assurance', 1, 1)], THEIRS, ['Splash', 'Splash']),
  'assurance doubles on a foe a spread move already hit': pairs(OURS, ['Electroweb', at('Assurance', 1, 1)], THEIRS, ['Splash', 'Splash']),
  'assurance stays single on the foe its partner left alone': pairs(OURS, [at('Dragon Claw', 1, 0), at('Assurance', 1, 1)], THEIRS, ['Splash', 'Splash']),
  'a spread move rolls accuracy and crit for each foe': pairs(OURS, ['Air Cutter', 'Splash'], THEIRS, ['Splash', 'Splash']),
  'a spread move rolls accuracy and flinch for each foe': pairs(OURS, ['Rock Slide', 'Splash'], THEIRS, ['Splash', 'Splash']),
  'a contact spread move lowers each foe and takes a rocky helmet from each': pairs(
    OURS,
    ['Breaking Swipe', 'Splash'],
    [
      {...BLISSEY, item: 'Rocky Helmet'},
      {...REGISTEEL, item: 'Rocky Helmet'},
    ],
    ['Splash', 'Splash']
  ),
  'earthquake hits the ally as well as both foes': pairs(OURS, ['Earthquake', 'Splash'], THEIRS, ['Splash', 'Splash']),
  'a spread move into a protecting foe hits only the other': pairs(OURS, ['Hyper Voice', 'Splash'], THEIRS, ['Protect', 'Splash']),
  'a spread move knocks out both foes': pairs(
    OURS,
    ['Hyper Voice', 'Splash'],
    [
      {...BLISSEY, hp: 1},
      {...REGISTEEL, hp: 1},
    ],
    ['Splash', 'Splash']
  ),
  'a spread move sets off an item on each foe it hits': pairs(
    OURS,
    ['Water Spout', 'Splash'],
    [
      {...BLISSEY, item: 'Absorb Bulb'},
      {...REGISTEEL, item: 'Absorb Bulb'},
    ],
    ['Splash', 'Splash']
  ),
  'a status move lowers both foes, and clear body keeps one': pairs(OURS, ['Growl', 'Splash'], THEIRS, ['Splash', 'Splash']),
  'a status move rolls accuracy for each foe and poisons the one it can': pairs(OURS, ['Poison Gas', 'Splash'], THEIRS, ['Splash', 'Splash']),
  'a powder move passes over a Grass foe': pairs(
    OURS,
    ['Cotton Spore', 'Splash'],
    [BLISSEY, {species: 'Rillaboom', ability: 'Natural Cure'}],
    ['Splash', 'Splash']
  ),
  'a status move confuses its partner as well as both foes': pairs(
    [{species: 'Snorlax', ability: 'Natural Cure'}, ARCANINE],
    ['Teeter Dance', 'Splash'],
    THEIRS,
    ['Splash', 'Splash']
  ),
  'a speed drop reorders the moves still to come': pairs(
    OURS,
    ['Icy Wind', 'Howl'],
    [{species: 'Salamence', ability: 'Natural Cure'}, BLISSEY],
    [at('Taunt', 0, 1), 'Splash']
  ),
  'tailwind set mid-turn moves its partner ahead of a foe': pairs(
    OURS,
    ['Tailwind', 'Howl'],
    [{species: 'Salamence', ability: 'Natural Cure'}, BLISSEY],
    [at('Taunt', 0, 1), 'Splash']
  ),
  'after you sends its target next': pairs(
    OURS,
    [at('After You', 0, 1), 'Howl'],
    [{species: 'Salamence', ability: 'Natural Cure'}, BLISSEY],
    [at('Taunt', 0, 1), 'Splash']
  ),
  'quash sends its target last': pairs(OURS, [at('Quash', 1, 0), 'Howl'], [{species: 'Salamence', ability: 'Natural Cure'}, BLISSEY], [at('Taunt', 0, 1), 'Splash']),
  'instruct repeats its partner\'s move': pairs(OURS, [at('Dragon Claw', 1, 1), at('Instruct', 0, 0)], THEIRS, ['Splash', 'Splash']),
  'instruct fails on a partner that has never moved': pairs(OURS, [at('Instruct', 0, 1), 'Splash'], THEIRS, ['Splash', 'Splash']),
  'ally switch puts the partner in the way, and the partner keeps its own move': pairs(
    OURS,
    [at('Dragon Claw', 1, 0), 'Ally Switch'],
    THEIRS,
    [at('Dragon Claw', 0, 1), 'Splash']
  ),
  'a repeated ally switch holds one time in three': pairs(
    [GARCHOMP, {...ARCANINE, volatiles: [{id: 'allyswitch', state: {counter: 3}}]}],
    ['Splash', 'Ally Switch'],
    THEIRS,
    [at('Tackle', 0, 1), 'Splash']
  ),
  'life orb takes its toll once for a spread hit': pairs([{...GARCHOMP, item: 'Life Orb'}, ARCANINE], ['Hyper Voice', 'Splash'], THEIRS, ['Splash', 'Splash']),
  'the last of four protects fails': pairs(OURS, ['Protect', 'Protect'], THEIRS, ['Protect', 'Protect']),
  'a protect ahead of a move still to come holds': pairs(OURS, ['Protect', 'Splash'], THEIRS, ['Splash', at('Tackle', 0, 0)]),
  'leftovers on two Pokemon in speed order': pairs(
    OURS,
    ['Splash', 'Splash'],
    [
      {...BLISSEY, item: 'Leftovers', hp: 400},
      {...REGISTEEL, item: 'Leftovers', hp: 200},
    ],
    ['Splash', 'Splash']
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

describe('a doubles turn with two Pokemon a side matches the sim', () => {
  for (const [name, spec] of Object.entries(CASES)) it(name, () => expect(turnDifference(spec)).toBeNull(), TIMEOUT);
});

describe('a doubles turn with two Pokemon a side refuses what it does not model yet', () => {
  it('refuses a move aimed at one Pokemon that names none, with two foes in front', () => {
    expect(refusal(pairs(OURS, ['Dragon Claw', 'Splash'], THEIRS, ['Splash', 'Splash']))).toMatch(/must name which/);
  });

  it('refuses an unsupported ability on a Pokemon nothing aims at', () => {
    const spec = pairs(OURS, ['Splash', 'Splash'], [{...BLISSEY, ability: UNKNOWN_ABILITY}, REGISTEEL], ['Splash', 'Splash']);
    expect(refusal({...spec, gen: unknownGen})).toMatch(/"unmodelledtrait" is not supported/);
  });

  it('refuses instruct on a partner still to move whose last move came before the projection', () => {
    const partner = {...ARCANINE, moves: ['Splash'], lastMove: 'Splash'};
    expect(refusal(pairs([GARCHOMP, partner], [at('Instruct', 0, 1), 'Splash'], THEIRS, ['Splash', 'Splash']))).toMatch(/aimed where it was aimed then/);
  });

  it('refuses instruct on a partner full paralysis may stop, whose older use was aimed before the projection', () => {
    const partner = {species: 'Dragapult', ability: 'Natural Cure', status: 'par', moves: ['Howl'], lastMove: 'Howl'};
    expect(refusal(pairs([partner, {...BLISSEY, moves: ['Instruct']}], ['Howl', at('Instruct', 0, 0)], THEIRS, ['Splash', 'Splash']))).toMatch(
      /aimed where it was aimed then/
    );
  });

  it('refuses instruct repeating a move other than the one its target chose', () => {
    const partner = {...ARCANINE, moves: ['Splash', 'Tackle'], lastMove: 'Tackle'};
    expect(refusal(pairs([GARCHOMP, partner], [at('Instruct', 0, 1), 'Splash'], THEIRS, ['Splash', 'Splash']))).toMatch(/not the move its target chose/);
  });

  it('refuses a move that names its own user', () => {
    expect(refusal(pairs(OURS, [at('Dragon Claw', 0, 0), 'Splash'], THEIRS, ['Splash', 'Splash']))).toMatch(/its own user/);
  });
});
