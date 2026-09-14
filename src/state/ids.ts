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

export type Target =
  {readonly kind: 'slot'; readonly place: Participant} | {readonly kind: 'side'; readonly side: SideIndex} | {readonly kind: 'field'};

export const FIELD: Target = {kind: 'field'};

export function atSlot(place: Participant): Target {
  return {kind: 'slot', place};
}

export function atSide(side: SideIndex): Target {
  return {kind: 'side', side};
}

export function targetKey(target: Target): string {
  if (target.kind === 'slot') return `slot:${target.place.side}.${target.place.position}`;
  return target.kind === 'side' ? `side:${target.side}` : 'field';
}

export function sameTarget(a: Target, b: Target): boolean {
  return targetKey(a) === targetKey(b);
}
