import {gen} from '../test/dex';
import {resolve} from '../spec';
import type {BattleSpec, PokemonSpec} from '../spec';
import {turnDifference} from '../test/comparison';
import {participant} from '../state';
import {support} from '../probability';
import {executeMove} from './execute';

const ATTACKER = participant(0, 0);

const USER: PokemonSpec = {species: 'Clefable', ability: 'Natural Cure'};

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure'};

function spec(move: string, weather?: string, attacker: PokemonSpec = USER, target: PokemonSpec = BLISSEY): BattleSpec {
  const base: BattleSpec = {gen, p1: {team: {...attacker, moves: [move]}, action: move}, p2: {team: target, action: 'Splash'}};
  return weather === undefined ? base : {...base, field: {weather}};
}

describe('a move that reads the weather matches the sim', () => {
  const cases: readonly {readonly what: string; readonly spec: BattleSpec}[] = [
    {what: 'Blizzard in snow, which cannot miss', spec: spec('Blizzard', 'snowscape')},
    {what: 'Blizzard in hail', spec: spec('Blizzard', 'hail')},
    {what: 'Blizzard out of the snow', spec: spec('Blizzard', 'raindance')},
    {what: 'Hurricane in the rain, which cannot miss', spec: spec('Hurricane', 'raindance')},
    {what: 'Hurricane in the sun, at half accuracy', spec: spec('Hurricane', 'sunnyday')},
    {what: 'Hurricane in no weather', spec: spec('Hurricane')},
    {what: 'Hurricane in the sun against raised evasion', spec: spec('Hurricane', 'sunnyday', USER, {...BLISSEY, boosts: {evasion: 1}})},
    {what: 'Thunder in the rain', spec: spec('Thunder', 'raindance')},
    {what: 'Thunder in the sun', spec: spec('Thunder', 'sunnyday')},
    {what: 'Weather Ball in no weather', spec: spec('Weather Ball')},
    {what: 'Weather Ball as Fire in the sun', spec: spec('Weather Ball', 'sunnyday')},
    {what: 'Weather Ball as Water in the rain', spec: spec('Weather Ball', 'raindance')},
    {what: 'Weather Ball as Rock in sand', spec: spec('Weather Ball', 'sandstorm')},
    {what: 'Weather Ball as Ice in snow', spec: spec('Weather Ball', 'snowscape')},
    {what: 'Weather Ball hitting a Ghost in the sun', spec: spec('Weather Ball', 'sunnyday', USER, {species: 'Gengar', ability: 'Levitate'})},
    {what: 'Weather Ball taking STAB as a Fire user in the sun', spec: spec('Weather Ball', 'sunnyday', {species: 'Arcanine', ability: 'Natural Cure'})},
    {what: 'Weather Ball absorbed by Flash Fire in the sun', spec: spec('Weather Ball', 'sunnyday', USER, {species: 'Heatran', ability: 'Flash Fire'})},
    {what: 'Weather Ball absorbed by Water Absorb in the rain', spec: spec('Weather Ball', 'raindance', USER, {species: 'Vaporeon', ability: 'Water Absorb', hp: 100})},
    {what: 'Technician boosting Weather Ball out of the weather', spec: spec('Weather Ball', undefined, {species: 'Scizor', ability: 'Technician'})},
    {what: 'Technician leaving a doubled Weather Ball alone', spec: spec('Weather Ball', 'raindance', {species: 'Scizor', ability: 'Technician'})},
  ];

  for (const {what, spec: scenario} of cases) {
    it(`agrees on ${what}`, () => {
      expect(turnDifference(scenario)).toBeNull();
    }, 300_000);
  }
});

describe('the weather a move reads is the weather when it is used', () => {
  it('refuses a Utility Umbrella holder rather than letting it read the sun', () => {
    expect(() => support(executeMove(resolve(spec('Weather Ball', 'sunnyday', {...USER, item: 'Utility Umbrella'})), ATTACKER))).toThrow(
      /not supported/
    );
  });

  it('refuses a Utility Umbrella target rather than letting Hurricane read the rain past it', () => {
    expect(() => support(executeMove(resolve(spec('Hurricane', 'raindance', USER, {...BLISSEY, item: 'Utility Umbrella'})), ATTACKER))).toThrow(
      /not supported/
    );
  });
});

describe('Speed Boost matches the sim', () => {
  const HOLDER: PokemonSpec = {species: 'Blaziken', ability: 'Speed Boost'};
  const cases: readonly {readonly what: string; readonly spec: BattleSpec}[] = [
    {what: 'a holder raising its speed as the turn ends', spec: spec('Splash', undefined, HOLDER)},
    {what: 'a holder already at +6', spec: spec('Splash', undefined, {...HOLDER, boosts: {spe: 6}})},
    {what: 'a holder at -2 climbing back', spec: spec('Splash', undefined, {...HOLDER, boosts: {spe: -2}})},
    {what: 'a holder on a later turn', spec: {...spec('Splash', undefined, HOLDER), turn: 3}},
    {what: 'a holder knocked out before the turn ends', spec: {gen, p1: {team: {...HOLDER, hp: 1}, action: 'Splash'}, p2: {team: BLISSEY, action: 'Tackle'}}},
  ];

  for (const {what, spec: scenario} of cases) {
    it(`agrees on ${what}`, () => {
      expect(turnDifference(scenario)).toBeNull();
    }, 300_000);
  }
});
