import type {Item, Move} from '@pkmn/data';
import {consultedBy, consultedIn, engagement, scope} from '../mechanics';
import {refuse} from '../refuse';
import type {Battle, Participant} from '../state';
import {buildAt, fainted, vitalsAt, withVitalsAt} from '../state';

const GUARDED: readonly string[] = ['boosterenergy', 'mail'];

const GUARDING: readonly string[] = ['megaStone', 'megaEvolves', 'zMove', 'onPlate', 'onDrive', 'onMemory', 'forcedForme', 'itemUser', 'isPrimalOrb'];

function guarded(item: Item): boolean {
  if (GUARDED.includes(item.id)) return true;
  const fields = item as unknown as {readonly [field: string]: unknown};
  return GUARDING.some(field => fields[field] !== undefined && fields[field] !== null && fields[field] !== false);
}

export function taken(battle: Battle, from: Participant, to: Participant): Battle {
  const item = vitalsAt(battle, from).item;
  if (item === null || fainted(vitalsAt(battle, to)) || vitalsAt(battle, to).item !== null) return battle;
  if (guarded(item)) refuse(`whether "${item.name}" can be taken from ${buildAt(battle, from).species.name} is a rule this does not model`);
  const emptied = withVitalsAt(battle, from, {...vitalsAt(battle, from), item: null});
  return withVitalsAt(emptied, to, {...vitalsAt(emptied, to), item});
}

function suppressedBy(battle: Battle, place: Participant, move: Move): boolean {
  const view = scope(battle, place);
  return consultedBy(view, 'self').some(({entry}) => entry.suppressesBacklash?.(view, move) ?? false);
}

export function pickpocketed(battle: Battle, place: Participant, target: Participant, move: Move): Battle {
  if (suppressedBy(battle, place, move)) return battle;
  const view = engagement(battle, place, target);
  const steals = consultedIn(view, 'damagingHit').some(({role, entry}) => role === 'target' && (entry.stealsWhenHit?.(view, move) ?? false));
  return steals ? taken(battle, place, target) : battle;
}

export function pilfered(battle: Battle, place: Participant, target: Participant, move: Move): Battle {
  if (suppressedBy(battle, place, move) || vitalsAt(battle, place).item !== null) return battle;
  const view = engagement(battle, place, target);
  const steals = consultedBy(scope(battle, place), 'self').some(({entry}) => entry.stealsOnHit?.(view, move) ?? false);
  return steals ? taken(battle, target, place) : battle;
}
