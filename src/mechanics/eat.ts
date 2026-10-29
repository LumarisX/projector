import {fainted, places, vitalsAt} from '../state';
import {consultedBy} from './consult';
import {scope, type Scope} from './scope';

export function edible(view: Scope): boolean {
  for (const place of places(view.state)) {
    if (place.side === view.self.side || fainted(vitalsAt(view.state, place))) continue;
    const foe = scope(view.state, place);
    if (consultedBy(foe, 'update').some(({entry}) => entry.forbidsEating?.(foe) ?? false)) return false;
  }
  return true;
}
