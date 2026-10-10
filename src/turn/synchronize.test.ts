import {gen} from '../test/dex';
import type {BattleSpec, ConditionSpec, PokemonSpec} from '../spec';
import {turnDifference} from '../test/comparison';

const SYNCHRONIZED: PokemonSpec = {species: 'Blissey', ability: 'Synchronize'};

const USER: PokemonSpec = {species: 'Garchomp', ability: 'Sand Veil'};

function spec(move: string, user: Partial<PokemonSpec> = {}, holder: Partial<PokemonSpec> = {}, conditions?: readonly ConditionSpec[]): BattleSpec {
  const p1 = conditions === undefined ? {team: {...USER, ...user}, action: move} : {team: {...USER, ...user}, action: move, conditions};
  return {gen, p1, p2: {team: {...SYNCHRONIZED, ...holder}, action: 'Splash'}};
}

describe('Synchronize hands a status back the way the sim does', () => {
  const cases: readonly {readonly what: string; readonly spec: BattleSpec}[] = [
    {what: 'Thunder Wave', spec: spec('Thunder Wave')},
    {what: 'Toxic, handed back badly poisoned', spec: spec('Toxic')},
    {what: 'Spore, which it does not hand back', spec: spec('Spore')},
    {what: 'Nuzzle, a status from a secondary', spec: spec('Nuzzle')},
    {what: 'Will-O-Wisp from a Fire type, which cannot be burned', spec: spec('Will-O-Wisp', {species: 'Arcanine'})},
    {what: 'Thunder Wave from a user behind Safeguard', spec: spec('Thunder Wave', {}, {}, ['safeguard'])},
    {what: 'Thunder Wave from a Limber user', spec: spec('Thunder Wave', {species: 'Persian', ability: 'Limber'})},
    {what: 'Thunder Wave between two Synchronize holders', spec: spec('Thunder Wave', {ability: 'Synchronize'})},
    {
      what: 'a Synchronize attacker paralyzed by Static on contact',
      spec: {
        gen,
        p1: {team: {...USER, ability: 'Synchronize'}, action: 'Tackle'},
        p2: {team: {...SYNCHRONIZED, ability: 'Static'}, action: 'Splash'},
      },
    },
  ];

  for (const {what, spec: scenario} of cases) {
    it(`agrees on ${what}`, () => {
      expect(turnDifference(scenario)).toBeNull();
    }, 300_000);
  }
});
