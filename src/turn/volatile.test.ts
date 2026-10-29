import {gen} from '../test/dex';
import {resolve} from '../spec';
import type {BattleSpec, ConditionSpec, FieldSpec, PokemonSpec} from '../spec';
import {turnDifference} from '../test/comparison';
import {projectTurn} from './turn';

const DRAGAPULT: PokemonSpec = {species: 'Dragapult', ability: 'Natural Cure'};

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure'};

const JOLTEON: Partial<PokemonSpec> = {species: 'Jolteon'};

const SNORLAX: Partial<PokemonSpec> = {species: 'Snorlax', ability: 'Thick Fat'};

function spec(
  move: string,
  target: Partial<PokemonSpec> = {},
  user: Partial<PokemonSpec> = {},
  reply = 'Splash',
  extra: {readonly field?: FieldSpec; readonly conditions?: readonly ConditionSpec[]} = {}
): BattleSpec {
  const p2 =
    extra.conditions === undefined
      ? {team: {...BLISSEY, ...target}, action: reply}
      : {team: {...BLISSEY, ...target}, action: reply, conditions: extra.conditions};
  const sides: BattleSpec = {gen, p1: {team: {...DRAGAPULT, ...user}, action: move}, p2};
  return extra.field === undefined ? sides : {...sides, field: extra.field};
}

describe('a status move that sets a volatile answers the way the sim does', () => {
  const cases: readonly {readonly what: string; readonly spec: BattleSpec}[] = [
    {what: 'Confuse Ray, over every length the confusion can run', spec: spec('Confuse Ray')},
    {what: 'Supersonic, which can miss', spec: spec('Supersonic')},
    {what: 'Sweet Kiss', spec: spec('Sweet Kiss')},
    {what: 'Confuse Ray into a target already confused', spec: spec('Confuse Ray', {volatiles: [{id: 'confusion', state: {time: 3}}]})},
    {what: 'Confuse Ray into Own Tempo', spec: spec('Confuse Ray', {ability: 'Own Tempo'})},
    {what: 'Confuse Ray into a grounded target under Misty Terrain', spec: spec('Confuse Ray', {}, {}, 'Splash', {field: {terrain: 'mistyterrain'}})},
    {what: 'Confuse Ray into Safeguard', spec: spec('Confuse Ray', {}, {}, 'Splash', {conditions: ['safeguard']})},
    {what: 'Focus Energy', spec: spec('Focus Energy')},
    {what: 'Focus Energy on a user already focused', spec: spec('Focus Energy', {}, {volatiles: ['focusenergy']})},
    {what: 'Gastro Acid before a burned Guts holder attacks', spec: spec('Gastro Acid', {ability: 'Guts', status: 'brn'}, JOLTEON, 'Tackle')},
    {
      what: 'Gastro Acid into Ability Shield',
      spec: spec('Gastro Acid', {ability: 'Guts', status: 'brn', item: 'Ability Shield'}, JOLTEON, 'Tackle'),
    },
    {
      what: 'a Prankster Gastro Acid into a Dark type',
      spec: spec('Gastro Acid', {species: 'Umbreon', ability: 'Guts', status: 'brn'}, {species: 'Whimsicott', ability: 'Prankster'}, 'Tackle'),
    },
    {what: 'Taunt stopping a slower status move', spec: spec('Taunt', {}, {}, 'Calm Mind')},
    {what: 'Taunt after its target has moved, which lasts a turn longer', spec: spec('Taunt', {}, SNORLAX, 'Calm Mind')},
    {what: 'Taunt into a target already taunted', spec: spec('Taunt', {volatiles: [{id: 'taunt', state: {duration: 2}}]}, {}, 'Ice Beam')},
    {what: 'Taunt into Oblivious', spec: spec('Taunt', {ability: 'Oblivious'}, {}, 'Thunder Wave')},
    {what: 'a Prankster Taunt into a Dark type', spec: spec('Taunt', {species: 'Umbreon', ability: 'Inner Focus'}, {species: 'Whimsicott', ability: 'Prankster'}, 'Tackle')},
    {what: 'a standing Taunt running out', spec: spec('Tackle', {}, {volatiles: [{id: 'taunt', state: {duration: 1}}]})},
    {what: 'Taunt in a doubles battle', spec: {...spec('Taunt', {}, {}, 'Calm Mind'), gameType: 'doubles'}},
  ];

  for (const {what, spec: scenario} of cases) {
    it(`agrees on ${what}`, () => {
      expect(turnDifference(scenario)).toBeNull();
    }, 300_000);
  }
});

describe('a volatile whose arrival does something unmodelled is refused', () => {
  it('refuses Gastro Acid into Flash Fire, whose end clears its own volatile', () => {
    expect(() => projectTurn(resolve(spec('Gastro Acid', {ability: 'Flash Fire'})))).toThrow(/"flashfire" has not been reviewed for end/);
  });

  it('refuses Gastro Acid into Neutralizing Gas, whose end wakes every other ability', () => {
    expect(() => projectTurn(resolve(spec('Gastro Acid', {ability: 'Neutralizing Gas'})))).toThrow(/"neutralizinggas" has not been reviewed for end/);
  });

  it('refuses a taunted Pokemon choosing a status move', () => {
    expect(() => projectTurn(resolve(spec('Tackle', {volatiles: ['taunt']}, {}, 'Calm Mind')))).toThrow(/could not have chosen "Calm Mind"/);
  });
});
