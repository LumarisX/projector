import type {BoostID, Move} from '@pkmn/data';
import {MIRROR_ARMOR, consultedBy, consultedIn, engagement, knobsOf, scope} from '../mechanics';
import type {Answering, BoostCause, BoostTable, Engagement} from '../mechanics';
import {refuse} from '../refuse';
import type {Battle, Participant} from '../state';
import {BOOST_IDS, fainted, opposing, places, sideVitals, slotAt, vitalsAt, withBoosts, withCopy, withEjecting, withoutCopying, withVitalsAt} from '../state';
import {unseen} from './target';

const MAX_STAGE = 6;

export type Shift = {
  readonly stat: BoostID;
  readonly stages: number;
};

export type Shifting = {
  readonly battle: Battle;
  readonly moved: boolean;
};

function tracked(move: Move | null, stat: string): BoostID {
  const found = BOOST_IDS.find(id => id === stat);
  if (found === undefined) refuse(`${move === null ? 'a boost' : `the move "${move.name}"`} moves "${stat}", which is not a stat this tracks`);
  return found;
}

function capped(current: number, stages: number): number {
  return Math.max(-MAX_STAGE, Math.min(MAX_STAGE, current + stages)) - current;
}

function ejectsWhenLowered(view: Engagement): boolean {
  return consultedIn(view, 'boost').some(({role, site, entry}) => role === 'target' && site === 'item' && entry.ejectsWhenLowered === true);
}

function consulted(view: Engagement): readonly Answering<'boost'>[] {
  return consultedIn(view, 'boost').map(({entry}) => entry);
}

function changed(view: Engagement, move: Move | null, stat: BoostID, stages: number): number {
  let result = stages;
  for (const entry of consulted(view)) result = entry.changesBoost?.(view, move, stat, result) ?? result;
  return result;
}

function declaredShifts(view: Engagement, move: Move | null, wanted: BoostTable): readonly Shift[] {
  const opening = vitalsAt(view.state, view.target).boosts;
  const shifts: Shift[] = [];
  for (const [stat, stages] of Object.entries(wanted)) {
    if (stages === undefined || stages === 0) continue;
    const id = tracked(move, stat);
    shifts.push({stat: id, stages: capped(opening[id], changed(view, move, id, stages))});
  }
  return shifts;
}

function raised(battle: Battle, target: Participant, stat: BoostID, stages: number): Battle {
  const vitals = vitalsAt(battle, target);
  return withVitalsAt(battle, target, withBoosts(vitals, {[stat]: vitals.boosts[stat] + stages}));
}

function answered(battle: Battle, source: Participant, target: Participant, move: Move | null, shift: Shift, cause: BoostCause): Battle {
  let next = battle;
  for (const entry of consulted(engagement(battle, source, target))) {
    const reply = entry.answersBoost?.(engagement(next, source, target), move, shift.stat, shift.stages, cause) ?? null;
    if (reply !== null) next = shifted(next, target, target, move, reply).battle;
  }
  return next;
}

function turnedBy(view: Engagement, shift: Shift, cause: BoostCause): BoostTable | null {
  if (shift.stages === 0) return null;
  for (const entry of consulted(view)) {
    const turned = entry.turnsBoost?.(view, shift.stat, shift.stages, cause) ?? null;
    if (turned !== null) return turned;
  }
  return null;
}

function reflectedBy(view: Engagement, shift: Shift, cause: BoostCause): boolean {
  if (shift.stages === 0) return false;
  return consulted(view).some(entry => entry.reflectsBoost?.(view, shift.stat, shift.stages, cause) ?? false);
}

function copiedBy(battle: Battle, target: Participant, stat: BoostID, stages: number): Battle {
  let next = battle;
  for (const foe of places(battle)) {
    if (foe.side === target.side || fainted(vitalsAt(battle, foe))) continue;
    const held = scope(battle, foe);
    if (consultedBy(held, 'copy').some(({entry}) => entry.copiesBoosts === true)) next = withCopy(next, {holder: slotAt(battle, foe), stat, stages});
  }
  return next;
}

export function copiesApplied(battle: Battle): Battle {
  const copying = battle.copying ?? [];
  let next = withoutCopying(battle);
  for (const {holder, stat, stages} of copying) {
    const position = sideVitals(next, holder.side).active.indexOf(holder.index);
    if (position < 0) continue;
    const place = {side: holder.side, position};
    next = shifted(next, place, place, null, {[stat]: stages}, true).battle;
  }
  return next;
}

export function foesRemain(battle: Battle, place: Participant): boolean {
  if (!knobsOf(battle).checksFoesRemain) return true;
  const foe = opposing(place.side);
  return unseen(battle, foe) || sideVitals(battle, foe).pokemon.some(vitals => !fainted(vitals));
}

export function shifted(
  battle: Battle,
  source: Participant,
  target: Participant,
  move: Move | null,
  wanted: BoostTable,
  copy = false,
  cause: BoostCause = null
): Shifting {
  if (fainted(vitalsAt(battle, target))) return {battle, moved: false};
  const view = engagement(battle, source, target);
  let next = battle;
  let moved = false;
  const untouched: Shift[] = [];
  for (const shift of declaredShifts(view, move, wanted)) {
    const turned = turnedBy(view, shift, cause);
    if (turned === null) {
      untouched.push(shift);
      continue;
    }
    const after = shifted(next, target, target, null, turned);
    next = after.battle;
    moved = moved || after.moved;
  }
  const guarding = consultedIn(view, 'allied').filter(({role}) => role === 'targetAlly');
  const kept: Shift[] = [];
  for (const shift of untouched) {
    if (consulted(view).some(entry => entry.blocksBoost?.(view, move, shift.stat, shift.stages, cause) ?? false)) continue;
    const allyBlocked = guarding.some(({entry}) => entry.allyBlocksBoost?.(view, move, shift.stat, shift.stages, cause) ?? false);
    if (reflectedBy(view, shift, cause)) {
      if (allyBlocked) refuse(`an ally guards a stat its holder's ability would reflect, and which goes first is an order this does not model`);
      next = shifted(next, target, source, null, {[shift.stat]: shift.stages}, false, MIRROR_ARMOR).battle;
      continue;
    }
    if (!allyBlocked) kept.push(shift);
  }
  for (const shift of kept) {
    const applied = capped(vitalsAt(next, target).boosts[shift.stat], shift.stages);
    if (applied === 0) continue;
    next = raised(next, target, shift.stat, applied);
    moved = true;
    if (applied < 0 && ejectsWhenLowered(view)) next = withEjecting(next, slotAt(next, target));
    if (applied > 0 && !copy) next = copiedBy(next, target, shift.stat, applied);
    next = answered(next, source, target, move, shift, cause);
  }
  return {battle: next, moved};
}
