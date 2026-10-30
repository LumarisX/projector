import type {Move} from '@pkmn/data';
import {firstTurnOut} from '../mechanics';
import type {Battle, Participant} from '../state';
import {vitalsAt} from '../state';

type Try = (battle: Battle, place: Participant) => boolean;

const firstAction: Try = (battle, place) => firstTurnOut(vitalsAt(battle, place).activeTurns);

const twoASide: Try = battle => battle.build.gameType === 'doubles';

export const TRIES: {readonly [id: string]: Try} = {
  fakeout: firstAction,
  firstimpression: firstAction,
  followme: twoASide,
  ragepowder: twoASide,
};

export function failsToTry(battle: Battle, place: Participant, move: Move): boolean {
  const tried = TRIES[move.id];
  return tried !== undefined && !tried(battle, place);
}
