import {resolve, type BattleSpec} from '../spec';
import {buildAt, participant} from '../state';
import {championsGen} from '../test/champions';
import {gen, generations} from '../test/dex';
import {GENERATIONS, inferredLayers, mechanicsOf} from './layers';

const LEAD = participant(0, 0);

function battleOf(spec: Partial<BattleSpec> & Pick<BattleSpec, 'gen'>): BattleSpec {
  return {
    p1: {team: {species: 'Garchomp', nature: 'Adamant', evs: {atk: 32}, moves: ['Dragon Claw']}, action: 'Dragon Claw'},
    p2: {team: {species: 'Snorlax', moves: ['Calm Mind']}, action: 'Calm Mind'},
    ...spec,
  };
}

describe('a ruleset is a stack of layers the battle carries', () => {
  it('infers the generation layer, and Champions from the dex mod', () => {
    expect(inferredLayers(gen)).toEqual(['gen9']);
    expect(inferredLayers(championsGen)).toEqual(['gen9', 'champions']);
    expect(inferredLayers(generations().get(7))).toEqual(['gen7']);
  });

  it('refuses a generation with no layer built yet', () => {
    expect(() => inferredLayers(generations().get(8))).toThrow(/no mechanics layer is built for generation 8/);
    expect(() => mechanicsOf(['champions'])).toThrow(/starts from a generation layer/);
    expect(() => mechanicsOf(['gen9', 'nosuchlayer'])).toThrow(/no mechanics layer "nosuchlayer"/);
  });

  it('lets a later layer override an earlier one field by field', () => {
    const champions = mechanicsOf(['gen9', 'champions']).knobs;
    expect([champions.fullParalysis, champions.level, champions.dynamicSpeed]).toEqual([[1, 8], 50, GENERATIONS['gen9']!.dynamicSpeed]);
  });

  it('plays Champions on a plain gen 9 dex when the spec names the layer, with no engine change', () => {
    const named = resolve(battleOf({gen, mechanics: ['gen9', 'champions']}));
    expect(named.build.mechanics.layers).toEqual(['gen9', 'champions']);
    expect(buildAt(named, LEAD).level).toBe(50);
    expect(buildAt(named, LEAD).stats.atk).toBe(Math.floor((130 + 32 + 20) * 1.1));
  });

  it('reads stat points through the stat system, as the server does', () => {
    const points = resolve(battleOf({gen: championsGen}));
    expect(buildAt(points, LEAD).stats.atk).toBe(Math.floor((130 + 32 + 20) * 1.1));
    const effort = resolve(battleOf({gen: championsGen, statSystem: 'evs'}));
    expect(buildAt(effort, LEAD).stats.atk).not.toBe(buildAt(points, LEAD).stats.atk);
  });
});
