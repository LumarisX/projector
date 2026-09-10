import {Dex as SimDex} from '@pkmn/sim';
import {ABILITIES} from './abilities';
import {CONDITIONS} from './conditions';
import {HOOKS, declaredHooks, type Hook, type Table} from './hooks';
import {ITEMS} from './items';

const sim = SimDex.forGen(9);

type Signature = {
  readonly names: readonly string[];
  readonly reads?: RegExp;
};

const SIGNATURES: {readonly [K in Hook]: Signature} = {
  speed: {names: ['onModifySpe', 'onAnyModifySpe']},
  priority: {names: ['onModifyPriority', 'onFractionalPriority', 'onAnyModifyPriority']},
  accuracy: {
    names: [
      'onModifyAccuracy',
      'onSourceModifyAccuracy',
      'onAnyModifyAccuracy',
      'onAccuracy',
      'onSourceAccuracy',
      'onAnyAccuracy',
      'onModifyBoost',
      'onAnyModifyBoost',
    ],
  },
  hits: {names: ['onModifyMove', 'onPrepareHit'], reads: /multihit|multiaccuracy/},
  crit: {
    names: ['onModifyCritRatio', 'onSourceModifyCritRatio', 'onAnyModifyCritRatio', 'onCriticalHit', 'onSourceCriticalHit', 'onAnyCriticalHit'],
  },
  damage: {
    names: [
      'onBasePower',
      'onAllyBasePower',
      'onFoeBasePower',
      'onAnyBasePower',
      'onSourceBasePower',
      'onModifyAtk',
      'onModifySpA',
      'onModifyDef',
      'onModifySpD',
      'onAllyModifyAtk',
      'onAllyModifySpA',
      'onAllyModifyDef',
      'onAllyModifySpD',
      'onFoeModifyAtk',
      'onFoeModifySpA',
      'onFoeModifyDef',
      'onFoeModifySpD',
      'onAnyModifyAtk',
      'onAnyModifySpA',
      'onAnyModifyDef',
      'onAnyModifySpD',
      'onSourceModifyAtk',
      'onSourceModifySpA',
      'onSourceModifyDef',
      'onSourceModifySpD',
      'onModifyDamage',
      'onSourceModifyDamage',
      'onAnyModifyDamage',
      'onWeatherModifyDamage',
      'onSourceWeatherModifyDamage',
      'onAnyWeatherModifyDamage',
      'onModifySTAB',
      'onEffectiveness',
      'onSourceEffectiveness',
      'onAnyEffectiveness',
      'onModifyBoost',
      'onAnyModifyBoost',
    ],
  },
  hit: {names: ['onDamage', 'onAnyDamage', 'onSourceDamage']},
};

function entryFor(kind: string, id: string): object | undefined {
  const found = kind === 'ability' ? sim.abilities.get(id) : kind === 'item' ? sim.items.get(id) : sim.conditions.get(id);
  return found.exists ? (found as unknown as object) : undefined;
}

function participatesIn(entry: object, signature: Signature): boolean {
  const holder = entry as {readonly [key: string]: unknown};
  for (const name of signature.names) {
    const handler = holder[name];
    if (handler === undefined) continue;
    if (signature.reads === undefined) return true;
    if (typeof handler !== 'function') return true;
    if (signature.reads.test(String(handler))) return true;
  }
  return false;
}

const tables: readonly {readonly kind: string; readonly table: Table}[] = [
  {kind: 'ability', table: ABILITIES},
  {kind: 'item', table: ITEMS},
  {kind: 'condition', table: CONDITIONS},
];

function inertButShouldNotBe(hook: Hook): readonly string[] {
  const signature = SIGNATURES[hook];
  const offenders: string[] = [];
  for (const {kind, table} of tables) {
    for (const [id, participation] of Object.entries(table)) {
      if (declaredHooks(participation).includes(hook)) continue;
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
