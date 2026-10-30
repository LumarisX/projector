import {refuse} from '../refuse';
import type {Battle, Commitment, Participant, ResolvedBattle} from '../state';
import {buildAt, pp, select, sideBuild, sideVitals, vitalsAt} from '../state';
import {awaitingReplacement} from '../turn/residual';
import {sideActions, slotOf, targetsFilled} from './resolve';
import type {TurnSpec} from './types';

export function nextTurn(state: ResolvedBattle, actions: TurnSpec): Battle {
  if (awaitingReplacement(state)) refuse('a Pokemon fainted and is waiting on a replacement, which this does not model');
  const commitment: Commitment = [
    sideActions(actions.p1, 0, sideBuild(state, 0).team, sideVitals(state, 0)),
    sideActions(actions.p2, 1, sideBuild(state, 1).team, sideVitals(state, 1)),
  ];
  targetsFilled(state.vitals, commitment);
  return select(state, commitment);
}

export function ppLeft(state: ResolvedBattle | Battle, place: Participant, move: string): number {
  return pp(vitalsAt(state, place), slotOf(buildAt(state, place), move));
}
