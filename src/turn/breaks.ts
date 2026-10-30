import type {Move} from '@pkmn/data';
import {consultedBy, scope} from '../mechanics';
import type {BattleState, Participant} from '../state';

type Declared = {readonly [key: string]: unknown};

export function ignoresAbility(battle: BattleState, place: Participant, move: Move): boolean {
  if ((move as unknown as Declared)['ignoreAbility'] === true) return true;
  const view = scope(battle, place);
  return consultedBy(view, 'breaks').some(({entry}) => entry.breaksAbilities?.(view, move) ?? false);
}
