import {SIGNATURES, TABLES, entryFor, participatesIn} from '../test/census';
import {HOOKS, declaredHooks, type Hook} from './hooks';

function inertButShouldNotBe(hook: Hook): readonly string[] {
  const signature = SIGNATURES[hook];
  const offenders: string[] = [];
  for (const {kind, table} of TABLES) {
    for (const [id, participation] of Object.entries(table)) {
      if (declaredHooks(participation).includes(hook)) continue;
      if (participation.unreviewed?.includes(hook) ?? false) continue;
      const entry = entryFor(kind, id);
      if (entry !== undefined && participatesIn(entry, signature)) offenders.push(`${kind} "${id}"`);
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
});
