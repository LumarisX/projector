import {Generations} from '@pkmn/data';
import {Dex} from '@pkmn/dex';
import type {BattleSnapshot, BoostsSnapshot, EffectSnapshot, PokemonSnapshot, SideSnapshot} from './oracle';
import {buildBattle, oracleScenario, snapshotBattle} from './oracle';
import {resolve} from '../spec';
import type {BattleSpec} from '../spec';
import type {Battle, ConditionSet, ConditionState, PokemonBuild, PokemonVitals} from '../state';
import {BOOST_IDS} from '../state';

const gen = new Generations(Dex).get(9);

function effect(entry: ConditionState): EffectSnapshot {
  return {id: entry.id, state: entry.state, opaque: []};
}

function effects(set: ConditionSet): readonly EffectSnapshot[] {
  return set.map(effect);
}

function boosts(vitals: PokemonVitals): BoostsSnapshot {
  const table = {} as {[K in (typeof BOOST_IDS)[number]]: number};
  for (const id of BOOST_IDS) table[id] = vitals.boosts[id];
  return table as BoostsSnapshot;
}

function projectPokemon(build: PokemonBuild, vitals: PokemonVitals, active: boolean): PokemonSnapshot {
  return {
    species: build.species.name,
    active,
    hp: vitals.hp,
    maxhp: build.stats.hp,
    fainted: vitals.hp <= 0,
    status: vitals.status?.id ?? '',
    statusState: vitals.status === null ? null : effect(vitals.status),
    boosts: boosts(vitals),
    ability: vitals.ability.id,
    item: vitals.item?.id ?? '',
    lastItem: vitals.lastItem?.id ?? '',
    types: vitals.types,
    terastallized: vitals.terastallized,
    volatiles: effects(vitals.volatiles),
    moves: build.moves.map((slot, index) => ({id: slot.move.id, pp: vitals.pp[index]!, maxpp: slot.maxpp, disabled: false})),
  };
}

function projectSide(battle: Battle, side: 0 | 1): SideSnapshot {
  const build = battle.build.sides[side];
  const vitals = battle.vitals.sides[side];
  return {
    id: build.id,
    pokemon: build.team.map((member, index) => projectPokemon(member, vitals.pokemon[index]!, vitals.active.includes(index))),
    conditions: effects(vitals.conditions),
  };
}

function project(battle: Battle): BattleSnapshot {
  return {
    turn: battle.vitals.turn,
    ended: false,
    winner: null,
    field: {
      weather: battle.vitals.field.weather === null ? null : effect(battle.vitals.field.weather),
      terrain: battle.vitals.field.terrain === null ? null : effect(battle.vitals.field.terrain),
      pseudoWeather: effects(battle.vitals.field.pseudoWeather),
    },
    sides: [projectSide(battle, 0), projectSide(battle, 1)],
  };
}

function setUpBoth(spec: BattleSpec): {projected: BattleSnapshot; sim: BattleSnapshot} {
  const battle = resolve(spec);
  return {projected: project(battle), sim: snapshotBattle(buildBattle(oracleScenario(battle)))};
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
