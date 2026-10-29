import type {BoostID, Move} from '@pkmn/data';
import {consultedIn, engagement} from '../mechanics';
import type {BoostTable, Engagement, Participation} from '../mechanics';
import {refuse} from '../refuse';
import type {Battle, Participant} from '../state';
import {BOOST_IDS, fainted, vitalsAt, withBoosts, withVitalsAt} from '../state';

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

function consulted(view: Engagement): readonly Participation[] {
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

function answered(battle: Battle, source: Participant, target: Participant, move: Move | null, shift: Shift): Battle {
  let next = battle;
  for (const entry of consulted(engagement(battle, source, target))) {
    const reply = entry.answersBoost?.(engagement(next, source, target), move, shift.stat, shift.stages) ?? null;
    if (reply !== null) next = shifted(next, target, target, move, reply).battle;
  }
  return next;
}

export function shifted(battle: Battle, source: Participant, target: Participant, move: Move | null, wanted: BoostTable): Shifting {
  if (fainted(vitalsAt(battle, target))) return {battle, moved: false};
  const view = engagement(battle, source, target);
  const kept = declaredShifts(view, move, wanted).filter(
    shift => !consulted(view).some(entry => entry.blocksBoost?.(view, move, shift.stat, shift.stages) ?? false)
  );
  let next = battle;
  let moved = false;
  for (const shift of kept) {
    const applied = capped(vitalsAt(next, target).boosts[shift.stat], shift.stages);
    if (applied === 0) continue;
    next = raised(next, target, shift.stat, applied);
    moved = true;
    next = answered(next, source, target, move, shift);
  }
  return {battle: next, moved};
}
