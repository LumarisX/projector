import type {Move} from '@pkmn/data';
import {consultedBy, knobsOf, scope} from '../mechanics';
import type {Answering, Backlash, BoostTable, Scope} from '../mechanics';
import {refuse} from '../refuse';
import type {Battle, Participant} from '../state';
import {buildAt, maxhp, vitalsAt, withDamage, withHp, withVitalsAt} from '../state';
import {foesRemain, shifted} from './boosts';
import {mended} from './heal';

const CHLOROBLAST = 'chloroblast';

export type SelfEffects = {
  readonly move: Move;
  readonly drain: readonly [number, number] | null;
  readonly recoil: readonly [number, number] | null;
  readonly crashes: boolean;
  readonly perHit: BoostTable | null;
  readonly afterwards: BoostTable | null;
};

type Declared = {readonly [key: string]: unknown};

const SELF_MODELLED: readonly string[] = ['boosts'];

function boostOnly(move: Move, declared: unknown): BoostTable | null {
  const fields = declared as Declared;
  for (const name of Object.keys(fields)) {
    if (SELF_MODELLED.includes(name)) continue;
    refuse(`the move "${move.name}" applies "${name}" to its user, which this does not model`);
  }
  return (fields['boosts'] as BoostTable | undefined) ?? null;
}

function selfBoosting(move: Move): BoostTable | null {
  if (move.self === undefined || move.self === null) return null;
  const boosts = boostOnly(move, move.self);
  if (boosts === null) refuse(`the move "${move.name}" applies an effect to its user, which this does not model`);
  return boosts;
}

function selfBoosted(move: Move): BoostTable | null {
  if (move.selfBoost === undefined || move.selfBoost === null) return null;
  const boosts = boostOnly(move, move.selfBoost);
  if (boosts === null) refuse(`the move "${move.name}" boosts its user, which this does not model`);
  return boosts;
}

export function selfEffects(move: Move): SelfEffects {
  if (move.struggleRecoil) refuse(`the move "${move.name}" recoils off its user's own maximum hp, which this does not model`);
  if (move.mindBlownRecoil) refuse(`the move "${move.name}" recoils between hits rather than after the move, which this does not model`);
  if (move.id === CHLOROBLAST) refuse(`the move "${move.name}" recoils off its user's own maximum hp, which this does not model`);
  if (move.selfdestruct !== undefined) refuse(`the move "${move.name}" faints its user, which this does not model`);
  if (move.selfSwitch !== undefined) refuse(`the move "${move.name}" switches its user out, which this does not model`);
  if (move.heal !== undefined) refuse(`the move "${move.name}" heals its user by a share of its maximum hp, which this does not model`);
  return {
    move,
    drain: move.drain ?? null,
    recoil: move.recoil ?? null,
    crashes: move.hasCrashDamage === true,
    perHit: selfBoosting(move),
    afterwards: selfBoosted(move),
  };
}

export function selfDropped(battle: Battle, place: Participant, effects: SelfEffects): Battle {
  const declared = effects.perHit;
  return declared === null ? battle : shifted(battle, place, place, effects.move, declared).battle;
}

export function selfRaised(battle: Battle, place: Participant, effects: SelfEffects): Battle {
  const declared = effects.afterwards;
  return declared === null || !foesRemain(battle, place) ? battle : shifted(battle, place, place, effects.move, declared).battle;
}

function consulted(view: Scope): readonly Answering<'self'>[] {
  return consultedBy(view, 'self').map(({entry}) => entry);
}

function healed(battle: Battle, place: Participant, amount: number): Battle {
  const vitals = vitalsAt(battle, place);
  const full = maxhp(buildAt(battle, place));
  if (vitals.hp === 0 || vitals.hp >= full) return battle;
  return withVitalsAt(battle, place, withHp(vitals, Math.min(full, vitals.hp + amount)));
}

export function hurt(battle: Battle, place: Participant, move: Move, cause: Backlash, raw: number): Battle {
  const view = scope(battle, place);
  if (consulted(view).some(entry => entry.blocksBacklash?.(view, move, cause) ?? false)) return battle;
  return withVitalsAt(battle, place, withDamage(vitalsAt(battle, place), Math.max(1, Math.floor(raw))));
}

function oozing(battle: Battle, drainedFrom: Participant): boolean {
  return consulted(scope(battle, drainedFrom)).some(entry => entry.oozes === true);
}

export function drained(battle: Battle, place: Participant, effects: SelfEffects, dealt: number, drainedFrom: Participant): Battle {
  const drain = effects.drain;
  if (drain === null || dealt <= 0) return battle;
  const share = (dealt * drain[0]) / drain[1];
  const raw = knobsOf(battle).drainRounds ? Math.round(share) : Math.max(1, Math.floor(share));
  if (raw === 0) return battle;
  const amount = raw <= 1 ? 1 : Math.trunc(raw);
  if (!oozing(battle, drainedFrom)) return healed(battle, place, amount);
  return vitalsAt(battle, place).hp === 0 ? battle : hurt(battle, place, effects.move, 'punishment', amount);
}

export function drainedBySubstitute(battle: Battle, place: Participant, effects: SelfEffects, absorbed: number, drainedFrom: Participant): Battle {
  const drain = effects.drain;
  if (drain === null || absorbed <= 0) return battle;
  const amount = Math.ceil((absorbed * drain[0]) / drain[1]);
  if (!oozing(battle, drainedFrom)) return healed(battle, place, amount);
  return vitalsAt(battle, place).hp === 0 ? battle : hurt(battle, place, effects.move, 'punishment', amount);
}

export function backlashed(battle: Battle, place: Participant, effects: SelfEffects, landed: boolean, dealt: number): Battle {
  if (vitalsAt(battle, place).hp === 0) return battle;
  if (!landed) return effects.crashes ? hurt(battle, place, effects.move, 'crash', maxhp(buildAt(battle, place)) / 2) : battle;
  return tolled(recoiled(battle, place, effects, dealt), place, effects, dealt);
}

export function recoiled(battle: Battle, place: Participant, effects: SelfEffects, dealt: number): Battle {
  const {move, recoil} = effects;
  if (vitalsAt(battle, place).hp === 0 || recoil === null || dealt <= 0) return battle;
  return hurt(battle, place, move, 'recoil', Math.round((dealt * recoil[0]) / recoil[1]));
}

export function tolled(battle: Battle, place: Participant, effects: SelfEffects, dealt: number): Battle {
  const {move} = effects;
  if (vitalsAt(battle, place).hp === 0) return battle;
  let next = battle;
  const borne = consulted(scope(next, place));
  if (borne.some(entry => entry.suppressesBacklash?.(scope(next, place), move) ?? false)) return next;
  for (const entry of borne) {
    if (vitalsAt(next, place).hp === 0) break;
    const toll = entry.backlash?.(scope(next, place), move) ?? null;
    if (toll !== null) next = hurt(next, place, move, 'item', toll);
  }
  for (const entry of borne) {
    if (vitalsAt(next, place).hp === 0) break;
    const restored = entry.restores?.(scope(next, place), move, dealt) ?? null;
    if (restored !== null) next = mended(next, place, restored);
  }
  return next;
}
