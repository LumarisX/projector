import {Generations} from '@pkmn/data';
import {Dex} from '@pkmn/dex';
import {Dex as SimDex} from '@pkmn/sim';
import {resolve} from '../spec';
import {support} from '../probability';
import {participant} from '../state';
import {Refused} from '../refuse';
import {executeMove} from './execute';
import {MODELLED_HANDLERS} from './variant';

const gen = new Generations(Dex).get(9);

const sim = SimDex.forGen(9);

const ATTACKER = participant(0, 0);

type Handlers = {readonly [name: string]: unknown};

function handlersOf(move: object): readonly string[] {
  return Object.keys(move).filter(name => name.startsWith('on') && typeof (move as Handlers)[name] === 'function');
}

const carrying = sim.moves
  .all()
  .filter(move => gen.moves.get(move.id) !== undefined)
  .filter(move => handlersOf(move as unknown as object).length > 0);

function using(name: string): void {
  support(
    executeMove(
      resolve({
        gen,
        p1: {team: {species: 'Blissey', ability: 'Natural Cure', level: 100, moves: [name]}, action: name},
        p2: {team: {species: 'Slowbro', ability: 'Own Tempo', level: 100}, action: 'Splash'},
      }),
      ATTACKER
    )
  );
}

function swept(): {readonly answered: readonly string[]; readonly broke: readonly string[]} {
  const answered: string[] = [];
  const broke: string[] = [];
  for (const move of carrying) {
    try {
      using(move.name);
      answered.push(move.id);
    } catch (error) {
      if (!(error instanceof Refused)) broke.push(`${move.id}: ${String(error).slice(0, 70)}`);
    }
  }
  return {answered: answered.sort(), broke: broke.sort()};
}

describe('a move whose own handler the data layer strips is never answered', () => {
  const result = swept();

  it('sweeps enough moves to be worth asserting over', () => {
    expect(carrying.length).toBeGreaterThan(150);
  });

  it('answers only the moves whose handler the engine already reads', () => {
    expect(result.answered).toEqual([...MODELLED_HANDLERS].filter(id => gen.moves.get(id) !== undefined).sort());
  });

  it('refuses the rest rather than failing some other way', () => {
    expect(result.broke).toEqual([]);
  });
});
