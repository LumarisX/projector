import type {Move} from '@pkmn/data';
import {CONDITIONS, borneBy, defending, engagement, onField, ownConditions, participation} from '../mechanics';
import type {Engagement, Participation} from '../mechanics';
import type {Distribution} from '../probability';
import {certain, flatMap, label, map} from '../probability';
import type {Battle, Participant} from '../state';
import {actionAt, fainted, pp, vitalsAt, vitalsKey, withPp, withVitalsAt} from '../state';
import {enduring, interceptors, struck} from './endure';
import {critical} from './crit';
import {damagesAt, typeModOf} from './damage';
import {declaredHits} from './hits';
import {lands} from './accuracy';
import {refuse} from '../refuse';
import {punished} from './punish';
import {backlashed, drained, selfEffects, type SelfEffects} from './self';
import {declaredMove, resolvedMoves} from './variant';
import {attacked, targeting} from './target';
import {sets, settingOf} from './conditions';
import {attempted} from './prevent';
import {secondaries} from './secondary';

export type Execution = {
  readonly battle: Battle;
  readonly landed: boolean;
};

export function executionKey(execution: Execution): string {
  return `${execution.landed ? 'hit' : 'missed'}|${vitalsKey(execution.battle.vitals)}`;
}

function oneHit(battle: Battle, place: Participant, target: Participant, move: Move): Distribution<Execution> {
  const typeMod = typeModOf(battle, place, move);
  const view = engagement(battle, place, target);
  const chain = interceptors(view);
  return label(
    flatMap(critical(battle, place, move), executionKey, crit =>
      label(
        map(damagesAt(battle, place, move, {crit, typeMod}), executionKey, damage => ({
          battle: struck(battle, target, enduring(chain, view, move, damage)),
          landed: true,
        })),
        'crits',
        crit ? 1 : 0
      )
    ),
    'hits',
    1
  );
}

function dealtTo(before: Battle, after: Battle, target: Participant): number {
  return vitalsAt(before, target).hp - vitalsAt(after, target).hp;
}

function deliver(
  battle: Battle,
  place: Participant,
  target: Participant,
  move: Move,
  declared: number,
  effects: SelfEffects
): Distribution<Execution> {
  let running: Distribution<Execution> = certain({battle, landed: true}, executionKey);
  for (let hit = 0; hit < declared; hit++) {
    running = flatMap(running, executionKey, execution =>
      fainted(vitalsAt(execution.battle, target)) || fainted(vitalsAt(execution.battle, place))
        ? certain(execution, executionKey)
        : flatMap(oneHit(execution.battle, place, target, move), executionKey, struck => {
            const dealt = dealtTo(execution.battle, struck.battle, target);
            const healed = drained(struck.battle, place, effects, dealt);
            const answered = punished(healed, place, target, effects.move, dealt);
            return map(secondaries(answered, place, target, move), executionKey, after => ({...struck, battle: after}));
          })
    );
  }
  return running;
}

export const NO_EFFECT: readonly string[] = ['celebrate', 'holdhands', 'splash'];

function settled(battle: Battle, landed: boolean): Distribution<Execution> {
  return label(label(certain({battle, landed}, executionKey), 'hits', 0), 'crits', 0);
}

function statusMove(battle: Battle, place: Participant, move: Move): Distribution<Execution> {
  const at = targeting(battle, place, move).at;
  const setting = settingOf(move);
  if (setting === null) {
    if (!NO_EFFECT.includes(move.id)) refuse(`the move "${move.name}" changes the battle in ways this does not model`);
    return settled(battle, true);
  }
  const after = sets(battle, at, move, setting);
  return after === null ? settled(battle, false) : settled(after, true);
}

function failed(battle: Battle, place: Participant, effects: SelfEffects): Distribution<Execution> {
  return settled(backlashed(battle, place, effects, false, 0), false);
}

function noTarget(battle: Battle): Distribution<Execution> {
  return settled(battle, false);
}

function deductors(view: Engagement): readonly Participation[] {
  const target = defending(view);
  const consulted: Participation[] = [...borneBy(target, 'pp')];
  for (const condition of ownConditions(target)) consulted.push(participation(CONDITIONS, 'side condition', condition.id, 'pp'));
  consulted.push(...onField(target, 'pp'));
  return consulted;
}

export function ppCost(battle: Battle, place: Participant): number {
  const move = declaredMove(battle, place);
  let cost = 1;
  for (const pressured of targeting(battle, place, move).pressured) {
    const view = engagement(battle, place, pressured);
    for (const entry of deductors(view)) cost += entry.deductPP?.(view, move) ?? 0;
  }
  return cost;
}

function spend(battle: Battle, place: Participant): Battle {
  const action = actionAt(battle.commitment, place);
  const vitals = vitalsAt(battle, place);
  const remaining = pp(vitals, action.slot);
  if (remaining === 0) {
    const move = declaredMove(battle, place);
    refuse(`the move "${move.name}" has no pp left, and a Pokemon out of pp Struggles, which this does not model`);
  }
  const left = Math.max(0, remaining - ppCost(battle, place));
  return {...battle, ...withVitalsAt(battle, place, withPp(vitals, action.slot, left))};
}

function used(battle: Battle, place: Participant): Distribution<Execution> {
  return flatMap(resolvedMoves(battle, place), executionKey, move => {
    if (move.category === 'Status') return statusMove(battle, place, move);
    if (settingOf(move) !== null)
      refuse(`the move "${move.name}" sets something on a side or the field as well as dealing damage, which this does not model`);
    const target = attacked(battle, place, move);
    if (fainted(vitalsAt(battle, target))) return noTarget(battle);
    const effects = selfEffects(move);
    return flatMap(lands(battle, place, move), executionKey, landed =>
      landed
        ? flatMap(declaredHits(battle, place, move), executionKey, declared =>
            map(deliver(battle, place, target, move, declared, effects), executionKey, execution => ({
              ...execution,
              battle: backlashed(execution.battle, place, effects, true, dealtTo(battle, execution.battle, target)),
            }))
          )
        : failed(battle, place, effects)
    );
  });
}

export function executeMove(battle: Battle, place: Participant): Distribution<Execution> {
  const declared = declaredMove(battle, place);
  return flatMap(attempted(battle, place, declared), executionKey, attempt =>
    attempt.acts ? used(spend(attempt.battle, place), place) : settled(attempt.battle, false)
  );
}
