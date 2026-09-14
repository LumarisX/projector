import {Generations} from '@pkmn/data';
import {Dex} from '@pkmn/dex';
import {Dex as SimDex} from '@pkmn/sim';
import {CONDITIONS} from '../mechanics';
import {resolve} from '../spec';
import type {BattleSpec, PokemonSpec} from '../spec';
import {participant} from '../state';
import {turnDifference} from '../test/comparison';
import {executeMove} from './execute';
import {PREVENTERS} from './prevent';

const gen = new Generations(Dex).get(9);

const sim = SimDex.forGen(9);

const P1 = participant(0, 0);

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure'};

const SLOWBRO: PokemonSpec = {species: 'Slowbro', ability: 'Own Tempo'};

function spec(user: PokemonSpec, move: string, field?: BattleSpec['field']): BattleSpec {
  const built: BattleSpec = {
    gen,
    p1: {team: {level: 100, ...user}, action: move},
    p2: {team: {level: 100, ...SLOWBRO}, action: 'Splash'},
  };
  return field === undefined ? built : {...built, field};
}

describe('a move that could be stopped before it is used is refused, not answered anyway', () => {
  const using =
    (user: PokemonSpec, move = 'Ice Beam', field?: BattleSpec['field']) =>
    () =>
      executeMove(resolve(spec(user, move, field)), P1);

  it('refuses a paralysed user, whose move the sim stops a quarter of the time', () => {
    expect(using({...BLISSEY, status: 'par'})).toThrow(/"par" can stop "Ice Beam"/);
  });

  it('refuses a sleeping user and a frozen one', () => {
    expect(using({...BLISSEY, status: {id: 'slp', state: {time: 2, startTime: 2}}})).toThrow(/"slp" can stop/);
    expect(using({...BLISSEY, status: 'frz'})).toThrow(/"frz" can stop/);
  });

  it('lets a frozen user through on a move that thaws it', () => {
    expect(using({...BLISSEY, status: 'frz'}, 'Scald')).not.toThrow();
  });

  it('refuses a confused or flinched user', () => {
    expect(using({...BLISSEY, volatiles: ['confusion']})).toThrow(/"confusion" can stop/);
    expect(using({...BLISSEY, volatiles: ['flinch']})).toThrow(/"flinch" can stop/);
  });

  it('refuses a taunted user only on the status move Taunt actually stops', () => {
    expect(using({...BLISSEY, volatiles: ['taunt']}, 'Splash')).toThrow(/"taunt" can stop/);
    expect(using({...BLISSEY, volatiles: ['taunt']}, 'Ice Beam')).not.toThrow();
  });

  it('refuses a grounded move under Gravity only when the move carries the flag', () => {
    expect(using(BLISSEY, 'Splash', {pseudoWeather: ['gravity']})).toThrow(/"gravity" can stop/);
    expect(using(BLISSEY, 'Ice Beam', {pseudoWeather: ['gravity']})).not.toThrow();
  });

  it('leaves a Pokemon paralysed only after it has moved alone', () => {
    expect(
      turnDifference({
        gen,
        p1: {team: {level: 1, species: 'Porygon-Z', ability: 'Adaptability'}, action: 'Body Slam'},
        p2: {team: {level: 100, ...BLISSEY}, action: 'Splash'},
      })
    ).toBe(null);
  });
});

describe('the list of things that can stop a move is derived from the dex, not remembered', () => {
  it('names every supported condition the dex lets stop a move', () => {
    const scanned = Object.keys(CONDITIONS)
      .filter(id => {
        const condition = sim.conditions.getByID(sim.toID(id)) as unknown as {readonly [key: string]: unknown};
        return condition['onBeforeMove'] !== undefined || condition['onDisableMove'] !== undefined;
      })
      .sort();
    expect(scanned).toEqual(Object.keys(PREVENTERS).sort());
  });

  it('finds the handlers it is scanning for, so a silent miss is not mistaken for a clean sweep', () => {
    expect((sim.conditions.getByID('par') as unknown as {onBeforeMove?: unknown}).onBeforeMove).toBeDefined();
    expect((sim.conditions.getByID('reflect') as unknown as {onBeforeMove?: unknown}).onBeforeMove).toBeUndefined();
  });
});
