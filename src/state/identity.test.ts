import type {Ability, ID, Item, TypeName} from '@pkmn/data';
import {mechanicsOf} from '../mechanics/layers';
import {gen} from '../test/dex';
import {moveAction} from './action';
import type {Battle} from './battle';
import type {BattleBuild, PokemonBuild} from './build';
import {computeStats} from './build';
import {NO_CONDITIONS, condition, conditionSet, withCondition} from './conditions';
import {battleKey, pokemonKey} from './identity';
import {participant} from './ids';
import type {BattleVitals, PokemonVitals} from './vitals';
import {CLEAR_FIELD, NO_BOOSTS, withHp} from './vitals';

function need<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`gen 9 has no ${what}`);
  return value;
}

const NATURAL_CURE = need(gen.abilities.get('Natural Cure'), 'Natural Cure');
const LEFTOVERS = need(gen.items.get('Leftovers'), 'Leftovers');
const SITRUS = need(gen.items.get('Sitrus Berry'), 'Sitrus Berry');

function build(species: string, ability: Ability, moves: readonly string[]): PokemonBuild {
  const specie = need(gen.species.get(species), species);
  const nature = need(gen.natures.get('Serious'), 'Serious');
  const evs = gen.stats.fill({}, 0);
  const ivs = gen.stats.fill({}, 31);
  return {
    species: specie,
    level: 100,
    nature,
    evs,
    ivs,
    gender: 'F',
    happiness: 255,
    baseAbility: ability,
    teraType: specie.types[0],
    stats: computeStats(gen, specie, 100, nature, evs, ivs),
    moves: moves.map(name => {
      const move = need(gen.moves.get(name), name);
      return {move, maxpp: Math.floor((move.pp * 8) / 5)};
    }),
    mega: null,
    formes: {},
  };
}

function vitals(member: PokemonBuild, ability: Ability, item: Item | null): PokemonVitals {
  return {
    hp: member.stats.hp,
    status: null,
    boosts: NO_BOOSTS,
    ability,
    item,
    lastItem: null,
    types: member.species.types,
    terastallized: null,
    megaEvolved: false,
    activeTurns: 1,
    hurtThisTurn: false,
    usedItemThisTurn: false,
    chewing: null,
    lastMove: null,
    forme: null,
    busted: false,
    spent: [],
    abilityState: {},
    volatiles: NO_CONDITIONS,
    pp: member.moves.map(slot => slot.maxpp),
  };
}

const BLISSEY = build('Blissey', NATURAL_CURE, ['Seismic Toss', 'Soft-Boiled']);

const BUILD: BattleBuild = {
  gen,
  mechanics: mechanicsOf(['gen9']),
  gameType: 'singles',
  sides: [
    {id: 'p1', team: [BLISSEY]},
    {id: 'p2', team: [BLISSEY]},
  ],
};

const VITALS: BattleVitals = {
  turn: 1,
  field: CLEAR_FIELD,
  sides: [
    {active: [0], pokemon: [vitals(BLISSEY, NATURAL_CURE, LEFTOVERS)], conditions: NO_CONDITIONS},
    {active: [0], pokemon: [vitals(BLISSEY, NATURAL_CURE, LEFTOVERS)], conditions: NO_CONDITIONS},
  ],
};

const AT_P1 = participant(0, 0);
const AT_P2 = participant(1, 0);

const BATTLE: Battle = {
  build: BUILD,
  vitals: VITALS,
  commitment: [[moveAction(0, AT_P2)], [moveAction(0, AT_P1)]],
};

function withP1(replacement: PokemonVitals): Battle {
  return {
    ...BATTLE,
    vitals: {...VITALS, sides: [{...VITALS.sides[0], pokemon: [replacement]}, VITALS.sides[1]]},
  };
}

const P1 = VITALS.sides[0].pokemon[0]!;

describe('the merge key', () => {
  it('ignores the committed action', () => {
    const other: Battle = {...BATTLE, commitment: [[moveAction(1, AT_P1)], [moveAction(1, AT_P2)]]};
    expect(battleKey(other)).toBe(battleKey(BATTLE));
  });

  it('ignores the build, which every branch of one projection shares', () => {
    const other: Battle = {...BATTLE, build: {...BUILD, sides: [{id: 'p1', team: [build('Chansey', NATURAL_CURE, [])]}, BUILD.sides[1]]}};
    expect(battleKey(other)).toBe(battleKey(BATTLE));
  });

  it('separates current hp', () => {
    expect(battleKey(withP1(withHp(P1, P1.hp - 1)))).not.toBe(battleKey(BATTLE));
  });

  it('separates status, boosts, item and volatiles', () => {
    const changed: PokemonVitals[] = [
      {...P1, status: condition('brn' as ID, {})},
      {...P1, boosts: {...NO_BOOSTS, atk: 1}},
      {...P1, item: SITRUS},
      {...P1, item: null, lastItem: LEFTOVERS},
      {...P1, volatiles: conditionSet([condition('confusion' as ID, {time: 3})])},
      {...P1, pp: [15, 16]},
      {...P1, terastallized: 'Fairy' as TypeName},
      {...P1, types: ['Water' as TypeName]},
    ];
    const keys = new Set(changed.map(replacement => battleKey(withP1(replacement))));
    expect(keys.size).toBe(changed.length);
    expect(keys.has(battleKey(BATTLE))).toBe(false);
  });

  it('separates a status by its counter, not just its name', () => {
    const early = withP1({...P1, status: condition('tox' as ID, {stage: 1})});
    const late = withP1({...P1, status: condition('tox' as ID, {stage: 4})});
    expect(battleKey(early)).not.toBe(battleKey(late));
  });

  it('does not depend on the order volatiles were applied', () => {
    const taunt = condition('taunt' as ID, {duration: 3});
    const confusion = condition('confusion' as ID, {time: 2});
    const forwards = withCondition(withCondition(NO_CONDITIONS, taunt), confusion);
    const backwards = withCondition(withCondition(NO_CONDITIONS, confusion), taunt);
    expect(pokemonKey({...P1, volatiles: forwards})).toBe(pokemonKey({...P1, volatiles: backwards}));
  });

  it('separates the two sides rather than summing them', () => {
    const hurtP1 = battleKey(withP1(withHp(P1, 1)));
    const hurtP2: Battle = {
      ...BATTLE,
      vitals: {...VITALS, sides: [VITALS.sides[0], {...VITALS.sides[1], pokemon: [withHp(P1, 1)]}]},
    };
    expect(hurtP1).not.toBe(battleKey(hurtP2));
  });
});
