import {resolve} from '../spec';
import type {BattleSpec, SideSpec} from '../spec';
import {projectTurn} from '../turn';
import {turnDifference} from './comparison';
import {gen} from './dex';

const TIMEOUT = 300_000;

const ATTACKER = {species: 'Garchomp', ability: 'Natural Cure'};

const TARGET = {species: 'Blissey', ability: 'Natural Cure'};

function doubles(p1: SideSpec, p2: SideSpec): BattleSpec {
  return {gen, gameType: 'doubles', p1, p2};
}

function into(move: string, conditions?: readonly string[]): BattleSpec {
  const target: SideSpec = conditions === undefined ? {team: TARGET, action: 'Splash'} : {team: TARGET, action: 'Splash', conditions};
  return doubles({team: ATTACKER, action: move}, target);
}

const CASES: {readonly [name: string]: BattleSpec} = {
  'a single-target move': into('Dragon Claw'),
  'rock slide is a spread hit': into('Rock Slide'),
  'earthquake is a spread hit': into('Earthquake'),
  'reflect softens less': into('Dragon Claw', ['reflect']),
  'light screen under a spread move': into('Heat Wave', ['lightscreen']),
  'aurora veil softens less': into('Dragon Claw', ['auroraveil']),
  'a protect that moves first': doubles({team: ATTACKER, action: 'Rock Slide'}, {team: TARGET, action: 'Protect'}),
  'leftovers after a spread hit': doubles({team: ATTACKER, action: 'Rock Slide'}, {team: {...TARGET, item: 'Leftovers', hp: 400}, action: 'Splash'}),
  'a focus sash against a spread hit': doubles(
    {team: {...ATTACKER, boosts: {atk: 6}}, action: 'Earthquake'},
    {team: {species: 'Arcanine', ability: 'Natural Cure', item: 'Focus Sash'}, action: 'Splash'}
  ),
  'a choice scarf locking a doubles attacker': doubles(
    {team: {...ATTACKER, item: 'Choice Scarf', moves: ['Rock Slide', 'Dragon Claw']}, action: 'Rock Slide'},
    {team: TARGET, action: 'Splash'}
  ),
  'a sitrus berry eaten after a spread hit': doubles({team: ATTACKER, action: 'Rock Slide'}, {team: {...TARGET, item: 'Sitrus Berry', hp: 360}, action: 'Splash'}),
  'a charti berry halving a spread rock slide': doubles(
    {team: ATTACKER, action: 'Rock Slide'},
    {team: {species: 'Charizard', ability: 'Natural Cure', item: 'Charti Berry'}, action: 'Splash'}
  ),
  'light clay lengthening reflect': doubles({team: {...ATTACKER, item: 'Light Clay'}, action: 'Reflect'}, {team: TARGET, action: 'Splash'}),
};

function refusal(spec: BattleSpec): string {
  try {
    projectTurn(resolve(spec));
    return 'answered';
  } catch (error) {
    return (error as Error).message;
  }
}

describe('a doubles turn between two of its Pokemon matches the sim', () => {
  for (const [name, spec] of Object.entries(CASES)) it(name, () => expect(turnDifference(spec)).toBeNull(), TIMEOUT);

  it('keeps a spread move whole in singles', () => {
    expect(turnDifference({gen, p1: {team: ATTACKER, action: 'Rock Slide'}, p2: {team: TARGET, action: 'Splash'}})).toBeNull();
  }, TIMEOUT);
});

describe('a doubles turn refuses what depends on the Pokemon outside it', () => {
  it('refuses a move that picks its foe at random', () => {
    expect(refusal(into('Outrage'))).toMatch(/at random/);
  });

  it('refuses a move that splits its hits between foes', () => {
    expect(refusal(doubles({team: {species: 'Dragapult', ability: 'Natural Cure'}, action: 'Dragon Darts'}, {team: TARGET, action: 'Splash'}))).toMatch(
      /splits its hits/
    );
  });

  it('refuses a protect that moves last, since something outside may still move', () => {
    expect(refusal(doubles({team: ATTACKER, action: 'Protect'}, {team: TARGET, action: 'Protect'}))).toMatch(/moves last/);
  });
});
