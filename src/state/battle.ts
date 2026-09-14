import type {Commitment} from './action';
import type {BattleBuild, MoveBuild, PokemonBuild, SideBuild} from './build';
import {moveBuild, teamMember} from './build';
import type {Participant, SideIndex, TeamSlot} from './ids';
import type {BattleVitals, FieldVitals, PokemonVitals, SideVitals} from './vitals';
import {pp} from './vitals';

export type BattleState = {
  readonly build: BattleBuild;
  readonly vitals: BattleVitals;
};

export type Battle = BattleState & {
  readonly commitment: Commitment;
};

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

export function buildOf(state: BattleState, slot: TeamSlot): PokemonBuild {
  return teamMember(sideBuild(state, slot.side), slot.index);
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

export function withVitalsOf(state: BattleState, member: TeamSlot, vitals: PokemonVitals): BattleState {
  const side = sideVitals(state, member.side);
  const team = [...side.pokemon];
  if (team[member.index] === undefined) throw new Error(`side ${member.side} has no vitals for team index ${member.index}`);
  team[member.index] = vitals;
  const sides: [SideVitals, SideVitals] = [state.vitals.sides[0], state.vitals.sides[1]];
  sides[member.side] = {...side, pokemon: team};
  return {build: state.build, vitals: {...state.vitals, sides}};
}

export function withVitalsAt(state: BattleState, place: Participant, vitals: PokemonVitals): BattleState {
  return withVitalsOf(state, slotAt(state, place), vitals);
}

export function withSideVitals(state: BattleState, side: SideIndex, vitals: SideVitals): BattleState {
  const sides: [SideVitals, SideVitals] = [state.vitals.sides[0], state.vitals.sides[1]];
  sides[side] = vitals;
  return {build: state.build, vitals: {...state.vitals, sides}};
}

export function withField(state: BattleState, field: FieldVitals): BattleState {
  return {build: state.build, vitals: {...state.vitals, field}};
}

export function withTurn(state: BattleState, turn: number): BattleState {
  return {build: state.build, vitals: {...state.vitals, turn}};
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
