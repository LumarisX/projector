import {gen} from '../test/dex';
import type {BattleSpec, FieldSpec, PokemonSpec} from '../spec';
import {turnDifference} from '../test/comparison';
import {resolve} from '../spec';
import {projectTurn} from './turn';

const TIMEOUT = 300_000;

const USER: PokemonSpec = {species: 'Garchomp', ability: 'Sand Veil'};

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure'};

const SITRUS: PokemonSpec = {...BLISSEY, item: 'Sitrus Berry'};

function spec(move: string, holder: PokemonSpec, attacker: PokemonSpec = USER, field?: FieldSpec): BattleSpec {
  const base: BattleSpec = {gen, p1: {team: attacker, action: move}, p2: {team: holder, action: 'Splash'}};
  return field === undefined ? base : {...base, field};
}

const SITRUS_CASES: {readonly [what: string]: BattleSpec} = {
  'eaten as soon as a hit drops its holder to half': spec('Tackle', {...SITRUS, hp: 360}),
  'eaten before anything moves when its holder opens under half': spec('Splash', {...SITRUS, hp: 300}),
  'left alone by a hit that keeps its holder over half': spec('Tackle', {...SITRUS, hp: 640}),
  'eaten between the two hits of Double Kick, in time to survive the second': spec('Double Kick', {...SITRUS, hp: 400}),
  'eaten after its holder takes recoil': spec('Double-Edge', BLISSEY, {...USER, item: 'Sitrus Berry', hp: 200}),
  'eaten after recoil even when the hit knocked out the last foe': spec('Double-Edge', {...BLISSEY, hp: 1}, {...USER, item: 'Sitrus Berry', hp: 179}),
  'eaten after Rocky Helmet hurts its holder': spec('Tackle', {...BLISSEY, item: 'Rocky Helmet'}, {...USER, item: 'Sitrus Berry', hp: 200}),
  'eaten at the end of the turn after a burn': spec('Splash', {...SITRUS, hp: 340, status: 'brn'}),
  'eaten in the weather step, before Grassy Terrain lifts its holder back over half': spec('Splash', {...SITRUS, hp: 340}, USER, {
    weather: 'sandstorm',
    terrain: 'grassyterrain',
  }),
  'kept from its holder by a foe with Unnerve': spec('Tackle', {...SITRUS, hp: 360}, {...USER, ability: 'Unnerve'}),
  'eaten under Gluttony at half, as it always is': spec('Tackle', {...SITRUS, ability: 'Gluttony', hp: 360}),
};

const RESIST_CASES: {readonly [what: string]: BattleSpec} = {
  'an Occa Berry left uneaten by a neutral Fire hit': spec('Flamethrower', {...BLISSEY, item: 'Occa Berry'}),
  'a Chilan Berry eaten by a neutral Normal hit': spec('Tackle', {...BLISSEY, item: 'Chilan Berry'}),
  'a Chople Berry softening only the first of two hits': spec('Double Kick', {...BLISSEY, item: 'Chople Berry'}),
  'a Chople Berry kept from its holder by Unnerve': spec('Close Combat', {...BLISSEY, item: 'Chople Berry'}, {...USER, ability: 'Unnerve'}),
  'a Chople Berry on a holder knocked out anyway': spec('Close Combat', {...BLISSEY, item: 'Chople Berry', hp: 1}),
  'a Yache Berry stacked with a screen': {
    gen,
    p1: {team: USER, action: 'Ice Shard'},
    p2: {team: {species: 'Garchomp', ability: 'Sand Veil', item: 'Yache Berry'}, action: 'Splash', conditions: ['reflect']},
  },
  'an Occa Berry against a Life Orb': spec('Flamethrower', {species: 'Venusaur', ability: 'Natural Cure', item: 'Occa Berry'}, {...USER, item: 'Life Orb'}),
};

const LOCK_CASES: {readonly [what: string]: BattleSpec} = {
  'a Choice Scarf locking a holder that knows four moves': spec('Tackle', BLISSEY, {
    ...USER,
    item: 'Choice Scarf',
    moves: ['Tackle', 'Dragon Claw', 'Earthquake', 'Swords Dance'],
  }),
  'a lock kept by using the move it names': spec('Tackle', BLISSEY, {
    ...USER,
    item: 'Choice Band',
    moves: ['Tackle', 'Dragon Claw'],
    volatiles: [{id: 'choicelock', state: {move: 'tackle'}}],
  }),
  'a fully paralysed holder that never locks': spec('Tackle', BLISSEY, {...USER, item: 'Choice Band', status: 'par', moves: ['Tackle', 'Dragon Claw']}),
  'a holder whose Choice Band is picked from its pocket': spec('Tackle', {...BLISSEY, ability: 'Pickpocket'}, {...USER, item: 'Choice Band', moves: ['Tackle', 'Dragon Claw']}),
};

const LENGTH_CASES: {readonly [what: string]: BattleSpec} = {
  'Light Clay lengthening Light Screen': spec('Light Screen', BLISSEY, {...USER, item: 'Light Clay'}),
  'Light Clay on the foe leaving my Reflect at five turns': spec('Reflect', {...BLISSEY, item: 'Light Clay'}),
  'Light Clay leaving a weather move alone': spec('Sunny Day', BLISSEY, {...USER, item: 'Light Clay'}),
};

function refusal(scenario: BattleSpec): string {
  try {
    projectTurn(resolve(scenario));
    return 'answered';
  } catch (error) {
    return (error as Error).message;
  }
}

describe('a Sitrus Berry is eaten exactly when the sim eats it', () => {
  for (const [what, scenario] of Object.entries(SITRUS_CASES)) it(what, () => expect(turnDifference(scenario)).toBeNull(), TIMEOUT);
});

describe('a resist berry halves the hit it is eaten for, and only that hit', () => {
  for (const [what, scenario] of Object.entries(RESIST_CASES)) it(what, () => expect(turnDifference(scenario)).toBeNull(), TIMEOUT);
});

describe('a choice item locks its holder the way the sim does', () => {
  for (const [what, scenario] of Object.entries(LOCK_CASES)) it(what, () => expect(turnDifference(scenario)).toBeNull(), TIMEOUT);

  it('refuses a move the lock rules out', () => {
    const locked = spec('Dragon Claw', BLISSEY, {
      ...USER,
      item: 'Choice Band',
      moves: ['Tackle', 'Dragon Claw'],
      volatiles: [{id: 'choicelock', state: {move: 'tackle'}}],
    });
    expect(refusal(locked)).toMatch(/could not have chosen/);
  });

  it('refuses a lock its holder has no choice item to keep', () => {
    expect(refusal(spec('Tackle', BLISSEY, {...USER, volatiles: [{id: 'choicelock', state: {move: 'tackle'}}]}))).toMatch(/without a choice item/);
  });

  it('refuses a lock on a move its holder does not know', () => {
    const stray = spec('Tackle', BLISSEY, {...USER, item: 'Choice Band', volatiles: [{id: 'choicelock', state: {move: 'dragonclaw'}}]});
    expect(refusal(stray)).toMatch(/does not know/);
  });
});

describe('an item that lengthens what its holder sets answers the way the sim does', () => {
  for (const [what, scenario] of Object.entries(LENGTH_CASES)) it(what, () => expect(turnDifference(scenario)).toBeNull(), TIMEOUT);
});
