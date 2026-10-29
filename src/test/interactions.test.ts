import {turnDifference} from './comparison';
import {futureGen, gen} from './dex';
import type {BattleSpec, SideSpec} from '../spec';

const TIMEOUT = 120_000;

function facing(p1: SideSpec, p2: SideSpec, on = gen): BattleSpec {
  return {gen: on, p1, p2};
}

const PROTECTION: {readonly [name: string]: BattleSpec} = {
  'a protect that moves last fails': facing(
    {team: {species: 'Dragapult', ability: 'Natural Cure'}, action: 'Protect'},
    {team: {species: 'Blissey', ability: 'Natural Cure'}, action: 'Protect'}
  ),
  'high jump kick crashes into protect': facing(
    {team: {species: 'Hitmonlee', ability: 'Limber'}, action: 'High Jump Kick'},
    {team: {species: 'Blissey', ability: 'Natural Cure'}, action: 'Protect'}
  ),
  'protect stops a status move': facing(
    {team: {species: 'Dragapult', ability: 'Natural Cure'}, action: 'Thunder Wave'},
    {team: {species: 'Blissey', ability: 'Natural Cure'}, action: 'Protect'}
  ),
  'a third protect in a row holds one time in nine': facing(
    {team: {species: 'Dragapult', ability: 'Natural Cure'}, action: 'Tackle'},
    {team: {species: 'Blissey', ability: 'Natural Cure', volatiles: [{id: 'stall', state: {counter: 9}}]}, action: 'Detect'}
  ),
  'piercing drill does not reach through with a move that makes no contact': facing(
    {team: {species: 'Dragapult', ability: 'Piercing Drill'}, action: 'Dragon Pulse'},
    {team: {species: 'Blissey', ability: 'Natural Cure'}, action: 'Protect'},
    futureGen
  ),
};

const THEFT_AND_SECONDARIES: {readonly [name: string]: BattleSpec} = {
  'pickpocket takes a life orb before it recoils': facing(
    {team: {species: 'Dragapult', ability: 'Natural Cure', item: 'Life Orb'}, action: 'Tackle'},
    {team: {species: 'Blissey', ability: 'Pickpocket'}, action: 'Splash'}
  ),
  'magician steals from a target it knocks out': facing(
    {team: {species: 'Dragapult', ability: 'Magician'}, action: 'Tackle'},
    {team: {species: 'Blissey', ability: 'Natural Cure', item: 'Leftovers', hp: 1}, action: 'Splash'}
  ),
  'pickpocket does nothing once its holder is knocked out': facing(
    {team: {species: 'Dragapult', ability: 'Natural Cure', item: 'Leftovers'}, action: 'Tackle'},
    {team: {species: 'Blissey', ability: 'Pickpocket', hp: 1}, action: 'Splash'}
  ),
  'poison touch stops at shield dust': facing(
    {team: {species: 'Dragapult', ability: 'Poison Touch'}, action: 'Tackle'},
    {team: {species: 'Blissey', ability: 'Shield Dust'}, action: 'Splash'}
  ),
  'shield dust keeps a boost the move gives its user': facing(
    {team: {species: 'Dragapult', ability: 'Natural Cure'}, action: 'Flame Charge'},
    {team: {species: 'Blissey', ability: 'Shield Dust'}, action: 'Splash'}
  ),
  'shield dust strips the flinch stench adds': facing(
    {team: {species: 'Dragapult', ability: 'Stench'}, action: 'Tackle'},
    {team: {species: 'Blissey', ability: 'Shield Dust'}, action: 'Splash'}
  ),
};

describe('protection matches the sim', () => {
  for (const [name, spec] of Object.entries(PROTECTION)) it(name, () => expect(turnDifference(spec)).toBeNull(), TIMEOUT);
});

describe('stolen items and shed secondaries match the sim', () => {
  for (const [name, spec] of Object.entries(THEFT_AND_SECONDARIES)) it(name, () => expect(turnDifference(spec)).toBeNull(), TIMEOUT);
});
