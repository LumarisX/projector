import {gen} from '../test/dex';
import {resolve} from '../spec';
import type {BattleSpec, PokemonSpec} from '../spec';
import {ATTACKER, turnDifference} from '../test/comparison';
import {executeMove} from './execute';

const USER: PokemonSpec = {species: 'Mew', ability: 'Natural Cure', level: 50};

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure', level: 50};

const CLEFABLE: PokemonSpec = {species: 'Clefable', ability: 'Natural Cure', level: 50};

const CORVIKNIGHT: PokemonSpec = {species: 'Corviknight', ability: 'Pressure', level: 50};

function spec(move: string, attacker: PokemonSpec = USER, target: PokemonSpec = BLISSEY, field?: BattleSpec['field']): BattleSpec {
  const base: BattleSpec = {gen, p1: {team: {...attacker, moves: [move]}, action: move}, p2: {team: target, action: 'Splash'}};
  return field === undefined ? base : {...base, field};
}

describe('a move that works out its own base power agrees with the sim', () => {
  const cases: readonly {readonly what: string; readonly spec: BattleSpec}[] = [
    {what: 'Acrobatics with no item', spec: spec('Acrobatics')},
    {what: 'Acrobatics holding an item', spec: spec('Acrobatics', {...USER, item: 'Leftovers'})},
    {what: 'Hex on a paralysed target', spec: spec('Hex', USER, {...CLEFABLE, status: 'par'})},
    {what: 'Hex on a healthy target', spec: spec('Hex', USER, CLEFABLE)},
    {what: 'Infernal Parade on a burned target', spec: spec('Infernal Parade', USER, {...CLEFABLE, status: 'brn'})},
    {what: 'Stored Power at three positive stages', spec: spec('Stored Power', {...USER, boosts: {spa: 2, spe: 1, def: -1}})},
    {what: 'Power Trip at one positive stage', spec: spec('Power Trip', {...USER, boosts: {atk: 1}}, CLEFABLE)},
    {what: 'Eruption at a third of its health', spec: spec('Eruption', {...USER, hp: 70})},
    {what: 'Water Spout at full health', spec: spec('Water Spout')},
    {what: 'Dragon Energy at an odd share of its health', spec: spec('Dragon Energy', {...USER, hp: 137})},
    {what: 'Flail at 1 HP', spec: spec('Flail', {...USER, hp: 1})},
    {what: 'Reversal at a third of its health', spec: spec('Reversal', {...USER, hp: 60})},
    {what: 'Technician raising Flail at full health', spec: spec('Flail', {...USER, ability: 'Technician'})},
    {what: 'Crush Grip on a target at half health', spec: spec('Crush Grip', USER, {...BLISSEY, hp: 160})},
    {what: 'Crush Grip on a target at full health', spec: spec('Crush Grip')},
    {what: 'Hard Press on a target at a sixth of its health', spec: spec('Hard Press', USER, {...BLISSEY, hp: 55})},
    {what: 'Gyro Ball from a slow user at a fast target', spec: spec('Gyro Ball', {...USER, boosts: {spe: -6}}, CORVIKNIGHT)},
    {what: 'Gyro Ball from a paralysed user', spec: spec('Gyro Ball', {...USER, status: 'par'}, CORVIKNIGHT)},
    {what: 'Electro Ball from a user four times as fast', spec: spec('Electro Ball', {...USER, boosts: {spe: 6}}, {...CLEFABLE, boosts: {spe: -2}})},
    {what: 'Electro Ball from a user barely faster', spec: spec('Electro Ball', USER, CLEFABLE)},
    {what: 'Low Kick on a heavy target', spec: spec('Low Kick', USER, {species: 'Snorlax', ability: 'Thick Fat', level: 50})},
    {what: 'Grass Knot on a light target', spec: spec('Grass Knot', USER, CLEFABLE)},
    {what: 'Heavy Slam from a heavy user at a light target', spec: spec('Heavy Slam', {species: 'Snorlax', ability: 'Thick Fat', level: 50}, CLEFABLE)},
    {what: 'Heat Crash between similar weights', spec: spec('Heat Crash', USER, CLEFABLE)},
    {what: 'Rising Voltage at a grounded target in Electric Terrain', spec: spec('Rising Voltage', USER, BLISSEY, {terrain: 'electricterrain'})},
    {what: 'Rising Voltage at an airborne target in Electric Terrain', spec: spec('Rising Voltage', USER, CORVIKNIGHT, {terrain: 'electricterrain'})},
    {what: 'Facade from a burned user, which the burn does not halve', spec: spec('Facade', {...USER, status: 'brn'})},
    {what: 'Facade from a paralysed user', spec: spec('Facade', {...USER, status: 'par'})},
    {what: 'Venoshock on a badly poisoned target', spec: spec('Venoshock', USER, {...BLISSEY, status: 'tox'})},
    {what: 'Barb Barrage on a poisoned target', spec: spec('Barb Barrage', USER, {...BLISSEY, status: 'psn'})},
    {what: 'Brine on a target at exactly half health', spec: spec('Brine', USER, {...BLISSEY, hp: 160})},
    {what: 'Psyblade in Electric Terrain', spec: spec('Psyblade', USER, BLISSEY, {terrain: 'electricterrain'})},
    {
      what: 'Grav Apple under Gravity',
      spec: {...spec('Grav Apple', USER, BLISSEY, {pseudoWeather: ['gravity']}), p2: {team: BLISSEY, action: 'Tackle'}},
    },
    {what: 'Collision Course against a weakness', spec: spec('Collision Course')},
    {what: 'Collision Course against a resistance', spec: spec('Collision Course', USER, CLEFABLE)},
    {what: 'Electro Drift against a weakness', spec: spec('Electro Drift', USER, CORVIKNIGHT)},
  ];

  for (const {what, spec: scenario} of cases) {
    it(`agrees on ${what}`, () => {
      expect(turnDifference(scenario)).toBeNull();
    }, 300_000);
  }
});

describe('a terastallised attacker is refused where the sim would raise its base power', () => {
  it('refuses a weak move of its tera type, which the oracle cannot check', () => {
    const battle = resolve(spec('Tackle', {...USER, teraType: 'Normal', terastallized: true}));
    expect(() => executeMove(battle, ATTACKER)).toThrow(/no oracle scenario can check/);
  });

  it('answers a strong move of its tera type, which the floor never touches', () => {
    const battle = resolve(spec('Hyper Voice', {...USER, teraType: 'Normal', terastallized: true}));
    expect(() => executeMove(battle, ATTACKER)).not.toThrow();
  });
});
