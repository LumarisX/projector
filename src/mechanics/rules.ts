import type {Generation, Move, Nature, Specie, StatID, StatsTable} from '@pkmn/data';
import {computeStats} from '../state';
import type {Chance} from './hooks';

export type Rules = 'standard' | 'champions';

const CHAMPIONS = 'champions';

export function rulesOf(gen: Generation): Rules {
  const modid = (gen.dex as unknown as {readonly modid?: unknown}).modid;
  return typeof modid === 'string' && modid.startsWith(CHAMPIONS) ? 'champions' : 'standard';
}

export function playsChampions(gen: Generation): boolean {
  return rulesOf(gen) === 'champions';
}

export const CHAMPIONS_LEVEL = 50;

const FIRST_TURN_OUT = 1;

export function firstTurnOut(activeTurns: number): boolean {
  return activeTurns <= FIRST_TURN_OUT;
}

const CHAMPIONS_FIRST_TURN_ONLY: readonly string[] = ['fakeout', 'firstimpression'];

export function unselectableByRule(gen: Generation, move: Move, activeTurns: number): boolean {
  return playsChampions(gen) && !firstTurnOut(activeTurns) && CHAMPIONS_FIRST_TURN_ONLY.includes(move.id);
}

export function usedTwiceInARow(move: Move, lastMove: string | null): boolean {
  return (move.flags as unknown as {readonly [flag: string]: number | undefined})['cantusetwice'] === 1 && lastMove === move.id;
}

export const CHAMPIONS_FULL_PARALYSIS: Chance = [1, 8];

export const CHAMPIONS_UNSEEN_FIST = 'quarter';

export const CHAMPIONS_SLEEP_TURNS: readonly number[] = [2, 3, 3];

export const CHAMPIONS_FREEZE_TURNS = 3;

export const CHAMPIONS_STAYS_FROZEN: Chance = [3, 4];

const CHAMPIONS_HP_FLOOR = 75;

const CHAMPIONS_STAT_FLOOR = 20;

const CHAMPIONS_PP_CEILING = 20;

const RAISED = 110;

const LOWERED = 90;

const SIXTEEN_BITS = 0x10000;

function scaled(value: number, percent: number): number {
  return Math.trunc((((value * percent) >>> 0) % SIXTEEN_BITS) / 100);
}

function natured(stat: StatID, value: number, nature: Nature): number {
  if (nature.plus === stat) return scaled(value, RAISED);
  if (nature.minus === stat) return scaled(value, LOWERED);
  return value;
}

const STAT_IDS: readonly StatID[] = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];

export function championsStat(stat: StatID, species: Specie, points: StatsTable, nature: Nature): number {
  const base = species.baseStats[stat];
  if (stat === 'hp') return base + points.hp + CHAMPIONS_HP_FLOOR;
  return natured(stat, base + points[stat] + CHAMPIONS_STAT_FLOOR, nature);
}

export function statsFor(gen: Generation, species: Specie, level: number, nature: Nature, evs: StatsTable, ivs: StatsTable): StatsTable {
  if (!playsChampions(gen)) return computeStats(gen, species, level, nature, evs, ivs);
  const stats = {} as {[stat in StatID]: number};
  for (const stat of STAT_IDS) stats[stat] = championsStat(stat, species, evs, nature);
  return stats;
}

function standardMaxPP(move: Move): number {
  return move.noPPBoosts ? move.pp : Math.floor((move.pp * 8) / 5);
}

export function maxPPFor(gen: Generation, move: Move): number {
  if (!playsChampions(gen)) return standardMaxPP(move);
  const pp = Math.min(move.pp, CHAMPIONS_PP_CEILING);
  return move.noPPBoosts ? pp : (pp / 5 + 1) * 4;
}
