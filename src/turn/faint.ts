import type {Move} from '@pkmn/data';
import {consultedBy, scope} from '../mechanics';
import type {BoostTable} from '../mechanics';
import {refuse} from '../refuse';
import type {Battle, BattleState, Participant} from '../state';
import {fainted, places, samePlace, vitalsAt} from '../state';
import {abilitySet, flagged} from './abilitychange';
import {shifted} from './boosts';

const NO_ABILITY = 'noability';
import {wipedOut} from './residual';
import {struckBy, targeting} from './target';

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
  return shifted(after, place, place, move, wanted).battle;
}
