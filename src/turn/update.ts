import type {ID, Item} from '@pkmn/data';
import {consultedBy, edible, participation, scope, selfBuild, tablesOf} from '../mechanics';
import type {Answering, BoostTable, Residue, Site} from '../mechanics';
import {refuse} from '../refuse';
import type {Battle, Participant} from '../state';
import {borneAt, clearAt, fainted, places, samePlace, vitalsAt, withChewing, withItemSpent, withVitalsAt} from '../state';
import {mended} from './heal';
import {shifted} from './boosts';
import {symbiotic} from './symbiosis';
import {energized} from './paradox';
import {formeShifted} from './forme';
import {traced} from './start';

export type Phase = 'turn' | 'residuals';

const CHEWED_LATER = {turn: 2, residuals: 1} as const;

const CURE_ORDER: readonly Site[] = ['volatile', 'ability', 'item'];

function curedBy(battle: Battle, place: Participant, site: Site, entry: Answering<'update'>): Battle {
  const view = scope(battle, place);
  const cures = (held: ID) => entry.cures?.(view, held) ?? false;
  const vitals = vitalsAt(battle, place);
  const status = vitals.status !== null && cures(vitals.status.id) ? vitals.status.id : null;
  const volatiles = vitals.volatiles.map(volatile => volatile.id).filter(cures);
  if (status === null && volatiles.length === 0) return battle;
  if (!CURE_ORDER.includes(site)) refuse(`the ${site} on ${selfBuild(view).species.name} cures what it carries, which this does not model`);
  const cause = site === 'volatile' ? 'a volatile that ends itself' : `the ${site} "${site === 'item' ? vitals.item?.id : vitals.ability.id}"`;
  let next = status === null ? battle : clearAt(battle, borneAt('status', place), status, cause);
  for (const id of volatiles) next = clearAt(next, borneAt('volatile', place), id, cause);
  return site === 'item' ? symbiotic(withVitalsAt(next, place, withItemSpent(vitalsAt(next, place))), place) : next;
}

export function startsUncured(battle: Battle): void {
  for (const place of places(battle)) {
    const vitals = vitalsAt(battle, place);
    if (fainted(vitals)) continue;
    const view = scope(battle, place);
    const held = [...(vitals.status === null ? [] : [vitals.status.id]), ...vitals.volatiles.map(volatile => volatile.id)];
    for (const {site, id, entry} of consultedBy(view, 'update')) {
      const cured = site === 'ability' ? held.find(condition => entry.cures?.(view, condition) ?? false) : undefined;
      if (cured === undefined) continue;
      refuse(`${selfBuild(view).species.name} carries "${cured}", which its ability "${id}" cures as soon as it holds it, so no turn starts that way`);
    }
  }
}

function curesHeld(battle: Battle, place: Participant): Battle {
  const curers = consultedBy(scope(battle, place), 'update').filter(({entry}) => entry.cures !== undefined);
  const ordered = [...curers].sort((a, b) => CURE_ORDER.indexOf(a.site) - CURE_ORDER.indexOf(b.site));
  return ordered.reduce((next, {site, entry}) => curedBy(next, place, site, entry), battle);
}

function healedBy(battle: Battle, place: Participant, residue: Residue | null, what: string): Battle {
  if (residue === null) return battle;
  if (residue.kind === 'boost') return shifted(battle, place, place, null, residue.boosts).battle;
  if (residue.kind !== 'heal') refuse(`${selfBuild(scope(battle, place)).species.name} ${what} that does more than heal, which this does not model`);
  return mended(battle, place, residue.amount);
}

function ateBerry(battle: Battle, place: Participant, berry: Item, phase: Phase): Battle {
  let next = battle;
  for (const {entry} of consultedBy(scope(battle, place), 'update')) {
    next = healedBy(next, place, entry.ate?.(scope(next, place)) ?? null, 'eats a berry with an ability');
    if (entry.chews === true) next = withVitalsAt(next, place, withChewing(vitalsAt(next, place), {berry, counter: CHEWED_LATER[phase]}));
  }
  return next;
}

export function eatenAt(battle: Battle, place: Participant, phase: Phase = 'turn'): Battle {
  const berry = vitalsAt(battle, place).item;
  if (berry === null) return battle;
  const fed = berry.isBerry === true ? ateBerry(battle, place, berry, phase) : battle;
  return symbiotic(withVitalsAt(fed, place, withItemSpent(vitalsAt(fed, place))), place);
}

export function chewed(battle: Battle, place: Participant): Battle {
  const vitals = vitalsAt(battle, place);
  const chewing = vitals.chewing;
  if (chewing === null) return battle;
  if (chewing.counter > 1) return withVitalsAt(battle, place, withChewing(vitals, {...chewing, counter: chewing.counter - 1}));
  const cleared = withVitalsAt(battle, place, withChewing(vitals, null));
  const berry = participation(tablesOf(battle).items, 'item', chewing.berry.id, 'update', battle.build.gen);
  return healedBy(cleared, place, berry.eaten?.(scope(cleared, place)) ?? null, 'chews a berry');
}

function doubled(boosts: BoostTable): BoostTable {
  return Object.fromEntries(Object.entries(boosts).map(([stat, stages]) => [stat, stages * 2]));
}

function ripened(battle: Battle, place: Participant, residue: Residue | null): Residue | null {
  if (residue === null) return null;
  if (!consultedBy(scope(battle, place), 'update').some(({entry}) => entry.ripens === true)) return residue;
  if (residue.kind === 'boost') return {...residue, boosts: doubled(residue.boosts)};
  return residue.kind === 'heal' ? {...residue, amount: Math.trunc(residue.amount) * 2} : residue;
}

export function eating(battle: Battle, place: Participant, entry: Answering<'update'>, phase: Phase = 'turn'): Battle {
  const view = scope(battle, place);
  return eatenAt(healedBy(battle, place, ripened(battle, place, entry.eaten?.(view) ?? null), 'eats a berry'), place, phase);
}

const HEALING_BERRIES: readonly string[] = [
  'aguavberry',
  'enigmaberry',
  'figyberry',
  'iapapaberry',
  'magoberry',
  'sitrusberry',
  'wikiberry',
  'oranberry',
  'berryjuice',
];

export function holdsHealingBerry(battle: Battle, place: Participant): boolean {
  const item = vitalsAt(battle, place).item;
  if (item === null || !HEALING_BERRIES.includes(item.id)) return false;
  const view = scope(battle, place);
  return consultedBy(view, 'update').some(({entry}) => entry.holdsHealingBerries === true);
}

function eats(battle: Battle, place: Participant, phase: Phase, withheld: readonly Participant[]): Battle {
  if (withheld.some(held => samePlace(held, place)) && holdsHealingBerry(battle, place)) return battle;
  const view = scope(battle, place);
  for (const {site, entry} of consultedBy(view, 'update')) {
    if (site !== 'item' || !(entry.eatsWhen?.(view) ?? false)) continue;
    return edible(view) ? eating(battle, place, entry, phase) : battle;
  }
  return battle;
}

function reformed(battle: Battle, place: Participant): Battle {
  const view = scope(battle, place);
  for (const {entry} of consultedBy(view, 'update')) {
    const shift = entry.transforms?.(view) ?? null;
    if (shift !== null) return formeShifted(battle, place, shift);
  }
  return battle;
}

function retraced(battle: Battle, place: Participant): Battle {
  const tracing = consultedBy(scope(battle, place), 'update').some(({site, entry}) => site === 'ability' && entry.traces === true);
  return tracing ? traced(battle, place) : battle;
}

export function updated(battle: Battle, phase: Phase = 'turn', withheld: readonly Participant[] = []): Battle {
  let next = battle;
  for (const place of places(battle)) {
    if (fainted(vitalsAt(next, place))) continue;
    next = curesHeld(next, place);
    next = reformed(next, place);
    if (fainted(vitalsAt(next, place))) continue;
    next = retraced(next, place);
    next = energized(next, place);
    next = eats(next, place, phase, withheld);
  }
  return next;
}
