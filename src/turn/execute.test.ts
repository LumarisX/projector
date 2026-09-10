import {Generations} from '@pkmn/data';
import {Dex} from '@pkmn/dex';
import {resolve} from '../spec';
import type {BattleSpec, PokemonSpec} from '../spec';
import {add, map, marginal, support, toNumber, type Rational} from '../probability';
import {participant, vitalsAt} from '../state';
import {enumerateTurn, oracleScenario} from '../test/oracle';
import {executeMove} from './execute';

const gen = new Generations(Dex).get(9);

const ATTACKER = participant(0, 0);

const DEFENDER = participant(1, 0);

function spec(attacker: PokemonSpec, move: string, defender: PokemonSpec): BattleSpec {
  return {
    gen,
    p1: {team: {level: 50, evs: {atk: 252, spa: 252}, ...attacker}, action: move},
    p2: {team: {evs: {hp: 252}, ...defender}, action: 'Splash'},
  };
}

function tallied(entries: Iterable<readonly [string, Rational]>): string {
  const totals = new Map<string, Rational>();
  for (const [state, share] of entries) totals.set(state, add(totals.get(state) ?? {numerator: 0n, denominator: 1n}, share));
  return [...totals]
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([state, share]) => `${state}@${toNumber(share).toFixed(10)}`)
    .join(' ');
}

function projected(spec: BattleSpec): string {
  const battle = resolve(spec);
  const reached = map(executeMove(battle, ATTACKER), String, execution => {
    const vitals = vitalsAt(execution.battle, DEFENDER);
    return `${vitals.hp}:${vitals.item?.id ?? '-'}:${vitals.lastItem?.id ?? '-'}`;
  });
  return tallied(support(reached).map(entry => [entry.value, entry.probability] as const));
}

function simulated(spec: BattleSpec): string {
  const distribution = enumerateTurn(oracleScenario(resolve(spec)), {maxRuns: 400_000});
  return tallied(
    distribution.outcomes.map(outcome => {
      const pokemon = outcome.snapshot.sides[1]!.pokemon[0]!;
      return [`${pokemon.hp}:${pokemon.item || '-'}:${pokemon.lastItem || '-'}`, outcome.probability] as const;
    })
  );
}

function hitsDelivered(spec: BattleSpec): readonly string[] {
  const spread = marginal(executeMove(resolve(spec), ATTACKER), 'hits');
  return [...spread].map(([hits, share]) => `${hits}:${toNumber(share).toFixed(4)}`).sort();
}

const GRENINJA: PokemonSpec = {species: 'Greninja'};
const BLISSEY: PokemonSpec = {species: 'Blissey'};

describe('the states one move reaches are the states the sim reaches', () => {
  const cases: readonly {readonly what: string; readonly spec: BattleSpec}[] = [
    {what: 'a single hit that always lands', spec: spec({species: 'Garchomp'}, 'Earthquake', BLISSEY)},
    {what: 'a move that can miss', spec: spec(GRENINJA, 'Hydro Pump', BLISSEY)},
    {what: 'a move that always hits twice', spec: spec({species: 'Dragapult'}, 'Dragon Darts', BLISSEY)},
    {what: 'a three-hit move that always crits', spec: spec({species: 'Urshifu-Rapid-Strike'}, 'Surging Strikes', BLISSEY)},
    {
      what: 'Sturdy surviving a hit that would have killed',
      spec: spec({species: 'Garchomp', evs: {atk: 252}, level: 100}, 'Earthquake', {species: 'Registeel', ability: 'Sturdy'}),
    },
    {
      what: 'a target fainting before every declared hit has landed',
      spec: spec({species: 'Dragapult', level: 100}, 'Dragon Darts', {species: 'Magikarp', level: 5, evs: {}}),
    },
    {
      what: 'Sturdy below full health, which does not save it',
      spec: spec({species: 'Garchomp', evs: {atk: 252}, level: 100}, 'Earthquake', {species: 'Registeel', ability: 'Sturdy', hp: 100}),
    },
    {
      what: 'a Focus Sash below full health, which does not save it either',
      spec: spec({species: 'Dragapult', level: 100}, 'Dragon Darts', {species: 'Magikarp', level: 5, item: 'Focus Sash', evs: {}, hp: 10}),
    },
    {
      what: 'Sturdy taking the hit first, so the Focus Sash beside it goes unspent',
      spec: spec({species: 'Garchomp', evs: {atk: 252}, level: 100}, 'Earthquake', {
        species: 'Registeel',
        ability: 'Sturdy',
        item: 'Focus Sash',
      }),
    },
    {
      what: 'a Focus Sash spent on the first of two hits',
      spec: spec({species: 'Dragapult', level: 100}, 'Dragon Darts', {species: 'Magikarp', level: 5, item: 'Focus Sash', evs: {}}),
    },
  ];

  for (const {what, spec: scenario} of cases) {
    it(`agrees on ${what}`, () => {
      expect(projected(scenario)).toBe(simulated(scenario));
    });
  }
});

describe('a move that misses leaves the state alone but says it missed', () => {
  const missing = spec(GRENINJA, 'Hydro Pump', BLISSEY);

  it('keeps the target untouched on the missing branch', () => {
    const battle = resolve(missing);
    const full = vitalsAt(battle, DEFENDER).hp;
    const missed = support(executeMove(battle, ATTACKER)).filter(entry => !entry.value.landed);
    expect(missed).toHaveLength(1);
    expect(vitalsAt(missed[0]!.value.battle, DEFENDER).hp).toBe(full);
  });

  it('weighs the missing branch at the accuracy the move has', () => {
    const missed = support(executeMove(resolve(missing), ATTACKER)).filter(entry => !entry.value.landed);
    expect(`${missed[0]!.probability.numerator}/${missed[0]!.probability.denominator}`).toBe('1/5');
  });
});

describe('hits and crits ride along as labels rather than keying the outcome', () => {
  it('counts the hits a two-hit move delivered', () => {
    const spread = marginal(executeMove(resolve(spec({species: 'Dragapult'}, 'Dragon Darts', BLISSEY)), ATTACKER), 'hits');
    expect([...spread].map(([hits, share]) => `${hits}:${toNumber(share).toFixed(4)}`)).toEqual(['2:1.0000']);
  });

  it('adds the crit counts across both hits rather than keying on them', () => {
    const spread = marginal(executeMove(resolve(spec({species: 'Dragapult'}, 'Dragon Darts', BLISSEY)), ATTACKER), 'crits');
    const seen = [...spread].map(([crits, share]) => `${crits}:${toNumber(share).toFixed(6)}`).sort();
    expect(seen).toEqual(['0:0.918403', '1:0.079861', '2:0.001736']);
  });

  it('stops counting once the target has fainted', () => {
    expect(hitsDelivered(spec({species: 'Dragapult', level: 100}, 'Dragon Darts', {species: 'Magikarp', level: 5, evs: {}}))).toEqual(['1:1.0000']);
  });

  it('counts no hits at all on a move that missed', () => {
    const spread = marginal(executeMove(resolve(spec(GRENINJA, 'Hydro Pump', BLISSEY)), ATTACKER), 'hits');
    expect([...spread].map(([hits, share]) => `${hits}:${toNumber(share).toFixed(4)}`).sort()).toEqual(['0:0.2000', '1:0.8000']);
  });
});
