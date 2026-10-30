import type {ID, Move} from '@pkmn/data';
import {consultedIn, defending, selfVitals} from '../mechanics';
import type {Breach, Engagement} from '../mechanics';
import type {Distribution} from '../probability';
import {branch} from '../probability';
import {refuse} from '../refuse';
import type {Battle, Participant} from '../state';
import {borneAt, clearAt, condition, counter, fresh, getCondition, hasCondition, vitalsAt, writeAt} from '../state';
import {battleStateKey} from './secondary';

const PROTECTION = 'protect' as ID;

const STALL = 'stall' as ID;

const FIRST_COUNTER = 3;

const COUNTER_STEP = 3;

type Declared = {readonly [key: string]: unknown};

export function breaching(view: Engagement, move: Move): Breach | null {
  if (move.flags['protect'] !== 1) return null;
  for (const {role, entry} of consultedIn(view, 'damage')) {
    if (role !== 'attacker') continue;
    const breach = entry.piercesProtect?.(view, move) ?? null;
    if (breach !== null) return breach;
  }
  return null;
}

export function piercedForAQuarter(view: Engagement, move: Move): boolean {
  return hasCondition(selfVitals(defending(view)).volatiles, PROTECTION) && breaching(view, move) === 'quarter';
}

function counterMax(battle: Battle): number {
  const declared = (battle.build.gen.conditions.get(STALL) as unknown as Declared | undefined)?.['counterMax'];
  if (typeof declared !== 'number') refuse(`this generation gives "${STALL}" no ceiling to read`);
  return declared;
}

export function stallRaised(battle: Battle, place: Participant, move: Move): Battle {
  const gen = battle.build.gen;
  const cause = `the move "${move.name}"`;
  const stall = getCondition(vitalsAt(battle, place).volatiles, STALL);
  if (stall === undefined) {
    return writeAt(battle, borneAt('volatile', place), condition(STALL, {...fresh(gen, STALL).state, counter: FIRST_COUNTER}), cause);
  }
  const current = counter(stall, 'counter') ?? 1;
  const next = current < counterMax(battle) ? current * COUNTER_STEP : current;
  const duration = fresh(gen, STALL).state['duration'];
  return writeAt(battle, borneAt('volatile', place), condition(STALL, {...stall.state, counter: next, ...(duration === undefined ? {} : {duration})}), cause);
}

function raised(battle: Battle, place: Participant, move: Move): Battle {
  return stallRaised(writeAt(battle, borneAt('volatile', place), fresh(battle.build.gen, PROTECTION), `the move "${move.name}"`), place, move);
}

export type Stalling = {
  readonly battle: Battle;
  readonly held: boolean;
};

function stallingKey(stalling: Stalling): string {
  return `${stalling.held ? 'held' : 'failed'}|${battleStateKey(stalling.battle)}`;
}

export type Queued = boolean | null;

export function stalled(battle: Battle, place: Participant, move: Move, queued: Queued): Distribution<Stalling> {
  const declared = (move as unknown as Declared)['volatileStatus'];
  if (declared !== PROTECTION) refuse(`the move "${move.name}" stalls with "${String(declared)}", which this does not model`);
  if (queued === null) {
    refuse(`the move "${move.name}" fails if nothing moves after it, and in doubles what moves last is outside the projection`);
  }
  if (!queued) return branch([{value: {battle, held: false}, weight: 1n}], stallingKey);
  const stall = getCondition(vitalsAt(battle, place).volatiles, STALL);
  const held: Stalling = {battle: raised(battle, place, move), held: true};
  if (stall === undefined) return branch([{value: held, weight: 1n}], stallingKey);
  const odds = BigInt(counter(stall, 'counter') ?? 1);
  const dropped: Stalling = {battle: clearAt(battle, borneAt('volatile', place), STALL, `the move "${move.name}"`), held: false};
  return branch(
    [
      {value: held, weight: 1n},
      {value: dropped, weight: odds - 1n},
    ],
    stallingKey
  );
}
