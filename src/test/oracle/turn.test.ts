import {Generations} from '@pkmn/data';
import {Dex} from '@pkmn/dex';
import {oracleScenario} from './adapt';
import type {ShuffleSubject} from './rng';
import type {OracleScenario} from './scenario';
import {enumerateTurn, runTurn, type TurnRun} from './run';
import {resolve} from '../../spec';
import type {PokemonSpec} from '../../spec';

const gen = new Generations(Dex).get(9);

function scenario(p1: PokemonSpec, p1move: string, p2: PokemonSpec, p2move: string): OracleScenario {
  return oracleScenario(resolve({gen, p1: {team: p1, action: p1move}, p2: {team: p2, action: p2move}}));
}

function movers(run: TurnRun): readonly string[] {
  return run.protocol.filter(line => line.startsWith('|move|')).map(line => line.split('|')[2] ?? '');
}

function hp(run: TurnRun, side: 0 | 1): number {
  const pokemon = run.snapshot.sides[side]?.pokemon[0];
  if (!pokemon) throw new Error(`scenario has no active on side ${side}`);
  return pokemon.hp;
}

describe('speed order', () => {
  const mirror = scenario({species: 'Blissey'}, 'Tackle', {species: 'Blissey'}, 'Tackle');

  function shuffleSubjects(run: TurnRun): readonly ShuffleSubject[] {
    const subjects: ShuffleSubject[] = [];
    for (const decision of run.decisions) {
      if (decision.point.kind === 'shuffle') subjects.push(decision.point.subject);
    }
    return subjects;
  }

  it('re-breaks the tie at every sort the turn runs, not once', () => {
    const subjects = shuffleSubjects(runTurn(mirror));
    expect(subjects).toHaveLength(11);
    expect(subjects.filter(subject => subject === 'action')).toHaveLength(2);
    expect(subjects.filter(subject => subject === 'pokemon')).toHaveLength(9);
  });

  it('reaches both action orders from the two sides of the tie', () => {
    expect(movers(runTurn(mirror, [0]))[0]).toBe('p1a: Blissey');
    expect(movers(runTurn(mirror, [1]))[0]).toBe('p2a: Blissey');
  });

  it('leaves only the mechanical axes when the tie order is pinned', () => {
    const run = runTurn(mirror, [], 'pin');
    expect(shuffleSubjects(run)).toEqual([]);
    expect(run.decisions.map(decision => decision.point.kind)).toEqual(['chance', 'chance', 'range', 'chance', 'chance', 'range']);
  });

  it('asks for no tie break when the speeds differ', () => {
    expect(shuffleSubjects(runTurn(scenario({species: 'Dragapult'}, 'Tackle', {species: 'Blissey'}, 'Splash')))).toEqual([]);
  });
});

describe('residuals', () => {
  const run = runTurn(scenario({species: 'Dragapult', item: 'Leftovers', hp: 200}, 'Splash', {species: 'Blissey', status: 'brn'}, 'Splash'));

  it('runs the turn to where the sim ends it', () => {
    expect(run.snapshot.turn).toBe(2);
  });

  it('heals the Leftovers holder', () => {
    expect(hp(run, 0)).toBe(200 + Math.floor(317 / 16));
  });

  it('chips the burned side', () => {
    expect(hp(run, 1)).toBe(651 - Math.floor(651 / 16));
  });

  it('needs no random decision to do either', () => {
    expect(run.decisions).toEqual([]);
  });
});

describe('the harness is sensitive to the scenario it is given', () => {
  it('answers differently when one stat moves', () => {
    const base = scenario({species: 'Dragapult'}, 'Tackle', {species: 'Blissey'}, 'Splash');
    const invested = scenario({species: 'Dragapult', evs: {atk: 252}}, 'Tackle', {species: 'Blissey'}, 'Splash');
    expect(enumerateTurn(invested).outcomes.map(outcome => outcome.key)).not.toEqual(enumerateTurn(base).outcomes.map(outcome => outcome.key));
  });
});
