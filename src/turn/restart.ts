import {consultedBy, declaredHooks, reawakened, scope} from '../mechanics';
import type {Participation} from '../mechanics';
import {refuse} from '../refuse';
import type {Battle} from '../state';
import {fainted, places, vitalsAt} from '../state';

export type Settling = 'hits' | 'action' | 'residual';

const SETTLED_BEFORE: {readonly [K in Settling]: (entry: Participation) => string | null} = {
  hits: entry =>
    entry.suppressesBacklash === undefined ? null : 'whether the move spares its user a backlash, which the sim settles as the move begins',
  action: () => null,
  residual: entry => (declaredHooks(entry).includes('residual') ? 'a residual order the sim gathered while the gas was still out' : null),
};

export function restarted(battle: Battle, when: Settling): Battle {
  for (const place of places(battle)) {
    if (fainted(vitalsAt(battle, place))) continue;
    const view = scope(battle, place);
    if (!reawakened(view)) continue;
    for (const {id, entry} of consultedBy(view, 'start')) {
      const settled = SETTLED_BEFORE[when](entry);
      if (settled !== null)
        refuse(`Neutralizing Gas ends with its holder, and the ability "${id}" it wakes reaches into ${settled}, which this does not model`);
      if (entry.startsWeather !== undefined || entry.startsTerrain !== undefined) {
        refuse(`Neutralizing Gas ends with its holder, and the ability "${id}" it wakes brings weather or terrain, which this does not model`);
      }
    }
  }
  return battle;
}
