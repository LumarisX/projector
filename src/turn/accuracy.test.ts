import {gen} from '../test/dex';
import {resolve} from '../spec';
import type {BattleSpec, PokemonSpec} from '../spec';
import {buildAt, moveActionAt, moveBuild, participant} from '../state';
import {oracleScenario, runTurn} from '../test/oracle';
import {lands, moveAccuracy} from './accuracy';
import {declaredMove} from './variant';

const ATTACKER = participant(0, 0);
const DEFENDER = participant(1, 0);

function spec(attacker: PokemonSpec, move: string, defender: PokemonSpec, weather?: string): BattleSpec {
  const base: BattleSpec = {gen, p1: {team: attacker, action: move}, p2: {team: defender, action: 'Splash'}};
  return weather === undefined ? base : {...base, field: {weather}};
}

function projected(spec: BattleSpec): number | true {
  const battle = resolve(spec);
  const action = moveActionAt(battle.commitment, ATTACKER);
  return moveAccuracy(battle, ATTACKER, DEFENDER, moveBuild(buildAt(battle, ATTACKER), action.slot).move);
}

function asked(spec: BattleSpec): number | null {
  const run = runTurn(oracleScenario(resolve(spec)), [], 'branch', 'rolled');
  for (const decision of run.decisions) {
    if (decision.point.kind === 'chance' && decision.point.denominator === 100) return decision.point.numerator;
  }
  return null;
}

function hitChance(spec: BattleSpec): string {
  const battle = resolve(spec);
  const distribution = lands(battle, ATTACKER, declaredMove(battle, ATTACKER));
  const hit = distribution.outcomes.get('true');
  return hit === undefined ? '0' : `${hit.weight}/${distribution.total}`;
}

const GRAVITY: BattleSpec['field'] = {pseudoWeather: ['gravity']};

const GRENINJA: PokemonSpec = {species: 'Greninja'};
const BLISSEY: PokemonSpec = {species: 'Blissey'};

describe('the accuracy the projector computes is the accuracy the sim asks about', () => {
  const cases: readonly {readonly what: string; readonly spec: BattleSpec}[] = [
    {what: 'a move that can miss', spec: spec(GRENINJA, 'Hydro Pump', BLISSEY)},
    {what: 'a move that cannot', spec: spec(GRENINJA, 'Aerial Ace', BLISSEY)},
    {what: 'a target that has raised its evasion', spec: spec(GRENINJA, 'Hydro Pump', {...BLISSEY, boosts: {evasion: 2}})},
    {what: 'a target that has lowered it', spec: spec(GRENINJA, 'Hydro Pump', {...BLISSEY, boosts: {evasion: -1}})},
    {what: 'an attacker that has raised its accuracy past certainty', spec: spec({...GRENINJA, boosts: {accuracy: 1}}, 'Hydro Pump', BLISSEY)},
    {what: 'both boosts at once', spec: spec({...GRENINJA, boosts: {accuracy: 2}}, 'Hydro Pump', {...BLISSEY, boosts: {evasion: 3}})},
    {what: 'Compound Eyes on the attacker', spec: spec({species: 'Galvantula'}, 'Thunder', BLISSEY)},
    {what: 'Sand Veil on the target, in sand', spec: spec(GRENINJA, 'Hydro Pump', {species: 'Garchomp'}, 'sandstorm')},
    {what: 'Sand Veil on the target, without it', spec: spec(GRENINJA, 'Hydro Pump', {species: 'Garchomp'})},
    {what: 'Bright Powder on the target', spec: spec(GRENINJA, 'Hydro Pump', {...BLISSEY, item: 'Bright Powder'})},
    {what: 'Gravity holding the field down', spec: {...spec(GRENINJA, 'Hydro Pump', BLISSEY), field: GRAVITY}},
    {
      what: 'Gravity under an evasion boost it cannot fully undo',
      spec: {...spec(GRENINJA, 'Hydro Pump', {...BLISSEY, boosts: {evasion: 4}}), field: GRAVITY},
    },
    {
      what: 'Unaware on the target, ignoring an accuracy boost',
      spec: spec({...GRENINJA, boosts: {accuracy: 6}}, 'Hydro Pump', {species: 'Clefable', ability: 'Unaware'}),
    },
    {
      what: 'Unaware on the attacker, ignoring evasion',
      spec: spec({species: 'Clefable', ability: 'Unaware'}, 'Hydro Pump', {...BLISSEY, boosts: {evasion: 6}}),
    },
    {
      what: 'Keen Eye on the attacker, ignoring evasion',
      spec: spec({species: 'Corviknight', ability: 'Keen Eye'}, 'Hurricane', {...BLISSEY, boosts: {evasion: 3}}),
    },
    {
      what: 'Keen Eye on the attacker, still paying for its own accuracy drop',
      spec: spec({species: 'Corviknight', ability: 'Keen Eye', boosts: {accuracy: -2}}, 'Hurricane', {...BLISSEY, boosts: {evasion: 3}}),
    },
    {
      what: 'Keen Eye on the target, leaving its own evasion in play',
      spec: spec(GRENINJA, 'Hydro Pump', {species: 'Corviknight', ability: 'Keen Eye', boosts: {evasion: 2}}),
    },
    {what: 'Illuminate on the attacker', spec: spec({species: 'Greninja', ability: 'Illuminate'}, 'Hydro Pump', {...BLISSEY, boosts: {evasion: 2}})},
    {what: "Mind's Eye on the attacker", spec: spec({species: 'Ursaluna-Bloodmoon', ability: "Mind's Eye"}, 'Hydro Pump', {...BLISSEY, boosts: {evasion: 2}})},
    {what: 'No Guard on the attacker', spec: spec({species: 'Golurk', ability: 'No Guard'}, 'Dynamic Punch', BLISSEY)},
    {what: 'No Guard on the target', spec: spec(GRENINJA, 'Hydro Pump', {species: 'Golurk', ability: 'No Guard'})},
  ];

  for (const {what, spec: scenario} of cases) {
    it(`agrees on ${what}`, () => {
      expect(projected(scenario)).toBe(asked(scenario) ?? true);
    });
  }
});

describe('the branch it produces carries the weights the accuracy implies', () => {
  it('splits a move that can miss in the ratio the sim rolls', () => {
    expect(asked(spec(GRENINJA, 'Hydro Pump', BLISSEY))).toBe(80);
    expect(hitChance(spec(GRENINJA, 'Hydro Pump', BLISSEY))).toBe('4/5');
  });

  it('leaves a never-missing move with one outcome', () => {
    expect(hitChance(spec(GRENINJA, 'Aerial Ace', BLISSEY))).toBe('1/1');
  });

  it('treats accuracy raised past 100 as certain, the way the roll does', () => {
    expect(asked(spec({...GRENINJA, boosts: {accuracy: 1}}, 'Hydro Pump', BLISSEY))).toBeGreaterThan(100);
    expect(hitChance(spec({...GRENINJA, boosts: {accuracy: 1}}, 'Hydro Pump', BLISSEY))).toBe('1/1');
  });

  it('narrows the branch when the target is harder to hit', () => {
    expect(hitChance(spec(GRENINJA, 'Hydro Pump', {...BLISSEY, boosts: {evasion: 2}}))).toBe('12/25');
  });
});

describe('the accuracy step refuses what it does not model', () => {
  it('refuses a one-hit KO move rather than answering 30%', () => {
    expect(() => projected(spec({species: 'Lapras'}, 'Sheer Cold', BLISSEY))).toThrow(/one-hit KO/);
  });

  it('refuses an accuracy participant it has never been shown', () => {
    expect(() => projected(spec(GRENINJA, 'Hydro Pump', {...BLISSEY, item: 'Zoom Lens'}))).toThrow(/not supported/);
  });
});
