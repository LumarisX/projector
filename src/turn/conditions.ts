import type {ID, Move} from '@pkmn/data';
import type {BoostTable} from '../mechanics';
import {toID} from '@pkmn/data';
import {CONDITIONS, consultedBy, participation, scope} from '../mechanics';
import {refuse} from '../refuse';
import type {Battle, ConditionState, Participant, Target, Where} from '../state';
import {clearAt, condition, fresh, holdsAt, writeAt} from '../state';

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
  'forceSwitch',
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
    if (field === kind || declared[field] === undefined) continue;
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

export const PRIMARY_VOLATILES: readonly string[] = ['confusion', 'focusenergy', 'gastroacid', 'taunt', 'followme', 'ragepowder', 'helpinghand'];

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
  if (ENDS_ABILITY.includes(volatile)) consultedBy(scope(battle, target), 'end');
  return battle;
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

export function sets(battle: Battle, at: Target, move: Move, setting: Setting, setter: Participant): Battle | null {
  const opened = lengthened(battle, setter, fresh(battle.build.gen, setting.id));
  const where = addressFor(setting, onto(move, at, setting));
  participation(CONDITIONS, setting.kind, setting.id, 'residual');
  if (where.site === 'side' && LAYERED.includes(setting.id)) {
    refuse(`the move "${move.name}" stacks in layers, which this does not model`);
  }
  if (holdsAt(battle, where, setting.id)) {
    if (where.site !== 'pseudoWeather' || !TOGGLED.includes(setting.id)) return null;
    return clearAt(battle, where, setting.id, `the move "${move.name}"`);
  }
  return writeAt(battle, where, opened, `the move "${move.name}"`);
}
