import type {BattleSpec, PokemonSpec} from '../spec';
import {resolve} from '../spec';
import {projectTurn} from '../turn';
import {turnDifference} from './comparison';
import {gen} from './dex';

const TIMEOUT = 300_000;

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure'};

const SNORLAX: PokemonSpec = {species: 'Snorlax', ability: 'Thick Fat'};

const GORILLA: PokemonSpec = {species: 'Garchomp', ability: 'Gorilla Tactics', moves: ['Earthquake', 'Dragon Claw']};

const REGIGIGAS: PokemonSpec = {species: 'Regigigas', ability: 'Slow Start', moves: ['Tackle']};

const KINGAMBIT: PokemonSpec = {species: 'Kingambit', ability: 'Supreme Overlord', moves: ['Iron Head']};

const BOND: PokemonSpec = {species: 'Greninja-Bond', ability: 'Battle Bond', moves: ['Surf']};

function singles(p1: PokemonSpec, p1Action: string, p2: PokemonSpec, p2Action = 'Splash'): BattleSpec {
  return {gen, p1: {team: p1, action: p1Action}, p2: {team: p2, action: p2Action}};
}

function benched(spec: BattleSpec): BattleSpec {
  const lead = spec.p2.team;
  return {...spec, p2: {...spec.p2, team: [...(Array.isArray(lead) ? lead : [lead]), {...SNORLAX, moves: ['Tackle']}]}};
}

function later(spec: BattleSpec): BattleSpec {
  return {...spec, turn: 8};
}

const CASES: {readonly [name: string]: BattleSpec} = {
  'gorilla tactics locks onto its first move and powers it': singles(GORILLA, 'Earthquake', SNORLAX),
  'gorilla tactics already locked keeps its move': singles({...GORILLA, abilityState: {choiceLock: 'earthquake'}}, 'Earthquake', SNORLAX),
  'gorilla tactics stopped by paralysis stays unlocked': singles({...GORILLA, status: 'par'}, 'Earthquake', SNORLAX),
  'gorilla tactics with a choice band carries both': singles({...GORILLA, item: 'Choice Band'}, 'Dragon Claw', SNORLAX),
  'gorilla tactics unlocks as its holder faints': singles({...GORILLA, hp: 1}, 'Earthquake', {...SNORLAX, moves: ['Tackle']}, 'Tackle'),
  'gastro acid unlocks gorilla tactics': singles(
    {...GORILLA, abilityState: {choiceLock: 'earthquake'}},
    'Earthquake',
    {...SNORLAX, moves: ['Gastro Acid']},
    'Gastro Acid'
  ),
  'slow start halves attack and speed': singles(REGIGIGAS, 'Tackle', {...BLISSEY, moves: ['Tackle']}, 'Tackle'),
  'slow start counts down': later(singles({...REGIGIGAS, activeTurns: 2}, 'Tackle', SNORLAX)),
  'slow start ends on its last count': later(singles({...REGIGIGAS, activeTurns: 5, abilityState: {counter: 1}}, 'Tackle', SNORLAX)),
  'slow start ended hits at full strength': later(singles({...REGIGIGAS, activeTurns: 6, abilityState: {}}, 'Tackle', {...BLISSEY, moves: ['Tackle']}, 'Tackle')),
  'supreme overlord powers up for its fallen': singles({...KINGAMBIT, abilityState: {fallen: 3}}, 'Iron Head', BLISSEY),
  'supreme overlord with no one fallen hits as usual': singles(KINGAMBIT, 'Iron Head', BLISSEY),
  'battle bond rises on a knockout': benched(singles(BOND, 'Surf', {...BLISSEY, hp: 1})),
  'battle bond rises only once': benched(singles({...BOND, abilityState: {bondTriggered: true}}, 'Surf', {...BLISSEY, hp: 1})),
  'battle bond on a plain greninja does nothing': benched(singles({...BOND, species: 'Greninja'}, 'Surf', {...BLISSEY, hp: 1})),
};

describe('abilities that keep state of their own answer the way the sim does', () => {
  for (const [name, spec] of Object.entries(CASES)) it(name, () => expect(turnDifference(spec)).toBeNull(), TIMEOUT);
});

describe('abilities that keep state of their own refuse what they cannot follow', () => {
  it('refuses choosing another move while gorilla tactics is locked', () => {
    expect(() => projectTurn(resolve(singles({...GORILLA, abilityState: {choiceLock: 'earthquake'}}, 'Dragon Claw', SNORLAX)))).toThrow(
      /could not have chosen "Dragon Claw"/
    );
  });

  it('refuses a key the ability does not keep', () => {
    expect(() => resolve(singles({...GORILLA, abilityState: {counter: 2}}, 'Earthquake', SNORLAX))).toThrow(/keeps no "counter"/);
  });

  it('refuses skill swap moving a slow start', () => {
    expect(() => projectTurn(resolve(singles({...BLISSEY, moves: ['Skill Swap']}, 'Skill Swap', REGIGIGAS, 'Tackle')))).toThrow(/keeps state of its own/);
  });
});
