import type {BoostID, ID} from '@pkmn/data';
import {hasAbility, scope, selfBuild, weather} from '../mechanics';
import type {Scope} from '../mechanics';
import type {Battle, BattleState, Participant} from '../state';
import {borneAt, clearAt, condition, getCondition, vitalsAt, withItemSpent, withVitalsAt, writeAt} from '../state';
import {boosted} from './speed';
import {symbiotic} from './symbiosis';

type Paradox = {
  readonly id: ID;
  readonly charged: (state: BattleState, view: Scope) => boolean;
};

const PARADOXES: readonly Paradox[] = [
  {id: 'protosynthesis' as ID, charged: (_state, view) => weather(view)?.id === 'sunnyday'},
  {id: 'quarkdrive' as ID, charged: state => state.vitals.field.terrain?.id === 'electricterrain'},
];

const BOOSTER_ENERGY = 'boosterenergy';

const BEST_STAT_ORDER: readonly BoostID[] = ['atk', 'def', 'spa', 'spd', 'spe'];

function bestStat(battle: Battle, place: Participant): BoostID {
  const view = scope(battle, place);
  const stats = selfBuild(view).stats;
  const boosts = vitalsAt(battle, place).boosts;
  let best: BoostID = 'atk';
  let highest = 0;
  for (const stat of BEST_STAT_ORDER) {
    const value = boosted(stats[stat as keyof typeof stats], boosts[stat]);
    if (value > highest) {
      best = stat;
      highest = value;
    }
  }
  return best;
}

function opened(battle: Battle, place: Participant, id: ID, fromBooster: boolean): Battle {
  const state = fromBooster ? {bestStat: bestStat(battle, place), fromBooster: true} : {bestStat: bestStat(battle, place)};
  return writeAt(battle, borneAt('volatile', place), condition(id, state), `the ability "${id}"`);
}

function reacted(battle: Battle, place: Participant, paradox: Paradox): Battle {
  const view = scope(battle, place);
  if (!hasAbility(view, paradox.id)) return battle;
  const held = getCondition(vitalsAt(battle, place).volatiles, paradox.id);
  if (paradox.charged(battle, view)) return held === undefined ? opened(battle, place, paradox.id, false) : battle;
  if (held !== undefined && held.state['fromBooster'] !== true) return clearAt(battle, borneAt('volatile', place), paradox.id, `the ability "${paradox.id}"`);
  return battle;
}

function boosterUsed(battle: Battle, place: Participant, paradox: Paradox): Battle {
  const view = scope(battle, place);
  const vitals = vitalsAt(battle, place);
  if (vitals.item?.id !== BOOSTER_ENERGY || !hasAbility(view, paradox.id) || paradox.charged(battle, view)) return battle;
  const emptied = symbiotic(withVitalsAt(battle, place, withItemSpent(vitals)), place);
  if (getCondition(vitalsAt(emptied, place).volatiles, paradox.id) !== undefined) return emptied;
  return opened(emptied, place, paradox.id, true);
}

export function paradoxStarted(battle: Battle, place: Participant): Battle {
  return PARADOXES.reduce((next, paradox) => reacted(next, place, paradox), battle);
}

export function energized(battle: Battle, place: Participant): Battle {
  let next = battle;
  for (const paradox of PARADOXES) next = reacted(next, place, paradox);
  for (const paradox of PARADOXES) next = boosterUsed(next, place, paradox);
  return next;
}
