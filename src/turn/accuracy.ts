import type {ID, Move} from '@pkmn/data';
import {CONDITIONS, attacking, borneBy, chain, defending, engagement, modify, onField, ownConditions, participation, truncate} from '../mechanics';
import type {Engagement, Participation} from '../mechanics';
import type {Distribution} from '../probability';
import {branch} from '../probability';
import {refuse} from '../refuse';
import type {Battle, BattleState, Participant} from '../state';
import {actionAt, buildAt, moveBuild, vitalsAt} from '../state';

const TOXIC = 'toxic' as ID;

const MAX_STAGE = 6;

export type Consulted = {
  readonly entry: Participation;
  readonly source: boolean;
};

function clamp(stage: number): number {
  return Math.max(-MAX_STAGE, Math.min(MAX_STAGE, stage));
}

export function consultedForAccuracy(view: Engagement): readonly Consulted[] {
  const attacker = attacking(view);
  const target = defending(view);
  const collected: Consulted[] = [];
  for (const entry of borneBy(attacker, 'accuracy')) collected.push({entry, source: true});
  for (const condition of ownConditions(attacker)) {
    collected.push({entry: participation(CONDITIONS, 'side condition', condition.id, 'accuracy'), source: true});
  }
  for (const entry of borneBy(target, 'accuracy')) collected.push({entry, source: false});
  for (const condition of ownConditions(target)) {
    collected.push({entry: participation(CONDITIONS, 'side condition', condition.id, 'accuracy'), source: false});
  }
  for (const entry of onField(target, 'accuracy')) collected.push({entry, source: false});
  return collected.sort((a, b) => (b.entry.accuracyOrder ?? 0) - (a.entry.accuracyOrder ?? 0));
}

function modified(view: Engagement, move: Move, accuracy: number): number {
  let modifier = 1;
  let value = accuracy;
  for (const {entry, source} of consultedForAccuracy(view)) {
    const effect = (source ? entry.sourceAccuracy : entry.accuracy)?.(view, move, value) ?? null;
    if (effect === null) continue;
    if (effect.kind === 'chain') modifier = chain(modifier, effect.modifier);
    else value = effect.value;
  }
  return modifier === 1 ? value : modify(value, modifier);
}

function ignoresBoosts(entries: readonly Participation[], view: Engagement): boolean {
  return entries.some(entry => entry.ignoresBoosts?.(view) ?? false);
}

export function accuracyStage(view: Engagement, move: Move): number {
  let stage = 0;
  if (!move.ignoreAccuracy && !ignoresBoosts(borneBy(defending(view), 'accuracy'), view)) {
    stage = clamp(vitalsAt(view.state, view.attacker).boosts.accuracy);
  }
  if (!move.ignoreEvasion && !ignoresBoosts(borneBy(attacking(view), 'accuracy'), view)) {
    stage = clamp(stage - vitalsAt(view.state, view.target).boosts.evasion);
  }
  return stage;
}

function neverMisses(view: Engagement, move: Move): boolean {
  const entries = [...borneBy(attacking(view), 'accuracy'), ...borneBy(defending(view), 'accuracy'), ...onField(defending(view), 'accuracy')];
  return entries.some(entry => entry.neverMisses?.(view, move) ?? false);
}

function bypassesAccuracy(view: Engagement, move: Move): boolean {
  if (move.alwaysHit === true) return true;
  if (move.target === 'self' && move.category === 'Status') return true;
  return move.id === TOXIC && view.state.build.gen.num >= 8 && vitalsAt(view.state, view.attacker).types.includes('Poison');
}

export function moveAccuracy(state: BattleState, attacker: Participant, target: Participant, move: Move): number | true {
  if (move.ohko) refuse(`the move "${move.name}" wins by a one-hit KO rule this does not model`);
  const view = engagement(state, attacker, target);
  let accuracy: number | true = move.accuracy;
  if (accuracy !== true) {
    accuracy = modified(view, move, accuracy);
    const stage = accuracyStage(view, move);
    if (stage > 0) accuracy = truncate((accuracy * (3 + stage)) / 3);
    else if (stage < 0) accuracy = truncate((accuracy * 3) / (3 - stage));
  }
  if (bypassesAccuracy(view, move)) return true;
  return neverMisses(view, move) ? true : accuracy;
}

export function lands(battle: Battle, place: Participant): Distribution<boolean> {
  const action = actionAt(battle.commitment, place);
  const move = moveBuild(buildAt(battle, place), action.slot).move;
  const accuracy = moveAccuracy(battle, place, action.target, move);
  const hits = accuracy === true ? 100 : Math.max(0, Math.min(100, accuracy));
  return branch(
    [
      {value: true, weight: BigInt(hits)},
      {value: false, weight: BigInt(100 - hits)},
    ],
    String
  );
}
