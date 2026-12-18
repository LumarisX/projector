import type {ID} from '@pkmn/data';
import type {Answering} from './fields';
import {participation, type Hook, type Table} from './hooks';
import {tablesOf, type Tables} from './layers';
import type {BattleState, Participant} from '../state';
import {fainted, places, samePlace, vitalsAt} from '../state';
import {
  attacking,
  defending,
  ignoringAbility,
  itemIgnored,
  ownConditions,
  pseudoWeather,
  scope,
  selfVitals,
  suppressed,
  terrain,
  weather,
  type Engagement,
  type Scope,
} from './scope';

export type Site = 'ability' | 'item' | 'status' | 'volatile' | 'side condition' | 'weather' | 'terrain' | 'field condition';

export type Role = 'self' | 'attacker' | 'target' | 'field' | 'attackerAlly' | 'targetAlly';

export const BORNE: readonly Site[] = ['ability', 'item', 'status', 'volatile'];

export const SIDE: readonly Site[] = ['side condition'];

export const FIELD: readonly Site[] = ['weather', 'terrain', 'field condition'];

const CARRIED: readonly Site[] = [...BORNE, ...SIDE];

export type Consultation = {readonly role: Role; readonly sites: readonly Site[]};

const ACROSS: readonly Consultation[] = [
  {role: 'attacker', sites: CARRIED},
  {role: 'target', sites: CARRIED},
  {role: 'field', sites: FIELD},
];

const AT_TARGET: readonly Consultation[] = [
  {role: 'target', sites: CARRIED},
  {role: 'field', sites: FIELD},
];

const AROUND: readonly Consultation[] = [
  {role: 'self', sites: CARRIED},
  {role: 'field', sites: FIELD},
];

export const CONSULTED: {readonly [K in Hook]: readonly Consultation[]} = {
  speed: AROUND,
  priority: AROUND,
  prevent: AROUND,
  pp: AT_TARGET,
  accuracy: ACROSS,
  hits: [{role: 'attacker', sites: BORNE}],
  crit: ACROSS,
  damage: ACROSS,
  hit: AT_TARGET,
  immunity: [{role: 'attacker', sites: BORNE}],
  redirect: [{role: 'self', sites: BORNE}],
  copy: [{role: 'self', sites: ['ability']}],
  inherit: [{role: 'self', sites: ['ability']}],
  type: AROUND,
  allied: [
    {role: 'attackerAlly', sites: ['ability']},
    {role: 'targetAlly', sites: ['ability']},
  ],
  damagingHit: ACROSS,
  status: [{role: 'attacker', sites: BORNE}, ...AT_TARGET],
  boost: AT_TARGET,
  self: [
    {role: 'self', sites: BORNE},
    {role: 'field', sites: FIELD},
  ],
  residual: AROUND,
  update: [{role: 'self', sites: BORNE}],
  breaks: [{role: 'self', sites: BORNE}],
  start: [{role: 'self', sites: ['ability', 'item']}],
  end: [{role: 'self', sites: ['ability', 'item']}],
  leave: [{role: 'self', sites: BORNE}],
  enter: AROUND,
  trap: [
    {role: 'attacker', sites: ['ability']},
    {role: 'target', sites: BORNE},
  ],
  drag: [{role: 'target', sites: BORNE}],
  weight: [{role: 'self', sites: BORNE}],
  take: [{role: 'self', sites: BORNE}],
};

const DELIVERED_TO_AN_IGNORED_ABILITY: readonly Hook[] = ['end'];

const UNBROKEN: readonly Hook[] = ['start'];

export type Consulted<H extends Hook = Hook> = {
  readonly role: Role;
  readonly site: Site;
  readonly id: ID;
  readonly entry: Answering<H>;
  readonly holder: Participant;
};

export function tableFor(tables: Tables, site: Site): Table {
  if (site === 'ability') return tables.abilities;
  return site === 'item' ? tables.items : tables.conditions;
}

function present(view: Scope, site: Site): readonly ID[] {
  const vitals = selfVitals(view);
  switch (site) {
    case 'ability':
      return [vitals.ability.id];
    case 'item':
      return vitals.item === null ? [] : [vitals.item.id];
    case 'status':
      return vitals.status === null ? [] : [vitals.status.id];
    case 'volatile':
      return vitals.volatiles.map(volatile => volatile.id);
    case 'side condition':
      return ownConditions(view).map(condition => condition.id);
    case 'weather': {
      const sky = weather(view);
      return sky === null ? [] : [sky.id];
    }
    case 'terrain': {
      const ground = terrain(view);
      return ground === null ? [] : [ground.id];
    }
    case 'field condition':
      return pseudoWeather(view).map(condition => condition.id);
  }
}

function gathered<H extends Hook>(view: Scope, hook: H, consultation: Consultation): readonly Consulted<H>[] {
  const found: Consulted<H>[] = [];
  for (const site of consultation.sites) {
    if (site === 'ability' && !DELIVERED_TO_AN_IGNORED_ABILITY.includes(hook) && ((!UNBROKEN.includes(hook) && suppressed(view)) || ignoringAbility(view))) {
      continue;
    }
    if (site === 'item' && itemIgnored(view)) continue;
    for (const id of present(view, site)) {
      found.push({role: consultation.role, site, id, entry: participation(tableFor(tablesOf(view.state), site), site, id, hook, view.state.build.gen), holder: view.self});
    }
  }
  return found;
}

const ACROSS_ROLES: readonly Role[] = ['attacker', 'target', 'attackerAlly', 'targetAlly'];

export function consultedBy<H extends Hook>(view: Scope, hook: H): readonly Consulted<H>[] {
  const found: Consulted<H>[] = [];
  for (const consultation of CONSULTED[hook]) {
    if (ACROSS_ROLES.includes(consultation.role)) {
      throw new Error(`${hook} is consulted across an engagement, which one side cannot answer on its own`);
    }
    found.push(...gathered(view, hook, consultation));
  }
  return found;
}

function alliesOf(state: BattleState, place: Participant): readonly Scope[] {
  return places(state)
    .filter(held => held.side === place.side && !samePlace(held, place) && !fainted(vitalsAt(state, held)))
    .map(held => scope(state, held));
}

function seenBy(view: Engagement, role: Role): readonly Scope[] {
  switch (role) {
    case 'target':
      return [defending(view)];
    case 'attackerAlly':
      return alliesOf(view.state, view.attacker);
    case 'targetAlly':
      return alliesOf(view.state, view.target);
    default:
      return [attacking(view)];
  }
}

export function consultedIn<H extends Hook>(view: Engagement, hook: H): readonly Consulted<H>[] {
  const found: Consulted<H>[] = [];
  for (const consultation of CONSULTED[hook]) {
    if (consultation.role === 'self') throw new Error(`${hook} is consulted from one side, which an engagement does not name`);
    for (const seen of seenBy(view, consultation.role)) found.push(...gathered(seen, hook, consultation));
  }
  return found;
}
