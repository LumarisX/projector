import type {BoostsTable, TypeName} from '@pkmn/data';
import type {ActiveMove, Battle, BattleState, ResolvedBattle} from './battle';
import type {ConditionSet, ConditionState} from './conditions';
import type {Classification} from './role';
import {INVARIANT, TELEMETRY, keyEncoder, keyed} from './role';
import type {BattleVitals, FieldVitals, PokemonVitals, SideVitals} from './vitals';
import {BOOST_IDS} from './vitals';

const ABSENT = '-';

function memoized<T extends object>(encode: (value: T) => string): (value: T) => string {
  const seen = new WeakMap<T, string>();
  return value => {
    const found = seen.get(value);
    if (found !== undefined) return found;
    const built = encode(value);
    seen.set(value, built);
    return built;
  };
}

function encodeCondition(entry: ConditionState): string {
  const fields = Object.keys(entry.state)
    .sort()
    .map(name => `${name}=${String(entry.state[name] ?? '')}`);
  return fields.length === 0 ? entry.id : `${entry.id}(${fields.join(',')})`;
}

function encodeOptionalCondition(entry: ConditionState | null): string {
  return entry === null ? ABSENT : encodeCondition(entry);
}

function encodeConditions(set: ConditionSet): string {
  return set.length === 0 ? ABSENT : set.map(encodeCondition).join(',');
}

function encodeBoosts(boosts: BoostsTable): string {
  return BOOST_IDS.map(id => boosts[id]).join('/');
}

function encodeTypes(types: readonly TypeName[]): string {
  return types.join('/');
}

const POKEMON: Classification<PokemonVitals> = {
  hp: keyed(String),
  status: keyed(encodeOptionalCondition),
  boosts: keyed(encodeBoosts),
  ability: keyed(ability => ability.id),
  item: keyed(item => item?.id ?? ABSENT),
  lastItem: keyed(item => item?.id ?? ABSENT),
  types: keyed(encodeTypes),
  terastallized: keyed(type => type ?? ABSENT),
  megaEvolved: keyed(String),
  activeTurns: keyed(String),
  hurtThisTurn: keyed(String),
  usedItemThisTurn: keyed(String),
  chewing: keyed(chewing => (chewing === null ? ABSENT : `${chewing.berry.id}:${chewing.counter}`)),
  lastMove: keyed(move => move ?? ABSENT),
  forme: keyed(forme => (forme === null ? ABSENT : `${forme.id}${forme.permanent ? '!' : ''}`)),
  busted: keyed(String),
  spent: keyed(ids => ids.join(',')),
  abilityState: keyed(held => JSON.stringify(Object.entries(held).sort(([a], [b]) => (a < b ? -1 : 1)))),
  volatiles: keyed(encodeConditions),
  pp: keyed(remaining => remaining.join(',')),
};

export const pokemonKey = memoized(keyEncoder(POKEMON));

const SIDE: Classification<SideVitals> = {
  active: keyed(active => active.join(',')),
  pokemon: keyed(team => team.map(pokemonKey).join(';')),
  conditions: keyed(encodeConditions),
};

export const sideKey = memoized(keyEncoder(SIDE));

const FIELD: Classification<FieldVitals> = {
  weather: keyed(encodeOptionalCondition),
  terrain: keyed(encodeOptionalCondition),
  pseudoWeather: keyed(encodeConditions),
};

export const fieldKey = memoized(keyEncoder(FIELD));

const VITALS: Classification<BattleVitals> = {
  turn: keyed(String),
  field: keyed(fieldKey),
  sides: keyed(sides => sides.map(sideKey).join('#')),
};

export const vitalsKey = memoized(keyEncoder(VITALS));

function encodeActive(active: ActiveMove | undefined): string {
  if (active === undefined) return ABSENT;
  const standing = active.standing.map(place => `${place.side}.${place.position}`).join(',');
  return `${active.user.side}.${active.user.position}${active.ignoresAbility ? '!' : ''}[${standing}]`;
}

function encodeReordering(reordering: Battle['reordering']): string {
  if (reordering === undefined) return ABSENT;
  return reordering.map(change => `${change.slot.side}.${change.slot.index}@${change.order}${change.repeat ? '+' : ''}`).join(',');
}

function encodeRecalling(recalling: BattleState['recalling']): string {
  return recalling === undefined ? ABSENT : `${recalling.side}.${recalling.index}`;
}

function encodeDragging(dragging: BattleState['dragging']): string {
  return dragging === undefined ? ABSENT : dragging.map(slot => `${slot.side}.${slot.index}`).join(',');
}

function encodeLeaving(leaving: BattleState['leaving']): string {
  return leaving === undefined ? ABSENT : leaving.map(held => `${held.slot.side}.${held.slot.index}:${held.cause}>${held.to ?? '-'}`).join(',');
}

const BATTLE: Classification<Battle> = {
  build: INVARIANT,
  vitals: keyed(vitalsKey),
  commitment: TELEMETRY,
  active: keyed(encodeActive),
  recalling: keyed(encodeRecalling),
  dragging: keyed(encodeDragging),
  leaving: keyed(encodeLeaving),
  ejecting: keyed(encodeDragging),
  reordering: keyed(encodeReordering),
  moved: keyed(moved => (moved === undefined ? ABSENT : moved.map(slot => `${slot.side}.${slot.index}`).join(','))),
  copying: keyed(copying => (copying === undefined ? ABSENT : copying.map(copy => `${copy.holder.side}.${copy.holder.index}${copy.stat}${copy.stages}`).join(','))),
};

export const battleKey = keyEncoder(BATTLE);

const RESOLVED: Classification<ResolvedBattle> = {
  build: INVARIANT,
  vitals: keyed(vitalsKey),
  producedBy: TELEMETRY,
  active: keyed(encodeActive),
  recalling: keyed(encodeRecalling),
  dragging: keyed(encodeDragging),
  leaving: keyed(encodeLeaving),
  ejecting: keyed(encodeDragging),
};

export const resolvedKey = keyEncoder(RESOLVED);
