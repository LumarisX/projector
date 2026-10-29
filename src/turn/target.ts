import type {Move} from '@pkmn/data';
import {refuse} from '../refuse';
import type {Battle, Participant, Target} from '../state';
import {FIELD, SIDE_INDICES, actionAt, atSide, atSlot, opposing, participant, samePlace, sideVitals} from '../state';

export type Targeting = {
  readonly at: Target;
  readonly pressured: readonly Participant[];
};

export type Aim = 'foe' | 'user' | 'ownSide' | 'foeSide' | 'field';

export const AIMS: {readonly [declared: string]: Aim} = {
  normal: 'foe',
  adjacentFoe: 'foe',
  any: 'foe',
  randomNormal: 'foe',
  allAdjacentFoes: 'foe',
  allAdjacent: 'foe',
  self: 'user',
  allies: 'user',
  adjacentAllyOrSelf: 'user',
  allySide: 'ownSide',
  foeSide: 'foeSide',
  all: 'field',
};

export const UNAIMED: {readonly [declared: string]: string} = {
  adjacentAlly: 'aims at an ally, and singles gives it none',
  allyTeam: 'aims at a whole party rather than a side, which this does not model',
  scripted: 'aims at whoever last hit its user, which this does not model',
};

export const SPREAD: readonly string[] = ['allAdjacentFoes', 'allAdjacent'];

export const UNSEEN_IN_DOUBLES: {readonly [declared: string]: string} = {
  randomNormal: 'picks a foe at random, and in doubles one of them is outside the projection',
  allies: 'reaches an ally, and in doubles the ally is outside the projection',
  adjacentAllyOrSelf: 'can aim at an ally, and in doubles the ally is outside the projection',
};

export function spreads(battle: Battle, move: Move): boolean {
  return battle.build.gameType === 'doubles' && SPREAD.includes(move.target);
}

function singles(battle: Battle, move: Move): void {
  for (const side of SIDE_INDICES) {
    const active = sideVitals(battle, side).active.length;
    if (active !== 1) refuse(`side ${side} has ${active} active, and targeting more than one Pokemon a side is not modelled`);
  }
  if (battle.build.gameType !== 'doubles') return;
  const unseen = UNSEEN_IN_DOUBLES[move.target];
  if (unseen !== undefined) refuse(`the move "${move.name}" ${unseen}`);
  if (move.smartTarget === true) refuse(`the move "${move.name}" splits its hits between foes in doubles, and one of them is outside the projection`);
}

function aimed(place: Participant, move: Move): Targeting {
  const user = participant(place.side, 0);
  const foe = participant(opposing(place.side), 0);
  const aim = AIMS[move.target];
  if (aim === undefined) {
    const known = UNAIMED[move.target];
    refuse(`the move "${move.name}" ${known ?? `aims at "${move.target}", which this does not resolve`}`);
  }
  if (aim === 'foe') return {at: atSlot(foe), pressured: [foe]};
  if (aim === 'user') return {at: atSlot(user), pressured: [user]};
  if (aim === 'ownSide') return {at: atSide(place.side), pressured: [user]};
  if (aim === 'foeSide') return {at: atSide(opposing(place.side)), pressured: []};
  return {at: FIELD, pressured: [user, foe]};
}

export function targeting(battle: Battle, place: Participant, move: Move): Targeting {
  singles(battle, move);
  const resolved = aimed(place, move);
  const pressured = move.flags['mustpressure'] === 1 ? [participant(opposing(place.side), 0)] : resolved.pressured;
  const declared = actionAt(battle.commitment, place).declaredTarget;
  if (declared !== null) {
    if (resolved.at.kind !== 'slot') refuse(`the move "${move.name}" aims at "${move.target}", so an action cannot name a Pokemon for it`);
    if (!samePlace(declared, resolved.at.place)) {
      refuse(`the move "${move.name}" cannot be aimed at side ${declared.side} position ${declared.position}`);
    }
  }
  return {at: resolved.at, pressured};
}

export function attacked(battle: Battle, place: Participant, move: Move): Participant {
  const at = targeting(battle, place, move).at;
  if (at.kind !== 'slot') refuse(`the move "${move.name}" aims at "${move.target}", which is not a Pokemon this can attack`);
  return at.place;
}
