import type {ID, Move} from '@pkmn/data';
import {consultedBy, ignoringAbility, scope, tablesOf} from '../mechanics';
import type {BoostTable} from '../mechanics';
import {refuse} from '../refuse';
import type {Battle, BattleState, Participant} from '../state';
import {borneAt, clearAt, fainted, hasCondition, places, samePlace, vitalsAt, withAbilityState, withVitalsAt} from '../state';
import {commandsAlly} from './start';
import {abilitySet, flagged} from './abilitychange';
import {foesRemain, shifted} from './boosts';
import {abilityUnlocked, weatherAbandoned} from './end';
import {wipedOut} from './residual';
import {struckBy, targeting} from './target';

const NO_ABILITY = 'noability';

function fellBetween(before: BattleState, after: BattleState): readonly Participant[] {
  return places(after).filter(held => !fainted(vitalsAt(before, held)) && fainted(vitalsAt(after, held)));
}

function heirsOf(battle: BattleState, fell: Participant): readonly Participant[] {
  return places(battle).filter(
    held =>
      held.side === fell.side &&
      !samePlace(held, fell) &&
      !fainted(vitalsAt(battle, held)) &&
      consultedBy(scope(battle, held), 'inherit').some(({entry}) => entry.inheritsAbility === true)
  );
}

function bequeathed(battle: BattleState, fell: Participant): boolean {
  const ability = vitalsAt(battle, fell).ability;
  return !flagged(ability, 'noreceiver') && ability.id !== NO_ABILITY;
}

export function inherited(before: Battle, after: Battle): Battle {
  let next = after;
  for (const fell of fellBetween(before, after)) {
    if (!bequeathed(after, fell)) continue;
    for (const heir of heirsOf(next, fell)) next = abilitySet(next, heir, vitalsAt(after, fell).ability) ?? next;
  }
  return next;
}

export function unheired(before: BattleState, after: BattleState): void {
  for (const fell of fellBetween(before, after)) {
    if (bequeathed(after, fell) && heirsOf(after, fell).length > 0) {
      refuse(`a Pokemon fainted outside a move beside an ally that takes its ability, at a point in the turn this does not model`);
    }
  }
}

function mournful(battle: BattleState, place: Participant): boolean {
  return tablesOf(battle).abilities[vitalsAt(battle, place).ability.id]?.faintBoosts !== undefined;
}

function counted(after: Battle, holder: Participant, fell: readonly Participant[]): number {
  if (foesRemain(after, holder)) return fell.length;
  if (fell.some(held => held.side === holder.side)) {
    refuse(`Pokemon fell on both sides as the last foe of a Soul-Heart holder did, and which faints it counts is an order this does not model`);
  }
  return fell.length - 1;
}

function mourned(before: Battle, after: Battle, fell: readonly Participant[]): Battle {
  if (fell.length > 1 && fell.some(held => mournful(after, held) && heirsOf(after, held).length > 0)) {
    refuse(`an ally takes Soul-Heart from a Pokemon that fainted beside others, and how many of those faints it then counts is an order this does not model`);
  }
  let next = after;
  for (const holder of places(after)) {
    if (fainted(vitalsAt(after, holder)) || !mournful(after, holder)) continue;
    if (ignoringAbility(scope(before, holder)) && !ignoringAbility(scope(after, holder))) {
      refuse(`Soul-Heart wakes as Neutralizing Gas faints, and which faints it counts is an order this does not model`);
    }
    const boosts = consultedBy(scope(after, holder), 'inherit')
      .map(({entry}) => entry.faintBoosts)
      .find(found => found !== undefined);
    if (boosts === undefined) continue;
    const copying = next.copying?.length ?? 0;
    for (let count = 0; count < counted(after, holder, fell); count++) next = shifted(next, holder, holder, null, boosts).battle;
    if ((next.copying?.length ?? 0) > copying) refuse(`Opportunist copies a boost Soul-Heart gains as a Pokemon faints, at a point this does not model`);
  }
  return next;
}

const COMMANDING = 'commanding' as ID;

function commandEnded(battle: Battle): Battle {
  return places(battle).reduce((next, place) => {
    const vitals = vitalsAt(next, place);
    if (fainted(vitals) || !hasCondition(vitals.volatiles, COMMANDING) || commandsAlly(next, place)) return next;
    return clearAt(next, borneAt('volatile', place), COMMANDING, 'the end of a command');
  }, battle);
}

export function fallen(before: Battle, after: Battle): Battle {
  const fell = fellBetween(before, after);
  if (fell.length === 0) return after;
  return commandEnded(fell.reduce((next, place) => abilityUnlocked(weatherAbandoned(next, place), place), mourned(before, after, fell)));
}

function rewarded(battle: Battle, place: Participant, move: Move): BoostTable | null {
  const view = scope(battle, place);
  let wanted: BoostTable | null = null;
  for (const {entry} of consultedBy(view, 'self')) {
    const boosts = entry.knocksOut?.(view, move) ?? null;
    if (boosts !== null) wanted = {...(wanted ?? {}), ...boosts};
  }
  return wanted;
}

export function knockedOut(before: Battle, after: Battle, place: Participant, move: Move): Battle {
  const fell = places(after).filter(held => !fainted(vitalsAt(before, held)) && fainted(vitalsAt(after, held)));
  if (fell.length === 0 || wipedOut(after)) return after;
  const wanted = rewarded(after, place, move);
  if (wanted === null) return after;
  if (fell.length > 1) refuse(`more than one Pokemon fainted from "${move.name}", and which faint rewards its source is an order this does not model`);
  const only = fell[0];
  const aim = targeting(before, place, move).at;
  const struck = struckBy(before, place, move);
  const aimed = struck.length > 1 ? struck : aim.kind === 'slot' ? [aim.place] : [];
  if (only === undefined || !aimed.some(held => samePlace(held, only)) || samePlace(only, place)) return after;
  const marks = marksOf(after, place, move);
  const boosted = shifted(after, place, place, move, wanted).battle;
  return marks.reduce((next, mark) => withVitalsAt(next, place, withAbilityState(vitalsAt(next, place), mark)), boosted);
}

function marksOf(battle: Battle, place: Participant, move: Move): readonly {readonly [key: string]: string | number | boolean | null}[] {
  const view = scope(battle, place);
  return consultedBy(view, 'self')
    .filter(({entry}) => entry.knocksOutMarks !== undefined && entry.knocksOut?.(view, move) !== null)
    .map(({entry}) => entry.knocksOutMarks ?? {});
}
