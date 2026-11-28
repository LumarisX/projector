import {Dex as SimDex} from '@pkmn/sim';
import {gen} from '../test/dex';
import {UNKNOWN_ABILITY, unknownGen} from '../test/unknown';
import {support, toNumber} from '../probability';
import {resolve} from '../spec';
import type {BattleSpec, PokemonSpec} from '../spec';
import {oracleScenario, runTurn} from '../test/oracle';
import {turnDifference} from '../test/comparison';
import type {Ordering} from './order';
import {PRIORITY_SHIFTING, actionOrder, movePriority, ranks} from './order';

const sim = SimDex.forGen(9);

function spec(p1: PokemonSpec, p1move: string, p2: PokemonSpec, p2move: string, field?: BattleSpec['field']): BattleSpec {
  const base = {gen, p1: {team: p1, action: p1move}, p2: {team: p2, action: p2move}};
  return field === undefined ? base : {...base, field};
}

function orderings(battle: BattleSpec): readonly {readonly order: string; readonly probability: number}[] {
  return support(actionOrder(resolve(battle))).map(entry => ({
    order: (entry.value as Ordering).map(place => `p${place.side + 1}`).join('>'),
    probability: toNumber(entry.probability),
  }));
}

function simMovers(battle: BattleSpec, path: readonly number[] = []): readonly string[] {
  const run = runTurn(oracleScenario(resolve(battle)), path, 'pin');
  return run.protocol.filter(line => line.startsWith('|move|')).map(line => (line.split('|')[2] ?? '').slice(0, 2));
}

function actionShuffles(battle: BattleSpec): number {
  return runTurn(oracleScenario(resolve(battle))).decisions.filter(
    decision => decision.point.kind === 'shuffle' && decision.point.subject === 'action'
  ).length;
}

const FAST: PokemonSpec = {species: 'Dragapult'};
const SLOW: PokemonSpec = {species: 'Blissey'};

describe('a genuine speed tie is a branch axis', () => {
  const mirror = spec(SLOW, 'Tackle', SLOW, 'Tackle');

  it('projects both orders at one half each', () => {
    expect(orderings(mirror)).toEqual([
      {order: 'p1>p2', probability: 0.5},
      {order: 'p2>p1', probability: 0.5},
    ]);
  });

  it('branches exactly where the sim reaches for a shuffle', () => {
    expect(actionShuffles(mirror)).toBeGreaterThan(0);
    expect(actionShuffles(spec(FAST, 'Tackle', SLOW, 'Tackle'))).toBe(0);
  });

  it('reaches each order from the two sides of the sim tie', () => {
    expect(runTurn(oracleScenario(resolve(mirror)), [0]).protocol.filter(line => line.startsWith('|move|'))[0]).toContain('p1a');
    expect(runTurn(oracleScenario(resolve(mirror)), [1]).protocol.filter(line => line.startsWith('|move|'))[0]).toContain('p2a');
  });
});

describe('distinct speeds order without branching', () => {
  const cases: readonly {readonly name: string; readonly spec: BattleSpec}[] = [
    {name: 'the faster side first', spec: spec(FAST, 'Tackle', SLOW, 'Tackle')},
    {name: 'priority ahead of speed', spec: spec(FAST, 'Tackle', SLOW, 'Quick Attack')},
    {name: 'the higher priority of two', spec: spec(FAST, 'Quick Attack', SLOW, 'Fake Out')},
    {name: 'a Choice Scarf overtaking', spec: spec({...SLOW, item: 'Choice Scarf'}, 'Tackle', {species: 'Chansey'}, 'Tackle')},
    {name: 'paralysis losing the lead', spec: spec({...FAST, status: 'par'}, 'Tackle', {species: 'Meowscarada'}, 'Tackle')},
    {name: 'a speed drop', spec: spec({...FAST, boosts: {spe: -6}}, 'Tackle', SLOW, 'Tackle')},
    {
      name: 'Tailwind overtaking',
      spec: {...spec(SLOW, 'Tackle', {species: 'Chansey'}, 'Tackle'), p1: {team: SLOW, action: 'Tackle', conditions: ['tailwind']}},
    },
    {name: 'Trick Room reversing', spec: spec(FAST, 'Tackle', SLOW, 'Tackle', {pseudoWeather: ['trickroom']})},
    {name: 'Trick Room with priority still ahead', spec: spec(FAST, 'Quick Attack', SLOW, 'Tackle', {pseudoWeather: ['trickroom']})},
    {name: 'Gale Wings at full health', spec: spec({...SLOW, ability: 'Gale Wings'}, 'Brave Bird', FAST, 'Tackle')},
    {name: 'Gale Wings below full health', spec: spec({...SLOW, ability: 'Gale Wings', hp: 100}, 'Brave Bird', FAST, 'Tackle')},
    {name: 'Gale Wings on a move that is not Flying', spec: spec({...SLOW, ability: 'Gale Wings'}, 'Tackle', FAST, 'Tackle')},
    {name: 'Triage outranking a priority move', spec: spec({...SLOW, ability: 'Triage'}, 'Drain Punch', FAST, 'Quick Attack')},
    {name: 'Triage on a move that does not heal', spec: spec({...SLOW, ability: 'Triage'}, 'Tackle', FAST, 'Tackle')},
    {name: 'Prankster on a status move', spec: spec({...SLOW, ability: 'Prankster'}, 'Growl', FAST, 'Tackle')},
    {name: 'Prankster on a damaging move', spec: spec({...SLOW, ability: 'Prankster'}, 'Tackle', FAST, 'Tackle')},
  ];

  it('settles on one order', () => {
    const branched = cases.filter(entry => orderings(entry.spec).length !== 1).map(entry => entry.name);
    expect(branched).toEqual([]);
  });

  it('picks the mover the sim picks', () => {
    const disagreed = cases
      .map(entry => ({name: entry.name, projected: orderings(entry.spec)[0]?.order.slice(0, 2), sim: simMovers(entry.spec)[0]}))
      .filter(entry => entry.projected !== entry.sim)
      .map(entry => `${entry.name}: projected ${entry.projected} but the sim moved ${entry.sim}`);
    expect(disagreed).toEqual([]);
  });

  it('reverses under Trick Room rather than merely reordering by chance', () => {
    expect(orderings(spec(FAST, 'Tackle', SLOW, 'Tackle'))[0]?.order).toBe('p1>p2');
    expect(orderings(spec(FAST, 'Tackle', SLOW, 'Tackle', {pseudoWeather: ['trickroom']}))[0]?.order).toBe('p2>p1');
  });

  it('ranks priority above speed rather than folding them together', () => {
    const ranked = support(ranks(resolve(spec(FAST, 'Tackle', SLOW, 'Quick Attack'))))[0]!.value;
    expect(ranked.map(rank => rank.priority)).toEqual([0, 1]);
    expect(ranked[0]!.speed).toBeGreaterThan(ranked[1]!.speed);
  });
});

describe('fractional priority breaks ties inside a bracket and matches the sim', () => {
  const RACER: PokemonSpec = {species: 'Garchomp'};
  const STALL: PokemonSpec = {...RACER, ability: 'Stall'};
  const DRAW: PokemonSpec = {...SLOW, ability: 'Quick Draw'};
  const CLAW: PokemonSpec = {...SLOW, item: 'Quick Claw'};

  const sorted = (battle: BattleSpec) => [...orderings(battle)].sort((a, b) => a.order.localeCompare(b.order));

  const duel = (p1: PokemonSpec, p1move: string, p2: PokemonSpec, p2move: string) => spec({...p1, hp: 1}, p1move, {...p2, hp: 1}, p2move);

  const cases: readonly {readonly what: string; readonly spec: BattleSpec}[] = [
    {what: 'Stall giving up a race it would win', spec: duel(STALL, 'Tackle', SLOW, 'Tackle')},
    {what: 'Stall on both sides, falling back to speed', spec: duel(STALL, 'Tackle', {...SLOW, ability: 'Stall'}, 'Tackle')},
    {what: 'Stall under a priority move', spec: duel(STALL, 'Quick Attack', SLOW, 'Tackle')},
    {what: 'Quick Draw going first some of the time', spec: duel(DRAW, 'Tackle', RACER, 'Tackle')},
    {what: 'Quick Draw on a status move, which never rolls', spec: duel(DRAW, 'Growl', RACER, 'Tackle')},
    {what: 'Quick Draw against a priority move it cannot pass', spec: duel(DRAW, 'Tackle', RACER, 'Quick Attack')},
    {what: 'Quick Claw going first some of the time', spec: duel(CLAW, 'Tackle', RACER, 'Tackle')},
    {what: 'Quick Claw on a status move', spec: duel(CLAW, 'Growl', RACER, 'Tackle')},
    {what: 'Quick Claw lifting a Stall holder', spec: duel({...CLAW, ability: 'Stall'}, 'Tackle', RACER, 'Tackle')},
    {what: 'Quick Claw behind a Quick Draw that already fired', spec: duel({...DRAW, item: 'Quick Claw'}, 'Tackle', RACER, 'Tackle')},
    {what: 'Quick Claw on both sides', spec: duel(CLAW, 'Tackle', {...RACER, item: 'Quick Claw'}, 'Tackle')},
  ];

  for (const {what, spec: scenario} of cases) {
    it(`agrees on ${what}`, () => {
      expect(turnDifference(scenario)).toBeNull();
    }, 120_000);
  }

  it('puts Quick Draw ahead three times in ten', () => {
    expect(sorted(spec(DRAW, 'Tackle', RACER, 'Tackle'))).toEqual([
      {order: 'p1>p2', probability: 0.3},
      {order: 'p2>p1', probability: 0.7},
    ]);
  });

  it('rolls Quick Claw only when Quick Draw has not already lifted the holder', () => {
    expect(sorted(spec({...DRAW, item: 'Quick Claw'}, 'Tackle', RACER, 'Tackle'))).toEqual([
      {order: 'p1>p2', probability: 0.44},
      {order: 'p2>p1', probability: 0.56},
    ]);
  });

  it('ties two lifted sides again and falls back to speed', () => {
    const lifted = orderings(spec(CLAW, 'Tackle', {...RACER, item: 'Quick Claw'}, 'Tackle'));
    expect(lifted.find(entry => entry.order === 'p1>p2')?.probability).toBeCloseTo(0.16);
  });
});

describe('ordering refuses what it has not been shown', () => {
  it('raises on an ability outside the table', () => {
    const unknown = {...spec({species: 'Flutter Mane', ability: UNKNOWN_ABILITY}, 'Tackle', SLOW, 'Tackle'), gen: unknownGen};
    expect(() => orderings(unknown)).toThrow(/"unmodelledtrait" is not supported/);
  });
});

describe('a move that works out its own priority is refused, not ordered on the number the data reports', () => {
  const RILLABOOM: PokemonSpec = {species: 'Rillaboom', ability: 'Overgrow'};

  it('refuses Grassy Glide, whose priority the data reports as zero', () => {
    expect(gen.moves.get('grassyglide')?.priority).toBe(0);
    const battle = resolve(spec(RILLABOOM, 'Grassy Glide', SLOW, 'Tackle', {terrain: 'grassyterrain'}));
    expect(() => movePriority(battle, {side: 0, position: 0})).toThrow(/works out its own priority/);
  });

  it('refuses it off the terrain too, rather than only where the shift would show', () => {
    const battle = resolve(spec(RILLABOOM, 'Grassy Glide', SLOW, 'Tackle'));
    expect(() => actionOrder(battle)).toThrow(/works out its own priority/);
  });

  it('names every move that works out its own priority, derived rather than remembered', () => {
    const scanned = sim.moves
      .all()
      .filter(move => {
        const declared = move as unknown as {readonly [key: string]: unknown};
        return declared['onModifyPriority'] !== undefined || declared['onFractionalPriority'] !== undefined;
      })
      .map(move => move.id)
      .sort();
    expect(scanned).toEqual([...PRIORITY_SHIFTING].sort());
  });

  it('leaves an ordinary priority move alone', () => {
    const battle = resolve(spec(SLOW, 'Quick Attack', FAST, 'Tackle'));
    expect(movePriority(battle, {side: 0, position: 0})).toBe(1);
    expect(orderings(spec(SLOW, 'Quick Attack', FAST, 'Tackle'))[0]?.order).toBe('p1>p2');
  });
});
