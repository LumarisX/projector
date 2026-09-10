import type {Move} from '@pkmn/data';
import {CONDITIONS, borneBy, defending, engagement, onField, ownConditions, participation} from '../mechanics';
import type {Endurance, Engagement, Participation} from '../mechanics';
import type {Distribution} from '../probability';
import {certain, evenly, flatMap, label} from '../probability';
import type {Battle, Participant} from '../state';
import {actionAt, buildAt, fainted, moveBuild, vitalsAt, vitalsKey, withHp, withVitalsAt} from '../state';
import {critical} from './crit';
import {damageAt, typeModOf} from './damage';
import {declaredHits} from './hits';
import {lands} from './accuracy';

const ROLLS = 16;

export type Execution = {
  readonly battle: Battle;
  readonly landed: boolean;
};

export function executionKey(execution: Execution): string {
  return `${execution.landed ? 'hit' : 'missed'}|${vitalsKey(execution.battle.vitals)}`;
}

function interceptors(view: Engagement): readonly Participation[] {
  const target = defending(view);
  const consulted: Participation[] = [...borneBy(target, 'hit')];
  for (const condition of ownConditions(target)) consulted.push(participation(CONDITIONS, 'side condition', condition.id, 'hit'));
  consulted.push(...onField(target, 'hit'));
  return consulted.sort((a, b) => (b.hitOrder ?? 0) - (a.hitOrder ?? 0));
}

export function endured(view: Engagement, move: Move, damage: number): Endurance {
  let taken = damage;
  let consumesItem = false;
  for (const entry of interceptors(view)) {
    const endurance = entry.damageTaken?.(view, move, taken) ?? null;
    if (endurance === null) continue;
    taken = endurance.damage;
    consumesItem = consumesItem || endurance.consumesItem;
  }
  return {damage: taken, consumesItem};
}

function struck(battle: Battle, place: Participant, target: Participant, move: Move, damage: number): Battle {
  const endurance = endured(engagement(battle, place, target), move, damage);
  const before = vitalsAt(battle, target);
  const after = withHp(before, Math.max(0, before.hp - endurance.damage));
  const consumed = endurance.consumesItem && after.item !== null ? {...after, item: null, lastItem: after.item} : after;
  return {...battle, ...withVitalsAt(battle, target, consumed)};
}

function oneHit(battle: Battle, place: Participant, target: Participant): Distribution<Execution> {
  const move = moveBuild(buildAt(battle, place), actionAt(battle.commitment, place).slot).move;
  const typeMod = typeModOf(battle, place);
  return label(
    flatMap(critical(battle, place), executionKey, crit =>
      label(
        evenly(
          [...Array(ROLLS).keys()].map(roll => ({
            battle: struck(battle, place, target, move, damageAt(battle, place, {crit, typeMod, roll})),
            landed: true,
          })),
          executionKey
        ),
        'crits',
        crit ? 1 : 0
      )
    ),
    'hits',
    1
  );
}

function deliver(battle: Battle, place: Participant, target: Participant, declared: number): Distribution<Execution> {
  let running: Distribution<Execution> = certain({battle, landed: true}, executionKey);
  for (let hit = 0; hit < declared; hit++) {
    running = flatMap(running, executionKey, execution =>
      fainted(vitalsAt(execution.battle, target)) ? certain(execution, executionKey) : oneHit(execution.battle, place, target)
    );
  }
  return running;
}

export function executeMove(battle: Battle, place: Participant): Distribution<Execution> {
  const target = actionAt(battle.commitment, place).target;
  return flatMap(lands(battle, place), executionKey, landed =>
    landed
      ? flatMap(declaredHits(battle, place), executionKey, declared => deliver(battle, place, target, declared))
      : label(label(certain({battle, landed: false}, executionKey), 'hits', 0), 'crits', 0)
  );
}
