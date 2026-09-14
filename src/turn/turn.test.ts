import {Generations} from '@pkmn/data';
import {Dex} from '@pkmn/dex';
import {resolve} from '../spec';
import type {BattleSpec, PokemonSpec} from '../spec';
import {support} from '../probability';
import {participant, vitalsAt} from '../state';
import {turnDifference} from '../test/comparison';
import {NO_EFFECT, executeMove} from './execute';
import {projectTurn} from './turn';

const gen = new Generations(Dex).get(9);

const P1 = participant(0, 0);

const P2 = participant(1, 0);

function spec(first: PokemonSpec, firstMove: string, second: PokemonSpec, secondMove: string): BattleSpec {
  return {
    gen,
    p1: {team: {level: 100, evs: {atk: 252, spa: 252}, ...first}, action: firstMove},
    p2: {team: {level: 100, evs: {atk: 252, spa: 252}, ...second}, action: secondMove},
  };
}

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure'};

const GARCHOMP: PokemonSpec = {species: 'Garchomp', ability: 'Sand Veil'};

const REGISTEEL: PokemonSpec = {species: 'Registeel', ability: 'Clear Body'};

const SLOWBRO: PokemonSpec = {species: 'Slowbro', ability: 'Own Tempo'};

function answering(move: string): BattleSpec {
  return {
    gen,
    p1: {
      team: [
        {...GARCHOMP, level: 100, item: 'Life Orb', hp: 20},
        {...REGISTEEL, level: 100, moves: ['Iron Head']},
      ],
      action: 'Earthquake',
    },
    p2: {
      team: {species: 'Hitmonlee', ability: 'Limber', level: 100, nature: 'Bold', evs: {hp: 252, def: 252}},
      action: move,
    },
  };
}

describe('a two-sided turn reaches the states the sim reaches, on every field it reads', () => {
  const cases: readonly {readonly what: string; readonly spec: BattleSpec}[] = [
    {what: 'two attackers at distinct speeds', spec: spec(GARCHOMP, 'Earthquake', REGISTEEL, 'Earthquake')},
    {what: 'the slower side answering a hit it survived', spec: spec(GARCHOMP, 'Earthquake', SLOWBRO, 'Surf')},
    {what: 'a move that can miss on each side', spec: spec(GARCHOMP, 'Stone Edge', SLOWBRO, 'Hydro Pump')},
    {what: 'priority putting the slower side first', spec: spec(SLOWBRO, 'Aqua Jet', GARCHOMP, 'Earthquake')},
    {what: 'recoil and a Life Orb on opposite sides', spec: spec({...GARCHOMP, item: 'Life Orb'}, 'Earthquake', SLOWBRO, 'Wave Crash')},
    {
      what: 'a Rocky Helmet answering the attacker that moved first',
      spec: spec(GARCHOMP, 'Dragon Claw', {...BLISSEY, item: 'Rocky Helmet'}, 'Splash'),
    },
    {what: 'Pressure spending an extra pp', spec: spec(GARCHOMP, 'Earthquake', {...REGISTEEL, ability: 'Pressure'}, 'Splash')},
    {
      what: 'a side whose move faints it before the other side has moved',
      spec: spec({...SLOWBRO, item: 'Life Orb', hp: 30}, 'Wave Crash', GARCHOMP, 'Earthquake'),
    },
    {
      what: 'a move aimed at a target that fainted itself first',
      spec: {
        gen,
        p1: {
          team: [
            {...GARCHOMP, level: 100, item: 'Life Orb', hp: 20},
            {...REGISTEEL, level: 100, moves: ['Iron Head']},
          ],
          action: 'Earthquake',
        },
        p2: {team: {...SLOWBRO, level: 100, evs: {spa: 252}}, action: 'Surf'},
      },
    },
    {what: 'a crash move aimed at a target that fainted itself first, which does not crash', spec: answering('High Jump Kick')},
  ];

  for (const {what, spec: scenario} of cases) {
    it(`agrees on ${what}`, () => {
      expect(turnDifference(scenario)).toBeNull();
    });
  }
});

describe('the order the turn resolves in is itself a branch', () => {
  it('splits a genuine speed tie evenly and reaches both orderings', () => {
    const tied = spec({species: 'Garchomp', ability: 'Sand Veil'}, 'Dragon Claw', {species: 'Garchomp', ability: 'Sand Veil'}, 'Dragon Claw');
    const ordered = support(projectTurn(resolve(tied)));
    expect(ordered.length).toBeGreaterThan(1);
    const total = ordered.reduce((sum, entry) => sum + Number(entry.probability.numerator) / Number(entry.probability.denominator), 0);
    expect(total).toBeCloseTo(1, 12);
  });

  it('charges a move whose target is gone its pp and nothing else, crash move or not', () => {
    const surviving = (spec: BattleSpec) =>
      support(projectTurn(resolve(spec)))
        .map(entry => entry.value.vitals.sides[1].pokemon[0]!)
        .filter(pokemon => pokemon.hp > 0);
    const crashing = surviving(answering('High Jump Kick'));
    expect(crashing.length).toBeGreaterThan(0);
    expect(crashing.every(pokemon => pokemon.pp[0] === 15)).toBe(true);
    const hps = (pokemon: readonly {readonly hp: number}[]) => [...new Set(pokemon.map(one => one.hp))].sort((a, b) => a - b);
    expect(hps(crashing)).toEqual(hps(surviving(answering('Earthquake'))));
  });

  it('lands a status move that changes nothing, and refuses one that would', () => {
    const idling = executeMove(resolve(spec(BLISSEY, 'Splash', GARCHOMP, 'Earthquake')), P1);
    expect(support(idling).map(entry => entry.value.landed)).toEqual([true]);
    expect(() => executeMove(resolve(spec(BLISSEY, 'Thunder Wave', GARCHOMP, 'Earthquake')), P1)).toThrow(/does not model/);
  });

  it('idles only on moves the dex agrees declare no effect at all', () => {
    const DECLARED = [
      'boosts',
      'status',
      'volatileStatus',
      'sideCondition',
      'slotCondition',
      'pseudoWeather',
      'terrain',
      'weather',
      'heal',
      'forceSwitch',
      'selfSwitch',
      'selfBoost',
      'selfdestruct',
      'recoil',
      'drain',
      'secondary',
      'secondaries',
      'self',
      'damage',
      'ohko',
      'stealsBoosts',
      'breaksProtect',
      'thawsTarget',
      'condition',
    ];
    const known = NO_EFFECT.filter(id => gen.moves.get(id) !== undefined);
    expect(known.length).toBeGreaterThan(0);
    for (const id of known) {
      const move = gen.moves.get(id) as unknown as {readonly [field: string]: unknown};
      const declares = DECLARED.filter(field => move[field] !== undefined);
      expect([id, declares]).toEqual([id, []]);
    }
  });

  it('refuses a move with no pp left, which the sim answers by Struggling', () => {
    const empty = spec(GARCHOMP, 'Earthquake', {...REGISTEEL, pp: [0]}, 'Iron Head');
    expect(() => projectTurn(resolve(empty))).toThrow(/has no pp left/);
  });

  it('leaves a fainted side no turn to take', () => {
    const outsped = spec(
      {species: 'Dragapult', ability: 'Infiltrator'},
      'Dragon Darts',
      {species: 'Magikarp', ability: 'Swift Swim', level: 5, evs: {}},
      'Tackle'
    );
    const battle = resolve(outsped);
    const before = vitalsAt(battle, P1).hp;
    for (const entry of support(projectTurn(battle))) {
      expect(vitalsAt(entry.value, P2).hp).toBe(0);
      expect(vitalsAt(entry.value, P1).hp).toBe(before);
    }
  });
});
