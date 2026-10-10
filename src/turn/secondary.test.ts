import {Dex as SimDex} from '@pkmn/sim';
import {gen} from '../test/dex';
import {resolve} from '../spec';
import type {BattleSpec, PokemonSpec} from '../spec';
import {SAMPLED_STATUS} from '../mechanics';
import {support, toNumber} from '../probability';
import {vitalsAt} from '../state';
import {ATTACKER, DEFENDER, turnDifference} from '../test/comparison';
import {executeMove} from './execute';
import {secondaryOf} from './secondary';
import {declaredMove} from './variant';

function spec(attacker: PokemonSpec, move: string, defender: PokemonSpec): BattleSpec {
  return {
    gen,
    p1: {team: {level: 1, evs: {atk: 252, spa: 252}, ...attacker}, action: move},
    p2: {team: {level: 100, evs: {hp: 252}, ...defender}, action: 'Splash'},
  };
}

const PORYGONZ: PokemonSpec = {species: 'Porygon-Z', ability: 'Adaptability'};

const SNEASLER: PokemonSpec = {species: 'Sneasler', ability: 'Inner Focus'};

const CHARIZARD: PokemonSpec = {species: 'Charizard', ability: 'Blaze'};

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure'};

function statusOdds(scenario: BattleSpec): string {
  const tally = new Map<string, number>();
  for (const entry of support(executeMove(resolve(scenario), ATTACKER))) {
    const status = vitalsAt(entry.value.battle, DEFENDER).status?.id ?? '-';
    tally.set(status, (tally.get(status) ?? 0) + toNumber(entry.probability));
  }
  return [...tally]
    .map(([status, share]) => `${status}:${share.toFixed(6)}`)
    .sort()
    .join(' ');
}

describe('a status secondary reaches the states the sim reaches', () => {
  const cases: readonly {readonly what: string; readonly spec: BattleSpec}[] = [
    {what: 'a declared one-status secondary', spec: spec({species: 'Snorlax', ability: 'Thick Fat'}, 'Body Slam', CHARIZARD)},
    {what: 'a sampled secondary with one arm blocked by the target type', spec: spec(PORYGONZ, 'Tri Attack', CHARIZARD)},
    {
      what: 'a sampled secondary with one arm blocked by the target ability',
      spec: spec(PORYGONZ, 'Tri Attack', {species: 'Araquanid', ability: 'Water Bubble'}),
    },
    {what: 'a sampled secondary that can put its target to sleep', spec: spec(SNEASLER, 'Dire Claw', {species: 'Toxapex', ability: 'Regenerator'})},
    {what: 'a secondary suppressed by Sheer Force', spec: spec({species: 'Feraligatr', ability: 'Sheer Force'}, 'Ice Fang', CHARIZARD)},
  ];

  for (const {what, spec: scenario} of cases) {
    it(`agrees on ${what}`, () => {
      expect(turnDifference(scenario)).toBeNull();
    });
  }
});

describe('a volatile secondary reaches the states the sim reaches over a whole turn', () => {
  const GARCHOMP: PokemonSpec = {species: 'Garchomp', ability: 'Sand Veil'};

  const turn = (attacker: PokemonSpec, move: string, defender: PokemonSpec, field?: BattleSpec['field'], answer = 'Tackle'): BattleSpec => {
    const base: BattleSpec = {gen, p1: {team: attacker, action: move}, p2: {team: defender, action: answer}};
    return field === undefined ? base : {...base, field};
  };

  const late = (move: string, defender: PokemonSpec, field?: BattleSpec['field']): BattleSpec => turn(BLISSEY, move, defender, field, 'Splash');

  const cases: readonly {readonly what: string; readonly spec: BattleSpec}[] = [
    {what: 'a flinch that stops a slower foe', spec: turn(GARCHOMP, 'Iron Head', BLISSEY)},
    {what: 'a flinch that lands after the foe has already moved', spec: turn(BLISSEY, 'Iron Head', GARCHOMP)},
    {what: 'a special flinch', spec: turn(GARCHOMP, 'Air Slash', BLISSEY)},
    {what: 'a flinch Inner Focus declines', spec: turn(GARCHOMP, 'Iron Head', {...BLISSEY, ability: 'Inner Focus'})},
    {what: 'a flinch Sheer Force gives up', spec: turn({...GARCHOMP, ability: 'Sheer Force'}, 'Iron Head', BLISSEY)},
    {what: 'a flinch on a foe the hit knocks out', spec: turn(GARCHOMP, 'Iron Head', {...BLISSEY, hp: 1})},
    {what: 'a confusion secondary on a foe that then acts confused', spec: turn(GARCHOMP, 'Water Pulse', BLISSEY, undefined, 'Splash')},
    {what: 'a confusion secondary', spec: late('Water Pulse', GARCHOMP)},
    {what: 'a confusion secondary that always lands', spec: late('Dynamic Punch', GARCHOMP)},
    {what: 'confusion Own Tempo declines', spec: late('Dynamic Punch', {...GARCHOMP, ability: 'Own Tempo'})},
    {what: 'confusion on a foe already confused', spec: late('Dynamic Punch', {...GARCHOMP, volatiles: [{id: 'confusion', state: {time: 3}}]})},
    {what: 'confusion under Misty Terrain', spec: late('Dynamic Punch', GARCHOMP, {terrain: 'mistyterrain'})},
    {what: 'confusion under Misty Terrain at an airborne foe', spec: late('Dynamic Punch', {species: 'Corviknight', ability: 'Pressure'}, {terrain: 'mistyterrain'})},
    {what: 'confusion into Safeguard', spec: {...late('Dynamic Punch', GARCHOMP), p2: {team: GARCHOMP, action: 'Splash', conditions: ['safeguard']}}},
  ];

  for (const {what, spec: scenario} of cases) {
    it(`agrees on ${what}`, () => {
      expect(turnDifference(scenario)).toBeNull();
    }, 120_000);
  }
});

describe('a sampled secondary splits its chance evenly across the statuses that can land', () => {
  it('splits Tri Attack three ways on a target that takes all three', () => {
    expect(statusOdds(spec(PORYGONZ, 'Tri Attack', BLISSEY))).toBe('-:0.800000 brn:0.066667 frz:0.066667 par:0.066667');
  });

  it('gives a blocked arm back to no status at all rather than to its siblings', () => {
    expect(statusOdds(spec(PORYGONZ, 'Tri Attack', CHARIZARD))).toBe('-:0.866667 frz:0.066667 par:0.066667');
  });

  it('splits Dire Claw three ways', () => {
    expect(statusOdds(spec(SNEASLER, 'Dire Claw', BLISSEY))).toBe('-:0.500000 par:0.166667 psn:0.166667 slp:0.166667');
  });

  it('leaves an already-statused target with the status it came in with', () => {
    expect(statusOdds(spec(PORYGONZ, 'Tri Attack', {...BLISSEY, status: 'par'}))).toBe('par:1.000000');
  });

  it('branches sleep over the three durations the sim rolls', () => {
    const durations = support(executeMove(resolve(spec(SNEASLER, 'Dire Claw', BLISSEY)), ATTACKER))
      .filter(entry => vitalsAt(entry.value.battle, DEFENDER).status?.id === 'slp')
      .map(entry => vitalsAt(entry.value.battle, DEFENDER).status!.state['time']);
    expect([...new Set(durations)].sort()).toEqual([2, 3, 4]);
  });
});

describe('the secondary step refuses the shapes it does not model', () => {
  const used = (attacker: PokemonSpec, move: string) => () => executeMove(resolve(spec(attacker, move, CHARIZARD)), ATTACKER);

  it('refuses one that sets a volatile other than flinch or confusion', () => {
    expect(used(BLISSEY, 'Psychic Noise')).toThrow(/sets "volatileStatus" to "healblock"/);
  });

  it('reads one that sets flinch rather than refusing it', () => {
    const battle = resolve(spec({species: 'Registeel', ability: 'Clear Body'}, 'Iron Head', CHARIZARD));
    expect(secondaryOf(declaredMove(battle, ATTACKER))).toEqual({chance: 30, statuses: [], volatile: 'flinch', boosts: null, selfBoosts: null});
  });

  it('reads one that changes stats rather than refusing it', () => {
    const battle = resolve(spec(BLISSEY, 'Shadow Ball', CHARIZARD));
    expect(secondaryOf(declaredMove(battle, ATTACKER))).toEqual({chance: 20, statuses: [], volatile: null, boosts: {spd: -1}, selfBoosts: null});
  });

  it('reads one that raises the user rather than refusing it', () => {
    const battle = resolve(spec({species: 'Metagross', ability: 'Clear Body'}, 'Meteor Mash', CHARIZARD));
    expect(secondaryOf(declaredMove(battle, ATTACKER))).toEqual({chance: 20, statuses: [], volatile: null, boosts: null, selfBoosts: {atk: 1}});
  });

  it('refuses one that works out its own effect', () => {
    expect(used(BLISSEY, 'Throat Chop')).toThrow(/works out its own secondary effect/);
  });

  it('leaves a move with no secondary alone', () => {
    const battle = resolve(spec({species: 'Garchomp', ability: 'Sand Veil'}, 'Earthquake', BLISSEY));
    expect(secondaryOf(declaredMove(battle, ATTACKER))).toBeNull();
  });
});

describe('the moves whose secondary the dex does not describe are derived, not remembered', () => {
  it('names every move that samples the status it inflicts', () => {
    const scanned = SimDex.forGen(9)
      .moves.all()
      .filter(move =>
        (move.secondaries ?? []).some(entry => {
          const onHit = (entry as {readonly onHit?: unknown}).onHit;
          return typeof onHit === 'function' && /this\.sample\(/.test(String(onHit)) && /trySetStatus/.test(String(onHit));
        })
      )
      .map(move => move.id)
      .sort();
    expect(scanned).toEqual(Object.keys(SAMPLED_STATUS).sort());
  });

  it('reads a chance but no status off the data for exactly those moves', () => {
    for (const id of Object.keys(SAMPLED_STATUS)) {
      const declared = gen.moves.get(id)!.secondaries![0]! as {readonly chance?: number; readonly status?: string};
      expect(declared.chance).toEqual(expect.any(Number));
      expect(declared.status).toBeUndefined();
    }
  });
});
