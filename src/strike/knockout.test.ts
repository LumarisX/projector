import {gen} from '../test/dex';
import {fallen, projectLine} from '../line';
import {add, equals, multiply, probabilityWhere, reduce, support, toNumber, type Rational} from '../probability';
import {resolve, type BattleSpec, type PokemonSpec} from '../spec';
import {participant} from '../state';
import {knockout, strikeDamage} from './strike';

const ATTACKER = participant(0, 0);

const TIMEOUT = 120_000;

const GARCHOMP: PokemonSpec = {species: 'Garchomp', ability: 'Natural Cure', evs: {atk: 252}};

function fight(attacker: PokemonSpec, move: string, defender: PokemonSpec): BattleSpec {
  return {
    gen,
    p1: {team: {...attacker, moves: [move]}, action: move},
    p2: {team: {ability: 'Natural Cure', moves: ['Splash'], ...defender}, action: 'Splash'},
  };
}

function lined(spec: BattleSpec, turns: number): Rational {
  const line = projectLine(resolve(spec), () => ({p1: spec.p1.action, p2: spec.p2.action}), turns);
  return probabilityWhere(line[line.length - 1]!, state => fallen(state, 1));
}

function shown(value: Rational | undefined): string {
  if (value === undefined) return 'none';
  const {numerator, denominator} = reduce(value);
  return `${numerator}/${denominator}`;
}

const LINES: {readonly [name: string]: BattleSpec} = {
  'a plain target': fight(GARCHOMP, 'Dragon Claw', {species: 'Snorlax'}),
  'a full-health target under Multiscale': fight(GARCHOMP, 'Dragon Claw', {species: 'Dragonite', ability: 'Multiscale', evs: {hp: 252, def: 252}}),
  'Leftovers between turns': fight(GARCHOMP, 'Dragon Claw', {species: 'Snorlax', item: 'Leftovers', evs: {hp: 252, def: 252}}),
  'a Sitrus Berry eaten at half': fight(GARCHOMP, 'Dragon Claw', {species: 'Snorlax', item: 'Sitrus Berry', evs: {def: 252}}),
  'a Focus Sash': fight(GARCHOMP, 'Dragon Claw', {species: 'Dragapult', item: 'Focus Sash'}),
  Sturdy: fight(GARCHOMP, 'Earthquake', {species: 'Magnezone', ability: 'Sturdy'}),
  'a disguise': fight({...GARCHOMP, ability: 'Natural Cure'}, 'Iron Head', {species: 'Mimikyu', ability: 'Disguise'}),
  'Stamina raising defense': fight(GARCHOMP, 'Dragon Claw', {species: 'Mudsdale', ability: 'Stamina'}),
  'a resist berry spent on the first hit': fight(GARCHOMP, 'Dragon Claw', {species: 'Goodra', item: 'Haban Berry', evs: {hp: 252, def: 252}}),
  'two hits a turn into Multiscale': fight({species: 'Dragapult', ability: 'Natural Cure', evs: {atk: 252}}, 'Dragon Darts', {
    species: 'Dragonite',
    ability: 'Multiscale',
  }),
  'Anger Shell dropping defense at half': fight(GARCHOMP, 'Dragon Claw', {species: 'Klawf', ability: 'Anger Shell', evs: {hp: 252, def: 252}}),
  'a move that rises as the target falls': fight({species: 'Registeel', ability: 'Natural Cure', evs: {atk: 252}}, 'Hard Press', {
    species: 'Blissey',
  }),
};

describe('a knockout chance is the chance a whole projected line gives', () => {
  for (const [name, spec] of Object.entries(LINES)) {
    it(
      `matches turn by turn, for ${name}`,
      () => {
        const found = knockout(resolve(spec), ATTACKER, {crits: 'rolled'});
        expect(found).not.toBeNull();
        if (found!.uses > 1) expect(shown(lined(spec, found!.uses - 1))).toBe('0/1');
        expect(shown(found!.chance)).toBe(shown(lined(spec, found!.uses)));
      },
      TIMEOUT
    );
  }
});

function chanceOf(spec: BattleSpec): string {
  const found = knockout(resolve(spec), ATTACKER);
  return found === null ? 'never' : `${shown(found.chance)} in ${found.uses}`;
}

describe('a knockout leaves out what a damage range leaves out', () => {
  it('ignores a chance critical hit unless asked for it', () => {
    const spec = fight(GARCHOMP, 'Dragon Claw', {species: 'Snorlax'});
    const plain = strikeDamage(resolve(spec), ATTACKER);
    const rolled = strikeDamage(resolve(spec), ATTACKER, {crits: 'rolled'});
    expect(Math.max(...support(rolled).map(({value}) => value))).toBeGreaterThan(Math.max(...support(plain).map(({value}) => value)));
  });

  it('counts a guaranteed critical hit', () => {
    const spec = fight({species: 'Meowscarada', ability: 'Natural Cure'}, 'Flower Trick', {species: 'Snorlax'});
    expect(shown(probabilityWhere(strikeDamage(resolve(spec), ATTACKER), () => true))).toBe('1/1');
    expect(support(strikeDamage(resolve(spec), ATTACKER))).toEqual(support(strikeDamage(resolve(spec), ATTACKER, {crits: 'rolled'})));
  });

  it('never knocks out with False Swipe, or with a move the target is immune to', () => {
    expect(chanceOf(fight(GARCHOMP, 'False Swipe', {species: 'Snorlax', hp: 1}))).toBe('never');
    expect(chanceOf(fight(GARCHOMP, 'Earthquake', {species: 'Corviknight'}))).toBe('never');
  });

  it('is certain when the lowest roll is enough', () => {
    expect(chanceOf(fight(GARCHOMP, 'Dragon Claw', {species: 'Snorlax', hp: 1}))).toBe('1/1 in 1');
  });
});

describe('Fickle Beam doubles three times in ten', () => {
  it('weighs its two powers', () => {
    const spec = fight({species: 'Hydrapple', ability: 'Natural Cure'}, 'Fickle Beam', {species: 'Snorlax'});
    const once = support(strikeDamage(resolve(spec), ATTACKER));
    const lowest = Math.min(...once.map(({value}) => value));
    const doubled = once.filter(({value}) => value > lowest * 1.5);
    const total = doubled.reduce((sum, {probability}) => add(sum, probability), {numerator: 0n, denominator: 1n});
    expect(equals(total, multiply({numerator: 3n, denominator: 1n}, {numerator: 1n, denominator: 10n}))).toBe(true);
  });
});

describe('a multi-hit move weighs its hit counts', () => {
  it('averages three and a tenth hits', () => {
    const once = fight(GARCHOMP, 'Scale Shot', {species: 'Snorlax'});
    const mean = support(strikeDamage(resolve(once), ATTACKER)).reduce((sum, {value, probability}) => sum + value * toNumber(probability), 0);
    const loaded = fight({...GARCHOMP, ability: 'Skill Link'}, 'Scale Shot', {species: 'Snorlax'});
    const five = support(strikeDamage(resolve(loaded), ATTACKER)).reduce((sum, {value, probability}) => sum + value * toNumber(probability), 0);
    expect(mean / (five / 5)).toBeCloseTo(3.1, 5);
  });
});

describe('a White Herb', () => {
  const holding = (ability: string): PokemonSpec => ({species: 'Skarmory', ability, item: 'White Herb'});

  it('changes nothing for a holder whose stats never drop', () => {
    const bare = knockout(resolve(fight(GARCHOMP, 'Rock Slide', {species: 'Skarmory', ability: 'Keen Eye'})), ATTACKER);
    expect(bare).not.toBeNull();
    expect(knockout(resolve(fight(GARCHOMP, 'Rock Slide', holding('Keen Eye'))), ATTACKER)).toEqual(bare);
  });
});

describe('stated stats stand in for the ones a set would give', () => {
  it('hits exactly as hard as the set that has them', () => {
    const real = fight(GARCHOMP, 'Dragon Claw', {species: 'Snorlax'});
    const attack = resolve(real).build.sides[0].team[0]!.stats.atk;
    const stated = fight({species: 'Garchomp', ability: 'Natural Cure', stats: {atk: attack}}, 'Dragon Claw', {species: 'Snorlax'});
    expect(support(strikeDamage(resolve(stated), ATTACKER))).toEqual(support(strikeDamage(resolve(real), ATTACKER)));
  });
});
