import {Generations} from '@pkmn/data';
import {Dex} from '@pkmn/dex';
import {Dex as SimDex} from '@pkmn/sim';
import {resolve} from '../spec';
import type {BattleSpec} from '../spec';
import {participant} from '../state';
import {RANDOM_RESOLUTION, RETARGETING, SELF_DAMAGING, resolvedMoves} from './variant';

const gen = new Generations(Dex).get(9);

const ATTACKER = participant(0, 0);

const RANDOM = /this\.random\(|randomChance\(|this\.sample\(/;

const RETARGETS = /move\.target\s*=[^=]/;

const sim = SimDex.forGen(9);

function randomizes(move: object): boolean {
  const holder = move as {readonly [key: string]: unknown; readonly condition?: object};
  for (const value of Object.values(holder)) {
    if (typeof value === 'function' && RANDOM.test(String(value))) return true;
  }
  for (const value of Object.values(holder.condition ?? {})) {
    if (typeof value === 'function' && RANDOM.test(String(value))) return true;
  }
  return false;
}

function specFor(move: string): BattleSpec {
  return {
    gen,
    p1: {team: {species: 'Greninja', level: 50}, action: move},
    p2: {team: {species: 'Blissey'}, action: 'Splash'},
  };
}

describe('the moves whose resolution is not modelled are derived, not remembered', () => {
  it('names every move that works out the damage it deals', () => {
    const scanned = sim.moves
      .all()
      .filter(move => move.damageCallback !== undefined)
      .map(move => move.id)
      .sort();
    expect(scanned).toEqual([...SELF_DAMAGING].sort());
  });

  it('names every damaging move that decides at random what it does', () => {
    const scanned = sim.moves
      .all()
      .filter(move => move.category !== 'Status')
      .filter(move => move.damageCallback === undefined)
      .filter(move => randomizes(move as unknown as object))
      .map(move => move.id)
      .sort();
    expect(scanned).toEqual([...RANDOM_RESOLUTION].sort());
  });

  it('names every move that works out what it aims at', () => {
    const scanned = sim.moves
      .all()
      .filter(move =>
        Object.values(move as unknown as {readonly [key: string]: unknown}).some(
          value => typeof value === 'function' && RETARGETS.test(String(value))
        )
      )
      .map(move => move.id)
      .sort();
    expect(scanned).toEqual([...RETARGETING].sort());
  });

  it('finds the randomness it is scanning for, so a silent miss is not mistaken for a clean sweep', () => {
    expect(randomizes(sim.moves.get('ficklebeam') as unknown as object)).toBe(true);
    expect(randomizes(sim.moves.get('shellsidearm') as unknown as object)).toBe(true);
    expect(randomizes(sim.moves.get('tackle') as unknown as object)).toBe(false);
  });
});

describe('the resolution step refuses what it does not model', () => {
  it('refuses a move that works out the damage it deals', () => {
    expect(() => resolvedMoves(resolve(specFor('Seismic Toss')), ATTACKER)).not.toThrow();
    expect(() => resolvedMoves(resolve(specFor('Super Fang')), ATTACKER)).toThrow(/works out the damage it deals/);
    expect(() => resolvedMoves(resolve(specFor('Counter')), ATTACKER)).toThrow(/works out the damage it deals/);
  });

  it('refuses a move that decides at random what it does', () => {
    expect(() => resolvedMoves(resolve(specFor('Fickle Beam')), ATTACKER)).toThrow(/decides at random/);
    expect(() => resolvedMoves(resolve(specFor('Shell Side Arm')), ATTACKER)).toThrow(/decides at random/);
  });

  it('refuses a move that works out what it aims at', () => {
    expect(() => resolvedMoves(resolve(specFor('Expanding Force')), ATTACKER)).toThrow(/works out/);
    expect(() => resolvedMoves(resolve(specFor('Curse')), ATTACKER)).toThrow(/works out what it aims at/);
  });

  it('passes an ordinary move through as the one move it resolves to', () => {
    const resolved = resolvedMoves(resolve(specFor('Surf')), ATTACKER);
    expect(resolved.total).toBe(1n);
    expect([...resolved.outcomes.keys()]).toEqual(['surf']);
  });
});
