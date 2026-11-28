import type {Generation, ID} from '@pkmn/data';

export type ConditionScalar = number | boolean | string;

export type ConditionState = {
  readonly id: ID;
  readonly state: {readonly [key: string]: ConditionScalar};
};

export type ConditionSet = readonly ConditionState[];

export const NO_CONDITIONS: ConditionSet = [];

export function condition(id: ID, state: {readonly [key: string]: ConditionScalar} = {}): ConditionState {
  return {id, state};
}

export function fresh(gen: Generation, id: ID): ConditionState {
  const duration = gen.conditions.get(id)?.duration;
  return condition(id, duration === undefined || duration === 0 ? {} : {duration});
}

export function getCondition(set: ConditionSet, id: ID): ConditionState | undefined {
  return set.find(entry => entry.id === id);
}

export function hasCondition(set: ConditionSet, id: ID): boolean {
  return set.some(entry => entry.id === id);
}

export function counter(entry: ConditionState | null | undefined, field: string): number | undefined {
  const value = entry?.state[field];
  return typeof value === 'number' ? value : undefined;
}

export function withCondition(set: ConditionSet, entry: ConditionState): ConditionSet {
  const next: ConditionState[] = [];
  let placed = false;
  for (const existing of set) {
    if (existing.id === entry.id) {
      next.push(entry);
      placed = true;
    } else if (!placed && existing.id > entry.id) {
      next.push(entry, existing);
      placed = true;
    } else {
      next.push(existing);
    }
  }
  if (!placed) next.push(entry);
  return next;
}

export function withoutCondition(set: ConditionSet, id: ID): ConditionSet {
  return hasCondition(set, id) ? set.filter(entry => entry.id !== id) : set;
}

export function conditionSet(entries: Iterable<ConditionState>): ConditionSet {
  let set: ConditionSet = NO_CONDITIONS;
  for (const entry of entries) set = withCondition(set, entry);
  return set;
}
