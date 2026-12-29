import {Dex, Battle as SimBattle, type ActiveMove, type Pokemon as SimPokemon, type PokemonSet} from '@pkmn/sim';
import type {Generation} from '@pkmn/data';
import {pastGen} from './dex';
import type {BattleSpec, PokemonSpec} from '../spec';

export const ROLLS = 16;

export type Fight = {
  readonly attacker: PokemonSpec;
  readonly defender: PokemonSpec;
  readonly move: string;
  readonly weather?: string;
  readonly terrain?: string;
  readonly reply?: string;
  readonly gameType?: 'singles' | 'doubles';
  readonly partners?: Partners;
};

export type Partners = {readonly attacker: PokemonSpec; readonly defender: PokemonSpec};

export type Draws = {readonly hundredth?: number; readonly wave?: number};

export type Rules = {readonly gen: Generation; readonly mod?: string; readonly level: number; readonly evs: typeof EVS; readonly idle?: string};

const EVS = {hp: 252, atk: 252, def: 0, spa: 252, spd: 0, spe: 4};

const GEN9: Rules = {gen: pastGen, level: 100, evs: EVS};

export function specOf(
  {attacker, defender, move, weather, terrain, reply, gameType = 'singles', partners}: Fight,
  {gen, level, evs, idle = 'Splash'}: Rules = GEN9
): BattleSpec {
  const user: PokemonSpec = {evs, level, gender: 'M', ...attacker};
  const target: PokemonSpec = {evs, level, gender: 'F', ...defender};
  const sides =
    partners === undefined
      ? {p1: {team: user, action: move}, p2: {team: target, action: reply ?? idle}}
      : {
          p1: {
            team: [user, {evs, level, gender: 'M' as const, ...partners.attacker}],
            active: [0, 1],
            action: [{move, target: {side: 1 as const, position: 0}}, idle],
          },
          p2: {
            team: [target, {evs, level, gender: 'F' as const, ...partners.defender}],
            active: [0, 1],
            action: [reply === undefined ? idle : {move: reply, target: {side: 0 as const, position: 0}}, idle],
          },
        };
  return {
    gen,
    gameType,
    ...sides,
    field: {...(weather === undefined ? {} : {weather}), ...(terrain === undefined ? {} : {terrain})},
  };
}

function simSet(spec: PokemonSpec, move: string, gender: string, {level, evs}: Rules): PokemonSet {
  return {
    name: spec.species,
    species: spec.species,
    item: spec.item ?? '',
    ability: spec.ability ?? '',
    moves: [move],
    nature: 'Serious',
    gender,
    evs: {hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0, ...(spec.evs ?? evs)},
    ivs: {hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31},
    level: spec.level ?? level,
    teraType: spec.teraType ?? '',
  } as unknown as PokemonSet;
}

const GATED_BY_THE_FOE_OR_HISTORY: readonly string[] = ['belch', 'hyperspacefury', 'lastresort', 'suckerpunch', 'thunderclap', 'upperhand'];

const GATED_ON_TRY_MOVE: readonly string[] = ['shelltrap'];

export const COUNTS_EVERY_CALL: readonly string[] = ['furycutter', 'iceball', 'rollout'];

export const CHECKED_ON_THEIR_OWN: readonly string[] = ['ficklebeam', 'finalgambit', 'magnitude', 'present', 'psywave'];

const SEED = 'sodium,00000000000000000000000000000001';

const NEVER_A_SECONDARY = 99;

const LEAST_WAVE = 50;

const TOO_HEAVY_TO_LIFT = 2000;

const FORMATS = {singles: 'gen9customgame', doubles: 'gen9doublescustomgame'} as const;

const UNSEEN: PokemonSpec = {species: 'Magikarp', ability: 'No Ability'};

const QUEUED = {move: {id: 'splash'}};

const SUBSTITUTE = 'substitute';

export function substituteOf({volatiles = []}: PokemonSpec): number | undefined {
  for (const held of volatiles) if (typeof held !== 'string' && held.id === SUBSTITUTE) return held.state?.['hp'] as number;
  return undefined;
}

export function behind(hp: number): Pick<PokemonSpec, 'volatiles'> {
  return {volatiles: [{id: SUBSTITUTE, state: {hp}}]};
}

type Joined = {allies?: unknown[]};

type Landing = {readonly moveData: {type: string}};

export type SimResult = {readonly hits: readonly (readonly number[])[]; readonly felled: boolean; readonly tied: boolean};

type Staged = {readonly battle: SimBattle; readonly user: SimPokemon; readonly target: SimPokemon};

function staged({attacker, defender, move, weather, terrain, gameType = 'singles', partners}: Fight, rules: Rules): Staged {
  const format = FORMATS[gameType];
  const [ally, other] = [partners?.attacker ?? UNSEEN, partners?.defender ?? UNSEEN];
  const paired = gameType === 'doubles';
  const battle = new SimBattle({
    formatid: format as never,
    ...(rules.mod === undefined ? {} : {format: {...Dex.formats.get(format), mod: rules.mod} as never}),
    seed: SEED as never,
    p1: {name: 'p1', team: [simSet(attacker, move, 'M', rules), ...(paired ? [simSet(ally, 'Splash', 'M', rules)] : [])]},
    p2: {name: 'p2', team: [simSet(defender, 'Splash', 'F', rules), ...(paired ? [simSet(other, 'Splash', 'F', rules)] : [])]},
  });
  battle.makeChoices('default', 'default');
  const user = battle.p1.active[0]!;
  const target = battle.p2.active[0]!;
  const present: readonly (readonly [SimPokemon, PokemonSpec])[] = [
    [user, attacker],
    [target, defender],
    ...(paired
      ? ([
          [battle.p1.active[1]!, ally],
          [battle.p2.active[1]!, other],
        ] as const)
      : []),
  ];
  for (const [holder, {boosts}] of present) Object.assign(holder.boosts, boosts);
  if (weather !== undefined) battle.field.setWeather(weather, user);
  if (terrain !== undefined) battle.field.setTerrain(terrain, user);
  for (const [holder, {terastallized}] of present) if (terastallized === true) battle.actions.terastallize(holder);
  for (const [holder, {status}] of present) {
    if (status === undefined) continue;
    holder.status = (typeof status === 'string' ? status : (status as {readonly id: string}).id) as never;
    holder.statusState = battle.initEffectState({id: holder.status, target: holder});
  }
  for (const [holder, spec] of present) {
    const cover = substituteOf(spec);
    if (cover !== undefined) holder.volatiles[SUBSTITUTE] = battle.initEffectState({id: SUBSTITUTE, target: holder, hp: cover});
    holder.hp = spec.hp ?? holder.maxhp;
    if (spec.hp !== 0) continue;
    holder.fainted = true;
    holder.side.totalFainted++;
  }
  return {battle, user, target};
}

function loosened({battle, user, target}: Staged, move: string): ActiveMove {
  const active = battle.dex.getActiveMove(move);
  if (GATED_BY_THE_FOE_OR_HISTORY.includes(active.id)) delete active.onTry;
  if (GATED_ON_TRY_MOVE.includes(active.id)) delete active.onTryMove;
  if (active.id === 'skydrop' && target.getWeight() < TOO_HEAVY_TO_LIFT && target.volatiles[SUBSTITUTE] === undefined) {
    user.volatiles['skydrop'] = battle.initEffectState({id: 'skydrop', target: user, source: target});
    user.volatiles['twoturnmove'] = battle.initEffectState({id: 'twoturnmove', target: user, source: target, duration: 1});
  }
  active.priority = battle.runEvent('ModifyPriority', user, target, active, active.priority) as number;
  return active;
}

function neverByChance(battle: SimBattle): void {
  battle.randomChance = ((numerator: number, denominator: number) => denominator === 100 || numerator >= denominator) as never;
}

export type Returned = {readonly dealt: readonly number[]; readonly hits: number; readonly downed: boolean; readonly felled: boolean};

export function simReturns(fight: Fight, rules: Rules = GEN9): Returned {
  const dealt: number[] = [];
  let hits = 0;
  let downed = false;
  let felled = false;
  for (let roll = 0; roll < ROLLS; roll++) {
    const {battle, user, target} = staged(fight, rules);
    for (const id of ['counter', 'mirrorcoat']) user.addVolatile(id, user);
    battle.queue.willMove = (() => QUEUED) as never;
    battle.onEvent('ChargeMove', battle.format, () => false);
    battle.randomizer = (damage: number) => battle.trunc(battle.trunc(damage * (100 - roll)) / 100);
    neverByChance(battle);
    const draw = battle.random.bind(battle);
    battle.random = (from, to) => (from === 100 && to === undefined ? NEVER_A_SECONDARY : draw(from, to));
    const real = battle.actions.getDamage.bind(battle.actions);
    let taken = 0;
    battle.actions.getDamage = ((source, struck, active, quiet) => {
      if (source === target && struck === user) taken++;
      return real(source, struck, active, quiet);
    }) as typeof battle.actions.getDamage;
    battle.actions.useMove(loosened({battle, user: target, target: user}, fight.reply!), target, {target: user});
    hits = Math.max(hits, taken);
    battle.clearActiveMove(true);
    downed ||= target.hp <= 0;
    let returned = 0;
    battle.actions.getDamage = ((source, struck, active, quiet) => {
      const found = real(source, struck, active, quiet);
      if (source === user && struck === target && typeof found === 'number') returned += Math.floor(found);
      return found;
    }) as typeof battle.actions.getDamage;
    if (user.hp > 0) battle.actions.useMove(loosened({battle, user, target}, fight.move), user, {target});
    felled ||= target.hp <= 0;
    dealt.push(returned);
  }
  return {dealt: dealt.sort((a, b) => a - b), hits, downed, felled};
}

export function simHits(fight: Fight, {hundredth = NEVER_A_SECONDARY, wave}: Draws = {}, rules: Rules = GEN9): SimResult {
  const stage = staged(fight, rules);
  const {battle, user, target} = stage;
  const slower = user.getActionSpeed() >= target.getActionSpeed();
  const tied = user.getActionSpeed() === target.getActionSpeed();
  battle.queue.willMove = (() => (slower ? QUEUED : null)) as never;
  battle.onEvent('ChargeMove', battle.format, () => false);
  const hits: number[][] = [];
  const real = battle.actions.getDamage.bind(battle.actions);
  neverByChance(battle);
  const draw = battle.random.bind(battle);
  battle.random = (from, to) => {
    if (from === LEAST_WAVE && wave !== undefined) return wave;
    return from === 100 && to === undefined ? hundredth : draw(from, to);
  };
  battle.actions.getDamage = ((source, struck, active, quiet) => {
    if (source !== user || struck !== target || typeof active !== 'object') return real(source, struck, active, quiet);
    const rolls: number[] = [];
    let last: ReturnType<typeof real> = 0;
    const joining = (active as unknown as Joined).allies?.slice();
    const boosted = source.stellarBoostedTypes.slice();
    const {stellarBoosted} = active;
    const {hp, item, itemState, lastItem, usedItemThisTurn, ateBerry} = struck;
    for (let roll = ROLLS - 1; roll >= 0; roll--) {
      if (joining !== undefined) (active as unknown as Joined).allies = joining.slice();
      source.stellarBoostedTypes = boosted.slice();
      if (stellarBoosted === undefined) delete active.stellarBoosted;
      Object.assign(struck, {hp, item, itemState, lastItem, usedItemThisTurn, ateBerry});
      battle.randomizer = (damage: number) => battle.trunc(battle.trunc(damage * (100 - roll)) / 100);
      last = real(source, struck, active, quiet);
      if (typeof last !== 'number') return last;
      rolls.push(last);
    }
    hits.push(rolls);
    return last;
  }) as typeof battle.actions.getDamage;
  battle.actions.useMove(loosened(stage, fight.move), user, {target});
  const later = target.side.slotConditions[target.position]?.['futuremove'];
  if (later !== undefined) {
    battle.singleEvent('End', battle.dex.conditions.get('futuremove'), later, target);
    if ((later as unknown as Landing).moveData.type === '') throw new Error('nothing landed');
  }
  return {hits, felled: target.hp <= 0 || user.hp <= 0, tied};
}
