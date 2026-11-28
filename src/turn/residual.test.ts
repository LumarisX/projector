import {gen} from '../test/dex';
import {resolve} from '../spec';
import type {BattleSpec, FieldSpec, PokemonSpec} from '../spec';
import {support, toNumber} from '../probability';
import {participant, vitalsAt} from '../state';
import {turnDifference} from '../test/comparison';
import {gathered, residualOrder, residuals} from './residual';

const P1 = participant(0, 0);

const P2 = participant(1, 0);

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure', hp: 300};

const SLOWBRO: PokemonSpec = {species: 'Slowbro', ability: 'Own Tempo', hp: 200};

const GARCHOMP: PokemonSpec = {species: 'Garchomp', ability: 'Sand Veil', hp: 200};

const SKARMORY: PokemonSpec = {species: 'Skarmory', ability: 'Sturdy', hp: 200};

function idling(first: PokemonSpec, second: PokemonSpec, field?: FieldSpec): BattleSpec {
  const spec: BattleSpec = {
    gen,
    p1: {team: {level: 100, ...first}, action: 'Splash'},
    p2: {team: {level: 100, ...second}, action: 'Splash'},
  };
  return field === undefined ? spec : {...spec, field};
}

describe('the turn ends where the sim ends it, residuals and all', () => {
  const cases: readonly {readonly what: string; readonly spec: BattleSpec}[] = [
    {what: 'nothing to do at all', spec: idling(BLISSEY, SLOWBRO)},
    {what: 'a burn on each side', spec: idling({...BLISSEY, status: 'brn'}, {...SLOWBRO, status: 'brn'})},
    {what: 'poison', spec: idling({...BLISSEY, status: 'psn'}, SLOWBRO)},
    {what: 'toxic taking its first step', spec: idling({...BLISSEY, status: 'tox'}, SLOWBRO)},
    {what: 'toxic already several steps in', spec: idling({...BLISSEY, status: {id: 'tox', state: {stage: 4}}}, SLOWBRO)},
    {what: 'Leftovers on a Pokemon with room to heal', spec: idling({...BLISSEY, item: 'Leftovers'}, SLOWBRO)},
    {what: 'Leftovers on a Pokemon already at full health', spec: idling({...BLISSEY, hp: 651, item: 'Leftovers'}, SLOWBRO)},
    {
      what: 'Black Sludge healing a Poison type and hurting one that is not',
      spec: idling({...BLISSEY, item: 'Black Sludge'}, {...SLOWBRO, item: 'Black Sludge'}),
    },
    {what: 'Leftovers and a burn on the same Pokemon', spec: idling({...BLISSEY, status: 'brn', item: 'Leftovers'}, SLOWBRO)},
    {what: 'a sandstorm nobody is immune to', spec: idling(BLISSEY, SLOWBRO, {weather: 'sandstorm'})},
    {what: 'a sandstorm a Ground type shrugs off', spec: idling(BLISSEY, GARCHOMP, {weather: 'sandstorm'})},
    {what: 'a sandstorm a Steel type shrugs off', spec: idling(BLISSEY, SKARMORY, {weather: 'sandstorm'})},
    {what: 'a sandstorm on its last turn', spec: idling(BLISSEY, SLOWBRO, {weather: {id: 'sandstorm', state: {duration: 1}}})},
    {
      what: 'a sandstorm with the weather, an item and a status all answering',
      spec: idling({...BLISSEY, status: 'brn', item: 'Leftovers'}, SLOWBRO, {weather: 'sandstorm'}),
    },
    {what: 'rain, which upkeeps without hurting anybody', spec: idling(BLISSEY, SLOWBRO, {weather: 'raindance'})},
    {what: 'grassy terrain healing whoever is grounded', spec: idling(BLISSEY, SLOWBRO, {terrain: 'grassyterrain'})},
    {what: 'grassy terrain skipping a Flying type', spec: idling(BLISSEY, SKARMORY, {terrain: 'grassyterrain'})},
    {what: 'grassy terrain on its last turn', spec: idling(BLISSEY, SLOWBRO, {terrain: {id: 'grassyterrain', state: {duration: 1}}})},
    {
      what: 'screens counting down on both sides',
      spec: {...idling(BLISSEY, SLOWBRO), p1: {team: {level: 100, ...BLISSEY}, conditions: ['reflect', 'tailwind'], action: 'Splash'}},
    },
    {
      what: 'a screen on its last turn',
      spec: {
        ...idling(BLISSEY, SLOWBRO),
        p1: {team: {level: 100, ...BLISSEY}, conditions: [{id: 'reflect', state: {duration: 1}}], action: 'Splash'},
      },
    },
    {what: 'trick room counting down', spec: idling(BLISSEY, SLOWBRO, {pseudoWeather: ['trickroom']})},
    {what: 'trick room on its last turn', spec: idling(BLISSEY, SLOWBRO, {pseudoWeather: [{id: 'trickroom', state: {duration: 1}}]})},
    {
      what: 'Magic Guard declining a burn and a sandstorm both',
      spec: idling({...BLISSEY, ability: 'Magic Guard', status: 'brn'}, SLOWBRO, {weather: 'sandstorm'}),
    },
    {what: 'Sand Veil declining the sandstorm but not the burn', spec: idling({...GARCHOMP, status: 'brn'}, SLOWBRO, {weather: 'sandstorm'})},
    {what: 'a burn that faints its holder', spec: idling({...BLISSEY, hp: 20, status: 'brn'}, SLOWBRO)},
    {
      what: 'a sandstorm that faints one side and a burn the other',
      spec: idling({...BLISSEY, hp: 20, status: 'brn'}, {...SLOWBRO, hp: 5}, {weather: 'sandstorm'}),
    },
    {
      what: 'grassy terrain healing before a Black Sludge hurts, which is the only thing subOrder decides',
      spec: idling(BLISSEY, {...SLOWBRO, hp: 321, item: 'Black Sludge'}, {terrain: 'grassyterrain'}),
    },
    {what: 'Leftovers healing past the maximum', spec: idling({...BLISSEY, hp: 641, item: 'Leftovers'}, SLOWBRO)},
    {what: 'a hail nobody is immune to', spec: idling(BLISSEY, SLOWBRO, {weather: 'hail'})},
    {what: 'a hail an Ice type shrugs off', spec: idling(BLISSEY, {species: 'Lapras', ability: 'Shell Armor', hp: 200}, {weather: 'hail'})},
    {what: 'two burned Pokemon at exactly the same speed', spec: idling({...BLISSEY, status: 'brn'}, {...BLISSEY, hp: 200, status: 'brn'})},
    {
      what: 'a side that fainted to the move it took, so nothing residual reaches it',
      spec: {
        ...idling({...BLISSEY, status: 'brn'}, {...SLOWBRO, hp: 1}),
        p1: {team: {level: 100, evs: {spa: 252}, ...BLISSEY, status: 'brn'}, action: 'Ice Beam'},
      },
    },
    {
      what: 'a sandstorm and Leftovers still running in singles while a fainted Pokemon waits on its replacement',
      spec: {
        ...idling({...GARCHOMP, species: 'Dragapult', item: 'Leftovers'}, SLOWBRO, {weather: 'sandstorm'}),
        p1: {team: {...GARCHOMP, species: 'Dragapult', item: 'Leftovers'}, action: 'Tackle'},
        p2: {team: [{...SLOWBRO, hp: 1}, {species: 'Blissey', ability: 'Natural Cure', moves: ['Splash']}], action: 'Splash'},
      },
    },
  ];

  for (const {what, spec} of cases) {
    it(`agrees on ${what}`, () => {
      expect(turnDifference(spec)).toBeNull();
    });
  }
});

describe('the residual step is ordered the way the sim orders it', () => {
  it('runs the weather, then the item, then the status', () => {
    const battle = resolve(idling({...BLISSEY, status: 'brn', item: 'Leftovers'}, SLOWBRO, {weather: 'sandstorm'}));
    const acting = gathered(battle).filter(entry => entry.entry.upkeep !== undefined || entry.entry.residual !== undefined);
    expect(
      [...acting].sort((a, b) => a.order - b.order || a.subOrder - b.subOrder).map(entry => `${entry.id}@${entry.order}.${entry.subOrder}`)
    ).toEqual(['sandstorm@1.5', 'leftovers@5.4', 'brn@10.0']);
  });

  it('splits a residual speed tie evenly over both orderings', () => {
    const tied = resolve(idling({...BLISSEY, status: 'brn'}, {...BLISSEY, hp: 200, status: 'brn'}));
    const orderings = support(residualOrder(tied));
    expect(orderings.map(entry => `${toNumber(entry.probability)}`)).toEqual(['0.5', '0.5']);
    expect(new Set(orderings.map(entry => entry.value.map(residual => `${residual.id}/${residual.at?.side}`).join('>')))).toEqual(
      new Set(['brn/0>brn/1', 'brn/1>brn/0'])
    );
  });

  it('leaves an untied step with one ordering', () => {
    expect(support(residualOrder(resolve(idling({...BLISSEY, status: 'brn'}, {...SLOWBRO, status: 'brn'})))).length).toBe(1);
  });

  it('holds the turn where it is while a replacement is owed', () => {
    const fainting = resolve(idling({...BLISSEY, hp: 20, status: 'brn'}, SLOWBRO));
    for (const entry of support(residuals(fainting))) {
      expect(vitalsAt(entry.value, P1).hp).toBe(0);
      expect(entry.value.vitals.turn).toBe(1);
    }
  });

  it('moves the turn on when both sides are still standing', () => {
    for (const entry of support(residuals(resolve(idling(BLISSEY, SLOWBRO))))) {
      expect(vitalsAt(entry.value, P2).hp).toBe(200);
      expect(entry.value.vitals.turn).toBe(2);
    }
  });
});

describe('the residual step refuses what it cannot answer', () => {
  it('refuses an effect it has never been shown', () => {
    expect(() => residuals(resolve(idling({...BLISSEY, item: 'Sticky Barb'}, SLOWBRO)))).toThrow(/is not supported/);
  });
});
