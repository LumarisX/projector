import {gen} from '../test/dex';
import {resolve} from '../spec';
import type {BattleSpec, FieldSpec, PokemonSpec} from '../spec';
import {turnDifference} from '../test/comparison';
import {projectTurn} from './turn';

const GAS: PokemonSpec = {species: 'Weezing-Galar', ability: 'Neutralizing Gas'};

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure'};

const DRAGAPULT: PokemonSpec = {species: 'Dragapult', ability: 'Natural Cure'};

function spec(
  p1: PokemonSpec | readonly PokemonSpec[],
  move: string,
  p2: PokemonSpec | readonly PokemonSpec[],
  reply = 'Splash',
  field?: FieldSpec
): BattleSpec {
  const sides = {gen, p1: {team: p1, action: move}, p2: {team: p2, action: reply}} as BattleSpec;
  return field === undefined ? sides : {...sides, field};
}

function fallingGas(member: Partial<PokemonSpec> = {}): readonly PokemonSpec[] {
  return [
    {...GAS, hp: 1, ...member},
    {...BLISSEY, moves: ['Splash']},
  ];
}

describe('an ability the gas or the acid neutralizes answers the way the sim does', () => {
  const cases: readonly {readonly what: string; readonly spec: BattleSpec}[] = [
    {what: 'Earthquake from a gas holder into Levitate', spec: spec(GAS, 'Earthquake', {...BLISSEY, ability: 'Levitate'})},
    {
      what: 'a gas holder hitting Multiscale at full health',
      spec: spec({...DRAGAPULT, ability: 'Neutralizing Gas'}, 'Dragon Claw', {...BLISSEY, ability: 'Multiscale'}),
    },
    {
      what: 'Dry Skin left dry in the rain beside a gas holder',
      spec: spec(GAS, 'Splash', {...DRAGAPULT, ability: 'Dry Skin', hp: 100}, 'Splash', {weather: 'raindance'}),
    },
    {
      what: 'a burned Guts attacker into a gas holder that has been doused with acid',
      spec: spec({...DRAGAPULT, ability: 'Guts', status: 'brn'}, 'Tackle', {...GAS, volatiles: ['gastroacid']}),
    },
    {
      what: 'Ability Shield keeping Multiscale through Mold Breaker',
      spec: spec({...DRAGAPULT, ability: 'Mold Breaker'}, 'Dragon Claw', {...BLISSEY, ability: 'Multiscale', item: 'Ability Shield'}),
    },
  ];

  for (const {what, spec: scenario} of cases) {
    it(`agrees on ${what}`, () => {
      expect(turnDifference(scenario)).toBeNull();
    }, 300_000);
  }
});

describe('the gas lasts until the hits end, then wakes what it neutralized', () => {
  const cases: readonly {readonly what: string; readonly spec: BattleSpec}[] = [
    {
      what: 'Contrary dropping as usual from a Close Combat that knocks the holder out',
      spec: spec({...DRAGAPULT, ability: 'Contrary'}, 'Close Combat', fallingGas()),
    },
    {
      what: 'Rock Head sparing the recoil of a Double-Edge that knocks the holder out',
      spec: spec({...DRAGAPULT, ability: 'Rock Head'}, 'Double-Edge', fallingGas()),
    },
    {
      what: 'Magic Guard sparing Life Orb on a knockout of the holder',
      spec: spec({...DRAGAPULT, ability: 'Magic Guard', item: 'Life Orb'}, 'Tackle', fallingGas()),
    },
    {
      what: 'Contrary answering a Swords Dance after the holder falls to its own Life Orb',
      spec: spec(fallingGas({item: 'Life Orb'}), 'Tackle', {...BLISSEY, ability: 'Contrary'}, 'Swords Dance'),
    },
    {
      what: 'Guts waking quietly when the holder falls to its burn',
      spec: spec(fallingGas({status: 'brn'}), 'Splash', {...DRAGAPULT, ability: 'Guts'}),
    },
  ];

  for (const {what, spec: scenario} of cases) {
    it(`agrees on ${what}`, () => {
      expect(turnDifference(scenario)).toBeNull();
    }, 300_000);
  }
});

describe('an ability the end of the gas wakes into something this does not model', () => {
  it('refuses Sand Stream, which sets the weather when it wakes', () => {
    const scenario = spec({...DRAGAPULT, ability: 'Sand Stream'}, 'Tackle', fallingGas());
    expect(() => projectTurn(resolve(scenario))).toThrow(/"sandstream" has not been reviewed for start/);
  });

  it('refuses Sheer Force with Life Orb, whose exemption the sim settled while the gas was out', () => {
    const scenario = spec({...DRAGAPULT, ability: 'Sheer Force', item: 'Life Orb'}, 'Poison Jab', fallingGas());
    expect(() => projectTurn(resolve(scenario))).toThrow(/spares its user a backlash/);
  });

  it('refuses Dry Skin waking partway through the residuals', () => {
    const scenario = spec(fallingGas({status: 'brn'}), 'Splash', {...DRAGAPULT, ability: 'Dry Skin', hp: 100}, 'Splash', {weather: 'raindance'});
    expect(() => projectTurn(resolve(scenario))).toThrow(/residual order/);
  });
});
