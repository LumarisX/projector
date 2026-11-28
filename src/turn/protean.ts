import type {Move} from '@pkmn/data';
import {consultedIn, engagement} from '../mechanics';
import type {Battle, Participant} from '../state';
import {buildAt, vitalsAt, withAbilityState, withVitalsAt} from '../state';

const TYPE_LOCKED: readonly number[] = [493, 773];

export function typeShifted(battle: Battle, place: Participant, move: Move): Battle {
  const view = engagement(battle, place, place);
  const mark = consultedIn(view, 'damage').find(({role, entry}) => role === 'attacker' && entry.shiftsType !== undefined)?.entry.shiftsType;
  if (mark === undefined) return battle;
  const vitals = vitalsAt(battle, place);
  if (vitals.abilityState[mark] === true || move.flags['futuremove'] === 1 || move.type === '???') return battle;
  if (vitals.types.join() === move.type) return battle;
  if (vitals.terastallized !== null || TYPE_LOCKED.includes(buildAt(battle, place).species.num)) return battle;
  return withVitalsAt(battle, place, withAbilityState({...vitals, types: [move.type]}, {[mark]: true}));
}
