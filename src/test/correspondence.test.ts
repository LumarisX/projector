import {Generations} from '@pkmn/data';
import {Dex} from '@pkmn/dex';
import type {BattleSnapshot} from './oracle';
import {buildBattle, oracleScenario, snapshotBattle} from './oracle';
import {snapshotOf} from './comparison';
import {resolve} from '../spec';
import type {BattleSpec} from '../spec';

const gen = new Generations(Dex).get(9);

function setUpBoth(spec: BattleSpec): {projected: BattleSnapshot; sim: BattleSnapshot} {
  const battle = resolve(spec);
  return {projected: snapshotOf(battle), sim: snapshotBattle(buildBattle(oracleScenario(battle)))};
}

describe('a resolved battle is the battle the sim builds from the same spec', () => {
  it('agrees on everything a sparse spec left to the defaults', () => {
    const {projected, sim} = setUpBoth({
      gen,
      p1: {team: {species: 'Dragapult'}, action: 'Tackle'},
      p2: {team: {species: 'Blissey'}, action: 'Splash'},
    });
    expect(projected).toEqual(sim);
  });

  it('agrees once every field is written out', () => {
    const {projected, sim} = setUpBoth({
      gen,
      p1: {
        team: {
          species: 'Dragapult',
          level: 87,
          nature: 'Jolly',
          evs: {atk: 252, spe: 252},
          ivs: {atk: 30},
          gender: 'F',
          happiness: 12,
          ability: 'Infiltrator',
          item: 'Choice Band',
          teraType: 'Steel',
          moves: ['Dragon Darts', 'U-turn'],
          hp: 100,
          boosts: {atk: 2, spe: -1},
        },
        action: 'U-turn',
      },
      p2: {team: {species: 'Blissey', item: 'Leftovers', status: 'brn'}, action: 'Splash'},
    });
    expect(projected).toEqual(sim);
  });

  it('agrees on volatiles the spec asked for, counters and all', () => {
    const {projected, sim} = setUpBoth({
      gen,
      p1: {team: {species: 'Dragapult', volatiles: ['focusenergy', {id: 'confusion', state: {time: 3}}]}, action: 'Tackle'},
      p2: {team: {species: 'Blissey', volatiles: [{id: 'substitute', state: {hp: 162}}]}, action: 'Splash'},
    });
    expect(projected).toEqual(sim);
  });

  it('agrees on a bench the turn never touches', () => {
    const {projected, sim} = setUpBoth({
      gen,
      p1: {team: [{species: 'Dragapult'}, {species: 'Garchomp', moves: ['Earthquake']}], action: 'Tackle'},
      p2: {team: {species: 'Blissey'}, action: 'Splash'},
    });
    expect(projected).toEqual(sim);
  });
});

describe('the resolver refuses rather than guessing', () => {
  const base: BattleSpec = {
    gen,
    p1: {team: {species: 'Dragapult'}, action: 'Tackle'},
    p2: {team: {species: 'Blissey'}, action: 'Splash'},
  };

  it('refuses a species this generation does not have', () => {
    expect(() => resolve({...base, p1: {team: {species: 'Shedinja'}, action: 'Tackle'}})).toThrow(/no species "Shedinja"/);
  });

  it('refuses a misspelled move, ability, item and nature', () => {
    expect(() => resolve({...base, p1: {team: {species: 'Dragapult'}, action: 'Tackel'}})).toThrow(/no move "Tackel"/);
    expect(() => resolve({...base, p1: {team: {species: 'Dragapult', ability: 'Clear Boy'}, action: 'Tackle'}})).toThrow(/no ability/);
    expect(() => resolve({...base, p1: {team: {species: 'Dragapult', item: 'Leftover'}, action: 'Tackle'}})).toThrow(/no item/);
    expect(() => resolve({...base, p1: {team: {species: 'Dragapult', nature: 'Joly'}, action: 'Tackle'}})).toThrow(/no nature/);
  });

  it('refuses a status that is not a status', () => {
    expect(() => resolve({...base, p1: {team: {species: 'Dragapult', status: 'confusion'}, action: 'Tackle'}})).toThrow(/not a status/);
  });

  it('refuses an action naming a move the Pokemon does not have', () => {
    expect(() => resolve({...base, p1: {team: {species: 'Dragapult', moves: ['Tackle']}, action: 'Dragon Darts'}})).toThrow(
      /no move "Dragon Darts" to use/
    );
  });

  it('refuses more hp than the Pokemon has', () => {
    expect(() => resolve({...base, p1: {team: {species: 'Dragapult', hp: 100000}, action: 'Tackle'}})).toThrow(/cannot be at/);
  });
});
