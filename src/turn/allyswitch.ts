import type {ID, Move} from '@pkmn/data';
import type {Distribution} from '../probability';
import {branch, certain, map} from '../probability';
import {refuse} from '../refuse';
import type {Action, Battle, Participant} from '../state';
import {borneAt, clearAt, condition, counter, fainted, fresh, getCondition, sideVitals, vitalsAt, withSideVitals, writeAt} from '../state';
import {battleStateKey} from './secondary';
import {doubles, unseen} from './target';

export const ALLY_SWITCH = 'allyswitch' as ID;

const FIRST_COUNTER = 3;

const COUNTER_STEP = 3;

type Declared = {readonly [key: string]: unknown};

export type Switching = {
  readonly battle: Battle;
  readonly swapped: boolean;
};

function switchingKey(switching: Switching): string {
  return `${switching.swapped ? 'swapped' : 'stayed'}|${battleStateKey(switching.battle)}`;
}

function swappedPair<T>(items: readonly T[], a: number, b: number): readonly T[] {
  const first = items[a];
  const second = items[b];
  if (first === undefined || second === undefined) throw new Error(`no pair to swap at positions ${a} and ${b}`);
  const next = [...items];
  next[a] = second;
  next[b] = first;
  return next;
}

function partnerOf(place: Participant): Participant {
  return {side: place.side, position: place.position === 0 ? 1 : 0};
}

function followedAcross(action: Action, place: Participant, partner: Participant): Action {
  if (action.kind !== 'move') return action;
  const aimed = action.followed ?? action.declaredTarget;
  if (aimed === null || aimed.side !== place.side) return action;
  if (aimed.position === place.position) return {...action, followed: partner};
  return aimed.position === partner.position ? {...action, followed: place} : action;
}

export function swapped(battle: Battle, place: Participant): Battle {
  const partner = partnerOf(place);
  const side = sideVitals(battle, place.side);
  const moved = withSideVitals(battle, place.side, {...side, active: swappedPair(side.active, place.position, partner.position)});
  const sides: [readonly Action[], readonly Action[]] = [battle.commitment[0], battle.commitment[1]];
  sides[place.side] = swappedPair(sides[place.side], place.position, partner.position);
  const follow = (action: Action): Action => followedAcross(action, place, partner);
  return {...moved, commitment: [sides[0].map(follow), sides[1].map(follow)]};
}

function counterMax(battle: Battle): number {
  const declared = (battle.build.gen.conditions.get(ALLY_SWITCH) as unknown as Declared | undefined)?.['counterMax'];
  if (typeof declared !== 'number') refuse(`this generation gives "${ALLY_SWITCH}" no ceiling to read`);
  return declared;
}

function prepared(battle: Battle, place: Participant, move: Move): Distribution<Switching> {
  const gen = battle.build.gen;
  const cause = `the move "${move.name}"`;
  const held = getCondition(vitalsAt(battle, place).volatiles, ALLY_SWITCH);
  if (held === undefined) {
    const started = writeAt(battle, borneAt('volatile', place), condition(ALLY_SWITCH, {...fresh(gen, ALLY_SWITCH).state, counter: FIRST_COUNTER}), cause);
    return certain({battle: started, swapped: true}, switchingKey);
  }
  const odds = counter(held, 'counter') ?? 1;
  const duration = fresh(gen, ALLY_SWITCH).state['duration'];
  const raised = condition(ALLY_SWITCH, {...held.state, counter: odds < counterMax(battle) ? odds * COUNTER_STEP : odds, ...(duration === undefined ? {} : {duration})});
  return branch(
    [
      {value: {battle: writeAt(battle, borneAt('volatile', place), raised, cause), swapped: true}, weight: 1n},
      {value: {battle: clearAt(battle, borneAt('volatile', place), ALLY_SWITCH, cause), swapped: false}, weight: BigInt(odds - 1)},
    ],
    switchingKey
  );
}

function crossed(switching: Switching, place: Participant, move: Move): Switching {
  const {battle} = switching;
  if (!switching.swapped || !doubles(battle)) return {battle, swapped: false};
  if (unseen(battle, place.side)) refuse(`the move "${move.name}" swaps its user with an ally outside the projection`);
  if (fainted(vitalsAt(battle, partnerOf(place)))) return {battle, swapped: false};
  return {battle: swapped(battle, place), swapped: true};
}

export function allySwitched(battle: Battle, place: Participant, move: Move): Distribution<Switching> {
  return map(prepared(battle, place, move), switchingKey, switching => crossed(switching, place, move));
}
