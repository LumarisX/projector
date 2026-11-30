import type {ID, Move} from '@pkmn/data';
import {chain, consultedIn, engagement, knobsOf, modify, truncate} from '../mechanics';
import type {AccuracyHook, Answering, Consulted, Engagement, Role} from '../mechanics';
import type {Distribution} from '../probability';
import {branch, certain} from '../probability';
import {refuse} from '../refuse';
import type {Battle, BattleState, Participant} from '../state';
import {recalled, vitalsAt} from '../state';

export const SURE_ON_A_RECALL: readonly string[] = ['pursuit'];
import {attacked} from './target';

const TOXIC = 'toxic' as ID;

const MAX_STAGE = 6;

function clamp(stage: number): number {
  return Math.max(-MAX_STAGE, Math.min(MAX_STAGE, stage));
}

export function consultedForAccuracy(view: Engagement): readonly Consulted[] {
  return [...consultedIn(view, 'accuracy')].sort((a, b) => (b.entry.accuracyOrder ?? 0) - (a.entry.accuracyOrder ?? 0));
}

function watchedBy(view: Engagement, role: Role): readonly Answering<'accuracy'>[] {
  return consultedIn(view, 'accuracy')
    .filter(consulted => consulted.role === role)
    .map(({entry}) => entry);
}

type Sharpening = {
  readonly order: number;
  readonly hook: AccuracyHook | undefined;
  readonly allied: boolean;
};

const UNORDERED_CHAIN = 2;

function sharpening(view: Engagement): readonly Sharpening[] {
  const own = consultedForAccuracy(view).map(({entry, role}) => ({
    order: entry.accuracyOrder ?? 0,
    hook: role === 'attacker' ? entry.sourceAccuracy : entry.accuracy,
    allied: false,
  }));
  const allied = consultedIn(view, 'allied')
    .filter(({role}) => role === 'attackerAlly')
    .map(({entry}) => ({order: entry.accuracyOrder ?? 0, hook: entry.allyAccuracy, allied: true}));
  return [...own, ...allied].sort((a, b) => b.order - a.order);
}

function modified(view: Engagement, move: Move, accuracy: number): number {
  let modifier = 1;
  let value = accuracy;
  let chained = 0;
  let fromAnAlly = false;
  for (const {hook, allied} of sharpening(view)) {
    const effect = hook?.(view, move, value) ?? null;
    if (effect === null) continue;
    if (effect.kind === 'chain') {
      modifier = chain(modifier, effect.modifier);
      chained++;
      fromAnAlly = fromAnAlly || allied;
    } else value = effect.value;
  }
  if (fromAnAlly && chained > UNORDERED_CHAIN) {
    refuse(`an ally's accuracy modifier joins ${chained - 1} others on "${move.name}", and their order is decided by speed, which this does not model`);
  }
  return modifier === 1 ? value : modify(value, modifier);
}

function ignoresBoosts(entries: readonly Answering<'accuracy'>[], view: Engagement): boolean {
  return entries.some(entry => entry.ignoresBoosts?.(view) ?? false);
}

function ignoresEvasion(entries: readonly Answering<'accuracy'>[], view: Engagement, move: Move): boolean {
  return entries.some(entry => entry.ignoresEvasion?.(view, move) ?? false);
}

export function accuracyStage(view: Engagement, move: Move): number {
  let stage = 0;
  if (!move.ignoreAccuracy && !ignoresBoosts(watchedBy(view, 'target'), view)) {
    stage = clamp(vitalsAt(view.state, view.attacker).boosts.accuracy);
  }
  if (!move.ignoreEvasion && !ignoresBoosts(watchedBy(view, 'attacker'), view) && !ignoresEvasion(watchedBy(view, 'attacker'), view, move)) {
    stage = clamp(stage - vitalsAt(view.state, view.target).boosts.evasion);
  }
  return stage;
}

function neverMisses(view: Engagement, move: Move): boolean {
  return consultedIn(view, 'accuracy').some(({entry}) => entry.neverMisses?.(view, move) ?? false);
}

function bypassesAccuracy(view: Engagement, move: Move): boolean {
  if (move.alwaysHit === true) return true;
  if (move.target === 'self' && move.category === 'Status') return true;
  return move.id === TOXIC && knobsOf(view.state).toxicSure && vitalsAt(view.state, view.attacker).types.includes('Poison');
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

function turnedAway(view: Engagement, move: Move): boolean {
  return watchedBy(view, 'attacker').some(entry => entry.turnsAway?.(view, move) ?? false);
}

export function lands(battle: Battle, place: Participant, move: Move, target: Participant = attacked(battle, place, move)): Distribution<boolean> {
  const view = engagement(battle, place, target);
  if (turnedAway(view, move)) return certain(false, String);
  const accuracy = SURE_ON_A_RECALL.includes(move.id) && recalled(battle, target) ? true : moveAccuracy(battle, place, target, move);
  const hits = accuracy === true ? 100 : Math.max(0, Math.min(100, accuracy));
  return branch(
    [
      {value: true, weight: BigInt(hits)},
      {value: false, weight: BigInt(100 - hits)},
    ],
    String
  );
}
