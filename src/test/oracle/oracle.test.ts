import {Generations} from '@pkmn/data';
import {Dex} from '@pkmn/dex';
import {oracleScenario} from './adapt';
import {buildBattle, type OracleScenario} from './scenario';
import {ONE, enumerateTurn, equals, runTurn, totalProbability, type TurnRun} from './run';
import {snapshotKey} from './snapshot';
import {resolve} from '../../spec';

const gen = new Generations(Dex).get(9);

const oneAttack: OracleScenario = oracleScenario(
  resolve({
    gen,
    p1: {team: {species: 'Dragapult'}, action: 'Tackle'},
    p2: {team: {species: 'Blissey'}, action: 'Splash'},
  })
);

function targetHp(run: TurnRun): number {
  const pokemon = run.snapshot.sides[1]?.pokemon[0];
  if (!pokemon) throw new Error('scenario has no target');
  return pokemon.hp;
}

describe('scenario setup', () => {
  it('reaches a move request with both actives on the field', () => {
    const battle = buildBattle(oneAttack);
    expect(battle.requestState).toBe('move');
    expect(battle.p1.active[0]?.species.name).toBe('Dragapult');
    expect(battle.p2.active[0]?.species.name).toBe('Blissey');
  });

  it('reads applied state back rather than trusting the write', () => {
    const battle = buildBattle({
      ...oneAttack,
      p2: {team: oneAttack.p2.team, state: {hp: 300, status: {id: 'brn'}, boosts: {def: -1}}},
    });
    const pokemon = battle.p2.active[0];
    expect(pokemon?.hp).toBe(300);
    expect(pokemon?.status).toBe('brn');
    expect(pokemon?.boosts.def).toBe(-1);
  });

  it('refuses a status this generation does not have rather than setting it anyway', () => {
    expect(() => buildBattle({...oneAttack, p2: {team: oneAttack.p2.team, state: {status: {id: 'notastatus'}}}})).toThrow(/not a condition/);
  });
});

describe('one turn under a script', () => {
  it('is deterministic for a given path', () => {
    const a = runTurn(oneAttack, [0, 1, 5]);
    const b = runTurn(oneAttack, [0, 1, 5]);
    expect(snapshotKey(a.snapshot)).toBe(snapshotKey(b.snapshot));
  });

  it('consumes accuracy, crit and the damage roll for a plain damaging move', () => {
    expect(runTurn(oneAttack).decisions.map(decision => decision.point)).toEqual([
      {kind: 'chance', numerator: 100, denominator: 100},
      {kind: 'chance', numerator: 1, denominator: 24},
      {kind: 'range', from: 0, to: 16},
    ]);
  });

  it('leaves a certain accuracy check unbranched', () => {
    expect(runTurn(oneAttack).decisions[0]?.options).toBe(1);
  });

  it('derives a path weight from the arguments the sim passed', () => {
    expect(runTurn(oneAttack, [0, 0, 0]).weight).toEqual({numerator: 1n, denominator: 384n});
  });

  it('reaches a different damage roll on a different path', () => {
    expect(targetHp(runTurn(oneAttack, [0, 1, 0]))).toBeLessThan(targetHp(runTurn(oneAttack, [0, 1, 15])));
  });

  it('raises when the script names decisions the turn never reached', () => {
    expect(() => runTurn(oneAttack, [0, 1, 0, 0])).toThrow(/never reached/);
  });
});

describe('exhaustive enumeration', () => {
  const distribution = enumerateTurn(oneAttack);

  it('walks every branch the sim asked for', () => {
    expect(distribution.leaves).toBe(32);
  });

  it('sums to exactly one', () => {
    expect(equals(totalProbability(distribution), ONE)).toBe(true);
  });

  it('advances the turn without ending the battle', () => {
    for (const outcome of distribution.outcomes) {
      expect(outcome.snapshot.turn).toBe(2);
      expect(outcome.snapshot.ended).toBe(false);
    }
  });

  it('keeps branches that reach different states apart', () => {
    expect(distribution.outcomes).toHaveLength(32);
  });
});

describe('a hit that always kills', () => {
  const distribution = enumerateTurn(
    oracleScenario(
      resolve({
        gen,
        p1: {team: {species: 'Dragapult'}, action: 'Tackle'},
        p2: {team: {species: 'Blissey', hp: 1}, action: 'Splash'},
      })
    )
  );

  it('collapses every roll and the crit into one outcome at probability one', () => {
    expect(distribution.leaves).toBe(32);
    expect(distribution.outcomes).toHaveLength(1);
    expect(distribution.outcomes[0]?.paths).toBe(32);
    expect(equals(totalProbability(distribution), ONE)).toBe(true);
  });

  it('reaches a fainted target', () => {
    expect(distribution.outcomes[0]?.snapshot.sides[1]?.pokemon[0]?.fainted).toBe(true);
  });
});
