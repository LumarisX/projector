import type {ActionSpec, BattleSpec, PokemonSpec} from '../spec';
import {resolve} from '../spec';
import {projectTurn} from '../turn';
import {turnDifference} from './comparison';
import {gen} from './dex';

const TIMEOUT = 300_000;

const DRAGAPULT: PokemonSpec = {species: 'Dragapult', ability: 'Natural Cure'};

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure'};

const GARCHOMP: PokemonSpec = {species: 'Garchomp', ability: 'Rough Skin'};

const REGISTEEL: PokemonSpec = {species: 'Registeel', ability: 'Clear Body'};

const SNORLAX: PokemonSpec = {species: 'Snorlax', ability: 'Thick Fat'};

type Pair = readonly [PokemonSpec, PokemonSpec];

type Actions = readonly [ActionSpec | string, ActionSpec | string];

function knows(pokemon: PokemonSpec, ...moves: readonly string[]): PokemonSpec {
  return {...pokemon, moves};
}

function singles(p1: PokemonSpec, p1Action: string, p2: PokemonSpec, p2Action = 'Splash', weather?: string): BattleSpec {
  const base: BattleSpec = {gen, p1: {team: p1, action: p1Action}, p2: {team: p2, action: p2Action}};
  return weather === undefined ? base : {...base, field: {weather}};
}

function pairs(p1: Pair, p1Actions: Actions, p2: Pair, p2Actions: Actions): BattleSpec {
  return {
    gen,
    gameType: 'doubles',
    p1: {team: [...p1], active: [0, 1], action: [...p1Actions]},
    p2: {team: [...p2], active: [0, 1], action: [...p2Actions]},
  };
}

function at(move: string, side: 0 | 1, position: number): ActionSpec {
  return {move, target: {side, position}};
}

const ABOVE = 260;

const BELOW = 200;

const QUAKE = knows(GARCHOMP, 'Earthquake');

const CLAW = knows(GARCHOMP, 'Dragon Claw');

const CASES: {readonly [name: string]: BattleSpec} = {
  'gastro acid keeps a knocked-out lingering aroma quiet': singles(knows(DRAGAPULT, 'Tackle'), 'Tackle', {
    ...BLISSEY,
    ability: 'Lingering Aroma',
    hp: 1,
    volatiles: ['gastroacid'],
  }),
  'heatproof halves a fire attack': singles(knows(DRAGAPULT, 'Flamethrower'), 'Flamethrower', {...BLISSEY, ability: 'Heatproof'}),
  'heatproof halves its burn': singles(DRAGAPULT, 'Splash', {...BLISSEY, ability: 'Heatproof', status: 'brn'}),
  'mold breaker fire ignores heatproof': singles(knows({...DRAGAPULT, ability: 'Mold Breaker'}, 'Flamethrower'), 'Flamethrower', {...BLISSEY, ability: 'Heatproof'}),
  'overcoat keeps spore off': singles(knows(DRAGAPULT, 'Spore'), 'Spore', {...BLISSEY, ability: 'Overcoat'}),
  'overcoat keeps the sandstorm off': singles(DRAGAPULT, 'Splash', {...BLISSEY, ability: 'Overcoat'}, 'Splash', 'sandstorm'),
  'overcoat on the attacker shrugs off effect spore': singles(knows({...DRAGAPULT, ability: 'Overcoat'}, 'Tackle'), 'Tackle', {...SNORLAX, ability: 'Effect Spore'}),
  'rage powder does not draw an overcoat attacker': pairs([knows({...GARCHOMP, ability: 'Overcoat'}, 'Dragon Claw'), REGISTEEL], [at('Dragon Claw', 1, 0), 'Splash'], [
    BLISSEY,
    knows(SNORLAX, 'Rage Powder'),
  ], ['Splash', 'Rage Powder']),
  'wind rider takes a wind move as attack': singles(knows(DRAGAPULT, 'Icy Wind'), 'Icy Wind', {...BLISSEY, ability: 'Wind Rider'}),
  'wind rider at full attack still takes the wind move': singles(knows(DRAGAPULT, 'Icy Wind'), 'Icy Wind', {...BLISSEY, ability: 'Wind Rider', boosts: {atk: 6}}),
  'wind rider rises when its own tailwind starts': singles(knows({...DRAGAPULT, ability: 'Wind Rider'}, 'Tailwind'), 'Tailwind', BLISSEY),
  'wind rider rises when its partner sets tailwind': pairs([knows(GARCHOMP, 'Tailwind'), {...DRAGAPULT, ability: 'Wind Rider'}], ['Tailwind', 'Splash'], [
    BLISSEY,
    REGISTEEL,
  ], ['Splash', 'Splash']),
  'damp keeps aftermath from hurting': singles(knows({...DRAGAPULT, ability: 'Damp'}, 'Tackle'), 'Tackle', {...SNORLAX, ability: 'Aftermath', hp: 1}),
  'damp on a partner keeps aftermath off': pairs([knows(DRAGAPULT, 'Tackle'), {...REGISTEEL, ability: 'Damp'}], [at('Tackle', 1, 0), 'Splash'], [
    {...SNORLAX, ability: 'Aftermath', hp: 1},
    BLISSEY,
  ], ['Splash', 'Splash']),
  'mold breaker gets past a partner damp to aftermath': pairs([knows({...DRAGAPULT, ability: 'Mold Breaker'}, 'Tackle'), {...REGISTEEL, ability: 'Damp'}], [
    at('Tackle', 1, 0),
    'Splash',
  ], [{...SNORLAX, ability: 'Aftermath', hp: 1}, BLISSEY], ['Splash', 'Splash']),
  'dark aura powers its holder dark move': singles(knows({...DRAGAPULT, ability: 'Dark Aura'}, 'Crunch'), 'Crunch', BLISSEY),
  'dark aura powers a foe dark move too': singles(knows(DRAGAPULT, 'Crunch'), 'Crunch', {...BLISSEY, ability: 'Dark Aura'}),
  'aura break turns dark aura around': singles(knows({...DRAGAPULT, ability: 'Dark Aura'}, 'Crunch'), 'Crunch', {...BLISSEY, ability: 'Aura Break'}),
  'mold breaker gets past aura break to the dark aura': pairs([knows({...DRAGAPULT, ability: 'Mold Breaker'}, 'Crunch'), {...REGISTEEL, ability: 'Dark Aura'}], [
    at('Crunch', 1, 0),
    'Splash',
  ], [{...BLISSEY, ability: 'Aura Break'}, SNORLAX], ['Splash', 'Splash']),
  'two dark auras power once': singles(knows({...DRAGAPULT, ability: 'Dark Aura'}, 'Crunch'), 'Crunch', {...BLISSEY, ability: 'Dark Aura'}),
  'fairy aura powers a fairy move': singles(knows({...DRAGAPULT, ability: 'Fairy Aura'}, 'Moonblast'), 'Moonblast', BLISSEY),
  'anger point maxes attack on a critical hit': singles(knows(GARCHOMP, 'Stone Edge'), 'Stone Edge', {...SNORLAX, ability: 'Anger Point'}),
  'anger point knocked out by the critical hit stays down': singles(knows(GARCHOMP, 'Stone Edge'), 'Stone Edge', {...SNORLAX, ability: 'Anger Point', hp: 1}),
  'berserk rises when a hit takes it below half': singles(QUAKE, 'Earthquake', {...SNORLAX, ability: 'Berserk', hp: ABOVE}),
  'berserk already below half does not rise': singles(QUAKE, 'Earthquake', {...SNORLAX, ability: 'Berserk', hp: BELOW}),
  'berserk holds its sitrus until it has risen': singles(CLAW, 'Dragon Claw', {...SNORLAX, ability: 'Berserk', hp: 300, item: 'Sitrus Berry'}),
  'berserk after a multi-hit move counts every hit': singles(knows(DRAGAPULT, 'Dual Wingbeat'), 'Dual Wingbeat', {...BLISSEY, ability: 'Berserk', hp: 380}),
  'berserk does not rise against sheer force': singles(knows({...GARCHOMP, ability: 'Sheer Force'}, 'Rock Slide'), 'Rock Slide', {...SNORLAX, ability: 'Berserk', hp: ABOVE}),
  'anger shell shifts when a hit takes it below half': singles(QUAKE, 'Earthquake', {...SNORLAX, ability: 'Anger Shell', hp: ABOVE}),
  'anger shell holds its sitrus until it has shifted': singles(CLAW, 'Dragon Claw', {...SNORLAX, ability: 'Anger Shell', hp: 300, item: 'Sitrus Berry'}),
};

describe('the reactive abilities answer the way the sim does', () => {
  for (const [name, spec] of Object.entries(CASES)) it(name, () => expect(turnDifference(spec)).toBeNull(), TIMEOUT);
});

describe('the reactive abilities refuse what they cannot follow', () => {
  it('refuses berserk crossing half under dragon darts, which counts only the last hit', () => {
    const spec = singles(knows(DRAGAPULT, 'Dragon Darts'), 'Dragon Darts', {...SNORLAX, ability: 'Berserk', hp: 300});
    expect(() => projectTurn(resolve(spec))).toThrow(/counts only the last hit/);
  });

  it('refuses a berserk sitrus holder hurting itself in confusion', () => {
    const holder = {...knows(BLISSEY, 'Splash'), ability: 'Berserk', item: 'Sitrus Berry', volatiles: [{id: 'confusion', state: {time: 3}}]};
    expect(() => projectTurn(resolve(singles(DRAGAPULT, 'Splash', holder)))).toThrow(/healing berry held back/);
  });
});
