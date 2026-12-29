import {Dex as SimDex} from '@pkmn/sim';
import {gen, pastGen} from '../test/dex';
import {CHECKED_ON_THEIR_OWN, COUNTS_EVERY_CALL, ROLLS, behind, simHits, specOf, type Fight} from '../test/striking';
import {support, toNumber} from '../probability';
import {Refused} from '../refuse';
import {resolve, type PokemonSpec} from '../spec';
import {participant} from '../state';
import {strikeDamage} from './strike';

const ATTACKER = participant(0, 0);

function projectedRolls(fight: Fight): readonly number[] {
  return support(strikeDamage(resolve(specOf(fight)), ATTACKER))
    .flatMap(({value, probability}) => Array<number>(Math.round(toNumber(probability) * ROLLS)).fill(value))
    .sort((a, b) => a - b);
}

type Outcome = {readonly same: readonly string[]; readonly apart: readonly string[]; readonly refused: readonly string[]};

const damaging = SimDex.forGen(9)
  .moves.all()
  .filter(move => move.category !== 'Status' && pastGen.moves.get(move.id) !== undefined && !move.isZ && !move.isMax)
  .filter(move => !Array.isArray(move.multihit) && move.isNonstandard !== 'LGPE' && !CHECKED_ON_THEIR_OWN.includes(move.id));

function compared(fight: Omit<Fight, 'move'>, moves = damaging.map(({name}) => name)): Outcome {
  const outcome = {same: [] as string[], apart: [] as string[], refused: [] as string[]};
  for (const move of moves) {
    let mine: readonly number[];
    try {
      mine = projectedRolls({...fight, move});
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
      outcome.refused.push(`${move}: ${error.message}`);
      continue;
    }
    const {hits, felled} = simHits({...fight, move});
    if (hits.length > 1 && felled) continue;
    if (hits.length > 1) {
      const least = hits.reduce((sum, rolls) => sum + rolls[0]!, 0);
      const most = hits.reduce((sum, rolls) => sum + rolls[ROLLS - 1]!, 0);
      if (support(strikeDamage(resolve(specOf({...fight, move})), ATTACKER)).every(({value}) => value >= least && value <= most))
        outcome.same.push(move);
      else outcome.apart.push(`${move}: ${hits.length} hits, sim ${least}-${most}`);
      continue;
    }
    if (COUNTS_EVERY_CALL.includes(gen.moves.get(move)?.id ?? move.toLowerCase().replace(/[^a-z]/g, ''))) {
      if (hits[0]?.[0] === mine[0]) outcome.same.push(move);
      else outcome.apart.push(`${move}: projected from ${mine[0]}, sim from ${hits[0]?.[0]}`);
      continue;
    }
    const theirs = [...(hits[0] ?? Array<number>(ROLLS).fill(0))].sort((a, b) => a - b);
    if (theirs.join() === mine.join()) outcome.same.push(move);
    else outcome.apart.push(`${move}: projected ${mine[0]}-${mine[mine.length - 1]}, sim ${theirs[0]}-${theirs[ROLLS - 1]}`);
  }
  return outcome;
}

const FIGHTS: {readonly [name: string]: Omit<Fight, 'move'>} = {
  'a plain pair': {attacker: {species: 'Mew', ability: 'Synchronize'}, defender: {species: 'Blastoise', ability: 'Torrent'}},
  'an item to knock off and a faster target': {
    attacker: {species: 'Snorlax', ability: 'Thick Fat', item: 'Life Orb'},
    defender: {species: 'Gliscor', ability: 'Hyper Cutter', item: 'Leftovers'},
  },
  'an ability that multiplies damage': {
    attacker: {species: 'Scizor', ability: 'Technician', item: 'Choice Band'},
    defender: {species: 'Dragonite', ability: 'Multiscale'},
  },
  'a punching glove': {
    attacker: {species: 'Melmetal', ability: 'Iron Fist', item: 'Punching Glove'},
    defender: {species: 'Zapdos', ability: 'Pressure'},
  },
  rain: {attacker: {species: 'Mew', ability: 'Synchronize'}, defender: {species: 'Swampert', ability: 'Torrent'}, weather: 'raindance'},
  'psychic terrain': {
    attacker: {species: 'Mew', ability: 'Synchronize'},
    defender: {species: 'Swampert', ability: 'Torrent'},
    terrain: 'psychicterrain',
  },
  'a terastallized attacker': {
    attacker: {species: 'Garchomp', ability: 'Rough Skin', teraType: 'Fire', terastallized: true},
    defender: {species: 'Ferrothorn', ability: 'Iron Barbs'},
  },
  'a normal type terastallized with weak moves to raise': {
    attacker: {species: 'Persian', ability: 'Technician', teraType: 'Normal', terastallized: true},
    defender: {species: 'Slowbro', ability: 'Oblivious'},
  },
  'a Sheer Force attacker': {
    attacker: {species: 'Nidoking', ability: 'Sheer Force', item: 'Life Orb'},
    defender: {species: 'Blastoise', ability: 'Torrent'},
  },
  'a Contrary attacker charging up': {
    attacker: {species: 'Serperior', ability: 'Contrary'},
    defender: {species: 'Blastoise', ability: 'Torrent'},
  },
  'a target with Water Bubble': {
    attacker: {species: 'Mew', ability: 'Synchronize'},
    defender: {species: 'Araquanid', ability: 'Water Bubble'},
  },
  'a target with Damp and boosts to steal': {
    attacker: {species: 'Mew', ability: 'Synchronize'},
    defender: {species: 'Quagsire', ability: 'Damp', boosts: {def: 2, atk: 1}},
  },
  'a target whose Quark Drive the terrain charges': {
    attacker: {species: 'Mew', ability: 'Synchronize'},
    defender: {species: 'Iron Hands', ability: 'Quark Drive'},
    terrain: 'electricterrain',
  },
  'a target weighing too much to lift': {
    attacker: {species: 'Mew', ability: 'Synchronize'},
    defender: {species: 'Metagross', ability: 'Clear Body'},
  },
  'a berry to give and a type to share': {
    attacker: {species: 'Mew', ability: 'Synchronize', item: 'Watmel Berry'},
    defender: {species: 'Slowking', ability: 'Oblivious', status: 'par'},
  },
  'a sleeping flier': {
    attacker: {species: 'Garchomp', ability: 'Rough Skin'},
    defender: {species: 'Zapdos', ability: 'Pressure', status: {id: 'slp', state: {startTime: 3, time: 3}}},
  },
  'a Thick Club': {
    attacker: {species: 'Marowak-Alola', ability: 'Rock Head', item: 'Thick Club'},
    defender: {species: 'Blastoise', ability: 'Torrent'},
  },
  'Clamperl with its two treasures': {
    attacker: {species: 'Clamperl', ability: 'Rattled', item: 'Deep Sea Tooth', evs: {hp: 252, atk: 252, spa: 252, spe: 252}},
    defender: {species: 'Clamperl', ability: 'Rattled', item: 'Deep Sea Scale'},
  },
  'Ditto with Metal Powder': {
    attacker: {species: 'Ditto', ability: 'Limber', item: 'Quick Powder', evs: {hp: 252, atk: 252, spd: 4}},
    defender: {species: 'Ditto', ability: 'Limber', item: 'Metal Powder'},
  },
  'a Stellar attacker': {
    attacker: {species: 'Garchomp', ability: 'Rough Skin', teraType: 'Stellar', terastallized: true},
    defender: {species: 'Blastoise', ability: 'Torrent'},
  },
  'a Stellar Terapagos into a terastallized target': {
    attacker: {species: 'Terapagos', ability: 'Tera Shift', teraType: 'Stellar', terastallized: true},
    defender: {species: 'Blastoise', ability: 'Torrent', teraType: 'Steel', terastallized: true},
  },
  'a terastallized Ogerpon': {
    attacker: {species: 'Ogerpon-Hearthflame', ability: 'Mold Breaker', item: 'Hearthflame Mask', teraType: 'Fire', terastallized: true},
    defender: {species: 'Blastoise', ability: 'Torrent'},
  },
  'an umbrella over the target in the rain': {
    attacker: {species: 'Mew', ability: 'Synchronize'},
    defender: {species: 'Blastoise', ability: 'Torrent', item: 'Utility Umbrella'},
    weather: 'raindance',
  },
  'an umbrella over the user in the sun': {
    attacker: {species: 'Charizard', ability: 'Solar Power', item: 'Utility Umbrella'},
    defender: {species: 'Blastoise', ability: 'Torrent'},
    weather: 'sunnyday',
  },
  'an umbrella over the target in the sun': {
    attacker: {species: 'Koraidon', ability: 'Orichalcum Pulse'},
    defender: {species: 'Blastoise', ability: 'Torrent', item: 'Utility Umbrella'},
    weather: 'sunnyday',
  },
  'a Substitute that breaks': {
    attacker: {species: 'Mew', ability: 'Synchronize'},
    defender: {species: 'Blastoise', ability: 'Torrent', item: 'Wacan Berry', ...behind(1)},
  },
  'a Substitute that holds': {
    attacker: {species: 'Mew', ability: 'Synchronize'},
    defender: {species: 'Blastoise', ability: 'Torrent', item: 'Wacan Berry', ...behind(1000)},
  },
  'Infiltrator past a Substitute': {
    attacker: {species: 'Dragapult', ability: 'Infiltrator'},
    defender: {species: 'Blastoise', ability: 'Torrent', item: 'Wacan Berry', ...behind(1)},
  },
  'a Mimikyu behind a Substitute': {
    attacker: {species: 'Mew', ability: 'Synchronize'},
    defender: {species: 'Mimikyu', ability: 'Disguise', ...behind(1000)},
  },
  'Libero sharing a type only before it changes': {
    attacker: {species: 'Raichu-Alola', ability: 'Libero'},
    defender: {species: 'Electrode', ability: 'Aftermath'},
  },
  'a Normal Gem': {
    attacker: {species: 'Snorlax', ability: 'Thick Fat', item: 'Normal Gem'},
    defender: {species: 'Blastoise', ability: 'Torrent'},
  },
  'an Iron Ball dragging down a flying target': {
    attacker: {species: 'Mew', ability: 'Synchronize'},
    defender: {species: 'Zapdos', ability: 'Pressure', item: 'Iron Ball'},
  },
  'a Ring Target on a ghost': {
    attacker: {species: 'Mew', ability: 'Synchronize', item: 'Muscle Band'},
    defender: {species: 'Skeledirge', ability: 'Blaze', item: 'Ring Target'},
  },
  'a Ring Target on a flying steel type': {
    attacker: {species: 'Mew', ability: 'Synchronize', item: 'Black Belt'},
    defender: {species: 'Skarmory', ability: 'Keen Eye', item: 'Ring Target'},
  },
  Normalize: {attacker: {species: 'Delcatty', ability: 'Normalize'}, defender: {species: 'Tyranitar', ability: 'Unnerve'}},
  'Sturdy and a dark type': {
    attacker: {species: 'Slowbro-Galar', ability: 'Quick Draw'},
    defender: {species: 'Tyranitar', ability: 'Sturdy'},
  },
  'an ice type of a higher level': {
    attacker: {species: 'Mew', ability: 'Synchronize', level: 90},
    defender: {species: 'Glalie', ability: 'Inner Focus'},
  },
  'an ice type of the same level': {attacker: {species: 'Mew', ability: 'Synchronize'}, defender: {species: 'Glalie', ability: 'Inner Focus'}},
  'a Minior behind its shell': {
    attacker: {species: 'Mew', ability: 'Synchronize'},
    defender: {species: 'Minior', ability: 'Shields Down'},
  },
  'a Terapagos that has just come in': {
    attacker: {species: 'Mew', ability: 'Synchronize'},
    defender: {species: 'Terapagos', ability: 'Tera Shift'},
  },
};

describe('one use of a move deals exactly what the sim deals', () => {
  for (const [name, fight] of Object.entries(FIGHTS)) {
    it(`agrees on every roll of every move it answers, for ${name}`, () => {
      const {same, apart, refused} = compared(fight);
      expect(apart).toEqual([]);
      expect(same.length).toBeGreaterThan(400);
      expect(refused.length).toBeLessThan(80);
    });
  }
});

describe('in doubles, a strike is one that lands on the target in view', () => {
  const doubled = (attacker: PokemonSpec, move: string, defender: PokemonSpec, gameType: 'singles' | 'doubles') =>
    support(strikeDamage(resolve({...specOf({attacker, move, defender}), gameType}), ATTACKER)).map(({value}) => value);

  it('aims a move that picks its foe at random', () => {
    const [mew, slowbro] = [
      {species: 'Mew', ability: 'Synchronize'},
      {species: 'Slowbro', ability: 'Oblivious'},
    ];
    expect(doubled(mew, 'Outrage', slowbro, 'doubles')).toEqual(doubled(mew, 'Outrage', slowbro, 'singles'));
  });

  it('gives each foe one of the two darts', () => {
    const [dragapult, slowbro] = [
      {species: 'Dragapult', ability: 'Infiltrator'},
      {species: 'Slowbro', ability: 'Oblivious'},
    ];
    const [one, two] = [doubled(dragapult, 'Dragon Darts', slowbro, 'doubles'), doubled(dragapult, 'Dragon Darts', slowbro, 'singles')];
    expect(Math.max(...two)).toBe(2 * Math.max(...one));
  });

  it('counts a slower Analytic user as moving last', () => {
    const [magnezone, slowbro] = [
      {species: 'Magnezone', ability: 'Analytic', evs: {spe: 0}},
      {species: 'Dragapult', ability: 'Infiltrator'},
    ];
    expect(doubled(magnezone, 'Thunderbolt', slowbro, 'doubles')).toEqual(doubled(magnezone, 'Thunderbolt', slowbro, 'singles'));
  });
});

describe('a move that draws its strength', () => {
  const mew = {species: 'Mew', ability: 'Synchronize', level: 73};
  const slowbro = {species: 'Slowbro', ability: 'Oblivious'};

  it('spreads Magnitude over the seven strengths the sim draws', () => {
    const fight = {attacker: mew, defender: slowbro, move: 'Magnitude'};
    const theirs = new Map<number, number>();
    for (let hundredth = 0; hundredth < 100; hundredth++) {
      for (const roll of simHits(fight, {hundredth}).hits[0]!) theirs.set(roll, (theirs.get(roll) ?? 0) + 1);
    }
    const mine = support(strikeDamage(resolve(specOf(fight)), ATTACKER)).map(({value, probability}) => [
      value,
      Math.round(toNumber(probability) * 100 * ROLLS),
    ]);
    expect(mine.sort(([a], [b]) => a! - b!)).toEqual([...theirs].sort(([a], [b]) => a - b));
  });

  it('spreads Psywave over every share of the level the sim draws', () => {
    const fight = {attacker: mew, defender: slowbro, move: 'Psywave'};
    const theirs = Array.from({length: 101}, (_entry, extra) => Math.floor(simHits(fight, {wave: 50 + extra}).hits[0]![0]!));
    const mine = support(strikeDamage(resolve(specOf(fight)), ATTACKER));
    expect(mine.flatMap(({value, probability}) => Array<number>(Math.round(toNumber(probability) * 101)).fill(value)).sort((a, b) => a - b)).toEqual(
      theirs
    );
  });

  it('raises Trump Card as its uses run out', () => {
    const left = (pp: number) => {
      const {p1, ...rest} = specOf({attacker: mew, defender: slowbro, move: 'Trump Card'});
      const spec = {...rest, p1: {...p1, team: {...(p1.team as PokemonSpec), moves: ['Trump Card'], pp: [pp]}}};
      return Math.max(...support(strikeDamage(resolve(spec), ATTACKER)).map(({value}) => value));
    };
    const powers = [8, 4, 3, 2, 1].map(left);
    expect(powers).toEqual([...powers].sort((a, b) => a - b));
    expect(new Set(powers).size).toBe(5);
  });

  it.each([
    ['Hidden Power', 'Dark'],
    ['Hidden Power Fire', 'Fire'],
  ])('gives %s its type', (move, type) => {
    const weak = {species: type === 'Dark' ? 'Gengar' : 'Scizor', ability: 'Pressure'};
    const fight = {attacker: mew, defender: weak, move};
    expect(projectedRolls(fight)).toEqual([...simHits(fight).hits[0]!].sort((a, b) => a - b));
  });
});

it('uses the current generation', () => {
  expect(gen.num).toBe(9);
});

it.each<[string, string, PokemonSpec]>([
  ['Aura Sphere', 'a raised Attack', {species: 'Iron Valiant', ability: 'Quark Drive', boosts: {atk: 2}}],
  ['Close Combat', 'a raised Attack', {species: 'Iron Valiant', ability: 'Quark Drive', boosts: {atk: 2}}],
  ['Moonblast', 'a raised Speed', {species: 'Flutter Mane', ability: 'Protosynthesis', evs: {spa: 252}, boosts: {spe: 2}}],
  ['Moonblast', 'a lowered Special Attack', {species: 'Flutter Mane', ability: 'Protosynthesis', evs: {spa: 252}, boosts: {spa: -1}}],
])('spends Booster Energy before the stated boosts: %s with %s', (move, _boost, holder) => {
  const fight = {attacker: {...holder, item: 'Booster Energy'}, defender: {species: 'Snorlax', ability: 'Thick Fat'}, move};
  expect(projectedRolls(fight)).toEqual([...simHits(fight).hits[0]!].sort((a, b) => a - b));
});
