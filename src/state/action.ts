import type {Participant} from './ids';

export type MoveAction = {
  readonly kind: 'move';
  readonly slot: number;
  readonly declaredTarget: Participant | null;
  readonly mega: boolean;
  readonly followed?: Participant;
};

export type Action = MoveAction;

export type SideCommitment = readonly Action[];

export type Commitment = readonly [SideCommitment, SideCommitment];

export function moveAction(slot: number, declaredTarget: Participant | null, mega = false): MoveAction {
  return {kind: 'move', slot, declaredTarget, mega};
}

export function actionAt(commitment: Commitment, place: Participant): Action {
  const action = commitment[place.side][place.position];
  if (action === undefined) throw new Error(`no action committed for side ${place.side} position ${place.position}`);
  return action;
}
