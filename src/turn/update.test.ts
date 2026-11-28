import {gen} from '../test/dex';
import {resolve} from '../spec';
import type {BattleSpec, PokemonSpec} from '../spec';
import {turnDifference} from '../test/comparison';
import {projectTurn} from './turn';

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure'};

const USER: PokemonSpec = {species: 'Garchomp', ability: 'Sand Veil'};

const MENTAL_LOAD: PokemonSpec = {
  ...BLISSEY,
  item: 'Mental Herb',
  moves: ['Ice Beam', 'Tackle'],
  lastMove: 'Tackle',
  volatiles: ['taunt', {id: 'disable', state: {duration: 3, move: 'tackle'}}],
};

function spec(holder: PokemonSpec, move = 'Splash', attacker: PokemonSpec = USER, field?: BattleSpec['field'], reply = 'Splash'): BattleSpec {
  const base: BattleSpec = {gen, p1: {team: attacker, action: move}, p2: {team: holder, action: reply}};
  return field === undefined ? base : {...base, field};
}

function projecting(scenario: BattleSpec): () => unknown {
  return () => projectTurn(resolve(scenario));
}

const BREAKER: PokemonSpec = {...USER, ability: 'Mold Breaker'};

function broken(move: string, ability: string, reply = 'Splash'): BattleSpec {
  return spec({...BLISSEY, ability, moves: [reply]}, move, {...BREAKER, moves: [move]}, undefined, reply);
}

describe('a turn cannot start on what an ability cures the moment it is held', () => {
  const cases: readonly {readonly what: string; readonly holder: PokemonSpec}[] = [
    {what: 'Limber holding paralysis', holder: {...BLISSEY, ability: 'Limber', status: 'par'}},
    {what: 'Insomnia holding sleep', holder: {...BLISSEY, ability: 'Insomnia', status: {id: 'slp', state: {time: 2, startTime: 3}}}},
    {what: 'Own Tempo confused', holder: {...BLISSEY, ability: 'Own Tempo', volatiles: [{id: 'confusion', state: {time: 3}}]}},
    {what: 'Oblivious taunted', holder: {...BLISSEY, ability: 'Oblivious', volatiles: ['taunt']}},
  ];

  for (const {what, holder} of cases) {
    it(`refuses ${what}`, () => {
      expect(projecting(spec(holder))).toThrow(/so no turn starts that way/);
    });
  }

  it('allows a held item that cures, since the sim lets a turn start that way', () => {
    expect(projecting(spec({...BLISSEY, item: 'Mental Herb', volatiles: ['taunt']}, 'Splash', USER, undefined, 'Ice Beam'))).not.toThrow();
  });
});

describe('a Pokemon carrying what its own ability or item cures is cured the way the sim does', () => {
  const cases: readonly {readonly what: string; readonly holder: PokemonSpec; readonly reply?: string}[] = [
    {what: 'Mental Herb under Taunt', holder: {...BLISSEY, item: 'Mental Herb', volatiles: ['taunt']}, reply: 'Ice Beam'},
    {what: 'Mental Herb under Taunt and Disable at once', holder: MENTAL_LOAD, reply: 'Ice Beam'},
    {what: 'Mental Herb holding nothing it cures', holder: {...BLISSEY, item: 'Mental Herb', volatiles: ['focusenergy']}},
    {what: 'Limber holding a burn it does not cure', holder: {...BLISSEY, ability: 'Limber', status: 'brn'}},
  ];

  for (const {what, holder, reply} of cases) {
    it(`agrees on ${what}`, () => {
      expect(turnDifference(spec(holder, 'Splash', USER, undefined, reply))).toBeNull();
    }, 300_000);
  }

  const midTurn: readonly {readonly what: string; readonly scenario: BattleSpec}[] = [
    {what: 'Mold Breaker Thunder Wave through Limber', scenario: broken('Thunder Wave', 'Limber', 'Tackle')},
    {what: 'Mold Breaker Spore through Insomnia', scenario: broken('Spore', 'Insomnia', 'Tackle')},
    {what: 'Mold Breaker Spore through Vital Spirit', scenario: broken('Spore', 'Vital Spirit')},
    {what: 'Mold Breaker Toxic through Immunity', scenario: broken('Toxic', 'Immunity')},
    {what: 'Mold Breaker Toxic through Pastel Veil', scenario: broken('Toxic', 'Pastel Veil')},
    {what: 'Mold Breaker Will-O-Wisp through Water Veil', scenario: broken('Will-O-Wisp', 'Water Veil')},
    {what: 'Mold Breaker Will-O-Wisp through Water Bubble', scenario: broken('Will-O-Wisp', 'Water Bubble')},
    {what: 'Mold Breaker Will-O-Wisp through Thermal Exchange', scenario: broken('Will-O-Wisp', 'Thermal Exchange')},
    {what: 'Mold Breaker Ice Beam freezing through Magma Armor', scenario: broken('Ice Beam', 'Magma Armor')},
    {what: 'Mold Breaker Confuse Ray through Own Tempo', scenario: broken('Confuse Ray', 'Own Tempo', 'Tackle')},
    {
      what: 'Mold Breaker Taunt through Oblivious',
      scenario: spec({...BLISSEY, ability: 'Oblivious', hp: 300, moves: ['Recover']}, 'Taunt', {...BREAKER, moves: ['Taunt']}, undefined, 'Recover'),
    },
    {
      what: 'Mold Breaker Taunt through Oblivious holding Mental Herb',
      scenario: spec(
        {...BLISSEY, ability: 'Oblivious', item: 'Mental Herb', hp: 300, moves: ['Recover']},
        'Taunt',
        {...BREAKER, moves: ['Taunt']},
        undefined,
        'Recover'
      ),
    },
    {
      what: 'a faster Taunt shaken off by Mental Herb before a status move',
      scenario: spec({...BLISSEY, item: 'Mental Herb', moves: ['Calm Mind']}, 'Taunt', {...USER, moves: ['Taunt']}, undefined, 'Calm Mind'),
    },
    {
      what: 'a faster Disable shaken off by Mental Herb before the disabled move',
      scenario: spec({...BLISSEY, item: 'Mental Herb', moves: ['Tackle'], lastMove: 'Tackle'}, 'Disable', {...USER, moves: ['Disable']}, undefined, 'Tackle'),
    },
    {
      what: 'cursed body disabling a mental herb holder',
      scenario: spec({...BLISSEY, ability: 'Cursed Body'}, 'Tackle', {...USER, item: 'Mental Herb', moves: ['Tackle']}),
    },
  ];

  for (const {what, scenario} of midTurn) {
    it(`agrees on ${what}`, () => {
      expect(turnDifference(scenario)).toBeNull();
    }, 300_000);
  }
});

describe('the status immunities answer the way the sim does', () => {
  const cases: readonly {readonly what: string; readonly spec: BattleSpec}[] = [
    {what: 'Leaf Guard out of the sun', spec: spec({...BLISSEY, ability: 'Leaf Guard'}, 'Will-O-Wisp')},
    {what: 'Leaf Guard under sun against sleep', spec: spec({...BLISSEY, ability: 'Leaf Guard'}, 'Spore', USER, {weather: 'sunnyday'})},
    {what: 'Purifying Salt against Thunder Wave', spec: spec({...BLISSEY, ability: 'Purifying Salt'}, 'Thunder Wave')},
    {what: 'Purifying Salt against a non-Ghost hit', spec: spec({...BLISSEY, ability: 'Purifying Salt'}, 'Tackle')},
    {what: 'Pastel Veil against Toxic', spec: spec({...BLISSEY, ability: 'Pastel Veil'}, 'Toxic')},
    {what: 'Vital Spirit against a paralysing move', spec: spec({...BLISSEY, ability: 'Vital Spirit'}, 'Thunder Wave')},
  ];

  for (const {what, spec: scenario} of cases) {
    it(`agrees on ${what}`, () => {
      expect(turnDifference(scenario)).toBeNull();
    }, 120_000);
  }
});
