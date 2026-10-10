import {gen} from '../test/dex';
import {resolve} from '../spec';
import type {BattleSpec, PokemonSpec} from '../spec';
import {support} from '../probability';
import {vitalsAt} from '../state';
import {ATTACKER, DEFENDER, turnDifference} from '../test/comparison';
import {executeMove} from './execute';

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure'};

const USER: PokemonSpec = {species: 'Garchomp', ability: 'Sand Veil'};

function spec(move: string, target: PokemonSpec = BLISSEY, attacker: PokemonSpec = USER, field?: BattleSpec['field']): BattleSpec {
  const base: BattleSpec = {gen, p1: {team: attacker, action: move}, p2: {team: target, action: 'Tackle'}};
  return field === undefined ? base : {...base, field};
}

function statusesOf(scenario: BattleSpec): readonly string[] {
  const seen = new Set<string>();
  for (const entry of support(executeMove(resolve(scenario), ATTACKER))) {
    const status = vitalsAt(entry.value.battle, DEFENDER).status;
    seen.add(status === null ? '' : `${status.id}${JSON.stringify(status.state)}`);
  }
  return [...seen].sort();
}

describe('a status move inflicts its status the way the sim does', () => {
  const cases: readonly {readonly what: string; readonly spec: BattleSpec}[] = [
    {what: 'Thunder Wave on a healthy foe', spec: spec('Thunder Wave')},
    {what: 'Thunder Wave on a Ground foe, which the type chart stops', spec: spec('Thunder Wave', {species: 'Garchomp', ability: 'Sand Veil'})},
    {what: 'Thunder Wave on an Electric foe, which cannot be paralysed', spec: spec('Thunder Wave', {species: 'Pikachu', ability: 'Static'})},
    {what: 'Thunder Wave on a foe that already has a status', spec: spec('Thunder Wave', {...BLISSEY, status: 'brn'})},
    {what: 'Will-O-Wisp', spec: spec('Will-O-Wisp')},
    {what: 'Will-O-Wisp on a Fire foe', spec: spec('Will-O-Wisp', {species: 'Charizard', ability: 'Blaze'})},
    {what: 'Toxic from a user that is not Poison', spec: spec('Toxic')},
    {what: 'Toxic from a Poison user, which cannot miss', spec: spec('Toxic', BLISSEY, {species: 'Toxapex', ability: 'Regenerator'})},
    {what: 'Toxic on a Steel foe', spec: spec('Toxic', {species: 'Registeel', ability: 'Clear Body'})},
    {what: 'Spore, with each sleep length', spec: spec('Spore')},
    {what: 'Spore on a Grass foe, which powder cannot reach', spec: spec('Spore', {species: 'Meowscarada', ability: 'Overgrow'})},
    {what: 'Hypnosis, which misses often', spec: spec('Hypnosis')},
    {what: 'Sing', spec: spec('Sing')},
    {what: 'Glare on a Ghost foe, which status moves ignore', spec: spec('Glare', {species: 'Dragapult', ability: 'Clear Body'})},
    {what: 'Poison Gas, aimed at every foe in singles', spec: spec('Poison Gas')},
    {what: 'Stun Spore on a Limber foe', spec: spec('Stun Spore', {...BLISSEY, ability: 'Limber'})},
    {what: 'Spore on an Insomnia foe', spec: spec('Spore', {...BLISSEY, ability: 'Insomnia'})},
    {what: 'Spore under Electric Terrain', spec: spec('Spore', BLISSEY, USER, {terrain: 'electricterrain'})},
    {what: 'Will-O-Wisp under Misty Terrain', spec: spec('Will-O-Wisp', BLISSEY, USER, {terrain: 'mistyterrain'})},
    {what: 'Will-O-Wisp under Misty Terrain at an airborne foe', spec: spec('Will-O-Wisp', {species: 'Corviknight', ability: 'Pressure'}, USER, {terrain: 'mistyterrain'})},
    {what: 'Thunder Wave into Safeguard', spec: {...spec('Thunder Wave'), p2: {team: BLISSEY, action: 'Tackle', conditions: ['safeguard']}}},
    {what: 'Prankster Thunder Wave turned away by a Dark foe', spec: spec('Thunder Wave', {species: 'Sableye', ability: 'Keen Eye'}, {species: 'Whimsicott', ability: 'Prankster'})},
    {what: 'Prankster Thunder Wave under Psychic Terrain', spec: spec('Thunder Wave', BLISSEY, {species: 'Whimsicott', ability: 'Prankster'}, {terrain: 'psychicterrain'})},
  ];

  for (const {what, spec: scenario} of cases) {
    it(`agrees on ${what}`, () => {
      expect(turnDifference(scenario)).toBeNull();
    }, 120_000);
  }
});

describe('what a status move leaves on its target', () => {
  it('branches Spore over every sleep length the sim draws', () => {
    expect(statusesOf(spec('Spore'))).toEqual([
      'slp{"startTime":2,"time":2}',
      'slp{"startTime":3,"time":3}',
      'slp{"startTime":4,"time":4}',
    ]);
  });

  it('turns Thunder Wave away from a Ground foe before accuracy, so it never lands', () => {
    const outcomes = support(executeMove(resolve(spec('Thunder Wave', {species: 'Garchomp', ability: 'Sand Veil'})), ATTACKER));
    expect(outcomes).toHaveLength(1);
    expect(outcomes[0]!.value.landed).toBe(false);
  });
});

describe('a status move this cannot answer for is refused', () => {
  const used = (scenario: BattleSpec) => () => executeMove(resolve(scenario), ATTACKER);
  it('refuses a status aimed through a Substitute', () => {
    expect(used(spec('Thunder Wave', {...BLISSEY, volatiles: [{id: 'substitute', state: {hp: 100}}]}))).toThrow(/has not been reviewed for hit/);
  });

  it('refuses a status aimed at an item it has never been shown', () => {
    expect(used(spec('Thunder Wave', {...BLISSEY, item: 'Lum Berry'}))).toThrow(/not supported/);
  });

  it('refuses a status move that also moves a stat', () => {
    expect(used(spec('Toxic Thread'))).toThrow(/also sets/);
  });
});
