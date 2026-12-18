import type {ID, Move} from '@pkmn/data';
import type {BoostTable, ConditionFields, Opening} from '../mechanics';
import {toID} from '@pkmn/data';
import {STRONG_WEATHERS, consultedBy, ignoringAbility, participation, scope, tablesOf} from '../mechanics';
import {refuse} from '../refuse';
import {abilityEnded} from './end';
import {terrainChanged, weatherChanged} from './forme';
import {shifted} from './boosts';
import type {Battle, ConditionState, Participant, SideIndex, Target, Where} from '../state';
import {borneAt, clearAt, condition, counter, fainted, fresh, hasCondition, holdsAt, places, readAt, vitalsAt, writeAt} from '../state';

export type Setting = {
  readonly kind: 'sideCondition' | 'pseudoWeather' | 'terrain' | 'weather';
  readonly id: ID;
};

export const SETTINGS: readonly Setting['kind'][] = ['sideCondition', 'pseudoWeather', 'terrain', 'weather'];

export const EFFECT_FIELDS: readonly string[] = [
  'boosts',
  'status',
  'forceStatus',
  'volatileStatus',
  'sideCondition',
  'slotCondition',
  'pseudoWeather',
  'terrain',
  'weather',
  'heal',
  'forceSwitch',
  'selfSwitch',
  'selfBoost',
  'selfdestruct',
  'recoil',
  'drain',
  'secondary',
  'secondaries',
  'self',
  'damage',
  'ohko',
  'stealsBoosts',
  'breaksProtect',
  'thawsTarget',
];

export const CARRIED_TO_TARGET: readonly string[] = [
  'boosts',
  'status',
  'forceStatus',
  'volatileStatus',
  'slotCondition',
  'stealsBoosts',
];

export function carriedToTarget(move: Move): string | null {
  const declared = move as unknown as Declared;
  return CARRIED_TO_TARGET.find(field => declared[field] !== undefined) ?? null;
}

export function declares(move: Move, field: string): boolean {
  return (move as unknown as Declared)[field] !== undefined;
}

export const LAYERED: readonly string[] = ['spikes', 'toxicspikes'];

export const TOGGLED: readonly string[] = ['magicroom', 'trickroom', 'wonderroom'];

type Declared = {readonly [key: string]: unknown};

export function settingOf(move: Move): Setting | null {
  const declared = move as unknown as Declared;
  const named = SETTINGS.filter(kind => declared[kind] !== undefined);
  const kind = named[0];
  if (kind === undefined) return null;
  if (named.length > 1) refuse(`the move "${move.name}" sets ${named.length} things at once, which this does not model`);
  for (const field of EFFECT_FIELDS) {
    if (field === kind || field === 'selfSwitch' || declared[field] === undefined) continue;
    refuse(`the move "${move.name}" also sets "${field}", which this does not model`);
  }
  if (move.accuracy !== true) refuse(`the move "${move.name}" can miss on its way to a side or the field, which this does not model`);
  return {kind, id: toID(String(declared[kind]))};
}

export type Share = readonly [number, number];

export function healingOf(move: Move): Share | null {
  const declared = move as unknown as Declared;
  const share = declared['heal'];
  if (share === undefined || move.category !== 'Status') return null;
  for (const field of EFFECT_FIELDS) {
    if (field === 'heal' || declared[field] === undefined) continue;
    refuse(`the move "${move.name}" also sets "${field}", which this does not model`);
  }
  return share as Share;
}

export function boostingOf(move: Move): BoostTable | null {
  const declared = move as unknown as Declared;
  if (declared['boosts'] === undefined) return null;
  for (const field of EFFECT_FIELDS) {
    if (field === 'boosts' || declared[field] === undefined) continue;
    refuse(`the move "${move.name}" also sets "${field}", which this does not model`);
  }
  return declared['boosts'] as BoostTable;
}

export function inflictingOf(move: Move): ID | null {
  const declared = move as unknown as Declared;
  const status = declared['status'];
  if (status === undefined) return null;
  for (const field of EFFECT_FIELDS) {
    if (field === 'status' || declared[field] === undefined) continue;
    refuse(`the move "${move.name}" also sets "${field}", which this does not model`);
  }
  if (typeof status !== 'string') refuse(`the move "${move.name}" inflicts a status this cannot read`);
  return toID(status);
}

export const GENDER_GATED: readonly string[] = ['attract'];

export const PRIMARY_VOLATILES: readonly string[] = ['confusion', 'focusenergy', 'gastroacid', 'taunt', 'disable', 'attract', 'followme', 'ragepowder', 'helpinghand'];

const ENDS_ABILITY: readonly string[] = ['gastroacid'];

export function volatilingOf(move: Move): ID | null {
  const declared = move as unknown as Declared;
  const volatile = declared['volatileStatus'];
  if (volatile === undefined) return null;
  for (const field of EFFECT_FIELDS) {
    if (field === 'volatileStatus' || declared[field] === undefined) continue;
    refuse(`the move "${move.name}" also sets "${field}", which this does not model`);
  }
  if (typeof volatile !== 'string' || !PRIMARY_VOLATILES.includes(toID(volatile))) {
    refuse(`the move "${move.name}" sets the volatile "${String(volatile)}", which this does not model`);
  }
  return toID(volatile);
}

export function opened(battle: Battle, target: Participant, volatile: ID): Battle {
  return ENDS_ABILITY.includes(volatile) ? abilityEnded(battle, target) : battle;
}

export function weatherHeld(battle: Battle, id: ID): boolean {
  const sky = battle.vitals.field.weather;
  return sky !== null && STRONG_WEATHERS.includes(sky.id) && !STRONG_WEATHERS.includes(id);
}

function onto(move: Move, at: Target, setting: Setting): Target {
  const wanted = setting.kind === 'sideCondition' ? 'side' : 'field';
  if (at.kind !== wanted) refuse(`the move "${move.name}" sets a ${setting.kind} but aims at "${move.target}", which this does not reconcile`);
  return at;
}

function addressFor(setting: Setting, at: Target): Where {
  if (setting.kind !== 'sideCondition') return {site: setting.kind};
  if (at.kind !== 'side') throw new Error(`a side condition needs a side to sit on, not "${at.kind}"`);
  return {site: 'side', side: at.side};
}

export function lengthened(battle: Battle, setter: Participant, opened: ConditionState): ConditionState {
  const view = scope(battle, setter);
  for (const {entry} of consultedBy(view, 'self')) {
    const duration = entry.lengthens?.(view, opened.id) ?? null;
    if (duration !== null) return condition(opened.id, {...opened.state, duration});
  }
  return opened;
}

export function layerAdded(battle: Battle, side: SideIndex, id: ID, most: number): Battle {
  const where: Where = {site: 'side', side};
  participation(tablesOf(battle).conditions, 'side condition', id, 'residual');
  const held = readAt(battle, where, id);
  const layers = held === null ? 0 : (counter(held, 'layers') ?? 1);
  if (layers >= most) return battle;
  return writeAt(battle, where, condition(id, {...(held?.state ?? fresh(battle.build.gen, id).state), layers: layers + 1}), `a layer of "${id}"`);
}

export function sets(battle: Battle, at: Target, move: Move, setting: Setting, setter: Participant): Battle | null {
  const opened = lengthened(battle, setter, fresh(battle.build.gen, setting.id));
  const where = addressFor(setting, onto(move, at, setting));
  participation(tablesOf(battle).conditions, setting.kind, setting.id, 'residual');
  if (where.site === 'side' && LAYERED.includes(setting.id)) {
    refuse(`the move "${move.name}" stacks in layers, which this does not model`);
  }
  if (where.site === 'weather' && weatherHeld(battle, setting.id)) return null;
  if (holdsAt(battle, where, setting.id)) {
    if (where.site !== 'pseudoWeather' || !TOGGLED.includes(setting.id)) return null;
    return clearAt(battle, where, setting.id, `the move "${move.name}"`);
  }
  const written = writeAt(battle, where, opened, `the move "${move.name}"`);
  if (where.site === 'weather') return weatherChanged(written);
  if (where.site === 'terrain') return terrainChanged(written);
  return where.site === 'side' ? sideStarted(written, where.side, setting.id) : written;
}

export function startedState(battle: Battle, place: Participant, id: ID, state: ConditionFields, opening: Opening): ConditionFields | null {
  const opens = tablesOf(battle).conditions[id]?.opens;
  return opens === undefined ? state : opens(scope(battle, place), state, opening);
}

export function volatileOpened(battle: Battle, place: Participant, id: ID, opening?: Opening): Battle {
  const vitals = vitalsAt(battle, place);
  if (fainted(vitals) || hasCondition(vitals.volatiles, id)) return battle;
  participation(tablesOf(battle).conditions, 'volatile', id, 'residual');
  const opened = fresh(battle.build.gen, id);
  if (opening === undefined) {
    if (tablesOf(battle).conditions[id]?.opens !== undefined) refuse(`the volatile "${id}" starts at a point whose timing this does not track`);
    return writeAt(battle, borneAt('volatile', place), opened, `the volatile "${id}"`);
  }
  const state = startedState(battle, place, id, opened.state, opening);
  return state === null ? battle : writeAt(battle, borneAt('volatile', place), condition(id, state), `the volatile "${id}"`);
}

function sideStarted(battle: Battle, side: SideIndex, started: ID): Battle {
  let next = battle;
  for (const place of places(battle).filter(held => held.side === side)) {
    if (fainted(vitalsAt(next, place))) continue;
    const view = scope(next, place);
    if (ignoringAbility(view)) continue;
    const answer = tablesOf(next).abilities[vitalsAt(next, place).ability.id]?.sideStarted?.(view, started) ?? null;
    if (answer === null) continue;
    next = answer.kind === 'volatile' ? volatileOpened(next, place, answer.id) : shifted(next, place, place, null, answer.boosts).battle;
  }
  return next;
}

const BOOSTED_ALONGSIDE: readonly string[] = ['charge'];

export type Charging = {
  readonly boosts: BoostTable;
  readonly volatile: ID;
};

export function chargingOf(move: Move): Charging | null {
  const declared = move as unknown as Declared;
  const volatile = declared['volatileStatus'];
  if (typeof volatile !== 'string' || declared['boosts'] === undefined || !BOOSTED_ALONGSIDE.includes(toID(volatile))) return null;
  for (const field of EFFECT_FIELDS) {
    if (field === 'boosts' || field === 'volatileStatus' || declared[field] === undefined) continue;
    refuse(`the move "${move.name}" also sets "${field}", which this does not model`);
  }
  if (move.target !== 'self') refuse(`the move "${move.name}" sets "${volatile}" on something other than its user, which this does not model`);
  return {boosts: declared['boosts'] as BoostTable, volatile: toID(volatile)};
}
