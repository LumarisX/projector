import {Dex as SimDex, type ModdedDex, type Move as SimMove} from '@pkmn/sim';
import {toID, type ID, type Specie} from '@pkmn/data';
import {ABILITIES} from '../mechanics';
import {actsOnStart} from '../turn';
import {CHAMPIONS_MOD, championsGen} from '../test/champions';
import {pastGen} from '../test/dex';
import {
  CHECKED_ON_THEIR_OWN,
  COUNTS_EVERY_CALL,
  ROLLS,
  behind,
  simHits,
  simReturns,
  specOf,
  substituteOf,
  type Fight,
  type Rules,
} from '../test/striking';
import {support, toNumber, type Distribution} from '../probability';
import {Refused} from '../refuse';
import {resolve, type PokemonSpec} from '../spec';
import {participant} from '../state';
import {BEAT_UP} from './moves';
import {strikeDamage} from './strike';

const ATTACKER = participant(0, 0);
const UNAWARE = 'Unaware';
const DRAGON_DARTS = 'dragondarts';
const FIGHTS = Number(process.env['SWEEP'] ?? 2500);
const SEED = Number(process.env['SEED'] ?? 1);
const FOCUS = process.env['FOCUS']?.split(',');
const TIMEOUT = 120_000;

function sequence(seed: number): (below: number) => number {
  let state = seed | 0;
  return below => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return Math.floor((((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296) * below);
  };
}

let next = sequence(SEED);

function pick<T>(from: readonly T[]): T {
  return from[next(from.length)]!;
}

const UNSETTLED: readonly string[] = ['specialorder', 'trace'];
const READ_AFTER_ITS_HOLDER_FAINTS: readonly string[] = ['Defeatist', 'Sword of Ruin', 'Beads of Ruin', 'Unaware', 'Fairy Aura'];
const CHANGES_WITH_ITS_HEALTH: readonly string[] = ['Schooling', 'Shields Down', 'Zen Mode'];
const DRAWS_ITS_SIDE = 'shellsidearm';
const ORBS: readonly string[] = ['blueorb', 'redorb'];
const CURES_A_STATUS: readonly string[] = ['cheriberry', 'lumberry', 'pechaberry', 'rawstberry'];
const DRESSED: readonly string[] = ['Arceus', 'Silvally'];

const settled = ({id}: {readonly id: ID}): boolean => {
  const entry = ABILITIES[id];
  if (UNSETTLED.includes(id)) return false;
  return entry === undefined || entry.paradox === true || !(actsOnStart(entry) || entry.transformsOnEntry === true);
};

type Pool = Rules & {
  readonly moves: readonly SimMove[];
  readonly species: readonly Specie[];
  readonly abilities: readonly string[];
  readonly items: readonly string[];
  readonly terastallizes: boolean;
};

const ORB = 'Primal';

function poolOf(rules: Rules, dex: ModdedDex): Pool {
  const {gen} = rules;
  return {
    ...rules,
    moves: dex.moves
      .all()
      .filter(move => move.category !== 'Status' && gen.moves.get(move.id) !== undefined && !move.isZ && !move.isMax)
      .filter(move => !Array.isArray(move.multihit) && move.isNonstandard !== 'LGPE' && ![...CHECKED_ON_THEIR_OWN, DRAWS_ITS_SIDE].includes(move.id)),
    species: [...gen.species]
      .filter(({battleOnly, requiredItem, isMega}) => isMega === true || (!battleOnly && !requiredItem))
      .filter(({baseSpecies, forme}) => !DRESSED.includes(baseSpecies) && forme !== ORB),
    abilities: [...gen.abilities].filter(settled).map(({name}) => name),
    items: [...gen.items].filter(({id}) => !ORBS.includes(id)).map(({name}) => name),
    terastallizes: rules.mod === undefined,
  };
}

const GEN9: Rules = {gen: pastGen, level: 100, evs: {hp: 252, atk: 252, def: 0, spa: 252, spd: 0, spe: 4}};

const CHAMPIONS: Rules = {gen: championsGen, mod: CHAMPIONS_MOD, idle: 'Protect', level: 50, evs: {hp: 32, atk: 32, def: 0, spa: 32, spd: 0, spe: 1}};

const types = [...pastGen.types].map(({name}) => name).filter(name => name !== '???' && name !== 'Stellar');
const WEATHERS = ['raindance', 'sunnyday', 'sandstorm', 'snowscape'];
const TERRAINS = ['electricterrain', 'grassyterrain', 'mistyterrain', 'psychicterrain'];
const STATUSES = ['brn', 'par', 'psn', 'tox'];

const BOOSTED = ['atk', 'def', 'spa', 'spd', 'spe'];
const STAGES = [-2, -1, 1, 2, 6];

const UMBRELLA = 'Utility Umbrella';

function someone({species, abilities, items, terastallizes}: Pool): PokemonSpec {
  const chosen = pick(species);
  const own = Object.values(chosen.abilities).filter(name => name && settled({id: toID(name)})) as string[];
  const ability = FOCUS !== undefined && next(2) === 0 ? pick(FOCUS) : next(2) === 0 && own.length > 0 ? pick(own) : pick(abilities);
  const item = chosen.requiredItem ?? (next(4) === 0 ? undefined : items.includes(UMBRELLA) && next(8) === 0 ? UMBRELLA : pick(items));
  const settles = ABILITIES[toID(ability)]?.cures !== undefined || CURES_A_STATUS.includes(toID(item ?? ''));
  return {
    species: chosen.name,
    ability,
    ...(item === undefined ? {} : {item}),
    ...(next(5) === 0 && !settles ? {status: pick(STATUSES)} : {}),
    ...(terastallizes && next(4) === 0 ? {teraType: pick(types), terastallized: true} : {}),
    ...(next(3) === 0 ? {boosts: {[pick(BOOSTED)]: pick(STAGES), [pick(BOOSTED)]: pick(STAGES)}} : {}),
    ...(next(5) === 0 && !CHANGES_WITH_ITS_HEALTH.includes(ability) ? {hp: 1 + next(150)} : {}),
  } as PokemonSpec;
}

const REACHES_ITS_PARTNER: readonly string[] = [
  'Aura Break',
  'Battery',
  'Beads of Ruin',
  'Cloud Nine',
  'Damp',
  'Dark Aura',
  'Dazzling',
  'Fairy Aura',
  'Flower Gift',
  'Friend Guard',
  'Lightning Rod',
  'Minus',
  'Neutralizing Gas',
  'Plus',
  'Power Spot',
  'Steely Spirit',
  'Storm Drain',
  'Sword of Ruin',
  'Tablets of Ruin',
  'Unnerve',
  'Vessel of Ruin',
];

const SHATTERED = 1;
const UNBROKEN = 1000;

function facing(pool: Pool): PokemonSpec {
  const defender = someone(pool);
  return next(6) === 0 ? {...defender, ...behind(next(2) === 0 ? SHATTERED : UNBROKEN)} : defender;
}

function wiredIn(pool: Pool): Partial<Fight> {
  if (next(2) === 0) return {gameType: 'doubles'};
  const partner = (): PokemonSpec => {
    const drawn = someone(pool);
    const reaching = next(3) === 0 ? {ability: pick(REACHES_ITS_PARTNER.filter(name => pool.abilities.includes(name)))} : {};
    return {...drawn, ...reaching, ...(next(8) === 0 ? {hp: 0} : {})};
  };
  return {gameType: 'doubles', partners: {attacker: partner(), defender: partner()}};
}

function projected(fight: Fight, rules: Rules): Distribution<number> {
  return strikeDamage(resolve(specOf(fight, rules)), ATTACKER);
}

function rollsOf(damage: Distribution<number>): readonly number[] {
  return support(damage)
    .flatMap(({value, probability}) => Array<number>(Math.round(toNumber(probability) * ROLLS)).fill(value))
    .sort((a, b) => a - b);
}

const POOLS: [string, Pool][] = [
  ['Gen 9', poolOf(GEN9, SimDex.forGen(9))],
  ['Champions', poolOf(CHAMPIONS, SimDex.mod(CHAMPIONS_MOD as ID))],
];

const GAMES = POOLS.flatMap(([name, pool]) => (['singles', 'doubles'] as const).map(gameType => [name, gameType, pool] as const));

it.each(GAMES)(
  'agrees with the simulator over random fights in %s %s',
  (_name, gameType, pool) => {
    next = sequence(SEED);
    const apart: string[] = [];
    const refused = new Map<string, number>();
    let same = 0;
    for (let fight = 0; fight < FIGHTS; fight++) {
      const move = pick(pool.moves);
      const drawn: Fight = {
        attacker: someone(pool),
        defender: facing(pool),
        move: move.name,
        ...(next(4) === 0 ? {weather: pick(WEATHERS)} : {}),
        ...(next(5) === 0 ? {terrain: pick(TERRAINS)} : {}),
        ...(gameType === 'doubles' ? wiredIn(pool) : {}),
      };
      if (drawn.attacker.ability === 'Parental Bond' && (move.basePowerCallback !== undefined || move.id === 'brine')) continue;
      if (move.multihit === 10 && drawn.attacker.item === 'Loaded Dice') continue;
      if (move.id === BEAT_UP && [drawn.attacker, drawn.partners?.attacker].some(joined => joined?.species.includes('-Mega'))) continue;
      if (move.id === BEAT_UP && drawn.gameType === 'doubles' && drawn.partners === undefined) continue;
      if (move.selfdestruct === 'always' && READ_AFTER_ITS_HOLDER_FAINTS.includes(drawn.attacker.ability ?? '')) continue;
      if (
        gameType === 'doubles' &&
        substituteOf(drawn.defender) !== undefined &&
        [drawn.attacker, drawn.defender].some(({ability}) => ability === UNAWARE)
      )
        continue;
      let damage: Distribution<number>;
      try {
        damage = projected(drawn, pool);
      } catch (error) {
        if (!(error instanceof Refused)) throw new Error(`${JSON.stringify(drawn)}: ${(error as Error).message}`);
        const why = (error as Error).message.replace(/"[^"]*"/g, '_');
        refused.set(why, (refused.get(why) ?? 0) + 1);
        continue;
      }
      const {hits, felled, tied} = simHits(drawn, {}, pool);
      if (tied && move.basePowerCallback !== undefined) continue;
      if (felled && (move.multihit !== undefined || move.id === BEAT_UP || drawn.attacker.ability === 'Parental Bond')) continue;
      if (hits.length > 1 && drawn.attacker.hp !== undefined && drawn.attacker.item?.endsWith('Berry') === true) continue;
      if (hits.length > 1) {
        const least = hits.reduce((sum, rolls) => sum + rolls[0]!, 0);
        const most = hits.reduce((sum, rolls) => sum + rolls[ROLLS - 1]!, 0);
        const dealt = support(damage).map(({value}) => value);
        if (dealt.every(value => value >= least && value <= most)) same++;
        else apart.push(`${hits.length} hits ${Math.min(...dealt)}-${Math.max(...dealt)} sim ${least}-${most} ${JSON.stringify(drawn)}`);
        continue;
      }
      const mine = rollsOf(damage);
      const theirs = [...(hits[0] ?? Array<number>(ROLLS).fill(0))].sort((a, b) => a - b);
      if (COUNTS_EVERY_CALL.includes(move.id) ? theirs[0] === mine[0] : theirs.join() === mine.join()) same++;
      else apart.push(`${mine[0]}-${mine[mine.length - 1]} sim ${theirs[0]}-${theirs[ROLLS - 1]} ${JSON.stringify(drawn)}`);
    }
    if (process.env['REFUSED'] !== undefined) process.stdout.write(`${JSON.stringify([...refused].sort(([, a], [, b]) => b - a).slice(0, 40))}\n`);
    expect(apart).toEqual([]);
    expect(same).toBeGreaterThan(FIGHTS * 0.8);
  },
  TIMEOUT
);

const RETURNS: readonly string[] = ['Comeuppance', 'Counter', 'Metal Burst', 'Mirror Coat'];

it.each(GAMES)(
  'returns the damage taken as the simulator does in %s %s',
  (_name, gameType, pool) => {
    next = sequence(SEED);
    const apart: string[] = [];
    let landed = 0;
    const refused = new Map<string, number>();
    for (let fight = 0; fight < FIGHTS / 8; fight++) {
      const reply = pick(pool.moves);
      const [attacker, defender] = [facing(pool), someone(pool)];
      const drawn: Fight = {
        attacker,
        defender,
        move: pick(RETURNS),
        reply: reply.name,
        ...(gameType === 'doubles' ? wiredIn(pool) : {}),
        ...(next(4) === 0 ? {weather: pick(WEATHERS)} : {}),
      };
      if (reply.id === BEAT_UP && (gameType === 'doubles' || defender.species.includes('-Mega'))) continue;
      if (reply.id === DRAGON_DARTS && gameType === 'doubles' && substituteOf(attacker) !== undefined) continue;
      if (defender.ability === 'Parental Bond' && (reply.basePowerCallback !== undefined || reply.id === 'brine')) continue;
      let damage: Distribution<number>;
      try {
        damage = projected(drawn, pool);
      } catch (error) {
        if (!(error instanceof Refused)) throw new Error(`${JSON.stringify(drawn)}: ${(error as Error).message}`);
        const why = (error as Error).message.replace(/"[^"]*"| from \S+/g, '_');
        refused.set(why, (refused.get(why) ?? 0) + 1);
        continue;
      }
      const {dealt, hits, downed, felled} = simReturns(drawn, pool);
      if (downed || (felled && attacker.ability === 'Parental Bond')) continue;
      const mine = support(damage).map(({value}) => value);
      const alike = hits > 1 ? dealt.every(value => mine.includes(value)) : rollsOf(damage).join() === dealt.join();
      if (!alike) apart.push(`${mine[0]}-${mine[mine.length - 1]} sim ${dealt[0]}-${dealt[ROLLS - 1]} ${JSON.stringify(drawn)}`);
      else if (dealt[ROLLS - 1]! > 0) landed++;
    }
    if (process.env['REFUSED'] !== undefined) process.stdout.write(`${JSON.stringify([...refused, ['landed', landed]])}\n`);
    expect(apart).toEqual([]);
    expect(landed).toBeGreaterThan(FIGHTS / 60);
  },
  TIMEOUT
);
