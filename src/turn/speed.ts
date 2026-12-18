import type {ID} from '@pkmn/data';
import {chain, consultedBy, modify, participation, scope, tablesOf, truncate, type Answering, type Scope} from '../mechanics';
import {foeConditions} from '../mechanics';
import type {BattleState, Participant} from '../state';
import {buildAt, vitalsAt} from '../state';

const BOOST_TABLE = [1, 1.5, 2, 2.5, 3, 3.5, 4];

const TRICK_ROOM = 'trickroom' as ID;

const SPEED_CAP = 10000;

export function boosted(stat: number, stage: number): number {
  const clamped = Math.max(-6, Math.min(6, stage));
  const factor = BOOST_TABLE[Math.abs(clamped)];
  if (factor === undefined) throw new Error(`no boost multiplier for stage ${clamped}`);
  return clamped >= 0 ? Math.floor(stat * factor) : Math.floor(stat / factor);
}

export function consultedForSpeed(view: Scope): readonly Answering<'speed'>[] {
  for (const condition of foeConditions(view)) participation(tablesOf(view.state).conditions, 'side condition', condition.id, 'speed');
  return consultedBy(view, 'speed')
    .map(({entry}) => entry)
    .sort((a, b) => (b.speedOrder ?? 0) - (a.speedOrder ?? 0));
}

export function actionSpeed(state: BattleState, place: Participant): number {
  const speed = statSpeed(state, place);
  const reversed = state.vitals.field.pseudoWeather.some(condition => condition.id === TRICK_ROOM);
  return truncate(reversed ? SPEED_CAP - speed : speed, 13);
}

export function statSpeed(state: BattleState, place: Participant): number {
  const view = scope(state, place);
  let speed = boosted(buildAt(state, place).stats.spe, vitalsAt(state, place).boosts.spe);
  let modifier = 1;
  for (const entry of consultedForSpeed(view)) {
    const effect = entry.speed?.(view) ?? null;
    if (effect === null) continue;
    if (effect.kind === 'chain') {
      modifier = chain(modifier, effect.modifier);
      continue;
    }
    if (modifier !== 1) speed = modify(speed, modifier);
    modifier = 1;
    speed = effect.apply(speed);
  }
  if (modifier !== 1) speed = modify(speed, modifier);
  return speed > SPEED_CAP ? SPEED_CAP : speed;
}
