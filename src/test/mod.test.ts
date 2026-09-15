import {Generations} from '@pkmn/data';
import type {Generation} from '@pkmn/data';
import {Dex} from '@pkmn/dex';
import {support} from '../probability';
import {resolve} from '../spec';
import type {BattleSpec} from '../spec';
import {vitalsAt} from '../state';
import {executeMove} from '../turn';
import {ATTACKER, DEFENDER, turnDifference} from './comparison';
import {modded} from './mods';

const POWER_MOD = 'projectorpower';

const TACKLE_POWER = 140;

const stock = new Generations(Dex).get(9);

const powered = modded(POWER_MOD, {
  Moves: {tackle: {inherit: true, basePower: TACKLE_POWER}},
  Scripts: {gen: 9, inherit: 'gen9'},
});

function spec(gen: Generation): BattleSpec {
  return {
    gen,
    p1: {team: {species: 'Garchomp', ability: 'Rough Skin', level: 50}, action: 'Tackle'},
    p2: {team: {species: 'Blissey', ability: 'Natural Cure', evs: {hp: 252}}, action: 'Splash'},
  };
}

function hardestHit(gen: Generation): number {
  const battle = resolve(spec(gen));
  const full = vitalsAt(battle, DEFENDER).hp;
  let most = 0;
  for (const entry of support(executeMove(battle, ATTACKER))) {
    most = Math.max(most, full - vitalsAt(entry.value.battle, DEFENDER).hp);
  }
  return most;
}

describe('a mod that changes a move changes the answer, with no code change', () => {
  it('reads the base power off the generation it was handed', () => {
    expect(stock.moves.get('tackle')?.basePower).toBe(40);
    expect(powered.moves.get('tackle')?.basePower).toBe(TACKLE_POWER);
  });

  it('hits harder under the mod, in the proportion the base power changed', () => {
    const before = hardestHit(stock);
    const after = hardestHit(powered);
    expect(before).toBeGreaterThan(0);
    expect(after / before).toBeGreaterThan(3);
    expect(after / before).toBeLessThan(4);
  });

  it('matches the sim exactly under the mod, which applies the same change independently', () => {
    expect(turnDifference(spec(powered), POWER_MOD)).toBeNull();
  });

  it('would notice if only one side of the comparison had applied the mod', () => {
    expect(turnDifference(spec(stock), POWER_MOD)).not.toBeNull();
  });

  it('leaves every other move, and the stock generation, alone', () => {
    expect(powered.moves.get('earthquake')?.basePower).toBe(stock.moves.get('earthquake')?.basePower);
    expect(powered.species.get('Garchomp')?.baseStats).toEqual(stock.species.get('Garchomp')?.baseStats);
    expect(stock.moves.get('tackle')?.basePower).toBe(40);
  });
});
