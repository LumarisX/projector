import type {Ability, ID} from '@pkmn/data';
import {ABILITIES, CONDITIONS, ITEMS, STRONG_WEATHERS, consultedBy, defencesSwapped, hasAbility, holds, participation, scope} from '../mechanics';
import type {Answering, BoostTable} from '../mechanics';
import {refuse} from '../refuse';
import type {Battle, Participant} from '../state';
import {
  NO_BOOSTS,
  borneAt,
  buildAt,
  clearAt,
  condition,
  fainted,
  fresh,
  hasCondition,
  holdsAt,
  maxhp,
  places,
  samePlace,
  sideBuild,
  sideVitals,
  slotAt,
  teamMember,
  vitalsAt,
  withAbilityState,
  withBoosts,
  withSpent,
  withVitalsAt,
  writeAt,
} from '../state';
import {abilitySet, flagged} from './abilitychange';
import {lengthened, volatileOpened, weatherHeld} from './conditions';
import {mimicking, terrainChanged, weatherChanged, weatherChangedAt} from './forme';
import {paradoxStarted} from './paradox';
import {shifted} from './boosts';
import {mended} from './heal';
import {boosted} from './speed';

const WEATHER = {site: 'weather'} as const;

const TERRAIN = {site: 'terrain'} as const;

const NO_ABILITY = 'noability';

const SUBSTITUTE = 'substitute' as ID;

const TRUANT = 'truant' as ID;

const ABILITY_SHIELD = 'abilityshield' as ID;

const TRACE = 'trace' as ID;

const COMMANDER = 'commander' as ID;

function brought(battle: Battle, setter: Participant, where: typeof WEATHER | typeof TERRAIN, id: ID): Battle {
  participation(CONDITIONS, where.site, id, 'residual');
  if (holdsAt(battle, where, id)) return battle;
  if (where.site === 'weather' && weatherHeld(battle, id)) return battle;
  return writeAt(battle, where, lengthened(battle, setter, fresh(battle.build.gen, id)), `the ${where.site} "${id}"`);
}

export function weatherBrought(battle: Battle, setter: Participant, id: ID): Battle {
  const after = brought(battle, setter, WEATHER, id);
  return after === battle ? after : weatherChanged(after);
}

export function terrainBrought(battle: Battle, setter: Participant, id: ID): Battle {
  const after = brought(battle, setter, TERRAIN, id);
  return after === battle ? after : terrainChanged(after);
}

export function startsWeather(battle: Battle, place: Participant): ID | null {
  const view = scope(battle, place);
  for (const {entry} of consultedBy(view, 'start')) {
    const weather = entry.startsWeather?.(view) ?? null;
    if (weather !== null) return weather;
  }
  return null;
}

export function startsTerrain(battle: Battle, place: Participant): ID | null {
  const view = scope(battle, place);
  for (const {entry} of consultedBy(view, 'start')) {
    const terrain = entry.startsTerrain?.(view) ?? null;
    if (terrain !== null) return terrain;
  }
  return null;
}

function foesOf(battle: Battle, place: Participant): readonly Participant[] {
  return places(battle).filter(foe => foe.side !== place.side && !fainted(vitalsAt(battle, foe)));
}

function alliesOf(battle: Battle, place: Participant): readonly Participant[] {
  return places(battle).filter(ally => ally.side === place.side && !samePlace(ally, place) && !fainted(vitalsAt(battle, ally)));
}

function dropped(battle: Battle, place: Participant, drops: BoostTable, cause: ID): Battle {
  let next = battle;
  for (const foe of foesOf(battle, place)) {
    if (fainted(vitalsAt(next, foe)) || hasCondition(vitalsAt(next, foe).volatiles, SUBSTITUTE)) continue;
    next = shifted(next, place, foe, null, drops, false, cause).battle;
  }
  return next;
}

function defences(battle: Battle, place: Participant): {readonly def: number; readonly spd: number} {
  let def = 0;
  let spd = 0;
  for (const foe of foesOf(battle, place)) {
    const stats = buildAt(battle, foe).stats;
    const boosts = vitalsAt(battle, foe).boosts;
    const swapped = defencesSwapped(scope(battle, foe));
    def += boosted(stats.def, swapped ? boosts.spd : boosts.def);
    spd += boosted(stats.spd, swapped ? boosts.def : boosts.spd);
  }
  return {def, spd};
}

function downloaded(battle: Battle, place: Participant): BoostTable | null {
  const {def, spd} = defences(battle, place);
  if (def > 0 && def >= spd) return {spa: 1};
  return spd > 0 ? {atk: 1} : null;
}

const COSTARRED: readonly ID[] = ['dragoncheer', 'focusenergy', 'gmaxchistrike', 'laserfocus'] as ID[];

function costarred(battle: Battle, place: Participant): Battle {
  const ally = alliesOf(battle, place)[0];
  if (ally === undefined) return battle;
  const shared = vitalsAt(battle, ally);
  let next = withVitalsAt(battle, place, withBoosts(vitalsAt(battle, place), shared.boosts));
  for (const id of COSTARRED) {
    if (hasCondition(vitalsAt(next, place).volatiles, id)) next = clearAt(next, borneAt('volatile', place), id, 'the ability "costar"');
  }
  for (const id of COSTARRED) {
    if (hasCondition(shared.volatiles, id)) next = volatileOpened(next, place, id);
  }
  return next;
}

function medicated(battle: Battle, place: Participant): Battle {
  return alliesOf(battle, place).reduce((next, ally) => withVitalsAt(next, ally, withBoosts(vitalsAt(next, ally), NO_BOOSTS)), battle);
}

function hosted(battle: Battle, place: Participant, share: number): Battle {
  return alliesOf(battle, place).reduce((next, ally) => mended(next, ally, maxhp(buildAt(next, ally)) * share), battle);
}

function cleaned(battle: Battle, screens: readonly ID[]): Battle {
  let next = battle;
  for (const side of [0, 1] as const) {
    for (const id of screens) {
      const where = {site: 'side', side} as const;
      if (holdsAt(next, where, id)) next = clearAt(next, where, id, 'the ability "screencleaner"');
    }
  }
  return next;
}

function curedOnEntry(battle: Battle, place: Participant, statuses: readonly ID[]): Battle {
  let next = battle;
  for (const held of [place, ...alliesOf(battle, place)]) {
    const status = vitalsAt(next, held).status;
    if (status !== null && statuses.includes(status.id)) next = clearAt(next, borneAt('status', held), status.id, 'the ability "pastelveil"');
  }
  return next;
}

function raisedOnEntry(battle: Battle, place: Participant, boosts: BoostTable | null, cause: ID): Battle {
  return boosts === null ? battle : shifted(battle, place, place, null, boosts, false, cause).battle;
}

function spentNow(battle: Battle, place: Participant, entry: Answering<'start'>): Battle | null {
  if (entry.oncePerBattle !== true) return battle;
  const vitals = vitalsAt(battle, place);
  if (vitals.spent.includes(vitals.ability.id)) return null;
  return withVitalsAt(battle, place, withSpent(vitals, vitals.ability.id));
}

function traceable(battle: Battle, place: Participant): Ability | null {
  const found = foesOf(battle, place)
    .map(foe => vitalsAt(battle, foe).ability)
    .filter(ability => !flagged(ability, 'notrace') && ability.id !== NO_ABILITY);
  const first = found[0];
  if (first === undefined) return null;
  if (found.some(ability => ability.id !== first.id)) refuse(`Trace picks at random among foes with different abilities, which this does not model`);
  return first;
}

export function traced(battle: Battle, place: Participant): Battle {
  const ability = traceable(battle, place);
  return ability === null ? battle : (abilitySet(battle, place, ability) ?? battle);
}

function loafStarted(battle: Battle, place: Participant): Battle {
  const active = battle.active;
  if (active === undefined) refuse(`Truant starts outside a move, where whether its holder still moves this turn is not tracked`);
  const vitals = vitalsAt(battle, place);
  const where = borneAt('volatile', place);
  const cleared = hasCondition(vitals.volatiles, TRUANT) ? clearAt(battle, where, TRUANT, 'the ability "truant"') : battle;
  if (vitals.activeTurns === 0 || active.pending.some(held => samePlace(held, place))) return cleared;
  return writeAt(cleared, where, fresh(battle.build.gen, TRUANT), 'the ability "truant"');
}

function klutzStarted(battle: Battle, place: Participant): Battle {
  const item = vitalsAt(battle, place).item;
  if (item !== null) participation(ITEMS, 'item', item.id, 'start', battle.build.gen);
  return battle;
}

export function commandsAlly(battle: Battle, place: Participant): boolean {
  if (battle.build.gameType !== 'doubles' || !hasAbility(scope(battle, place), COMMANDER)) return false;
  if (buildAt(battle, place).species.baseSpecies !== 'Tatsugiri') return false;
  return places(battle).some(
    ally =>
      ally.side === place.side &&
      !samePlace(ally, place) &&
      !fainted(vitalsAt(battle, ally)) &&
      teamMember(sideBuild(battle, ally.side), slotAt(battle, ally).index).species.baseSpecies === 'Dondozo'
  );
}

const COMMANDING = 'commanding' as ID;

const COMMANDED = 'commanded' as ID;

function commandHeld(battle: Battle, place: Participant): boolean {
  if (!hasCondition(vitalsAt(battle, place).volatiles, COMMANDING)) return false;
  return places(battle).some(ally => ally.side === place.side && !samePlace(ally, place) && hasCondition(vitalsAt(battle, ally).volatiles, COMMANDED));
}

const COMMAND_BOOSTS: BoostTable = {atk: 2, spa: 2, spe: 2, def: 2, spd: 2};

export function commandTaken(battle: Battle, place: Participant): Battle {
  if (!commandsAlly(battle, place) || hasCondition(vitalsAt(battle, place).volatiles, COMMANDING)) return battle;
  const ally = places(battle).find(held => held.side === place.side && !samePlace(held, place));
  if (ally === undefined || hasCondition(vitalsAt(battle, ally).volatiles, COMMANDED)) return battle;
  const commanding = writeAt(battle, borneAt('volatile', place), condition(COMMANDING), 'the ability "commander"');
  const commanded = writeAt(commanding, borneAt('volatile', ally), condition(COMMANDED), 'the ability "commander"');
  return shifted(commanded, ally, ally, null, COMMAND_BOOSTS, false, COMMANDED).battle;
}

function refuseCommanding(battle: Battle, place: Participant): void {
  if (commandsAlly(battle, place) && !commandHeld(battle, place)) {
    refuse(`Tatsugiri commands an allied Dondozo as soon as both stand, so no turn starts with it not yet commanding`);
  }
  if (hasCondition(vitalsAt(battle, place).volatiles, COMMANDING) && !commandsAlly(battle, place)) {
    refuse(`a Tatsugiri commands only while an allied Dondozo stands, so no turn starts with it commanding alone`);
  }
}

function replaceable(battle: Battle, place: Participant): boolean {
  const side = sideVitals(battle, place.side);
  return side.pokemon.some((member, index) => !side.active.includes(index) && !fainted(member));
}

function refuseLeaving(battle: Battle, place: Participant): void {
  const ability = vitalsAt(battle, place).ability.id;
  if (ABILITIES[ability]?.leavesWhenHurt !== true || !replaceable(battle, place)) return;
  refuse(`"${ability}" switches its holder out mid-turn once it falls to half, and with a Pokemon able to come in that needs switching, which this does not model`);
}

function refuseMistyped(battle: Battle, place: Participant): void {
  const vitals = vitalsAt(battle, place);
  const typedBy = ABILITIES[vitals.ability.id]?.typedBy;
  if (typedBy === undefined || vitals.terastallized !== null || buildAt(battle, place).species.baseSpecies !== typedBy.species) return;
  const item = vitals.item === null ? undefined : battle.build.gen.items.get(vitals.item.id);
  const carried = (item as unknown as {readonly [field: string]: unknown} | undefined)?.[typedBy.field];
  const type = typeof carried === 'string' ? carried : 'Normal';
  if (vitals.types.length === 1 && vitals.types[0] === type) return;
  refuse(`${typedBy.species} with "${vitals.ability.id}" takes its type from its item, which makes it ${type}, not ${vitals.types.join('/')}`);
}

const EMBODIED = 'embodied';

function embodiable(battle: Battle, place: Participant, entry: Answering<'start'>): boolean {
  const vitals = vitalsAt(battle, place);
  const aspect = entry.embodies;
  return aspect !== undefined && vitals.terastallized !== null && buildAt(battle, place).species.name === aspect.species && vitals.abilityState[EMBODIED] !== true;
}

function embodied(battle: Battle, place: Participant, entry: Answering<'start'>, ability: ID): Battle {
  const aspect = entry.embodies;
  if (aspect === undefined || !embodiable(battle, place, entry)) return battle;
  const marked = withVitalsAt(battle, place, withAbilityState(vitalsAt(battle, place), {[EMBODIED]: true}));
  return raisedOnEntry(marked, place, aspect.boosts, ability);
}

function refuseUnembodied(battle: Battle, place: Participant): void {
  const ability = vitalsAt(battle, place).ability.id;
  const entry = ABILITIES[ability];
  if (entry === undefined || !hasAbility(scope(battle, place), ability) || !embodiable(battle, place, entry)) return;
  refuse(`"${ability}" acts as Ogerpon terastallizes, so no turn starts with a terastallized Ogerpon not yet embodied`);
}

function refuseUntransformed(battle: Battle, place: Participant): void {
  const ability = vitalsAt(battle, place).ability.id;
  if (ABILITIES[ability]?.transformsOnEntry !== true || !hasAbility(scope(battle, place), ability)) return;
  refuse(`"${ability}" transforms its holder as it comes in, and Transform is not modelled, so no turn starts with it untransformed`);
}

function acted(battle: Battle, place: Participant, entry: Answering<'start'>): Battle {
  const ability = vitalsAt(battle, place).ability.id;
  const once = spentNow(battle, place, entry);
  if (once === null) return battle;
  let next = once;
  if (entry.entryDrops !== undefined) next = dropped(next, place, entry.entryDrops, ability);
  if (entry.entryBoost !== undefined) next = raisedOnEntry(next, place, entry.entryBoost, ability);
  if (entry.downloads === true) next = raisedOnEntry(next, place, downloaded(next, place), ability);
  if (entry.copiesAlly === true) next = costarred(next, place);
  if (entry.clearsAllies === true) next = medicated(next, place);
  if (entry.hostsAllies !== undefined) next = hosted(next, place, entry.hostsAllies);
  if (entry.clearsScreens !== undefined) next = cleaned(next, entry.clearsScreens);
  if (entry.curesOnEntry !== undefined) next = curedOnEntry(next, place, entry.curesOnEntry);
  if (entry.suppressesWeather === true) next = weatherChanged(next);
  if (entry.weatherChanges !== undefined) next = weatherChangedAt(next, place);
  if (entry.paradox === true) next = paradoxStarted(next, place);
  if (entry.traces === true) next = traced(next, place);
  if (entry.loafs === true) next = loafStarted(next, place);
  if (entry.terrainTypes !== undefined) next = mimicking(next, place);
  if (entry.suppressesItem === true) next = klutzStarted(next, place);
  if (entry.commands === true) next = commandTaken(next, place);
  if (entry.leavesWhenHurt === true) refuseLeaving(next, place);
  if (entry.embodies !== undefined) next = embodied(next, place, entry, ability);
  return next;
}

export function actsOnStart(entry: Answering<'start'>): boolean {
  return (
    entry.entryDrops !== undefined ||
    entry.entryBoost !== undefined ||
    entry.downloads === true ||
    entry.copiesAlly === true ||
    entry.clearsAllies === true ||
    entry.hostsAllies !== undefined ||
    entry.clearsScreens !== undefined ||
    entry.curesOnEntry !== undefined ||
    entry.suppressesWeather === true ||
    entry.weatherChanges !== undefined ||
    entry.paradox === true ||
    entry.startsWeather !== undefined ||
    entry.startsTerrain !== undefined ||
    entry.traces === true ||
    entry.loafs === true ||
    entry.terrainTypes !== undefined ||
    entry.suppressesItem === true ||
    entry.commands === true ||
    entry.embodies !== undefined
  );
}

export function started(battle: Battle, place: Participant): Battle {
  const weather = startsWeather(battle, place);
  const sunned = weather === null ? battle : weatherBrought(battle, place, weather);
  const terrain = startsTerrain(sunned, place);
  const grounded = terrain === null ? sunned : terrainBrought(sunned, place, terrain);
  return consultedBy(scope(grounded, place), 'start')
    .filter(({site}) => site === 'ability')
    .reduce((next, {entry}) => acted(next, place, entry), grounded);
}

function sourced(battle: Battle): void {
  const sky = battle.vitals.field.weather;
  if (sky === null || !STRONG_WEATHERS.includes(sky.id)) return;
  const held = places(battle).some(
    place => !fainted(vitalsAt(battle, place)) && ABILITIES[vitalsAt(battle, place).ability.id]?.holdsWeather === sky.id && hasAbility(scope(battle, place), vitalsAt(battle, place).ability.id)
  );
  if (!held) refuse(`the weather "${sky.id}" ends as soon as no Pokemon holds the ability that brings it, so no turn starts that way`);
}

export function startsSettled(battle: Battle): void {
  sourced(battle);
  for (const place of places(battle)) {
    if (fainted(vitalsAt(battle, place))) continue;
    refuseCommanding(battle, place);
    refuseLeaving(battle, place);
    refuseUntransformed(battle, place);
    refuseMistyped(battle, place);
    refuseUnembodied(battle, place);
    const view = scope(battle, place);
    if (!hasAbility(view, TRACE)) continue;
    if (holds(view, ABILITY_SHIELD)) refuse(`Trace under an Ability Shield stops looking for an ability, which this does not track`);
    if (traceable(battle, place) !== null) refuse(`Trace copies a foe's ability as soon as there is one to copy, so no turn starts with it uncopied`);
  }
}
