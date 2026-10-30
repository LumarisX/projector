import {support} from '../probability';
import type {ResolvedBattle} from '../state';
import {participant, vitalsAt} from '../state';
import {projectTurn} from '../turn';
import {CHAMPIONS_MOD, championsGen as gen} from '../test/champions';
import {turnDifference} from '../test/comparison';
import {nextTurn, ppLeft} from './next';
import {resolve} from './resolve';
import type {BattleSpec, PokemonSpec, TurnSpec} from './types';

const TIMEOUT = 300_000;

const P1 = participant(0, 0);

const P2 = participant(1, 0);

const GARCHOMP: PokemonSpec = {species: 'Garchomp', ability: 'Rough Skin', evs: {atk: 32, spe: 32}, nature: 'Jolly', moves: ['Dragon Claw', 'Earthquake']};

const SNORLAX: PokemonSpec = {species: 'Snorlax', ability: 'Thick Fat', item: 'Leftovers', evs: {hp: 32, def: 32}, nature: 'Bold', moves: ['Calm Mind', 'Body Slam']};

const STARAPTOR: PokemonSpec = {species: 'Staraptor', ability: 'Reckless', item: 'Staraptite', moves: ['Close Combat', 'Brave Bird']};

const OPENING: BattleSpec = {gen, p1: {team: GARCHOMP, action: 'Dragon Claw'}, p2: {team: SNORLAX, action: 'Calm Mind'}};

const SECOND: TurnSpec = {p1: 'Earthquake', p2: 'Body Slam'};

function opening(): readonly ResolvedBattle[] {
  return support(projectTurn(resolve(OPENING))).map(entry => entry.value);
}

function respecced(state: ResolvedBattle): BattleSpec {
  const garchomp = vitalsAt(state, P1);
  const snorlax = vitalsAt(state, P2);
  return {
    gen,
    turn: state.vitals.turn,
    p1: {team: {...GARCHOMP, hp: garchomp.hp, boosts: garchomp.boosts, pp: garchomp.pp}, action: SECOND.p1},
    p2: {team: {...SNORLAX, hp: snorlax.hp, boosts: snorlax.boosts, pp: snorlax.pp}, action: SECOND.p2},
  };
}

function shape(state: ResolvedBattle): string {
  return JSON.stringify(
    support(projectTurn(nextTurn(state, SECOND))).map(entry => [entry.key, `${entry.probability.numerator}/${entry.probability.denominator}`])
  );
}

describe('the next turn of a projected battle', () => {
  it('projects exactly as a battle respecced into the same state does', () => {
    for (const state of opening()) {
      const respec = support(projectTurn(resolve(respecced(state)))).map(entry => [entry.key, `${entry.probability.numerator}/${entry.probability.denominator}`]);
      expect(shape(state)).toBe(JSON.stringify(respec));
    }
  });

  it(
    'matches the sim from the state the first turn left behind',
    () => {
      const [likeliest] = opening();
      if (likeliest === undefined) throw new Error('the opening turn has no outcomes');
      expect(turnDifference(respecced(likeliest), CHAMPIONS_MOD)).toBeNull();
    },
    TIMEOUT
  );

  it('carries pp from one turn into the next', () => {
    const [state] = opening();
    if (state === undefined) throw new Error('the opening turn has no outcomes');
    const max = ppLeft(resolve(OPENING), P1, 'Dragon Claw');
    expect(ppLeft(state, P1, 'Dragon Claw')).toBe(max - 1);
    const [after] = support(projectTurn(nextTurn(state, {p1: 'Dragon Claw', p2: 'Calm Mind'})));
    expect(ppLeft(after!.value, P1, 'Dragon Claw')).toBe(max - 2);
    expect(ppLeft(after!.value, P1, 'Earthquake')).toBe(ppLeft(resolve(OPENING), P1, 'Earthquake'));
  });

  it('carries a mega evolution, and refuses a second one from the same side', () => {
    const evolving: BattleSpec = {gen, p1: {team: STARAPTOR, action: {move: 'Close Combat', mega: true}}, p2: {team: SNORLAX, action: 'Calm Mind'}};
    const [state] = support(projectTurn(resolve(evolving)));
    expect(vitalsAt(state!.value, P1).megaEvolved).toBe(true);
    expect(() => nextTurn(state!.value, {p1: {move: 'Close Combat', mega: true}, p2: 'Calm Mind'})).toThrow(/already mega evolved/);
  });

  it('refuses a move with no pp left when it is chosen, before anything moves', () => {
    const empty: BattleSpec = {...OPENING, p1: {team: {...GARCHOMP, pp: [0, 12]}, action: 'Dragon Claw'}};
    expect(() => projectTurn(resolve(empty))).toThrow(/no pp left, so it could not have been chosen/);
  });

  it('refuses to go on once a Pokemon has fainted and waits on a replacement', () => {
    const fainting: BattleSpec = {...OPENING, p2: {team: {...SNORLAX, hp: 1}, action: 'Calm Mind'}};
    const [state] = support(projectTurn(resolve(fainting)));
    expect(vitalsAt(state!.value, P2).hp).toBe(0);
    expect(() => nextTurn(state!.value, SECOND)).toThrow(/waiting on a replacement/);
  });

  it('refuses a move the Pokemon does not have', () => {
    const [state] = opening();
    expect(() => nextTurn(state!, {p1: 'Outrage', p2: 'Calm Mind'})).toThrow(/has no move "Outrage"/);
  });
});
