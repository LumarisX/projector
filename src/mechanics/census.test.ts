import {SIGNATURES, TABLES, entryFor, onlyLogs, participatesIn, sitesOf} from '../test/census';
import {gen} from '../test/dex';
import {CONSULTED} from './consult';
import {HOOKS, declaredHooks, type Hook} from './hooks';
import {ITEMS} from './items';
import {resolve} from '../spec';
import {participant} from '../state';
import {executeMove} from '../turn';

const ATTACKER = participant(0, 0);

const CANNOT_BE_REACHED: {readonly [entry: string]: {readonly hook: Hook; readonly by: () => readonly string[]}} = {};

function readsAbility(kind: string, id: string, ability: string): boolean {
  const entry = entryFor(kind, id) as {readonly [name: string]: unknown} | undefined;
  return Object.values(entry ?? {}).some(handler => typeof handler === 'function' && String(handler).includes(`'${ability}'`));
}

const READ_BY_ITEMS: {readonly [entry: string]: {readonly ability: string; readonly hooks: readonly Hook[]}} = {
  'ability "gluttony"': {ability: 'gluttony', hooks: ['hit', 'residual', 'self']},
};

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
  const reached = CONSULTED[hook].flatMap(consultation => consultation.sites);
  const offenders: string[] = [];
  for (const {kind, table} of TABLES) {
    for (const [id, participation] of Object.entries(table)) {
      if (declaredHooks(participation).includes(hook)) continue;
      if (participation.unreviewed?.includes(hook) ?? false) continue;
      if (!sitesOf(kind, id).some(site => reached.includes(site))) continue;
      const entry = entryFor(kind, id);
      const named = `${kind} "${id}"`;
      if (CANNOT_BE_REACHED[named]?.hook === hook) continue;
      if (READ_BY_ITEMS[named]?.hooks.includes(hook) ?? false) continue;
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
    expect(participatesIn(entryFor('ability', 'sandstream')!, SIGNATURES.start)).toBe(true);
  });

  it('does not mistake an unrelated handler of the same name for participation', () => {
    expect(participatesIn(entryFor('ability', 'sheerforce')!, SIGNATURES.hits)).toBe(false);
  });

  it('does not mistake a handler that only writes to the log for one that changes the battle', () => {
    expect(participatesIn(entryFor('ability', 'pressure')!, SIGNATURES.start)).toBe(false);
    expect(participatesIn(entryFor('ability', 'moldbreaker')!, SIGNATURES.start)).toBe(false);
    expect(participatesIn(entryFor('ability', 'owntempo')!, SIGNATURES.hit)).toBe(false);
  });

  it('reads a handler as only logging when nothing but a guarded log line is left', () => {
    const owntempo = entryFor('ability', 'owntempo') as {readonly [name: string]: unknown};
    const oblivious = entryFor('ability', 'oblivious') as {readonly [name: string]: unknown};
    expect(onlyLogs(owntempo['onHit'])).toBe(true);
    expect(onlyLogs(owntempo['onTryAddVolatile'])).toBe(false);
    expect(onlyLogs(oblivious['onTryHit'])).toBe(false);
    expect(onlyLogs((entryFor('ability', 'flashfire') as {readonly [name: string]: unknown})['onEnd'])).toBe(false);
  });

  it('skips an entry only at a site its hook is never consulted from', () => {
    expect(participatesIn(entryFor('condition', 'confusion')!, SIGNATURES.start)).toBe(true);
    expect(sitesOf('condition', 'confusion').some(site => CONSULTED.start.some(consultation => consultation.sites.includes(site)))).toBe(false);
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

  it('exempts an ability whose flag only items read only while no supported item reads it', () => {
    for (const [named, {ability}] of Object.entries(READ_BY_ITEMS)) {
      const readers = Object.keys(ITEMS).filter(id => readsAbility('item', id, ability));
      expect([named, readers]).toEqual([named, []]);
    }
  });

  it('finds the items that read such a flag, so a gate that never opens is not mistaken for one that is shut', () => {
    expect(readsAbility('item', 'figyberry', 'gluttony')).toBe(true);
    expect(readsAbility('item', 'sitrusberry', 'gluttony')).toBe(false);
  });

  it('finds the moves the exemptions are gated on, so an empty gate is not mistaken for a closed one', () => {
    for (const [named, {by}] of Object.entries(CANNOT_BE_REACHED)) {
      expect([named, by().length > 0]).toEqual([named, true]);
    }
  });
});
