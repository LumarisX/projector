import type {Move} from '@pkmn/data';
import {CONDITIONS, borneBy, defending, engagement, onField, ownConditions, participation} from '../mechanics';
import type {Endurance, Engagement, Participation} from '../mechanics';
import type {Distribution} from '../probability';
import {certain, flatMap, label, map} from '../probability';
import type {Battle, Participant} from '../state';
import {fainted, vitalsAt, vitalsKey, withHp, withVitalsAt} from '../state';
import {critical} from './crit';
import {damagesAt, typeModOf} from './damage';
import {declaredHits} from './hits';
import {lands} from './accuracy';
import {refuse} from '../refuse';
import {punished} from './punish';
import {backlashed, drained, selfEffects, type SelfEffects} from './self';
import {resolvedMoves} from './variant';
import {attacked, targeting} from './target';
import {sets, settingOf} from './conditions';
import {unprevented} from './prevent';
import {secondaries} from './secondary';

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

function enduring(chain: readonly Participation[], view: Engagement, move: Move, damage: number): Endurance {
  let taken = damage;
  let consumesItem = false;
  for (const entry of chain) {
    const endurance = entry.damageTaken?.(view, move, taken) ?? null;
    if (endurance === null) continue;
    taken = endurance.damage;
    consumesItem = consumesItem || endurance.consumesItem;
  }
  return {damage: taken, consumesItem};
}

export function endured(view: Engagement, move: Move, damage: number): Endurance {
  return enduring(interceptors(view), view, move, damage);
}

function struck(battle: Battle, target: Participant, endurance: Endurance): Battle {
  const before = vitalsAt(battle, target);
  const after = withHp(before, Math.max(0, before.hp - endurance.damage));
  const consumed = endurance.consumesItem && after.item !== null ? {...after, item: null, lastItem: after.item} : after;
  return {...battle, ...withVitalsAt(battle, target, consumed)};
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

export function executeMove(battle: Battle, place: Participant): Distribution<Execution> {
  return flatMap(resolvedMoves(battle, place), executionKey, move => {
    unprevented(battle, place, move);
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
