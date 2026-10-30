import type {BattleSpec, PokemonSpec} from '../spec';
import {turnDifference} from '../test/comparison';
import {gen} from '../test/dex';

const TIMEOUT = 300_000;

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure'};

function healing(healer: PokemonSpec, move: string): BattleSpec {
  return {gen, p1: {team: healer, action: move}, p2: {team: BLISSEY, action: 'Splash'}};
}

const CASES: {readonly [name: string]: BattleSpec} = {
  'recover heals half': healing({species: 'Garchomp', ability: 'Natural Cure', hp: 40}, 'Recover'),
  'recover heals no more than is missing': healing({species: 'Garchomp', ability: 'Natural Cure', hp: 300}, 'Recover'),
  'recover fails at full hp': healing({species: 'Garchomp', ability: 'Natural Cure'}, 'Recover'),
  'slack off rounds half of an odd maximum': healing({species: 'Slowbro', ability: 'Natural Cure', hp: 20}, 'Slack Off'),
  'life dew heals a quarter in singles': healing({species: 'Garchomp', ability: 'Natural Cure', hp: 40}, 'Life Dew'),
};

describe('a move that heals by a share of maximum hp heals the way the sim does', () => {
  for (const [name, spec] of Object.entries(CASES)) it(name, () => expect(turnDifference(spec)).toBeNull(), TIMEOUT);
});
