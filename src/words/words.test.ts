import {specOf, type Fight} from '../test/striking';
import {resolve, type PokemonSpec} from '../spec';
import {participant} from '../state';
import {explainStrike, strikeInWords, type ExplainOptions} from './index';

const ATTACKER = participant(0, 0);

const GARCHOMP: PokemonSpec = {species: 'Garchomp', ability: 'Rough Skin'};
const SNORLAX: PokemonSpec = {species: 'Snorlax', ability: 'Thick Fat'};
const SKARMORY: PokemonSpec = {species: 'Skarmory', ability: 'Sturdy'};

const SAID: readonly [string, Fight, ExplainOptions, string][] = [
  [
    'an item that matters',
    {attacker: {...GARCHOMP, item: 'Choice Band'}, defender: SNORLAX, move: 'Earthquake'},
    {},
    'Choice Band Garchomp Earthquake vs. Snorlax: 66.4 - 78.4%, 2HKO',
  ],
  [
    'a boost, a terrain and a hurt target, but not the Speed boost or Leftovers',
    {
      attacker: {...GARCHOMP, item: 'Leftovers', boosts: {atk: 2, spe: 1}},
      defender: {...SNORLAX, hp: 200},
      move: 'Earthquake',
      terrain: 'grassyterrain',
    },
    {},
    '+2 Atk Garchomp Earthquake vs. Snorlax at 38.1% HP (Grassy Terrain): 44.2 - 52.2%, OHKO',
  ],
  [
    'an ability that blocks the move',
    {attacker: GARCHOMP, defender: {species: 'Rotom', ability: 'Levitate'}, move: 'Earthquake'},
    {},
    'Garchomp Earthquake vs. Levitate Rotom: no damage',
  ],
  ['a type that blocks the move', {attacker: GARCHOMP, defender: SKARMORY, move: 'Earthquake'}, {}, 'Garchomp Earthquake vs. Skarmory: no damage'],
  [
    'the same species on both sides',
    {attacker: GARCHOMP, defender: {...GARCHOMP, item: 'Yache Berry'}, move: 'Dragon Claw'},
    {},
    'Garchomp Dragon Claw vs. Garchomp: 64.7 - 77.1%, 2HKO',
  ],
  [
    'weather, Tera and Multiscale, but not a burn on a special move',
    {
      attacker: {species: 'Charizard', ability: 'Blaze', status: 'brn'},
      defender: {species: 'Dragonite', ability: 'Multiscale', teraType: 'Steel', terastallized: true},
      move: 'Heat Wave',
      weather: 'sunnyday',
    },
    {},
    'Charizard Heat Wave vs. Multiscale Tera Steel Dragonite (Sun): 53.6 - 63.2%, 2HKO',
  ],
  [
    'several hits and critical hits',
    {attacker: {species: 'Breloom', ability: 'Technician'}, defender: SNORLAX, move: 'Bullet Seed'},
    {crits: 'rolled'},
    'Technician Breloom Bullet Seed vs. Snorlax: 33.2 - 146.9%, 1% OHKO, crits included',
  ],
  [
    'the move a returned hit answers',
    {attacker: SNORLAX, defender: {species: 'Machamp', ability: 'Guts'}, move: 'Counter', reply: 'Rock Slide'},
    {},
    'Snorlax Counter after Rock Slide vs. Machamp: 60.9 - 71.8%, 2HKO',
  ],
  [
    'a move that never knocks out',
    {attacker: {species: 'Magikarp', ability: 'Swift Swim'}, defender: SNORLAX, move: 'False Swipe'},
    {within: 3},
    'Magikarp False Swipe vs. Snorlax: 4.1 - 4.9%, no KO in 3',
  ],
  [
    'partners in doubles',
    {
      attacker: GARCHOMP,
      defender: SKARMORY,
      move: 'Fire Blast',
      gameType: 'doubles',
      partners: {attacker: {species: 'Mew', ability: 'Battery'}, defender: {species: 'Clefairy', ability: 'Friend Guard'}},
    },
    {},
    'Garchomp Fire Blast vs. Skarmory (Mew Battery, Clefairy Friend Guard): 67.6 - 79.9%, 2HKO',
  ],
];

it.each(SAID)('puts into words %s', (_name, fight, options, sentence) => {
  expect(strikeInWords(explainStrike(resolve(specOf(fight)), ATTACKER, options))).toBe(sentence);
});

it('names what only changes the knockout odds', () => {
  const {factors} = explainStrike(resolve(specOf({attacker: GARCHOMP, defender: {...SKARMORY, hp: 1}, move: 'Dragon Claw'})), ATTACKER);
  expect(factors).toEqual([]);
  const sturdy = explainStrike(resolve(specOf({attacker: {...GARCHOMP, boosts: {spa: 6}}, defender: SKARMORY, move: 'Fire Blast'})), ATTACKER);
  expect(sturdy.factors.map(({name}) => name)).toEqual(['SpA', 'Sturdy']);
  expect(sturdy.knockout?.uses).toBe(2);
});

it('leaves the factors out when asked', () => {
  const battle = resolve(specOf({attacker: {...GARCHOMP, item: 'Choice Band'}, defender: SNORLAX, move: 'Earthquake'}));
  expect(explainStrike(battle, ATTACKER, {factors: false}).factors).toEqual([]);
});
