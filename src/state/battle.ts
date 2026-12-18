import type {BoostID} from '@pkmn/data';
import type {Commitment} from './action';
import type {BattleBuild, MoveBuild, PokemonBuild, SideBuild} from './build';
import {moveBuild, teamMember} from './build';
import type {Participant, SideIndex, TeamSlot} from './ids';
import type {BattleVitals, FieldVitals, PokemonVitals, SideVitals} from './vitals';
import {pp} from './vitals';

export type ActiveMove = {
  readonly user: Participant;
  readonly ignoresAbility: boolean;
  readonly standing: readonly Participant[];
  readonly pending: readonly Participant[];
};

export type BattleState = {
  readonly build: BattleBuild;
  readonly vitals: BattleVitals;
  readonly active?: ActiveMove;
  readonly recalling?: TeamSlot;
  readonly dragging?: readonly TeamSlot[];
  readonly leaving?: readonly Leaving[];
  readonly ejecting?: readonly TeamSlot[];
};

export function withEjecting<T extends BattleState>(state: T, slot: TeamSlot): T {
  const ejecting = state.ejecting ?? [];
  if (ejecting.some(held => held.side === slot.side && held.index === slot.index)) return state;
  return {...state, ejecting: [...ejecting, slot]};
}

export function withoutEjecting<T extends BattleState>(state: T, slot: TeamSlot): T {
  const kept = (state.ejecting ?? []).filter(held => held.side !== slot.side || held.index !== slot.index);
  if (kept.length > 0) return {...state, ejecting: kept};
  if (state.ejecting === undefined) return state;
  const {ejecting: _cleared, ...rest} = state;
  return rest as T;
}

export type Leaving = {
  readonly slot: TeamSlot;
  readonly cause: string;
  readonly to: number | null;
};

export function withLeaving<T extends BattleState>(state: T, leaving: Leaving): T {
  const others = (state.leaving ?? []).filter(held => held.slot.side !== leaving.slot.side || held.slot.index !== leaving.slot.index);
  return {...state, leaving: [...others, leaving]};
}

export function withoutLeaving<T extends BattleState>(state: T): T {
  if (state.leaving === undefined) return state;
  const {leaving: _cleared, ...rest} = state;
  return rest as T;
}

export function withDragging<T extends BattleState>(state: T, slot: TeamSlot): T {
  const dragging = state.dragging ?? [];
  if (dragging.some(held => held.side === slot.side && held.index === slot.index)) return state;
  return {...state, dragging: [...dragging, slot]};
}

export function withoutDragging<T extends BattleState>(state: T): T {
  if (state.dragging === undefined) return state;
  const {dragging: _cleared, ...rest} = state;
  return rest as T;
}

export function dragging(state: BattleState, slot: TeamSlot): boolean {
  return (state.dragging ?? []).some(held => held.side === slot.side && held.index === slot.index);
}

export function withRecalling<T extends BattleState>(state: T, recalling: TeamSlot): T {
  return {...state, recalling};
}

export function withoutRecalling<T extends BattleState>(state: T): T {
  if (state.recalling === undefined) return state;
  const {recalling: _cleared, ...rest} = state;
  return rest as T;
}

export function recalled(state: BattleState, place: Participant): boolean {
  const recalling = state.recalling;
  if (recalling === undefined) return false;
  const position = state.vitals.sides[recalling.side].active.indexOf(recalling.index);
  return recalling.side === place.side && position === place.position;
}

export function withActive<T extends BattleState>(state: T, active: ActiveMove): T {
  return {...state, active};
}

export function withStanding<T extends BattleState>(state: T, standing: readonly Participant[]): T {
  const active = state.active;
  if (active === undefined) throw new Error('only a move in progress can hold a faint until its hits end');
  return {...state, active: {...active, standing}};
}

export function withoutActive<T extends BattleState>(state: T): T {
  if (state.active === undefined) return state;
  const {active: _cleared, ...rest} = state;
  return rest as T;
}

export type Reorder = {
  readonly slot: TeamSlot;
  readonly order: number;
  readonly repeat: boolean;
};

export type Copy = {
  readonly holder: TeamSlot;
  readonly stat: BoostID;
  readonly stages: number;
};

export type Battle = BattleState & {
  readonly commitment: Commitment;
  readonly reordering?: readonly Reorder[];
  readonly moved?: readonly TeamSlot[];
  readonly copying?: readonly Copy[];
};

export function withCopy(battle: Battle, copy: Copy): Battle {
  return {...battle, copying: [...(battle.copying ?? []), copy]};
}

export function withoutCopying(battle: Battle): Battle {
  if (battle.copying === undefined) return battle;
  const {copying: _cleared, ...rest} = battle;
  return rest;
}

export function withoutCopiesBy(battle: Battle, holder: TeamSlot): Battle {
  const kept = (battle.copying ?? []).filter(copy => copy.holder.side !== holder.side || copy.holder.index !== holder.index);
  if (kept.length === (battle.copying ?? []).length) return battle;
  return kept.length === 0 ? withoutCopying(battle) : {...battle, copying: kept};
}

export function withMoved(battle: Battle, slot: TeamSlot): Battle {
  return {...battle, moved: [...(battle.moved ?? []), slot]};
}

export function withoutMoved(battle: Battle): Battle {
  if (battle.moved === undefined) return battle;
  const {moved: _cleared, ...rest} = battle;
  return rest;
}

export function withReorder(battle: Battle, change: Reorder): Battle {
  return {...battle, reordering: [...(battle.reordering ?? []), change]};
}

export function withoutReordering(battle: Battle): Battle {
  if (battle.reordering === undefined) return battle;
  const {reordering: _cleared, ...rest} = battle;
  return rest;
}

export type ResolvedBattle = BattleState & {
  readonly producedBy: Commitment;
};

export function select(resolved: ResolvedBattle, commitment: Commitment): Battle {
  return {build: resolved.build, vitals: resolved.vitals, commitment};
}

export function resolved(battle: Battle): ResolvedBattle {
  return {build: battle.build, vitals: battle.vitals, producedBy: battle.commitment};
}

export function sideBuild(state: BattleState, side: SideIndex): SideBuild {
  return state.build.sides[side];
}

export function sideVitals(state: BattleState, side: SideIndex): SideVitals {
  return state.vitals.sides[side];
}

export function slotAt(state: BattleState, place: Participant): TeamSlot {
  const index = sideVitals(state, place.side).active[place.position];
  if (index === undefined) throw new Error(`side ${place.side} has nothing in position ${place.position}`);
  return {side: place.side, index};
}

export function shownBuild(build: PokemonBuild, vitals: PokemonVitals): PokemonBuild {
  if (vitals.forme !== null) {
    const forme = build.formes[vitals.forme.id];
    if (forme === undefined) throw new Error(`${build.species.name} has no forme "${vitals.forme.id}"`);
    return forme;
  }
  return build.mega !== null && vitals.megaEvolved ? build.mega : build;
}

export function buildOf(state: BattleState, slot: TeamSlot): PokemonBuild {
  return shownBuild(teamMember(sideBuild(state, slot.side), slot.index), vitalsOf(state, slot));
}

export function vitalsOf(state: BattleState, slot: TeamSlot): PokemonVitals {
  const vitals = sideVitals(state, slot.side).pokemon[slot.index];
  if (vitals === undefined) throw new Error(`side ${slot.side} has no vitals for team index ${slot.index}`);
  return vitals;
}

export function buildAt(state: BattleState, place: Participant): PokemonBuild {
  return buildOf(state, slotAt(state, place));
}

export function vitalsAt(state: BattleState, place: Participant): PokemonVitals {
  return vitalsOf(state, slotAt(state, place));
}

export function withVitalsOf<T extends BattleState>(state: T, member: TeamSlot, vitals: PokemonVitals): T {
  const side = sideVitals(state, member.side);
  const current = side.pokemon[member.index];
  if (current === undefined) throw new Error(`side ${member.side} has no vitals for team index ${member.index}`);
  if (current === vitals) return state;
  const team = [...side.pokemon];
  team[member.index] = vitals;
  const sides: [SideVitals, SideVitals] = [state.vitals.sides[0], state.vitals.sides[1]];
  sides[member.side] = {...side, pokemon: team};
  return {...state, vitals: {...state.vitals, sides}};
}

export function withVitalsAt<T extends BattleState>(state: T, place: Participant, vitals: PokemonVitals): T {
  return withVitalsOf(state, slotAt(state, place), vitals);
}

export function withSideVitals<T extends BattleState>(state: T, side: SideIndex, vitals: SideVitals): T {
  if (state.vitals.sides[side] === vitals) return state;
  const sides: [SideVitals, SideVitals] = [state.vitals.sides[0], state.vitals.sides[1]];
  sides[side] = vitals;
  return {...state, vitals: {...state.vitals, sides}};
}

export function withField<T extends BattleState>(state: T, field: FieldVitals): T {
  return field === state.vitals.field ? state : {...state, vitals: {...state.vitals, field}};
}

export function withTurn<T extends BattleState>(state: T, turn: number): T {
  return turn === state.vitals.turn ? state : {...state, vitals: {...state.vitals, turn}};
}

export type MoveSlot = {
  readonly build: MoveBuild;
  readonly remaining: number;
};

export function moveSlotOf(state: BattleState, member: TeamSlot, slot: number): MoveSlot {
  return {build: moveBuild(buildOf(state, member), slot), remaining: pp(vitalsOf(state, member), slot)};
}

export function moveSlotAt(state: BattleState, place: Participant, slot: number): MoveSlot {
  return moveSlotOf(state, slotAt(state, place), slot);
}

export function places(state: BattleState): readonly Participant[] {
  const found: Participant[] = [];
  for (const side of [0, 1] as const) {
    const active = sideVitals(state, side).active;
    for (let position = 0; position < active.length; position++) found.push({side, position});
  }
  return found;
}
