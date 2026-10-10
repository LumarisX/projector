import {gen} from '../test/dex';
import {resolve} from '../spec';
import type {BattleSpec, PokemonSpec} from '../spec';
import {ATTACKER, turnDifference} from '../test/comparison';
import {executeMove} from './execute';

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure'};

const USER: PokemonSpec = {species: 'Garchomp', ability: 'Sand Veil'};

const PRANKSTER: PokemonSpec = {species: 'Whimsicott', ability: 'Prankster'};

const GUARDED: PokemonSpec = {...BLISSEY, ability: 'Wonder Guard'};

function spec(move: string, target: PokemonSpec, attacker: PokemonSpec = USER, reply = 'Splash', field?: BattleSpec['field']): BattleSpec {
  const base: BattleSpec = {gen, p1: {team: attacker, action: move}, p2: {team: target, action: reply}};
  return field === undefined ? base : {...base, field};
}

describe('an ability that stops a move before it lands answers the way the sim does', () => {
  const cases: readonly {readonly what: string; readonly spec: BattleSpec}[] = [
    {what: 'Volt Absorb healing from Thunder Wave', spec: spec('Thunder Wave', {...BLISSEY, ability: 'Volt Absorb', hp: 100})},
    {what: 'Volt Absorb at full health, which takes the move and heals nothing', spec: spec('Thunderbolt', {...BLISSEY, ability: 'Volt Absorb'})},
    {what: 'Volt Absorb on a Ground foe, which absorbs before the type chart is read', spec: spec('Thunder Wave', {species: 'Garchomp', ability: 'Volt Absorb', hp: 100})},
    {what: 'Volt Absorb on a Dark foe, which absorbs before Prankster is turned away', spec: spec('Thunder Wave', {species: 'Sableye', ability: 'Volt Absorb', hp: 100}, PRANKSTER)},
    {what: 'Volt Absorb draining Eerie Impulse', spec: spec('Eerie Impulse', {...BLISSEY, ability: 'Volt Absorb', hp: 100})},
    {what: 'Sap Sipper on a Grass foe, which absorbs Spore before powder is refused', spec: spec('Spore', {species: 'Meowscarada', ability: 'Sap Sipper'})},
    {what: 'Sap Sipper under Psychic Terrain, which stops a Prankster Spore first', spec: spec('Spore', {...BLISSEY, ability: 'Sap Sipper'}, PRANKSTER, 'Splash', {terrain: 'psychicterrain'})},
    {what: 'Motor Drive already at +6', spec: spec('Thunderbolt', {...BLISSEY, ability: 'Motor Drive', boosts: {spe: 6}})},
    {what: 'Supercell Slam crashing into Volt Absorb', spec: spec('Supercell Slam', {...BLISSEY, ability: 'Volt Absorb', hp: 100})},
    {what: 'Flash Fire powering the Fire move its holder uses back', spec: spec('Flamethrower', {species: 'Heatran', ability: 'Flash Fire'}, {species: 'Dragapult', ability: 'Clear Body'}, 'Flamethrower')},
    {what: 'Flash Fire already lit', spec: spec('Flamethrower', {...BLISSEY, ability: 'Flash Fire', volatiles: ['flashfire']})},
    {what: 'Soundproof against Growl', spec: spec('Growl', {...BLISSEY, ability: 'Soundproof'})},
    {what: 'Good as Gold against Thunder Wave', spec: spec('Thunder Wave', {...BLISSEY, ability: 'Good as Gold'})},
    {what: 'Good as Gold letting a damaging move through', spec: spec('Tackle', {...BLISSEY, ability: 'Good as Gold'})},
    {what: 'Wonder Guard letting a super-effective hit through', spec: spec('Close Combat', GUARDED)},
    {what: 'Wonder Guard stopping a hit its type chart would also stop', spec: spec('Shadow Ball', GUARDED)},
    {what: 'Wonder Guard letting a status move through', spec: spec('Will-O-Wisp', GUARDED)},
  ];

  for (const {what, spec: scenario} of cases) {
    it(`agrees on ${what}`, () => {
      expect(turnDifference(scenario)).toBeNull();
    }, 120_000);
  }
});

describe('Wonder Guard refuses what the attacker would have to decide', () => {
  it('refuses a super-effective hit that meets an immunity on the other type', () => {
    const battle = resolve(spec('Close Combat', {species: 'Sableye', ability: 'Wonder Guard'}));
    expect(() => executeMove(battle, ATTACKER)).toThrow(/ignores an immunity/);
  });
});
