import type {ID, Move} from '@pkmn/data';
import {FREEZE, consultedBy, consultedIn, engagement, scope} from '../mechanics';
import type {Answering, Engagement, Landing} from '../mechanics';
import type {Distribution} from '../probability';
import {certain, flatMap, label, map} from '../probability';
import type {Action, Battle, Participant, SideIndex, Target} from '../state';
import {
  atSlot,
  moveActionAt,
  borneAt,
  buildAt,
  clearAt,
  condition,
  counter,
  fainted,
  getCondition,
  hasCondition,
  samePlace,
  slotAt,
  withMoved,
  places,
  pp,
  vitalsAt,
  withActive,
  withAbilityState,
  withLastMove,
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
import {formeShifted} from './forme';
import {priorityOf} from './order';
import {bonded, bondedHit, declaredHits} from './hits';
import {lands} from './accuracy';
import {refuse} from '../refuse';
import {punished, punishedAll} from './punish';
import {backlashed, drained, drainedBySubstitute, recoiled, selfDropped, selfEffects, selfRaised, tolled, type SelfEffects} from './self';
import {symbiotic} from './symbiosis';
import {pickpocketed, pilfered, suppressedBy} from './steal';
import {fallen, inherited, knockedOut} from './faint';
import type {Queued} from './protect';
import {declaredMove, resolvedFrom, resolvedMoves} from './variant';
import {wipedOut} from './residual';
import {modified} from './modify';
import {attacked, doubles, struckBy, targeting} from './target';
import {carriedToTarget, declares, settingOf} from './conditions';
import {carded, forcesSwitch, pulled} from './drag';
import {buttoned, exited} from './eject';
import {attempted, chosen} from './prevent';
import {failsToTry} from './try';
import {battleStateKey, secondaries} from './secondary';
import {copiesApplied, shifted} from './boosts';
import {SUBSTITUTE, behindSubstitute, tryHit} from './tryhit';
import {restarted} from './restart';
import {bystanding} from './bystanders';
import {immuneByType} from './immunity';
import {ignoresAbility} from './breaks';
import {ALLY_SWITCH} from './allyswitch';
import {executionKey, landedAmong, noTarget, settled, type Execution} from './execution';
import {typeShifted} from './protean';
import {preparesItself, statusMove} from './statusmoves';

export {executionKey, type Execution} from './execution';

function oneHit(battle: Battle, place: Participant, target: Participant, move: Move, firstHit: Battle): Distribution<Execution> {
  const typeMod = typeModOf(battle, place, move, target, firstHit);
  const view = engagement(battle, place, target);
  const chain = interceptors(view);
  return label(
    flatMap(critical(battle, place, move), executionKey, crit =>
      label(
        map(damagesAt(battle, place, move, {crit, typeMod}), executionKey, damage => ({
          battle: critAnswered(struck(weakenedBattle(battle, view, move, {crit, typeMod}), target, enduring(chain, view, move, damage)), place, target, move, crit),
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

function withheldBy(battle: Battle, place: Participant, targets: readonly Participant[], move: Move, declared: number): readonly Participant[] {
  if (move.multihit !== undefined || declared > 1 || suppressedBy(battle, place, move)) return [];
  return targets.filter(target => !samePlace(target, place));
}

function halfway(battle: Battle, place: Participant, target: Participant, move: Move, dealt: number): Battle {
  if (samePlace(place, target) || dealt <= 0 || suppressedBy(battle, place, move)) return battle;
  const vitals = vitalsAt(battle, target);
  const half = buildAt(battle, target).stats.hp / 2;
  if (fainted(vitals) || vitals.hp > half || vitals.hp + dealt <= half) return battle;
  const view = engagement(battle, place, target);
  for (const {role, entry} of consultedIn(view, 'hit')) {
    const boosts = role === 'target' ? (entry.halfway?.(view, move) ?? null) : null;
    if (boosts !== null) return shifted(battle, target, target, move, boosts).battle;
  }
  return battle;
}

function critAnswered(battle: Battle, place: Participant, target: Participant, move: Move, crit: boolean): Battle {
  if (!crit || fainted(vitalsAt(battle, target))) return battle;
  const view = engagement(battle, place, target);
  for (const {role, entry} of consultedIn(view, 'hit')) {
    const boosts = role === 'target' ? (entry.critTaken?.(view, move) ?? null) : null;
    if (boosts !== null) return shifted(battle, target, target, move, boosts).battle;
  }
  return battle;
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
  const bond = bonded(battle, place, move);
  for (let hit = 0; hit < declared; hit++) {
    const striking = bond && hit > 0 ? bondedHit(move) : move;
    running = flatMap(running, executionKey, execution =>
      fainted(vitalsAt(execution.battle, target)) || fainted(vitalsAt(execution.battle, place))
        ? certain(execution, executionKey)
        : flatMap(oneHit(execution.battle, place, target, striking, battle), executionKey, struck => {
            const dealt = dealtTo(execution.battle, struck.battle, target);
            const healed = drained(struck.battle, place, effects, dealt, target);
            const dropped = selfDropped(healed, place, effects);
            return map(
              flatMap(secondaries(dropped, place, target, move), battleStateKey, after =>
                punished(forcesSwitch(move) ? pulled(after, place, target).battle : after, place, target, move, dealt, execution.battle)
              ),
              executionKey,
              after => ({...struck, battle: updated(after, 'turn', withheldBy(battle, place, [target], move, declared))})
            );
          })
    );
  }
  return running;
}

function strikes(start: Battle, battle: Battle, place: Participant, move: Move, targets: readonly Participant[], crits: number): Distribution<Execution> {
  const [target, ...rest] = targets;
  if (target === undefined) return label(certain({battle, landed: true}, executionKey), 'crits', crits);
  const typeMod = typeModOf(start, place, move, target);
  const view = engagement(start, place, target);
  const chain = interceptors(view);
  return flatMap(critical(start, place, move, target), executionKey, crit =>
    flatMap(damagesAt(start, place, move, {crit, typeMod}, target), executionKey, damage => {
      const hit = critAnswered(struck(weakenedBattle(battle, view, move, {crit, typeMod}), target, enduring(chain, view, move, damage)), place, target, move, crit);
      return strikes(start, hit, place, move, rest, crits + (crit ? 1 : 0));
    })
  );
}

function spreadHit(battle: Battle, place: Participant, move: Move, landed: readonly Participant[], effects: SelfEffects): Distribution<Execution> {
  const start = withStanding(
    battle,
    places(battle).filter(held => !fainted(vitalsAt(battle, held)))
  );
  return label(
    flatMap(strikes(start, start, place, move, landed, 0), executionKey, hit => {
      const hits = landed.map(target => ({target, dealt: dealtTo(start, hit.battle, target)}));
      const total = hits.reduce((sum, {dealt}) => sum + dealt, 0);
      const healed = hits.reduce((running, {target, dealt}) => drained(running, place, effects, dealt, target), hit.battle);
      let running = certain(selfDropped(healed, place, effects), battleStateKey);
      for (const target of landed) running = flatMap(running, battleStateKey, next => secondaries(next, place, target, move));
      return map(
        flatMap(running, battleStateKey, next => punishedAll(next, place, move, hits, start)),
        executionKey,
        after => {
          const held = withheldBy(start, place, landed, move, 1);
          const done = restarted(withStanding(updated(exited(start, after, place), 'turn', held), []), 'hits');
          const recoil = updated(exited(done, recoiled(done, place, effects, total), place), 'turn', held);
          const halved = hits.reduce(
            (running, {target, dealt}) => recolored(halfway(running, place, target, move, dealt), place, target, move),
            recoil
          );
          const exiting = suppressedBy(halved, place, move) ? [] : landed.filter(target => exited(start, halved, target) !== halved);
          if (exiting.length > 1) refuse(`the move "${move.name}" drops two Pokemon that leave when hurt to half at once, an order this does not model`);
          const left = exiting.reduce((running, target) => exited(start, running, target), halved);
          return {battle: selfRaised(exited(left, tolled(left, place, effects, total), place), place, effects), landed: true};
        }
      );
    }),
    'hits',
    1
  );
}

function stealsInSpread(battle: Battle, place: Participant, targets: readonly Participant[], move: Move): void {
  for (const target of targets) {
    if (pickpocketed(battle, place, target, move) !== battle || pilfered(battle, place, target, move) !== battle) {
      refuse(`an item changes hands from "${move.name}" hitting more than one Pokemon, and which goes first is an order this does not model`);
    }
  }
}

function spreadPerformed(battle: Battle, place: Participant, move: Move, targets: readonly Participant[]): Distribution<Execution> {
  if (move.multihit !== undefined) refuse(`the move "${move.name}" hits more than once and more than one Pokemon, which this does not model`);
  if (forcesSwitch(move)) refuse(`the move "${move.name}" forces out more than one Pokemon, which this does not model`);
  if (targets.some(target => carded(battle, place, target, move) !== battle)) {
    refuse(`the move "${move.name}" strikes a Red Card holder among several targets, an order this does not model`);
  }
  if (targets.some(target => buttoned(battle, place, target, move) !== battle)) {
    refuse(`the move "${move.name}" strikes an Eject Button holder among several targets, an order this does not model`);
  }
  for (const target of targets) {
    const carried = unmodelledEffect(battle, target, move);
    if (carried !== null) refuse(`the move "${move.name}" also applies "${carried}" to its target, which this does not model`);
  }
  stealsInSpread(battle, place, targets, move);
  const effects = selfEffects(move);
  if (failsToTry(battle, place, move)) return failed(battle, place, effects);
  let tried = typeShifted(battle, place, move);
  const open: Participant[] = [];
  for (const target of targets) {
    const attempt = tryHit(tried, place, move, target);
    tried = attempt.battle;
    if (!attempt.stopped && !immuneByType(engagement(tried, place, target), move)) open.push(target);
  }
  if (open.some(target => behindSubstitute(tried, place, target, move))) {
    refuse(`"${move.name}" strikes a Substitute among several targets, which this does not model yet`);
  }
  if (open.length === 0) return failed(tried, place, effects);
  return flatMap(landedAmong(tried, place, move, open), executionKey, landed =>
    landed.length === 0 ? failed(tried, place, effects) : spreadHit(primed(tried, place, landed, move), place, move, landed, effects)
  );
}

function primed(battle: Battle, place: Participant, landed: readonly Participant[], move: Move): Battle {
  let next = battle;
  for (const target of landed) {
    const view = engagement(next, place, target);
    for (const {entry} of consultedBy(scope(next, place), 'self')) {
      const shift = entry.sourcePrimaryHit?.(view, move) ?? null;
      if (shift !== null) next = formeShifted(next, place, shift);
    }
  }
  return next;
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

const PROTECT = 'protect' as ID;

function unmodelledEffect(battle: Battle, target: Participant, move: Move): string | null {
  const carried = carriedToTarget(move);
  if (carried !== null) return carried;
  const vitals = vitalsAt(battle, target);
  if (declares(move, 'thawsTarget') && vitals.status?.id === FREEZE) return 'thawsTarget';
  return declares(move, 'breaksProtect') && hasCondition(vitals.volatiles, PROTECT) ? 'breaksProtect' : null;
}

function failed(battle: Battle, place: Participant, effects: SelfEffects): Distribution<Execution> {
  return settled(backlashed(battle, place, effects, false, 0), false);
}

function deductors(view: Engagement): readonly Answering<'pp'>[] {
  return consultedIn(view, 'pp').map(({entry}) => entry);
}

export function ppCost(battle: Battle, place: Participant): number {
  const move = modified(battle, place, declaredMove(battle, place));
  let cost = 1;
  for (const pressured of targeting(battle, place, move).pressured) {
    const view = engagement(battle, place, pressured);
    for (const entry of deductors(view)) cost += entry.deductPP?.(view, move) ?? 0;
  }
  return cost;
}

function spend(battle: Battle, place: Participant): Battle {
  const action = moveActionAt(battle.commitment, place);
  const vitals = vitalsAt(battle, place);
  const remaining = pp(vitals, action.slot);
  if (remaining === 0) {
    const move = declaredMove(battle, place);
    refuse(`the move "${move.name}" has no pp left, and a Pokemon out of pp Struggles, which this does not model`);
  }
  const left = Math.max(0, remaining - ppCost(battle, place));
  return withVitalsAt(battle, place, withLastMove(withPp(vitals, action.slot, left), declaredMove(battle, place).id));
}

const CHOICE_LOCK = 'choicelock' as ID;

function abilityLocked(battle: Battle, place: Participant, move: Move): Battle {
  const view = scope(battle, place);
  if (move.id === STRUGGLE || !consultedBy(view, 'self').some(({site, entry}) => site === 'ability' && entry.locksAbility === true)) return battle;
  const vitals = vitalsAt(battle, place);
  const lock = vitals.abilityState['choiceLock'];
  if (typeof lock === 'string' && lock !== '') return battle;
  return withVitalsAt(battle, place, withAbilityState(vitals, {choiceLock: move.id}));
}

const STRUGGLE = 'struggle';

function locked(battle: Battle, place: Participant, move: Move): Battle {
  return itemLocked(abilityLocked(stanceTaken(battle, place, move), place, move), place, move);
}

function stanceTaken(battle: Battle, place: Participant, move: Move): Battle {
  const view = scope(battle, place);
  for (const {entry} of consultedBy(view, 'self')) {
    const shift = entry.stance?.(view, move) ?? null;
    if (shift !== null) return formeShifted(battle, place, shift);
  }
  return battle;
}

function itemLocked(battle: Battle, place: Participant, move: Move): Battle {
  const view = scope(battle, place);
  if (!consultedBy(view, 'self').some(({entry}) => entry.locksChoice?.(view, move) ?? false)) return battle;
  if (hasCondition(vitalsAt(battle, place).volatiles, CHOICE_LOCK)) return battle;
  return writeAt(battle, borneAt('volatile', place), condition(CHOICE_LOCK, {move: move.id}), `the move "${move.name}"`);
}

function expired(battle: Battle, place: Participant, move: Move): Battle {
  const view = scope(battle, place);
  return consultedBy(view, 'self')
    .filter(({site, entry}) => site === 'volatile' && (entry.expires?.(view, move) ?? false))
    .reduce((next, {id}) => clearAt(next, borneAt('volatile', place), id, `the move "${move.name}"`), battle);
}

const BOUNCED_AIMS: readonly string[] = ['normal', 'any', 'adjacentFoe', 'allAdjacentFoes', 'randomNormal'];

function bouncedBy(battle: Battle, place: Participant, move: Move): Participant | null {
  if (move.flags['reflectable'] !== 1) return null;
  const bouncing = places(battle).filter(foe => {
    if (foe.side === place.side || fainted(vitalsAt(battle, foe))) return false;
    const view = engagement(battle, place, foe);
    return consultedIn(view, 'hit').some(({role, entry}) => role === 'target' && (entry.bounces?.(view) ?? false));
  });
  const holder = bouncing[0];
  if (holder === undefined) return null;
  if (doubles(battle)) refuse(`"${move.name}" may bounce off Magic Bounce in doubles, where it lands depends on aims this does not track`);
  if (move.target === 'foeSide') refuse(`"${move.name}" bounces off Magic Bounce onto its user's side, which this does not model`);
  if (!BOUNCED_AIMS.includes(move.target)) return null;
  const view = engagement(battle, place, holder);
  const priority = priorityOf(battle, place, move);
  if (consultedIn(view, 'hit').some(({entry}) => entry.shields?.(view, move, priority) ?? false)) return null;
  return holder;
}

function bounced(battle: Battle, holder: Participant, move: Move): Distribution<Execution> {
  const view = scope(battle, holder);
  if (consultedBy(view, 'self').some(({entry}) => entry.locksChoice?.(view, move) ?? false)) {
    refuse(`a choice item locks a Magic Bounce holder into the move it bounces, which this does not model`);
  }
  const original = battle.active;
  const active = {user: holder, ignoresAbility: ignoresAbility(battle, holder, move), standing: [], pending: original?.pending ?? []};
  return map(statusMove(withActive(battle, active), holder, move, false), executionKey, execution => ({
    battle: original === undefined ? withoutActive(execution.battle) : withActive(execution.battle, original),
    landed: false,
  }));
}

function forbidden(battle: Battle, place: Participant, move: Move): boolean {
  const view = scope(battle, place);
  return consultedBy(view, 'prevent').some(({entry}) => entry.forbidsMove?.(view, move) ?? false);
}

function hitUpdated(execution: Execution, move: Move): Battle {
  return move.category === 'Status' && execution.landed ? updated(execution.battle) : execution.battle;
}

function usedAs(battle: Battle, place: Participant, move: Move, queued: Queued, pending: readonly Participant[], external: boolean): Distribution<Execution> {
  const active = withActive(locked(battle, place, move), {user: place, ignoresAbility: ignoresAbility(battle, place, move), standing: [], pending});
  return map(performed(active, place, move, queued), executionKey, execution => {
    const after = inherited(
      battle,
      knockedOut(battle, fallen(battle, restarted(withoutActive(expired(hitUpdated(execution, move), place, move)), 'action')), place, move)
    );
    return {...execution, battle: copiesApplied(external ? after : withMoved(after, slotAt(battle, place)))};
  });
}

function used(battle: Battle, place: Participant, queued: Queued, pending: readonly Participant[]): Distribution<Execution> {
  return flatMap(resolvedMoves(battle, place), executionKey, move =>
    flatMap(usedAs(battle, place, move, queued, pending, false), executionKey, execution => danced(battle, execution, place, move, queued, pending))
  );
}

function dances(battle: Battle, place: Participant): boolean {
  const view = scope(battle, place);
  return consultedBy(view, 'copy').some(({entry}) => entry.dances === true);
}

function dancersAfter(battle: Battle, user: Participant): readonly Participant[] {
  const dancers = places(battle).filter(held => !samePlace(held, user) && !fainted(vitalsAt(battle, held)) && dances(battle, held));
  const speedOf = (held: Participant): number => buildAt(battle, held).stats.spe;
  const ordered = [...dancers].sort((a, b) => speedOf(a) - speedOf(b));
  for (let index = 1; index < ordered.length; index++) {
    if (speedOf(ordered[index - 1]!) === speedOf(ordered[index]!)) {
      refuse(`two Dancers with the same speed copy a dance in an order set by how long each has had the ability, which this does not track`);
    }
  }
  return ordered;
}

function firstAim(battle: Battle, user: Participant, move: Move): Participant {
  const at = targeting(battle, user, move).at;
  if (at.kind !== 'slot') return user;
  const declared = moveActionAt(battle.commitment, user).declaredTarget;
  if (declared !== null && !samePlace(declared, at.place) && doubles(battle)) {
    refuse(`"${move.name}" was drawn away from where it was aimed, and which of the two an ally Dancer copies it at is not modelled`);
  }
  return at.place;
}

const AIMED_AT_ONE: readonly string[] = ['normal', 'adjacentFoe', 'any'];

function withAction(battle: Battle, place: Participant, action: Action): Battle {
  const replaced = (side: readonly Action[], index: SideIndex): readonly Action[] =>
    index === place.side ? side.map((held, position) => (position === place.position ? action : held)) : side;
  return {...battle, commitment: [replaced(battle.commitment[0], 0), replaced(battle.commitment[1], 1)]};
}

function dancedBy(battle: Battle, dancer: Participant, user: Participant, aimed: Participant, move: Move, queued: Queued, pending: readonly Participant[]): Distribution<Battle> {
  const base = battle.build.gen.moves.get(move.id);
  if (base === undefined) throw new Error(`this generation has no move "${move.id}" to dance`);
  const own = moveActionAt(battle.commitment, dancer);
  const target = aimed.side !== dancer.side && user.side === dancer.side ? aimed : user;
  const copying = withAction(battle, dancer, {kind: 'move', slot: own.slot, mega: false, declaredTarget: AIMED_AT_ONE.includes(base.target) ? target : null});
  const restored = (after: Battle): Battle => withAction(after, dancer, own);
  return flatMap(attempted(copying, dancer, base), battleStateKey, attempt => {
    if (!attempt.acts) return certain(restored(fallen(copying, expired(attempt.battle, dancer, base))), battleStateKey);
    return flatMap(resolvedFrom(attempt.battle, dancer, base), battleStateKey, danced =>
      map(usedAs(attempt.battle, dancer, danced, queued, pending, true), battleStateKey, execution => restored(execution.battle))
    );
  });
}

function danced(
  before: Battle,
  execution: Execution,
  user: Participant,
  move: Move,
  queued: Queued,
  pending: readonly Participant[]
): Distribution<Execution> {
  if (move.flags['dance'] !== 1 || !execution.landed) return certain(execution, executionKey);
  const dancers = dancersAfter(execution.battle, user);
  if (dancers.length === 0) return certain(execution, executionKey);
  const aimed = firstAim(before, user, move);
  let running: Distribution<Battle> = certain(execution.battle, battleStateKey);
  for (const dancer of dancers) {
    running = flatMap(running, battleStateKey, next =>
      wipedOut(next) || fainted(vitalsAt(next, dancer)) ? certain(next, battleStateKey) : dancedBy(next, dancer, user, aimed, move, queued, pending)
    );
  }
  return map(running, executionKey, battle => ({battle, landed: execution.landed}));
}

function aimOf(battle: Battle, place: Participant, move: Move): Target {
  const spread = struckBy(battle, place, move);
  const last = spread[spread.length - 1];
  return last === undefined ? targeting(battle, place, move).at : atSlot(last);
}

function heldBack(battle: Battle, place: Participant, move: Move): boolean {
  const guards = places(battle)
    .filter(foe => foe.side !== place.side && !fainted(vitalsAt(battle, foe)))
    .flatMap(foe => {
      const view = scope(battle, foe);
      return consultedBy(view, 'prevent')
        .filter(({entry}) => entry.forbidsFoeMove !== undefined)
        .map(({entry}) => ({view, entry}));
    });
  if (guards.length === 0) return false;
  const priority = priorityOf(battle, place, move);
  const aimed = aimOf(battle, place, move);
  return guards.some(({view, entry}) => entry.forbidsFoeMove?.(view, aimed, move, priority) ?? false);
}

function recolored(battle: Battle, place: Participant, target: Participant, move: Move): Battle {
  if (samePlace(place, target) || suppressedBy(battle, place, move)) return battle;
  const view = engagement(battle, place, target);
  for (const {role, entry} of consultedIn(view, 'hit')) {
    const type = role === 'target' ? (entry.recolors?.(view, move) ?? null) : null;
    if (type !== null) return withVitalsAt(battle, target, {...vitalsAt(battle, target), types: [type]});
  }
  return battle;
}

function aimedAtFallen(battle: Battle, place: Participant, move: Move): boolean {
  const at = targeting(battle, place, move).at;
  return at.kind === 'slot' && !samePlace(at.place, place) && fainted(vitalsAt(battle, at.place));
}

function statusPrepared(battle: Battle, place: Participant, move: Move): Battle {
  const shifted = typeShifted(battle, place, move);
  if (shifted === battle) return battle;
  if (move.id === ALLY_SWITCH) refuse(`Protean and Libero act on Ally Switch only if its counter lets it through, at a point this does not separate`);
  if (preparesItself(battle, move) || failsToTry(battle, place, move) || aimedAtFallen(battle, place, move)) return battle;
  return shifted;
}

function performed(battle: Battle, place: Participant, move: Move, queued: Queued): Distribution<Execution> {
  if (heldBack(battle, place, move)) return settled(battle, false);
  if (move.category === 'Status') {
    const prepared = statusPrepared(battle, place, move);
    const bouncer = bouncedBy(prepared, place, move);
    return bouncer === null ? statusMove(prepared, place, move, queued) : bounced(prepared, bouncer, move);
  }
  if (settingOf(move) !== null)
    refuse(`the move "${move.name}" sets something on a side or the field as well as dealing damage, which this does not model`);
  if (forbidden(battle, place, move)) return settled(battle, false);
  const spread = struckBy(battle, place, move);
  if (spread.length > 1) return spreadPerformed(battle, place, move, spread);
  const target = attacked(battle, place, move);
  if (fainted(vitalsAt(battle, target))) return noTarget(battle);
  const carried = unmodelledEffect(battle, target, move);
  if (carried !== null) refuse(`the move "${move.name}" also applies "${carried}" to its target, which this does not model`);
  const effects = selfEffects(move);
  if (failsToTry(battle, place, move)) return failed(battle, place, effects);
  return strikesOne(typeShifted(battle, place, move), place, target, move, effects);
}

function balloonPopped(battle: Battle, target: Participant, attacker: Participant): Battle {
  const view = engagement(battle, attacker, target);
  const pops = consultedIn(view, 'damagingHit').some(({role, site, entry}) => role === 'target' && site === 'item' && entry.popsBehindSubstitute === true);
  if (!pops) return battle;
  return symbiotic(withVitalsAt(battle, target, {...vitalsAt(battle, target), item: null}), target);
}

function substituteStruck(
  battle: Battle,
  place: Participant,
  target: Participant,
  move: Move,
  effects: SelfEffects,
  declared: number
): Distribution<Execution> {
  if (declared > 1 || bonded(battle, place, move)) {
    refuse(`"${move.name}" strikes a Substitute more than once, and what each later hit meets once it breaks is not modelled`);
  }
  const view = engagement(battle, place, target);
  if (consultedIn(view, 'damage').some(({role, entry}) => role === 'target' && (entry.neutralizes?.(view, move) ?? false))) {
    refuse(`a disguise behind a Substitute keeps itself out of the hit, which this does not model`);
  }
  const typeMod = typeModOf(battle, place, move, target);
  const start = primed(battle, place, [target], move);
  const cause = `the move "${move.name}"`;
  return label(
    flatMap(critical(battle, place, move), executionKey, crit =>
      label(
        map(damagesAt(battle, place, move, {crit, typeMod, substitute: true}), executionKey, damage => {
          const held = getCondition(vitalsAt(start, target).volatiles, SUBSTITUTE);
          const hp = held === undefined ? 0 : (counter(held, 'hp') ?? 0);
          const absorbed = Math.min(damage, hp);
          const where = borneAt('volatile', target);
          const worn =
            held === undefined || hp - absorbed <= 0
              ? clearAt(start, where, SUBSTITUTE, cause)
              : writeAt(start, where, condition(SUBSTITUTE, {...held.state, hp: hp - absorbed}), cause);
          const drawn = drainedBySubstitute(exited(worn, recoiled(worn, place, effects, absorbed), place), place, effects, absorbed, target);
          const settled = updated(selfDropped(balloonPopped(drawn, target, place), place, effects), 'turn', []);
          const after = pilfered(exited(settled, tolled(settled, place, effects, 0), place), place, target, move);
          return {battle: selfRaised(after, place, effects), landed: true};
        }),
        'crits',
        crit ? 1 : 0
      )
    ),
    'hits',
    1
  );
}

function strikesOne(battle: Battle, place: Participant, target: Participant, move: Move, effects: SelfEffects): Distribution<Execution> {
  const tried = tryHit(battle, place, move);
  if (tried.stopped) return failed(tried.battle, place, effects);
  if (immuneByType(engagement(battle, place, target), move)) return failed(battle, place, effects);
  return flatMap(lands(battle, place, move), executionKey, landed =>
    landed
      ? flatMap(declaredHits(battle, place, move), executionKey, declared =>
          behindSubstitute(battle, place, target, move)
            ? substituteStruck(battle, place, target, move, effects, declared)
            : map(delivered(primed(battle, place, [target], move), place, target, move, declared, effects), executionKey, execution => {
            const dealt = dealtTo(battle, execution.battle, target);
            const held = withheldBy(battle, place, [target], move, declared);
            const struck = exited(battle, execution.battle, place);
            const settled = updated(exited(struck, recoiled(struck, place, effects, dealt), place), 'turn', held);
            const picked = pickpocketed(recolored(halfway(settled, place, target, move, dealt), place, target, move), place, target, move);
            const ejected = suppressedBy(picked, place, move) ? picked : exited(battle, carded(buttoned(picked, place, target, move), place, target, move), target);
            const after = pilfered(exited(ejected, tolled(ejected, place, effects, dealt), place), place, target, move);
            return {...execution, battle: selfRaised(after, place, effects)};
          })
        )
      : failed(battle, place, effects)
  );
}

export function executeMove(battle: Battle, place: Participant, queued: Queued = true): Distribution<Execution> {
  bystanding(battle);
  chosen(battle, place, declaredMove(battle, place));
  return carriedOut(battle, place, queued);
}

export function carriedOut(battle: Battle, place: Participant, queued: Queued, pending: readonly Participant[] = []): Distribution<Execution> {
  const declared = declaredMove(battle, place);
  return flatMap(attempted(battle, place, declared), executionKey, attempt =>
    attempt.acts ? used(spend(attempt.battle, place), place, queued, pending) : settled(fallen(battle, expired(attempt.battle, place, declared)), false)
  );
}
