import {Battle, Dex, toID} from '@pkmn/sim';
import type {BattleActions, Format, ID, Pokemon, PokemonSet, SparseBoostsTable, StatsTable} from '@pkmn/sim';

export type OracleSet = {
  readonly name: string;
  readonly species: string;
  readonly item: string;
  readonly ability: string;
  readonly moves: readonly string[];
  readonly nature: string;
  readonly gender: string;
  readonly evs: StatsTable;
  readonly ivs: StatsTable;
  readonly level: number;
  readonly happiness: number;
  readonly teraType: string;
};

export type ConditionScalar = number | boolean | string;

export type OracleCondition = {
  readonly id: string;
  readonly state?: {readonly [key: string]: ConditionScalar};
};

export type ActiveState = {
  readonly hp?: number;
  readonly status?: OracleCondition;
  readonly boosts?: SparseBoostsTable;
  readonly volatiles?: readonly OracleCondition[];
  readonly pp?: readonly number[];
  readonly activeTurns?: number;
  readonly lastItem?: string;
  readonly chewing?: {readonly berry: string; readonly counter: number};
  readonly lastMove?: string;
  readonly abilityState?: {readonly [key: string]: string | number | boolean};
  readonly spent?: readonly string[];
  readonly species?: string;
  readonly terastallized?: string;
};

export const SPENT_FLAGS: {readonly [ability: string]: string} = {
  dauntlessshield: 'shieldBoost',
  intrepidsword: 'swordBoost',
  supersweetsyrup: 'syrupTriggered',
};

export const TRACKED_ABILITY_STATE: {readonly [ability: string]: readonly string[]} = {
  gorillatactics: ['choiceLock'],
  slowstart: ['counter'],
  supremeoverlord: ['fallen'],
  battlebond: ['bondTriggered'],
  neutralizinggas: ['ending'],
  protean: ['protean'],
  libero: ['libero'],
  embodyaspectcornerstone: ['embodied'],
  embodyaspecthearthflame: ['embodied'],
  embodyaspectteal: ['embodied'],
  embodyaspectwellspring: ['embodied'],
};

export const UNSET_WHEN_FALSE: readonly string[] = ['ending'];

const ON_THE_POKEMON: readonly string[] = ['bondTriggered'];

export function trackedHome(pokemon: Pokemon, key: string): {[key: string]: unknown} {
  return (ON_THE_POKEMON.includes(key) ? pokemon : pokemon.abilityState) as unknown as {[key: string]: unknown};
}

export const SOURCE_DEPENDENT: readonly string[] = [
  'attract',
  'auroraveil',
  'counter',
  'followme',
  'imprison',
  'lightscreen',
  'lockon',
  'magiccoat',
  'magicroom',
  'mirrorcoat',
  'octolock',
  'partiallytrapped',
  'pursuit',
  'ragepowder',
  'reflect',
  'skydrop',
  'snatch',
  'spotlight',
  'syrupbomb',
  'uproar',
  'wish',
  'yawn',
];

export type BenchState = Pick<ActiveState, 'hp' | 'status'>;

export type OracleSide = {
  readonly team: readonly OracleSet[];
  readonly state?: ActiveState;
  readonly allyState?: ActiveState;
  readonly paired?: boolean;
  readonly conditions?: readonly OracleCondition[];
  readonly bench?: readonly {readonly index: number; readonly state: BenchState}[];
};

export type OracleField = {
  readonly weather?: OracleCondition;
  readonly terrain?: OracleCondition;
  readonly pseudoWeather?: readonly OracleCondition[];
};

export type OracleScenario = {
  readonly formatid?: string;
  readonly mod?: string;
  readonly gameType?: 'doubles';
  readonly turn?: number;
  readonly p1: OracleSide;
  readonly p2: OracleSide;
  readonly field?: OracleField;
  readonly choices: readonly [string, string];
  readonly replacements?: readonly [readonly (string | null)[], readonly (string | null)[]];
};

const SEED = 'sodium,0000000000000000000000000000000000000000000000000000000000000000' as const;

const DEFAULT_FORMAT = 'gen9anythinggoes';

const DOUBLES_FORMAT = 'gen9doublescustomgame';

export const PARTNER = 'Partner';

const STILL: StatsTable = {hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0};

const PERFECT: StatsTable = {hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31};

function partner(level: number): OracleSet {
  return {
    name: PARTNER,
    species: 'Shuckle',
    item: '',
    ability: 'Ball Fetch',
    moves: ['Protect'],
    nature: 'Serious',
    gender: 'M',
    evs: STILL,
    ivs: PERFECT,
    level,
    happiness: 255,
    teraType: 'Bug',
  };
}

export const PARTNER_CHOICE = 'move 1';

const SLOWEST_PARTNER = 1;

const SLOWER_PARTNER = 50;

function withPartner(team: readonly OracleSet[], level: number): readonly OracleSet[] {
  const [lead, ...bench] = team;
  if (lead === undefined) throw new Error('oracle setup: a doubles side needs a lead before its partner');
  return [lead, partner(level), ...bench];
}

const PROVENANCE = new Set(['id', 'name', 'target', 'source', 'sourceSlot', 'sourceEffect', 'effectOrder']);

function toPokemonSet(set: OracleSet): PokemonSet {
  return {
    name: set.name,
    species: set.species,
    item: set.item,
    ability: set.ability,
    moves: [...set.moves],
    nature: set.nature,
    gender: set.gender,
    evs: {...set.evs},
    ivs: {...set.ivs},
    level: set.level,
    happiness: set.happiness,
    teraType: set.teraType,
  };
}

function applyActiveState(battle: Battle, side: 'p1' | 'p2', position: number, state: ActiveState): void {
  const pokemon = battle[side].active[position];
  if (!pokemon) throw new Error(`oracle setup: ${side} has no active Pokemon in position ${position}`);

  if (state.hp !== undefined) {
    pokemon.hp = state.hp;
    if (pokemon.hp !== state.hp) {
      throw new Error(`oracle setup: ${side} hp is ${pokemon.hp} after setting ${state.hp}`);
    }
  }

  if (state.status !== undefined) {
    const id = known(battle, state.status);
    pokemon.setStatus(id, null, null, true);
    if (pokemon.status !== id) {
      throw new Error(`oracle setup: ${side} status is "${pokemon.status}" after setting "${id}"`);
    }
    readBack(pokemon.statusState as {[key: string]: unknown}, state.status, side);
  }

  if (state.pp !== undefined) {
    state.pp.forEach((remaining, index) => {
      const slot = pokemon.moveSlots[index];
      if (slot === undefined) throw new Error(`oracle setup: ${side} has no move in slot ${index}`);
      slot.pp = remaining;
      if (slot.pp !== remaining) {
        throw new Error(`oracle setup: ${side} ${slot.id} has ${slot.pp} pp after setting ${remaining}`);
      }
    });
  }

  if (state.spent !== undefined) {
    const flags = pokemon as unknown as {[flag: string]: unknown};
    for (const [ability, flag] of Object.entries(SPENT_FLAGS)) flags[flag] = state.spent.includes(ability);
  }

  if (state.activeTurns !== undefined) {
    pokemon.activeTurns = state.activeTurns;
    pokemon.activeMoveActions = state.activeTurns - 1;
  }

  if (state.lastItem !== undefined) {
    const item = battle.dex.items.get(state.lastItem);
    if (!item.exists) throw new Error(`oracle setup: ${side} has no item "${state.lastItem}" to have spent`);
    pokemon.lastItem = item.id;
  }

  if (state.chewing !== undefined) {
    const berry = battle.dex.items.get(state.chewing.berry);
    if (!berry.isBerry) throw new Error(`oracle setup: ${side} cannot chew "${state.chewing.berry}"`);
    const held = pokemon.abilityState as unknown as {berry?: unknown; counter?: number};
    held.berry = berry;
    held.counter = state.chewing.counter;
  }

  if (state.abilityState !== undefined) {
    for (const key of TRACKED_ABILITY_STATE[pokemon.ability] ?? []) {
      const home = trackedHome(pokemon, key);
      const value = state.abilityState[key];
      if (value === undefined) delete home[key];
      else home[key] = value;
    }
  }

  if (state.lastMove !== undefined) {
    const move = battle.dex.moves.get(state.lastMove);
    if (!move.exists) throw new Error(`oracle setup: ${side} has no move "${state.lastMove}" to have used`);
    pokemon.lastMove = battle.dex.getActiveMove(move.id);
  }

  if (state.terastallized !== undefined) {
    if (pokemon.teraType !== state.terastallized) throw new Error(`oracle setup: ${side} has tera type ${pokemon.teraType}, not ${state.terastallized}`);
    pokemon.terastallized = state.terastallized;
    pokemon.knownType = true;
    pokemon.canTerastallize = null;
  }

  if (state.volatiles !== undefined) applyVolatiles(battle, pokemon, side, state.volatiles);

  if (state.species !== undefined && pokemon.species.name !== state.species) {
    pokemon.formeChange(state.species);
    if (pokemon.species.name !== state.species) throw new Error(`oracle setup: ${side} is ${pokemon.species.name} after changing into ${state.species}`);
  }

  if (state.boosts !== undefined) {
    pokemon.setBoost(state.boosts);
    for (const [id, wanted] of Object.entries(state.boosts)) {
      const applied = pokemon.boosts[id as keyof SparseBoostsTable];
      if (applied !== wanted) {
        throw new Error(`oracle setup: ${side} ${id} boost is ${applied} after setting ${wanted}`);
      }
    }
  }
}

function readBack(applied: {[key: string]: unknown} | undefined, wanted: OracleCondition, where: string): void {
  if (applied === undefined) throw new Error(`oracle setup: ${where} has no "${wanted.id}" after adding it`);
  const named = wanted.state ?? {};
  for (const [key, value] of Object.entries(named)) {
    applied[key] = value;
    if (applied[key] !== value) {
      throw new Error(`oracle setup: ${where} "${wanted.id}" ${key} is ${String(applied[key])} after setting ${String(value)}`);
    }
  }
  const unasked = Object.keys(applied).filter(key => !PROVENANCE.has(key) && !(key in named) && applied[key] !== undefined);
  if (unasked.length > 0) {
    throw new Error(`oracle setup: applying "${wanted.id}" gave it ${unasked.sort().join(', ')}, which the spec did not set`);
  }
}

function applyVolatiles(battle: Battle, pokemon: Pokemon, side: 'p1' | 'p2', volatiles: readonly OracleCondition[]): void {
  for (const volatile of volatiles) {
    const id = toID(volatile.id);
    if (!battle.dex.conditions.get(id).exists) {
      throw new Error(`oracle setup: "${volatile.id}" is not a condition this generation knows`);
    }
    if (SOURCE_DEPENDENT.includes(id)) {
      throw new Error(`oracle setup: the volatile "${id}" behaves differently depending on who applied it, which a scenario cannot say`);
    }
    const named = volatile.state?.['move'];
    const previous = battle.activeMove;
    if (typeof named === 'string') battle.activeMove = battle.dex.getActiveMove(named);
    pokemon.addVolatile(id);
    battle.activeMove = previous;
    readBack(pokemon.volatiles[id] as {[key: string]: unknown} | undefined, volatile, side);
  }
}

function known(battle: Battle, wanted: OracleCondition): ID {
  if (!battle.dex.conditions.get(wanted.id).exists) {
    throw new Error(`oracle setup: "${wanted.id}" is not a condition this generation knows`);
  }
  return toID(wanted.id);
}

function applySideConditions(battle: Battle, side: 'p1' | 'p2', conditions: readonly OracleCondition[]): void {
  for (const wanted of conditions) {
    const id = known(battle, wanted);
    battle[side].addSideCondition(id, 'debug');
    readBack(battle[side].sideConditions[id] as {[key: string]: unknown} | undefined, wanted, side);
  }
}

function applyField(battle: Battle, field: OracleField): void {
  if (field.weather !== undefined) {
    const id = known(battle, field.weather);
    battle.field.setWeather(id, 'debug');
    if (battle.field.weather !== id) {
      throw new Error(`oracle setup: weather is "${battle.field.weather}" after setting "${id}"`);
    }
    readBack(battle.field.weatherState as {[key: string]: unknown}, field.weather, 'the field');
  }
  if (field.terrain !== undefined) {
    const id = known(battle, field.terrain);
    battle.field.setTerrain(id, 'debug');
    if (battle.field.terrain !== id) {
      throw new Error(`oracle setup: terrain is "${battle.field.terrain}" after setting "${id}"`);
    }
    readBack(battle.field.terrainState as {[key: string]: unknown}, field.terrain, 'the field');
  }
  for (const wanted of field.pseudoWeather ?? []) {
    const id = known(battle, wanted);
    battle.field.addPseudoWeather(id, 'debug');
    readBack(battle.field.pseudoWeather[id] as {[key: string]: unknown} | undefined, wanted, 'the field');
  }
}

const DRAWN_AT_RANDOM = 'randomNormal';

function placeholderTargetsWithoutChance(battle: Battle): void {
  const drawn = battle.getRandomTarget.bind(battle);
  battle.getRandomTarget = (pokemon, move) => {
    const aim = typeof move === 'string' ? battle.dex.moves.get(move).target : move.target;
    if (aim === DRAWN_AT_RANDOM) return drawn(pokemon, move);
    return pokemon.side.foe.active.find(foe => foe !== null && !foe.fainted) ?? drawn(pokemon, move);
  };
}

export type SecondaryRolls = 'grouped' | 'rolled';

type Secondaries = BattleActions['secondaries'];

type SecondaryEffect = NonNullable<Parameters<Secondaries>[3]['secondaries']>[number];

const CERTAIN = 100;

export function simSecondaries(battle: Battle): Secondaries {
  return (Object.getPrototypeOf(battle.actions) as BattleActions).secondaries;
}

function rolledAsChances(battle: Battle): void {
  const actions = battle.actions;
  if (Object.prototype.hasOwnProperty.call(actions, 'secondaries')) return;
  actions.secondaries = function (this: BattleActions, targets, source, move, moveData, isSelf) {
    if (!moveData.secondaries) return;
    for (const target of targets) {
      if (target === false) continue;
      const secondaries = this.battle.runEvent('ModifySecondaries', target, source, moveData, moveData.secondaries.slice()) as SecondaryEffect[];
      for (const secondary of secondaries) {
        const overflow = (secondary.boosts || secondary.self) && this.battle.gen <= 8;
        const chance = secondary.chance === undefined ? CERTAIN : overflow ? secondary.chance % 256 : secondary.chance;
        if (this.battle.randomChance(Math.min(chance, CERTAIN), CERTAIN)) this.moveHit(target, source, move, secondary, true, isSelf);
      }
    }
  } as Secondaries;
}

function formatOf(scenario: OracleScenario): {formatid: ID; format?: Format} {
  const formatid = toID(scenario.formatid ?? (scenario.gameType === 'doubles' ? DOUBLES_FORMAT : DEFAULT_FORMAT));
  if (scenario.mod === undefined) return {formatid};
  const mod = toID(scenario.mod);
  if (Dex.dexes[mod] === undefined) {
    throw new Error(`oracle setup: no mod "${scenario.mod}" is registered with the sim`);
  }
  return {formatid, format: {...Dex.formats.get(formatid), mod} as Format};
}

export function partnered(scenario: OracleScenario, side: 'p1' | 'p2'): boolean {
  return scenario.gameType === 'doubles' && scenario[side].paired !== true;
}

function applyBenchState(battle: Battle, side: 'p1' | 'p2', index: number, state: BenchState): void {
  const pokemon = battle[side].pokemon[index];
  if (!pokemon || pokemon.isActive) throw new Error(`oracle setup: ${side} has no benched Pokemon at index ${index}`);
  if (state.hp !== undefined) {
    pokemon.hp = state.hp;
    if (pokemon.hp !== state.hp) throw new Error(`oracle setup: ${side} bench ${index} hp is ${pokemon.hp} after setting ${state.hp}`);
  }
  if (state.status !== undefined) {
    const id = known(battle, state.status);
    pokemon.isActive = true;
    pokemon.setStatus(id, null, null, true);
    pokemon.isActive = false;
    if (pokemon.status !== id) throw new Error(`oracle setup: ${side} bench ${index} status is "${pokemon.status}" after setting "${id}"`);
    readBack(pokemon.statusState as {[key: string]: unknown}, state.status, `${side} bench ${index}`);
  }
}

function applySideState(battle: Battle, side: 'p1' | 'p2', spec: OracleSide): void {
  if (spec.state) applyActiveState(battle, side, 0, spec.state);
  if (spec.allyState) applyActiveState(battle, side, 1, spec.allyState);
  for (const {index, state} of spec.bench ?? []) applyBenchState(battle, side, index, state);
}

function retrapped(battle: Battle): void {
  for (const side of battle.sides) {
    for (const pokemon of side.active) {
      if (!pokemon || pokemon.fainted) continue;
      pokemon.trapped = pokemon.maybeTrapped = false;
      battle.runEvent('TrapPokemon', pokemon);
    }
  }
}

export function buildBattle(scenario: OracleScenario, rolls: SecondaryRolls = 'grouped'): Battle {
  const doubles = scenario.gameType === 'doubles';
  const p1 = partnered(scenario, 'p1') ? withPartner(scenario.p1.team, SLOWEST_PARTNER) : scenario.p1.team;
  const p2 = partnered(scenario, 'p2') ? withPartner(scenario.p2.team, SLOWER_PARTNER) : scenario.p2.team;
  const battle = new Battle({
    ...formatOf(scenario),
    seed: SEED,
    strictChoices: true,
    p1: {name: 'p1', team: p1.map(toPokemonSet)},
    p2: {name: 'p2', team: p2.map(toPokemonSet)},
  });
  if (doubles && battle.gameType !== 'doubles') throw new Error(`oracle setup: "${battle.format.id}" is not a doubles format`);
  if (doubles) placeholderTargetsWithoutChance(battle);
  if (rolls === 'grouped') rolledAsChances(battle);

  if (battle.requestState === 'teampreview') battle.makeChoices('default', 'default');
  if (battle.requestState !== 'move') {
    throw new Error(`oracle setup: battle is awaiting "${battle.requestState}" rather than a move`);
  }

  applySideState(battle, 'p1', scenario.p1);
  applySideState(battle, 'p2', scenario.p2);
  if (scenario.p1.conditions) applySideConditions(battle, 'p1', scenario.p1.conditions);
  if (scenario.p2.conditions) applySideConditions(battle, 'p2', scenario.p2.conditions);
  if (scenario.field) applyField(battle, scenario.field);
  if (scenario.turn !== undefined) battle.turn = scenario.turn;
  retrapped(battle);

  return battle;
}

export const FORMAT_ID: ID = toID(DEFAULT_FORMAT);
