import type {ID, Move, TypeName} from '@pkmn/data';
import {RAIN, SAND, SNOW, SUN, consultedBy, movesOf, scope, skyOverUser} from '../mechanics';
import type {Scope} from '../mechanics';
import type {Battle, Participant} from '../state';

export type Modify = (move: Move, sky: ID | null, view: Scope) => Move;

function under(kinds: readonly ID[], sky: ID | null): boolean {
  return sky !== null && kinds.includes(sky);
}

const WEATHER_TYPES: readonly {readonly kinds: readonly ID[]; readonly type: TypeName}[] = [
  {kinds: SUN, type: 'Fire'},
  {kinds: RAIN, type: 'Water'},
  {kinds: SAND, type: 'Rock'},
  {kinds: SNOW, type: 'Ice'},
];

const takesTheWeather: Modify = (move, sky) => {
  const found = WEATHER_TYPES.find(({kinds}) => under(kinds, sky));
  return found === undefined ? move : {...move, type: found.type, basePower: move.basePower * 2};
};

const surerInRain: Modify = (move, sky) => {
  if (under(RAIN, sky)) return {...move, accuracy: true};
  if (under(SUN, sky)) return {...move, accuracy: 50};
  return move;
};

const surerInSnow: Modify = (move, sky) => (under(SNOW, sky) ? {...move, accuracy: true} : move);

export const MODIFIES: {readonly [id: string]: Modify} = {
  blizzard: surerInSnow,
  hurricane: surerInRain,
  thunder: surerInRain,
  weatherball: takesTheWeather,
};

function retyped(battle: Battle, place: Participant, move: Move): Move {
  const view = scope(battle, place);
  let current = move;
  for (const {id, entry} of consultedBy(view, 'type')) {
    const type = entry.changesType?.(view, current) ?? null;
    if (type !== null) current = {...current, type, typeChangedBy: id} as Move;
  }
  return current;
}

function reshaped(battle: Battle, place: Participant, move: Move): Move {
  const view = scope(battle, place);
  let current = move;
  for (const {entry} of consultedBy(view, 'type')) {
    current = entry.reshapes?.(view, current) ?? current;
    if (entry.infiltrates === true && current.infiltrates !== true) current = {...current, infiltrates: true} as Move;
  }
  return current;
}

export function modified(battle: Battle, place: Participant, move: Move): Move {
  const modify = movesOf(battle).modifies[move.id];
  const view = scope(battle, place);
  const own = modify === undefined ? move : modify(move, skyOverUser(view), view);
  return reshaped(battle, place, move.flags['futuremove'] === 1 ? own : retyped(battle, place, own));
}
