import type {ActionSpec, BattleSpec, PokemonSpec} from '../spec';
import {turnDifference} from './comparison';
import {gen} from './dex';

const TIMEOUT = 300_000;

const DRAGAPULT: PokemonSpec = {species: 'Dragapult', ability: 'Natural Cure'};

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure'};

const GARCHOMP: PokemonSpec = {species: 'Garchomp', ability: 'Natural Cure'};

const REGISTEEL: PokemonSpec = {species: 'Registeel', ability: 'Clear Body'};

const SNORLAX: PokemonSpec = {species: 'Snorlax', ability: 'Natural Cure'};

const ASLEEP = {id: 'slp', state: {time: 2, startTime: 3}};

const SITRUS_DUE = {berry: 'Sitrus Berry', counter: 1};

const MAXED = {atk: 6, def: 6, spa: 6, spd: 6, spe: 6};

const FLOORED = {atk: -6, def: -6, spa: -6, spd: -6, spe: -6};

type Pair = readonly [PokemonSpec, PokemonSpec];

type Actions = readonly [ActionSpec | string, ActionSpec | string];

function singles(p1: PokemonSpec, p1Action: string, p2: PokemonSpec, p2Action = 'Splash', weather?: string): BattleSpec {
  const spec: BattleSpec = {gen, p1: {team: p1, action: p1Action}, p2: {team: p2, action: p2Action}};
  return weather === undefined ? spec : {...spec, field: {weather}};
}

function pairs(p1: Pair, p1Actions: Actions, p2: Pair, p2Actions: Actions): BattleSpec {
  return {
    gen,
    gameType: 'doubles',
    p1: {team: [...p1], active: [0, 1], action: [...p1Actions]},
    p2: {team: [...p2], active: [0, 1], action: [...p2Actions]},
  };
}

const CASES: {readonly [name: string]: BattleSpec} = {
  'healer may cure its burned partner': pairs([{...BLISSEY, ability: 'Healer'}, {...GARCHOMP, status: 'brn'}], ['Splash', 'Splash'], [DRAGAPULT, REGISTEEL], [
    'Splash',
    'Splash',
  ]),
  'healer leaves its own status alone': pairs([{...BLISSEY, ability: 'Healer', status: 'brn'}, GARCHOMP], ['Splash', 'Splash'], [DRAGAPULT, REGISTEEL], [
    'Splash',
    'Splash',
  ]),
  'bad dreams hurts both sleeping foes': pairs([{...DRAGAPULT, ability: 'Bad Dreams'}, GARCHOMP], ['Splash', 'Splash'], [
    {...BLISSEY, status: ASLEEP},
    {...REGISTEEL, status: ASLEEP},
  ], ['Splash', 'Splash']),
  'bad dreams passes over a foe that is awake': pairs([{...DRAGAPULT, ability: 'Bad Dreams'}, GARCHOMP], ['Splash', 'Splash'], [
    {...BLISSEY, status: ASLEEP},
    REGISTEEL,
  ], ['Splash', 'Splash']),
  'bad dreams spares a sleeping ally': pairs([{...DRAGAPULT, ability: 'Bad Dreams'}, {...GARCHOMP, status: ASLEEP}], ['Splash', 'Splash'], [BLISSEY, REGISTEEL], [
    'Splash',
    'Splash',
  ]),
  'bad dreams does not reach past magic guard': singles({...DRAGAPULT, ability: 'Bad Dreams'}, 'Splash', {...BLISSEY, ability: 'Magic Guard', status: ASLEEP}),
  'bad dreams knocks out a sleeping foe and ends the battle': singles({...DRAGAPULT, ability: 'Bad Dreams'}, 'Splash', {...BLISSEY, status: ASLEEP, hp: 1}),
  'moody with every stat maxed only lowers one': singles({...BLISSEY, ability: 'Moody', boosts: MAXED}, 'Splash', DRAGAPULT),
  'moody with every stat at its floor only raises one': singles({...BLISSEY, ability: 'Moody', boosts: FLOORED}, 'Splash', DRAGAPULT),
  'moody never lowers the stat it raised': singles({...BLISSEY, ability: 'Moody', boosts: {atk: 6, def: 6, spa: 6, spd: -6}}, 'Splash', DRAGAPULT),
  'moody raising a stat one short of its cap stops at the cap': singles({...BLISSEY, ability: 'Moody', boosts: {atk: 5}}, 'Splash', DRAGAPULT),
  'harvest always regrows in the sun': singles(DRAGAPULT, 'Tackle', {...BLISSEY, ability: 'Harvest', item: 'Sitrus Berry', hp: 360}, 'Splash', 'sunnyday'),
  'shed skin rolls once against sleep': singles(DRAGAPULT, 'Tackle', {...BLISSEY, ability: 'Shed Skin', status: ASLEEP}),
  'harvest regrows a berry eaten on an earlier turn': singles(DRAGAPULT, 'Splash', {...BLISSEY, ability: 'Harvest', lastItem: 'Sitrus Berry', hp: 600}),
  'cud chew eats again once its counter runs out': singles(DRAGAPULT, 'Splash', {...BLISSEY, ability: 'Cud Chew', lastItem: 'Sitrus Berry', chewing: SITRUS_DUE, hp: 300}),
  'cud chew counts down a berry eaten last turn': singles(DRAGAPULT, 'Splash', {...BLISSEY, ability: 'Cud Chew', lastItem: 'Sitrus Berry', chewing: {...SITRUS_DUE, counter: 2}, hp: 300}),
  'cud chew eats twice in a turn when the weather made it eat': singles(DRAGAPULT, 'Splash', {...BLISSEY, ability: 'Cud Chew', item: 'Sitrus Berry', hp: 360}, 'Splash', 'sandstorm'),
  'cud chew eats again past unnerve': singles({...DRAGAPULT, ability: 'Unnerve'}, 'Splash', {...BLISSEY, ability: 'Cud Chew', lastItem: 'Sitrus Berry', chewing: SITRUS_DUE, hp: 300}),
  'cud chew chews a resist berry for nothing': singles({...DRAGAPULT, moves: ['Aura Sphere']}, 'Aura Sphere', {...BLISSEY, ability: 'Cud Chew', item: 'Chople Berry'}),
  'cheek pouch heals a third when a resist berry is eaten': singles({...DRAGAPULT, moves: ['Aura Sphere']}, 'Aura Sphere', {...BLISSEY, ability: 'Cheek Pouch', item: 'Chople Berry', hp: 300}),
  'cheek pouch heals before the hit the resist berry softened lands': singles({...DRAGAPULT, moves: ['Aura Sphere']}, 'Aura Sphere', {...BLISSEY, ability: 'Cheek Pouch', item: 'Chople Berry', hp: 500}),
  'pickup leaves an item spent on an earlier turn': singles({...DRAGAPULT, ability: 'Pickup'}, 'Splash', {...BLISSEY, lastItem: 'Sitrus Berry'}),
  'pickup takes nothing while its holder has an item': singles({...DRAGAPULT, ability: 'Pickup', item: 'Life Orb'}, 'Tackle', {...BLISSEY, item: 'Sitrus Berry', hp: 360}),
  'pickup chooses between two foes that ate this turn': pairs([{...DRAGAPULT, ability: 'Pickup'}, GARCHOMP], ['Hyper Voice', 'Splash'], [
    {...BLISSEY, item: 'Sitrus Berry', hp: 360},
    {...SNORLAX, item: 'Sitrus Berry', hp: 240},
  ], ['Splash', 'Splash']),
};

const FULL_DRAINER: PokemonSpec = {...DRAGAPULT, moves: ['Giga Drain']};

const DRAINER: PokemonSpec = {...FULL_DRAINER, hp: 200};

const OOZE: PokemonSpec = {...BLISSEY, ability: 'Liquid Ooze'};

const OOZING: {readonly [name: string]: BattleSpec} = {
  'liquid ooze hurts a drainer at full hp': singles(FULL_DRAINER, 'Giga Drain', OOZE),
  'liquid ooze still hurts when the drain knocks its holder out': singles(DRAINER, 'Giga Drain', {...OOZE, hp: 1}),
  'liquid ooze can knock the drainer out': singles({...DRAINER, hp: 5}, 'Giga Drain', OOZE),
  'liquid ooze does not reach past magic guard': singles({...DRAINER, ability: 'Magic Guard'}, 'Giga Drain', OOZE),
  'liquid ooze is not broken by mold breaker': singles({...DRAINER, ability: 'Mold Breaker'}, 'Giga Drain', OOZE),
  'a spread drain heals from one foe and hurts from the other': pairs([{...DRAINER, moves: ['Matcha Gotcha']}, GARCHOMP], ['Matcha Gotcha', 'Splash'], [OOZE, REGISTEEL], [
    'Splash',
    'Splash',
  ]),
};

describe('residual abilities answer the way the sim does', () => {
  for (const [name, spec] of Object.entries(CASES)) it(name, () => expect(turnDifference(spec)).toBeNull(), TIMEOUT);
});

describe('liquid ooze answers the way the sim does', () => {
  for (const [name, spec] of Object.entries(OOZING)) it(name, () => expect(turnDifference(spec)).toBeNull(), TIMEOUT);
});
