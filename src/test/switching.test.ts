import type {BattleSpec, ConditionSpec, PokemonSpec} from '../spec';
import {resolve} from '../spec';
import {projectTurn} from '../turn';
import {turnDifference} from './comparison';
import {oracleScenario, runTurn} from './oracle';
import {gen, pastGen} from './dex';

const TIMEOUT = 300_000;

const GARCHOMP: PokemonSpec = {species: 'Garchomp', ability: 'Rough Skin', moves: ['Tackle', 'Splash']};

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Serene Grace', moves: ['Splash']};

const SNORLAX: PokemonSpec = {species: 'Snorlax', ability: 'Thick Fat', moves: ['Tackle', 'Splash']};

function switchingInto(outgoing: PokemonSpec, incoming: PokemonSpec, foeMove = 'Tackle', conditions?: readonly ConditionSpec[]): BattleSpec {
  const p1 = {team: [outgoing, incoming], action: {switch: 1}};
  return {gen, p1: conditions === undefined ? p1 : {...p1, conditions}, p2: {team: SNORLAX, action: foeMove}};
}

describe('a switch matches the sim, whole turn', () => {
  const cases: {readonly [what: string]: BattleSpec} = {
    'a switch into a hit': switchingInto(GARCHOMP, BLISSEY),
    'a switch that leaves its boosts and volatiles behind': switchingInto({...GARCHOMP, boosts: {atk: 2, spe: -1}, volatiles: ['focusenergy']}, BLISSEY, 'Splash'),
    'Regenerator healing a third as it leaves': switchingInto({species: 'Toxapex', ability: 'Regenerator', moves: ['Splash'], hp: 100}, BLISSEY),
    'Natural Cure curing a burn as it leaves': switchingInto({...BLISSEY, ability: 'Natural Cure', status: 'brn'}, GARCHOMP),
    'Zero to Hero turning Palafin into its Hero forme as it leaves': switchingInto({species: 'Palafin', ability: 'Zero to Hero', moves: ['Splash']}, BLISSEY),
    'Intimidate on the way in, before the foe moves': switchingInto(BLISSEY, {species: 'Gyarados', ability: 'Intimidate', moves: ['Splash']}),
    'Stealth Rock on a Pokemon four times weak to it': switchingInto(BLISSEY, {species: 'Volcarona', ability: 'Flame Body', moves: ['Splash']}, 'Splash', ['stealthrock']),
    'Stealth Rock on a Pokemon that resists it': switchingInto(BLISSEY, GARCHOMP, 'Splash', ['stealthrock']),
    'Heavy-Duty Boots against Stealth Rock': switchingInto(BLISSEY, {...GARCHOMP, item: 'Heavy-Duty Boots'}, 'Splash', ['stealthrock']),
    'Magic Guard against Stealth Rock': switchingInto(BLISSEY, {species: 'Clefable', ability: 'Magic Guard', moves: ['Splash']}, 'Splash', ['stealthrock']),
    'three layers of Spikes': switchingInto(BLISSEY, GARCHOMP, 'Splash', [{id: 'spikes', state: {layers: 3}}]),
    'Spikes against a Flying type': switchingInto(BLISSEY, {species: 'Corviknight', ability: 'Pressure', moves: ['Splash']}, 'Splash', [{id: 'spikes', state: {layers: 1}}]),
    'Spikes against Levitate': switchingInto(BLISSEY, {species: 'Bronzong', ability: 'Levitate', moves: ['Splash']}, 'Splash', [{id: 'spikes', state: {layers: 2}}]),
    'one layer of Toxic Spikes poisoning': switchingInto(GARCHOMP, BLISSEY, 'Splash', [{id: 'toxicspikes', state: {layers: 1}}]),
    'two layers of Toxic Spikes badly poisoning': switchingInto(GARCHOMP, BLISSEY, 'Splash', [{id: 'toxicspikes', state: {layers: 2}}]),
    'a Poison type absorbing Toxic Spikes': switchingInto(BLISSEY, {species: 'Toxapex', ability: 'Limber', moves: ['Splash']}, 'Splash', [{id: 'toxicspikes', state: {layers: 2}}]),
    'a Steel type untouched by Toxic Spikes': switchingInto(BLISSEY, {species: 'Metagross', ability: 'Clear Body', moves: ['Splash']}, 'Splash', [{id: 'toxicspikes', state: {layers: 1}}]),
    'Safeguard stopping Toxic Spikes': switchingInto(GARCHOMP, BLISSEY, 'Splash', [{id: 'toxicspikes', state: {layers: 1}}, 'safeguard']),
    'Sticky Web provoking Defiant': switchingInto(BLISSEY, {species: 'Kingambit', ability: 'Defiant', moves: ['Splash']}, 'Splash', ['stickyweb']),
    'Sticky Web against Clear Body': switchingInto(BLISSEY, {species: 'Metagross', ability: 'Clear Body', moves: ['Splash']}, 'Splash', ['stickyweb']),
    'Stealth Rock and Spikes together': switchingInto(BLISSEY, GARCHOMP, 'Tackle', ['stealthrock', {id: 'spikes', state: {layers: 1}}]),
    'a switch-in fainting to Stealth Rock, so its ability never starts': switchingInto(
      BLISSEY,
      {species: 'Gyarados', ability: 'Intimidate', moves: ['Splash'], hp: 20},
      'Tackle',
      ['stealthrock']
    ),
    'a badly poisoned Pokemon counting its poison again from the start as it comes in': switchingInto(
      GARCHOMP,
      {...BLISSEY, status: {id: 'tox', state: {stage: 3}}},
      'Splash'
    ),
    'Regenerator healing no further than full': switchingInto({species: 'Toxapex', ability: 'Regenerator', moves: ['Splash'], hp: 200}, BLISSEY),
    'a Pokemon already burned coming in on Toxic Spikes': switchingInto(GARCHOMP, {...BLISSEY, status: 'brn', hp: 400}, 'Splash', [{id: 'toxicspikes', state: {layers: 1}}]),
    'Neutralizing Gas leaving, which wakes the foe': {
      gen,
      p1: {team: [{species: 'Weezing', ability: 'Neutralizing Gas', moves: ['Splash']}, BLISSEY], action: {switch: 1}},
      p2: {team: {species: 'Gyarados', ability: 'Intimidate', moves: ['Tackle']}, action: 'Tackle'},
    },
    'both sides switching, the faster first': {
      gen,
      p1: {team: [GARCHOMP, {species: 'Gyarados', ability: 'Intimidate', moves: ['Splash']}], action: {switch: 1}},
      p2: {team: [SNORLAX, {species: 'Salamence', ability: 'Intimidate', moves: ['Splash']}], action: {switch: 1}},
    },
    'both sides switching at the same speed': {
      gen,
      p1: {team: [GARCHOMP, {species: 'Gyarados', ability: 'Intimidate', moves: ['Splash']}], action: {switch: 1}},
      p2: {team: [{...GARCHOMP, ability: 'Sand Veil'}, {species: 'Salamence', ability: 'Intimidate', moves: ['Splash']}], action: {switch: 1}},
    },
    'a primal weather ending as its holder leaves': {
      gen,
      p1: {team: [{species: 'Groudon', ability: 'Desolate Land', moves: ['Splash']}, BLISSEY], action: {switch: 1}},
      p2: {team: SNORLAX, action: 'Splash'},
      field: {weather: 'desolateland'},
    },
    'Air Lock leaving, so the rain counts again': {
      gen,
      p1: {team: [{species: 'Rayquaza', ability: 'Air Lock', moves: ['Splash']}, BLISSEY], action: {switch: 1}},
      p2: {team: {species: 'Kingdra', ability: 'Swift Swim', moves: ['Splash']}, action: 'Splash'},
      field: {weather: 'raindance'},
    },
    'Drought setting the sun on the way in': switchingInto(BLISSEY, {species: 'Torkoal', ability: 'Drought', moves: ['Splash']}, 'Tackle'),
    'Download reading the foe on the way in': switchingInto(BLISSEY, {species: 'Porygon-Z', ability: 'Download', moves: ['Splash']}, 'Splash'),
    'Trace copying the foe on the way in': switchingInto(BLISSEY, {species: 'Gardevoir', ability: 'Trace', moves: ['Splash']}, 'Splash'),
    'Booster Energy waking Protosynthesis on the way in': switchingInto(BLISSEY, {species: 'Flutter Mane', ability: 'Protosynthesis', item: 'Booster Energy', moves: ['Splash']}, 'Splash'),
    'a Sitrus Berry eaten after Stealth Rock takes its holder below half': switchingInto(
      BLISSEY,
      {species: 'Charizard', ability: 'Blaze', item: 'Sitrus Berry', moves: ['Splash'], hp: 200},
      'Splash',
      ['stealthrock']
    ),
    'a choice item coming in without a lock': switchingInto(BLISSEY, {...GARCHOMP, item: 'Choice Band'}, 'Tackle'),
    'Stakeout doubling its power against a Pokemon that just came in': {
      gen,
      p1: {team: [GARCHOMP, BLISSEY], action: {switch: 1}},
      p2: {team: {species: 'Gumshoos', ability: 'Stakeout', moves: ['Tackle']}, action: 'Tackle'},
    },
    'Speed Boost holding off on the turn its holder came in': switchingInto(BLISSEY, {species: 'Blaziken', ability: 'Speed Boost', moves: ['Splash']}, 'Splash'),
  };

  for (const [what, spec] of Object.entries(cases)) {
    it(`agrees on ${what}`, () => {
      expect(turnDifference(spec)).toBeNull();
    }, TIMEOUT);
  }
});

function against(spec: BattleSpec, foe: PokemonSpec, field?: BattleSpec['field']): BattleSpec {
  const faced: BattleSpec = {...spec, p2: {team: foe, action: 'Splash'}};
  return field === undefined ? faced : {...faced, field};
}

const DUGTRIO: PokemonSpec = {species: 'Dugtrio', ability: 'Arena Trap', moves: ['Splash']};

const GOTHITELLE: PokemonSpec = {species: 'Gothitelle', ability: 'Shadow Tag', moves: ['Splash']};

const MAGNEZONE: PokemonSpec = {species: 'Magnezone', ability: 'Magnet Pull', moves: ['Splash']};

const METAGROSS: PokemonSpec = {species: 'Metagross', ability: 'Clear Body', moves: ['Splash']};

describe('a trapped Pokemon could not have chosen to switch, as the sim refuses the choice', () => {
  const trapped: {readonly [what: string]: BattleSpec} = {
    'Arena Trap holding a grounded foe': against(switchingInto(GARCHOMP, BLISSEY), DUGTRIO),
    'Shadow Tag holding a foe without it': against(switchingInto(GARCHOMP, BLISSEY), GOTHITELLE),
    'Magnet Pull holding a Steel type': against(switchingInto(METAGROSS, BLISSEY), MAGNEZONE),
    'Arena Trap holding a Flying type that Gravity grounds': against(switchingInto({species: 'Corviknight', ability: 'Pressure', moves: ['Splash']}, BLISSEY), DUGTRIO, {pseudoWeather: ['gravity']}),
  };

  for (const [what, spec] of Object.entries(trapped)) {
    it(`refuses ${what}`, () => {
      expect(() => projectTurn(resolve(spec))).toThrow(/is trapped, so it could not have chosen to switch/);
    });

    it(`matches the sim rejecting ${what}`, () => {
      expect(() => runTurn(oracleScenario(resolve(spec)))).toThrow(/trapped/);
    });
  }
});

describe('a Pokemon a trap does not hold switches as the sim switches it', () => {
  const free: {readonly [what: string]: BattleSpec} = {
    'a Flying type beside Arena Trap': against(switchingInto({species: 'Corviknight', ability: 'Pressure', moves: ['Splash']}, BLISSEY), DUGTRIO),
    'Levitate beside Arena Trap': against(switchingInto({species: 'Bronzong', ability: 'Levitate', moves: ['Splash']}, BLISSEY), DUGTRIO),
    'a Shadow Tag holder beside Shadow Tag': against(switchingInto(GOTHITELLE, BLISSEY), GOTHITELLE),
    'a Ghost type beside Shadow Tag': against(switchingInto({species: 'Gengar', ability: 'Cursed Body', moves: ['Splash']}, BLISSEY), GOTHITELLE),
    'Shed Shell beside Shadow Tag': against(switchingInto({...GARCHOMP, item: 'Shed Shell'}, BLISSEY), GOTHITELLE),
    'a Pokemon that is not Steel beside Magnet Pull': against(switchingInto(GARCHOMP, BLISSEY), MAGNEZONE),
  };

  for (const [what, spec] of Object.entries(free)) {
    it(`agrees on ${what}`, () => {
      expect(turnDifference(spec)).toBeNull();
    }, TIMEOUT);
  }
});

const TYRANITAR: PokemonSpec = {species: 'Tyranitar', ability: 'Unnerve', moves: ['Pursuit'], evs: {atk: 252}};

const GENGAR: PokemonSpec = {species: 'Gengar', ability: 'Cursed Body', moves: ['Splash']};

describe('Pursuit and mega evolution around a switch match the sim, past generations included', () => {
  const cases: {readonly [what: string]: BattleSpec} = {
    'Pursuit cutting in at double power before its target switches': {
      gen: pastGen,
      p1: {team: [GENGAR, BLISSEY], action: {switch: 1}},
      p2: {team: TYRANITAR, action: 'Pursuit'},
    },
    'Pursuit knocking out its target before it can switch': {
      gen: pastGen,
      p1: {team: [{...GENGAR, hp: 60}, BLISSEY], action: {switch: 1}},
      p2: {team: TYRANITAR, action: 'Pursuit'},
    },
    'Pursuit against a target that stays in': {
      gen: pastGen,
      p1: {team: [GENGAR, BLISSEY], action: 'Splash'},
      p2: {team: TYRANITAR, action: 'Pursuit'},
    },
    'a foe mega evolving only after an Intimidate switch-in, so Clear Body still blocks it': {
      gen: pastGen,
      p1: {team: [GARCHOMP, {species: 'Gyarados', ability: 'Intimidate', moves: ['Splash']}], action: {switch: 1}},
      p2: {team: {species: 'Metagross', ability: 'Clear Body', item: 'Metagrossite', moves: ['Tackle']}, action: {move: 'Tackle', mega: true}},
    },
  };

  for (const [what, spec] of Object.entries(cases)) {
    it(`agrees on ${what}`, () => {
      expect(turnDifference(spec)).toBeNull();
    }, TIMEOUT);
  }
});

const GYARADOS: PokemonSpec = {species: 'Gyarados', ability: 'Intimidate', moves: ['Splash']};

const CLEFABLE: PokemonSpec = {species: 'Clefable', ability: 'Unaware', moves: ['Tackle', 'Splash']};

const DONDOZO: PokemonSpec = {species: 'Dondozo', ability: 'Oblivious', moves: ['Splash']};

const TATSUGIRI: PokemonSpec = {species: 'Tatsugiri', ability: 'Commander', moves: ['Splash']};

function doubles(
  p1: BattleSpec['p1'],
  p2: BattleSpec['p2'] = {team: [SNORLAX, CLEFABLE], active: [0, 1], action: [{move: 'Tackle', target: {side: 0, position: 0}}, 'Splash']}
): BattleSpec {
  return {gen, gameType: 'doubles', p1, p2};
}

describe('a switch in doubles matches the sim', () => {
  const cases: {readonly [what: string]: BattleSpec} = {
    'one of two switching into a hit, its Intimidate reaching both foes': doubles({team: [GARCHOMP, BLISSEY, GYARADOS], active: [0, 1], action: [{switch: 2}, 'Splash']}),
    'both of a side switching, the faster first': doubles({
      team: [GARCHOMP, BLISSEY, GYARADOS, {species: 'Salamence', ability: 'Intimidate', moves: ['Splash']}],
      active: [0, 1],
      action: [{switch: 2}, {switch: 3}],
    }),
    'Tatsugiri coming in beside Dondozo and commanding it': doubles({team: [GARCHOMP, DONDOZO, TATSUGIRI], active: [0, 1], action: [{switch: 2}, 'Splash']}),
    'Dondozo coming in beside Tatsugiri, which stops before it can move': doubles({team: [TATSUGIRI, GARCHOMP, DONDOZO], active: [0, 1], action: ['Splash', {switch: 2}]}),
    'a side with one Pokemon of its own switching beside the partner': doubles({team: [GARCHOMP, GYARADOS], active: [0], action: [{switch: 1}]}),
    'Stealth Rock on a switch-in in doubles': doubles({team: [GARCHOMP, BLISSEY, {species: 'Volcarona', ability: 'Flame Body', moves: ['Splash']}], active: [0, 1], action: [{switch: 2}, 'Splash'], conditions: ['stealthrock']}),
  };

  for (const [what, spec] of Object.entries(cases)) {
    it(`agrees on ${what}`, () => {
      expect(turnDifference(spec)).toBeNull();
    }, TIMEOUT);
  }
});

describe('a switch refuses what is not modelled yet', () => {

  it('refuses Imposter coming in, since Transform is not modelled', () => {
    expect(() => projectTurn(resolve(switchingInto(BLISSEY, {species: 'Ditto', ability: 'Imposter', moves: ['Transform']})))).toThrow(/Transform is not modelled/);
  });
});
