import {Generations} from '@pkmn/data';
import type {ID} from '@pkmn/data';
import {Dex} from '@pkmn/dex';
import {Dex as SimDex} from '@pkmn/sim';
import {resolve} from '../spec';
import type {BattleSpec, FieldSpec, PokemonSpec} from '../spec';
import {ABILITIES, ITEMS} from '../mechanics';
import {support} from '../probability';
import {FIELD, atSide, participant} from '../state';
import {turnDifference} from '../test/comparison';
import {LAYERED, SCRIPTED_SETTING, SETTINGS, TOGGLED, sets, settingOf} from './conditions';
import {executeMove} from './execute';
import {projectTurn} from './turn';
import {declaredMove} from './variant';

const gen = new Generations(Dex).get(9);

const sim = SimDex.forGen(9);

const P1 = participant(0, 0);

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure'};

const SLOWBRO: PokemonSpec = {species: 'Slowbro', ability: 'Own Tempo'};

function spec(move: string, second = 'Splash', field?: FieldSpec, first: PokemonSpec = BLISSEY): BattleSpec {
  const built: BattleSpec = {
    gen,
    p1: {team: {level: 100, ...first}, action: move},
    p2: {team: {level: 100, ...SLOWBRO}, action: second},
  };
  return field === undefined ? built : {...built, field};
}

function fieldAfter(scenario: BattleSpec): readonly string[] {
  return support(projectTurn(resolve(scenario))).map(entry => {
    const vitals = entry.value.vitals;
    const named = [
      vitals.field.weather === null ? '' : `weather:${vitals.field.weather.id}`,
      vitals.field.terrain === null ? '' : `terrain:${vitals.field.terrain.id}`,
      ...vitals.field.pseudoWeather.map(condition => `field:${condition.id}`),
      ...vitals.sides[0].conditions.map(condition => `p1:${condition.id}`),
      ...vitals.sides[1].conditions.map(condition => `p2:${condition.id}`),
    ];
    return named.filter(entry => entry !== '').join(' ');
  });
}

describe('a move that aims at a side or the field lands there, exactly as the sim lands it', () => {
  const cases: readonly {readonly what: string; readonly spec: BattleSpec}[] = [
    {what: 'a screen on the user its own side', spec: spec('Reflect')},
    {what: 'Light Screen alongside a Reflect already up', spec: spec('Light Screen', 'Splash', undefined, BLISSEY)},
    {what: 'Tailwind, which lasts four turns rather than five', spec: spec('Tailwind')},
    {what: 'Safeguard', spec: spec('Safeguard')},
    {
      what: 'a screen that is already up, which fails',
      spec: {...spec('Reflect'), p1: {team: {level: 100, ...BLISSEY}, conditions: ['reflect'], action: 'Reflect'}},
    },
    {what: 'hazards landing on the other side', spec: spec('Stealth Rock')},
    {what: 'Sticky Web landing on the other side', spec: spec('Sticky Web')},
    {what: 'a weather', spec: spec('Sunny Day')},
    {what: 'a weather replacing another', spec: spec('Sunny Day', 'Splash', {weather: 'raindance'})},
    {
      what: 'a weather that is already up, which fails rather than resetting its clock',
      spec: spec('Sunny Day', 'Splash', {weather: {id: 'sunnyday', state: {duration: 2}}}),
    },
    {what: 'a terrain', spec: spec('Grassy Terrain')},
    {what: 'a terrain replacing another', spec: spec('Grassy Terrain', 'Splash', {terrain: 'electricterrain'})},
    {
      what: 'a terrain that is already up, which fails rather than resetting its clock',
      spec: spec('Grassy Terrain', 'Splash', {terrain: {id: 'grassyterrain', state: {duration: 2}}}),
    },
    {what: 'Trick Room, which goes last despite being a status move', spec: spec('Trick Room', 'Earthquake', undefined, {...BLISSEY, hp: 300})},
    {what: 'Trick Room turning itself off', spec: spec('Trick Room', 'Splash', {pseudoWeather: ['trickroom']})},
    {what: 'Gravity, which stays up on a second use', spec: spec('Gravity', 'Earthquake', {pseudoWeather: ['gravity']}, {...BLISSEY, hp: 400})},
    {what: 'both sides setting weather in the same turn', spec: spec('Sunny Day', 'Rain Dance')},
    {what: 'a screen the same turn the other side attacks through it', spec: spec('Reflect', 'Earthquake', undefined, {...BLISSEY, hp: 400})},
  ];

  for (const {what, spec: scenario} of cases) {
    it(`agrees on ${what}`, () => {
      expect(turnDifference(scenario)).toBeNull();
    });
  }
});

describe('what a setting move leaves behind', () => {
  it('opens a screen on the duration the generation gives it', () => {
    const reflect = support(projectTurn(resolve(spec('Reflect'))))[0]!.value;
    expect(reflect.vitals.sides[0].conditions).toEqual([{id: 'reflect', state: {duration: 4}}]);
  });

  it('leaves a failed setting untouched rather than reopening it', () => {
    const already: BattleSpec = {
      ...spec('Reflect'),
      p1: {team: {level: 100, ...BLISSEY}, conditions: [{id: 'reflect', state: {duration: 2}}], action: 'Reflect'},
    };
    expect(support(projectTurn(resolve(already)))[0]!.value.vitals.sides[0].conditions).toEqual([{id: 'reflect', state: {duration: 1}}]);
  });

  it('reports a failed setting as a move that did not land', () => {
    const already = spec('Sunny Day', 'Splash', {weather: 'sunnyday'});
    expect(support(executeMove(resolve(already), P1)).map(entry => entry.value.landed)).toEqual([false]);
  });

  it('leaves a weather and a terrain already up on the clock they were on', () => {
    expect(fieldAfter(spec('Sunny Day', 'Splash', {weather: {id: 'sunnyday', state: {duration: 3}}}))).toEqual(['weather:sunnyday']);
    const weather = support(projectTurn(resolve(spec('Sunny Day', 'Splash', {weather: {id: 'sunnyday', state: {duration: 3}}}))))[0]!.value;
    expect(weather.vitals.field.weather).toEqual({id: 'sunnyday', state: {duration: 2}});
    const terrain = support(projectTurn(resolve(spec('Grassy Terrain', 'Splash', {terrain: {id: 'grassyterrain', state: {duration: 3}}}))))[0]!.value;
    expect(terrain.vitals.field.terrain).toEqual({id: 'grassyterrain', state: {duration: 2}});
  });

  it('refuses a setting whose move does not aim where the setting has to land', () => {
    const battle = resolve(spec('Reflect'));
    const reflect = gen.moves.get('reflect')!;
    expect(() => sets(battle, FIELD, reflect, {kind: 'sideCondition', id: 'reflect' as ID})).toThrow(/does not reconcile/);
    expect(() => sets(battle, atSide(0), gen.moves.get('sunnyday')!, {kind: 'weather', id: 'sunnyday' as ID})).toThrow(/does not reconcile/);
  });

  it('turns Trick Room off when it is already on and on when it is not', () => {
    expect(fieldAfter(spec('Trick Room'))).toEqual(['field:trickroom']);
    expect(fieldAfter(spec('Trick Room', 'Splash', {pseudoWeather: ['trickroom']}))).toEqual(['']);
  });
});

describe('the setting step refuses what it does not model', () => {
  const using = (move: string) => () => executeMove(resolve(spec(move)), P1);

  it('refuses a hazard that stacks in layers', () => {
    expect(using('Spikes')).toThrow(/stacks in layers/);
    expect(using('Toxic Spikes')).toThrow(/stacks in layers/);
  });

  it('refuses a setting move that also does something else', () => {
    expect(using('Chilly Reception')).toThrow(/also sets "selfSwitch"/);
  });

  it('refuses a move that works out what it does on the way in', () => {
    expect(using('Quick Guard')).toThrow(/works out what it does/);
    expect(using('Wide Guard')).toThrow(/works out what it does/);
  });

  it('refuses a condition the tables have never been shown', () => {
    expect(using('Misty Terrain')).not.toThrow();
    expect(using('Fairy Lock')).toThrow(/is not supported/);
  });
});

describe('the lists the setting step keeps are derived from the dex, not remembered', () => {
  const settable = [
    ...new Set(sim.moves.all().flatMap(move => SETTINGS.map(kind => (move as unknown as {[key: string]: unknown})[kind]).filter(Boolean))),
  ].map(name => sim.toID(String(name)));

  it('names every settable condition that counts its own layers', () => {
    const scanned = settable.filter(id => /effectState\.layers\s*=/.test(String(sim.conditions.getByID(id).onSideStart ?? ''))).sort();
    expect(scanned).toEqual([...LAYERED].sort());
  });

  it('names every settable condition that answers a second use itself', () => {
    const scanned = settable
      .filter(id => {
        const condition = sim.conditions.getByID(id) as unknown as {readonly [key: string]: unknown};
        return condition['onFieldRestart'] !== undefined || condition['onSideRestart'] !== undefined;
      })
      .sort();
    expect(scanned.filter(id => !LAYERED.includes(id))).toEqual([...TOGGLED].sort());
  });

  it('names every setting move carrying a handler the data layer strips', () => {
    const stripped = ['onHit', 'onHitField', 'onHitSide', 'onTryHit', 'onTryHitField', 'onTryHitSide', 'onModifyMove', 'onPrepareHit', 'onAfterHit'];
    const scanned = sim.moves
      .all()
      .filter(move => SETTINGS.some(kind => (move as unknown as {[key: string]: unknown})[kind] !== undefined))
      .filter(move => stripped.some(name => (move as unknown as {[key: string]: unknown})[name] !== undefined))
      .map(move => move.id)
      .sort();
    expect(scanned).toEqual([...SCRIPTED_SETTING].sort());
  });

  it('cannot build a team that would change any of these durations', () => {
    const readers = new Set<string>();
    for (const id of settable) {
      const callback = String(sim.conditions.getByID(id).durationCallback ?? '');
      for (const match of callback.matchAll(/has(?:Item|Ability)\('(\w+)'\)/g)) readers.add(match[1]!);
    }
    expect(readers.size).toBeGreaterThan(3);
    expect([...readers].filter(id => ABILITIES[id] !== undefined || ITEMS[id] !== undefined)).toEqual([]);
  });

  it('finds a setting on the moves that have one and none on the moves that do not', () => {
    expect(settingOf(gen.moves.get('reflect')!)).toEqual({kind: 'sideCondition', id: 'reflect'});
    expect(settingOf(gen.moves.get('sunnyday')!)).toEqual({kind: 'weather', id: 'sunnyday'});
    expect(settingOf(gen.moves.get('splash')!)).toBeNull();
    expect(settingOf(declaredMove(resolve(spec('Ice Beam')), P1))).toBeNull();
  });
});
