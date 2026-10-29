import {resolve} from '../spec';
import type {BattleSpec, SideSpec} from '../spec';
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
  'unseen fist reaches through protect for a quarter': facing({team: {species: 'Lucario', ability: 'Unseen Fist'}, action: 'Close Combat'}, PROTECTED),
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

function refusal(spec: BattleSpec): string {
  try {
    resolve(spec);
    return 'answered';
  } catch (error) {
    return (error as Error).message;
  }
}

describe('a Champions turn matches the sim running Champions', () => {
  for (const [name, spec] of Object.entries(RULES)) it(name, () => expect(turnDifference(spec, CHAMPIONS_MOD)).toBeNull(), TIMEOUT);
});

describe('mega evolution matches the sim', () => {
  for (const [name, spec] of Object.entries(MEGAS)) it(name, () => expect(turnDifference(spec, CHAMPIONS_MOD)).toBeNull(), TIMEOUT);

  it('refuses a mega evolution without a stone for the species', () => {
    expect(refusal(facing({team: {species: 'Blastoise', ability: 'Torrent'}, action: {move: 'Water Pulse', mega: true}}))).toMatch(/no mega stone/);
  });

  it('refuses to terastallize under Champions rules', () => {
    expect(refusal(facing({team: {species: 'Garchomp', ability: 'Rough Skin', terastallized: true}, action: 'Dragon Claw'}))).toMatch(/terastallize/);
  });

  it('defaults to level 50 under Champions rules', () => {
    expect(resolve(facing({team: {species: 'Garchomp'}, action: 'Dragon Claw'})).build.sides[0].team[0]!.level).toBe(50);
  });
});
