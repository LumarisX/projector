import type {ActionSpec, BattleSpec, ConditionSpec, PokemonSpec, SideActionSpec} from '../spec';
import {capGen, gen, pastGen} from './dex';
import {turnDifference} from './comparison';

const TIMEOUT = 300_000;

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure', moves: ['Splash']};

const CORVIKNIGHT: PokemonSpec = {species: 'Corviknight', ability: 'Pressure', moves: ['Splash']};

const SNORLAX: PokemonSpec = {species: 'Snorlax', ability: 'Thick Fat', moves: ['Splash', 'Roar']};

const SUCTION: PokemonSpec = {...SNORLAX, ability: 'Suction Cups'};

function forcing(user: PokemonSpec, move: string, team: readonly PokemonSpec[], foeAction: SideActionSpec = 'Splash', conditions?: readonly ConditionSpec[]): BattleSpec {
  const p2 = {team: [...team], action: foeAction};
  return {
    gen,
    p1: {team: [user, BLISSEY], action: move},
    p2: conditions === undefined ? p2 : {...p2, conditions},
  };
}

const ROARING: PokemonSpec = {species: 'Garchomp', ability: 'Rough Skin', moves: ['Roar', 'Whirlwind', 'Dragon Tail']};

const TAILING: PokemonSpec = {species: 'Dragonite', ability: 'Inner Focus', moves: ['Dragon Tail', 'Circle Throw']};

const STRIKER: PokemonSpec = {species: 'Garchomp', ability: 'Rough Skin', moves: ['Tackle']};

const CARDED: PokemonSpec = {...SNORLAX, item: 'Red Card'};

function redCard(attacker: PokemonSpec, team: readonly PokemonSpec[], move = 'Tackle'): BattleSpec {
  return {gen, p1: {team: [attacker, BLISSEY], action: move}, p2: {team: [...team], action: 'Splash'}};
}

describe('a Pokemon forced out matches the sim, whole turn', () => {
  const cases: {readonly [what: string]: BattleSpec} = {
    'Roar dragging in the only Pokemon on the bench': forcing(ROARING, 'Roar', [SNORLAX, BLISSEY]),
    'Roar branching evenly over a two-Pokemon bench': forcing(ROARING, 'Roar', [SNORLAX, BLISSEY, CORVIKNIGHT]),
    'Whirlwind dragging a Pokemon onto Stealth Rock': forcing(ROARING, 'Whirlwind', [SNORLAX, CORVIKNIGHT], 'Splash', ['stealthrock']),
    'Roar through Protect': forcing(ROARING, 'Roar', [{...SNORLAX, moves: ['Protect']}, BLISSEY], 'Protect'),
    'Roar past a Substitute': forcing(ROARING, 'Roar', [{...SNORLAX, volatiles: [{id: 'substitute', state: {hp: 100}}]}, BLISSEY]),
    'Roar failing on an empty bench': forcing(ROARING, 'Roar', [SNORLAX]),
    'Roar stopped by Soundproof': forcing(ROARING, 'Roar', [{...SNORLAX, ability: 'Soundproof'}, BLISSEY]),
    'Roar held off by Suction Cups': forcing(ROARING, 'Roar', [SUCTION, BLISSEY]),
    'Roar held off by Guard Dog': forcing(ROARING, 'Roar', [{species: 'Mabosstiff', ability: 'Guard Dog', moves: ['Splash']}, BLISSEY]),
    'Roar cancelling the move a slower Roar had queued': forcing(ROARING, 'Roar', [SNORLAX, BLISSEY], 'Roar'),
    'Regenerator healing a Pokemon dragged out': forcing(ROARING, 'Roar', [{species: 'Toxapex', ability: 'Regenerator', moves: ['Splash'], hp: 100}, BLISSEY]),
    'Intimidate from a Pokemon dragged in': forcing(ROARING, 'Roar', [SNORLAX, {species: 'Gyarados', ability: 'Intimidate', moves: ['Splash']}]),
    'Dragon Tail landing its damage before the drag': forcing(TAILING, 'Dragon Tail', [SNORLAX, BLISSEY]),
    'Circle Throw branching over a two-Pokemon bench': forcing(TAILING, 'Circle Throw', [SNORLAX, BLISSEY, CORVIKNIGHT]),
    'Dragon Tail on an empty bench, only dealing damage': forcing(TAILING, 'Dragon Tail', [SNORLAX]),
    'Dragon Tail into a Substitute, which drags nothing': forcing(TAILING, 'Dragon Tail', [{...SNORLAX, volatiles: [{id: 'substitute', state: {hp: 100}}]}, BLISSEY]),
    'Dragon Tail held off by Suction Cups': forcing(TAILING, 'Dragon Tail', [SUCTION, BLISSEY]),
    'Mold Breaker Dragon Tail through Suction Cups': forcing({species: 'Haxorus', ability: 'Mold Breaker', moves: ['Dragon Tail']}, 'Dragon Tail', [SUCTION, BLISSEY]),
    'Rough Skin answering Dragon Tail after the drag is set': forcing(TAILING, 'Dragon Tail', [{species: 'Garchomp', ability: 'Rough Skin', moves: ['Splash']}, BLISSEY]),
    'Rough Skin knocking out the Dragon Tail user, which still drags': {
      gen,
      p1: {team: {...TAILING, hp: 10}, action: 'Dragon Tail'},
      p2: {team: [{species: 'Garchomp', ability: 'Rough Skin', moves: ['Splash']}, {species: 'Gyarados', ability: 'Intimidate', moves: ['Splash']}], action: 'Splash'},
    },
    'Dragon Tail knocking out its target, which is not dragged': forcing(TAILING, 'Dragon Tail', [{...SNORLAX, hp: 1}, BLISSEY]),
    'Roar bounced back by Magic Bounce': forcing(ROARING, 'Roar', [{species: 'Espeon', ability: 'Magic Bounce', moves: ['Splash']}, BLISSEY]),
    'Mountaineer dragged onto Stealth Rock, which spares it': {
      ...forcing(ROARING, 'Roar', [SNORLAX, {...CORVIKNIGHT, ability: 'Mountaineer'}], 'Splash', ['stealthrock']),
      gen: capGen,
    },
    'Red Card sending the attacker back': redCard(STRIKER, [CARDED]),
    'Red Card skipping Life Orb recoil on the attacker it sends back': redCard({...STRIKER, item: 'Life Orb'}, [CARDED]),
    'Red Card spent against Suction Cups, which stays in': redCard({...STRIKER, ability: 'Suction Cups'}, [CARDED]),
    'Red Card with nothing on the attacker bench': {gen, p1: {team: STRIKER, action: 'Tackle'}, p2: {team: CARDED, action: 'Splash'}},
    'Red Card branching over a two-Pokemon bench': {
      gen,
      p1: {team: [STRIKER, BLISSEY, CORVIKNIGHT], action: 'Tackle'},
      p2: {team: CARDED, action: 'Splash'},
    },
    'Red Card behind a Substitute': redCard(STRIKER, [{...CARDED, volatiles: [{id: 'substitute', state: {hp: 100}}]}]),
    'Red Card unused against a Sheer Force move': redCard({species: 'Garchomp', ability: 'Sheer Force', moves: ['Poison Jab']}, [CARDED], 'Poison Jab'),
    'Red Card unused when Dragon Tail drags its holder first': redCard(TAILING, [CARDED, BLISSEY], 'Dragon Tail'),
    'Red Card holder knocked out, so the card never acts': redCard(STRIKER, [{...CARDED, hp: 1}]),
    'Pickpocket stealing nothing from a Dragon Tail it is dragged by': forcing(
      {...TAILING, item: 'Leftovers'},
      'Dragon Tail',
      [{species: 'Weavile', ability: 'Pickpocket', moves: ['Splash']}, BLISSEY]
    ),
    'Unburden from a Red Card spent': redCard(STRIKER, [{...CARDED, species: 'Sceptile', ability: 'Unburden'}]),
    'Zen Mode Darmanitan dragged out, leaving its forme behind': {
      ...forcing(ROARING, 'Roar', [{species: 'Darmanitan', ability: 'Zen Mode', moves: ['Splash'], hp: 100}, BLISSEY]),
      gen: pastGen,
    },
  };

  for (const [what, spec] of Object.entries(cases)) {
    it(`agrees on ${what}`, () => {
      expect(turnDifference(spec)).toBeNull();
    }, TIMEOUT);
  }
});

function at(move: string, side: 0 | 1, position: number): ActionSpec {
  return {move, target: {side, position}};
}

function doubled(ours: readonly PokemonSpec[], ourActions: SideActionSpec, theirs: readonly PokemonSpec[], theirActions: SideActionSpec): BattleSpec {
  return {
    gen,
    gameType: 'doubles',
    p1: {team: [...ours], active: [0, 1], action: ourActions},
    p2: {team: [...theirs], active: [0, 1], action: theirActions},
  };
}

const PARTNER: PokemonSpec = {species: 'Clefable', ability: 'Magic Guard', moves: ['Splash']};

const TATSUGIRI: PokemonSpec = {species: 'Tatsugiri', ability: 'Commander', volatiles: ['commanding']};

const DONDOZO: PokemonSpec = {species: 'Dondozo', ability: 'Oblivious', volatiles: ['commanded'], boosts: {atk: 2, def: 2, spa: 2, spd: 2, spe: 2}};

describe('a Pokemon forced out of a doubles battle matches the sim, whole turn', () => {
  const cases: {readonly [what: string]: BattleSpec} = {
    'Dragon Tail dragging one of two foes': doubled([TAILING, PARTNER], [at('Dragon Tail', 1, 0), 'Splash'], [SNORLAX, BLISSEY, CORVIKNIGHT], ['Splash', 'Splash']),
    'Roar failing on a commanded Dondozo': doubled([ROARING, BLISSEY], [at('Roar', 1, 1), 'Splash'], [TATSUGIRI, DONDOZO, CORVIKNIGHT], ['Splash', 'Splash']),
    'Roar on a slower foe that has yet to move': doubled(
      [ROARING, BLISSEY],
      [at('Roar', 1, 0), 'Splash'],
      [{...SNORLAX, moves: ['Roar']}, BLISSEY, CORVIKNIGHT],
      [at('Roar', 0, 1), 'Splash']
    ),
  };

  for (const [what, spec] of Object.entries(cases)) {
    it(`agrees on ${what}`, () => {
      expect(turnDifference(spec)).toBeNull();
    }, TIMEOUT);
  }
});
