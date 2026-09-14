import type {Move} from '@pkmn/data';
import {borneBy, onField, scope} from '../mechanics';
import type {Backlash, Participation, Scope} from '../mechanics';
import {refuse} from '../refuse';
import type {Battle, Participant} from '../state';
import {buildAt, maxhp, vitalsAt, withHp, withVitalsAt} from '../state';

const CHLOROBLAST = 'chloroblast';

export type SelfEffects = {
  readonly move: Move;
  readonly drain: readonly [number, number] | null;
  readonly recoil: readonly [number, number] | null;
  readonly crashes: boolean;
};

export function selfEffects(move: Move): SelfEffects {
  if (move.struggleRecoil) refuse(`the move "${move.name}" recoils off its user's own maximum hp, which this does not model`);
  if (move.mindBlownRecoil) refuse(`the move "${move.name}" recoils between hits rather than after the move, which this does not model`);
  if (move.id === CHLOROBLAST) refuse(`the move "${move.name}" recoils off its user's own maximum hp, which this does not model`);
  if (move.selfdestruct !== undefined) refuse(`the move "${move.name}" faints its user, which this does not model`);
  if (move.selfSwitch !== undefined) refuse(`the move "${move.name}" switches its user out, which this does not model`);
  if (move.self !== undefined) refuse(`the move "${move.name}" applies an effect to its user, which this does not model`);
  if (move.selfBoost !== undefined) refuse(`the move "${move.name}" boosts its user, which this does not model`);
  if (move.heal !== undefined) refuse(`the move "${move.name}" heals its user by a share of its maximum hp, which this does not model`);
  return {move, drain: move.drain ?? null, recoil: move.recoil ?? null, crashes: move.hasCrashDamage === true};
}

function consulted(view: Scope): readonly Participation[] {
  return [...borneBy(view, 'self'), ...onField(view, 'self')];
}

function healed(battle: Battle, place: Participant, amount: number): Battle {
  const vitals = vitalsAt(battle, place);
  const full = maxhp(buildAt(battle, place));
  if (vitals.hp === 0 || vitals.hp >= full) return battle;
  return {...battle, ...withVitalsAt(battle, place, withHp(vitals, Math.min(full, vitals.hp + amount)))};
}

export function hurt(battle: Battle, place: Participant, move: Move, cause: Backlash, raw: number): Battle {
  const view = scope(battle, place);
  if (consulted(view).some(entry => entry.blocksBacklash?.(view, move, cause) ?? false)) return battle;
  const vitals = vitalsAt(battle, place);
  return {...battle, ...withVitalsAt(battle, place, withHp(vitals, Math.max(0, vitals.hp - Math.max(1, Math.floor(raw)))))};
}

export function drained(battle: Battle, place: Participant, effects: SelfEffects, dealt: number): Battle {
  const drain = effects.drain;
  if (drain === null || dealt <= 0) return battle;
  const share = (dealt * drain[0]) / drain[1];
  const raw = battle.build.gen.num > 4 ? Math.round(share) : Math.max(1, Math.floor(share));
  if (raw === 0) return battle;
  return healed(battle, place, raw <= 1 ? 1 : Math.trunc(raw));
}

export function backlashed(battle: Battle, place: Participant, effects: SelfEffects, landed: boolean, dealt: number): Battle {
  const {move, recoil} = effects;
  if (vitalsAt(battle, place).hp === 0) return battle;
  if (!landed) return effects.crashes ? hurt(battle, place, move, 'crash', maxhp(buildAt(battle, place)) / 2) : battle;
  let next = battle;
  if (recoil !== null && dealt > 0) next = hurt(next, place, move, 'recoil', Math.round((dealt * recoil[0]) / recoil[1]));
  const borne = consulted(scope(next, place));
  if (borne.some(entry => entry.suppressesBacklash?.(scope(next, place), move) ?? false)) return next;
  for (const entry of borne) {
    if (vitalsAt(next, place).hp === 0) break;
    const toll = entry.backlash?.(scope(next, place), move) ?? null;
    if (toll !== null) next = hurt(next, place, move, 'item', toll);
  }
  return next;
}
