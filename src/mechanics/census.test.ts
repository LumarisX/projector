import {Dex as SimDex} from '@pkmn/sim';
import {SIGNATURES, TABLES, entryFor, participatesIn} from '../test/census';
import {gen} from '../test/dex';
import {HOOKS, declaredHooks, type Hook} from './hooks';
import {resolve} from '../spec';
import {participant} from '../state';
import {executeMove} from '../turn';

const sim = SimDex.forGen(9);

const ATTACKER = participant(0, 0);

const CANNOT_BE_REACHED: {readonly [entry: string]: {readonly hook: Hook; readonly by: () => readonly string[]}} = {
  'ability "oblivious"': {hook: 'hit', by: () => ['attract', 'captivate', 'taunt']},
  'ability "owntempo"': {hook: 'hit', by: () => confusing()},
};

function confusing(): readonly string[] {
  const found: string[] = [];
  for (const move of sim.moves.all()) {
    if (gen.moves.get(move.id) === undefined) continue;
    const declared = move as unknown as {readonly volatileStatus?: string; readonly secondaries?: readonly {readonly volatileStatus?: string}[]};
    const secondary = (declared.secondaries ?? []).some(entry => entry.volatileStatus === 'confusion');
    if (declared.volatileStatus === 'confusion' || secondary) found.push(move.id);
  }
  return found;
}

function refuses(move: string): boolean {
  try {
    executeMove(
      resolve({
        gen,
        p1: {team: {species: 'Dragapult', level: 50}, action: move},
        p2: {team: {species: 'Blissey', level: 50}, action: 'Splash'},
      }),
      ATTACKER
    );
    return false;
  } catch {
    return true;
  }
}

function inertButShouldNotBe(hook: Hook): readonly string[] {
  const signature = SIGNATURES[hook];
  const offenders: string[] = [];
  for (const {kind, table} of TABLES) {
    for (const [id, participation] of Object.entries(table)) {
      if (declaredHooks(participation).includes(hook)) continue;
      if (participation.unreviewed?.includes(hook) ?? false) continue;
      const entry = entryFor(kind, id);
      const named = `${kind} "${id}"`;
      if (CANNOT_BE_REACHED[named]?.hook === hook) continue;
      if (entry !== undefined && participatesIn(entry, signature)) offenders.push(named);
    }
  }
  return offenders.sort();
}

describe('nothing in the tables is called inert for a hook the dex says it participates in', () => {
  it('finds the handlers it is scanning for, so a silent miss is not mistaken for a clean sweep', () => {
    expect(participatesIn(entryFor('ability', 'compoundeyes')!, SIGNATURES.accuracy)).toBe(true);
    expect(participatesIn(entryFor('ability', 'superluck')!, SIGNATURES.crit)).toBe(true);
    expect(participatesIn(entryFor('ability', 'chlorophyll')!, SIGNATURES.speed)).toBe(true);
    expect(participatesIn(entryFor('item', 'loadeddice')!, SIGNATURES.hits)).toBe(true);
  });

  it('does not mistake an unrelated handler of the same name for participation', () => {
    expect(participatesIn(entryFor('ability', 'sheerforce')!, SIGNATURES.hits)).toBe(false);
  });

  for (const hook of HOOKS) {
    it(`has no entry silently inert for ${hook}`, () => {
      expect(inertButShouldNotBe(hook)).toEqual([]);
    });
  }

  it('exempts an entry only while every move that would reach it is itself refused', () => {
    for (const [named, {by}] of Object.entries(CANNOT_BE_REACHED)) {
      const reachable = by().filter(move => !refuses(move));
      expect([named, reachable]).toEqual([named, []]);
    }
  });

  it('finds the moves the exemptions are gated on, so an empty gate is not mistaken for a closed one', () => {
    for (const [named, {by}] of Object.entries(CANNOT_BE_REACHED)) {
      expect([named, by().length > 0]).toEqual([named, true]);
    }
  });
});
