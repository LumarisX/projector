import type {ID} from '@pkmn/data';
import {attacking, borneBy, engagement, hitsKey} from '../mechanics';
import type {HitDeclaration, Participation} from '../mechanics';
import type {Distribution, Weighted} from '../probability';
import {branch, certain, evenly} from '../probability';
import {refuse} from '../refuse';
import type {Battle, Participant} from '../state';
import {actionAt, buildAt, moveBuild} from '../state';

const BEAT_UP = 'beatup' as ID;

const SPREAD: readonly Weighted<number>[] = [
  {value: 2, weight: 7n},
  {value: 3, weight: 7n},
  {value: 4, weight: 3n},
  {value: 5, weight: 3n},
];

const OLD_SPREAD: readonly Weighted<number>[] = [
  {value: 2, weight: 3n},
  {value: 3, weight: 3n},
  {value: 4, weight: 1n},
  {value: 5, weight: 1n},
];

function span(from: number, to: number): readonly number[] {
  const values: number[] = [];
  for (let value = from; value <= to; value++) values.push(value);
  return values;
}

export function rolledHits(gen: number, declared: HitDeclaration): Distribution<number> {
  const multihit = declared.multihit;
  if (multihit === null) return certain(1, hitsKey);
  if (typeof multihit === 'number') return certain(Math.floor(multihit), hitsKey);
  const least = multihit[0];
  const most = multihit[1];
  if (least === undefined || most === undefined) refuse(`a move declaring ${multihit.length} hit bounds is not a range`);
  if (least === 2 && most === 5) return branch(gen >= 5 ? SPREAD : OLD_SPREAD, hitsKey);
  return evenly(span(least, most), hitsKey);
}

export function declaredHits(battle: Battle, place: Participant): Distribution<number> {
  const action = actionAt(battle.commitment, place);
  const move = moveBuild(buildAt(battle, place), action.slot).move;
  if (move.id === BEAT_UP) refuse(`the move "${move.name}" draws its hits from the party, which this does not model`);
  const view = engagement(battle, place, action.target);
  const consulted: readonly Participation[] = borneBy(attacking(view), 'hits');
  let declared: HitDeclaration = {multihit: move.multihit ?? null, multiaccuracy: move.multiaccuracy === true};
  for (const entry of consulted) declared = entry.declares?.(view, move, declared) ?? declared;
  if (declared.multiaccuracy) refuse(`the move "${move.name}" checks accuracy on every hit, which this does not model`);
  let rolled = rolledHits(battle.build.gen.num, declared);
  for (const entry of consulted) rolled = entry.hits?.(view, declared, rolled) ?? rolled;
  return rolled;
}
