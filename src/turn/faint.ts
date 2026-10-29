import type {Move} from '@pkmn/data';
import {consultedBy, scope} from '../mechanics';
import type {BoostTable} from '../mechanics';
import {refuse} from '../refuse';
import type {Battle, Participant} from '../state';
import {fainted, places, samePlace, vitalsAt} from '../state';
import {shifted} from './boosts';
import {wipedOut} from './residual';
import {targeting} from './target';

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
  if (only === undefined || aim.kind !== 'slot' || !samePlace(only, aim.place) || samePlace(only, place)) return after;
  return shifted(after, place, place, move, wanted).battle;
}
