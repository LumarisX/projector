import type {BattleSpec, PokemonSpec} from '../spec';
import {turnDifference} from './comparison';
import {gen} from './dex';

const TIMEOUT = 300_000;

const FLUTTER_MANE: PokemonSpec = {species: 'Flutter Mane', ability: 'Protosynthesis'};

const IRON_BUNDLE: PokemonSpec = {species: 'Iron Bundle', ability: 'Quark Drive'};

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure'};

const CORVIKNIGHT: PokemonSpec = {species: 'Corviknight', ability: 'Natural Cure'};

const CASES: {readonly [name: string]: BattleSpec} = {
  'protosynthesis raises the first of two tied stats in the sun': {
    gen,
    p1: {team: FLUTTER_MANE, action: 'Moonblast'},
    p2: {team: BLISSEY, action: 'Splash'},
    field: {weather: 'sunnyday'},
  },
  'protosynthesis counts boosts when it picks a stat': {
    gen,
    p1: {team: {...FLUTTER_MANE, boosts: {spe: 1}}, action: 'Moonblast'},
    p2: {team: BLISSEY, action: 'Splash'},
    field: {weather: 'sunnyday'},
  },
  'booster energy starts protosynthesis without the sun': {
    gen,
    p1: {team: {...FLUTTER_MANE, item: 'Booster Energy'}, action: 'Moonblast'},
    p2: {team: BLISSEY, action: 'Splash'},
  },
  'quark drive raises its best stat in electric terrain': {
    gen,
    p1: {team: IRON_BUNDLE, action: 'Ice Beam'},
    p2: {team: BLISSEY, action: 'Splash'},
    field: {terrain: 'electricterrain'},
  },
  'protosynthesis wakes when a faster foe brings the sun': {
    gen,
    p1: {team: {...FLUTTER_MANE, boosts: {spe: -2}}, action: 'Moonblast'},
    p2: {team: CORVIKNIGHT, action: 'Sunny Day'},
  },
  'protosynthesis ends with the sun': {
    gen,
    p1: {team: FLUTTER_MANE, action: 'Moonblast'},
    p2: {team: BLISSEY, action: 'Splash'},
    field: {weather: {id: 'sunnyday', state: {duration: 1}}},
  },
};

describe('protosynthesis and quark drive answer the way the sim does', () => {
  for (const [name, spec] of Object.entries(CASES)) it(name, () => expect(turnDifference(spec)).toBeNull(), TIMEOUT);
});
