import {existsSync, readFileSync} from 'fs';
import {join} from 'path';
import {Generations} from '@pkmn/data';
import type {Generation, ID} from '@pkmn/data';
import {ABILITIES} from './abilities';
import {CONDITIONS} from './conditions';
import {declaredHooks} from './fields';
import {participation, type Table} from './hooks';
import {ITEMS} from './items';
import {generations as built} from '../test/dex';

const OUTSIDE_THE_GAMES: readonly (string | null | undefined)[] = ['Future', 'CAP'];

const generations = built(data =>
  (data.kind === 'Ability' && data.id === 'noability') || OUTSIDE_THE_GAMES.includes((data as {readonly isNonstandard?: string | null}).isNonstandard)
    ? true
    : Generations.DEFAULT_EXISTS(data)
);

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

  it('declares no handler for a hook it has marked unreviewed', () => {
    const undeclared = tables.flatMap(({kind, table}) =>
      Object.entries(table)
        .filter(([, entry]) => declaredHooks(entry).some(hook => entry.unreviewed?.includes(hook) ?? false))
        .map(([id]) => `${kind} "${id}"`)
    );
    expect(undeclared).toEqual([]);
  });

  it('names, for every entry governed elsewhere, a file that really reads it', () => {
    const unread = tables.flatMap(({kind, table}) =>
      Object.entries(table)
        .filter(([, entry]) => entry.governedBy !== undefined)
        .filter(([id, entry]) => {
          const source = join(__dirname, '..', `${entry.governedBy}.ts`);
          return !existsSync(source) || !readFileSync(source, 'utf8').includes(`'${id}'`);
        })
        .map(([id, entry]) => `${kind} "${id}" in ${entry.governedBy}`)
    );
    expect(unread).toEqual([]);
  });

  it('marks an entry governed elsewhere or awaiting later work only when it declares no hook of its own', () => {
    const mixed = tables.flatMap(({kind, table}) =>
      Object.entries(table)
        .filter(([, entry]) => (entry.governedBy !== undefined || entry.awaits !== undefined) && declaredHooks(entry).length > 0)
        .map(([id]) => `${kind} "${id}"`)
    );
    expect(mixed).toEqual([]);
  });

  it('tells apart the three kinds of quiet entry', () => {
    expect(ABILITIES['frisk']).toEqual({});
    expect(CONDITIONS['magicroom']?.governedBy).toBe('mechanics/scope');
    expect(ABILITIES['teraformzero']?.awaits).toBe('Stellar Tera');
  });

  it('keeps past a holder leaving only state the entry tracks', () => {
    const untracked = tables.flatMap(({kind, table}) =>
      Object.entries(table).flatMap(([id, entry]) => (entry.outlasting ?? []).filter(key => !(key in (entry.tracks ?? {}))).map(key => `${kind} "${id}" ${key}`))
    );
    expect(untracked).toEqual([]);
    expect(ABILITIES['battlebond']?.outlasting).toEqual(['bondTriggered']);
  });

  it('refuses anything it has not been shown rather than treating it as inert', () => {
    expect(() => participation(ABILITIES, 'ability', 'unmodelledtrait' as ID, 'speed')).toThrow(/not supported/);
    expect(() => participation(ITEMS, 'item', 'ironball' as ID, 'speed')).toThrow(/not supported/);
    expect(() => participation(CONDITIONS, 'volatile', 'embargo' as ID, 'speed')).toThrow(/not supported/);
  });

  it('refuses an entry that exists but has not been reviewed for the hook asked about', () => {
    const half: Table = {slowstart: {unreviewed: ['speed']}};
    expect(() => participation(half, 'ability', 'slowstart' as ID, 'speed')).toThrow(/has not been reviewed for speed/);
    expect(participation(half, 'ability', 'slowstart' as ID, 'priority').unreviewed).toEqual(['speed']);
  });

  it('holds enough entries to be worth asserting over', () => {
    expect(Object.keys(ABILITIES).length).toBeGreaterThan(30);
    expect(Object.keys(ITEMS).length).toBeGreaterThan(20);
    expect(Object.keys(CONDITIONS).length).toBeGreaterThan(30);
  });
});
