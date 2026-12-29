import {resolve} from './resolve';
import type {BattleSpec} from './types';
import type {PokemonBuild, PokemonVitals} from '../state';
import {NO_BOOSTS, NO_CONDITIONS, moveActionAt} from '../state';
import {gen, pastGen} from '../test/dex';

const sparse: BattleSpec = {
  gen,
  p1: {team: {species: 'Dragapult'}, action: 'Tackle'},
  p2: {team: {species: 'Blissey'}, action: 'Splash'},
};

const explicit: BattleSpec = {
  gen,
  p1: {
    team: {
      species: 'Dragapult',
      level: 100,
      nature: 'Serious',
      evs: {hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0},
      ivs: {hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31},
      gender: 'M',
      happiness: 255,
      ability: 'Clear Body',
      teraType: 'Dragon',
      moves: ['Tackle'],
      hp: 317,
      boosts: {atk: 0, def: 0, spa: 0, spd: 0, spe: 0, accuracy: 0, evasion: 0},
      volatiles: [],
      pp: [56],
      terastallized: false,
    },
    active: [0],
    conditions: [],
    action: {move: 'Tackle'},
  },
  p2: {
    team: {
      species: 'Blissey',
      level: 100,
      nature: 'Serious',
      evs: {hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0},
      ivs: {hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31},
      gender: 'F',
      happiness: 255,
      ability: 'Natural Cure',
      teraType: 'Normal',
      moves: ['Splash'],
      hp: 651,
      boosts: {atk: 0, def: 0, spa: 0, spd: 0, spe: 0, accuracy: 0, evasion: 0},
      volatiles: [],
      pp: [64],
      terastallized: false,
    },
    active: [0],
    conditions: [],
    action: {move: 'Splash'},
  },
  field: {pseudoWeather: []},
  turn: 1,
};

function lead(spec: BattleSpec, side: 0 | 1): {build: PokemonBuild; vitals: PokemonVitals} {
  const battle = resolve(spec);
  return {build: battle.build.sides[side].team[0]!, vitals: battle.vitals.sides[side].pokemon[0]!};
}

describe('defaulting happens once, and writing a default out changes nothing', () => {
  it('resolves a sparse spec and a fully written one to the same battle', () => {
    expect(resolve(sparse)).toEqual(resolve(explicit));
  });

  it('resolves the same spec to the same battle every time', () => {
    expect(resolve(sparse)).toEqual(resolve(sparse));
  });
});

describe('what a missing field means', () => {
  const {build, vitals} = lead(sparse, 0);

  it('levels to 100 with a Serious nature, no EVs and full IVs', () => {
    expect(build.level).toBe(100);
    expect(build.nature.name).toBe('Serious');
    expect(build.evs).toEqual({hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0});
    expect(build.ivs).toEqual({hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31});
  });

  it('takes the first listed ability and no item', () => {
    expect(build.baseAbility.name).toBe('Clear Body');
    expect(vitals.item).toBeNull();
    expect(vitals.lastItem).toBeNull();
  });

  it('sets happiness to 255, which Return and Frustration read', () => {
    expect(build.happiness).toBe(255);
  });

  it("takes the species' fixed gender where it has one, and male where it does not", () => {
    expect(lead(sparse, 1).build.gender).toBe('F');
    expect(build.gender).toBe('M');
  });

  it('takes the first type as the tera type without terastallising', () => {
    expect(build.teraType).toBe('Dragon');
    expect(vitals.terastallized).toBeNull();
    expect(vitals.types).toEqual(['Dragon', 'Ghost']);
  });

  it('starts at full hp and pp with nothing else applied', () => {
    expect(vitals.hp).toBe(build.stats.hp);
    expect(vitals.pp).toEqual(build.moves.map(slot => slot.maxpp));
    expect(vitals.status).toBeNull();
    expect(vitals.boosts).toEqual(NO_BOOSTS);
    expect(vitals.volatiles).toEqual(NO_CONDITIONS);
  });

  it('takes the moveset from the action when none is written', () => {
    expect(build.moves.map(slot => slot.move.name)).toEqual(['Tackle']);
  });

  it('makes a side given one Pokemon a team of one, led by it', () => {
    const battle = resolve(sparse);
    expect(battle.build.sides[0].team).toHaveLength(1);
    expect(battle.vitals.sides[0].active).toEqual([0]);
  });

  it('starts on turn one with an empty field', () => {
    const battle = resolve(sparse);
    expect(battle.vitals.turn).toBe(1);
    expect(battle.vitals.field).toEqual({weather: null, terrain: null, pseudoWeather: NO_CONDITIONS});
    expect(battle.vitals.sides[0].conditions).toEqual(NO_CONDITIONS);
  });

  it('names no target, because what a move aims at is derived from the move rather than defaulted', () => {
    const battle = resolve(sparse);
    expect(moveActionAt(battle.commitment, {side: 0, position: 0}).declaredTarget).toBeNull();
    expect(moveActionAt(battle.commitment, {side: 1, position: 0}).declaredTarget).toBeNull();
  });

  it('keeps a target the spec does name', () => {
    const aimed = resolve({...sparse, p1: {team: {species: 'Dragapult'}, action: {move: 'Tackle', target: {side: 1}}}});
    expect(moveActionAt(aimed.commitment, {side: 0, position: 0}).declaredTarget).toEqual({side: 1, position: 0});
  });

  it('commits a switch to a Pokemon on the bench', () => {
    const team = [{species: 'Dragapult'}, {species: 'Blissey'}];
    expect(resolve({...sparse, p1: {team, action: {switch: 1}}}).commitment[0]).toEqual([{kind: 'switch', to: 1}]);
  });

  it('refuses a switch to a Pokemon already in, fainted, or missing', () => {
    const team = [{species: 'Dragapult'}, {species: 'Blissey', hp: 0}];
    expect(() => resolve({...sparse, p1: {team, action: {switch: 0}}})).toThrow(/already active/);
    expect(() => resolve({...sparse, p1: {team, action: {switch: 1}}})).toThrow(/has fainted/);
    expect(() => resolve({...sparse, p1: {team, action: {switch: 2}}})).toThrow(/has nothing at team index 2/);
  });
});

describe('a sparse spec resolves to one battle, never a distribution', () => {
  it('gives an unspecified item as no item rather than a spread over items', () => {
    expect(lead(sparse, 0).vitals.item).toBeNull();
  });

  it('gives an unspecified moveset exactly the moves the actions name', () => {
    const battle = resolve({
      gen,
      p1: {team: {species: 'Dragapult'}, action: 'Tackle'},
      p2: {team: {species: 'Blissey'}, action: 'Splash'},
    });
    expect(battle.build.sides[0].team[0]?.moves).toHaveLength(1);
  });
});

describe('stats stated outright', () => {
  const AEGISLASH = {species: 'Aegislash', ability: 'Stance Change'};

  const lone = (team: BattleSpec['p1']['team']) =>
    lead({gen: pastGen, p1: {team, action: 'Splash'}, p2: {team: {species: 'Blissey'}, action: 'Splash'}}, 0).build;

  it('stand in for the ones worked out, leaving the rest', () => {
    const plain = lone({species: 'Dragapult'});
    expect(lone({species: 'Dragapult', stats: {atk: 321}}).stats).toEqual({...plain.stats, atk: 321});
  });

  it('carry into a forme with the same base stats', () => {
    expect(lone({species: 'Mimikyu', stats: {def: 222}}).formes['mimikyubusted']?.stats.def).toBe(222);
  });

  it('leave out a forme whose stats cannot be known from them', () => {
    expect(lone(AEGISLASH).formes['aegislashblade']).toBeDefined();
    expect(lone({...AEGISLASH, stats: {atk: 100}}).formes['aegislashblade']).toBeUndefined();
  });
});
