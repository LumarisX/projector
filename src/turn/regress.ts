import type {BattleState} from '../state';
import {buildAt, fainted, places, shownBuild, sideBuild, slotAt, teamMember, vitalsAt, withVitalsAt} from '../state';

export function regressed<T extends BattleState>(before: BattleState, after: T): T {
  return places(after)
    .filter(held => !fainted(vitalsAt(before, held)) && fainted(vitalsAt(after, held)))
    .reduce((next, fell) => {
      const vitals = vitalsAt(next, fell);
      const slot = slotAt(next, fell);
      const member = teamMember(sideBuild(next, slot.side), slot.index);
      const reverts = vitals.forme !== null && !vitals.forme.permanent;
      const reformed = reverts ? {...vitals, forme: null} : vitals;
      const shown = shownBuild(member, reformed).species.types;
      const typed = reformed.terastallized === null && reformed.types.join('/') !== shown.join('/') ? {...reformed, types: shown} : reformed;
      const build = reverts ? member : buildAt(next, fell);
      const base = typed.megaEvolved && member.mega !== null ? member.mega.baseAbility : build.baseAbility;
      const restored = typed.ability.id === base.id ? typed : {...typed, ability: base};
      return restored === vitals ? next : withVitalsAt(next, fell, restored);
    }, after);
}
