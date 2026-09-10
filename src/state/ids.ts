import type {SideID} from '@pkmn/data';

export type SideIndex = 0 | 1;

export const SIDE_INDICES: readonly [SideIndex, SideIndex] = [0, 1];

export const SIDE_IDS: readonly [SideID, SideID] = ['p1' as SideID, 'p2' as SideID];

export type Participant = {
  readonly side: SideIndex;
  readonly position: number;
};

export type TeamSlot = {
  readonly side: SideIndex;
  readonly index: number;
};

export function participant(side: SideIndex, position: number): Participant {
  return {side, position};
}

export function opposing(side: SideIndex): SideIndex {
  return side === 0 ? 1 : 0;
}

export function samePlace(a: Participant, b: Participant): boolean {
  return a.side === b.side && a.position === b.position;
}

export function sameSlot(a: TeamSlot, b: TeamSlot): boolean {
  return a.side === b.side && a.index === b.index;
}
