import {gen} from '../test/dex';
import type {BattleSpec, PokemonSpec} from '../spec';
import {turnDifference} from '../test/comparison';
import {resolve} from '../spec';
import {projectTurn} from './turn';

const USER: PokemonSpec = {species: 'Garchomp', ability: 'Sand Veil'};

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure'};

function spec(move: string, holder: PokemonSpec, attacker: PokemonSpec = USER, reply = 'Splash'): BattleSpec {
  return {gen, p1: {team: attacker, action: move}, p2: {team: holder, action: reply}};
}

describe('an item used up by a hit or a move answers the way the sim does', () => {
  const cases: readonly {readonly what: string; readonly spec: BattleSpec}[] = [
    {what: 'Weakness Policy ignoring a neutral hit', spec: spec('Dragon Claw', {...BLISSEY, item: 'Weakness Policy'})},
    {what: 'Weakness Policy already at +6, which is still used up', spec: spec('Close Combat', {...BLISSEY, item: 'Weakness Policy', boosts: {atk: 6, spa: 6}})},
    {what: 'Weakness Policy on a holder the hit knocks out', spec: spec('Close Combat', {...BLISSEY, item: 'Weakness Policy', hp: 1})},
    {what: 'Weakness Policy reversed by Contrary', spec: spec('Close Combat', {...BLISSEY, ability: 'Contrary', item: 'Weakness Policy'})},
    {what: 'Weakness Policy spending its boost on the move the holder answers with', spec: spec('Close Combat', {...BLISSEY, item: 'Weakness Policy'}, USER, 'Tackle')},
    {what: 'Cell Battery ignoring a Water hit', spec: spec('Surf', {...BLISSEY, item: 'Cell Battery'})},
    {what: 'Weakness Policy used on the first of two hits and not the second', spec: spec('Double Kick', {...BLISSEY, item: 'Weakness Policy'})},
    {what: 'Snowball on an Ice hit', spec: spec('Ice Shard', {...BLISSEY, item: 'Snowball'})},
    {what: 'Shell Bell from the damage of both hits', spec: spec('Double Kick', BLISSEY, {...USER, item: 'Shell Bell', hp: 100})},
    {what: 'Shell Bell at full health', spec: spec('Dragon Claw', BLISSEY, {...USER, item: 'Shell Bell'})},
    {what: 'Shell Bell suppressed by Sheer Force', spec: spec('Crunch', BLISSEY, {...USER, ability: 'Sheer Force', item: 'Shell Bell', hp: 100})},
    {what: "King's Rock leaving a move that already flinches alone", spec: spec('Iron Head', BLISSEY, {...USER, item: "King's Rock"})},
    {what: "King's Rock adding a flinch after Sheer Force has removed the burn", spec: spec('Flamethrower', BLISSEY, {...USER, ability: 'Sheer Force', item: "King's Rock"})},
    {what: "Stench and King's Rock adding one flinch between them", spec: spec('Tackle', BLISSEY, {...USER, ability: 'Stench', item: "King's Rock"})},
    {what: 'Flame Orb on a Fire type', spec: spec('Tackle', BLISSEY, {species: 'Arcanine', ability: 'Flash Fire', item: 'Flame Orb'})},
    {what: 'Flame Orb through its own side’s Safeguard', spec: {...spec('Tackle', BLISSEY, {...USER, item: 'Flame Orb'}), p1: {team: {...USER, item: 'Flame Orb'}, action: 'Tackle', conditions: ['safeguard']}}},
    {what: 'Flame Orb stopped by Misty Terrain', spec: {...spec('Tackle', BLISSEY, {...USER, item: 'Flame Orb'}), field: {terrain: 'mistyterrain'}}},
    {what: 'Toxic Orb on a holder that already has a status', spec: spec('Tackle', BLISSEY, {...USER, item: 'Toxic Orb', status: 'par'})},
    {what: 'Toxic Orb under Poison Heal, poisoned after the heal would have run', spec: spec('Tackle', BLISSEY, {...USER, ability: 'Poison Heal', item: 'Toxic Orb', hp: 100})},
  ];

  for (const {what, spec: scenario} of cases) {
    it(`agrees on ${what}`, () => {
      expect(turnDifference(scenario)).toBeNull();
    }, 300_000);
  }
});

describe('an added secondary that would stack is refused', () => {
  it("refuses King's Rock on a move that already carries a burn", () => {
    expect(() => projectTurn(resolve(spec('Flamethrower', BLISSEY, {...USER, item: "King's Rock"})))).toThrow(/2 secondary effects/);
  });
});
