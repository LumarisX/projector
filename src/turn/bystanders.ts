import type {ID} from '@pkmn/data';
import {ABILITIES, CONDITIONS, ITEMS, heldOnlyToEvolve, type Table} from '../mechanics';
import {refuse} from '../refuse';
import type {BattleState, Participant} from '../state';
import {fainted, places, vitalsAt} from '../state';
import {alliesOf} from './target';

const ONE_EACH = 2;

function tabled(state: BattleState, table: Table, kind: string, id: ID): void {
  if (table[id] !== undefined || heldOnlyToEvolve(state.build.gen, kind, id)) return;
  refuse(`the ${kind} "${id}" is not supported, and with more than one Pokemon a side it may reach one it is not consulted for`);
}

function reaching(state: BattleState, place: Participant, table: Table, kind: string, id: ID): void {
  const reach = table[id]?.reaches;
  if (reach === undefined) return;
  const reached = reach === 'field' ? places(state).length > ONE_EACH : alliesOf(state, place).some(ally => !fainted(vitalsAt(state, ally)));
  if (reached) refuse(`the ${kind} "${id}" reaches ${reach === 'field' ? 'every Pokemon on the field' : "its holder's ally"}, which this does not model yet`);
}

export function bystanding(state: BattleState): void {
  if (places(state).length <= ONE_EACH) return;
  for (const place of places(state)) {
    const vitals = vitalsAt(state, place);
    if (fainted(vitals)) continue;
    tabled(state, ABILITIES, 'ability', vitals.ability.id);
    reaching(state, place, ABILITIES, 'ability', vitals.ability.id);
    if (vitals.item !== null) {
      tabled(state, ITEMS, 'item', vitals.item.id);
      reaching(state, place, ITEMS, 'item', vitals.item.id);
    }
    for (const condition of [...(vitals.status === null ? [] : [vitals.status]), ...vitals.volatiles]) {
      tabled(state, CONDITIONS, 'condition', condition.id);
      reaching(state, place, CONDITIONS, 'condition', condition.id);
    }
  }
}
