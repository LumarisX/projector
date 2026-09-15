import {Generations} from '@pkmn/data';
import {Dex} from '@pkmn/dex';
import {resolve} from '../spec';
import type {BattleSpec, PokemonSpec} from '../spec';
import {vitalsAt} from '../state';
import {ATTACKER, attackerHps, projected, simulated} from '../test/comparison';
import {executeMove} from './execute';
import {selfEffects} from './self';

const gen = new Generations(Dex).get(9);

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure'};

function spec(attacker: PokemonSpec, move: string, defender: PokemonSpec = BLISSEY): BattleSpec {
  return {
    gen,
    p1: {team: {level: 100, evs: {atk: 252, spa: 252}, ...attacker}, action: move},
    p2: {team: {level: 100, evs: {hp: 252}, ...defender}, action: 'Splash'},
  };
}

const VENUSAUR: PokemonSpec = {species: 'Venusaur', ability: 'Chlorophyll'};

const TALONFLAME: PokemonSpec = {species: 'Talonflame', ability: 'Flame Body'};

const HITMONLEE: PokemonSpec = {species: 'Hitmonlee', ability: 'Limber'};

const GARCHOMP: PokemonSpec = {species: 'Garchomp', ability: 'Sand Veil'};

const FORCEFUL: PokemonSpec = {species: 'Garchomp', ability: 'Sheer Force'};

const MAGIKARP: PokemonSpec = {species: 'Magikarp', ability: 'Swift Swim', level: 5, evs: {}};

describe('what a move does to its own user matches the sim', () => {
  const cases: readonly {readonly what: string; readonly spec: BattleSpec; readonly moves: boolean}[] = [
    {what: 'a drain move healing its user', spec: spec({...VENUSAUR, hp: 150}, 'Giga Drain'), moves: true},
    {what: 'a drain move on a user already at full health', spec: spec(VENUSAUR, 'Giga Drain'), moves: false},
    {what: 'a drain move healing past full, which clamps', spec: spec({...VENUSAUR, hp: 290}, 'Giga Drain'), moves: true},
    {
      what: 'a drain move against a target it faints, which drains the damage dealt rather than rolled',
      spec: spec({...VENUSAUR, hp: 150}, 'Giga Drain', MAGIKARP),
      moves: true,
    },
    {what: 'recoil off the damage dealt', spec: spec(TALONFLAME, 'Brave Bird'), moves: true},
    {
      what: 'recoil against a target it faints, which recoils off the damage dealt rather than rolled',
      spec: spec(TALONFLAME, 'Brave Bird', MAGIKARP),
      moves: true,
    },
    {
      what: 'recoil that rounds down to nothing, which still costs one',
      spec: spec(TALONFLAME, 'Brave Bird', {...MAGIKARP, hp: 1}),
      moves: true,
    },
    {what: 'Rock Head declining the recoil', spec: spec({...TALONFLAME, ability: 'Rock Head'}, 'Brave Bird'), moves: false},
    {
      what: 'Rock Head declining the recoil while the Life Orb still takes its tenth',
      spec: spec({...TALONFLAME, ability: 'Rock Head', item: 'Life Orb'}, 'Brave Bird'),
      moves: true,
    },
    {what: 'Magic Guard declining the recoil', spec: spec({...TALONFLAME, ability: 'Magic Guard'}, 'Brave Bird'), moves: false},
    {what: 'a crash landing on the branch where the move missed', spec: spec(HITMONLEE, 'High Jump Kick'), moves: true},
    {
      what: 'a crash the holder survives, against a target it cannot faint',
      spec: spec({...HITMONLEE, level: 50}, 'High Jump Kick'),
      moves: true,
    },
    {what: 'Magic Guard declining the crash', spec: spec({...HITMONLEE, ability: 'Magic Guard'}, 'High Jump Kick'), moves: false},
    {what: 'a Life Orb taking its tenth', spec: spec({...GARCHOMP, item: 'Life Orb'}, 'Earthquake'), moves: true},
    {what: 'a Life Orb fainting the user that held it', spec: spec({...GARCHOMP, item: 'Life Orb', hp: 20}, 'Earthquake'), moves: true},
    {
      what: 'Magic Guard declining the Life Orb',
      spec: spec({...GARCHOMP, ability: 'Magic Guard', item: 'Life Orb'}, 'Earthquake'),
      moves: false,
    },
    {
      what: 'Sheer Force taking the Life Orb off a move with a secondary',
      spec: spec({...FORCEFUL, item: 'Life Orb'}, 'Poison Jab'),
      moves: false,
    },
    {
      what: 'Sheer Force leaving the Life Orb alone on a move without one',
      spec: spec({...FORCEFUL, item: 'Life Orb'}, 'Earthquake'),
      moves: true,
    },
    {what: 'a Life Orb on a move that missed, which takes nothing', spec: spec({...GARCHOMP, item: 'Life Orb'}, 'Stone Edge'), moves: true},
  ];

  for (const {what, spec: scenario} of cases) {
    it(`agrees on ${what}`, () => {
      expect(projected(scenario)).toBe(simulated(scenario));
    });
  }

  for (const {what, spec: scenario, moves} of cases) {
    it(`${moves ? 'moves' : 'leaves'} the user's hp on ${what}`, () => {
      const hps = attackerHps(scenario);
      const started = vitalsAt(resolve(scenario), ATTACKER).hp;
      expect(hps.some(hp => hp !== started)).toBe(moves);
    });
  }
});

describe('the user of a move is refused whatever this cannot answer for', () => {
  function executing(attacker: PokemonSpec, move: string): () => unknown {
    return () => executeMove(resolve(spec(attacker, move)), ATTACKER);
  }

  function reading(move: string): () => unknown {
    return () => selfEffects(gen.moves.get(move)!);
  }

  it('refuses a move that faints its user', () => {
    expect(executing({species: 'Gengar', ability: 'Levitate'}, 'Explosion')).toThrow(/faints its user/);
  });

  it('refuses a move that switches its user out', () => {
    expect(executing({species: 'Scizor', ability: 'Technician'}, 'U-turn')).toThrow(/switches its user out/);
  });

  it('refuses a move that drops its own stats', () => {
    expect(executing({species: 'Hitmonlee', ability: 'Limber'}, 'Close Combat')).toThrow(/applies an effect to its user/);
  });

  it('refuses Struggle, whose recoil comes off its own maximum hp', () => {
    expect(reading('struggle')).toThrow(/maximum hp/);
  });

  it('refuses a move that recoils between hits rather than after the move', () => {
    expect(reading('steelbeam')).toThrow(/between hits/);
  });

  it('refuses Chloroblast, whose recoil comes off its own maximum hp', () => {
    expect(executing({species: 'Calyrex', ability: 'Levitate'}, 'Chloroblast')).toThrow(/maximum hp/);
  });
});
