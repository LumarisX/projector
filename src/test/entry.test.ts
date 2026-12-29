import type {ActionSpec, BattleSpec, PokemonSpec} from '../spec';
import {resolve} from '../spec';
import {projectTurn} from '../turn';
import {turnDifference} from './comparison';
import {futureGen, gen, pastGen} from './dex';

const TIMEOUT = 300_000;

const DRAGAPULT: PokemonSpec = {species: 'Dragapult', ability: 'Natural Cure'};

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure'};

const CLEFABLE: PokemonSpec = {species: 'Clefable', ability: 'Natural Cure'};

const SNORLAX: PokemonSpec = {species: 'Snorlax', ability: 'Natural Cure'};

const GROUDON: PokemonSpec = {species: 'Groudon', ability: 'Desolate Land'};

const KYOGRE: PokemonSpec = {species: 'Kyogre', ability: 'Primordial Sea'};

const RAYQUAZA: PokemonSpec = {species: 'Rayquaza', ability: 'Delta Stream'};

const STUNFISK: PokemonSpec = {species: 'Stunfisk-Galar', ability: 'Mimicry'};

const PECHARUNT: PokemonSpec = {species: 'Pecharunt', ability: 'Poison Puppeteer'};

type Pair = readonly [PokemonSpec, PokemonSpec];

type Actions = readonly [ActionSpec | string, ActionSpec | string];

function singles(p1: PokemonSpec, p1Action: string, p2: PokemonSpec, p2Action = 'Splash', field?: BattleSpec['field']): BattleSpec {
  const base: BattleSpec = {gen, p1: {team: p1, action: p1Action}, p2: {team: p2, action: p2Action}};
  return field === undefined ? base : {...base, field};
}

function earlier(spec: BattleSpec): BattleSpec {
  return {...spec, gen: pastGen};
}

function future(spec: BattleSpec): BattleSpec {
  return {...spec, gen: futureGen};
}

function withBench(holder: PokemonSpec, move: string, target: PokemonSpec, reply = 'Splash'): BattleSpec {
  return {
    gen,
    p1: {team: holder, action: move},
    p2: {team: [target, {...CLEFABLE, moves: ['Splash']}], action: reply},
  };
}

const ZOROARK: PokemonSpec = {species: 'Zoroark', ability: 'Illusion'};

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

function swapped(holder: string, atStart: PokemonSpec['boosts'] = {}, entering: PokemonSpec['boosts'] = {}): BattleSpec {
  return singles({...DRAGAPULT, ability: 'Intimidate', boosts: entering}, 'Skill Swap', {...BLISSEY, ability: holder, boosts: atStart});
}

const CASES: {readonly [name: string]: BattleSpec} = {
  'rattled answers an intimidate with speed': swapped('Rattled', {atk: -1, spe: 1}),
  'oblivious declines an intimidate': swapped('Oblivious'),
  'own tempo declines an intimidate': swapped('Own Tempo'),
  'clear body declines an intimidate': swapped('Clear Body'),
  'defiant answers an intimidate': swapped('Defiant', {atk: 1}),
  'contrary turns an intimidate into a raise': swapped('Contrary', {atk: 1}),
  'mirror armor sends an intimidate back': swapped('Mirror Armor', {}, {atk: -1}),
  'intimidate reaches both foes in doubles': pairs(
    [
      {...DRAGAPULT, boosts: {atk: -1}},
      {...CLEFABLE, boosts: {atk: -1}},
    ],
    [at('Skill Swap', 1, 0), 'Splash'],
    [{...BLISSEY, ability: 'Intimidate'}, SNORLAX],
    ['Splash', 'Splash']
  ),
  'mirror armor sends both of tickle’s drops back': singles(DRAGAPULT, 'Tickle', {...BLISSEY, ability: 'Mirror Armor'}),
  'mirror armor sends a secondary drop back': singles(DRAGAPULT, 'Snarl', {...BLISSEY, ability: 'Mirror Armor'}),
  'mold breaker passes mirror armor': singles({...DRAGAPULT, ability: 'Mold Breaker'}, 'Growl', {...BLISSEY, ability: 'Mirror Armor'}),
  'mirror armor sends a drop back onto a defiant attacker': singles({...DRAGAPULT, ability: 'Defiant'}, 'Growl', {...BLISSEY, ability: 'Mirror Armor'}),
  'mirror armor leaves its own drops alone': singles(DRAGAPULT, 'Splash', {...BLISSEY, ability: 'Mirror Armor'}, 'Close Combat'),
  'clear amulet keeps mirror armor from sending anything back': singles(DRAGAPULT, 'Growl', {...BLISSEY, ability: 'Mirror Armor', item: 'Clear Amulet'}),
  'soul-heart counts a faint to poison as the battle ends': singles({...DRAGAPULT, ability: 'Soul-Heart'}, 'Splash', {...BLISSEY, hp: 1, status: 'psn'}),
  'soul-heart does not count its own faint': singles(DRAGAPULT, 'Tackle', {...BLISSEY, ability: 'Soul-Heart', hp: 1}),
  'soul-heart counts an ally’s faint': pairs(
    [{...BLISSEY, ability: 'Soul-Heart'}, {...CLEFABLE, hp: 1}],
    ['Splash', 'Splash'],
    [DRAGAPULT, SNORLAX],
    [at('Tackle', 0, 1), 'Splash']
  ),
  'hex doubles against comatose': singles(DRAGAPULT, 'Hex', {...CLEFABLE, ability: 'Comatose'}),
  'bad dreams hurts a comatose foe': singles({...DRAGAPULT, ability: 'Bad Dreams'}, 'Splash', {...BLISSEY, ability: 'Comatose'}),
  'comatose turns away toxic': singles(DRAGAPULT, 'Toxic', {...BLISSEY, ability: 'Comatose'}),
  'poison puppeteer confuses through a secondary poisoning': singles(PECHARUNT, 'Sludge Bomb', BLISSEY),
  'own tempo keeps a puppeteer poisoning from confusing': singles(PECHARUNT, 'Toxic', {...BLISSEY, ability: 'Own Tempo'}),
  'poison puppeteer pulls no strings for any but pecharunt': singles({...DRAGAPULT, ability: 'Poison Puppeteer'}, 'Toxic', BLISSEY),
  'desolate land strengthens fire': singles(DRAGAPULT, 'Flamethrower', GROUDON, 'Splash', {weather: 'desolateland'}),
  'primordial sea strengthens water': singles(DRAGAPULT, 'Surf', KYOGRE, 'Splash', {weather: 'primordialsea'}),
  'rain dance fails under desolate land': singles(DRAGAPULT, 'Rain Dance', GROUDON, 'Splash', {weather: 'desolateland'}),
  'sunny day fails under primordial sea': singles(DRAGAPULT, 'Sunny Day', KYOGRE, 'Splash', {weather: 'primordialsea'}),
  'desolate land stays while another holder stands': singles(GROUDON, 'Tackle', {...GROUDON, hp: 1}, 'Splash', {weather: 'desolateland'}),
  'skill swap carries desolate land across': singles(DRAGAPULT, 'Skill Swap', GROUDON, 'Splash', {weather: 'desolateland'}),
  'gastro acid ends desolate land': singles(DRAGAPULT, 'Gastro Acid', GROUDON, 'Splash', {weather: 'desolateland'}),
  'delta stream keeps weakness policy shut': singles(DRAGAPULT, 'Ice Beam', {...RAYQUAZA, item: 'Weakness Policy'}, 'Splash', {weather: 'deltastream'}),
  'truant acts and marks its next turn': singles({...SNORLAX, ability: 'Truant'}, 'Tackle', BLISSEY),
  'entrainment hands truant to a foe still to move': singles({...DRAGAPULT, ability: 'Truant'}, 'Entrainment', BLISSEY, 'Tackle'),
  'entrainment hands truant to a foe that already moved': singles({...BLISSEY, ability: 'Truant'}, 'Entrainment', DRAGAPULT, 'Tackle'),
  'sleep keeps truant from counting': singles({...SNORLAX, ability: 'Truant', status: {id: 'slp', state: {time: 2, startTime: 3}}}, 'Tackle', BLISSEY),
  'magician wakes unburden': singles({...DRAGAPULT, ability: 'Magician'}, 'Tackle', {...BLISSEY, ability: 'Unburden', item: 'Leftovers'}),
  'unburden wakes even when the item cannot be taken': singles(
    {...DRAGAPULT, ability: 'Magician'},
    'Tackle',
    {...BLISSEY, species: 'Iron Hands', ability: 'Unburden', item: 'Booster Energy'}
  ),
  'scale shot raises nothing once the last foe falls': singles(DRAGAPULT, 'Scale Shot', {...BLISSEY, hp: 1}),
  'gastro acid ends unburden': singles(DRAGAPULT, 'Gastro Acid', {...BLISSEY, ability: 'Unburden', volatiles: ['unburden']}),
  'klutz keeps leftovers from healing': singles(DRAGAPULT, 'Splash', {...BLISSEY, ability: 'Klutz', item: 'Leftovers', hp: 300}),
  'klutz grounds an air balloon': singles(DRAGAPULT, 'Earthquake', {...BLISSEY, ability: 'Klutz', item: 'Air Balloon'}),
  'klutz keeps a choice scarf from speeding': singles({...BLISSEY, ability: 'Klutz', item: 'Choice Scarf'}, 'Tackle', {...CLEFABLE, hp: 1}, 'Tackle'),
  'skill swap hands klutz to a life orb holder': singles({...DRAGAPULT, ability: 'Klutz'}, 'Skill Swap', {...BLISSEY, item: 'Life Orb'}, 'Ice Beam'),
  'mimicry takes the type of a terrain set this turn': earlier(singles(DRAGAPULT, 'Psychic Terrain', STUNFISK)),
  'mimicry returns to its own types as the terrain ends': earlier(
    singles(DRAGAPULT, 'Splash', STUNFISK, 'Splash', {terrain: {id: 'electricterrain', state: {duration: 1}}})
  ),
  'mimicry resets as its holder faints': earlier(singles(DRAGAPULT, 'Tackle', {...STUNFISK, hp: 1}, 'Splash', {terrain: 'electricterrain'})),
  'fire mane strengthens a physical fire move': future(singles({...DRAGAPULT, ability: 'Fire Mane'}, 'Fire Punch', BLISSEY)),
  'fire mane strengthens a weather ball the sun turns fire': future(
    singles({...DRAGAPULT, ability: 'Fire Mane'}, 'Weather Ball', BLISSEY, 'Splash', {weather: 'sunnyday'})
  ),
  'eelevate raises its best stat after a knockout by a move that ignores abilities': future(
    withBench({...DRAGAPULT, ability: 'Eelevate'}, 'Sunsteel Strike', {...BLISSEY, hp: 1})
  ),
  'eelevate keeps its holder out of reach of earthquake': future(singles(DRAGAPULT, 'Earthquake', {...BLISSEY, ability: 'Eelevate'})),
  'eelevate is broken through by mold breaker': future(
    singles({...DRAGAPULT, ability: 'Mold Breaker'}, 'Earthquake', {...BLISSEY, ability: 'Eelevate'})
  ),
  'eelevate raises nothing once the last foe falls': future(singles({...DRAGAPULT, ability: 'Eelevate'}, 'Tackle', {...BLISSEY, hp: 1})),
  'a hit drops a disguise and changes nothing else': withBench(DRAGAPULT, 'Tackle', ZOROARK),
  'gastro acid drops a disguise and changes nothing else': withBench(DRAGAPULT, 'Gastro Acid', ZOROARK),
  'a disguised zoroark still takes a mummy': withBench({...DRAGAPULT, ability: 'Mummy'}, 'Splash', ZOROARK, 'Tackle'),
  'gastro acid on air lock lets the sun wake protosynthesis': singles(
    {...DRAGAPULT, ability: 'Protosynthesis'},
    'Gastro Acid',
    {...BLISSEY, ability: 'Air Lock'},
    'Splash',
    {weather: 'sunnyday'}
  ),
  'gastro acid on cloud nine lets the sun turn a castform': earlier(
    singles({species: 'Castform', ability: 'Forecast'}, 'Gastro Acid', {...BLISSEY, ability: 'Cloud Nine'}, 'Splash', {weather: 'sunnyday'})
  ),
  'air lock taken from under gastro acid turns a castform back': earlier({
    ...pairs(
      [DRAGAPULT, {species: 'Castform', ability: 'Forecast'}],
      [at('Skill Swap', 1, 0), 'Splash'],
      [{...BLISSEY, ability: 'Air Lock', volatiles: ['gastroacid']}, SNORLAX],
      ['Splash', 'Splash']
    ),
    field: {weather: 'sunnyday'},
  }),
  'a mold breaker knockout of the gas still lets the partner’s pastel veil start': pairs(
    [
      {...DRAGAPULT, ability: 'Mold Breaker', item: 'Ability Shield', status: 'psn'},
      {...CLEFABLE, ability: 'Pastel Veil'},
    ],
    [at('Double-Edge', 1, 0), 'Splash'],
    [{species: 'Weezing-Galar', ability: 'Neutralizing Gas', hp: 1}, SNORLAX],
    ['Splash', 'Splash']
  ),
  'skill swap hands cloud nine to a foe and keeps the weather down': singles(
    {...DRAGAPULT, ability: 'Cloud Nine'},
    'Skill Swap',
    BLISSEY,
    'Splash',
    {weather: 'sunnyday'}
  ),
  'download weighs both foes in doubles': pairs(
    [{...DRAGAPULT, ability: 'Download', boosts: {atk: 1}}, CLEFABLE],
    [at('Skill Swap', 1, 0), 'Splash'],
    [BLISSEY, {...SNORLAX, boosts: {def: 2}}],
    ['Splash', 'Splash']
  ),
  'download raises attack against a weaker special defence': singles({...BLISSEY, ability: 'Download', boosts: {spa: 1}}, 'Skill Swap', {
    ...DRAGAPULT,
    boosts: {spd: -2},
  }),
  'an intrepid sword spent before gives nothing again': singles({...DRAGAPULT, ability: 'Intrepid Sword', boosts: {atk: 1}}, 'Skill Swap', {
    ...BLISSEY,
    spent: ['Intrepid Sword'],
  }),
  'an intrepid sword its holder has not spent raises it again': singles(
    {...DRAGAPULT, ability: 'Intrepid Sword', spent: [], boosts: {atk: 1}},
    'Skill Swap',
    {...BLISSEY, ability: 'Natural Cure'},
    'Skill Swap'
  ),
  'supersweet syrup passes over a substitute': singles(
    {...DRAGAPULT, ability: 'Supersweet Syrup', volatiles: [{id: 'substitute', state: {hp: 80}}]},
    'Skill Swap',
    {...BLISSEY, boosts: {evasion: -1}}
  ),
  'mirror armor sends supersweet syrup back': singles({...DRAGAPULT, ability: 'Supersweet Syrup', boosts: {evasion: -1}}, 'Skill Swap', {
    ...BLISSEY,
    ability: 'Mirror Armor',
  }),
  'pastel veil cures its new holder of poison': singles({...DRAGAPULT, ability: 'Pastel Veil'}, 'Skill Swap', {...BLISSEY, status: 'psn'}),
  'pastel veil cures a poisoned ally as it arrives': pairs(
    [{...DRAGAPULT, ability: 'Pastel Veil'}, CLEFABLE],
    [at('Skill Swap', 1, 0), 'Splash'],
    [BLISSEY, {...SNORLAX, status: 'tox'}],
    ['Splash', 'Splash']
  ),
  'a mold breaker user swapping into pastel veil still cures itself': singles(
    {...DRAGAPULT, ability: 'Mold Breaker', status: 'psn'},
    'Skill Swap',
    {...BLISSEY, ability: 'Pastel Veil'}
  ),
  'screen cleaner clears both sides': {
    ...singles({...DRAGAPULT, ability: 'Screen Cleaner'}, 'Skill Swap', BLISSEY),
    p1: {team: {...DRAGAPULT, ability: 'Screen Cleaner'}, action: 'Skill Swap', conditions: ['lightscreen']},
    p2: {team: BLISSEY, action: 'Splash', conditions: ['reflect']},
  },
  'skill swap takes flash fire’s boost away': singles({...DRAGAPULT, ability: 'Flash Fire', volatiles: ['flashfire']}, 'Skill Swap', BLISSEY, 'Splash'),
  'gastro acid ends protosynthesis': singles(
    DRAGAPULT,
    'Gastro Acid',
    {species: 'Flutter Mane', ability: 'Protosynthesis', volatiles: [{id: 'protosynthesis', state: {bestStat: 'spa'}}]},
    'Splash',
    {weather: 'sunnyday'}
  ),
  'skill swap hands unnerve over and frees its old holder to eat': singles(
    {...DRAGAPULT, ability: 'Unnerve', item: 'Sitrus Berry', hp: 200},
    'Skill Swap',
    BLISSEY,
    'Seismic Toss'
  ),
};

describe('entry and status abilities answer the way the sim does', () => {
  for (const [name, spec] of Object.entries(CASES)) it(name, () => expect(turnDifference(spec)).toBeNull(), TIMEOUT);
});

describe('entry and status abilities refuse what they cannot follow', () => {
  it('refuses a trace that would already have copied its foe', () => {
    expect(() => projectTurn(resolve(singles({...DRAGAPULT, ability: 'Trace'}, 'Tackle', BLISSEY)))).toThrow(/no turn starts with it uncopied/);
  });

  it('refuses a strong weather no Pokemon holds', () => {
    expect(() => projectTurn(resolve(singles(DRAGAPULT, 'Tackle', BLISSEY, 'Splash', {weather: 'desolateland'})))).toThrow(/no turn starts that way/);
  });

  it('refuses a tatsugiri beside a dondozo, which commands it', () => {
    const spec = pairs(
      [
        {species: 'Tatsugiri', ability: 'Commander'},
        {species: 'Dondozo', ability: 'Natural Cure'},
      ],
      ['Splash', 'Splash'],
      [DRAGAPULT, BLISSEY],
      ['Splash', 'Splash']
    );
    expect(() => projectTurn(resolve(spec))).toThrow(/commands an allied Dondozo/);
  });
});
