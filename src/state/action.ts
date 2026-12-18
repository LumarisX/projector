import {refuse} from '../refuse';
import type {Participant} from './ids';

export type MoveAction = {
  readonly kind: 'move';
  readonly slot: number;
  readonly declaredTarget: Participant | null;
  readonly mega: boolean;
  readonly followed?: Participant;
  readonly replacement?: number;
};

export type SwitchAction = {
  readonly kind: 'switch';
  readonly to: number;
};

export type Action = MoveAction | SwitchAction;

export type SideCommitment = readonly Action[];

export type Commitment = readonly [SideCommitment, SideCommitment];

export function moveAction(slot: number, declaredTarget: Participant | null, mega = false, replacement?: number): MoveAction {
  return replacement === undefined ? {kind: 'move', slot, declaredTarget, mega} : {kind: 'move', slot, declaredTarget, mega, replacement};
}

export function switchAction(to: number): SwitchAction {
  return {kind: 'switch', to};
}

export function actionAt(commitment: Commitment, place: Participant): Action {
  const action = commitment[place.side][place.position];
  if (action === undefined) throw new Error(`no action committed for side ${place.side} position ${place.position}`);
  return action;
}

export function moveActionAt(commitment: Commitment, place: Participant): MoveAction {
  const action = actionAt(commitment, place);
  if (action.kind !== 'move') refuse(`side ${place.side} position ${place.position} switched this turn, and a move that reads the action of a Pokemon that came in is not modelled`);
  return action;
}

export function switching(commitment: Commitment, place: Participant): boolean {
  return commitment[place.side][place.position]?.kind === 'switch';
}
