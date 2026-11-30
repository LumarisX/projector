import type {Move} from '@pkmn/data';
import {refuse} from '../refuse';
import type {Battle, BattleState, Participant, SideIndex, Target} from '../state';
import {FIELD, SIDE_INDICES, atSide, moveActionAt, atSlot, fainted, opposing, places, samePlace, sideVitals, vitalsAt, withActive} from '../state';
import {consultedBy, scope} from '../mechanics';
import {ignoresAbility} from './breaks';
import {actionSpeed} from './speed';

export type Targeting = {
  readonly at: Target;
  readonly pressured: readonly Participant[];
};

export type Aim = 'foe' | 'user' | 'ally' | 'ownSide' | 'foeSide' | 'field';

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
  adjacentAlly: 'ally',
  allySide: 'ownSide',
  foeSide: 'foeSide',
  all: 'field',
};

export const UNAIMED: {readonly [declared: string]: string} = {
  allyTeam: 'aims at a whole party rather than a side, which this does not model',
  scripted: 'aims at whoever last hit its user, which this does not model',
};

export const SPREAD: readonly string[] = ['allAdjacentFoes', 'allAdjacent'];

const CHOSEN: readonly string[] = ['normal', 'adjacentFoe', 'any'];

const AT_AN_ALLY: readonly string[] = ['normal', 'any'];

const MOST_ACTIVE = {singles: 1, doubles: 2} as const;

export function doubles(state: BattleState): boolean {
  return state.build.gameType === 'doubles';
}

export function unseen(state: BattleState, side: SideIndex): boolean {
  return doubles(state) && sideVitals(state, side).active.length < MOST_ACTIVE.doubles;
}

export function alliesOf(state: BattleState, place: Participant): readonly Participant[] {
  return places(state).filter(held => held.side === place.side && !samePlace(held, place));
}

export function foesOf(state: BattleState, place: Participant): readonly Participant[] {
  return places(state).filter(held => held.side !== place.side);
}

function standing(state: BattleState, held: readonly Participant[]): readonly Participant[] {
  return held.filter(place => !fainted(vitalsAt(state, place)));
}

export function spreadTargets(state: BattleState, place: Participant, move: Move): readonly Participant[] {
  const foes = standing(state, foesOf(state, place));
  return move.target === 'allAdjacent' ? [...standing(state, alliesOf(state, place)), ...foes] : foes;
}

export function spreads(state: BattleState, place: Participant, move: Move): boolean {
  if (!doubles(state) || !SPREAD.includes(move.target)) return false;
  const outside = (unseen(state, opposing(place.side)) ? 1 : 0) + (move.target === 'allAdjacent' && unseen(state, place.side) ? 1 : 0);
  return spreadTargets(state, place, move).length + outside > 1;
}

function fielded(battle: Battle, move: Move): void {
  const most = MOST_ACTIVE[battle.build.gameType];
  for (const side of SIDE_INDICES) {
    const active = sideVitals(battle, side).active.length;
    if (active > most) refuse(`side ${side} has ${active} active, and targeting more than one Pokemon a side is not modelled in ${battle.build.gameType}`);
  }
  if (doubles(battle) && move.smartTarget === true) refuse(`the move "${move.name}" splits its hits between foes in doubles, which this does not model`);
}

function outside(battle: Battle, place: Participant, move: Move): void {
  if (move.target === 'randomNormal' && unseen(battle, opposing(place.side))) {
    refuse(`the move "${move.name}" picks a foe at random, and in doubles one of them is outside the projection`);
  }
  if (!unseen(battle, place.side)) return;
  if (move.target === 'allies') refuse(`the move "${move.name}" reaches an ally, and in doubles the ally is outside the projection`);
  if (move.target === 'adjacentAllyOrSelf') refuse(`the move "${move.name}" can aim at an ally, and in doubles the ally is outside the projection`);
  if (move.target === 'adjacentAlly') refuse(`the move "${move.name}" aims at an ally, and in doubles the ally is outside the projection`);
}

function declaredBy(battle: Battle, place: Participant): Participant | null {
  return moveActionAt(battle.commitment, place).declaredTarget;
}

function followedBy(battle: Battle, place: Participant, move: Move): Participant | null {
  if (move.tracksTarget !== true) return null;
  const followed = moveActionAt(battle.commitment, place).followed;
  return followed === undefined || fainted(vitalsAt(battle, followed)) ? null : followed;
}

function named(battle: Battle, place: Participant, move: Move): Participant {
  const followed = followedBy(battle, place, move);
  if (followed !== null) return followed;
  const declared = declaredBy(battle, place);
  const foes = foesOf(battle, place);
  if (declared === null) {
    const only = foes[0];
    if (foes.length === 1 && only !== undefined) return only;
    refuse(`the move "${move.name}" aims at one Pokemon, and with ${foes.length} foes in front the action must name which`);
  }
  if (samePlace(declared, place)) refuse(`the move "${move.name}" cannot be aimed at its own user`);
  if (declared.side === place.side && !AT_AN_ALLY.includes(move.target)) refuse(`the move "${move.name}" cannot be aimed at an ally`);
  return declared;
}

function retargeted(battle: Battle, place: Participant, chosen: Participant, move: Move): Participant {
  if (chosen.side === place.side || !fainted(vitalsAt(battle, chosen))) return chosen;
  if (unseen(battle, chosen.side)) {
    refuse(`the move "${move.name}" turns to another foe when its target has fainted, and in doubles that foe is outside the projection`);
  }
  const left = standing(battle, foesOf(battle, place));
  const only = left[0];
  if (left.length > 1) refuse(`the move "${move.name}" turns to a foe drawn at random, which this does not model`);
  return only ?? chosen;
}

function drawableBy(place: Participant, holder: Participant, aim: string): boolean {
  if (samePlace(place, holder)) return false;
  const foe = holder.side !== place.side;
  switch (aim) {
    case 'normal':
    case 'randomNormal':
    case 'scripted':
    case 'any':
      return true;
    case 'adjacentAlly':
    case 'adjacentAllyOrSelf':
      return !foe;
    case 'adjacentFoe':
      return foe;
    default:
      return false;
  }
}

type Drawn = {
  readonly holder: Participant;
  readonly priority: number;
  readonly speed: number;
};

function moving(battle: Battle, place: Participant, move: Move): Battle {
  if (battle.active !== undefined) return battle;
  return withActive(battle, {user: place, ignoresAbility: ignoresAbility(battle, place, move), standing: [], pending: []});
}

function drawnTo(battle: Battle, place: Participant, chosen: Participant, move: Move): Participant {
  if (!doubles(battle) || move.tracksTarget === true) return chosen;
  const view = moving(battle, place, move);
  const drawn: Drawn[] = [];
  for (const holder of places(view)) {
    if (fainted(vitalsAt(view, holder))) continue;
    const held = scope(view, holder);
    for (const {entry} of consultedBy(held, 'redirect')) {
      const redirection = entry.redirects?.(held, place, move) ?? null;
      if (redirection === null || !drawableBy(place, holder, redirection.aim)) continue;
      drawn.push({holder, priority: redirection.priority, speed: actionSpeed(view, holder)});
    }
  }
  drawn.sort((a, b) => b.priority - a.priority || b.speed - a.speed);
  const [first, second] = drawn;
  if (first === undefined) return chosen;
  if (second !== undefined && !samePlace(first.holder, second.holder) && second.priority === first.priority && second.speed === first.speed) {
    refuse(`two Pokemon draw "${move.name}" at the same priority and speed, and which one wins is an order this does not model`);
  }
  return first.holder;
}

export function struckBy(state: BattleState, place: Participant, move: Move): readonly Participant[] {
  return SPREAD.includes(move.target) ? spreadTargets(state, place, move) : [];
}

export function crewOf(state: BattleState, place: Participant, move: Move): readonly Participant[] {
  if (move.target !== 'allies') return [];
  return standing(
    state,
    places(state).filter(held => held.side === place.side)
  );
}

function chosenFoe(battle: Battle, place: Participant, move: Move): Participant {
  if (CHOSEN.includes(move.target)) return drawnTo(battle, place, retargeted(battle, place, named(battle, place, move), move), move);
  if (declaredBy(battle, place) !== null) refuse(`the move "${move.name}" aims at "${move.target}", so an action cannot name a Pokemon for it`);
  const foes = foesOf(battle, place);
  const struck = SPREAD.includes(move.target) ? spreadTargets(battle, place, move) : standing(battle, foes);
  if (struck.length > 1 && !SPREAD.includes(move.target)) refuse(`the move "${move.name}" picks a foe at random in the projection, which this does not model yet`);
  const first = struck[0] ?? foes[0];
  if (first === undefined) refuse(`the move "${move.name}" has no foe to aim at`);
  return SPREAD.includes(move.target) ? first : drawnTo(battle, place, first, move);
}

function chosenAlly(battle: Battle, place: Participant, move: Move): Participant {
  const ally = alliesOf(battle, place)[0];
  if (ally === undefined) refuse(`the move "${move.name}" aims at an ally, and singles gives it none`);
  const declared = declaredBy(battle, place);
  if (declared !== null && !samePlace(declared, ally)) refuse(`the move "${move.name}" can only be aimed at its user's ally`);
  return ally;
}

function chosenOwn(battle: Battle, place: Participant, move: Move): Participant {
  const declared = declaredBy(battle, place);
  if (move.target === 'adjacentAllyOrSelf' && declared !== null && !samePlace(declared, place)) {
    if (declared.side !== place.side) refuse(`the move "${move.name}" can only be aimed at its user or an ally`);
    return fainted(vitalsAt(battle, declared)) ? place : declared;
  }
  if (declared !== null && !samePlace(declared, place)) {
    refuse(`the move "${move.name}" cannot be aimed at side ${declared.side} position ${declared.position}`);
  }
  return place;
}

function aimed(battle: Battle, place: Participant, move: Move): Targeting {
  const aim = AIMS[move.target];
  if (aim === undefined) {
    const known = UNAIMED[move.target];
    refuse(`the move "${move.name}" ${known ?? `aims at "${move.target}", which this does not resolve`}`);
  }
  if (aim === 'foe') {
    const foe = chosenFoe(battle, place, move);
    const struck = struckBy(battle, place, move);
    return {at: atSlot(foe), pressured: struck.length > 1 ? struck : [foe]};
  }
  if (aim === 'ally') {
    const ally = chosenAlly(battle, place, move);
    return {at: atSlot(ally), pressured: [ally]};
  }
  if (aim === 'user') {
    const own = chosenOwn(battle, place, move);
    return {at: atSlot(own), pressured: [own]};
  }
  if (declaredBy(battle, place) !== null) refuse(`the move "${move.name}" aims at "${move.target}", so an action cannot name a Pokemon for it`);
  if (aim === 'ownSide') return {at: atSide(place.side), pressured: [place]};
  if (aim === 'foeSide') return {at: atSide(opposing(place.side)), pressured: []};
  return {at: FIELD, pressured: places(battle)};
}

export function targeting(battle: Battle, place: Participant, move: Move): Targeting {
  fielded(battle, move);
  outside(battle, place, move);
  const resolved = aimed(battle, place, move);
  if (move.flags['mustpressure'] !== 1) return resolved;
  return {at: resolved.at, pressured: standing(battle, foesOf(battle, place))};
}

export function attacked(battle: Battle, place: Participant, move: Move): Participant {
  const at = targeting(battle, place, move).at;
  if (at.kind !== 'slot') refuse(`the move "${move.name}" aims at "${move.target}", which is not a Pokemon this can attack`);
  return at.place;
}
