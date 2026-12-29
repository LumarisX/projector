import {Dex as SimDex} from '@pkmn/sim';
import {gen, pastGen} from '../test/dex';
import {resolve} from '../spec';
import type {BattleSpec} from '../spec';
import {participant} from '../state';
import {CALLING, MODELLED_HANDLERS, RANDOM_RESOLUTION, RETARGETING, SCRIPTED, SELF_DAMAGING, resolvedMoves} from './variant';
import {NO_EFFECT, PERFORMED, PIVOTED} from './statusmoves';
import {POWERS} from './power';
import {SURE_ON_A_RECALL} from './accuracy';
import {TRIES} from './try';
import {PRIORITY_SHIFTING} from './order';
import {MODIFIES} from './modify';
import {OWN_TRY_HIT} from './tryhit';
import {GENDER_GATED} from './conditions';

const ATTACKER = participant(0, 0);

const RANDOM = /this\.random\(|randomChance\(|this\.sample\(/;

const RETARGETS = /move\.target\s*=[^=]/;

const CALLS = /useMove\(/;

type Handlers = {readonly [name: string]: unknown};

const sim = SimDex.forGen(9);

function stalls(id: string): boolean {
  const move = sim.moves.get(id) as unknown as {readonly stallingMove?: boolean; readonly volatileStatus?: string};
  return move.stallingMove === true && move.volatileStatus === 'protect';
}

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

  it('names every move that uses another move drawn at runtime', () => {
    const scanned = sim.moves
      .all()
      .filter(move => pastGen.moves.get(move.id) !== undefined)
      .filter(move =>
        Object.values(move as unknown as {readonly [key: string]: unknown}).some(value => typeof value === 'function' && CALLS.test(String(value)))
      )
      .map(move => move.id)
      .sort();
    expect(scanned).toEqual([...CALLING].sort());
  });

  it('names every gen 9 move, past ones included, carrying behaviour the data layer strips', () => {
    const scanned = sim.moves
      .all()
      .filter(move => pastGen.moves.get(move.id) !== undefined)
      .filter(move => Object.keys(move).some(name => name.startsWith('on') && typeof (move as unknown as Handlers)[name] === 'function'))
      .map(move => move.id)
      .filter(id => !MODELLED_HANDLERS.includes(id))
      .sort();
    expect(scanned.length).toBeGreaterThan(100);
    expect(scanned).toEqual([...SCRIPTED].sort());
  });

  function readElsewhere(id: string): boolean {
    const handlers = sim.moves.get(id) as unknown as Handlers;
    const names = Object.keys(handlers).filter(name => name.startsWith('on') && typeof handlers[name] === 'function');
    return names.every(
      name =>
        (name === 'onBasePower' && POWERS[id]?.basePower !== undefined) ||
        (name === 'onModifyPriority' && PRIORITY_SHIFTING.includes(id)) ||
        (name === 'onEffectiveness' && POWERS[id]?.typeSteps !== undefined) ||
        (name === 'onTryHit' && OWN_TRY_HIT[id] !== undefined) ||
        (name === 'onTryImmunity' && GENDER_GATED.includes(id)) ||
        (name === 'onTry' && TRIES[id] !== undefined) ||
        ((name === 'onModifyMove' || name === 'onModifyType') && MODIFIES[id] !== undefined) ||
        (name === 'onTryHit' && /volatiles\['dynamax'\]/.test(String(handlers[name]))) ||
        ((name === 'onPrepareHit' || name === 'onHit') && stalls(id)) ||
        (PIVOTED.includes(id) && (name === 'onTry' || name === 'onTryHit' || name === 'onHit')) ||
        (name === 'onModifyMove' && SURE_ON_A_RECALL.includes(id) && POWERS[id] !== undefined) ||
        (PERFORMED[id]?.covers.includes(name) ?? false)
    );
  }

  it('exempts a move only where something else in the engine already reads what its handler does', () => {
    for (const id of MODELLED_HANDLERS) {
      const move = pastGen.moves.get(id);
      if (move === undefined) continue;
      expect([id, NO_EFFECT.includes(id) || move.hasCrashDamage === true || readElsewhere(id)]).toEqual([id, true]);
    }
  });

  it('claims, for every move it performs by hand, only handlers the sim move really carries', () => {
    const overclaimed = Object.entries(PERFORMED).flatMap(([id, {covers}]) => {
      const handlers = sim.moves.get(id) as unknown as Handlers;
      return covers.filter(name => typeof handlers[name] !== 'function').map(name => `${id} ${name}`);
    });
    expect(overclaimed).toEqual([]);
    expect(Object.keys(PERFORMED).every(id => MODELLED_HANDLERS.includes(id))).toBe(true);
  });

  it('reads a handler as covered only when it is the one the power table or the Dynamax check stands in for', () => {
    expect(readElsewhere('facade')).toBe(true);
    expect(readElsewhere('lowkick')).toBe(true);
    expect(readElsewhere('knockoff')).toBe(false);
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

  it('refuses a move that uses another move, and says the refusal is permanent', () => {
    for (const name of ['Metronome', 'Copycat', 'Sleep Talk']) {
      expect(() => resolvedMoves(resolve(specFor(name)), ATTACKER)).toThrow(/permanently outside/);
    }
  });

  it('refuses a move whose own handler the data layer strips', () => {
    expect(() => resolvedMoves(resolve(specFor('Rapid Spin')), ATTACKER)).toThrow(/the data layer strips/);
    expect(() => resolvedMoves(resolve(specFor('Thief')), ATTACKER)).toThrow(/the data layer strips/);
    expect(() => resolvedMoves(resolve(specFor('False Swipe')), ATTACKER)).toThrow(/the data layer strips/);
    expect(() => resolvedMoves(resolve(specFor('Sucker Punch')), ATTACKER)).toThrow(/the data layer strips/);
    expect(() => resolvedMoves(resolve(specFor('Fly')), ATTACKER)).toThrow(/the data layer strips/);
  });

  it('passes an ordinary move through as the one move it resolves to', () => {
    const resolved = resolvedMoves(resolve(specFor('Surf')), ATTACKER);
    expect(resolved.total).toBe(1n);
    expect([...resolved.outcomes.keys()]).toEqual(['surf']);
  });
});
