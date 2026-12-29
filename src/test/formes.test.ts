import type {Generation} from '@pkmn/data';
import type {BattleSpec, FieldSpec, PokemonSpec} from '../spec';
import {packGeneration, resolve, unpackGeneration} from '../spec';
import {projectTurn} from '../turn';
import {turnDifference} from './comparison';
import {gen, generations, pastGen} from './dex';

const TIMEOUT = 300_000;

const DRAGAPULT: PokemonSpec = {species: 'Dragapult', ability: 'Natural Cure'};

const GARCHOMP: PokemonSpec = {species: 'Garchomp', ability: 'Rough Skin'};

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure'};

function knows(pokemon: PokemonSpec, ...moves: readonly string[]): PokemonSpec {
  return {...pokemon, moves};
}

function singles(on: Generation, p1: PokemonSpec, p1Action: string, p2: PokemonSpec, p2Action = 'Splash', field?: FieldSpec): BattleSpec {
  const base: BattleSpec = {gen: on, p1: {team: p1, action: p1Action}, p2: {team: p2, action: p2Action}};
  return field === undefined ? base : {...base, field};
}

const TACKLER = knows(DRAGAPULT, 'Tackle');

const WISHIWASHI: PokemonSpec = {species: 'Wishiwashi', ability: 'Schooling'};

const MINIOR: PokemonSpec = {species: 'Minior', ability: 'Shields Down'};

const DARMANITAN: PokemonSpec = {species: 'Darmanitan', ability: 'Zen Mode'};

const ZYGARDE: PokemonSpec = {species: 'Zygarde', ability: 'Power Construct'};

const MORPEKO: PokemonSpec = {species: 'Morpeko', ability: 'Hunger Switch'};

const CASTFORM: PokemonSpec = {species: 'Castform', ability: 'Forecast'};

const CHERRIM: PokemonSpec = {species: 'Cherrim', ability: 'Flower Gift'};

const AEGISLASH: PokemonSpec = {species: 'Aegislash', ability: 'Stance Change'};

const CASES: {readonly [name: string]: BattleSpec} = {
  'a school at full health stays a school': singles(pastGen, TACKLER, 'Tackle', WISHIWASHI),
  'a school worn below a quarter breaks up at the end of the turn': singles(pastGen, TACKLER, 'Tackle', {...WISHIWASHI, hp: 70}),
  'a school just above a quarter stays a school': singles(pastGen, DRAGAPULT, 'Splash', {...WISHIWASHI, hp: 65}),
  'a wishiwashi below a quarter starts alone': singles(pastGen, TACKLER, 'Tackle', {...WISHIWASHI, hp: 40}),
  'a wishiwashi under level twenty never schools': singles(pastGen, TACKLER, 'Tackle', {...WISHIWASHI, level: 19}),
  'a minior above half is a meteor that shrugs off toxic': singles(gen, knows(DRAGAPULT, 'Toxic'), 'Toxic', MINIOR),
  'a meteor worn below half drops its shell at the end of the turn': singles(gen, TACKLER, 'Tackle', {...MINIOR, hp: 140}),
  'a minior below half starts in its core and takes toxic': singles(gen, knows(DRAGAPULT, 'Toxic'), 'Toxic', {...MINIOR, hp: 100}),
  'a darmanitan worn below half turns zen at the end of the turn': singles(pastGen, knows(GARCHOMP, 'Dragon Claw'), 'Dragon Claw', {...DARMANITAN, hp: 200}),
  'a darmanitan below half starts zen': singles(pastGen, TACKLER, 'Tackle', {...DARMANITAN, hp: 150}),
  'a galarian darmanitan below half starts in galarian zen': singles(pastGen, TACKLER, 'Tackle', {...DARMANITAN, species: 'Darmanitan-Galar', hp: 150}),
  'a zen darmanitan healed above half wakes at the end of the turn': singles(pastGen, DRAGAPULT, 'Splash', {...DARMANITAN, hp: 170, item: 'Leftovers'}),
  'a zygarde worn to half completes and grows': singles(pastGen, knows(GARCHOMP, 'Dragon Claw'), 'Dragon Claw', {...ZYGARDE, hp: 200}),
  'a morpeko turns hangry at the end of the turn': singles(gen, TACKLER, 'Tackle', MORPEKO),
  'a hangry morpeko turns back at the end of the turn': singles(gen, TACKLER, 'Tackle', {...MORPEKO, species: 'Morpeko-Hangry'}),
  'castform takes the sun it sets': singles(pastGen, knows(CASTFORM, 'Sunny Day'), 'Sunny Day', BLISSEY),
  'castform starts rainy in the rain': singles(pastGen, knows(CASTFORM, 'Tackle'), 'Tackle', BLISSEY, 'Splash', {weather: 'raindance'}),
  'castform turns back as the sun ends': singles(pastGen, knows(CASTFORM, 'Tackle'), 'Tackle', BLISSEY, 'Splash', {weather: {id: 'sunnyday', state: {duration: 1}}}),
  'cherrim blooms in the sun it sets': singles(pastGen, knows(CHERRIM, 'Sunny Day'), 'Sunny Day', BLISSEY),
  'cherrim in the sun hits harder': singles(pastGen, knows(CHERRIM, 'Tackle'), 'Tackle', BLISSEY, 'Splash', {weather: 'sunnyday'}),
  'cherrim in the sun takes special hits better': singles(pastGen, knows(DRAGAPULT, 'Dragon Pulse'), 'Dragon Pulse', CHERRIM, 'Splash', {weather: 'sunnyday'}),
  'aegislash draws its blade to attack': singles(pastGen, knows(AEGISLASH, 'Shadow Ball'), 'Shadow Ball', BLISSEY),
  'aegislash keeps its shield for a status move': singles(pastGen, knows(AEGISLASH, 'Swords Dance'), 'Swords Dance', BLISSEY),
  'a bladed aegislash hit before it moves takes it on its blade': singles(pastGen, knows(DRAGAPULT, 'Dragon Pulse'), 'Dragon Pulse', {...AEGISLASH, species: 'Aegislash-Blade'}),
  'palafin stays zero through a turn it does not leave': singles(gen, TACKLER, 'Tackle', {species: 'Palafin', ability: 'Zero to Hero'}),
};

describe('the forme-changing abilities answer the way the sim does', () => {
  for (const [name, spec] of Object.entries(CASES)) it(name, () => expect(turnDifference(spec)).toBeNull(), TIMEOUT);
});

describe('the forme-changing abilities refuse what they cannot follow', () => {
  it('takes the meteor forme by name only while its health gives it', () => {
    const named = resolve(singles(gen, TACKLER, 'Tackle', {...MINIOR, species: 'Minior-Meteor'}));
    expect(named.vitals).toEqual(resolve(singles(gen, TACKLER, 'Tackle', MINIOR)).vitals);
    expect(() => resolve(singles(gen, TACKLER, 'Tackle', {...MINIOR, species: 'Minior-Meteor', hp: 1}))).toThrow(/works out from its health/);
  });

  it('refuses a zygarde at half health that has not completed', () => {
    expect(() => resolve(singles(pastGen, TACKLER, 'Tackle', {...ZYGARDE, hp: 100}))).toThrow(/would already be Zygarde-Complete/);
  });

  it('takes a terapagos as the terastal forme it enters as, unless its stats are stated', () => {
    const shifted = resolve(singles(gen, TACKLER, 'Tackle', {species: 'Terapagos', ability: 'Tera Shift'}));
    expect(shifted.vitals).toEqual(resolve(singles(gen, TACKLER, 'Tackle', {species: 'Terapagos-Terastal', ability: 'Tera Shell'})).vitals);
    expect(() => resolve(singles(gen, TACKLER, 'Tackle', {species: 'Terapagos', ability: 'Tera Shift', stats: {hp: 200}}))).toThrow(
      /give its EVs and nature instead/
    );
  });

  it('takes a holder of its primal orb as the primal forme', () => {
    const primal = resolve(singles(pastGen, TACKLER, 'Tackle', {species: 'Kyogre', ability: 'Drizzle', item: 'Blue Orb'}));
    const named = resolve(singles(pastGen, TACKLER, 'Tackle', {species: 'Kyogre-Primal', ability: 'Primordial Sea', item: 'Blue Orb'}));
    expect(primal.vitals).toEqual(named.vitals);
    expect(primal.build.sides[1].team[0]!.stats).toEqual(named.build.sides[1].team[0]!.stats);
  });

  it('takes a broken forme whose whole one the ruleset leaves out', () => {
    const without = generations(data => {
      const {name, isNonstandard} = data as {readonly name?: string; readonly isNonstandard?: string | null};
      return name !== 'Mimikyu-Totem' && isNonstandard !== 'CAP';
    }).get(9);
    const busted = {species: 'Mimikyu-Busted-Totem', ability: 'Disguise'};
    expect(() => resolve(singles(unpackGeneration(packGeneration(without)), TACKLER, 'Tackle', busted))).not.toThrow();
  });

  it('refuses skill swap with nothing to model, as these abilities cannot be swapped', () => {
    expect(() => projectTurn(resolve(singles(gen, knows(BLISSEY, 'Skill Swap'), 'Skill Swap', MORPEKO)))).not.toThrow(/not supported/);
  });
});
