import type {ActionSpec, BattleSpec, PokemonSpec} from '../spec';
import {resolve} from '../spec';
import {support} from '../probability';
import {projectTurn} from '../turn';
import {turnDifference} from './comparison';
import {capGen, gen} from './dex';

const TIMEOUT = 300_000;

const DRAGAPULT: PokemonSpec = {species: 'Dragapult', ability: 'Natural Cure'};

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure'};

const CLEFABLE: PokemonSpec = {species: 'Clefable', ability: 'Natural Cure'};

const SNORLAX: PokemonSpec = {species: 'Snorlax', ability: 'Natural Cure'};

const TERAPAGOS: PokemonSpec = {species: 'Terapagos-Terastal', ability: 'Tera Shell'};

type Pair = readonly [PokemonSpec, PokemonSpec];

type Actions = readonly [ActionSpec | string, ActionSpec | string];

function singles(p1: PokemonSpec, p1Action: string, p2: PokemonSpec, p2Action = 'Splash'): BattleSpec {
  return {gen, p1: {team: p1, action: p1Action}, p2: {team: p2, action: p2Action}};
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

function commanded(ours: Actions, theirs: Actions, dondozo: Partial<PokemonSpec> = {}): BattleSpec {
  return pairs(
    [
      {species: 'Tatsugiri', ability: 'Commander', volatiles: ['commanding']},
      {species: 'Dondozo', ability: 'Oblivious', volatiles: ['commanded'], boosts: {atk: 2, def: 2, spa: 2, spd: 2, spe: 2}, ...dondozo},
    ],
    ours,
    [DRAGAPULT, BLISSEY],
    theirs
  );
}

const CASES: {readonly [name: string]: BattleSpec} = {
  'armor tail guards its partner from a priority move': pairs(
    [DRAGAPULT, CLEFABLE],
    [at('Quick Attack', 1, 1), 'Splash'],
    [{...BLISSEY, ability: 'Armor Tail'}, SNORLAX],
    ['Splash', 'Splash']
  ),
  'armor tail lets its own partner’s priority move through': pairs(
    [DRAGAPULT, CLEFABLE],
    ['Splash', 'Splash'],
    [{...BLISSEY, ability: 'Armor Tail'}, SNORLAX],
    ['Splash', at('Quick Attack', 1, 0)]
  ),
  'mold breaker passes armor tail': singles({...DRAGAPULT, ability: 'Mold Breaker'}, 'Quick Attack', {...BLISSEY, ability: 'Armor Tail'}),
  'queenly majesty holds back a prankster perish song': singles({...DRAGAPULT, ability: 'Prankster'}, 'Perish Song', {...BLISSEY, ability: 'Queenly Majesty'}),
  'queenly majesty lets a prankster rain dance through': singles({...DRAGAPULT, ability: 'Prankster'}, 'Rain Dance', {...BLISSEY, ability: 'Queenly Majesty'}),
  'dazzling lets a prankster move on its user through': singles({...DRAGAPULT, ability: 'Prankster'}, 'Swords Dance', {...BLISSEY, ability: 'Dazzling'}),
  'stalwart follows its target across an ally switch': pairs(
    [{...DRAGAPULT, ability: 'Stalwart'}, CLEFABLE],
    [at('Tackle', 1, 0), 'Splash'],
    [BLISSEY, SNORLAX],
    ['Ally Switch', 'Splash']
  ),
  'a move without stalwart hits whoever an ally switch puts in its target’s place': pairs(
    [DRAGAPULT, CLEFABLE],
    [at('Tackle', 1, 0), 'Splash'],
    [BLISSEY, SNORLAX],
    ['Ally Switch', 'Splash']
  ),
  'stalwart is pressured by the target it keeps, not the one it ignores': pairs(
    [{...DRAGAPULT, ability: 'Stalwart'}, CLEFABLE],
    [at('Tackle', 1, 1), 'Splash'],
    [{...BLISSEY, ability: 'Pressure'}, SNORLAX],
    ['Follow Me', 'Splash']
  ),
  'long reach keeps its item from pickpocket': singles({...DRAGAPULT, ability: 'Long Reach', item: 'Leftovers'}, 'Tackle', {...BLISSEY, ability: 'Pickpocket'}),
  'sticky hold keeps its item from pickpocket': singles({...DRAGAPULT, ability: 'Sticky Hold', item: 'Leftovers'}, 'Tackle', {...BLISSEY, ability: 'Pickpocket'}),
  'a move that ignores abilities takes past sticky hold': singles(
    {...DRAGAPULT, ability: 'Magician'},
    'Sunsteel Strike',
    {...BLISSEY, ability: 'Sticky Hold', item: 'Leftovers'}
  ),
  'sticky hold lets go once its holder faints': singles({...DRAGAPULT, ability: 'Magician'}, 'Tackle', {...BLISSEY, ability: 'Sticky Hold', item: 'Leftovers', hp: 1}),
  'corrosion poisons a poison type through a secondary': singles({...DRAGAPULT, ability: 'Corrosion'}, 'Sludge Bomb', {species: 'Muk', ability: 'Natural Cure'}),
  'corrosion lets toxic orb poison its own poison-type holder': singles({species: 'Salazzle', ability: 'Corrosion', item: 'Toxic Orb'}, 'Splash', BLISSEY),
  'sheer force keeps color change from answering': singles({...DRAGAPULT, ability: 'Sheer Force'}, 'Flamethrower', {...BLISSEY, ability: 'Color Change'}),
  'color change answers a move without a secondary under sheer force': singles(
    {...DRAGAPULT, ability: 'Sheer Force'},
    'Dragon Claw',
    {...BLISSEY, ability: 'Color Change'}
  ),
  'color change takes the type before its holder moves': singles(DRAGAPULT, 'Flamethrower', {...BLISSEY, ability: 'Color Change'}, 'Water Gun'),
  'mold breaker ignores heavy metal on its target': singles({...DRAGAPULT, ability: 'Mold Breaker'}, 'Low Kick', {...BLISSEY, ability: 'Heavy Metal'}),
  'light metal lightens a heavy slam user': singles({...DRAGAPULT, ability: 'Light Metal'}, 'Heavy Slam', {species: 'Pikachu', ability: 'Natural Cure'}),
  'steadfast raises speed on a flinch from a secondary': singles(DRAGAPULT, 'Iron Head', {...BLISSEY, ability: 'Steadfast'}, 'Tackle'),
  'tera shell resists every hit of a move that hits twice': singles(DRAGAPULT, 'Dual Wingbeat', TERAPAGOS),
  'tera shell lets a move through once its holder is hurt': singles(DRAGAPULT, 'Close Combat', {...TERAPAGOS, hp: 150}),
  'tera shell takes the super-effective boost off collision course': singles(DRAGAPULT, 'Collision Course', TERAPAGOS),
  'mold breaker passes tera shell': singles({...DRAGAPULT, ability: 'Mold Breaker'}, 'Close Combat', TERAPAGOS),
  'dancer sends a fiery dance back at its user': singles(DRAGAPULT, 'Fiery Dance', {...SNORLAX, ability: 'Dancer'}),
  'dancer copies a feather dance onto its user': singles(DRAGAPULT, 'Feather Dance', {...BLISSEY, ability: 'Dancer'}),
  'a paralysed dancer may fail to copy': singles(DRAGAPULT, 'Swords Dance', {...BLISSEY, ability: 'Dancer', status: 'par'}),
  'dancer does not copy a dance that did nothing': singles({...DRAGAPULT, boosts: {atk: 6}}, 'Swords Dance', {...BLISSEY, ability: 'Dancer'}),
  'an ally dancer copies a fiery dance at the same foe': pairs(
    [DRAGAPULT, {...CLEFABLE, ability: 'Dancer'}],
    [at('Fiery Dance', 1, 1), 'Splash'],
    [BLISSEY, SNORLAX],
    ['Splash', 'Splash']
  ),
  'a dancer copies before a swords dance user’s foe moves': singles(DRAGAPULT, 'Swords Dance', {...SNORLAX, ability: 'Dancer'}, 'Tackle'),
  'persistent stretches gravity': {...singles({...DRAGAPULT, ability: 'Persistent'}, 'Gravity', BLISSEY), gen: capGen},
  'persistent stretches safeguard': {...singles({...DRAGAPULT, ability: 'Persistent'}, 'Safeguard', BLISSEY), gen: capGen},
  'persistent stretches trick room': {...singles({...DRAGAPULT, ability: 'Persistent'}, 'Trick Room', BLISSEY), gen: capGen},
  'imposter on the bench does nothing': {
    gen,
    p1: {team: DRAGAPULT, action: 'Tackle'},
    p2: {team: [BLISSEY, {species: 'Ditto', ability: 'Imposter', moves: ['Splash']}], action: 'Splash'},
  },
  'emergency exit with no one to come in does nothing': singles(DRAGAPULT, 'Tackle', {...BLISSEY, ability: 'Emergency Exit', hp: 340}),
  'infiltrator passes light screen': {
    gen,
    p1: {team: {...DRAGAPULT, ability: 'Infiltrator'}, action: 'Dragon Pulse'},
    p2: {team: SNORLAX, action: 'Splash', conditions: ['lightscreen']},
  },
  'infiltrator passes aurora veil': {
    gen,
    p1: {team: {...DRAGAPULT, ability: 'Infiltrator'}, action: 'Tackle'},
    p2: {team: BLISSEY, action: 'Splash', conditions: ['auroraveil']},
  },
  'infiltrator passes safeguard': {
    gen,
    p1: {team: {...DRAGAPULT, ability: 'Infiltrator'}, action: 'Thunder Wave'},
    p2: {team: BLISSEY, action: 'Splash', conditions: ['safeguard']},
  },
  'infiltrator passes mist': {
    gen,
    p1: {team: {...DRAGAPULT, ability: 'Infiltrator'}, action: 'Growl'},
    p2: {team: BLISSEY, action: 'Splash', conditions: ['mist']},
  },
  'air balloon lifts its holder over a ground move': singles(DRAGAPULT, 'Earthquake', {...BLISSEY, item: 'Air Balloon'}),
  'air balloon pops on a knockout': singles(DRAGAPULT, 'Tackle', {...BLISSEY, item: 'Air Balloon', hp: 1}),
  'a popped air balloon unburdens its holder': singles(DRAGAPULT, 'Tackle', {...BLISSEY, ability: 'Unburden', item: 'Air Balloon'}, 'Tackle'),
  'air balloon pops on the first of two hits': singles(DRAGAPULT, 'Dual Wingbeat', {...BLISSEY, item: 'Air Balloon'}),
  'gravity grounds an air balloon holder, and the hit pops it': {
    gen,
    p1: {team: DRAGAPULT, action: 'Earthquake'},
    p2: {team: {...SNORLAX, item: 'Air Balloon'}, action: 'Tackle'},
    field: {pseudoWeather: ['gravity']},
  },
  'magic room keeps leftovers from healing': {
    gen,
    p1: {team: DRAGAPULT, action: 'Tackle'},
    p2: {team: {...BLISSEY, item: 'Leftovers'}, action: 'Splash'},
    field: {pseudoWeather: ['magicroom']},
  },
  'magic room releases a choice lock': {
    gen,
    p1: {team: {...DRAGAPULT, item: 'Choice Band', moves: ['Tackle', 'Dragon Claw'], volatiles: [{id: 'choicelock', state: {move: 'tackle'}}]}, action: 'Dragon Claw'},
    p2: {team: BLISSEY, action: 'Splash'},
    field: {pseudoWeather: ['magicroom']},
  },
  'magic room set mid-turn stops a slower sitrus berry': singles(
    {...DRAGAPULT, moves: ['Magic Room']},
    'Magic Room',
    {...SNORLAX, item: 'Sitrus Berry', hp: 200},
    'Splash'
  ),
  'a second magic room ends the first': {
    gen,
    p1: {team: DRAGAPULT, action: 'Magic Room'},
    p2: {team: {...BLISSEY, item: 'Leftovers'}, action: 'Splash'},
    field: {pseudoWeather: ['magicroom']},
  },
  'wonder room swaps the defence a special move meets': {
    gen,
    p1: {team: DRAGAPULT, action: 'Dragon Pulse'},
    p2: {team: SNORLAX, action: 'Splash'},
    field: {pseudoWeather: ['wonderroom']},
  },
  'wonder room keeps boosts on the stat they were raised on': {
    gen,
    p1: {team: DRAGAPULT, action: 'Tackle'},
    p2: {team: {...BLISSEY, boosts: {def: 2}}, action: 'Splash'},
    field: {pseudoWeather: ['wonderroom']},
  },
  'wonder room set mid-turn changes the next hit': singles(DRAGAPULT, 'Wonder Room', {...SNORLAX, moves: ['Tackle']}, 'Tackle'),
  'wonder room swaps the defence confusion hits': {
    gen,
    p1: {team: {...DRAGAPULT, volatiles: [{id: 'confusion', state: {time: 3}}]}, action: 'Splash'},
    p2: {team: BLISSEY, action: 'Splash'},
    field: {pseudoWeather: ['wonderroom']},
  },
  'protean acts once a switch-in': singles({...DRAGAPULT, ability: 'Protean', abilityState: {protean: true}}, 'Tackle', BLISSEY),
  'protean changes type before protect stops the move': singles({...DRAGAPULT, ability: 'Protean'}, 'Tackle', BLISSEY, 'Protect'),
  'protean leaves its holder open to what its new type cannot block': singles(
    {...DRAGAPULT, ability: 'Protean'},
    'Tackle',
    {...SNORLAX, moves: ['Shadow Ball']},
    'Shadow Ball'
  ),
  'protean changes type for a status move': singles({...DRAGAPULT, ability: 'Protean'}, 'Swords Dance', BLISSEY),
  'protean changes type for a protect that holds': singles({...DRAGAPULT, ability: 'Protean'}, 'Protect', BLISSEY, 'Tackle'),
  'protean leaves the type alone when fake out fails': {
    gen,
    turn: 3,
    p1: {team: {...DRAGAPULT, ability: 'Protean', activeTurns: 2}, action: 'Fake Out'},
    p2: {team: BLISSEY, action: 'Splash'},
  },
  'libero leaves the type alone when protect fails its stall roll': singles(
    {...DRAGAPULT, ability: 'Libero', volatiles: [{id: 'stall', state: {counter: 3}}]},
    'Protect',
    BLISSEY,
    'Tackle'
  ),
  'a substitute stops thunder wave': singles(DRAGAPULT, 'Thunder Wave', {...BLISSEY, volatiles: [{id: 'substitute', state: {hp: 100}}]}),
  'a sound move drops a stat through a substitute': singles(DRAGAPULT, 'Growl', {...BLISSEY, volatiles: [{id: 'substitute', state: {hp: 100}}]}),
  'infiltrator inflicts through a substitute': singles(
    {...DRAGAPULT, ability: 'Infiltrator'},
    'Thunder Wave',
    {...BLISSEY, volatiles: [{id: 'substitute', state: {hp: 100}}]}
  ),
  'a substitute breaks and keeps the rest of the hit off its holder': singles(DRAGAPULT, 'Shadow Ball', {...SNORLAX, volatiles: [{id: 'substitute', state: {hp: 20}}]}),
  'a substitute takes the secondary along with the hit': singles(DRAGAPULT, 'Thunderbolt', {...SNORLAX, volatiles: [{id: 'substitute', state: {hp: 115}}]}),
  'a substitute keeps rough skin from answering': singles(DRAGAPULT, 'Tackle', {...BLISSEY, ability: 'Rough Skin', volatiles: [{id: 'substitute', state: {hp: 162}}]}),
  'recoil and drain count what the substitute took': singles(
    {...DRAGAPULT, moves: ['Double-Edge', 'Drain Punch'], hp: 200},
    'Drain Punch',
    {...SNORLAX, volatiles: [{id: 'substitute', state: {hp: 31}}]}
  ),
  'double-edge recoil counts what the substitute took': singles(DRAGAPULT, 'Double-Edge', {...SNORLAX, volatiles: [{id: 'substitute', state: {hp: 30}}]}),
  'a resist berry stays uneaten behind a substitute': singles(
    DRAGAPULT,
    'Astonish',
    {species: 'Gengar', ability: 'Natural Cure', item: 'Kasib Berry', volatiles: [{id: 'substitute', state: {hp: 200}}]}
  ),
  'life orb and close combat still answer a hit on a substitute': singles(
    {...DRAGAPULT, item: 'Life Orb', moves: ['Close Combat']},
    'Close Combat',
    {...SNORLAX, volatiles: [{id: 'substitute', state: {hp: 115}}]}
  ),
  'magician takes from a substitute holder': singles({...DRAGAPULT, ability: 'Magician'}, 'Tackle', {...BLISSEY, item: 'Leftovers', volatiles: [{id: 'substitute', state: {hp: 162}}]}),
  'a disguise behind a substitute stays out of the hit': singles(DRAGAPULT, 'Shadow Ball', {species: 'Mimikyu', ability: 'Disguise', volatiles: [{id: 'substitute', state: {hp: 60}}]}),
  'an ice face behind a substitute stays out of the hit': singles(DRAGAPULT, 'Tackle', {species: 'Eiscue', ability: 'Ice Face', volatiles: [{id: 'substitute', state: {hp: 60}}]}),
  'an air balloon pops behind a substitute': singles(DRAGAPULT, 'Tackle', {...BLISSEY, item: 'Air Balloon', volatiles: [{id: 'substitute', state: {hp: 162}}]}),
  'a commanding tatsugiri takes no action and nothing hits it': commanded(['Splash', at('Tackle', 1, 0)], [at('Tackle', 0, 0), 'Splash']),
  'a spread move keeps its spread modifier past a commanding tatsugiri': commanded(['Splash', 'Splash'], ['Hyper Voice', 'Splash']),
  'perish song misses a commanding tatsugiri': commanded(['Splash', 'Splash'], ['Perish Song', 'Splash']),
  'the command ends once dondozo faints, and tatsugiri can be hit': commanded(
    ['Splash', 'Splash'],
    [at('Tackle', 0, 1), at('Tackle', 0, 0)],
    {hp: 1}
  ),
  'an embodied ogerpon keeps its boost and does not embody again': singles(
    {species: 'Ogerpon-Teal-Tera', ability: 'Embody Aspect (Teal)', teraType: 'Grass', terastallized: true, abilityState: {embodied: true}, boosts: {spe: 1}},
    'Tackle',
    BLISSEY
  ),
  'tera keeps the stab of its holder’s own types': singles({...DRAGAPULT, teraType: 'Fairy', terastallized: true}, 'Dragon Claw', BLISSEY),
  'tera into one of its own types doubles stab': singles({...DRAGAPULT, teraType: 'Dragon', terastallized: true}, 'Dragon Claw', BLISSEY),
  'adaptability on a matching tera type': singles({...DRAGAPULT, ability: 'Adaptability', teraType: 'Dragon', terastallized: true}, 'Dragon Claw', BLISSEY),
  'a weak move of the tera type is raised to 60 power': singles({...DRAGAPULT, teraType: 'Normal', terastallized: true}, 'Tackle', BLISSEY),
  'a priority move of the tera type is not raised': singles({...DRAGAPULT, teraType: 'Normal', terastallized: true}, 'Quick Attack', BLISSEY),
  'a tera type sets what a hit meets': singles(DRAGAPULT, 'Shadow Ball', {...BLISSEY, teraType: 'Ghost', terastallized: true}),
  'arceus holding the plate its forme names matches': singles(DRAGAPULT, 'Close Combat', {species: 'Arceus-Water', ability: 'Multitype', item: 'Splash Plate'}),
};

describe('the abilities that had no handler answer the way the sim does', () => {
  for (const [name, spec] of Object.entries(CASES)) it(name, () => expect(turnDifference(spec)).toBeNull(), TIMEOUT);
});

describe('the abilities that had no handler refuse what they cannot follow', () => {
  it('refuses a terastallized ogerpon that has not embodied its aspect', () => {
    const spec = singles({species: 'Ogerpon-Teal-Tera', ability: 'Embody Aspect (Teal)', teraType: 'Grass', terastallized: true}, 'Tackle', BLISSEY);
    expect(() => projectTurn(resolve(spec))).toThrow(/not yet embodied/);
  });

  it('refuses an arceus whose forme disagrees with its plate', () => {
    expect(() => projectTurn(resolve(singles(DRAGAPULT, 'Tackle', {species: 'Arceus-Fire', ability: 'Multitype'})))).toThrow(
      /takes its type from its item, which makes it Normal, not Fire/
    );
    expect(() =>
      projectTurn(resolve(singles(DRAGAPULT, 'Tackle', {species: 'Arceus', ability: 'Multitype', item: 'Flame Plate'})))
    ).toThrow(/makes it Fire, not Normal/);
  });

  it('agrees on an emergency exit handed over mid-turn while a Pokemon waits to come in', () => {
    const spec: BattleSpec = {
      gen,
      p1: {team: {...DRAGAPULT, ability: 'Emergency Exit'}, action: 'Skill Swap'},
      p2: {team: [BLISSEY, {...CLEFABLE, moves: ['Splash']}], action: 'Splash'},
    };
    expect(turnDifference(spec)).toBeNull();
  }, 300_000);

  it('refuses two dancers of the same speed', () => {
    const spec = pairs(
      [DRAGAPULT, CLEFABLE],
      ['Swords Dance', 'Splash'],
      [
        {...BLISSEY, ability: 'Dancer'},
        {...BLISSEY, ability: 'Dancer'},
      ],
      ['Splash', 'Splash']
    );
    expect(() => projectTurn(resolve(spec))).toThrow(/two Dancers with the same speed/);
  });
});

describe('the abilities that had no handler change what they should', () => {
  it('stalwart keeps its aim on the foe that ally switch moved', () => {
    const tracked = support(projectTurn(resolve(CASES['stalwart follows its target across an ally switch']!)));
    const blind = support(projectTurn(resolve(CASES['a move without stalwart hits whoever an ally switch puts in its target’s place']!)));
    const hurt = (entries: typeof tracked) => entries.map(({value}) => value.vitals.sides[1].pokemon.map(member => member.hp).join('/')).sort();
    expect(hurt(tracked)).not.toEqual(hurt(blind));
  });
});
