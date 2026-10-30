import {resolve} from '../spec';
import type {ActionSpec, BattleSpec, PokemonSpec} from '../spec';
import {projectTurn} from '../turn';
import {turnDifference} from './comparison';
import {gen} from './dex';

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

const LIGHTNING_ROD: Pair = [{...BLISSEY, ability: 'Lightning Rod'}, REGISTEEL];

const CASES: {readonly [name: string]: BattleSpec} = {
  'follow me draws a move aimed at its partner': pairs(OURS, [at('Dragon Claw', 1, 1), 'Splash'], THEIRS, ['Follow Me', 'Splash']),
  'follow me draws a move aimed at the attacker\'s own partner': pairs(OURS, [at('Dragon Claw', 0, 1), 'Splash'], THEIRS, ['Follow Me', 'Splash']),
  'rage powder draws a move from a foe it can reach': pairs(OURS, [at('Dragon Claw', 1, 1), 'Splash'], THEIRS, ['Rage Powder', 'Splash']),
  'rage powder lets a Grass attacker through': pairs(
    [{species: 'Rillaboom', ability: 'Natural Cure'}, ARCANINE],
    [at('Dragon Claw', 1, 1), 'Splash'],
    THEIRS,
    ['Rage Powder', 'Splash']
  ),
  'the faster of two follow me users draws the move': pairs(OURS, [at('Dragon Claw', 1, 1), 'Splash'], THEIRS, ['Follow Me', 'Follow Me']),
  'lightning rod draws an electric move and absorbs it': pairs(OURS, [at('Thunderbolt', 1, 1), 'Splash'], LIGHTNING_ROD, ['Splash', 'Splash']),
  'lightning rod draws a move from its holder\'s own partner': pairs(
    [GARCHOMP, {...ARCANINE, ability: 'Lightning Rod'}],
    [at('Thunderbolt', 1, 0), 'Splash'],
    THEIRS,
    ['Splash', 'Splash']
  ),
  'storm drain draws a water move and absorbs it': pairs(
    OURS,
    [at('Hydro Pump', 1, 1), 'Splash'],
    [{...BLISSEY, ability: 'Storm Drain'}, REGISTEEL],
    ['Splash', 'Splash']
  ),
  'mold breaker is not drawn by lightning rod': pairs(
    [{...GARCHOMP, ability: 'Mold Breaker'}, ARCANINE],
    [at('Thunderbolt', 1, 1), 'Splash'],
    LIGHTNING_ROD,
    ['Splash', 'Splash']
  ),
  'follow me outranks lightning rod': pairs(OURS, [at('Thunderbolt', 1, 1), 'Splash'], [BLISSEY, {...REGISTEEL, ability: 'Lightning Rod'}], ['Follow Me', 'Splash']),
  'helping hand raises its partner\'s move': pairs(OURS, [at('Dragon Claw', 1, 1), at('Helping Hand', 0, 0)], THEIRS, ['Splash', 'Splash']),
  'helping hand fails once its partner has moved': pairs(OURS, [at('Helping Hand', 0, 1), at('Helping Hand', 0, 0)], THEIRS, ['Splash', 'Splash']),
};

const SINGLES: BattleSpec = {
  gen,
  p1: {team: BLISSEY, action: 'Follow Me'},
  p2: {team: GARCHOMP, action: 'Splash'},
};

function refusal(spec: BattleSpec): string {
  try {
    projectTurn(resolve(spec));
    return 'answered';
  } catch (error) {
    return (error as Error).message;
  }
}

describe('a move is drawn to another target the way the sim draws it', () => {
  for (const [name, spec] of Object.entries(CASES)) it(name, () => expect(turnDifference(spec)).toBeNull(), TIMEOUT);

  it('fails follow me in singles', () => expect(turnDifference(SINGLES)).toBeNull(), TIMEOUT);
});

describe('a redirection this cannot order is refused', () => {
  it('refuses two redirections tied on priority and speed', () => {
    const twins: Pair = [
      {...BLISSEY, ability: 'Lightning Rod'},
      {...BLISSEY, ability: 'Lightning Rod'},
    ];
    expect(refusal(pairs(OURS, [at('Thunderbolt', 1, 1), 'Splash'], twins, ['Splash', 'Splash']))).toMatch(/same priority and speed/);
  });
});
