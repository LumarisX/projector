import type {ID, Move} from '@pkmn/data';
import {toID} from '@pkmn/data';
import {CONDITIONS, participation} from '../mechanics';
import {refuse} from '../refuse';
import type {Battle, Target} from '../state';
import {
  fresh,
  hasCondition,
  sideVitals,
  withCondition,
  withConditions,
  withField,
  withPseudoWeather,
  withSideVitals,
  withTerrain,
  withWeather,
  withoutCondition,
} from '../state';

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

export const LAYERED: readonly string[] = ['spikes', 'toxicspikes'];

export const TOGGLED: readonly string[] = ['magicroom', 'trickroom', 'wonderroom'];

export const SCRIPTED_SETTING: readonly string[] = ['quickguard', 'wideguard'];

type Declared = {readonly [key: string]: unknown};

export function settingOf(move: Move): Setting | null {
  const declared = move as unknown as Declared;
  const named = SETTINGS.filter(kind => declared[kind] !== undefined);
  const kind = named[0];
  if (kind === undefined) return null;
  if (named.length > 1) refuse(`the move "${move.name}" sets ${named.length} things at once, which this does not model`);
  if (SCRIPTED_SETTING.includes(move.id)) refuse(`the move "${move.name}" works out what it does on the way in, which this does not model`);
  for (const field of EFFECT_FIELDS) {
    if (field === kind || declared[field] === undefined) continue;
    refuse(`the move "${move.name}" also sets "${field}", which this does not model`);
  }
  if (move.accuracy !== true) refuse(`the move "${move.name}" can miss on its way to a side or the field, which this does not model`);
  return {kind, id: toID(String(declared[kind]))};
}

function onto(move: Move, at: Target, setting: Setting): Target {
  const wanted = setting.kind === 'sideCondition' ? 'side' : 'field';
  if (at.kind !== wanted) refuse(`the move "${move.name}" sets a ${setting.kind} but aims at "${move.target}", which this does not reconcile`);
  return at;
}

export function sets(battle: Battle, at: Target, move: Move, setting: Setting): Battle | null {
  const gen = battle.build.gen;
  const opened = fresh(gen, setting.id);
  const where = onto(move, at, setting);
  participation(CONDITIONS, setting.kind, setting.id, 'residual');
  if (where.kind === 'side') {
    if (LAYERED.includes(setting.id)) refuse(`the move "${move.name}" stacks in layers, which this does not model`);
    const vitals = sideVitals(battle, where.side);
    if (hasCondition(vitals.conditions, setting.id)) return null;
    return {...battle, ...withSideVitals(battle, where.side, withConditions(vitals, withCondition(vitals.conditions, opened)))};
  }
  const field = battle.vitals.field;
  if (setting.kind === 'weather') {
    if (field.weather?.id === setting.id) return null;
    return {...battle, ...withField(battle, withWeather(field, opened))};
  }
  if (setting.kind === 'terrain') {
    if (field.terrain?.id === setting.id) return null;
    return {...battle, ...withField(battle, withTerrain(field, opened))};
  }
  if (hasCondition(field.pseudoWeather, setting.id)) {
    if (!TOGGLED.includes(setting.id)) return null;
    return {...battle, ...withField(battle, withPseudoWeather(field, withoutCondition(field.pseudoWeather, setting.id)))};
  }
  return {...battle, ...withField(battle, withPseudoWeather(field, withCondition(field.pseudoWeather, opened)))};
}
