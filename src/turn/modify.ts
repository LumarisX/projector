import type {ID, Move, TypeName} from '@pkmn/data';
import {RAIN, SAND, SNOW, SUN, scope, weather} from '../mechanics';
import type {Battle, Participant} from '../state';

type Modify = (move: Move, sky: ID | null) => Move;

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

export function modified(battle: Battle, place: Participant, move: Move): Move {
  const modify = MODIFIES[move.id];
  return modify === undefined ? move : modify(move, weather(scope(battle, place))?.id ?? null);
}
