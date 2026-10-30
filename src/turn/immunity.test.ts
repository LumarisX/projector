import type {ActionSpec, BattleSpec, PokemonSpec} from '../spec';
import {turnDifference} from '../test/comparison';
import {gen} from '../test/dex';

const TIMEOUT = 300_000;

function single(attacker: PokemonSpec, move: string, defender: PokemonSpec): BattleSpec {
  return {gen, p1: {team: attacker, action: move}, p2: {team: defender, action: 'Splash'}};
}

type Pair = readonly [PokemonSpec, PokemonSpec];

function pairs(p1: Pair, p1Actions: readonly [ActionSpec | string, ActionSpec | string], p2: Pair): BattleSpec {
  return {
    gen,
    gameType: 'doubles',
    p1: {team: [...p1], active: [0, 1], action: [...p1Actions]},
    p2: {team: [...p2], active: [0, 1], action: ['Splash', 'Splash']},
  };
}

const GENGAR: PokemonSpec = {species: 'Gengar', ability: 'Natural Cure'};

const SKARMORY: PokemonSpec = {species: 'Skarmory', ability: 'Sturdy'};

const BRONZONG: PokemonSpec = {species: 'Bronzong', ability: 'Levitate'};

const GARCHOMP: PokemonSpec = {species: 'Garchomp', ability: 'Natural Cure'};

const ARCANINE: PokemonSpec = {species: 'Arcanine', ability: 'Natural Cure'};

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure'};

const REGISTEEL: PokemonSpec = {species: 'Registeel', ability: 'Clear Body'};

const SINGLES: {readonly [name: string]: BattleSpec} = {
  'a Normal move into a Ghost': single(GARCHOMP, 'Tackle', GENGAR),
  'a Ground move into a Flying type': single(GARCHOMP, 'Earthquake', SKARMORY),
  'a Ground move into Levitate': single(GARCHOMP, 'Earthquake', BRONZONG),
  'a Ground move through Levitate with Mold Breaker': single({species: 'Excadrill', ability: 'Mold Breaker'}, 'Earthquake', BRONZONG),
  'a Normal move into a Ghost with Scrappy': single({species: 'Flamigo', ability: 'Scrappy'}, 'Hyper Voice', GENGAR),
  'a Normal move into a Ghost with Mind\'s Eye': single({species: 'Ursaluna-Bloodmoon', ability: "Mind's Eye"}, 'Hyper Voice', GENGAR),
  'high jump kick crashes into a Ghost': single(GARCHOMP, 'High Jump Kick', GENGAR),
  'a powder move that lowers a stat passes over a Grass type': single(GARCHOMP, 'Cotton Spore', {species: 'Rillaboom', ability: 'Natural Cure'}),
};

const DOUBLES: {readonly [name: string]: BattleSpec} = {
  'earthquake passes over a Flying ally': pairs([GARCHOMP, SKARMORY], ['Earthquake', 'Splash'], [BLISSEY, REGISTEEL]),
  'earthquake passes under a Levitate foe': pairs([GARCHOMP, ARCANINE], ['Earthquake', 'Splash'], [BRONZONG, REGISTEEL]),
  'a spread Normal move passes through a Ghost foe': pairs([GARCHOMP, ARCANINE], ['Hyper Voice', 'Splash'], [GENGAR, REGISTEEL]),
};

describe('a type immunity stops a damaging move the way the sim does', () => {
  for (const [name, spec] of Object.entries(SINGLES)) it(name, () => expect(turnDifference(spec)).toBeNull(), TIMEOUT);
});

describe('a type immunity drops one target out of a spread move', () => {
  for (const [name, spec] of Object.entries(DOUBLES)) it(name, () => expect(turnDifference(spec)).toBeNull(), TIMEOUT);
});
