import type {ID} from '@pkmn/data';
import {ENDING, abilityKept, consultedBy, declaredHooks, scope, stillStanding, tableFor, tablesOf} from '../mechanics';
import type {Participation} from '../mechanics';
import {refuse} from '../refuse';
import type {Battle, Participant} from '../state';
import {fainted, hasCondition, places, samePlace, vitalsAt, withAbilityState, withVitalsAt} from '../state';
import {actionSpeed} from './speed';
import {actsOnStart, started} from './start';

export type Settling = 'hits' | 'action' | 'residual' | 'ability';

const NEUTRALIZING_GAS = 'neutralizinggas' as ID;

const GASTRO_ACID = 'gastroacid' as ID;

const SETTLED_BEFORE: {readonly [K in Settling]: (entry: Participation) => string | null} = {
  hits: entry =>
    entry.suppressesBacklash === undefined ? null : 'whether the move spares its user a backlash, which the sim settles as the move begins',
  action: () => null,
  residual: entry => (declaredHooks(entry).includes('residual') ? 'a residual order the sim gathered while the gas was still out' : null),
  ability: () => null,
};

function holdsGas(battle: Battle, place: Participant): boolean {
  const vitals = vitalsAt(battle, place);
  return vitals.ability.id === NEUTRALIZING_GAS && vitals.abilityState[ENDING] !== true;
}

function gassing(battle: Battle, place: Participant): boolean {
  return holdsGas(battle, place) && !hasCondition(vitalsAt(battle, place).volatiles, GASTRO_ACID);
}

function gasEnding(battle: Battle, place: Participant): Battle {
  return withVitalsAt(battle, place, withAbilityState(vitalsAt(battle, place), {[ENDING]: true}));
}

function waking(battle: Battle): readonly Participant[] {
  return places(battle).filter(place => {
    const vitals = vitalsAt(battle, place);
    if (fainted(vitals) || vitals.ability.id === NEUTRALIZING_GAS || hasCondition(vitals.volatiles, GASTRO_ACID)) return false;
    return !abilityKept(scope(battle, place));
  });
}

function acting(battle: Battle, place: Participant): boolean {
  return consultedBy(scope(battle, place), 'start').some(({site, entry}) => site === 'ability' && actsOnStart(entry));
}

function settledBefore(battle: Battle, place: Participant, when: Settling): void {
  for (const {id, site} of consultedBy(scope(battle, place), 'start').filter(({site}) => site === 'ability')) {
    const settled = SETTLED_BEFORE[when](tableFor(tablesOf(battle), site)[id] ?? {});
    if (settled !== null) refuse(`Neutralizing Gas ends, and the ability "${id}" it wakes reaches into ${settled}, which this does not model`);
  }
}

function woken(battle: Battle, when: Settling): Battle {
  const speeds = new Map(waking(battle).map(place => [place, actionSpeed(battle, place)] as const));
  const ordered = [...speeds.keys()].sort((a, b) => speeds.get(b)! - speeds.get(a)!);
  const actors = ordered.filter(place => acting(battle, place));
  for (const [index, place] of actors.entries()) {
    if (actors.slice(index + 1).some(other => speeds.get(other) === speeds.get(place))) {
      refuse(`Neutralizing Gas ends and wakes two abilities that act on start at the same speed, an order the sim leaves to chance`);
    }
  }
  return ordered.reduce((next, place) => {
    settledBefore(next, place, when);
    return started(next, place);
  }, battle);
}

function ended(battle: Battle, holder: Participant, when: Settling): Battle {
  const others = places(battle).filter(place => !samePlace(place, holder));
  if (others.some(place => gassing(battle, place) && stillStanding(battle, place))) {
    refuse(`Neutralizing Gas ends on one holder while another holds it still, which this does not track`);
  }
  return woken(gasEnding(battle, holder), when);
}

export function gasEnded(battle: Battle, holder: Participant): Battle {
  return holdsGas(battle, holder) ? ended(battle, holder, 'ability') : battle;
}

export function restarted(battle: Battle, when: Settling): Battle {
  const spent = places(battle).filter(place => holdsGas(battle, place) && !stillStanding(battle, place));
  if (spent.length === 0) return battle;
  if (spent.length > 1) refuse(`two Neutralizing Gas holders faint together, an order this does not track`);
  return ended(battle, spent[0]!, when);
}
