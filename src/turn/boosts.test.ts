import {gen} from '../test/dex';
import {resolve} from '../spec';
import type {BattleSpec, PokemonSpec} from '../spec';
import {support} from '../probability';
import {vitalsAt} from '../state';
import {ATTACKER, DEFENDER, turnDifference} from '../test/comparison';
import {executeMove} from './execute';
import {secondaryOf} from './secondary';

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure'};

const GARCHOMP: PokemonSpec = {species: 'Garchomp', ability: 'Sand Veil'};

const REGISTEEL: PokemonSpec = {species: 'Registeel', ability: 'Clear Body'};

const BISHARP: PokemonSpec = {species: 'Bisharp', ability: 'Defiant'};

const MILOTIC: PokemonSpec = {species: 'Milotic', ability: 'Competitive'};

const SERPERIOR: PokemonSpec = {species: 'Serperior', ability: 'Contrary'};

const SIMPLE: PokemonSpec = {species: 'Clefable', ability: 'Simple'};

const HYPER_CUTTER: PokemonSpec = {species: 'Registeel', ability: 'Hyper Cutter'};

const BIG_PECKS: PokemonSpec = {species: 'Milotic', ability: 'Big Pecks'};

const AMULET: PokemonSpec = {species: 'Hitmonlee', ability: 'Limber', item: 'Clear Amulet'};

const PRANKSTER: PokemonSpec = {species: 'Whimsicott', ability: 'Prankster'};

const SABLEYE: PokemonSpec = {species: 'Sableye', ability: 'Keen Eye'};

function spec(attacker: PokemonSpec, move: string, defender: PokemonSpec = BLISSEY, answer = 'Splash'): BattleSpec {
  return {
    gen,
    p1: {team: {level: 100, evs: {atk: 252, spa: 252}, ...attacker}, action: move},
    p2: {team: {level: 100, evs: {hp: 252}, ...defender}, action: answer},
  };
}

function onTerrain(scenario: BattleSpec): BattleSpec {
  return {...scenario, field: {terrain: 'psychicterrain'}};
}

function behindMist(scenario: BattleSpec): BattleSpec {
  return {...scenario, p2: {...scenario.p2, conditions: ['mist']}};
}

function boostsOf(scenario: BattleSpec, side: 'attacker' | 'defender'): readonly string[] {
  const place = side === 'attacker' ? ATTACKER : DEFENDER;
  const seen = new Set<string>();
  for (const entry of support(executeMove(resolve(scenario), ATTACKER))) {
    const boosts = vitalsAt(entry.value.battle, place).boosts;
    seen.add(
      Object.entries(boosts)
        .filter(([, stages]) => stages !== 0)
        .map(([stat, stages]) => `${stat}${stages > 0 ? '+' : ''}${stages}`)
        .join(',')
    );
  }
  return [...seen].sort();
}

describe('a move that moves a stat matches the sim', () => {
  const cases: readonly {readonly what: string; readonly spec: BattleSpec}[] = [
    {what: 'a status move raising its own user', spec: spec(GARCHOMP, 'Swords Dance')},
    {what: 'a status move raising several of its own stats', spec: spec(GARCHOMP, 'Dragon Dance')},
    {what: 'a status move that both raises and lowers its user', spec: spec({species: 'Cloyster', ability: 'Skill Link'}, 'Shell Smash')},
    {what: 'a status move lowering the foe', spec: spec(GARCHOMP, 'Growl')},
    {what: 'a status move lowering two of the foe stats', spec: spec(GARCHOMP, 'Tickle')},
    {what: 'a status move that can miss on its way to the foe', spec: spec(GARCHOMP, 'Screech')},
    {what: 'a raise that is already at the ceiling, which fails', spec: spec({...GARCHOMP, boosts: {atk: 6}}, 'Swords Dance')},
    {what: 'a raise that clamps at the ceiling rather than failing', spec: spec({...GARCHOMP, boosts: {atk: 5}}, 'Swords Dance')},
    {what: 'a drop that is already at the floor, which fails', spec: spec(GARCHOMP, 'Growl', {...BLISSEY, boosts: {atk: -6}})},
    {
      what: 'a mixed move where only one half can still move',
      spec: spec({species: 'Cloyster', ability: 'Skill Link', boosts: {atk: 6, spa: 6, spe: 6}}, 'Shell Smash'),
    },
    {what: 'Clear Body declining a drop from the foe', spec: spec(GARCHOMP, 'Growl', REGISTEEL)},
    {what: 'Clear Body leaving the holder its own raise', spec: spec(REGISTEEL, 'Iron Defense')},
    {what: 'Mist declining a drop from the foe', spec: behindMist(spec(GARCHOMP, 'Growl'))},
    {what: 'Defiant answering a drop with two stages of its own', spec: spec(GARCHOMP, 'Growl', BISHARP)},
    {what: 'Defiant answering each of two dropped stats separately', spec: spec(GARCHOMP, 'Tickle', BISHARP)},
    {what: 'Defiant answering a drop it is already capped against', spec: spec(GARCHOMP, 'Growl', {...BISHARP, boosts: {atk: 6}})},
    {what: 'Competitive answering a drop', spec: spec(GARCHOMP, 'Growl', MILOTIC)},
    {what: 'Defiant staying out of a drop the holder caused itself', spec: spec(BISHARP, 'Close Combat')},
    {what: 'a damaging move dropping its own stats', spec: spec({species: 'Hitmonlee', ability: 'Limber'}, 'Close Combat')},
    {what: 'a special drop on its own user', spec: spec({species: 'Latios', ability: 'Levitate'}, 'Draco Meteor')},
    {what: 'a secondary that drops the target', spec: spec(BLISSEY, 'Shadow Ball', GARCHOMP)},
    {what: 'a secondary that raises the user', spec: spec({species: 'Metagross', ability: 'Clear Body'}, 'Meteor Mash')},
    {what: 'a secondary drop the target has Clear Body against', spec: spec(BLISSEY, 'Shadow Ball', REGISTEEL)},
    {what: 'a secondary drop that wakes Defiant', spec: spec(BLISSEY, 'Shadow Ball', BISHARP)},
    {what: 'a spread move dropping its own stats in singles', spec: spec({species: 'Gholdengo', ability: 'Levitate'}, 'Make It Rain')},
    {what: 'a move that boosts its user once it is done', spec: spec({species: 'Kommo-o', ability: 'Levitate'}, 'Clanging Scales')},
    {what: 'Hyper Cutter keeping attack but not defense', spec: spec(GARCHOMP, 'Tickle', HYPER_CUTTER)},
    {what: 'Big Pecks keeping defense but not attack', spec: spec(GARCHOMP, 'Tickle', BIG_PECKS)},
    {what: 'Keen Eye declining an accuracy drop', spec: spec(GARCHOMP, 'Sand Attack', {species: 'Corviknight', ability: 'Keen Eye'})},
    {what: 'Clear Amulet declining a drop from the foe', spec: spec(GARCHOMP, 'Growl', AMULET)},
    {what: 'Clear Amulet leaving the holder its own drop', spec: spec({...AMULET, item: 'Clear Amulet'}, 'Close Combat')},
    {what: 'Clear Amulet declining a secondary drop', spec: spec(BLISSEY, 'Shadow Ball', AMULET)},
    {what: 'Contrary turning a drop from the foe into a raise', spec: spec(GARCHOMP, 'Growl', SERPERIOR)},
    {what: 'Contrary turning its own raise into a drop', spec: spec(SERPERIOR, 'Swords Dance')},
    {what: 'Contrary turning its own recoil drop into a raise', spec: spec(SERPERIOR, 'Leaf Storm')},
    {what: 'Contrary against a drop capped at the ceiling', spec: spec(GARCHOMP, 'Growl', {...SERPERIOR, boosts: {atk: 6}})},
    {what: 'Contrary behind Mist, which lets the raise through', spec: behindMist(spec(GARCHOMP, 'Growl', SERPERIOR))},
    {what: 'Simple doubling its own raise', spec: spec(SIMPLE, 'Swords Dance')},
    {what: 'Simple doubling a raise past the ceiling', spec: spec({...SIMPLE, boosts: {atk: 3}}, 'Swords Dance')},
    {what: 'Simple doubling a drop from the foe', spec: spec(GARCHOMP, 'Growl', SIMPLE)},
    {what: 'Simple doubling a secondary drop', spec: spec(BLISSEY, 'Shadow Ball', SIMPLE)},
    {what: 'Prankster dropping a foe that is not Dark', spec: spec(PRANKSTER, 'Growl')},
    {what: 'Prankster turned away by a Dark foe', spec: spec(PRANKSTER, 'Growl', SABLEYE)},
    {what: 'Prankster turned away before a move that can miss', spec: spec(PRANKSTER, 'Screech', SABLEYE)},
    {what: 'Prankster raising a Dark user, which is not turned away', spec: spec({...SABLEYE, ability: 'Prankster'}, 'Swords Dance')},
    {what: 'a Dark foe without Prankster behind it', spec: spec(GARCHOMP, 'Growl', SABLEYE)},
    {what: 'Psychic Terrain stopping a Prankster drop at a grounded foe', spec: onTerrain(spec(PRANKSTER, 'Growl'))},
    {what: 'Psychic Terrain letting a Prankster drop reach an airborne foe', spec: onTerrain(spec(PRANKSTER, 'Growl', {species: 'Corviknight', ability: 'Pressure'}))},
    {what: 'Psychic Terrain leaving a Prankster raise on its user alone', spec: onTerrain(spec(PRANKSTER, 'Swords Dance'))},
    {what: 'Psychic Terrain leaving an ordinary drop alone', spec: onTerrain(spec(GARCHOMP, 'Growl'))},
    {what: 'Psychic Terrain stopping a priority hit', spec: onTerrain(spec(GARCHOMP, 'Quick Attack'))},
    {what: 'Psychic Terrain letting a priority hit reach an airborne foe', spec: onTerrain(spec(GARCHOMP, 'Quick Attack', {species: 'Corviknight', ability: 'Pressure'}))},
  ];

  for (const {what, spec: scenario} of cases) {
    it(`agrees on ${what}`, () => {
      expect(turnDifference(scenario)).toBeNull();
    });
  }
});

describe('what the boost step does is visible in the states it reaches', () => {
  it('raises the user by the stages the dex declares', () => {
    expect(boostsOf(spec(GARCHOMP, 'Swords Dance'), 'attacker')).toEqual(['atk+2']);
  });

  it('clamps at six rather than overshooting', () => {
    expect(boostsOf(spec({...GARCHOMP, boosts: {atk: 5}}, 'Swords Dance'), 'attacker')).toEqual(['atk+6']);
  });

  it('leaves a capped stat alone and reports the move as failed', () => {
    const scenario = spec({...GARCHOMP, boosts: {atk: 6}}, 'Swords Dance');
    expect(boostsOf(scenario, 'attacker')).toEqual(['atk+6']);
    expect(support(executeMove(resolve(scenario), ATTACKER)).every(entry => !entry.value.landed)).toBe(true);
  });

  it('still lands when one half of a mixed table can move', () => {
    const scenario = spec({species: 'Cloyster', ability: 'Skill Link', boosts: {atk: 6, spa: 6, spe: 6}}, 'Shell Smash');
    expect(support(executeMove(resolve(scenario), ATTACKER)).every(entry => entry.value.landed)).toBe(true);
  });

  it('answers two dropped stats with two separate Defiant raises', () => {
    expect(boostsOf(spec(GARCHOMP, 'Tickle', BISHARP), 'defender')).toEqual(['atk+3,def-1']);
  });

  it('branches a secondary drop between the target that took it and the one that did not', () => {
    expect(boostsOf(spec(BLISSEY, 'Shadow Ball', GARCHOMP), 'defender')).toEqual(['', 'spd-1']);
  });

  it('inverts a drop from the foe under Contrary', () => {
    expect(boostsOf(spec(GARCHOMP, 'Growl', SERPERIOR), 'defender')).toEqual(['atk+1']);
  });

  it('doubles a raise under Simple and still clamps at six', () => {
    expect(boostsOf(spec(SIMPLE, 'Swords Dance'), 'attacker')).toEqual(['atk+4']);
    expect(boostsOf(spec({...SIMPLE, boosts: {atk: 3}}, 'Swords Dance'), 'attacker')).toEqual(['atk+6']);
  });

  it('turns a Prankster move away from a Dark foe before accuracy is rolled', () => {
    const outcomes = support(executeMove(resolve(spec(PRANKSTER, 'Screech', SABLEYE)), ATTACKER));
    expect(outcomes).toHaveLength(1);
    expect(outcomes[0]!.value.landed).toBe(false);
  });

  it('declines only the stat a single-stat guard names', () => {
    expect(boostsOf(spec(GARCHOMP, 'Tickle', HYPER_CUTTER), 'defender')).toEqual(['def-1']);
  });

  it('boosts a multi-hit user once the whole move is done, not once per hit', () => {
    expect(boostsOf(spec({species: 'Dragapult', ability: 'Clear Body'}, 'Scale Shot'), 'attacker')).toEqual(['', 'def-1,spe+1']);
  });
});

describe('a boost this cannot answer for is refused rather than dropped', () => {
  const used = (attacker: PokemonSpec, move: string, defender: PokemonSpec) => () => executeMove(resolve(spec(attacker, move, defender)), ATTACKER);

  it('refuses a drop aimed through a Substitute', () => {
    expect(used(GARCHOMP, 'Growl', {...BLISSEY, volatiles: ['substitute']})).toThrow(/"substitute" has not been reviewed for hit/);
  });

  it('refuses a drop aimed at an ability it has not reviewed for boosts', () => {
    expect(used(GARCHOMP, 'Growl', {species: 'Slowbro', ability: 'Own Tempo'})).toThrow(/has not been reviewed for boost/);
  });

  it('refuses a drop aimed at an ability it has never been shown', () => {
    expect(used(GARCHOMP, 'Growl', {species: 'Corviknight', ability: 'Mirror Armor'})).toThrow(/not supported/);
  });

  it('refuses a status move that boosts and sets something else at once', () => {
    expect(used(GARCHOMP, 'Charge', BLISSEY)).toThrow(/also sets "volatileStatus"/);
  });

  it('refuses a boost move that aims where singles gives it nothing', () => {
    expect(used(GARCHOMP, 'Coaching', BLISSEY)).toThrow(/aims at an ally/);
  });

  it('refuses a self boost the move only takes some of the time', () => {
    expect(used({species: 'Diancie', ability: 'Clear Body'}, 'Diamond Storm', BLISSEY)).toThrow(/applies "chance" to its user/);
  });

  it('refuses a secondary the data layer strips rather than reading it as chanceless', () => {
    expect(() => secondaryOf(gen.moves.get('stoneaxe')!)).toThrow(/the data layer strips/);
  });
});
