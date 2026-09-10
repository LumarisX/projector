import {Generations} from '@pkmn/data';
import {Dex} from '@pkmn/dex';
import type {Generation, ID} from '@pkmn/data';
import {ABILITIES} from './abilities';
import {CONDITIONS} from './conditions';
import {HOOKS, declaredHooks, participation, type Table} from './hooks';
import {ITEMS} from './items';

const generations = new Generations(Dex);

const anyGeneration = (read: (gen: Generation, id: string) => unknown) => (id: string) => {
  for (const gen of generations) if (read(gen, id) !== undefined) return true;
  return false;
};

const tables: readonly {readonly kind: string; readonly table: Table; readonly known: (id: string) => boolean}[] = [
  {kind: 'ability', table: ABILITIES, known: anyGeneration((gen, id) => gen.abilities.get(id))},
  {kind: 'item', table: ITEMS, known: anyGeneration((gen, id) => gen.items.get(id))},
  {kind: 'condition', table: CONDITIONS, known: anyGeneration((gen, id) => gen.conditions.get(id))},
];

describe('the support tables say what they mean', () => {
  it('names only things some generation actually has', () => {
    const unknown = tables.flatMap(({kind, table, known}) =>
      Object.keys(table)
        .filter(id => !known(id))
        .map(id => `${kind} "${id}"`)
    );
    expect(unknown).toEqual([]);
  });

  it('declares no handler for a hook it has not reviewed', () => {
    const undeclared = tables.flatMap(({kind, table}) =>
      Object.entries(table)
        .filter(([, entry]) => declaredHooks(entry).some(hook => !entry.reviewed.includes(hook)))
        .map(([id]) => `${kind} "${id}"`)
    );
    expect(undeclared).toEqual([]);
  });

  it('reviews every entry for every hook that exists', () => {
    const missing = tables.flatMap(({kind, table}) =>
      Object.entries(table)
        .filter(([, entry]) => HOOKS.some(hook => !entry.reviewed.includes(hook)))
        .map(([id]) => `${kind} "${id}"`)
    );
    expect(missing).toEqual([]);
  });

  it('refuses anything it has not been shown rather than treating it as inert', () => {
    expect(() => participation(ABILITIES, 'ability', 'protosynthesis' as ID, 'speed')).toThrow(/not supported/);
    expect(() => participation(ITEMS, 'item', 'laggingtail' as ID, 'speed')).toThrow(/not supported/);
    expect(() => participation(CONDITIONS, 'volatile', 'unburden' as ID, 'speed')).toThrow(/not supported/);
  });

  it('refuses an entry that exists but has not been reviewed for the hook asked about', () => {
    const half: Table = {slowstart: {reviewed: ['priority']}};
    expect(() => participation(half, 'ability', 'slowstart' as ID, 'speed')).toThrow(/has not been reviewed for speed/);
    expect(participation(half, 'ability', 'slowstart' as ID, 'priority').reviewed).toEqual(['priority']);
  });

  it('holds enough entries to be worth asserting over', () => {
    expect(Object.keys(ABILITIES).length).toBeGreaterThan(30);
    expect(Object.keys(ITEMS).length).toBeGreaterThan(20);
    expect(Object.keys(CONDITIONS).length).toBeGreaterThan(30);
  });
});
