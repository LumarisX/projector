import type {BattleSpec, FieldSpec, PokemonSpec} from '../spec';
import {turnDifference} from './comparison';
import {gen} from './dex';

const TIMEOUT = 300_000;

const CORVIKNIGHT: PokemonSpec = {species: 'Corviknight', ability: 'Pressure'};

const SNORLAX: PokemonSpec = {species: 'Snorlax', ability: 'Thick Fat'};

const SWAMPERT: PokemonSpec = {species: 'Swampert', ability: 'Torrent'};

const HAWLUCHA: PokemonSpec = {species: 'Hawlucha', ability: 'Limber'};

const RILLABOOM: PokemonSpec = {species: 'Rillaboom', ability: 'Overgrow'};

const DRAGAPULT: PokemonSpec = {species: 'Dragapult', ability: 'Clear Body'};

function singles(attacker: PokemonSpec, move: string, defender: PokemonSpec, field?: FieldSpec): BattleSpec {
  return {gen, p1: {team: attacker, action: move}, p2: {team: defender, action: 'Splash'}, ...(field === undefined ? {} : {field})};
}

const GRASSY: FieldSpec = {terrain: 'grassyterrain'};

const CASES: {readonly [name: string]: BattleSpec} = {
  'body press hits with defense': singles(CORVIKNIGHT, 'Body Press', SNORLAX),
  'body press reads defense boosts and not attack boosts': singles({...CORVIKNIGHT, boosts: {def: 2, atk: -3}}, 'Body Press', SNORLAX),
  'body press ignores a lowered defense only on a critical hit': singles({...CORVIKNIGHT, boosts: {def: -2}}, 'Body Press', SNORLAX),
  'body press takes a choice band': singles({...CORVIKNIGHT, item: 'Choice Band'}, 'Body Press', SNORLAX),
  'body press takes no eviolite': singles(
    {species: 'Corvisquire', ability: 'Unnerve', item: 'Eviolite', moves: ['Body Press']},
    'Body Press',
    SNORLAX
  ),
  'body press is halved by a burn': singles({...CORVIKNIGHT, status: 'brn'}, 'Body Press', SNORLAX),
  'body press against unaware loses its boosts': singles({...CORVIKNIGHT, boosts: {def: 2}}, 'Body Press', {...SNORLAX, ability: 'Unaware'}),
  'body press in wonder room still hits with defense': singles(CORVIKNIGHT, 'Body Press', SNORLAX, {pseudoWeather: ['Wonder Room']}),
  'body press in wonder room reads special defense boosts': singles({...CORVIKNIGHT, boosts: {def: 1, spd: 2}}, 'Body Press', SNORLAX, {
    pseudoWeather: ['Wonder Room'],
  }),
  'freeze-dry is strong against water': singles(DRAGAPULT, 'Freeze-Dry', SWAMPERT),
  'freeze-dry sets off a weakness policy on water': singles(DRAGAPULT, 'Freeze-Dry', {...SWAMPERT, item: 'Weakness Policy'}),
  'freeze-dry against a type it does nothing special to': singles(DRAGAPULT, 'Freeze-Dry', SNORLAX),
  'flying press counts both types': singles(HAWLUCHA, 'Flying Press', RILLABOOM),
  'flying press against a steel type': singles(HAWLUCHA, 'Flying Press', {species: 'Registeel', ability: 'Clear Body'}),
  'flying press does nothing to a ghost': singles(HAWLUCHA, 'Flying Press', DRAGAPULT),
  'grassy glide goes first on grassy terrain': singles(RILLABOOM, 'Grassy Glide', {...DRAGAPULT, hp: 1}, GRASSY),
  'grassy glide waits its turn off the terrain': singles(RILLABOOM, 'Grassy Glide', DRAGAPULT),
};

const DUELS: {readonly [name: string]: BattleSpec} = {
  'grassy glide beats a faster foe to it on the terrain': {
    gen,
    p1: {team: RILLABOOM, action: 'Grassy Glide'},
    p2: {team: {...DRAGAPULT, hp: 1}, action: 'Dragon Claw'},
    field: GRASSY,
  },
  'grassy glide from an airborne user gains nothing': {
    gen,
    p1: {team: {...RILLABOOM, item: 'Air Balloon'}, action: 'Grassy Glide'},
    p2: {team: {...DRAGAPULT, hp: 1}, action: 'Dragon Claw'},
    field: GRASSY,
  },
};

describe('moves that read a stat, a type or a priority of their own match the sim', () => {
  for (const [name, spec] of Object.entries({...CASES, ...DUELS})) it(name, () => expect(turnDifference(spec)).toBeNull(), TIMEOUT);
});
