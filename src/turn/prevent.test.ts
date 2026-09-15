import {Generations} from '@pkmn/data';
import {Dex} from '@pkmn/dex';
import {Dex as SimDex} from '@pkmn/sim';
import {ABILITIES, CONDITIONS, ITEMS, declaredHooks} from '../mechanics';
import type {Table} from '../mechanics';
import {add, support, toNumber, type Rational} from '../probability';
import {resolve} from '../spec';
import type {BattleSpec, PokemonSpec} from '../spec';
import {participant, vitalsAt} from '../state';
import type {Battle, Participant} from '../state';
import {turnDifference} from '../test/comparison';
import {executeMove} from './execute';
import {projectTurn} from './turn';

const gen = new Generations(Dex).get(9);

const sim = SimDex.forGen(9);

const P1 = participant(0, 0);

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure'};

const SLOWBRO: PokemonSpec = {species: 'Slowbro', ability: 'Own Tempo'};

function spec(user: PokemonSpec, move = 'Ice Beam', field?: BattleSpec['field']): BattleSpec {
  const built: BattleSpec = {
    gen,
    p1: {team: user, action: move},
    p2: {team: SLOWBRO, action: 'Splash'},
  };
  return field === undefined ? built : {...built, field};
}

function shareOf(battle: BattleSpec, holds: (state: Battle, place: Participant) => boolean): number {
  let total: Rational = {numerator: 0n, denominator: 1n};
  for (const entry of support(projectTurn(resolve(battle)))) {
    if (holds(entry.value, P1)) total = add(total, entry.probability);
  }
  return toNumber(total);
}

function unspentPP(state: Battle, place: Participant): boolean {
  return vitalsAt(state, place).pp[0] === 16;
}

describe('what the sim asks before a move is used', () => {
  it('splits a paralysed user into the quarter that cannot move and the rest', () => {
    expect(turnDifference(spec({...BLISSEY, status: 'par'}))).toBeNull();
  });

  it('charges no pp for a move full paralysis stopped', () => {
    expect(shareOf(spec({...BLISSEY, status: 'par'}), unspentPP)).toBeCloseTo(0.25, 12);
  });

  it('wakes a sleeper on the turn its count runs out, and holds it under otherwise', () => {
    expect(turnDifference(spec({...BLISSEY, status: {id: 'slp', state: {time: 1, startTime: 3}}}))).toBeNull();
    expect(turnDifference(spec({...BLISSEY, status: {id: 'slp', state: {time: 3, startTime: 3}}}))).toBeNull();
  });

  it('counts a sleeping turn down twice for Early Bird', () => {
    expect(
      turnDifference(spec({species: 'Dodrio', ability: 'Early Bird', status: {id: 'slp', state: {time: 2, startTime: 3}}}, 'Tri Attack'))
    ).toBeNull();
  });

  it('thaws a frozen user a fifth of the time, and always on a move that defrosts', () => {
    expect(turnDifference(spec({...BLISSEY, status: 'frz'}))).toBeNull();
    expect(turnDifference(spec({...BLISSEY, status: 'frz'}, 'Scald'))).toBeNull();
  });

  it('stops a flinched user outright', () => {
    expect(turnDifference(spec({...BLISSEY, volatiles: ['flinch']}))).toBeNull();
  });

  it('hits a confused user a third of the time, and snaps it out when its count runs out', () => {
    expect(turnDifference(spec({...BLISSEY, volatiles: [{id: 'confusion', state: {time: 3}}]}))).toBeNull();
    expect(turnDifference(spec({...BLISSEY, volatiles: [{id: 'confusion', state: {time: 1}}]}))).toBeNull();
  });

  it('reads the confused user own boosts for the hit it takes', () => {
    expect(turnDifference(spec({...BLISSEY, boosts: {atk: 4, def: -2}, volatiles: [{id: 'confusion', state: {time: 4}}]}))).toBeNull();
  });

  it('lets a Focus Sash answer the hit confusion deals', () => {
    expect(
      turnDifference(
        spec(
          {
            species: 'Cyclizar',
            ability: 'Regenerator',
            item: 'Focus Sash',
            boosts: {atk: 6, def: -6},
            volatiles: [{id: 'confusion', state: {time: 3}}],
          },
          'Tackle'
        )
      )
    ).toBeNull();
  });

  it('asks a sleeping user and a confused one in the order the generation declares', () => {
    expect(
      turnDifference(spec({...BLISSEY, status: {id: 'slp', state: {time: 3, startTime: 3}}, volatiles: [{id: 'confusion', state: {time: 3}}]}))
    ).toBeNull();
  });
});

describe('a move its user could never have chosen is refused, not answered', () => {
  const using =
    (user: PokemonSpec, move = 'Ice Beam', field?: BattleSpec['field']) =>
    () =>
      executeMove(resolve(spec(user, move, field)), P1);

  it('refuses a status move from a taunted user, and allows the attack it could still pick', () => {
    expect(using({...BLISSEY, volatiles: ['taunt']}, 'Splash')).toThrow(/could not have chosen "Splash"/);
    expect(using({...BLISSEY, volatiles: ['taunt']})).not.toThrow();
  });

  it('refuses a grounded move under Gravity only when the move carries the flag', () => {
    expect(using(BLISSEY, 'Fly', {pseudoWeather: ['gravity']})).toThrow(/could not have chosen "Fly"/);
    expect(using(BLISSEY, 'Ice Beam', {pseudoWeather: ['gravity']})).not.toThrow();
  });

  it('refuses it even when something earlier in the chain would have stopped the move anyway', () => {
    expect(using({...BLISSEY, volatiles: ['flinch', 'taunt']}, 'Splash')).toThrow(/could not have chosen "Splash"/);
  });

  it('refuses a status move from an Assault Vest holder', () => {
    expect(using({...BLISSEY, item: 'Assault Vest'}, 'Splash')).toThrow(/could not have chosen "Splash"/);
    expect(using({...BLISSEY, item: 'Assault Vest'})).not.toThrow();
  });
});

describe('a condition that starts in more than one state has to be spelled out', () => {
  it('refuses a confusion the spec did not put a turn count on', () => {
    expect(() => resolve(spec({...BLISSEY, volatiles: ['confusion']}))).toThrow(/starts in 4 different states/);
  });

  it('refuses a sleep the spec did not put a turn count on', () => {
    expect(() => resolve(spec({...BLISSEY, status: 'slp'}))).toThrow(/starts in 3 different states/);
  });
});

describe('the list of things that can stop a move is derived from the dex, not remembered', () => {
  const NAMES = ['onBeforeMove', 'onDisableMove'];

  function scanned(table: Table, lookup: (id: string) => object | undefined): readonly string[] {
    return Object.keys(table)
      .filter(id => {
        const entry = lookup(id) as {readonly [key: string]: unknown} | undefined;
        return entry !== undefined && NAMES.some(name => entry[name] !== undefined);
      })
      .sort();
  }

  function declaring(table: Table): readonly string[] {
    return Object.entries(table)
      .filter(([, entry]) => declaredHooks(entry).includes('prevent'))
      .map(([id]) => id)
      .sort();
  }

  it('names every supported condition the dex lets stop or disable a move', () => {
    expect(scanned(CONDITIONS, id => sim.conditions.getByID(sim.toID(id)) as unknown as object)).toEqual(declaring(CONDITIONS));
  });

  it('names every supported item and ability the dex lets stop or disable a move', () => {
    expect(scanned(ITEMS, id => sim.items.getByID(sim.toID(id)) as unknown as object)).toEqual(declaring(ITEMS));
    expect(scanned(ABILITIES, id => sim.abilities.getByID(sim.toID(id)) as unknown as object)).toEqual(declaring(ABILITIES));
  });

  it('finds the handlers it is scanning for, so a silent miss is not mistaken for a clean sweep', () => {
    expect((sim.conditions.getByID('par') as unknown as {onBeforeMove?: unknown}).onBeforeMove).toBeDefined();
    expect((sim.conditions.getByID('reflect') as unknown as {onBeforeMove?: unknown}).onBeforeMove).toBeUndefined();
  });
});
