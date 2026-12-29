import {resolve} from '../spec';
import type {BattleSpec, SideSpec} from '../spec';
import {projectTurn} from '../turn';
import {turnDifference} from './comparison';
import {CHAMPIONS_MOD, championsGen as gen} from './champions';

const TIMEOUT = 300_000;

const IDLE: SideSpec = {team: {species: 'Snorlax', ability: 'Thick Fat'}, action: 'Calm Mind'};

const PROTECTED: SideSpec = {team: {species: 'Snorlax', ability: 'Thick Fat'}, action: 'Protect'};

function facing(p1: SideSpec, p2: SideSpec = IDLE): BattleSpec {
  return {gen, p1, p2};
}

const RULES: {readonly [name: string]: BattleSpec} = {
  'stat points at level 50': facing(
    {team: {species: 'Garchomp', ability: 'Rough Skin', evs: {atk: 32, spe: 32}, nature: 'Jolly'}, action: 'Dragon Claw'},
    {team: {species: 'Snorlax', ability: 'Thick Fat', evs: {hp: 32, def: 32}, nature: 'Bold'}, action: 'Calm Mind'}
  ),
  'paralysis stops one time in eight': facing({team: {species: 'Garchomp', ability: 'Rough Skin', status: 'par'}, action: 'Dragon Claw'}),
  'sleep lasts two or three turns': facing({team: {species: 'Vileplume', ability: 'Chlorophyll'}, action: 'Spore'}),
  'freeze counts down': facing({team: {species: 'Garchomp', ability: 'Rough Skin', status: 'frz'}, action: 'Dragon Claw'}),
  'a frozen Pokemon thaws on its last turn': facing({
    team: {species: 'Garchomp', ability: 'Rough Skin', status: {id: 'frz', state: {startTime: 3, time: 1}}},
    action: 'Dragon Claw',
  }),
  'piercing drill reaches through protect for a quarter': facing({team: {species: 'Excadrill-Mega'}, action: 'Iron Head'}, PROTECTED),
  'fake out cannot be chosen once its first turn is over': facing(
    {team: {species: 'Incineroar', ability: 'Blaze'}, action: 'Fake Out'},
    {team: {species: 'Snorlax', ability: 'Thick Fat', moves: ['Body Slam']}, action: 'Body Slam'}
  ),
  'run away switches out from in front of shadow tag': facing(
    {team: [{species: 'Garchomp', ability: 'Run Away', moves: ['Dragon Claw']}, {species: 'Snorlax', ability: 'Thick Fat', moves: ['Calm Mind']}], action: {switch: 1}},
    {team: {species: 'Gengar-Mega', ability: 'Shadow Tag'}, action: 'Shadow Ball'}
  ),
  'special order raises special attack on entry': facing({
    team: [{species: 'Garchomp', ability: 'Rough Skin', moves: ['Dragon Claw']}, {species: 'Tatsugiri-Curly-Mega', ability: 'Special Order', moves: ['Calm Mind']}],
    action: {switch: 1},
  }),
  'toxic boost doubles physical moves': facing({team: {species: 'Garchomp', ability: 'Toxic Boost', status: 'psn'}, action: 'Dragon Claw'}),
  'stalwart reaches through a substitute': facing(
    {team: {species: 'Archaludon', ability: 'Stalwart'}, action: 'Dragon Pulse'},
    {team: {species: 'Snorlax', ability: 'Thick Fat', volatiles: [{id: 'substitute', state: {hp: 60}}]}, action: 'Calm Mind'}
  ),
  'a flash fire boost outlasts the ability': facing({team: {species: 'Garchomp', ability: 'Rough Skin', volatiles: ['flashfire']}, action: 'Flamethrower'}),
  'unseen fist reaches through protect for a quarter': facing({team: {species: 'Lucario', ability: 'Unseen Fist'}, action: 'Close Combat'}, PROTECTED),
};

const SNORLAX = {species: 'Snorlax', ability: 'Thick Fat'};

const GARCHOMP = {species: 'Garchomp', ability: 'Rough Skin'};

const ITEMS: {readonly [name: string]: BattleSpec} = {
  'leftovers at level 50': facing({team: GARCHOMP, action: 'Dragon Claw'}, {team: {...SNORLAX, item: 'Leftovers', hp: 150}, action: 'Calm Mind'}),
  'a focus sash holding at one hp': facing(
    {team: {...GARCHOMP, boosts: {atk: 6}}, action: 'Close Combat'},
    {team: {...SNORLAX, item: 'Focus Sash'}, action: 'Calm Mind'}
  ),
  'a choice scarf outspeeding and locking': facing(
    {team: {...GARCHOMP, item: 'Choice Scarf', moves: ['Dragon Claw', 'Earthquake']}, action: 'Dragon Claw'},
    {team: {species: 'Dragapult', ability: 'Clear Body'}, action: 'Dragon Claw'}
  ),
  'a sitrus berry eaten at half': facing({team: GARCHOMP, action: 'Dragon Claw'}, {team: {...SNORLAX, item: 'Sitrus Berry', hp: 150}, action: 'Calm Mind'}),
  'a chople berry halving close combat': facing({team: GARCHOMP, action: 'Close Combat'}, {team: {...SNORLAX, item: 'Chople Berry'}, action: 'Calm Mind'}),
  'light clay lengthening reflect': facing({team: {...GARCHOMP, item: 'Light Clay'}, action: 'Reflect'}),
};

const MEGAS: {readonly [name: string]: BattleSpec} = {
  'a Pokemon that starts mega evolved': facing({team: {species: 'Excadrill-Mega', evs: {atk: 32}}, action: 'Iron Head'}),
  'blastoise evolves and its pulse move takes mega launcher': facing({
    team: {species: 'Blastoise', ability: 'Torrent', item: 'Blastoisinite'},
    action: {move: 'Water Pulse', mega: true},
  }),
  'gyarados evolves into a dark type with mold breaker': facing({
    team: {species: 'Gyarados', ability: 'Moxie', item: 'Gyaradosite'},
    action: {move: 'Crunch', mega: true},
  }),
  'staraptor moves at its mega speed on the turn it evolves': facing(
    {team: {species: 'Staraptor', ability: 'Reckless', item: 'Staraptite'}, action: {move: 'Brave Bird', mega: true}},
    {team: {species: 'Talonflame', ability: 'Flame Body', evs: {spe: 32}}, action: 'Brave Bird'}
  ),
};

const CHARIZARD_Y = {species: 'Charizard', ability: 'Blaze', item: 'Charizardite Y'};

const TYRANITAR = {species: 'Tyranitar', ability: 'Sand Stream', item: 'Tyranitarite'};

const WEATHER_MEGAS: {readonly [name: string]: BattleSpec} = {
  'charizard y starts mega in its own sun': {...facing({team: {species: 'Charizard-Mega-Y'}, action: 'Flamethrower'}), field: {weather: 'sunnyday'}},
  'charizard evolves into y and brings the sun': facing({team: CHARIZARD_Y, action: {move: 'Flamethrower', mega: true}}),
  'tyranitar evolves and turns the rain to sand': {...facing({team: TYRANITAR, action: {move: 'Crunch', mega: true}}), field: {weather: 'raindance'}},
  'abomasnow evolves and turns the sun to snow': {
    ...facing({team: {species: 'Abomasnow', ability: 'Snow Warning', item: 'Abomasite'}, action: {move: 'Ice Shard', mega: true}}),
    field: {weather: 'sunnyday'},
  },
  'a chlorophyll user outspeeds once the mega brings the sun': facing(
    {team: CHARIZARD_Y, action: {move: 'Flamethrower', mega: true}},
    {team: {species: 'Venusaur', ability: 'Chlorophyll', evs: {spe: 32}}, action: 'Giga Drain'}
  ),
  'the slower mega brings the weather that stays': facing(
    {team: CHARIZARD_Y, action: {move: 'Dragon Dance', mega: true}},
    {team: TYRANITAR, action: {move: 'Dragon Dance', mega: true}}
  ),
};

function refusal(spec: BattleSpec): string {
  try {
    resolve(spec);
    return 'answered';
  } catch (error) {
    return (error as Error).message;
  }
}

const SPEED_CONTROL: {readonly [name: string]: BattleSpec} = {
  'electroweb slows a mega metagross for an assurance that doubles': {
    gen,
    gameType: 'doubles',
    p1: {
      team: [
        {species: 'Rotom-Wash', ability: 'Levitate', item: 'Choice Scarf', nature: 'Modest', evs: {spa: 32, spe: 32}},
        {species: 'Tyranitar', ability: 'Sand Stream', item: 'Tyranitarite', nature: 'Adamant', evs: {atk: 32, spe: 32}},
      ],
      active: [0, 1],
      action: ['Electroweb', {move: 'Assurance', mega: true, target: {side: 1, position: 0}}],
    },
    p2: {
      team: [{species: 'Metagross', ability: 'Clear Body', item: 'Metagrossite', nature: 'Jolly', evs: {atk: 32, spe: 26, hp: 8}}, SNORLAX],
      active: [0, 1],
      action: [{move: 'Iron Head', mega: true, target: {side: 0, position: 1}}, 'Protect'],
    },
  },
};

describe('a Champions turn matches the sim running Champions', () => {
  for (const [name, spec] of Object.entries(RULES)) it(name, () => expect(turnDifference(spec, CHAMPIONS_MOD)).toBeNull(), TIMEOUT);

  for (const [name, spec] of Object.entries(SPEED_CONTROL)) it(name, () => expect(turnDifference(spec, CHAMPIONS_MOD)).toBeNull(), TIMEOUT);
});

describe('a held item answers under Champions the way the sim does', () => {
  for (const [name, spec] of Object.entries(ITEMS)) it(name, () => expect(turnDifference(spec, CHAMPIONS_MOD)).toBeNull(), TIMEOUT);
});

describe('mega evolution matches the sim', () => {
  for (const [name, spec] of Object.entries(MEGAS)) it(name, () => expect(turnDifference(spec, CHAMPIONS_MOD)).toBeNull(), TIMEOUT);

  for (const [name, spec] of Object.entries(WEATHER_MEGAS)) it(name, () => expect(turnDifference(spec, CHAMPIONS_MOD)).toBeNull(), TIMEOUT);

  it('refuses two megas tied on speed that bring different weather', () => {
    const tied = facing(
      {team: {...CHARIZARD_Y, evs: {spe: 1}}, action: {move: 'Dragon Dance', mega: true}},
      {team: {...TYRANITAR, evs: {spe: 29}, nature: 'Jolly'}, action: {move: 'Dragon Dance', mega: true}}
    );
    expect(() => projectTurn(resolve(tied))).toThrow(/tied on speed/);
  });

  it('refuses a mega evolution without a stone for the species', () => {
    expect(refusal(facing({team: {species: 'Blastoise', ability: 'Torrent'}, action: {move: 'Water Pulse', mega: true}}))).toMatch(/no mega stone/);
  });

  it('refuses Fake Out chosen after its user first turn out', () => {
    const later = {...facing({team: {species: 'Incineroar', ability: 'Blaze'}, action: 'Fake Out'}), turn: 2};
    expect(() => projectTurn(resolve(later))).toThrow(/only on its user's first turn out/);
  });

  it('refuses to terastallize under Champions rules', () => {
    expect(refusal(facing({team: {species: 'Garchomp', ability: 'Rough Skin', terastallized: true}, action: 'Dragon Claw'}))).toMatch(/terastallize/);
  });

  it('defaults to level 50 under Champions rules', () => {
    expect(resolve(facing({team: {species: 'Garchomp'}, action: 'Dragon Claw'})).build.sides[0].team[0]!.level).toBe(50);
  });
});
