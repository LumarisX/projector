import {gen} from '../test/dex';
import {resolve} from '../spec';
import type {BattleSpec, PokemonSpec} from '../spec';
import {support} from '../probability';
import {ATTACKER, turnDifference} from '../test/comparison';
import {executeMove} from './execute';
import {projectTurn} from './turn';

const BREAKER: PokemonSpec = {species: 'Garchomp', ability: 'Mold Breaker'};

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure'};

function spec(move: string, target: PokemonSpec, attacker: PokemonSpec = BREAKER, reply = 'Splash'): BattleSpec {
  return {gen, p1: {team: attacker, action: move}, p2: {team: target, action: reply}};
}

describe('a move that ignores abilities answers the way the sim does', () => {
  const cases: readonly {readonly what: string; readonly spec: BattleSpec}[] = [
    {what: 'Mold Breaker Earthquake into Levitate', spec: spec('Earthquake', {...BLISSEY, ability: 'Levitate'})},
    {what: 'Mold Breaker Thunderbolt into Volt Absorb', spec: spec('Thunderbolt', {...BLISSEY, ability: 'Volt Absorb'})},
    {what: 'Mold Breaker Growl through Clear Body', spec: spec('Growl', {...BLISSEY, ability: 'Clear Body'})},
    {what: 'Mold Breaker through Sturdy at full health', spec: spec('Dragon Claw', {...BLISSEY, ability: 'Sturdy', hp: 50})},
    {what: 'Mold Breaker leaving Rough Skin, which cannot be broken', spec: spec('Dragon Claw', {...BLISSEY, ability: 'Rough Skin'})},
    {what: 'Sunsteel Strike into Multiscale', spec: spec('Sunsteel Strike', {...BLISSEY, ability: 'Multiscale'}, {species: 'Garchomp', ability: 'Sand Veil'})},
    {
      what: 'Mycelium Might Thunder Wave into Volt Absorb',
      spec: spec('Thunder Wave', {...BLISSEY, ability: 'Volt Absorb'}, {species: 'Toedscruel', ability: 'Mycelium Might'}),
    },
    {
      what: 'Mycelium Might leaving a damaging move to meet Multiscale',
      spec: spec('Giga Drain', {...BLISSEY, ability: 'Multiscale'}, {species: 'Toedscruel', ability: 'Mycelium Might'}),
    },
    {
      what: 'suppression ending with the last move, before Dry Skin heals in the rain',
      spec: {
        gen,
        p1: {team: BREAKER, action: 'Splash'},
        p2: {team: {species: 'Dragapult', ability: 'Dry Skin', hp: 100}, action: 'Splash'},
        field: {weather: 'raindance'},
      },
    },
    {
      what: 'suppression ending with the move, before an Unaware target answers',
      spec: spec('Dragon Claw', {...BLISSEY, ability: 'Unaware'}, {...BREAKER, boosts: {def: 2}}, 'Tackle'),
    },
  ];

  for (const {what, spec: scenario} of cases) {
    it(`agrees on ${what}`, () => {
      expect(turnDifference(scenario)).toBeNull();
    }, 300_000);
  }
});

describe('a status a broken ability lets through is still cured once the move ends', () => {
  it('refuses Mold Breaker Thunder Wave through Limber, which Limber cures before its holder acts', () => {
    expect(() => projectTurn(resolve(spec('Thunder Wave', {...BLISSEY, ability: 'Limber'})))).toThrow(/does not model the cure/);
  });
});

describe('the active move lasts exactly as long as the move', () => {
  it('leaves no active move on anything a move produces', () => {
    const battle = resolve(spec('Dragon Claw', {...BLISSEY, ability: 'Multiscale'}));
    for (const entry of support(executeMove(battle, ATTACKER))) expect(entry.value.battle.active).toBeUndefined();
  });

  it('leaves no active move on anything a turn produces', () => {
    const battle = resolve(spec('Thunderbolt', {...BLISSEY, ability: 'Volt Absorb'}, BREAKER, 'Tackle'));
    for (const entry of support(projectTurn(battle))) expect(entry.value.active).toBeUndefined();
  });
});
