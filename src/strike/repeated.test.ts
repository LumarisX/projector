import {Battle as SimBattle, PRNG, type PokemonSet} from '@pkmn/sim';
import {pastGen} from '../test/dex';
import {behind, substituteOf} from '../test/striking';
import {toNumber} from '../probability';
import {resolve, type PokemonSpec} from '../spec';
import {participant} from '../state';
import {knockout} from './strike';

const ATTACKER = participant(0, 0);

const TIMEOUT = 120_000;

const BATTLES = 700;

const WITHIN = 0.065;

const NEVER_A_SECONDARY = 99;

const NO_EVS = {hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0};

function setOf(spec: PokemonSpec, move: string): PokemonSet {
  return {
    name: spec.species,
    species: spec.species,
    item: spec.item ?? '',
    ability: spec.ability ?? '',
    moves: [move],
    nature: 'Serious',
    gender: 'M',
    evs: {...NO_EVS, ...spec.evs},
    ivs: {hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31},
    level: spec.level ?? 100,
    teraType: spec.teraType ?? '',
  } as unknown as PokemonSet;
}

type Case = {readonly attacker: PokemonSpec; readonly move: string; readonly defender: PokemonSpec; readonly weather?: string};

function fallsBy({attacker, move, defender, weather}: Case, uses: number): readonly number[] {
  const fallen = Array<number>(uses).fill(0);
  const prng = new PRNG('sodium,00000000000000000000000000000001' as never);
  for (let battles = 0; battles < BATTLES; battles++) {
    const battle = new SimBattle({
      formatid: 'gen9customgame' as never,
      seed: `${prng.random(65536)},${prng.random(65536)},${prng.random(65536)},${prng.random(65536)}` as never,
      p1: {name: 'p1', team: [setOf(attacker, move)]},
      p2: {name: 'p2', team: [setOf(defender, 'Splash')]},
    });
    battle.makeChoices('default', 'default');
    const user = battle.p1.active[0]!;
    const target = battle.p2.active[0]!;
    if (defender.status !== undefined) {
      target.status = defender.status as never;
      target.statusState = battle.initEffectState({id: target.status, target});
    }
    const cover = substituteOf(defender);
    if (cover !== undefined) target.volatiles['substitute'] = battle.initEffectState({id: 'substitute', target, hp: cover});
    if (weather !== undefined) battle.field.setWeather(weather, user);
    const chance = battle.randomChance.bind(battle);
    battle.randomChance = (numerator, denominator) => {
      if (battle.activeMove === null) return chance(numerator, denominator);
      return denominator === 100 || (denominator === 2 && chance(numerator, denominator));
    };
    const draw = battle.random.bind(battle);
    battle.random = (from, to) => (from === 100 && to === undefined ? NEVER_A_SECONDARY : draw(from, to));
    const field = battle.fieldEvent.bind(battle);
    let rested = false;
    battle.fieldEvent = ((id: string, ...rest: []) => {
      if (id === 'Residual') rested = true;
      return field(id, ...rest);
    }) as typeof battle.fieldEvent;
    for (let turn = 0; turn < uses && target.hp > 0; turn++) {
      user.hp = user.maxhp;
      user.clearStatus();
      user.clearBoosts();
      rested = false;
      battle.makeChoices(turn === 0 && attacker.terastallized === true ? 'move 1 terastallize' : 'move 1', 'default');
      if (target.hp <= 0) for (let use = rested ? turn + 1 : turn; use < uses; use++) fallen[use]!++;
    }
  }
  return fallen.map(count => count / BATTLES);
}

const HITTER: PokemonSpec = {species: 'Mew', ability: 'Synchronize'};

const SNORLAX: PokemonSpec = {species: 'Snorlax', ability: 'Immunity'};

function hitting(move: string, defender: Partial<PokemonSpec>, attacker: Partial<PokemonSpec> = {}): Case {
  return {attacker: {...HITTER, ...attacker}, move, defender: {...SNORLAX, level: 75, ...defender}};
}

const CASES: {readonly [name: string]: Case} = {
  'Spectral Thief against Stamina': hitting('Spectral Thief', {species: 'Mudsdale', ability: 'Stamina', evs: {hp: 252, def: 252}}),
  'Knock Off taking Leftovers': hitting('Knock Off', {species: 'Snorlax', item: 'Leftovers', evs: {hp: 252, def: 252}}),
  'Knock Off taking a Sitrus Berry before it is eaten': hitting('Knock Off', {item: 'Sitrus Berry', evs: {hp: 252, def: 252}}),
  'Knock Off failing to take from Sticky Hold': hitting('Knock Off', {
    species: 'Muk',
    ability: 'Sticky Hold',
    item: 'Leftovers',
    evs: {hp: 252, def: 252},
  }),
  'Bug Bite eating a Sitrus Berry': hitting('Bug Bite', {item: 'Sitrus Berry', evs: {hp: 252, def: 252}}),
  'Incinerate burning a Sitrus Berry': hitting('Incinerate', {item: 'Sitrus Berry', evs: {hp: 252}}),
  'Thief taking Leftovers': hitting('Thief', {item: 'Leftovers', evs: {hp: 252, def: 252}}),
  'Thief with its hands full': hitting('Thief', {item: 'Leftovers', evs: {hp: 252, def: 252}}, {item: 'Muscle Band'}),
  'Smelling Salts curing what doubled it': hitting('Smelling Salts', {
    species: 'Slowbro',
    ability: 'Oblivious',
    status: 'par',
    evs: {hp: 252, def: 252},
  }),
  'Clear Smog levelling Stamina': hitting('Clear Smog', {species: 'Mudsdale', ability: 'Stamina', level: 60}),
  'Thousand Arrows bringing down a flier': hitting('Thousand Arrows', {species: 'Zapdos', ability: 'Pressure', level: 100, evs: {hp: 252, def: 252}}),
  'Trump Card running low': hitting('Trump Card', {species: 'Slowbro', ability: 'Oblivious', level: 70, evs: {hp: 252, spd: 100}}),
  'Power-Up Punch twice over': hitting(
    'Power-Up Punch',
    {species: 'Slowbro', ability: 'Oblivious', level: 60},
    {species: 'Kangaskhan', ability: 'Parental Bond'}
  ),
  'a Substitute in the way': hitting('Strength', {species: 'Slowbro', ability: 'Oblivious', ...behind(60)}),
  'a Substitute the first hit may not break': hitting('Strength', {species: 'Slowbro', ability: 'Oblivious', ...behind(92)}),
  'a Substitute over Leftovers': hitting('Strength', {item: 'Leftovers', evs: {hp: 252, def: 252}, ...behind(80)}),
  'a Substitute broken by the first of two hits': hitting('Dual Wingbeat', {species: 'Slowbro', ability: 'Oblivious', ...behind(40)}),
  'a Substitute that wears down over many hits': hitting('Bullet Seed', {species: 'Snorlax', evs: {hp: 252}, ...behind(100)}),
  'a Substitute keeping Knock Off from an item': hitting('Knock Off', {item: 'Leftovers', evs: {hp: 252, def: 252}, ...behind(60)}),
  'a Substitute keeping a Kee Berry uneaten': hitting('Strength', {species: 'Slowbro', ability: 'Oblivious', item: 'Kee Berry', ...behind(60)}),
  'a Substitute keeping Stamina still': hitting('Strength', {species: 'Mudsdale', ability: 'Stamina', level: 60, ...behind(40)}),
  'a Substitute under Parental Bond': hitting(
    'Strength',
    {species: 'Slowbro', ability: 'Oblivious', ...behind(90)},
    {species: 'Kangaskhan', ability: 'Parental Bond'}
  ),
  'a Substitute over a disguise': hitting(
    'Strength',
    {species: 'Mimikyu', ability: 'Disguise', level: 100, evs: {hp: 252, def: 252}, ...behind(50)},
    {ability: 'Scrappy'}
  ),
  'a Substitute that Infiltrator ignores': hitting('Strength', {species: 'Slowbro', ability: 'Oblivious', ...behind(60)}, {ability: 'Infiltrator'}),
  'Dry Skin drinking the rain': {...hitting('Strength', {species: 'Toxicroak', ability: 'Dry Skin', evs: {hp: 252, def: 252}}), weather: 'raindance'},
  'Dry Skin under an umbrella': {
    ...hitting('Strength', {species: 'Toxicroak', ability: 'Dry Skin', item: 'Utility Umbrella', evs: {hp: 252, def: 252}}),
    weather: 'raindance',
  },
  'a plain target': hitting('Strength', {species: 'Slowbro', ability: 'Oblivious'}),
  'a Kee Berry after a physical hit': hitting('Strength', {species: 'Slowbro', ability: 'Oblivious', item: 'Kee Berry'}),
  'a Kee Berry with Ripen': hitting('Strength', {species: 'Slowbro', ability: 'Ripen', item: 'Kee Berry'}),
  'a Maranga Berry after a special hit': hitting('Dragon Pulse', {species: 'Slowbro', ability: 'Oblivious', item: 'Maranga Berry'}),
  'a Ganlon Berry with Gluttony': hitting('Strength', {species: 'Slowbro', ability: 'Gluttony', item: 'Ganlon Berry'}),
  'an Apicot Berry with Gluttony': hitting('Dragon Pulse', {species: 'Slowbro', ability: 'Gluttony', item: 'Apicot Berry'}),
  'a Liechi Berry against Foul Play': hitting('Foul Play', {species: 'Snorlax', ability: 'Gluttony', item: 'Liechi Berry'}),
  'an Enigma Berry': hitting('Megahorn', {species: 'Slowbro', ability: 'Oblivious', item: 'Enigma Berry', evs: {def: 252}}),
  'an Enigma Berry through Cheek Pouch': hitting('Aura Sphere', {
    species: 'Greedent',
    ability: 'Cheek Pouch',
    item: 'Enigma Berry',
    evs: {hp: 252, spd: 252},
  }),
  'a resist berry through Cheek Pouch': hitting('Aura Sphere', {
    species: 'Greedent',
    ability: 'Cheek Pouch',
    item: 'Chople Berry',
    evs: {hp: 252, spd: 252},
  }),
  'a Sticky Barb nobody takes': hitting('Dragon Pulse', {species: 'Slowbro', ability: 'Oblivious', item: 'Sticky Barb'}),
  'a Sticky Barb taken on contact': hitting('Strength', {species: 'Slowbro', ability: 'Oblivious', item: 'Sticky Barb'}),
  'a Sticky Barb the attacker has no room for': hitting(
    'Strength',
    {species: 'Slowbro', ability: 'Oblivious', item: 'Sticky Barb'},
    {item: 'Leftovers'}
  ),
  'a White Herb under Weak Armor': hitting('Strength', {species: 'Vanilluxe', ability: 'Weak Armor', item: 'White Herb', evs: {hp: 252, def: 252}}),
  'a White Herb after both hits': hitting('Dual Wingbeat', {
    species: 'Vanilluxe',
    ability: 'Weak Armor',
    item: 'White Herb',
    evs: {hp: 252, def: 252},
  }),
  'Harvest with a Sitrus Berry': hitting('Dragon Pulse', {species: 'Exeggutor', ability: 'Harvest', item: 'Sitrus Berry', evs: {hp: 252, spd: 252}}),
  'Shed Skin': hitting('Strength', {species: 'Dragonair', ability: 'Shed Skin', evs: {hp: 252, def: 252}}),
  'a Grassy Seed under Seed Sower': hitting('Strength', {species: 'Arboliva', ability: 'Seed Sower', item: 'Grassy Seed', evs: {hp: 252, def: 252}}),
  'a Normal Gem spent on the first hit': hitting('Strength', {level: 100}, {item: 'Normal Gem'}),
  'a Normal Gem and Acrobatics': hitting('Acrobatics', {}, {item: 'Flying Gem'}),
  'a Metronome building up': hitting('Dragon Pulse', {evs: {hp: 252, spd: 252}}, {item: 'Metronome'}),
  'Fury Cutter building up': hitting('Fury Cutter', {}, {species: 'Scizor', ability: 'Technician'}),
  'Echoed Voice building up': hitting('Echoed Voice', {evs: {hp: 252, spd: 252}}, {species: 'Porygon-Z', ability: 'Adaptability'}),
  'Rollout building up': hitting('Rollout', {evs: {hp: 252, def: 252}}, {species: 'Golem', ability: 'Sturdy'}),
  'a Stellar attacker boosting its type once': hitting(
    'Dragon Pulse',
    {species: 'Slowbro', ability: 'Oblivious'},
    {teraType: 'Stellar', terastallized: true}
  ),
  'a Stellar attacker raising a weak move once': hitting(
    'Swift',
    {},
    {species: 'Persian', ability: 'Limber', teraType: 'Stellar', terastallized: true}
  ),
  Present: hitting('Present', {species: 'Slowbro', ability: 'Oblivious'}, {species: 'Delibird', ability: 'Hustle', evs: {atk: 252}}),
  'Shell Side Arm drawing its side on a tie': hitting(
    'Shell Side Arm',
    {species: 'Mew', ability: 'Fur Coat'},
    {species: 'Slowbro-Galar', ability: 'Quick Draw'}
  ),
  'Poison Touch': hitting('Strength', {species: 'Slowbro', ability: 'Oblivious'}, {species: 'Muk', ability: 'Poison Touch'}),
  'Moody left out of the count': hitting('Night Shade', {species: 'Glalie', ability: 'Moody'}),
  'a Minior losing its shell': hitting('Strength', {species: 'Minior', ability: 'Shields Down', evs: {hp: 252, def: 252}}),
  'an Eiscue losing its face': hitting('Strength', {species: 'Eiscue', ability: 'Ice Face', evs: {hp: 252, def: 252}}),
  'a terastallized attacker raising a weak move': hitting(
    'Swift',
    {},
    {species: 'Persian', ability: 'Limber', teraType: 'Normal', terastallized: true}
  ),
};

describe('repeated uses knock out as often as they do in the sim', () => {
  for (const [name, fight] of Object.entries(CASES)) {
    it(
      name,
      () => {
        const {attacker, move, defender, weather} = fight;
        const battle = resolve({
          gen: pastGen,
          p1: {team: attacker, action: move},
          p2: {team: defender, action: 'Splash'},
          ...(weather === undefined ? {} : {field: {weather}}),
        });
        const found = knockout(battle, ATTACKER, {within: 8});
        expect(found).not.toBeNull();
        expect(found!.uses).toBeGreaterThan(1);
        const shares = fallsBy(fight, found!.uses);
        expect(shares[found!.uses - 2]).toBe(0);
        expect(Math.abs(shares[found!.uses - 1]! - toNumber(found!.chance))).toBeLessThan(WITHIN);
      },
      TIMEOUT
    );
  }
});
