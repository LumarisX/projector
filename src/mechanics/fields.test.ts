import {readdirSync, readFileSync} from 'fs';
import {join} from 'path';
import {CONSULTED} from './consult';
import {FIELDS, declaredHooks} from './fields';
import {HOOKS} from './hooks';

const TURN = join(__dirname, '..', 'turn');

const WHOLE_ENTRY_READERS: readonly string[] = ['restart.ts'];

function widening(file: string): readonly string[] {
  return readFileSync(join(TURN, file), 'utf8')
    .split('\n')
    .filter(line => !line.startsWith('import') && /\bParticipation\b/.test(line));
}

describe('every field of a table entry says which hooks read it', () => {
  it('derives what an entry declares from the fields it sets', () => {
    expect(declaredHooks({infiltrates: true})).toEqual(['damage', 'type', 'status']);
    expect(declaredHooks({damageOrder: 5})).toEqual([]);
    expect(declaredHooks({damageOrder: 5, basePower: () => null})).toEqual(['damage']);
  });

  it('names only hooks a step consults', () => {
    const stray = Object.entries(FIELDS).flatMap(([name, field]) =>
      [...field.hooks, ...('read' in field ? field.read : [])].filter(hook => !HOOKS.includes(hook) || CONSULTED[hook].length === 0).map(hook => `${name} ${hook}`)
    );
    expect(stray).toEqual([]);
  });

  it('keeps every step on the narrowed entry its hook hands it, so a field read under the wrong hook does not compile', () => {
    const steps = readdirSync(TURN).filter(file => file.endsWith('.ts') && !file.endsWith('.test.ts') && !WHOLE_ENTRY_READERS.includes(file));
    expect(steps.length).toBeGreaterThan(40);
    expect(steps.flatMap(file => widening(file).map(line => `${file}: ${line.trim()}`))).toEqual([]);
  });
});
