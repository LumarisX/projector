import {Battle as SimBattle, type PokemonSet} from '@pkmn/sim';
import {behind, ROLLS, simHits, simReturns, specOf, type Fight} from '../test/striking';
import {support, toNumber} from '../probability';
import {resolve, type PokemonSpec} from '../spec';
import {participant} from '../state';
import {knockout, strikeDamage} from './strike';

const ATTACKER = participant(0, 0);

const SEED = 'sodium,00000000000000000000000000000001';

function values(fight: Fight): readonly number[] {
  return support(strikeDamage(resolve(specOf(fight)), ATTACKER))
    .flatMap(({value, probability}) => Array<number>(Math.round(toNumber(probability) * ROLLS)).fill(value))
    .sort((a, b) => a - b);
}

const SNORLAX = {species: 'Snorlax', ability: 'Thick Fat'};
const MACHAMP = {species: 'Machamp', ability: 'Guts'};
const ALAKAZAM = {species: 'Alakazam', ability: 'Inner Focus'};

const AGREEING: readonly [string, Fight][] = [
  ['Counter against a physical move', {attacker: SNORLAX, defender: MACHAMP, move: 'Counter', reply: 'Rock Slide'}],
  ['Mirror Coat against a special move', {attacker: SNORLAX, defender: ALAKAZAM, move: 'Mirror Coat', reply: 'Psychic'}],
  ['Metal Burst', {attacker: SNORLAX, defender: ALAKAZAM, move: 'Metal Burst', reply: 'Psychic'}],
  ['Comeuppance', {attacker: SNORLAX, defender: MACHAMP, move: 'Comeuppance', reply: 'Rock Slide'}],
  ['a user behind a Disguise', {attacker: {species: 'Mimikyu', ability: 'Disguise'}, defender: MACHAMP, move: 'Metal Burst', reply: 'Rock Slide'}],
  ['a fixed amount', {attacker: SNORLAX, defender: MACHAMP, move: 'Counter', reply: 'Seismic Toss'}],
  [
    'a user with Parental Bond',
    {attacker: {...ALAKAZAM, ability: 'Parental Bond'}, defender: {species: 'Blissey', ability: 'Healer'}, move: 'Counter', reply: 'Pound'},
  ],
];

it.each(AGREEING)('returns what the simulator returns: %s', (_name, fight) => {
  const mine = values(fight);
  expect(mine).toEqual(simReturns(fight).dealt);
  expect(mine[mine.length - 1]).toBeGreaterThan(0);
});

const NOTHING: readonly [string, Fight][] = [
  ['Counter against a special move', {attacker: SNORLAX, defender: ALAKAZAM, move: 'Counter', reply: 'Psychic'}],
  ['Mirror Coat against a physical move', {attacker: SNORLAX, defender: MACHAMP, move: 'Mirror Coat', reply: 'Rock Slide'}],
  ['a hit its Substitute took', {attacker: {...SNORLAX, ...behind(1000)}, defender: MACHAMP, move: 'Counter', reply: 'Rock Slide'}],
  ['a move it is immune to', {attacker: SNORLAX, defender: ALAKAZAM, move: 'Mirror Coat', reply: 'Shadow Ball'}],
  ['a user the move knocks out', {attacker: {...SNORLAX, hp: 1}, defender: MACHAMP, move: 'Counter', reply: 'Rock Slide'}],
  [
    'a foe its move turned into a Ghost',
    {attacker: MACHAMP, defender: {species: 'Greninja', ability: 'Protean'}, move: 'Counter', reply: 'Shadow Sneak'},
  ],
];

it.each(NOTHING)('returns nothing for %s, as in the simulator', (_name, fight) => {
  expect(values(fight)).toEqual(Array(ROLLS).fill(0));
  expect(simReturns(fight).dealt).toEqual(Array(ROLLS).fill(0));
});

it('returns nothing on the rolls that knock its user out', () => {
  const fight = (hp: number): Fight => ({attacker: {...SNORLAX, hp}, defender: MACHAMP, move: 'Counter', reply: 'Rock Slide'});
  const hp = values(fight(461))[ROLLS / 2]! / 2;
  const mine = values(fight(hp));
  expect(mine).toEqual(simReturns(fight(hp)).dealt);
  expect(mine[0]).toBe(0);
  expect(mine[ROLLS - 1]).toBeGreaterThan(0);
});

it('asks for the move it answers when the foe declares one that deals no damage', () => {
  const asked = (reply: string) => () => strikeDamage(resolve(specOf({attacker: SNORLAX, defender: MACHAMP, move: 'Counter', reply})), ATTACKER);
  expect(asked('Splash')).toThrow('name the move it answers');
  expect(asked('Counter')).toThrow('name the move it answers');
});

it('gives the knockout odds of a returned hit', () => {
  const fight: Fight = {attacker: SNORLAX, defender: {...MACHAMP, hp: 160}, move: 'Counter', reply: 'Rock Slide'};
  const damages = values(fight);
  const hp = damages[ROLLS / 2]!;
  const {uses, chance} = knockout(resolve(specOf({...fight, defender: {...MACHAMP, hp}})), ATTACKER)!;
  expect(uses).toBe(1);
  expect(toNumber(chance)).toBe(damages.filter(value => value >= hp).length / ROLLS);
});

function bided(roll: number): number {
  const set = (species: string, ability: string, move: string): PokemonSet =>
    ({
      name: species,
      species,
      item: '',
      ability,
      moves: [move],
      nature: 'Serious',
      evs: {hp: 252, atk: 252, def: 0, spa: 252, spd: 0, spe: 4},
      ivs: {hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31},
      level: 100,
    }) as unknown as PokemonSet;
  const battle = new SimBattle({
    formatid: 'gen9customgame' as never,
    seed: SEED as never,
    p1: {name: 'p1', team: [set('Snorlax', 'Thick Fat', 'bide')]},
    p2: {name: 'p2', team: [set('Machamp', 'Guts', 'aquajet')]},
  });
  battle.makeChoices('default', 'default');
  battle.randomChance = ((numerator: number, denominator: number) => numerator >= denominator) as never;
  battle.randomizer = (damage: number) => battle.trunc(battle.trunc(damage * (100 - roll)) / 100);
  const target = battle.p2.active[0]!;
  const before = target.hp;
  for (let turn = 0; turn < 4 && target.hp === before; turn++) battle.makeChoices('default', 'default');
  return before - target.hp;
}

it('releases twice what Bide took over two hits', () => {
  const fight: Fight = {attacker: SNORLAX, defender: MACHAMP, move: 'Bide', reply: 'Aqua Jet'};
  const mine = support(strikeDamage(resolve(specOf(fight)), ATTACKER)).map(({value}) => value);
  const theirs = Array.from({length: ROLLS}, (_value, roll) => bided(roll));
  expect(theirs[0]).toBe(Math.max(...mine));
  expect(theirs[ROLLS - 1]).toBe(Math.min(...mine));
  expect(theirs.every(value => mine.includes(value))).toBe(true);
});

describe('Dragon Darts in doubles', () => {
  const ally: PokemonSpec = {species: 'Mew', ability: 'Synchronize'};
  const darts = (beside: PokemonSpec): number => {
    const fight: Fight = {
      attacker: {species: 'Dragapult', ability: 'Infiltrator'},
      defender: SNORLAX,
      move: 'Dragon Darts',
      gameType: 'doubles',
      partners: {attacker: ally, defender: beside},
    };
    const played = simHits(fight).hits;
    const most = Math.max(...support(strikeDamage(resolve(specOf(fight)), ATTACKER)).map(({value}) => value));
    expect(most).toBe(played.reduce((sum, rolls) => sum + Math.max(...rolls), 0));
    return played.length;
  };

  it('gives each foe one hit', () => {
    expect(darts(ally)).toBe(1);
  });

  it.each<[string, PokemonSpec]>([
    ['has fainted', {...ally, hp: 0}],
    ['is immune', {species: 'Clefable', ability: 'Unaware'}],
  ])('gives the target both hits when its partner %s', (_name, beside) => {
    expect(darts(beside)).toBe(2);
  });
});
