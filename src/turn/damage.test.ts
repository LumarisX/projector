import {Dex as SimDex} from '@pkmn/sim';
import {gen} from '../test/dex';
import {resolve} from '../spec';
import type {BattleSpec, FieldSpec, PokemonSpec, SideSpec} from '../spec';
import {participant, vitalsAt} from '../state';
import {oracleScenario, runTurn} from '../test/oracle';
import {VARIABLE_POWER, damageAt, typeModOf} from './damage';
import {declaredMove} from './variant';

const ATTACKER = participant(0, 0);

const DEFENDER = participant(1, 0);

const ROLLS = 16;

const DISCRIMINATING = 20;

type Scene = {
  readonly attacker: PokemonSpec;
  readonly move: string;
  readonly defender: PokemonSpec;
  readonly field?: FieldSpec;
  readonly defenderSide?: readonly string[];
  readonly defenderAction?: string;
};

function specFor(scene: Scene): BattleSpec {
  const p2: SideSpec = {
    team: {evs: {hp: 252}, ...scene.defender},
    action: scene.defenderAction ?? 'Splash',
    ...(scene.defenderSide ? {conditions: scene.defenderSide} : {}),
  };
  return {
    gen,
    p1: {team: {level: 50, evs: {atk: 252, spa: 252}, ...scene.attacker}, action: scene.move},
    p2,
    ...(scene.field ? {field: scene.field} : {}),
  };
}

function critIndex(): number {
  return 0;
}

function simDamage(scene: Scene, crit: boolean, roll: number, startingHp: number): number {
  const scenario = oracleScenario(resolve(specFor(scene)));
  const opening = runTurn(scenario);
  const path: number[] = [];
  for (const decision of opening.decisions) {
    if (decision.point.kind === 'chance' && decision.point.denominator === 100) path.push(0);
    else break;
  }
  const critAt = opening.decisions[path.length];
  if (critAt !== undefined && critAt.point.kind === 'chance' && critAt.point.denominator !== 100) {
    path.push(crit ? critIndex() : 1);
  } else if (crit !== opening.protocol.some(line => line.startsWith('|-crit|'))) {
    return NaN;
  }
  path.push(roll);
  const run = runTurn(scenario, path);
  const dealt = run.protocol.find(line => line.startsWith('|-damage|p2a:'));
  if (dealt === undefined) return 0;
  const field = dealt.split('|')[3] ?? '';
  if (!field.includes('/')) throw new Error(`the target fainted, so the sim reported "${field}" rather than a damage this can compare`);
  return startingHp - Number(field.split('/')[0]);
}

function compare(scene: Scene): {readonly projected: readonly number[]; readonly sim: readonly number[]} {
  const battle = resolve(specFor(scene));
  const move = declaredMove(battle, ATTACKER);
  const typeMod = typeModOf(battle, ATTACKER, move);
  const startingHp = vitalsAt(battle, DEFENDER).hp;
  const projected: number[] = [];
  const sim: number[] = [];
  for (const crit of [false, true]) {
    for (let roll = 0; roll < ROLLS; roll++) {
      const measured = simDamage(scene, crit, roll, startingHp);
      if (Number.isNaN(measured)) continue;
      sim.push(measured);
      projected.push(damageAt(battle, ATTACKER, move, {crit, typeMod, roll}));
    }
  }
  return {projected, sim};
}

const GRENINJA: PokemonSpec = {species: 'Greninja'};
const BLISSEY: PokemonSpec = {species: 'Blissey'};
const CHANSEY: PokemonSpec = {species: 'Chansey'};

const scenes: readonly {readonly what: string; readonly scene: Scene}[] = [
  {what: 'a plain special move', scene: {attacker: GRENINJA, move: 'Surf', defender: BLISSEY}},
  {what: 'a plain physical move', scene: {attacker: {species: 'Garchomp'}, move: 'Body Slam', defender: BLISSEY}},
  {what: 'a move that gets STAB', scene: {attacker: {species: 'Garchomp'}, move: 'Earthquake', defender: BLISSEY}},
  {what: 'a super effective move', scene: {attacker: {species: 'Garchomp'}, move: 'Earthquake', defender: {species: 'Registeel'}}},
  {what: 'a resisted move', scene: {attacker: GRENINJA, move: 'Surf', defender: {species: 'Dondozo', ability: 'Unaware'}}},
  {what: 'a doubly resisted move', scene: {attacker: GRENINJA, move: 'Surf', defender: {species: 'Empoleon'}}},
  {what: 'uninvested attacking stats', scene: {attacker: {species: 'Garchomp', evs: {}}, move: 'Earthquake', defender: BLISSEY}},
  {what: 'a positive attack boost', scene: {attacker: {species: 'Garchomp', boosts: {atk: 2}}, move: 'Earthquake', defender: BLISSEY}},
  {what: 'a negative attack boost', scene: {attacker: {species: 'Garchomp', boosts: {atk: -2}}, move: 'Earthquake', defender: BLISSEY}},
  {what: 'a defence boost on the target', scene: {attacker: {species: 'Garchomp'}, move: 'Earthquake', defender: {...BLISSEY, boosts: {def: 2}}}},
  {what: 'Choice Band', scene: {attacker: {species: 'Garchomp', item: 'Choice Band'}, move: 'Earthquake', defender: BLISSEY}},
  {what: 'Life Orb', scene: {attacker: {species: 'Garchomp', item: 'Life Orb'}, move: 'Earthquake', defender: BLISSEY}},
  {
    what: 'Expert Belt on a super effective move',
    scene: {attacker: {species: 'Garchomp', item: 'Expert Belt'}, move: 'Earthquake', defender: {species: 'Registeel'}},
  },
  {
    what: 'Assault Vest on the target',
    scene: {attacker: GRENINJA, move: 'Surf', defender: {...BLISSEY, item: 'Assault Vest', level: 50}, defenderAction: 'Body Slam'},
  },
  {what: 'Eviolite on a not-fully-evolved target', scene: {attacker: GRENINJA, move: 'Surf', defender: {...CHANSEY, item: 'Eviolite'}}},
  {what: 'Eviolite on a fully evolved one', scene: {attacker: GRENINJA, move: 'Surf', defender: {...BLISSEY, item: 'Eviolite'}}},
  {what: 'Huge Power', scene: {attacker: {species: 'Azumarill', ability: 'Huge Power'}, move: 'Body Slam', defender: BLISSEY}},
  {what: 'Guts on a burned attacker', scene: {attacker: {species: 'Ursaring', ability: 'Guts', status: 'brn'}, move: 'Body Slam', defender: BLISSEY}},
  {
    what: 'Guts on a healthy attacker, which does nothing',
    scene: {attacker: {species: 'Ursaring', ability: 'Guts'}, move: 'Body Slam', defender: BLISSEY},
  },
  {what: 'a burn without Guts', scene: {attacker: {species: 'Garchomp', status: 'brn'}, move: 'Earthquake', defender: BLISSEY}},
  {what: 'a burn on a special move', scene: {attacker: {species: 'Greninja', status: 'brn'}, move: 'Surf', defender: BLISSEY}},
  {what: 'Technician on a weak move', scene: {attacker: {species: 'Scizor', ability: 'Technician'}, move: 'Bullet Punch', defender: BLISSEY}},
  {what: 'Technician on a strong one', scene: {attacker: {species: 'Scizor', ability: 'Technician'}, move: 'Body Slam', defender: BLISSEY}},
  {what: 'Iron Fist on a punch', scene: {attacker: {species: 'Scizor', ability: 'Iron Fist'}, move: 'Bullet Punch', defender: BLISSEY}},
  {what: 'Adaptability', scene: {attacker: {species: 'Greninja', ability: 'Adaptability'}, move: 'Surf', defender: BLISSEY}},
  {
    what: 'Thick Fat against a Fire move',
    scene: {attacker: {species: 'Charizard'}, move: 'Flamethrower', defender: {species: 'Snorlax', ability: 'Thick Fat'}},
  },
  {
    what: 'Multiscale at full health',
    scene: {attacker: {species: 'Garchomp'}, move: 'Dragon Claw', defender: {species: 'Dragonite', ability: 'Multiscale'}},
  },
  {
    what: 'Multiscale below it',
    scene: {attacker: {species: 'Garchomp'}, move: 'Dragon Claw', defender: {species: 'Dragonite', ability: 'Multiscale', hp: 300}},
  },
  {what: 'Blaze in a pinch', scene: {attacker: {species: 'Charizard', ability: 'Blaze', hp: 20}, move: 'Flamethrower', defender: BLISSEY}},
  {what: 'Blaze out of one', scene: {attacker: {species: 'Charizard', ability: 'Blaze'}, move: 'Flamethrower', defender: BLISSEY}},
  {
    what: 'Unaware on the target, ignoring an attack boost',
    scene: {attacker: {species: 'Garchomp', boosts: {atk: 4}}, move: 'Earthquake', defender: {species: 'Dondozo', ability: 'Unaware'}},
  },
  {
    what: 'Unaware on the attacker, ignoring a defence boost',
    scene: {attacker: {species: 'Dondozo', ability: 'Unaware'}, move: 'Body Slam', defender: {...BLISSEY, boosts: {def: 4}}},
  },
  {what: 'rain on a Water move', scene: {attacker: GRENINJA, move: 'Surf', defender: BLISSEY, field: {weather: 'raindance'}}},
  {what: 'rain on a Fire move', scene: {attacker: {species: 'Charizard'}, move: 'Flamethrower', defender: BLISSEY, field: {weather: 'raindance'}}},
  {what: 'sun on a Fire move', scene: {attacker: {species: 'Charizard'}, move: 'Flamethrower', defender: BLISSEY, field: {weather: 'sunnyday'}}},
  {
    what: 'sand raising a Rock type’s special defence',
    scene: {attacker: GRENINJA, move: 'Surf', defender: {species: 'Tyranitar', ability: 'Sand Stream'}, field: {weather: 'sandstorm'}},
  },
  {
    what: 'Electric Terrain on a grounded attacker',
    scene: {attacker: {species: 'Pikachu'}, move: 'Thunderbolt', defender: BLISSEY, field: {terrain: 'electricterrain'}},
  },
  {
    what: 'Electric Terrain on a Flying attacker, which it does not reach',
    scene: {attacker: {species: 'Zapdos'}, move: 'Thunderbolt', defender: BLISSEY, field: {terrain: 'electricterrain'}},
  },
  {
    what: 'Grassy Terrain weakening Earthquake',
    scene: {attacker: {species: 'Garchomp'}, move: 'Earthquake', defender: BLISSEY, field: {terrain: 'grassyterrain'}},
  },
  {
    what: 'Reflect against a physical move',
    scene: {attacker: {species: 'Garchomp'}, move: 'Earthquake', defender: BLISSEY, defenderSide: ['reflect']},
  },
  {
    what: 'Reflect against a special one, which it does not cover',
    scene: {attacker: GRENINJA, move: 'Surf', defender: BLISSEY, defenderSide: ['reflect']},
  },
  {what: 'Light Screen against a special move', scene: {attacker: GRENINJA, move: 'Surf', defender: BLISSEY, defenderSide: ['lightscreen']}},
  {what: 'Punk Rock on the target of a sound move', scene: {attacker: GRENINJA, move: 'Boomburst', defender: {...BLISSEY, ability: 'Punk Rock'}}},
  {what: 'Punk Rock on both sides of a sound move', scene: {attacker: {...GRENINJA, ability: 'Punk Rock'}, move: 'Hyper Voice', defender: {...BLISSEY, ability: 'Punk Rock'}}},
  {what: 'Fluffy against a Fire move that does not touch', scene: {attacker: {species: 'Charizard'}, move: 'Flamethrower', defender: {...BLISSEY, ability: 'Fluffy'}}},
  {what: 'Fluffy against a Fire move that does', scene: {attacker: {species: 'Charizard'}, move: 'Flare Blitz', defender: {...BLISSEY, ability: 'Fluffy'}}},
  {what: 'Fluffy against contact', scene: {attacker: {species: 'Garchomp'}, move: 'Dragon Claw', defender: {...BLISSEY, ability: 'Fluffy'}}},
  {what: 'Ice Scales against a physical move, which it ignores', scene: {attacker: {species: 'Garchomp'}, move: 'Earthquake', defender: {...BLISSEY, ability: 'Ice Scales'}}},
  {what: 'Filter against a neutral move', scene: {attacker: {species: 'Garchomp'}, move: 'Earthquake', defender: {...BLISSEY, ability: 'Filter'}}},
  {what: 'Solid Rock against a super effective move', scene: {attacker: {species: 'Garchomp'}, move: 'Earthquake', defender: {species: 'Registeel', ability: 'Solid Rock'}}},
  {what: 'Tinted Lens on a resisted move', scene: {attacker: {species: 'Scizor', ability: 'Tinted Lens'}, move: 'X-Scissor', defender: {species: 'Clefable', ability: 'Magic Guard'}}},
  {what: 'Tinted Lens on a neutral move', scene: {attacker: {species: 'Scizor', ability: 'Tinted Lens'}, move: 'X-Scissor', defender: BLISSEY}},
  {what: 'Neuroforce on a super effective move', scene: {attacker: {species: 'Garchomp', ability: 'Neuroforce'}, move: 'Earthquake', defender: {species: 'Registeel'}}},
  {what: 'Neuroforce with Expert Belt', scene: {attacker: {species: 'Garchomp', ability: 'Neuroforce', item: 'Expert Belt'}, move: 'Earthquake', defender: {species: 'Registeel'}}},
  {what: 'Sniper with Life Orb', scene: {attacker: {species: 'Garchomp', ability: 'Sniper', item: 'Life Orb'}, move: 'Earthquake', defender: BLISSEY}},
  {what: 'Fur Coat against a special move, which it ignores', scene: {attacker: GRENINJA, move: 'Surf', defender: {...BLISSEY, ability: 'Fur Coat'}}},
  {what: 'Fur Coat against Psyshock, which hits defence', scene: {attacker: GRENINJA, move: 'Psyshock', defender: {...BLISSEY, ability: 'Fur Coat'}}},
  {what: 'Marvel Scale without a status', scene: {attacker: {species: 'Garchomp'}, move: 'Earthquake', defender: {...BLISSEY, ability: 'Marvel Scale'}}},
  {what: 'Grass Pelt off its terrain', scene: {attacker: {species: 'Garchomp'}, move: 'Earthquake', defender: {...BLISSEY, ability: 'Grass Pelt'}}},
  {what: 'Defeatist above half', scene: {attacker: {species: 'Garchomp', ability: 'Defeatist'}, move: 'Earthquake', defender: BLISSEY}},
  {what: 'Defeatist below half', scene: {attacker: {species: 'Garchomp', ability: 'Defeatist', hp: 100}, move: 'Earthquake', defender: BLISSEY}},
  {what: 'Rocky Payload on a special Rock move', scene: {attacker: {species: 'Garchomp', ability: 'Rocky Payload'}, move: 'Power Gem', defender: BLISSEY}},
  {what: 'Sand Force on a type it does not cover', scene: {attacker: {species: 'Garchomp', ability: 'Sand Force'}, move: 'Dragon Claw', defender: BLISSEY, field: {weather: 'sandstorm'}}},
  {what: 'Sand Force on a Ground move in sand', scene: {attacker: {species: 'Garchomp', ability: 'Sand Force'}, move: 'Earthquake', defender: BLISSEY, field: {weather: 'sandstorm'}}},
  {what: 'Reckless on a crash move', scene: {attacker: {species: 'Hitmonlee', ability: 'Reckless'}, move: 'High Jump Kick', defender: {species: 'Clefable', ability: 'Magic Guard'}}},
  {what: 'Flare Boost on a physical move, which it ignores', scene: {attacker: {species: 'Charizard', ability: 'Flare Boost', status: 'brn'}, move: 'Flare Blitz', defender: BLISSEY}},
  {what: 'Tough Claws on a move that does not touch', scene: {attacker: {species: 'Garchomp', ability: 'Tough Claws'}, move: 'Earthquake', defender: BLISSEY}},
  {what: 'Tough Claws with Life Orb', scene: {attacker: {species: 'Garchomp', ability: 'Tough Claws', item: 'Life Orb'}, move: 'Dragon Claw', defender: BLISSEY}},
  {what: 'Strong Jaw on a bite', scene: {attacker: {species: 'Garchomp', ability: 'Strong Jaw'}, move: 'Crunch', defender: BLISSEY}},
  {what: 'Charcoal on a move of another type', scene: {attacker: {...GRENINJA, item: 'Charcoal'}, move: 'Surf', defender: BLISSEY}},
  {what: 'Charcoal behind Technician', scene: {attacker: {species: 'Charizard', ability: 'Technician', item: 'Charcoal'}, move: 'Ember', defender: BLISSEY}},
  {what: 'a plate on its own type', scene: {attacker: {...GRENINJA, item: 'Splash Plate'}, move: 'Surf', defender: BLISSEY}},
  {what: 'a plate on another type', scene: {attacker: {...GRENINJA, item: 'Flame Plate'}, move: 'Surf', defender: BLISSEY}},
  {what: 'a plate held by Arceus', scene: {attacker: {species: 'Arceus', ability: 'Pressure', item: 'Flame Plate'}, move: 'Flamethrower', defender: BLISSEY}},
  {what: 'Soul Dew on a Pokemon it was not made for', scene: {attacker: {species: 'Garchomp', item: 'Soul Dew'}, move: 'Dragon Claw', defender: BLISSEY}},
  {what: 'Soul Dew on Latias', scene: {attacker: {species: 'Latias', item: 'Soul Dew'}, move: 'Psychic', defender: BLISSEY}},
  {what: 'Adamant Orb on a type it does not cover', scene: {attacker: {species: 'Dialga', item: 'Adamant Orb'}, move: 'Earth Power', defender: BLISSEY}},
  {what: 'Muscle Band on a special move', scene: {attacker: {...GRENINJA, item: 'Muscle Band'}, move: 'Surf', defender: BLISSEY}},
  {what: 'Wise Glasses on a special move', scene: {attacker: {...GRENINJA, item: 'Wise Glasses'}, move: 'Surf', defender: BLISSEY}},
  {what: 'Light Ball on Pikachu', scene: {attacker: {species: 'Pikachu', item: 'Light Ball'}, move: 'Thunderbolt', defender: BLISSEY}},
  {what: 'Light Ball on a physical move', scene: {attacker: {species: 'Pikachu', item: 'Light Ball'}, move: 'Wild Charge', defender: BLISSEY}},
  {what: 'Light Ball on another Pokemon', scene: {attacker: {species: 'Raichu', item: 'Light Ball'}, move: 'Thunderbolt', defender: BLISSEY}},
  {what: 'Transistor on a physical Electric move', scene: {attacker: {species: 'Garchomp', ability: 'Transistor'}, move: 'Wild Charge', defender: BLISSEY}},
];

describe('the damage the projector works out is the damage the sim deals', () => {
  for (const {what, scene} of scenes) {
    it(`agrees on ${what}`, () => {
      const {projected, sim} = compare(scene);
      expect(projected.length).toBeGreaterThan(ROLLS);
      expect(Math.max(...projected)).toBeGreaterThan(DISCRIMINATING);
      expect(projected).toEqual(sim);
    });
  }
});

describe('the damage step refuses what it does not model', () => {
  const plain =
    (move: string, attacker: PokemonSpec = GRENINJA) =>
    () => {
      const battle = resolve(specFor({attacker, move, defender: BLISSEY}));
      return damageAt(battle, ATTACKER, declaredMove(battle, ATTACKER), {crit: false, typeMod: 0, roll: 0});
    };

  it('refuses a move that works out its own base power', () => {
    expect(plain('Assurance', {species: 'Kingambit'})).toThrow(/works out its own base power/);
    expect(plain('Stomping Tantrum', {species: 'Garchomp'})).toThrow(/works out its own base power/);
  });

  it('refuses a status move', () => {
    expect(plain('Growl')).toThrow(/deals no damage/);
  });

  it('refuses a fixed-damage move', () => {
    expect(plain('Seismic Toss', {species: 'Hariyama'})).toThrow(/fixed amount of damage/);
  });

  it('leaves an immune matchup to the hit steps', () => {
    const battle = resolve(specFor({attacker: {species: 'Garchomp'}, move: 'Earthquake', defender: {species: 'Zapdos'}}));
    expect(() => typeModOf(battle, ATTACKER, declaredMove(battle, ATTACKER))).toThrow(/does not affect/);
  });
});

describe('the list of variable-power moves is derived, not remembered', () => {
  it('matches a fresh scan of the generation', () => {
    const scanned = SimDex.forGen(9)
      .moves.all()
      .filter(move => move.basePowerCallback !== undefined || move.onBasePower !== undefined)
      .map(move => move.id)
      .sort();
    expect(scanned).toEqual([...VARIABLE_POWER].sort());
  });
});
