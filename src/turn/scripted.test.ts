import {Dex as SimDex} from '@pkmn/sim';
import {gen} from '../test/dex';
import {resolve} from '../spec';
import {support} from '../probability';
import {participant} from '../state';
import {Refused} from '../refuse';
import {executeMove} from './execute';
import {MODELLED_HANDLERS} from './variant';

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

const STRIPPED = /carries behaviour the data layer strips/;

type Sweep = {readonly answered: readonly string[]; readonly broke: readonly string[]; readonly strippedYetModelled: readonly string[]};

function swept(): Sweep {
  const answered: string[] = [];
  const broke: string[] = [];
  const strippedYetModelled: string[] = [];
  for (const move of carrying) {
    try {
      using(move.name);
      answered.push(move.id);
    } catch (error) {
      if (!(error instanceof Refused)) broke.push(`${move.id}: ${String(error).slice(0, 70)}`);
      else if (MODELLED_HANDLERS.includes(move.id) && STRIPPED.test(error.message)) strippedYetModelled.push(move.id);
    }
  }
  return {answered: answered.sort(), broke: broke.sort(), strippedYetModelled: strippedYetModelled.sort()};
}

const modelled = [...MODELLED_HANDLERS].filter(id => gen.moves.get(id) !== undefined).sort();

describe('a move whose own handler the data layer strips is never answered', () => {
  const result = swept();

  it('sweeps enough moves to be worth asserting over', () => {
    expect(carrying.length).toBeGreaterThan(150);
  });

  it('answers only the moves whose handler the engine already reads', () => {
    expect(result.answered.filter(id => !modelled.includes(id))).toEqual([]);
  });

  it('refuses a modelled move only for some reason other than its handler', () => {
    expect(result.strippedYetModelled).toEqual([]);
  });

  it('sees most of the modelled moves answer, so the sweep is not vacuous', () => {
    expect(result.answered.length).toBeGreaterThan(modelled.length / 2);
  });

  it('refuses the rest rather than failing some other way', () => {
    expect(result.broke).toEqual([]);
  });
});
