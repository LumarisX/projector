import {Generations} from '@pkmn/data';
import {Dex} from '@pkmn/dex';
import {resolve} from '../spec';
import type {BattleSpec, PokemonSpec} from '../spec';
import {ONE, add, multiply, support, type Distribution, type Rational} from '../probability';
import {participant} from '../state';
import {oracleScenario, outcomes, runTurn, type Decision} from '../test/oracle';
import {declaredHits, rolledHits} from './hits';
import {declaredMove} from './variant';

const gen = new Generations(Dex).get(9);

const ATTACKER = participant(0, 0);

function spec(attacker: PokemonSpec, move: string): BattleSpec {
  return {
    gen,
    p1: {team: {level: 1, ...attacker}, action: move},
    p2: {team: {species: 'Blissey', evs: {hp: 252, def: 252}}, action: 'Splash'},
  };
}

function shape(distribution: Distribution<number>): string {
  return support(distribution)
    .map(entry => `${entry.value}:${entry.probability.numerator}/${entry.probability.denominator}`)
    .sort()
    .join(' ');
}

function projected(spec: BattleSpec): string {
  const battle = resolve(spec);
  return shape(declaredHits(battle, ATTACKER, declaredMove(battle, ATTACKER)));
}

const DAMAGE_ROLLS = 16;

function rollsDamage(point: Decision['point']): boolean {
  return point.kind === 'range' && point.to - point.from === DAMAGE_ROLLS;
}

function delivered(run: {readonly decisions: readonly Decision[]}): number {
  return run.decisions.filter(decision => rollsDamage(decision.point)).length;
}

function decidesTheCount(point: Decision['point']): boolean {
  if (rollsDamage(point)) return false;
  return !(point.kind === 'chance' && point.denominator === 24);
}

function walked(spec: BattleSpec): string {
  const scenario = oracleScenario(resolve(spec));
  const tally = new Map<number, Rational>();
  let reachedTheCrit = false;

  const explore = (prefix: readonly number[], weight: Rational): void => {
    const run = runTurn(scenario, prefix);
    const frontier = run.decisions[prefix.length];
    if (frontier !== undefined && !decidesTheCount(frontier.point)) reachedTheCrit = true;
    if (frontier === undefined || !decidesTheCount(frontier.point)) {
      const count = delivered(run);
      tally.set(count, add(tally.get(count) ?? {numerator: 0n, denominator: 1n}, weight));
      return;
    }
    for (const [option, outcome] of outcomes(frontier.point).entries()) {
      const share = {numerator: BigInt(outcome.numerator), denominator: BigInt(outcome.denominator)};
      explore([...prefix, option], multiply(weight, share));
    }
  };

  explore([], ONE);
  expect(reachedTheCrit).toBe(true);
  return [...tally]
    .map(([count, share]) => `${count}:${share.numerator}/${share.denominator}`)
    .sort()
    .join(' ');
}

describe('the hit count the projector declares is the one the sim rolls', () => {
  const cases: readonly {readonly what: string; readonly spec: BattleSpec}[] = [
    {what: 'a move that hits once', spec: spec({species: 'Greninja'}, 'Water Gun')},
    {what: 'a move that always hits twice', spec: spec({species: 'Dragapult'}, 'Dragon Darts')},
    {what: 'a move that always hits three times', spec: spec({species: 'Urshifu-Rapid-Strike'}, 'Surging Strikes')},
    {what: 'a two-to-five hit move', spec: spec({species: 'Cloyster'}, 'Icicle Spear')},
    {what: 'a two-to-five hit move under Skill Link', spec: spec({species: 'Cloyster', ability: 'Skill Link'}, 'Icicle Spear')},
    {what: 'a two-to-five hit move with Loaded Dice', spec: spec({species: 'Cloyster', item: 'Loaded Dice'}, 'Icicle Spear')},
  ];

  for (const {what, spec: scenario} of cases) {
    it(`agrees on ${what}`, () => {
      expect(projected(scenario)).toBe(walked(scenario));
    });
  }
});

describe('the spread it declares is the sim’s own table', () => {
  it('weighs two, three, four and five hits 35/35/15/15', () => {
    expect(projected(spec({species: 'Cloyster'}, 'Icicle Spear'))).toBe('2:7/20 3:7/20 4:3/20 5:3/20');
  });

  it('collapses Loaded Dice to an even split of four and five', () => {
    expect(projected(spec({species: 'Cloyster', item: 'Loaded Dice'}, 'Icicle Spear'))).toBe('4:1/2 5:1/2');
  });

  it('pins Skill Link to the top of the range', () => {
    expect(projected(spec({species: 'Cloyster', ability: 'Skill Link'}, 'Icicle Spear'))).toBe('5:1/1');
  });

  it('leaves a single-hit move with no branch at all', () => {
    expect(projected(spec({species: 'Greninja'}, 'Water Gun'))).toBe('1:1/1');
  });
});

describe('Loaded Dice and Skill Link both switch off a per-hit accuracy check', () => {
  it('refuses a multiaccuracy move on its own', () => {
    expect(() => projected(spec({species: 'Hitmontop'}, 'Triple Kick'))).toThrow(/every hit/);
    expect(() => projected(spec({species: 'Maushold'}, 'Population Bomb'))).toThrow(/every hit/);
  });

  it('accepts Triple Kick once either one suppresses it', () => {
    expect(projected(spec({species: 'Hitmontop', item: 'Loaded Dice'}, 'Triple Kick'))).toBe('3:1/1');
    expect(projected(spec({species: 'Hitmontop', ability: 'Skill Link'}, 'Triple Kick'))).toBe('3:1/1');
  });

  it('spreads Population Bomb over four to ten hits with Loaded Dice, but pins it at ten under Skill Link', () => {
    expect(projected(spec({species: 'Maushold', item: 'Loaded Dice'}, 'Population Bomb'))).toBe('10:1/7 4:1/7 5:1/7 6:1/7 7:1/7 8:1/7 9:1/7');
    expect(projected(spec({species: 'Maushold', ability: 'Skill Link'}, 'Population Bomb'))).toBe('10:1/1');
  });
});

describe('the pre-gen-5 spread is transcribed from the sim, not run against it', () => {
  const twoToFive = {multihit: [2, 5], multiaccuracy: false} as const;

  it('weighed two, three, four and five hits 3/8, 3/8, 1/8, 1/8', () => {
    expect(shape(rolledHits(4, twoToFive))).toBe('2:3/8 3:3/8 4:1/8 5:1/8');
  });

  it('switches to the 35/35/15/15 table at gen 5', () => {
    expect(shape(rolledHits(5, twoToFive))).toBe('2:7/20 3:7/20 4:3/20 5:3/20');
  });
});

describe('the hit count refuses what it does not model', () => {
  it('refuses Beat Up rather than guessing a party size', () => {
    expect(() => projected(spec({species: 'Houndoom'}, 'Beat Up'))).toThrow(/draws its hits from the party/);
  });
});
