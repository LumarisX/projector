import {Generations, toID} from '@pkmn/data';
import {Dex} from '@pkmn/dex';
import {resolve} from '../spec';
import type {BattleSpec} from '../spec';
import {ONE, add, equals, support, type Rational} from '../probability';
import {getCondition, participant, sideVitals, vitalsAt} from '../state';
import {projectTurn} from '../turn';
import {turnDifference} from './comparison';

const gen = new Generations(Dex).get(9);

const ATTACKER = participant(0, 0);

const DEFENDER = participant(1, 0);

const REFLECT = toID('reflect');

const OUTCOMES = 22;

export const GOLDEN: BattleSpec = {
  gen,
  p1: {
    team: {species: 'Garchomp', ability: 'Rough Skin', item: 'Leftovers', level: 50, hp: 150, evs: {spe: 252}},
    action: 'Reflect',
  },
  p2: {
    team: {species: 'Blissey', ability: 'Natural Cure', item: 'Leftovers', evs: {hp: 252}, status: 'brn'},
    action: 'Body Slam',
  },
  field: {weather: 'Sunny Day'},
};

describe('the golden scenario matches the sim exactly, branch for branch', () => {
  const projection = projectTurn(resolve(GOLDEN));

  const outcomes = support(projection);

  it('reaches the same states with the same exact probabilities', () => {
    expect(turnDifference(GOLDEN)).toBeNull();
  });

  it('weighs those states as rationals that sum to exactly one', () => {
    let total: Rational = {numerator: 0n, denominator: 1n};
    for (const entry of outcomes) total = add(total, entry.probability);
    expect(equals(total, ONE)).toBe(true);
  });

  it('is a turn worth asserting over — both sides act, and the screen goes up before the hit lands', () => {
    expect(outcomes.length).toBe(OUTCOMES);
    for (const entry of outcomes) {
      const screen = getCondition(sideVitals(entry.value, 0).conditions, REFLECT);
      expect(screen?.state['duration']).toBe(4);
      expect(vitalsAt(entry.value, ATTACKER).hp).toBeGreaterThan(0);
      expect(vitalsAt(entry.value, DEFENDER).hp).toBeGreaterThan(0);
      expect(entry.value.vitals.turn).toBe(2);
    }
  });

  it('carries the branches the turn actually has — a crit, a roll, and a paralysis that lands afterwards', () => {
    const paralysed = outcomes.filter(entry => vitalsAt(entry.value, ATTACKER).status?.id === 'par');
    let chance: Rational = {numerator: 0n, denominator: 1n};
    for (const entry of paralysed) chance = add(chance, entry.probability);
    expect(equals(chance, {numerator: 3n, denominator: 10n})).toBe(true);
  });
});
