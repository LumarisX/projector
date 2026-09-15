import {Generations} from '@pkmn/data';
import {Dex} from '@pkmn/dex';
import {CONTROL_MOD, CONTROL_SPECIES, controlGen} from './control';
import {attackerHps, snapshotOf, turnDifference} from './comparison';
import {buildBattle, oracleScenario, runTurn, snapshotBattle} from './oracle';
import {resolve} from '../spec';
import type {BattleSpec, PokemonSpec} from '../spec';

const gen = controlGen;

const stock = new Generations(Dex).get(9);

function dummy(spec: Partial<PokemonSpec> = {}): PokemonSpec {
  return {species: CONTROL_SPECIES, ...spec};
}

function mirror(p1move: string, p2move: string): BattleSpec {
  return {gen, p1: {team: dummy(), action: p1move}, p2: {team: dummy(), action: p2move}};
}

describe('the control dummy is one species both dexes agree on', () => {
  const species = gen.species.get(CONTROL_SPECIES);

  it('reaches @pkmn/data with the stat line it was declared with', () => {
    expect(species).toBeDefined();
    expect(species?.types).toEqual(['Normal']);
    expect(species?.baseStats).toEqual({hp: 255, atk: 100, def: 100, spa: 100, spd: 100, spe: 100});
    expect(species?.abilities[0]).toBe('No Ability');
    expect(species?.gender).toBe('N');
  });

  it('computes the stats the sim computes', () => {
    const battle = resolve(mirror('Splash', 'Splash'));
    const build = battle.build.sides[0].team[0]!;
    expect(build.stats).toEqual({hp: 651, atk: 236, def: 236, spa: 236, spd: 236, spe: 236});

    const sim = buildBattle(oracleScenario(battle, CONTROL_MOD)).p1.active[0]!;
    expect(sim.maxhp).toBe(build.stats.hp);
    expect(sim.storedStats).toEqual({atk: 236, def: 236, spa: 236, spd: 236, spe: 236});
    expect(sim.ability).toBe('noability');
    expect(sim.types).toEqual(['Normal']);
  });

  it('resolves to the battle the sim builds from the same spec', () => {
    const battle = resolve(mirror('Tackle', 'Splash'));
    expect(snapshotOf(battle)).toEqual(snapshotBattle(buildBattle(oracleScenario(battle, CONTROL_MOD))));
  });

  it('leaves every real species alone', () => {
    expect(Array.from(gen.species).length).toBe(Array.from(stock.species).length + 1);
    for (const name of ['Pikachu', 'Blissey', 'Terapagos', 'Dragapult']) {
      expect(gen.species.get(name)?.baseStats).toEqual(stock.species.get(name)?.baseStats);
      expect(gen.species.get(name)?.types).toEqual(stock.species.get(name)?.types);
    }
    expect(gen.moves.get('tackle')?.basePower).toBe(40);
    expect(gen.items.get('leftovers')?.name).toBe('Leftovers');
  });
});

describe('the control dummy holds every multiplier it can at one', () => {
  it('carries no ability into the turn', () => {
    const run = runTurn(oracleScenario(resolve(mirror('Tackle', 'Splash')), CONTROL_MOD));
    expect(run.protocol.some(line => line.startsWith('|-ability|'))).toBe(false);
  });

  it('runs through the turn machinery without refusing its own ability', () => {
    const outcomes = attackerHps({
      gen,
      p1: {team: dummy(), action: 'Tackle'},
      p2: {team: dummy(), action: 'Splash'},
    });
    expect(outcomes).toEqual([651]);
  });

  it('projects a turn the sim agrees with branch for branch', () => {
    const spec: BattleSpec = {
      gen,
      p1: {team: {species: 'Dragapult'}, action: 'Tackle'},
      p2: {team: dummy(), action: 'Splash'},
    };
    expect(turnDifference(spec, CONTROL_MOD)).toBeNull();
  });

  it('survives the hardest single hit in the game', () => {
    const spec: BattleSpec = {
      gen,
      p1: {team: dummy({moves: ['Explosion']}), action: 'Explosion'},
      p2: {team: dummy(), action: 'Splash'},
    };
    const run = runTurn(oracleScenario(resolve(spec), CONTROL_MOD));
    const target = run.snapshot.sides[1]?.pokemon[0];
    expect(target?.fainted).toBe(false);
    expect(target?.hp).toBeGreaterThan(0);
  });
});
