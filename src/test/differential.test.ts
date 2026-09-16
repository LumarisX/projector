import {resolve} from '../spec';
import {support} from '../probability';
import {projectTurn} from '../turn';
import {snapshotOf, turnDifference} from './comparison';
import {SCENARIOS, without, type Coverage} from './scenarios';
import {TABLES} from './census';
import {stableStringify} from './oracle';

const TIMEOUT = 120_000;

type Spec = Parameters<typeof turnDifference>[0];

function redacted(snapshot: ReturnType<typeof snapshotOf>, kind: string, id: string): object {
  const blind = JSON.parse(stableStringify(snapshot)) as {[key: string]: unknown};
  const walk = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.filter(entry => !named(entry, id)).map(walk);
    if (value === null || typeof value !== 'object') return value;
    const held = value as {[key: string]: unknown};
    const copy: {[key: string]: unknown} = {};
    for (const [name, entry] of Object.entries(held)) {
      if (kind === 'ability' && name === 'ability') continue;
      if (kind === 'item' && (name === 'item' || name === 'lastItem')) continue;
      if (kind === 'condition' && named(entry, id)) continue;
      copy[name] = walk(entry);
    }
    return copy;
  };
  return walk(blind) as object;
}

function named(value: unknown, id: string): boolean {
  return value !== null && typeof value === 'object' && (value as {id?: unknown}).id === id;
}

function outcomes(spec: Spec, kind: string, id: string): string {
  return support(projectTurn(resolve(spec)))
    .map(entry => `${JSON.stringify(redacted(snapshotOf(entry.value), kind, id))}@${entry.probability.numerator}/${entry.probability.denominator}`)
    .sort()
    .join('\n');
}

function reached(run: () => string): string {
  try {
    return run();
  } catch (error) {
    return `refused: ${(error as Error).message}`;
  }
}

function refusal(run: () => unknown): string | null {
  try {
    run();
    return null;
  } catch (error) {
    return (error as Error).message;
  }
}

describe('every supported mechanic has a scenario', () => {
  for (const {kind} of TABLES) {
    it(`covers every ${kind} in the table`, () => {
      const covered = SCENARIOS[kind] ?? {};
      const missing = TABLES.find(table => table.kind === kind)!;
      const uncovered = Object.keys(missing.table)
        .filter(id => covered[id] === undefined)
        .sort();
      expect(uncovered).toEqual([]);
    });

    it(`names no ${kind} the table does not hold`, () => {
      const table = TABLES.find(entry => entry.kind === kind)!.table;
      const stray = Object.keys(SCENARIOS[kind] ?? {})
        .filter(id => table[id] === undefined)
        .sort();
      expect(stray).toEqual([]);
    });
  }
});

for (const {kind} of TABLES) {
  const covered = SCENARIOS[kind];
  if (covered === undefined) continue;

  describe(`each supported ${kind} against the sim`, () => {
    for (const [id, coverage] of Object.entries(covered)) {
      const {spec, mod, inert, refuses, mismatch, awaits}: Coverage = coverage;

      if (spec === undefined) {
        it(`has no scenario that can isolate ${id} yet — ${awaits}`, () => {
          expect(awaits).toEqual(expect.any(String));
        });
        continue;
      }

      if (refuses !== undefined) {
        it(
          `refuses to answer with ${id} in the battle — ${refuses}`,
          () => {
            expect(refusal(() => turnDifference(spec, mod)) ?? 'answered').toMatch(new RegExp(refuses));
          },
          TIMEOUT
        );
        continue;
      }

      it(
        mismatch === undefined
          ? `matches the sim with ${id} in the battle`
          : `still differs from the sim over "${mismatch}", with ${id} in the battle`,
        () => {
          const apart = turnDifference(spec, mod);
          if (mismatch === undefined) expect(apart).toBeNull();
          else expect(apart ?? 'matched').toMatch(new RegExp(mismatch));
        },
        TIMEOUT
      );

      it(
        inert === undefined ? `changes the projection with ${id} in the battle` : `leaves the projection alone — ${inert}`,
        () => {
          const withIt = reached(() => outcomes(spec, kind, id));
          const withoutIt = reached(() => outcomes(without(spec, kind, id), kind, id));
          expect(withIt === withoutIt ? 'unchanged' : 'changed').toBe(inert === undefined ? 'changed' : 'unchanged');
        },
        TIMEOUT
      );
    }
  });
}
