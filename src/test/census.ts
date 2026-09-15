import {Dex as SimDex} from '@pkmn/sim';
import {ABILITIES} from '../mechanics/abilities';
import {CONDITIONS} from '../mechanics/conditions';
import {type Hook, type Table} from '../mechanics/hooks';
import {ITEMS} from '../mechanics/items';

const sim = SimDex.forGen(9);

export type Signature = {
  readonly names: readonly string[];
  readonly reads?: RegExp;
};

export const SIGNATURES: {readonly [K in Hook]: readonly Signature[]} = {
  speed: [{names: ['onModifySpe', 'onAnyModifySpe']}],
  priority: [{names: ['onModifyPriority', 'onFractionalPriority', 'onAnyModifyPriority']}],
  prevent: [{names: ['onBeforeMove', 'onAnyBeforeMove', 'onFoeBeforeMove', 'onDisableMove', 'onAnyDisableMove', 'onFoeDisableMove']}],
  pp: [{names: ['onDeductPP', 'onAnyDeductPP', 'onSourceDeductPP', 'onFoeDeductPP']}],
  accuracy: [
    {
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
  ],
  hits: [{names: ['onModifyMove', 'onPrepareHit'], reads: /multihit|multiaccuracy/}],
  crit: [
    {names: ['onModifyCritRatio', 'onSourceModifyCritRatio', 'onAnyModifyCritRatio', 'onCriticalHit', 'onSourceCriticalHit', 'onAnyCriticalHit']},
  ],
  damage: [
    {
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
  ],
  hit: [{names: ['onDamage', 'onAnyDamage', 'onSourceDamage']}],
  status: [
    {
      names: [
        'onSetStatus',
        'onTrySetStatus',
        'onAnySetStatus',
        'onAnyTrySetStatus',
        'onFoeTrySetStatus',
        'onSourceTrySetStatus',
        'onModifySecondaries',
        'onImmunity',
      ],
      reads: /status|'brn'|'par'|'psn'|'tox'|'slp'|'frz'/,
    },
  ],
  damagingHit: [{names: ['onDamagingHit', 'onSourceDamagingHit', 'onAnyDamagingHit']}],
  residual: [
    {names: ['onResidual', 'onFieldResidual', 'onSideResidual', 'onAnyResidual']},
    {names: ['onDamage', 'onAnyDamage', 'onSourceDamage', 'onTryHeal', 'onSourceTryHeal', 'onAnyTryHeal']},
    {names: ['onImmunity'], reads: /'sandstorm'|'hail'|'snowscape'/},
  ],
  self: [
    {
      names: [
        'onDamage',
        'onAnyDamage',
        'onSourceDamage',
        'onTryHeal',
        'onSourceTryHeal',
        'onAnyTryHeal',
        'onAfterMoveSecondarySelf',
        'onAnyAfterMoveSecondarySelf',
      ],
    },
  ],
};

export const TABLES: readonly {readonly kind: string; readonly table: Table}[] = [
  {kind: 'ability', table: ABILITIES},
  {kind: 'item', table: ITEMS},
  {kind: 'condition', table: CONDITIONS},
];

export function entryFor(kind: string, id: string): object | undefined {
  const found = kind === 'ability' ? sim.abilities.get(id) : kind === 'item' ? sim.items.get(id) : sim.conditions.get(id);
  return found.exists ? (found as unknown as object) : undefined;
}

function matches(entry: object, signature: Signature): boolean {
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

export function participatesIn(entry: object, signatures: readonly Signature[]): boolean {
  return signatures.some(signature => matches(entry, signature));
}

export function hooksClaimedBy(entry: object): readonly Hook[] {
  const claimed: Hook[] = [];
  for (const [hook, signatures] of Object.entries(SIGNATURES) as readonly (readonly [Hook, readonly Signature[]])[]) {
    if (participatesIn(entry, signatures)) claimed.push(hook);
  }
  return claimed;
}

export type Gap = {
  readonly id: string;
  readonly name: string;
  readonly hooks: readonly Hook[];
};

export function unsupportedAbilities(): readonly Gap[] {
  const gaps: Gap[] = [];
  for (const ability of sim.abilities.all()) {
    if (ABILITIES[ability.id] !== undefined) continue;
    gaps.push({id: ability.id, name: ability.name, hooks: hooksClaimedBy(ability as unknown as object)});
  }
  return gaps.sort((a, b) => b.hooks.length - a.hooks.length || a.id.localeCompare(b.id));
}
