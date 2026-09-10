import {Generations} from '@pkmn/data';
import {Dex} from '@pkmn/dex';
import {resolve} from '../spec';
import type {BattleSpec, PokemonSpec, SideSpec} from '../spec';
import {ONE, add, multiply, support, type Distribution, type Rational} from '../probability';
import {participant} from '../state';
import {oracleScenario, outcomes, runTurn, type Decision} from '../test/oracle';
import {critical} from './crit';

const gen = new Generations(Dex).get(9);

const ATTACKER = participant(0, 0);

const DAMAGE_ROLLS = 16;

function spec(attacker: PokemonSpec, move: string, defender: PokemonSpec, conditions?: readonly string[]): BattleSpec {
  const p2: SideSpec = {team: {evs: {hp: 252, def: 252}, ...defender}, action: 'Splash', ...(conditions ? {conditions} : {})};
  return {gen, p1: {team: {level: 1, ...attacker}, action: move}, p2};
}

function shape(distribution: Distribution<boolean>): string {
  return support(distribution)
    .map(entry => `${entry.value}:${entry.probability.numerator}/${entry.probability.denominator}`)
    .sort()
    .join(' ');
}

function projected(spec: BattleSpec): string {
  return shape(critical(resolve(spec), ATTACKER));
}

function rollsDamage(point: Decision['point']): boolean {
  return point.kind === 'range' && point.to - point.from === DAMAGE_ROLLS;
}

function walked(spec: BattleSpec): string {
  const scenario = oracleScenario(resolve(spec));
  const tally = new Map<boolean, Rational>();

  const explore = (prefix: readonly number[], weight: Rational): void => {
    const run = runTurn(scenario, prefix);
    const frontier = run.decisions[prefix.length];
    if (frontier === undefined || rollsDamage(frontier.point)) {
      const crit = run.protocol.some(line => line.startsWith('|-crit|'));
      tally.set(crit, add(tally.get(crit) ?? {numerator: 0n, denominator: 1n}, weight));
      return;
    }
    for (const [option, outcome] of outcomes(frontier.point).entries()) {
      const share = {numerator: BigInt(outcome.numerator), denominator: BigInt(outcome.denominator)};
      explore([...prefix, option], multiply(weight, share));
    }
  };

  explore([], ONE);
  return [...tally]
    .map(([crit, share]) => `${crit}:${share.numerator}/${share.denominator}`)
    .sort()
    .join(' ');
}

const GRENINJA: PokemonSpec = {species: 'Greninja'};
const BLISSEY: PokemonSpec = {species: 'Blissey'};

describe('the crit chance the projector declares is the one the sim rolls', () => {
  const cases: readonly {readonly what: string; readonly spec: BattleSpec}[] = [
    {what: 'an ordinary move', spec: spec(GRENINJA, 'Water Gun', BLISSEY)},
    {what: 'a high-crit move', spec: spec(GRENINJA, 'Night Slash', BLISSEY)},
    {what: 'a high-crit move under Super Luck', spec: spec({...GRENINJA, ability: 'Super Luck'}, 'Night Slash', BLISSEY)},
    {what: 'Scope Lens on an ordinary move', spec: spec({...GRENINJA, item: 'Scope Lens'}, 'Water Gun', BLISSEY)},
    {
      what: 'Super Luck and Scope Lens on a high-crit move, which guarantees it',
      spec: spec({...GRENINJA, ability: 'Super Luck', item: 'Scope Lens'}, 'Night Slash', BLISSEY),
    },
    {what: 'Merciless against a poisoned target', spec: spec({species: 'Salazzle', ability: 'Merciless'}, 'Water Gun', {...BLISSEY, status: 'psn'})},
    {what: 'Merciless against a healthy one', spec: spec({species: 'Salazzle', ability: 'Merciless'}, 'Water Gun', BLISSEY)},
    {what: 'Shell Armor on the target', spec: spec(GRENINJA, 'Night Slash', {species: 'Lapras', ability: 'Shell Armor'})},
    {what: 'Lucky Chant covering the target', spec: spec(GRENINJA, 'Night Slash', BLISSEY, ['luckychant'])},
    {what: 'a move that always crits', spec: spec({species: 'Urshifu-Rapid-Strike'}, 'Surging Strikes', BLISSEY)},
    {
      what: 'a move that always crits, against Shell Armor',
      spec: spec({species: 'Urshifu-Rapid-Strike'}, 'Surging Strikes', {species: 'Lapras', ability: 'Shell Armor'}),
    },
    {what: 'Razor Claw stacking with a high-crit move', spec: spec({...GRENINJA, item: 'Razor Claw'}, 'Night Slash', BLISSEY)},
    {what: 'Focus Energy on the attacker', spec: spec({...GRENINJA, volatiles: ['focusenergy']}, 'Water Gun', BLISSEY)},
    {what: 'Focus Energy on a high-crit move', spec: spec({...GRENINJA, volatiles: ['focusenergy']}, 'Night Slash', BLISSEY)},
    {
      what: 'Laser Focus, which guarantees a crit outright',
      spec: spec({...GRENINJA, volatiles: [{id: 'laserfocus', state: {duration: 2}}]}, 'Water Gun', BLISSEY),
    },
    {
      what: 'Laser Focus against Shell Armor, which still blocks it',
      spec: spec({...GRENINJA, volatiles: [{id: 'laserfocus', state: {duration: 2}}]}, 'Water Gun', {species: 'Lapras', ability: 'Shell Armor'}),
    },
  ];

  for (const {what, spec: scenario} of cases) {
    it(`agrees on ${what}`, () => {
      expect(projected(scenario)).toBe(walked(scenario));
    });
  }
});

describe('the ladder it climbs is the sim’s own multiplier table', () => {
  it('starts an ordinary move at one in twenty-four', () => {
    expect(projected(spec(GRENINJA, 'Water Gun', BLISSEY))).toBe('false:23/24 true:1/24');
  });

  it('moves a high-crit move to one in eight', () => {
    expect(projected(spec(GRENINJA, 'Night Slash', BLISSEY))).toBe('false:7/8 true:1/8');
  });

  it('reaches one in two at the third step', () => {
    expect(projected(spec({...GRENINJA, ability: 'Super Luck'}, 'Night Slash', BLISSEY))).toBe('false:1/2 true:1/2');
  });

  it('is certain at the fourth, and cannot climb past it', () => {
    expect(projected(spec({...GRENINJA, ability: 'Super Luck', item: 'Scope Lens'}, 'Night Slash', BLISSEY))).toBe('true:1/1');
    expect(projected(spec({species: 'Salazzle', ability: 'Merciless'}, 'Night Slash', {...BLISSEY, status: 'psn'}))).toBe('true:1/1');
  });
});

describe('a blocked crit beats everything that would have caused one', () => {
  it('overrides a guaranteed ratio', () => {
    expect(
      projected(spec({...GRENINJA, ability: 'Super Luck', item: 'Scope Lens'}, 'Night Slash', {species: 'Lapras', ability: 'Shell Armor'}))
    ).toBe('false:1/1');
  });

  it('overrides a move that always crits', () => {
    expect(projected(spec({species: 'Urshifu-Rapid-Strike'}, 'Surging Strikes', {species: 'Lapras', ability: 'Battle Armor'}))).toBe('false:1/1');
  });
});

describe('volatiles the oracle cannot set up, so these are read from the sim’s source rather than run against it', () => {
  it('adds two steps for Focus Energy', () => {
    expect(projected(spec({...GRENINJA, volatiles: ['focusenergy']}, 'Water Gun', BLISSEY))).toBe('false:1/2 true:1/2');
  });

  it('makes Laser Focus certain whatever the move', () => {
    expect(projected(spec({...GRENINJA, volatiles: [{id: 'laserfocus', state: {duration: 2}}]}, 'Water Gun', BLISSEY))).toBe('true:1/1');
  });

  it('still lets Shell Armor block Laser Focus', () => {
    expect(
      projected(spec({...GRENINJA, volatiles: [{id: 'laserfocus', state: {duration: 2}}]}, 'Water Gun', {species: 'Lapras', ability: 'Shell Armor'}))
    ).toBe('false:1/1');
  });
});

describe('the crit step refuses a participant it has not been shown', () => {
  it('refuses Dragon Cheer, which reads a stored flag this does not carry', () => {
    expect(() => projected(spec({...GRENINJA, volatiles: ['dragoncheer']}, 'Water Gun', BLISSEY))).toThrow(/not supported/);
  });
});
