import {Generations} from '@pkmn/data';
import {Dex} from '@pkmn/dex';
import {resolve} from '../spec';
import type {BattleSpec, PokemonSpec} from '../spec';
import {marginal, toNumber} from '../probability';
import {vitalsAt} from '../state';
import {ATTACKER, attackerHps, projected, simulated} from '../test/comparison';
import {executeMove} from './execute';

const gen = new Generations(Dex).get(9);

function spec(attacker: PokemonSpec, move: string, defender: PokemonSpec): BattleSpec {
  return {
    gen,
    p1: {team: {level: 100, evs: {atk: 252, spa: 252}, ...attacker}, action: move},
    p2: {team: {level: 100, evs: {hp: 252}, ...defender}, action: 'Splash'},
  };
}

const URSHIFU: PokemonSpec = {species: 'Urshifu-Rapid-Strike', ability: 'Unseen Fist'};

const GARCHOMP: PokemonSpec = {species: 'Garchomp', ability: 'Sand Veil'};

const BARBED: PokemonSpec = {species: 'Blissey', ability: 'Rough Skin'};

const HELMETED: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure', item: 'Rocky Helmet'};

const EXPLOSIVE: PokemonSpec = {species: 'Magikarp', ability: 'Aftermath', level: 5, evs: {}};

describe('what a target does back to its attacker matches the sim', () => {
  const cases: readonly {readonly what: string; readonly spec: BattleSpec; readonly moves: boolean}[] = [
    {what: 'Rough Skin answering a contact move', spec: spec(GARCHOMP, 'Dragon Claw', BARBED), moves: true},
    {what: 'Rough Skin ignoring a move that makes no contact', spec: spec(GARCHOMP, 'Earthquake', BARBED), moves: false},
    {what: 'a Rocky Helmet answering a contact move', spec: spec(GARCHOMP, 'Dragon Claw', HELMETED), moves: true},
    {
      what: 'Rough Skin and a Rocky Helmet both answering, in that order',
      spec: spec(GARCHOMP, 'Dragon Claw', {...BARBED, item: 'Rocky Helmet'}),
      moves: true,
    },
    {what: 'a Rocky Helmet answering every hit of a multi-hit move', spec: spec(URSHIFU, 'Surging Strikes', HELMETED), moves: true},
    {
      what: 'a Rocky Helmet fainting the attacker before its last hit lands',
      spec: spec({...URSHIFU, hp: 100}, 'Surging Strikes', HELMETED),
      moves: true,
    },
    {what: 'Aftermath answering the contact hit that fainted it', spec: spec(GARCHOMP, 'Dragon Claw', EXPLOSIVE), moves: true},
    {
      what: 'Aftermath staying quiet while its holder survives',
      spec: spec({...GARCHOMP, level: 5, evs: {}}, 'Dragon Claw', {...EXPLOSIVE, level: 100, evs: {hp: 252}}),
      moves: false,
    },
    {
      what: 'Magic Guard declining everything the target answers with',
      spec: spec({...GARCHOMP, ability: 'Magic Guard'}, 'Dragon Claw', {...BARBED, item: 'Rocky Helmet'}),
      moves: false,
    },
    {
      what: 'a Rocky Helmet taking its sixth off an attacker a Life Orb is already taking a tenth from',
      spec: spec({...GARCHOMP, item: 'Life Orb'}, 'Dragon Claw', HELMETED),
      moves: true,
    },
  ];

  for (const {what, spec: scenario} of cases) {
    it(`agrees on ${what}`, () => {
      expect(projected(scenario)).toBe(simulated(scenario));
    });
  }

  for (const {what, spec: scenario, moves} of cases) {
    it(`${moves ? 'moves' : 'leaves'} the attacker's hp on ${what}`, () => {
      const started = vitalsAt(resolve(scenario), ATTACKER).hp;
      expect(attackerHps(scenario).some(hp => hp !== started)).toBe(moves);
    });
  }

  it('stops delivering hits once the attacker has fainted', () => {
    const spread = marginal(executeMove(resolve(spec({...URSHIFU, hp: 100}, 'Surging Strikes', HELMETED)), ATTACKER), 'hits');
    expect([...spread].map(([hits, share]) => `${hits}:${toNumber(share).toFixed(4)}`).sort()).toEqual(['2:1.0000']);
  });
});

describe('a target is refused whatever answer this cannot make for it', () => {
  function executing(defender: PokemonSpec, move = 'Dragon Claw'): () => unknown {
    return () => executeMove(resolve(spec(GARCHOMP, move, defender)), ATTACKER);
  }

  it('refuses Static, whose answer is a branch this does not model', () => {
    expect(executing({species: 'Blissey', ability: 'Static'})).toThrow(/has not been reviewed for damagingHit/);
  });

  it('refuses Flame Body for the same reason', () => {
    expect(executing({species: 'Blissey', ability: 'Flame Body'})).toThrow(/has not been reviewed for damagingHit/);
  });

  it('refuses a Weakness Policy, whose answer is a boost this does not model', () => {
    expect(executing({species: 'Blissey', ability: 'Natural Cure', item: 'Weakness Policy'})).toThrow(/has not been reviewed for damagingHit/);
  });

  it('refuses a frozen target, which thaws to a Fire hit', () => {
    expect(executing({species: 'Blissey', ability: 'Natural Cure', status: 'frz'})).toThrow(/has not been reviewed for damagingHit/);
  });

  it('refuses an Air Balloon, which is immune to Ground before any of this', () => {
    expect(executing({species: 'Blissey', ability: 'Natural Cure', item: 'Air Balloon'})).toThrow(/"airballoon" has not been reviewed/);
  });
});
