import {gen} from '../test/dex';
import {resolve} from '../spec';
import type {BattleSpec, PokemonSpec} from '../spec';
import {marginal, toNumber} from '../probability';
import {vitalsAt} from '../state';
import {ATTACKER, attackerHps, projected, simulated, turnDifference} from '../test/comparison';
import {executeMove} from './execute';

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

describe('what a hit sets off in its target matches the sim, whole turn', () => {
  const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure'};

  function hit(attacker: PokemonSpec, move: string, holder: PokemonSpec, conditions?: BattleSpec['p1']['conditions']): BattleSpec {
    const scenario = spec(attacker, move, holder);
    return conditions === undefined ? scenario : {...scenario, p1: {...scenario.p1, conditions}};
  }

  const cases: readonly {readonly what: string; readonly spec: BattleSpec}[] = [
    {what: 'Static ignoring a move that makes no contact', spec: hit(GARCHOMP, 'Earthquake', {...BLISSEY, ability: 'Static'})},
    {what: 'Static unable to paralyse an Electric attacker', spec: hit({species: 'Jolteon', ability: 'Volt Absorb'}, 'Double Kick', {...BLISSEY, ability: 'Static'})},
    {what: 'Static on an attacker that already has a status', spec: hit({...GARCHOMP, status: 'brn'}, 'Dragon Claw', {...BLISSEY, ability: 'Static'})},
    {what: 'Static still firing when the hit knocks its holder out', spec: hit(GARCHOMP, 'Dragon Claw', {...BLISSEY, ability: 'Static', hp: 1})},
    {what: 'Static against an attacker behind Safeguard', spec: hit(GARCHOMP, 'Dragon Claw', {...BLISSEY, ability: 'Static'}, ['safeguard'])},
    {what: 'Flame Body unable to burn a Fire attacker', spec: hit({species: 'Arcanine', ability: 'Flash Fire'}, 'Wild Charge', {...BLISSEY, ability: 'Flame Body'})},
    {what: 'Effect Spore, with each sleep length', spec: hit(GARCHOMP, 'Dragon Claw', {...BLISSEY, ability: 'Effect Spore'})},
    {what: 'Effect Spore unable to reach a Grass attacker', spec: hit({species: 'Meowscarada', ability: 'Overgrow'}, 'Leaf Blade', {...BLISSEY, ability: 'Effect Spore'})},
    {what: 'Stamina on every hit of a multi-hit move', spec: hit(URSHIFU, 'Surging Strikes', {...BLISSEY, ability: 'Stamina'})},
    {what: 'Justified after a Rocky Helmet has knocked the attacker out', spec: hit({...GARCHOMP, hp: 1}, 'Crunch', {...BLISSEY, ability: 'Justified', item: 'Rocky Helmet'})},
    {what: 'Weak Armor already at its Defense floor, next to a secondary drop', spec: hit(GARCHOMP, 'Crunch', {...BLISSEY, ability: 'Weak Armor', boosts: {def: -5}})},
    {
      what: 'Stamina at its Defense floor, which a secondary drop reaches first',
      spec: hit({...GARCHOMP, level: 20, evs: {}}, 'Crunch', {...BLISSEY, ability: 'Stamina', boosts: {def: -6}}),
    },
    {what: 'Weak Armor ignoring a special hit', spec: hit(GARCHOMP, 'Dragon Pulse', {...BLISSEY, ability: 'Weak Armor'})},
    {what: 'Gooey against a Clear Body attacker', spec: hit({...GARCHOMP, ability: 'Clear Body'}, 'Dragon Claw', {...BLISSEY, ability: 'Gooey'})},
    {what: 'Gooey provoking a Defiant attacker', spec: hit({...GARCHOMP, ability: 'Defiant'}, 'Dragon Claw', {...BLISSEY, ability: 'Gooey'})},
    {what: 'Gooey against an attacker behind Mist', spec: hit(GARCHOMP, 'Dragon Claw', {...BLISSEY, ability: 'Gooey'}, ['mist'])},
    {what: 'a frozen target thawed by a Fire hit', spec: hit(GARCHOMP, 'Flamethrower', {...BLISSEY, status: 'frz'})},
    {what: 'the other side never moving once a Life Orb has knocked out the last attacker', spec: hit({...GARCHOMP, hp: 1, item: 'Life Orb'}, 'Dragon Claw', BLISSEY)},
    {what: 'a frozen target a non-Fire hit leaves frozen', spec: hit(GARCHOMP, 'Dragon Claw', {...BLISSEY, status: 'frz'})},
  ];

  for (const {what, spec: scenario} of cases) {
    it(`agrees on ${what}`, () => {
      expect(turnDifference(scenario)).toBeNull();
    }, 300_000);
  }
});

describe('a target is refused whatever answer this cannot make for it', () => {
  function executing(defender: PokemonSpec, move = 'Dragon Claw'): () => unknown {
    return () => executeMove(resolve(spec(GARCHOMP, move, defender)), ATTACKER);
  }

  it('refuses an Air Balloon, which is immune to Ground before any of this', () => {
    expect(executing({species: 'Blissey', ability: 'Natural Cure', item: 'Air Balloon'})).toThrow(/"airballoon" has not been reviewed/);
  });
});
