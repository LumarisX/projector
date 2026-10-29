import type {Battle, Participant} from '../state';
import {buildAt, maxhp, vitalsAt, withHp, withVitalsAt} from '../state';

export function mended(battle: Battle, place: Participant, amount: number): Battle {
  const raw = Math.trunc(amount > 0 && amount <= 1 ? 1 : amount);
  if (raw <= 0) return battle;
  const vitals = vitalsAt(battle, place);
  const full = maxhp(buildAt(battle, place));
  if (vitals.hp === 0 || vitals.hp >= full) return battle;
  return withVitalsAt(battle, place, withHp(vitals, Math.min(full, vitals.hp + raw)));
}
