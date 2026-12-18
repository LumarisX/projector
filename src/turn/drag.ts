import type {Move} from '@pkmn/data';
import {consultedIn, engagement, type Anchor} from '../mechanics';
import type {Distribution} from '../probability';
import {certain, evenly, flatMap} from '../probability';
import type {Battle, Participant, TeamSlot} from '../state';
import {SIDE_INDICES, battleKey, dragging, fainted, sideVitals, slotAt, vitalsAt, withDragging, withItemSpent, withVitalsAt, withoutDragging} from '../state';
import {switchable} from './eject';
import {switched} from './switch';
import {symbiotic} from './symbiosis';

export {switchable};

export function anchored(battle: Battle, puller: Participant, pulled: Participant): Anchor | null {
  const view = engagement(battle, puller, pulled);
  const anchors = consultedIn(view, 'drag').flatMap(({role, entry}) => (role === 'target' && entry.anchors !== undefined ? [entry.anchors] : []));
  if (anchors.includes('fails')) return 'fails';
  return anchors.includes('holds') ? 'holds' : null;
}

export type Pull = {readonly battle: Battle; readonly anchor: Anchor | null};

export function pulled(battle: Battle, puller: Participant, target: Participant): Pull {
  if (fainted(vitalsAt(battle, target)) || fainted(vitalsAt(battle, puller)) || switchable(battle, target.side).length === 0) return {battle, anchor: null};
  const anchor = anchored(battle, puller, target);
  return anchor === null ? {battle: withDragging(battle, slotAt(battle, target)), anchor} : {battle, anchor};
}

export function carded(battle: Battle, place: Participant, target: Participant, move: Move): Battle {
  if (move.category === 'Status') return battle;
  const view = engagement(battle, place, target);
  const ejects = consultedIn(view, 'damagingHit').some(({role, site, entry}) => role === 'target' && site === 'item' && entry.ejectsAttacker === true);
  if (!ejects || fainted(vitalsAt(battle, target)) || fainted(vitalsAt(battle, place)) || switchable(battle, place.side).length === 0) return battle;
  if (dragging(battle, slotAt(battle, place)) || dragging(battle, slotAt(battle, target))) return battle;
  const spent = symbiotic(withVitalsAt(battle, target, withItemSpent(vitalsAt(battle, target))), target);
  return anchored(spent, target, place) === null ? withDragging(spent, slotAt(spent, place)) : spent;
}

export function forcesSwitch(move: Move): boolean {
  return (move as unknown as {readonly forceSwitch?: unknown}).forceSwitch === true;
}

function placeOf(battle: Battle, slot: TeamSlot): Participant | null {
  const position = sideVitals(battle, slot.side).active.indexOf(slot.index);
  return position < 0 ? null : {side: slot.side, position};
}

function dragIn(battle: Battle, slot: TeamSlot): Distribution<Battle> {
  const place = placeOf(battle, slot);
  if (place === null || fainted(vitalsAt(battle, place))) return certain(battle, battleKey);  const able = switchable(battle, slot.side);
  if (able.length === 0) return certain(battle, battleKey);
  return flatMap(evenly(able, String), battleKey, to => switched(battle, place, to, true));
}

export function dragged(battle: Battle): Distribution<Battle> {
  const marked = battle.dragging ?? [];
  if (marked.length === 0) return certain(battle, battleKey);
  const order = SIDE_INDICES.flatMap(side =>
    sideVitals(battle, side).active.flatMap(index => (marked.some(slot => slot.side === side && slot.index === index) ? [{side, index}] : []))
  );
  return order.reduce<Distribution<Battle>>((sofar, slot) => flatMap(sofar, battleKey, next => dragIn(next, slot)), certain(withoutDragging(battle), battleKey));
}
