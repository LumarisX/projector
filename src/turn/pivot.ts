import type {ID, Move} from '@pkmn/data';
import type {Distribution} from '../probability';
import {certain, flatMap} from '../probability';
import {refuse} from '../refuse';
import type {Battle, Leaving, Participant} from '../state';
import {battleKey, buildAt, fainted, hasCondition, moveActionAt, sideBuild, sideVitals, slotAt, teamMember, vitalsAt, withLeaving, withoutLeaving} from '../state';
import {exited, forcedOut, switchable} from './eject';
import {switched} from './switch';
import {declaredMove} from './variant';

const COMMANDED = 'commanded' as ID;

const PURSUIT = 'pursuit';

export function selfSwitches(move: Move): boolean {
  return move.selfSwitch !== undefined;
}

export function canPivot(battle: Battle, place: Participant): boolean {
  return switchable(battle, place.side).length > 0 && !hasCondition(vitalsAt(battle, place).volatiles, COMMANDED);
}

export function pivotMarked(battle: Battle, place: Participant, move: Move, landed: boolean): Battle {
  if (!selfSwitches(move) || !landed || forcedOut(battle) || fainted(vitalsAt(battle, place)) || hasCondition(vitalsAt(battle, place).volatiles, COMMANDED)) return battle;
  const action = moveActionAt(battle.commitment, place);
  return withLeaving(battle, {slot: slotAt(battle, place), cause: move.id, to: action.replacement ?? null});
}

function placeOf(battle: Battle, leaving: Leaving): Participant | null {
  const position = sideVitals(battle, leaving.slot.side).active.indexOf(leaving.slot.index);
  return position < 0 ? null : {side: leaving.slot.side, position};
}

function replacementOf(battle: Battle, place: Participant, leaving: Leaving): number {
  const able = switchable(battle, place.side);
  const name = buildAt(battle, place).species.name;
  if (leaving.to === null) {
    if (able.length === 1) return able[0]!;
    refuse(`${name} switches out with ${able.length} Pokemon able to come in, and no replacement was declared`);
  }
  if (!able.includes(leaving.to)) {
    const member = teamMember(sideBuild(battle, place.side), leaving.to);
    refuse(`${name}'s declared replacement ${member.species.name} cannot come in when it switches out`);
  }
  return leaving.to;
}

function pursued(battle: Battle, place: Participant, pending: readonly Participant[]): boolean {
  return pending.some(foe => foe.side !== place.side && !fainted(vitalsAt(battle, foe)) && declaredMove(battle, foe).id === PURSUIT);
}

export function pivoted(battle: Battle, pending: readonly Participant[]): Distribution<Battle> {
  const marked = battle.leaving ?? [];
  if (marked.length === 0) return certain(battle, battleKey);
  const cleared = withoutLeaving(battle);
  const ready = marked.flatMap(leaving => {
    const place = placeOf(cleared, leaving);
    return place === null || fainted(vitalsAt(cleared, place)) || switchable(cleared, place.side).length === 0 ? [] : [{leaving, place}];
  });
  if (ready.length === 0) return certain(cleared, battleKey);
  if (ready.length > 1) refuse(`two Pokemon switch themselves out after one action, in an order this does not model`);
  const {leaving, place} = ready[0]!;
  if (pursued(cleared, place, pending)) refuse(`a Pokemon switches itself out before a foe's Pursuit, which this does not model`);
  const to = replacementOf(cleared, place, leaving);
  const passing = battle.build.gen.moves.get(leaving.cause)?.selfSwitch;
  const swapped = switched(cleared, place, to, true, passing === 'copyvolatile' || passing === 'shedtail' ? passing : null);
  return flatMap(swapped, battleKey, after => pivoted(exited(cleared, after, place), pending));
}
