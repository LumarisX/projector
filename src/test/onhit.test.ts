import type {ActionSpec, BattleSpec, FieldSpec, PokemonSpec, SideSpec} from '../spec';
import {turnDifference} from './comparison';
import {gen} from './dex';

const TIMEOUT = 300_000;

const DRAGAPULT: PokemonSpec = {species: 'Dragapult', ability: 'Natural Cure'};

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure'};

const GARCHOMP: PokemonSpec = {species: 'Garchomp', ability: 'Natural Cure'};

const REGISTEEL: PokemonSpec = {species: 'Registeel', ability: 'Clear Body'};

type Pair = readonly [PokemonSpec, PokemonSpec];

type Actions = readonly [ActionSpec | string, ActionSpec | string];

function singles(p1: PokemonSpec, p1Action: string, p2: PokemonSpec, extra: {readonly field?: FieldSpec; readonly p1Side?: Partial<SideSpec>} = {}): BattleSpec {
  const spec: BattleSpec = {gen, p1: {team: p1, action: p1Action, ...extra.p1Side}, p2: {team: p2, action: 'Splash'}};
  return extra.field === undefined ? spec : {...spec, field: extra.field};
}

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

function knows(pokemon: PokemonSpec, move: string): PokemonSpec {
  return {...pokemon, moves: [move]};
}

const CASES: {readonly [name: string]: BattleSpec} = {
  'sand spit leaves a sandstorm already up as it was': singles(DRAGAPULT, 'Tackle', {...BLISSEY, ability: 'Sand Spit'}, {field: {weather: {id: 'sandstorm', state: {duration: 2}}}}),
  'sand spit lasts eight turns with smooth rock': singles(DRAGAPULT, 'Tackle', {...BLISSEY, ability: 'Sand Spit', item: 'Smooth Rock'}),
  'sand spit answers a special move too': singles(knows(DRAGAPULT, 'Shadow Ball'), 'Shadow Ball', {...BLISSEY, ability: 'Sand Spit'}),
  'seed sower replaces another terrain': singles(DRAGAPULT, 'Tackle', {...BLISSEY, ability: 'Seed Sower', hp: 400}, {field: {terrain: 'mistyterrain'}}),
  'toxic debris adds a second layer': singles(DRAGAPULT, 'Tackle', {...BLISSEY, ability: 'Toxic Debris'}, {
    p1Side: {conditions: [{id: 'toxicspikes', state: {duration: 0, layers: 1}}]},
  }),
  'toxic debris stops at two layers': singles(DRAGAPULT, 'Tackle', {...BLISSEY, ability: 'Toxic Debris'}, {
    p1Side: {conditions: [{id: 'toxicspikes', state: {duration: 0, layers: 2}}]},
  }),
  'toxic debris ignores a special move': singles(knows(DRAGAPULT, 'Shadow Ball'), 'Shadow Ball', {...BLISSEY, ability: 'Toxic Debris'}),
  'toxic debris struck by its partner lays on the foes': pairs([GARCHOMP, {...BLISSEY, ability: 'Toxic Debris'}], [at('Tackle', 0, 1), 'Splash'], [DRAGAPULT, REGISTEEL], [
    'Splash',
    'Splash',
  ]),
  'toxic chain does not reach past shield dust': singles({...DRAGAPULT, ability: 'Toxic Chain'}, 'Tackle', {...BLISSEY, ability: 'Shield Dust'}),
  'toxic chain cannot poison a steel type': singles({...DRAGAPULT, ability: 'Toxic Chain'}, 'Tackle', REGISTEEL),
  'toxic chain answers a move with no contact': singles({...knows(DRAGAPULT, 'Shadow Ball'), ability: 'Toxic Chain'}, 'Shadow Ball', BLISSEY),
  'mummy spreads from a holder the hit knocked out': singles(DRAGAPULT, 'Tackle', {...BLISSEY, ability: 'Mummy', hp: 1}),
  'mummy does not spread without contact': singles(knows(DRAGAPULT, 'Shadow Ball'), 'Shadow Ball', {...BLISSEY, ability: 'Mummy'}),
  'mummy does not overwrite an ability that cannot be suppressed': singles({...DRAGAPULT, ability: 'As One (Glastrier)'}, 'Tackle', {...BLISSEY, ability: 'Mummy'}),
  'mummy does not reach past an ability shield': singles({...DRAGAPULT, item: 'Ability Shield'}, 'Tackle', {...BLISSEY, ability: 'Mummy'}),
  'lingering aroma takes the attacker\'s own effects away': singles({...DRAGAPULT, ability: 'Speed Boost'}, 'Tackle', {...BLISSEY, ability: 'Lingering Aroma'}),
  'wandering spirit swaps from a holder the hit knocked out': singles(DRAGAPULT, 'Tackle', {...BLISSEY, ability: 'Wandering Spirit', hp: 1}),
  'wandering spirit hands over an ability that starts the weather': singles({...DRAGAPULT, ability: 'Sand Stream'}, 'Tackle', {...BLISSEY, ability: 'Wandering Spirit'}),
  'wandering spirit does not swap with wonder guard': singles({...DRAGAPULT, ability: 'Wonder Guard'}, 'Tackle', {...BLISSEY, ability: 'Wandering Spirit'}),
  'rattled ignores a move of another type': singles(DRAGAPULT, 'Tackle', {...BLISSEY, ability: 'Rattled'}),
  'innards out is stopped by magic guard': singles({...DRAGAPULT, ability: 'Magic Guard'}, 'Tackle', {...BLISSEY, ability: 'Innards Out', hp: 100}),
  'innards out can knock the attacker out': singles({...DRAGAPULT, hp: 50}, 'Tackle', {...BLISSEY, ability: 'Innards Out', hp: 100}),
  'innards out does nothing while its holder stands': singles(DRAGAPULT, 'Tackle', {...BLISSEY, ability: 'Innards Out'}),
};

describe('on-hit abilities answer the way the sim does', () => {
  for (const [name, spec] of Object.entries(CASES)) it(name, () => expect(turnDifference(spec)).toBeNull(), TIMEOUT);
});

describe('on-hit abilities refuse what this cannot answer', () => {
  it('refuses innards out after a multi-hit move', () => {
    expect(() => turnDifference(singles(knows(DRAGAPULT, 'Bullet Seed'), 'Bullet Seed', {...BLISSEY, ability: 'Innards Out', hp: 10}))).toThrow(
      /adds up every hit/
    );
  });

  it('refuses toxic chain and a target ability answering the same hit at the same point', () => {
    expect(() => turnDifference(singles({...DRAGAPULT, ability: 'Toxic Chain'}, 'Tackle', {...BLISSEY, ability: 'Mummy'}))).toThrow(/decided by speed/);
  });
});
