import {gen} from '../test/dex';
import type {BattleSpec, PokemonSpec} from '../spec';
import {turnDifference} from '../test/comparison';

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure'};

const USER: PokemonSpec = {species: 'Garchomp', ability: 'Sand Veil'};

function spec(holder: PokemonSpec, weather?: string, move = 'Splash', attacker: PokemonSpec = USER): BattleSpec {
  const base: BattleSpec = {gen, p1: {team: attacker, action: move}, p2: {team: holder, action: 'Splash'}};
  return weather === undefined ? base : {...base, field: {weather}};
}

describe('what an ability does at the end of the turn matches the sim', () => {
  const cases: readonly {readonly what: string; readonly spec: BattleSpec}[] = [
    {what: 'Ice Body in hail, which it takes no chip from', spec: spec({...BLISSEY, ability: 'Ice Body', hp: 100}, 'hail')},
    {what: 'Ice Body at full health in snow', spec: spec({...BLISSEY, ability: 'Ice Body'}, 'snowscape')},
    {what: 'Rain Dish out of the rain', spec: spec({...BLISSEY, ability: 'Rain Dish', hp: 100}, 'sunnyday')},
    {what: 'Dry Skin healing in the rain', spec: spec({...BLISSEY, ability: 'Dry Skin', hp: 100}, 'raindance')},
    {what: 'Dry Skin burning in the sun', spec: spec({...BLISSEY, ability: 'Dry Skin'}, 'sunnyday')},
    {what: 'Dry Skin fainting to the sun before its Leftovers', spec: spec({...BLISSEY, ability: 'Dry Skin', item: 'Leftovers', hp: 1}, 'sunnyday')},
    {what: 'Dry Skin taking more from Fire', spec: spec({...BLISSEY, ability: 'Dry Skin'}, undefined, 'Flamethrower')},
    {what: 'Dry Skin drinking Water at full health', spec: spec({...BLISSEY, ability: 'Dry Skin'}, undefined, 'Surf')},
    {what: 'Solar Power burning its holder in the sun', spec: spec({...BLISSEY, ability: 'Solar Power'}, 'sunnyday')},
    {what: 'Solar Power doing nothing out of the sun', spec: spec({...BLISSEY, ability: 'Solar Power'}, undefined, 'Tackle', {...USER, ability: 'Solar Power'})},
    {what: 'Poison Heal under bad poison, whose stage still climbs', spec: spec({...BLISSEY, ability: 'Poison Heal', status: 'tox', hp: 100})},
    {what: 'Poison Heal at full health', spec: spec({...BLISSEY, ability: 'Poison Heal', status: 'psn'})},
    {what: 'Hydration waking its holder in the rain', spec: spec({...BLISSEY, ability: 'Hydration', status: {id: 'slp', state: {time: 3, startTime: 3}}}, 'raindance')},
    {what: 'Hydration out of the rain', spec: spec({...BLISSEY, ability: 'Hydration', status: 'par'})},
  ];

  for (const {what, spec: scenario} of cases) {
    it(`agrees on ${what}`, () => {
      expect(turnDifference(scenario)).toBeNull();
    }, 300_000);
  }
});
