import type {ID, Move} from '@pkmn/data';
import {consultedIn, engagement, hasAbility, scope, tablesOf} from '../mechanics';
import {refuse} from '../refuse';
import type {Battle, Participant, SideIndex, TeamSlot} from '../state';
import {
  buildAt,
  dragging,
  fainted,
  hasCondition,
  maxhp,
  places,
  samePlace,
  sideVitals,
  slotAt,
  vitalsAt,
  withEjecting,
  withItemSpent,
  withLeaving,
  withVitalsAt,
  withoutEjecting,
  withoutLeaving,
} from '../state';
import {symbiotic} from './symbiosis';

const COMMANDED = 'commanded' as ID;

const COMMANDING = 'commanding' as ID;

const EJECT_BUTTON = 'ejectbutton';

const EJECT_PACK = 'ejectpack';

const EMERGENCY_EXIT = 'emergencyexit';

const FORCED: readonly string[] = [EJECT_BUTTON, EJECT_PACK, EMERGENCY_EXIT];

export function switchable(battle: Battle, side: SideIndex): readonly number[] {
  const vitals = sideVitals(battle, side);
  return vitals.pokemon.flatMap((member, index) => (!vitals.active.includes(index) && !fainted(member) ? [index] : []));
}

export function forcedOut(battle: Battle): boolean {
  return (battle.leaving ?? []).some(leaving => FORCED.includes(leaving.cause));
}

export function declaredReplacement(battle: Battle, place: Participant): number | null {
  const action = battle.commitment[place.side][place.position];
  return action?.kind === 'move' ? (action.replacement ?? null) : null;
}

function held(battle: Battle, place: Participant): boolean {
  const volatiles = vitalsAt(battle, place).volatiles;
  return hasCondition(volatiles, COMMANDED) || hasCondition(volatiles, COMMANDING);
}

function ejected(battle: Battle, place: Participant, cause: string): Battle {
  const spent = symbiotic(withVitalsAt(battle, place, withItemSpent(vitalsAt(battle, place))), place);
  return withLeaving(spent, {slot: slotAt(spent, place), cause, to: declaredReplacement(spent, place)});
}

export function buttoned(battle: Battle, place: Participant, target: Participant, move: Move): Battle {
  if (move.category === 'Status' || samePlace(place, target)) return battle;
  const view = engagement(battle, place, target);
  const ejects = consultedIn(view, 'damagingHit').some(({role, site, entry}) => role === 'target' && site === 'item' && entry.ejectsHolder === true);
  if (!ejects || fainted(vitalsAt(battle, target)) || switchable(battle, target.side).length === 0 || forcedOut(battle)) return battle;
  if (dragging(battle, slotAt(battle, target)) || held(battle, target)) return battle;
  return ejected(battle, target, EJECT_BUTTON);
}

function activeAt(battle: Battle, slot: TeamSlot): Participant | null {
  const position = sideVitals(battle, slot.side).active.indexOf(slot.index);
  return position < 0 ? null : {side: slot.side, position};
}

function packing(battle: Battle, place: Participant): boolean {
  return consultedIn(engagement(battle, place, place), 'boost').some(({role, site, entry}) => role === 'target' && site === 'item' && entry.ejectsWhenLowered === true);
}

function stale(battle: Battle, slot: TeamSlot): boolean {
  const place = activeAt(battle, slot);
  return place === null || fainted(vitalsAt(battle, place)) || vitalsAt(battle, place).item?.id !== EJECT_PACK;
}

function ready(battle: Battle, slot: TeamSlot): Participant | null {
  const place = activeAt(battle, slot);
  if (place === null || !packing(battle, place) || switchable(battle, place.side).length === 0 || held(battle, place)) return null;
  return place;
}

export function packed(battle: Battle): Battle {
  const marked = battle.ejecting ?? [];
  if (marked.length === 0) return battle;
  const live = marked.reduce((next, slot) => (stale(next, slot) ? withoutEjecting(next, slot) : next), battle);
  if (forcedOut(live)) return live;
  const firing = (live.ejecting ?? []).flatMap(slot => {
    const place = ready(live, slot);
    return place === null ? [] : [{slot, place}];
  });
  if (firing.length === 0) return live;
  if (firing.length > 1) refuse(`two Eject Packs are ready at once, an order this does not model`);
  const {slot, place} = firing[0]!;
  return ejected(withoutEjecting(live, slot), place, EJECT_PACK);
}

function exits(battle: Battle, place: Participant): boolean {
  const ability = vitalsAt(battle, place).ability.id;
  return tablesOf(battle).abilities[ability]?.leavesWhenHurt === true && hasAbility(scope(battle, place), ability);
}

function crossed(before: Battle, after: Battle, place: Participant): boolean {
  const half = maxhp(buildAt(after, place)) / 2;
  const hp = vitalsAt(after, place).hp;
  return hp > 0 && hp <= half && vitalsAt(before, place).hp > half;
}

export function exited(before: Battle, after: Battle, place: Participant): Battle {
  if (!crossed(before, after, place) || !exits(after, place) || switchable(after, place.side).length === 0) return after;
  const slot = slotAt(after, place);
  if (dragging(after, slot) || (after.leaving ?? []).some(leaving => leaving.slot.side === slot.side && leaving.slot.index === slot.index)) return after;
  return withLeaving(withoutLeaving(after), {slot, cause: EMERGENCY_EXIT, to: declaredReplacement(after, place)});
}

export function exitsAtResidual(before: Battle, after: Battle): void {
  for (const place of places(after)) {
    if (sideVitals(before, place.side).active[place.position] !== sideVitals(after, place.side).active[place.position]) continue;
    if (crossed(before, after, place) && exits(after, place) && switchable(after, place.side).length > 0) {
      refuse(`"${vitalsAt(after, place).ability.id}" sends its holder out once a residual drops it to half, before the next turn, which this does not model`);
    }
  }
}

export function ejectingAsBefore(after: Battle, before: Battle): Battle {
  const restored = (after.ejecting ?? []).reduce((next, slot) => withoutEjecting(next, slot), after);
  return (before.ejecting ?? []).reduce((next, slot) => withEjecting(next, slot), restored);
}

export function packsAtResidual(battle: Battle): Battle {
  const marked = battle.ejecting ?? [];
  for (const slot of marked) {
    if (!stale(battle, slot) && ready(battle, slot) !== null) refuse(`an Eject Pack sends its holder out at the end of the turn, before the next one, which this does not model`);
  }
  return marked.reduce((next, slot) => withoutEjecting(next, slot), battle);
}
