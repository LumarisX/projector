import type {ID} from '@pkmn/data';
import {Dex as SimDex} from '@pkmn/sim';
import {gen} from '../test/dex';
import {resolve} from '../spec';
import type {BattleSpec, FieldSpec, PokemonSpec} from '../spec';
import {ABILITIES, ITEMS, scope} from '../mechanics';
import {support} from '../probability';
import {FIELD, atSide, participant} from '../state';
import {turnDifference} from '../test/comparison';
import {LAYERED, SETTINGS, TOGGLED, sets, settingOf} from './conditions';
import {executeMove} from './execute';
import {projectTurn} from './turn';
import {declaredMove} from './variant';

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

const UNREAD = scope(resolve(spec('Reflect')), P1);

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
    expect(() => sets(battle, FIELD, reflect, {kind: 'sideCondition', id: 'reflect' as ID}, P1)).toThrow(/does not reconcile/);
    expect(() => sets(battle, atSide(0), gen.moves.get('sunnyday')!, {kind: 'weather', id: 'sunnyday' as ID}, P1)).toThrow(/does not reconcile/);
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

  it('refuses a setting move that carries behaviour the data layer strips', () => {
    expect(using('Aurora Veil')).toThrow(/the data layer strips/);
    expect(using('Healing Wish')).toThrow(/the data layer strips/);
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
    const scanned = settable
      .filter(id => /effectState\.layers\s*=/.test(String((sim.conditions.getByID(id) as unknown as {onSideStart?: unknown}).onSideStart ?? '')))
      .sort();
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

  it('lengthens every duration a supported item or ability can change', () => {
    const read: (readonly [condition: string, reader: string])[] = [];
    for (const id of settable) {
      const callback = String(sim.conditions.getByID(id).durationCallback ?? '');
      for (const match of callback.matchAll(/has(?:Item|Ability)\('(\w+)'\)/g)) read.push([id, match[1]!]);
    }
    expect(read.length).toBeGreaterThan(3);
    expect(read.some(([, reader]) => ABILITIES[reader] !== undefined)).toBe(true);
    const unanswered = read.filter(([condition, reader]) => {
      const entry = ITEMS[reader] ?? ABILITIES[reader];
      return entry !== undefined && (entry.lengthens?.(UNREAD, condition as ID) ?? null) === null;
    });
    expect(unanswered).toEqual([]);
  });

  it('finds a setting on the moves that have one and none on the moves that do not', () => {
    expect(settingOf(gen.moves.get('reflect')!)).toEqual({kind: 'sideCondition', id: 'reflect'});
    expect(settingOf(gen.moves.get('sunnyday')!)).toEqual({kind: 'weather', id: 'sunnyday'});
    expect(settingOf(gen.moves.get('splash')!)).toBeNull();
    expect(settingOf(declaredMove(resolve(spec('Ice Beam')), P1))).toBeNull();
  });
});
