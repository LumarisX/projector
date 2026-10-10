import {gen} from '../test/dex';
import {resolve} from '../spec';
import type {BattleSpec, PokemonSpec} from '../spec';
import {turnDifference} from '../test/comparison';
import {projectTurn} from './turn';

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure'};

const USER: PokemonSpec = {species: 'Garchomp', ability: 'Sand Veil'};

function spec(holder: PokemonSpec, move = 'Splash', attacker: PokemonSpec = USER, field?: BattleSpec['field']): BattleSpec {
  const base: BattleSpec = {gen, p1: {team: attacker, action: move}, p2: {team: holder, action: 'Splash'}};
  return field === undefined ? base : {...base, field};
}

function projecting(scenario: BattleSpec): () => unknown {
  return () => projectTurn(resolve(scenario));
}

describe('a Pokemon carrying what its own ability or item cures is refused, not played out', () => {
  const cases: readonly {readonly what: string; readonly holder: PokemonSpec}[] = [
    {what: 'Limber holding paralysis', holder: {...BLISSEY, ability: 'Limber', status: 'par'}},
    {what: 'Insomnia holding sleep', holder: {...BLISSEY, ability: 'Insomnia', status: {id: 'slp', state: {time: 2, startTime: 3}}}},
    {what: 'Vital Spirit holding sleep', holder: {...BLISSEY, ability: 'Vital Spirit', status: {id: 'slp', state: {time: 2, startTime: 3}}}},
    {what: 'Immunity holding bad poison', holder: {...BLISSEY, ability: 'Immunity', status: 'tox'}},
    {what: 'Pastel Veil holding poison', holder: {...BLISSEY, ability: 'Pastel Veil', status: 'psn'}},
    {what: 'Water Veil holding a burn', holder: {...BLISSEY, ability: 'Water Veil', status: 'brn'}},
    {what: 'Water Bubble holding a burn', holder: {...BLISSEY, ability: 'Water Bubble', status: 'brn'}},
    {what: 'Magma Armor frozen', holder: {...BLISSEY, ability: 'Magma Armor', status: 'frz'}},
    {what: 'Own Tempo confused', holder: {...BLISSEY, ability: 'Own Tempo', volatiles: [{id: 'confusion', state: {time: 3}}]}},
    {what: 'Mental Herb under Taunt', holder: {...BLISSEY, item: 'Mental Herb', volatiles: ['taunt']}},
  ];

  for (const {what, holder} of cases) {
    it(`refuses ${what}`, () => {
      expect(projecting(spec(holder))).toThrow(/does not model the cure/);
    });
  }

  it('refuses before anything moves, so a holder knocked out first is still refused', () => {
    expect(projecting(spec({...BLISSEY, ability: 'Limber', status: 'par', hp: 1}, 'Tackle'))).toThrow(/does not model the cure/);
  });

  it('leaves alone a holder carrying something its entry does not cure', () => {
    expect(projecting(spec({...BLISSEY, ability: 'Limber', status: 'brn'}))).not.toThrow();
    expect(projecting(spec({...BLISSEY, item: 'Mental Herb', volatiles: ['focusenergy']}))).not.toThrow();
  });

  it('refuses a Sitrus Berry, which is eaten between any two actions once its holder falls to half', () => {
    expect(projecting(spec({...BLISSEY, item: 'Sitrus Berry'}))).toThrow(/"sitrusberry" has not been reviewed for update/);
  });
});

describe('the status immunities answer the way the sim does', () => {
  const cases: readonly {readonly what: string; readonly spec: BattleSpec}[] = [
    {what: 'Leaf Guard out of the sun', spec: spec({...BLISSEY, ability: 'Leaf Guard'}, 'Will-O-Wisp')},
    {what: 'Leaf Guard under sun against sleep', spec: spec({...BLISSEY, ability: 'Leaf Guard'}, 'Spore', USER, {weather: 'sunnyday'})},
    {what: 'Purifying Salt against Thunder Wave', spec: spec({...BLISSEY, ability: 'Purifying Salt'}, 'Thunder Wave')},
    {what: 'Purifying Salt against a non-Ghost hit', spec: spec({...BLISSEY, ability: 'Purifying Salt'}, 'Tackle')},
    {what: 'Pastel Veil against Toxic', spec: spec({...BLISSEY, ability: 'Pastel Veil'}, 'Toxic')},
    {what: 'Vital Spirit against a paralysing move', spec: spec({...BLISSEY, ability: 'Vital Spirit'}, 'Thunder Wave')},
  ];

  for (const {what, spec: scenario} of cases) {
    it(`agrees on ${what}`, () => {
      expect(turnDifference(scenario)).toBeNull();
    }, 120_000);
  }
});
