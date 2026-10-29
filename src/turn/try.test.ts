import {gen} from '../test/dex';
import {resolve} from '../spec';
import type {BattleSpec, PokemonSpec} from '../spec';
import {turnDifference} from '../test/comparison';
import {support} from '../probability';
import {participant, vitalsAt} from '../state';
import {projectTurn} from './turn';

const INCINEROAR: PokemonSpec = {species: 'Incineroar', ability: 'Blaze'};

const SCIZOR: PokemonSpec = {species: 'Scizor', ability: 'Technician'};

const SNORLAX: PokemonSpec = {species: 'Snorlax', ability: 'Thick Fat', moves: ['Body Slam', 'Calm Mind']};

function opening(move: string, user: PokemonSpec, turn = 1): BattleSpec {
  return {gen, turn, p1: {team: user, action: move}, p2: {team: SNORLAX, action: 'Body Slam'}};
}

describe('a move that works only on its user first turn out answers the way the sim does', () => {
  const cases: readonly {readonly what: string; readonly spec: BattleSpec}[] = [
    {what: 'Fake Out on its user first turn out', spec: opening('Fake Out', INCINEROAR)},
    {what: 'Fake Out on a later turn', spec: opening('Fake Out', INCINEROAR, 2)},
    {what: 'Fake Out from a Pokemon that has just come back in', spec: opening('Fake Out', {...INCINEROAR, activeTurns: 1}, 3)},
    {what: 'First Impression on its user first turn out', spec: opening('First Impression', SCIZOR)},
    {what: 'First Impression on a later turn', spec: opening('First Impression', SCIZOR, 2)},
  ];

  for (const {what, spec} of cases) {
    it(`agrees on ${what}`, () => {
      expect(turnDifference(spec)).toBeNull();
    }, 300_000);
  }
});

describe('how long a Pokemon has been in', () => {
  it('defaults to the turn the battle is on', () => {
    expect(vitalsAt(resolve(opening('Fake Out', INCINEROAR, 4)), participant(0, 0)).activeTurns).toBe(4);
  });

  it('counts the turn that just ended', () => {
    for (const {value} of support(projectTurn(resolve(opening('Fake Out', INCINEROAR, 2))))) {
      expect(vitalsAt(value, participant(0, 0)).activeTurns).toBe(3);
    }
  });

  it('refuses more turns in than the battle has had', () => {
    expect(() => resolve(opening('Fake Out', {...INCINEROAR, activeTurns: 3}, 2))).toThrow(/cannot have been active for 3 turns on turn 2/);
  });

  it('refuses turns in for a Pokemon on the bench', () => {
    const benched: BattleSpec = {...opening('Fake Out', INCINEROAR), p1: {team: [INCINEROAR, {...SCIZOR, activeTurns: 1}], action: 'Fake Out'}};
    expect(() => resolve(benched)).toThrow(/on the bench/);
  });
});
