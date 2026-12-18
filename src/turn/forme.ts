import type {ID} from '@pkmn/data';
import {toID} from '@pkmn/data';
import type {FormeShift} from '../mechanics';
import {ignoringAbility, scope, tablesOf} from '../mechanics';
import {refuse} from '../refuse';
import type {Battle, Participant, PokemonBuild} from '../state';
import {
  borneAt,
  clearAt,
  fainted,
  fresh,
  hasCondition,
  places,
  shownBuild,
  sideBuild,
  slotAt,
  teamMember,
  vitalsAt,
  withBusted,
  withDamage,
  withVitalsAt,
  writeAt,
} from '../state';

function memberAt(battle: Battle, place: Participant): PokemonBuild {
  const slot = slotAt(battle, place);
  return teamMember(sideBuild(battle, slot.side), slot.index);
}

function healthAfter(hp: number, before: PokemonBuild, after: PokemonBuild, permanent: boolean): number {
  if (before.stats.hp === after.stats.hp) return hp;
  if (!permanent) refuse(`${before.species.name} changes forme to one with other max HP without keeping it, which this does not model`);
  return hp <= 0 ? 0 : Math.max(1, after.stats.hp - (before.stats.hp - hp));
}

export function formeChanged(battle: Battle, place: Participant, forme: ID | null, permanent: boolean, keepsAbility = false): Battle {
  const member = memberAt(battle, place);
  const home = forme === null || forme === member.species.id;
  const shown = home ? member : member.formes[forme];
  if (shown === undefined) refuse(`${member.species.name} has no forme "${forme}" to change into`);
  const vitals = vitalsAt(battle, place);
  if (vitals.terastallized !== null) refuse(`${member.species.name} changes forme while terastallized, which the oracle cannot check`);
  const ability = shown.species.abilities['0'];
  if (permanent && !keepsAbility && ability !== undefined && toID(ability) !== vitals.ability.id) {
    refuse(`${member.species.name} takes the ability "${ability}" as it changes forme for good, which this does not model`);
  }
  const hp = healthAfter(vitals.hp, shownBuild(member, vitals), shown, permanent);
  return withVitalsAt(battle, place, {...vitals, hp, forme: home ? null : {id: shown.species.id, permanent}, types: shown.species.types});
}

export function formeShifted(battle: Battle, place: Participant, shift: FormeShift): Battle {
  const changed = formeChanged(battle, place, shift.forme, shift.permanent, shift.keepsAbility === true);
  const current = vitalsAt(changed, place);
  const vitals = shift.busted === undefined ? current : withBusted(current, shift.busted);
  const hurt = shift.damage > 0 ? withDamage(vitals, Math.max(1, Math.trunc(shift.damage))) : vitals;
  let next = withVitalsAt(changed, place, hurt);
  if (shift.opens !== undefined && !hasCondition(hurt.volatiles, shift.opens)) {
    next = writeAt(next, borneAt('volatile', place), fresh(next.build.gen, shift.opens), `the forme change into "${shift.forme}"`);
  }
  if (shift.closes !== undefined && hasCondition(hurt.volatiles, shift.closes)) {
    next = clearAt(next, borneAt('volatile', place), shift.closes, `the forme change into "${shift.forme}"`);
  }
  return next;
}

export function weatherChangedAt(battle: Battle, place: Participant): Battle {
  if (fainted(vitalsAt(battle, place))) return battle;
  const view = scope(battle, place);
  if (ignoringAbility(view)) return battle;
  const shift = tablesOf(battle).abilities[vitalsAt(battle, place).ability.id]?.weatherChanges?.(view) ?? null;
  return shift === null ? battle : formeShifted(battle, place, shift);
}

export function weatherChanged(battle: Battle): Battle {
  return places(battle).reduce(weatherChangedAt, battle);
}

export function entered<T extends Battle>(battle: T): T {
  let next = battle;
  for (const place of places(battle)) {
    if (fainted(vitalsAt(next, place))) continue;
    const view = scope(next, place);
    if (ignoringAbility(view)) continue;
    const shift = tablesOf(next).abilities[vitalsAt(next, place).ability.id]?.entryForme?.(view) ?? null;
    if (shift !== null) next = formeShifted(next, place, shift) as T;
    next = mimicking(next, place) as T;
  }
  return next;
}

const TYPE_LOCKED: readonly number[] = [493, 773];

export function mimicking(battle: Battle, place: Participant): Battle {
  const view = scope(battle, place);
  const vitals = vitalsAt(battle, place);
  if (fainted(vitals) || ignoringAbility(view)) return battle;
  const types = tablesOf(battle).abilities[vitals.ability.id]?.terrainTypes?.(view) ?? null;
  if (types === null || vitals.terastallized !== null || TYPE_LOCKED.includes(memberAt(battle, place).species.num)) return battle;
  if (vitals.types.join('/') === types.join('/')) return battle;
  return withVitalsAt(battle, place, {...vitals, types: [...types]});
}

export function terrainChanged(battle: Battle): Battle {
  return places(battle).reduce(mimicking, battle);
}

export function formeRegressed(battle: Battle, place: Participant): Battle {
  const forme = vitalsAt(battle, place).forme;
  return forme === null || forme.permanent ? battle : formeChanged(battle, place, null, false);
}
