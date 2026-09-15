import {Generations} from '@pkmn/data';
import {Dex} from '@pkmn/dex';
import {Dex as SimDex} from '@pkmn/sim';
import {resolve} from '../spec';
import type {BattleSpec, PokemonSpec} from '../spec';
import {participant, targetKey} from '../state';
import {turnDifference} from '../test/comparison';
import {AIMS, UNAIMED, targeting} from './target';
import {ppCost} from './execute';
import {declaredMove} from './variant';

const gen = new Generations(Dex).get(9);

const sim = SimDex.forGen(9);

const P1 = participant(0, 0);

const P2 = participant(1, 0);

const GARCHOMP: PokemonSpec = {species: 'Garchomp', ability: 'Sand Veil'};

const REGISTEEL: PokemonSpec = {species: 'Registeel', ability: 'Clear Body'};

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure'};

function spec(first: PokemonSpec, firstMove: string, second: PokemonSpec, secondMove: string): BattleSpec {
  return {
    gen,
    p1: {team: {level: 100, evs: {atk: 252, spa: 252}, ...first}, action: firstMove},
    p2: {team: {level: 100, evs: {atk: 252, spa: 252}, ...second}, action: secondMove},
  };
}

function aimedAt(move: string, user: PokemonSpec = BLISSEY): string {
  const battle = resolve(spec(user, move, GARCHOMP, 'Earthquake'));
  return targetKey(targeting(battle, P1, declaredMove(battle, P1)).at);
}

function pressuredBy(move: string, user: PokemonSpec = BLISSEY): string {
  const battle = resolve(spec(user, move, GARCHOMP, 'Earthquake'));
  return targeting(battle, P1, declaredMove(battle, P1))
    .pressured.map(place => `${place.side}.${place.position}`)
    .join(',');
}

describe('what a move aims at is derived from the move', () => {
  it('sends an ordinary damaging move across the field', () => {
    expect(aimedAt('Ice Beam')).toBe('slot:1.0');
  });

  it('sends a spread move at the only foe singles gives it', () => {
    expect(aimedAt('Earthquake', GARCHOMP)).toBe('slot:1.0');
    expect(aimedAt('Blizzard')).toBe('slot:1.0');
  });

  it('sends a self-targeting move at its user', () => {
    expect(aimedAt('Splash')).toBe('slot:0.0');
  });

  it('sends a screen at its own side and a hazard at the other', () => {
    expect(aimedAt('Reflect')).toBe('side:0');
    expect(aimedAt('Stealth Rock')).toBe('side:1');
  });

  it('sends a room, a terrain and a weather at the field', () => {
    expect(aimedAt('Trick Room')).toBe('field');
    expect(aimedAt('Grassy Terrain')).toBe('field');
    expect(aimedAt('Sunny Day')).toBe('field');
  });

  it('classifies every target the gen 9 dex declares, as resolved or refused by name', () => {
    const declared = [...new Set(sim.moves.all().map(move => move.target))].sort();
    expect(declared.length).toBeGreaterThan(10);
    expect([...Object.keys(AIMS), ...Object.keys(UNAIMED)].sort()).toEqual(declared);
  });
});

describe('a target the spec names is checked against the move rather than obeyed', () => {
  const aimed = (move: string, side: 0 | 1) => () =>
    targeting(
      resolve({
        gen,
        p1: {team: {level: 100, ...BLISSEY}, action: {move, target: {side}}},
        p2: {team: {level: 100, ...GARCHOMP}, action: 'Earthquake'},
      }),
      P1,
      gen.moves.get(move)!
    );

  it('accepts the slot the move actually aims at', () => {
    expect(aimed('Ice Beam', 1)).not.toThrow();
    expect(aimed('Splash', 0)).not.toThrow();
  });

  it('refuses a slot the move cannot be aimed at', () => {
    expect(aimed('Ice Beam', 0)).toThrow(/cannot be aimed at/);
    expect(aimed('Splash', 1)).toThrow(/cannot be aimed at/);
  });

  it('refuses naming a Pokemon for a move that does not aim at one', () => {
    expect(aimed('Reflect', 0)).toThrow(/cannot name a Pokemon/);
    expect(aimed('Trick Room', 1)).toThrow(/cannot name a Pokemon/);
  });
});

describe('who Pressure reads is the target, not whoever is across the field', () => {
  it('charges a move aimed at a Pressure holder an extra pp', () => {
    const battle = resolve(spec(GARCHOMP, 'Earthquake', {...REGISTEEL, ability: 'Pressure'}, 'Splash'));
    expect(ppCost(battle, P1)).toBe(2);
  });

  it('charges a self-targeting move one pp with Pressure across the field', () => {
    const battle = resolve(spec(BLISSEY, 'Splash', {...REGISTEEL, ability: 'Pressure'}, 'Iron Head'));
    expect(ppCost(battle, P1)).toBe(1);
  });

  it('charges a Pressure holder nothing extra for its own self-targeting move', () => {
    const battle = resolve(spec({...BLISSEY, ability: 'Pressure'}, 'Splash', REGISTEEL, 'Iron Head'));
    expect(ppCost(battle, P1)).toBe(1);
  });

  it('names both sides for a field move and neither for a hazard', () => {
    expect(pressuredBy('Trick Room')).toBe('0.0,1.0');
    expect(pressuredBy('Reflect')).toBe('0.0');
    expect(pressuredBy('Stealth Rock')).toBe('1.0');
  });

  it('agrees with the sim on a self-targeting move used against Pressure', () => {
    expect(turnDifference(spec(BLISSEY, 'Splash', {...REGISTEEL, ability: 'Pressure'}, 'Earthquake'))).toBeNull();
  });

  it('agrees with the sim on a spread move used against Pressure', () => {
    expect(turnDifference(spec(GARCHOMP, 'Earthquake', {...REGISTEEL, ability: 'Pressure'}, 'Splash'))).toBeNull();
  });
});

describe('targeting refuses what singles cannot answer', () => {
  it('refuses a move that aims at an ally', () => {
    const battle = resolve(spec(BLISSEY, 'Helping Hand', GARCHOMP, 'Earthquake'));
    expect(() => targeting(battle, P1, declaredMove(battle, P1))).toThrow(/aims at an ally/);
  });

  it('refuses a move that aims at a whole party', () => {
    const battle = resolve(spec(BLISSEY, 'Heal Bell', GARCHOMP, 'Earthquake'));
    expect(() => targeting(battle, P1, declaredMove(battle, P1))).toThrow(/aims at a whole party/);
  });

  it('refuses a move that aims at whoever last hit its user', () => {
    const battle = resolve(spec(BLISSEY, 'Counter', GARCHOMP, 'Earthquake'));
    expect(() => targeting(battle, P1, declaredMove(battle, P1))).toThrow(/last hit its user/);
  });

  it('refuses a side with more than one active', () => {
    const doubles = resolve({
      gen,
      p1: {
        team: [
          {level: 100, ...BLISSEY},
          {level: 100, ...REGISTEEL},
        ],
        active: [0, 1],
        action: ['Ice Beam', 'Iron Head'],
      },
      p2: {team: {level: 100, ...GARCHOMP}, action: 'Earthquake'},
    });
    expect(() => targeting(doubles, P1, declaredMove(doubles, P1))).toThrow(/outside singles/);
  });

  it('leaves a move whose target is gone to the steps that answer for it', () => {
    const battle = resolve(spec(BLISSEY, 'Ice Beam', GARCHOMP, 'Earthquake'));
    expect(targetKey(targeting(battle, P2, declaredMove(battle, P2)).at)).toBe('slot:0.0');
  });
});
