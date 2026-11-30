import type {Ability, GenderName, Generation, Move, Nature, SideID, Specie, StatID, StatsTable, TypeName} from '@pkmn/data';
import type {Mechanics} from '../mechanics/layers';

export type MoveBuild = {
  readonly move: Move;
  readonly maxpp: number;
};

export type PokemonBuild = {
  readonly species: Specie;
  readonly level: number;
  readonly nature: Nature;
  readonly evs: StatsTable;
  readonly ivs: StatsTable;
  readonly gender: GenderName;
  readonly happiness: number;
  readonly baseAbility: Ability;
  readonly teraType: TypeName;
  readonly stats: StatsTable;
  readonly moves: readonly MoveBuild[];
  readonly mega: PokemonBuild | null;
  readonly formes: {readonly [id: string]: PokemonBuild};
};

export type SideBuild = {
  readonly id: SideID;
  readonly team: readonly PokemonBuild[];
};

export type GameType = 'singles' | 'doubles';

export type BattleBuild = {
  readonly gen: Generation;
  readonly mechanics: Mechanics;
  readonly gameType: GameType;
  readonly sides: readonly [SideBuild, SideBuild];
};

const STAT_IDS: readonly StatID[] = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];

export function computeStats(gen: Generation, species: Specie, level: number, nature: Nature, evs: StatsTable, ivs: StatsTable): StatsTable {
  const stats = {} as {[stat in StatID]: number};
  for (const stat of STAT_IDS) {
    stats[stat] = gen.stats.calc(stat, species.baseStats[stat], ivs[stat], evs[stat], level, nature);
  }
  return stats;
}

export function maxhp(build: PokemonBuild): number {
  return build.stats.hp;
}

export function moveBuild(build: PokemonBuild, slot: number): MoveBuild {
  const entry = build.moves[slot];
  if (entry === undefined) throw new Error(`${build.species.name} has no move in slot ${slot}`);
  return entry;
}

export function teamMember(side: SideBuild, index: number): PokemonBuild {
  const member = side.team[index];
  if (member === undefined) throw new Error(`${side.id} has no team member at index ${index}`);
  return member;
}
