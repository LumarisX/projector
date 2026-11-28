import {BORNE, CONSULTED, type Site} from './consult';
import {CONDITIONS} from './conditions';
import {declaredHooks} from './fields';
import {HOOKS, type Hook, type Participation} from './hooks';
import {TABLES, sitesOf} from '../test/census';

type Reach = (hook: Hook) => readonly Site[];

function consultedAt(hook: Hook): readonly Site[] {
  return CONSULTED[hook].flatMap(consultation => consultation.sites);
}

function stranded(label: string, sites: readonly Site[], entry: Participation, reach: Reach = consultedAt): readonly string[] {
  const found: string[] = [];
  for (const hook of declaredHooks(entry)) {
    if (sites.some(site => reach(hook).includes(site))) continue;
    found.push(`${label} for ${hook}`);
  }
  return found;
}

function strandedEverywhere(reach: Reach = consultedAt): readonly string[] {
  const found: string[] = [];
  for (const {kind, table} of TABLES) {
    for (const [id, entry] of Object.entries(table)) {
      found.push(...stranded(`${kind} "${id}"`, sitesOf(kind, id), entry, reach));
    }
  }
  return found.sort();
}

describe('nothing declares a hook no step consults', () => {
  it('knows where every condition in the table can sit', () => {
    const unplaced = Object.keys(CONDITIONS)
      .filter(id => sitesOf('condition', id).length === 0)
      .sort();
    expect(unplaced).toEqual([]);
  });

  it('places a condition at the site the engine actually sets it from', () => {
    expect(sitesOf('condition', 'brn')).toEqual(['status']);
    expect(sitesOf('condition', 'reflect')).toEqual(['side condition']);
    expect(sitesOf('condition', 'confusion')).toEqual(['volatile']);
    expect(sitesOf('condition', 'flashfire')).toEqual(['volatile']);
    expect(sitesOf('condition', 'sunnyday')).toEqual(['weather']);
    expect(sitesOf('condition', 'grassyterrain')).toEqual(['terrain']);
    expect(sitesOf('condition', 'trickroom')).toEqual(['field condition']);
    expect(sitesOf('ability', 'roughskin')).toEqual(['ability']);
    expect(sitesOf('item', 'leftovers')).toEqual(['item']);
  });

  it('has no handler at a site its hook never reaches', () => {
    expect(strandedEverywhere()).toEqual([]);
  });

  it('reports a handler a step could never reach, so a clean sweep is not a silent one', () => {
    expect(stranded('side condition "tailwind"', ['side condition'], {declares: () => null})).toEqual(['side condition "tailwind" for hits']);
    expect(stranded('side condition "tailwind"', ['side condition'], {backlash: () => null})).toEqual(['side condition "tailwind" for self']);
    expect(stranded('ability "roughskin"', ['ability'], {declares: () => null})).toEqual([]);
  });

  it('reports what the tables already hold when a declaration narrows, not only what a fake entry holds', () => {
    const borneOnly: Reach = hook => (hook === 'residual' ? BORNE : consultedAt(hook));
    expect(strandedEverywhere(borneOnly)).toContain('condition "sunnyday" for residual');
  });

  it('consults somewhere for every hook, so the declaration cannot strand a hook wholesale', () => {
    for (const hook of HOOKS) expect([hook, consultedAt(hook).length > 0]).toEqual([hook, true]);
  });
});
