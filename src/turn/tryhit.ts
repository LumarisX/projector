import type {ID, Move} from '@pkmn/data';
import {refuse} from '../refuse';
import {abilityKept, commanding, consultedIn, defending, engagement, selfDirected, selfVitals} from '../mechanics';
import type {Absorption, Answering, Engagement} from '../mechanics';
import type {Battle, Participant} from '../state';
import {borneAt, fresh, hasCondition, samePlace, vitalsAt, writeAt} from '../state';
import {shifted} from './boosts';
import {priorityOf} from './order';
import {breaching} from './protect';
import {mended} from './heal';
import {attacked} from './target';

export type Tried = {
  readonly battle: Battle;
  readonly stopped: boolean;
};

function consulted(view: Engagement): readonly Answering<'hit'>[] {
  return consultedIn(view, 'hit').map(({entry}) => entry);
}

function absorbed(battle: Battle, place: Participant, target: Participant, move: Move, absorption: Absorption): Battle {
  switch (absorption.kind) {
    case 'heal':
      return mended(battle, target, absorption.amount);
    case 'boost':
      return shifted(battle, place, target, move, absorption.boosts).battle;
    case 'volatile':
      if (hasCondition(vitalsAt(battle, target).volatiles, absorption.id)) return battle;
      return writeAt(battle, borneAt('volatile', target), fresh(battle.build.gen, absorption.id), `the move "${move.name}"`);
  }
}

const PROTECTION = 'protect' as ID;

export const SUBSTITUTE = 'substitute' as ID;

const HELPING_HAND = 'helpinghand';

export function behindSubstitute(battle: Battle, place: Participant, target: Participant, move: Move): boolean {
  if (samePlace(place, target) || !hasCondition(vitalsAt(battle, target).volatiles, SUBSTITUTE)) return false;
  return move.flags['bypasssub'] !== 1 && move.infiltrates !== true;
}

export const OWN_TRY_HIT: {readonly [move: string]: (view: Engagement) => boolean} = {
  gastroacid: view => abilityKept(defending(view)),
  disable: view => selfVitals(defending(view)).lastMove === null,
  helpinghand: view => !(view.state.active?.pending.some(place => samePlace(place, view.target)) ?? false),
};

export function tryHit(battle: Battle, place: Participant, move: Move, target: Participant = attacked(battle, place, move)): Tried {
  const view = engagement(battle, place, target);
  if (selfDirected(view)) return {battle, stopped: false};
  if (commanding(defending(view)) && move.id !== HELPING_HAND) return {battle, stopped: true};
  if (OWN_TRY_HIT[move.id]?.(view) ?? false) return {battle, stopped: true};
  const entries = consulted(view);
  const priority = priorityOf(battle, place, move);
  if (entries.some(entry => entry.shields?.(view, move, priority) ?? false)) {
    const breach = breaching(view, move);
    if (breach === null) return {battle, stopped: true};
    if (breach === 'quarter' && !hasCondition(vitalsAt(battle, target).volatiles, PROTECTION)) {
      refuse(`the move "${move.name}" breaks through a guard on its target's side for a quarter, which only Protect is modelled for`);
    }
  }
  if (entries.some(entry => entry.blocksMove?.(view, move, priority) ?? false)) return {battle, stopped: true};
  for (const entry of entries) {
    const absorption = entry.absorbs?.(view, move) ?? null;
    if (absorption !== null) return {battle: absorbed(battle, place, target, move, absorption), stopped: true};
  }
  if (move.category === 'Status' && behindSubstitute(battle, place, target, move)) return {battle, stopped: true};
  return {battle, stopped: false};
}
