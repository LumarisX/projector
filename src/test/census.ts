import {toID} from '@pkmn/data';
import {Dex as SimDex, type ModdedDex} from '@pkmn/sim';
import type {Site} from '../mechanics/consult';
import {type Hook, type Table} from '../mechanics/hooks';
import {mechanicsOf, type LayerName} from '../spec/mechanics';
import {CHAMPIONS_MOD} from './champions';

export type Stack = {
  readonly name: string;
  readonly layers: readonly LayerName[];
  readonly sim: ModdedDex;
};

export const GEN9_STACK: Stack = {name: 'gen 9', layers: ['gen9'], sim: SimDex.forGen(9)};

export const STACKS: readonly Stack[] = [GEN9_STACK, {name: 'Champions', layers: ['gen9', 'champions'], sim: SimDex.mod(CHAMPIONS_MOD)}];

export type Signature = {
  readonly names: readonly string[];
  readonly reads?: RegExp;
};

export const SIGNATURES: {readonly [K in Hook]: readonly Signature[]} = {
  speed: [{names: ['onModifySpe', 'onAnyModifySpe']}],
  priority: [{names: ['onModifyPriority', 'onFractionalPriority', 'onAnyModifyPriority']}],
  prevent: [
    {names: ['onBeforeMove', 'onAnyBeforeMove', 'onFoeBeforeMove', 'onDisableMove', 'onAnyDisableMove', 'onFoeDisableMove', 'onFoeTryMove', 'onFlinch']},
  ],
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
    {names: ['onPrepareHit', 'onModifyMove', 'onSourceModifyMove'], reads: /setType|addType|infiltrates|move\.type\s*=/},
    {names: ['onHitProtect']},
    {names: ['onModifyMove'], reads: /flags\['protect'\]/},
  ],
  hit: [
    {names: ['onDamage', 'onAnyDamage', 'onSourceDamage']},
    {names: ['onTryHit', 'onSourceTryHit', 'onAnyTryHit', 'onTryPrimaryHit', 'onSourceTryPrimaryHit', 'onHit', 'onSourceHit']},
  ],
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
    {names: ['onAfterSetStatus', 'onAnyAfterSetStatus', 'onSourceAfterSetStatus']},
    {names: ['onTryAddVolatile', 'onAnyTryAddVolatile', 'onFoeTryAddVolatile', 'onSourceTryAddVolatile']},
    {names: ['onModifyMove', 'onAnyModifyMove', 'onSourceModifyMove'], reads: /secondar/},
    {names: ['onModifySecondaries']},
  ],
  damagingHit: [{names: ['onDamagingHit', 'onSourceDamagingHit', 'onAnyDamagingHit']}, {names: ['onAfterMoveSecondary'], reads: /takeItem|setItem/}],
  boost: [
    {
      names: [
        'onTryBoost',
        'onAllyTryBoost',
        'onFoeTryBoost',
        'onSourceTryBoost',
        'onAnyTryBoost',
        'onChangeBoost',
        'onAnyChangeBoost',
        'onAfterBoost',
        'onAnyAfterBoost',
        'onFoeAfterBoost',
        'onAfterEachBoost',
        'onAnyAfterEachBoost',
      ],
    },
  ],
  update: [{names: ['onUpdate', 'onAnyUpdate', 'onTryEatItem', 'onFoeTryEatItem', 'onEatItem', 'onAnyEatItem']}],
  immunity: [
    {names: ['onModifyMove', 'onAnyModifyMove', 'onSourceModifyMove'], reads: /ignoreImmunity/},
    {names: ['onNegateImmunity', 'onAnyNegateImmunity', 'onSourceNegateImmunity']},
  ],
  redirect: [{names: ['onRedirectTarget', 'onFoeRedirectTarget', 'onAnyRedirectTarget', 'onAllyRedirectTarget', 'onSourceRedirectTarget']}],
  allied: [{names: ['onAnyModifyAccuracy', 'onAnyModifyDamage', 'onAllySetStatus', 'onAllyBasePower', 'onAllyTryAddVolatile', 'onAllyTryBoost', 'onAllyAfterUseItem']}],
  copy: [{names: ['onFoeAfterBoost', 'onAnyAfterBoost', 'onAllyAfterBoost']}],
  inherit: [{names: ['onAllyFaint', 'onAnyFaint', 'onFoeFaint']}],
  type: [{names: ['onModifyType', 'onAnyModifyType', 'onSourceModifyType']}],
  breaks: [{names: ['onModifyMove', 'onAnyModifyMove', 'onSourceModifyMove'], reads: /ignoreAbility/}],
  start: [{names: ['onStart', 'onSideConditionStart']}],
  end: [{names: ['onEnd']}],
  leave: [{names: ['onSwitchOut']}],
  enter: [{names: ['onSwitchIn', 'onAnySwitchIn']}],
  trap: [{names: ['onTrapPokemon', 'onFoeTrapPokemon', 'onMaybeTrapPokemon', 'onFoeMaybeTrapPokemon']}],
  drag: [{names: ['onDragOut']}],
  weight: [{names: ['onModifyWeight']}],
  take: [{names: ['onTakeItem'], reads: /activeMove/}],
  residual: [
    {names: ['onResidual', 'onFieldResidual', 'onSideResidual', 'onAnyResidual', 'onWeather']},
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
    {names: ['onSourceAfterFaint']},
    {names: ['onAfterMove', 'onMoveAborted']},
  ],
};

export type Tabled = {readonly kind: string; readonly table: Table};

export function tablesIn(stack: Stack): readonly Tabled[] {
  const {tables} = mechanicsOf(stack.layers);
  return [
    {kind: 'ability', table: tables.abilities},
    {kind: 'item', table: tables.items},
    {kind: 'condition', table: tables.conditions},
  ];
}

export const TABLES: readonly Tabled[] = tablesIn(GEN9_STACK);

export function entryFor(kind: string, id: string, stack: Stack = GEN9_STACK): object | undefined {
  const {sim} = stack;
  const found = kind === 'ability' ? sim.abilities.get(id) : kind === 'item' ? sim.items.get(id) : sim.conditions.get(id);
  return found.exists ? (found as unknown as object) : undefined;
}

export function onlyLogs(handler: unknown): boolean {
  if (typeof handler !== 'function') return false;
  const body = String(handler)
    .replace(/^[^{]*\{/, '')
    .replace(/\}\s*$/, '');
  const left = body
    .replace(/this\.add\([^;]*\);/g, '')
    .replace(/if\s*\([^;{]*\)\s*return;/g, '')
    .replace(/if\s*\([^{]*\)\s*\{/g, '')
    .replace(/for\s*\([^{]*\)\s*\{/g, '')
    .replace(/[\s{}]/g, '');
  return left === '';
}

function matches(entry: object, signature: Signature): boolean {
  const holder = entry as {readonly [key: string]: unknown};
  for (const name of signature.names) {
    const handler = holder[name];
    if (handler === undefined || onlyLogs(handler)) continue;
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

const SET_BY: readonly (readonly [field: string, site: Site])[] = [
  ['status', 'status'],
  ['volatileStatus', 'volatile'],
  ['sideCondition', 'side condition'],
  ['weather', 'weather'],
  ['terrain', 'terrain'],
  ['pseudoWeather', 'field condition'],
];

const BY_EFFECT_TYPE: {readonly [effectType: string]: Site} = {Status: 'status', Weather: 'weather', Terrain: 'terrain'};

function place(found: Map<string, Set<Site>>, holder: unknown): void {
  if (holder === null || typeof holder !== 'object') return;
  const fields = holder as {readonly [key: string]: unknown};
  for (const [field, site] of SET_BY) {
    const declared = fields[field];
    if (typeof declared !== 'string') continue;
    const sites = found.get(toID(declared)) ?? new Set<Site>();
    sites.add(site);
    found.set(toID(declared), sites);
  }
  place(found, fields['self']);
  place(found, fields['condition']);
  place(found, fields['secondary']);
  const secondaries = fields['secondaries'];
  if (Array.isArray(secondaries)) for (const secondary of secondaries) place(found, secondary);
}

const ADDS_VOLATILE = /addVolatile\(['"](\w+)['"]/g;

function placeAdded(found: Map<string, Set<Site>>, holder: object): void {
  for (const handler of Object.values(holder)) {
    if (typeof handler !== 'function') continue;
    for (const [, id] of String(handler).matchAll(ADDS_VOLATILE)) {
      const sites = found.get(toID(id)) ?? new Set<Site>();
      sites.add('volatile');
      found.set(toID(id), sites);
    }
  }
}

const PLACED = new Map<ModdedDex, Map<string, Set<Site>>>();

function placements(sim: ModdedDex): Map<string, Set<Site>> {
  const placed = PLACED.get(sim);
  if (placed !== undefined) return placed;
  const found = new Map<string, Set<Site>>();
  for (const move of sim.moves.all()) {
    place(found, move);
    placeAdded(found, move);
  }
  for (const ability of sim.abilities.all()) {
    place(found, ability);
    placeAdded(found, ability);
  }
  for (const item of sim.items.all()) {
    place(found, item);
    placeAdded(found, item);
  }
  PLACED.set(sim, found);
  return found;
}

export function sitesOf(kind: string, id: string, stack: Stack = GEN9_STACK): readonly Site[] {
  if (kind === 'ability') return ['ability'];
  if (kind === 'item') return ['item'];
  const found = new Set<Site>(placements(stack.sim).get(id) ?? []);
  const condition = stack.sim.conditions.get(id);
  const typed = condition.exists ? BY_EFFECT_TYPE[String((condition as unknown as {readonly effectType?: unknown}).effectType ?? '')] : undefined;
  if (typed !== undefined) found.add(typed);
  return [...found];
}

export type Gap = {
  readonly id: string;
  readonly name: string;
  readonly hooks: readonly Hook[];
};

export function unsupportedAbilities(stack: Stack = GEN9_STACK): readonly Gap[] {
  const gaps: Gap[] = [];
  const {abilities} = mechanicsOf(stack.layers).tables;
  for (const ability of stack.sim.abilities.all()) {
    if (abilities[ability.id] !== undefined) continue;
    gaps.push({id: ability.id, name: ability.name, hooks: hooksClaimedBy(ability as unknown as object)});
  }
  return gaps.sort((a, b) => b.hooks.length - a.hooks.length || a.id.localeCompare(b.id));
}

export type Reservation = {
  readonly kind: string;
  readonly id: string;
  readonly hooks: readonly Hook[];
};

export function unreviewedEntries(stack: Stack = GEN9_STACK): readonly Reservation[] {
  const held: Reservation[] = [];
  for (const {kind, table} of tablesIn(stack)) {
    for (const id of Object.keys(table)) {
      const hooks = table[id]?.unreviewed ?? [];
      if (hooks.length > 0) held.push({kind, id, hooks});
    }
  }
  return held.sort((a, b) => a.kind.localeCompare(b.kind) || a.id.localeCompare(b.id));
}
