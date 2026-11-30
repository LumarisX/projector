import type {Generation, Move, Nature, Specie, StatID, StatsTable} from '@pkmn/data';
import {MAX_IV, getStatSystem} from '@pdz/sets';
import {computeStats} from '../state';
import type {Knobs} from './layers';

const FIRST_TURN_OUT = 1;

export function firstTurnOut(activeTurns: number): boolean {
  return activeTurns <= FIRST_TURN_OUT;
}

export function unselectableByRule(knobs: Knobs, move: Move, activeTurns: number): boolean {
  return !firstTurnOut(activeTurns) && knobs.firstTurnOnly.includes(move.id);
}

export function usedTwiceInARow(move: Move, lastMove: string | null): boolean {
  return (move.flags as unknown as {readonly [flag: string]: number | undefined})['cantusetwice'] === 1 && lastMove === move.id;
}

const STAT_IDS: readonly StatID[] = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];

function each(stats: StatsTable, apply: (value: number) => number): StatsTable {
  const mapped = {} as {[stat in StatID]: number};
  for (const stat of STAT_IDS) mapped[stat] = apply(stats[stat]);
  return mapped;
}

export function statsFor(knobs: Knobs, gen: Generation, species: Specie, level: number, nature: Nature, points: StatsTable, ivs: StatsTable): StatsTable {
  const system = getStatSystem(knobs.statSystem);
  const evs = each(points, system.toEv);
  const individual = system.usesIvs ? ivs : each(ivs, () => MAX_IV);
  return computeStats(gen, species, knobs.statsAtLevel ?? level, nature, evs, individual);
}

export function maxPPFor(knobs: Knobs, move: Move): number {
  return knobs.maxPP(move);
}
