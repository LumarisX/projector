import type {ID, Move} from '@pkmn/data';
import {
  CONDITIONS,
  FREEZE,
  POWDER,
  acrossSides,
  consultedBy,
  consultedIn,
  defending,
  engagement,
  scope,
  selfVitals,
  statusStates,
  typeBlocks,
} from '../mechanics';
import type {BoostTable, Engagement, Landing, Participation} from '../mechanics';
import type {Distribution} from '../probability';
import {certain, evenly, flatMap, label, map} from '../probability';
import type {Battle, ConditionScalar, Participant} from '../state';
import {
  actionAt,
  borneAt,
  condition,
  fainted,
  hasCondition,
  places,
  pp,
  vitalsAt,
  vitalsKey,
  withActive,
  withPp,
  withStanding,
  withVitalsAt,
  withoutActive,
  writeAt,
} from '../state';
import {enduring, interceptors, struck} from './endure';
import {critical} from './crit';
import {damagesAt, typeModOf, weakened} from './damage';
import {eatenAt, updated} from './update';
import {declaredHits} from './hits';
import {lands} from './accuracy';
import {refuse} from '../refuse';
import {punished} from './punish';
import {backlashed, drained, recoiled, selfDropped, selfEffects, selfRaised, tolled, type SelfEffects} from './self';
import {pickpocketed, pilfered} from './steal';
import {knockedOut} from './faint';
import {stalled, type Queued} from './protect';
import {declaredMove, resolvedMoves} from './variant';
import {attacked, targeting} from './target';
import {boostingOf, carriedToTarget, declares, inflictingOf, opened, sets, settingOf, volatilingOf} from './conditions';
import {attempted, chosen} from './prevent';
import {failsToTry} from './try';
import {afflicted, battleStateKey, secondaries, takesStatus, takesVolatile, volatileStates} from './secondary';
import {shifted} from './boosts';
import {tryHit} from './tryhit';
import {restarted} from './restart';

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
          battle: struck(weakenedBattle(battle, view, move, {crit, typeMod}), target, enduring(chain, view, move, damage)),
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

function weakenedBattle(battle: Battle, view: Engagement, move: Move, landing: Landing): Battle {
  return weakened(view, move, landing) ? eatenAt(battle, view.target) : battle;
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
            const dropped = selfDropped(healed, place, effects);
            return map(
              flatMap(secondaries(dropped, place, target, move), battleStateKey, after => punished(after, place, target, move, dealt)),
              executionKey,
              after => ({...struck, battle: updated(after)})
            );
          })
    );
  }
  return running;
}

function delivered(
  battle: Battle,
  place: Participant,
  target: Participant,
  move: Move,
  declared: number,
  effects: SelfEffects
): Distribution<Execution> {
  const standing = places(battle).filter(held => !fainted(vitalsAt(battle, held)));
  return map(deliver(withStanding(battle, standing), place, target, move, declared, effects), executionKey, execution => ({
    ...execution,
    battle: restarted(withStanding(execution.battle, []), 'hits'),
  }));
}

export const NO_EFFECT: readonly string[] = ['celebrate', 'holdhands', 'splash'];

const PROTECT = 'protect' as ID;

function disablesItself(move: Move): boolean {
  return (move.flags as unknown as {readonly [flag: string]: number | undefined})['cantusetwice'] === 1;
}

function unmodelledEffect(battle: Battle, target: Participant, move: Move): string | null {
  const carried = carriedToTarget(move);
  if (carried !== null) return carried;
  const vitals = vitalsAt(battle, target);
  if (declares(move, 'thawsTarget') && vitals.status?.id === FREEZE) return 'thawsTarget';
  return declares(move, 'breaksProtect') && hasCondition(vitals.volatiles, PROTECT) ? 'breaksProtect' : null;
}

function settled(battle: Battle, landed: boolean): Distribution<Execution> {
  return label(label(certain({battle, landed}, executionKey), 'hits', 0), 'crits', 0);
}

function boostMove(battle: Battle, place: Participant, move: Move, wanted: BoostTable): Distribution<Execution> {
  const target = attacked(battle, place, move);
  if (fainted(vitalsAt(battle, target))) return noTarget(battle);
  const tried = tryHit(battle, place, move);
  if (tried.stopped) return settled(tried.battle, false);
  return flatMap(lands(battle, place, move), executionKey, landed => {
    if (!landed) return settled(battle, false);
    const shift = shifted(battle, place, target, move, wanted);
    return settled(shift.battle, shift.moved);
  });
}

type Declared = {readonly [key: string]: unknown};

function immuneByType(view: Engagement, move: Move): boolean {
  const ignores = (move as unknown as Declared)['ignoreImmunity'] ?? move.category === 'Status';
  if (ignores === true) return false;
  if (typeof ignores === 'object' && ignores !== null && (ignores as Declared)[move.type] === true) return false;
  const chart = view.state.build.gen.types.get(move.type);
  if (chart === undefined) refuse(`this generation has no type "${move.type}"`);
  return selfVitals(defending(view)).types.some(type => chart.effectiveness[type] === 0);
}

function immuneToPowder(view: Engagement, move: Move): boolean {
  if (move.flags['powder'] !== 1 || !acrossSides(view)) return false;
  return typeBlocks(view.state.build.gen.num, POWDER, selfVitals(defending(view)).types);
}

function stateKey(state: {readonly [key: string]: ConditionScalar}): string {
  return JSON.stringify(state);
}

function inflictMove(battle: Battle, place: Participant, move: Move, status: ID): Distribution<Execution> {
  const target = attacked(battle, place, move);
  if (fainted(vitalsAt(battle, target))) return noTarget(battle);
  const tried = tryHit(battle, place, move);
  if (tried.stopped) return settled(tried.battle, false);
  const view = engagement(battle, place, target);
  if (immuneByType(view, move) || immuneToPowder(view, move)) return settled(battle, false);
  return flatMap(lands(battle, place, move), executionKey, landed => {
    if (!landed || !takesStatus(view, move, status)) return settled(battle, false);
    return flatMap(evenly(statusStates(battle.build.gen, status), stateKey), executionKey, state =>
      settled(afflicted(battle, target, status, state, place, `the move "${move.name}"`), true)
    );
  });
}

type State = {readonly [key: string]: ConditionScalar};

function opening(battle: Battle, target: Participant, volatile: ID, state: State, queued: Queued): State {
  return CONDITIONS[volatile]?.opens?.(scope(battle, target), state, queued === true) ?? state;
}

function volatileMove(battle: Battle, place: Participant, move: Move, volatile: ID, queued: Queued): Distribution<Execution> {
  const target = attacked(battle, place, move);
  if (fainted(vitalsAt(battle, target))) return noTarget(battle);
  const tried = tryHit(battle, place, move);
  if (tried.stopped) return settled(tried.battle, false);
  const view = engagement(battle, place, target);
  return flatMap(lands(battle, place, move), executionKey, landed => {
    if (!landed || !takesVolatile(view, move, volatile)) return settled(battle, false);
    const started = opened(battle, target, volatile);
    return flatMap(evenly(volatileStates(started, volatile), stateKey), executionKey, state =>
      settled(writeAt(started, borneAt('volatile', target), condition(volatile, opening(started, target, volatile, state, queued)), `the move "${move.name}"`), true)
    );
  });
}

function stallMove(battle: Battle, place: Participant, move: Move, queued: Queued): Distribution<Execution> {
  return flatMap(stalled(battle, place, move, queued), executionKey, stalling => settled(stalling.battle, stalling.held));
}

function statusMove(battle: Battle, place: Participant, move: Move, queued: Queued): Distribution<Execution> {
  if (move.stallingMove === true) return stallMove(battle, place, move, queued);
  const at = targeting(battle, place, move).at;
  const setting = settingOf(move);
  if (setting !== null) {
    const after = sets(battle, at, move, setting, place);
    return after === null ? settled(battle, false) : settled(after, true);
  }
  const wanted = boostingOf(move);
  if (wanted !== null) return boostMove(battle, place, move, wanted);
  const inflicted = inflictingOf(move);
  if (inflicted !== null) return inflictMove(battle, place, move, inflicted);
  const volatile = volatilingOf(move);
  if (volatile !== null) return volatileMove(battle, place, move, volatile, queued);
  if (!NO_EFFECT.includes(move.id)) refuse(`the move "${move.name}" changes the battle in ways this does not model`);
  return settled(battle, true);
}

function failed(battle: Battle, place: Participant, effects: SelfEffects): Distribution<Execution> {
  return settled(backlashed(battle, place, effects, false, 0), false);
}

function noTarget(battle: Battle): Distribution<Execution> {
  return settled(battle, false);
}

function deductors(view: Engagement): readonly Participation[] {
  return consultedIn(view, 'pp').map(({entry}) => entry);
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
  return withVitalsAt(battle, place, withPp(vitals, action.slot, left));
}

function ignoresAbility(battle: Battle, place: Participant, move: Move): boolean {
  if ((move as unknown as Declared)['ignoreAbility'] === true) return true;
  const view = scope(battle, place);
  return consultedBy(view, 'breaks').some(({entry}) => entry.breaksAbilities?.(view, move) ?? false);
}

const CHOICE_LOCK = 'choicelock' as ID;

function locked(battle: Battle, place: Participant, move: Move): Battle {
  const view = scope(battle, place);
  if (!consultedBy(view, 'self').some(({entry}) => entry.locksChoice?.(view, move) ?? false)) return battle;
  if (hasCondition(vitalsAt(battle, place).volatiles, CHOICE_LOCK)) return battle;
  return writeAt(battle, borneAt('volatile', place), condition(CHOICE_LOCK, {move: move.id}), `the move "${move.name}"`);
}

function used(battle: Battle, place: Participant, queued: Queued): Distribution<Execution> {
  return flatMap(resolvedMoves(battle, place), executionKey, move => {
    const active = withActive(locked(battle, place, move), {user: place, ignoresAbility: ignoresAbility(battle, place, move), standing: []});
    return map(performed(active, place, move, queued), executionKey, execution => ({
      ...execution,
      battle: knockedOut(battle, restarted(withoutActive(execution.battle), 'action'), place, move),
    }));
  });
}

function performed(battle: Battle, place: Participant, move: Move, queued: Queued): Distribution<Execution> {
  if (disablesItself(move)) refuse(`the move "${move.name}" cannot be used twice in a row, and this models no disabled move slot`);
  if (move.category === 'Status') return statusMove(battle, place, move, queued);
  if (settingOf(move) !== null)
    refuse(`the move "${move.name}" sets something on a side or the field as well as dealing damage, which this does not model`);
  const target = attacked(battle, place, move);
  if (fainted(vitalsAt(battle, target))) return noTarget(battle);
  const carried = unmodelledEffect(battle, target, move);
  if (carried !== null) refuse(`the move "${move.name}" also applies "${carried}" to its target, which this does not model`);
  const effects = selfEffects(move);
  if (failsToTry(battle, place, move)) return failed(battle, place, effects);
  const tried = tryHit(battle, place, move);
  if (tried.stopped) return failed(tried.battle, place, effects);
  return flatMap(lands(battle, place, move), executionKey, landed =>
    landed
      ? flatMap(declaredHits(battle, place, move), executionKey, declared =>
          map(delivered(battle, place, target, move, declared, effects), executionKey, execution => {
            const dealt = dealtTo(battle, execution.battle, target);
            const picked = pickpocketed(updated(recoiled(execution.battle, place, effects, dealt)), place, target, move);
            const after = pilfered(tolled(picked, place, effects, dealt), place, target, move);
            return {...execution, battle: selfRaised(after, place, effects)};
          })
        )
      : failed(battle, place, effects)
  );
}

export function executeMove(battle: Battle, place: Participant, queued: Queued = true): Distribution<Execution> {
  chosen(battle, place, declaredMove(battle, place));
  return carriedOut(battle, place, queued);
}

export function carriedOut(battle: Battle, place: Participant, queued: Queued): Distribution<Execution> {
  const declared = declaredMove(battle, place);
  return flatMap(attempted(battle, place, declared), executionKey, attempt =>
    attempt.acts ? used(spend(attempt.battle, place), place, queued) : settled(attempt.battle, false)
  );
}
