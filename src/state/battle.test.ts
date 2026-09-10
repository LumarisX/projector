import {Generations} from '@pkmn/data';
import {Dex} from '@pkmn/dex';
import {resolve} from '../spec';
import {moveSlotAt, moveSlotOf, slotAt} from './battle';
import {participant} from './ids';

const gen = new Generations(Dex).get(9);

const battle = resolve({
  gen,
  p1: {
    team: [{species: 'Dragapult', moves: ['Dragon Darts', 'Shadow Ball', 'U-turn'], pp: [24, 10, 32]}, {species: 'Blissey'}],
    action: 'Shadow Ball',
  },
  p2: {team: {species: 'Blissey'}, action: 'Seismic Toss'},
});

const lead = participant(0, 0);

describe('a move slot pairs what a turn cannot change with what it can', () => {
  it('reads the move off the build and the remaining pp off the vitals', () => {
    const slot = moveSlotAt(battle, lead, 1);
    expect(slot.build.move.id).toBe('shadowball');
    expect(slot.build.maxpp).toBe(24);
    expect(slot.remaining).toBe(10);
  });

  it('indexes the build and the vitals the same way', () => {
    expect(moveSlotAt(battle, lead, 2).build.move.id).toBe('uturn');
    expect(moveSlotAt(battle, lead, 2).remaining).toBe(32);
  });

  it('reaches the same slot through a team member as through a position', () => {
    expect(moveSlotOf(battle, slotAt(battle, lead), 0)).toEqual(moveSlotAt(battle, lead, 0));
  });

  it('refuses a slot the build does not have', () => {
    expect(() => moveSlotAt(battle, lead, 3)).toThrow('no move in slot 3');
  });

  it('refuses a team member that is not on the field', () => {
    expect(() => moveSlotOf(battle, {side: 0, index: 5}, 0)).toThrow('no team member at index 5');
  });
});
