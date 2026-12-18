import type {ID} from '@pkmn/data';
import {TRAPPED, consultedBy, consultedIn, damages, declaredHooks, engagement, ignoringAbility, knobsOf, scope, statusStates, tablesOf, typeBlocks} from '../mechanics';
import type {Answering, Arrival, Site} from '../mechanics';
import type {Distribution} from '../probability';
import {certain, evenly, flatMap, map} from '../probability';
import {refuse} from '../refuse';
import type {AbilityState, Battle, ConditionScalar, Participant, PokemonVitals, Where} from '../state';
import {
  battleKey,
  borneAt,
  buildAt,
  cameIn,
  clearAt,
  condition,
  fainted,
  hasCondition,
  leftField,
  opposing,
  places,
  readAt,
  sideBuild,
  sideVitals,
  switching,
  teamMember,
  vitalsAt,
  withSideVitals,
  writeAt,
} from '../state';
import {shifted} from './boosts';
import {abilityEnded} from './end';
import {packed} from './eject';
import {fallen} from './faint';
import {formeShifted, mimicking} from './forme';
import {regressed} from './regress';
import {settledResidue} from './residual';
import {afflicted, battleStateKey, takesStatus} from './secondary';
import {commandTaken, started} from './start';
import {updated} from './update';

const STICKY_WEB = 'stickyweb' as ID;

const SUB_ORDER: {readonly [S in Site]: number} = {
  status: 2,
  volatile: 2,
  'side condition': 4,
  weather: 5,
  terrain: 5,
  'field condition': 5,
  ability: 7,
  item: 8,
};

type Declared = {readonly [key: string]: unknown};

function effectOf(battle: Battle, site: Site, id: ID): Declared | undefined {
  const gen = battle.build.gen;
  const found = site === 'ability' ? gen.abilities.get(id) : site === 'item' ? gen.items.get(id) : gen.conditions.get(id);
  return found as unknown as Declared | undefined;
}

function switchInPriority(battle: Battle, site: Site, id: ID): number {
  const declared = effectOf(battle, site, id)?.['onSwitchInPriority'];
  return typeof declared === 'number' ? declared : 0;
}

function leaving(battle: Battle, place: Participant, dragged: boolean): Distribution<Battle> {
  const settled = dragged ? battle : updated(battle);
  return consultedBy(scope(settled, place), 'leave').reduce<Distribution<Battle>>(
    (sofar, {id, entry}) =>
      flatMap(sofar, battleKey, next => {
        const residue = entry.leaving?.(scope(next, place)) ?? null;
        return residue === null ? certain(next, battleKey) : settledResidue(next, place, id, residue);
      }),
    certain(settled, battleKey)
  );
}

function itemEnded(battle: Battle, place: Participant): Battle {
  for (const {id, site, entry} of consultedBy(scope(battle, place), 'end')) {
    if (site === 'item' && declaredHooks(entry).includes('end')) refuse(`the item "${id}" ends as its holder leaves the field, which this does not model`);
  }
  return battle;
}

function initialState(index: number, battle: Battle, place: Participant): AbilityState {
  const ability = teamMember(sideBuild(battle, place.side), index).baseAbility.id;
  const tracked = tablesOf(battle).abilities[ability]?.tracks ?? {};
  const state: {[key: string]: string | number | boolean} = {};
  for (const [key, value] of Object.entries(tracked)) if (value !== null) state[key] = value;
  return state;
}

export type Passing = 'copyvolatile' | 'shedtail';

const SUBSTITUTE = 'substitute' as ID;

const CHANGED_AS_COPIED: readonly string[] = ['gastroacid', 'powershift', 'powertrick'];

function passed(battle: Battle, outgoing: PokemonVitals, incoming: PokemonVitals, passing: Passing | null): PokemonVitals {
  if (passing === null) return incoming;
  const volatiles = outgoing.volatiles.filter(entry =>
    passing === 'shedtail' ? entry.id === SUBSTITUTE : effectOf(battle, 'volatile', entry.id)?.['noCopy'] !== true
  );
  for (const entry of volatiles) {
    if (CHANGED_AS_COPIED.includes(entry.id)) refuse(`"${entry.id}" is passed to a Pokemon coming in and changes as it is copied, which this does not model`);
  }
  return {...incoming, volatiles, boosts: passing === 'shedtail' ? incoming.boosts : outgoing.boosts};
}

function withdrawn(battle: Battle, place: Participant, to: number, passing: Passing | null): Battle {
  const side = sideVitals(battle, place.side);
  const from = side.active[place.position];
  const incoming = side.pokemon[to];
  if (from === undefined || incoming === undefined) throw new Error(`side ${place.side} cannot switch position ${place.position} to team index ${to}`);
  const outgoing = side.pokemon[from];
  if (outgoing === undefined) throw new Error(`side ${place.side} has no Pokemon at team index ${from}`);
  const member = teamMember(sideBuild(battle, place.side), from);
  const ability = teamMember(sideBuild(battle, place.side), to).baseAbility.id;
  const pokemon = side.pokemon.map((vitals, index) => {
    if (index === from) return leftField(vitals, member);
    if (index !== to) return vitals;
    return passed(battle, outgoing, cameIn(incoming, initialState(to, battle, place), tablesOf(battle).abilities[ability]?.outlasting ?? []), passing);
  });
  const active = side.active.map((index, position) => (position === place.position ? to : index));
  return withSideVitals(battle, place.side, {...side, active, pokemon});
}

function whereOf(site: Site, place: Participant): Where {
  switch (site) {
    case 'status':
    case 'volatile':
    case 'ability':
    case 'item':
      return borneAt(site, place);
    case 'side condition':
      return {site: 'side', side: place.side};
    case 'weather':
      return {site: 'weather'};
    case 'terrain':
      return {site: 'terrain'};
    case 'field condition':
      return {site: 'pseudoWeather'};
  }
}

function reset(battle: Battle, where: Where, id: ID, keys: readonly string[]): Battle {
  const current = readAt(battle, where, id);
  if (current === null) return battle;
  const zeroed: {[key: string]: ConditionScalar} = {...current.state};
  for (const key of keys) zeroed[key] = 0;
  return writeAt(battle, where, condition(id, zeroed), `"${id}" as its holder comes in`);
}

function foeOf(battle: Battle, place: Participant, id: ID): Participant {
  const foe = {side: opposing(place.side), position: 0};
  if (fainted(vitalsAt(battle, foe))) refuse(`"${id}" acts on a Pokemon coming in with its source's side empty, which this does not model`);
  return foe;
}

function stateKey(state: {readonly [key: string]: ConditionScalar}): string {
  return JSON.stringify(state);
}

function landed(battle: Battle, place: Participant, site: Site, id: ID, arrival: Arrival): Distribution<Battle> {
  const cause = `the ${site} "${id}"`;
  switch (arrival.kind) {
    case 'damage':
      return map(settledResidue(battle, place, id, damages(arrival.amount)), battleKey, after => fallen(battle, regressed(battle, after)));
    case 'poison': {
      const foe = foeOf(battle, place, id);
      if (!takesStatus(engagement(battle, foe, place), null, arrival.status)) return certain(battle, battleKey);
      return map(evenly(statusStates(knobsOf(battle), arrival.status), stateKey), battleStateKey, state => afflicted(battle, place, arrival.status, state, null, cause));
    }
    case 'lowered':
      return certain(shifted(battle, foeOf(battle, place, id), place, null, arrival.boosts, false, STICKY_WEB).battle, battleKey);
    case 'absorbed':
      return certain(clearAt(battle, whereOf(site, place), id, cause), battleKey);
  }
}

function arrived(battle: Battle, place: Participant, site: Site, id: ID, entry: Answering<'enter'>): Distribution<Battle> {
  const ready = entry.resetsOnEntry === undefined ? battle : reset(battle, whereOf(site, place), id, entry.resetsOnEntry);
  const arrival = entry.entering?.(scope(ready, place)) ?? null;
  return arrival === null ? certain(ready, battleKey) : landed(ready, place, site, id, arrival);
}

function abilityStarted(battle: Battle, place: Participant): Battle {
  const ability = vitalsAt(battle, place).ability.id;
  const view = scope(battle, place);
  if (ignoringAbility(view)) return battle;
  if (tablesOf(battle).abilities[ability]?.transformsOnEntry === true) refuse(`"${ability}" transforms its holder as it comes in, and Transform is not modelled`);
  const shift = tablesOf(battle).abilities[ability]?.entryForme?.(view) ?? null;
  return started(mimicking(shift === null ? battle : formeShifted(battle, place, shift), place), place);
}

function itemStarted(battle: Battle, place: Participant, entry: Answering<'start'>): Battle {
  const cleared = entry.startClears;
  if (cleared === undefined || !hasCondition(vitalsAt(battle, place).volatiles, cleared)) return battle;
  return clearAt(battle, borneAt('volatile', place), cleared, 'an item as its holder comes in');
}

type Handler = {
  readonly priority: number;
  readonly subOrder: number;
  readonly index: number;
  readonly run: (battle: Battle) => Distribution<Battle>;
};

function handlers(battle: Battle, place: Participant): readonly Handler[] {
  const view = scope(battle, place);
  const found: Handler[] = [];
  const add = (site: Site, id: ID, run: Handler['run']): void => {
    found.push({priority: switchInPriority(battle, site, id), subOrder: SUB_ORDER[site], index: found.length, run});
  };
  for (const {id, site, entry} of consultedBy(view, 'enter')) {
    if (entry.entering === undefined && entry.resetsOnEntry === undefined) continue;
    add(site, id, next => arrived(next, place, site, id, entry));
  }
  add('ability', vitalsAt(battle, place).ability.id, next => certain(abilityStarted(next, place), battleKey));
  for (const {id, site, entry} of consultedBy(view, 'start')) {
    if (site === 'item' && entry.startClears !== undefined) add(site, id, next => certain(itemStarted(next, place, entry), battleKey));
  }
  return [...found].sort((a, b) => b.priority - a.priority || a.subOrder - b.subOrder || a.index - b.index);
}

function commandedOnArrival(battle: Battle, place: Participant): Battle {
  if (fainted(vitalsAt(battle, place))) return battle;
  return places(battle)
    .filter(ally => ally.side === place.side && ally.position !== place.position && !fainted(vitalsAt(battle, ally)))
    .reduce((next, ally) => commandTaken(next, ally), battle);
}

function entering(battle: Battle, place: Participant): Distribution<Battle> {
  const arrived = handlers(battle, place).reduce<Distribution<Battle>>(
    (sofar, handler) => flatMap(sofar, battleKey, next => (fainted(vitalsAt(next, place)) ? certain(next, battleKey) : handler.run(next))),
    certain(battle, battleKey)
  );
  return map(arrived, battleKey, next => commandedOnArrival(next, place));
}

function trappedBy(battle: Battle, place: Participant, foe: Participant): boolean {
  const view = engagement(battle, foe, place);
  return consultedIn(view, 'trap').some(({role, entry}) => role === 'attacker' && (entry.trapsFoe?.(view) ?? false));
}

export function trapped(battle: Battle, place: Participant): boolean {
  const vitals = vitalsAt(battle, place);
  if (fainted(vitals)) return false;
  const own = engagement(battle, place, place);
  const held = consultedIn(own, 'trap').filter(({role}) => role === 'target');
  if (held.some(({entry}) => entry.pins === true)) return true;
  if (typeBlocks(knobsOf(battle), TRAPPED, vitals.types) || held.some(({entry}) => entry.frees === true)) return false;
  if (held.some(({entry}) => entry.trapsHolder?.(own) ?? false)) return true;
  return places(battle).some(foe => foe.side !== place.side && !fainted(vitalsAt(battle, foe)) && trappedBy(battle, place, foe));
}

export function untrapped(battle: Battle): void {
  for (const place of places(battle)) {
    if (switching(battle.commitment, place) && trapped(battle, place)) {
      refuse(`${buildAt(battle, place).species.name} is trapped, so it could not have chosen to switch`);
    }
  }
}

export function switched(battle: Battle, place: Participant, to: number, dragged = false, passing: Passing | null = null): Distribution<Battle> {
  return flatMap(leaving(battle, place, dragged), battleKey, left => {
    const swapped = updated(withdrawn(itemEnded(abilityEnded(left, place), place), place, to, passing));
    return map(entering(swapped, place), battleKey, after => packed(updated(after)));
  });
}
