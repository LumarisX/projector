import type {Generation} from '@pkmn/data';
import type {BattleSpec, PokemonSpec} from '../spec';
import {turnDifference} from '../test/comparison';
import {generations} from '../test/dex';

const GENS = generations();

const LATIOS: PokemonSpec = {species: 'Latios', ability: 'Levitate', item: 'Soul Dew'};

const LATIAS: PokemonSpec = {species: 'Latias', ability: 'Levitate', item: 'Soul Dew'};

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure'};

type Scene = {readonly what: string; readonly attacker: PokemonSpec; readonly move: string; readonly defender: PokemonSpec};

const SCENES: readonly Scene[] = [
  {what: 'held by an attacking Latios', attacker: LATIOS, move: 'Psychic', defender: BLISSEY},
  {what: 'held by Latios on a type it does not cover', attacker: LATIOS, move: 'Surf', defender: BLISSEY},
  {what: 'held by a Latias taking a special hit', attacker: {...LATIOS, item: 'Leftovers'}, move: 'Shadow Ball', defender: LATIAS},
  {what: 'held by a Latias taking Psyshock', attacker: {...LATIOS, item: 'Leftovers'}, move: 'Psyshock', defender: LATIAS},
  {what: 'held by a Pokemon it was not made for', attacker: {...BLISSEY, item: 'Soul Dew'}, move: 'Psychic', defender: BLISSEY},
];

function spec(gen: Generation, scene: Scene): BattleSpec {
  return {
    gen,
    p1: {team: {level: 50, evs: {spa: 252}, ...scene.attacker}, action: scene.move},
    p2: {team: {evs: {hp: 252}, ...scene.defender}, action: 'Splash'},
  };
}

describe('Soul Dew changes what it does between generations', () => {
  for (const num of [6, 7, 9]) {
    for (const scene of SCENES) {
      it(`agrees with the gen ${num} sim ${scene.what}`, () => {
        expect(turnDifference(spec(GENS.get(num), scene), `gen${num}`)).toBeNull();
      });
    }
  }
});
